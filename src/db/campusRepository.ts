import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  campusLocations,
  landmarkImages,
  navigationEvents,
  navigationHistory,
  pathways,
  users,
  videoProcessingJobs,
  visualRouteSequences,
} from './schema.ts';
import {
  AIT_OFFICIAL_PHOTO_LIBRARY,
  AIT_SEED_LOCATIONS,
  AIT_SEED_PATHWAYS,
} from '../shared/aitCampusSeed.ts';
import {
  DESCRIPTOR_HEIGHT,
  DESCRIPTOR_LENGTH,
  DESCRIPTOR_WIDTH,
  computeCoverCrop,
  computeDescriptorFromPixels,
} from '../shared/visionMatcher.ts';
import os from 'node:os';

const execFileAsync = promisify(execFile);

export async function computeDescriptorForImagePath(fullPath: string): Promise<number[]> {
  // 1. Probe natural dimensions so we apply the exact same computeCoverCrop() math as browser Canvas
  let srcW = 0;
  let srcH = 0;
  try {
    const { stdout: probeOut } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height:stream_tags=rotate:stream_side_data=rotation',
      '-of',
      'json',
      fullPath,
    ]);
    const parsed = JSON.parse(probeOut) as {
      streams?: Array<{
        width?: number;
        height?: number;
        tags?: { rotate?: string };
        side_data_list?: Array<{ rotation?: number }>;
      }>;
    };
    const stream = parsed.streams?.[0];
    if (stream?.width && stream?.height) {
      srcW = stream.width;
      srcH = stream.height;
      const rot = Math.abs(
        Number(stream.tags?.rotate || stream.side_data_list?.[0]?.rotation || 0),
      ) % 180;
      if (rot === 90) {
        const tmp = srcW;
        srcW = srcH;
        srcH = tmp;
      }
    }
  } catch {
    // Fall back to dynamic ffmpeg crop expression below if probe fails
  }

  const vf =
    srcW > 0 && srcH > 0
      ? (() => {
          const c = computeCoverCrop(srcW, srcH);
          return `crop=${c.sw}:${c.sh}:${c.sx}:${c.sy},scale=${DESCRIPTOR_WIDTH}:${DESCRIPTOR_HEIGHT}:flags=bilinear`;
        })()
      : `crop='if(gt(iw/ih,${DESCRIPTOR_WIDTH}/${DESCRIPTOR_HEIGHT}),ih*${DESCRIPTOR_WIDTH}/${DESCRIPTOR_HEIGHT},iw)':'if(gt(iw/ih,${DESCRIPTOR_WIDTH}/${DESCRIPTOR_HEIGHT}),ih,iw*${DESCRIPTOR_HEIGHT}/${DESCRIPTOR_WIDTH})':(iw-ow)/2:(ih-oh)/2,scale=${DESCRIPTOR_WIDTH}:${DESCRIPTOR_HEIGHT}:flags=bilinear`;

  const expectedBytes = DESCRIPTOR_WIDTH * DESCRIPTOR_HEIGHT * 3;
  const { stdout } = await execFileAsync(
    'ffmpeg',
    ['-v', 'error', '-i', fullPath, '-vf', vf, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
    { encoding: 'buffer', maxBuffer: 2 * 1024 * 1024 } as unknown as { encoding: 'buffer'; maxBuffer: number },
  );

  const buf = stdout as unknown as Buffer;
  if (Buffer.isBuffer(buf) && buf.length >= expectedBytes) {
    return computeDescriptorFromPixels(buf, DESCRIPTOR_WIDTH, DESCRIPTOR_HEIGHT, 3).descriptor;
  }
  return [];
}

async function computeDescriptorForLocalImage(publicOrDataUrl: string): Promise<number[]> {
  let tmpDir: string | null = null;
  try {
    const dataMatch = publicOrDataUrl.match(/^data:image\/(\w+);base64,(.+)$/);
    if (dataMatch) {
      const ext = dataMatch[1] === 'png' ? '.png' : dataMatch[1] === 'webp' ? '.webp' : '.jpg';
      tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ait-desc-'));
      const tmpPath = path.join(tmpDir, `frame${ext}`);
      await fs.writeFile(tmpPath, Buffer.from(dataMatch[2], 'base64'));
      return await computeDescriptorForImagePath(tmpPath);
    }

    const cleanRel = publicOrDataUrl.replace(/^\/+/, '');
    const fullPath = path.resolve(process.cwd(), 'public', cleanRel);
    await fs.access(fullPath);
    return await computeDescriptorForImagePath(fullPath);
  } catch (err) {
    console.warn(`Descriptor computation skipped for ${publicOrDataUrl.slice(0, 80)}:`, err);
    return [];
  } finally {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

let descriptorMigrationDone = false;

/**
 * Safely updates existing stored landmark_images descriptors to the canonical v2
 * (280-dim, cover-cropped 96x72) representation and deactivates elevated aerial
 * view #2 from ground-level exterior recognition without deleting any records.
 */
export async function syncReferenceDescriptorsAndFlags(force = false): Promise<{
  recomputedCount: number;
  deactivatedAerial: boolean;
}> {
  if (descriptorMigrationDone && !force) {
    return { recomputedCount: 0, deactivatedAerial: false };
  }

  let deactivatedAerial = false;
  let recomputedCount = 0;

  // Deactivate administrative_block_aerial.jpg from ground-level exterior recognition (keep VERIFIED in library)
  const aerialUpdated = await db
    .update(landmarkImages)
    .set({ isExteriorLandmark: false })
    .where(
      and(
        eq(landmarkImages.imageDataUrl, '/assets/ait-official/administrative-block/administrative_block_aerial.jpg'),
        eq(landmarkImages.isExteriorLandmark, true),
      ),
    )
    .returning({ id: landmarkImages.id });
  if (aerialUpdated.length > 0) {
    deactivatedAerial = true;
  }

  const allLandmarks = await db
    .select({
      id: landmarkImages.id,
      imageDataUrl: landmarkImages.imageDataUrl,
      descriptor: landmarkImages.descriptor,
    })
    .from(landmarkImages);

  for (const lm of allLandmarks) {
    const needsRecompute =
      force || !Array.isArray(lm.descriptor) || lm.descriptor.length !== DESCRIPTOR_LENGTH;
    if (!needsRecompute) continue;

    const freshDesc = await computeDescriptorForLocalImage(lm.imageDataUrl);
    if (freshDesc.length === DESCRIPTOR_LENGTH) {
      await db
        .update(landmarkImages)
        .set({ descriptor: freshDesc })
        .where(eq(landmarkImages.id, lm.id));
      recomputedCount++;
    }
  }

  descriptorMigrationDone = true;
  return { recomputedCount, deactivatedAerial };
}

export async function getOrCreateUser(uid: string, email: string, displayName = 'Campus Visitor') {
  try {
    const existingUsers = await db.select().from(users).limit(1);
    const isFirstUser = existingUsers.length === 0;

    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const updated = await db
        .update(users)
        .set({ email, displayName })
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        role: isFirstUser ? 'admin' : 'student',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to synchronize user profile.', { cause: error });
  }
}

export async function ensureSeededCampusData(forceResetToBlueprint = false) {
  try {
    const existing = await db.select({ id: campusLocations.id, slug: campusLocations.slug }).from(campusLocations);
    const hasBlueprintMarkers =
      existing.some((r) => r.slug === 'd-block') &&
      existing.some((r) => r.slug === 'c-block') &&
      existing.some((r) => r.slug === 'jct-roundabout-ra') &&
      existing.some((r) => r.slug === 'back-gate');

    if (existing.length > 0 && hasBlueprintMarkers && !forceResetToBlueprint) {
      await ensureOfficialPhotoLibrarySeeded();
      return false;
    }

    // Replace pre-blueprint seed rows so PostgreSQL reflects the exact uploaded blueprint
    if (existing.length > 0) {
      await db.delete(pathways);
      await db.delete(campusLocations);
    }

    const slugToId = new Map<string, number>();
    for (const loc of AIT_SEED_LOCATIONS) {
      const inserted = await db
        .insert(campusLocations)
        .values({
          slug: loc.slug,
          name: loc.name,
          altName: loc.altName,
          category: loc.category,
          nodeType: loc.nodeType,
          x: loc.x,
          y: loc.y,
          width: loc.width,
          height: loc.height,
          buildingCode: loc.buildingCode,
          description: loc.description,
          departments: loc.departments,
          facilities: loc.facilities,
          searchableRooms: loc.searchableRooms,
          accessible: loc.accessible,
          walkable: loc.walkable,
          sourceUrl: loc.sourceUrl,
          verified: loc.verified,
        })
        .onConflictDoNothing()
        .returning();

      if (inserted[0]) {
        slugToId.set(loc.slug, inserted[0].id);
      } else {
        const found = await db
          .select()
          .from(campusLocations)
          .where(eq(campusLocations.slug, loc.slug))
          .limit(1);
        if (found[0]) slugToId.set(loc.slug, found[0].id);
      }
    }

    for (const edge of AIT_SEED_PATHWAYS) {
      const fromId = slugToId.get(edge.fromSlug);
      const toId = slugToId.get(edge.toSlug);
      if (!fromId || !toId) continue;

      await db.insert(pathways).values({
        fromLocationId: fromId,
        toLocationId: toId,
        distanceMeters: edge.distanceMeters,
        distanceStatus: edge.distanceStatus,
        pathType: edge.pathType,
        accessible: edge.accessible,
        restricted: edge.restricted,
        verified: edge.verified,
        bidirectional: edge.bidirectional,
        notes: edge.notes,
      });
    }

    await ensureOfficialPhotoLibrarySeeded();
    return true;
  } catch (error) {
    console.error('Campus seed failed:', error);
    throw new Error('Failed to initialize AIT campus graph data.', { cause: error });
  }
}

export async function ensureOfficialPhotoLibrarySeeded() {
  const existingOfficial = await db
    .select({ id: landmarkImages.id, imageDataUrl: landmarkImages.imageDataUrl })
    .from(landmarkImages)
    .where(eq(landmarkImages.sourceType, 'official_ait'));

  const existingPaths = new Set(existingOfficial.map((row) => row.imageDataUrl));
  const missingItems = AIT_OFFICIAL_PHOTO_LIBRARY.filter(
    (item) => !existingPaths.has(item.localPath),
  );

  if (missingItems.length === 0) {
    await syncReferenceDescriptorsAndFlags();
    return false;
  }

  const locs = await db.select().from(campusLocations);
  const slugToId = new Map<string, number>();
  for (const loc of locs) slugToId.set(loc.slug, loc.id);

  for (const item of missingItems) {
    const locationId = slugToId.get(item.locationSlug);
    if (!locationId) continue;

    const descriptor = await computeDescriptorForLocalImage(item.localPath);
    const isVerified = item.verificationStatus === 'VERIFIED';

    await db.insert(landmarkImages).values({
      locationId,
      label: item.label,
      folderCategory: item.folderCategory,
      imageDataUrl: item.localPath,
      descriptor,
      sourceType: 'official_ait',
      sourceUrl: item.sourceUrl,
      verificationStatus: item.verificationStatus,
      isExteriorLandmark: item.isExteriorLandmark,
      confidenceThreshold: 0.72,
      verified: isVerified,
      uploadedByUid: 'official-aitckm-edu-in',
    });
  }

  if (existingOfficial.length > 0) {
    await syncReferenceDescriptorsAndFlags();
  }
  return true;
}

export async function getCampusBundle() {
  try {
    await ensureSeededCampusData();
    const [locations, edges, landmarks, visualRoutes] = await Promise.all([
      db.select().from(campusLocations).orderBy(campusLocations.id),
      db.select().from(pathways).orderBy(pathways.id),
      db.select().from(landmarkImages).orderBy(desc(landmarkImages.createdAt)),
      db.select().from(visualRouteSequences).orderBy(desc(visualRouteSequences.createdAt)),
    ]);
    return { locations, pathways: edges, landmarks, visualRoutes };
  } catch (error) {
    console.error('Failed to fetch campus bundle:', error);
    throw new Error('Unable to load campus map data.', { cause: error });
  }
}

export async function getVerifiedLandmarks() {
  try {
    await ensureSeededCampusData();
    return await db
      .select({
        id: landmarkImages.id,
        locationId: landmarkImages.locationId,
        locationName: campusLocations.name,
        label: landmarkImages.label,
        folderCategory: landmarkImages.folderCategory,
        imageDataUrl: landmarkImages.imageDataUrl,
        descriptor: landmarkImages.descriptor,
        sourceType: landmarkImages.sourceType,
        sourceUrl: landmarkImages.sourceUrl,
        verificationStatus: landmarkImages.verificationStatus,
        isExteriorLandmark: landmarkImages.isExteriorLandmark,
        viewAngle: landmarkImages.viewAngle,
        headingDeg: landmarkImages.headingDeg,
        indoorZone: landmarkImages.indoorZone,
        videoTimestampSec: landmarkImages.videoTimestampSec,
        frameNumber: landmarkImages.frameNumber,
        confidenceThreshold: landmarkImages.confidenceThreshold,
        verified: landmarkImages.verified,
        uploadedByUid: landmarkImages.uploadedByUid,
        createdAt: landmarkImages.createdAt,
      })
      .from(landmarkImages)
      .innerJoin(campusLocations, eq(landmarkImages.locationId, campusLocations.id))
      .where(
        and(
          eq(landmarkImages.verified, true),
          eq(landmarkImages.verificationStatus, 'VERIFIED'),
          eq(landmarkImages.isExteriorLandmark, true),
        ),
      )
      .orderBy(desc(landmarkImages.createdAt));
  } catch (error) {
    console.error('Failed to load verified landmarks:', error);
    throw new Error('Unable to load visual landmark references.', { cause: error });
  }
}

export async function listVideoJobs() {
  try {
    return await db
      .select()
      .from(videoProcessingJobs)
      .orderBy(desc(videoProcessingJobs.createdAt))
      .limit(20);
  } catch (error) {
    console.error('Failed to list video jobs:', error);
    throw new Error('Unable to load video processing history.', { cause: error });
  }
}

export async function listNavigationHistory(userId?: number | null) {
  try {
    if (userId) {
      return await db
        .select()
        .from(navigationHistory)
        .where(eq(navigationHistory.userId, userId))
        .orderBy(desc(navigationHistory.createdAt))
        .limit(50);
    }
    return await db
      .select()
      .from(navigationHistory)
      .orderBy(desc(navigationHistory.createdAt))
      .limit(50);
  } catch (error) {
    console.error('Failed to list navigation history:', error);
    throw new Error('Unable to load navigation history.', { cause: error });
  }
}

export async function listNavigationEvents(limitCount = 80) {
  try {
    return await db
      .select()
      .from(navigationEvents)
      .orderBy(desc(navigationEvents.createdAt))
      .limit(limitCount);
  } catch (error) {
    console.error('Failed to list navigation events:', error);
    throw new Error('Unable to load navigation logs.', { cause: error });
  }
}
