import { calculateAStarRoute } from './astar.ts';
import { AIT_SEED_LOCATIONS, AIT_SEED_PATHWAYS } from './aitCampusSeed.ts';
import type { CampusLocation, PathwayEdge } from './types.ts';

export interface AutomatedTestResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

function buildSeedGraph(): { locations: CampusLocation[]; pathways: PathwayEdge[] } {
  const slugToId = new Map<string, number>();
  const locations: CampusLocation[] = AIT_SEED_LOCATIONS.map((loc, idx) => {
    const id = idx + 1;
    slugToId.set(loc.slug, id);
    return {
      ...loc,
      id,
    };
  });

  const pathways: PathwayEdge[] = AIT_SEED_PATHWAYS.map((edge, idx) => ({
    id: idx + 1,
    fromLocationId: slugToId.get(edge.fromSlug)!,
    toLocationId: slugToId.get(edge.toSlug)!,
    distanceMeters: edge.distanceMeters,
    distanceStatus: edge.distanceStatus,
    pathType: edge.pathType,
    accessible: edge.accessible,
    restricted: edge.restricted,
    verified: edge.verified,
    bidirectional: edge.bidirectional,
    notes: edge.notes,
  }));

  return { locations, pathways };
}

export function runCampusNavigationTestSuite(
  liveLocations?: CampusLocation[],
  livePathways?: PathwayEdge[],
): AutomatedTestResult[] {
  const { locations, pathways } =
    liveLocations && liveLocations.length > 0 && livePathways && livePathways.length > 0
      ? { locations: liveLocations, pathways: livePathways }
      : buildSeedGraph();

  const findBySlug = (slug: string) => locations.find((l) => l.slug === slug);
  const results: AutomatedTestResult[] = [];

  // TEST 1: Entrance -> Administrative Block A* Shortest Path
  const entrance = findBySlug('ait-main-entrance');
  const admin = findBySlug('administrative-block');
  if (entrance && admin) {
    const res = calculateAStarRoute(locations, pathways, entrance.id, admin.id);
    const usesNonWalkable = res.nodes.some((n) => !n.walkable);
    const passed = res.found && !usesNonWalkable && res.nodes[0].id === entrance.id && res.nodes[res.nodes.length - 1].id === admin.id && res.totalDistanceMeters > 0;
    results.push({
      id: 'T1',
      name: 'A* Entrance to Administrative Block Shortest Route',
      passed,
      details: passed
        ? `Route computed in ${res.visitedCount} expansions: ${res.nodes.length} nodes, ${res.totalDistanceMeters} m (avoids non-walkable zones).`
        : `Failed to compute valid Entrance -> Admin route: ${res.error ?? 'unknown error'}`,
    });
  } else {
    results.push({
      id: 'T1',
      name: 'A* Entrance to Administrative Block Shortest Route',
      passed: false,
      details: 'Entrance or Administrative Block missing from graph.',
    });
  }

  // TEST 2: Non-Walkable Zone Exclusion (Lawn & Gardens / Play Ground / Tree Plantation)
  const lawn = findBySlug('lawn-and-gardens');
  if (entrance && lawn) {
    const res = calculateAStarRoute(locations, pathways, entrance.id, lawn.id);
    const passed = !res.found && res.error === 'No valid walking route found.';
    results.push({
      id: 'T2',
      name: 'Non-Walkable Garden/Ground Exclusion',
      passed,
      details: passed
        ? 'Correctly rejected routing through non-walkable Lawn and Gardens zone.'
        : 'Erroneously allowed routing onto a non-walkable zone.',
    });
  }

  // TEST 3: Missing Destination Handling
  if (entrance) {
    const res = calculateAStarRoute(locations, pathways, entrance.id, 999999);
    const passed = !res.found && res.error === 'No valid walking route found.';
    results.push({
      id: 'T3',
      name: 'Missing Destination Rejection',
      passed,
      details: passed
        ? 'Returned explicit "No valid walking route found." for missing destination ID.'
        : 'Did not handle missing destination cleanly.',
    });
  }

  // TEST 4: Disconnected Node Handling
  const isolatedNode: CampusLocation = {
    id: 999901,
    slug: 'isolated-test-node',
    name: 'Isolated Test Building',
    altName: '',
    category: 'Academic',
    nodeType: 'building',
    x: 950,
    y: 650,
    width: 30,
    height: 30,
    buildingCode: 'ISO',
    description: '',
    departments: [],
    facilities: [],
    searchableRooms: [],
    accessible: true,
    walkable: true,
    sourceUrl: '',
    verified: false,
  };
  if (entrance) {
    const res = calculateAStarRoute([...locations, isolatedNode], pathways, entrance.id, isolatedNode.id);
    const passed = !res.found && res.error === 'No valid walking route found.';
    results.push({
      id: 'T4',
      name: 'Disconnected Node Graph Integrity',
      passed,
      details: passed
        ? 'Correctly detected disconnected component with no valid path.'
        : 'Erroneously found a path to an isolated node.',
    });
  }

  // TEST 5: Restricted Edge Blocking & Accessible-Only Filtering
  const checkDam = findBySlug('check-dam');
  if (entrance && checkDam) {
    const accessibleRoute = calculateAStarRoute(locations, pathways, entrance.id, checkDam.id, {
      accessibleOnly: true,
    });
    const unrestrictedRoute = calculateAStarRoute(locations, pathways, entrance.id, checkDam.id, {
      accessibleOnly: false,
    });
    const passed = !accessibleRoute.found && unrestrictedRoute.found;
    results.push({
      id: 'T5',
      name: 'Accessibility Constraint & Restricted Trail Enforcement',
      passed,
      details: passed
        ? `Wheelchair-accessible filter properly bypassed unpaved Check Dam trail while standard walking route found ${unrestrictedRoute.totalDistanceMeters} m path.`
        : 'Accessibility filter did not distinguish accessible vs non-accessible edges.',
    });
  }

  // TEST 6: Blueprint Topology Verification (B Block <-> C Block <-> E Block separated wings)
  const bBlock = findBySlug('b-block');
  const cBlock = findBySlug('c-block');
  const eBlock = findBySlug('e-block');
  if (bBlock && cBlock && eBlock) {
    const res = calculateAStarRoute(locations, pathways, bBlock.id, eBlock.id);
    const passed = res.found && res.nodes.length === 3 && res.totalDistanceMeters === 96;
    results.push({
      id: 'T6',
      name: 'Blueprint Academic Wing Separation (B -> C -> E Block)',
      passed,
      details: passed
        ? `Verified distinct B-Block, C-Block (Civil), and E-Block (Data Science) connected cleanly (${res.totalDistanceMeters} m).`
        : `Unexpected route length or distance: nodes=${res.nodes.length}, dist=${res.totalDistanceMeters}m.`,
    });
  }

  // TEST 7: Wrong-Turn Deviation & Dynamic Rerouting
  const aBlock = findBySlug('a-block');
  if (entrance && admin && aBlock) {
    const original = calculateAStarRoute(locations, pathways, entrance.id, admin.id);
    const expectedIds = new Set(original.nodes.map((n) => n.id));
    const deviatedToABlock = !expectedIds.has(aBlock.id);
    const rerouted = calculateAStarRoute(locations, pathways, aBlock.id, admin.id);
    const passed = original.found && deviatedToABlock && rerouted.found && rerouted.nodes[0].id === aBlock.id && rerouted.nodes[rerouted.nodes.length - 1].id === admin.id;
    results.push({
      id: 'T7',
      name: 'Wrong-Path Deviation Detection & A* Rerouting',
      passed,
      details: passed
        ? `Detected off-route position at A Block and recalculated ${rerouted.totalDistanceMeters} m route to Administrative Block.`
        : 'Failed wrong-path deviation or reroute calculation.',
    });
  }

  // TEST 8: Blueprint Alignment Verification (C-Block, D-Block, E-Block, BGS-1/2, RA, Back Gate)
  const hasCBlock = Boolean(findBySlug('c-block'));
  const hasDBlock = Boolean(findBySlug('d-block'));
  const hasEBlock = Boolean(findBySlug('e-block'));
  const hasBgs1 = Boolean(findBySlug('bgs-block-1'));
  const hasBgs2 = Boolean(findBySlug('bgs-block-2'));
  const hasRoundaboutRA = Boolean(findBySlug('jct-roundabout-ra'));
  const hasBackGate = Boolean(findBySlug('back-gate'));
  const passedMapRules =
    hasCBlock && hasDBlock && hasEBlock && hasBgs1 && hasBgs2 && hasRoundaboutRA && hasBackGate;
  results.push({
    id: 'T8',
    name: 'Blueprint Fidelity (C/D/E Blocks, BGS I & II, Roundabout RA, Back Gate)',
    passed: passedMapRules,
    details: passedMapRules
      ? 'Verified blueprint-matched C-Block (Civil), D-Block (P.Ed./EEE/CSE/ECE), E-Block (Data Science), BGS I & II, Roundabout RA, and Back Gate.'
      : 'Map accuracy validation against AIT blueprint failed.',
  });

  return results;
}
