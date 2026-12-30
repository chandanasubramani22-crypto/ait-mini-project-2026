import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Compass,
  Info,
  MapPin,
  Navigation,
  RefreshCw,
  ScanLine,
  Upload,
} from 'lucide-react';
import { CampusSvgMap } from '../components/CampusSvgMap.tsx';
import { calculateAStarRoute } from '../shared/astar.ts';
import type { AStarResult, CampusLocation, PathwayEdge, VisionRecognitionResult } from '../shared/types.ts';
import {
  extractDescriptorFromImageFile,
  extractFrameFromVideo,
  identifyFrameOnServer,
  listVideoCameras,
  startCameraStream,
  stopCameraStream,
  type CameraDeviceInfo,
} from '../vision/cameraService.ts';

interface LocationDetectPageProps {
  locations: CampusLocation[];
  pathways: PathwayEdge[];
  verifiedLandmarkCount: number;
  onLocationVerified: (locationId: number) => void;
  onStartARFromDetected?: (route: AStarResult, startId: number, destId: number) => void;
  onOpen3DWithRoute?: (startId: number, destId: number | null) => void;
  onOpenAdminLandmarks: () => void;
}

type IdentifyTab = 'upload' | 'camera' | 'manual';

export const LocationDetectPage: React.FC<LocationDetectPageProps> = ({
  locations,
  pathways,
  verifiedLandmarkCount,
  onLocationVerified,
  onStartARFromDetected,
  onOpen3DWithRoute,
  onOpenAdminLandmarks,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [activeTab, setActiveTab] = useState<IdentifyTab>('upload');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [availableCameras, setAvailableCameras] = useState<CameraDeviceInfo[]>([]);
  const [preferredFacing, setPreferredFacing] = useState<'environment' | 'user'>('environment');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | undefined>(undefined);

  const [analyzing, setAnalyzing] = useState(false);
  const [useSignboardAssist, setUseSignboardAssist] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<VisionRecognitionResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Explicit user confirmation before committing starting location
  const [candidateLocationId, setCandidateLocationId] = useState<number | null>(null);
  const [confirmedStartId, setConfirmedStartId] = useState<number | null>(null);
  const [manualSearch, setManualSearch] = useState('');
  const [quickDestId, setQuickDestId] = useState<number | null>(null);

  const stopCamera = useCallback(() => {
    stopCameraStream(streamRef.current);
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (activeTab !== 'camera') {
      stopCamera();
    }
  }, [activeTab, stopCamera]);

  const walkableLocations = useMemo(
    () => locations.filter((l) => l.walkable),
    [locations],
  );

  const filteredManualLocations = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    const list = walkableLocations.filter((l) => {
      if (!q) return l.nodeType !== 'junction';
      return (
        l.name.toLowerCase().includes(q) ||
        l.altName.toLowerCase().includes(q) ||
        l.category.toLowerCase().includes(q) ||
        l.buildingCode.toLowerCase().includes(q)
      );
    });
    return list.slice(0, 12);
  }, [manualSearch, walkableLocations]);

  const openCameraWith = async (opts?: { deviceId?: string; facingMode?: 'environment' | 'user' }) => {
    setCameraError(null);
    if (!videoRef.current) return;
    stopCamera();
    try {
      const info = await startCameraStream(videoRef.current, opts);
      streamRef.current = info.stream;
      setCameraActive(true);
      const devices = await listVideoCameras();
      setAvailableCameras(devices);
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Camera permission was blocked. Try uploading a photo or selecting manually.',
      );
    }
  };

  const handleSwitchCamera = async () => {
    if (availableCameras.length > 1) {
      const idx = availableCameras.findIndex((d) => d.deviceId === selectedDeviceId);
      const next = availableCameras[(idx + 1) % availableCameras.length];
      setSelectedDeviceId(next.deviceId);
      setPreferredFacing(next.facingHint === 'user' ? 'user' : 'environment');
      if (cameraActive) await openCameraWith({ deviceId: next.deviceId });
    } else {
      const nextFacing = preferredFacing === 'environment' ? 'user' : 'environment';
      setSelectedDeviceId(undefined);
      setPreferredFacing(nextFacing);
      if (cameraActive) await openCameraWith({ facingMode: nextFacing });
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalysisError(null);
    setResult(null);
    setCandidateLocationId(null);
    setConfirmedStartId(null);
    setAnalyzing(true);
    try {
      const frame = await extractDescriptorFromImageFile(file);
      setPreviewUrl(frame.previewDataUrl);
      const res = await identifyFrameOnServer(frame, useSignboardAssist);
      setResult(res);
      if (
        (res.status === 'verified' || res.status === 'uncertain') &&
        res.detectedLocationId
      ) {
        setCandidateLocationId(res.detectedLocationId);
      }
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : 'Could not analyze this photo. Check your connection or select your location manually.',
      );
    } finally {
      setAnalyzing(false);
      e.target.value = '';
    }
  };

  const handleCaptureLivePhoto = async () => {
    if (!videoRef.current || !cameraActive || analyzing) return;
    setAnalysisError(null);
    setResult(null);
    setCandidateLocationId(null);
    setConfirmedStartId(null);
    setAnalyzing(true);
    try {
      const frame = extractFrameFromVideo(videoRef.current, { includePreview: true });
      if (!frame) {
        setAnalysisError('Camera is still focusing. Wait a second and tap Take Photo again.');
        return;
      }
      if (frame.previewDataUrl) setPreviewUrl(frame.previewDataUrl);
      const res = await identifyFrameOnServer(frame, useSignboardAssist);
      setResult(res);
      if (
        (res.status === 'verified' || res.status === 'uncertain') &&
        res.detectedLocationId
      ) {
        setCandidateLocationId(res.detectedLocationId);
      }
      stopCamera();
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : 'Unable to match the photo right now. Check your connection or select manually.',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const candidateLoc = useMemo(
    () => locations.find((l) => l.id === candidateLocationId) ?? null,
    [locations, candidateLocationId],
  );

  const confirmedLoc = useMemo(
    () => locations.find((l) => l.id === confirmedStartId) ?? null,
    [locations, confirmedStartId],
  );

  const quickRoute = useMemo(() => {
    if (!confirmedStartId || !quickDestId || confirmedStartId === quickDestId) return null;
    return calculateAStarRoute(locations, pathways, confirmedStartId, quickDestId);
  }, [locations, pathways, confirmedStartId, quickDestId]);

  const handleConfirmCandidate = () => {
    if (!candidateLocationId) return;
    setConfirmedStartId(candidateLocationId);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      {/* Header */}
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-[#0F766E]">Where Am I on Campus?</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[#0B1E3B]">
            Identify My Current Location
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Upload a campus photo, take a live photo, or tap your spot on the AIT map. We always ask
            you to confirm before setting your starting point.
          </p>
        </div>
        <div className="text-xs text-slate-500">
          Verified landmarks:{' '}
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {verifiedLandmarkCount}
          </span>
        </div>
      </div>

      {/* 3-Option Segmented Switcher */}
      <div
        role="tablist"
        aria-label="Choose how to identify your location"
        className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm"
      >
        <button
          role="tab"
          type="button"
          aria-selected={activeTab === 'upload'}
          onClick={() => setActiveTab('upload')}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-semibold transition sm:flex-row sm:gap-2 sm:text-sm ${
            activeTab === 'upload'
              ? 'bg-[#0B1E3B] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <Upload className="h-4 w-4" />
          <span>Upload Photo</span>
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={activeTab === 'camera'}
          onClick={() => setActiveTab('camera')}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-semibold transition sm:flex-row sm:gap-2 sm:text-sm ${
            activeTab === 'camera'
              ? 'bg-[#0B1E3B] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <Camera className="h-4 w-4" />
          <span>Live Photo</span>
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={activeTab === 'manual'}
          onClick={() => setActiveTab('manual')}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-semibold transition sm:flex-row sm:gap-2 sm:text-sm ${
            activeTab === 'manual'
              ? 'bg-[#0B1E3B] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <MapPin className="h-4 w-4" />
          <span>Select on Map</span>
        </button>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Active Option Workspace */}
        <div className="space-y-4 lg:col-span-7">
          {activeTab === 'upload' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-[#0B1E3B]">Option A: Upload a Photo</h2>
              <p className="mt-1 text-sm text-slate-600">
                Choose a clear photo of a building front, road junction, or campus signboard from
                your gallery.
              </p>

              <label className="mt-4 flex min-h-[220px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center transition hover:border-[#1A73E8] hover:bg-sky-50/40">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Uploaded campus photo preview"
                    className="max-h-72 w-full rounded-xl object-contain"
                  />
                ) : (
                  <>
                    <Upload className="h-9 w-9 text-[#1A73E8]" />
                    <span className="mt-3 text-sm font-semibold text-[#0B1E3B]">
                      Tap to choose a photo
                    </span>
                    <span className="mt-1 text-xs text-slate-500">
                      JPG or PNG · Buildings, signs, or exterior junctions
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={useSignboardAssist}
                    onChange={(e) => setUseSignboardAssist(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#1A73E8]"
                  />
                  Read campus signboards when available
                </label>

                {previewUrl && (
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    Upload Another
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          {activeTab === 'camera' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-[#0B1E3B]">Option B: Take a Live Photo</h2>
              <p className="mt-1 text-sm text-slate-600">
                Point your rear camera at a recognizable AIT building or signboard, then capture a
                still photo to match.
              </p>

              <div className="relative mt-4 aspect-[4/3] w-full overflow-hidden rounded-2xl bg-slate-900">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />

                {!cameraActive && previewUrl && (
                  <img
                    src={previewUrl}
                    alt="Captured campus photo"
                    className="h-full w-full object-cover"
                  />
                )}

                {!cameraActive && !previewUrl && (
                  <div className="flex h-full flex-col items-center justify-center p-6 text-center text-slate-200">
                    <Camera className="h-10 w-10 text-slate-400" />
                    <p className="mt-3 text-sm font-medium text-white">Camera preview off</p>
                    <p className="mt-1 max-w-xs text-xs text-slate-400">
                      Grant camera access when prompted to take a photo of your surroundings.
                    </p>
                  </div>
                )}

                {analyzing && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/65 text-white">
                    <div className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium">
                      <ScanLine className="h-4 w-4 animate-spin" />
                      Checking AIT landmark dataset...
                    </div>
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                  {cameraError}
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={() =>
                      openCameraWith({ deviceId: selectedDeviceId, facingMode: preferredFacing })
                    }
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0B1E3B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#16315e]"
                  >
                    <Camera className="h-4 w-4" />
                    {previewUrl ? 'Open Camera Again' : 'Open Camera'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={handleCaptureLivePhoto}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1A73E8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1557B0] disabled:opacity-50"
                    >
                      <ScanLine className="h-4 w-4" />
                      Take Photo &amp; Identify
                    </button>
                    <button
                      type="button"
                      onClick={handleSwitchCamera}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Flip Camera
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {activeTab === 'manual' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-[#0B1E3B]">Option C: Select Manually</h2>
              <p className="mt-1 text-sm text-slate-600">
                Tap the building, entrance, or road junction where you are currently standing.
              </p>

              <input
                type="text"
                value={manualSearch}
                onChange={(e) => setManualSearch(e.target.value)}
                placeholder="Filter buildings or junctions..."
                aria-label="Filter buildings or junctions"
                className="mt-3 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-[#1A73E8] focus:bg-white focus:outline-none"
              />

              <div className="mt-3 h-[340px] w-full overflow-hidden rounded-xl border border-slate-200">
                <CampusSvgMap
                  locations={locations}
                  pathways={pathways}
                  activeRoute={null}
                  startLocationId={confirmedStartId}
                  destinationLocationId={null}
                  selectedLocationId={candidateLocationId}
                  showJunctions
                  hideLegend
                  onSelectLocation={(loc) => {
                    if (loc.walkable) {
                      setCandidateLocationId(loc.id);
                      setConfirmedStartId(null);
                    }
                  }}
                />
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {filteredManualLocations.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => {
                      setCandidateLocationId(loc.id);
                      setConfirmedStartId(null);
                    }}
                    className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                      candidateLocationId === loc.id
                        ? 'border-[#1A73E8] bg-sky-50 font-semibold text-[#0B1E3B]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{loc.name}</span>
                    <span className="shrink-0 text-[11px] text-slate-400">{loc.category}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Map highlight for photo match results */}
          {activeTab !== 'manual' && candidateLoc && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0B1E3B]">
                  Suggested Spot on Campus Map
                </h3>
                <span className="text-xs font-medium text-slate-500">{candidateLoc.name}</span>
              </div>
              <div className="h-[280px] w-full overflow-hidden rounded-xl border border-slate-200">
                <CampusSvgMap
                  locations={locations}
                  pathways={pathways}
                  activeRoute={quickRoute}
                  startLocationId={confirmedStartId ?? candidateLoc.id}
                  destinationLocationId={quickDestId}
                  selectedLocationId={candidateLoc.id}
                  hideLegend
                />
              </div>
            </div>
          )}
        </div>

        {/* Right: Recognition Results & Mandatory User Confirmation */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-[#0B1E3B]">Location Confirmation</h2>

            {analyzing && (
              <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-[#0B1E3B]">
                <ScanLine className="h-4 w-4 animate-spin text-[#1A73E8]" />
                Comparing photo with verified AIT landmarks...
              </div>
            )}

            {analysisError && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Recognition unavailable</p>
                  <p className="mt-0.5">{analysisError}</p>
                </div>
              </div>
            )}

            {!analyzing && !result && !candidateLoc && !analysisError && (
              <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                <div className="flex items-start gap-2.5">
                  <Compass className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <p>
                    No location selected yet. Upload a photo, capture a live photo, or tap a spot
                    manually on the map. We never guess or assume you are at the Main Entrance.
                  </p>
                </div>
              </div>
            )}

            {/* Photo Match Feedback */}
            {result && activeTab !== 'manual' && (
              <div className="mt-4 space-y-3">
                <div
                  className={`rounded-xl border p-4 text-xs ${
                    result.status === 'verified'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                      : result.status === 'uncertain'
                        ? 'border-amber-200 bg-amber-50 text-amber-950'
                        : 'border-slate-200 bg-slate-50 text-slate-800'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {result.status === 'verified' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
                    ) : (
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    )}
                    <div>
                      <div className="font-semibold">{result.message}</div>
                      {result.confidence > 0 && (
                        <div className="mt-1 font-mono tabular-nums">
                          Match confidence: {Math.round(result.confidence * 100)}%
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {result.aiSignboardHint && (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <strong className="text-slate-900">Observation:</strong> {result.aiSignboardHint}
                  </p>
                )}

                {result.candidates.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-slate-700">
                      Closest registered landmarks — tap one to confirm:
                    </p>
                    <div className="mt-2 space-y-2">
                      {result.candidates.map((c) => {
                        const isChosen = candidateLocationId === c.locationId;
                        return (
                          <button
                            key={c.landmarkId}
                            type="button"
                            onClick={() => {
                              setCandidateLocationId(c.locationId);
                              setConfirmedStartId(null);
                            }}
                            className={`flex w-full items-center justify-between gap-3 rounded-xl border p-2.5 text-left transition ${
                              isChosen
                                ? 'border-[#1A73E8] bg-sky-50'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {c.imageDataUrl && (
                                <img
                                  src={c.imageDataUrl}
                                  alt={c.label}
                                  referrerPolicy="no-referrer"
                                  className="h-10 w-14 shrink-0 rounded-lg object-cover"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-slate-900">
                                  {c.locationName}
                                </div>
                                <div className="truncate text-[11px] text-slate-500">{c.label}</div>
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-xs font-semibold text-[#0B1E3B] tabular-nums">
                              {Math.round(c.similarity * 100)}%
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(result.status === 'unknown' ||
                  result.status === 'poor_quality' ||
                  result.status === 'no_reference_database') && (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('manual')}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16315e]"
                    >
                      <MapPin className="h-4 w-4" />
                      Select My Location Manually
                    </button>
                    {result.status === 'no_reference_database' && (
                      <button
                        type="button"
                        onClick={onOpenAdminLandmarks}
                        className="inline-flex min-h-[40px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Add Verified AIT Photos in Admin Studio
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Explicit Confirmation Box */}
            {candidateLoc && !confirmedLoc && (
              <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50/70 p-4">
                <p className="text-xs font-medium text-[#1A73E8]">Please confirm your location</p>
                <p className="mt-1 text-base font-bold text-[#0B1E3B]">{candidateLoc.name}</p>
                <p className="mt-0.5 text-xs text-slate-600">{candidateLoc.category}</p>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmCandidate}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0d625b]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Yes, I&apos;m here
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCandidateLocationId(null);
                      setActiveTab('manual');
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Not here
                  </button>
                </div>
              </div>
            )}

            {/* Confirmed State & Next Actions */}
            {confirmedLoc && (
              <div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E]" />
                  <div>
                    <p className="text-xs font-medium text-[#0F766E]">Starting location confirmed</p>
                    <p className="text-base font-bold text-[#0B1E3B]">{confirmedLoc.name}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Optional: pick a destination right away
                  </label>
                  <select
                    value={quickDestId ?? ''}
                    onChange={(e) =>
                      setQuickDestId(e.target.value ? Number(e.target.value) : null)
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
                  >
                    <option value="">Choose destination...</option>
                    {locations
                      .filter(
                        (l) =>
                          l.walkable && l.nodeType !== 'junction' && l.id !== confirmedLoc.id,
                      )
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} ({l.category})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => onLocationVerified(confirmedLoc.id)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1A73E8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1557B0]"
                  >
                    <Navigation className="h-4 w-4" />
                    Plan Route from {confirmedLoc.name}
                  </button>

                  {quickRoute?.found && quickDestId && onStartARFromDetected && (
                    <button
                      type="button"
                      onClick={() =>
                        onStartARFromDetected(quickRoute, confirmedLoc.id, quickDestId)
                      }
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0d625b]"
                    >
                      Start Walking Navigation ({quickRoute.totalDistanceMeters} m)
                    </button>
                  )}

                  {onOpen3DWithRoute && (
                    <button
                      type="button"
                      onClick={() => onOpen3DWithRoute(confirmedLoc.id, quickDestId)}
                      className="inline-flex min-h-[40px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      View 3D Walkthrough
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
