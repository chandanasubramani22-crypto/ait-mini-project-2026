import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
import { db } from '../db/index.ts';
import { getVerifiedLandmarks } from '../db/campusRepository.ts';
import { campusLocations, landmarkImages, videoProcessingJobs } from '../db/schema.ts';
import {
  DESCRIPTOR_HEIGHT,
  DESCRIPTOR_WIDTH,
  computeDescriptorFromPixels,
  cosineSimilarity,
} from '../shared/visionMatcher.ts';
import type { VideoProcessingReport } from '../shared/types.ts';

const execFileAsync = promisify(execFile);

interface ExtractedRawFrame {
  frameNumber: number;
  timestampSec: number;
  jpegBase64: string;
  descriptor: number[];
  sharpnessScore: number;
  isBlurry: boolean;
}

async function analyzeKeyframesWithGemini(
  keyframes: Array<{ frameNumber: number; timestampSec: number; isTurnCandidate: boolean; jpegBase64: string }>,
  locations: Array<{ id: number; name: string; category: string; nodeType: string; walkable: boolean }>,
): Promise<Map<number, { locationId: number | null; observation: string; confidence: number }>> {
  const result = new Map<number, { locationId: number | null; observation: string; confidence: number }>();
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || keyframes.length === 0) return result;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const walkableLocs = locations.filter((l) => l.walkable);
    const validIds = new Set(walkableLocs.map((l) => l.id));
    const catalog = walkableLocs
      .map((l) => `ID ${l.id}: ${l.name} [${l.category}/${l.nodeType}]`)
      .join('\n');

    // Select up to 12 evenly distributed keyframes prioritizing first, last, and turn candidates
    const chosenIndices = new Set<number>();
    if (keyframes.length <= 12) {
      for (let i = 0; i < keyframes.length; i++) chosenIndices.add(i);
    } else {
      chosenIndices.add(0);
      chosenIndices.add(keyframes.length - 1);
      keyframes.forEach((kf, idx) => {
        if (kf.isTurnCandidate && chosenIndices.size < 8) chosenIndices.add(idx);
      });
      const step = (keyframes.length - 1) / 11;
      for (let s = 0; s < 12 && chosenIndices.size < 12; s++) {
        chosenIndices.add(Math.round(s * step));
      }
    }

    const subset = Array.from(chosenIndices)
      .sort((a, b) => a - b)
      .map((i) => keyframes[i]);

    const analyzeOne = async (kf: (typeof subset)[number]) => {
      const prompt = `You are inspecting keyframe #${kf.frameNumber} (t=${kf.timestampSec}s) extracted from a walking video along campus pathways at Adichunchanagiri Institute of Technology (AIT), Chikkamagaluru (for example, walking from Main Entrance past Lawn & Garden / D-Block / Roundabout RA to Administrative Block).
CAMPUS NODES CATALOG (includes buildings AND walkway junctions):
${catalog}

Identify which catalog location or junction is clearly visible in this frame (building exterior, entrance archway, signboard, walkway fork, roundabout RA, or admin portico). If unclear or generic foliage/ground only, set matchedLocationId to 0 instead of guessing.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          { type: 'image', mime_type: 'image/jpeg', data: kf.jpegBase64 },
          { type: 'text', text: prompt },
        ],
        store: false,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              matchedLocationId: {
                type: 'integer',
                description: 'Catalog ID if clearly identifiable, or 0 if unclear.',
              },
              visualObservation: { type: 'string' },
              confidence: { type: 'number' },
            },
            required: ['matchedLocationId', 'visualObservation', 'confidence'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (rawText) {
        const parsed = JSON.parse(rawText) as {
          matchedLocationId?: number;
          visualObservation?: string;
          confidence?: number;
        };
        const locId =
          typeof parsed.matchedLocationId === 'number' && validIds.has(parsed.matchedLocationId)
            ? parsed.matchedLocationId
            : null;
        result.set(kf.frameNumber, {
          locationId: locId,
          observation: String(parsed.visualObservation || '').trim() || 'Walkway Frame',
          confidence: Math.min(0.95, Math.max(0.1, Number(parsed.confidence) || 0.35)),
        });
      }
    };

    // Process in batches of 3 to stay fast and avoid bursts
    for (let i = 0; i < subset.length; i += 3) {
      await Promise.all(subset.slice(i, i + 3).map((kf) => analyzeOne(kf)));
    }
  } catch (err) {
    console.warn('Gemini multimodal keyframe tagging skipped or unavailable:', err);
  }
  return result;
}

export async function processUploadedCampusVideo(params: {
  fileBuffer: Buffer;
  originalFilename: string;
  intervalSec: number;
  uploadedByUid: string;
}) {
  const { fileBuffer, originalFilename, intervalSec, uploadedByUid } = params;
  const safeInterval = Math.min(10, Math.max(0.5, intervalSec || 1.5));
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ait-video-'));
  const ext = path.extname(originalFilename || '.mp4') || '.mp4';
  const inputVideoPath = path.join(tmpDir, `upload${ext}`);
  const jpgPattern = path.join(tmpDir, 'frame_%04d.jpg');
  const rawPattern = path.join(tmpDir, 'raw_%04d.rgb');

  const errors: string[] = [];

  try {
    await fs.writeFile(inputVideoPath, fileBuffer);

    // 1. Probe metadata via ffprobe
    let durationSec = 0;
    let fps = 30;
    let resolution = 'unknown';

    try {
      const { stdout: probeOut } = await execFileAsync('ffprobe', [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height,r_frame_rate,duration:format=duration',
        '-of',
        'json',
        inputVideoPath,
      ]);
      const probe = JSON.parse(probeOut) as {
        streams?: Array<{ width?: number; height?: number; r_frame_rate?: string; duration?: string }>;
        format?: { duration?: string };
      };
      const stream = probe.streams?.[0];
      if (stream) {
        if (stream.width && stream.height) {
          resolution = `${stream.width}x${stream.height}`;
        }
        if (stream.r_frame_rate && stream.r_frame_rate.includes('/')) {
          const [num, den] = stream.r_frame_rate.split('/').map(Number);
          if (num > 0 && den > 0) fps = Math.round((num / den) * 10) / 10;
        }
        durationSec = Number(stream.duration || probe.format?.duration || 0);
      }
    } catch (err) {
      errors.push(`Metadata probe warning: ${err instanceof Error ? err.message : 'ffprobe failed'}`);
    }

    // 2. Extract JPEG thumbnails (max 36 frames) + cover-cropped 96x72 RGB24 raw descriptors at configurable interval
    const vfScaleJpg = `fps=1/${safeInterval},scale=480:-2`;
    const vfScaleRaw = `fps=1/${safeInterval},crop='if(gt(iw/ih,${DESCRIPTOR_WIDTH}/${DESCRIPTOR_HEIGHT}),ih*${DESCRIPTOR_WIDTH}/${DESCRIPTOR_HEIGHT},iw)':'if(gt(iw/ih,${DESCRIPTOR_WIDTH}/${DESCRIPTOR_HEIGHT}),ih,iw*${DESCRIPTOR_HEIGHT}/${DESCRIPTOR_WIDTH})':(iw-ow)/2:(ih-oh)/2,scale=${DESCRIPTOR_WIDTH}:${DESCRIPTOR_HEIGHT}:flags=bilinear`;

    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      inputVideoPath,
      '-vf',
      vfScaleJpg,
      '-frames:v',
      '36',
      '-q:v',
      '4',
      jpgPattern,
    ]);

    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      inputVideoPath,
      '-vf',
      vfScaleRaw,
      '-frames:v',
      '36',
      '-pix_fmt',
      'rgb24',
      '-f',
      'image2',
      rawPattern,
    ]);

    const files = (await fs.readdir(tmpDir)).sort();
    const jpgFiles = files.filter((f) => f.startsWith('frame_') && f.endsWith('.jpg'));
    const rawFiles = files.filter((f) => f.startsWith('raw_') && f.endsWith('.rgb'));

    const extractedFrames: ExtractedRawFrame[] = [];
    for (let i = 0; i < jpgFiles.length; i++) {
      const jpgPath = path.join(tmpDir, jpgFiles[i]);
      const rawPath = rawFiles[i] ? path.join(tmpDir, rawFiles[i]) : null;
      const jpgBuf = await fs.readFile(jpgPath);
      const jpegBase64 = jpgBuf.toString('base64');

      let descriptor: number[] = [];
      let sharpnessScore = 0;
      let isBlurry = false;

      if (rawPath) {
        const rawBuf = await fs.readFile(rawPath);
        if (rawBuf.length >= DESCRIPTOR_WIDTH * DESCRIPTOR_HEIGHT * 3) {
          const descRes = computeDescriptorFromPixels(rawBuf, DESCRIPTOR_WIDTH, DESCRIPTOR_HEIGHT, 3);
          descriptor = descRes.descriptor;
          sharpnessScore = descRes.quality.sharpnessScore;
          isBlurry = descRes.quality.isBlurry;
        }
      }

      extractedFrames.push({
        frameNumber: i + 1,
        timestampSec: Math.round(i * safeInterval * 10) / 10,
        jpegBase64,
        descriptor,
        sharpnessScore,
        isBlurry,
      });
    }

    if (durationSec === 0 && extractedFrames.length > 0) {
      durationSec = Math.round(extractedFrames.length * safeInterval * 10) / 10;
    }

    // 3. Filter blurry & duplicate frames, detect scene changes & turns
    let filteredBlurryFrames = 0;
    let filteredDuplicateFrames = 0;
    let detectedTurns = 0;

    const selectedKeyframes: Array<{
      frameNumber: number;
      timestampSec: number;
      sharpnessScore: number;
      sceneDelta: number;
      isTurnCandidate: boolean;
      jpegBase64: string;
      descriptor: number[];
    }> = [];

    let lastAcceptedDescriptor: number[] | null = null;

    for (const frame of extractedFrames) {
      if (frame.isBlurry && extractedFrames.length > 3) {
        filteredBlurryFrames++;
        continue;
      }

      if (lastAcceptedDescriptor && frame.descriptor.length > 0) {
        const sim = cosineSimilarity(lastAcceptedDescriptor, frame.descriptor);
        const delta = Math.round((1 - sim) * 1000) / 1000;
        if (sim > 0.985) {
          filteredDuplicateFrames++;
          continue;
        }
        const isTurnCandidate = delta >= 0.08;
        if (isTurnCandidate) detectedTurns++;

        selectedKeyframes.push({
          frameNumber: frame.frameNumber,
          timestampSec: frame.timestampSec,
          sharpnessScore: frame.sharpnessScore,
          sceneDelta: delta,
          isTurnCandidate,
          jpegBase64: frame.jpegBase64,
          descriptor: frame.descriptor,
        });
        lastAcceptedDescriptor = frame.descriptor;
      } else {
        selectedKeyframes.push({
          frameNumber: frame.frameNumber,
          timestampSec: frame.timestampSec,
          sharpnessScore: frame.sharpnessScore,
          sceneDelta: 1,
          isTurnCandidate: false,
          jpegBase64: frame.jpegBase64,
          descriptor: frame.descriptor,
        });
        lastAcceptedDescriptor = frame.descriptor;
      }
    }

    // 4. Match keyframes against verified reference descriptors + multimodal Gemini identification
    const [allLocations, verifiedRefs] = await Promise.all([
      db.select().from(campusLocations),
      getVerifiedLandmarks(),
    ]);
    const locationById = new Map(allLocations.map((l) => [l.id, l]));

    const aiHints = await analyzeKeyframesWithGemini(
      selectedKeyframes.map((k) => ({
        frameNumber: k.frameNumber,
        timestampSec: k.timestampSec,
        isTurnCandidate: k.isTurnCandidate,
        jpegBase64: k.jpegBase64,
      })),
      allLocations.map((l) => ({
        id: l.id,
        name: l.name,
        category: l.category,
        nodeType: l.nodeType,
        walkable: l.walkable,
      })),
    );

    const identifiedLandmarks: VideoProcessingReport['identifiedLandmarks'] = [];
    const pathwaySegments: string[] = [];

    for (let idx = 0; idx < selectedKeyframes.length; idx++) {
      const kf = selectedKeyframes[idx];
      const hint = aiHints.get(kf.frameNumber);

      let matchedLoc = hint?.locationId ? locationById.get(hint.locationId) : undefined;
      let confidence = hint?.confidence ?? 0;
      let suggestedName = hint?.observation ?? '';

      // Also check strong descriptor similarity against verified official AIT landmarks
      if (!matchedLoc && kf.descriptor.length > 0 && verifiedRefs.length > 0) {
        let bestRefScore = -1;
        let secondRefScore = -1;
        let bestRefLocId: number | null = null;
        for (const ref of verifiedRefs) {
          if (!Array.isArray(ref.descriptor) || ref.descriptor.length === 0) continue;
          const sim = cosineSimilarity(kf.descriptor, ref.descriptor);
          if (sim > bestRefScore) {
            if (bestRefLocId !== ref.locationId) secondRefScore = bestRefScore;
            bestRefScore = sim;
            bestRefLocId = ref.locationId;
          } else if (ref.locationId !== bestRefLocId && sim > secondRefScore) {
            secondRefScore = sim;
          }
        }
        if (bestRefLocId && bestRefScore >= 0.80 && bestRefScore - secondRefScore >= 0.09) {
          matchedLoc = locationById.get(bestRefLocId);
          confidence = Math.round(bestRefScore * 1000) / 1000;
        }
      }

      if (matchedLoc) {
        suggestedName = matchedLoc.name;
      } else {
        suggestedName =
          suggestedName ||
          (kf.isTurnCandidate
            ? `Unassigned Pathway Turn #${kf.frameNumber}`
            : `Unassigned Walkway Frame #${kf.frameNumber}`);
        confidence = Math.min(confidence || 0.25, 0.45);
      }

      const imageDataUrl = `data:image/jpeg;base64,${kf.jpegBase64}`;
      let landmarkImageId: number | undefined;

      // Only insert landmarkImages row when a real campus node was matched (never falsely tag mid-walkway frames as Main Entrance)
      if (matchedLoc) {
        const inserted = await db
          .insert(landmarkImages)
          .values({
            locationId: matchedLoc.id,
            label: `${suggestedName} (${kf.timestampSec}s)`,
            folderCategory: 'Other verified facilities',
            imageDataUrl,
            descriptor: kf.descriptor,
            sourceType: 'video_keyframe',
            sourceUrl: `video://${originalFilename || 'campus-walk.mp4'}#t=${kf.timestampSec}s`,
            verificationStatus: 'UNVERIFIED',
            isExteriorLandmark: true,
            videoTimestampSec: kf.timestampSec,
            frameNumber: kf.frameNumber,
            confidenceThreshold: 0.72,
            verified: false, // Requires explicit administrator approval before live localization!
            uploadedByUid,
          })
          .returning();
        landmarkImageId = inserted[0]?.id;
      }

      identifiedLandmarks.push({
        frameNumber: kf.frameNumber,
        timestampSec: kf.timestampSec,
        sharpnessScore: kf.sharpnessScore,
        sceneDelta: kf.sceneDelta,
        isTurnCandidate: kf.isTurnCandidate,
        suggestedLocationId: matchedLoc?.id ?? null,
        suggestedLocationName: suggestedName,
        confidence,
        landmarkImageId,
        imageDataUrl,
      });

      pathwaySegments.push(
        `t=${kf.timestampSec}s · ${suggestedName}${kf.isTurnCandidate ? ' (Scene Turn Detected)' : ''}`,
      );
    }

    const report: VideoProcessingReport = {
      durationSec: Math.round(durationSec * 10) / 10,
      fps,
      resolution,
      totalExtractedFrames: extractedFrames.length,
      filteredBlurryFrames,
      filteredDuplicateFrames,
      selectedKeyframes: selectedKeyframes.length,
      detectedTurns,
      identifiedLandmarks,
      pathwaySegments,
      errors,
    };

    const [job] = await db
      .insert(videoProcessingJobs)
      .values({
        filename: originalFilename || 'campus-walk.mp4',
        durationSec: report.durationSec,
        totalExtractedFrames: report.totalExtractedFrames,
        selectedKeyframes: report.selectedKeyframes,
        detectedTurns: report.detectedTurns,
        reportJson: report as unknown as Record<string, unknown>,
        status: 'pending_review',
        uploadedByUid,
      })
      .returning();

    return { job, report };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
