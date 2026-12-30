import React, { useRef, useState } from 'react';
import adminCleanImg from '../assets/images/ait_hero_admin_clean_1798620828843.jpg';
import bgs1CleanImg from '../assets/images/ait_hero_bgs1_clean_1798620830368.jpg';
import canteenCleanImg from '../assets/images/ait_hero_canteen_clean_1798620831755.jpg';
import {
  ArrowRight,
  Building2,
  ChevronDown,
  ExternalLink,
  GraduationCap,
  MapPin,
  Navigation,
  Play,
  Search,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CampusLocation, LandmarkImageRecord, PathwayEdge } from '../shared/types.ts';
import { CampusSvgMap } from '../components/CampusSvgMap.tsx';

interface LandingPageProps {
  locations: CampusLocation[];
  pathways: PathwayEdge[];
  landmarks: LandmarkImageRecord[];
  verifiedLandmarkCount: number;
  onStartNavigation: () => void;
  onExploreMap: (
    preselectDestinationId?: number,
    preferredMode?: '2d' | '3d' | 'google' | 'street',
  ) => void;
  onOpenAdmin: () => void;
}

const HERO_VIDEO_SRC = '/assets/campus-movies/ait_home_hero_clean.mp4';
const HERO_POSTER_SRC = '/assets/campus-movies/ait_home_hero_poster.jpg';

const HERO_CHAPTERS = [
  {
    start: 0,
    end: 4.4,
    label: 'Gate',
    zone: 'Main Entrance Gate',
    subtitle: 'Adichunchanagiri Institute of Technology · Jyothinagar Arch',
    accent: 'from-amber-400 via-orange-400 to-rose-500',
  },
  {
    start: 4.4,
    end: 8.8,
    label: 'Admin',
    zone: 'Administrative Block',
    subtitle: 'Principal Office · Admissions · Central Forecourt',
    accent: 'from-rose-400 via-amber-400 to-yellow-300',
  },
  {
    start: 8.8,
    end: 13.2,
    label: 'BGS I',
    zone: 'BGS Block I',
    subtitle: 'Modern Glass Wing · AIML · Data Science · HRD',
    accent: 'from-cyan-300 via-sky-400 to-indigo-400',
  },
  {
    start: 13.2,
    end: 17.6,
    label: 'Canteen',
    zone: 'AIT Canteen',
    subtitle: 'Student Dining Pavilion · Shaded Walkway',
    accent: 'from-emerald-300 via-teal-400 to-cyan-400',
  },
  {
    start: 17.6,
    end: 22.0,
    label: 'HRD',
    zone: 'Department of HRD',
    subtitle: 'Rain Tree Avenue · Campus Shuttle Point',
    accent: 'from-amber-300 via-yellow-400 to-emerald-400',
  },
  {
    start: 22.0,
    end: 27.2,
    label: 'Arch',
    zone: 'Jai Sri Gurudev Arch',
    subtitle: 'Inner Heritage Boulevard · Tree-Lined Avenue',
    accent: 'from-orange-400 via-rose-500 to-fuchsia-400',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  locations,
  pathways,
  landmarks,
  verifiedLandmarkCount,
  onStartNavigation,
  onExploreMap,
  onOpenAdmin,
}) => {
  const [chapterIndex, setChapterIndex] = useState(0);
  const [chapterProgress, setChapterProgress] = useState(0);
  const [query, setQuery] = useState('');
  const [tourPlaying, setTourPlaying] = useState(false);
  const [tourMuted, setTourMuted] = useState(false);
  const heroVideoRef = useRef<HTMLVideoElement | null>(null);
  const briefRef = useRef<HTMLElement | null>(null);
  const tourVideoRef = useRef<HTMLVideoElement | null>(null);

  const activeChapter = HERO_CHAPTERS[chapterIndex] ?? HERO_CHAPTERS[0];

  const handleHeroTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const t = e.currentTarget.currentTime;
    const idx = HERO_CHAPTERS.findIndex((c) => t >= c.start && t < c.end);
    const resolvedIdx = idx === -1 ? HERO_CHAPTERS.length - 1 : idx;
    const ch = HERO_CHAPTERS[resolvedIdx];
    const pct = Math.max(0, Math.min(1, (t - ch.start) / (ch.end - ch.start)));
    if (resolvedIdx !== chapterIndex) setChapterIndex(resolvedIdx);
    setChapterProgress(pct);
  };

  const jumpToChapter = (idx: number) => {
    const ch = HERO_CHAPTERS[idx];
    if (!ch) return;
    setChapterIndex(idx);
    setChapterProgress(0);
    const vid = heroVideoRef.current;
    if (vid) {
      vid.currentTime = ch.start + 0.05;
      void vid.play().catch(() => {});
    }
  };

  const searchable = locations.filter((l) => l.nodeType !== 'junction');
  const matches = query.trim()
    ? searchable
        .filter((l) => {
          const q = query.toLowerCase();
          return (
            l.name.toLowerCase().includes(q) ||
            l.altName.toLowerCase().includes(q) ||
            l.category.toLowerCase().includes(q) ||
            l.departments.some((d) => d.toLowerCase().includes(q)) ||
            l.searchableRooms.some((r) => r.toLowerCase().includes(q))
          );
        })
        .slice(0, 6)
    : [];

  const verifiedOfficialPhotos = landmarks.filter(
    (l) => l.verificationStatus === 'VERIFIED' && l.sourceType !== 'video_keyframe',
  );

  const findId = (slug: string) => locations.find((l) => l.slug === slug)?.id;

  const scrollToBrief = () => {
    briefRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePlayTourWithVoice = () => {
    const vid = tourVideoRef.current;
    if (!vid) return;
    vid.muted = false;
    setTourMuted(false);
    void vid.play().then(() => setTourPlaying(true)).catch(() => {});
  };

  return (
    <div className="bg-[#081226] text-white">
      {/* FULL-BLEED CINEMATIC GOLDEN-HOUR CAMPUS HERO (SILENT · ZERO CHARACTERS) */}
      <section className="relative flex min-h-[calc(100vh-4rem)] w-full flex-col justify-between overflow-hidden bg-[#081226]">
        {/* Looping Clean Character-Free Campus Tour Video Backdrop (from user upload, silent) */}
        <video
          ref={heroVideoRef}
          src={HERO_VIDEO_SRC}
          poster={HERO_POSTER_SRC}
          muted
          autoPlay
          loop
          playsInline
          preload="auto"
          onTimeUpdate={handleHeroTimeUpdate}
          aria-hidden="true"
          className="absolute inset-0 h-full w-full scale-[1.01] object-cover brightness-[0.95] contrast-[1.06] saturate-[1.18]"
        />

        {/* Subtle left-weighted cinematic readability vignette — keeps campus bright & clear */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(105deg,rgba(6,15,34,0.84)_0%,rgba(9,22,48,0.56)_44%,rgba(8,22,42,0.16)_78%,rgba(6,15,34,0.28)_100%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(6,15,34,0.82)_0%,transparent_28%,transparent_84%,rgba(6,15,34,0.42)_100%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_88%_14%,rgba(251,191,36,0.22),transparent_38%),radial-gradient(circle_at_12%_88%,rgba(244,63,94,0.20),transparent_42%)]"
        />
        {/* Crisp angled horizon accent stripe */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute right-0 bottom-0 left-0 h-1.5 bg-gradient-to-r ${activeChapter.accent}`}
        />

        {/* Top Scene Pill (Minimal & Clean) */}
        <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 pt-5 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 rounded-sm border-l-4 border-amber-400 bg-[#081226]/70 px-3.5 py-1.5 text-xs font-bold uppercase tracking-widest text-amber-200 shadow-lg backdrop-blur-md">
            <span>AIT Chikkamagaluru</span>
            <span className="text-white/40">·</span>
            <span className="text-white">{activeChapter.zone}</span>
          </div>

          <div className="hidden items-center gap-2 rounded-full border border-white/20 bg-[#081226]/55 px-3 py-1 text-[11px] font-semibold text-sky-100 backdrop-blur-md sm:inline-flex">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>Jyothinagar · Estd. 1980</span>
          </div>
        </div>

        {/* Center-Left One-App Title & Search Launcher */}
        <div className="relative z-10 mx-auto my-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h1
              className="text-4xl font-black uppercase italic leading-[0.96] tracking-tight text-white drop-shadow-[0_8px_28px_rgba(0,0,0,0.65)] sm:text-6xl lg:text-7xl"
              style={{ textWrap: 'balance' }}
            >
              Adichunchanagiri
              <span
                className={`mt-1.5 block bg-gradient-to-r ${activeChapter.accent} bg-clip-text text-transparent`}
              >
                AIT Campus
              </span>
            </h1>

            <p className="mt-4 max-w-xl text-sm font-medium leading-relaxed text-sky-50/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.55)] sm:text-base">
              Explore every academic block, hostel, library, canteen, and shaded walkway across
              Jyothinagar&apos;s premier engineering campus — all inside one unified app.
            </p>

            {/* Clean Single Search Bar */}
            <div className="relative mt-7 max-w-xl">
              <div className="flex items-center rounded-xl border-2 border-amber-300/70 bg-white/95 px-4 py-3 shadow-[0_14px_38px_rgba(0,0,0,0.45)] backdrop-blur-sm focus-within:border-cyan-300">
                <Search className="h-5 w-5 shrink-0 text-[#0B1E3B]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Where on campus? (Admin Block, D Block, Library, Canteen...)"
                  className="ml-3 w-full bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              {matches.length > 0 && (
                <div className="absolute right-0 left-0 z-30 mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
                  {matches.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => onExploreMap(loc.id)}
                      className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-amber-50"
                    >
                      <div>
                        <div className="text-sm font-bold text-[#0B1E3B]">{loc.name}</div>
                        <div className="text-xs text-slate-500">
                          {loc.category} · {loc.buildingCode || 'AIT Campus'}
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 text-orange-600" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Clean One-App Actions (ONLY 2 buttons — no clutter!) */}
            <div className="mt-7 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={onStartNavigation}
                className="inline-flex -skew-x-6 items-center gap-2.5 rounded-lg bg-gradient-to-r from-amber-400 via-orange-400 to-rose-500 px-7 py-3.5 text-sm font-black uppercase tracking-wider text-[#081226] shadow-[0_10px_28px_rgba(249,115,22,0.45)] transition-transform hover:scale-[1.03] active:scale-[0.99]"
              >
                <span className="inline-flex skew-x-6 items-center gap-2">
                  <Navigation className="h-4 w-4" />
                  Open Campus App
                </span>
              </button>

              <button
                type="button"
                onClick={scrollToBrief}
                className="inline-flex -skew-x-6 items-center gap-2 rounded-lg border-2 border-white/60 bg-[#081226]/60 px-6 py-3.5 text-sm font-bold uppercase tracking-wider text-white backdrop-blur-md transition hover:border-cyan-300 hover:bg-[#081226]/80"
              >
                <span className="inline-flex skew-x-6 items-center gap-2">
                  <Play className="h-4 w-4 fill-current text-amber-300" />
                  About AIT College
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Interactive Scene Chapter Scrubber & Scroll Cue */}
        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-6 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl flex-1">
              <div className="mb-2 text-xs font-semibold text-white/90 drop-shadow">
                <span className="text-amber-300">{activeChapter.zone}</span>
                <span className="mx-2 text-white/40">/</span>
                <span>{activeChapter.subtitle}</span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {HERO_CHAPTERS.map((ch, idx) => {
                  const isActive = idx === chapterIndex;
                  const isPast = idx < chapterIndex;
                  return (
                    <button
                      key={ch.label}
                      type="button"
                      onClick={() => jumpToChapter(idx)}
                      className="group flex flex-col gap-1 text-left focus:outline-none"
                    >
                      <span
                        className={`truncate text-[10px] font-bold uppercase tracking-wider transition-colors sm:text-[11px] ${
                          isActive
                            ? 'text-amber-300'
                            : 'text-white/60 group-hover:text-white'
                        }`}
                      >
                        {ch.label}
                      </span>
                      <span className="relative h-1 w-full overflow-hidden rounded-full bg-white/25">
                        <span
                          className={`absolute inset-y-0 left-0 rounded-full bg-gradient-to-r ${ch.accent} transition-all duration-200`}
                          style={{
                            width: isPast
                              ? '100%'
                              : isActive
                                ? `${Math.round(chapterProgress * 100)}%`
                                : '0%',
                          }}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={scrollToBrief}
              className="inline-flex shrink-0 items-center gap-1 self-start text-xs font-bold uppercase tracking-wider text-cyan-200 hover:text-white sm:self-end"
            >
              College Brief
              <ChevronDown className="h-4 w-4 animate-bounce" />
            </button>
          </div>
        </div>
      </section>

      {/* VIBRANT GOLDEN-HOUR CAMPUS DISTRICTS (Clean 3-Card Showcase) */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
              Explore Campus Zones
            </p>
            <h2 className="mt-1 text-2xl font-black uppercase italic tracking-tight text-white sm:text-3xl">
              Discover AIT Chikkamagaluru
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {[
            {
              title: 'Admin & Main Gate',
              detail: 'Principal Office, Admissions, Heritage Archway Boulevard',
              img: adminCleanImg,
              accent: 'border-amber-400',
              slug: 'administrative-block',
            },
            {
              title: 'BGS & Academic Wing',
              detail: 'BGS Block I (AIML · HRD), D-Block, A–E & Polytechnic',
              img: bgs1CleanImg,
              accent: 'border-cyan-400',
              slug: 'bgs-block-1',
            },
            {
              title: 'Canteen & Campus Life',
              detail: 'Central Library, Canteen, Boys Hostels & Amphitheatre',
              img: canteenCleanImg,
              accent: 'border-rose-400',
              slug: 'canteen',
            },
          ].map((zone) => (
            <button
              key={zone.title}
              type="button"
              onClick={() => onExploreMap(findId(zone.slug))}
              className={`group relative overflow-hidden rounded-2xl border-b-4 ${zone.accent} bg-slate-900 text-left shadow-xl transition-transform hover:-translate-y-1`}
            >
              <div className="aspect-[16/10] w-full overflow-hidden">
                <img
                  src={zone.img}
                  alt={zone.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-[#081226] via-[#081226]/35 to-transparent" />
              <div className="absolute right-5 bottom-4 left-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-extrabold uppercase italic tracking-wide text-white">
                    {zone.title}
                  </h2>
                  <ArrowRight className="h-5 w-5 shrink-0 text-amber-300 transition-transform group-hover:translate-x-1" />
                </div>
                <p className="mt-1 text-xs text-sky-100/90">{zone.detail}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* OFFICIAL COLLEGE BRIEF PAGE SECTION (Includes Upright Campus Tour Video WITH VOICE!) */}
      <section
        id="college-brief"
        ref={briefRef}
        className="border-t-4 border-amber-400 bg-slate-50 py-16 text-slate-900"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
            {/* College Overview Copy */}
            <div className="lg:col-span-5">
              <div className="inline-flex items-center gap-2 rounded-md bg-[#0B1E3B] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <GraduationCap className="h-3.5 w-3.5" />
                Official Campus Brief
              </div>
              <h2 className="mt-4 text-3xl font-black tracking-tight text-[#0B1E3B] sm:text-4xl">
                Adichunchanagiri Institute of Technology
              </h2>
              <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700">
                <MapPin className="h-4 w-4 shrink-0" />
                Jyothinagar, Chikkamagaluru, Karnataka · Estd. 1980
              </p>
              <p className="mt-4 text-sm leading-relaxed text-slate-700">
                Affiliated to Visvesvaraya Technological University (VTU) and run by Sri
                Adichunchanagiri Shikshana Trust, AIT Chikkamagaluru sits in the lush foothills of
                the Western Ghats. The campus blends modern engineering laboratories, shaded
                royal-palm avenues, residential hostels, and vibrant cultural spaces.
              </p>

              {/* Key College Stats */}
              <div className="mt-6 grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                  <div className="font-mono text-xl font-black text-[#0B1E3B] tabular-nums">
                    {locations.length}
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                    Campus Spots
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                  <div className="font-mono text-xl font-black text-teal-700 tabular-nums">
                    {pathways.length}
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                    Walkways
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                  <div className="font-mono text-xl font-black text-orange-600 tabular-nums">
                    {verifiedLandmarkCount}
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                    Landmarks
                  </div>
                </div>
              </div>

              {/* College Highlights */}
              <div className="mt-6 space-y-2.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0B1E3B]">
                  <Building2 className="h-4 w-4 text-teal-700" />
                  Academic Wings &amp; Student Life
                </div>
                <ul className="space-y-1.5 text-xs leading-relaxed text-slate-600">
                  <li>
                    <strong className="text-slate-900">Engineering Blocks:</strong> CSE, ISE, AI&amp;ML,
                    Data Science, ECE, EEE, Civil &amp; Mechanical across A–E &amp; BGS Blocks.
                  </li>
                  <li>
                    <strong className="text-slate-900">Management &amp; Diploma:</strong> BGS Block
                    II (PG), AIBM (B.Com, BBA, BCA), and Adichunchanagiri Polytechnic.
                  </li>
                  <li>
                    <strong className="text-slate-900">Facilities:</strong> Automated Central
                    Library, Boys Senior &amp; Junior Hostels, AIT Canteen, Health Centre, S.T.N
                    Amphitheatre, NCC &amp; Play Grounds.
                  </li>
                </ul>
                <a
                  href="https://aitckm.edu.in/"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#1A73E8] hover:underline"
                >
                  Visit official aitckm.edu.in
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            {/* Upright Campus Tour Video WITH Voice (Plays on user click — never autoplays sound!) */}
            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border-2 border-[#0B1E3B] bg-[#0B1E3B] shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-[#0B1E3B] via-[#134074] to-teal-700 px-4 py-3 text-white">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide">
                    <Volume2 className="h-4 w-4 text-amber-300" />
                    AIT Campus Tour Video (With Voice)
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const vid = tourVideoRef.current;
                      if (!vid) return;
                      const next = !vid.muted;
                      vid.muted = next;
                      setTourMuted(next);
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
                  >
                    {tourMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    {tourMuted ? 'Unmute' : 'Sound On'}
                  </button>
                </div>

                <div className="relative aspect-video w-full bg-slate-950">
                  <video
                    ref={tourVideoRef}
                    src="/assets/campus-movies/ait_college_brief.mp4"
                    poster="/assets/ait-official/administrative-block/administrative_block_front.jpg"
                    controls
                    playsInline
                    preload="metadata"
                    onPlay={() => setTourPlaying(true)}
                    onPause={() => setTourPlaying(false)}
                    onVolumeChange={(e) => setTourMuted(e.currentTarget.muted)}
                    className="h-full w-full object-contain"
                  />

                  {!tourPlaying && (
                    <button
                      type="button"
                      onClick={handlePlayTourWithVoice}
                      className="group absolute inset-0 flex flex-col items-center justify-center bg-[#081226]/45 text-white transition hover:bg-[#081226]/30"
                    >
                      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-rose-500 text-[#081226] shadow-2xl transition-transform group-hover:scale-110">
                        <Play className="ml-1 h-7 w-7 fill-current" />
                      </span>
                      <span className="mt-3 rounded-full bg-[#081226]/80 px-4 py-1 text-xs font-bold tracking-wide text-amber-200 backdrop-blur-sm">
                        Play Campus Tour With Voice
                      </span>
                    </button>
                  )}
                </div>

                <div className="px-4 py-3 text-xs text-sky-100">
                  Guided animated showcase of AIT Main Entrance Gate, Administrative Block, BGS
                  Block I, Canteen, Classrooms, and HRD Avenue.
                </div>
              </div>

              {/* Verified Official Photographs Grid */}
              {verifiedOfficialPhotos.length > 0 && (
                <div className="mt-6">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#0B1E3B]">
                      Official Campus Gallery
                    </h3>
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="text-xs font-semibold text-teal-700 hover:underline"
                    >
                      Manage Photos
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                    {verifiedOfficialPhotos.slice(0, 6).map((photo) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => onExploreMap(photo.locationId)}
                        className="group overflow-hidden rounded-lg border border-slate-200 bg-white text-left shadow-sm transition hover:border-teal-500"
                      >
                        <img
                          src={photo.imageDataUrl}
                          alt={photo.label}
                          className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Blueprint Map Preview */}
          <div className="mt-14">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-[#0B1E3B]">
                  Interactive AIT Campus Map
                </h3>
                <p className="text-xs text-slate-600">
                  Tap any building to jump directly into turn-by-turn directions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onExploreMap()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-bold text-white hover:bg-[#163666]"
              >
                Open Full App
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="h-[440px] w-full overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-lg">
              <CampusSvgMap
                locations={locations}
                pathways={pathways}
                activeRoute={null}
                startLocationId={null}
                destinationLocationId={null}
                selectedLocationId={null}
                showJunctions={false}
                onSelectLocation={(loc) => onExploreMap(loc.id)}
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
