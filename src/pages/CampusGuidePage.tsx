import React, { useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Building2,
  Check,
  ChevronDown,
  History,
  Navigation,
  Play,
  ScanLine,
  Settings,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import adminPhoto from '../assets/images/ait_hero_admin_clean_1798620828843.jpg';
import bgs1Photo from '../assets/images/ait_hero_bgs1_clean_1798620830368.jpg';
import canteenPhoto from '../assets/images/ait_hero_canteen_clean_1798620831755.jpg';
import archPhoto from '../assets/images/ait_hero_arch_clean_1798620829993.jpg';
import type { CampusLocation, LandmarkImageRecord } from '../shared/types.ts';
import { shareCampusLocation } from '../utils/visitorPreferences.ts';

interface CampusGuidePageProps {
  locations: CampusLocation[];
  landmarks: LandmarkImageRecord[];
  favouriteIds: number[];
  onToggleFavourite: (locationId: number) => void;
  onNavigateToLocation: (locationId: number) => void;
  onOpenWalkthrough: (locationId: number) => void;
  onOpenIdentify: () => void;
  onOpenHistory: () => void;
  onOpenAdmin: () => void;
}

const VISITOR_ROLES: Array<{ id: string; label: string; tip: string; slugs: string[] }> = [
  {
    id: 'admission',
    label: 'Admission Applicants',
    tip: 'Start at the Main Entrance and walk along Central Campus Road to the Administrative Block for admissions enquiry.',
    slugs: ['administrative-block', 'ait-main-entrance', 'staff-four-wheeler-parking'],
  },
  {
    id: 'parents',
    label: 'Parents & Guests',
    tip: 'Two-wheeler and four-wheeler parking are located just inside the Main Entrance before heading to the Admin Block or Canteen.',
    slugs: ['ait-main-entrance', 'two-wheeler-parking', 'administrative-block', 'canteen'],
  },
  {
    id: 'students',
    label: 'New Students',
    tip: 'Save your regular academic blocks and Central Library to Favourites for one-tap access from the Explore screen.',
    slugs: ['d-block', 'e-block', 'bgs-block-1', 'bgs-block-2', 'central-library'],
  },
  {
    id: 'exam',
    label: 'Exam & Placement',
    tip: 'Check your block code (D Block, E Block, BGS Block I/II, or HRD) and start navigation early using the exterior walkway map.',
    slugs: ['d-block', 'e-block', 'bgs-block-1', 'bgs-block-2', 'amphitheater'],
  },
];

const GUIDE_CATEGORIES = [
  'All',
  'Administrative',
  'Academic',
  'Library',
  'Dining',
  'Parking',
  'Hostel',
  'Entrance',
  'Facility',
];

const CATEGORY_DISPLAY: Record<string, string> = {
  All: 'All',
  Administrative: 'Administration',
  Academic: 'Academic Blocks',
  Library: 'Student Facilities',
  Dining: 'Food & Refreshments',
  Parking: 'Parking',
  Hostel: 'Hostels',
  Entrance: 'Entrances',
  Facility: 'Other',
};

const FAQ_ITEMS: Array<{ q: string; a: string }> = [
  {
    q: 'Where should visitors park when arriving at AIT?',
    a: 'Student two-wheelers park at the Two-Wheeler Parking area immediately to the right after the Main Entrance Gate. Staff and visitor four-wheelers use the dedicated four-wheeler parking near Junction 1.',
  },
  {
    q: 'Does this app guide inside classrooms and corridors?',
    a: 'No. AIT Smart Campus Navigator currently supports exterior outdoor campus navigation only. Indoor floor and room navigation is not implemented yet.',
  },
  {
    q: 'What if I do not know which road or building I am standing near?',
    a: 'Open the Identify tab to upload a photo, take a live picture of a nearby building or signboard, or tap your spot manually on the campus blueprint.',
  },
  {
    q: 'Can I use the campus map with weak internet?',
    a: 'Yes. Once loaded, the campus blueprint, building list, and A* walking routes are cached locally on your device. Photo matching requires an active internet connection.',
  },
  {
    q: 'Why does the 3D walkthrough look simplified?',
    a: 'The 3D walkthrough is an approximate exterior campus prototype built to help visitors recognize turns and junctions before walking.',
  },
];

const BUILTIN_PHOTOS: Record<string, string> = {
  'ait-main-entrance': '/assets/ait-official/keyframes/main_entrance_gate_clean.jpg',
  'back-gate': archPhoto,
  'administrative-block': adminPhoto,
  'bgs-block-1': bgs1Photo,
  canteen: canteenPhoto,
  'd-block': '/assets/ait-official/d-block/d_block_main_facade.jpg',
};

export const CampusGuidePage: React.FC<CampusGuidePageProps> = ({
  locations,
  landmarks,
  favouriteIds,
  onToggleFavourite,
  onNavigateToLocation,
  onOpenWalkthrough,
  onOpenIdentify,
  onOpenHistory,
  onOpenAdmin,
}) => {
  const tourVideoRef = useRef<HTMLVideoElement | null>(null);
  const [selectedRole, setSelectedRole] = useState(VISITOR_ROLES[0].id);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [tourMuted, setTourMuted] = useState(false);
  const [tourStarted, setTourStarted] = useState(false);
  const [shareFeedbackId, setShareFeedbackId] = useState<number | null>(null);

  const activeRole = VISITOR_ROLES.find((r) => r.id === selectedRole) ?? VISITOR_ROLES[0];

  const verifiedPhotoMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const lm of landmarks) {
      if (
        lm.verificationStatus === 'VERIFIED' &&
        lm.sourceType !== 'video_keyframe' &&
        lm.imageDataUrl &&
        !map.has(lm.locationId)
      ) {
        map.set(lm.locationId, lm.imageDataUrl);
      }
    }
    return map;
  }, [landmarks]);

  const guideDestinations = useMemo(() => {
    return locations.filter((l) => {
      if (!l.walkable || l.nodeType === 'junction') return false;
      if (categoryFilter === 'All') return true;
      return l.category === categoryFilter;
    });
  }, [locations, categoryFilter]);

  const roleStops = useMemo(() => {
    return activeRole.slugs
      .map((slug) => locations.find((l) => l.slug === slug))
      .filter((l): l is CampusLocation => Boolean(l));
  }, [activeRole.slugs, locations]);

  const getLocationPhoto = (loc: CampusLocation): string | null => {
    return verifiedPhotoMap.get(loc.id) ?? BUILTIN_PHOTOS[loc.slug] ?? null;
  };

  const handleStartTourVideo = () => {
    setTourStarted(true);
    const vid = tourVideoRef.current;
    if (!vid) return;
    vid.muted = tourMuted;
    void vid.play().catch(() => {});
  };

  const handleShare = async (loc: CampusLocation) => {
    const res = await shareCampusLocation(loc);
    if (res === 'shared' || res === 'copied') {
      setShareFeedbackId(loc.id);
      window.setTimeout(() => setShareFeedbackId((curr) => (curr === loc.id ? null : curr)), 2200);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      {/* Header */}
      <section className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-[#0F766E]">First-Time Visitor Guide</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[#0B1E3B]">
            AIT Campus Guide
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Helpful directions, key buildings, campus tour video, and answers for new students,
            parents, admission applicants, and guests visiting AIT Chikkamagaluru.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <History className="h-3.5 w-3.5" />
            History
          </button>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5" />
            Admin Studio
          </button>
        </div>
      </section>

      {/* Visitor Role Helper */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-[#0B1E3B]">Visiting as</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {VISITOR_ROLES.map((role) => (
            <button
              key={role.id}
              type="button"
              onClick={() => setSelectedRole(role.id)}
              className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                selectedRole === role.id
                  ? 'bg-[#1A73E8] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {role.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">{activeRole.tip}</p>

        {roleStops.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {roleStops.map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() => onNavigateToLocation(loc.id)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-[#0B1E3B] hover:bg-sky-100"
              >
                <Navigation className="h-3.5 w-3.5 text-[#1A73E8]" />
                {loc.name}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Voiced Campus Tour Video (Plays ONLY when user taps play) */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="relative aspect-video bg-slate-950 lg:col-span-7">
            <video
              ref={tourVideoRef}
              src="/assets/campus-movies/ait_college_brief.mp4"
              poster="/assets/campus-movies/ait_home_hero_poster.jpg"
              playsInline
              controls={tourStarted}
              muted={tourMuted}
              preload="metadata"
              onPlay={() => setTourStarted(true)}
              className="h-full w-full object-contain"
            />
            {!tourStarted && (
              <button
                type="button"
                onClick={handleStartTourVideo}
                aria-label="Play AIT campus tour video with voice"
                className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/35 text-white transition hover:bg-slate-950/45"
              >
                <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-white text-[#0B1E3B] shadow-lg">
                  <Play className="ml-0.5 h-6 w-6 fill-current" />
                </span>
                <span className="mt-2.5 text-xs font-semibold">Watch Campus Tour (With Voice)</span>
              </button>
            )}
          </div>
          <div className="flex flex-col justify-center p-5 lg:col-span-5">
            <p className="text-xs font-semibold text-[#1A73E8]">Short Campus Overview</p>
            <h2 className="mt-1 text-lg font-bold text-[#0B1E3B]">
              AIT Chikkamagaluru Introduction Video
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              A quick spoken introduction highlighting the main entrance, academic blocks, canteen,
              and campus roads. Tap play whenever you want audio narration.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setTourMuted((m) => !m)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {tourMuted ? (
                  <>
                    <VolumeX className="h-4 w-4 text-slate-400" />
                    Sound Off
                  </>
                ) : (
                  <>
                    <Volume2 className="h-4 w-4 text-[#0F766E]" />
                    Sound On
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenIdentify}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#0F766E]/30 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-[#0F766E] hover:bg-emerald-100"
              >
                <ScanLine className="h-4 w-4" />
                Find My Location
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Categorized Campus Destinations */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-bold text-[#0B1E3B]">Campus Locations Directory</h2>
          <div className="flex flex-wrap gap-1.5">
            {GUIDE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  categoryFilter === cat
                    ? 'bg-[#0B1E3B] text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {CATEGORY_DISPLAY[cat] ?? cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {guideDestinations.map((loc) => {
            const photo = getLocationPhoto(loc);
            const saved = favouriteIds.includes(loc.id);
            return (
              <article
                key={loc.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow"
              >
                <div className="relative h-36 w-full bg-slate-100">
                  {photo ? (
                    <img
                      src={photo}
                      alt={loc.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-sky-50 text-slate-400">
                      <Building2 className="h-7 w-7" />
                      <span className="mt-1 text-[11px] font-medium">
                        {CATEGORY_DISPLAY[loc.category] ?? loc.category}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <p className="text-[11px] font-medium text-[#0F766E]">
                    {CATEGORY_DISPLAY[loc.category] ?? loc.category}
                  </p>
                  <h3 className="mt-0.5 text-base font-bold text-[#0B1E3B]">{loc.name}</h3>
                  <p className="mt-1 line-clamp-2 flex-1 text-xs leading-relaxed text-slate-600">
                    {loc.description}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigateToLocation(loc.id)}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1A73E8] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1557B0]"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      Navigate
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenWalkthrough(loc.id)}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      title="Preview walkthrough"
                    >
                      3D
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavourite(loc.id)}
                      aria-label={saved ? `Remove ${loc.name} from saved` : `Save ${loc.name}`}
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition ${
                        saved
                          ? 'border-[#0F766E]/40 bg-emerald-50 text-[#0F766E]'
                          : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      <Bookmark className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShare(loc)}
                      aria-label={`Share ${loc.name}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                    >
                      {shareFeedbackId === loc.id ? (
                        <Check className="h-4 w-4 text-[#0F766E]" />
                      ) : (
                        <Share2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Visitor FAQ Accordion */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-[#0B1E3B]">Frequently Asked Questions</h2>
        <div className="mt-3 divide-y divide-slate-100">
          {FAQ_ITEMS.map((item, idx) => {
            const open = openFaqIndex === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaqIndex(open ? null : idx)}
                  className="flex min-h-[48px] w-full items-center justify-between gap-3 py-3 text-left text-sm font-semibold text-[#0B1E3B]"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                      open ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {open && (
                  <p className="pb-3.5 text-sm leading-relaxed text-slate-600">{item.a}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
