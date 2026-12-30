import { calculateAStarRoute, normalizeAngleDelta } from '../shared/astar.ts';
import type { AStarResult, CampusLocation, PathwayEdge } from '../shared/types.ts';

export type MovementStatus =
  | 'following_route'
  | 'approaching_junction'
  | 'wrong_direction'
  | 'off_route_rerouting'
  | 'unknown_position'
  | 'arrived_verified'
  | 'wrong_destination_building';

export interface MovementTrackerState {
  lastVerifiedNodeId: number | null;
  currentEstimateNodeId: number | null;
  destinationNodeId: number;
  currentRoute: AStarResult;
  expectedNextNodeId: number | null;
  previousHeadingDeg: number | null;
  currentHeadingDeg: number;
  lastRecognitionTime: number;
  lastRerouteTime: number;
  confidence: number;
  rerouteCount: number;
  status: MovementStatus;
  statusMessage: string;
}

const REROUTE_COOLDOWN_MS = 4000;

export function createInitialMovementState(
  startNodeId: number,
  destinationNodeId: number,
  route: AStarResult,
  initialHeadingDeg = 0,
): MovementTrackerState {
  const nextNode = route.nodes.length > 1 ? route.nodes[1] : route.nodes[0] ?? null;
  return {
    lastVerifiedNodeId: startNodeId,
    currentEstimateNodeId: startNodeId,
    destinationNodeId,
    currentRoute: route,
    expectedNextNodeId: nextNode ? nextNode.id : null,
    previousHeadingDeg: initialHeadingDeg,
    currentHeadingDeg: initialHeadingDeg,
    lastRecognitionTime: Date.now(),
    lastRerouteTime: 0,
    confidence: 1,
    rerouteCount: 0,
    status: 'following_route',
    statusMessage: nextNode
      ? `Following route toward ${nextNode.name}`
      : 'Route initialized.',
  };
}

export function evaluateMovementObservation(
  state: MovementTrackerState,
  locations: CampusLocation[],
  pathways: PathwayEdge[],
  observation: {
    verifiedNodeId: number | null;
    confidence: number;
    headingDeg?: number;
    accessibleOnly?: boolean;
  },
): MovementTrackerState {
  const now = Date.now();
  const heading = observation.headingDeg ?? state.currentHeadingDeg;

  // 1. Unknown visual observation -> pause confident directional instructions
  if (observation.verifiedNodeId === null) {
    // Also check if device compass heading strongly opposes the active step bearing
    const activeStep = state.currentRoute.steps[0];
    if (activeStep && observation.headingDeg !== undefined) {
      const angleDiff = Math.abs(normalizeAngleDelta(heading - activeStep.bearingDeg));
      if (angleDiff > 110) {
        return {
          ...state,
          previousHeadingDeg: state.currentHeadingDeg,
          currentHeadingDeg: heading,
          confidence: observation.confidence,
          status: 'wrong_direction',
          statusMessage:
            'Heading deviates strongly from the next route segment. Scan surroundings to verify your position.',
        };
      }
    }

    return {
      ...state,
      previousHeadingDeg: state.currentHeadingDeg,
      currentHeadingDeg: heading,
      confidence: observation.confidence,
      status: 'unknown_position',
      statusMessage: 'Location uncertain — rescan nearby building facade or signboard.',
    };
  }

  const detectedLoc = locations.find((l) => l.id === observation.verifiedNodeId);
  const detectedName = detectedLoc?.name ?? 'Detected location';

  // 2. Destination arrival check (strictly requires verified observation at destinationNodeId!)
  if (observation.verifiedNodeId === state.destinationNodeId) {
    return {
      ...state,
      lastVerifiedNodeId: observation.verifiedNodeId,
      currentEstimateNodeId: observation.verifiedNodeId,
      expectedNextNodeId: null,
      previousHeadingDeg: state.currentHeadingDeg,
      currentHeadingDeg: heading,
      lastRecognitionTime: now,
      confidence: observation.confidence,
      status: 'arrived_verified',
      statusMessage: `You have successfully reached ${detectedName}.`,
    };
  }

  // 3. Check if detected node lies on the planned A* route
  const routeIdx = state.currentRoute.nodes.findIndex((n) => n.id === observation.verifiedNodeId);
  if (routeIdx !== -1) {
    const remainingNodes = state.currentRoute.nodes.slice(routeIdx);
    const remainingEdges = state.currentRoute.edges.slice(routeIdx);
    const remainingSteps = state.currentRoute.steps.slice(routeIdx).map((s, idx) => ({
      ...s,
      stepIndex: idx + 1,
    }));
    const remainingDistance = remainingEdges.reduce((acc, e) => acc + e.distanceMeters, 0);
    const updatedRoute: AStarResult = {
      ...state.currentRoute,
      nodes: remainingNodes,
      edges: remainingEdges,
      steps: remainingSteps,
      totalDistanceMeters: Math.round(remainingDistance * 10) / 10,
      estimatedDurationSec: Math.round(remainingDistance / 1.25),
    };

    const nextNode = remainingNodes.length > 1 ? remainingNodes[1] : null;
    const isNearDest = remainingNodes.length === 2;

    return {
      ...state,
      lastVerifiedNodeId: observation.verifiedNodeId,
      currentEstimateNodeId: observation.verifiedNodeId,
      currentRoute: updatedRoute,
      expectedNextNodeId: nextNode ? nextNode.id : state.destinationNodeId,
      previousHeadingDeg: state.currentHeadingDeg,
      currentHeadingDeg: heading,
      lastRecognitionTime: now,
      confidence: observation.confidence,
      status: isNearDest ? 'approaching_junction' : 'following_route',
      statusMessage: nextNode
        ? `Verified at ${detectedName}. Proceed to ${nextNode.name}.`
        : `Verified at ${detectedName}.`,
    };
  }

  // 4. Detected node is OUTSIDE the expected route corridor -> Wrong path! Recalculate with A*
  if (now - state.lastRerouteTime < REROUTE_COOLDOWN_MS && state.lastVerifiedNodeId === observation.verifiedNodeId) {
    return state;
  }

  const recalculated = calculateAStarRoute(
    locations,
    pathways,
    observation.verifiedNodeId,
    state.destinationNodeId,
    { accessibleOnly: observation.accessibleOnly },
  );

  const nextAfterReroute = recalculated.nodes.length > 1 ? recalculated.nodes[1] : null;

  return {
    ...state,
    lastVerifiedNodeId: observation.verifiedNodeId,
    currentEstimateNodeId: observation.verifiedNodeId,
    currentRoute: recalculated,
    expectedNextNodeId: nextAfterReroute ? nextAfterReroute.id : null,
    previousHeadingDeg: state.currentHeadingDeg,
    currentHeadingDeg: heading,
    lastRecognitionTime: now,
    lastRerouteTime: now,
    confidence: observation.confidence,
    rerouteCount: state.rerouteCount + 1,
    status: 'off_route_rerouting',
    statusMessage: recalculated.found
      ? `Wrong direction detected at ${detectedName}. Recalculated A* route (${recalculated.totalDistanceMeters} m).`
      : `Wrong direction detected at ${detectedName}. No valid walking route found from here.`,
  };
}
