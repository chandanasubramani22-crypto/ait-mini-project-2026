import * as THREE from 'three';

export interface Junction2ExtensionResult {
  group: THREE.Group;
  dBlockToJunction2Curve: THREE.CatmullRomCurve3;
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
  rand: () => number,
  trunkMat: THREE.Material,
  canopyMats: THREE.Material[],
  geos: THREE.BufferGeometry[],
): THREE.Group {
  const tree = new THREE.Group();
  const trunkH = 3.8 + rand() * 1.4;
  const trunkGeo = new THREE.CylinderGeometry(0.16 * scale, 0.28 * scale, trunkH * scale, 8);
  geos.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = (trunkH * scale) / 2;
  trunk.rotation.z = (rand() - 0.5) * 0.08;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  const crown = new THREE.Group();
  crown.position.y = trunkH * scale;
  crown.userData['isCanopy'] = true;
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  geos.push(puffGeo);
  for (let i = 0; i < 6; i++) {
    const puff = new THREE.Mesh(puffGeo, canopyMats[Math.floor(rand() * canopyMats.length)]);
    puff.scale.set(
      (1.5 + rand() * 0.9) * scale,
      (1.0 + rand() * 0.65) * scale,
      (1.4 + rand() * 0.9) * scale,
    );
    const ang = (i / 6) * Math.PI * 2 + rand() * 0.4;
    const dist = (i === 0 ? 0.1 : 0.95 + rand() * 1.1) * scale;
    puff.position.set(Math.cos(ang) * dist, (0.4 + rand() * 1.1) * scale, Math.sin(ang) * dist);
    puff.castShadow = true;
    puff.receiveShadow = true;
    crown.add(puff);
  }
  tree.add(crown);
  return tree;
}

function buildArecaPalmCluster(
  count: number,
  rand: () => number,
  stemMat: THREE.Material,
  frondMat: THREE.Material,
  geos: THREE.BufferGeometry[],
): THREE.Group {
  const cluster = new THREE.Group();
  const stemGeo = new THREE.CylinderGeometry(0.055, 0.085, 1, 6);
  const frondGeo = new THREE.ConeGeometry(0.32, 2.2, 5);
  frondGeo.scale(1, 1, 0.16);
  frondGeo.translate(0, 1.0, 0);
  geos.push(stemGeo, frondGeo);

  for (let i = 0; i < count; i++) {
    const h = 4.2 + rand() * 2.8;
    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.scale.y = h;
    const ox = (rand() - 0.5) * 0.9;
    const oz = (rand() - 0.5) * 0.9;
    stem.position.set(ox, h / 2, oz);
    stem.rotation.z = (rand() - 0.5) * 0.24;
    stem.rotation.x = (rand() - 0.5) * 0.16;
    stem.castShadow = true;
    cluster.add(stem);

    const top = new THREE.Group();
    top.position.set(ox - Math.sin(stem.rotation.z) * (h * 0.5), h * 0.95, oz);
    top.userData['isCanopy'] = true;
    for (let f = 0; f < 6; f++) {
      const fr = new THREE.Mesh(frondGeo, frondMat);
      fr.rotation.y = (f / 6) * Math.PI * 2 + rand() * 0.3;
      fr.rotation.x = 1.08 + (f % 2) * 0.22;
      top.add(fr);
    }
    cluster.add(top);
  }
  return cluster;
}

/**
 * Builds the alternate side road starting directly from D-Block's mosaic apron
 * heading north straight into Junction 2 (T-junction directly opposite the Canteen
 * footbridge and beside the E-Block wing, looking left toward the blue Admin Block).
 */
export function buildJunction2Extension(
  maxAniso: number,
  rand: () => number,
  sharedAsphaltTex: THREE.CanvasTexture,
): Junction2ExtensionResult {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const swayList: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }> = [];

  const registerSway = (root: THREE.Object3D, amp = 0.022) => {
    root.traverse((c) => {
      if (c.userData['isCanopy']) {
        swayList.push({ obj: c, baseRotZ: c.rotation.z, phase: rand() * Math.PI * 2, amp });
      }
    });
  };

  // ---------- PROCEDURAL TEXTURES ----------
  // Crazy-paving mosaic stone apron at D-Block start (matches 00:00 frame)
  const mosaicTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#474642';
      ctx.fillRect(0, 0, w, h);
      const colors = ['#c8bfb0', '#a99f90', '#d6cfc2', '#8c8376', '#b8ae9f'];
      for (let i = 0; i < 65; i++) {
        const cx = rand() * w;
        const cy = rand() * h;
        const r = 14 + rand() * 18;
        ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
        ctx.beginPath();
        const sides = 5 + Math.floor(rand() * 3);
        for (let s = 0; s < sides; s++) {
          const a = (s / sides) * Math.PI * 2 + rand() * 0.35;
          const rr = r * (0.7 + rand() * 0.45);
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#33312e';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    },
    maxAniso,
    3,
    3,
    texs,
  );

  // Black-and-yellow striped curb texture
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
    6,
    1,
    texs,
  );

  // Red Coca-Cola / Canteen seating banner visible straight ahead at Junction 2
  const cokeBannerTex = makeCanvasTex(
    512,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(0, 0, w * 0.56, h);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(w * 0.56, 0, w * 0.44, h);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'italic bold 42px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Coca-Cola', w * 0.28, h * 0.48);
      ctx.fillStyle = '#14532d';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('CANTEEN', w * 0.78, h * 0.36);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('Opposite Jct 2', w * 0.78, h * 0.7);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // Vertical white directional board at Junction 2 corner
  const cornerBoardTex = makeCanvasTex(
    256,
    384,
    (ctx, w, h) => {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 10;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#0f3c5c';
      ctx.fillRect(16, 16, w - 32, 62);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('JUNCTION 2', w / 2, 56);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('← E-Block (B & C)', w / 2, 130);
      ctx.fillText('← Admin Block', w / 2, 180);
      ctx.fillText('↑ Canteen Bridge', w / 2, 236);
      ctx.fillText('→ BGS Block II', w / 2, 290);
      ctx.fillText('→ Junction 1', w / 2, 336);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // ---------- MATERIALS ----------
  const roadMat = new THREE.MeshStandardMaterial({ map: sharedAsphaltTex, roughness: 0.88, metalness: 0.02 });
  const mosaicMat = new THREE.MeshStandardMaterial({ map: mosaicTex, roughness: 0.9 });
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xf1efe8,
    roughness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const dPinkMat = new THREE.MeshStandardMaterial({ color: 0xefccd0, roughness: 0.76 });
  const dMaroonMat = new THREE.MeshStandardMaterial({ color: 0xb16578, roughness: 0.72 });
  const eCreamMat = new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.76 });
  const eBlueBaseMat = new THREE.MeshStandardMaterial({ color: 0x2a577a, roughness: 0.7 });
  const ePeachColMat = new THREE.MeshStandardMaterial({ color: 0xd9a79a, roughness: 0.74 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.3, metalness: 0.35 });
  const curbStripeMat = new THREE.MeshStandardMaterial({ map: curbStripeTex, roughness: 0.84 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xb8b2a6, roughness: 0.88 });
  const stoneWallMat = new THREE.MeshStandardMaterial({ color: 0x8f7d68, roughness: 0.94 });
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x6f9430, roughness: 0.88 });
  const crotonMat = new THREE.MeshStandardMaterial({ color: 0xa62332, roughness: 0.84 });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x9fa370, roughness: 0.95 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
  const palmStemMat = new THREE.MeshStandardMaterial({ color: 0x9c927d, roughness: 0.9 });
  const canopyMats = [
    new THREE.MeshStandardMaterial({ color: 0x3b6e26, roughness: 0.86 }),
    new THREE.MeshStandardMaterial({ color: 0x4f7f31, roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: 0x2e5820, roughness: 0.88 }),
  ];
  const solarMetalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.42, metalness: 0.7 });
  const solarPanelMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.25, metalness: 0.6 });
  const benchGreenMat = new THREE.MeshStandardMaterial({ color: 0x3f9f82, roughness: 0.65 });
  const poleMagentaMat = new THREE.MeshStandardMaterial({ color: 0x9f1250, roughness: 0.62 });
  const cokeBannerMat = new THREE.MeshStandardMaterial({ map: cokeBannerTex, roughness: 0.45 });
  const cornerBoardMat = new THREE.MeshStandardMaterial({ map: cornerBoardTex, roughness: 0.45 });
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.75 });
  const yellowCatEyeMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.35,
  });

  mats.push(
    roadMat, mosaicMat, lineMat, dPinkMat, dMaroonMat, eCreamMat, eBlueBaseMat, ePeachColMat,
    winMat, curbStripeMat, concreteMat, stoneWallMat, hedgeMat, crotonMat, grassMat, trunkMat,
    palmStemMat, ...canopyMats, solarMetalMat, solarPanelMat, benchGreenMat, poleMagentaMat,
    cokeBannerMat, cornerBoardMat, flowerMat, yellowCatEyeMat,
  );

  // ---------- 1. ROAD CORRIDOR (X = -182, Z = -50 .. -108) ----------
  const roadX = -182;
  const roadLen = 58;
  const roadW = 6.8;

  const roadGeo = new THREE.PlaneGeometry(roadW, roadLen);
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(roadX, 0.012, -79);
  road.receiveShadow = true;
  group.add(road);

  // Crazy-paving mosaic apron at D-Block start (Z = -48..-54)
  const apronGeo = new THREE.PlaneGeometry(7.2, 6.4);
  const apron = new THREE.Mesh(apronGeo, mosaicMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(roadX, 0.018, -51.2);
  apron.receiveShadow = true;
  group.add(apron);

  // Crisp white edge lines on both sides
  const edgeGeo = new THREE.PlaneGeometry(0.18, 52);
  const edgeL = new THREE.Mesh(edgeGeo, lineMat);
  edgeL.rotation.x = -Math.PI / 2;
  edgeL.position.set(roadX - 3.05, 0.022, -79);
  const edgeR = new THREE.Mesh(edgeGeo, lineMat);
  edgeR.rotation.x = -Math.PI / 2;
  edgeR.position.set(roadX + 3.05, 0.022, -79);
  group.add(edgeL, edgeR);

  // Dashed white centerline across Junction 2 boulevard (Z = -108)
  const dashGeo = new THREE.PlaneGeometry(1.8, 0.22);
  for (let dx = -194; dx <= -170; dx += 3.8) {
    const dash = new THREE.Mesh(dashGeo, lineMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(dx, 0.026, -108.0);
    group.add(dash);
  }
  const catEyeGeo = new THREE.BoxGeometry(0.18, 0.05, 0.14);
  for (const cx of [-184.8, -179.2]) {
    const ce = new THREE.Mesh(catEyeGeo, yellowCatEyeMat);
    ce.position.set(cx, 0.032, -106.2);
    group.add(ce);
  }

  geos.push(roadGeo, apronGeo, edgeGeo, dashGeo, catEyeGeo);

  // ---------- 2. LEFT SIDE: D-BLOCK PINK/MAROON WING (Z = -52 .. -72) ----------
  const dBodyGeo = new THREE.BoxGeometry(10, 14, 18);
  const dBody = new THREE.Mesh(dBodyGeo, dPinkMat);
  dBody.position.set(roadX - 11.4, 7, -61);
  dBody.castShadow = true;
  dBody.receiveShadow = true;
  group.add(dBody);

  const balconyGeo = new THREE.BoxGeometry(1.4, 0.75, 18.2);
  const dWinGeo = new THREE.BoxGeometry(0.25, 1.5, 15.6);
  for (let fl = 0; fl < 3; fl++) {
    const y = 3.6 + fl * 3.6;
    const bal = new THREE.Mesh(balconyGeo, dMaroonMat);
    bal.position.set(roadX - 6.1, y, -61);
    bal.castShadow = true;
    const wStrip = new THREE.Mesh(dWinGeo, winMat);
    wStrip.position.set(roadX - 6.35, y + 1.2, -61);
    group.add(bal, wStrip);
  }

  // Raised concrete planter curb & flowering shrubs along left side of road
  const planterGeo = new THREE.BoxGeometry(1.8, 0.65, 22);
  const planter = new THREE.Mesh(planterGeo, stoneWallMat);
  planter.position.set(roadX - 4.4, 0.32, -63);
  planter.receiveShadow = true;
  group.add(planter);

  const shrubGeo = new THREE.IcosahedronGeometry(0.7, 1);
  for (let sz = -54; sz >= -72; sz -= 3.2) {
    const bush = new THREE.Mesh(shrubGeo, canopyMats[1]);
    bush.position.set(roadX - 4.4, 0.9, sz);
    bush.scale.set(1.1, 0.85, 1.2);
    const flw = new THREE.Mesh(shrubGeo, flowerMat);
    flw.position.set(roadX - 3.9, 1.15, sz + 0.3);
    flw.scale.setScalar(0.32);
    group.add(bush, flw);
  }

  geos.push(dBodyGeo, balconyGeo, dWinGeo, planterGeo, shrubGeo);

  // ---------- 3. LEFT SIDE: E-BLOCK REAR/SIDE WING & STRIPED CURB (Z = -74 .. -103) ----------
  const eWingGeo = new THREE.BoxGeometry(8, 12, 22);
  const eWing = new THREE.Mesh(eWingGeo, eCreamMat);
  eWing.position.set(roadX - 15.6, 6.2, -84);
  eWing.castShadow = true;
  eWing.receiveShadow = true;
  const eBaseBandGeo = new THREE.BoxGeometry(8.2, 1.6, 22.2);
  const eBaseBand = new THREE.Mesh(eBaseBandGeo, eBlueBaseMat);
  eBaseBand.position.set(roadX - 15.6, 0.8, -84);
  const eWinGeo = new THREE.BoxGeometry(0.25, 1.6, 2.8);
  const eColGeo = new THREE.BoxGeometry(0.45, 9.6, 0.45);
  group.add(eWing, eBaseBand);

  for (let wz = -75; wz >= -93; wz -= 4.2) {
    const col = new THREE.Mesh(eColGeo, ePeachColMat);
    col.position.set(roadX - 11.45, 6.4, wz - 2.0);
    group.add(col);
    for (let fl = 0; fl < 3; fl++) {
      const ew = new THREE.Mesh(eWinGeo, winMat);
      ew.position.set(roadX - 11.55, 3.3 + fl * 3.1, wz);
      group.add(ew);
    }
  }

  // Black-and-yellow striped curb + concrete apron + white drainage pipe
  const sCurbGeo = new THREE.BoxGeometry(0.65, 0.55, 25);
  const sCurb = new THREE.Mesh(sCurbGeo, curbStripeMat);
  sCurb.position.set(roadX - 3.7, 0.28, -88.5);
  const apronSlabGeo = new THREE.BoxGeometry(7.2, 0.14, 24);
  const apronSlab = new THREE.Mesh(apronSlabGeo, concreteMat);
  apronSlab.position.set(roadX - 7.6, 0.08, -85);
  apronSlab.receiveShadow = true;
  const pipeGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.9, 10);
  pipeGeo.rotateZ(Math.PI / 2);
  const pipe = new THREE.Mesh(pipeGeo, concreteMat);
  pipe.position.set(roadX - 3.45, 0.24, -84);
  group.add(sCurb, apronSlab, pipe);

  // Dense vertical areca palm grove flanking E-Block side wall (matches 00:44 frame)
  for (let pz = -76; pz >= -98; pz -= 5.5) {
    const cluster = buildArecaPalmCluster(5, rand, palmStemMat, canopyMats[1], geos);
    cluster.position.set(roadX - 5.2, 0.2, pz);
    registerSway(cluster, 0.025);
    group.add(cluster);
  }

  geos.push(eWingGeo, eBaseBandGeo, eWinGeo, eColGeo, sCurbGeo, apronSlabGeo, pipeGeo);

  // ---------- 4. RIGHT SIDE: HEDGE, LAWN, CROTONS & SOLAR STREETLAMP ----------
  const lawnGeo = new THREE.PlaneGeometry(18, 48);
  const lawn = new THREE.Mesh(lawnGeo, grassMat);
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(roadX + 12.6, 0.02, -77);
  lawn.receiveShadow = true;
  group.add(lawn);

  const hedgeGeo = new THREE.BoxGeometry(1.15, 0.85, 42);
  const hedge = new THREE.Mesh(hedgeGeo, hedgeMat);
  hedge.position.set(roadX + 4.3, 0.42, -76);
  hedge.castShadow = true;
  hedge.receiveShadow = true;
  group.add(hedge);

  const crotonGeo = new THREE.BoxGeometry(4.2, 0.95, 5.5);
  const croton = new THREE.Mesh(crotonGeo, crotonMat);
  croton.position.set(roadX + 7.2, 0.48, -61);
  group.add(croton);

  // Solar streetlamp with angled blue photovoltaic panel (matches 00:08 frame)
  const lampPoleGeo = new THREE.CylinderGeometry(0.08, 0.11, 5.6, 8);
  const lampPole = new THREE.Mesh(lampPoleGeo, solarMetalMat);
  lampPole.position.set(roadX + 7.0, 2.8, -66);
  const solarPanelGeo = new THREE.BoxGeometry(1.5, 0.08, 1.0);
  const solarPanel = new THREE.Mesh(solarPanelGeo, solarPanelMat);
  solarPanel.position.set(roadX + 7.0, 5.7, -66);
  solarPanel.rotation.x = 0.42;
  const lampArmGeo = new THREE.BoxGeometry(0.9, 0.1, 0.25);
  const lampArm = new THREE.Mesh(lampArmGeo, solarMetalMat);
  lampArm.position.set(roadX + 6.5, 4.9, -66);
  group.add(lampPole, solarPanel, lampArm);

  // Shade trees behind right hedge & across Junction 2 boulevard
  for (const [tx, tz, ts] of [
    [roadX + 10.8, -58, 1.25],
    [roadX + 11.4, -73, 1.3],
    [roadX + 10.5, -88, 1.28],
    [roadX + 7.8, -100, 1.18],
    [roadX - 6.8, -116.5, 1.3],
    [roadX + 6.4, -116.5, 1.32],
  ] as const) {
    const tr = buildShadeTree(ts, rand, trunkMat, canopyMats, geos);
    tr.position.set(tx, 0, tz);
    registerSway(tr, 0.018);
    group.add(tr);
  }

  geos.push(lawnGeo, hedgeGeo, crotonGeo, lampPoleGeo, solarPanelGeo, lampArmGeo);

  // ---------- 5. JUNCTION 2 LANDMARKS (OPPOSITE CANTEEN, BESIDE E-BLOCK) ----------
  // Vertical white directional board at left corner before T-junction
  const boardGeo = new THREE.BoxGeometry(1.3, 2.1, 0.12);
  const boardFaceGeo = new THREE.PlaneGeometry(1.26, 2.04);
  const boardPostGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.3, 8);
  const boardGroup = new THREE.Group();
  const bp = new THREE.Mesh(boardPostGeo, solarMetalMat);
  bp.position.y = 0.65;
  const bBody = new THREE.Mesh(boardGeo, concreteMat);
  bBody.position.y = 2.15;
  const bFace = new THREE.Mesh(boardFaceGeo, cornerBoardMat);
  bFace.position.set(0, 2.15, 0.07);
  boardGroup.add(bp, bBody, bFace);
  boardGroup.position.set(roadX - 4.4, 0, -101.2);
  boardGroup.rotation.y = 0.25;
  group.add(boardGroup);

  // Yellow-black striped curb across the north edge of Junction 2 (opposite side of boulevard)
  const oppCurbGeo = new THREE.BoxGeometry(28, 0.45, 0.65);
  const oppCurbL = new THREE.Mesh(oppCurbGeo, curbStripeMat);
  oppCurbL.position.set(roadX - 18, 0.22, -113.4);
  const oppCurbR = new THREE.Mesh(oppCurbGeo, curbStripeMat);
  oppCurbR.position.set(roadX + 18, 0.22, -113.4);
  group.add(oppCurbL, oppCurbR);

  // Coca-Cola / Canteen seating banner & green benches across Junction 2 (matches 00:48–01:02)
  const bannerGeo = new THREE.BoxGeometry(4.8, 1.35, 0.12);
  const bannerFaceGeo = new THREE.PlaneGeometry(4.7, 1.28);
  const cokeBack = new THREE.Mesh(bannerGeo, concreteMat);
  cokeBack.position.set(roadX + 5.8, 1.3, -114.6);
  const cokeFace = new THREE.Mesh(bannerFaceGeo, cokeBannerMat);
  cokeFace.position.set(roadX + 5.8, 1.3, -114.52);
  group.add(cokeBack, cokeFace);

  const benchSeatGeo = new THREE.BoxGeometry(1.7, 0.16, 0.55);
  const benchLegGeo = new THREE.BoxGeometry(0.18, 0.48, 0.45);
  for (const bx of [roadX + 4.4, roadX + 7.2, roadX - 5.2]) {
    const seat = new THREE.Mesh(benchSeatGeo, benchGreenMat);
    seat.position.set(bx, 0.56, -114.2);
    const l1 = new THREE.Mesh(benchLegGeo, benchGreenMat);
    l1.position.set(bx - 0.6, 0.24, -114.2);
    const l2 = new THREE.Mesh(benchLegGeo, benchGreenMat);
    l2.position.set(bx + 0.6, 0.24, -114.2);
    group.add(seat, l1, l2);
  }

  // Drainage culvert slab & magenta-base lamp pole on left corner of Junction 2 (matches 01:06 frame)
  const slabGeo = new THREE.BoxGeometry(2.4, 0.24, 1.5);
  const slab = new THREE.Mesh(slabGeo, concreteMat);
  slab.position.set(roadX - 4.1, 0.12, -104.2);
  const poleBaseGeo = new THREE.BoxGeometry(0.75, 0.9, 0.75);
  const poleBase = new THREE.Mesh(poleBaseGeo, poleMagentaMat);
  poleBase.position.set(roadX - 5.6, 0.45, -105.0);
  const tallPoleGeo = new THREE.CylinderGeometry(0.08, 0.1, 7.2, 8);
  const tallPole = new THREE.Mesh(tallPoleGeo, solarMetalMat);
  tallPole.position.set(roadX - 5.6, 4.1, -105.0);
  group.add(slab, poleBase, tallPole);

  geos.push(
    boardGeo, boardFaceGeo, boardPostGeo, oppCurbGeo, bannerGeo, bannerFaceGeo,
    benchSeatGeo, benchLegGeo, slabGeo, poleBaseGeo, tallPoleGeo,
  );

  // ---------- 6. ROUTE CURVE (D-Block ONLY -> Junction 2 opposite Canteen & beside E-Block) ----------
  const dBlockToJunction2Pts = [
    new THREE.Vector3(roadX, 0.14, -50.8),      // Mosaic stone apron at D-Block start
    new THREE.Vector3(roadX, 0.14, -62.0),      // Pink/maroon D-Block left, hedge & crotons right
    new THREE.Vector3(roadX, 0.14, -74.0),      // Solar lamp & lawn on right, approaching E-Block
    new THREE.Vector3(roadX, 0.14, -86.0),      // Beside E-Block blue-base wing & areca palms
    new THREE.Vector3(roadX - 0.6, 0.14, -98.0),// Passing Junction 2 signboard
    new THREE.Vector3(roadX - 0.8, 0.14, -105.5),// Entering Junction 2 (opposite Canteen footbridge!)
    new THREE.Vector3(roadX - 6.8, 0.14, -108.0),// Turning left toward E-Block atrium & blue Admin Block
    new THREE.Vector3(roadX - 13.0, 0.14, -107.6),// Facing E-Block & Admin Block red stairs
  ];
  const dBlockToJunction2Curve = new THREE.CatmullRomCurve3(
    dBlockToJunction2Pts,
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
    dBlockToJunction2Curve,
    swayingCanopies: swayList,
    dispose,
  };
}
