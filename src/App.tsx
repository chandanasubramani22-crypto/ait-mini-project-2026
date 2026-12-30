import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  BookOpen,
  Compass,
  Navigation,
  ScanLine,
  Settings,
  WifiOff,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import type {
  AStarResult,
  CampusLocation,
  LandmarkImageRecord,
  NavigationHistoryRecord,
  PathwayEdge,
  UserProfile,
  VideoProcessingJob,
  VisualRouteSequence,
} from './shared/types.ts';
import { LandingPage } from './pages/LandingPage.tsx';
import { CampusMapPage } from './pages/CampusMapPage.tsx';
import { LocationDetectPage } from './pages/LocationDetectPage.tsx';
import { PedestrianNavPage } from './pages/PedestrianNavPage.tsx';
import { CampusGuidePage } from './pages/CampusGuidePage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import { mergeLocalGpsAnchors } from './utils/campusGps.ts';
import {
  loadCampusSnapshot,
  loadFavouriteLocationIds,
  loadRecentDestinationIds,
  pushRecentDestinationId,
  saveCampusSnapshot,
  toggleFavouriteLocationId,
} from './utils/visitorPreferences.ts';

type AppView = 'explore' | 'navigate' | 'identify' | 'guide' | 'live-nav' | 'history' | 'admin';

export default function App() {
  const [view, setView] = useState<AppView>('explore');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [usingCachedData, setUsingCachedData] = useState(false);

  const [locations, setLocations] = useState<CampusLocation[]>([]);
  const [pathways, setPathways] = useState<PathwayEdge[]>([]);
  const [landmarks, setLandmarks] = useState<LandmarkImageRecord[]>([]);
  const [visualRoutes, setVisualRoutes] = useState<VisualRouteSequence[]>([]);
  const [videoJobs, setVideoJobs] = useState<VideoProcessingJob[]>([]);
  const [history, setHistory] = useState<NavigationHistoryRecord[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [adminInitialTab, setAdminInitialTab] = useState<'video' | 'landmarks' | 'map' | 'tests'>('landmarks');
  const [mapViewMode, setMapViewMode] = useState<'2d' | '3d' | 'street'>('2d');
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [startLocationId, setStartLocationId] = useState<number | null>(null);
  const [destinationLocationId, setDestinationLocationId] = useState<number | null>(null);
  const [favouriteIds, setFavouriteIds] = useState<number[]>(() => loadFavouriteLocationIds());
  const [recentIds, setRecentIds] = useState<number[]>(() => loadRecentDestinationIds());

  const [activeNavSession, setActiveNavSession] = useState<{
    route: AStarResult;
    startId: number;
    destId: number;
    accessibleOnly: boolean;
  } | null>(null);

  const applyDestination = useCallback((id: number | null) => {
    setDestinationLocationId(id);
    if (id !== null) {
      setRecentIds(pushRecentDestinationId(id));
    }
  }, []);

  const handleToggleFavourite = useCallback((id: number) => {
    setFavouriteIds(toggleFavouriteLocationId(id));
  }, []);

  const loadCampusData = useCallback(async () => {
    try {
      setLoadError(null);
      const [campusRes, jobsRes, histRes] = await Promise.all([
        fetch('/api/campus'),
        fetch('/api/video/jobs'),
        authFetch('/api/history'),
      ]);

      if (!campusRes.ok) {
        throw new Error('Unable to load AIT campus database.');
      }

      const campusData = await campusRes.json();
      const mergedLocations = mergeLocalGpsAnchors(campusData.locations ?? []);
      setLocations(mergedLocations);
      setPathways(campusData.pathways ?? []);
      setLandmarks(campusData.landmarks ?? []);
      setVisualRoutes(campusData.visualRoutes ?? []);
      setUsingCachedData(false);

      saveCampusSnapshot({
        locations: mergedLocations,
        pathways: campusData.pathways ?? [],
        landmarks: campusData.landmarks ?? [],
        visualRoutes: campusData.visualRoutes ?? [],
      });

      if (jobsRes.ok) {
        const jobsData = await jobsRes.json();
        setVideoJobs(jobsData.jobs ?? []);
      }

      if (histRes.ok) {
        const histData = await histRes.json();
        setHistory(histData.history ?? []);
      }
    } catch (err) {
      const cached = loadCampusSnapshot();
      if (cached && cached.locations.length > 0) {
        setLocations(mergeLocalGpsAnchors(cached.locations));
        setPathways(cached.pathways);
        setLandmarks(cached.landmarks);
        setVisualRoutes(cached.visualRoutes);
        setUsingCachedData(true);
        setLoadError(null);
      } else {
        setLoadError(err instanceof Error ? err.message : 'Failed to connect to campus server.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCampusData();
  }, [loadCampusData]);

  // Honor shared ?dest=<slug> links when campus data loads
  useEffect(() => {
    if (locations.length === 0 || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const destSlug = params.get('dest');
    if (!destSlug) return;
    const match = locations.find((l) => l.slug === destSlug);
    if (match) {
      applyDestination(match.id);
      setView('navigate');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [locations, applyDestination]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUserProfile(null);
        return;
      }
      try {
        const res = await authFetch('/api/auth/me');
        if (res.ok) {
          const data = await res.json();
          setUserProfile(data.user ?? null);
        }
      } catch {
        // Ignore silent sync errors
      }
    });
    return () => unsub();
  }, []);

  const handleSignIn = async () => {
    setAuthNotice(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked') {
        setAuthNotice('Sign-in popup was blocked by your browser. Allow popups and try again.');
        return;
      }
      setAuthNotice('Unable to sign in right now. Please try again.');
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setUserProfile(null);
  };

  const handleStartNavigation = (
    route: AStarResult,
    startId: number,
    destId: number,
    accessibleOnly: boolean,
  ) => {
    setRecentIds(pushRecentDestinationId(destId));
    setActiveNavSession({ route, startId, destId, accessibleOnly });
    setView('live-nav');
  };

  const verifiedLandmarkCount = landmarks.filter(
    (l) => l.verified && l.verificationStatus === 'VERIFIED' && l.isExteriorLandmark,
  ).length;

  const openAdminTab = (tab: 'video' | 'landmarks' | 'map' | 'tests') => {
    setAdminInitialTab(tab);
    setView('admin');
  };

  const mainNavItems: Array<{ id: AppView; label: string; shortLabel: string; icon: typeof Compass }> = [
    { id: 'explore', label: 'Explore', shortLabel: 'Explore', icon: Compass },
    { id: 'navigate', label: 'Navigate', shortLabel: 'Navigate', icon: Navigation },
    { id: 'identify', label: 'Identify', shortLabel: 'Identify', icon: ScanLine },
    { id: 'guide', label: 'Campus Guide', shortLabel: 'Guide', icon: BookOpen },
  ];

  const isNavActive = (id: AppView) =>
    view === id || (id === 'navigate' && view === 'live-nav');

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900">
      {authNotice && (
        <div className="sticky top-0 z-50 flex items-center justify-center gap-3 border-b border-sky-200 bg-sky-50 px-4 py-2 text-center text-xs text-sky-900">
          <span>{authNotice}</span>
          <button
            type="button"
            onClick={() => setAuthNotice(null)}
            className="font-semibold underline hover:text-sky-700"
          >
            Dismiss
          </button>
        </div>
      )}

      {usingCachedData && (
        <div className="flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Showing saved offline campus map data. Live photo matching requires internet.</span>
          <button
            type="button"
            onClick={loadCampusData}
            className="font-semibold underline hover:text-amber-700"
          >
            Retry
          </button>
        </div>
      )}

      {/* Clean White 3-Zone Top Header */}
      {view !== 'live-nav' && (
        <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:h-16 sm:px-6 lg:px-8">
            {/* Zone 1: Brand Wordmark */}
            <button
              type="button"
              onClick={() => setView('explore')}
              className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1E3B] text-[11px] font-extrabold text-white">
                AIT
              </span>
              <span className="text-sm font-bold tracking-tight text-[#0B1E3B] sm:text-base">
                AIT Campus Navigator
              </span>
            </button>

            {/* Zone 2: Desktop 4 Main Navigation Tabs */}
            <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
              {mainNavItems.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setView(item.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                      active
                        ? 'bg-sky-50 font-semibold text-[#1A73E8]'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Install + Subtle Admin Access */}
            <div className="flex shrink-0 items-center gap-2">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => openAdminTab('landmarks')}
                aria-label="Open Admin Studio"
                title="Admin Studio"
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
                  view === 'admin'
                    ? 'border-[#0B1E3B] bg-[#0B1E3B] text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Settings className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Admin</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Content */}
      <main className={view === 'live-nav' ? 'flex-1' : 'flex-1 pb-20 md:pb-0'}>
        {loading ? (
          <div className="mx-auto max-w-5xl px-4 py-16 text-center text-sm text-slate-500">
            Loading AIT Chikkamagaluru campus map...
          </div>
        ) : loadError ? (
          <div className="mx-auto max-w-xl px-4 py-16 text-center">
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
              <p className="font-semibold">{loadError}</p>
              <button
                type="button"
                onClick={loadCampusData}
                className="mt-4 min-h-[44px] rounded-xl bg-red-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-red-800"
              >
                Retry Connection
              </button>
            </div>
          </div>
        ) : (
          <>
            {view === 'explore' && (
              <LandingPage
                locations={locations}
                pathways={pathways}
                landmarks={landmarks}
                verifiedLandmarkCount={verifiedLandmarkCount}
                startLocationId={startLocationId}
                favouriteIds={favouriteIds}
                recentIds={recentIds}
                onToggleFavourite={handleToggleFavourite}
                onStartNavigation={() => setView('navigate')}
                onOpenIdentify={() => setView('identify')}
                onOpenGuide={() => setView('guide')}
                onExploreMap={(destId, preferredMode) => {
                  if (destId) applyDestination(destId);
                  if (preferredMode) setMapViewMode(preferredMode);
                  setView('navigate');
                }}
                onOpenAdmin={() => openAdminTab('landmarks')}
              />
            )}

            {view === 'navigate' && (
              <CampusMapPage
                locations={locations}
                pathways={pathways}
                landmarks={landmarks}
                startLocationId={startLocationId}
                destinationLocationId={destinationLocationId}
                favouriteIds={favouriteIds}
                onToggleFavourite={handleToggleFavourite}
                onChangeStart={setStartLocationId}
                onChangeDestination={applyDestination}
                onOpenDetectLocation={() => setView('identify')}
                onOpenAdminImageLibrary={() => openAdminTab('landmarks')}
                onStartLiveAR={(route, startId, destId, accessibleOnly) =>
                  handleStartNavigation(route, startId, destId, accessibleOnly)
                }
                viewMode={mapViewMode}
                onChangeViewMode={setMapViewMode}
              />
            )}

            {view === 'identify' && (
              <LocationDetectPage
                locations={locations}
                pathways={pathways}
                verifiedLandmarkCount={verifiedLandmarkCount}
                onLocationVerified={(locId) => {
                  setStartLocationId(locId);
                  setView('navigate');
                }}
                onStartARFromDetected={(route, startId, destId) => {
                  setStartLocationId(startId);
                  applyDestination(destId);
                  handleStartNavigation(route, startId, destId, false);
                }}
                onOpen3DWithRoute={(startId, destId) => {
                  setStartLocationId(startId);
                  if (destId) applyDestination(destId);
                  setMapViewMode('street');
                  setView('navigate');
                }}
                onOpenAdminLandmarks={() => openAdminTab('landmarks')}
              />
            )}

            {view === 'guide' && (
              <CampusGuidePage
                locations={locations}
                landmarks={landmarks}
                favouriteIds={favouriteIds}
                onToggleFavourite={handleToggleFavourite}
                onNavigateToLocation={(locId) => {
                  applyDestination(locId);
                  setMapViewMode('2d');
                  setView('navigate');
                }}
                onOpenWalkthrough={(locId) => {
                  applyDestination(locId);
                  setMapViewMode('street');
                  setView('navigate');
                }}
                onOpenIdentify={() => setView('identify')}
                onOpenHistory={() => setView('history')}
                onOpenAdmin={() => openAdminTab('landmarks')}
              />
            )}

            {view === 'live-nav' && activeNavSession && (
              <PedestrianNavPage
                locations={locations}
                pathways={pathways}
                initialRoute={activeNavSession.route}
                startLocationId={activeNavSession.startId}
                destinationLocationId={activeNavSession.destId}
                accessibleOnly={activeNavSession.accessibleOnly}
                onExit={() => setView('navigate')}
                onOpenAdminCalibration={() => openAdminTab('map')}
                onHistoryUpdated={loadCampusData}
                onCampusUpdated={loadCampusData}
                onChangeRoute={(sId, dId, nextRoute) => {
                  setStartLocationId(sId);
                  applyDestination(dId);
                  setActiveNavSession({
                    route: nextRoute,
                    startId: sId,
                    destId: dId,
                    accessibleOnly: activeNavSession.accessibleOnly,
                  });
                }}
              />
            )}

            {view === 'history' && (
              <HistoryPage
                history={history}
                onRepeatRoute={(sId, dId) => {
                  setStartLocationId(sId);
                  applyDestination(dId);
                  setView('navigate');
                }}
                onClearHistory={async () => {
                  await authFetch('/api/history', { method: 'DELETE' });
                  await loadCampusData();
                }}
              />
            )}

            {view === 'admin' && (
              <AdminDashboardPage
                userProfile={userProfile}
                locations={locations}
                pathways={pathways}
                landmarks={landmarks}
                visualRoutes={visualRoutes}
                videoJobs={videoJobs}
                initialTab={adminInitialTab}
                onRefreshData={loadCampusData}
                onSignIn={handleSignIn}
              />
            )}
          </>
        )}
      </main>

      {/* Clean Minimal Footer (Desktop) */}
      {view !== 'live-nav' && (
        <footer className="hidden border-t border-slate-200 bg-white text-slate-600 md:block">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-5 text-xs lg:px-8">
            <div>
              <span className="font-semibold text-[#0B1E3B]">
                Adichunchanagiri Institute of Technology (AIT)
              </span>{' '}
              · Chikkamagaluru · Exterior Campus Navigator
            </div>
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setView('history')}
                className="font-medium text-slate-600 hover:text-[#0B1E3B]"
              >
                History
              </button>
              {userProfile ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="font-medium text-[#1A73E8] hover:underline"
                >
                  Sign out ({userProfile.email})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="font-medium text-[#1A73E8] hover:underline"
                >
                  Account Sign-In
                </button>
              )}
              <a
                href="https://aitckm.edu.in/"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-slate-600 hover:text-[#0B1E3B]"
              >
                aitckm.edu.in
              </a>
            </div>
          </div>
        </footer>
      )}

      {/* Fixed Mobile Bottom 4-Tab Bar (hidden during fullscreen live navigation) */}
      {view !== 'live-nav' && (
        <nav
          aria-label="Mobile navigation"
          className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/98 backdrop-blur-md md:hidden"
        >
          <div className="grid h-16 grid-cols-4">
            {mainNavItems.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
                    active ? 'text-[#1A73E8]' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className={`h-5 w-5 ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                  <span className={active ? 'font-semibold' : ''}>{item.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <OfflineIndicator />
    </div>
  );
}
