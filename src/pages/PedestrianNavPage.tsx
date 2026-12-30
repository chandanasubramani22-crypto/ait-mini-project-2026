import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Box,
  Camera,
  CheckCircle2,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  ExternalLink,
  Flag,
  GitBranch,
  Layers,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  RefreshCw,
  Search,
  Settings,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { calculateAStarRoute } from '../shared/astar.ts';
import { CampusSvgMap } from '../components/CampusSvgMap.tsx';
import { Campus3DView } from '../components/Campus3DView.tsx';
import { CampusGoogleMapView } from '../components/CampusGoogleMapView.tsx';
import { CameraLandmarkScannerModal } from '../components/CameraLandmarkScannerModal.tsx';
import {
  applyRealGpsUpdate,
  applyVerifiedCameraCheckpoint,
  buildGpsCalibration,
  calculateAlternateAStarRoutes,
  computeHybridConfidence,
  computeRouteProgress,
  createInitialLiveNavState,
  detectHybridSensorCapabilities,
  type LiveNavState,
} from '../navigation/liveGpsTracker.ts';
import { authFetch } from '../lib/firebase.ts';
import {
  getGpsPermissionState,
  requestCampusGpsFix,
  saveLocalGpsAnchor,
  watchCampusGps,
  type GpsPermissionState,
} from '../utils/campusGps.ts';
import { speakWithBrowserFallback, stopBrowserSpeech } from '../utils/browserSpeechFallback.ts';
import type {
  AStarResult,
  CampusLocation,
  PathwayEdge,
  TurnInstructionType,
} from '../shared/types.ts';

interface PedestrianNavPageProps {
  locations: CampusLocation[];
  pathways: PathwayEdge[];
  initialRoute: AStarResult;
  startLocationId: number;
  destinationLocationId: number;
  accessibleOnly: boolean;
  onExit: () => void;
  onOpenAdminCalibration: () => void;
  onHistoryUpdated: () => void;
  onCampusUpdated?: () => Promise<void> | void;
  onChangeRoute?: (startId: number, destId: number, nextRoute: AStarResult) => void;
}

function renderTurnIcon(type: TurnInstructionType, className = 'h-7 w-7') {
  switch (type) {
    case 'left':
    case 'slight-left':
    case 'sharp-left':
      return <CornerUpLeft className={className} />;
    case 'right':
    case 'slight-right':
    case 'sharp-right':
      return <CornerUpRight className={className} />;
    case 'uturn':
      return <Undo2 className={className} />;
    case 'arrive':
      return <Flag className={className} />;
    default:
      return <ArrowUp className={className} />;
  }
}

function formatEtaShort(seconds: number): string {
  if (seconds <= 0) return 'Arrived';
  if (seconds < 60) return '1 min';
  return `${Math.round(seconds / 60)} min`;
}

function formatDistanceCompact(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

function formatArrivalClock(secondsFromNow: number): string {
  const eta = new Date(Date.now() + Math.max(0, secondsFromNow) * 1000);
  return eta.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export const PedestrianNavPage: React.FC<PedestrianNavPageProps> = ({
  locations,
  pathways,
  initialRoute,
  startLocationId,
  destinationLocationId,
  accessibleOnly,
  onExit,
  onOpenAdminCalibration,
  onHistoryUpdated,
  onCampusUpdated,
  onChangeRoute,
}) => {
  const hasGoogleMapsKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  const calibration = useMemo(() => buildGpsCalibration(locations), [locations]);
  const sensorCaps = useMemo(() => detectHybridSensorCapabilities(), []);

  const [navState, setNavState] = useState<LiveNavState>(() =>
    createInitialLiveNavState(initialRoute, calibration),
  );
  const [mapMode, setMapMode] = useState<'2d' | '3d' | 'google'>('2d');
  const [showBlueprintOverlay, setShowBlueprintOverlay] = useState(false);
  const [headingUp, setHeadingUp] = useState(false);
  const [followUser, setFollowUser] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsPolicyBlocked, setGpsPolicyBlocked] = useState(false);
  const [gpsPermission, setGpsPermission] = useState<GpsPermissionState>('unknown');
  const [gpsRequesting, setGpsRequesting] = useState(false);
  const [gpsMode, setGpsMode] = useState<'high' | 'balanced'>('high');
  const [gpsRestartToken, setGpsRestartToken] = useState(0);
  const [compassHeading, setCompassHeading] = useState<number | null>(null);
  const [stepCount, setStepCount] = useState(0);
  const [historySaved, setHistorySaved] = useState(false);

  // Floating Sheets & Modals
  const [scannerOpen, setScannerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editStartQuery, setEditStartQuery] = useState('');
  const [editDestQuery, setEditDestQuery] = useState('');
  const [routeSheetOpen, setRouteSheetOpen] = useState(false);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [pinningId, setPinningId] = useState<number | null>(null);

  const lastSpokenRef = useRef<string>('');
  const tripStartedAtRef = useRef<number>(Date.now());
  const lastStepAtRef = useRef<number>(0);

  const startLoc = useMemo(
    () => locations.find((l) => l.id === startLocationId) ?? initialRoute.nodes[0] ?? null,
    [locations, startLocationId, initialRoute.nodes],
  );
  const destLoc = useMemo(
    () =>
      locations.find((l) => l.id === destinationLocationId) ??
      initialRoute.nodes[initialRoute.nodes.length - 1] ??
      null,
    [locations, destinationLocationId, initialRoute.nodes],
  );

  // Real walkable A* alternate routes (rendered as subtle gray dotted lines with ETA callouts)
  const alternateRoutes = useMemo(
    () =>
      calculateAlternateAStarRoutes(locations, pathways, navState.activeRoute, accessibleOnly, 2),
    [accessibleOnly, locations, navState.activeRoute, pathways],
  );

  // Query current browser GPS permission state (without popping a prompt)
  useEffect(() => {
    void getGpsPermissionState().then((st) => setGpsPermission(st));
  }, [gpsRestartToken]);

  // Reset navigation state when user switches destination/start inside live nav
  useEffect(() => {
    setNavState(createInitialLiveNavState(initialRoute, calibration));
    setHistorySaved(false);
    tripStartedAtRef.current = Date.now();
  }, [initialRoute, calibration]);

  // Continuous real mobile GPS tracking with automatic indoor Wi-Fi/balanced fallback
  useEffect(() => {
    const stopWatch = watchCampusGps({
      onModeChange: (nextMode) => setGpsMode(nextMode),
      onFix: (reading) => {
        setGpsError(null);
        setGpsPolicyBlocked(false);
        setGpsPermission('granted');
        setNavState((prev) =>
          applyRealGpsUpdate(
            prev,
            {
              latitude: reading.latitude,
              longitude: reading.longitude,
              accuracyMeters: reading.accuracyMeters,
              headingDeg: reading.headingDeg,
              speedMps: reading.speedMps,
              timestamp: reading.timestamp,
            },
            locations,
            pathways,
            destinationLocationId,
            calibration,
            accessibleOnly,
          ),
        );
      },
      onError: (msg, code, policyBlocked) => {
        setGpsError(msg);
        setGpsPolicyBlocked(Boolean(policyBlocked));
        if (code === 1) setGpsPermission('denied');
      },
    });
    return stopWatch;
  }, [locations, pathways, destinationLocationId, calibration, accessibleOnly, gpsRestartToken]);

  // Synchronous user-gesture GPS request (required on iOS Safari / Android Chrome to pop the native Allow dialog)
  const handleAllowGpsClick = () => {
    setGpsError(null);
    setGpsPolicyBlocked(false);
    setGpsRequesting(true);
    requestCampusGpsFix(
      (reading) => {
        setGpsRequesting(false);
        setGpsPermission('granted');
        setGpsError(null);
        setGpsPolicyBlocked(false);
        setFollowUser(true);
        setNavState((prev) =>
          applyRealGpsUpdate(
            prev,
            {
              latitude: reading.latitude,
              longitude: reading.longitude,
              accuracyMeters: reading.accuracyMeters,
              headingDeg: reading.headingDeg,
              speedMps: reading.speedMps,
              timestamp: reading.timestamp,
            },
            locations,
            pathways,
            destinationLocationId,
            calibration,
            accessibleOnly,
          ),
        );
        setGpsRestartToken((n) => n + 1);
      },
      (msg, code, policyBlocked) => {
        setGpsRequesting(false);
        setGpsError(msg);
        setGpsPolicyBlocked(Boolean(policyBlocked));
        if (code === 1) setGpsPermission('denied');
      },
    );
  };

  // Real compass heading sensor
  useEffect(() => {
    const onOrient = (ev: DeviceOrientationEvent) => {
      const webkitHeading = (ev as DeviceOrientationEvent & { webkitCompassHeading?: number })
        .webkitCompassHeading;
      if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
        setCompassHeading(Math.round(webkitHeading) % 360);
        return;
      }
      if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        setCompassHeading(Math.round((360 - ev.alpha) % 360));
      }
    };
    window.addEventListener('deviceorientationabsolute', onOrient as EventListener);
    window.addEventListener('deviceorientation', onOrient);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrient as EventListener);
      window.removeEventListener('deviceorientation', onOrient);
    };
  }, []);

  // Real accelerometer step counter (no fake motion — only counts actual acceleration peaks)
  useEffect(() => {
    const onMotion = (ev: DeviceMotionEvent) => {
      const acc = ev.accelerationIncludingGravity;
      if (!acc || acc.x == null || acc.y == null || acc.z == null) return;
      const mag = Math.hypot(acc.x, acc.y, acc.z);
      const now = Date.now();
      if (mag > 12.6 && now - lastStepAtRef.current > 360) {
        lastStepAtRef.current = now;
        setStepCount((c) => c + 1);
      }
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, []);

  // Optional spoken turn-by-turn announcements via browser speech helper
  useEffect(() => {
    if (!voiceEnabled) {
      stopBrowserSpeech();
      return;
    }
    const text = navState.instruction.wrongDirection
      ? `Turn around. Heading opposite to ${navState.instruction.targetNodeName}.`
      : navState.instruction.primaryText;
    if (!text || text === lastSpokenRef.current) return;
    lastSpokenRef.current = text;
    speakWithBrowserFallback({ text, voice: 'Kore', rate: 0.98 });
  }, [voiceEnabled, navState.instruction.primaryText, navState.instruction.targetNodeName, navState.instruction.wrongDirection]);

  // Persist real trip history on arrival
  const persistHistory = useCallback(
    async (outcome: 'completed' | 'aborted') => {
      if (historySaved || !startLoc || !destLoc) return;
      setHistorySaved(true);
      try {
        await authFetch('/api/history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startLocationId: startLoc.id,
            startLocationName: startLoc.name,
            destinationLocationId: destLoc.id,
            destinationLocationName: destLoc.name,
            routeDistanceMeters: navState.activeRoute.totalDistanceMeters,
            durationSec: Math.max(1, Math.round((Date.now() - tripStartedAtRef.current) / 1000)),
            rerouteCount: navState.rerouteCount,
            accessibleOnly,
            demoMode: false,
            outcome,
          }),
        });
        onHistoryUpdated();
      } catch {
        // Non-blocking history logging
      }
    },
    [accessibleOnly, destLoc, historySaved, navState.activeRoute.totalDistanceMeters, navState.rerouteCount, onHistoryUpdated, startLoc],
  );

  useEffect(() => {
    if (navState.status === 'arrived') {
      void persistHistory('completed');
    }
  }, [navState.status, persistHistory]);

  const walkableCheckpoints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return locations
      .filter((l) => l.walkable)
      .filter(
        (l) =>
          !q ||
          l.name.toLowerCase().includes(q) ||
          l.category.toLowerCase().includes(q) ||
          l.buildingCode.toLowerCase().includes(q),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [locations, searchQuery]);

  const handleVerifiedLocation = useCallback(
    (locationId: number) => {
      setNavState((prev) =>
        applyVerifiedCameraCheckpoint(
          prev,
          locationId,
          locations,
          pathways,
          destinationLocationId,
          calibration,
          accessibleOnly,
        ),
      );
      setFollowUser(true);
      setSearchOpen(false);
    },
    [accessibleOnly, calibration, destinationLocationId, locations, pathways],
  );

  const handlePinGpsAnchor = async (loc: CampusLocation) => {
    const raw = navState.lastRawFix;
    if (!raw) {
      setGpsError('Waiting for a device GPS reading first. Move near an open walkway and tap Retry GPS.');
      return;
    }
    setPinningId(loc.id);
    setPinNotice(null);
    const lat = Math.round(raw.latitude * 1_000_000) / 1_000_000;
    const lng = Math.round(raw.longitude * 1_000_000) / 1_000_000;
    saveLocalGpsAnchor(loc.slug, lat, lng);
    try {
      await authFetch(`/api/locations/${loc.id}`, {
        method: 'PUT',
        body: JSON.stringify({ latitude: lat, longitude: lng }),
      });
    } catch {
      // Keep localStorage override active even if backend write fails
    }
    try {
      await onCampusUpdated?.();
    } catch {
      // ignore refresh failure
    }
    setPinNotice(`Pinned real GPS for ${loc.name} (${lat}, ${lng}, ±${Math.round(raw.accuracyMeters)}m).`);
    setPinningId(null);
  };

  const handleSelectAlternateRoute = (altRoute: AStarResult) => {
    setNavState((prev) => {
      const refPt = prev.livePosition ?? altRoute.nodes[0];
      const progress = refPt
        ? computeRouteProgress({ x: refPt.x, y: refPt.y }, altRoute, calibration.metersPerUnit)
        : null;
      return {
        ...prev,
        activeRoute: altRoute,
        routeProgress: progress,
        remainingDistanceMeters: progress?.remainingMeters ?? Math.round(altRoute.totalDistanceMeters),
        etaSeconds: Math.round((progress?.remainingMeters ?? altRoute.totalDistanceMeters) / 1.25),
      };
    });
  };

  const mergedLivePosition = useMemo(() => {
    if (!navState.livePosition) return null;
    const heading =
      navState.livePosition.headingDeg != null && Number.isFinite(navState.livePosition.headingDeg)
        ? navState.livePosition.headingDeg
        : compassHeading;
    return {
      ...navState.livePosition,
      headingDeg: heading,
    };
  }, [navState.livePosition, compassHeading]);

  const hybridConfidence = useMemo(
    () => computeHybridConfidence(navState, calibration.calibrated),
    [calibration.calibrated, navState],
  );

  const mapRotationDeg =
    headingUp && mergedLivePosition?.headingDeg != null && Number.isFinite(mergedLivePosition.headingDeg)
      ? -mergedLivePosition.headingDeg
      : 0;

  const bannerBg =
    navState.instruction.wrongDirection || navState.status === 'off_route'
      ? 'bg-[#B45309]'
      : 'bg-[#0E6B47]';

  const handleEndNavigation = async () => {
    stopBrowserSpeech();
    await persistHistory(navState.status === 'arrived' ? 'completed' : 'aborted');
    onExit();
  };

  return (
    <div className="relative flex h-[calc(100vh-4rem)] min-h-[580px] w-full flex-col overflow-hidden bg-[#EEF0F2]">
      {/* FULL-BLEED INTERACTIVE AIT CAMPUS STREET MAP */}
      <div className="absolute inset-0">
        {mapMode === 'google' && hasGoogleMapsKey ? (
          <CampusGoogleMapView
            locations={locations}
            activeRoute={navState.activeRoute}
            startLocationId={startLocationId}
            destinationLocationId={destinationLocationId}
            selectedLocationId={destinationLocationId}
            liveGps={
              navState.lastRawFix
                ? {
                    lat: navState.lastRawFix.latitude,
                    lng: navState.lastRawFix.longitude,
                    accuracyMeters: navState.lastRawFix.accuracyMeters,
                    headingDeg:
                      navState.lastRawFix.headingDeg != null && Number.isFinite(navState.lastRawFix.headingDeg)
                        ? navState.lastRawFix.headingDeg
                        : compassHeading,
                  }
                : null
            }
            travelledCoords={navState.routeProgress?.travelledCoords}
            remainingCoords={navState.routeProgress?.remainingCoords}
            followLiveGps={followUser}
            onUserPan={() => setFollowUser(false)}
            onOpenAdminCalibration={onOpenAdminCalibration}
          />
        ) : mapMode === '3d' ? (
          <Campus3DView
            locations={locations}
            pathways={pathways}
            activeRoute={navState.activeRoute}
            startLocationId={startLocationId}
            destinationLocationId={destinationLocationId}
            selectedLocationId={destinationLocationId}
            onSelectLocation={() => {}}
            liveMode
            livePosition={mergedLivePosition}
            travelledCoords={navState.routeProgress?.travelledCoords}
            remainingCoords={navState.routeProgress?.remainingCoords}
            metersPerUnit={calibration.metersPerUnit}
          />
        ) : (
          <CampusSvgMap
            locations={locations}
            pathways={pathways}
            activeRoute={navState.activeRoute}
            alternateRoutes={alternateRoutes}
            onSelectAlternateRoute={handleSelectAlternateRoute}
            startLocationId={startLocationId}
            destinationLocationId={destinationLocationId}
            selectedLocationId={destinationLocationId}
            blueDottedRoute
            navigationPuckMode
            mapRotationDeg={mapRotationDeg}
            showBlueprintOverlayExternal={showBlueprintOverlay}
            travelledCoords={navState.routeProgress?.travelledCoords}
            remainingCoords={navState.routeProgress?.remainingCoords}
            livePosition={mergedLivePosition}
            metersPerUnit={calibration.metersPerUnit}
            followLivePosition={followUser}
            onUserPan={() => setFollowUser(false)}
            hideInternalControls
            hideLegend
          />
        )}
      </div>

      {/* TOP FLOATING DEEP-GREEN NAVIGATION BANNER + ATTACHED "Then <icon>" PILL */}
      <div className="pointer-events-none relative z-20 px-3 pt-3 sm:px-5 sm:pt-4">
        <div className="mx-auto flex max-w-xl flex-col items-start">
          <div
            className={`pointer-events-auto flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-white shadow-[0_8px_24px_rgba(15,23,42,0.22)] transition-colors ${bannerBg}`}
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
                {renderTurnIcon(
                  navState.instruction.wrongDirection ? 'uturn' : navState.instruction.type,
                  'h-7 w-7 text-white',
                )}
              </div>
              <div className="min-w-0">
                <div className="truncate text-lg font-bold leading-tight tracking-tight sm:text-xl">
                  {navState.instruction.wrongDirection
                    ? 'Turn around'
                    : navState.instruction.primaryText}
                </div>
                {navState.instruction.secondaryText && (
                  <div className="mt-0.5 truncate text-xs text-white/90 sm:text-sm">
                    {navState.instruction.secondaryText}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="Scan building or signboard"
              title="Scan exterior landmark or signboard"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#0E6B47] shadow-sm transition-transform hover:scale-105 active:scale-95"
            >
              <Camera className="h-5 w-5" />
            </button>
          </div>

          {/* Second Row: Attached "Then <icon>" preview + Compact Live Signal Trigger */}
          <div className="flex w-full items-start justify-between gap-2 px-1">
            {navState.instruction.nextTurnPreview ? (
              <div
                className={`pointer-events-auto -mt-1 inline-flex items-center gap-1.5 rounded-b-xl px-3.5 py-1.5 text-xs font-semibold text-white shadow-md ${
                  navState.instruction.wrongDirection || navState.status === 'off_route'
                    ? 'bg-[#92400E]'
                    : 'bg-[#0A5337]'
                }`}
              >
                <span>Then</span>
                {renderTurnIcon(navState.instruction.nextTurnPreview.type, 'h-4 w-4 text-white')}
              </div>
            ) : (
              <div />
            )}

            <button
              type="button"
              onClick={() => setRouteSheetOpen(true)}
              className="pointer-events-auto mt-2 inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 px-3 py-1 text-[11px] font-semibold text-slate-800 shadow-sm hover:bg-white"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  navState.lastAcceptedFix || navState.livePosition?.source === 'camera'
                    ? 'bg-emerald-500'
                    : gpsError
                      ? 'bg-red-500'
                      : 'bg-amber-500'
                }`}
              />
              <span>
                {!calibration.calibrated
                  ? `GPS setup (${calibration.anchorCount}/2)`
                  : navState.livePosition?.source === 'camera' && navState.lastVerifiedLandmarkName
                    ? 'Indoor verified'
                    : navState.lastAcceptedFix
                      ? `${gpsMode === 'balanced' ? 'Wi-Fi/Cell' : 'GPS'} ±${Math.round(navState.lastAcceptedFix.accuracyMeters)}m`
                      : gpsError
                        ? 'GPS issue'
                        : 'Acquiring GPS'}
              </span>
            </button>
          </div>

          {!navState.lastRawFix && !gpsError && gpsPermission !== 'granted' && (
            <div className="pointer-events-auto mt-2 flex w-full items-center justify-between gap-2 rounded-xl border border-sky-200 bg-white/95 px-3.5 py-2 text-xs text-slate-800 shadow-sm">
              <div className="flex min-w-0 items-center gap-2">
                <LocateFixed className="h-4 w-4 shrink-0 text-[#1A73E8]" />
                <span className="truncate font-medium">
                  Allow phone GPS to track your live blue dot on campus
                </span>
              </div>
              <button
                type="button"
                disabled={gpsRequesting}
                onClick={handleAllowGpsClick}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1A73E8] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1557B0] disabled:opacity-60"
              >
                <LocateFixed className="h-3.5 w-3.5" />
                {gpsRequesting ? 'Asking…' : 'Allow GPS'}
              </button>
            </div>
          )}

          {gpsError && (
            <div className="pointer-events-auto mt-2 flex w-full flex-col gap-2 rounded-xl border border-red-200 bg-white/95 px-3.5 py-2.5 text-xs text-red-800 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                <span className="leading-snug">{gpsError}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {gpsPolicyBlocked && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0E6B47] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0A5337]"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Open Tab
                  </a>
                )}
                <button
                  type="button"
                  disabled={gpsRequesting}
                  onClick={handleAllowGpsClick}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  <RefreshCw className="h-3 w-3" />
                  {gpsRequesting ? 'Asking…' : 'Allow GPS'}
                </button>
              </div>
            </div>
          )}

          {pinNotice && (
            <div className="pointer-events-auto mt-2 flex w-full items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/95 px-3.5 py-2 text-xs text-emerald-950 shadow-sm">
              <span>{pinNotice}</span>
              <button
                type="button"
                onClick={() => setPinNotice(null)}
                className="font-semibold underline hover:text-emerald-700"
              >
                OK
              </button>
            </div>
          )}
        </div>
      </div>

      {/* RIGHT-SIDE VERTICAL FLOATING CIRCULAR ACTION STACK (matching reference screenshot) */}
      <div className="absolute right-3.5 bottom-28 z-20 flex flex-col gap-2.5 sm:right-5">
        <button
          type="button"
          onClick={() => {
            setHeadingUp((h) => !h);
            setFollowUser(true);
          }}
          aria-label={headingUp ? 'Switch to north-up map' : 'Rotate map to heading'}
          title={headingUp ? 'Heading-up active (tap for North-up)' : 'North-up (tap for Heading-up)'}
          className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-[0_3px_12px_rgba(15,23,42,0.16)] transition-colors ${
            headingUp
              ? 'border-[#1A73E8] bg-[#E8F0FE] text-[#1A73E8]'
              : 'border-slate-200/80 bg-white text-red-600 hover:bg-slate-50'
          }`}
        >
          <Compass className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            setEditStartQuery(startLoc?.name ?? '');
            setEditDestQuery(destLoc?.name ?? '');
            setSearchOpen(true);
          }}
          aria-label="Search campus checkpoints or change route"
          title="Search / Change Route / Pin GPS"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-700 shadow-[0_3px_12px_rgba(15,23,42,0.16)] hover:bg-slate-50"
        >
          <Search className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={handleAllowGpsClick}
          aria-label="Allow or recenter GPS location"
          title={navState.lastRawFix ? 'Recenter to GPS' : 'Allow GPS location'}
          className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-[0_3px_12px_rgba(15,23,42,0.16)] transition-colors ${
            navState.lastRawFix
              ? 'border-[#1A73E8] bg-[#E8F0FE] text-[#1A73E8]'
              : 'border-slate-200/80 bg-white text-[#1A73E8] hover:bg-slate-50'
          }`}
        >
          <LocateFixed className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => setVoiceEnabled((v) => !v)}
          aria-label={voiceEnabled ? 'Mute voice guidance' : 'Enable voice guidance'}
          title={voiceEnabled ? 'Voice on' : 'Voice muted'}
          className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-[0_3px_12px_rgba(15,23,42,0.16)] transition-colors ${
            voiceEnabled
              ? 'border-[#0E6B47] bg-[#E6F4EC] text-[#0E6B47]'
              : 'border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          {voiceEnabled ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
        </button>

        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          aria-label="Identify location with camera"
          title="Camera landmark scan"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-700 shadow-[0_3px_12px_rgba(15,23,42,0.16)] hover:bg-slate-50"
        >
          <Camera className="h-5 w-5" />
        </button>
      </div>

      {/* BOTTOM-LEFT COMPACT MAP MODE & RECENTER CONTROLS */}
      <div className="absolute left-3.5 bottom-28 z-20 flex flex-col items-start gap-2 sm:left-5">
        {!followUser && (
          <button
            type="button"
            onClick={() => setFollowUser(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#1A73E8] shadow-[0_3px_12px_rgba(15,23,42,0.16)] hover:bg-slate-50"
          >
            <LocateFixed className="h-4 w-4" />
            Recenter
          </button>
        )}

        <div className="inline-flex overflow-hidden rounded-full border border-slate-200/90 bg-white/95 p-0.5 shadow-md">
          <button
            type="button"
            onClick={() => setMapMode('2d')}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold ${
              mapMode === '2d' ? 'bg-[#0E6B47] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            2D
          </button>
          <button
            type="button"
            onClick={() => setMapMode('3d')}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold ${
              mapMode === '3d' ? 'bg-[#0E6B47] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            3D
          </button>
          {mapMode === '2d' && (
            <button
              type="button"
              onClick={() => setShowBlueprintOverlay((b) => !b)}
              title="Overlay original AIT blueprint JPEG"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold ${
                showBlueprintOverlay ? 'bg-[#1A73E8] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Map
            </button>
          )}
        </div>
      </div>

      {/* CLEAN ROUNDED WHITE BOTTOM ETA SHEET (matching reference screenshot) */}
      <div className="relative z-20 mt-auto w-full rounded-t-3xl bg-white px-5 pt-2 pb-4 shadow-[0_-6px_24px_rgba(15,23,42,0.12)] sm:px-6">
        <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300" />
        <div className="mx-auto flex max-w-xl items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => void handleEndNavigation()}
            aria-label="End navigation"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setRouteSheetOpen(true)}
            className="flex min-w-0 flex-1 flex-col items-center text-center"
          >
            <div className="font-semibold text-2xl leading-none text-slate-900 tabular-nums">
              {formatEtaShort(navState.etaSeconds)}
            </div>
            <div className="mt-1 truncate text-xs text-slate-500 tabular-nums">
              {formatDistanceCompact(navState.remainingDistanceMeters)}
              <span className="mx-1.5">·</span>
              {formatArrivalClock(navState.etaSeconds)}
              {destLoc ? ` · ${destLoc.name}` : ''}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setRouteSheetOpen(true)}
            aria-label="Route steps and positioning"
            title="Route overview & sensors"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 active:scale-95"
          >
            <GitBranch className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* SEARCH / MANUAL CHECK-IN / PIN GPS SHEET */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
          <div className="flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Campus Checkpoints &amp; GPS Pins</h2>
                <p className="text-xs text-slate-500">
                  Tap a place to update your position, or Pin GPS while standing there
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 border-b border-slate-100 px-3 py-2.5">
              {onChangeRoute && (
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[11px] font-semibold text-slate-700">
                    Change Start or Destination
                  </div>
                  <input
                    list="nav-start-options"
                    value={editStartQuery}
                    onChange={(e) => setEditStartQuery(e.target.value)}
                    placeholder="Type start location (e.g. Main Entrance Gate)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-[#0E6B47]"
                  />
                  <input
                    list="nav-dest-options"
                    value={editDestQuery}
                    onChange={(e) => setEditDestQuery(e.target.value)}
                    placeholder="Type destination (e.g. Administrative Block)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-[#0E6B47]"
                  />
                  <datalist id="nav-start-options">
                    {locations.filter((l) => l.walkable).map((l) => (
                      <option key={l.id} value={l.name} />
                    ))}
                  </datalist>
                  <datalist id="nav-dest-options">
                    {locations.filter((l) => l.walkable && l.nodeType !== 'junction').map((l) => (
                      <option key={l.id} value={l.name} />
                    ))}
                  </datalist>
                  <button
                    type="button"
                    onClick={() => {
                      const sMatch = locations.find(
                        (l) => l.walkable && l.name.toLowerCase() === editStartQuery.trim().toLowerCase(),
                      );
                      const dMatch = locations.find(
                        (l) => l.walkable && l.name.toLowerCase() === editDestQuery.trim().toLowerCase(),
                      );
                      const sId = sMatch?.id ?? startLocationId;
                      const dId = dMatch?.id ?? destinationLocationId;
                      if (sId && dId && sId !== dId) {
                        const next = calculateAStarRoute(locations, pathways, sId, dId, {
                          accessibleOnly,
                        });
                        if (next.found) {
                          onChangeRoute(sId, dId, next);
                          setSearchOpen(false);
                        }
                      }
                    }}
                    className="w-full rounded-lg bg-[#0E6B47] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0A5337]"
                  >
                    Update Route
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2">
                <Search className="h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter checkpoints to check in or Pin GPS…"
                  className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400"
                />
              </div>
            </div>
            <div className="divide-y divide-slate-100 overflow-y-auto px-2 py-1">
              {walkableCheckpoints.map((loc) => {
                const hasAnchor = loc.latitude != null && loc.longitude != null;
                return (
                  <div
                    key={loc.id}
                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-2.5 hover:bg-slate-50"
                  >
                    <button
                      type="button"
                      onClick={() => handleVerifiedLocation(loc.id)}
                      className="min-w-0 flex-1 text-left text-xs"
                    >
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <span className="truncate">{loc.name}</span>
                        {loc.id === destinationLocationId && (
                          <span className="text-[10px] font-semibold text-red-600">Destination</span>
                        )}
                        {hasAnchor && (
                          <span className="text-[10px] font-semibold text-[#0E6B47]">Anchored</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {loc.nodeType === 'junction' ? 'Road Junction' : loc.category}
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={!navState.lastRawFix || pinningId === loc.id}
                      onClick={() => void handlePinGpsAnchor(loc)}
                      className="shrink-0 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-[10px] font-semibold text-sky-900 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {pinningId === loc.id ? 'Saving…' : 'Pin GPS'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ROUTE OVERVIEW & HYBRID POSITIONING STATUS SHEET */}
      {routeSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
          <div className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Route &amp; Positioning</h2>
                <p className="text-xs text-slate-500">
                  {hybridConfidence.label} · {hybridConfidence.confidence}% confidence
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRouteSheetOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-4 text-xs">
              {/* Real Sensor & Indoor Positioning Breakdown */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="font-semibold text-slate-900">Hybrid Positioning Signals</div>
                <div className="flex items-center justify-between text-slate-700">
                  <span>Device GPS ({gpsMode === 'balanced' ? 'Balanced' : 'High accuracy'})</span>
                  <span className="font-mono text-[11px] tabular-nums">
                    {navState.lastRawFix
                      ? `±${Math.round(navState.lastRawFix.accuracyMeters)}m`
                      : sensorCaps.geolocation
                        ? 'Waiting'
                        : 'Unavailable'}
                  </span>
                </div>
                {navState.lastRawFix && (
                  <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {navState.lastRawFix.latitude.toFixed(6)}, {navState.lastRawFix.longitude.toFixed(6)}
                  </div>
                )}
                <div className="flex items-center justify-between text-slate-700">
                  <span>GPS Map Anchors</span>
                  <span className="font-mono text-[11px] tabular-nums">
                    {calibration.anchorCount} / {locations.length} nodes
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-700">
                  <span>Compass &amp; Step Counter</span>
                  <span className="font-mono text-[11px] tabular-nums">
                    {compassHeading != null ? `${compassHeading}°` : sensorCaps.compass ? 'Ready' : 'No sensor'} · {stepCount} steps
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-700">
                  <span>BLE Beacons (Web Bluetooth)</span>
                  <span className="text-[11px] text-slate-500">
                    {sensorCaps.bluetoothBle ? 'Supported (no beacons paired)' : 'Not supported in browser'}
                  </span>
                </div>
                <p className="pt-1 text-[11px] leading-relaxed text-slate-500">
                  Navigation covers exterior campus walkways only (indoor room navigation is not implemented). If GPS signal weakens under trees or near buildings, use camera scanning on an exterior signboard or building front to re-confirm your position.
                </p>
                <div className="flex flex-wrap gap-2 pt-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRouteSheetOpen(false);
                      setScannerOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B47] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0A5337]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Scan Landmark
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRouteSheetOpen(false);
                      setSearchOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Pin GPS Anchor
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAdminCalibration}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Admin Studio
                  </button>
                </div>
              </div>

              {/* Alternate A* Routes */}
              {alternateRoutes.length > 0 && (
                <div className="space-y-2">
                  <div className="font-semibold text-slate-900">Alternate Walking Routes</div>
                  {alternateRoutes.map((alt, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        handleSelectAlternateRoute(alt.route);
                        setRouteSheetOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-left hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{alt.label}</div>
                        <div className="truncate text-[11px] text-slate-500">
                          via {alt.route.nodes[Math.floor(alt.route.nodes.length / 2)]?.name ?? 'alternate path'}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-slate-700 tabular-nums">
                        {formatDistanceCompact(alt.route.totalDistanceMeters)}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Step-by-Step A* Turn List */}
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-900">
                  Turn-by-Turn Steps ({navState.activeRoute.steps.length})
                </div>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {navState.activeRoute.steps.map((step) => (
                    <div key={step.stepIndex} className="flex items-start gap-2.5 px-3 py-2.5">
                      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700">
                        {renderTurnIcon(step.turn, 'h-3.5 w-3.5')}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-slate-900">{step.instruction}</div>
                        {step.edge.notes && (
                          <div className="text-[11px] text-slate-500">{step.edge.notes}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LIVE INDOOR CAMERA LANDMARK SCANNER */}
      <CameraLandmarkScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onVerifiedLocation={(locId) => handleVerifiedLocation(locId)}
      />

      {/* ARRIVAL CONFIRMATION MODAL */}
      {navState.status === 'arrived' && destLoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-[#0E6B47]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">
              You have reached {destLoc.name}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Confirmed via{' '}
              {navState.livePosition?.source === 'gps'
                ? 'live GPS proximity'
                : 'verified landmark / checkpoint check-in'}
              .
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
              <div>
                <div className="text-slate-500">Distance</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {Math.round(navState.activeRoute.totalDistanceMeters)} m
                </div>
              </div>
              <div>
                <div className="text-slate-500">Steps</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {stepCount > 0 ? stepCount : '—'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleEndNavigation()}
              className="mt-5 w-full rounded-xl bg-[#0E6B47] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0A5337]"
            >
              Finish &amp; Return to Map
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
