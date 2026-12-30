import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  Bookmark,
  Box,
  Check,
  CheckCircle2,
  Clapperboard,
  Clock,
  Compass,
  ExternalLink,
  Headphones,
  ImageOff,
  ImagePlus,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Navigation,
  Play,
  ScanLine,
  Search,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { calculateAStarRoute } from '../shared/astar.ts';
import { buildGpsCalibration, projectGpsToBlueprint } from '../navigation/liveGpsTracker.ts';
import { requestCampusGpsFix, type GpsFixReading } from '../utils/campusGps.ts';
import { shareCampusLocation } from '../utils/visitorPreferences.ts';
import type { AStarResult, CampusLocation, LandmarkImageRecord, PathwayEdge } from '../shared/types.ts';
import { CampusSvgMap } from '../components/CampusSvgMap.tsx';
import { Campus3DView } from '../components/Campus3DView.tsx';
import { Entrance3DPathwayView } from '../components/Entrance3DPathwayView.tsx';
import { VoiceOnlyGuideModal } from '../components/VoiceOnlyGuideModal.tsx';
import {
  ENTRANCE_TO_TWO_WHEELER_SCENE,
  resolveRecordedPathwayStart,
  type PathwaySegmentMode,
} from '../data/pathwayScenes.ts';

interface CampusMapPageProps {
  locations: CampusLocation[];
  pathways: PathwayEdge[];
  landmarks: LandmarkImageRecord[];
  startLocationId: number | null;
  destinationLocationId: number | null;
  favouriteIds?: number[];
  onToggleFavourite?: (id: number) => void;
  onChangeStart: (id: number | null) => void;
  onChangeDestination: (id: number | null) => void;
  onOpenDetectLocation: () => void;
  onOpenAdminImageLibrary: () => void;
  onStartLiveAR: (route: AStarResult, startId: number, destId: number, accessibleOnly: boolean) => void;
  viewMode?: '2d' | '3d' | 'street';
  onChangeViewMode?: (mode: '2d' | '3d' | 'street') => void;
}

const CATEGORIES = [
  'All',
  'Academic',
  'Administrative',
  'Library',
  'Hostel',
  'Dining',
  'Entrance',
  'Parking',
  'Sports & Grounds',
  'Facility',
];

export const CampusMapPage: React.FC<CampusMapPageProps> = ({
  locations,
  pathways,
  landmarks,
  startLocationId,
  destinationLocationId,
  favouriteIds = [],
  onToggleFavourite,
  onChangeStart,
  onChangeDestination,
  onOpenDetectLocation,
  onOpenAdminImageLibrary,
  onStartLiveAR,
  viewMode: controlledViewMode,
  onChangeViewMode,
}) => {
  const mapViewportRef = useRef<HTMLDivElement | null>(null);
  const [internalViewMode, setInternalViewMode] = useState<'2d' | '3d' | 'street'>('2d');
  const activeViewMode = controlledViewMode ?? internalViewMode;
  const setViewMode = (next: '2d' | '3d' | 'street') => {
    if (onChangeViewMode) onChangeViewMode(next);
    else setInternalViewMode(next);
    if (next === 'street') {
      requestAnimationFrame(() => {
        mapViewportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [accessibleOnly, setAccessibleOnly] = useState(false);
  const [walkingSpeedMps, setWalkingSpeedMps] = useState(1.25);
  const [selectedDetailsId, setSelectedDetailsId] = useState<number | null>(destinationLocationId);
  const [movieModalOpen, setMovieModalOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceModalMode, setVoiceModalMode] = useState<PathwaySegmentMode | null>(null);
  const [startTyping, setStartTyping] = useState('');
  const [destTyping, setDestTyping] = useState('');
  const [sharedLocId, setSharedLocId] = useState<number | null>(null);

  const handleShareLocation = async (loc: CampusLocation) => {
    const status = await shareCampusLocation(loc);
    if (status === 'shared' || status === 'copied') {
      setSharedLocId(loc.id);
      window.setTimeout(() => setSharedLocId((curr) => (curr === loc.id ? null : curr)), 2200);
    }
  };
  const [gpsStatus, setGpsStatus] = useState<{
    busy: boolean;
    reading: GpsFixReading | null;
    error: string | null;
    policyBlocked: boolean;
    note: string | null;
  }>({ busy: false, reading: null, error: null, policyBlocked: false, note: null });

  const calibration = useMemo(() => buildGpsCalibration(locations), [locations]);

  const handleRequestGpsHere = () => {
    setGpsStatus({ busy: true, reading: null, error: null, policyBlocked: false, note: null });
    requestCampusGpsFix(
      (reading) => {
        let note = `GPS ready: ${reading.latitude.toFixed(5)}, ${reading.longitude.toFixed(5)} (±${Math.round(reading.accuracyMeters)}m)`;
        if (calibration.calibrated) {
          const bp = projectGpsToBlueprint(reading.latitude, reading.longitude, calibration);
          if (bp) {
            let bestLoc: CampusLocation | null = null;
            let bestD = Infinity;
            for (const l of locations) {
              if (!l.walkable) continue;
              const d = Math.hypot(l.x - bp.x, l.y - bp.y);
              if (d < bestD) {
                bestD = d;
                bestLoc = l;
              }
            }
            if (bestLoc) {
              onChangeStart(bestLoc.id);
              setStartTyping(bestLoc.name);
              note = `Detected near ${bestLoc.name} (±${Math.round(reading.accuracyMeters)}m)`;
            }
          }
        } else {
          note = `GPS allowed (±${Math.round(reading.accuracyMeters)}m). Pick your starting building below, then Pin GPS at 2 spots inside Live Nav.`;
        }
        setGpsStatus({ busy: false, reading, error: null, policyBlocked: false, note });
      },
      (msg, _code, policyBlocked) => {
        setGpsStatus({
          busy: false,
          reading: null,
          error: msg,
          policyBlocked: Boolean(policyBlocked),
          note: null,
        });
      },
    );
  };

  const walkableDestinations = useMemo(
    () => locations.filter((l) => l.nodeType !== 'junction'),
    [locations],
  );

  const filteredDirectory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return walkableDestinations.filter((loc) => {
      if (categoryFilter !== 'All' && loc.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        loc.name.toLowerCase().includes(q) ||
        loc.altName.toLowerCase().includes(q) ||
        loc.buildingCode.toLowerCase().includes(q) ||
        loc.category.toLowerCase().includes(q) ||
        loc.departments.some((d) => d.toLowerCase().includes(q)) ||
        loc.facilities.some((f) => f.toLowerCase().includes(q)) ||
        loc.searchableRooms.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [walkableDestinations, searchQuery, categoryFilter]);

  const eBlockLoc = useMemo(
    () => locations.find((l) => l.slug === 'e-block') ?? null,
    [locations],
  );
  const rawDestLoc = locations.find((l) => l.id === destinationLocationId) ?? null;
  const isInsideEBlock = rawDestLoc?.slug === 'b-block' || rawDestLoc?.slug === 'c-block';
  const effectiveDestId = isInsideEBlock && eBlockLoc ? eBlockLoc.id : destinationLocationId;

  const activeRoute = useMemo(() => {
    if (!startLocationId || !effectiveDestId) return null;
    return calculateAStarRoute(locations, pathways, startLocationId, effectiveDestId, {
      accessibleOnly,
      walkingSpeedMps,
    });
  }, [locations, pathways, startLocationId, effectiveDestId, accessibleOnly, walkingSpeedMps]);

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === selectedDetailsId) ?? null,
    [locations, selectedDetailsId],
  );

  const selectedVerifiedPhotos = useMemo(() => {
    if (!selectedLocation) return [];
    return landmarks.filter(
      (lm) =>
        lm.locationId === selectedLocation.id &&
        lm.verificationStatus === 'VERIFIED' &&
        lm.sourceType !== 'video_keyframe',
    );
  }, [landmarks, selectedLocation]);

  const startLoc = locations.find((l) => l.id === startLocationId) ?? null;
  const destLoc = locations.find((l) => l.id === destinationLocationId) ?? null;

  useEffect(() => {
    setStartTyping(startLoc?.name ?? '');
  }, [startLoc?.name]);

  useEffect(() => {
    setDestTyping(destLoc?.name ?? '');
  }, [destLoc?.name]);
  const resolvedStreetStart = useMemo(
    () => resolveRecordedPathwayStart(startLoc?.slug, destLoc?.slug),
    [startLoc?.slug, destLoc?.slug],
  );
  const streetMode = resolvedStreetStart.mode;
  const routeIncludesEntranceOrParking = useMemo(() => {
    const videoSlugs = new Set([
      'ait-main-entrance',
      'two-wheeler-parking',
      'staff-four-wheeler-parking',
      'd-block',
      'bgs-block-2',
      'e-block',
      'b-block',
      'c-block',
      'a-block',
      'bgs-block-1',
      'central-library',
      'jct-library-east',
      'amphitheater',
      'jct-amphi-entry',
      'boys-senior-hostel',
      'boys-junior-hostel',
      'jct-hostel-fork',
      'utility-gate-hostel',
      'jct-admin-plaza',
      'administrative-block',
      'canteen',
      'jct-canteen-spur',
      'jct-d-block-south',
      'polytechnic-block',
      'aibm-block',
      'jct-entrance-fork',
    ]);
    if (
      (startLoc?.slug && videoSlugs.has(startLoc.slug)) ||
      (destLoc?.slug && videoSlugs.has(destLoc.slug))
    ) {
      return true;
    }
    return Boolean(
      activeRoute?.nodes.some((n) => videoSlugs.has(n.slug)),
    );
  }, [activeRoute?.nodes, destLoc?.slug, startLoc?.slug]);

  const formatDuration = (sec: number) => {
    if (sec < 60) return `${sec} sec`;
    const min = Math.floor(sec / 60);
    const rem = sec % 60;
    return rem > 0 ? `${min} min ${rem} s` : `${min} min`;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Panel: Route Controls & Destination Directory */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          {/* Route Planner Card */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h1 className="text-lg font-bold tracking-tight text-[#0B1E3B]">
                    Outdoor Route Planner
                  </h1>
                  <p className="text-xs text-slate-500">
                    Exterior walkways only · A* shortest path
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenDetectLocation}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#0F766E]/30 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-emerald-100 whitespace-nowrap"
                >
                  <ScanLine className="h-3.5 w-3.5" />
                  Identify
                </button>
              </div>
            </div>
            <div className="p-5">

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Starting Location
                  </label>
                  <button
                    type="button"
                    disabled={gpsStatus.busy}
                    onClick={handleRequestGpsHere}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1A73E8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1557B0] disabled:opacity-60"
                  >
                    <LocateFixed className="h-3 w-3" />
                    {gpsStatus.busy ? 'Checking GPS…' : gpsStatus.reading ? 'Refresh GPS' : 'Use GPS'}
                  </button>
                </div>
                <div className="relative mt-1">
                  <input
                    list="campus-start-list"
                    type="text"
                    value={startTyping}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStartTyping(val);
                      const match = locations.find(
                        (l) => l.walkable && l.name.toLowerCase() === val.trim().toLowerCase(),
                      );
                      if (match) onChangeStart(match.id);
                      else if (!val.trim()) onChangeStart(null);
                    }}
                    placeholder="Type starting location (e.g. Main Entrance Gate)..."
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-8 text-sm text-slate-900 focus:border-[#0E6B47] focus:outline-none"
                  />
                  {startTyping && (
                    <button
                      type="button"
                      aria-label="Clear starting location"
                      onClick={() => {
                        setStartTyping('');
                        onChangeStart(null);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <datalist id="campus-start-list">
                  {locations
                    .filter((l) => l.walkable)
                    .map((l) => (
                      <option key={l.id} value={l.name} />
                    ))}
                </datalist>

                {gpsStatus.note && (
                  <p className="mt-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-900">
                    {gpsStatus.note}
                  </p>
                )}

                {gpsStatus.error && (
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-800">
                    <span>{gpsStatus.error}</span>
                    {gpsStatus.policyBlocked && typeof window !== 'undefined' && (
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded bg-[#0E6B47] px-2 py-1 font-semibold text-white hover:bg-[#0A5337]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Open Tab
                      </a>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Destination
                </label>
                <div className="relative mt-1">
                  <input
                    list="campus-dest-list"
                    type="text"
                    value={destTyping}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDestTyping(val);
                      const match = locations.find(
                        (l) =>
                          l.walkable &&
                          l.nodeType !== 'junction' &&
                          l.name.toLowerCase() === val.trim().toLowerCase(),
                      );
                      if (match) {
                        onChangeDestination(match.id);
                        setSelectedDetailsId(match.id);
                      } else if (!val.trim()) {
                        onChangeDestination(null);
                      }
                    }}
                    placeholder="Type destination (e.g. Administrative Block, Library)..."
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-8 text-sm text-slate-900 focus:border-[#0E6B47] focus:outline-none"
                  />
                  {destTyping && (
                    <button
                      type="button"
                      aria-label="Clear destination"
                      onClick={() => {
                        setDestTyping('');
                        onChangeDestination(null);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <datalist id="campus-dest-list">
                  {locations
                    .filter((l) => l.walkable && l.nodeType !== 'junction')
                    .map((l) => (
                      <option key={l.id} value={l.name} />
                    ))}
                </datalist>
              </div>

              <details className="text-xs text-slate-600">
                <summary className="cursor-pointer font-medium text-slate-500 hover:text-slate-800">
                  Or pick from full dropdown list
                </summary>
                <div className="mt-2 space-y-2">
                  <select
                    value={startLocationId ?? ''}
                    onChange={(e) => {
                      const id = e.target.value ? Number(e.target.value) : null;
                      onChangeStart(id);
                      setStartTyping(locations.find((l) => l.id === id)?.name ?? '');
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="">Select starting campus location...</option>
                    {locations
                      .filter((l) => l.walkable)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} ({l.category})
                        </option>
                      ))}
                  </select>
                  <select
                    value={destinationLocationId ?? ''}
                    onChange={(e) => {
                      const id = e.target.value ? Number(e.target.value) : null;
                      onChangeDestination(id);
                      setDestTyping(locations.find((l) => l.id === id)?.name ?? '');
                      if (id) setSelectedDetailsId(id);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="">Choose destination building or facility...</option>
                    {locations
                      .filter((l) => l.walkable && l.nodeType !== 'junction')
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} ({l.category})
                        </option>
                      ))}
                  </select>
                </div>
              </details>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={accessibleOnly}
                    onChange={(e) => setAccessibleOnly(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#0B1E3B]"
                  />
                  <Accessibility className="h-3.5 w-3.5 text-slate-500" />
                  Accessible walkways only
                </label>

                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span>Pace:</span>
                  <select
                    value={walkingSpeedMps}
                    onChange={(e) => setWalkingSpeedMps(Number(e.target.value))}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-mono text-slate-800"
                  >
                    <option value={0.9}>0.9 m/s (Leisure)</option>
                    <option value={1.25}>1.25 m/s (Standard)</option>
                    <option value={1.55}>1.55 m/s (Brisk)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* A* Route Summary */}
            {activeRoute && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                {activeRoute.found ? (
                  <>
                    <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3">
                      <div>
                        <div className="text-[11px] text-slate-500">Distance</div>
                        <div className="font-mono text-base font-semibold text-[#0B1E3B] tabular-nums">
                          {activeRoute.totalDistanceMeters} m
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Est. Walk</div>
                        <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                          {formatDuration(activeRoute.estimatedDurationSec)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Segments</div>
                        <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                          {activeRoute.steps.length}
                        </div>
                      </div>
                    </div>

                    {activeRoute.hasEstimatedEdges && (
                      <p className="mt-2 text-xs text-amber-700">
                        Includes estimated pathway distances awaiting physical tape/wheel calibration in Admin Studio.
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (startLocationId && destinationLocationId) {
                            onStartLiveAR(activeRoute, startLocationId, destinationLocationId, accessibleOnly);
                          }
                        }}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1A73E8] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1557B0] whitespace-nowrap"
                      >
                        <Navigation className="h-4 w-4" />
                        Start Navigation
                      </button>
                      {routeIncludesEntranceOrParking && (
                        <button
                          type="button"
                          onClick={() => setViewMode('street')}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0d625b] whitespace-nowrap"
                        >
                          <Box className="h-4 w-4" />
                          View 3D Walkthrough
                        </button>
                      )}
                    </div>

                    <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Smartphone className="h-3.5 w-3.5 shrink-0" />
                      Live GPS walking navigation works best on a smartphone outdoors.
                    </p>

                    {routeIncludesEntranceOrParking && (
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setMovieModalOpen(true)}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5 text-[#1A73E8]" />
                          Route Video
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVoiceModalMode(streetMode);
                            setVoiceModalOpen(true);
                          }}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Headphones className="h-3.5 w-3.5 text-[#0F766E]" />
                          Voice Guide
                        </button>
                      </div>
                    )}

                    {/* Ordered Step-by-Step Instructions */}
                    <div className="mt-4 max-h-56 space-y-2 overflow-y-auto pr-1">
                      {activeRoute.steps.map((step) => (
                        <div
                          key={step.stepIndex}
                          className="flex items-start justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                        >
                          <div className="flex items-start gap-2.5">
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0B1E3B] font-mono text-[10px] font-semibold text-white">
                              {step.stepIndex}
                            </span>
                            <div>
                              <div className="font-medium text-slate-900">{step.instruction}</div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {step.edge.pathType.replace(/_/g, ' ')} · Bearing {step.bearingDeg}°
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                            {step.distanceMeters} m
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
                    {activeRoute.error || 'No valid walking route found.'}
                  </div>
                )}
              </div>
            )}
            </div>
          </div>

          {/* Searchable Destination Directory */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B1E3B]">Campus Directory</h2>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {filteredDirectory.length} locations
              </span>
            </div>

            <div className="mt-3 flex items-center rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 focus-within:border-[#0B1E3B] focus-within:bg-white">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Building, room, lab, department, hostel..."
                className="ml-2 w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-[#0B1E3B] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="mt-3 max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {filteredDirectory.map((loc) => {
                const isDest = destinationLocationId === loc.id;
                return (
                  <div
                    key={loc.id}
                    className={`flex items-center justify-between gap-2 py-2.5 ${
                      isDest ? 'bg-emerald-50/50 px-2 rounded-lg' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDetailsId(loc.id);
                        if (loc.walkable) onChangeDestination(loc.id);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {loc.name}
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        {loc.category} · {loc.departments[0] || loc.altName || loc.buildingCode}
                      </div>
                    </button>
                    {loc.walkable ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onChangeStart(loc.id)}
                          className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Start
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onChangeDestination(loc.id);
                            setSelectedDetailsId(loc.id);
                          }}
                          className="rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                        >
                          Route
                        </button>
                      </div>
                    ) : (
                      <span className="shrink-0 text-[11px] font-medium text-slate-400">
                        Non-walkable
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            </div>
          </div>
        </div>

        {/* Right Panel: 2D / 3D / AR Mode Switcher + Interactive Campus Viewport + Selected Building Inspector */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1.5">
                <Compass className="h-4 w-4 text-emerald-700" />
                <span className="text-slate-500">Start:</span>
                <span className="font-semibold text-slate-900">
                  {startLoc ? startLoc.name : 'Not detected yet'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-amber-600" />
                <span className="text-slate-500">Destination:</span>
                <span className="font-semibold text-slate-900">
                  {destLoc ? destLoc.name : 'None selected'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeRoute?.found && (
                <div className="mr-1 flex items-center gap-1.5 font-mono text-emerald-800 tabular-nums">
                  <Clock className="h-3.5 w-3.5" />
                  {activeRoute.totalDistanceMeters} m · {formatDuration(activeRoute.estimatedDurationSec)}
                </div>
              )}
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('2d')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    activeViewMode === '2d'
                      ? 'bg-white text-[#0B1E3B] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  2D Map
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('3d')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    activeViewMode === '3d'
                      ? 'bg-[#0B1E3B] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Box className="h-3.5 w-3.5" />
                  3D Overview
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('street')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    activeViewMode === 'street'
                      ? 'bg-[#0F766E] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Clapperboard className="h-3.5 w-3.5" />
                  Walkthrough
                </button>
              </div>
            </div>
          </div>

          {routeIncludesEntranceOrParking && activeViewMode !== 'street' && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-gradient-to-r from-amber-50 via-white to-rose-50 px-4 py-3 text-xs text-slate-900 shadow-sm">
              <div className="min-w-0 flex-1">
                <div className="font-bold text-[#0B1E3B]">
                  Route Video &amp; Voice Guide Ready (Starts Silent · Original Audio Removed)
                </div>
                <div className="mt-0.5 text-[11px] text-slate-700">
                  {streetMode === 'reverse'
                    ? 'Two-Wheeler Parking → Main Entrance Gate — Animated, Real Footage & 3D Glide modes, live corner minimap, and optional voice.'
                    : streetMode === 'jct2_admin'
                      ? 'Direct Boulevard: Junction 2 (BGS Block I) → Print Point → Royal Palm Median → Administrative Block.'
                      : streetMode === 'jct3_admin'
                      ? 'Junction 3 (Boys Hostel Fork) → ISE Wing & Amphitheatre Lawn → Administrative Block.'
                      : streetMode === 'bgs1_jct3_hostel'
                      ? 'BGS Block I / RA → Left Fork → Central Library → Junction 3 (AIT Sign) → Boys Hostels.'
                      : streetMode === 'bgs1_amphitheater'
                        ? 'Roundabout (RA) → Flagpole Island → Milk Point Stall → S.T.N Amphi Theatre (Rangamandira).'
                      : streetMode === 'bgs1_library'
                        ? 'BGS Block I → Royal Palm Fork → Shaded Avenue → Department of Library & Information Centre.'
                      : streetMode === 'jct2_bgs1'
                        ? 'Junction 2 → Canteen Footbridge → E-Block Crosswalk → BGS Block I (AIML · HRD) red twin stairs.'
                      : streetMode === 'jct2_a_block'
                      ? 'Junction 2 (E-Block) → BGS Block I (blue glass) → Covered Breezeway → A-Block & Mechanical Engineering.'
                      : streetMode === 'd_block_jct2'
                      ? isInsideEBlock
                        ? `${rawDestLoc?.name} is inside E-Block — showing D-Block → Junction 2 (opposite Canteen, beside E-Block).`
                        : 'Alternate Road: D-Block → Junction 2 (opposite Canteen & beside E-Block) — Animated, Real Footage & 3D Glide modes.'
                      : streetMode === 'entrance_e_block'
                      ? isInsideEBlock
                        ? `${rawDestLoc?.name} is inside E-Block — showing Main Entrance → Junction 1 → Canteen → E-Block entrance.`
                        : 'Connected Route: Main Entrance Gate → Junction 1 → BGS-2 → Canteen → E-Block (B & C Block inside).'
                      : streetMode === 'e_block'
                        ? isInsideEBlock
                          ? `${rawDestLoc?.name} is inside E-Block — showing Junction 1 → Canteen → E-Block entrance.`
                          : 'Junction 1 (Left Turn) → Canteen Footbridge → E-Block (B & C Block inside).'
                        : streetMode === 'entrance_bgs2'
                          ? 'Connected Route: Main Entrance Gate → Junction 1 → BGS Block II — Animated, Real Footage & 3D Glide modes.'
                          : streetMode === 'bgs2'
                            ? 'Junction 1 (Left Turn) → BGS Block II & C-Block Plaza — Animated, Real Footage & 3D Glide modes.'
                        : streetMode === 'entrance_d_block'
                          ? 'Connected Route: Main Entrance Gate → Junction 1 → D-Block (AIT Main Building) — Animated, Real Footage & 3D Glide modes.'
                          : streetMode === 'd_block'
                            ? 'Junction 1 (Left Turn) → D-Block (AIT Main Building) — Animated, Real Footage & 3D Glide modes.'
                        : streetMode === 'entrance_staff_parking'
                          ? 'Connected Route: Main Entrance Gate → Junction 1 → Staff 4-Wheeler Parking — Animated, Real Footage & 3D Glide modes.'
                          : streetMode === 'staff_parking'
                            ? 'Junction 1 → Staff 4-Wheeler Parking — Animated, Real Footage & 3D Glide modes.'
                            : streetMode === 'entrance_aibm'
                              ? 'Connected Route: Main Entrance Gate → Junction 1 → AIBM Block — Animated, Real Footage & 3D Glide modes.'
                              : streetMode === 'aibm'
                                ? 'Junction 1 → AIBM Block (past Polytechnic) — Animated, Real Footage & 3D Glide modes.'
                                : streetMode === 'entrance_polytechnic'
                                  ? 'Connected Route: Main Entrance Gate → Junction 1 → Polytechnic — Animated, Real Footage & 3D Glide modes.'
                                  : streetMode === 'junction1'
                                    ? 'Main Entrance Gate → Junction 1 — Animated, Real Footage & 3D Glide modes.'
                                    : streetMode === 'polytechnic'
                                      ? 'Junction 1 → Adichunchanagiri Polytechnic — Animated, Real Footage & 3D Glide modes.'
                                      : 'Main Entrance Gate → Two-Wheeler Parking — Animated, Real Footage & 3D Glide modes, live corner minimap, and optional voice.'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMovieModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-sm transition hover:opacity-95 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Watch Route Video
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVoiceModalMode(streetMode);
                    setVoiceModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm transition hover:bg-indigo-700 whitespace-nowrap"
                >
                  <Headphones className="h-3.5 w-3.5" />
                  Voice Only
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('street')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm transition hover:bg-emerald-700 whitespace-nowrap"
                >
                  <Clapperboard className="h-3.5 w-3.5" />
                  Open Inline
                </button>
              </div>
            </div>
          )}

          <div ref={mapViewportRef} className="h-[520px] w-full scroll-mt-20 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {activeViewMode === 'street' ? (
              <Entrance3DPathwayView
                initialMode={streetMode}
                initialProgress={resolvedStreetStart.startProgress}
                startLabel={resolvedStreetStart.startLabel}
                showIntroPoster={false}
                autoStartVoice={false}
                onExitToMap={() => setViewMode('2d')}
                onSwitchToVoiceOnly={(m) => {
                  setVoiceModalMode(m);
                  setVoiceModalOpen(true);
                }}
              />
            ) : activeViewMode === '3d' ? (
              <Campus3DView
                locations={locations}
                pathways={pathways}
                activeRoute={activeRoute}
                startLocationId={startLocationId}
                destinationLocationId={destinationLocationId}
                selectedLocationId={selectedDetailsId}
                onSelectLocation={(loc) => {
                  setSelectedDetailsId(loc.id);
                  if (loc.walkable && loc.nodeType !== 'junction') {
                    onChangeDestination(loc.id);
                  }
                }}
              />
            ) : (
              <CampusSvgMap
                locations={locations}
                pathways={pathways}
                activeRoute={activeRoute}
                startLocationId={startLocationId}
                destinationLocationId={destinationLocationId}
                selectedLocationId={selectedDetailsId}
                onSelectLocation={(loc) => {
                  setSelectedDetailsId(loc.id);
                  if (loc.walkable && loc.nodeType !== 'junction') {
                    onChangeDestination(loc.id);
                  }
                }}
              />
            )}
          </div>

          {selectedLocation && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500">
                    {selectedLocation.category} · {selectedLocation.buildingCode || 'AIT Campus'} ·{' '}
                    {selectedLocation.verified ? 'Verified Layout' : 'Needs Local Sign Verification'}
                  </div>
                  <h3 className="mt-1 text-lg font-bold text-[#0B1E3B]">
                    {selectedLocation.name}
                  </h3>
                  {selectedLocation.altName && (
                    <p className="text-xs font-medium text-slate-500">{selectedLocation.altName}</p>
                  )}
                </div>
                {selectedLocation.sourceUrl && (
                  <a
                    href={selectedLocation.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0B1E3B] hover:underline"
                  >
                    AIT Source
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                {selectedLocation.description}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {selectedLocation.walkable && selectedLocation.nodeType !== 'junction' && (
                  <button
                    type="button"
                    onClick={() => onChangeDestination(selectedLocation.id)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1A73E8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1557B0]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Navigate Here
                  </button>
                )}
                {onToggleFavourite && (
                  <button
                    type="button"
                    onClick={() => onToggleFavourite(selectedLocation.id)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      favouriteIds.includes(selectedLocation.id)
                        ? 'border-[#0F766E]/40 bg-emerald-50 text-[#0F766E]'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Bookmark
                      className={`h-3.5 w-3.5 ${
                        favouriteIds.includes(selectedLocation.id) ? 'fill-current' : ''
                      }`}
                    />
                    {favouriteIds.includes(selectedLocation.id) ? 'Saved' : 'Save'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleShareLocation(selectedLocation)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {sharedLocId === selectedLocation.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#0F766E]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Share2 className="h-3.5 w-3.5" />
                      Share
                    </>
                  )}
                </button>
              </div>

              {/* Authentic Building Photographs or "AIT photograph required" Placeholder */}
              <div className="mt-4 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    Authentic Building Photographs ({selectedVerifiedPhotos.length})
                  </span>
                  <button
                    type="button"
                    onClick={onOpenAdminImageLibrary}
                    className="font-medium text-[#0B1E3B] hover:underline"
                  >
                    Open Image Verification Library
                  </button>
                </div>

                {selectedVerifiedPhotos.length > 0 ? (
                  <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {selectedVerifiedPhotos.map((photo) => (
                      <div
                        key={photo.id}
                        className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                      >
                        <img
                          src={photo.imageDataUrl}
                          alt={photo.label}
                          className="aspect-[16/10] w-full object-cover"
                        />
                        <div className="p-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              VERIFIED
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {photo.isExteriorLandmark ? 'Exterior CV Ref' : 'Reference Photo'}
                            </span>
                          </div>
                          <div className="mt-1 font-medium text-slate-900">{photo.label}</div>
                          {photo.sourceUrl && (
                            <a
                              href={photo.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1 inline-flex items-center gap-1 truncate text-[11px] text-[#0B1E3B] hover:underline"
                            >
                              Source URL <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2.5 flex flex-col items-start justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 sm:flex-row sm:items-center">
                    <div className="flex items-center gap-3">
                      <ImageOff className="h-5 w-5 shrink-0 text-slate-400" />
                      <div>
                        <div className="text-xs font-semibold text-slate-800">
                          AIT photograph required
                        </div>
                        <div className="text-[11px] text-slate-500">
                          No verified official AIT Chikkamagaluru photograph is assigned to{' '}
                          {selectedLocation.name} yet.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenAdminImageLibrary}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162f59] whitespace-nowrap shrink-0"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      Upload AIT Photo
                    </button>
                  </div>
                )}
              </div>

              {(selectedLocation.departments.length > 0 ||
                selectedLocation.facilities.length > 0 ||
                selectedLocation.searchableRooms.length > 0) && (
                <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 text-xs sm:grid-cols-3">
                  {selectedLocation.departments.length > 0 && (
                    <div>
                      <div className="font-semibold text-slate-800">Departments</div>
                      <ul className="mt-1 space-y-0.5 text-slate-600">
                        {selectedLocation.departments.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {selectedLocation.facilities.length > 0 && (
                    <div>
                      <div className="font-semibold text-slate-800">Facilities</div>
                      <ul className="mt-1 space-y-0.5 text-slate-600">
                        {selectedLocation.facilities.map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {selectedLocation.searchableRooms.length > 0 && (
                    <div>
                      <div className="font-semibold text-slate-800">Rooms &amp; Labs</div>
                      <ul className="mt-1 space-y-0.5 text-slate-600">
                        {selectedLocation.searchableRooms.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Full-Screen Route Video Modal (Silent by Default · Optional Voice) */}
      {movieModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/88 p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Interactive Route Video"
          onClick={() => setMovieModalOpen(false)}
        >
          <div
            className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border-2 border-amber-400/70 bg-slate-950 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-slate-950 px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-white">
                <Clapperboard className="h-4 w-4 shrink-0 text-amber-400" />
                <span className="truncate">
                  {startLoc && destLoc
                    ? `${startLoc.name} → ${destLoc.name}`
                    : ENTRANCE_TO_TWO_WHEELER_SCENE.title}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMovieModalOpen(false)}
                aria-label="Close route video"
                className="rounded-lg bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 p-2 sm:p-3">
              <Entrance3DPathwayView
                initialMode={voiceModalMode ?? streetMode}
                initialProgress={voiceModalMode && voiceModalMode !== streetMode ? 0 : resolvedStreetStart.startProgress}
                startLabel={voiceModalMode && voiceModalMode !== streetMode ? null : resolvedStreetStart.startLabel}
                showIntroPoster={false}
                autoStartVoice={false}
                onSwitchToVoiceOnly={(m) => {
                  setMovieModalOpen(false);
                  setVoiceModalMode(m);
                  setVoiceModalOpen(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Voice-Only English Female Guide Modal */}
      {voiceModalOpen && (
        <VoiceOnlyGuideModal
          initialMode={voiceModalMode ?? streetMode}
          onClose={() => setVoiceModalOpen(false)}
          onOpenVideo={(m) => {
            setVoiceModalMode(m);
            setVoiceModalOpen(false);
            setMovieModalOpen(true);
          }}
        />
      )}
    </div>
  );
};
