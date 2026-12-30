import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { requestCampusGpsFix } from '../utils/campusGps.ts';
import {
  AlertTriangle,
  ArrowUp,
  Box,
  Camera,
  CheckCircle2,
  Compass,
  MapPin,
  Navigation,
  RefreshCw,
  ScanLine,
  Upload,
} from 'lucide-react';
import { CampusSvgMap } from '../components/CampusSvgMap.tsx';
import { calculateAStarRoute, computeBearingDeg, normalizeAngleDelta } from '../shared/astar.ts';
import type { AStarResult, CampusLocation, PathwayEdge, VisionRecognitionResult } from '../shared/types.ts';
import {
  extractDescriptorFromImageFile,
  extractFrameFromVideo,
  getCameraPermissionState,
  identifyFrameOnServer,
  listVideoCameras,
  startCameraStream,
  stopCameraStream,
  type ActiveCameraInfo,
  type CameraDeviceInfo,
  type CameraPermissionStatus,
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

function formatRelativeTurn(relDeg: number): string {
  const abs = Math.abs(relDeg);
  if (abs <= 20) return 'Straight ahead along your facing direction';
  if (abs >= 150) return `Turn around (${Math.round(abs)}°)`;
  if (relDeg > 0) return `Turn right ${Math.round(abs)}° from current heading`;
  return `Turn left ${Math.round(abs)}° from current heading`;
}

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

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [autoScan, setAutoScan] = useState(true);
  const [useSignboardAssist, setUseSignboardAssist] = useState(true);
  const [result, setResult] = useState<VisionRecognitionResult | null>(null);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [headingDeg, setHeadingDeg] = useState<number>(0);
  const [compassLive, setCompassLive] = useState(false);
  const [lastPreviewUrl, setLastPreviewUrl] = useState<string | null>(null);
  const [quickDestId, setQuickDestId] = useState<number | null>(null);
  const [cameraPermission, setCameraPermission] = useState<CameraPermissionStatus>('unknown');
  const [availableCameras, setAvailableCameras] = useState<CameraDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | undefined>(undefined);
  const [preferredFacing, setPreferredFacing] = useState<'environment' | 'user'>('environment');
  const [activeCameraInfo, setActiveCameraInfo] = useState<Omit<ActiveCameraInfo, 'stream'> | null>(null);

  useEffect(() => {
    requestCampusGpsFix(
      (reading) => {
        setGpsCoords({
          lat: Math.round(reading.latitude * 100000) / 100000,
          lng: Math.round(reading.longitude * 100000) / 100000,
          acc: Math.round(reading.accuracyMeters),
        });
      },
      () => {},
    );

    const onOrient = (ev: DeviceOrientationEvent) => {
      const webkitHeading = (ev as DeviceOrientationEvent & { webkitCompassHeading?: number })
        .webkitCompassHeading;
      if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
        setHeadingDeg(Math.round(webkitHeading) % 360);
        setCompassLive(true);
        return;
      }
      if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        setHeadingDeg(Math.round((360 - ev.alpha) % 360));
        setCompassLive(true);
      }
    };
    window.addEventListener('deviceorientationabsolute', onOrient as EventListener);
    window.addEventListener('deviceorientation', onOrient);

    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrient as EventListener);
      window.removeEventListener('deviceorientation', onOrient);
      stopCameraStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  const openCameraWith = async (opts?: { deviceId?: string; facingMode?: 'environment' | 'user' }) => {
    setCameraError(null);
    if (!videoRef.current) return;
    stopCameraStream(streamRef.current);
    streamRef.current = null;
    setCameraPermission(await getCameraPermissionState());
    try {
      const info = await startCameraStream(videoRef.current, opts);
      streamRef.current = info.stream;
      setActiveCameraInfo({
        activeDeviceId: info.activeDeviceId,
        label: info.label,
        facingMode: info.facingMode,
        width: info.width,
        height: info.height,
        orientation: info.orientation,
      });
      setCameraPermission('granted');
      setCameraActive(true);
      const devices = await listVideoCameras();
      setAvailableCameras(devices);
    } catch (err) {
      setCameraActive(false);
      setCameraPermission(await getCameraPermissionState());
      setCameraError(err instanceof Error ? err.message : 'Camera permission denied.');
    }
  };

  const handleStartCamera = async () => {
    await openCameraWith({ deviceId: selectedDeviceId, facingMode: preferredFacing });
  };

  const handleSwitchCamera = async () => {
    if (availableCameras.length > 1) {
      const idx = availableCameras.findIndex(
        (d) => d.deviceId === (selectedDeviceId ?? activeCameraInfo?.activeDeviceId),
      );
      const nextCam = availableCameras[(idx + 1) % availableCameras.length];
      setSelectedDeviceId(nextCam.deviceId);
      setPreferredFacing(nextCam.facingHint === 'user' ? 'user' : 'environment');
      if (cameraActive) await openCameraWith({ deviceId: nextCam.deviceId });
    } else {
      const nextFacing = preferredFacing === 'environment' ? 'user' : 'environment';
      setSelectedDeviceId(undefined);
      setPreferredFacing(nextFacing);
      if (cameraActive) await openCameraWith({ facingMode: nextFacing });
    }
  };

  const handleStopCamera = () => {
    stopCameraStream(streamRef.current);
    streamRef.current = null;
    setCameraActive(false);
    setActiveCameraInfo(null);
  };

  const handleCaptureAndRecognize = useCallback(async (allowAi = true) => {
    if (!videoRef.current || !cameraActive || analyzing) return;
    setAnalyzing(true);
    try {
      const needAi = allowAi && useSignboardAssist;
      const frame = extractFrameFromVideo(videoRef.current, { includePreview: needAi });
      if (!frame) {
        setResult({
          status: 'poor_quality',
          detectedLocationId: null,
          detectedLocationName: null,
          confidence: 0,
          message: 'Camera stream is still initializing. Wait a moment and capture again.',
          qualityIssues: ['Video frame not ready'],
          candidates: [],
          frameTimestamp: Date.now(),
        });
        return;
      }
      if (frame.previewDataUrl) setLastPreviewUrl(frame.previewDataUrl);
      const res = await identifyFrameOnServer(frame, needAi);
      setResult(res);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Recognition failed.');
    } finally {
      setAnalyzing(false);
    }
  }, [analyzing, cameraActive, useSignboardAssist]);

  // Auto-scan live camera using instant local matching (0 AI quota used while scanning)
  useEffect(() => {
    if (!autoScan || !cameraActive || result?.status === 'verified') return;
    const timer = window.setInterval(() => {
      handleCaptureAndRecognize(false);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [autoScan, cameraActive, handleCaptureAndRecognize, result?.status]);

  const handleTestPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalyzing(true);
    setCameraError(null);
    try {
      const frame = await extractDescriptorFromImageFile(file);
      setLastPreviewUrl(frame.previewDataUrl);
      const res = await identifyFrameOnServer(frame, useSignboardAssist);
      setResult(res);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Failed to process uploaded photo.');
    } finally {
      setAnalyzing(false);
      e.target.value = '';
    }
  };

  const recognizedLoc = useMemo(() => {
    if (!result?.detectedLocationId) return null;
    if (result.status !== 'verified' && result.status !== 'uncertain') return null;
    return locations.find((l) => l.id === result.detectedLocationId) ?? null;
  }, [locations, result]);

  const verifiedLoc = result?.status === 'verified' ? recognizedLoc : null;

  // Connected outward pathways from the recognized node (so user sees immediate directions around them)
  const nearbyDirections = useMemo(() => {
    if (!recognizedLoc) return [];
    const locMap = new Map(locations.map((l) => [l.id, l]));
    const dirs: Array<{ target: CampusLocation; distanceMeters: number; bearingDeg: number }> = [];
    for (const edge of pathways) {
      if (edge.restricted) continue;
      let target: CampusLocation | undefined;
      if (edge.fromLocationId === recognizedLoc.id) {
        target = locMap.get(edge.toLocationId);
      } else if (edge.bidirectional && edge.toLocationId === recognizedLoc.id) {
        target = locMap.get(edge.fromLocationId);
      }
      if (!target || !target.walkable) continue;
      dirs.push({
        target,
        distanceMeters: edge.distanceMeters,
        bearingDeg: Math.round(computeBearingDeg(recognizedLoc, target)),
      });
    }
    return dirs.sort((a, b) => a.distanceMeters - b.distanceMeters).slice(0, 4);
  }, [locations, pathways, recognizedLoc]);

  // Quick A* route from verified/recognized location to chosen destination
  const quickRoute = useMemo(() => {
    if (!recognizedLoc || !quickDestId || recognizedLoc.id === quickDestId) return null;
    return calculateAStarRoute(locations, pathways, recognizedLoc.id, quickDestId);
  }, [locations, pathways, recognizedLoc, quickDestId]);

  const activeMoveStep = quickRoute?.found ? quickRoute.steps[0] ?? null : null;
  const moveBearing = activeMoveStep?.bearingDeg ?? nearbyDirections[0]?.bearingDeg ?? headingDeg;
  const relMoveDeg = normalizeAngleDelta(moveBearing - headingDeg);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-emerald-800">
            Visual Localization &amp; Movement Guidance · Step 1 of Wayfinding
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#0B1E3B]">
            Detect My Current Campus Location
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Point your camera at any AIT building facade, entrance, or signboard—or upload a campus
            snapshot. Once recognized, we show your exact campus position and live movement direction.
          </p>
        </div>
        <div className="text-right text-xs text-slate-500">
          Verified landmarks in database:{' '}
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {verifiedLandmarkCount}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Camera Preview Column */}
        <div className="space-y-4 lg:col-span-7">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />

            {!cameraActive && lastPreviewUrl && (
              <div className="relative h-full w-full">
                <img
                  src={lastPreviewUrl}
                  alt="Analyzed campus snapshot"
                  className="h-full w-full object-cover opacity-90"
                />
                <div className="absolute right-3 bottom-3 left-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/85 px-3.5 py-2.5 text-xs text-white">
                  <span>Analyzed snapshot preview</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleStartCamera}
                      className="rounded-md bg-emerald-700 px-2.5 py-1 font-semibold text-white hover:bg-emerald-600"
                    >
                      Start Camera
                    </button>
                    <label className="cursor-pointer rounded-md border border-white/25 bg-white/10 px-2.5 py-1 font-medium text-white hover:bg-white/20">
                      New Photo
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleTestPhotoUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {!cameraActive && !lastPreviewUrl && (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center text-slate-200">
                <Camera className="h-10 w-10 text-slate-400" />
                <h2 className="mt-3 text-base font-semibold text-white">
                  Rear Camera Localization Ready
                </h2>
                <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
                  Camera frames are matched against verified AIT building photographs and read for
                  campus signboards before pinpointing your location and route direction.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleStartCamera}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    <Camera className="h-4 w-4" />
                    Enable Rear Camera
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800">
                    <Upload className="h-4 w-4" />
                    Analyze Snapshot Photo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleTestPhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}

            {cameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-44 w-56 rounded-xl border-2 border-white/50" />
              </div>
            )}

            {analyzing && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 text-white">
                <div className="flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium">
                  <ScanLine className="h-4 w-4 animate-spin" />
                  Recognizing building &amp; signboard...
                </div>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {cameraError}
            </div>
          )}

          {/* Camera Action Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              {cameraActive ? (
                <>
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => handleCaptureAndRecognize(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#0B1E3B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#162f59] disabled:opacity-50"
                  >
                    <ScanLine className="h-4 w-4" />
                    Capture &amp; Verify Location
                  </button>
                  <button
                    type="button"
                    onClick={handleSwitchCamera}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Switch Camera
                  </button>
                  <button
                    type="button"
                    onClick={handleStopCamera}
                    className="rounded-lg border border-slate-300 px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Stop Camera
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleStartCamera}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0B1E3B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#162f59]"
                >
                  <Camera className="h-4 w-4" />
                  Start Camera
                </button>
              )}

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5" />
                Upload Frame
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleTestPhotoUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              {cameraActive && (
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={autoScan}
                    onChange={(e) => setAutoScan(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Auto-scan
                </label>
              )}
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={useSignboardAssist}
                  onChange={(e) => setUseSignboardAssist(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                AI building &amp; signboard recognition
              </label>
            </div>
            <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
              <span>
                Permission: <strong className="text-slate-700">{cameraPermission}</strong> · Status:{' '}
                <strong className="text-slate-700">
                  {cameraActive
                    ? `Active (${activeCameraInfo?.width ?? 0}×${activeCameraInfo?.height ?? 0} ${activeCameraInfo?.orientation ?? ''}, ${activeCameraInfo?.facingMode ?? ''})`
                    : 'Stopped'}
                </strong>
              </span>
              <span className="font-mono font-semibold text-slate-800">
                Confidence: {result ? `${Math.round(result.confidence * 100)}%` : '—'}
              </span>
            </div>
          </div>

          {/* Live Recognized Campus Map & Movement Direction */}
          {recognizedLoc && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#0B1E3B]">
                    Recognized Campus Position: {recognizedLoc.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Select a destination on the right (or click any building on the map) to see your
                    route and movement direction.
                  </p>
                </div>
                {quickRoute?.found && (
                  <span className="rounded-md bg-sky-50 px-2.5 py-1 font-mono text-xs font-semibold text-[#0B1E3B] tabular-nums">
                    {quickRoute.totalDistanceMeters} m · {quickRoute.steps.length} segments
                  </span>
                )}
              </div>

              <div className="h-[360px] w-full">
                <CampusSvgMap
                  locations={locations}
                  pathways={pathways}
                  activeRoute={quickRoute}
                  startLocationId={recognizedLoc.id}
                  destinationLocationId={quickDestId}
                  selectedLocationId={quickDestId ?? recognizedLoc.id}
                  onSelectLocation={(loc) => {
                    if (loc.walkable && loc.nodeType !== 'junction' && loc.id !== recognizedLoc.id) {
                      setQuickDestId(loc.id);
                    }
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Recognition Status, Movement Direction & Evidence Column */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-[#0B1E3B]">Current Location Analysis</h2>

            {!result ? (
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                No camera frame analyzed yet. Start your camera or upload a photo of your current
                surroundings. The system never assumes you are at the Main Entrance automatically.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <div
                  className={`rounded-xl border p-4 ${
                    result.status === 'verified'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                      : result.status === 'uncertain'
                        ? 'border-amber-200 bg-amber-50 text-amber-950'
                        : 'border-slate-200 bg-slate-50 text-slate-900'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {result.status === 'verified' ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    )}
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide">
                        Position Status: {result.status.replace(/_/g, ' ')}
                      </div>
                      <div className="mt-1 text-sm font-semibold">{result.message}</div>
                      {result.confidence > 0 && (
                        <div className="mt-1 font-mono text-xs tabular-nums">
                          Recognition confidence: {Math.round(result.confidence * 100)}%
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {result.aiSignboardHint && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">Visual Observation: </span>
                    {result.aiSignboardHint}
                  </div>
                )}

                {/* Quick Destination & Live Movement Direction Panel */}
                {recognizedLoc && (
                  <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/60 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#0B1E3B]">
                        Direction Along Movement
                      </span>
                      <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                        Heading {headingDeg}° {compassLive ? '(Live)' : '(Manual)'}
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600">
                        Where do you want to walk from {recognizedLoc.name}?
                      </label>
                      <select
                        value={quickDestId ?? ''}
                        onChange={(e) =>
                          setQuickDestId(e.target.value ? Number(e.target.value) : null)
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0B1E3B] focus:outline-none"
                      >
                        <option value="">Choose destination to preview direction...</option>
                        {locations
                          .filter((l) => l.walkable && l.nodeType !== 'junction' && l.id !== recognizedLoc.id)
                          .map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name} ({l.category})
                            </option>
                          ))}
                      </select>
                    </div>

                    {/* Live Directional Arrow Indicator */}
                    {(activeMoveStep || nearbyDirections.length > 0) && (
                      <div className="flex items-center gap-3 rounded-lg border border-sky-200 bg-white p-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#0B1E3B] text-sky-300">
                          <ArrowUp
                            className="h-6 w-6 transition-transform duration-150"
                            style={{ transform: `rotate(${relMoveDeg}deg)` }}
                          />
                        </div>
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="font-bold text-slate-900">
                            {activeMoveStep
                              ? activeMoveStep.instruction
                              : `Nearest path: ${nearbyDirections[0].target.name} (${nearbyDirections[0].distanceMeters} m)`}
                          </div>
                          <div className="mt-0.5 text-[11px] text-sky-800">
                            {formatRelativeTurn(relMoveDeg)} · Route bearing {moveBearing}°
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Heading slider fallback when testing without mobile magnetometer */}
                    {!compassLive && (
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                        <span>Adjust facing direction:</span>
                        <input
                          type="range"
                          min={0}
                          max={359}
                          value={headingDeg}
                          onChange={(e) => setHeadingDeg(Number(e.target.value))}
                          className="w-36 accent-[#0B1E3B]"
                        />
                      </div>
                    )}

                    {/* Immediate Action Buttons */}
                    <div className="flex flex-col gap-2 pt-1">
                      {quickRoute?.found && quickDestId && onStartARFromDetected && (
                        <button
                          type="button"
                          onClick={() => onStartARFromDetected(quickRoute, recognizedLoc.id, quickDestId)}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1A73E8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1557B0]"
                        >
                          <Navigation className="h-4 w-4 text-white" />
                          Start Live Turn-by-Turn Navigation
                        </button>
                      )}

                      {onOpen3DWithRoute && (
                        <button
                          type="button"
                          onClick={() => onOpen3DWithRoute(recognizedLoc.id, quickDestId)}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-sky-700/30 bg-white px-4 py-2 text-xs font-semibold text-[#0B1E3B] hover:bg-sky-50"
                        >
                          <Box className="h-3.5 w-3.5 text-sky-700" />
                          {quickDestId ? 'Preview Route in 3D Campus' : 'View Position in 3D Campus'}
                        </button>
                      )}

                      {verifiedLoc && (
                        <button
                          type="button"
                          onClick={() => onLocationVerified(verifiedLoc.id)}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          Confirm &amp; Plan Route from {verifiedLoc.name}
                        </button>
                      )}
                    </div>

                    {nearbyDirections.length > 0 && !quickDestId && (
                      <div className="border-t border-sky-200/70 pt-2">
                        <div className="text-[11px] font-semibold text-slate-700">
                          Connected Pathways from Here:
                        </div>
                        <div className="mt-1.5 space-y-1">
                          {nearbyDirections.map((nd) => (
                            <div
                              key={nd.target.id}
                              className="flex items-center justify-between text-[11px] text-slate-600"
                            >
                              <span className="truncate">→ {nd.target.name}</span>
                              <span className="font-mono text-slate-800 tabular-nums">
                                {nd.distanceMeters} m · {nd.bearingDeg}°
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {result.status === 'no_reference_database' && (
                  <button
                    type="button"
                    onClick={onOpenAdminLandmarks}
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Upload &amp; Approve Campus Photos in Admin Studio
                  </button>
                )}

                {result.candidates.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold text-slate-700">
                      Top Reference Matches
                    </div>
                    <div className="mt-2 space-y-2">
                      {result.candidates.map((c) => (
                        <div
                          key={c.landmarkId}
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 p-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <img
                              src={c.imageDataUrl}
                              alt={c.label}
                              className="h-10 w-14 shrink-0 rounded object-cover"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-slate-900">
                                {c.locationName}
                              </div>
                              <div className="truncate text-[11px] text-slate-500">{c.label}</div>
                            </div>
                          </div>
                          <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                            {Math.round(c.similarity * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {lastPreviewUrl && cameraActive && (
                  <button
                    type="button"
                    onClick={() => handleCaptureAndRecognize(true)}
                    disabled={analyzing}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1E3B] hover:underline disabled:opacity-40"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Capture
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Supporting Sensor Telemetry */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Compass className="h-4 w-4 text-slate-500" />
              Supporting Device Signals
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="text-slate-500">GPS Coordinates</div>
                <div className="mt-0.5 font-mono text-slate-900 tabular-nums">
                  {gpsCoords ? `${gpsCoords.lat}, ${gpsCoords.lng}` : 'Unavailable'}
                </div>
                {gpsCoords && (
                  <div className="text-[11px] text-slate-500">±{gpsCoords.acc} m</div>
                )}
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <div className="text-slate-500">Compass Heading</div>
                <div className="mt-0.5 font-mono text-slate-900 tabular-nums">
                  {compassLive ? `${headingDeg}° (Live)` : `${headingDeg}° (Manual)`}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
