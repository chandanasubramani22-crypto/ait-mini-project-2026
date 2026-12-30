import { execFile } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
import { db } from '../db/index.ts';
import { campusLocations } from '../db/schema.ts';
import { getVerifiedLandmarks } from '../db/campusRepository.ts';
import { computeDetailedSimilarity } from '../shared/visionMatcher.ts';
import type { VisionMatchCandidate, VisionRecognitionResult } from '../shared/types.ts';

const execFileAsync = promisify(execFile);

interface GeminiVisionDecision {
  isCampusLandmark: boolean;
  matchedLocationId: number | null;
  confidence: number;
  observedSignboardText: string;
  visualEvidence: string;
}

interface TrainedPrototypeEntry {
  slug: string;
  label: string;
  source: 'official_photo' | 'real_video' | 'animated_video';
  d: number[];
}

interface TrainedIndexFile {
  version: number;
  totalPrototypes: number;
  prototypes: TrainedPrototypeEntry[];
}

let cachedTrainedIndex: TrainedPrototypeEntry[] | null = null;
function loadTrainedPrototypes(): TrainedPrototypeEntry[] {
  if (cachedTrainedIndex !== null) return cachedTrainedIndex;
  try {
    const filePath = path.resolve(process.cwd(), 'src/server/data/aitTrainedIndex.json');
    if (!fsSync.existsSync(filePath)) {
      cachedTrainedIndex = [];
      return cachedTrainedIndex;
    }
    const raw = JSON.parse(fsSync.readFileSync(filePath, 'utf8')) as TrainedIndexFile;
    cachedTrainedIndex = Array.isArray(raw.prototypes) ? raw.prototypes : [];
  } catch {
    cachedTrainedIndex = [];
  }
  return cachedTrainedIndex;
}

const refThumbCache = new Map<string, { mimeType: string; data: string }>();

async function readReferenceImageBase64(
  refUrl: string,
): Promise<{ mimeType: string; data: string } | null> {
  const cached = refThumbCache.get(refUrl);
  if (cached) return cached;

  try {
    const dataMatch = refUrl.match(/^data:(image\/\w+);base64,(.+)$/);
    if (dataMatch) {
      if (dataMatch[2].length > 500_000) return null;
      const entry = { mimeType: dataMatch[1], data: dataMatch[2] };
      refThumbCache.set(refUrl, entry);
      return entry;
    }
    if (!refUrl.startsWith('/assets/')) return null;
    const fullPath = path.resolve(process.cwd(), 'public', refUrl.replace(/^\/+/, ''));
    const bytes = await fs.readFile(fullPath);

    // Resize large reference photos cleanly to ~560px JPEG so we never drop real campus landmarks
    if (bytes.length > 180_000) {
      try {
        const { stdout } = await execFileAsync(
          'ffmpeg',
          [
            '-v',
            'error',
            '-i',
            fullPath,
            '-vf',
            'scale=560:-2',
            '-q:v',
            '5',
            '-frames:v',
            '1',
            '-f',
            'image2pipe',
            '-vcodec',
            'mjpeg',
            'pipe:1',
          ],
          { encoding: 'buffer', maxBuffer: 2 * 1024 * 1024 } as unknown as {
            encoding: 'buffer';
            maxBuffer: number;
          },
        );
        const buf = stdout as unknown as Buffer;
        if (Buffer.isBuffer(buf) && buf.length > 1000) {
          const entry = { mimeType: 'image/jpeg', data: buf.toString('base64') };
          refThumbCache.set(refUrl, entry);
          return entry;
        }
      } catch {
        // Fallback to raw bytes if ffmpeg fails
      }
    }

    if (bytes.length > 600_000) return null;
    const ext = path.extname(fullPath).toLowerCase();
    const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const entry = { mimeType, data: bytes.toString('base64') };
    refThumbCache.set(refUrl, entry);
    return entry;
  } catch {
    return null;
  }
}

let aiRateLimitCooldownUntilMs = 0;

export async function identifyCameraFrame(params: {
  descriptor: number[];
  altDescriptors?: number[][];
  qualityIssues: string[];
  imageBase64?: string;
  useAiSignboardAssist?: boolean;
}): Promise<VisionRecognitionResult> {
  const {
    descriptor,
    altDescriptors = [],
    qualityIssues,
    imageBase64,
    useAiSignboardAssist = true,
  } = params;
  const now = Date.now();

  const hasSevereExposureIssue = qualityIssues.some((q) =>
    /low light|overexposed/i.test(q),
  );
  // Only hard-reject completely unusable dark/glare frames; still attempt recognition on slightly soft phone photos
  if (hasSevereExposureIssue && !imageBase64) {
    return {
      status: 'poor_quality',
      detectedLocationId: null,
      detectedLocationName: null,
      confidence: 0,
      message: qualityIssues.join(' '),
      qualityIssues,
      candidates: [],
      frameTimestamp: now,
    };
  }

  const [verifiedLandmarks, allLocations] = await Promise.all([
    getVerifiedLandmarks(),
    db.select().from(campusLocations),
  ]);

  if (verifiedLandmarks.length === 0) {
    return {
      status: 'no_reference_database',
      detectedLocationId: null,
      detectedLocationName: null,
      confidence: 0,
      message:
        'No verified landmark reference photographs are registered yet. Upload and approve campus images in Admin Studio.',
      qualityIssues: [],
      candidates: [],
      frameTimestamp: now,
    };
  }

  // Stage 1: Multi-crop, multi-view k-NN matching across verified DB landmarks + 368 trained AIT video/photo prototypes
  const probeDescriptors = [
    descriptor,
    ...altDescriptors.filter((d) => Array.isArray(d) && d.length === descriptor.length).slice(0, 4),
  ];

  const locationBySlug = new Map(allLocations.map((l) => [l.slug, l]));
  const dbImageByLocation = new Map<number, string>();
  const dbLandmarkIdByLocation = new Map<number, number>();

  interface ScoredPrototype {
    locationId: number;
    locationName: string;
    landmarkId: number;
    label: string;
    imageDataUrl: string;
    score: number;
    fineHog: number;
    source: 'db' | 'official_photo' | 'real_video' | 'animated_video';
  }

  const allScored: ScoredPrototype[] = [];

  for (const lm of verifiedLandmarks) {
    if (!Array.isArray(lm.descriptor) || lm.descriptor.length === 0) continue;
    if (!dbImageByLocation.has(lm.locationId) && lm.imageDataUrl) {
      dbImageByLocation.set(lm.locationId, lm.imageDataUrl);
      dbLandmarkIdByLocation.set(lm.locationId, lm.id);
    }
    let bestDetail = computeDetailedSimilarity(probeDescriptors[0], lm.descriptor);
    for (let i = 1; i < probeDescriptors.length; i++) {
      const altDetail = computeDetailedSimilarity(probeDescriptors[i], lm.descriptor);
      if (altDetail.score > bestDetail.score) bestDetail = altDetail;
    }
    allScored.push({
      landmarkId: lm.id,
      locationId: lm.locationId,
      locationName: lm.locationName,
      label: lm.label,
      score: bestDetail.score,
      imageDataUrl: lm.imageDataUrl,
      fineHog: bestDetail.fineHog,
      source: 'db',
    });
  }

  // Score against the trained multi-angle AIT video & photo gallery
  const trainedPrototypes = loadTrainedPrototypes();
  for (const proto of trainedPrototypes) {
    const loc = locationBySlug.get(proto.slug);
    if (!loc || !Array.isArray(proto.d) || proto.d.length !== descriptor.length) continue;
    let bestDetail = computeDetailedSimilarity(probeDescriptors[0], proto.d);
    for (let i = 1; i < probeDescriptors.length; i++) {
      const altDetail = computeDetailedSimilarity(probeDescriptors[i], proto.d);
      if (altDetail.score > bestDetail.score) bestDetail = altDetail;
    }
    allScored.push({
      landmarkId: dbLandmarkIdByLocation.get(loc.id) ?? -loc.id,
      locationId: loc.id,
      locationName: loc.name,
      label: proto.label,
      score: bestDetail.score,
      imageDataUrl: dbImageByLocation.get(loc.id) ?? '',
      fineHog: bestDetail.fineHog,
      source: proto.source,
    });
  }

  // Aggregate top-K scores per location (k-NN voting suppresses 1-frame false matches)
  const groupedByLoc = new Map<number, ScoredPrototype[]>();
  for (const item of allScored) {
    const arr = groupedByLoc.get(item.locationId);
    if (arr) arr.push(item);
    else groupedByLoc.set(item.locationId, [item]);
  }

  const rankedCandidates: Array<VisionMatchCandidate & { fineHog: number; rawBest: number }> = [];
  for (const [locationId, items] of groupedByLoc.entries()) {
    items.sort((a, b) => b.score - a.score);
    const topItem = items[0];
    const topK = items.slice(0, Math.min(3, items.length));
    const topKMean = topK.reduce((sum, x) => sum + x.score, 0) / topK.length;
    // Strongest match anchors exact view; top-3 mean boosts genuine multi-angle buildings
    const aggregated =
      items.length >= 3
        ? 0.72 * topItem.score + 0.28 * topKMean
        : topItem.score * 0.94;
    rankedCandidates.push({
      landmarkId: topItem.landmarkId,
      locationId,
      locationName: topItem.locationName,
      label: topItem.label,
      similarity: Math.round(Math.min(1, aggregated) * 1000) / 1000,
      imageDataUrl: topItem.imageDataUrl || dbImageByLocation.get(locationId) || '',
      fineHog: topItem.fineHog,
      rawBest: topItem.score,
    });
  }

  rankedCandidates.sort((a, b) => b.similarity - a.similarity);
  const topFour = rankedCandidates.slice(0, 4);
  const scored = allScored.map((s) => ({
    landmarkId: s.landmarkId,
    locationId: s.locationId,
    locationName: s.locationName,
    label: s.label,
    similarity: Math.round(s.score * 1000) / 1000,
    imageDataUrl: s.imageDataUrl,
    fineHog: s.fineHog,
  }));
  const topCandidates: VisionMatchCandidate[] = topFour.map(
    ({ fineHog: _f, rawBest: _rb, ...rest }) => rest,
  );
  const top = topFour[0];
  const second = topFour[1];
  const margin =
    top && second ? Math.round((top.similarity - second.similarity) * 1000) / 1000 : top ? 1 : 0;

  const LOCAL_VERIFY_MIN_SCORE = 0.72;
  const LOCAL_VERIFY_MIN_MARGIN = 0.06;
  const LOCAL_VERIFY_MIN_HOG = 0.36;
  const LOCAL_UNCERTAIN_MIN_SCORE = 0.56;

  const strongDescriptorVerify = Boolean(
    top &&
      (top.similarity >= LOCAL_VERIFY_MIN_SCORE || top.rawBest >= 0.88) &&
      margin >= LOCAL_VERIFY_MIN_MARGIN &&
      top.fineHog >= LOCAL_VERIFY_MIN_HOG,
  );
  const moderateDescriptorMatch = Boolean(
    top && top.similarity >= LOCAL_UNCERTAIN_MIN_SCORE,
  );

  // Stage 2: Multimodal Gemini Vision building + signboard comparison against top 4 real references
  let aiDecision: GeminiVisionDecision | null = null;
  let aiErrorHint: string | undefined;

  const recognizableLocations = allLocations.filter(
    (l) => l.walkable || l.slug === 'play-ground' || l.slug === 'check-dam',
  );
  const locationById = new Map(recognizableLocations.map((l) => [l.id, l]));

  const apiKeyPresent = Boolean(process.env['GEMINI_API_KEY']);
  const aiCoolingDown = Date.now() < aiRateLimitCooldownUntilMs;

  if (!apiKeyPresent && useAiSignboardAssist && !strongDescriptorVerify) {
    aiErrorHint =
      'Showing closest visual matches from the local AIT reference dataset (attach GEMINI_API_KEY on the server to enable AI signboard & multi-angle recognition).';
  } else if (aiCoolingDown && useAiSignboardAssist) {
    aiErrorHint = 'Using fast local landmark matching while visual AI resets.';
  }

  if (
    !strongDescriptorVerify &&
    !aiCoolingDown &&
    useAiSignboardAssist &&
    imageBase64 &&
    apiKeyPresent
  ) {
    try {
      const ai = new GoogleGenAI({
        apiKey: process.env['GEMINI_API_KEY'],
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const mimeMatch = imageBase64.match(/^data:(image\/\w+);base64,/);
      const frameMime = mimeMatch?.[1] || 'image/jpeg';
      const cleanB64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');

      const catalogLines = recognizableLocations
        .map((l) => {
          const extras = [
            l.altName,
            l.buildingCode,
            ...(l.departments ?? []).slice(0, 3),
          ]
            .filter(Boolean)
            .join(', ');
          return `ID ${l.id}: ${l.name} [${l.category}]${extras ? ` — ${extras}` : ''}`;
        })
        .join('\n');

      const inputBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
      > = [
        {
          type: 'text',
          text:
            `You are identifying a building, gate, signboard, or exterior landmark at Adichunchanagiri Institute of Technology (AIT), Chikkamagaluru.\n` +
            `Examine the FIRST image carefully — read ALL visible text on signboards/facades (e.g. "AIT", "Department of HRD", "AIML", "CANTEEN", "AIBM", "Library", "D Block", "BGS", "Robotics", "Jai Sri Gurudev", "NCC") and compare its architecture with the attached reference photos.\n` +
            `If the photo shows a real building/landmark from the catalog below, return its exact ID and confidence (0.0-1.0). Ignore non-campus scenes (indoor rooms, laptops, selfies). Return ID 0 if genuinely unidentifiable.\n\n` +
            `AIT CAMPUS CATALOG:\n${catalogLines}`,
        },
        { type: 'image', mime_type: frameMime, data: cleanB64 },
      ];

      // Attach up to 4 top candidate reference photos (compressed) for reliable visual comparison
      const refResults = await Promise.all(
        topCandidates.slice(0, 4).map(async (cand) => ({
          cand,
          img: await readReferenceImageBase64(cand.imageDataUrl),
        })),
      );
      for (const { cand, img } of refResults) {
        if (!img) continue;
        inputBlocks.push({
          type: 'text',
          text: `Reference (ID ${cand.locationId}: ${cand.locationName} — ${cand.label}):`,
        });
        inputBlocks.push({
          type: 'image',
          mime_type: img.mimeType,
          data: img.data,
        });
      }

      const aiPromise = ai.interactions.create({
        model: 'gemini-helium',
        input: inputBlocks,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              isCampusLandmark: {
                type: 'boolean',
                description:
                  'True only if the first image shows an AIT Chikkamagaluru building, gate, signboard, or exterior campus landmark.',
              },
              matchedLocationId: {
                type: 'integer',
                description:
                  'Exact numeric ID from the AIT catalog if matched, or 0 if unknown or not an AIT landmark.',
              },
              confidence: {
                type: 'number',
                description: 'Confidence score from 0.0 to 1.0.',
              },
              observedSignboardText: {
                type: 'string',
                description: 'Exact signboard or building text visible in the frame, or empty string.',
              },
              visualEvidence: {
                type: 'string',
                description: 'Concise 1-sentence explanation of visual/architectural match or why unrecognized.',
              },
            },
            required: [
              'isCampusLandmark',
              'matchedLocationId',
              'confidence',
              'observedSignboardText',
              'visualEvidence',
            ],
          },
        },
      });

      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const interaction = await Promise.race([
        aiPromise,
        new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(() => reject(new Error('Visual AI timeout')), 25000);
        }),
      ]).finally(() => {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      });

      const rawJson = interaction.output_text?.trim();
      if (rawJson) {
        const parsed = JSON.parse(rawJson) as GeminiVisionDecision;
        aiDecision = {
          isCampusLandmark: Boolean(parsed.isCampusLandmark),
          matchedLocationId:
            typeof parsed.matchedLocationId === 'number' &&
            parsed.matchedLocationId > 0 &&
            locationById.has(parsed.matchedLocationId)
              ? parsed.matchedLocationId
              : null,
          confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
          observedSignboardText: String(parsed.observedSignboardText || '').trim(),
          visualEvidence: String(parsed.visualEvidence || '').trim(),
        };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/timeout/i.test(msg)) {
        aiRateLimitCooldownUntilMs = Date.now() + 25_000;
        aiErrorHint = 'Visual AI responded slowly — showing local landmark matches.';
      } else if (/429|rate limit|RESOURCE_EXHAUSTED/i.test(msg)) {
        aiRateLimitCooldownUntilMs = Date.now() + 60_000;
        aiErrorHint = 'Visual AI rate limit reached — showing local landmark matches.';
      } else if (/403|API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
        aiErrorHint = 'Visual AI unavailable (check API key in Settings > Secrets) — showing local matches.';
      } else {
        aiErrorHint = 'Visual signboard assist temporarily unavailable; showing local matches.';
      }
    }
  }

  if (aiDecision) {
    const hintText = [
      aiDecision.observedSignboardText ? `Signboard: "${aiDecision.observedSignboardText}".` : '',
      aiDecision.visualEvidence,
    ]
      .filter(Boolean)
      .join(' ');

    if (
      aiDecision.isCampusLandmark &&
      aiDecision.matchedLocationId &&
      aiDecision.confidence >= 0.65
    ) {
      const matchedLoc = locationById.get(aiDecision.matchedLocationId)!;
      const matchingCand = scored.find((c) => c.locationId === matchedLoc.id);
      const cleanMatchingCand = matchingCand
        ? (({ fineHog: _f, ...rest }) => rest)(matchingCand)
        : undefined;
      const mergedCandidates = cleanMatchingCand
        ? [cleanMatchingCand, ...topCandidates.filter((c) => c.locationId !== matchedLoc.id)].slice(0, 4)
        : topCandidates;

      return {
        status: 'verified',
        detectedLocationId: matchedLoc.id,
        detectedLocationName: matchedLoc.name,
        confidence: Math.round(aiDecision.confidence * 1000) / 1000,
        message: `Possible match: ${matchedLoc.name} — please confirm below.`,
        qualityIssues: [],
        candidates: mergedCandidates,
        aiSignboardHint: hintText || undefined,
        frameTimestamp: now,
      };
    }

    if (
      aiDecision.isCampusLandmark &&
      aiDecision.matchedLocationId &&
      aiDecision.confidence >= 0.38
    ) {
      const matchedLoc = locationById.get(aiDecision.matchedLocationId)!;
      return {
        status: 'uncertain',
        detectedLocationId: matchedLoc.id,
        detectedLocationName: matchedLoc.name,
        confidence: Math.round(aiDecision.confidence * 1000) / 1000,
        message: `Closest match: ${matchedLoc.name}. Please confirm or select manually.`,
        qualityIssues: [],
        candidates: topCandidates,
        aiSignboardHint: hintText || undefined,
        frameTimestamp: now,
      };
    }

    return {
      status: 'unknown',
      detectedLocationId: null,
      detectedLocationName: null,
      confidence: Math.round(aiDecision.confidence * 1000) / 1000,
      message:
        aiDecision.visualEvidence ||
        'Could not confidently match this photo to an AIT landmark. Try a clearer view of the building front or signboard.',
      qualityIssues: [],
      candidates: topCandidates,
      aiSignboardHint: hintText || undefined,
      frameTimestamp: now,
    };
  }

  if (strongDescriptorVerify && top) {
    return {
      status: 'verified',
      detectedLocationId: top.locationId,
      detectedLocationName: top.locationName,
      confidence: top.similarity,
      message: `Strong match: ${top.locationName} — please confirm below.`,
      qualityIssues: [],
      candidates: topCandidates,
      aiSignboardHint: aiErrorHint,
      frameTimestamp: now,
    };
  }

  if (moderateDescriptorMatch && top) {
    const closeRunnerUp =
      second && top.similarity - second.similarity < 0.08
        ? ` or ${second.locationName}`
        : '';
    return {
      status: 'uncertain',
      detectedLocationId: top.locationId,
      detectedLocationName: top.locationName,
      confidence: top.similarity,
      message: `Closest match: ${top.locationName}${closeRunnerUp}. Please confirm the right spot below or pick manually.`,
      qualityIssues: [],
      candidates: topCandidates,
      aiSignboardHint: aiErrorHint,
      frameTimestamp: now,
    };
  }

  return {
    status: 'unknown',
    detectedLocationId: null,
    detectedLocationName: null,
    confidence: top ? top.similarity : 0,
    message:
      'Could not recognize this spot automatically. Upload a clear front view of a building or signboard, or choose your location manually on the map.',
    qualityIssues: [],
    candidates: topCandidates,
    aiSignboardHint: aiErrorHint,
    frameTimestamp: now,
  };
}
