import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Footprints,
  Map as MapIcon,
  Navigation,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Smartphone,
  Sparkles,
  SquareTerminal,
} from 'lucide-react';
import { ARArrowCanvas } from '../ar/ARArrowCanvas.tsx';
import {
  createInitialMovementState,
  evaluateMovementObservation,
  type MovementTrackerState,
} from '../navigation/movementTracker.ts';
import { normalizeAngleDelta } from '../shared/astar.ts';
import type { AStarResult, CampusLocation, PathwayEdge, VisionRecognitionResult } from '../shared/types.ts';
import {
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
import { authFetch } from '../lib/firebase.ts';

interface LiveARPageProps {
  locations: CampusLocation[];
  pathways: PathwayEdge[];
  initialRoute: AStarResult;
  startLocationId: number;
  destinationLocationId: number;
  accessibleOnly: boolean;
  initialDemoMode?: boolean;
  onExit: () => void;
  onSwitchTo2DMap?: () => void;
  onSwitchTo3DView?: () => void;
  onHistoryUpdated: () => void;
}

interface OrientationPermissionAPI {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export const LiveARPage: React.FC<LiveARPageProps> = ({
  locations,
  pathways,
  initialRoute,
  startLocationId,
  destinationLocationId,
  accessibleOnly,
  initialDemoMode = false,
  onExit,
  onSwitchTo2DMap,
  onSwitchTo3DView,
  onHistoryUpdated,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastStepPeakRef = useRef<number>(0);
  const motionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevLumaRef = useRef<Float32Array | null>(null);

  const [demoMode, setDemoMode] = useState(initialDemoMode);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [headingDeg, setHeadingDeg] = useState<number>(
    initialRoute.steps[0]?.bearingDeg ?? 0,
  );
  const [compassLive, setCompassLive] = useState(false);
  const [needsCompassPrompt, setNeedsCompassPrompt] = useState(false);
  const [stepCount, setStepCount] = useState(0);
  const [motionSpeed, setMotionSpeed] = useState(1.0);
  const [opticalMotionDelta, setOpticalMotionDelta] = useState(0);
  const [movementState, setMovementState] = useState<'moving' | 'turning' | 'stationary'>('stationary');
  const [gpsSpeedMps, setGpsSpeedMps] = useState<number | null>(null);

  const [tracker, setTracker] = useState<MovementTrackerState>(() =>
    createInitialMovementState(
      startLocationId,
      destinationLocationId,
      initialRoute,
      initialRoute.steps[0]?.bearingDeg ?? 0,
    ),
  );
  const [lastVision, setLastVision] = useState<VisionRecognitionResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [autoScan, setAutoScan] = useState(true);
  const [arrivalDismissed, setArrivalDismissed] = useState(false);
  const [historyId, setHistoryId] = useState<number | null>(null);
  const [showArcoreDrawer, setShowArcoreDrawer] = useState(false);
  const [showControlsDock, setShowControlsDock] = useState(initialDemoMode);
  const [mobileTestMode, setMobileTestMode] = useState(false);
  const [cameraPermission, setCameraPermission] = useState<CameraPermissionStatus>('unknown');
  const [availableCameras, setAvailableCameras] = useState<CameraDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | undefined>(undefined);
  const [preferredFacing, setPreferredFacing] = useState<'environment' | 'user'>('environment');
  const [activeCameraInfo, setActiveCameraInfo] = useState<Omit<ActiveCameraInfo, 'stream'> | null>(null);
  const [lastSuccessfulLandmark, setLastSuccessfulLandmark] = useState<{
    name: string;
    confidence: number;
    timeLabel: string;
  } | null>(null);
  const [demoWrongTurnNodeId, setDemoWrongTurnNodeId] = useState<number | ''>('');
  const [trackingElapsedSec, setTrackingElapsedSec] = useState(0);
  const [hasLiveVerified, setHasLiveVerified] = useState(false);
  const lastAiScanAtRef = useRef(0);
  const scanningRef = useRef(false);

  const destLoc = useMemo(
    () => locations.find((l) => l.id === destinationLocationId) ?? null,
    [locations, destinationLocationId],
  );
  const currentLoc = useMemo(
    () => locations.find((l) => l.id === tracker.lastVerifiedNodeId) ?? null,
    [locations, tracker.lastVerifiedNodeId],
  );

  // Create initial history trip record
  useEffect(() => {
    const startName = locations.find((l) => l.id === startLocationId)?.name ?? 'Start';
    const endName = destLoc?.name ?? 'Destination';

    authFetch('/api/history', {
      method: 'POST',
      body: JSON.stringify({
        startLocationId,
        endLocationId: destinationLocationId,
        startName,
        endName,
        distanceMeters: initialRoute.totalDistanceMeters,
        durationSec: initialRoute.estimatedDurationSec,
        status: demoMode ? 'demo_in_progress' : 'in_progress',
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.entry?.id) setHistoryId(data.entry.id);
      })
      .catch(() => {});
  }, [startLocationId, destinationLocationId]);

  // Listen for mobile compass orientation (prefer deviceorientationabsolute + iOS webkitCompassHeading)
  useEffect(() => {
    const orientApi = DeviceOrientationEvent as unknown as OrientationPermissionAPI;
    if (typeof orientApi?.requestPermission === 'function') {
      setNeedsCompassPrompt(true);
    }

    const handleOrient = (ev: DeviceOrientationEvent) => {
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

    window.addEventListener('deviceorientationabsolute', handleOrient as EventListener);
    window.addEventListener('deviceorientation', handleOrient);
    return () => {
      window.removeEventListener('deviceorientationabsolute', handleOrient as EventListener);
      window.removeEventListener('deviceorientation', handleOrient);
    };
  }, []);

  const requestCompassPermission = async () => {
    try {
      const orientApi = DeviceOrientationEvent as unknown as OrientationPermissionAPI;
      if (typeof orientApi?.requestPermission === 'function') {
        const res = await orientApi.requestPermission();
        if (res === 'granted') {
          setNeedsCompassPrompt(false);
          setCompassLive(true);
        }
      }
    } catch {
      // Ignore user denial; manual heading slider stays available
    }
  };

  // Accelerometer pedometer step cadence + optional GPS ground speed tracking
  useEffect(() => {
    const handleMotion = (ev: DeviceMotionEvent) => {
      const acc = ev.accelerationIncludingGravity ?? ev.acceleration;
      if (!acc) return;
      const mag = Math.hypot(acc.x ?? 0, acc.y ?? 0, acc.z ?? 0);
      const now = Date.now();
      if (mag > 12.6 && now - lastStepPeakRef.current > 360) {
        lastStepPeakRef.current = now;
        setStepCount((c) => c + 1);
        setMotionSpeed(1.75);
      }
    };
    window.addEventListener('devicemotion', handleMotion);

    const decayTimer = window.setInterval(() => {
      if (Date.now() - lastStepPeakRef.current > 1200) {
        setMotionSpeed(0.85);
      }
    }, 600);

    let geoWatchId: number | null = null;
    if ('geolocation' in navigator && !demoMode) {
      geoWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (typeof pos.coords.speed === 'number' && pos.coords.speed >= 0) {
            setGpsSpeedMps(Math.round(pos.coords.speed * 10) / 10);
          }
          if (
            typeof pos.coords.heading === 'number' &&
            Number.isFinite(pos.coords.heading) &&
            (pos.coords.speed ?? 0) > 0.6 &&
            !compassLive
          ) {
            setHeadingDeg(Math.round(pos.coords.heading) % 360);
          }
        },
        () => {
          // Geolocation optional; visual + compass tracking continue
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 6000 },
      );
    }

    return () => {
      window.removeEventListener('devicemotion', handleMotion);
      window.clearInterval(decayTimer);
      if (geoWatchId !== null) {
        navigator.geolocation.clearWatch(geoWatchId);
      }
    };
  }, [demoMode, compassLive]);

  // Optical camera frame movement analyzer (verifies if user is walking/moving or stationary)
  useEffect(() => {
    if (demoMode || !cameraActive) {
      prevLumaRef.current = null;
      return;
    }

    const sampleMotion = () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0) return;

      if (!motionCanvasRef.current) {
        const c = document.createElement('canvas');
        c.width = 24;
        c.height = 18;
        motionCanvasRef.current = c;
      }
      const ctx = motionCanvasRef.current.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, 24, 18);
      const { data } = ctx.getImageData(0, 0, 24, 18);
      const currLuma = new Float32Array(24 * 18);
      for (let i = 0; i < 24 * 18; i++) {
        const idx = i * 4;
        currLuma[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      }

      if (prevLumaRef.current) {
        let diffSum = 0;
        for (let i = 0; i < currLuma.length; i++) {
          diffSum += Math.abs(currLuma[i] - prevLumaRef.current[i]);
        }
        const meanDelta = Math.round((diffSum / currLuma.length) * 10) / 10;
        setOpticalMotionDelta(meanDelta);

        const recentStep = Date.now() - lastStepPeakRef.current < 1400;
        if (meanDelta >= 4.5 || recentStep || (gpsSpeedMps ?? 0) > 0.35) {
          setMovementState('moving');
          setMotionSpeed(1.85);
        } else if (meanDelta >= 1.8) {
          setMovementState('turning');
          setMotionSpeed(1.25);
        } else {
          setMovementState('stationary');
          setMotionSpeed(0.72);
        }
      }

      prevLumaRef.current = currLuma;
    };

    const timer = window.setInterval(sampleMotion, 480);
    return () => window.clearInterval(timer);
  }, [demoMode, cameraActive, gpsSpeedMps]);

  // Reset arrival popup visibility whenever a new route arrives at destination
  useEffect(() => {
    if (tracker.status === 'arrived_verified') {
      setArrivalDismissed(false);
    }
  }, [tracker.status]);

  // Manage camera stream lifecycle & device switching when not in Demo Mode
  useEffect(() => {
    if (demoMode) {
      stopCameraStream(streamRef.current);
      streamRef.current = null;
      setCameraActive(false);
      setActiveCameraInfo(null);
      return;
    }

    let cancelled = false;
    const bootCamera = async () => {
      if (!videoRef.current) return;
      setCameraError(null);
      stopCameraStream(streamRef.current);
      streamRef.current = null;
      const permBefore = await getCameraPermissionState();
      if (!cancelled) setCameraPermission(permBefore);

      try {
        const info = await startCameraStream(videoRef.current, {
          deviceId: selectedDeviceId,
          facingMode: preferredFacing,
        });
        if (cancelled) {
          stopCameraStream(info.stream);
          return;
        }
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
        if (!cancelled) setAvailableCameras(devices);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Camera access denied. Use Demo Mode below to simulate navigation.';
        if (!cancelled) {
          setCameraActive(false);
          setCameraError(msg);
          setCameraPermission(await getCameraPermissionState());
        }
      }
    };
    bootCamera();

    const syncOrientation = () => {
      const video = videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight) return;
      setActiveCameraInfo((prev) =>
        prev
          ? {
              ...prev,
              width: video.videoWidth,
              height: video.videoHeight,
              orientation: video.videoHeight > video.videoWidth ? 'portrait' : 'landscape',
            }
          : prev,
      );
    };
    window.addEventListener('orientationchange', syncOrientation);
    window.addEventListener('resize', syncOrientation);

    return () => {
      cancelled = true;
      window.removeEventListener('orientationchange', syncOrientation);
      window.removeEventListener('resize', syncOrientation);
      stopCameraStream(streamRef.current);
      streamRef.current = null;
    };
  }, [demoMode, selectedDeviceId, preferredFacing]);

  const handleSwitchCamera = useCallback(() => {
    if (availableCameras.length > 1) {
      const currentIdx = availableCameras.findIndex(
        (d) => d.deviceId === (selectedDeviceId ?? activeCameraInfo?.activeDeviceId),
      );
      const nextCam = availableCameras[(currentIdx + 1) % availableCameras.length];
      setSelectedDeviceId(nextCam.deviceId);
      setPreferredFacing(nextCam.facingHint === 'user' ? 'user' : 'environment');
    } else {
      setSelectedDeviceId(undefined);
      setPreferredFacing((prev) => (prev === 'environment' ? 'user' : 'environment'));
    }
  }, [availableCameras, selectedDeviceId, activeCameraInfo?.activeDeviceId]);

  const logNavigationEvent = useCallback(
    async (
      eventType: string,
      detectedLocationName: string,
      confidence: number,
      details: string,
      updatedTracker?: MovementTrackerState,
    ) => {
      if (!historyId) return;
      try {
        await authFetch(`/api/history/${historyId}/events`, {
          method: 'POST',
          body: JSON.stringify({ eventType, detectedLocationName, confidence, details }),
        });
        if (updatedTracker) {
          await authFetch(`/api/history/${historyId}`, {
            method: 'PATCH',
            body: JSON.stringify({
              rerouteCount: updatedTracker.rerouteCount,
              verifiedArrival: updatedTracker.status === 'arrived_verified',
              status:
                updatedTracker.status === 'arrived_verified'
                  ? 'completed'
                  : updatedTracker.rerouteCount > 0
                    ? 'rerouted'
                    : 'in_progress',
            }),
          });
          onHistoryUpdated();
        }
      } catch {
        // Non-blocking telemetry failure
      }
    },
    [historyId, onHistoryUpdated],
  );

  // Track elapsed camera localization seconds (0..60s) and declutter UI automatically when actively moving
  useEffect(() => {
    if (demoMode || !cameraActive) {
      setTrackingElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setTrackingElapsedSec((s) => (s < 60 ? s + 1 : 60));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [demoMode, cameraActive]);

  useEffect(() => {
    if (!demoMode && movementState === 'moving' && showControlsDock) {
      setShowControlsDock(false);
    }
  }, [demoMode, movementState, showControlsDock]);

  const runLiveCameraObservation = useCallback(async (forceAi = false) => {
    if (!videoRef.current || !cameraActive || scanningRef.current) return;
    scanningRef.current = true;
    setScanning(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 28000);

    try {
      const now = Date.now();
      const shouldUseAi = forceAi && now - lastAiScanAtRef.current >= 5000;
      const frame = extractFrameFromVideo(videoRef.current, { includePreview: shouldUseAi });
      if (!frame) return;

      if (shouldUseAi) {
        lastAiScanAtRef.current = now;
      }

      const visionRes = await identifyFrameOnServer(frame, shouldUseAi, controller.signal);
      setLastVision(visionRes);

      const verifiedId =
        visionRes.status === 'verified' ? visionRes.detectedLocationId : null;
      if (verifiedId !== null) {
        setHasLiveVerified(true);
        setLastSuccessfulLandmark({
          name: visionRes.detectedLocationName ?? 'Campus Landmark',
          confidence: visionRes.confidence,
          timeLabel: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        });
      }

      const nextState = evaluateMovementObservation(tracker, locations, pathways, {
        verifiedNodeId: verifiedId,
        confidence: visionRes.confidence,
        headingDeg,
        accessibleOnly,
      });
      setTracker(nextState);

      if (nextState.status === 'off_route_rerouting') {
        await logNavigationEvent(
          'reroute',
          visionRes.detectedLocationName ?? 'Unknown',
          visionRes.confidence,
          nextState.statusMessage,
          nextState,
        );
      } else if (nextState.status === 'arrived_verified') {
        await logNavigationEvent(
          'arrival_verified',
          visionRes.detectedLocationName ?? destLoc?.name ?? '',
          visionRes.confidence,
          nextState.statusMessage,
          nextState,
        );
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setCameraError(err instanceof Error ? err.message : 'Frame analysis error');
      }
    } finally {
      window.clearTimeout(timeoutId);
      scanningRef.current = false;
      setScanning(false);
    }
  }, [
    accessibleOnly,
    cameraActive,
    destLoc?.name,
    headingDeg,
    locations,
    logNavigationEvent,
    pathways,
    tracker,
  ]);

  const runLiveObsRef = useRef(runLiveCameraObservation);
  useEffect(() => {
    runLiveObsRef.current = runLiveCameraObservation;
  }, [runLiveCameraObservation]);

  // Fast 1.5s moving / 2.5s stationary local landmark tracking (zero AI quota burned automatically)
  useEffect(() => {
    if (!autoScan || demoMode || !cameraActive) return;
    const initialBoot = window.setTimeout(() => {
      runLiveObsRef.current(false);
    }, 300);
    const intervalMs = movementState === 'moving' || movementState === 'turning' ? 1500 : 2500;
    const timer = window.setInterval(() => {
      runLiveObsRef.current(false);
    }, intervalMs);
    return () => {
      window.clearTimeout(initialBoot);
      window.clearInterval(timer);
    };
  }, [autoScan, demoMode, cameraActive, movementState]);

  // DEMO MODE Handlers (Explicitly labeled DEMO MODE, never disguised as live vision)
  const handleDemoAdvanceStep = async () => {
    if (tracker.currentRoute.nodes.length <= 1) return;
    const nextNode = tracker.currentRoute.nodes[1];
    const nextBearing = tracker.currentRoute.steps[0]?.bearingDeg ?? headingDeg;
    setHeadingDeg(nextBearing);
    setStepCount((c) => c + Math.max(4, Math.round((tracker.currentRoute.steps[0]?.distanceMeters ?? 10) / 0.75)));
    setMotionSpeed(1.65);

    const nextState = evaluateMovementObservation(tracker, locations, pathways, {
      verifiedNodeId: nextNode.id,
      confidence: 0.91,
      headingDeg: nextBearing,
      accessibleOnly,
    });
    setTracker(nextState);

    if (nextState.status === 'arrived_verified') {
      await logNavigationEvent('arrival_verified', nextNode.name, 0.91, 'DEMO MODE arrival verified', nextState);
    }
  };

  const handleDemoWrongTurn = async () => {
    const onRouteIds = new Set(tracker.currentRoute.nodes.map((n) => n.id));
    const fallbackOffRoute =
      locations.find((l) => l.walkable && l.nodeType === 'building' && !onRouteIds.has(l.id)) ??
      locations.find((l) => l.walkable && l.id !== destinationLocationId);

    const targetOffId = demoWrongTurnNodeId ? Number(demoWrongTurnNodeId) : fallbackOffRoute?.id;
    if (!targetOffId) return;

    const wrongBearing = (headingDeg + 135) % 360;
    setHeadingDeg(wrongBearing);

    const nextState = evaluateMovementObservation(tracker, locations, pathways, {
      verifiedNodeId: targetOffId,
      confidence: 0.87,
      headingDeg: wrongBearing,
      accessibleOnly,
    });
    setTracker(nextState);
    const offName = locations.find((l) => l.id === targetOffId)?.name ?? 'Off-route building';
    await logNavigationEvent('reroute', offName, 0.87, `DEMO MODE: ${nextState.statusMessage}`, nextState);
  };

  const handleDemoUnknownPosition = () => {
    const nextState = evaluateMovementObservation(tracker, locations, pathways, {
      verifiedNodeId: null,
      confidence: 0.28,
      headingDeg,
      accessibleOnly,
    });
    setTracker(nextState);
  };

  const activeStep = tracker.currentRoute.steps[0] ?? null;
  const upcomingStep = tracker.currentRoute.steps[1] ?? null;
  const targetBearing = activeStep?.bearingDeg ?? headingDeg;
  const relBearingDeg = normalizeAngleDelta(targetBearing - headingDeg);
  const nextTurnDeltaDeg =
    activeStep && upcomingStep
      ? normalizeAngleDelta(upcomingStep.bearingDeg - activeStep.bearingDeg)
      : 0;

  const isUncertain = tracker.status === 'unknown_position';
  const headingOffRoute = Math.abs(relBearingDeg) > 60;
  const isWrong =
    tracker.status === 'wrong_direction' ||
    tracker.status === 'off_route_rerouting' ||
    (!tracker.status.startsWith('arrived') && Math.abs(relBearingDeg) > 90);
  const isArrived = tracker.status === 'arrived_verified';
  const hasRoute = tracker.currentRoute.nodes.length > 0;

  const isActivelyMoving = !demoMode && (movementState === 'moving' || movementState === 'turning');
  const turnCode = isArrived
    ? 'arrived'
    : Math.abs(relBearingDeg) > 135
      ? 'uturn'
      : relBearingDeg > 45
        ? 'right'
        : relBearingDeg < -45
          ? 'left'
          : 'straight';

  const turnInstruction = isArrived
    ? `Reached ${destLoc?.name ?? 'Destination'}`
    : turnCode === 'uturn'
      ? 'TURN AROUND'
      : turnCode === 'right'
        ? 'TURN RIGHT'
        : turnCode === 'left'
          ? 'TURN LEFT'
          : 'GO STRAIGHT';

  const arcorePayload = useMemo(
    () => ({
      protocol: 'AIT-ARCORE-BRIDGE-V1',
      campusOrigin: { lat: 13.3161, lng: 75.772, vpsSupported: false, localizationMode: 'local_visual_landmarks_plus_vio' },
      destination: destLoc ? { id: destLoc.id, name: destLoc.name, x: destLoc.x, y: destLoc.y } : null,
      currentVerifiedNode: currentLoc ? { id: currentLoc.id, name: currentLoc.name, x: currentLoc.x, y: currentLoc.y } : null,
      waypoints: tracker.currentRoute.nodes.map((n, idx) => ({
        order: idx,
        nodeId: n.id,
        name: n.name,
        normalizedCoord: { x: n.x, y: n.y },
      })),
    }),
    [destLoc, currentLoc, tracker.currentRoute],
  );

  return (
    <div className="relative flex h-[calc(100vh-64px)] min-h-[560px] w-full flex-col overflow-hidden bg-slate-950 text-white">
      {/* Full-Viewport Camera Feed or Demo Surface */}
      <div className="relative h-full w-full flex-1">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`absolute inset-0 h-full w-full object-cover ${
            !demoMode && cameraActive ? 'block' : 'hidden'
          }`}
        />

        {(demoMode || !cameraActive) && (
          <div className="absolute inset-0 bg-gradient-to-b from-[#0B1E3B] via-slate-900 to-slate-950" />
        )}

        {/* Full-Screen 3D AR Directional Arrows & Blue Dotted Path */}
        <div className="pointer-events-none absolute inset-0 z-10">
          <ARArrowCanvas
            targetBearingDeg={targetBearing}
            deviceHeadingDeg={headingDeg}
            hasRoute={hasRoute}
            uncertain={isUncertain}
            isWrongDirection={isWrong}
            arrived={isArrived}
            nextTurnDeltaDeg={nextTurnDeltaDeg}
            nextDistanceMeters={activeStep?.distanceMeters ?? 35}
            motionSpeed={motionSpeed}
          />
        </div>

        {/* Large Crystal-Clear Center-Screen Turn Indicator (No distance clutter, no backdrop-blur over WebGL) */}
        {hasRoute && (
          <div className="pointer-events-none absolute inset-x-0 top-[20%] z-15 flex flex-col items-center justify-center px-4">
            <div
              className={`flex flex-col items-center justify-center rounded-3xl border-[3px] border-white px-7 py-4 shadow-2xl ${
                isArrived
                  ? 'bg-emerald-600/94'
                  : isWrong || headingOffRoute
                    ? 'bg-amber-500/95 text-slate-950'
                    : 'bg-sky-600/92 text-white'
              }`}
            >
              {turnCode === 'arrived' ? (
                <CheckCircle2 className="h-14 w-14 sm:h-16 sm:w-16" strokeWidth={2.6} />
              ) : turnCode === 'uturn' ? (
                <RotateCcw className="h-14 w-14 sm:h-16 sm:w-16" strokeWidth={2.8} />
              ) : turnCode === 'right' ? (
                <ArrowRight className="h-14 w-14 sm:h-16 sm:w-16" strokeWidth={2.8} />
              ) : turnCode === 'left' ? (
                <ArrowLeft className="h-14 w-14 sm:h-16 sm:w-16" strokeWidth={2.8} />
              ) : (
                <ArrowUp className="h-14 w-14 sm:h-16 sm:w-16" strokeWidth={2.8} />
              )}
              <span className="mt-1 text-lg font-extrabold tracking-wider sm:text-xl">
                {turnInstruction}
              </span>
            </div>
          </div>
        )}

        {/* Minimal Top Bar: Detected Location & Live Tracking State ONLY (zero distance clutter during movement) */}
        <div className="relative z-20 mx-auto max-w-5xl px-3 pt-3">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-slate-950/88 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={onExit}
                aria-label="Back to map"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white hover:bg-white/20"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-white sm:text-sm">
                  {hasLiveVerified && currentLoc
                    ? currentLoc.name
                    : demoMode && currentLoc
                      ? `${currentLoc.name} (DEMO)`
                      : isUncertain
                        ? 'Scanning campus landmark...'
                        : currentLoc?.name ?? 'Detecting location...'}
                </div>
                {!isActivelyMoving && (
                  <div className="truncate text-[11px] text-slate-300">
                    {demoMode
                      ? `To ${destLoc?.name ?? 'Destination'}`
                      : hasLiveVerified
                        ? `Tracking active · ${movementState === 'stationary' ? 'Ready' : movementState}`
                        : `Locating (${trackingElapsedSec}s / 60s) · Point at building or sign`}
                  </div>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {onSwitchTo2DMap && (
                <button
                  type="button"
                  onClick={onSwitchTo2DMap}
                  title="2D Map"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20"
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">2D</span>
                </button>
              )}
              {onSwitchTo3DView && (
                <button
                  type="button"
                  onClick={onSwitchTo3DView}
                  title="3D Campus"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20"
                >
                  <Box className="h-3.5 w-3.5 text-sky-300" />
                  <span className="hidden sm:inline">3D</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileTestMode((v) => !v)}
                title="Mobile testing diagnostics"
                className={`h-8 rounded-lg px-2 text-xs font-semibold ${
                  mobileTestMode
                    ? 'bg-emerald-600 text-white'
                    : 'border border-white/20 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                Test
              </button>
              {!demoMode && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  title="Switch camera"
                  aria-label="Switch camera"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDemoMode((d) => {
                    const next = !d;
                    if (next) setShowControlsDock(true);
                    return next;
                  });
                }}
                className={`h-8 rounded-lg px-2.5 text-xs font-semibold ${
                  demoMode
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-white/20 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {demoMode ? 'DEMO' : 'Demo'}
              </button>
            </div>
          </div>

          {/* Mobile Testing Mode Diagnostic Overlay */}
          {mobileTestMode && (
            <div className="mt-2 rounded-xl border border-sky-400/40 bg-slate-950/94 p-3 text-[11px] text-slate-100 shadow-xl">
              <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-1.5">
                <span className="font-bold text-sky-300">Mobile Testing Mode (Local Scan)</span>
                <span className="font-mono text-slate-300">
                  Perm: {cameraPermission} · {cameraActive ? `${activeCameraInfo?.width ?? 0}×${activeCameraInfo?.height ?? 0} ${activeCameraInfo?.orientation ?? ''}` : 'cam off'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-3">
                <div>
                  <div className="text-slate-400">Recognized location</div>
                  <div className="truncate font-semibold text-white">
                    {lastVision?.status === 'verified'
                      ? lastVision.detectedLocationName
                      : lastVision?.status === 'poor_quality'
                        ? 'POOR QUALITY'
                        : 'UNKNOWN'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Recognition confidence</div>
                  <div className="font-mono font-semibold text-sky-300 tabular-nums">
                    {lastVision ? `${Math.round(lastVision.confidence * 100)}%` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Current direction</div>
                  <div className="font-mono font-semibold text-white tabular-nums">
                    {headingDeg}° ({relBearingDeg >= 0 ? `+${Math.round(relBearingDeg)}` : Math.round(relBearingDeg)}° turn)
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Expected next location</div>
                  <div className="truncate font-semibold text-emerald-300">
                    {activeStep?.toNode.name ?? destLoc?.name ?? '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Route status</div>
                  <div
                    className={`font-bold ${
                      isArrived
                        ? 'text-emerald-400'
                        : isWrong
                          ? 'text-red-400'
                          : isUncertain
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                    }`}
                  >
                    {isArrived
                      ? 'ARRIVED (VERIFIED)'
                      : tracker.status === 'off_route_rerouting'
                        ? 'INCORRECT — REROUTING'
                        : isWrong || headingOffRoute
                          ? 'WRONG DIRECTION'
                          : isUncertain
                            ? 'UNVERIFIED / SCANNING'
                            : 'CORRECT (ON ROUTE)'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Last recognized landmark</div>
                  <div className="truncate font-semibold text-white">
                    {lastSuccessfulLandmark
                      ? `${lastSuccessfulLandmark.name} (${Math.round(lastSuccessfulLandmark.confidence * 100)}%)`
                      : 'None yet'}
                  </div>
                </div>
              </div>
              {activeCameraInfo && (
                <div className="mt-1.5 truncate border-t border-white/10 pt-1 text-[10px] text-slate-400">
                  Camera: {activeCameraInfo.label} ({activeCameraInfo.facingMode}) · Available: {Math.max(1, availableCameras.length)}
                </div>
              )}
            </div>
          )}

          {/* Show camera permission/error or iOS compass prompt ONLY when actually needed */}
          {(cameraError || needsCompassPrompt) && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-amber-950/92 px-3 py-1.5 text-xs text-amber-100">
              <span>{cameraError || 'Enable compass for real-time arrow rotation.'}</span>
              {needsCompassPrompt && (
                <button
                  type="button"
                  onClick={requestCompassPermission}
                  className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                >
                  <Compass className="h-3 w-3" />
                  Enable Compass
                </button>
              )}
            </div>
          )}
        </div>

        {/* Collapsible Minimal Bottom Control Dock (Collapsed by default in live camera mode so arrows stay 100% clear) */}
        <div className="absolute right-0 bottom-3 left-0 z-20 mx-auto max-w-3xl px-3">
          <div className="flex flex-col items-center gap-2">
            {/* Slim Primary Action Pill */}
            <div className="flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/90 px-2 py-1.5 shadow-lg">
              {!demoMode && (
                <button
                  type="button"
                  disabled={!cameraActive || scanning}
                  onClick={() => runLiveCameraObservation(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
                >
                  <ScanLine className="h-3.5 w-3.5" />
                  {scanning ? 'Detecting...' : 'Detect Location'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowControlsDock((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
              >
                {showControlsDock ? (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    Hide Controls
                  </>
                ) : (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    Controls
                  </>
                )}
              </button>
            </div>

            {/* Expandable Details & Controls Drawer */}
            {showControlsDock && (
              <div className="w-full rounded-2xl border border-white/15 bg-slate-950/94 p-4 shadow-xl">
                <div className="grid grid-cols-2 gap-3 border-b border-white/10 pb-3 text-xs sm:grid-cols-4">
                  <div>
                    <div className="text-slate-400">Detected</div>
                    <div className="truncate font-semibold text-white">
                      {currentLoc?.name ?? 'Scanning'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Destination</div>
                    <div className="truncate font-semibold text-sky-300">
                      {destLoc?.name ?? '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Movement</div>
                    <div className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums">
                      <Footprints
                        className={`h-3.5 w-3.5 ${
                          movementState === 'moving'
                            ? 'text-emerald-400'
                            : movementState === 'turning'
                              ? 'text-sky-400'
                              : 'text-slate-400'
                        }`}
                      />
                      <span className="text-slate-200">
                        {demoMode
                          ? `${stepCount} steps`
                          : movementState === 'moving'
                            ? 'Moving'
                            : movementState === 'turning'
                              ? 'Turning'
                              : 'Stationary'}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Reroutes</div>
                    <div className="font-mono font-semibold text-amber-400 tabular-nums">
                      {tracker.rerouteCount}
                    </div>
                  </div>
                </div>

                {!demoMode ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={autoScan}
                        onChange={(e) => setAutoScan(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-600"
                      />
                      Fast auto-tracking (1.5s moving / 2.5s idle)
                    </label>

                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1.5 text-xs text-slate-300">
                        <Compass className="h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="range"
                          min={0}
                          max={359}
                          value={headingDeg}
                          onChange={(e) => setHeadingDeg(Number(e.target.value))}
                          className="w-24 accent-sky-400"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowArcoreDrawer((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        ARCore
                      </button>
                    </div>

                    {lastVision && (
                      <div className="w-full text-[11px] text-slate-400">
                        Last scan: {lastVision.message}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                        <Sparkles className="h-3.5 w-3.5" />
                        DEMO MODE (Simulated)
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-300">
                        <span>Heading:</span>
                        <input
                          type="range"
                          min={0}
                          max={359}
                          value={headingDeg}
                          onChange={(e) => setHeadingDeg(Number(e.target.value))}
                          className="w-24 accent-amber-400"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isArrived || tracker.currentRoute.nodes.length <= 1}
                        onClick={handleDemoAdvanceStep}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        Next Waypoint
                      </button>

                      <select
                        value={demoWrongTurnNodeId}
                        onChange={(e) =>
                          setDemoWrongTurnNodeId(e.target.value ? Number(e.target.value) : '')
                        }
                        className="rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5 text-xs text-white"
                      >
                        <option value="">Auto off-route</option>
                        {locations
                          .filter((l) => l.walkable && l.nodeType === 'building' && l.id !== destinationLocationId)
                          .map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name}
                            </option>
                          ))}
                      </select>

                      <button
                        type="button"
                        onClick={handleDemoWrongTurn}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Wrong Turn
                      </button>

                      <button
                        type="button"
                        onClick={handleDemoUnknownPosition}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Unknown Scan
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Prominent Arrival Verification Popup (Shown ONLY when destination is actually verified) */}
      {isArrived && !arrivalDismissed && destLoc && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-emerald-400/50 bg-slate-900 p-6 text-white shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                  Destination Verified
                </div>
                <h3 className="text-xl font-bold text-white">
                  You have reached {destLoc.name}!
                </h3>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-300">
              {tracker.statusMessage}
              {lastVision?.aiSignboardHint ? ` ${lastVision.aiSignboardHint}` : ''}
            </p>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-slate-950/80 p-3 text-center text-xs">
              <div>
                <div className="text-slate-400">Confidence</div>
                <div className="font-mono font-semibold text-emerald-400 tabular-nums">
                  {Math.round(tracker.confidence * 100)}%
                </div>
              </div>
              <div>
                <div className="text-slate-400">Route Dist.</div>
                <div className="font-mono font-semibold text-white tabular-nums">
                  {initialRoute.totalDistanceMeters} m
                </div>
              </div>
              <div>
                <div className="text-slate-400">Reroutes</div>
                <div className="font-mono font-semibold text-amber-400 tabular-nums">
                  {tracker.rerouteCount}
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onExit}
                className="flex-1 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Finish &amp; Return to Map
              </button>
              {onSwitchTo3DView && (
                <button
                  type="button"
                  onClick={onSwitchTo3DView}
                  className="rounded-lg border border-white/20 bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  3D View
                </button>
              )}
              <button
                type="button"
                onClick={() => setArrivalDismissed(true)}
                className="rounded-lg border border-slate-700 px-3 py-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Android ARCore Native Bridge Specification Drawer */}
      {showArcoreDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SquareTerminal className="h-5 w-5 text-sky-400" />
                <h3 className="text-lg font-bold text-white">
                  Android ARCore Companion Runtime Bridge
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowArcoreDrawer(false)}
                className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:bg-slate-800"
              >
                Close
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-300">
              Browser WebAR combines <code className="text-sky-300">getUserMedia</code>, Three.js
              dotted path projection, compass/step sensors, and verified visual landmark matching.
              True 6-DoF ARCore plane/world tracking requires the native Android ARCore runtime
              consuming our live backend A* graph and visual landmark endpoints below:
            </p>

            <pre className="mt-4 max-h-64 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-[11px] text-emerald-300">
              {JSON.stringify(arcorePayload, null, 2)}
            </pre>

            <div className="mt-4 text-xs text-slate-400">
              Native Endpoints: <code className="text-slate-200">GET /api/campus</code> ·{' '}
              <code className="text-slate-200">
                GET /api/route?startId={startLocationId}&amp;endId={destinationLocationId}
              </code>{' '}
              · <code className="text-slate-200">POST /api/vision/identify</code>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
