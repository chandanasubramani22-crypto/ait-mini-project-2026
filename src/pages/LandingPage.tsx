import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Check,
  Clock,
  Compass,
  Info,
  Map as MapIcon,
  MapPin,
  Navigation,
  ScanLine,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { CampusSvgMap } from '../components/CampusSvgMap.tsx';
import type { CampusLocation, LandmarkImageRecord, PathwayEdge } from '../shared/types.ts';
import { shareCampusLocation } from '../utils/visitorPreferences.ts';

interface LandingPageProps {
  locations: CampusLocation[];
  pathways: PathwayEdge[];
  landmarks: LandmarkImageRecord[];
  verifiedLandmarkCount: number;
  startLocationId: number | null;
  favouriteIds: number[];
  recentIds: number[];
  onToggleFavourite: (locationId: number) => void;
  onStartNavigation: () => void;
  onOpenIdentify: () => void;
  onOpenGuide: () => void;
  onExploreMap: (destId?: number, preferredMode?: '2d' | '3d' | 'street') => void;
  onOpenAdmin: () => void;
}

const QUICK_DEST_MATCHERS: Array<{
  label: string;
  subtitle: string;
  slugs: string[];
  accent: string;
}> = [
  {
    label: 'Admin Block',
    subtitle: 'Principal Office & Administration',
    slugs: ['administrative-block', 'admin-block'],
    accent: 'text-[#1A73E8] bg-sky-50',
  },
  {
    label: 'Admission Enquiry',
    subtitle: 'Main Office & Admissions Desk',
    slugs: ['administrative-block', 'admission-enquiry', 'ait-main-entrance'],
    accent: 'text-[#0F766E] bg-emerald-50',
  },
  {
    label: 'Central Library',
    subtitle: 'Books, Reading Hall & Digital Lab',
    slugs: ['central-library', 'library'],
    accent: 'text-[#1A73E8] bg-sky-50',
  },
  {
    label: 'Canteen',
    subtitle: 'Food Court & Refreshments',
    slugs: ['canteen'],
    accent: 'text-[#0F766E] bg-emerald-50',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  locations,
  pathways,
  startLocationId,
  favouriteIds,
  recentIds,
  onToggleFavourite,
  onStartNavigation,
  onOpenIdentify,
  onOpenGuide,
  onExploreMap,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocId, setSelectedLocId] = useState<number | null>(null);
  const [shareFeedbackId, setShareFeedbackId] = useState<number | null>(null);

  const searchableLocations = useMemo(
    () => locations.filter((l) => l.walkable && l.nodeType !== 'junction'),
    [locations],
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return searchableLocations
      .filter(
        (loc) =>
          loc.name.toLowerCase().includes(q) ||
          loc.altName.toLowerCase().includes(q) ||
          loc.buildingCode.toLowerCase().includes(q) ||
          loc.category.toLowerCase().includes(q) ||
          loc.departments.some((d) => d.toLowerCase().includes(q)) ||
          loc.facilities.some((f) => f.toLowerCase().includes(q)) ||
          loc.searchableRooms.some((r) => r.toLowerCase().includes(q)),
      )
      .slice(0, 8);
  }, [searchableLocations, searchQuery]);

  const startLoc = useMemo(
    () => locations.find((l) => l.id === startLocationId) ?? null,
    [locations, startLocationId],
  );

  const selectedLoc = useMemo(
    () => locations.find((l) => l.id === selectedLocId) ?? null,
    [locations, selectedLocId],
  );

  const quickDestinations = useMemo(() => {
    return QUICK_DEST_MATCHERS.map((item) => {
      const matched =
        locations.find((l) => item.slugs.includes(l.slug)) ??
        locations.find((l) =>
          l.name.toLowerCase().includes(item.label.toLowerCase().split(' ')[0]),
        ) ??
        null;
      return { ...item, location: matched };
    });
  }, [locations]);

  const favouriteLocations = useMemo(
    () =>
      favouriteIds
        .map((id) => locations.find((l) => l.id === id))
        .filter((l): l is CampusLocation => Boolean(l)),
    [favouriteIds, locations],
  );

  const recentLocations = useMemo(
    () =>
      recentIds
        .map((id) => locations.find((l) => l.id === id))
        .filter((l): l is CampusLocation => Boolean(l))
        .slice(0, 4),
    [recentIds, locations],
  );

  const handleShare = async (loc: CampusLocation) => {
    const status = await shareCampusLocation(loc);
    if (status === 'shared' || status === 'copied') {
      setShareFeedbackId(loc.id);
      window.setTimeout(() => setShareFeedbackId((curr) => (curr === loc.id ? null : curr)), 2200);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      {/* Compact Welcome Header & Clean Campus Hero Banner */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="flex flex-col justify-center p-5 sm:p-7 lg:col-span-7">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0B1E3B] text-xs font-extrabold tracking-tight text-white">
                AIT
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0F766E]">
                  Adichunchanagiri Institute of Technology
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  Chikkamagaluru · Exterior Campus Wayfinding
                </p>
              </div>
            </div>

            <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#0B1E3B] sm:text-3xl">
              Welcome to AIT
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-slate-600">
              Find buildings, check your location on campus, and follow clear outdoor walking
              directions without asking around.
            </p>

            {/* Smart Destination Search */}
            <div className="relative mt-5">
              <div className="flex items-center rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 transition focus-within:border-[#1A73E8] focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-100">
                <Search className="h-4.5 w-4.5 shrink-0 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Admin Block, D Block, Library, Canteen, Parking..."
                  aria-label="Search for a building or facility"
                  className="ml-2.5 w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="ml-1 rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {searchQuery.trim() && (
                <div className="absolute right-0 left-0 z-30 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                  {searchResults.length > 0 ? (
                    searchResults.map((loc) => (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() => {
                          setSelectedLocId(loc.id);
                          setSearchQuery('');
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-slate-900">
                            {loc.name}
                          </div>
                          <div className="truncate text-xs text-slate-500">
                            {loc.category}
                            {loc.altName ? ` · ${loc.altName}` : ''}
                          </div>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                      </button>
                    ))
                  ) : (
                    <div className="px-3 py-4 text-center text-xs text-slate-500">
                      No matching AIT building found for &ldquo;{searchQuery}&rdquo;.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Current Location Status Bar */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <Compass
                  className={`h-4 w-4 shrink-0 ${
                    startLoc ? 'text-[#0F766E]' : 'text-slate-400'
                  }`}
                />
                <span className="truncate text-slate-700">
                  {startLoc ? (
                    <>
                      Current start:{' '}
                      <strong className="font-semibold text-[#0B1E3B]">{startLoc.name}</strong>
                    </>
                  ) : (
                    'Current location not confirmed yet'
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenIdentify}
                className="font-semibold text-[#1A73E8] hover:underline whitespace-nowrap shrink-0"
              >
                {startLoc ? 'Change' : 'Identify now'}
              </button>
            </div>

            {/* Primary Actions */}
            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => onExploreMap(undefined, '2d')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B1E3B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#16315e]"
              >
                <MapIcon className="h-4 w-4" />
                Explore Campus
              </button>
              <button
                type="button"
                onClick={onStartNavigation}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1A73E8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1557B0]"
              >
                <Navigation className="h-4 w-4" />
                Navigate
              </button>
              <button
                type="button"
                onClick={onOpenIdentify}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#0F766E]/30 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-[#0F766E] transition hover:bg-emerald-100"
              >
                <ScanLine className="h-4 w-4" />
                Identify Location
              </button>
            </div>
          </div>

          {/* Silent, character-free golden-hour campus hero clip */}
          <div className="relative min-h-[200px] bg-slate-100 lg:col-span-5 lg:min-h-full">
            <video
              src="/assets/campus-movies/ait_home_hero_clean.mp4"
              poster="/assets/campus-movies/ait_home_hero_poster.jpg"
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              aria-label="Silent exterior preview of AIT Chikkamagaluru campus"
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/70 via-slate-950/20 to-transparent p-4">
              <p className="text-xs font-medium text-white/95">
                AIT Chikkamagaluru · Exterior Campus View
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Selected Building Preview Card (does NOT assume user is standing there!) */}
      {selectedLoc && (
        <section className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-[#1A73E8]">
                Selected Destination · {selectedLoc.category}
              </p>
              <h2 className="mt-0.5 text-lg font-bold text-[#0B1E3B]">{selectedLoc.name}</h2>
              <p className="mt-1 text-sm text-slate-600">{selectedLoc.description}</p>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                <Info className="h-3.5 w-3.5 shrink-0" />
                Selecting a building sets your target destination only — it does not assume you are
                standing here.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close selected building"
              onClick={() => setSelectedLocId(null)}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onExploreMap(selectedLoc.id, '2d')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1A73E8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1557B0]"
            >
              <Navigation className="h-4 w-4" />
              Navigate Here
            </button>
            <button
              type="button"
              onClick={() => onToggleFavourite(selectedLoc.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                favouriteIds.includes(selectedLoc.id)
                  ? 'border-[#0F766E]/40 bg-emerald-50 text-[#0F766E]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Bookmark
                className={`h-4 w-4 ${
                  favouriteIds.includes(selectedLoc.id) ? 'fill-current' : ''
                }`}
              />
              {favouriteIds.includes(selectedLoc.id) ? 'Saved' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => handleShare(selectedLoc)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {shareFeedbackId === selectedLoc.id ? (
                <>
                  <Check className="h-4 w-4 text-[#0F766E]" />
                  Link copied
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" />
                  Share
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Frequently Visited Destinations */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-[#0B1E3B]">Frequently Visited</h2>
          <button
            type="button"
            onClick={onOpenGuide}
            className="text-xs font-semibold text-[#1A73E8] hover:underline"
          >
            View Campus Guide
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {quickDestinations.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                if (item.location) {
                  setSelectedLocId(item.location.id);
                } else {
                  onOpenGuide();
                }
              }}
              className="flex min-h-[88px] flex-col items-start justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-sky-300 hover:shadow"
            >
              <span
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${item.accent}`}
              >
                <MapPin className="h-4 w-4" />
              </span>
              <div className="mt-3">
                <div className="text-sm font-semibold text-[#0B1E3B]">{item.label}</div>
                <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
                  {item.subtitle}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Saved Favourites & Recent Destinations (only shown when populated) */}
      {(favouriteLocations.length > 0 || recentLocations.length > 0) && (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {favouriteLocations.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1E3B]">
                <Bookmark className="h-4 w-4 text-[#0F766E]" />
                Saved Favourites
              </div>
              <div className="mt-3 divide-y divide-slate-100">
                {favouriteLocations.slice(0, 4).map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => onExploreMap(loc.id, '2d')}
                    className="flex w-full items-center justify-between gap-2 py-2.5 text-left text-sm hover:text-[#1A73E8]"
                  >
                    <span className="truncate font-medium text-slate-800">{loc.name}</span>
                    <span className="shrink-0 text-xs text-slate-400">{loc.category}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {recentLocations.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1E3B]">
                <Clock className="h-4 w-4 text-[#1A73E8]" />
                Recent Destinations
              </div>
              <div className="mt-3 divide-y divide-slate-100">
                {recentLocations.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => onExploreMap(loc.id, '2d')}
                    className="flex w-full items-center justify-between gap-2 py-2.5 text-left text-sm hover:text-[#1A73E8]"
                  >
                    <span className="truncate font-medium text-slate-800">{loc.name}</span>
                    <span className="shrink-0 text-xs text-slate-400">{loc.category}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Interactive Campus Map Preview */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="text-base font-bold text-[#0B1E3B]">Interactive Campus Map Preview</h2>
            <p className="text-xs text-slate-500">
              Tap any building to preview details and plan an outdoor route.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onExploreMap(selectedLoc?.id, '2d')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#0B1E3B] hover:bg-slate-200"
          >
            Open Full Map
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="h-[340px] w-full sm:h-[420px]">
          <CampusSvgMap
            locations={locations}
            pathways={pathways}
            activeRoute={null}
            startLocationId={startLocationId}
            destinationLocationId={selectedLoc?.id ?? null}
            selectedLocationId={selectedLoc?.id ?? null}
            hideLegend
            onSelectLocation={(loc) => {
              if (loc.nodeType !== 'junction') {
                setSelectedLocId(loc.id);
              }
            }}
          />
        </div>
      </section>

      {/* Honest Scope Disclosure */}
      <p className="text-center text-xs text-slate-500">
        Outdoor exterior navigation only — indoor floor and room navigation is not implemented yet.
        Live GPS walking directions work best on a smartphone.
      </p>
    </div>
  );
};
