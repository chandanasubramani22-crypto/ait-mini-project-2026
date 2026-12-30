import {
  DESCRIPTOR_HEIGHT,
  DESCRIPTOR_WIDTH,
  computeCoverCrop,
  computeDescriptorFromPixels,
  type CoverCropRect,
} from '../shared/visionMatcher.ts';
import type { VisionRecognitionResult } from '../shared/types.ts';

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
  facingHint: 'environment' | 'user' | 'unknown';
}

export interface ActiveCameraInfo {
  stream: MediaStream;
  activeDeviceId: string | null;
  label: string;
  facingMode: 'environment' | 'user' | 'unknown';
  width: number;
  height: number;
  orientation: 'portrait' | 'landscape';
}

export interface CapturedFramePayload {
  descriptor: number[];
  altDescriptors?: number[][];
  qualityIssues: string[];
  sharpnessScore: number;
  brightness: number;
  previewDataUrl: string;
  frameWidth: number;
  frameHeight: number;
  orientation: 'portrait' | 'landscape';
  cropRect: CoverCropRect;
}

export type CameraPermissionStatus = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown';

// Reused offscreen canvases reduce allocations & GC pauses during continuous Android Chrome scanning
let sharedDescCanvas: HTMLCanvasElement | null = null;
let sharedPreviewCanvas: HTMLCanvasElement | null = null;

function getDescCanvas(): HTMLCanvasElement {
  if (!sharedDescCanvas) {
    sharedDescCanvas = document.createElement('canvas');
  }
  sharedDescCanvas.width = DESCRIPTOR_WIDTH;
  sharedDescCanvas.height = DESCRIPTOR_HEIGHT;
  return sharedDescCanvas;
}

function getPreviewCanvas(width: number, height: number): HTMLCanvasElement {
  if (!sharedPreviewCanvas) {
    sharedPreviewCanvas = document.createElement('canvas');
  }
  sharedPreviewCanvas.width = width;
  sharedPreviewCanvas.height = height;
  return sharedPreviewCanvas;
}

export async function getCameraPermissionState(): Promise<CameraPermissionStatus> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return 'unsupported';
  }
  try {
    if ('permissions' in navigator && navigator.permissions?.query) {
      const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
      if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
        return status.state;
      }
    }
  } catch {
    // Some mobile browsers throw on querying 'camera' permission name
  }
  return 'unknown';
}

export async function listVideoCameras(): Promise<CameraDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'videoinput')
      .map((d, idx) => {
        const lower = (d.label || '').toLowerCase();
        const facingHint: CameraDeviceInfo['facingHint'] =
          lower.includes('back') || lower.includes('rear') || lower.includes('environment')
            ? 'environment'
            : lower.includes('front') || lower.includes('user') || lower.includes('selfie')
              ? 'user'
              : 'unknown';
        return {
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
          facingHint,
        };
      });
  } catch {
    return [];
  }
}

function detectOrientation(width: number, height: number): 'portrait' | 'landscape' {
  if (width > 0 && height > 0) {
    return height > width ? 'portrait' : 'landscape';
  }
  const angle = window.screen?.orientation?.angle ?? 0;
  return angle === 0 || angle === 180 ? 'portrait' : 'landscape';
}

/**
 * Draws a video or image source onto the canonical 96x72 (4:3) descriptor canvas
 * using an aspect-ratio-preserving centered ("cover") crop so portrait mobile frames
 * (9:16 / 3:4) and wide images (16:9) are never squashed or stretched.
 */
function extractCanonicalDescriptor(
  source: HTMLVideoElement | HTMLImageElement,
  srcWidth: number,
  srcHeight: number,
) {
  const descCanvas = getDescCanvas();
  const descCtx = descCanvas.getContext('2d', { willReadFrequently: true });
  if (!descCtx) return null;

  descCtx.imageSmoothingEnabled = true;
  descCtx.imageSmoothingQuality = 'medium';

  const crop = computeCoverCrop(srcWidth, srcHeight);
  descCtx.drawImage(
    source,
    crop.sx,
    crop.sy,
    crop.sw,
    crop.sh,
    0,
    0,
    DESCRIPTOR_WIDTH,
    DESCRIPTOR_HEIGHT,
  );
  const imgData = descCtx.getImageData(0, 0, DESCRIPTOR_WIDTH, DESCRIPTOR_HEIGHT);
  const computed = computeDescriptorFromPixels(imgData.data, DESCRIPTOR_WIDTH, DESCRIPTOR_HEIGHT, 4);

  // Extract 3 secondary crops (tighter zoom + upper signboard/arch + shifted/lower facade)
  // so zoomed, tall-building, or off-center phone photos match reliably against multi-view prototypes.
  const altDescriptors: number[][] = [];
  const zoomW = Math.max(1, Math.round(crop.sw * 0.78));
  const zoomH = Math.max(1, Math.round(crop.sh * 0.78));
  const zoomRects: CoverCropRect[] = [
    // 1. Tighter 78% center zoom
    {
      sx: crop.sx + Math.round((crop.sw - zoomW) / 2),
      sy: crop.sy + Math.round((crop.sh - zoomH) / 2),
      sw: zoomW,
      sh: zoomH,
    },
    // 2. Upper focus (gates, archways, top signboards)
    srcHeight > srcWidth
      ? { sx: 0, sy: 0, sw: crop.sw, sh: crop.sh }
      : {
          sx: Math.max(0, Math.round((srcWidth - zoomW) * 0.5)),
          sy: 0,
          sw: zoomW,
          sh: zoomH,
        },
    // 3. Lower / slightly left-shifted focus (ground-level facades, road approaches)
    srcHeight > srcWidth
      ? {
          sx: 0,
          sy: Math.max(0, srcHeight - crop.sh),
          sw: crop.sw,
          sh: crop.sh,
        }
      : {
          sx: Math.max(0, Math.round((srcWidth - crop.sw) * 0.2)),
          sy: Math.max(0, Math.round((srcHeight - crop.sh) * 0.2)),
          sw: crop.sw,
          sh: crop.sh,
        },
  ];
  for (const r of zoomRects) {
    if (r.sx === crop.sx && r.sy === crop.sy && r.sw === crop.sw && r.sh === crop.sh) continue;
    descCtx.drawImage(source, r.sx, r.sy, r.sw, r.sh, 0, 0, DESCRIPTOR_WIDTH, DESCRIPTOR_HEIGHT);
    const d = descCtx.getImageData(0, 0, DESCRIPTOR_WIDTH, DESCRIPTOR_HEIGHT);
    altDescriptors.push(
      computeDescriptorFromPixels(d.data, DESCRIPTOR_WIDTH, DESCRIPTOR_HEIGHT, 4).descriptor,
    );
  }

  return { ...computed, altDescriptors, crop };
}

export async function startCameraStream(
  videoEl: HTMLVideoElement,
  options?: { deviceId?: string; facingMode?: 'environment' | 'user' },
): Promise<ActiveCameraInfo> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Camera access is not supported in this browser context. Open on HTTPS in Chrome.');
  }

  const desiredFacing = options?.facingMode ?? 'environment';
  const constraintCandidates: MediaStreamConstraints[] = options?.deviceId
    ? [
        {
          video: {
            deviceId: { exact: options.deviceId },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        {
          video: { deviceId: { exact: options.deviceId } },
          audio: false,
        },
      ]
    : [
        {
          video: {
            facingMode: { ideal: desiredFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        {
          video: {
            facingMode: { ideal: desiredFacing },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        },
        {
          video: { facingMode: desiredFacing },
          audio: false,
        },
        {
          video: true,
          audio: false,
        },
      ];

  let stream: MediaStream | null = null;
  let lastErr: unknown = null;
  for (const constraints of constraintCandidates) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      break;
    } catch (err) {
      lastErr = err;
      const errName = err instanceof DOMException ? err.name : '';
      // If user explicitly denied permission or no camera hardware exists, don't retry fallbacks
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'NotFoundError') {
        break;
      }
    }
  }

  if (!stream) {
    const errName = lastErr instanceof DOMException ? lastErr.name : '';
    if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
      throw new Error('Camera permission denied. Allow camera access in Android Chrome site settings and retry.');
    }
    if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
      throw new Error('No camera device found on this phone or browser.');
    }
    const message = lastErr instanceof Error ? lastErr.message : 'Unable to initialize camera';
    throw new Error(`Unable to start camera: ${message}`);
  }

  // Required attributes for reliable inline autoplay on Android Chrome & iOS Safari
  videoEl.setAttribute('playsinline', 'true');
  videoEl.setAttribute('webkit-playsinline', 'true');
  videoEl.muted = true;
  videoEl.autoplay = true;
  videoEl.srcObject = stream;

  await videoEl.play().catch(() => {
    // Wait briefly if metadata is still loading on slow Android devices
  });

  // Wait up to 2s for actual video dimensions so resolution & orientation are accurate
  if (videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
    await new Promise<void>((resolve) => {
      const done = () => {
        videoEl.removeEventListener('loadedmetadata', done);
        resolve();
      };
      videoEl.addEventListener('loadedmetadata', done, { once: true });
      window.setTimeout(done, 2000);
    });
  }

  const track = stream.getVideoTracks()[0];
  const settings = track?.getSettings?.() ?? {};
  const width = videoEl.videoWidth || Number(settings.width) || 0;
  const height = videoEl.videoHeight || Number(settings.height) || 0;
  const rawFacing = String(settings.facingMode || desiredFacing);
  const facingMode: ActiveCameraInfo['facingMode'] =
    rawFacing === 'user' ? 'user' : rawFacing === 'environment' ? 'environment' : 'unknown';

  return {
    stream,
    activeDeviceId: settings.deviceId ?? null,
    label: track?.label || (facingMode === 'user' ? 'Front Camera' : 'Rear Camera'),
    facingMode,
    width,
    height,
    orientation: detectOrientation(width, height),
  };
}

/** Backwards-compatible helper returning only MediaStream for existing callers. */
export async function startRearCamera(videoEl: HTMLVideoElement): Promise<MediaStream> {
  const info = await startCameraStream(videoEl, { facingMode: 'environment' });
  return info.stream;
}

export function stopCameraStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export function extractFrameFromVideo(
  videoEl: HTMLVideoElement,
  options?: { includePreview?: boolean },
): CapturedFramePayload | null {
  if (videoEl.readyState < 2 || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
    return null;
  }

  const includePreview = options?.includePreview ?? true;
  const srcW = videoEl.videoWidth;
  const srcH = videoEl.videoHeight;
  const orientation = detectOrientation(srcW, srcH);

  // 1. Canonical 96x72 cover-cropped multi-scale descriptor (identical to server & desktop)
  const extracted = extractCanonicalDescriptor(videoEl, srcW, srcH);
  if (!extracted) return null;
  const { descriptor, altDescriptors, quality, crop } = extracted;

  // 2. Skip JPEG encoding during fast local auto-scans to reduce mobile Chrome CPU & battery load
  let previewDataUrl = '';
  if (includePreview) {
    const maxDim = 800;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const previewW = Math.max(160, Math.round(srcW * scale));
    const previewH = Math.max(160, Math.round(srcH * scale));
    const previewCanvas = getPreviewCanvas(previewW, previewH);
    const pCtx = previewCanvas.getContext('2d');
    if (pCtx) {
      pCtx.drawImage(videoEl, 0, 0, previewW, previewH);
      previewDataUrl = previewCanvas.toDataURL('image/jpeg', 0.85);
    }
  }

  return {
    descriptor,
    altDescriptors,
    qualityIssues: quality.issues,
    sharpnessScore: quality.sharpnessScore,
    brightness: quality.brightness,
    previewDataUrl,
    frameWidth: srcW,
    frameHeight: srcH,
    orientation,
    cropRect: crop,
  };
}

export async function extractDescriptorFromImageFile(file: File): Promise<CapturedFramePayload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const extracted = extractCanonicalDescriptor(img, w, h);
        if (!extracted) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        const { descriptor, altDescriptors, quality, crop } = extracted;

        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const pCanvas = getPreviewCanvas(Math.round(w * scale), Math.round(h * scale));
        const pCtx = pCanvas.getContext('2d');
        if (!pCtx) {
          reject(new Error('Preview canvas unavailable.'));
          return;
        }
        pCtx.drawImage(img, 0, 0, pCanvas.width, pCanvas.height);

        resolve({
          descriptor,
          altDescriptors,
          qualityIssues: quality.issues,
          sharpnessScore: quality.sharpnessScore,
          brightness: quality.brightness,
          previewDataUrl: pCanvas.toDataURL('image/jpeg', 0.86),
          frameWidth: w,
          frameHeight: h,
          orientation: detectOrientation(w, h),
          cropRect: crop,
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function extractDescriptorFromDataUrl(dataUrl: string): Promise<CapturedFramePayload> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Invalid image data URL.'));
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const extracted = extractCanonicalDescriptor(img, w, h);
      if (!extracted) {
        reject(new Error('Canvas context unavailable.'));
        return;
      }
      const { descriptor, quality, crop } = extracted;
      resolve({
        descriptor,
        qualityIssues: quality.issues,
        sharpnessScore: quality.sharpnessScore,
        brightness: quality.brightness,
        previewDataUrl: dataUrl,
        frameWidth: w,
        frameHeight: h,
        orientation: detectOrientation(w, h),
        cropRect: crop,
      });
    };
    img.src = dataUrl;
  });
}

export async function identifyFrameOnServer(
  frame: CapturedFramePayload,
  useAiSignboardAssist = false,
  signal?: AbortSignal,
): Promise<VisionRecognitionResult> {
  const res = await fetch('/api/vision/identify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      descriptor: frame.descriptor,
      altDescriptors: frame.altDescriptors,
      qualityIssues: frame.qualityIssues,
      imageBase64: useAiSignboardAssist && frame.previewDataUrl ? frame.previewDataUrl : undefined,
      useAiSignboardAssist,
    }),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: 'Vision server error' }));
    throw new Error(errBody.error || 'Vision recognition request failed');
  }
  return res.json();
}
