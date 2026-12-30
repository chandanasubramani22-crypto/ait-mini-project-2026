import * as THREE from 'three';

export interface AmphitheaterExtensionResult {
  group: THREE.Group;
  bgs1ToAmphitheaterCurve: THREE.CatmullRomCurve3;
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
 * Builds the BGS Block I / Junction 2 Roundabout (RA) -> hatched white island & flagpole ->
 * red masonry plinth -> corrugated MILK POINT kiosk -> curved yellow-black curb ->
 * grand maroon S.T.N AMPHI THEATRE entrance arch with saffron pillar banners & auditorium.
 */
export function buildAmphitheaterExtension(
  maxAniso: number,
  rand: () => number,
  sharedAsphaltTex: THREE.CanvasTexture,
): AmphitheaterExtensionResult {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const swayList: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }> = [];

  // ---------- PROCEDURAL TEXTURES ----------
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

  const milkPointTex = makeCanvasTex(
    256,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(8, 52, w - 16, h - 60);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MILK POINT', w / 2, 34);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('SNACKS · JUICE · TEA', w / 2, 92);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const archBannerTex = makeCanvasTex(
    1024,
    180,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, '#7c2d12');
      grad.addColorStop(0.5, '#5b2333');
      grad.addColorStop(1, '#3b1525');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 4;
      ctx.strokeRect(6, 6, w - 12, h - 12);

      // Left Kannada title
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('ಎಸ್.ಟಿ.ಎನ್', 210, 56);
      ctx.font = 'bold 48px sans-serif';
      ctx.fillText('ರಂಗಮಂದಿರ', 210, 122);

      // Center praying hands emblem
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(492, 138);
      ctx.quadraticCurveTo(506, 86, 512, 36);
      ctx.quadraticCurveTo(518, 86, 532, 138);
      ctx.stroke();

      // Right English title
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('S.T.N', 755, 58);
      ctx.font = 'bold 48px sans-serif';
      ctx.fillText('AMPHI THEATRE', 755, 122);

      // Right circular seal emblem
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(956, 90, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e3a8a';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('AIT', 956, 96);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const saffronBannerTex = makeCanvasTex(
    128,
    384,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#b91c1c');
      grad.addColorStop(0.5, '#f97316');
      grad.addColorStop(1, '#7c2d12');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 5;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      // Stylized portrait silhouette
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(w / 2, 118, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.moveTo(w / 2 - 42, 330);
      ctx.lineTo(w / 2 - 28, 162);
      ctx.lineTo(w / 2 + 28, 162);
      ctx.lineTo(w / 2 + 42, 330);
      ctx.closePath();
      ctx.fill();
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // ---------- MATERIALS ----------
  const roadMat = new THREE.MeshStandardMaterial({ map: sharedAsphaltTex, roughness: 0.88 });
  const curbStripeMat = new THREE.MeshStandardMaterial({ map: curbStripeTex, roughness: 0.84 });
  const hatchedWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x5c8c38, roughness: 0.94 });
  const whitePoleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.5 });
  const redPlinthMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.72 });
  const darkPanelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
  const kioskFrontMat = new THREE.MeshStandardMaterial({ map: milkPointTex, roughness: 0.45 });
  const kioskRoofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.35 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
  const foliageDarkMat = new THREE.MeshStandardMaterial({ color: 0x2f5e21, roughness: 0.88 });
  const foliageLightMat = new THREE.MeshStandardMaterial({ color: 0x528230, roughness: 0.84 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x234d28, roughness: 0.9 });
  const archMat = new THREE.MeshStandardMaterial({ map: archBannerTex, roughness: 0.38 });
  const bannerMat = new THREE.MeshStandardMaterial({ map: saffronBannerTex, roughness: 0.42 });
  const whiteWallMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.8 });
  const creamWallMat = new THREE.MeshStandardMaterial({ color: 0xf5ebd6, roughness: 0.78 });
  const maroonTrimMat = new THREE.MeshStandardMaterial({ color: 0x9f3a3e, roughness: 0.74 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.82 });

  mats.push(
    roadMat, curbStripeMat, hatchedWhiteMat, grassMat, whitePoleMat, redPlinthMat, darkPanelMat,
    kioskFrontMat, kioskRoofMat, trunkMat, foliageDarkMat, foliageLightMat, pineMat, archMat,
    bannerMat, whiteWallMat, creamWallMat, maroonTrimMat, benchMat,
  );

  // ---------- 1. ROUNDABOUT (RA) ASPHALT APRON, HATCHED ISLAND & FLAGPOLE ----------
  const raApronGeo = new THREE.PlaneGeometry(46, 48);
  const raApron = new THREE.Mesh(raApronGeo, roadMat);
  raApron.rotation.x = -Math.PI / 2;
  raApron.position.set(-192, 0.01, -138);
  raApron.receiveShadow = true;
  group.add(raApron);

  // Striped yellow-and-black median island with green turf & tall white flagpole (00:03–00:06)
  const islandCurbGeo = new THREE.BoxGeometry(2.8, 0.34, 8.6);
  const islandCurb = new THREE.Mesh(islandCurbGeo, curbStripeMat);
  islandCurb.position.set(-206.5, 0.17, -129.0);
  const islandTurfGeo = new THREE.PlaneGeometry(2.2, 7.8);
  const islandTurf = new THREE.Mesh(islandTurfGeo, grassMat);
  islandTurf.rotation.x = -Math.PI / 2;
  islandTurf.position.set(-206.5, 0.36, -129.0);
  const flagPoleGeo = new THREE.CylinderGeometry(0.055, 0.08, 9.2, 8);
  const flagPole = new THREE.Mesh(flagPoleGeo, whitePoleMat);
  flagPole.position.set(-206.5, 4.6, -129.0);
  group.add(islandCurb, islandTurf, flagPole);

  // Diagonal white hatched road markings fanning out right of island
  const hatchGeo = new THREE.PlaneGeometry(0.24, 5.4);
  for (let i = 0; i < 7; i++) {
    const h = new THREE.Mesh(hatchGeo, hatchedWhiteMat);
    h.rotation.x = -Math.PI / 2;
    h.rotation.z = -0.58;
    h.position.set(-203.2 + i * 1.4, 0.02, -128.0 + i * 0.4);
    group.add(h);
  }

  // Outer curved yellow-and-black curb arc along right side of roundabout
  const outerCurbGeo = new THREE.BoxGeometry(1.0, 0.36, 4.6);
  const outerAngles = [-0.45, -0.15, 0.15, 0.45, 0.75, 1.05];
  for (const ang of outerAngles) {
    const cx = -196 + Math.cos(ang) * 19.5;
    const cz = -139 + Math.sin(ang) * 19.5;
    const c = new THREE.Mesh(outerCurbGeo, curbStripeMat);
    c.position.set(cx, 0.18, cz);
    c.rotation.y = -ang;
    group.add(c);
  }

  geos.push(raApronGeo, islandCurbGeo, islandTurfGeo, flagPoleGeo, hatchGeo, outerCurbGeo);

  // ---------- 2. RED MASONRY PLINTH, MILK POINT KIOSK & SHADY GROVE (00:15–00:26) ----------
  const plinthGeo = new THREE.BoxGeometry(2.6, 1.45, 1.1);
  const plinth = new THREE.Mesh(plinthGeo, redPlinthMat);
  plinth.position.set(-184.8, 0.72, -126.8);
  plinth.rotation.y = -0.45;
  const plaqueGeo = new THREE.BoxGeometry(1.4, 0.7, 0.08);
  const plaque = new THREE.Mesh(plaqueGeo, darkPanelMat);
  plaque.position.set(-185.0, 0.78, -127.32);
  plaque.rotation.y = -0.45;
  group.add(plinth, plaque);

  // Corrugated-roof MILK POINT snack kiosk
  const kioskGeo = new THREE.BoxGeometry(3.8, 2.35, 3.0);
  const kiosk = new THREE.Mesh(kioskGeo, kioskFrontMat);
  kiosk.position.set(-178.5, 1.18, -130.5);
  kiosk.rotation.y = -0.68;
  const kioskRoofGeo = new THREE.ConeGeometry(3.35, 1.45, 4);
  const kioskRoof = new THREE.Mesh(kioskRoofGeo, kioskRoofMat);
  kioskRoof.position.set(-178.5, 3.05, -130.5);
  kioskRoof.rotation.y = -0.68 + Math.PI / 4;
  group.add(kiosk, kioskRoof);

  // Stone benches tucked under lush shade trees
  const benchGeo = new THREE.BoxGeometry(1.6, 0.45, 0.55);
  for (const [bx, bz, ry] of [
    [-174.5, -138.0, 1.1],
    [-174.0, -144.5, 1.4],
  ] as const) {
    const b = new THREE.Mesh(benchGeo, benchMat);
    b.position.set(bx, 0.22, bz);
    b.rotation.y = ry;
    group.add(b);
  }

  // Shade trees framing the roundabout grove
  const treeTrunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 5.2, 8);
  const crownGeo = new THREE.IcosahedronGeometry(2.6, 1);
  for (const [tx, tz, sc] of [
    [-187.5, -122.0, 1.1],
    [-179.5, -125.0, 1.25],
    [-173.5, -131.5, 1.2],
    [-170.5, -140.0, 1.15],
    [-171.5, -150.0, 1.1],
    [-193.5, -154.0, 1.2],
  ] as const) {
    const tr = new THREE.Mesh(treeTrunkGeo, trunkMat);
    tr.position.set(tx, 2.6, tz);
    tr.castShadow = true;
    const cr = new THREE.Mesh(crownGeo, rand() > 0.45 ? foliageDarkMat : foliageLightMat);
    cr.scale.set(sc * 1.15, sc * 0.85, sc * 1.15);
    cr.position.set(tx, 5.8 + rand() * 0.8, tz);
    cr.castShadow = true;
    swayList.push({ obj: cr, baseRotZ: 0, phase: rand() * Math.PI * 2, amp: 0.022 });
    group.add(tr, cr);
  }

  geos.push(plinthGeo, plaqueGeo, kioskGeo, kioskRoofGeo, benchGeo, treeTrunkGeo, crownGeo);

  // ---------- 3. S.T.N AMPHI THEATRE GATEWAY ARCH, BANNERS & AUDITORIUM ----------
  const gateGroup = new THREE.Group();
  gateGroup.position.set(-182.0, 0, -158.0);
  group.add(gateGroup);

  // Entry asphalt drive passing through the arch to the auditorium courtyard
  const driveGeo = new THREE.PlaneGeometry(14, 24);
  const drive = new THREE.Mesh(driveGeo, roadMat);
  drive.rotation.x = -Math.PI / 2;
  drive.position.set(0, 0.015, -6);
  drive.receiveShadow = true;
  gateGroup.add(drive);

  // White compound walls flanking gateway pillars + yellow-black curbs
  const wallGeo = new THREE.BoxGeometry(8.5, 2.4, 0.55);
  const entryCurbGeo = new THREE.BoxGeometry(0.45, 0.35, 10.5);
  for (const side of [-1, 1]) {
    const w = new THREE.Mesh(wallGeo, whiteWallMat);
    w.position.set(side * 10.2, 1.2, 0);
    const ec = new THREE.Mesh(entryCurbGeo, curbStripeMat);
    ec.position.set(side * 5.8, 0.17, 1.5);
    gateGroup.add(w, ec);
  }

  // Twin steel columns + grand maroon overhead S.T.N AMPHI THEATRE arch banner
  const archPostGeo = new THREE.BoxGeometry(0.45, 5.8, 0.45);
  const bannerGeo = new THREE.PlaneGeometry(1.75, 3.85);
  for (const side of [-1, 1]) {
    const p = new THREE.Mesh(archPostGeo, whitePoleMat);
    p.position.set(side * 5.5, 2.9, 0);
    const b = new THREE.Mesh(bannerGeo, bannerMat);
    b.position.set(side * 5.5, 3.25, 0.28);
    gateGroup.add(p, b);
  }
  const archBoardGeo = new THREE.BoxGeometry(13.2, 2.1, 0.35);
  const archBoard = new THREE.Mesh(archBoardGeo, archMat);
  archBoard.position.set(0, 5.65, 0.08);
  archBoard.castShadow = true;
  gateGroup.add(archBoard);

  // Tall pine/conifer trees flanking behind the arch (00:46–01:00)
  const pineGeo = new THREE.ConeGeometry(2.0, 9.5, 8);
  for (const [px, pz] of [
    [-6.2, -4.5],
    [6.8, -3.5],
  ] as const) {
    const pt = new THREE.Mesh(treeTrunkGeo, trunkMat);
    pt.position.set(px, 3.0, pz);
    const pc = new THREE.Mesh(pineGeo, pineMat);
    pc.position.set(px, 8.6, pz);
    swayList.push({ obj: pc, baseRotZ: 0, phase: rand() * Math.PI * 2, amp: 0.015 });
    gateGroup.add(pt, pc);
  }

  // Cream-and-maroon tiered Amphitheatre auditorium building visible straight ahead inside gate!
  const audGeo = new THREE.BoxGeometry(16, 7.6, 10);
  const aud = new THREE.Mesh(audGeo, creamWallMat);
  aud.position.set(0, 3.8, -16.5);
  aud.castShadow = true;
  const trimGeo = new THREE.BoxGeometry(16.4, 0.85, 0.45);
  for (const ty of [3.2, 6.2, 7.4]) {
    const tr = new THREE.Mesh(trimGeo, maroonTrimMat);
    tr.position.set(0, ty, -11.35);
    gateGroup.add(tr);
  }
  const audRoofGeo = new THREE.BoxGeometry(17.2, 0.5, 11.4);
  const audRoof = new THREE.Mesh(audRoofGeo, kioskRoofMat);
  audRoof.position.set(0, 8.6, -16.5);
  audRoof.rotation.x = 0.08;
  gateGroup.add(aud, audRoof);

  geos.push(driveGeo, wallGeo, entryCurbGeo, archPostGeo, bannerGeo, archBoardGeo, pineGeo, audGeo, trimGeo, audRoofGeo);

  // ---------- 4. ROUTE CURVE (BGS Block I -> Roundabout Right -> MILK POINT -> S.T.N AMPHI THEATRE) ----------
  const bgs1ToAmphitheaterPts = [
    new THREE.Vector3(-216.2, 0.14, -115.0), // BGS Block I front plaza
    new THREE.Vector3(-210.0, 0.14, -123.5), // Crossing right past white hatched divider & flagpole island
    new THREE.Vector3(-198.5, 0.14, -129.0), // Roundabout curve past red masonry plinth
    new THREE.Vector3(-189.0, 0.14, -135.5), // Passing MILK POINT kiosk & shady grove on right
    new THREE.Vector3(-183.0, 0.14, -144.5), // Straightening north toward the maroon entrance arch
    new THREE.Vector3(-182.0, 0.14, -153.5), // Centered facing S.T.N AMPHI THEATRE arch & banners
    new THREE.Vector3(-182.0, 0.14, -159.5), // Arriving beneath the arch facing the Amphitheatre building!
  ];
  const bgs1ToAmphitheaterCurve = new THREE.CatmullRomCurve3(
    bgs1ToAmphitheaterPts,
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
    bgs1ToAmphitheaterCurve,
    swayingCanopies: swayList,
    dispose,
  };
}
