import * as THREE from 'three';

export interface DBlockExtensionResult {
  group: THREE.Group;
  dBlockCurve: THREE.CatmullRomCurve3;
  entranceToDBlockCurve: THREE.CatmullRomCurve3;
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

function buildShadeTree(
  scale: number,
  banded: boolean,
  rand: () => number,
  trunkMat: THREE.Material,
  bandWhiteMat: THREE.Material,
  bandRedMat: THREE.Material,
  canopyMats: THREE.Material[],
  geos: THREE.BufferGeometry[],
): THREE.Group {
  const tree = new THREE.Group();
  const trunkH = 3.5 + rand() * 1.4;
  const trunkGeo = new THREE.CylinderGeometry(0.15 * scale, 0.26 * scale, trunkH * scale, 8);
  geos.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = (trunkH * scale) / 2;
  trunk.rotation.z = (rand() - 0.5) * 0.06;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  if (banded) {
    const bandGeo = new THREE.CylinderGeometry(0.24 * scale, 0.255 * scale, 0.42 * scale, 8);
    geos.push(bandGeo);
    const b1 = new THREE.Mesh(bandGeo, bandWhiteMat);
    b1.position.y = 0.72 * scale;
    const b2 = new THREE.Mesh(bandGeo, bandRedMat);
    b2.position.y = 1.16 * scale;
    const b3 = new THREE.Mesh(bandGeo, bandWhiteMat);
    b3.position.y = 1.6 * scale;
    tree.add(b1, b2, b3);
  }

  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  geos.push(puffGeo);
  const crown = new THREE.Group();
  crown.position.y = trunkH * scale;
  crown.userData['isCanopy'] = true;
  const count = 6 + Math.floor(rand() * 3);
  for (let i = 0; i < count; i++) {
    const puff = new THREE.Mesh(puffGeo, canopyMats[Math.floor(rand() * canopyMats.length)]);
    puff.scale.set((1.6 + rand() * 1.1) * scale, (1.0 + rand() * 0.6) * scale, (1.6 + rand() * 1.0) * scale);
    const ang = (i / count) * Math.PI * 2 + rand() * 0.4;
    const dist = (i === 0 ? 0.1 : 1.0 + rand() * 1.25) * scale;
    puff.position.set(
      Math.cos(ang) * dist,
      (0.55 + (i === 0 ? 1.1 : rand() * 1.0)) * scale,
      Math.sin(ang) * dist,
    );
    puff.castShadow = true;
    puff.receiveShadow = true;
    crown.add(puff);
  }
  tree.add(crown);
  return tree;
}

/** Builds crisp 3D metallic roof lettering "AIT" facing -Z down the stone walkway */
function buildAitRoofLetters(geos: THREE.BufferGeometry[], mats: THREE.Material[]): THREE.Group {
  const grp = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b2824, roughness: 0.42, metalness: 0.62 });
  mats.push(metalMat);
  const d = 0.45;
  const barGeo = (w: number, h: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    geos.push(g);
    return g;
  };
  // Letter 'A' (left, x = -3.6)
  const aLeft = new THREE.Mesh(barGeo(0.55, 3.3), metalMat);
  aLeft.position.set(-4.3, 1.55, 0);
  aLeft.rotation.z = -0.25;
  const aRight = new THREE.Mesh(barGeo(0.55, 3.3), metalMat);
  aRight.position.set(-2.9, 1.55, 0);
  aRight.rotation.z = 0.25;
  const aMid = new THREE.Mesh(barGeo(1.7, 0.48), metalMat);
  aMid.position.set(-3.6, 1.05, 0);

  // Letter 'I' (center, x = 0)
  const iVert = new THREE.Mesh(barGeo(0.62, 3.15), metalMat);
  iVert.position.set(0, 1.58, 0);
  const iTop = new THREE.Mesh(barGeo(1.9, 0.48), metalMat);
  iTop.position.set(0, 2.95, 0);
  const iBot = new THREE.Mesh(barGeo(1.9, 0.48), metalMat);
  iBot.position.set(0, 0.24, 0);

  // Letter 'T' (right, x = +3.6)
  const tVert = new THREE.Mesh(barGeo(0.62, 3.15), metalMat);
  tVert.position.set(3.6, 1.58, 0);
  const tTop = new THREE.Mesh(barGeo(2.9, 0.54), metalMat);
  tTop.position.set(3.6, 2.95, 0);

  for (const m of [aLeft, aRight, aMid, iVert, iTop, iBot, tVert, tTop]) {
    m.castShadow = true;
    grp.add(m);
  }
  return grp;
}

/**
 * Extends Route 1 WEST from Junction 1 (left turn) down the shaded boulevard
 * past the crosswalk grid and yellow-black striped curbs, then turns LEFT onto
 * the stone-slab garden walkway straight up to the iconic pink D-Block (AIT Main Building).
 */
export function buildDBlockExtension(
  maxAniso: number,
  rand: () => number,
  asphaltTex: THREE.CanvasTexture,
  dappleTex: THREE.CanvasTexture,
): DBlockExtensionResult {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const swayList: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }> = [];

  const registerSway = (obj: THREE.Object3D, amp = 0.02) => {
    const target = obj.children.find((c) => c.userData['isCanopy']) ?? obj;
    swayList.push({ obj: target, baseRotZ: target.rotation.z, phase: rand() * Math.PI * 2, amp });
  };

  // ---------- PROCEDURAL TEXTURES ----------
  const hazardTex = makeCanvasTex(
    256,
    64,
    (ctx, w, h) => {
      for (let x = 0; x < w; x += 32) {
        ctx.fillStyle = (x / 32) % 2 === 0 ? '#facc15' : '#1e293b';
        ctx.fillRect(x, 0, 32, h);
      }
    },
    maxAniso,
    6,
    1,
    texs,
  );

  const stoneWalkTex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#6f6457'; // earthy grout joints with dry leaves feel
      ctx.fillRect(0, 0, w, h);
      const cols = 4;
      const rows = 4;
      const cw = w / cols;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const shade = 148 + Math.floor((r * 7 + c * 13) % 28);
          ctx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 10})`;
          ctx.fillRect(c * cw + 6, r * rh + 6, cw - 12, rh - 12);
          ctx.strokeStyle = 'rgba(70,62,54,0.45)';
          ctx.lineWidth = 3;
          ctx.strokeRect(c * cw + 6, r * rh + 6, cw - 12, rh - 12);
        }
      }
    },
    maxAniso,
    2,
    12,
    texs,
  );

  const terrazzoTex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#e7dcc8';
      ctx.fillRect(0, 0, w, h);
      const colors = ['#b49272', '#d7c3a8', '#8c725a', '#4a5551', '#f3ede1'];
      for (let i = 0; i < 420; i++) {
        const cx = ((i * 73) % w);
        const cy = ((i * 137) % h);
        const r = 6 + (i % 14);
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r * 0.9, cy - r * 0.2);
        ctx.lineTo(cx + r * 0.6, cy + r * 0.8);
        ctx.lineTo(cx - r * 0.7, cy + r * 0.6);
        ctx.lineTo(cx - r * 0.9, cy - r * 0.3);
        ctx.closePath();
        ctx.fill();
      }
      // Grid border lines
      ctx.strokeStyle = '#efe7d8';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
    },
    maxAniso,
    4,
    3,
    texs,
  );

  const redRoofTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#9f2a36';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      for (let x = 0; x < w; x += 16) {
        ctx.fillRect(x, 0, 5, h);
      }
    },
    maxAniso,
    8,
    2,
    texs,
  );

  // ---------- SHARED MATERIALS ----------
  const roadMat = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.88, metalness: 0.02 });
  const dappleMat = new THREE.MeshBasicMaterial({
    map: dappleTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xebe9e2,
    roughness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.72 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xd0d0cc, roughness: 0.86 });
  const studMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
  const bandWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.8 });
  const bandRedMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.75 });
  const canopyMats = [
    new THREE.MeshStandardMaterial({ color: 0x3f6e29, roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ color: 0x4f7f31, roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: 0x2f5a21, roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: 0x5e8a38, roughness: 0.82 }),
  ];
  const lawnMat = new THREE.MeshStandardMaterial({ color: 0x7c8d52, roughness: 0.96 });
  const hedgeGreenMat = new THREE.MeshStandardMaterial({ color: 0x6c8e2d, roughness: 0.9 });
  const crotonRedMat = new THREE.MeshStandardMaterial({ color: 0x7f1d28, roughness: 0.86 });
  const bougPinkMat = new THREE.MeshStandardMaterial({ color: 0xbe185d, roughness: 0.84 });
  mats.push(
    roadMat, dappleMat, lineMat, hazardMat, curbMat, studMat, trunkMat,
    bandWhiteMat, bandRedMat, ...canopyMats, lawnMat, hedgeGreenMat, crotonRedMat, bougPinkMat,
  );

  // ---------- 1. EXTENDED WESTERN GROUND & LAWN PLOTS ----------
  const westGroundGeo = new THREE.PlaneGeometry(118, 130);
  const westGroundMat = new THREE.MeshStandardMaterial({ color: 0xb7a078, roughness: 0.96 });
  const westGround = new THREE.Mesh(westGroundGeo, westGroundMat);
  westGround.rotation.x = -Math.PI / 2;
  westGround.position.set(-66, -0.058, -94);
  westGround.receiveShadow = true;
  group.add(westGround);
  geos.push(westGroundGeo);
  mats.push(westGroundMat);

  // Garden lawn beds flanking D-Block walkway (Z = -102 .. -60)
  const gardenLawnGeo = new THREE.PlaneGeometry(54, 42);
  const gardenLawn = new THREE.Mesh(gardenLawnGeo, lawnMat);
  gardenLawn.rotation.x = -Math.PI / 2;
  gardenLawn.position.set(-72, -0.02, -83);
  gardenLawn.receiveShadow = true;
  group.add(gardenLawn);
  geos.push(gardenLawnGeo);

  // ---------- 2. WEST BOULEVARD (JUNCTION 1 -> X = -88, Z = -108) ----------
  const roadLen = 88;
  const wRoadGeo = new THREE.PlaneGeometry(roadLen, 9.6);
  const wRoad = new THREE.Mesh(wRoadGeo, roadMat);
  wRoad.rotation.x = -Math.PI / 2;
  wRoad.position.set(-46, 0.0, -108);
  wRoad.receiveShadow = true;
  group.add(wRoad);

  const wDapGeo = new THREE.PlaneGeometry(roadLen, 9.8);
  const wDap = new THREE.Mesh(wDapGeo, dappleMat);
  wDap.rotation.x = -Math.PI / 2;
  wDap.position.set(-46, 0.012, -108);
  group.add(wDap);

  const wLineGeo = new THREE.PlaneGeometry(roadLen, 0.16);
  const wLineN = new THREE.Mesh(wLineGeo, lineMat);
  wLineN.rotation.x = -Math.PI / 2;
  wLineN.position.set(-46, 0.016, -112.4);
  const wLineS = new THREE.Mesh(wLineGeo, lineMat);
  wLineS.rotation.x = -Math.PI / 2;
  wLineS.position.set(-46, 0.016, -103.6);
  group.add(wLineN, wLineS);

  // Crosswalk rumble grid at X = -20 .. -25.5
  const cBarGeo = new THREE.PlaneGeometry(0.2, 8.6);
  const studGeo = new THREE.BoxGeometry(0.1, 0.045, 0.14);
  for (let i = 0; i < 4; i++) {
    const cx = -20.5 - i * 1.45;
    const bar = new THREE.Mesh(cBarGeo, lineMat);
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(cx, 0.02, -108);
    group.add(bar);
    for (let sz = -111.5; sz <= -104.5; sz += 1.4) {
      const stud = new THREE.Mesh(studGeo, studMat);
      stud.position.set(cx, 0.03, sz);
      group.add(stud);
    }
  }

  // Yellow-and-black striped curbs flanking the west boulevard (with turn-in gap at X = -64.5 .. -71.5)
  const curbNGeo = new THREE.BoxGeometry(84, 0.34, 0.72);
  const curbN = new THREE.Mesh(curbNGeo, hazardMat);
  curbN.position.set(-46, 0.17, -113.1);
  curbN.receiveShadow = true;
  group.add(curbN);

  const curbS1Geo = new THREE.BoxGeometry(57, 0.34, 0.72);
  const curbS1 = new THREE.Mesh(curbS1Geo, hazardMat);
  curbS1.position.set(-36, 0.17, -102.9);
  curbS1.receiveShadow = true;
  group.add(curbS1);

  const curbS2Geo = new THREE.BoxGeometry(19, 0.34, 0.72);
  const curbS2 = new THREE.Mesh(curbS2Geo, hazardMat);
  curbS2.position.set(-81, 0.17, -102.9);
  curbS2.receiveShadow = true;
  group.add(curbS2);

  // Pink-base streetlamp pole on the left curb (0:28) + black-yellow corner bollard (0:31)
  const pinkBaseGeo = new THREE.BoxGeometry(0.55, 0.6, 0.55);
  const pinkBaseMat = new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.7 });
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 6.2, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.45, metalness: 0.7 });
  const lampBase = new THREE.Mesh(pinkBaseGeo, pinkBaseMat);
  lampBase.position.set(-51.5, 0.3, -102.6);
  const lampPole = new THREE.Mesh(poleGeo, poleMat);
  lampPole.position.set(-51.5, 3.4, -102.6);
  group.add(lampBase, lampPole);

  const bollardGeo = new THREE.BoxGeometry(0.32, 1.05, 0.32);
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
  const bollard = new THREE.Mesh(bollardGeo, bollardMat);
  bollard.position.set(-64.2, 0.52, -102.6);
  bollard.castShadow = true;
  group.add(bollard);

  geos.push(wRoadGeo, wDapGeo, wLineGeo, cBarGeo, studGeo, curbNGeo, curbS1Geo, curbS2Geo, pinkBaseGeo, poleGeo, bollardGeo);
  mats.push(pinkBaseMat, poleMat, bollardMat);

  // ---------- 3. STONE-SLAB GARDEN WALKWAY (X = -68, Z = -103.5 -> -67.5) ----------
  const walkGeo = new THREE.PlaneGeometry(4.4, 36.5);
  const walkMat = new THREE.MeshStandardMaterial({ map: stoneWalkTex, roughness: 0.92 });
  const walkMesh = new THREE.Mesh(walkGeo, walkMat);
  walkMesh.rotation.x = -Math.PI / 2;
  walkMesh.position.set(-68, 0.02, -85.5);
  walkMesh.receiveShadow = true;
  group.add(walkMesh);

  // Low stone curbs & trimmed golden-green duranta hedges along both sides
  const sideCurbGeo = new THREE.BoxGeometry(0.28, 0.22, 36);
  const hedgeGeo = new THREE.BoxGeometry(1.15, 0.95, 34);
  for (const sx of [-70.4, -65.6]) {
    const sc = new THREE.Mesh(sideCurbGeo, curbMat);
    sc.position.set(sx, 0.11, -85.5);
    group.add(sc);
  }
  for (const hx of [-71.35, -64.65]) {
    const h = new THREE.Mesh(hedgeGeo, hedgeGreenMat);
    h.position.set(hx, 0.48, -85.5);
    h.castShadow = true;
    h.receiveShadow = true;
    group.add(h);
  }

  // Crimson crotons & magenta bougainvillea shrubs along the garden walkway
  const bushGeo = new THREE.IcosahedronGeometry(1.05, 1);
  const bougSpots: Array<[number, number, THREE.Material, number]> = [
    [-72.8, -96.5, bougPinkMat, 1.35],
    [-63.0, -94.0, bougPinkMat, 1.25],
    [-72.6, -82.0, crotonRedMat, 1.15],
    [-63.2, -78.5, crotonRedMat, 1.1],
    [-72.2, -68.0, crotonRedMat, 1.45],
    [-63.6, -68.0, crotonRedMat, 1.45],
    [-75.5, -72.0, bougPinkMat, 1.2],
    [-60.5, -71.5, bougPinkMat, 1.15],
    [-76.8, -88.0, hedgeGreenMat, 1.3],
    [-59.2, -88.0, hedgeGreenMat, 1.2],
  ];
  for (const [bx, bz, mat, sc] of bougSpots) {
    const b = new THREE.Mesh(bushGeo, mat);
    b.position.set(bx, 0.95 * sc, bz);
    b.scale.set(sc * 1.15, sc * 0.9, sc);
    b.castShadow = true;
    group.add(b);
  }

  // Wide concrete approach steps rising up to the portico terrace (Z = -67.5 -> -64.2)
  const stepGeo = new THREE.BoxGeometry(5.6, 0.22, 0.62);
  for (let i = 0; i < 6; i++) {
    const st = new THREE.Mesh(stepGeo, curbMat);
    st.position.set(-68, 0.11 + i * 0.2, -67.5 + i * 0.56);
    st.receiveShadow = true;
    group.add(st);
  }

  // Terracotta square planter pots flanking upper landing (1:17 - 1:25)
  const potGeo = new THREE.BoxGeometry(0.95, 0.85, 0.95);
  const potMat = new THREE.MeshStandardMaterial({ color: 0x9c5a44, roughness: 0.82 });
  for (const px of [-71.6, -64.4]) {
    const pot = new THREE.Mesh(potGeo, potMat);
    pot.position.set(px, 1.55, -62.5);
    pot.castShadow = true;
    group.add(pot);
  }

  geos.push(walkGeo, sideCurbGeo, hedgeGeo, bushGeo, stepGeo, potGeo);
  mats.push(walkMat, potMat);

  // ---------- 4. HERO LANDMARK: D-BLOCK (AIT MAIN BUILDING) ----------
  const pinkWallMat = new THREE.MeshStandardMaterial({ color: 0xe6b4b4, roughness: 0.78 });
  const creamTrimMat = new THREE.MeshStandardMaterial({ color: 0xf4ece4, roughness: 0.75 });
  const maroonBandMat = new THREE.MeshStandardMaterial({ color: 0xa35463, roughness: 0.72 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.22, metalness: 0.5 });
  const redRoofMat = new THREE.MeshStandardMaterial({ map: redRoofTex, roughness: 0.65 });
  const terrazzoMat = new THREE.MeshStandardMaterial({ map: terrazzoTex, roughness: 0.52 });
  const gateMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.55, metalness: 0.5 });

  // Main 3-story soft-pink academic block (facing -Z toward walkway)
  const bodyGeo = new THREE.BoxGeometry(56, 13.8, 12.5);
  const body = new THREE.Mesh(bodyGeo, pinkWallMat);
  body.position.set(-68, 7.6, -47.0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Horizontal maroon spandrel bands, cream ledges & continuous dark glass window ribbons
  const bandGeo = new THREE.BoxGeometry(56.4, 0.72, 12.8);
  const winRibbonGeo = new THREE.BoxGeometry(52, 1.45, 0.26);
  for (let f = 0; f < 3; f++) {
    const fy = 3.2 + f * 3.85;
    const band = new THREE.Mesh(bandGeo, f === 2 ? maroonBandMat : creamTrimMat);
    band.position.set(-68, fy + 1.4, -47.0);
    const spandrel = new THREE.Mesh(bandGeo, maroonBandMat);
    spandrel.position.set(-68, fy - 0.95, -47.0);
    const wStrip = new THREE.Mesh(winRibbonGeo, winMat);
    wStrip.position.set(-68, fy + 0.15, -53.3);
    group.add(band, spandrel, wStrip);
  }

  // Crazy-paving mosaic terrazzo portico terrace floor (elevated at Y = 1.15)
  const porchGeo = new THREE.BoxGeometry(16.0, 1.15, 11.4);
  const porch = new THREE.Mesh(porchGeo, terrazzoMat);
  porch.position.set(-68, 0.575, -58.8);
  porch.receiveShadow = true;
  group.add(porch);

  // Dark green marble star inlay medallion right at center of mosaic portico (1:40)
  const inlayGeo = new THREE.CylinderGeometry(1.5, 1.5, 0.04, 8);
  const inlayMat = new THREE.MeshStandardMaterial({ color: 0x334e40, roughness: 0.4 });
  const inlay = new THREE.Mesh(inlayGeo, inlayMat);
  inlay.position.set(-68, 1.17, -58.2);
  group.add(inlay);

  // Twin cream-pink column clusters supporting the coffered portico canopy
  const colGeo = new THREE.CylinderGeometry(0.28, 0.3, 4.9, 12);
  for (const cx of [-74.6, -73.8, -62.2, -61.4]) {
    for (const cz of [-63.4, -55.2]) {
      const col = new THREE.Mesh(colGeo, pinkWallMat);
      col.position.set(cx, 3.6, cz);
      col.castShadow = true;
      group.add(col);
    }
  }

  // Wide portico fascia beam + sloped red corrugated gable roof
  const porticoRoofSlabGeo = new THREE.BoxGeometry(16.8, 0.95, 11.8);
  const porticoSlab = new THREE.Mesh(porticoRoofSlabGeo, creamTrimMat);
  porticoSlab.position.set(-68, 6.2, -58.8);
  porticoSlab.castShadow = true;
  const redSlopeGeo = new THREE.BoxGeometry(17.2, 0.25, 6.6);
  const redSlopeF = new THREE.Mesh(redSlopeGeo, redRoofMat);
  redSlopeF.position.set(-68, 7.25, -61.8);
  redSlopeF.rotation.x = 0.26;
  const redSlopeB = new THREE.Mesh(redSlopeGeo, redRoofMat);
  redSlopeB.position.set(-68, 7.25, -55.8);
  redSlopeB.rotation.x = -0.26;
  group.add(porticoSlab, redSlopeF, redSlopeB);

  // Iconic giant 3D metallic "A I T" letters mounted right on top of the red portico roof!
  const aitLetters = buildAitRoofLetters(geos, mats);
  aitLetters.position.set(-68, 8.2, -57.8);
  group.add(aitLetters);

  // Lobby marble steps + dark open lobby entrance + collapsible metal grill gates
  const lobbyStepGeo = new THREE.BoxGeometry(7.8, 0.22, 0.55);
  for (let i = 0; i < 5; i++) {
    const ls = new THREE.Mesh(lobbyStepGeo, creamTrimMat);
    ls.position.set(-68, 1.25 + i * 0.2, -55.6 + i * 0.5);
    group.add(ls);
  }
  const doorVoidGeo = new THREE.BoxGeometry(5.6, 3.4, 0.4);
  const doorVoid = new THREE.Mesh(doorVoidGeo, winMat);
  doorVoid.position.set(-68, 3.85, -53.25);
  const grillGeo = new THREE.BoxGeometry(0.6, 3.2, 0.2);
  const grillL = new THREE.Mesh(grillGeo, gateMat);
  grillL.position.set(-70.6, 3.8, -53.4);
  const grillR = new THREE.Mesh(grillGeo, gateMat);
  grillR.position.set(-65.4, 3.8, -53.4);
  group.add(doorVoid, grillL, grillR);

  geos.push(bodyGeo, bandGeo, winRibbonGeo, porchGeo, inlayGeo, colGeo, porticoRoofSlabGeo, redSlopeGeo, lobbyStepGeo, doorVoidGeo, grillGeo);
  mats.push(pinkWallMat, creamTrimMat, maroonBandMat, winMat, redRoofMat, terrazzoMat, gateMat, inlayMat);

  // ---------- 5. SHADE TREES & BANDED PALMS ALONG BOULEVARD & GARDEN ----------
  const treeCoords: Array<[number, number, number, boolean]> = [
    // Along West Boulevard from Junction 1
    [-10, -100.5, 1.2, true],
    [-18, -116.0, 1.25, false],
    [-26, -100.2, 1.22, true],
    [-34, -116.2, 1.28, false],
    [-42, -100.4, 1.18, true],
    [-50, -116.0, 1.24, false],
    [-58, -100.5, 1.22, false],
    [-76, -100.2, 1.28, true],
    [-72, -116.0, 1.25, false],
    [-86, -108.0, 1.38, false],
    [-90, -116.0, 1.34, false],
    // Framing the D-Block stone-slab garden lawns
    [-82, -92, 1.3, false],
    [-84, -76, 1.32, false],
    [-55, -92, 1.24, false],
    [-54, -76, 1.26, false],
  ];
  for (const [tx, tz, ts, banded] of treeCoords) {
    const t = buildShadeTree(ts, banded, rand, trunkMat, bandWhiteMat, bandRedMat, canopyMats, geos);
    t.position.set(tx, 0, tz);
    registerSway(t, 0.02);
    group.add(t);
  }

  // ---------- 6. CONNECTED ROUTE CURVES ----------
  const junction1LeftPts = [
    new THREE.Vector3(-1.8, 0.14, 0.5),
    new THREE.Vector3(-1.8, 0.14, -14),
    new THREE.Vector3(-1.6, 0.14, -30),
    new THREE.Vector3(-1.2, 0.14, -48),
    new THREE.Vector3(0.0, 0.14, -67.5),
    new THREE.Vector3(0.0, 0.14, -84),
    new THREE.Vector3(-0.4, 0.14, -100.5),
    new THREE.Vector3(-2.6, 0.14, -106.5), // Turning LEFT at Junction 1!
    new THREE.Vector3(-9.5, 0.14, -108.0),
  ];
  const dBlockPts = [
    new THREE.Vector3(-9.5, 0.14, -108.0),
    new THREE.Vector3(-23.0, 0.14, -108.0),  // Crosswalk rumble strip
    new THREE.Vector3(-46.0, 0.14, -107.8),  // Shaded boulevard past pink-base pole
    new THREE.Vector3(-64.5, 0.14, -106.8),  // Starting left turn at black bollard
    new THREE.Vector3(-68.0, 0.16, -101.0),  // Entering stone-slab garden walkway
    new THREE.Vector3(-68.0, 0.16, -84.0),   // Crotons, bougainvillea & hedges both sides
    new THREE.Vector3(-68.0, 0.16, -69.0),   // Bottom of concrete approach steps
    new THREE.Vector3(-68.0, 1.32, -63.0),   // Top of steps under giant AIT letters!
    new THREE.Vector3(-68.0, 1.32, -57.2),   // Inside mosaic terrazzo portico facing D-Block lobby
  ];

  const dBlockCurve = new THREE.CatmullRomCurve3(dBlockPts, false, 'centripetal', 0.35);
  const entranceToDBlockCurve = new THREE.CatmullRomCurve3(
    [...junction1LeftPts, ...dBlockPts.slice(1)],
    false,
    'centripetal',
    0.35,
  );

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
  };

  return {
    group,
    dBlockCurve,
    entranceToDBlockCurve,
    swayingCanopies: swayList,
    dispose,
  };
}
