/**
 * Multi-scale, illumination-invariant visual descriptor & landmark matching module.
 * Pure TypeScript so browser ImageData (RGBA) and server raw RGB24 buffers execute
 * the exact same algorithm identically.
 */

export interface ImageQualityMetrics {
  sharpnessScore: number; // Discrete Laplacian std-dev (0..100+)
  brightness: number; // Mean luminance (0..255)
  contrast: number; // Luminance std-dev (0..128)
  isBlurry: boolean;
  isLowLight: boolean;
  isOverexposed: boolean;
  issues: string[];
}

export interface FrameDescriptorResult {
  descriptor: number[];
  quality: ImageQualityMetrics;
}

export interface CoverCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** Canonical preprocessing resolution (exact 4:3 aspect ratio). */
export const DESCRIPTOR_WIDTH = 96;
export const DESCRIPTOR_HEIGHT = 72;
export const DESCRIPTOR_ASPECT = DESCRIPTOR_WIDTH / DESCRIPTOR_HEIGHT;

const ORIENT_BINS = 6; // unsigned [0, PI) bins: 0, 30, 60, 90, 120, 150 deg

// Block slices inside the flat descriptor vector (total = 280 dims)
const COARSE_HOG_OFFSET = 0;
const COARSE_HOG_LEN = 2 * 2 * ORIENT_BINS; // 24
const FINE_HOG_OFFSET = COARSE_HOG_OFFSET + COARSE_HOG_LEN;
const FINE_HOG_LEN = 6 * 4 * ORIENT_BINS; // 144
const PROFILE_OFFSET = FINE_HOG_OFFSET + FINE_HOG_LEN;
const PROFILE_LEN = 8 + 8; // 16
const FINE_LUM_OFFSET = PROFILE_OFFSET + PROFILE_LEN;
const FINE_LUM_LEN = 8 * 6; // 48
const COARSE_LUM_OFFSET = FINE_LUM_OFFSET + FINE_LUM_LEN;
const COARSE_LUM_LEN = 4 * 3; // 12
const CHROMA_OFFSET = COARSE_LUM_OFFSET + COARSE_LUM_LEN;
const CHROMA_LEN = 4 * 3 * 3; // 36

export const DESCRIPTOR_VERSION = 2;
export const DESCRIPTOR_LENGTH = CHROMA_OFFSET + CHROMA_LEN; // 280

/**
 * Computes a centered aspect-ratio-preserving ("cover") crop rectangle so portrait
 * mobile camera feeds (e.g. 9:16, 3:4) and wide images (e.g. 16:9) are never stretched
 * when mapped to the canonical 4:3 descriptor canvas.
 */
export function computeCoverCrop(
  srcWidth: number,
  srcHeight: number,
  targetAspect = DESCRIPTOR_ASPECT,
): CoverCropRect {
  const safeW = Math.max(1, srcWidth);
  const safeH = Math.max(1, srcHeight);
  const srcAspect = safeW / safeH;

  if (Math.abs(srcAspect - targetAspect) < 0.001) {
    return { sx: 0, sy: 0, sw: safeW, sh: safeH };
  }

  if (srcAspect > targetAspect) {
    // Wider than target -> crop left & right evenly
    const sw = Math.max(1, Math.round(safeH * targetAspect));
    const sx = Math.floor((safeW - sw) / 2);
    return { sx, sy: 0, sw, sh: safeH };
  }

  // Taller than target (portrait mobile camera) -> crop top & bottom evenly
  const sh = Math.max(1, Math.round(safeW / targetAspect));
  const sy = Math.floor((safeH - sh) / 2);
  return { sx: 0, sy, sw: safeW, sh };
}

function l2NormalizeSlice(arr: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < arr.length; i++) sumSq += arr[i] * arr[i];
  const norm = Math.sqrt(sumSq);
  if (norm < 1e-6) return arr.map(() => 0);
  return arr.map((v) => v / norm);
}

function meanCenter(arr: number[]): number[] {
  if (arr.length === 0) return arr;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;
  return arr.map((v) => v - mean);
}

function computeHogGrid(
  gx: Float32Array,
  gy: Float32Array,
  width: number,
  height: number,
  cols: number,
  rows: number,
): number[] {
  const cellW = width / cols;
  const cellH = height / rows;
  const cells: number[][] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const bins = new Array<number>(ORIENT_BINS).fill(0);
      const x0 = Math.max(1, Math.floor(c * cellW));
      const x1 = Math.min(width - 1, Math.floor((c + 1) * cellW));
      const y0 = Math.max(1, Math.floor(r * cellH));
      const y1 = Math.min(height - 1, Math.floor((r + 1) * cellH));

      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          const idx = py * width + px;
          const dx = gx[idx];
          const dy = gy[idx];
          const mag = Math.sqrt(dx * dx + dy * dy);
          if (mag < 0.08) continue;

          // Unsigned gradient orientation mapped to [0, PI)
          let angle = Math.atan2(dy, dx);
          if (angle < 0) angle += Math.PI;
          if (angle >= Math.PI) angle -= Math.PI;

          const binPos = (angle / Math.PI) * ORIENT_BINS;
          const bin0 = Math.floor(binPos) % ORIENT_BINS;
          const bin1 = (bin0 + 1) % ORIENT_BINS;
          const frac = binPos - Math.floor(binPos);

          bins[bin0] += mag * (1 - frac);
          bins[bin1] += mag * frac;
        }
      }

      // Local cell L2-Hys-style normalization for shadow/exposure invariance
      let cNorm = 0;
      for (let b = 0; b < ORIENT_BINS; b++) cNorm += bins[b] * bins[b];
      const denom = Math.sqrt(cNorm + 1e-4);
      for (let b = 0; b < ORIENT_BINS; b++) {
        bins[b] = Math.min(0.75, bins[b] / denom);
      }
      cells.push(bins);
    }
  }

  return l2NormalizeSlice(cells.flat());
}

function computeAverageGrid(
  values: Float32Array,
  width: number,
  height: number,
  cols: number,
  rows: number,
): number[] {
  const cellW = width / cols;
  const cellH = height / rows;
  const out: number[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor(c * cellW);
      const x1 = Math.min(width, Math.floor((c + 1) * cellW));
      const y0 = Math.floor(r * cellH);
      const y1 = Math.min(height, Math.floor((r + 1) * cellH));

      let sum = 0;
      let count = 0;
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          sum += values[py * width + px];
          count++;
        }
      }
      out.push(count > 0 ? sum / count : 0);
    }
  }

  return l2NormalizeSlice(meanCenter(out));
}

export function computeDescriptorFromPixels(
  pixels: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  channels: 3 | 4,
): FrameDescriptorResult {
  const totalPx = Math.max(1, width * height);
  const lum = new Float32Array(totalPx);
  const rChr = new Float32Array(totalPx);
  const gChr = new Float32Array(totalPx);
  const bChr = new Float32Array(totalPx);

  let sumLum = 0;
  let sumLumSq = 0;
  let meanR = 0;
  let meanG = 0;
  let meanB = 0;

  for (let i = 0; i < totalPx; i++) {
    const idx = i * channels;
    const r = pixels[idx];
    const g = pixels[idx + 1];
    const b = pixels[idx + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    lum[i] = y;
    sumLum += y;
    sumLumSq += y * y;

    // Illumination-invariant normalized chromaticity (robust to additive/multiplicative brightness shifts)
    const rgbSum = r + g + b + 36;
    const rc = r / rgbSum;
    const gc = g / rgbSum;
    const bc = b / rgbSum;
    rChr[i] = rc;
    gChr[i] = gc;
    bChr[i] = bc;
    meanR += rc;
    meanG += gc;
    meanB += bc;
  }

  const brightness = sumLum / totalPx;
  const lumVariance = Math.max(0, sumLumSq / totalPx - brightness * brightness);
  const contrast = Math.sqrt(lumVariance);

  // Global z-score normalized luminance (removes brightness offset & exposure gain)
  const normStd = Math.max(16, contrast);
  const lumNorm = new Float32Array(totalPx);
  for (let i = 0; i < totalPx; i++) {
    const z = (lum[i] - brightness) / normStd;
    lumNorm[i] = z > 3 ? 3 : z < -3 ? -3 : z;
  }

  // Zero-mean chromaticity maps (neutralizes mild warm/cool white-balance shifts)
  meanR /= totalPx;
  meanG /= totalPx;
  meanB /= totalPx;
  for (let i = 0; i < totalPx; i++) {
    rChr[i] -= meanR;
    gChr[i] -= meanG;
    bChr[i] -= meanB;
  }

  // Quality metrics: Laplacian sharpness on raw luminance + Sobel gradients on normalized luminance
  const gx = new Float32Array(totalPx);
  const gy = new Float32Array(totalPx);
  const magMap = new Float32Array(totalPx);
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;

  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = rowOff + x;
      const center = lum[idx];
      const lap = lum[idx - width] + lum[idx + width] + lum[idx - 1] + lum[idx + 1] - 4 * center;
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;

      // 3x3 Sobel on illumination-normalized luminance
      const tl = lumNorm[idx - width - 1];
      const tc = lumNorm[idx - width];
      const tr = lumNorm[idx - width + 1];
      const ml = lumNorm[idx - 1];
      const mr = lumNorm[idx + 1];
      const bl = lumNorm[idx + width - 1];
      const bc = lumNorm[idx + width];
      const br = lumNorm[idx + width + 1];

      const dx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const dy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      gx[idx] = dx;
      gy[idx] = dy;
      magMap[idx] = Math.sqrt(dx * dx + dy * dy);
    }
  }

  const meanLap = lapCount > 0 ? lapSum / lapCount : 0;
  const lapVariance = lapCount > 0 ? Math.max(0, lapSqSum / lapCount - meanLap * meanLap) : 0;
  const sharpnessScore = Math.round(Math.sqrt(lapVariance) * 10) / 10;

  const isBlurry = sharpnessScore < 4.5;
  const isLowLight = brightness < 24;
  const isOverexposed = brightness > 236 && contrast < 26;
  const issues: string[] = [];
  if (isBlurry) issues.push('Camera frame appears blurry — hold steady briefly.');
  if (isLowLight) issues.push('Low light detected — move toward better illumination.');
  if (isOverexposed) issues.push('Image is overexposed — tilt slightly away from direct glare.');

  // 1. Multi-scale HOG-lite oriented gradients (coarse 2x2 + fine 6x4)
  const coarseHog = computeHogGrid(gx, gy, width, height, 2, 2); // 24 dims
  const fineHog = computeHogGrid(gx, gy, width, height, 6, 4); // 144 dims

  // 2. Horizontal & vertical edge-energy profiles (8 + 8 = 16 dims)
  const hProfile = new Array<number>(8).fill(0);
  const vProfile = new Array<number>(8).fill(0);
  for (let y = 1; y < height - 1; y++) {
    const hb = Math.min(7, Math.floor((y / height) * 8));
    for (let x = 1; x < width - 1; x++) {
      const vb = Math.min(7, Math.floor((x / width) * 8));
      const m = magMap[y * width + x];
      hProfile[hb] += m;
      vProfile[vb] += m;
    }
  }
  const edgeProfile = [
    ...l2NormalizeSlice(meanCenter(hProfile)),
    ...l2NormalizeSlice(meanCenter(vProfile)),
  ];

  // 3. Multi-scale illumination-normalized structural luminance silhouettes
  const fineLum = computeAverageGrid(lumNorm, width, height, 8, 6); // 48 dims
  const coarseLum = computeAverageGrid(lumNorm, width, height, 4, 3); // 12 dims

  // 4. Spatial illumination-invariant chromaticity grid (4x3x3 = 36 dims)
  const cCols = 4;
  const cRows = 3;
  const cellW = width / cCols;
  const cellH = height / cRows;
  const chromaRaw: number[] = [];
  for (let r = 0; r < cRows; r++) {
    for (let c = 0; c < cCols; c++) {
      const x0 = Math.floor(c * cellW);
      const x1 = Math.min(width, Math.floor((c + 1) * cellW));
      const y0 = Math.floor(r * cellH);
      const y1 = Math.min(height, Math.floor((r + 1) * cellH));
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let cnt = 0;
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          const i = py * width + px;
          sr += rChr[i];
          sg += gChr[i];
          sb += bChr[i];
          cnt++;
        }
      }
      const d = Math.max(1, cnt);
      chromaRaw.push(sr / d, sg / d, sb / d);
    }
  }
  const chroma = l2NormalizeSlice(chromaRaw);

  // Concatenate unit-normalized blocks (rounded cleanly for compact JSONB storage)
  const flat = [...coarseHog, ...fineHog, ...edgeProfile, ...fineLum, ...coarseLum, ...chroma];
  const descriptor = flat.map((v) => Math.round(v * 10000) / 10000);

  return {
    descriptor,
    quality: {
      sharpnessScore,
      brightness: Math.round(brightness * 10) / 10,
      contrast: Math.round(contrast * 10) / 10,
      isBlurry,
      isLowLight,
      isOverexposed,
      issues,
    },
  };
}

function sliceCosine(a: number[], b: number[], offset: number, len: number, centered = false): number {
  let meanA = 0;
  let meanB = 0;
  if (centered) {
    for (let i = 0; i < len; i++) {
      meanA += a[offset + i];
      meanB += b[offset + i];
    }
    meanA /= len;
    meanB /= len;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const da = a[offset + i] - meanA;
    const db = b[offset + i] - meanB;
    dot += da * db;
    normA += da * da;
    normB += db * db;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom < 1e-6) return 0;
  return dot / denom;
}

export interface DetailedMatchScore {
  score: number;
  fineHog: number;
  coarseHog: number;
  edgeProfile: number;
  fineLum: number;
  coarseLum: number;
  chroma: number;
}

/**
 * Computes weighted multi-scale structural + chromatic similarity in [0, 1].
 * Emphasizes edge/gradient architecture over raw sky/cream/grass color so
 * visually similar campus buildings are strongly separated.
 */
export function computeDetailedSimilarity(a: number[], b: number[]): DetailedMatchScore {
  if (a.length !== DESCRIPTOR_LENGTH || b.length !== DESCRIPTOR_LENGTH) {
    return { score: 0, fineHog: 0, coarseHog: 0, edgeProfile: 0, fineLum: 0, coarseLum: 0, chroma: 0 };
  }

  const coarseHog = sliceCosine(a, b, COARSE_HOG_OFFSET, COARSE_HOG_LEN, true);
  const fineHog = sliceCosine(a, b, FINE_HOG_OFFSET, FINE_HOG_LEN, true);
  const edgeProfile = sliceCosine(a, b, PROFILE_OFFSET, PROFILE_LEN, true);
  const fineLum = sliceCosine(a, b, FINE_LUM_OFFSET, FINE_LUM_LEN, false);
  const coarseLum = sliceCosine(a, b, COARSE_LUM_OFFSET, COARSE_LUM_LEN, false);
  const chroma = sliceCosine(a, b, CHROMA_OFFSET, CHROMA_LEN, false);

  // Structure & gradient features carry 66% weight; normalized silhouette 20%; invariant chromaticity 14%.
  const combined =
    0.42 * fineHog +
    0.12 * coarseHog +
    0.12 * edgeProfile +
    0.14 * fineLum +
    0.06 * coarseLum +
    0.14 * chroma;

  // Map [-1, 1] similarities gently keeping negative correlations penalized at 0
  const clamped = Math.max(0, Math.min(1, combined));
  return {
    score: Math.round(clamped * 10000) / 10000,
    fineHog: Math.round(fineHog * 1000) / 1000,
    coarseHog: Math.round(coarseHog * 1000) / 1000,
    edgeProfile: Math.round(edgeProfile * 1000) / 1000,
    fineLum: Math.round(fineLum * 1000) / 1000,
    coarseLum: Math.round(coarseLum * 1000) / 1000,
    chroma: Math.round(chroma * 1000) / 1000,
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  if (a.length === DESCRIPTOR_LENGTH) {
    return computeDetailedSimilarity(a, b).score;
  }

  // Legacy fallback for any unmigrated descriptor length
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < a.length; i++) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= a.length;
  meanB /= b.length;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    dot += da * db;
    normA += da * da;
    normB += db * db;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}
