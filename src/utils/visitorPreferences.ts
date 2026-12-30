import type { CampusLocation, LandmarkImageRecord, PathwayEdge, VisualRouteSequence } from '../shared/types.ts';

const RECENT_KEY = 'ait_nav_recent_destinations_v1';
const FAVOURITES_KEY = 'ait_nav_favourites_v1';
const CAMPUS_CACHE_KEY = 'ait_nav_campus_snapshot_v1';
const MAX_RECENTS = 6;

export interface CampusSnapshot {
  locations: CampusLocation[];
  pathways: PathwayEdge[];
  landmarks: LandmarkImageRecord[];
  visualRoutes: VisualRouteSequence[];
  savedAt: string;
}

export function loadRecentDestinationIds(): number[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).slice(0, MAX_RECENTS);
  } catch {
    return [];
  }
}

export function pushRecentDestinationId(locationId: number): number[] {
  const existing = loadRecentDestinationIds().filter((id) => id !== locationId);
  const next = [locationId, ...existing].slice(0, MAX_RECENTS);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function loadFavouriteLocationIds(): number[] {
  try {
    const raw = window.localStorage.getItem(FAVOURITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  } catch {
    return [];
  }
}

export function toggleFavouriteLocationId(locationId: number): number[] {
  const current = loadFavouriteLocationIds();
  const next = current.includes(locationId)
    ? current.filter((id) => id !== locationId)
    : [locationId, ...current];
  try {
    window.localStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function saveCampusSnapshot(snapshot: Omit<CampusSnapshot, 'savedAt'>): void {
  try {
    // Trim heavy base64 image data if needed so snapshot reliably fits inside localStorage
    const lightLandmarks = snapshot.landmarks.map((lm) => ({
      ...lm,
      descriptor: [],
      imageDataUrl: lm.imageDataUrl && lm.imageDataUrl.length < 40_000 ? lm.imageDataUrl : '',
    }));
    const payload: CampusSnapshot = {
      locations: snapshot.locations,
      pathways: snapshot.pathways,
      landmarks: lightLandmarks,
      visualRoutes: snapshot.visualRoutes,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(CAMPUS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Retry without landmark images if quota is tight
    try {
      const minimal: CampusSnapshot = {
        locations: snapshot.locations,
        pathways: snapshot.pathways,
        landmarks: [],
        visualRoutes: snapshot.visualRoutes,
        savedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(CAMPUS_CACHE_KEY, JSON.stringify(minimal));
    } catch {
      // Ignore storage errors
    }
  }
}

export function loadCampusSnapshot(): CampusSnapshot | null {
  try {
    const raw = window.localStorage.getItem(CAMPUS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CampusSnapshot;
    if (!parsed || !Array.isArray(parsed.locations) || !Array.isArray(parsed.pathways)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function shareCampusLocation(
  location: CampusLocation,
  originUrl?: string,
): Promise<'shared' | 'copied' | 'failed'> {
  const baseUrl = originUrl ?? (typeof window !== 'undefined' ? window.location.origin : '');
  const shareUrl = `${baseUrl}/?dest=${encodeURIComponent(location.slug)}`;
  const text = `${location.name} (${location.category}) at AIT Chikkamagaluru — open in AIT Smart Campus Navigator.`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `${location.name} — AIT Campus`,
        text,
        url: shareUrl,
      });
      return 'shared';
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return 'failed';
      }
      // Fall through to clipboard copy
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(`${text}\n${shareUrl}`);
      return 'copied';
    } catch {
      return 'failed';
    }
  }
  return 'failed';
}

export function buildCategoryLabel(category: string): string {
  switch (category) {
    case 'Administrative':
      return 'Administration';
    case 'Academic':
      return 'Academic Blocks';
    case 'Library':
      return 'Student Facilities';
    case 'Dining':
      return 'Food & Refreshments';
    case 'Parking':
      return 'Parking';
    case 'Hostel':
      return 'Hostels';
    case 'Sports & Grounds':
      return 'Sports & Grounds';
    case 'Entrance':
      return 'Entrances & Gates';
    default:
      return 'Other Campus Facilities';
  }
}
