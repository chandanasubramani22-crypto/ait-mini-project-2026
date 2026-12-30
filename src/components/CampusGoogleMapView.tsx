import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Check, Copy, LocateFixed, MapPin, RefreshCw } from 'lucide-react';
import {
  buildGpsCalibration,
  projectBlueprintToGps,
  type BlueprintPoint,
  type GpsCalibration,
} from '../navigation/liveGpsTracker.ts';
import type { AStarResult, CampusLocation } from '../shared/types.ts';

export interface LiveGpsCoords {
  lat: number;
  lng: number;
  accuracyMeters?: number | null;
  headingDeg?: number | null;
}

interface CampusGoogleMapViewProps {
  locations: CampusLocation[];
  activeRoute: AStarResult | null;
  startLocationId: number | null;
  destinationLocationId: number | null;
  selectedLocationId: number | null;
  onSelectLocation?: (location: CampusLocation) => void;
  /** Optional real-time device GPS fix (raw WGS84 — moves immediately even before blueprint calibration) */
  liveGps?: LiveGpsCoords | null;
  /** Optional live travelled/remaining blueprint coords split during active navigation */
  travelledCoords?: BlueprintPoint[];
  remainingCoords?: BlueprintPoint[];
  /** Hide admin calibration hint banner (e.g. compact mode) */
  hideCalibrationBanner?: boolean;
  /** Optional callback to open Admin Studio GPS anchor editor */
  onOpenAdminCalibration?: () => void;
  /** Follow live GPS dot automatically */
  followLiveGps?: boolean;
  onUserPan?: () => void;
}

const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
const AIT_PLACE_QUERY = 'Adichunchanagiri Institute of Technology, Chikkamagaluru';

type MapStyleMode = 'roadmap' | 'satellite' | 'hybrid';

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const upper = msg.toUpperCase();
  return (
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('QUOTA') ||
    upper.includes('429')
  );
}

/**
 * Headless lookup that retrieves AIT Chikkamagaluru's real center coordinate
 * from Places API (New) when no DB anchors and no live phone GPS fix exist yet.
 * Uses strict single-flight latching to avoid duplicate calls in React StrictMode.
 */
const CampusCenterResolver: React.FC<{
  query: string;
  onResolved: (center: { lat: number; lng: number }, placeName?: string) => void;
  onError: (message: string) => void;
}> = ({ query, onResolved, onError }) => {
  const placesLib = useMapsLibrary('places');
  const onResolvedRef = useRef(onResolved);
  const onErrorRef = useRef(onError);
  const inFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const lastSettledKeyRef = useRef<string | null>(null);

  useEffect(() => {
    onResolvedRef.current = onResolved;
    onErrorRef.current = onError;
  });

  useEffect(() => {
    if (!placesLib || !query) return;
    if (lastSettledKeyRef.current === query) return;
    if (inFlightRef.current?.key === query) return;

    let cancelled = false;
    const run = async () => {
      try {
        const PlaceCtor = placesLib.Place;
        const { places } = await PlaceCtor.searchByText({
          textQuery: query,
          fields: ['displayName', 'location'],
          maxResultCount: 1,
          language: 'en',
          region: 'IN',
        });

        if (cancelled) return;
        lastSettledKeyRef.current = query;

        const first = places?.[0];
        const loc = first?.location;
        if (loc) {
          onResolvedRef.current(
            { lat: loc.lat(), lng: loc.lng() },
            typeof first?.displayName === 'string' ? first.displayName : undefined,
          );
        } else {
          onErrorRef.current('Could not locate AIT campus automatically. Tap "Use My GPS" to center the map.');
        }
      } catch (err) {
        if (cancelled) return;
        lastSettledKeyRef.current = query;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onErrorRef.current('Unable to look up AIT campus location right now. Use device GPS or retry.');
      } finally {
        if (inFlightRef.current?.key === query) {
          inFlightRef.current = null;
        }
      }
    };

    const promise = run();
    inFlightRef.current = { key: query, promise };

    return () => {
      cancelled = true;
    };
  }, [placesLib, query]);

  return null;
};

/**
 * Manages imperative Google Maps overlays (blue dotted A* route, travelled polyline,
 * GPS accuracy Circle, mapTypeId, and fitBounds) via refs to avoid re-creation loops.
 */
const GoogleMapOverlays: React.FC<{
  mapType: MapStyleMode;
  remainingPath: { lat: number; lng: number }[];
  travelledPath: { lat: number; lng: number }[];
  liveGps: LiveGpsCoords | null;
  followLiveGps: boolean;
  fitBoundsPoints: { lat: number; lng: number }[];
  fitKey: string;
}> = ({
  mapType,
  remainingPath,
  travelledPath,
  liveGps,
  followLiveGps,
  fitBoundsPoints,
  fitKey,
}) => {
  const map = useMap();
  const casingRef = useRef<google.maps.Polyline | null>(null);
  const dottedRef = useRef<google.maps.Polyline | null>(null);
  const travelledRef = useRef<google.maps.Polyline | null>(null);
  const accuracyCircleRef = useRef<google.maps.Circle | null>(null);
  const lastFitKeyRef = useRef<string>('');

  // Sync roadmap / satellite / hybrid
  useEffect(() => {
    if (!map) return;
    map.setMapTypeId(mapType);
  }, [map, mapType]);

  // Create/update route polylines using refs (Google Maps blue dotted style)
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    if (!casingRef.current) {
      casingRef.current = new google.maps.Polyline({
        map,
        geodesic: true,
        strokeColor: '#FFFFFF',
        strokeOpacity: 0.9,
        strokeWeight: 9,
        zIndex: 10,
      });
    }
    if (!dottedRef.current) {
      dottedRef.current = new google.maps.Polyline({
        map,
        geodesic: true,
        strokeOpacity: 0,
        icons: [
          {
            icon: {
              path: google.maps.SymbolPath.CIRCLE,
              fillColor: '#1A73E8',
              fillOpacity: 1,
              strokeColor: '#FFFFFF',
              strokeWeight: 1,
              scale: 4,
            },
            offset: '0',
            repeat: '12px',
          },
        ],
        zIndex: 12,
      });
    }
    if (!travelledRef.current) {
      travelledRef.current = new google.maps.Polyline({
        map,
        geodesic: true,
        strokeColor: '#64748B',
        strokeOpacity: 0.85,
        strokeWeight: 5,
        zIndex: 9,
      });
    }

    if (remainingPath.length >= 2) {
      casingRef.current.setPath(remainingPath);
      casingRef.current.setMap(map);
      dottedRef.current.setPath(remainingPath);
      dottedRef.current.setMap(map);
    } else {
      casingRef.current.setMap(null);
      dottedRef.current.setMap(null);
    }

    if (travelledPath.length >= 2) {
      travelledRef.current.setPath(travelledPath);
      travelledRef.current.setMap(map);
    } else {
      travelledRef.current.setMap(null);
    }

    return () => {
      casingRef.current?.setMap(null);
      dottedRef.current?.setMap(null);
      travelledRef.current?.setMap(null);
    };
  }, [map, remainingPath, travelledPath]);

  // GPS accuracy radius circle
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    if (!accuracyCircleRef.current) {
      accuracyCircleRef.current = new google.maps.Circle({
        map,
        strokeColor: '#1A73E8',
        strokeOpacity: 0.45,
        strokeWeight: 1.5,
        fillColor: '#1A73E8',
        fillOpacity: 0.14,
        clickable: false,
        zIndex: 5,
      });
    }

    const radius = liveGps?.accuracyMeters ?? 0;
    if (liveGps && Number.isFinite(radius) && radius > 0) {
      accuracyCircleRef.current.setCenter({ lat: liveGps.lat, lng: liveGps.lng });
      accuracyCircleRef.current.setRadius(Math.min(radius, 500));
      accuracyCircleRef.current.setMap(map);
    } else {
      accuracyCircleRef.current.setMap(null);
    }

    return () => {
      accuracyCircleRef.current?.setMap(null);
    };
  }, [map, liveGps]);

  // Auto-follow live GPS fix when toggled on
  useEffect(() => {
    if (!map || !followLiveGps || !liveGps) return;
    map.panTo({ lat: liveGps.lat, lng: liveGps.lng });
  }, [map, followLiveGps, liveGps]);

  // Fit bounds when route changes
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    if (!fitKey || fitKey === lastFitKeyRef.current || fitBoundsPoints.length < 2) return;
    lastFitKeyRef.current = fitKey;

    const bounds = new google.maps.LatLngBounds();
    for (const pt of fitBoundsPoints) {
      bounds.extend(pt);
    }
    map.fitBounds(bounds, 56);
  }, [map, fitBoundsPoints, fitKey]);

  return null;
};

interface LocatedCampusNode {
  location: CampusLocation;
  position: { lat: number; lng: number };
  isAnchor: boolean;
}

export const CampusGoogleMapView: React.FC<CampusGoogleMapViewProps> = ({
  locations,
  activeRoute,
  startLocationId,
  destinationLocationId,
  selectedLocationId,
  onSelectLocation,
  liveGps = null,
  travelledCoords,
  remainingCoords,
  hideCalibrationBanner = false,
  onOpenAdminCalibration,
  followLiveGps = false,
  onUserPan,
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const calibration: GpsCalibration = useMemo(() => buildGpsCalibration(locations), [locations]);

  const [mapType, setMapType] = useState<MapStyleMode>('hybrid');
  const [resolvedCenter, setResolvedCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [resolvedPlaceName, setResolvedPlaceName] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [manualGps, setManualGps] = useState<LiveGpsCoords | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [clickedPin, setClickedPin] = useState<{ lat: number; lng: number } | null>(null);
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [infoNodeId, setInfoNodeId] = useState<number | null>(null);

  const effectiveLiveGps = liveGps ?? manualGps;

  // Build real-world coordinates for campus nodes strictly from DB lat/lng or inverse calibrated projection
  const locatedNodes = useMemo<LocatedCampusNode[]>(() => {
    const result: LocatedCampusNode[] = [];
    for (const loc of locations) {
      if (
        typeof loc.latitude === 'number' &&
        typeof loc.longitude === 'number' &&
        Number.isFinite(loc.latitude) &&
        Number.isFinite(loc.longitude) &&
        !(loc.latitude === 0 && loc.longitude === 0)
      ) {
        result.push({
          location: loc,
          position: { lat: loc.latitude, lng: loc.longitude },
          isAnchor: true,
        });
      } else if (calibration.calibrated) {
        const projected = projectBlueprintToGps(loc.x, loc.y, calibration);
        if (projected) {
          result.push({ location: loc, position: projected, isAnchor: false });
        }
      }
    }
    return result;
  }, [locations, calibration]);

  const locatedById = useMemo<Record<number, LocatedCampusNode>>(() => {
    const record: Record<number, LocatedCampusNode> = {};
    for (const item of locatedNodes) {
      record[item.location.id] = item;
    }
    return record;
  }, [locatedNodes]);

  // Convert A* route (or live split remaining/travelled coords) into WGS84 paths when calibrated
  const remainingPath = useMemo<{ lat: number; lng: number }[]>(() => {
    if (!calibration.calibrated) return [];
    if (remainingCoords && remainingCoords.length >= 2) {
      return remainingCoords
        .map((pt) => projectBlueprintToGps(pt.x, pt.y, calibration))
        .filter((p): p is { lat: number; lng: number } => p !== null);
    }
    if (!activeRoute?.found || activeRoute.nodes.length < 2) return [];
    return activeRoute.nodes
      .map((node) => locatedById[node.id]?.position ?? projectBlueprintToGps(node.x, node.y, calibration))
      .filter((p): p is { lat: number; lng: number } => p !== null);
  }, [activeRoute, calibration, locatedById, remainingCoords]);

  const travelledPath = useMemo<{ lat: number; lng: number }[]>(() => {
    if (!calibration.calibrated || !travelledCoords || travelledCoords.length < 2) return [];
    return travelledCoords
      .map((pt) => projectBlueprintToGps(pt.x, pt.y, calibration))
      .filter((p): p is { lat: number; lng: number } => p !== null);
  }, [calibration, travelledCoords]);

  // Priority for initial real map center: 1) Calibrated DB anchors, 2) Live device GPS, 3) Places API lookup
  const anchorCentroid = useMemo<{ lat: number; lng: number } | null>(() => {
    const anchors = locatedNodes.filter((n) => n.isAnchor);
    if (anchors.length === 0) return null;
    const sumLat = anchors.reduce((s, n) => s + n.position.lat, 0);
    const sumLng = anchors.reduce((s, n) => s + n.position.lng, 0);
    return { lat: sumLat / anchors.length, lng: sumLng / anchors.length };
  }, [locatedNodes]);

  const mapCenter =
    anchorCentroid ??
    (effectiveLiveGps ? { lat: effectiveLiveGps.lat, lng: effectiveLiveGps.lng } : null) ??
    resolvedCenter;

  const fitBoundsPoints = useMemo<{ lat: number; lng: number }[]>(() => {
    if (remainingPath.length >= 2) return [...travelledPath, ...remainingPath];
    if (locatedNodes.length >= 2) return locatedNodes.filter((n) => n.isAnchor || n.location.nodeType !== 'junction').map((n) => n.position);
    return [];
  }, [locatedNodes, remainingPath, travelledPath]);

  const fitKey = useMemo(() => {
    if (remainingPath.length >= 2 && activeRoute?.found) {
      return `route-${startLocationId ?? 's'}-${destinationLocationId ?? 'd'}-${remainingPath.length}`;
    }
    if (calibration.calibrated) {
      return `anchors-${calibration.anchorCount}`;
    }
    return '';
  }, [activeRoute?.found, calibration.anchorCount, calibration.calibrated, destinationLocationId, remainingPath.length, startLocationId]);

  const handleLocateMe = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGeoMessage('Geolocation is not supported on this browser.');
      return;
    }
    setLocating(true);
    setGeoMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const fix: LiveGpsCoords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
          headingDeg: pos.coords.heading,
        };
        setManualGps(fix);
        setClickedPin(null);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoMessage('Location permission denied. Enable GPS in browser settings.');
        } else {
          setGeoMessage('Unable to fetch GPS position right now. Try moving outdoors.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 },
    );
  }, []);

  const handleCopyCoords = useCallback(async (lat: number, lng: number) => {
    const text = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCoords(true);
      setTimeout(() => setCopiedCoords(false), 1800);
    } catch {
      setCopiedCoords(false);
    }
  }, []);

  const activeInfoNode = infoNodeId != null ? locatedById[infoNodeId] ?? null : null;

  if (!apiKey) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-6 text-center">
        <MapPin className="h-8 w-8 text-slate-400" />
        <p className="mt-3 text-sm font-semibold text-slate-900">Google Maps API key is not configured</p>
        <p className="mt-1 max-w-sm text-xs text-slate-500">
          Enable Google Maps in AI Studio settings to view live satellite and street maps of AIT campus.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      <APIProvider apiKey={apiKey} language="en" region="IN">
        {!mapCenter && (
          <CampusCenterResolver
            key={lookupAttempt}
            query={AIT_PLACE_QUERY}
            onResolved={(center, placeName) => {
              setLookupError(null);
              setResolvedCenter(center);
              if (placeName) setResolvedPlaceName(placeName);
            }}
            onError={(msg) => setLookupError(msg)}
          />
        )}

        {mapCenter ? (
          <GoogleMap
            defaultCenter={mapCenter}
            defaultZoom={calibration.calibrated ? 17 : 16}
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={ATTRIBUTION_IDS}
            gestureHandling="greedy"
            disableDefaultUI={false}
            mapTypeControl={false}
            streetViewControl={false}
            fullscreenControl={false}
            onDragstart={() => onUserPan?.()}
            onClick={(ev) => {
              const latLng = ev.detail.latLng;
              if (!latLng) return;
              setInfoNodeId(null);
              setCopiedCoords(false);
              setClickedPin({ lat: latLng.lat, lng: latLng.lng });
            }}
            className="h-full w-full"
          >
            <GoogleMapOverlays
              mapType={mapType}
              remainingPath={remainingPath}
              travelledPath={travelledPath}
              liveGps={effectiveLiveGps}
              followLiveGps={followLiveGps}
              fitBoundsPoints={fitBoundsPoints}
              fitKey={fitKey}
            />

            {/* Single campus marker returned by Places API before calibration anchors exist */}
            {!calibration.calibrated && resolvedCenter && (
              <AdvancedMarker
                position={resolvedCenter}
                title={resolvedPlaceName || 'AIT Chikkamagaluru'}
              >
                <Pin background="#0B1E3B" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
              </AdvancedMarker>
            )}

            {/* Real / calibrated campus building & gate markers */}
            {locatedNodes
              .filter(
                (item) =>
                  item.isAnchor ||
                  item.location.nodeType !== 'junction' ||
                  item.location.id === startLocationId ||
                  item.location.id === destinationLocationId ||
                  item.location.id === selectedLocationId,
              )
              .map((item) => {
                const isStart = item.location.id === startLocationId;
                const isDest = item.location.id === destinationLocationId;
                const isSelected = item.location.id === selectedLocationId;
                return (
                  <AdvancedMarker
                    key={item.location.id}
                    position={item.position}
                    title={item.location.name}
                    zIndex={isStart || isDest ? 40 : isSelected ? 30 : 20}
                    onClick={() => {
                      setClickedPin(null);
                      setInfoNodeId(item.location.id);
                      onSelectLocation?.(item.location);
                    }}
                  >
                    {isStart ? (
                      <Pin background="#059669" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={1.1} />
                    ) : isDest ? (
                      <Pin background="#D97706" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={1.15} />
                    ) : isSelected ? (
                      <Pin background="#1A73E8" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={1.05} />
                    ) : (
                      <div className="flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-white bg-[#0B1E3B] shadow-md" />
                    )}
                  </AdvancedMarker>
                );
              })}

            {activeInfoNode && (
              <InfoWindow
                position={activeInfoNode.position}
                onCloseClick={() => setInfoNodeId(null)}
                maxWidth={220}
              >
                <div className="p-0.5 text-xs text-slate-800">
                  <div className="font-bold text-[#0B1E3B]">{activeInfoNode.location.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {activeInfoNode.location.category}
                    {activeInfoNode.isAnchor ? ' · GPS Anchor' : ' · Calibrated from blueprint'}
                  </div>
                  {onSelectLocation && activeInfoNode.location.walkable && activeInfoNode.location.nodeType !== 'junction' && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectLocation(activeInfoNode.location);
                        setInfoNodeId(null);
                      }}
                      className="mt-2 rounded bg-[#1A73E8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1557B0]"
                    >
                      Set as Destination
                    </button>
                  )}
                </div>
              </InfoWindow>
            )}

            {/* Live device GPS blue dot */}
            {effectiveLiveGps && (
              <AdvancedMarker
                position={{ lat: effectiveLiveGps.lat, lng: effectiveLiveGps.lng }}
                title="Your Live GPS Location"
                zIndex={60}
              >
                <div className="relative flex items-center justify-center">
                  {effectiveLiveGps.headingDeg != null && Number.isFinite(effectiveLiveGps.headingDeg) && (
                    <div
                      className="pointer-events-none absolute -top-3 h-0 w-0 border-x-[6px] border-b-[10px] border-x-transparent border-b-[#1A73E8]"
                      style={{
                        transform: `rotate(${effectiveLiveGps.headingDeg}deg)`,
                        transformOrigin: '50% 18px',
                      }}
                    />
                  )}
                  <div className="h-4 w-4 rounded-full border-[2.5px] border-white bg-[#1A73E8] shadow-md" />
                </div>
              </AdvancedMarker>
            )}

            {/* Clicked coordinate pin for easy anchor capture */}
            {clickedPin && (
              <AdvancedMarker position={clickedPin} title="Selected coordinate" zIndex={50}>
                <Pin background="#DC2626" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={0.9} />
              </AdvancedMarker>
            )}
          </GoogleMap>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
            {lookupError ? (
              <>
                <MapPin className="h-7 w-7 text-amber-600" />
                <p className="mt-2.5 max-w-sm text-xs font-medium text-slate-800">{lookupError}</p>
                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLookupError(null);
                      setLookupAttempt((v) => v + 1);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Lookup
                  </button>
                  <button
                    type="button"
                    onClick={handleLocateMe}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A73E8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1557B0]"
                  >
                    <LocateFixed className="h-3.5 w-3.5" />
                    Use My GPS
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#1A73E8] border-t-transparent" />
                <p className="mt-3 text-xs font-medium text-slate-600">
                  Locating AIT Chikkamagaluru on Google Maps...
                </p>
              </>
            )}
          </div>
        )}
      </APIProvider>

      {/* Top-Left: Map Layer Toggle (Roadmap / Satellite / Hybrid) */}
      {mapCenter && (
        <div className="absolute top-3 left-3 z-10 inline-flex overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
          {(['roadmap', 'satellite', 'hybrid'] as MapStyleMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setMapType(mode)}
              className={`px-2.5 py-1.5 text-[11px] font-semibold capitalize transition-colors ${
                mapType === mode
                  ? 'bg-[#0B1E3B] text-white'
                  : 'bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      )}

      {/* Top-Right: My Location Button */}
      {mapCenter && (
        <button
          type="button"
          onClick={handleLocateMe}
          title="Get my live GPS location"
          className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
        >
          <LocateFixed className={`h-3.5 w-3.5 text-[#1A73E8] ${locating ? 'animate-spin' : ''}`} />
          {locating ? 'Locating...' : 'My GPS'}
        </button>
      )}

      {/* Clicked Coordinate Copy Card (helps capture exact AIT GPS anchor points directly from Google Maps!) */}
      {clickedPin && (
        <div className="absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs shadow-md">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Map Pin Coordinates
            </div>
            <div className="font-mono text-xs font-bold text-[#0B1E3B] tabular-nums">
              {clickedPin.lat.toFixed(6)}, {clickedPin.lng.toFixed(6)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleCopyCoords(clickedPin.lat, clickedPin.lng)}
            className="inline-flex items-center gap-1 rounded-md bg-[#1A73E8] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1557B0]"
          >
            {copiedCoords ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedCoords ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}

      {/* Honest Uncalibrated Overlay Notice */}
      {mapCenter && !calibration.calibrated && !clickedPin && !hideCalibrationBanner && (
        <div className="absolute bottom-3 left-3 right-14 z-10 max-w-md rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950 shadow-sm">
          <div className="font-semibold">Click any building on the map to copy its exact GPS coordinates.</div>
          <div className="mt-0.5 text-amber-900">
            Add 2–3 anchor points ({calibration.missingRecommendedAnchors.slice(0, 3).join(', ')}) to overlay the A* blue dotted campus route.
          </div>
          {onOpenAdminCalibration && (
            <button
              type="button"
              onClick={onOpenAdminCalibration}
              className="mt-1.5 font-semibold text-amber-950 underline hover:text-amber-800"
            >
              Open Admin Studio to save anchors
            </button>
          )}
        </div>
      )}

      {/* Inline Geo Error */}
      {geoMessage && (
        <div className="absolute top-12 right-3 z-10 max-w-xs rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] text-red-800 shadow-sm">
          {geoMessage}
        </div>
      )}
    </div>
  );
};
