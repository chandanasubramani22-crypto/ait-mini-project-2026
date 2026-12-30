import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { db } from '../db/index.ts';
import { campusLocations } from '../db/schema.ts';
import { getVerifiedLandmarks } from '../db/campusRepository.ts';
import { computeDetailedSimilarity } from '../shared/visionMatcher.ts';
import type { VisionMatchCandidate, VisionRecognitionResult } from '../shared/types.ts';

interface GeminiVisionDecision {
  isCampusLandmark: boolean;
  matchedLocationId: number | null;
  confidence: number;
  observedSignboardText: string;
  visualEvidence: string;
}

async function readReferenceImageBase64(refUrl: string): Promise<{ mimeType: string; data: string } | null> {
  try {
    const dataMatch = refUrl.match(/^data:(image\/\w+);base64,(.+)$/);
    if (dataMatch) {
      // Skip oversized inline payloads so multimodal recognition stays responsive
      if (dataMatch[2].length > 360_000) return null;
      return { mimeType: dataMatch[1], data: dataMatch[2] };
    }
    if (!refUrl.startsWith('/assets/')) return null;
    const fullPath = path.resolve(process.cwd(), 'public', refUrl.replace(/^\/+/, ''));
    const bytes = await fs.readFile(fullPath);
    if (bytes.length > 260_000) return null;
    const ext = path.extname(fullPath).toLowerCase();
    const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    return { mimeType, data: bytes.toString('base64') };
  } catch {
    return null;
  }
}

let aiRateLimitCooldownUntilMs = 0;

export async function identifyCameraFrame(params: {
  descriptor: number[];
  qualityIssues: string[];
  imageBase64?: string;
  useAiSignboardAssist?: boolean;
}): Promise<VisionRecognitionResult> {
  const { descriptor, qualityIssues, imageBase64, useAiSignboardAssist = true } = params;
  const now = Date.now();

  if (qualityIssues.length > 0) {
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
        'No verified landmark reference photographs are registered yet. Upload and approve campus images in Admin Studio, or use Demo Mode to test navigation.',
      qualityIssues: [],
      candidates: [],
      frameTimestamp: now,
    };
  }

  // Stage 1: Multi-scale illumination-invariant structural + chromatic descriptor scoring
  const scored: Array<VisionMatchCandidate & { fineHog: number }> = [];
  for (const lm of verifiedLandmarks) {
    if (!Array.isArray(lm.descriptor) || lm.descriptor.length === 0) continue;
    const detail = computeDetailedSimilarity(descriptor, lm.descriptor);
    scored.push({
      landmarkId: lm.id,
      locationId: lm.locationId,
      locationName: lm.locationName,
      label: lm.label,
      similarity: Math.round(detail.score * 1000) / 1000,
      imageDataUrl: lm.imageDataUrl,
      fineHog: detail.fineHog,
    });
  }

  scored.sort((a, b) => b.similarity - a.similarity);

  const bestPerLocation = new Map<number, VisionMatchCandidate & { fineHog: number }>();
  for (const item of scored) {
    if (!bestPerLocation.has(item.locationId)) {
      bestPerLocation.set(item.locationId, item);
    }
  }
  const rankedCandidates = Array.from(bestPerLocation.values()).slice(0, 4);
  const topCandidates: VisionMatchCandidate[] = rankedCandidates.map(({ fineHog: _f, ...rest }) => rest);
  const top = rankedCandidates[0];
  const second = rankedCandidates[1];
  const margin = top && second ? Math.round((top.similarity - second.similarity) * 1000) / 1000 : top ? 1 : 0;

  // Empirically calibrated against all 18 active ground-level refs, excluded aerial/interior photos,
  // cross-building false-positive ceiling (0.707), lighting shifts, and portrait mobile crops.
  // Verified requires high overall score, clear lead margin over the runner-up, and structural HOG agreement.
  const LOCAL_VERIFY_MIN_SCORE = 0.80;
  const LOCAL_VERIFY_MIN_MARGIN = 0.09;
  const LOCAL_VERIFY_MIN_HOG = 0.45;

  const isAmbiguousTopTwo = Boolean(
    top && second && top.similarity >= 0.65 && margin < LOCAL_VERIFY_MIN_MARGIN,
  );
  const strongDescriptorVerify = Boolean(
    top &&
      top.similarity >= 0.82 &&
      margin >= 0.10 &&
      top.fineHog >= 0.50,
  );

  // Stage 2: Multimodal Gemini Vision building + signboard verification (skipped on exact local match or during 429 cooldown)
  let aiDecision: GeminiVisionDecision | null = null;
  let aiErrorHint: string | undefined;

  const recognizableLocations = allLocations.filter(
    (l) => l.walkable || l.slug === 'play-ground' || l.slug === 'check-dam',
  );
  const locationById = new Map(recognizableLocations.map((l) => [l.id, l]));

  const aiCoolingDown = Date.now() < aiRateLimitCooldownUntilMs;
  if (aiCoolingDown && useAiSignboardAssist) {
    aiErrorHint = 'Using fast local landmark matching while visual AI cooldown resets.';
  }

  if (!strongDescriptorVerify && !aiCoolingDown && useAiSignboardAssist && imageBase64 && process.env['GEMINI_API_KEY']) {
    try {
      const ai = new GoogleGenAI({
        apiKey: process.env['GEMINI_API_KEY'],
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const mimeMatch = imageBase64.match(/^data:(image\/\w+);base64,/);
      const frameMime = mimeMatch?.[1] || 'image/jpeg';
      const cleanB64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');

      const catalogLines = recognizableLocations
        .map((l) => `ID ${l.id}: ${l.name} [${l.category}]`)
        .join('\n');

      const inputBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
      > = [
        {
          type: 'text',
          text:
            `Identify the AIT Chikkamagaluru building, entrance gate, signboard, or campus landmark in the FIRST image. ` +
            `Ignore non-campus scenes (indoor rooms, walls, people, laptops). Return ID 0 if unclear.\n\n` +
            `CATALOG:\n${catalogLines}`,
        },
        { type: 'image', mime_type: frameMime, data: cleanB64 },
      ];

      // Attach only the single closest compact verified reference photo to keep response latency low
      if (topCandidates[0]) {
        const refImg = await readReferenceImageBase64(topCandidates[0].imageDataUrl);
        if (refImg) {
          inputBlocks.push({
            type: 'text',
            text: `Closest Reference (ID ${topCandidates[0].locationId}: ${topCandidates[0].locationName}):`,
          });
          inputBlocks.push({
            type: 'image',
            mime_type: refImg.mimeType,
            data: refImg.data,
          });
        }
      }

      const aiPromise = ai.interactions.create({
        model: 'gemini-helium',
        input: inputBlocks,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              isCampusLandmark: {
                type: 'boolean',
                description:
                  'True only if the first image genuinely shows an AIT Chikkamagaluru building, signboard, or campus landmark.',
              },
              matchedLocationId: {
                type: 'integer',
                description:
                  'Exact numeric ID from the catalog if matched, or 0 if unknown or not an AIT landmark.',
              },
              confidence: {
                type: 'number',
                description: 'Confidence score from 0.0 to 1.0.',
              },
              observedSignboardText: {
                type: 'string',
                description: 'Any signboard or building text visible in the frame, or empty string.',
              },
              visualEvidence: {
                type: 'string',
                description: 'Concise 1-sentence explanation of visual cues or why unrecognized.',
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
        aiRateLimitCooldownUntilMs = Date.now() + 30_000;
        aiErrorHint = 'Visual AI responded slowly — using fast local landmark matching.';
      } else if (/429|rate limit|RESOURCE_EXHAUSTED/i.test(msg)) {
        aiRateLimitCooldownUntilMs = Date.now() + 60_000;
        aiErrorHint = 'Visual AI rate limit reached — using fast local reference descriptor matching.';
      } else if (/403|API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
        aiErrorHint = 'Visual AI unavailable (check API key in Settings > Secrets) — using local descriptor matching.';
      } else {
        aiErrorHint = 'Visual signboard assist temporarily unavailable; using local feature descriptor match.';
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

    if (aiDecision.isCampusLandmark && aiDecision.matchedLocationId && aiDecision.confidence >= 0.7) {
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
        message: `Location verified: ${matchedLoc.name}`,
        qualityIssues: [],
        candidates: mergedCandidates,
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
        message: `Location verified via reference descriptor: ${top.locationName}`,
        qualityIssues: [],
        candidates: topCandidates,
        aiSignboardHint: hintText || undefined,
        frameTimestamp: now,
      };
    }

    if (aiDecision.isCampusLandmark && aiDecision.matchedLocationId && aiDecision.confidence >= 0.45) {
      const matchedLoc = locationById.get(aiDecision.matchedLocationId)!;
      return {
        status: 'uncertain',
        detectedLocationId: matchedLoc.id,
        detectedLocationName: matchedLoc.name,
        confidence: Math.round(aiDecision.confidence * 1000) / 1000,
        message: `Possible match: ${matchedLoc.name}. Capture a clearer view of the entrance or signboard to verify.`,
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
        'Unable to identify an AIT Chikkamagaluru building or landmark in this view. Point at a building facade or signboard.',
      qualityIssues: [],
      candidates: topCandidates,
      aiSignboardHint: hintText || undefined,
      frameTimestamp: now,
    };
  }

  // Local descriptor-only matching (zero Gemini API quota consumed during automatic scanning)
  if (
    top &&
    (strongDescriptorVerify ||
      (top.similarity >= LOCAL_VERIFY_MIN_SCORE &&
        margin >= LOCAL_VERIFY_MIN_MARGIN &&
        top.fineHog >= LOCAL_VERIFY_MIN_HOG))
  ) {
    return {
      status: 'verified',
      detectedLocationId: top.locationId,
      detectedLocationName: top.locationName,
      confidence: top.similarity,
      message: `Location verified: ${top.locationName}`,
      qualityIssues: [],
      candidates: topCandidates,
      aiSignboardHint: aiErrorHint,
      frameTimestamp: now,
    };
  }

  // Never guess when two locations score closely or confidence is insufficient — return UNKNOWN clearly.
  const unknownReason = isAmbiguousTopTwo && top && second
    ? `Location not recognized — ambiguous view between ${top.locationName} (${Math.round(top.similarity * 100)}%) and ${second.locationName} (${Math.round(second.similarity * 100)}%). Frame a clearer building facade or signboard.`
    : 'Location not recognized — point steadily toward a verified AIT building facade or signboard (landscape framing gives the best match).';

  return {
    status: 'unknown',
    detectedLocationId: null,
    detectedLocationName: null,
    confidence: top ? top.similarity : 0,
    message: unknownReason,
    qualityIssues: [],
    candidates: topCandidates,
    aiSignboardHint: aiErrorHint,
    frameTimestamp: now,
  };
}
