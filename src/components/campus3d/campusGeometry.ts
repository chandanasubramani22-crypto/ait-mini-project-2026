import * as THREE from 'three';
import type { CampusLocation, PathwayEdge } from '../../shared/types.ts';

export const BLUEPRINT_SCALE = 0.14;
export const BLUEPRINT_CENTER_X = 500;
export const BLUEPRINT_CENTER_Y = 350;

export function toWorldCoords(x: number, y: number): { wx: number; wz: number } {
  return {
    wx: (x - BLUEPRINT_CENTER_X) * BLUEPRINT_SCALE,
    wz: (y - BLUEPRINT_CENTER_Y) * BLUEPRINT_SCALE,
  };
}

// Wing orientation angles matched directly to the uploaded AIT blueprint
const BUILDING_ROTATIONS: Record<string, number> = {
  'ait-main-entrance': -0.34,
  'administrative-block': -0.52,
  'a-block': -0.33,
  'b-block': -0.33,
  'c-block': -0.33,
  'd-block': -0.33,
  'e-block': -0.32,
  'bgs-block-1': -0.33,
  'central-library': -0.32,
  'bio-diesel-unit': -0.32,
  'boys-senior-hostel': -0.34,
  'boys-junior-hostel': -0.68,
  'proposed-indoor-stadium': -0.68,
  'red-cross-unit': -0.32,
  'two-wheeler-parking': -0.33,
  'staff-four-wheeler-parking': 0.24,
  'student-parking': -0.78,
  'aibm-block': -0.45,
  'canteen': -0.25,
};

export interface CampusMaterials {
  wallCream: THREE.MeshStandardMaterial;
  wallTerracotta: THREE.MeshStandardMaterial;
  wallSandstone: THREE.MeshStandardMaterial;
  wallRose: THREE.MeshStandardMaterial;
  roofSlate: THREE.MeshStandardMaterial;
  roofMetal: THREE.MeshStandardMaterial;
  glassFacade: THREE.MeshPhysicalMaterial;
  plinthConcrete: THREE.MeshStandardMaterial;
  asphaltRoad: THREE.MeshStandardMaterial;
  walkwayStone: THREE.MeshStandardMaterial;
  restrictedPath: THREE.MeshStandardMaterial;
  lawnGrass: THREE.MeshStandardMaterial;
  turfField: THREE.MeshStandardMaterial;
  waterBasin: THREE.MeshPhysicalMaterial;
  treeTrunk: THREE.MeshStandardMaterial;
  treeCanopy: THREE.MeshStandardMaterial;
  parkingPad: THREE.MeshStandardMaterial;
  accentOrange: THREE.MeshStandardMaterial;
  accentBlue: THREE.MeshStandardMaterial;
  whiteTrim: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
  dispose: () => void;
}

function createFacadeCanvasTexture(
  baseHex: string,
  windowHex: string,
  bands = 3,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 128);

  const rowH = Math.floor(128 / (bands + 0.5));
  for (let r = 0; r < bands; r++) {
    const wy = 14 + r * rowH;
    // Recessed window bays
    for (let c = 0; c < 8; c++) {
      const wx = 10 + c * 30;
      ctx.fillStyle = windowHex;
      ctx.fillRect(wx, wy, 20, Math.max(12, rowH - 16));
      // Thin vertical mullion highlight
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(wx + 2, wy + 2, 4, Math.max(8, rowH - 20));
    }
    // Floor slab ledge line
    ctx.fillStyle = 'rgba(15,23,42,0.14)';
    ctx.fillRect(0, wy + Math.max(12, rowH - 16) + 2, 256, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createParkingCanvasTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 3;
  for (let x = 24; x < 248; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, 52);
    ctx.moveTo(x, 76);
    ctx.lineTo(x, 116);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCampusMaterials(maxAnisotropy: number, isSoftwareGl: boolean): CampusMaterials {
  const creamTex = createFacadeCanvasTexture('#f3e8d2', '#1e3a5f', 3);
  creamTex.anisotropy = maxAnisotropy;
  const terraTex = createFacadeCanvasTexture('#d9886c', '#1e293b', 3);
  terraTex.anisotropy = maxAnisotropy;
  const roseTex = createFacadeCanvasTexture('#e4b4a6', '#1e3a5f', 2);
  roseTex.anisotropy = maxAnisotropy;
  const parkingTex = createParkingCanvasTexture();
  parkingTex.anisotropy = maxAnisotropy;

  const wallCream = new THREE.MeshStandardMaterial({
    map: creamTex,
    roughness: 0.78,
    metalness: 0.05,
  });
  const wallTerracotta = new THREE.MeshStandardMaterial({
    map: terraTex,
    roughness: 0.76,
    metalness: 0.06,
  });
  const wallSandstone = new THREE.MeshStandardMaterial({
    color: 0xe9d8b4,
    roughness: 0.82,
    metalness: 0.04,
  });
  const wallRose = new THREE.MeshStandardMaterial({
    map: roseTex,
    roughness: 0.75,
    metalness: 0.06,
  });
  const roofSlate = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.65,
    metalness: 0.25,
  });
  const roofMetal = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.35,
    metalness: 0.6,
  });
  const glassFacade = new THREE.MeshPhysicalMaterial({
    color: 0x1d4ed8,
    roughness: 0.14,
    metalness: 0.35,
    clearcoat: isSoftwareGl ? 0.4 : 1.0,
    clearcoatRoughness: 0.1,
  });
  const plinthConcrete = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.88,
    metalness: 0.04,
  });
  const asphaltRoad = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.88,
    metalness: 0.06,
  });
  const walkwayStone = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.85,
    metalness: 0.05,
  });
  const restrictedPath = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.7,
    metalness: 0.1,
  });
  const lawnGrass = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    roughness: 0.92,
    metalness: 0.0,
  });
  const turfField = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    roughness: 0.9,
    metalness: 0.0,
  });
  const waterBasin = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: isSoftwareGl ? 0.4 : 0.95,
  });
  const treeTrunk = new THREE.MeshStandardMaterial({
    color: 0x5c4033,
    roughness: 0.92,
    metalness: 0.02,
  });
  const treeCanopy = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    roughness: 0.82,
    metalness: 0.02,
  });
  const parkingPad = new THREE.MeshStandardMaterial({
    map: parkingTex,
    roughness: 0.88,
    metalness: 0.05,
  });
  const accentOrange = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.42,
    metalness: 0.35,
  });
  const accentBlue = new THREE.MeshStandardMaterial({
    color: 0x0b1e3b,
    roughness: 0.4,
    metalness: 0.45,
  });
  const whiteTrim = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.45,
    metalness: 0.2,
  });

  const textures = [creamTex, terraTex, roseTex, parkingTex];
  const allMaterials = [
    wallCream,
    wallTerracotta,
    wallSandstone,
    wallRose,
    roofSlate,
    roofMetal,
    glassFacade,
    plinthConcrete,
    asphaltRoad,
    walkwayStone,
    restrictedPath,
    lawnGrass,
    turfField,
    waterBasin,
    treeTrunk,
    treeCanopy,
    parkingPad,
    accentOrange,
    accentBlue,
    whiteTrim,
  ];

  return {
    wallCream,
    wallTerracotta,
    wallSandstone,
    wallRose,
    roofSlate,
    roofMetal,
    glassFacade,
    plinthConcrete,
    asphaltRoad,
    walkwayStone,
    restrictedPath,
    lawnGrass,
    turfField,
    waterBasin,
    treeTrunk,
    treeCanopy,
    parkingPad,
    accentOrange,
    accentBlue,
    whiteTrim,
    textures,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

function makePlinthBox(
  w: number,
  h: number,
  d: number,
  wallMat: THREE.Material,
  mats: CampusMaterials,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();

  // 1. Stepped stone foundation plinth
  const plinthGeo = new THREE.BoxGeometry(w + 0.5, 0.35, d + 0.5);
  const plinth = new THREE.Mesh(plinthGeo, mats.plinthConcrete);
  plinth.position.y = 0.175;
  plinth.receiveShadow = true;
  g.add(plinth);

  // 2. Main structural body
  const bodyGeo = new THREE.BoxGeometry(w, h, d);
  const body = new THREE.Mesh(bodyGeo, wallMat);
  body.position.y = 0.35 + h / 2;
  body.castShadow = castShadow;
  body.receiveShadow = true;
  g.add(body);

  // 3. Rooftop parapet coping rim
  const roofGeo = new THREE.BoxGeometry(w + 0.25, 0.28, d + 0.25);
  const roof = new THREE.Mesh(roofGeo, mats.roofSlate);
  roof.position.y = 0.35 + h + 0.14;
  roof.castShadow = castShadow;
  g.add(roof);

  // 4. Rooftop stairwell / mechanical penthouse accent
  const mechGeo = new THREE.BoxGeometry(w * 0.28, 0.55, d * 0.45);
  const mech = new THREE.Mesh(mechGeo, mats.whiteTrim);
  mech.position.set(w * 0.22, 0.35 + h + 0.52, 0);
  mech.castShadow = castShadow;
  g.add(mech);

  return g;
}

function buildGateArchway(
  w: number,
  d: number,
  mats: CampusMaterials,
  isMain: boolean,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const span = Math.max(4.6, w * 0.72);
  const pillarH = isMain ? 3.2 : 2.3;

  // Stone base pad
  const pad = new THREE.Mesh(new THREE.BoxGeometry(span + 1.4, 0.16, d * 0.7), mats.plinthConcrete);
  pad.position.y = 0.08;
  pad.receiveShadow = true;
  g.add(pad);

  // Twin gateway piers
  const pierGeo = new THREE.BoxGeometry(0.65, pillarH, 0.65);
  const leftPier = new THREE.Mesh(pierGeo, isMain ? mats.accentBlue : mats.wallTerracotta);
  leftPier.position.set(-span / 2, pillarH / 2 + 0.1, 0);
  leftPier.castShadow = castShadow;
  g.add(leftPier);

  const rightPier = new THREE.Mesh(pierGeo, isMain ? mats.accentBlue : mats.wallTerracotta);
  rightPier.position.set(span / 2, pillarH / 2 + 0.1, 0);
  rightPier.castShadow = castShadow;
  g.add(rightPier);

  // Overhead arch lintel beam
  const lintel = new THREE.Mesh(
    new THREE.BoxGeometry(span + 0.9, 0.68, 0.8),
    isMain ? mats.accentOrange : mats.roofSlate,
  );
  lintel.position.y = pillarH + 0.38;
  lintel.castShadow = castShadow;
  g.add(lintel);

  // Security guard cabin
  if (isMain) {
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.5, 1.3), mats.wallCream);
    cabin.position.set(-span / 2 - 1.1, 0.85, 0);
    cabin.castShadow = castShadow;
    g.add(cabin);
  }
  return g;
}

function buildCurvedWing(
  w: number,
  h: number,
  d: number,
  innerRadius: number,
  outerRadius: number,
  mat: THREE.Material,
  mats: CampusMaterials,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  const startA = -Math.PI * 0.85;
  const endA = -Math.PI * 0.15;
  shape.absarc(0, 0, outerRadius, startA, endA, false);
  shape.absarc(0, 0, innerRadius, endA, startA, true);
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: h,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.12,
    bevelSegments: 2,
    curveSegments: 20,
  });
  extrudeGeo.rotateX(Math.PI / 2);
  extrudeGeo.center();

  const body = new THREE.Mesh(extrudeGeo, mat);
  body.scale.set(w / (outerRadius * 1.9), 1, d / (outerRadius - innerRadius + 1.2));
  body.position.y = h / 2 + 0.2;
  body.castShadow = castShadow;
  body.receiveShadow = true;
  g.add(body);

  // Front entrance porch canopy
  const porch = new THREE.Mesh(new THREE.BoxGeometry(w * 0.34, 0.4, 1.6), mats.roofMetal);
  porch.position.set(0, h * 0.55, d * 0.32);
  porch.castShadow = castShadow;
  g.add(porch);

  return g;
}

function buildAmphitheatre(
  w: number,
  d: number,
  mats: CampusMaterials,
  castShadow: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const radius = Math.min(w, d) * 0.52;

  // 1. Circular base arena slab
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius + 0.3, 0.35, 32),
    mats.plinthConcrete,
  );
  base.position.y = 0.175;
  base.receiveShadow = true;
  g.add(base);

  // 2. Concentric stepped seating tiers (semi-circular cultural bowl)
  for (let i = 0; i < 3; i++) {
    const rOuter = radius - i * 0.85;
    const tier = new THREE.Mesh(
      new THREE.CylinderGeometry(rOuter, rOuter, 0.45, 28, 1, false, Math.PI * 0.18, Math.PI * 1.35),
      i % 2 === 0 ? mats.roofMetal : mats.accentBlue,
    );
    tier.position.y = 0.45 + (2 - i) * 0.38;
    tier.castShadow = castShadow;
    tier.receiveShadow = true;
    g.add(tier);
  }

  // 3. Stage & Quarters wing
  const stage = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.68, 1.85, radius * 0.52), mats.wallCream);
  stage.position.set(radius * 0.25, 1.1, 0);
  stage.castShadow = castShadow;
  stage.receiveShadow = true;
  g.add(stage);

  // 4. Stage roof fascia
  const stageRoof = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 0.74, 0.25, radius * 0.58),
    mats.accentOrange,
  );
  stageRoof.position.set(radius * 0.25, 2.15, 0);
  g.add(stageRoof);

  return g;
}

export function buildCampusBuildingMesh(
  loc: CampusLocation,
  mats: CampusMaterials,
  castShadow: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const { wx, wz } = toWorldCoords(loc.x, loc.y);
  group.position.set(wx, 0, wz);
  group.rotation.y = BUILDING_ROTATIONS[loc.slug] ?? 0;

  const w = Math.max(2.8, loc.width * 0.13);
  const d = Math.max(2.2, loc.height * 0.13);

  // Custom architectural silhouettes matched to real AIT buildings & blueprint
  if (loc.nodeType === 'entrance') {
    group.add(buildGateArchway(w, d, mats, loc.slug === 'ait-main-entrance', castShadow));
    return group;
  }

  if (loc.slug === 'administrative-block') {
    const core = makePlinthBox(w, 3.8, d, mats.wallCream, mats, castShadow);
    group.add(core);
    // Signature Administrative glass portico & terracotta pediment
    const portico = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 3.1, 1.6), mats.glassFacade);
    portico.position.set(0, 1.9, d * 0.55);
    portico.castShadow = castShadow;
    group.add(portico);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(w * 0.54, 0.35, 2.1), mats.accentOrange);
    canopy.position.set(0, 3.55, d * 0.55);
    group.add(canopy);
    return group;
  }

  if (loc.slug === 'd-block') {
    // Long terracotta & cream main academic wing housing CSE, ECE, EEE, P.Ed.
    const core = makePlinthBox(w, 3.3, d, mats.wallTerracotta, mats, castShadow);
    group.add(core);
    const portico = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.4, 1.2), mats.whiteTrim);
    portico.position.set(0, 1.55, d * 0.52);
    portico.castShadow = castShadow;
    group.add(portico);
    return group;
  }

  if (loc.slug === 'bgs-block-1') {
    // Blue-glass curtain front + red entry stairs matching official photo 05-scaled.jpg
    const core = makePlinthBox(w, 3.4, d, mats.wallCream, mats, castShadow);
    group.add(core);
    const blueFront = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 3.1, 0.45), mats.glassFacade);
    blueFront.position.set(0, 1.95, d * 0.5);
    group.add(blueFront);
    const redSteps = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.45, 1.1), mats.accentOrange);
    redSteps.position.set(0, 0.22, d * 0.62);
    group.add(redSteps);
    return group;
  }

  if (loc.slug === 'bgs-block-2') {
    group.add(buildCurvedWing(w, 2.7, d, 5.2, 7.6, mats.wallSandstone, mats, castShadow));
    return group;
  }

  if (loc.slug === 'polytechnic-block') {
    group.add(buildCurvedWing(w, 2.4, d, 2.8, 5.0, mats.wallCream, mats, castShadow));
    return group;
  }

  if (loc.slug === 'aibm-block') {
    // Octagonal pink building beside Back Gate
    const r = Math.min(w, d) * 0.56;
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.35, r + 0.4, 0.3, 8), mats.plinthConcrete);
    plinth.position.y = 0.15;
    group.add(plinth);
    const oct = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 2.6, 8), mats.wallRose);
    oct.position.y = 1.6;
    oct.castShadow = castShadow;
    oct.receiveShadow = true;
    group.add(oct);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r + 0.15, 0.55, 8), mats.roofSlate);
    crown.position.y = 3.15;
    group.add(crown);
    return group;
  }

  if (loc.slug === 'amphitheater') {
    group.add(buildAmphitheatre(w, d, mats, castShadow));
    return group;
  }

  if (loc.slug === 'central-library') {
    const core = makePlinthBox(w, 3.1, d, mats.wallCream, mats, castShadow);
    group.add(core);
    const atrium = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 1.4, d * 0.6), mats.glassFacade);
    atrium.position.y = 3.9;
    group.add(atrium);
    return group;
  }

  if (loc.slug === 'check-dam') {
    // Stone retaining wall + teal rainwater basin
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), mats.plinthConcrete);
    rim.position.y = 0.225;
    group.add(rim);
    const water = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.18, d * 0.8), mats.waterBasin);
    water.position.y = 0.42;
    group.add(water);
    return group;
  }

  if (loc.slug === 'weather-monitoring-system') {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.2, 2.4), mats.plinthConcrete);
    pad.position.y = 0.1;
    group.add(pad);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 2.9, 10), mats.whiteTrim);
    mast.position.y = 1.55;
    group.add(mast);
    const sensorBox = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.5), mats.accentOrange);
    sensorBox.position.y = 2.4;
    group.add(sensorBox);
    return group;
  }

  if (loc.nodeType === 'parking') {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), mats.parkingPad);
    pad.position.y = 0.06;
    pad.receiveShadow = true;
    group.add(pad);
    // Low shed canopy strip on one side
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.14, d * 0.34), mats.roofSlate);
    canopy.position.set(0, 1.35, -d * 0.24);
    canopy.castShadow = castShadow;
    group.add(canopy);
    const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.3, 8);
    [-w * 0.36, 0, w * 0.36].forEach((px) => {
      const post = new THREE.Mesh(postGeo, mats.whiteTrim);
      post.position.set(px, 0.68, -d * 0.24);
      group.add(post);
    });
    return group;
  }

  if (loc.category === 'Hostel') {
    const core = makePlinthBox(w, 3.6, d, mats.wallSandstone, mats, castShadow);
    group.add(core);
    // Rooftop water tank cylinder
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.9, 14), mats.accentBlue);
    tank.position.set(-w * 0.22, 4.5, 0);
    group.add(tank);
    return group;
  }

  // Standard multi-part academic/facility block (A, B, C, E Blocks, Canteen, Red Cross, NCC, etc.)
  const wallMat =
    loc.slug === 'canteen'
      ? mats.wallRose
      : loc.slug === 'a-block' || loc.slug === 'b-block' || loc.slug === 'c-block'
        ? mats.wallSandstone
        : mats.wallCream;
  const height = loc.category === 'Academic' ? 2.9 : 2.1;
  group.add(makePlinthBox(w, height, d, wallMat, mats, castShadow));
  return group;
}

export function buildNonWalkableZoneMesh(
  loc: CampusLocation,
  mats: CampusMaterials,
): THREE.Group {
  const group = new THREE.Group();
  const { wx, wz } = toWorldCoords(loc.x, loc.y);
  group.position.set(wx, 0, wz);

  const w = loc.width * 0.135;
  const d = loc.height * 0.135;

  if (loc.slug === 'play-ground' || loc.slug === 'play-ground-small') {
    const rx = w / 2;
    const rz = d / 2;
    const turfGeo = new THREE.CylinderGeometry(1, 1, 0.14, 40);
    const turf = new THREE.Mesh(turfGeo, mats.turfField);
    turf.scale.set(rx, 1, rz);
    turf.position.y = 0.07;
    turf.receiveShadow = true;
    group.add(turf);

    // Track boundary collar
    const rimGeo = new THREE.TorusGeometry(1, 0.015, 8, 48);
    const rim = new THREE.Mesh(rimGeo, mats.whiteTrim);
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(rx * 0.92, rz * 0.92, 1);
    rim.position.y = 0.15;
    group.add(rim);

    if (loc.slug === 'play-ground') {
      const pitch = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.04, 1.1), mats.wallSandstone);
      pitch.position.y = 0.15;
      group.add(pitch);
    }
    return group;
  }

  // Landscaped lawns and Tree Plantation belt
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(w, 0.1, d),
    loc.slug === 'tree-plantation' ? mats.treeCanopy : mats.lawnGrass,
  );
  pad.position.y = 0.05;
  pad.receiveShadow = true;
  group.add(pad);

  if (loc.slug !== 'tree-plantation') {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.06, d + 0.35), mats.plinthConcrete);
    curb.position.y = 0.03;
    group.add(curb);
  }
  return group;
}

export function buildInstancedPlantationTrees(
  mats: CampusMaterials,
  castShadow: boolean,
): THREE.Group {
  const treeGroup = new THREE.Group();
  const positions: Array<{ x: number; z: number; scale: number; tint: number }> = [];

  // Populate eastern Tree Plantation belt (blueprint x: 790..975, y: 120..580)
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 88; i++) {
    const bx = 795 + rand() * 175;
    const by = 125 + rand() * 455;
    // Leave clearing around Check Dam (854, 497)
    if (Math.hypot(bx - 854, by - 497) < 48) continue;
    const { wx, wz } = toWorldCoords(bx, by);
    positions.push({
      x: wx,
      z: wz,
      scale: 0.85 + rand() * 0.45,
      tint: rand(),
    });
  }

  // Also sprinkle perimeter canopy trees near Main Entrance & Lawn margins
  const accents: Array<[number, number]> = [
    [355, 345],
    [410, 460],
    [645, 355],
    [695, 315],
    [705, 370],
    [225, 425],
    [590, 445],
    [700, 260],
  ];
  for (const [bx, by] of accents) {
    const { wx, wz } = toWorldCoords(bx, by);
    positions.push({ x: wx, z: wz, scale: 0.8, tint: rand() });
  }

  const count = positions.length;
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1.3, 7);
  const canopyGeo = new THREE.ConeGeometry(0.95, 2.2, 8);
  const trunks = new THREE.InstancedMesh(trunkGeo, mats.treeTrunk, count);
  const canopies = new THREE.InstancedMesh(canopyGeo, mats.treeCanopy, count);
  trunks.castShadow = castShadow;
  canopies.castShadow = castShadow;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  positions.forEach((p, idx) => {
    dummy.position.set(p.x, 0.65 * p.scale, p.z);
    dummy.scale.setScalar(p.scale);
    dummy.rotation.y = p.tint * Math.PI * 2;
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, 1.95 * p.scale, p.z);
    dummy.updateMatrix();
    canopies.setMatrixAt(idx, dummy.matrix);

    color.setHSL(0.35 + (p.tint - 0.5) * 0.04, 0.58, 0.26 + p.tint * 0.12);
    canopies.setColorAt(idx, color);
  });

  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();

  treeGroup.add(trunks, canopies);
  return treeGroup;
}

export function buildPathwayRoadNetwork(
  locations: CampusLocation[],
  pathways: PathwayEdge[],
  mats: CampusMaterials,
): THREE.Group {
  const netGroup = new THREE.Group();
  const locMap = new Map(locations.map((l) => [l.id, l]));

  // Outer blueprint boundary roads (NW BGS Circle/Beekanahalli + South Water Tank Road)
  const addRoadSegment = (x1: number, y1: number, x2: number, y2: number, width: number, mat: THREE.Material) => {
    const a = toWorldCoords(x1, y1);
    const b = toWorldCoords(x2, y2);
    const dx = b.wx - a.wx;
    const dz = b.wz - a.wz;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const geo = new THREE.BoxGeometry(len, 0.06, width);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((a.wx + b.wx) / 2, 0.035, (a.wz + b.wz) / 2);
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.receiveShadow = true;
    netGroup.add(mesh);
  };

  addRoadSegment(10, 478, 254, 396, 2.2, mats.asphaltRoad);
  addRoadSegment(254, 396, 680, 106, 2.2, mats.asphaltRoad);
  addRoadSegment(62, 612, 950, 612, 2.2, mats.asphaltRoad);

  for (const edge of pathways) {
    const from = locMap.get(edge.fromLocationId);
    const to = locMap.get(edge.toLocationId);
    if (!from || !to) continue;
    const width = edge.pathType === 'paved_road' ? 1.55 : 0.78;
    const mat = edge.restricted
      ? mats.restrictedPath
      : edge.pathType === 'paved_road'
        ? mats.asphaltRoad
        : mats.walkwayStone;
    addRoadSegment(from.x, from.y, to.x, to.y, width, mat);
  }

  // Roundabout (RA) architectural island
  const ra = locations.find((l) => l.slug === 'jct-roundabout-ra');
  if (ra) {
    const { wx, wz } = toWorldCoords(ra.x, ra.y);
    const curb = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.8, 0.24, 24), mats.plinthConcrete);
    curb.position.set(wx, 0.12, wz);
    netGroup.add(curb);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.34, 24), mats.accentOrange);
    core.position.set(wx, 0.17, wz);
    netGroup.add(core);
  }

  return netGroup;
}
