import * as THREE from 'three';

export interface Jct3AdminExtensionResult {
  group: THREE.Group;
  jct3ToAdminCurve: THREE.CatmullRomCurve3;
  swayingCanopies: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }>;
  dispose: () => void;
}

function makeCanvasTex(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAniso: number,
  repeatX: number,
  repeatY: number,
  texs: THREE.Texture[],
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  if (repeatX > 1 || repeatY > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  texs.push(tex);
  return tex;
}

/**
 * Builds the Junction 3 (Boys Hostel fork) -> Administrative Block corridor:
 * Asphalt Y-fork white edge curve -> red/white curb entry -> crimson acalypha hedge ->
 * zig-zag terracotta paver walkway with yellow/black curbs ->
 * Department of Information Science & Engineering (ISE) cream/yellow wing with carved boulder (left) ->
 * manicured lawn, royal palms, cone shrub & S.T.N Amphitheatre arched concrete entrance (right) ->
 * white/black paneled Administrative Block entrance portico with blue glass wall & pebble bed.
 */
export function buildJct3AdminExtension(
  maxAniso: number,
  rand: () => number,
  sharedAsphaltTex: THREE.CanvasTexture,
): Jct3AdminExtensionResult {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const swayList: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }> = [];

  // Shared local frame matching Junction 3 fork
  const anchorPos = new THREE.Vector3(-244.0, 0.015, -228.0);
  const anchorRotY = 0.36;
  const root = new THREE.Group();
  root.position.copy(anchorPos);
  root.rotation.y = anchorRotY;
  group.add(root);

  // Move corridor slightly east/south from Junction 3 fork along its own walkway heading
  const local = new THREE.Group();
  local.position.set(14.5, 0, 12.5);
  local.rotation.y = -0.22;
  root.add(local);

  // ---------- PROCEDURAL TEXTURES ----------
  // Interlocking zig-zag terracotta paver walkway
  const zigPaverTex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#a8906b';
      ctx.fillRect(0, 0, w, h);
      const rows = 14;
      const cols = 10;
      const rh = h / rows;
      const cw = w / cols;
      ctx.strokeStyle = 'rgba(72, 54, 34, 0.55)';
      ctx.lineWidth = 2;
      for (let r = 0; r < rows; r++) {
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + (r % 2 === 0 ? 0 : cw * 0.5);
          const y = r * rh;
          const tint = Math.floor((rand() - 0.5) * 18);
          ctx.fillStyle = `rgb(${182 + tint}, ${152 + tint}, ${112 + Math.floor(tint * 0.7)})`;
          ctx.beginPath();
          ctx.moveTo(x + 2, y + 2);
          ctx.lineTo(x + cw * 0.5, y + 7);
          ctx.lineTo(x + cw - 2, y + 2);
          ctx.lineTo(x + cw - 2, y + rh - 2);
          ctx.lineTo(x + cw * 0.5, y + rh + 4);
          ctx.lineTo(x + 2, y + rh - 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    },
    maxAniso,
    3,
    18,
    texs,
  );

  // Yellow & black striped curb texture
  const yellowBlackCurbTex = makeCanvasTex(
    256,
    64,
    (ctx, w, h) => {
      for (let x = 0; x < w; x += 32) {
        ctx.fillStyle = (x / 32) % 2 === 0 ? '#eab308' : '#1e293b';
        ctx.fillRect(x, 0, 32, h);
      }
    },
    maxAniso,
    12,
    1,
    texs,
  );

  // Red & white entry threshold curb texture
  const redWhiteCurbTex = makeCanvasTex(
    256,
    64,
    (ctx, w, h) => {
      for (let x = 0; x < w; x += 32) {
        ctx.fillStyle = (x / 32) % 2 === 0 ? '#b91c1c' : '#f1f5f9';
        ctx.fillRect(x, 0, 32, h);
      }
    },
    maxAniso,
    4,
    1,
    texs,
  );

  // Department of Information Science and Engineering signboard
  const iseSignTex = makeCanvasTex(
    512,
    96,
    (ctx, w, h) => {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#1e3a8a';
      ctx.textAlign = 'center';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('DEPARTMENT OF', w / 2, 34);
      ctx.font = 'bold 21px sans-serif';
      ctx.fillText('INFORMATION SCIENCE AND ENGINEERING', w / 2, 68);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // Administrative Block blue rooftop fascia sign
  const adminSignTex = makeCanvasTex(
    512,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#dbeafe';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText('ಆಡಳಿತ ಭವನ', w / 2, 50);
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('ADMINISTRATIVE BLOCK', w / 2, 98);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // White & black architectural grid panel cladding for Admin portico columns
  const gridPanelTex = makeCanvasTex(
    256,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 6;
      for (let x = 0; x <= w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // ---------- MATERIALS ----------
  const roadMat = new THREE.MeshStandardMaterial({ map: sharedAsphaltTex, roughness: 0.88 });
  const paverMat = new THREE.MeshStandardMaterial({ map: zigPaverTex, roughness: 0.86 });
  const ybCurbMat = new THREE.MeshStandardMaterial({ map: yellowBlackCurbTex, roughness: 0.8 });
  const rwCurbMat = new THREE.MeshStandardMaterial({ map: redWhiteCurbTex, roughness: 0.8 });
  const whiteLineMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const lawnMat = new THREE.MeshStandardMaterial({ color: 0x6f9840, roughness: 0.94 });
  const creamWallMat = new THREE.MeshStandardMaterial({ color: 0xf5f0e2, roughness: 0.8 });
  const yellowWallMat = new THREE.MeshStandardMaterial({ color: 0xdcc580, roughness: 0.82 });
  const terraRoofMat = new THREE.MeshStandardMaterial({ color: 0xc26346, roughness: 0.74 });
  const winGlassMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.25, metalness: 0.4 });
  const winFrameMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
  const iseSignMat = new THREE.MeshStandardMaterial({ map: iseSignTex, roughness: 0.45 });
  const adminSignMat = new THREE.MeshStandardMaterial({ map: adminSignTex, roughness: 0.35 });
  const gridPanelMat = new THREE.MeshStandardMaterial({ map: gridPanelTex, roughness: 0.35, metalness: 0.15 });
  const blueFacadeMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.18, metalness: 0.65 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.55 });
  const graniteMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
  const pebbleMat = new THREE.MeshStandardMaterial({ color: 0xc2b29a, roughness: 0.95 });
  const boulderMat = new THREE.MeshStandardMaterial({ color: 0x7c6f5a, roughness: 0.96 });
  const acalyphaMat = new THREE.MeshStandardMaterial({ color: 0x8f2d28, roughness: 0.88 });
  const shrubMat = new THREE.MeshStandardMaterial({ color: 0x5d8432, roughness: 0.86 });
  const coneShrubMat = new THREE.MeshStandardMaterial({ color: 0x849940, roughness: 0.84 });
  const potMat = new THREE.MeshStandardMaterial({ color: 0xb94a33, roughness: 0.75 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x726452, roughness: 0.94 });
  const palmFrondMat = new THREE.MeshStandardMaterial({ color: 0x365b28, roughness: 0.84 });
  const amphiCreamMat = new THREE.MeshStandardMaterial({ color: 0xe6d4a8, roughness: 0.78 });
  const amphiStepMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.88 });

  mats.push(
    roadMat, paverMat, ybCurbMat, rwCurbMat, whiteLineMat, lawnMat, creamWallMat, yellowWallMat,
    terraRoofMat, winGlassMat, winFrameMat, iseSignMat, adminSignMat, gridPanelMat, blueFacadeMat,
    darkWoodMat, graniteMat, pebbleMat, boulderMat, acalyphaMat, shrubMat, coneShrubMat, potMat,
    trunkMat, palmFrondMat, amphiCreamMat, amphiStepMat,
  );

  // ---------- 1. ASPHALT FORK APPROACH & RED/WHITE ENTRY THRESHOLD ----------
  const apronGeo = new THREE.PlaneGeometry(22, 18);
  const apron = new THREE.Mesh(apronGeo, roadMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.005, 8);
  apron.receiveShadow = true;
  local.add(apron);

  const edgeCurveGeo = new THREE.RingGeometry(6.8, 7.15, 24, 1, Math.PI * 0.5, Math.PI * 0.45);
  const edgeCurve = new THREE.Mesh(edgeCurveGeo, whiteLineMat);
  edgeCurve.rotation.x = -Math.PI / 2;
  edgeCurve.position.set(8.6, 0.018, 6.2);
  local.add(edgeCurve);

  const thresholdCurbGeo = new THREE.BoxGeometry(6.4, 0.14, 0.45);
  const thresholdCurb = new THREE.Mesh(thresholdCurbGeo, rwCurbMat);
  thresholdCurb.position.set(0, 0.07, 0);
  local.add(thresholdCurb);

  // Crimson acalypha hedge + terracotta planter on right corner (00:10–00:16)
  const hedgeGeo = new THREE.BoxGeometry(6.5, 1.35, 1.8);
  const hedge = new THREE.Mesh(hedgeGeo, acalyphaMat);
  hedge.position.set(7.2, 0.68, 1.2);
  hedge.castShadow = true;
  const potGeo = new THREE.BoxGeometry(0.85, 0.78, 0.85);
  const pot = new THREE.Mesh(potGeo, potMat);
  pot.position.set(3.8, 0.39, -0.4);
  const potPlantGeo = new THREE.ConeGeometry(0.32, 0.85, 8);
  const potPlant = new THREE.Mesh(potPlantGeo, shrubMat);
  potPlant.position.set(3.8, 1.15, -0.4);
  local.add(hedge, pot, potPlant);

  geos.push(apronGeo, edgeCurveGeo, thresholdCurbGeo, hedgeGeo, potGeo, potPlantGeo);

  // ---------- 2. ZIG-ZAG TERRACOTTA PAVER WALKWAY & YELLOW-BLACK CURBS ----------
  const walkwayLen = 68;
  const walkGeo = new THREE.PlaneGeometry(6.4, walkwayLen);
  const walk = new THREE.Mesh(walkGeo, paverMat);
  walk.rotation.x = -Math.PI / 2;
  walk.position.set(0, 0.015, -walkwayLen / 2);
  walk.receiveShadow = true;
  local.add(walk);

  // Left & right striped curbs
  const curbSideGeo = new THREE.BoxGeometry(0.35, 0.22, walkwayLen);
  const curbL = new THREE.Mesh(curbSideGeo, ybCurbMat);
  curbL.position.set(-3.35, 0.11, -walkwayLen / 2);
  const curbR = new THREE.Mesh(curbSideGeo, ybCurbMat);
  curbR.position.set(3.35, 0.11, -walkwayLen / 2);
  local.add(curbL, curbR);

  // Turn-in apron toward Administrative Block portico at the far left end (-Z = -60..-72)
  const plazaGeo = new THREE.PlaneGeometry(24, 18);
  const plaza = new THREE.Mesh(plazaGeo, paverMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(-8.5, 0.018, -62);
  plaza.receiveShadow = true;
  local.add(plaza);

  geos.push(walkGeo, curbSideGeo, plazaGeo);

  // ---------- 3. INFORMATION SCIENCE & ENGINEERING (ISE) WING (LEFT SIDE) ----------
  const iseGroup = new THREE.Group();
  iseGroup.position.set(-12.2, 0, -24);
  local.add(iseGroup);

  const iseLowGeo = new THREE.BoxGeometry(10.5, 5.4, 38);
  const iseLow = new THREE.Mesh(iseLowGeo, yellowWallMat);
  iseLow.position.set(0, 2.7, 0);
  iseLow.castShadow = true;
  iseLow.receiveShadow = true;

  const iseTopGeo = new THREE.BoxGeometry(10.7, 3.8, 38.2);
  const iseTop = new THREE.Mesh(iseTopGeo, creamWallMat);
  iseTop.position.set(0, 7.3, 0);
  iseTop.castShadow = true;

  const hipGeo = new THREE.ConeGeometry(8.8, 2.8, 4);
  for (const hz of [-12, 0, 12]) {
    const roof = new THREE.Mesh(hipGeo, terraRoofMat);
    roof.position.set(0, 10.6, hz);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.0, 1.0, 1.15);
    iseGroup.add(roof);
  }

  // White framed window grid facing walkway
  const winGeo = new THREE.BoxGeometry(0.18, 1.1, 1.6);
  for (let wz = -15; wz <= 15; wz += 6) {
    for (const wy of [2.4, 5.2, 7.7]) {
      const wFrame = new THREE.Mesh(winGeo, winFrameMat);
      wFrame.position.set(5.32, wy, wz);
      const wGlass = new THREE.Mesh(winGeo, winGlassMat);
      wGlass.scale.set(0.6, 0.82, 0.82);
      wGlass.position.set(5.38, wy, wz);
      iseGroup.add(wFrame, wGlass);
    }
  }

  // Blue/white ISE department signboard
  const iseSignGeo = new THREE.PlaneGeometry(8.4, 1.65);
  const iseSign = new THREE.Mesh(iseSignGeo, iseSignMat);
  iseSign.rotation.y = Math.PI / 2;
  iseSign.position.set(5.42, 6.2, -2.5);
  iseGroup.add(iseLow, iseTop, iseSign);

  // Iconic large natural carved boulder near front left corner (00:02–00:20)
  const rockGeo = new THREE.DodecahedronGeometry(2.05, 1);
  const boulder = new THREE.Mesh(rockGeo, boulderMat);
  boulder.scale.set(1.1, 1.05, 0.9);
  boulder.position.set(-5.8, 1.3, -4.5);
  boulder.castShadow = true;
  local.add(boulder);

  // Low green shrub border along left curb
  const bushGeo = new THREE.SphereGeometry(0.95, 10, 8);
  for (let bz = -10; bz >= -48; bz -= 4.2) {
    const b = new THREE.Mesh(bushGeo, shrubMat);
    b.scale.set(1.1, 0.72, 1.25);
    b.position.set(-4.6, 0.55, bz);
    b.castShadow = true;
    local.add(b);
  }

  geos.push(iseLowGeo, iseTopGeo, hipGeo, winGeo, iseSignGeo, rockGeo, bushGeo);

  // ---------- 4. RIGHT-SIDE MANICURED LAWN, PALMS & S.T.N AMPHITHEATRE ARCH ----------
  const lawnGeo = new THREE.PlaneGeometry(36, 72);
  const lawn = new THREE.Mesh(lawnGeo, lawnMat);
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(21.5, 0.01, -34);
  lawn.receiveShadow = true;
  local.add(lawn);

  // Cone-trimmed golden shrub + royal palms on lawn (00:17–00:35)
  const coneGeo = new THREE.ConeGeometry(1.4, 3.0, 10);
  const coneShrub = new THREE.Mesh(coneGeo, coneShrubMat);
  coneShrub.position.set(10.8, 1.6, -12.5);
  coneShrub.castShadow = true;
  local.add(coneShrub);

  const pTrunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 8.8, 8);
  const frondGeo = new THREE.ConeGeometry(0.6, 3.4, 5);
  for (const [px, pz, sc] of [
    [13.5, -8.5, 1.05],
    [16.2, -11.0, 0.96],
    [18.5, -24.5, 0.92],
    [10.2, -48.5, 0.85], // Date palm right in front of Amphitheatre steps (01:00–01:05)
  ] as const) {
    const pGroup = new THREE.Group();
    pGroup.position.set(px, 0, pz);
    pGroup.scale.setScalar(sc);
    const tr = new THREE.Mesh(pTrunkGeo, trunkMat);
    tr.position.y = 4.4;
    tr.castShadow = true;
    const crown = new THREE.Group();
    crown.position.y = 8.6;
    for (let i = 0; i < 7; i++) {
      const f = new THREE.Mesh(frondGeo, palmFrondMat);
      const a = (i / 7) * Math.PI * 2;
      f.rotation.z = Math.PI * 0.42;
      f.rotation.y = a;
      f.position.set(Math.cos(a) * 1.1, 0.1, Math.sin(a) * 1.1);
      crown.add(f);
    }
    swayList.push({ obj: crown, baseRotZ: 0, phase: rand() * Math.PI * 2, amp: 0.03 });
    pGroup.add(tr, crown);
    local.add(pGroup);
  }

  // Cream arched Amphitheatre canopy portal & wide stepped terraces across the lawn (00:46–01:05)
  const amphiGroup = new THREE.Group();
  amphiGroup.position.set(17.2, 0, -54.0);
  amphiGroup.rotation.y = -0.18;
  local.add(amphiGroup);

  const archRoofGeo = new THREE.CylinderGeometry(3.2, 3.2, 6.2, 16, 1, false, 0, Math.PI);
  const archRoof = new THREE.Mesh(archRoofGeo, amphiCreamMat);
  archRoof.rotation.z = Math.PI / 2;
  archRoof.rotation.y = Math.PI / 2;
  archRoof.position.set(0, 3.0, 0);
  archRoof.castShadow = true;

  const archWallGeo = new THREE.BoxGeometry(1.1, 3.0, 6.2);
  const awL = new THREE.Mesh(archWallGeo, amphiCreamMat);
  awL.position.set(-2.6, 1.5, 0);
  const awR = new THREE.Mesh(archWallGeo, amphiCreamMat);
  awR.position.set(2.6, 1.5, 0);

  const stepGeo = new THREE.BoxGeometry(9.0, 0.35, 1.1);
  for (let s = 0; s < 6; s++) {
    const step = new THREE.Mesh(stepGeo, amphiStepMat);
    step.position.set(-6.5, 0.18 + s * 0.35, -3.5 + s * 0.9);
    step.receiveShadow = true;
    amphiGroup.add(step);
  }
  amphiGroup.add(archRoof, awL, awR);

  geos.push(lawnGeo, coneGeo, pTrunkGeo, frondGeo, archRoofGeo, archWallGeo, stepGeo);

  // ---------- 5. ADMINISTRATIVE BLOCK GRAND ENTRANCE (01:06–01:08) ----------
  const adminGroup = new THREE.Group();
  adminGroup.position.set(-14.5, 0, -61.5);
  adminGroup.rotation.y = Math.PI * 0.5; // Facing east toward walkway turn-in
  local.add(adminGroup);

  // Main wings flanking the grand glass entrance
  const adminBodyGeo = new THREE.BoxGeometry(22, 12.2, 11.5);
  const adminBody = new THREE.Mesh(adminBodyGeo, creamWallMat);
  adminBody.position.set(0, 6.1, -6.5);
  adminBody.castShadow = true;
  adminBody.receiveShadow = true;

  const adminLowBandGeo = new THREE.BoxGeometry(22.2, 4.2, 11.7);
  const adminLowBand = new THREE.Mesh(adminLowBandGeo, yellowWallMat);
  adminLowBand.position.set(0, 2.1, -6.5);

  // White & black grid-paneled monumental portico columns
  const colGeo = new THREE.BoxGeometry(2.6, 9.2, 1.6);
  const colL = new THREE.Mesh(colGeo, gridPanelMat);
  colL.position.set(-3.8, 4.6, 0.2);
  colL.castShadow = true;
  const colR = new THREE.Mesh(colGeo, gridPanelMat);
  colR.position.set(3.8, 4.6, 0.2);
  colR.castShadow = true;

  // Double-height reflective blue glass curtain wall + dark wood entrance doors
  const glassWallGeo = new THREE.BoxGeometry(5.2, 8.2, 0.35);
  const glassWall = new THREE.Mesh(glassWallGeo, blueFacadeMat);
  glassWall.position.set(0, 4.6, -0.5);

  const doorGeo = new THREE.BoxGeometry(2.6, 3.0, 0.45);
  const door = new THREE.Mesh(doorGeo, darkWoodMat);
  door.position.set(0, 2.0, -0.45);

  // Grand portico canopy overhang & blue rooftop fascia sign
  const canopyGeo = new THREE.BoxGeometry(14.5, 1.1, 6.2);
  const canopy = new THREE.Mesh(canopyGeo, creamWallMat);
  canopy.position.set(0, 9.3, 1.2);
  canopy.castShadow = true;

  const adminSignGeo = new THREE.BoxGeometry(8.6, 2.1, 0.28);
  const adminSign = new THREE.Mesh(adminSignGeo, adminSignMat);
  adminSign.position.set(0, 11.0, 1.8);

  // Wide dark granite entrance steps
  const gStepGeo = new THREE.BoxGeometry(12.2, 0.22, 0.7);
  for (let i = 0; i < 4; i++) {
    const gs = new THREE.Mesh(gStepGeo, graniteMat);
    gs.position.set(0, 0.11 + i * 0.22, 2.8 - i * 0.65);
    gs.receiveShadow = true;
    adminGroup.add(gs);
  }

  // Curved pebble planter bed + trimmed round shrub directly in front of entry
  const bedGeo = new THREE.CylinderGeometry(3.2, 3.2, 0.16, 18);
  const bed = new THREE.Mesh(bedGeo, pebbleMat);
  bed.scale.set(1.25, 1, 0.65);
  bed.position.set(-2.2, 0.08, 4.2);
  const bedShrub = new THREE.Mesh(bushGeo, shrubMat);
  bedShrub.scale.set(1.15, 1.15, 1.15);
  bedShrub.position.set(-1.1, 0.95, 3.6);
  bedShrub.castShadow = true;

  adminGroup.add(adminBody, adminLowBand, colL, colR, glassWall, door, canopy, adminSign, bed, bedShrub);

  geos.push(adminBodyGeo, adminLowBandGeo, colGeo, glassWallGeo, doorGeo, canopyGeo, adminSignGeo, gStepGeo, bedGeo);

  // ---------- 6. COMPUTE WORLD-SPACE ROUTE CURVE ----------
  // Transform local walkway points through root + local matrix so camera tracks the exact road
  root.updateMatrixWorld(true);
  const localPts = [
    new THREE.Vector3(4.5, 0.14, 10.5),  // Junction 3 asphalt fork near Boys Hostels
    new THREE.Vector3(1.2, 0.14, 4.2),   // Sweeping right along white edge curve toward red/white curb
    new THREE.Vector3(0.0, 0.14, -4.0),  // Stepping onto zig-zag pavers past crimson hedge & boulder
    new THREE.Vector3(0.0, 0.14, -18.0), // Passing Department of ISE wing (left) & cone shrub/lawn (right)
    new THREE.Vector3(0.0, 0.14, -36.0), // Straight shaded paver walkway beside manicured green lawn
    new THREE.Vector3(0.0, 0.14, -52.0), // Approaching curved corner & Amphitheatre arches (right)
    new THREE.Vector3(-2.6, 0.14, -60.5),// Turning left toward Administrative Block portico
    new THREE.Vector3(-8.2, 0.14, -61.5),// Arrived facing Administrative Block blue glass entrance & sign!
  ];
  const worldPts = localPts.map((p) => p.applyMatrix4(local.matrixWorld));
  const jct3ToAdminCurve = new THREE.CatmullRomCurve3(worldPts, false, 'centripetal', 0.35);

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
  };

  return {
    group,
    jct3ToAdminCurve,
    swayingCanopies: swayList,
    dispose,
  };
}
