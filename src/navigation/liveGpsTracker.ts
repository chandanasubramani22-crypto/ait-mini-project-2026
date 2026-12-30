import {
  calculateAStarRoute,
  classifyTurnDirection,
  computeBearingDeg,
  DEFAULT_WALKING_SPEED_MPS,
  normalizeAngleDelta,
} from '../shared/astar.ts';
import type {
  AStarResult,
  CampusLocation,
  PathwayEdge,
  TurnInstructionType,
} from '../shared/types.ts';

export interface BlueprintPoint {
  x: number;
  y: number;
}

export interface RawGpsFix {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  headingDeg?: number | null;
  speedMps?: number | null;
  timestamp: number;
}

export interface FilteredGpsFix extends RawGpsFix {
  blueprintX: number;
  blueprintY: number;
  isAccepted: boolean;
  rejectReason?: string;
}

export type GpsCalibrationMode = 'affine' | 'similarity' | 'needs_anchors';

export interface GpsCalibration {
  calibrated: boolean;
  mode: GpsCalibrationMode;
  anchorCount: number;
  anchorNames: string[];
  originLat: number;
  originLng: number;
  /** Transforms local tangent-plane meters (east, north) -> blueprint (x, y) */
  eToX: number;
  nToX: number;
  tX: number;
  eToY: number;
  nToY: number;
  tY: number;
  /** Estimated real-world meters per SVG blueprint unit */
  metersPerUnit: number;
  /** RMS residual fit error in meters across anchors */
  rmsErrorMeters: number | null;
  /** Recommended real anchor nodes to capture when uncalibrated */
  missingRecommendedAnchors: string[];
}

export interface RoadMatchResult {
  edge: PathwayEdge;
  fromNode: CampusLocation;
  toNode: CampusLocation;
  snappedPoint: BlueprintPoint;
  t: number;
  distanceMeters: number;
}

export interface RouteProgressResult {
  segmentIndex: number;
  segmentT: number;
  snappedPoint: BlueprintPoint;
  offRouteDistanceMeters: number;
  coveredMeters: number;
  remainingMeters: number;
  travelledCoords: BlueprintPoint[];
  remainingCoords: BlueprintPoint[];
  nearestNodeOnRoute: CampusLocation;
}

export interface NextTurnPreview {
  type: TurnInstructionType;
  label: string;
  distanceMeters: number;
}

export interface AlternateRouteOption {
  route: AStarResult;
  extraDistanceMeters: number;
  extraSeconds: number;
  label: string;
}

export interface HybridSensorCapabilities {
  geolocation: boolean;
  camera: boolean;
  compass: boolean;
  motion: boolean;
  bluetoothBle: boolean;
  /** Standard web browsers do not expose raw Wi-Fi SSID/RSSI scanning. */
  rawWifiScanSupported: false;
}

export interface NavInstruction {
  type: TurnInstructionType;
  primaryText: string;
  secondaryText: string;
  distanceToTurnMeters: number;
  targetNodeName: string;
  isArrival: boolean;
  isRerouting?: boolean;
  wrongDirection?: boolean;
  nextTurnPreview?: NextTurnPreview | null;
}

export interface LiveNavState {
  status: 'acquiring' | 'tracking' | 'poor_accuracy' | 'off_route' | 'arrived' | 'uncalibrated';
  lastRawFix: RawGpsFix | null;
  lastAcceptedFix: FilteredGpsFix | null;
  livePosition: {
    x: number;
    y: number;
    headingDeg: number | null;
    accuracyMeters: number | null;
    source: 'gps' | 'camera';
  } | null;
  currentRoadMatch: RoadMatchResult | null;
  routeProgress: RouteProgressResult | null;
  instruction: NavInstruction;
  remainingDistanceMeters: number;
  etaSeconds: number;
  offRouteStreak: number;
  rerouteCount: number;
  lastVerifiedLandmarkName: string | null;
  activeRoute: AStarResult;
  rejectedCount: number;
  lastRejectReason: string | null;
  headingMismatchDeg?: number | null;
  wrongDirection?: boolean;
}

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;
const FALLBACK_METERS_PER_UNIT = 0.55;

export const GPS_MAX_ACCURACY_METERS = 65;
export const GPS_HIGH_ACCURACY_METERS = 35;
export const GPS_MIN_DISPLACEMENT_METERS = 2.5;
export const GPS_MAX_WALK_SPEED_MPS = 4.5;
export const OFF_ROUTE_THRESHOLD_METERS = 18;
export const OFF_ROUTE_HYSTERESIS_COUNT = 3;
export const ARRIVAL_DISTANCE_METERS = 12;

export const RECOMMENDED_ANCHOR_SLUGS = [
  'ait-main-entrance',
  'administrative-block',
  'back-gate',
  'jct-roundabout-ra',
  'boys-junior-hostel',
];

function isValidLatLng(lat: number | null | undefined, lng: number | null | undefined): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

/**
 * Great-circle Haversine distance in meters between two real GPS coordinates.
 */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/**
 * Compass bearing [0, 360) from point 1 to point 2 in WGS84 degrees.
 */
export function geoBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dLambda = (lng2 - lng1) * DEG_TO_RAD;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function latLngToLocalMeters(
  lat: number,
  lng: number,
  originLat: number,
  originLng: number,
): { east: number; north: number } {
  const cosLat = Math.cos(originLat * DEG_TO_RAD);
  return {
    east: (lng - originLng) * DEG_TO_RAD * EARTH_RADIUS_M * cosLat,
    north: (lat - originLat) * DEG_TO_RAD * EARTH_RADIUS_M,
  };
}

/** Solve 3x3 linear system A * sol = b using Gaussian elimination with partial pivoting. */
function solve3x3(A: number[][], b: number[]): number[] | null {
  const M = [
    [A[0][0], A[0][1], A[0][2], b[0]],
    [A[1][0], A[1][1], A[1][2], b[1]],
    [A[2][0], A[2][1], A[2][2], b[2]],
  ];

  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let row = col + 1; row < 3; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
    }
    if (Math.abs(M[pivot][col]) < 1e-8) return null;
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const div = M[col][col];
    for (let j = col; j < 4; j++) M[col][j] /= div;
    for (let row = 0; row < 3; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j < 4; j++) M[row][j] -= factor * M[col][j];
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

/**
 * Builds a strictly real GPS-to-blueprint calibration strictly from database nodes
 * that have verified non-null latitude & longitude. Never fabricates anchor coordinates.
 */
export function buildGpsCalibration(locations: CampusLocation[]): GpsCalibration {
  const anchors = locations.filter((l) => isValidLatLng(l.latitude, l.longitude));
  const anchorSlugs = new Set(anchors.map((a) => a.slug));
  const missingRecommendedAnchors = RECOMMENDED_ANCHOR_SLUGS
    .filter((slug) => !anchorSlugs.has(slug))
    .map((slug) => locations.find((l) => l.slug === slug)?.name ?? slug);

  if (anchors.length < 2) {
    return {
      calibrated: false,
      mode: 'needs_anchors',
      anchorCount: anchors.length,
      anchorNames: anchors.map((a) => a.name),
      originLat: 0,
      originLng: 0,
      eToX: 0,
      nToX: 0,
      tX: 0,
      eToY: 0,
      nToY: 0,
      tY: 0,
      metersPerUnit: FALLBACK_METERS_PER_UNIT,
      rmsErrorMeters: null,
      missingRecommendedAnchors,
    };
  }

  const originLat = anchors.reduce((sum, a) => sum + a.latitude!, 0) / anchors.length;
  const originLng = anchors.reduce((sum, a) => sum + a.longitude!, 0) / anchors.length;
  const samples = anchors.map((a) => ({
    ...latLngToLocalMeters(a.latitude!, a.longitude!, originLat, originLng),
    x: a.x,
    y: a.y,
  }));

  // Guard against degenerate anchors stacked on the exact same GPS spot
  let maxPairMeters = 0;
  for (let i = 0; i < samples.length; i++) {
    for (let j = i + 1; j < samples.length; j++) {
      const d = Math.hypot(samples[i].east - samples[j].east, samples[i].north - samples[j].north);
      if (d > maxPairMeters) maxPairMeters = d;
    }
  }
  if (maxPairMeters < 10) {
    return {
      calibrated: false,
      mode: 'needs_anchors',
      anchorCount: anchors.length,
      anchorNames: anchors.map((a) => a.name),
      originLat,
      originLng,
      eToX: 0,
      nToX: 0,
      tX: 0,
      eToY: 0,
      nToY: 0,
      tY: 0,
      metersPerUnit: FALLBACK_METERS_PER_UNIT,
      rmsErrorMeters: null,
      missingRecommendedAnchors,
    };
  }

  // Try full 2D affine least-squares when 3+ anchors exist
  if (samples.length >= 3) {
    let sEE = 0;
    let sEN = 0;
    let sE = 0;
    let sNN = 0;
    let sN = 0;
    const s1 = samples.length;
    let sEX = 0;
    let sNX = 0;
    let sX = 0;
    let sEY = 0;
    let sNY = 0;
    let sY = 0;

    for (const p of samples) {
      sEE += p.east * p.east;
      sEN += p.east * p.north;
      sE += p.east;
      sNN += p.north * p.north;
      sN += p.north;
      sEX += p.east * p.x;
      sNX += p.north * p.x;
      sX += p.x;
      sEY += p.east * p.y;
      sNY += p.north * p.y;
      sY += p.y;
    }

    const normal = [
      [sEE, sEN, sE],
      [sEN, sNN, sN],
      [sE, sN, s1],
    ];
    const solX = solve3x3(normal, [sEX, sNX, sX]);
    const solY = solve3x3(normal, [sEY, sNY, sY]);

    if (solX && solY) {
      const [eToX, nToX, tX] = solX;
      const [eToY, nToY, tY] = solY;
      const det = Math.abs(eToX * nToY - nToX * eToY);
      if (det > 1e-6) {
        // Compute average scale (meters per SVG unit) from Jacobian columns
        const unitsPerMeter =
          (Math.hypot(eToX, eToY) + Math.hypot(nToX, nToY)) / 2;
        const metersPerUnit = unitsPerMeter > 1e-6 ? 1 / unitsPerMeter : FALLBACK_METERS_PER_UNIT;

        const sqErr = samples.reduce((sum, p) => {
          const px = eToX * p.east + nToX * p.north + tX;
          const py = eToY * p.east + nToY * p.north + tY;
          return sum + ((px - p.x) * metersPerUnit) ** 2 + ((py - p.y) * metersPerUnit) ** 2;
        }, 0);

        return {
          calibrated: true,
          mode: 'affine',
          anchorCount: anchors.length,
          anchorNames: anchors.map((a) => a.name),
          originLat,
          originLng,
          eToX,
          nToX,
          tX,
          eToY,
          nToY,
          tY,
          metersPerUnit,
          rmsErrorMeters: Math.round(Math.sqrt(sqErr / samples.length) * 10) / 10,
          missingRecommendedAnchors,
        };
      }
    }
  }

  // Fallback: exact 2-anchor similarity transform (rotation + uniform scale + translation)
  // Pick the farthest pair for numerical stability
  let idxA = 0;
  let idxB = 1;
  let bestDist = -1;
  for (let i = 0; i < samples.length; i++) {
    for (let j = i + 1; j < samples.length; j++) {
      const d = Math.hypot(samples[i].east - samples[j].east, samples[i].north - samples[j].north);
      if (d > bestDist) {
        bestDist = d;
        idxA = i;
        idxB = j;
      }
    }
  }

  const a = samples[idxA];
  const b = samples[idxB];
  const dE = b.east - a.east;
  const dN = b.north - a.north;
  const dX = b.x - a.x;
  const dY = b.y - a.y;
  const denom = dE * dE + dN * dN;
  const cosTerm = (dE * dX + dN * dY) / denom;
  const sinTerm = (dE * dY - dN * dX) / denom;
  // Similarity: X = cosTerm*E - sinTerm*N + tX, Y = sinTerm*E + cosTerm*N + tY
  const eToX = cosTerm;
  const nToX = -sinTerm;
  const eToY = sinTerm;
  const nToY = cosTerm;
  const tX = a.x - (eToX * a.east + nToX * a.north);
  const tY = a.y - (eToY * a.east + nToY * a.north);
  const unitsPerMeter = Math.hypot(cosTerm, sinTerm);
  const metersPerUnit = unitsPerMeter > 1e-6 ? 1 / unitsPerMeter : FALLBACK_METERS_PER_UNIT;

  const sqErr = samples.reduce((sum, p) => {
    const px = eToX * p.east + nToX * p.north + tX;
    const py = eToY * p.east + nToY * p.north + tY;
    return sum + ((px - p.x) * metersPerUnit) ** 2 + ((py - p.y) * metersPerUnit) ** 2;
  }, 0);

  return {
    calibrated: true,
    mode: 'similarity',
    anchorCount: anchors.length,
    anchorNames: anchors.map((a) => a.name),
    originLat,
    originLng,
    eToX,
    nToX,
    tX,
    eToY,
    nToY,
    tY,
    metersPerUnit,
    rmsErrorMeters: Math.round(Math.sqrt(sqErr / samples.length) * 10) / 10,
    missingRecommendedAnchors,
  };
}

export function projectGpsToBlueprint(
  lat: number,
  lng: number,
  calibration: GpsCalibration,
): BlueprintPoint | null {
  if (!calibration.calibrated || !isValidLatLng(lat, lng)) return null;
  const { east, north } = latLngToLocalMeters(lat, lng, calibration.originLat, calibration.originLng);
  return {
    x: calibration.eToX * east + calibration.nToX * north + calibration.tX,
    y: calibration.eToY * east + calibration.nToY * north + calibration.tY,
  };
}

/**
 * Inverse projection from blueprint SVG coordinates (x, y) back to real WGS84 { lat, lng }.
 * Returns null honestly when the campus has fewer than 2 valid GPS anchor coordinates.
 */
export function projectBlueprintToGps(
  x: number,
  y: number,
  calibration: GpsCalibration,
): { lat: number; lng: number } | null {
  if (!calibration.calibrated) return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

  const det = calibration.eToX * calibration.nToY - calibration.nToX * calibration.eToY;
  if (Math.abs(det) < 1e-8) return null;

  const dx = x - calibration.tX;
  const dy = y - calibration.tY;
  const east = (calibration.nToY * dx - calibration.nToX * dy) / det;
  const north = (-calibration.eToY * dx + calibration.eToX * dy) / det;

  const cosLat = Math.cos(calibration.originLat * DEG_TO_RAD);
  if (Math.abs(cosLat) < 1e-6) return null;

  const lat = calibration.originLat + north / (DEG_TO_RAD * EARTH_RADIUS_M);
  const lng = calibration.originLng + east / (DEG_TO_RAD * EARTH_RADIUS_M * cosLat);
  if (!isValidLatLng(lat, lng)) return null;
  return { lat, lng };
}

/**
 * Filter & exponentially smooth raw mobile GPS updates to eliminate jitter and bad cell-tower fixes.
 */
export function filterGpsFix(
  raw: RawGpsFix,
  prevAccepted: FilteredGpsFix | null,
  calibration: GpsCalibration,
  maxAccuracyMeters = GPS_MAX_ACCURACY_METERS,
): FilteredGpsFix {
  if (!isValidLatLng(raw.latitude, raw.longitude)) {
    return {
      ...raw,
      blueprintX: 0,
      blueprintY: 0,
      isAccepted: false,
      rejectReason: 'Invalid GPS coordinates',
    };
  }

  if (!Number.isFinite(raw.accuracyMeters) || raw.accuracyMeters <= 0 || raw.accuracyMeters > maxAccuracyMeters) {
    return {
      ...raw,
      blueprintX: 0,
      blueprintY: 0,
      isAccepted: false,
      rejectReason: `Accuracy ±${Math.round(raw.accuracyMeters)}m exceeds ${maxAccuracyMeters}m limit`,
    };
  }

  if (!calibration.calibrated) {
    return {
      ...raw,
      blueprintX: 0,
      blueprintY: 0,
      isAccepted: false,
      rejectReason: 'Campus GPS anchor calibration required in Admin Studio',
    };
  }

  const projected = projectGpsToBlueprint(raw.latitude, raw.longitude, calibration);
  if (!projected) {
    return {
      ...raw,
      blueprintX: 0,
      blueprintY: 0,
      isAccepted: false,
      rejectReason: 'Unable to project GPS onto blueprint',
    };
  }

  // Reject fixes far outside the campus bounding envelope (e.g. > 600m from blueprint edge)
  const margin = 600 / Math.max(0.1, calibration.metersPerUnit);
  if (
    projected.x < -margin ||
    projected.x > 1000 + margin ||
    projected.y < -margin ||
    projected.y > 700 + margin
  ) {
    return {
      ...raw,
      blueprintX: projected.x,
      blueprintY: projected.y,
      isAccepted: false,
      rejectReason: 'GPS fix is outside AIT campus boundary',
    };
  }

  if (prevAccepted) {
    const dtSec = Math.max(0.5, (raw.timestamp - prevAccepted.timestamp) / 1000);
    const movedMeters = haversineMeters(
      prevAccepted.latitude,
      prevAccepted.longitude,
      raw.latitude,
      raw.longitude,
    );
    const impliedSpeed = movedMeters / dtSec;

    if (impliedSpeed > GPS_MAX_WALK_SPEED_MPS && movedMeters > 12) {
      return {
        ...raw,
        blueprintX: projected.x,
        blueprintY: projected.y,
        isAccepted: false,
        rejectReason: `GPS jump rejected (${impliedSpeed.toFixed(1)} m/s)`,
      };
    }

    const accuracyImprovedMuch = raw.accuracyMeters + 6 < prevAccepted.accuracyMeters;
    if (movedMeters < GPS_MIN_DISPLACEMENT_METERS && !accuracyImprovedMuch) {
      return {
        ...raw,
        blueprintX: prevAccepted.blueprintX,
        blueprintY: prevAccepted.blueprintY,
        isAccepted: false,
        rejectReason: `Within ${GPS_MIN_DISPLACEMENT_METERS}m deadband (jitter suppressed)`,
      };
    }

    // Weight newer fix stronger when it has tighter accuracy
    const accRatio = prevAccepted.accuracyMeters / (prevAccepted.accuracyMeters + raw.accuracyMeters);
    const alpha = Math.max(0.35, Math.min(0.85, accRatio));
    const smoothLat = prevAccepted.latitude + (raw.latitude - prevAccepted.latitude) * alpha;
    const smoothLng = prevAccepted.longitude + (raw.longitude - prevAccepted.longitude) * alpha;
    const smoothPt = projectGpsToBlueprint(smoothLat, smoothLng, calibration) ?? projected;
    const derivedHeading =
      raw.headingDeg != null && Number.isFinite(raw.headingDeg)
        ? ((raw.headingDeg % 360) + 360) % 360
        : movedMeters >= 3
          ? Math.round(geoBearingDeg(prevAccepted.latitude, prevAccepted.longitude, raw.latitude, raw.longitude))
          : prevAccepted.headingDeg ?? null;

    return {
      ...raw,
      latitude: smoothLat,
      longitude: smoothLng,
      headingDeg: derivedHeading,
      blueprintX: smoothPt.x,
      blueprintY: smoothPt.y,
      isAccepted: true,
    };
  }

  return {
    ...raw,
    blueprintX: projected.x,
    blueprintY: projected.y,
    isAccepted: true,
  };
}

function projectPointOntoSegment(
  pt: BlueprintPoint,
  a: BlueprintPoint,
  b: BlueprintPoint,
): { snapped: BlueprintPoint; t: number; distUnits: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return {
      snapped: { x: a.x, y: a.y },
      t: 0,
      distUnits: Math.hypot(pt.x - a.x, pt.y - a.y),
    };
  }
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  const sx = a.x + dx * t;
  const sy = a.y + dy * t;
  return {
    snapped: { x: sx, y: sy },
    t,
    distUnits: Math.hypot(pt.x - sx, pt.y - sy),
  };
}

/**
 * Matches a blueprint point strictly onto the nearest walkable, non-restricted road or walkway segment.
 * Non-walkable lawns, gardens, playgrounds, and tree plantations are never matched as roads.
 */
export function matchPositionToRoadNetwork(
  pt: BlueprintPoint,
  locations: CampusLocation[],
  pathways: PathwayEdge[],
  metersPerUnit = FALLBACK_METERS_PER_UNIT,
): RoadMatchResult | null {
  const locMap = new Map(locations.map((l) => [l.id, l]));
  let best: RoadMatchResult | null = null;

  for (const edge of pathways) {
    if (edge.restricted) continue;
    const fromNode = locMap.get(edge.fromLocationId);
    const toNode = locMap.get(edge.toLocationId);
    if (!fromNode || !toNode || !fromNode.walkable || !toNode.walkable) continue;

    const proj = projectPointOntoSegment(pt, fromNode, toNode);
    const distanceMeters = proj.distUnits * metersPerUnit;
    if (!best || distanceMeters < best.distanceMeters) {
      best = {
        edge,
        fromNode,
        toNode,
        snappedPoint: proj.snapped,
        t: proj.t,
        distanceMeters: Math.round(distanceMeters * 10) / 10,
      };
    }
  }

  return best;
}

/**
 * Projects a live blueprint point onto the active A* route polyline, splitting it cleanly
 * into travelled path vs remaining path and calculating live covered/remaining meters.
 */
export function computeRouteProgress(
  pt: BlueprintPoint,
  route: AStarResult,
  metersPerUnit = FALLBACK_METERS_PER_UNIT,
): RouteProgressResult | null {
  if (!route.found || route.nodes.length === 0) return null;

  if (route.nodes.length === 1) {
    const only = route.nodes[0];
    const offM = Math.hypot(pt.x - only.x, pt.y - only.y) * metersPerUnit;
    return {
      segmentIndex: 0,
      segmentT: 1,
      snappedPoint: { x: only.x, y: only.y },
      offRouteDistanceMeters: Math.round(offM * 10) / 10,
      coveredMeters: 0,
      remainingMeters: 0,
      travelledCoords: [{ x: only.x, y: only.y }],
      remainingCoords: [{ x: only.x, y: only.y }],
      nearestNodeOnRoute: only,
    };
  }

  let bestSeg = 0;
  let bestT = 0;
  let bestSnapped: BlueprintPoint = { x: route.nodes[0].x, y: route.nodes[0].y };
  let bestDistM = Infinity;

  for (let i = 0; i < route.edges.length; i++) {
    const a = route.nodes[i];
    const b = route.nodes[i + 1];
    const proj = projectPointOntoSegment(pt, a, b);
    const distM = proj.distUnits * metersPerUnit;
    if (distM < bestDistM) {
      bestDistM = distM;
      bestSeg = i;
      bestT = proj.t;
      bestSnapped = proj.snapped;
    }
  }

  let coveredMeters = 0;
  let remainingMeters = 0;
  for (let i = 0; i < route.edges.length; i++) {
    const segLen = route.edges[i].distanceMeters;
    if (i < bestSeg) coveredMeters += segLen;
    else if (i === bestSeg) {
      coveredMeters += segLen * bestT;
      remainingMeters += segLen * (1 - bestT);
    } else {
      remainingMeters += segLen;
    }
  }

  const travelledCoords: BlueprintPoint[] = route.nodes
    .slice(0, bestSeg + 1)
    .map((n) => ({ x: n.x, y: n.y }));
  travelledCoords.push(bestSnapped);

  const remainingCoords: BlueprintPoint[] = [
    bestSnapped,
    ...route.nodes.slice(bestSeg + 1).map((n) => ({ x: n.x, y: n.y })),
  ];

  const nearestNodeOnRoute =
    bestT <= 0.5 ? route.nodes[bestSeg] : route.nodes[bestSeg + 1];

  return {
    segmentIndex: bestSeg,
    segmentT: bestT,
    snappedPoint: bestSnapped,
    offRouteDistanceMeters: Math.round(bestDistM * 10) / 10,
    coveredMeters: Math.round(coveredMeters),
    remainingMeters: Math.max(0, Math.round(remainingMeters)),
    travelledCoords,
    remainingCoords,
    nearestNodeOnRoute,
  };
}

function formatTurnVerb(turn: TurnInstructionType): string {
  switch (turn) {
    case 'left':
      return 'Turn left';
    case 'slight-left':
      return 'Keep slight left';
    case 'sharp-left':
      return 'Make a sharp left';
    case 'right':
      return 'Turn right';
    case 'slight-right':
      return 'Keep slight right';
    case 'sharp-right':
      return 'Make a sharp right';
    case 'uturn':
      return 'Turn around';
    default:
      return 'Continue straight';
  }
}

/**
 * Generates Google Maps-style pedestrian walking instruction from the live route progress.
 * Combines straight segments ahead until the next real turn or destination.
 */
export function buildGoogleMapsInstruction(
  route: AStarResult,
  progress: RouteProgressResult | null,
  isArrived = false,
): NavInstruction {
  const dest = route.nodes[route.nodes.length - 1];
  if (!route.found || !dest || route.edges.length === 0) {
    return {
      type: 'arrive',
      primaryText: dest ? `You have reached ${dest.name}` : 'No active route',
      secondaryText: '',
      distanceToTurnMeters: 0,
      targetNodeName: dest?.name ?? '',
      isArrival: Boolean(dest),
    };
  }

  if (isArrived || (progress && progress.remainingMeters <= ARRIVAL_DISTANCE_METERS)) {
    return {
      type: 'arrive',
      primaryText: `You have reached ${dest.name}`,
      secondaryText: 'Destination arrived via campus walkway',
      distanceToTurnMeters: 0,
      targetNodeName: dest.name,
      isArrival: true,
    };
  }

  const startIdx = progress ? progress.segmentIndex : 0;
  const startT = progress ? progress.segmentT : 0;

  let distUntilTurn = route.edges[startIdx].distanceMeters * (1 - startT);
  const currentBearing = computeBearingDeg(route.nodes[startIdx], route.nodes[startIdx + 1]);
  let nextTurn: TurnInstructionType = 'straight';
  let turnNode: CampusLocation | null = null;
  let afterTurnNode: CampusLocation | null = null;

  let turnIndex = -1;
  for (let i = startIdx + 1; i < route.edges.length; i++) {
    const segBearing = computeBearingDeg(route.nodes[i], route.nodes[i + 1]);
    const prevBearing = computeBearingDeg(route.nodes[i - 1], route.nodes[i]);
    const delta = normalizeAngleDelta(segBearing - prevBearing);
    const classified = classifyTurnDirection(prevBearing, segBearing, false);

    if (Math.abs(delta) > 22 && classified !== 'straight') {
      nextTurn = classified;
      turnNode = route.nodes[i];
      afterTurnNode = route.nodes[i + 1];
      turnIndex = i;
      break;
    }
    distUntilTurn += route.edges[i].distanceMeters;
  }

  // Find the follow-up turn for the compact "Then <icon>" preview chip
  let nextTurnPreview: NextTurnPreview | null = null;
  const searchFrom = turnIndex >= 0 ? turnIndex + 1 : startIdx + 1;
  let distAfterFirst = 0;
  for (let i = searchFrom; i < route.edges.length; i++) {
    if (i > searchFrom) distAfterFirst += route.edges[i - 1].distanceMeters;
    const segBearing = computeBearingDeg(route.nodes[i], route.nodes[i + 1]);
    const prevBearing = computeBearingDeg(route.nodes[i - 1], route.nodes[i]);
    const delta = normalizeAngleDelta(segBearing - prevBearing);
    const classified = classifyTurnDirection(prevBearing, segBearing, i === route.edges.length - 1);
    if (Math.abs(delta) > 22 && classified !== 'straight' && classified !== 'arrive') {
      nextTurnPreview = {
        type: classified,
        label: route.nodes[i].name,
        distanceMeters: Math.max(1, Math.round(distAfterFirst)),
      };
      break;
    }
  }

  const roundedDist = Math.max(1, Math.round(distUntilTurn));
  const headingLabel = route.nodes[Math.min(startIdx + 1, route.nodes.length - 1)]?.name ?? dest.name;

  // No upcoming turn — straight walk to destination
  if (!turnNode) {
    if (roundedDist <= 15) {
      return {
        type: 'arrive',
        primaryText: `${dest.name} ahead`,
        secondaryText: `${roundedDist} m · Follow the dotted blue walkway`,
        distanceToTurnMeters: roundedDist,
        targetNodeName: dest.name,
        isArrival: false,
        nextTurnPreview: null,
      };
    }
    return {
      type: 'straight',
      primaryText: 'Go straight',
      secondaryText: `toward ${dest.name} · ${roundedDist} m`,
      distanceToTurnMeters: roundedDist,
      targetNodeName: dest.name,
      isArrival: false,
      nextTurnPreview: { type: 'arrive', label: dest.name, distanceMeters: roundedDist },
    };
  }

  const turnVerb = formatTurnVerb(nextTurn);
  if (roundedDist <= 12) {
    return {
      type: nextTurn,
      primaryText: `${turnVerb}`,
      secondaryText: `at ${turnNode.name}${afterTurnNode ? ` toward ${afterTurnNode.name}` : ''}`,
      distanceToTurnMeters: roundedDist,
      targetNodeName: turnNode.name,
      isArrival: false,
      nextTurnPreview,
    };
  }

  if (roundedDist <= 55) {
    return {
      type: nextTurn,
      primaryText: `${turnVerb} in ${roundedDist} m`,
      secondaryText: `at ${turnNode.name}${afterTurnNode ? ` toward ${afterTurnNode.name}` : ''}`,
      distanceToTurnMeters: roundedDist,
      targetNodeName: turnNode.name,
      isArrival: false,
      nextTurnPreview,
    };
  }

  return {
    type: 'straight',
    primaryText: 'Go straight',
    secondaryText: `toward ${turnNode.name} · ${roundedDist} m`,
    distanceToTurnMeters: roundedDist,
    targetNodeName: turnNode.name,
    isArrival: false,
    nextTurnPreview: {
      type: nextTurn,
      label: afterTurnNode?.name ?? turnNode.name,
      distanceMeters: roundedDist,
    },
  };
}

export function createInitialLiveNavState(
  initialRoute: AStarResult,
  calibration: GpsCalibration,
): LiveNavState {
  const startNode = initialRoute.nodes[0] ?? null;
  const remaining = Math.round(initialRoute.totalDistanceMeters);
  return {
    status: calibration.calibrated ? 'acquiring' : 'uncalibrated',
    lastRawFix: null,
    lastAcceptedFix: null,
    livePosition: startNode
      ? {
          x: startNode.x,
          y: startNode.y,
          headingDeg: null,
          accuracyMeters: null,
          source: 'camera',
        }
      : null,
    currentRoadMatch: null,
    routeProgress: startNode
      ? computeRouteProgress({ x: startNode.x, y: startNode.y }, initialRoute, calibration.metersPerUnit)
      : null,
    instruction: buildGoogleMapsInstruction(initialRoute, null, false),
    remainingDistanceMeters: remaining,
    etaSeconds: Math.round(remaining / DEFAULT_WALKING_SPEED_MPS),
    offRouteStreak: 0,
    rerouteCount: 0,
    lastVerifiedLandmarkName: null,
    activeRoute: initialRoute,
    rejectedCount: 0,
    lastRejectReason: null,
  };
}

/**
 * Processes a real mobile GPS fix into updated navigation state with accuracy filtering,
 * road matching, off-route hysteresis, and automatic A* rerouting.
 */
export function applyRealGpsUpdate(
  prev: LiveNavState,
  rawFix: RawGpsFix,
  locations: CampusLocation[],
  pathways: PathwayEdge[],
  destinationId: number,
  calibration: GpsCalibration,
  accessibleOnly: boolean,
): LiveNavState {
  if (prev.status === 'arrived') return { ...prev, lastRawFix: rawFix };

  if (!calibration.calibrated) {
    return {
      ...prev,
      status: 'uncalibrated',
      lastRawFix: rawFix,
      lastRejectReason: 'Add real GPS anchor points in Admin Studio to enable live GPS map projection.',
    };
  }

  const filtered = filterGpsFix(rawFix, prev.lastAcceptedFix, calibration);
  if (!filtered.isAccepted) {
    const isPoorAccuracy = rawFix.accuracyMeters > GPS_MAX_ACCURACY_METERS;
    return {
      ...prev,
      status: isPoorAccuracy ? 'poor_accuracy' : prev.status === 'acquiring' ? 'acquiring' : prev.status,
      lastRawFix: rawFix,
      rejectedCount: prev.rejectedCount + 1,
      lastRejectReason: filtered.rejectReason ?? 'GPS update ignored',
    };
  }

  const livePt: BlueprintPoint = { x: filtered.blueprintX, y: filtered.blueprintY };
  const roadMatch = matchPositionToRoadNetwork(livePt, locations, pathways, calibration.metersPerUnit);
  const progress = computeRouteProgress(livePt, prev.activeRoute, calibration.metersPerUnit);

  const destLoc = locations.find((l) => l.id === destinationId) ?? null;
  const distToDestM = destLoc
    ? Math.hypot(livePt.x - destLoc.x, livePt.y - destLoc.y) * calibration.metersPerUnit
    : Infinity;

  // Genuine arrival strictly requires close GPS proximity with good accuracy
  if (
    destLoc &&
    filtered.accuracyMeters <= GPS_HIGH_ACCURACY_METERS &&
    distToDestM <= ARRIVAL_DISTANCE_METERS
  ) {
    const arrivalProgress = computeRouteProgress({ x: destLoc.x, y: destLoc.y }, prev.activeRoute, calibration.metersPerUnit);
    return {
      ...prev,
      status: 'arrived',
      lastRawFix: rawFix,
      lastAcceptedFix: filtered,
      livePosition: {
        x: destLoc.x,
        y: destLoc.y,
        headingDeg: filtered.headingDeg ?? null,
        accuracyMeters: Math.round(filtered.accuracyMeters),
        source: 'gps',
      },
      currentRoadMatch: roadMatch,
      routeProgress: arrivalProgress,
      instruction: buildGoogleMapsInstruction(prev.activeRoute, arrivalProgress, true),
      remainingDistanceMeters: 0,
      etaSeconds: 0,
      offRouteStreak: 0,
      lastRejectReason: null,
    };
  }

  // Hysteresis off-route check: ignore noisy single fixes so GPS jitter never triggers false reroutes
  const isHighAccuracy = filtered.accuracyMeters <= GPS_HIGH_ACCURACY_METERS;
  const isFarOffRoute = (progress?.offRouteDistanceMeters ?? 0) > OFF_ROUTE_THRESHOLD_METERS;
  const nextOffRouteStreak = isHighAccuracy && isFarOffRoute ? prev.offRouteStreak + 1 : 0;

  let activeRoute = prev.activeRoute;
  let nextProgress = progress;
  let nextStatus: LiveNavState['status'] = 'tracking';
  let rerouteCount = prev.rerouteCount;

  if (nextOffRouteStreak >= OFF_ROUTE_HYSTERESIS_COUNT && roadMatch) {
    // Pick nearest walkable node on the matched road to reroute cleanly with A*
    const dFrom = Math.hypot(livePt.x - roadMatch.fromNode.x, livePt.y - roadMatch.fromNode.y);
    const dTo = Math.hypot(livePt.x - roadMatch.toNode.x, livePt.y - roadMatch.toNode.y);
    const rerouteStart = dFrom <= dTo ? roadMatch.fromNode : roadMatch.toNode;

    const recomputed = calculateAStarRoute(locations, pathways, rerouteStart.id, destinationId, {
      accessibleOnly,
      walkingSpeedMps: DEFAULT_WALKING_SPEED_MPS,
    });
    if (recomputed.found) {
      activeRoute = recomputed;
      nextProgress = computeRouteProgress(livePt, activeRoute, calibration.metersPerUnit);
      rerouteCount += 1;
      nextStatus = 'off_route';
    }
  }

  const walkSpeed =
    rawFix.speedMps != null && Number.isFinite(rawFix.speedMps) && rawFix.speedMps >= 0.5 && rawFix.speedMps <= 2.4
      ? rawFix.speedMps
      : DEFAULT_WALKING_SPEED_MPS;
  const remainingM = nextProgress?.remainingMeters ?? Math.round(activeRoute.totalDistanceMeters);
  const instruction = buildGoogleMapsInstruction(activeRoute, nextProgress, false);

  const routeSegIdx = Math.min(nextProgress?.segmentIndex ?? 0, Math.max(0, activeRoute.nodes.length - 2));
  const segBearing =
    activeRoute.nodes.length >= 2
      ? computeBearingDeg(activeRoute.nodes[routeSegIdx], activeRoute.nodes[routeSegIdx + 1])
      : null;
  const headingMismatchDeg =
    segBearing !== null && filtered.headingDeg != null && Number.isFinite(filtered.headingDeg)
      ? Math.round(Math.abs(normalizeAngleDelta(filtered.headingDeg - segBearing)))
      : null;
  const movingSpeed = rawFix.speedMps != null && Number.isFinite(rawFix.speedMps) ? rawFix.speedMps : 0;
  const wrongDirection = headingMismatchDeg !== null && headingMismatchDeg >= 115 && (movingSpeed >= 0.45 || isHighAccuracy);

  return {
    ...prev,
    status: nextStatus,
    lastRawFix: rawFix,
    lastAcceptedFix: filtered,
    livePosition: {
      x: nextStatus === 'off_route' ? livePt.x : nextProgress?.snappedPoint.x ?? livePt.x,
      y: nextStatus === 'off_route' ? livePt.y : nextProgress?.snappedPoint.y ?? livePt.y,
      headingDeg: filtered.headingDeg ?? null,
      accuracyMeters: Math.round(filtered.accuracyMeters),
      source: 'gps',
    },
    currentRoadMatch: roadMatch,
    routeProgress: nextProgress,
    headingMismatchDeg,
    wrongDirection,
    instruction:
      nextStatus === 'off_route'
        ? {
            ...instruction,
            secondaryText: `Route recalculated from ${roadMatch?.fromNode.name ?? 'current road'}`,
            isRerouting: true,
            wrongDirection: false,
          }
        : wrongDirection
          ? {
              ...instruction,
              wrongDirection: true,
              secondaryText: `Opposite heading (${headingMismatchDeg}°) — turn around toward ${instruction.targetNodeName}`,
            }
          : instruction,
    remainingDistanceMeters: remainingM,
    etaSeconds: Math.round(remainingM / walkSpeed),
    offRouteStreak: nextStatus === 'off_route' ? 0 : nextOffRouteStreak,
    rerouteCount,
    activeRoute,
    lastRejectReason: null,
  };
}

/**
 * Applies a verified local camera landmark recognition result as a real checkpoint anchor
 * (used when GPS is inaccurate or campus GPS anchors have not been entered yet).
 */
export function applyVerifiedCameraCheckpoint(
  prev: LiveNavState,
  verifiedLocationId: number,
  locations: CampusLocation[],
  pathways: PathwayEdge[],
  destinationId: number,
  calibration: GpsCalibration,
  accessibleOnly: boolean,
): LiveNavState {
  const loc = locations.find((l) => l.id === verifiedLocationId);
  if (!loc) return prev;

  if (verifiedLocationId === destinationId) {
    const arrivalProgress = computeRouteProgress({ x: loc.x, y: loc.y }, prev.activeRoute, calibration.metersPerUnit);
    return {
      ...prev,
      status: 'arrived',
      livePosition: {
        x: loc.x,
        y: loc.y,
        headingDeg: prev.livePosition?.headingDeg ?? null,
        accuracyMeters: null,
        source: 'camera',
      },
      routeProgress: arrivalProgress,
      instruction: buildGoogleMapsInstruction(prev.activeRoute, arrivalProgress, true),
      remainingDistanceMeters: 0,
      etaSeconds: 0,
      offRouteStreak: 0,
      lastVerifiedLandmarkName: loc.name,
      lastRejectReason: null,
    };
  }

  const onRoute = prev.activeRoute.nodes.some((n) => n.id === verifiedLocationId);
  let activeRoute = prev.activeRoute;
  let rerouteCount = prev.rerouteCount;
  let status: LiveNavState['status'] = calibration.calibrated ? 'tracking' : 'uncalibrated';

  if (!onRoute) {
    const recomputed = calculateAStarRoute(locations, pathways, verifiedLocationId, destinationId, {
      accessibleOnly,
      walkingSpeedMps: DEFAULT_WALKING_SPEED_MPS,
    });
    if (recomputed.found) {
      activeRoute = recomputed;
      rerouteCount += 1;
      status = 'off_route';
    }
  }

  const progress = computeRouteProgress({ x: loc.x, y: loc.y }, activeRoute, calibration.metersPerUnit);
  const remainingM = progress?.remainingMeters ?? Math.round(activeRoute.totalDistanceMeters);
  const instruction = buildGoogleMapsInstruction(activeRoute, progress, false);

  return {
    ...prev,
    status,
    livePosition: {
      x: loc.x,
      y: loc.y,
      headingDeg: prev.livePosition?.headingDeg ?? null,
      accuracyMeters: null,
      source: 'camera',
    },
    routeProgress: progress,
    instruction:
      !onRoute && rerouteCount > prev.rerouteCount
        ? {
            ...instruction,
            secondaryText: `Verified at ${loc.name} — route recalculated`,
            isRerouting: true,
          }
        : instruction,
    remainingDistanceMeters: remainingM,
    etaSeconds: Math.round(remainingM / DEFAULT_WALKING_SPEED_MPS),
    offRouteStreak: 0,
    rerouteCount,
    lastVerifiedLandmarkName: loc.name,
    activeRoute,
    lastRejectReason: null,
    wrongDirection: false,
    headingMismatchDeg: null,
  };
}

/**
 * Computes up to 2 genuinely walkable alternate campus routes by temporarily omitting
 * individual edges from the primary A* shortest path and running the existing A* solver.
 */
export function calculateAlternateAStarRoutes(
  locations: CampusLocation[],
  pathways: PathwayEdge[],
  primaryRoute: AStarResult,
  accessibleOnly: boolean,
  maxAlternates = 2,
): AlternateRouteOption[] {
  if (!primaryRoute.found || primaryRoute.edges.length < 2) return [];
  const startId = primaryRoute.nodes[0].id;
  const endId = primaryRoute.nodes[primaryRoute.nodes.length - 1].id;
  const primarySig = primaryRoute.nodes.map((n) => n.id).join('-');
  const seen = new Set<string>([primarySig]);
  const results: AlternateRouteOption[] = [];

  for (let i = 0; i < primaryRoute.edges.length && results.length < maxAlternates; i++) {
    const blockedId = primaryRoute.edges[i].id;
    const candidateEdges = pathways.filter((e) => e.id !== blockedId);
    const alt = calculateAStarRoute(locations, candidateEdges, startId, endId, {
      accessibleOnly,
      walkingSpeedMps: DEFAULT_WALKING_SPEED_MPS,
    });
    if (!alt.found) continue;
    const sig = alt.nodes.map((n) => n.id).join('-');
    if (seen.has(sig)) continue;
    seen.add(sig);

    const extraDistanceMeters = Math.round(alt.totalDistanceMeters - primaryRoute.totalDistanceMeters);
    if (extraDistanceMeters > Math.max(220, primaryRoute.totalDistanceMeters * 0.95)) continue;
    const extraSeconds = Math.max(0, alt.estimatedDurationSec - primaryRoute.estimatedDurationSec);
    const extraMins = Math.round(extraSeconds / 60);
    const label =
      extraMins >= 1
        ? `${extraMins} min slower`
        : extraDistanceMeters > 8
          ? `+${extraDistanceMeters} m`
          : 'Similar ETA';

    results.push({
      route: alt,
      extraDistanceMeters,
      extraSeconds,
      label,
    });
  }

  return results.sort((a, b) => a.extraDistanceMeters - b.extraDistanceMeters);
}

/**
 * Honestly reports which positioning sensors the current browser supports.
 * Never claims raw Wi-Fi SSID/RSSI scanning is available in standard web browsers.
 */
export function detectHybridSensorCapabilities(): HybridSensorCapabilities {
  const hasNav = typeof navigator !== 'undefined';
  const hasWin = typeof window !== 'undefined';
  return {
    geolocation: hasNav && 'geolocation' in navigator,
    camera: hasNav && Boolean(navigator.mediaDevices?.getUserMedia),
    compass: hasWin && ('DeviceOrientationEvent' in window),
    motion: hasWin && ('DeviceMotionEvent' in window),
    bluetoothBle: hasNav && 'bluetooth' in navigator,
    rawWifiScanSupported: false,
  };
}

/**
 * Estimates honest confidence percentage (0–100) for the current hybrid position fix.
 */
export function computeHybridConfidence(navState: LiveNavState, calibrated: boolean): {
  confidence: number;
  label: string;
} {
  if (navState.livePosition?.source === 'camera' && navState.lastVerifiedLandmarkName) {
    return { confidence: 92, label: 'Verified landmark' };
  }
  if (!calibrated) {
    return { confidence: navState.lastRawFix ? 25 : 0, label: navState.lastRawFix ? 'GPS needs anchors' : 'No fix yet' };
  }
  if (navState.lastAcceptedFix) {
    const acc = navState.lastAcceptedFix.accuracyMeters;
    const score = Math.max(30, Math.min(96, Math.round(100 - acc * 1.15)));
    return {
      confidence: score,
      label: acc <= 15 ? 'High-accuracy GPS' : acc <= 35 ? 'Outdoor GPS' : 'Balanced signal',
    };
  }
  if (navState.lastRawFix) {
    return { confidence: 20, label: `Weak signal (±${Math.round(navState.lastRawFix.accuracyMeters)}m)` };
  }
  return { confidence: 0, label: 'Acquiring position' };
}
