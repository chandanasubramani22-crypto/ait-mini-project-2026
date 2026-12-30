import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import {
  extractDescriptorFromImageFile,
  extractFrameFromVideo,
  identifyFrameOnServer,
  startCameraStream,
  stopCameraStream,
} from '../vision/cameraService.ts';
import type { VisionRecognitionResult } from '../shared/types.ts';

interface CameraLandmarkScannerModalProps {
  open: boolean;
  onClose: () => void;
  onVerifiedLocation: (locationId: number, confidence: number, label: string) => void;
}

export const CameraLandmarkScannerModal: React.FC<CameraLandmarkScannerModalProps> = ({
  open,
  onClose,
  onVerifiedLocation,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<VisionRecognitionResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      stopCameraStream(streamRef.current);
      streamRef.current = null;
      setCameraActive(false);
      setCameraError(null);
      setResult(null);
      setPreviewUrl(null);
      return;
    }

    let cancelled = false;
    const initCamera = async () => {
      if (!videoRef.current) return;
      try {
        setCameraError(null);
        const info = await startCameraStream(videoRef.current, { facingMode: 'environment' });
        if (cancelled) {
          stopCameraStream(info.stream);
          return;
        }
        streamRef.current = info.stream;
        setCameraActive(true);
      } catch (err) {
        if (cancelled) return;
        setCameraActive(false);
        setCameraError(
          err instanceof Error
            ? err.message
            : 'Camera unavailable. You can still upload a photo of a building or signboard.',
        );
      }
    };

    void initCamera();
    return () => {
      cancelled = true;
      stopCameraStream(streamRef.current);
      streamRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  const handleScanFrame = async () => {
    if (!videoRef.current || scanning) return;
    setScanning(true);
    setCameraError(null);
    try {
      const frame = extractFrameFromVideo(videoRef.current, { includePreview: true });
      if (!frame) {
        setCameraError('Wait a moment for the camera preview to stabilize and try again.');
        return;
      }
      if (frame.previewDataUrl) setPreviewUrl(frame.previewDataUrl);
      const res = await identifyFrameOnServer(frame, true);
      setResult(res);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Unable to identify this landmark.');
    } finally {
      setScanning(false);
    }
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    setCameraError(null);
    try {
      const frame = await extractDescriptorFromImageFile(file);
      if (frame.previewDataUrl) setPreviewUrl(frame.previewDataUrl);
      const res = await identifyFrameOnServer(frame, true);
      setResult(res);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Could not analyze uploaded photo.');
    } finally {
      setScanning(false);
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Indoor Landmark Positioning</h2>
            <p className="text-xs text-slate-500">
              Scan a building entrance, signboard, or corridor to update your blue dot
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close landmark scanner"
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-4">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-slate-900">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
            />
            {!cameraActive && previewUrl && (
              <img src={previewUrl} alt="Captured campus view" className="absolute inset-0 h-full w-full object-cover" />
            )}
            {!cameraActive && !previewUrl && (
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center text-slate-300">
                <Camera className="h-8 w-8 opacity-75" />
                <p className="mt-2 text-xs">
                  {cameraError ?? 'Starting rear camera…'}
                </p>
              </div>
            )}
            {cameraActive && (
              <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-white/60" />
            )}
          </div>

          {cameraError && cameraActive && (
            <p className="mt-2.5 text-xs text-red-700">{cameraError}</p>
          )}

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={!cameraActive || scanning}
              onClick={() => void handleScanFrame()}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0E6B47] px-4 py-3 text-xs font-semibold text-white hover:bg-[#0A5538] disabled:opacity-50"
            >
              {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
              {scanning ? 'Matching…' : 'Scan Landmark'}
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4" />
              Photo
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleUploadPhoto(e)}
              className="hidden"
            />
          </div>

          {result && (
            <div
              className={`mt-4 rounded-xl border p-3.5 text-xs ${
                result.status === 'verified'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold">
                    {result.status === 'verified' && result.detectedLocationName
                      ? `Matched: ${result.detectedLocationName}`
                      : result.status === 'poor_quality'
                        ? 'Image unclear — hold steady and retry'
                        : 'Low-confidence match'}
                  </div>
                  <p className="mt-1 text-[11px] opacity-90">{result.message}</p>
                </div>
                {result.confidence > 0 && (
                  <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums">
                    {Math.round(result.confidence * 100)}%
                  </span>
                )}
              </div>

              {result.status === 'verified' && result.detectedLocationId != null && (
                <button
                  type="button"
                  onClick={() => {
                    onVerifiedLocation(
                      result.detectedLocationId!,
                      result.confidence,
                      result.detectedLocationName ?? 'Verified Landmark',
                    );
                    onClose();
                  }}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0E6B47] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0A5538]"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Set My Location to {result.detectedLocationName}
                </button>
              )}

              {result.status !== 'verified' && result.candidates.length > 0 && (
                <div className="mt-2.5 divide-y divide-amber-200/70">
                  {result.candidates.slice(0, 3).map((cand) => (
                    <button
                      key={cand.landmarkId}
                      type="button"
                      onClick={() => {
                        onVerifiedLocation(cand.locationId, cand.similarity, cand.locationName);
                        onClose();
                      }}
                      className="flex w-full items-center justify-between py-2 text-left hover:underline"
                    >
                      <span className="truncate font-medium">{cand.locationName}</span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums">
                        {Math.round(cand.similarity * 100)}%
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
