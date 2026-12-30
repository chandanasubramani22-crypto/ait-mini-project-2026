import * as THREE from 'three';

export interface ABlockExtensionResult {
  group: THREE.Group;
  jct2ToABlockCurve: THREE.CatmullRomCurve3;
  jct2ToBgs1Curve: THREE.CatmullRomCurve3;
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
 * Builds the Junction 2 (E-Block atrium) -> BGS Block I (blue glass + red twin stairs)
 * -> covered interlocking I-paver breezeway -> "WAY TO A BLOCK" gate -> A-Block &
 * rounded teal "MECHANICAL ENGINEERING" doorway courtyard.
 */
export function buildABlockExtension(
  maxAniso: number,
  rand: () => number,
): ABlockExtensionResult {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const swayList: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }> = [];

  // ---------- PROCEDURAL TEXTURES ----------
  // Interlocking grey/terracotta I-paver blocks (matches 00:52–01:28)
  const iPaverTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#a8a29a';
      ctx.fillRect(0, 0, w, h);
      const rows = 8;
      const cols = 6;
      const rh = h / rows;
      const cw = w / cols;
      for (let r = 0; r < rows; r++) {
        const warmRow = r === 3 || r === 4;
        for (let c = 0; c < cols; c++) {
          const ox = c * cw + (r % 2 === 0 ? 0 : cw * 0.5);
          const oy = r * rh;
          ctx.fillStyle = warmRow
            ? (rand() > 0.35 ? '#c49a8e' : '#b7b0a7')
            : (rand() > 0.5 ? '#bab5ad' : '#a9a39b');
          ctx.fillRect(ox + 2, oy + 2, cw - 4, rh - 4);
          ctx.strokeStyle = 'rgba(55, 50, 46, 0.55)';
          ctx.lineWidth = 2;
          ctx.strokeRect(ox + 2, oy + 2, cw - 4, rh - 4);
        }
      }
    },
    maxAniso,
    3,
    14,
    texs,
  );

  const curbStripeTex = makeCanvasTex(
    256,
    32,
    (ctx, w, h) => {
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#18181b' : '#facc15';
        ctx.fillRect(i * 32, 0, 32, h);
      }
    },
    maxAniso,
    5,
    1,
    texs,
  );

  const bgsSignTex = makeCanvasTex(
    512,
    120,
    (ctx, w, h) => {
      ctx.fillStyle = '#0f3c68';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#93c5fd';
      ctx.lineWidth = 6;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 36px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AIML · BGS BLOCK I · HRD', w / 2, h / 2);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const wayToASignTex = makeCanvasTex(
    256,
    320,
    (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1d4ed8';
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#1d4ed8';
      ctx.textAlign = 'center';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('WAY TO', w / 2, 74);
      ctx.font = 'bold 124px sans-serif';
      ctx.fillText('A', w / 2, 184);
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('BLOCK →', w / 2, 248);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const mechSignTex = makeCanvasTex(
    512,
    110,
    (ctx, w, h) => {
      ctx.fillStyle = '#0e7490';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#cffafe';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MECHANICAL ENGINEERING', w / 2, h / 2);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // ---------- MATERIALS ----------
  const bgsBlueGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b66b8,
    roughness: 0.14,
    metalness: 0.62,
    clearcoat: 0.9,
  });
  const whiteWallMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.78 });
  const redStairMat = new THREE.MeshStandardMaterial({ color: 0x8f3440, roughness: 0.76 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.75 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xbcb6ab, roughness: 0.88 });
  const paverMat = new THREE.MeshStandardMaterial({ map: iPaverTex, roughness: 0.86 });
  const peachWallMat = new THREE.MeshStandardMaterial({ color: 0xf3d7ce, roughness: 0.8 });
  const orangeColMat = new THREE.MeshStandardMaterial({ color: 0xe6723c, roughness: 0.74 });
  const corridorRightMat = new THREE.MeshStandardMaterial({ color: 0xdfecee, roughness: 0.8 });
  const darkRecessMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
  const blueGateMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45, metalness: 0.6 });
  const curbStripeMat = new THREE.MeshStandardMaterial({ map: curbStripeTex, roughness: 0.84 });
  const hatchedWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.76,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const bgsSignMat = new THREE.MeshStandardMaterial({ map: bgsSignTex, roughness: 0.4 });
  const wayToAMat = new THREE.MeshStandardMaterial({ map: wayToASignTex, roughness: 0.4 });
  const mechSignMat = new THREE.MeshStandardMaterial({ map: mechSignTex, roughness: 0.4 });
  const creamAMat = new THREE.MeshStandardMaterial({ color: 0xf2e5d2, roughness: 0.78 });
  const tealTrimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 });
  const scooterMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.32, metalness: 0.3 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.92 });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x5c8c38, roughness: 0.92 });

  mats.push(
    bgsBlueGlassMat, whiteWallMat, redStairMat, railMat, concreteMat, paverMat, peachWallMat,
    orangeColMat, corridorRightMat, darkRecessMat, blueGateMat, curbStripeMat, hatchedWhiteMat,
    bgsSignMat, wayToAMat, mechSignMat, creamAMat, tealTrimMat, scooterMat, tireMat, grassMat,
  );

  // ---------- 1. HATCHED WHITE MEDIAN & BGS BLOCK I (BLUE GLASS + RED STAIRS) ----------
  // Diagonal white hatched road nose pointing from Junction 2 west toward BGS Block I
  const hatchGeo = new THREE.PlaneGeometry(0.28, 3.0);
  for (let i = 0; i < 8; i++) {
    const hStripe = new THREE.Mesh(hatchGeo, hatchedWhiteMat);
    hStripe.rotation.x = -Math.PI / 2;
    hStripe.rotation.z = 0.65;
    hStripe.position.set(-201 - i * 1.9, 0.025, -110.2 - i * 0.15);
    group.add(hStripe);
  }
  const medCurbGeo = new THREE.BoxGeometry(5.5, 0.36, 1.3);
  const medCurb = new THREE.Mesh(medCurbGeo, curbStripeMat);
  medCurb.position.set(-216.5, 0.18, -111.5);
  group.add(medCurb);

  // Blue glass BGS Block I / Administrative / AIML / HRD facade facing East/South at (-223, -118)
  const bgsX = -224;
  const bgsZ = -115;
  const bgsBodyGeo = new THREE.BoxGeometry(10, 12.2, 22);
  const bgsBody = new THREE.Mesh(bgsBodyGeo, whiteWallMat);
  bgsBody.position.set(bgsX, 6.1, bgsZ);
  bgsBody.castShadow = true;
  bgsBody.receiveShadow = true;
  group.add(bgsBody);

  // Three reflective blue glass bays matching 00:00–00:34
  const glassGeo = new THREE.BoxGeometry(0.45, 9.4, 4.6);
  for (const gz of [bgsZ - 6.8, bgsZ, bgsZ + 6.8]) {
    const gBay = new THREE.Mesh(glassGeo, bgsBlueGlassMat);
    gBay.position.set(bgsX + 5.05, 6.6, gz);
    group.add(gBay);
  }

  // Wide red twin staircase jutting forward toward Junction 2
  const stairGeo = new THREE.BoxGeometry(0.55, 0.28, 7.6);
  for (let s = 0; s < 10; s++) {
    const st = new THREE.Mesh(stairGeo, redStairMat);
    st.position.set(bgsX + 5.3 + (9 - s) * 0.5, 0.14 + s * 0.24, bgsZ - 1.2);
    st.receiveShadow = true;
    st.castShadow = true;
    group.add(st);
  }
  // Silver center & side handrails
  const railGeo = new THREE.BoxGeometry(5.6, 0.08, 0.08);
  for (const rz of [bgsZ - 4.8, bgsZ - 1.2, bgsZ + 2.4]) {
    const rl = new THREE.Mesh(railGeo, railMat);
    rl.position.set(bgsX + 7.5, 2.0, rz);
    rl.rotation.z = 0.44;
    group.add(rl);
  }

  // BGS BLOCK · AIML sign above central entrance
  const bgsSignGeo = new THREE.PlaneGeometry(5.8, 1.3);
  const bgsSign = new THREE.Mesh(bgsSignGeo, bgsSignMat);
  bgsSign.position.set(bgsX + 5.32, 9.6, bgsZ);
  bgsSign.rotation.y = Math.PI / 2;
  group.add(bgsSign);

  geos.push(hatchGeo, medCurbGeo, bgsBodyGeo, glassGeo, stairGeo, railGeo, bgsSignGeo);

  // ---------- 2. COVERED BREEZEWAY CORRIDOR (X = -213, Z = -103 .. -54) ----------
  const corrX = -213;
  const corrW = 6.2;

  // Concrete apron at north entry + lawn corner & striped curb on left
  const apronGeo = new THREE.PlaneGeometry(corrW + 1.2, 8.0);
  const apron = new THREE.Mesh(apronGeo, concreteMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(corrX, 0.015, -104);
  apron.receiveShadow = true;
  group.add(apron);

  const cornerLawnGeo = new THREE.PlaneGeometry(6.5, 6.0);
  const cornerLawn = new THREE.Mesh(cornerLawnGeo, grassMat);
  cornerLawn.rotation.x = -Math.PI / 2;
  cornerLawn.position.set(corrX + 6.4, 0.02, -104);
  const entryCurbGeo = new THREE.BoxGeometry(0.45, 0.35, 11);
  const entryCurb = new THREE.Mesh(entryCurbGeo, curbStripeMat);
  entryCurb.position.set(corrX + 3.25, 0.18, -101);
  group.add(cornerLawn, entryCurb);

  // Interlocking I-paver corridor floor leading all the way to A-Block courtyard
  const paverGeo = new THREE.PlaneGeometry(corrW, 56);
  const paverFloor = new THREE.Mesh(paverGeo, paverMat);
  paverFloor.rotation.x = -Math.PI / 2;
  paverFloor.position.set(corrX, 0.02, -73);
  paverFloor.receiveShadow = true;
  group.add(paverFloor);

  // Overhead skybridge roof spanning both wings (matches 00:32–01:05 tunnel frame)
  const roofGeo = new THREE.BoxGeometry(corrW + 1.6, 5.2, 34);
  const roof = new THREE.Mesh(roofGeo, whiteWallMat);
  roof.position.set(corrX, 7.6, -80);
  roof.castShadow = true;
  group.add(roof);

  // Left side wall (peach base with bold vertical orange columns matching 01:06–01:12)
  const leftWallGeo = new THREE.BoxGeometry(1.4, 5.4, 38);
  const leftWall = new THREE.Mesh(leftWallGeo, peachWallMat);
  leftWall.position.set(corrX + 3.8, 2.7, -77);
  group.add(leftWall);

  const orangeColGeo = new THREE.BoxGeometry(0.55, 5.0, 0.55);
  const recessGeo = new THREE.BoxGeometry(0.25, 1.3, 1.2);
  for (let cz = -92; cz <= -60; cz += 4.6) {
    const col = new THREE.Mesh(orangeColGeo, orangeColMat);
    col.position.set(corrX + 3.05, 2.6, cz);
    const rec = new THREE.Mesh(recessGeo, darkRecessMat);
    rec.position.set(corrX + 3.1, 1.0, cz + 2.2);
    group.add(col, rec);
  }

  // Right side wall (pale aqua-white classroom facade & ledges)
  const rightWallGeo = new THREE.BoxGeometry(1.4, 5.4, 42);
  const rightWall = new THREE.Mesh(rightWallGeo, corridorRightMat);
  rightWall.position.set(corrX - 3.8, 2.7, -76);
  const rightLedgeGeo = new THREE.BoxGeometry(0.95, 0.45, 42);
  const rightLedge = new THREE.Mesh(rightLedgeGeo, concreteMat);
  rightLedge.position.set(corrX - 2.65, 0.22, -76);
  group.add(rightWall, rightLedge);

  // Blue steel gate & prominent "WAY TO A BLOCK →" directional sign (matches 01:06–01:08!)
  const gateGeo = new THREE.BoxGeometry(0.18, 2.8, 3.6);
  const gate = new THREE.Mesh(gateGeo, blueGateMat);
  gate.position.set(corrX + 3.05, 1.5, -72.5);
  const signGeo = new THREE.PlaneGeometry(1.4, 1.75);
  const waySign = new THREE.Mesh(signGeo, wayToAMat);
  waySign.position.set(corrX + 3.02, 3.65, -72.5);
  waySign.rotation.y = -Math.PI / 2;
  group.add(gate, waySign);

  geos.push(
    apronGeo, cornerLawnGeo, entryCurbGeo, paverGeo, roofGeo, leftWallGeo, orangeColGeo,
    recessGeo, rightWallGeo, rightLedgeGeo, gateGeo, signGeo,
  );

  // ---------- 3. A-BLOCK COURTYARD & ROUNDED MECHANICAL ENGINEERING ROTUNDA ----------
  const courtGeo = new THREE.PlaneGeometry(22, 18);
  const court = new THREE.Mesh(courtGeo, paverMat);
  court.rotation.x = -Math.PI / 2;
  court.position.set(corrX, 0.02, -46);
  court.receiveShadow = true;
  group.add(court);

  // Cream/peach A-Block building wall on the right/west of courtyard
  const aBlockGeo = new THREE.BoxGeometry(8, 8.5, 16);
  const aBlock = new THREE.Mesh(aBlockGeo, creamAMat);
  aBlock.position.set(corrX - 8.2, 4.25, -47);
  aBlock.castShadow = true;
  group.add(aBlock);

  // Rounded cream rotunda with teal "MECHANICAL ENGINEERING" doorway (matches 01:30–01:34!)
  const rotGeo = new THREE.CylinderGeometry(3.4, 3.4, 5.2, 20);
  const rot = new THREE.Mesh(rotGeo, peachWallMat);
  rot.position.set(corrX + 6.4, 2.6, -44);
  rot.castShadow = true;
  const rotDoorGeo = new THREE.BoxGeometry(0.45, 2.8, 2.2);
  const rotDoor = new THREE.Mesh(rotDoorGeo, tealTrimMat);
  rotDoor.position.set(corrX + 3.05, 1.4, -44);
  const mechSignGeo = new THREE.PlaneGeometry(4.2, 0.9);
  const mechSign = new THREE.Mesh(mechSignGeo, mechSignMat);
  mechSign.position.set(corrX + 2.9, 3.55, -44);
  mechSign.rotation.y = -Math.PI / 2;
  group.add(rot, rotDoor, mechSign);

  // Parked white scooter in courtyard matching 01:24–01:34
  const scootBodyGeo = new THREE.BoxGeometry(0.65, 0.85, 1.65);
  const scootBody = new THREE.Mesh(scootBodyGeo, scooterMat);
  scootBody.position.set(corrX + 1.4, 0.65, -49.5);
  scootBody.rotation.y = 0.25;
  const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const fw = new THREE.Mesh(wheelGeo, tireMat);
  fw.position.set(corrX + 1.52, 0.24, -48.9);
  const rw = new THREE.Mesh(wheelGeo, tireMat);
  rw.position.set(corrX + 1.28, 0.24, -50.1);
  group.add(scootBody, fw, rw);

  geos.push(courtGeo, aBlockGeo, rotGeo, rotDoorGeo, mechSignGeo, scootBodyGeo, wheelGeo);

  // ---------- 4. ROUTE CURVE (Junction 2 E-Block -> BGS Block -> Breezeway -> A-Block) ----------
  const jct2ToABlockPts = [
    new THREE.Vector3(-194.5, 0.14, -106.5), // Junction 2 zebra crosswalk (E-Block left, BGS Block ahead)
    new THREE.Vector3(-204.5, 0.14, -109.0), // Crossing alongside hatched median toward BGS Block
    new THREE.Vector3(-212.5, 0.14, -109.5), // Turning left beside BGS Block I red stairs & AIML bay
    new THREE.Vector3(-213.0, 0.14, -99.0),  // Entering breezeway between Robotics/AI & BGS Block
    new THREE.Vector3(-213.0, 0.14, -84.0),  // Covered interlocking I-paver corridor
    new THREE.Vector3(-213.0, 0.14, -71.5),  // Passing "WAY TO A BLOCK →" blue gate sign
    new THREE.Vector3(-213.0, 0.14, -56.0),  // Exiting corridor into sunlit courtyard
    new THREE.Vector3(-213.2, 0.14, -46.5),  // Arrived at A-Block & Mechanical Engineering rotunda!
  ];
  const jct2ToABlockCurve = new THREE.CatmullRomCurve3(
    jct2ToABlockPts,
    false,
    'centripetal',
    0.35,
  );

  // Dedicated Junction 2 -> Canteen Bridge (right) -> E-Block Crosswalk (left) -> Hatched Median -> BGS Block I front stairs
  const jct2ToBgs1Pts = [
    new THREE.Vector3(-172.0, 0.14, -107.6), // Junction 2 near Cultural Forum & C-Block signs
    new THREE.Vector3(-181.5, 0.14, -108.0), // Passing Canteen footbridge on right & orange petals
    new THREE.Vector3(-194.8, 0.14, -107.4), // Zebra crosswalk facing green-glass E-Block (left)
    new THREE.Vector3(-206.0, 0.14, -109.2), // Beside white diagonal-hatched median & island
    new THREE.Vector3(-212.5, 0.14, -112.8), // Approaching blue-glass BGS Block I front plaza
    new THREE.Vector3(-216.2, 0.14, -115.0), // Facing red twin staircase (AIML / BGS BLOCK I / HRD)
  ];
  const jct2ToBgs1Curve = new THREE.CatmullRomCurve3(
    jct2ToBgs1Pts,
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
    jct2ToABlockCurve,
    jct2ToBgs1Curve,
    swayingCanopies: swayList,
    dispose,
  };
}
