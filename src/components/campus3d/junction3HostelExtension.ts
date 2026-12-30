import * as THREE from 'three';

export interface Junction3HostelExtensionResult {
  group: THREE.Group;
  bgs1ToJct3HostelCurve: THREE.CatmullRomCurve3;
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
 * Builds the extended corridor beyond the Central Library:
 * Junction 3 Y-fork -> pink/blue-shuttered building with red AIT rooftop letters ->
 * sweeping dashed curve around cypress/pine grove -> both cream/terracotta Boys Hostels
 * (Senior Hostel ahead & Junior Hostel right beside natural boulder).
 */
export function buildJunction3HostelExtension(
  maxAniso: number,
  rand: () => number,
  sharedAsphaltTex: THREE.CanvasTexture,
): Junction3HostelExtensionResult {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const swayList: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }> = [];

  // ---------- PROCEDURAL TEXTURES ----------
  const unitSignTex = makeCanvasTex(
    512,
    120,
    (ctx, w, h) => {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('ADICHUNCHANAGIRI INSTITUTE OF TECHNOLOGY', w / 2, 42);
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText('HEALTH & UTILITY CENTRE', w / 2, 86);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // ---------- MATERIALS ----------
  const roadMat = new THREE.MeshStandardMaterial({ map: sharedAsphaltTex, roughness: 0.88 });
  const dashWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.76,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x628c3a, roughness: 0.94 });
  const dryEarthMat = new THREE.MeshStandardMaterial({ color: 0xb1956e, roughness: 0.95 });
  const pinkWallMat = new THREE.MeshStandardMaterial({ color: 0xe6b8b0, roughness: 0.82 });
  const blueShutterMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.55 });
  const unitSignMat = new THREE.MeshStandardMaterial({ map: unitSignTex, roughness: 0.4 });
  const aitRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.2, roughness: 0.45 });
  const creamHostelMat = new THREE.MeshStandardMaterial({ color: 0xf6f0e4, roughness: 0.8 });
  const yellowHostelMat = new THREE.MeshStandardMaterial({ color: 0xe6d49c, roughness: 0.82 });
  const terraRoofMat = new THREE.MeshStandardMaterial({ color: 0xc26346, roughness: 0.74 });
  const maroonWindowMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.65 });
  const darkGateMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 });
  const boulderMat = new THREE.MeshStandardMaterial({ color: 0x7a6f5d, roughness: 0.96 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
  const cypressMat = new THREE.MeshStandardMaterial({ color: 0x264e27, roughness: 0.9 });
  const shrubMat = new THREE.MeshStandardMaterial({ color: 0x5c8432, roughness: 0.86 });
  const scooterMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.3 });

  mats.push(
    roadMat, dashWhiteMat, grassMat, dryEarthMat, pinkWallMat, blueShutterMat, unitSignMat,
    aitRedMat, creamHostelMat, yellowHostelMat, terraRoofMat, maroonWindowMat, darkGateMat,
    boulderMat, trunkMat, cypressMat, shrubMat, scooterMat,
  );

  // ---------- 1. JUNCTION 3 Y-FORK APRON & BOYS HOSTELS (Aligned past Library Avenue) ----------
  const j3 = new THREE.Group();
  j3.position.set(-244.0, 0.015, -228.0);
  j3.rotation.y = 0.36;
  group.add(j3);

  // Wide Y-fork asphalt plaza + right-hand curving hostel drive
  const forkGeo = new THREE.PlaneGeometry(34, 34);
  const fork = new THREE.Mesh(forkGeo, roadMat);
  fork.rotation.x = -Math.PI / 2;
  fork.receiveShadow = true;
  j3.add(fork);

  const hostelRoadGeo = new THREE.PlaneGeometry(10, 42);
  const hostelRoad = new THREE.Mesh(hostelRoadGeo, roadMat);
  hostelRoad.rotation.x = -Math.PI / 2;
  hostelRoad.rotation.z = -1.1; // swings east/right toward Boys Hostels
  hostelRoad.position.set(22, 0.005, -10);
  hostelRoad.receiveShadow = true;
  j3.add(hostelRoad);

  // Dashed white sweeping arc leading right at Junction 3 (matches 01:26–01:40)
  const dashGeo = new THREE.PlaneGeometry(0.24, 1.85);
  for (let i = 0; i < 8; i++) {
    const u = i / 7;
    const dx = -0.8 + u * 16.5;
    const dz = 10.5 - Math.sin(u * Math.PI * 0.5) * 14.5;
    const d = new THREE.Mesh(dashGeo, dashWhiteMat);
    d.rotation.x = -Math.PI / 2;
    d.rotation.z = -0.45 - u * 0.85;
    d.position.set(dx, 0.02, dz);
    j3.add(d);
  }

  // Green lawns & dirt shoulder flanking the Y-fork
  const turfRightGeo = new THREE.PlaneGeometry(24, 32);
  const turfRight = new THREE.Mesh(turfRightGeo, dryEarthMat);
  turfRight.rotation.x = -Math.PI / 2;
  turfRight.position.set(24, -0.005, 8);
  const turfCenterGeo = new THREE.PlaneGeometry(12, 16);
  const turfCenter = new THREE.Mesh(turfCenterGeo, grassMat);
  turfCenter.rotation.x = -Math.PI / 2;
  turfCenter.position.set(16, 0.0, -2.0);
  j3.add(turfRight, turfCenter);

  // Parked white-and-black motorcycle on right shoulder approaching Junction 3 (01:10–01:12)
  const bikeGeo = new THREE.BoxGeometry(0.6, 0.9, 1.7);
  const bike = new THREE.Mesh(bikeGeo, scooterMat);
  bike.position.set(5.2, 0.5, 13.5);
  bike.rotation.y = 0.2;
  j3.add(bike);

  geos.push(forkGeo, hostelRoadGeo, dashGeo, turfRightGeo, turfCenterGeo, bikeGeo);

  // ---------- 2. PINK / BLUE-SHUTTERED BUILDING + RED "AIT" ROOFTOP LETTERS + LEFT GATE ----------
  const unitGeo = new THREE.BoxGeometry(10, 6.2, 7.5);
  const unitBldg = new THREE.Mesh(unitGeo, pinkWallMat);
  unitBldg.position.set(-2.5, 3.1, -18.5);
  unitBldg.castShadow = true;
  const shutterGeo = new THREE.BoxGeometry(3.4, 2.8, 0.3);
  for (const sx of [-4.4, -0.6]) {
    const sh = new THREE.Mesh(shutterGeo, blueShutterMat);
    sh.position.set(sx, 1.8, -14.65);
    j3.add(sh);
  }
  const uSignGeo = new THREE.PlaneGeometry(8.2, 1.8);
  const uSign = new THREE.Mesh(uSignGeo, unitSignMat);
  uSign.position.set(-2.5, 4.1, -14.62);
  j3.add(unitBldg, uSign);

  // Tall black iron compound gate left of the blue-shuttered building (01:38)
  const gateGeo = new THREE.BoxGeometry(4.6, 2.6, 0.25);
  const gate = new THREE.Mesh(gateGeo, darkGateMat);
  gate.position.set(-10.8, 1.3, -15.5);
  j3.add(gate);

  // Iconic red rooftop "AIT" block letters peeking above behind building (01:20–01:56)
  const aitBarGeo = new THREE.BoxGeometry(1.1, 2.8, 0.45);
  const a1 = new THREE.Mesh(aitBarGeo, aitRedMat);
  a1.position.set(-4.2, 8.2, -21.0);
  a1.rotation.z = -0.22;
  const a2 = new THREE.Mesh(aitBarGeo, aitRedMat);
  a2.position.set(-2.6, 8.2, -21.0);
  a2.rotation.z = 0.22;
  const i1 = new THREE.Mesh(aitBarGeo, aitRedMat);
  i1.position.set(-0.2, 8.2, -21.0);
  const t1 = new THREE.Mesh(aitBarGeo, aitRedMat);
  t1.position.set(2.1, 8.2, -21.0);
  const tTopGeo = new THREE.BoxGeometry(2.6, 0.85, 0.45);
  const tTop = new THREE.Mesh(tTopGeo, aitRedMat);
  tTop.position.set(2.1, 9.5, -21.0);
  j3.add(a1, a2, i1, t1, tTop);

  geos.push(unitGeo, shutterGeo, uSignGeo, gateGeo, aitBarGeo, tTopGeo);

  // ---------- 3. CYPRESS / CONIFER GROVE + BOTH BOYS HOSTELS (01:40–01:56) ----------
  const cypressGeo = new THREE.ConeGeometry(2.2, 7.6, 8);
  const treeTrunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 4.2, 8);
  for (const [cx, cz, sc] of [
    [6.5, -14.5, 1.15],
    [10.2, -16.2, 1.25],
    [14.2, -15.5, 1.1],
    [12.0, -11.5, 0.92],
    [18.5, -2.5, 0.8],
  ] as const) {
    const tr = new THREE.Mesh(treeTrunkGeo, trunkMat);
    tr.position.set(cx, 2.1, cz);
    const cy = new THREE.Mesh(cypressGeo, rand() > 0.35 ? cypressMat : shrubMat);
    cy.scale.setScalar(sc);
    cy.position.set(cx, 5.2, cz);
    cy.castShadow = true;
    swayList.push({ obj: cy, baseRotZ: 0, phase: rand() * Math.PI * 2, amp: 0.02 });
    j3.add(tr, cy);
  }

  // Boys Hostel I (Left/Ahead of right-branch curve: white walls + maroon vertical window stripes + terracotta hip roof)
  const h1Geo = new THREE.BoxGeometry(11.5, 10.2, 14.5);
  const h1 = new THREE.Mesh(h1Geo, creamHostelMat);
  h1.position.set(34.5, 5.1, -20.5);
  h1.rotation.y = -0.35;
  h1.castShadow = true;
  const h1RoofGeo = new THREE.ConeGeometry(10.2, 3.2, 4);
  const h1Roof = new THREE.Mesh(h1RoofGeo, terraRoofMat);
  h1Roof.position.set(34.5, 11.7, -20.5);
  h1Roof.rotation.y = -0.35 + Math.PI / 4;
  j3.add(h1, h1Roof);

  const stripeGeo = new THREE.BoxGeometry(0.45, 7.2, 1.45);
  for (const sz of [-23.8, -20.2, -16.8]) {
    const st = new THREE.Mesh(stripeGeo, maroonWindowMat);
    st.position.set(29.0, 5.0, sz);
    st.rotation.y = -0.35;
    j3.add(st);
  }

  // Boys Hostel II (Right wing beside large natural boulder matching 01:45–01:48!)
  const h2Geo = new THREE.BoxGeometry(12, 9.8, 13.5);
  const h2 = new THREE.Mesh(h2Geo, yellowHostelMat);
  h2.position.set(36.0, 4.9, 2.5);
  h2.castShadow = true;
  const h2TopGeo = new THREE.BoxGeometry(12.2, 3.4, 13.7);
  const h2Top = new THREE.Mesh(h2TopGeo, creamHostelMat);
  h2Top.position.set(36.0, 8.2, 2.5);
  const h2Roof = new THREE.Mesh(h1RoofGeo, terraRoofMat);
  h2Roof.position.set(36.0, 11.4, 2.5);
  h2Roof.rotation.y = Math.PI / 4;
  const boulderGeo = new THREE.DodecahedronGeometry(2.2, 1);
  const boulder = new THREE.Mesh(boulderGeo, boulderMat);
  boulder.scale.set(1.2, 0.9, 1.0);
  boulder.position.set(27.5, 1.4, 5.2);
  j3.add(h2, h2Top, h2Roof, boulder);

  geos.push(cypressGeo, treeTrunkGeo, h1Geo, h1RoofGeo, stripeGeo, h2Geo, h2TopGeo, boulderGeo);

  // ---------- 4. ROUTE CURVE (BGS Block I -> Palm Median -> Library Avenue -> Junction 3 -> Boys Hostels) ----------
  const bgs1ToJct3HostelPts = [
    new THREE.Vector3(-216.2, 0.14, -115.0), // BGS Block I front plaza
    new THREE.Vector3(-214.8, 0.14, -138.0), // Past royal palm median
    new THREE.Vector3(-216.8, 0.14, -155.0), // Bearing left past portrait signboard
    new THREE.Vector3(-226.5, 0.14, -176.0), // Shaded ashoka avenue beside right-side lawn
    new THREE.Vector3(-236.2, 0.14, -200.0), // Passing Central Library porch on left
    new THREE.Vector3(-241.5, 0.14, -217.5), // Entering Junction 3 facing blue-shuttered building & AIT sign
    new THREE.Vector3(-239.0, 0.14, -226.5), // Sweeping right along dashed white curve at Junction 3
    new THREE.Vector3(-227.5, 0.14, -231.5), // Passing cypress grove between both Boys Hostels
    new THREE.Vector3(-218.0, 0.14, -235.5), // Arrived facing Boys Hostel I & Boys Hostel II!
  ];
  const bgs1ToJct3HostelCurve = new THREE.CatmullRomCurve3(
    bgs1ToJct3HostelPts,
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
    bgs1ToJct3HostelCurve,
    swayingCanopies: swayList,
    dispose,
  };
}
