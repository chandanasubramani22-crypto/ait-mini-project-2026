import type {
  AStarResult,
  CampusLocation,
  PathwayEdge,
  RouteStep,
  TurnInstructionType,
} from './types.ts';

/**
 * Calibrated map-unit-to-meter conversion scale.
 * Kept strictly admissible (never overestimates true edge distance) so A* remains optimal.
 * Our campus grid spans 1000 x 700 units (~550m x 385m campus footprint => ~0.55m/unit).
 * Using 0.50m/unit guarantees h(n) <= actual walking distance along edges.
 */
export const MAP_UNIT_TO_METERS_ADMISSIBLE = 0.5;
export const DEFAULT_WALKING_SPEED_MPS = 1.25; // ~4.5 km/h campus walking speed

interface HeapItem {
  id: number;
  fScore: number;
}

export class MinPriorityQueue {
  private heap: HeapItem[] = [];

  get size(): number {
    return this.heap.length;
  }

  push(item: HeapItem): void {
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1);
  }

  pop(): HeapItem | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(index: number): void {
    let idx = index;
    while (idx > 0) {
      const parentIdx = Math.floor((idx - 1) / 2);
      if (this.heap[parentIdx].fScore <= this.heap[idx].fScore) break;
      const tmp = this.heap[parentIdx];
      this.heap[parentIdx] = this.heap[idx];
      this.heap[idx] = tmp;
      idx = parentIdx;
    }
  }

  private sinkDown(index: number): void {
    let idx = index;
    const len = this.heap.length;
    while (true) {
      const left = 2 * idx + 1;
      const right = 2 * idx + 2;
      let smallest = idx;

      if (left < len && this.heap[left].fScore < this.heap[smallest].fScore) {
        smallest = left;
      }
      if (right < len && this.heap[right].fScore < this.heap[smallest].fScore) {
        smallest = right;
      }
      if (smallest === idx) break;
      const tmp = this.heap[idx];
      this.heap[idx] = this.heap[smallest];
      this.heap[smallest] = tmp;
      idx = smallest;
    }
  }
}

export function euclideanHeuristicMeters(a: CampusLocation, b: CampusLocation): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.hypot(dx, dy) * MAP_UNIT_TO_METERS_ADMISSIBLE;
}

/**
 * Computes compass bearing in degrees [0, 360) where 0 = North (-Y on SVG map), 90 = East (+X).
 */
export function computeBearingDeg(from: CampusLocation, to: CampusLocation): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  // North is -Y in SVG space
  const rad = Math.atan2(dx, -dy);
  return ((rad * 180) / Math.PI + 360) % 360;
}

export function normalizeAngleDelta(deltaDeg: number): number {
  let d = ((deltaDeg + 180) % 360 + 360) % 360 - 180;
  if (d < -180) d += 360;
  return d;
}

export function classifyTurnDirection(
  prevBearingDeg: number | null,
  nextBearingDeg: number,
  isLastStep: boolean,
): TurnInstructionType {
  if (prevBearingDeg === null) {
    return 'start';
  }
  const delta = normalizeAngleDelta(nextBearingDeg - prevBearingDeg);
  if (Math.abs(delta) <= 22) return isLastStep ? 'arrive' : 'straight';
  if (delta > 22 && delta <= 55) return 'slight-right';
  if (delta > 55 && delta <= 125) return 'right';
  if (delta > 125 && delta < 160) return 'sharp-right';
  if (delta < -22 && delta >= -55) return 'slight-left';
  if (delta < -55 && delta >= -125) return 'left';
  if (delta < -125 && delta > -160) return 'sharp-left';
  return 'uturn';
}

export function formatTurnInstruction(
  turn: TurnInstructionType,
  toNode: CampusLocation,
  distanceMeters: number,
  isFinal: boolean,
): string {
  const dist = Math.round(distanceMeters);
  if (isFinal) {
    switch (turn) {
      case 'left':
      case 'slight-left':
      case 'sharp-left':
        return `Turn left and continue ${dist} m to arrive at ${toNode.name}`;
      case 'right':
      case 'slight-right':
      case 'sharp-right':
        return `Turn right and continue ${dist} m to arrive at ${toNode.name}`;
      default:
        return `Continue straight ${dist} m to arrive at ${toNode.name}`;
    }
  }
  switch (turn) {
    case 'start':
      return `Head toward ${toNode.name} (${dist} m)`;
    case 'straight':
      return `Proceed straight toward ${toNode.name} — ${dist} m`;
    case 'slight-left':
      return `Bear slight left toward ${toNode.name} — ${dist} m`;
    case 'left':
      return `Turn left toward ${toNode.name} — ${dist} m`;
    case 'sharp-left':
      return `Make a sharp left toward ${toNode.name} — ${dist} m`;
    case 'slight-right':
      return `Bear slight right toward ${toNode.name} — ${dist} m`;
    case 'right':
      return `Turn right toward ${toNode.name} — ${dist} m`;
    case 'sharp-right':
      return `Make a sharp right toward ${toNode.name} — ${dist} m`;
    case 'uturn':
      return `Turn around toward ${toNode.name} — ${dist} m`;
    case 'arrive':
      return `Arrive at ${toNode.name} — ${dist} m`;
  }
}

export interface AStarOptions {
  accessibleOnly?: boolean;
  walkingSpeedMps?: number;
  allowUnverifiedEdges?: boolean;
}

export function calculateAStarRoute(
  locations: CampusLocation[],
  pathways: PathwayEdge[],
  startLocationId: number,
  endLocationId: number,
  options: AStarOptions = {},
): AStarResult {
  const {
    accessibleOnly = false,
    walkingSpeedMps = DEFAULT_WALKING_SPEED_MPS,
    allowUnverifiedEdges = true,
  } = options;

  const nodeMap = new Map<number, CampusLocation>();
  for (const loc of locations) {
    nodeMap.set(loc.id, loc);
  }

  const startNode = nodeMap.get(startLocationId);
  const endNode = nodeMap.get(endLocationId);

  if (!startNode || !endNode) {
    return {
      found: false,
      error: 'No valid walking route found.',
      nodes: [],
      edges: [],
      steps: [],
      totalDistanceMeters: 0,
      estimatedDurationSec: 0,
      hasEstimatedEdges: false,
      visitedCount: 0,
    };
  }

  if (!startNode.walkable || !endNode.walkable) {
    return {
      found: false,
      error: 'No valid walking route found.',
      nodes: [],
      edges: [],
      steps: [],
      totalDistanceMeters: 0,
      estimatedDurationSec: 0,
      hasEstimatedEdges: false,
      visitedCount: 0,
    };
  }

  if (startLocationId === endLocationId) {
    return {
      found: true,
      nodes: [startNode],
      edges: [],
      steps: [],
      totalDistanceMeters: 0,
      estimatedDurationSec: 0,
      hasEstimatedEdges: false,
      visitedCount: 1,
    };
  }

  // Build adjacency list obeying accessibility, restriction, and walkable rules
  const adjacency = new Map<number, Array<{ toId: number; edge: PathwayEdge }>>();
  for (const edge of pathways) {
    if (edge.restricted) continue;
    if (accessibleOnly && !edge.accessible) continue;
    if (!allowUnverifiedEdges && !edge.verified) continue;
    if (!Number.isFinite(edge.distanceMeters) || edge.distanceMeters <= 0) continue;

    const fromLoc = nodeMap.get(edge.fromLocationId);
    const toLoc = nodeMap.get(edge.toLocationId);
    if (!fromLoc || !toLoc || !fromLoc.walkable || !toLoc.walkable) continue;
    if (accessibleOnly && (!fromLoc.accessible || !toLoc.accessible)) continue;

    if (!adjacency.has(edge.fromLocationId)) adjacency.set(edge.fromLocationId, []);
    adjacency.get(edge.fromLocationId)!.push({ toId: edge.toLocationId, edge });

    if (edge.bidirectional) {
      if (!adjacency.has(edge.toLocationId)) adjacency.set(edge.toLocationId, []);
      adjacency.get(edge.toLocationId)!.push({ toId: edge.fromLocationId, edge });
    }
  }

  const openSet = new MinPriorityQueue();
  const closedSet = new Set<number>();
  const cameFrom = new Map<number, { prevId: number; edge: PathwayEdge }>();
  const gScore = new Map<number, number>();
  const fScore = new Map<number, number>();

  gScore.set(startLocationId, 0);
  const initialF = euclideanHeuristicMeters(startNode, endNode);
  fScore.set(startLocationId, initialF);
  openSet.push({ id: startLocationId, fScore: initialF });

  let visitedCount = 0;

  while (openSet.size > 0) {
    const current = openSet.pop()!;
    if (closedSet.has(current.id)) continue;

    visitedCount++;

    if (current.id === endLocationId) {
      // Reconstruct ordered nodes and edges
      const orderedNodes: CampusLocation[] = [];
      const orderedEdges: PathwayEdge[] = [];
      let traceId: number | undefined = endLocationId;

      while (traceId !== undefined) {
        const loc = nodeMap.get(traceId);
        if (loc) orderedNodes.push(loc);
        const link = cameFrom.get(traceId);
        if (!link) break;
        orderedEdges.push(link.edge);
        traceId = link.prevId;
      }

      orderedNodes.reverse();
      orderedEdges.reverse();

      const steps: RouteStep[] = [];
      let totalDistance = 0;
      let hasEstimatedEdges = false;
      let prevBearing: number | null = null;

      for (let i = 0; i < orderedEdges.length; i++) {
        const from = orderedNodes[i];
        const to = orderedNodes[i + 1];
        const edge = orderedEdges[i];
        const bearing = computeBearingDeg(from, to);
        const isLast = i === orderedEdges.length - 1;
        const turn = classifyTurnDirection(prevBearing, bearing, isLast);
        const instruction = formatTurnInstruction(turn, to, edge.distanceMeters, isLast);

        totalDistance += edge.distanceMeters;
        if (edge.distanceStatus !== 'measured') {
          hasEstimatedEdges = true;
        }

        steps.push({
          stepIndex: i + 1,
          fromNode: from,
          toNode: to,
          edge,
          distanceMeters: edge.distanceMeters,
          bearingDeg: Math.round(bearing),
          turn,
          instruction,
        });

        prevBearing = bearing;
      }

      const speed = Math.max(0.4, walkingSpeedMps);
      return {
        found: true,
        nodes: orderedNodes,
        edges: orderedEdges,
        steps,
        totalDistanceMeters: Math.round(totalDistance * 10) / 10,
        estimatedDurationSec: Math.round(totalDistance / speed),
        hasEstimatedEdges,
        visitedCount,
      };
    }

    closedSet.add(current.id);
    const neighbors = adjacency.get(current.id) ?? [];

    for (const { toId, edge } of neighbors) {
      if (closedSet.has(toId)) continue;
      const neighborNode = nodeMap.get(toId);
      if (!neighborNode) continue;

      const tentativeG = (gScore.get(current.id) ?? Infinity) + edge.distanceMeters;
      if (tentativeG < (gScore.get(toId) ?? Infinity)) {
        cameFrom.set(toId, { prevId: current.id, edge });
        gScore.set(toId, tentativeG);
        const f = tentativeG + euclideanHeuristicMeters(neighborNode, endNode);
        fScore.set(toId, f);
        openSet.push({ id: toId, fScore: f });
      }
    }
  }

  return {
    found: false,
    error: 'No valid walking route found.',
    nodes: [],
    edges: [],
    steps: [],
    totalDistanceMeters: 0,
    estimatedDurationSec: 0,
    hasEstimatedEdges: false,
    visitedCount,
  };
}
