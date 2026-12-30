import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Menu, Navigation, X } from 'lucide-react';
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
import { HistoryPage } from './pages/HistoryPage.tsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import { mergeLocalGpsAnchors } from './utils/campusGps.ts';

type AppView = 'landing' | 'map' | 'detect' | 'navigate' | 'history' | 'admin';

export default function App() {
  const [view, setView] = useState<AppView>('landing');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [locations, setLocations] = useState<CampusLocation[]>([]);
  const [pathways, setPathways] = useState<PathwayEdge[]>([]);
  const [landmarks, setLandmarks] = useState<LandmarkImageRecord[]>([]);
  const [visualRoutes, setVisualRoutes] = useState<VisualRouteSequence[]>([]);
  const [videoJobs, setVideoJobs] = useState<VideoProcessingJob[]>([]);
  const [history, setHistory] = useState<NavigationHistoryRecord[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [adminInitialTab, setAdminInitialTab] = useState<'video' | 'landmarks' | 'map' | 'tests'>('landmarks');
  const [mapViewMode, setMapViewMode] = useState<'2d' | '3d' | 'google' | 'street'>('3d');
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [startLocationId, setStartLocationId] = useState<number | null>(null);
  const [destinationLocationId, setDestinationLocationId] = useState<number | null>(null);
  const [activeNavSession, setActiveNavSession] = useState<{
    route: AStarResult;
    startId: number;
    destId: number;
    accessibleOnly: boolean;
  } | null>(null);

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
      setLocations(mergeLocalGpsAnchors(campusData.locations ?? []));
      setPathways(campusData.pathways ?? []);
      setLandmarks(campusData.landmarks ?? []);
      setVisualRoutes(campusData.visualRoutes ?? []);

      if (jobsRes.ok) {
        const jobsData = await jobsRes.json();
        setVideoJobs(jobsData.jobs ?? []);
      }

      if (histRes.ok) {
        const histData = await histRes.json();
        setHistory(histData.history ?? []);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to connect to campus server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCampusData();
  }, [loadCampusData]);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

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
        setAuthNotice('Sign-in popup was blocked by your browser. Please allow popups for this site and try again.');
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
    setActiveNavSession({ route, startId, destId, accessibleOnly });
    setView('navigate');
  };

  const verifiedLandmarkCount = landmarks.filter(
    (l) => l.verified && l.verificationStatus === 'VERIFIED' && l.isExteriorLandmark,
  ).length;

  const navigateTo = (nextView: AppView) => {
    setView(nextView);
    setMobileMenuOpen(false);
  };

  const openAdminTab = (tab: 'video' | 'landmarks' | 'map' | 'tests') => {
    setAdminInitialTab(tab);
    navigateTo('admin');
  };

  return (
    <div className="flex min-h-screen flex-col text-slate-900">
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {authNotice && (
        <div className="bg-sky-50 border-b border-sky-200 text-sky-900 px-4 py-2 text-xs text-center sticky top-0 z-50 flex items-center justify-center gap-3">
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

      {/* Vibrant College Header */}
      <header className="sticky top-0 z-40 border-b border-white/15 bg-gradient-to-r from-[#0B1E3B] via-[#12396B] to-[#0F766E] text-white shadow-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('landing')}
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-xs font-extrabold text-[#0B1E3B] shadow-sm">
              AIT
            </span>
            <span>AIT Navigator</span>
          </button>

          {/* Zone 2: Clean Single-Line One-App Navigation */}
          <nav className="hidden items-center gap-6 text-sm font-medium text-sky-100 md:flex">
            <button
              type="button"
              onClick={() => navigateTo('landing')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                view === 'landing' ? 'font-semibold text-amber-300 underline underline-offset-4' : 'hover:text-white'
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => {
                navigateTo('landing');
                window.setTimeout(() => {
                  document.getElementById('college-brief')?.scrollIntoView({ behavior: 'smooth' });
                }, 80);
              }}
              className="transition-colors whitespace-nowrap shrink-0 hover:text-white"
            >
              College
            </button>
            <button
              type="button"
              onClick={() => navigateTo('map')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                view === 'map' || view === 'navigate'
                  ? 'font-semibold text-amber-300 underline underline-offset-4'
                  : 'hover:text-white'
              }`}
            >
              Map
            </button>
            <button
              type="button"
              onClick={() => navigateTo('history')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                view === 'history' ? 'font-semibold text-amber-300 underline underline-offset-4' : 'hover:text-white'
              }`}
            >
              History
            </button>
            <button
              type="button"
              onClick={() => openAdminTab('landmarks')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                view === 'admin' ? 'font-semibold text-amber-300 underline underline-offset-4' : 'hover:text-white'
              }`}
            >
              Admin
            </button>
          </nav>

          {/* Zone 3: Single Primary Action (+ mobile menu trigger) */}
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => navigateTo('map')}
              className="hidden items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-orange-400 px-4 py-2 text-xs font-bold text-[#0B1E3B] shadow-sm transition-colors hover:from-amber-300 hover:to-orange-300 whitespace-nowrap shrink-0 sm:inline-flex"
            >
              <Navigation className="h-3.5 w-3.5" />
              Open App
            </button>
            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/25 text-white md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-white/15 bg-[#0B1E3B] px-4 py-3 text-white md:hidden">
            <div className="flex flex-col gap-1 text-sm font-medium">
              <button type="button" onClick={() => navigateTo('landing')} className="rounded-lg px-3 py-2 text-left hover:bg-white/10">
                Home
              </button>
              <button
                type="button"
                onClick={() => {
                  navigateTo('landing');
                  window.setTimeout(() => {
                    document.getElementById('college-brief')?.scrollIntoView({ behavior: 'smooth' });
                  }, 80);
                }}
                className="rounded-lg px-3 py-2 text-left hover:bg-white/10"
              >
                College Brief
              </button>
              <button type="button" onClick={() => navigateTo('map')} className="rounded-lg px-3 py-2 text-left hover:bg-white/10">
                Campus Map &amp; Nav
              </button>
              <button type="button" onClick={() => navigateTo('history')} className="rounded-lg px-3 py-2 text-left hover:bg-white/10">
                History
              </button>
              <button type="button" onClick={() => openAdminTab('landmarks')} className="rounded-lg px-3 py-2 text-left hover:bg-white/10">
                Admin
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {loading ? (
          <div className="mx-auto max-w-5xl px-4 py-16 text-center text-sm text-slate-500">
            Loading AIT Chikkamagaluru campus graph...
          </div>
        ) : loadError ? (
          <div className="mx-auto max-w-xl px-4 py-16 text-center">
            <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
              <p className="font-semibold">{loadError}</p>
              <button
                type="button"
                onClick={loadCampusData}
                className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
              >
                Retry Connection
              </button>
            </div>
          </div>
        ) : (
          <>
            {view === 'landing' && (
              <LandingPage
                locations={locations}
                pathways={pathways}
                landmarks={landmarks}
                verifiedLandmarkCount={verifiedLandmarkCount}
                onStartNavigation={() => navigateTo('map')}
                onExploreMap={(destId, preferredMode) => {
                  if (destId) setDestinationLocationId(destId);
                  if (preferredMode) setMapViewMode(preferredMode);
                  navigateTo('map');
                }}
                onOpenAdmin={() => openAdminTab('landmarks')}
              />
            )}

            {view === 'map' && (
              <CampusMapPage
                locations={locations}
                pathways={pathways}
                landmarks={landmarks}
                startLocationId={startLocationId}
                destinationLocationId={destinationLocationId}
                onChangeStart={setStartLocationId}
                onChangeDestination={setDestinationLocationId}
                onOpenDetectLocation={() => navigateTo('detect')}
                onOpenAdminImageLibrary={() => openAdminTab('landmarks')}
                onStartLiveAR={(route, startId, destId, accessibleOnly) =>
                  handleStartNavigation(route, startId, destId, accessibleOnly)
                }
                viewMode={mapViewMode}
                onChangeViewMode={setMapViewMode}
              />
            )}

            {view === 'detect' && (
              <LocationDetectPage
                locations={locations}
                pathways={pathways}
                verifiedLandmarkCount={verifiedLandmarkCount}
                onLocationVerified={(locId) => {
                  setStartLocationId(locId);
                  navigateTo('map');
                }}
                onStartARFromDetected={(route, startId, destId) => {
                  setStartLocationId(startId);
                  setDestinationLocationId(destId);
                  handleStartNavigation(route, startId, destId, false);
                }}
                onOpen3DWithRoute={(startId, destId) => {
                  setStartLocationId(startId);
                  if (destId) setDestinationLocationId(destId);
                  setMapViewMode('3d');
                  navigateTo('map');
                }}
                onOpenAdminLandmarks={() => openAdminTab('landmarks')}
              />
            )}

            {view === 'navigate' && activeNavSession && (
              <PedestrianNavPage
                locations={locations}
                pathways={pathways}
                initialRoute={activeNavSession.route}
                startLocationId={activeNavSession.startId}
                destinationLocationId={activeNavSession.destId}
                accessibleOnly={activeNavSession.accessibleOnly}
                onExit={() => navigateTo('map')}
                onOpenAdminCalibration={() => openAdminTab('map')}
                onHistoryUpdated={loadCampusData}
                onCampusUpdated={loadCampusData}
                onChangeRoute={(sId, dId, nextRoute) => {
                  setStartLocationId(sId);
                  setDestinationLocationId(dId);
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
                  setDestinationLocationId(dId);
                  navigateTo('map');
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

      {/* Colorful College Footer */}
      {view !== 'navigate' && (
        <footer className="border-t-4 border-amber-400 bg-gradient-to-r from-[#0B1E3B] via-[#12396B] to-[#0F766E] text-sky-100">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-7 text-xs sm:flex-row sm:items-center sm:px-6 lg:px-8">
            <div>
              <div className="text-sm font-bold text-white">
                Adichunchanagiri Institute of Technology (AIT)
              </div>
              <div className="mt-0.5 text-sky-200">
                Jyothinagar, Chikkamagaluru, Karnataka · Smart Campus Navigator
              </div>
            </div>
            <div className="flex items-center gap-5">
              {userProfile ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="font-semibold text-amber-300 hover:underline"
                >
                  Sign out ({userProfile.email})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="font-semibold text-amber-300 hover:underline"
                >
                  Account Sign-In
                </button>
              )}
              <a
                href="https://aitckm.edu.in/"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-white hover:underline"
              >
                aitckm.edu.in
              </a>
            </div>
          </div>
        </footer>
      )}

      <OfflineIndicator />
    </div>
  );
}
