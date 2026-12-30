import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  campusLocations,
  landmarkImages,
  navigationEvents,
  navigationHistory,
  pathways,
  users,
  videoProcessingJobs,
  visualRouteSequences,
} from './src/db/schema.ts';
import {
  ensureSeededCampusData,
  getCampusBundle,
  getOrCreateUser,
  listNavigationEvents,
  listNavigationHistory,
  listVideoJobs,
} from './src/db/campusRepository.ts';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { processUploadedCampusVideo } from './src/server/videoProcessor.ts';
import { identifyCameraFrame } from './src/server/visionService.ts';
import { synthesizeFemaleEnglishNarration } from './src/server/narrationService.ts';
import { calculateAStarRoute } from './src/shared/astar.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=()');
    next();
  });

  // Health & public campus topology bundle
  app.get('/api/campus', async (_req, res) => {
    try {
      const bundle = await getCampusBundle();
      res.json(bundle);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load campus data' });
    }
  });

  // Server-side A* route endpoint (can also be called by Android ARCore native bridge!)
  app.get('/api/route', async (req, res) => {
    try {
      const startId = Number(req.query['startId']);
      const endId = Number(req.query['endId']);
      const accessibleOnly = req.query['accessibleOnly'] === 'true';
      const speedMps = Number(req.query['speedMps'] || 1.25);

      if (!Number.isFinite(startId) || !Number.isFinite(endId)) {
        res.status(400).json({ error: 'Valid startId and endId query parameters are required.' });
        return;
      }

      const bundle = await getCampusBundle();
      const result = calculateAStarRoute(bundle.locations, bundle.pathways, startId, endId, {
        accessibleOnly,
        walkingSpeedMps: speedMps,
      });
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Route calculation failed' });
    }
  });

  // Auth profile sync
  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : 'AIT User';
      const profile = await getOrCreateUser(uid, email, name);
      res.json({ user: profile });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Auth sync failed' });
    }
  });

  // Visual localization endpoint (compares camera frame descriptor against verified DB landmarks)
  app.post('/api/vision/identify', async (req, res) => {
    try {
      const { descriptor, altDescriptors, qualityIssues, imageBase64, useAiSignboardAssist } = req.body as {
        descriptor?: number[];
        altDescriptors?: number[][];
        qualityIssues?: string[];
        imageBase64?: string;
        useAiSignboardAssist?: boolean;
      };
      if (!Array.isArray(descriptor) || descriptor.length === 0) {
        res.status(400).json({ error: 'Missing image descriptor vector.' });
        return;
      }
      const result = await identifyCameraFrame({
        descriptor,
        altDescriptors: Array.isArray(altDescriptors) ? altDescriptors : undefined,
        qualityIssues: Array.isArray(qualityIssues) ? qualityIssues : [],
        imageBase64,
        useAiSignboardAssist: Boolean(useAiSignboardAssist),
      });
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Vision identification failed' });
    }
  });

  // English female campus narrator voice endpoint (Gemini TTS WAV, cached in /tmp)
  app.post('/api/narration/speak', async (req, res) => {
    try {
      const { text, voice, style } = req.body as {
        text?: string;
        voice?: string;
        style?: string;
      };
      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Narration text is required.' });
        return;
      }
      const result = await synthesizeFemaleEnglishNarration({ text, voice, style });
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('X-Narration-Voice', result.voice);
      res.setHeader('X-Narration-Cache', result.cached ? 'HIT' : 'MISS');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(result.wavBuffer);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Voice narration failed.';
      console.error('Narration TTS error:', message);
      res.status(502).json({ error: message });
    }
  });

  // Landmark reference management
  app.get('/api/landmarks', async (_req, res) => {
    try {
      const rows = await db.select().from(landmarkImages);
      res.json({ landmarks: rows });
    } catch (error) {
      res.status(500).json({ error: 'Unable to fetch landmark images' });
    }
  });

  app.post('/api/landmarks', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const {
        locationId,
        label,
        folderCategory,
        imageDataUrl,
        descriptor,
        sourceType,
        sourceUrl,
        verificationStatus,
        isExteriorLandmark,
        viewAngle,
        headingDeg,
        indoorZone,
        videoTimestampSec,
        frameNumber,
        jobId,
        verified,
        confidenceThreshold,
      } = req.body as {
        locationId?: number;
        label?: string;
        folderCategory?: string;
        imageDataUrl?: string;
        descriptor?: number[];
        sourceType?: string;
        sourceUrl?: string;
        verificationStatus?: string;
        isExteriorLandmark?: boolean;
        viewAngle?: string;
        headingDeg?: number | null;
        indoorZone?: boolean;
        videoTimestampSec?: number;
        frameNumber?: number;
        jobId?: number;
        verified?: boolean;
        confidenceThreshold?: number;
      };

      if (!locationId || !label || !imageDataUrl || !Array.isArray(descriptor)) {
        res.status(400).json({ error: 'locationId, label, imageDataUrl, and descriptor are required.' });
        return;
      }

      const status =
        verificationStatus === 'VERIFIED' || verificationStatus === 'UNVERIFIED' || verificationStatus === 'REJECTED'
          ? verificationStatus
          : verified
            ? 'VERIFIED'
            : 'UNVERIFIED';

      const normalizedSourceType =
        sourceType === 'video_keyframe' ? 'video_keyframe' : 'admin_upload';

      const [inserted] = await db
        .insert(landmarkImages)
        .values({
          locationId: Number(locationId),
          label: label.trim(),
          folderCategory: folderCategory?.trim() || 'Other verified facilities',
          imageDataUrl,
          descriptor,
          sourceType: normalizedSourceType,
          sourceUrl: sourceUrl?.trim() || 'admin://direct-upload',
          verificationStatus: status,
          isExteriorLandmark: isExteriorLandmark ?? true,
          viewAngle: typeof viewAngle === 'string' && viewAngle.trim() ? viewAngle.trim() : 'front',
          headingDeg:
            typeof headingDeg === 'number' && Number.isFinite(headingDeg)
              ? ((headingDeg % 360) + 360) % 360
              : null,
          indoorZone: Boolean(indoorZone),
          videoTimestampSec: typeof videoTimestampSec === 'number' ? videoTimestampSec : null,
          frameNumber: typeof frameNumber === 'number' ? frameNumber : null,
          confidenceThreshold: typeof confidenceThreshold === 'number' ? confidenceThreshold : 0.72,
          verified: status === 'VERIFIED',
          uploadedByUid: req.user?.uid ?? 'admin-studio',
        })
        .returning();

      // Link newly attached keyframe back onto its video job report if jobId & frameNumber are provided
      if (inserted && jobId && typeof frameNumber === 'number') {
        const [jobRow] = await db
          .select()
          .from(videoProcessingJobs)
          .where(eq(videoProcessingJobs.id, Number(jobId)))
          .limit(1);
        if (jobRow && jobRow.reportJson && Array.isArray((jobRow.reportJson as Record<string, unknown>)['identifiedLandmarks'])) {
          const reportObj = { ...(jobRow.reportJson as Record<string, unknown>) };
          const items = (reportObj['identifiedLandmarks'] as Array<Record<string, unknown>>).map((item) =>
            Number(item['frameNumber']) === Number(frameNumber)
              ? {
                  ...item,
                  suggestedLocationId: Number(locationId),
                  suggestedLocationName: label.trim(),
                  landmarkImageId: inserted.id,
                  confidence: Math.max(0.85, Number(item['confidence'] ?? 0)),
                }
              : item,
          );
          reportObj['identifiedLandmarks'] = items;
          await db
            .update(videoProcessingJobs)
            .set({ reportJson: reportObj })
            .where(eq(videoProcessingJobs.id, jobRow.id));
        }
      }

      res.status(201).json({ landmark: inserted });
    } catch (error) {
      console.error('Insert landmark error:', error);
      res.status(500).json({ error: 'Failed to save landmark image' });
    }
  });

  app.patch('/api/landmarks/:id', optionalAuth, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      const {
        verified,
        verificationStatus,
        locationId,
        label,
        folderCategory,
        sourceUrl,
        imageDataUrl,
        descriptor,
        isExteriorLandmark,
        viewAngle,
        headingDeg,
        indoorZone,
      } = req.body as {
        verified?: boolean;
        verificationStatus?: string;
        locationId?: number;
        label?: string;
        folderCategory?: string;
        sourceUrl?: string;
        imageDataUrl?: string;
        descriptor?: number[];
        isExteriorLandmark?: boolean;
        viewAngle?: string;
        headingDeg?: number | null;
        indoorZone?: boolean;
      };

      const updates: Partial<typeof landmarkImages.$inferInsert> = {};
      if (verificationStatus === 'VERIFIED' || verificationStatus === 'UNVERIFIED' || verificationStatus === 'REJECTED') {
        updates.verificationStatus = verificationStatus;
        updates.verified = verificationStatus === 'VERIFIED';
      } else if (typeof verified === 'boolean') {
        updates.verified = verified;
        updates.verificationStatus = verified ? 'VERIFIED' : 'UNVERIFIED';
      }
      if (typeof locationId === 'number') updates.locationId = locationId;
      if (typeof label === 'string') updates.label = label;
      if (typeof folderCategory === 'string') updates.folderCategory = folderCategory;
      if (typeof sourceUrl === 'string') updates.sourceUrl = sourceUrl;
      if (typeof imageDataUrl === 'string') updates.imageDataUrl = imageDataUrl;
      if (Array.isArray(descriptor)) updates.descriptor = descriptor;
      if (typeof isExteriorLandmark === 'boolean') updates.isExteriorLandmark = isExteriorLandmark;
      if (typeof viewAngle === 'string' && viewAngle.trim()) updates.viewAngle = viewAngle.trim();
      if (headingDeg === null || (typeof headingDeg === 'number' && Number.isFinite(headingDeg))) {
        updates.headingDeg = headingDeg === null ? null : ((headingDeg % 360) + 360) % 360;
      }
      if (typeof indoorZone === 'boolean') updates.indoorZone = indoorZone;

      const [updated] = await db
        .update(landmarkImages)
        .set(updates)
        .where(eq(landmarkImages.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Landmark not found' });
        return;
      }
      res.json({ landmark: updated });
    } catch (error) {
      res.status(500).json({ error: 'Failed to update landmark' });
    }
  });

  app.delete('/api/landmarks/:id', optionalAuth, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      await db.delete(landmarkImages).where(eq(landmarkImages.id, id));
      res.json({ deleted: true });
    } catch (error) {
      res.status(500).json({ error: 'Failed to delete landmark' });
    }
  });

  // Video upload & FFmpeg processing pipeline (accepts raw video body with X-Filename / X-Interval-Sec headers)
  app.post(
    '/api/video/process',
    optionalAuth,
    express.raw({ type: ['video/*', 'application/octet-stream'], limit: '90mb' }),
    async (req: AuthRequest, res) => {
      try {
        const buffer = req.body as Buffer;
        if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
          res.status(400).json({ error: 'Empty video file received.' });
          return;
        }
        const filename = String(req.headers['x-filename'] || 'entrance-to-admin.mp4');
        const intervalSec = Number(req.headers['x-interval-sec'] || 1.5);
        const result = await processUploadedCampusVideo({
          fileBuffer: buffer,
          originalFilename: filename,
          intervalSec,
          uploadedByUid: req.user?.uid ?? 'admin-studio',
        });
        res.status(201).json(result);
      } catch (error) {
        console.error('Video processing pipeline failed:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Video processing failed',
        });
      }
    },
  );

  app.get('/api/video/jobs', async (_req, res) => {
    try {
      const jobs = await listVideoJobs();
      res.json({ jobs });
    } catch (error) {
      res.status(500).json({ error: 'Unable to fetch video processing jobs' });
    }
  });

  app.post('/api/video/routes', optionalAuth, async (req, res) => {
    try {
      const {
        name,
        startLocationId,
        endLocationId,
        orderedStepsJson,
        jobId,
        approveMatchedKeyframes = true,
      } = req.body as {
        name?: string;
        startLocationId?: number;
        endLocationId?: number;
        orderedStepsJson?: Array<{
          order: number;
          locationId: number | null;
          label: string;
          timestampSec: number;
          landmarkImageId?: number;
          verified: boolean;
        }>;
        jobId?: number;
        approveMatchedKeyframes?: boolean;
      };

      if (!name || !startLocationId || !endLocationId || !Array.isArray(orderedStepsJson)) {
        res.status(400).json({ error: 'Missing required visual route parameters.' });
        return;
      }

      let approvedKeyframeCount = 0;
      const normalizedSteps = orderedStepsJson.map((step) => {
        const hasValidLoc = typeof step.locationId === 'number' && step.locationId > 0;
        return {
          ...step,
          verified: Boolean(hasValidLoc && (approveMatchedKeyframes || step.verified)),
        };
      });

      if (approveMatchedKeyframes) {
        for (const step of normalizedSteps) {
          if (step.landmarkImageId && typeof step.locationId === 'number' && step.locationId > 0) {
            await db
              .update(landmarkImages)
              .set({
                locationId: step.locationId,
                verified: true,
                verificationStatus: 'VERIFIED',
              })
              .where(eq(landmarkImages.id, Number(step.landmarkImageId)));
            approvedKeyframeCount++;
          }
        }
      }

      const [route] = await db
        .insert(visualRouteSequences)
        .values({
          name,
          startLocationId: Number(startLocationId),
          endLocationId: Number(endLocationId),
          orderedStepsJson: normalizedSteps,
          verified: true,
        })
        .returning();

      if (jobId) {
        await db
          .update(videoProcessingJobs)
          .set({ status: 'approved' })
          .where(eq(videoProcessingJobs.id, Number(jobId)));
      }

      res.status(201).json({ visualRoute: route, approvedKeyframeCount });
    } catch (error) {
      res.status(500).json({ error: 'Failed to save visual route sequence' });
    }
  });

  // Campus Locations CRUD (Admin Map & Coordinate Editor)
  app.post('/api/locations', optionalAuth, async (req, res) => {
    try {
      const body = req.body as Partial<typeof campusLocations.$inferInsert>;
      if (!body.name || !body.category || !body.nodeType || typeof body.x !== 'number' || typeof body.y !== 'number') {
        res.status(400).json({ error: 'name, category, nodeType, x, and y are required.' });
        return;
      }
      const slug =
        body.slug?.trim() ||
        `${body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString().slice(-4)}`;

      const [created] = await db
        .insert(campusLocations)
        .values({
          slug,
          name: body.name.trim(),
          altName: body.altName ?? '',
          category: body.category,
          nodeType: body.nodeType,
          x: body.x,
          y: body.y,
          latitude:
            typeof body.latitude === 'number' && Number.isFinite(body.latitude) ? body.latitude : null,
          longitude:
            typeof body.longitude === 'number' && Number.isFinite(body.longitude) ? body.longitude : null,
          width: body.width ?? (body.nodeType === 'junction' ? 16 : 76),
          height: body.height ?? (body.nodeType === 'junction' ? 16 : 42),
          buildingCode: body.buildingCode ?? '',
          description: body.description ?? '',
          departments: body.departments ?? [],
          facilities: body.facilities ?? [],
          searchableRooms: body.searchableRooms ?? [],
          accessible: body.accessible ?? true,
          walkable: body.walkable ?? true,
          sourceUrl: body.sourceUrl ?? 'https://aitckm.edu.in/',
          verified: body.verified ?? false,
        })
        .returning();

      res.status(201).json({ location: created });
    } catch (error) {
      res.status(500).json({ error: 'Failed to create campus location' });
    }
  });

  app.put('/api/locations/:id', optionalAuth, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      const body = req.body as Partial<typeof campusLocations.$inferInsert>;
      const [updated] = await db
        .update(campusLocations)
        .set({
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.altName !== undefined ? { altName: body.altName } : {}),
          ...(body.category !== undefined ? { category: body.category } : {}),
          ...(body.nodeType !== undefined ? { nodeType: body.nodeType } : {}),
          ...(body.x !== undefined ? { x: body.x } : {}),
          ...(body.y !== undefined ? { y: body.y } : {}),
          ...(body.latitude !== undefined
            ? { latitude: body.latitude === null ? null : Number(body.latitude) }
            : {}),
          ...(body.longitude !== undefined
            ? { longitude: body.longitude === null ? null : Number(body.longitude) }
            : {}),
          ...(body.width !== undefined ? { width: body.width } : {}),
          ...(body.height !== undefined ? { height: body.height } : {}),
          ...(body.buildingCode !== undefined ? { buildingCode: body.buildingCode } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.departments !== undefined ? { departments: body.departments } : {}),
          ...(body.facilities !== undefined ? { facilities: body.facilities } : {}),
          ...(body.searchableRooms !== undefined ? { searchableRooms: body.searchableRooms } : {}),
          ...(body.accessible !== undefined ? { accessible: body.accessible } : {}),
          ...(body.walkable !== undefined ? { walkable: body.walkable } : {}),
          ...(body.verified !== undefined ? { verified: body.verified } : {}),
          updatedAt: new Date(),
        })
        .where(eq(campusLocations.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Location not found' });
        return;
      }
      res.json({ location: updated });
    } catch (error) {
      res.status(500).json({ error: 'Failed to update location' });
    }
  });

  app.delete('/api/locations/:id', optionalAuth, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      await db.delete(campusLocations).where(eq(campusLocations.id, id));
      res.json({ deleted: true });
    } catch (error) {
      res.status(500).json({ error: 'Failed to delete location' });
    }
  });

  // Pathways Graph Editor CRUD
  app.post('/api/pathways', optionalAuth, async (req, res) => {
    try {
      const body = req.body as Partial<typeof pathways.$inferInsert>;
      if (!body.fromLocationId || !body.toLocationId || !body.distanceMeters) {
        res.status(400).json({ error: 'fromLocationId, toLocationId, and distanceMeters are required.' });
        return;
      }
      const [created] = await db
        .insert(pathways)
        .values({
          fromLocationId: Number(body.fromLocationId),
          toLocationId: Number(body.toLocationId),
          distanceMeters: Number(body.distanceMeters),
          distanceStatus: body.distanceStatus ?? 'estimated',
          pathType: body.pathType ?? 'pedestrian_walkway',
          accessible: body.accessible ?? true,
          restricted: body.restricted ?? false,
          verified: body.verified ?? true,
          bidirectional: body.bidirectional ?? true,
          directionNote: body.directionNote ?? '',
          notes: body.notes ?? '',
        })
        .returning();
      res.status(201).json({ pathway: created });
    } catch (error) {
      res.status(500).json({ error: 'Failed to create pathway' });
    }
  });

  app.put('/api/pathways/:id', optionalAuth, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      const body = req.body as Partial<typeof pathways.$inferInsert>;
      const [updated] = await db
        .update(pathways)
        .set({
          ...(body.distanceMeters !== undefined ? { distanceMeters: Number(body.distanceMeters) } : {}),
          ...(body.distanceStatus !== undefined ? { distanceStatus: body.distanceStatus } : {}),
          ...(body.pathType !== undefined ? { pathType: body.pathType } : {}),
          ...(body.accessible !== undefined ? { accessible: body.accessible } : {}),
          ...(body.restricted !== undefined ? { restricted: body.restricted } : {}),
          ...(body.verified !== undefined ? { verified: body.verified } : {}),
          ...(body.bidirectional !== undefined ? { bidirectional: body.bidirectional } : {}),
          ...(body.directionNote !== undefined ? { directionNote: body.directionNote } : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
        })
        .where(eq(pathways.id, id))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Pathway not found' });
        return;
      }
      res.json({ pathway: updated });
    } catch (error) {
      res.status(500).json({ error: 'Failed to update pathway' });
    }
  });

  app.delete('/api/pathways/:id', optionalAuth, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      await db.delete(pathways).where(eq(pathways.id, id));
      res.json({ deleted: true });
    } catch (error) {
      res.status(500).json({ error: 'Failed to delete pathway' });
    }
  });

  // Navigation History & Events
  app.get('/api/history', optionalAuth, async (req: AuthRequest, res) => {
    try {
      let userId: number | null = null;
      if (req.user) {
        const userRow = await getOrCreateUser(
          req.user.uid,
          req.user.email ?? '',
          typeof req.user.name === 'string' ? req.user.name : 'AIT User',
        );
        userId = userRow.id;
      }
      const history = await listNavigationHistory(userId);
      res.json({ history });
    } catch (error) {
      res.status(500).json({ error: 'Unable to load navigation history' });
    }
  });

  app.post('/api/history', optionalAuth, async (req: AuthRequest, res) => {
    try {
      let userId: number | null = null;
      if (req.user) {
        const userRow = await getOrCreateUser(
          req.user.uid,
          req.user.email ?? '',
          typeof req.user.name === 'string' ? req.user.name : 'AIT User',
        );
        userId = userRow.id;
      }
      const { startLocationId, endLocationId, startName, endName, distanceMeters, durationSec, status } = req.body as {
        startLocationId?: number;
        endLocationId?: number;
        startName?: string;
        endName?: string;
        distanceMeters?: number;
        durationSec?: number;
        status?: string;
      };
      if (!startName || !endName) {
        res.status(400).json({ error: 'startName and endName are required.' });
        return;
      }
      const [created] = await db
        .insert(navigationHistory)
        .values({
          userId,
          startLocationId: startLocationId ?? null,
          endLocationId: endLocationId ?? null,
          startName,
          endName,
          distanceMeters: Number(distanceMeters ?? 0),
          durationSec: Math.round(Number(durationSec ?? 0)),
          status: status ?? 'in_progress',
        })
        .returning();
      res.status(201).json({ entry: created });
    } catch (error) {
      res.status(500).json({ error: 'Failed to create history entry' });
    }
  });

  app.patch('/api/history/:id', optionalAuth, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      const { status, rerouteCount, verifiedArrival, distanceMeters, durationSec } = req.body as {
        status?: string;
        rerouteCount?: number;
        verifiedArrival?: boolean;
        distanceMeters?: number;
        durationSec?: number;
      };
      const [updated] = await db
        .update(navigationHistory)
        .set({
          ...(status !== undefined ? { status } : {}),
          ...(rerouteCount !== undefined ? { rerouteCount } : {}),
          ...(verifiedArrival !== undefined ? { verifiedArrival } : {}),
          ...(distanceMeters !== undefined ? { distanceMeters } : {}),
          ...(durationSec !== undefined ? { durationSec } : {}),
        })
        .where(eq(navigationHistory.id, id))
        .returning();
      res.json({ entry: updated });
    } catch (error) {
      res.status(500).json({ error: 'Failed to update navigation history' });
    }
  });

  app.post('/api/history/:id/events', optionalAuth, async (req, res) => {
    try {
      const historyId = Number(req.params['id']);
      const { eventType, detectedLocationName, confidence, details } = req.body as {
        eventType?: string;
        detectedLocationName?: string;
        confidence?: number;
        details?: string;
      };
      const [ev] = await db
        .insert(navigationEvents)
        .values({
          historyId,
          eventType: eventType ?? 'info',
          detectedLocationName: detectedLocationName ?? '',
          confidence: Number(confidence ?? 0),
          details: details ?? '',
        })
        .returning();
      res.status(201).json({ event: ev });
    } catch (error) {
      res.status(500).json({ error: 'Failed to log navigation event' });
    }
  });

  app.delete('/api/history', optionalAuth, async (req: AuthRequest, res) => {
    try {
      if (req.user) {
        const userRow = await getOrCreateUser(req.user.uid, req.user.email ?? '');
        await db.delete(navigationHistory).where(eq(navigationHistory.userId, userRow.id));
      } else {
        await db.delete(navigationHistory);
      }
      res.json({ cleared: true });
    } catch (error) {
      res.status(500).json({ error: 'Failed to clear history' });
    }
  });

  // Admin Logs & Roles
  app.get('/api/admin/logs', async (_req, res) => {
    try {
      const [events, allUsers] = await Promise.all([
        listNavigationEvents(60),
        db.select().from(users),
      ]);
      res.json({ events, users: allUsers });
    } catch (error) {
      res.status(500).json({ error: 'Failed to load admin logs' });
    }
  });

  app.patch('/api/admin/users/:id/role', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      const { role } = req.body as { role?: string };
      if (role !== 'admin' && role !== 'student') {
        res.status(400).json({ error: 'Role must be admin or student' });
        return;
      }
      const [updated] = await db
        .update(users)
        .set({ role })
        .where(eq(users.id, id))
        .returning();
      res.json({ user: updated });
    } catch (error) {
      res.status(500).json({ error: 'Failed to update user role' });
    }
  });

  app.post('/api/campus/reseed', optionalAuth, async (req, res) => {
    try {
      const force = Boolean((req.body as { force?: boolean } | undefined)?.force);
      await ensureSeededCampusData(force);
      const bundle = await getCampusBundle();
      res.json(bundle);
    } catch (error) {
      res.status(500).json({ error: 'Failed to verify campus seed' });
    }
  });

  // Vite development middleware or production static assets
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Vite 8 @vite/client unconditionally attempts a WebSocket handshake even with ws:false.
    // Serve a clean no-WebSocket client shim supporting style injection and hot-context stubs.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AIT Smart Campus Navigator listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
