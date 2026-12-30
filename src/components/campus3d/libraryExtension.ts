import * as THREE from 'three';

export interface LibraryExtensionResult {
  group: THREE.Group;
  bgs1ToLibraryCurve: THREE.CatmullRomCurve3;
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
 * Builds the BGS Block I -> Royal Palm Median Fork -> Tree-Lined Library Avenue ->
 * Concrete Ramp -> Central Library & Information Centre porch and blue signboard.
 */
export function buildLibraryExtension(
  maxAniso: number,
  rand: () => number,
  sharedAsphaltTex: THREE.CanvasTexture,
): LibraryExtensionResult {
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
    6,
    1,
    texs,
  );

  const portraitBoardTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(0, 0, w, 34);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CAMPUS LEADERSHIP', w / 2, 22);
      // Simple portrait card grid matching 00:18–00:27 signboard
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          const px = 18 + c * 56;
          const py = 50 + r * 64;
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(px, py, 44, 42);
          ctx.fillStyle = r === 0 && c === 0 ? '#b91c1c' : '#475569';
          ctx.beginPath();
          ctx.arc(px + 22, py + 17, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(px + 10, py + 30, 24, 12);
          ctx.fillStyle = '#64748b';
          ctx.fillRect(px + 4, py + 46, 36, 5);
        }
      }
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const medianSignTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, w, 36);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('AIT CAMPUS', w / 2, 24);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('← LIBRARY', w / 2, 108);
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('HOSTEL →', w / 2, 158);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const librarySignTex = makeCanvasTex(
    1024,
    220,
    (ctx, w, h) => {
      ctx.fillStyle = '#1e50a2';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#dbeafe';
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('ADICHUNCHANAGIRI INSTITUTE OF TECHNOLOGY', w / 2, 56);
      ctx.font = 'bold 46px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('DEPARTMENT OF LIBRARY & INFORMATION CENTRE', w / 2, 118);
      ctx.font = 'bold 34px sans-serif';
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText('ಗ್ರಂಥಾಲಯ ಮತ್ತು ಮಾಹಿತಿ ಕೇಂದ್ರ', w / 2, 174);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const stoneTileTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#7b8088';
      ctx.fillRect(0, 0, w, h);
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 4; c++) {
          const ox = c * 64 + (r % 2 === 0 ? 0 : 32);
          const shade = Math.floor((rand() - 0.5) * 24);
          ctx.fillStyle = `rgb(${115 + shade},${120 + shade},${126 + shade})`;
          ctx.fillRect(ox + 2, r * 25.6 + 2, 60, 22);
        }
      }
    },
    maxAniso,
    1,
    3,
    texs,
  );

  // ---------- MATERIALS ----------
  const roadMat = new THREE.MeshStandardMaterial({ map: sharedAsphaltTex, roughness: 0.88 });
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const studMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });
  const curbStripeMat = new THREE.MeshStandardMaterial({ map: curbStripeTex, roughness: 0.84 });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x618c38, roughness: 0.94 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0xa68964, roughness: 0.95 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6a533c, roughness: 0.94 });
  const palmTrunkMat = new THREE.MeshStandardMaterial({ color: 0x9c9284, roughness: 0.92 });
  const foliageDarkMat = new THREE.MeshStandardMaterial({ color: 0x366424, roughness: 0.86 });
  const foliageLightMat = new THREE.MeshStandardMaterial({ color: 0x568832, roughness: 0.84 });
  const whitePostMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.4 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.78 });
  const portraitMat = new THREE.MeshStandardMaterial({ map: portraitBoardTex, roughness: 0.42 });
  const medianSignMat = new THREE.MeshStandardMaterial({ map: medianSignTex, roughness: 0.42 });
  const redSignMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  const pinkBaseMat = new THREE.MeshStandardMaterial({ color: 0xec8db4, roughness: 0.75 });
  const creamWallMat = new THREE.MeshStandardMaterial({ color: 0xf5ebd6, roughness: 0.78 });
  const beigeWallMat = new THREE.MeshStandardMaterial({ color: 0xe9d2a8, roughness: 0.8 });
  const granitePorchMat = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.22,
    metalness: 0.18,
  });
  const concreteRampMat = new THREE.MeshStandardMaterial({ color: 0xaca89f, roughness: 0.9 });
  const stonePillarMat = new THREE.MeshStandardMaterial({ map: stoneTileTex, roughness: 0.75 });
  const glassDarkMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    roughness: 0.15,
    metalness: 0.4,
    clearcoat: 0.8,
  });
  const libSignMat = new THREE.MeshStandardMaterial({ map: librarySignTex, roughness: 0.38 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: 0xa64b2a, roughness: 0.82 });
  const blueShutterMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.55 });
  const dryLeafMat = new THREE.MeshStandardMaterial({ color: 0x9c7242, roughness: 0.94 });
  const scooterMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.35 });

  mats.push(
    roadMat, lineMat, studMat, curbStripeMat, grassMat, soilMat, trunkMat, palmTrunkMat,
    foliageDarkMat, foliageLightMat, whitePostMat, railMat, portraitMat, medianSignMat,
    redSignMat, pinkBaseMat, creamWallMat, beigeWallMat, granitePorchMat, concreteRampMat,
    stonePillarMat, glassDarkMat, libSignMat, terracottaMat, blueShutterMat, dryLeafMat, scooterMat,
  );

  // ---------- 1. WIDE NORTHBOUND ROAD (BGS Block I -> Fork at Z = -152) ----------
  const wideRoadGeo = new THREE.PlaneGeometry(18, 42);
  const wideRoad = new THREE.Mesh(wideRoadGeo, roadMat);
  wideRoad.rotation.x = -Math.PI / 2;
  wideRoad.position.set(-212, 0.01, -133);
  wideRoad.receiveShadow = true;
  group.add(wideRoad);

  // Edge lines + orange cat's-eye studs (00:03–00:17)
  const edgeGeo = new THREE.PlaneGeometry(0.18, 40);
  const studGeo = new THREE.BoxGeometry(0.14, 0.04, 0.1);
  for (const ex of [-217.5, -214.0]) {
    const ln = new THREE.Mesh(edgeGeo, lineMat);
    ln.rotation.x = -Math.PI / 2;
    ln.position.set(ex, 0.02, -133);
    group.add(ln);
    for (let sz = -117; sz >= -151; sz -= 4.5) {
      const st = new THREE.Mesh(studGeo, studMat);
      st.position.set(ex, 0.03, sz);
      group.add(st);
    }
  }

  // Royal palm-lined central median & fork island curb
  const medCurbGeo = new THREE.BoxGeometry(1.6, 0.35, 22);
  const medCurb = new THREE.Mesh(medCurbGeo, curbStripeMat);
  medCurb.position.set(-209.5, 0.18, -141);
  group.add(medCurb);

  const medSignPostGeo = new THREE.CylinderGeometry(0.06, 0.07, 2.2, 8);
  const medSignGeo = new THREE.BoxGeometry(1.45, 1.55, 0.1);
  const medPost = new THREE.Mesh(medSignPostGeo, whitePostMat);
  medPost.position.set(-209.5, 1.1, -130.5);
  const medSign = new THREE.Mesh(medSignGeo, medianSignMat);
  medSign.position.set(-209.5, 2.2, -130.5);
  group.add(medPost, medSign);

  // Tall royal palms down the median
  const palmGeo = new THREE.CylinderGeometry(0.14, 0.24, 9.2, 10);
  const frondGeo = new THREE.ConeGeometry(0.6, 3.6, 5);
  frondGeo.scale(1, 1, 0.2);
  frondGeo.translate(0, 1.5, 0);
  for (let pz = -134; pz >= -150; pz -= 4.0) {
    const trunk = new THREE.Mesh(palmGeo, palmTrunkMat);
    trunk.position.set(-209.5, 4.6, pz);
    trunk.castShadow = true;
    const crown = new THREE.Group();
    crown.position.set(-209.5, 9.2, pz);
    for (let f = 0; f < 7; f++) {
      const frond = new THREE.Mesh(frondGeo, f % 2 === 0 ? foliageDarkMat : foliageLightMat);
      frond.rotation.y = (f / 7) * Math.PI * 2;
      frond.rotation.x = 1.05;
      crown.add(frond);
    }
    swayList.push({ obj: crown, baseRotZ: 0, phase: rand() * Math.PI * 2, amp: 0.025 });
    group.add(trunk, crown);
  }

  // Fork curb island, portrait signboard, pink lamppost base, silver handrail & circular red sign (00:18–00:28)
  const forkCurbGeo = new THREE.BoxGeometry(8.5, 0.36, 1.4);
  const forkCurb = new THREE.Mesh(forkCurbGeo, curbStripeMat);
  forkCurb.position.set(-212.5, 0.18, -155.5);
  forkCurb.rotation.y = 0.22;
  group.add(forkCurb);

  const portraitGeo = new THREE.BoxGeometry(2.8, 2.7, 0.12);
  const portraitBoard = new THREE.Mesh(portraitGeo, portraitMat);
  portraitBoard.position.set(-219.5, 2.25, -157.5);
  portraitBoard.rotation.y = 0.38;
  group.add(portraitBoard);

  const redDiscGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.08, 18);
  redDiscGeo.rotateX(Math.PI / 2);
  const redDisc = new THREE.Mesh(redDiscGeo, redSignMat);
  redDisc.position.set(-221.2, 1.95, -156.2);
  redDisc.rotation.y = 0.38;
  const pinkBaseGeo = new THREE.BoxGeometry(0.65, 0.72, 0.65);
  const pinkBase = new THREE.Mesh(pinkBaseGeo, pinkBaseMat);
  pinkBase.position.set(-221.2, 0.36, -151.2);
  const leftRailGeo = new THREE.BoxGeometry(0.08, 0.08, 6.2);
  const leftRail = new THREE.Mesh(leftRailGeo, railMat);
  leftRail.position.set(-222.2, 1.05, -153.2);
  leftRail.rotation.y = -0.35;
  group.add(redDisc, pinkBase, leftRail);

  geos.push(
    wideRoadGeo, edgeGeo, studGeo, medCurbGeo, medSignPostGeo, medSignGeo, palmGeo, frondGeo,
    forkCurbGeo, portraitGeo, redDiscGeo, pinkBaseGeo, leftRailGeo,
  );

  // ---------- 2. SHADED TREE-LINED LIBRARY AVENUE (Curving gently NW to Z = -222) ----------
  const aveLen = 68;
  const aveGroup = new THREE.Group();
  aveGroup.position.set(-229.5, 0.015, -184);
  aveGroup.rotation.y = 0.36; // angled NW matching the gentle left fork turn
  group.add(aveGroup);

  const aveRoadGeo = new THREE.PlaneGeometry(8.8, aveLen);
  const aveRoad = new THREE.Mesh(aveRoadGeo, roadMat);
  aveRoad.rotation.x = -Math.PI / 2;
  aveRoad.receiveShadow = true;
  aveGroup.add(aveRoad);

  // Solid edge lines + dashed centerline with orange reflectors (00:30–01:13)
  const aveEdgeGeo = new THREE.PlaneGeometry(0.16, aveLen);
  for (const ax of [-3.9, 3.9]) {
    const el = new THREE.Mesh(aveEdgeGeo, lineMat);
    el.rotation.x = -Math.PI / 2;
    el.position.set(ax, 0.01, 0);
    aveGroup.add(el);
  }
  const dashGeo = new THREE.PlaneGeometry(0.16, 2.2);
  for (let dz = -aveLen / 2 + 2; dz <= aveLen / 2 - 2; dz += 5.4) {
    const d = new THREE.Mesh(dashGeo, lineMat);
    d.rotation.x = -Math.PI / 2;
    d.position.set(0, 0.01, dz);
    const st = new THREE.Mesh(studGeo, studMat);
    st.position.set(0, 0.025, dz - 1.2);
    aveGroup.add(d, st);
  }

  // Open green lawn & low concrete curb along right (+X) side of avenue
  const lawnGeo = new THREE.PlaneGeometry(18, aveLen);
  const lawn = new THREE.Mesh(lawnGeo, grassMat);
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(13.2, -0.01, 0);
  const curbGeo = new THREE.BoxGeometry(0.55, 0.34, aveLen);
  const rightCurb = new THREE.Mesh(curbGeo, concreteRampMat);
  rightCurb.position.set(4.5, 0.17, 0);
  const dryStripGeo = new THREE.PlaneGeometry(3.8, aveLen);
  const dryStrip = new THREE.Mesh(dryStripGeo, soilMat);
  dryStrip.rotation.x = -Math.PI / 2;
  dryStrip.position.set(-6.2, -0.005, 0);
  aveGroup.add(lawn, rightCurb, dryStrip);

  // Tall slender ashoka/polyalthia trees lining both sides of the avenue
  const ashokaTrunkGeo = new THREE.CylinderGeometry(0.12, 0.2, 6.2, 8);
  const ashokaConeGeo = new THREE.ConeGeometry(1.15, 6.8, 8);
  for (let tz = -30; tz <= 30; tz += 6.0) {
    for (const side of [-1, 1]) {
      // Leave space on left side near the Library entry ramp (-18..-30)
      if (side === -1 && tz < -14 && tz > -30) continue;
      const tx = side * (5.2 + rand() * 0.45);
      const tMesh = new THREE.Mesh(ashokaTrunkGeo, trunkMat);
      tMesh.position.set(tx, 3.1, tz);
      tMesh.castShadow = true;
      const cMesh = new THREE.Mesh(
        ashokaConeGeo,
        (Math.round(tz) + side) % 2 === 0 ? foliageDarkMat : foliageLightMat,
      );
      cMesh.position.set(tx, 6.8 + rand() * 0.9, tz);
      cMesh.castShadow = true;
      swayList.push({ obj: cMesh, baseRotZ: 0, phase: rand() * Math.PI * 2, amp: 0.018 });
      aveGroup.add(tMesh, cMesh);
    }
  }

  // Parked dark scooter on right edge (01:02–01:12)
  const scootGeo = new THREE.BoxGeometry(0.65, 0.95, 1.55);
  const scoot = new THREE.Mesh(scootGeo, scooterMat);
  scoot.position.set(4.1, 0.55, -14.5);
  aveGroup.add(scoot);

  // Blue-shuttered building closing the far vista straight ahead along avenue (01:04–01:13)
  const farBldgGeo = new THREE.BoxGeometry(10, 6.5, 6);
  const farBldg = new THREE.Mesh(farBldgGeo, beigeWallMat);
  farBldg.position.set(0, 3.25, -aveLen / 2 - 4);
  const farShutterGeo = new THREE.BoxGeometry(5.5, 2.6, 0.3);
  const farShutter = new THREE.Mesh(farShutterGeo, blueShutterMat);
  farShutter.position.set(0, 2.4, -aveLen / 2 - 0.9);
  aveGroup.add(farBldg, farShutter);

  geos.push(
    aveRoadGeo, aveEdgeGeo, dashGeo, lawnGeo, curbGeo, dryStripGeo, ashokaTrunkGeo, ashokaConeGeo,
    scootGeo, farBldgGeo, farShutterGeo,
  );

  // ---------- 3. CENTRAL LIBRARY & INFORMATION CENTRE (Left side at local z = -22) ----------
  const libGroup = new THREE.Group();
  libGroup.position.set(-14.5, 0, -21.5);
  aveGroup.add(libGroup);

  // Concrete entry ramp sloping up from road shoulder to polished granite porch
  const dryLeavesGeo = new THREE.PlaneGeometry(4.8, 9.2);
  const dryLeaves = new THREE.Mesh(dryLeavesGeo, dryLeafMat);
  dryLeaves.rotation.x = -Math.PI / 2;
  dryLeaves.position.set(7.8, 0.02, 1.0);
  const rampGeo = new THREE.BoxGeometry(6.8, 0.4, 4.4);
  const ramp = new THREE.Mesh(rampGeo, concreteRampMat);
  ramp.position.set(6.4, 0.52, -1.6);
  ramp.rotation.z = -0.16;
  ramp.receiveShadow = true;
  libGroup.add(dryLeaves, ramp);

  // Young palms flanking the ramp (01:15–01:20)
  const smallPalmGeo = new THREE.CylinderGeometry(0.11, 0.16, 2.6, 8);
  for (const pz of [-5.2, 2.5]) {
    const sp = new THREE.Mesh(smallPalmGeo, palmTrunkMat);
    sp.position.set(8.2, 1.3, pz);
    const sc = new THREE.Mesh(ashokaConeGeo, foliageLightMat);
    sc.scale.set(0.9, 0.35, 0.9);
    sc.position.set(8.2, 3.2, pz);
    swayList.push({ obj: sc, baseRotZ: 0, phase: rand() * Math.PI * 2, amp: 0.03 });
    libGroup.add(sp, sc);
  }

  // Polished dark-grey granite porch slab & stainless steel handrails
  const porchGeo = new THREE.BoxGeometry(6.5, 1.15, 14.5);
  const porch = new THREE.Mesh(porchGeo, granitePorchMat);
  porch.position.set(1.2, 0.58, -1.0);
  porch.receiveShadow = true;
  libGroup.add(porch);

  const pRailGeo = new THREE.BoxGeometry(6.0, 0.07, 0.07);
  const frontRailGeo = new THREE.BoxGeometry(0.07, 0.07, 7.2);
  for (const rz of [-7.9, 5.9]) {
    const rl = new THREE.Mesh(pRailGeo, railMat);
    rl.position.set(1.2, 2.0, rz);
    libGroup.add(rl);
  }
  const fRail = new THREE.Mesh(frontRailGeo, railMat);
  fRail.position.set(4.15, 2.0, 2.8);
  libGroup.add(fRail);

  // Grey stone-tiled porch pillars & terracotta potted plants (01:19–01:24)
  const pillarGeo = new THREE.BoxGeometry(0.85, 4.4, 0.85);
  const potGeo = new THREE.CylinderGeometry(0.24, 0.18, 0.42, 10);
  const bushGeo = new THREE.SphereGeometry(0.28, 8, 8);
  for (const pz of [-5.2, -1.0, 3.2]) {
    const pil = new THREE.Mesh(pillarGeo, stonePillarMat);
    pil.position.set(3.2, 3.35, pz);
    pil.castShadow = true;
    const pot = new THREE.Mesh(potGeo, terracottaMat);
    pot.position.set(3.65, 1.36, pz + 0.9);
    const bush = new THREE.Mesh(bushGeo, foliageLightMat);
    bush.position.set(3.65, 1.72, pz + 0.9);
    libGroup.add(pil, pot, bush);
  }

  // Cream & beige 3-story Library building body + dark glass windows & entrance doorway
  const libBodyGeo = new THREE.BoxGeometry(10.5, 11.2, 16.5);
  const libBody = new THREE.Mesh(libBodyGeo, creamWallMat);
  libBody.position.set(-4.2, 5.6, -1.0);
  libBody.castShadow = true;
  libBody.receiveShadow = true;
  libGroup.add(libBody);

  const canopyGeo = new THREE.BoxGeometry(6.8, 0.55, 14.8);
  const canopy = new THREE.Mesh(canopyGeo, beigeWallMat);
  canopy.position.set(1.2, 5.6, -1.0);
  canopy.castShadow = true;
  libGroup.add(canopy);

  const doorGeo = new THREE.BoxGeometry(0.45, 3.1, 3.4);
  const door = new THREE.Mesh(doorGeo, glassDarkMat);
  door.position.set(1.05, 2.7, -1.0);
  libGroup.add(door);

  // Upper floor ribbon windows
  const winGeo = new THREE.BoxGeometry(0.35, 1.6, 3.8);
  for (const wy of [7.6, 10.0]) {
    for (const wz of [-5.2, 0.8, 4.8]) {
      const w = new THREE.Mesh(winGeo, glassDarkMat);
      w.position.set(1.08, wy, wz);
      libGroup.add(w);
    }
  }

  // Prominent blue Library fascia signboard facing the avenue & ramp!
  const libSignGeo = new THREE.PlaneGeometry(11.6, 2.35);
  const libSign = new THREE.Mesh(libSignGeo, libSignMat);
  libSign.position.set(4.65, 6.7, -1.0);
  libSign.rotation.y = Math.PI / 2;
  libGroup.add(libSign);

  geos.push(
    dryLeavesGeo, rampGeo, smallPalmGeo, porchGeo, pRailGeo, frontRailGeo, pillarGeo, potGeo, bushGeo,
    libBodyGeo, canopyGeo, doorGeo, winGeo, libSignGeo,
  );

  // ---------- 4. ROUTE CURVE (BGS Block I -> Fork Left -> Tree Avenue -> Library Ramp & Porch) ----------
  const bgs1ToLibraryPts = [
    new THREE.Vector3(-216.2, 0.14, -115.0), // BGS Block I front plaza facing red twin stairs
    new THREE.Vector3(-214.8, 0.14, -126.5), // Turning north along white road edge & orange studs
    new THREE.Vector3(-214.6, 0.14, -142.0), // Passing royal palm-lined median on right
    new THREE.Vector3(-216.2, 0.14, -155.0), // Bearing left at yellow-black fork past portrait board
    new THREE.Vector3(-223.8, 0.14, -169.0), // Entering shaded ashoka tree-lined Library Avenue
    new THREE.Vector3(-229.8, 0.14, -184.5), // Mid-avenue passing green lawn & dashed centerline
    new THREE.Vector3(-236.2, 0.14, -200.0), // Approaching young palms & concrete entry ramp
    new THREE.Vector3(-242.0, 0.45, -205.2), // Turning left up the concrete ramp toward Library
    new THREE.Vector3(-248.2, 1.18, -206.5), // Arrived on granite porch facing Library entrance!
  ];
  const bgs1ToLibraryCurve = new THREE.CatmullRomCurve3(
    bgs1ToLibraryPts,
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
    bgs1ToLibraryCurve,
    swayingCanopies: swayList,
    dispose,
  };
}
