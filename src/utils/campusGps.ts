import type { CampusLocation } from '../shared/types.ts';

export interface GpsFixReading {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  headingDeg: number | null;
  speedMps: number | null;
  timestamp: number;
  mode: 'high' | 'balanced';
}

export type GpsPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown';

export type GpsAnchorOverride = { lat: number; lng: number };
const LOCAL_GPS_ANCHORS_KEY = 'ait_campus_gps_anchors_v1';

export function isPermissionsPolicyBlocked(err: GeolocationPositionError | string | null | undefined): boolean {
  if (!err) return false;
  const msg = typeof err === 'string' ? err : err.message || '';
  const lower = msg.toLowerCase();
  return (
    lower.includes('permissions policy') ||
    lower.includes('feature policy') ||
    lower.includes('disabled in document') ||
    lower.includes('disallowed')
  );
}

export function formatGpsErrorMessage(err: GeolocationPositionError): string {
  if (isPermissionsPolicyBlocked(err)) {
    return 'Location is blocked inside this embedded preview. Open the app in a new browser tab to allow GPS.';
  }
  if (err.code === err.PERMISSION_DENIED) {
    return 'Location permission denied. Tap the lock icon in your browser bar, set Location to Allow, then tap Allow GPS.';
  }
  if (err.code === err.POSITION_UNAVAILABLE) {
    return 'GPS signal unavailable. Turn on Location / GPS on your phone and move near a window or walkway.';
  }
  if (err.code === err.TIMEOUT) {
    return 'GPS took too long to lock. Move near an open walkway and tap Allow GPS again.';
  }
  return 'Unable to read device GPS position right now.';
}

/**
 * Safely checks current browser geolocation permission state without prompting.
 */
export async function getGpsPermissionState(): Promise<GpsPermissionState> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return 'unsupported';
  }
  if (!navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
      return status.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function loadLocalGpsAnchors(): Record<string, GpsAnchorOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_GPS_ANCHORS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, GpsAnchorOverride> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (
        val &&
        typeof val === 'object' &&
        typeof (val as GpsAnchorOverride).lat === 'number' &&
        typeof (val as GpsAnchorOverride).lng === 'number' &&
        Number.isFinite((val as GpsAnchorOverride).lat) &&
        Number.isFinite((val as GpsAnchorOverride).lng)
      ) {
        clean[key] = { lat: (val as GpsAnchorOverride).lat, lng: (val as GpsAnchorOverride).lng };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveLocalGpsAnchor(slugOrId: string | number, lat: number | null, lng: number | null): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadLocalGpsAnchors();
    const key = String(slugOrId);
    if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      delete existing[key];
    } else {
      existing[key] = { lat, lng };
    }
    window.localStorage.setItem(LOCAL_GPS_ANCHORS_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage quota errors
  }
}

export function mergeLocalGpsAnchors(locations: CampusLocation[]): CampusLocation[] {
  const saved = loadLocalGpsAnchors();
  if (Object.keys(saved).length === 0) return locations;
  return locations.map((loc) => {
    const hasServerGps =
      typeof loc.latitude === 'number' &&
      typeof loc.longitude === 'number' &&
      Number.isFinite(loc.latitude) &&
      Number.isFinite(loc.longitude) &&
      !(loc.latitude === 0 && loc.longitude === 0);
    if (hasServerGps) return loc;
    const override = saved[loc.slug] ?? saved[String(loc.id)];
    if (!override) return loc;
    return {
      ...loc,
      latitude: override.lat,
      longitude: override.lng,
    };
  });
}

function toReading(pos: GeolocationPosition, mode: 'high' | 'balanced'): GpsFixReading {
  return {
    latitude: pos.coords.latitude,
    longitude: pos.coords.longitude,
    accuracyMeters: pos.coords.accuracy,
    headingDeg: pos.coords.heading,
    speedMps: pos.coords.speed,
    timestamp: pos.timestamp || Date.now(),
    mode,
  };
}

/**
 * Starts continuous GPS watching that works both outdoors (high-accuracy GPS) and
 * indoors/under campus trees (automatic fallback to OS network-assisted positioning).
 */
export function watchCampusGps(params: {
  onFix: (reading: GpsFixReading) => void;
  onError: (message: string, code?: number, policyBlocked?: boolean) => void;
  onModeChange?: (mode: 'high' | 'balanced') => void;
}): () => void {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    params.onError('Geolocation is not supported on this browser. Tap Search to pick your location.');
    return () => {};
  }

  let disposed = false;
  let watchId: number | null = null;
  let currentMode: 'high' | 'balanced' = 'high';
  let fellBack = false;

  const stop = () => {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
  };

  const startWatch = (mode: 'high' | 'balanced') => {
    if (disposed) return;
    stop();
    currentMode = mode;
    params.onModeChange?.(mode);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (disposed) return;
        params.onFix(toReading(pos, currentMode));
      },
      (err) => {
        if (disposed) return;
        if (
          mode === 'high' &&
          !fellBack &&
          (err.code === err.TIMEOUT || err.code === err.POSITION_UNAVAILABLE)
        ) {
          fellBack = true;
          startWatch('balanced');
          return;
        }
        params.onError(formatGpsErrorMessage(err), err.code, isPermissionsPolicyBlocked(err));
      },
      mode === 'high'
        ? { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
        : { enableHighAccuracy: false, maximumAge: 8000, timeout: 18000 },
    );
  };

  startWatch('high');

  return () => {
    disposed = true;
    stop();
  };
}

/**
 * One-shot GPS request — safe to call synchronously inside a button onClick handler
 * so mobile Safari / Android Chrome always pop the native Location permission dialog.
 */
export function requestCampusGpsFix(
  onSuccess: (reading: GpsFixReading) => void,
  onError: (message: string, code?: number, policyBlocked?: boolean) => void,
): void {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    onError('GPS geolocation is not supported in this browser.', undefined, false);
    return;
  }

  const run = (mode: 'high' | 'balanced') => {
    navigator.geolocation.getCurrentPosition(
      (pos) => onSuccess(toReading(pos, mode)),
      (err) => {
        if (mode === 'high' && (err.code === err.TIMEOUT || err.code === err.POSITION_UNAVAILABLE)) {
          run('balanced');
          return;
        }
        onError(formatGpsErrorMessage(err), err.code, isPermissionsPolicyBlocked(err));
      },
      mode === 'high'
        ? { enableHighAccuracy: true, maximumAge: 0, timeout: 9000 }
        : { enableHighAccuracy: false, maximumAge: 8000, timeout: 15000 },
    );
  };

  run('high');
}
