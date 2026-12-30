import * as THREE from 'three';

export interface Jct2AdminDirectExtensionResult {
  group: THREE.Group;
  jct2ToAdminCurve: THREE.CatmullRomCurve3;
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
 * Builds the direct boulevard from Junction 2 (BGS Block I / RA) straight to Administrative Block:
 * BGS-1 blue glass & red twin stairs (left) + yellow/black flagpole island ->
 * PRINT POINT corrugated stall (right) ->
 * diverging white lane lines & dashed junction crossing with yellow studs ->
 * royal palm-lined median with globe lamps & pink bougainvillea (left) ->
 * raised gray zig-zag paver sidewalk & shade trees (right) ->
 * grand Administrative Block front facade, blue glass atrium, white canopy & dark stone retaining wall.
 */
export function buildJct2AdminDirectExtension(
  maxAniso: number,
  rand: () => number,
  sharedAsphaltTex: THREE.CanvasTexture,
): Jct2AdminDirectExtensionResult {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const swayList: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }> = [];

  // Anchor slightly offset along the BGS-1 roundabout exit heading
  const root = new THREE.Group();
  root.position.set(-206.0, 0.015, -112.0);
  root.rotation.y = 0.0;
  group.add(root);

  // ---------- PROCEDURAL TEXTURES ----------
  const ybCurbTex = makeCanvasTex(
    256,
    64,
    (ctx, w, h) => {
      for (let x = 0; x < w; x += 32) {
        ctx.fillStyle = (x / 32) % 2 === 0 ? '#eab308' : '#1e293b';
        ctx.fillRect(x, 0, 32, h);
      }
    },
    maxAniso,
    18,
    1,
    texs,
  );

  const grayPaverTex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#9e9a92';
      ctx.fillRect(0, 0, w, h);
      const rows = 12;
      const cols = 8;
      const rh = h / rows;
      const cw = w / cols;
      ctx.strokeStyle = 'rgba(65, 62, 56, 0.5)';
      ctx.lineWidth = 2;
      for (let r = 0; r < rows; r++) {
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + (r % 2 === 0 ? 0 : cw * 0.5);
          const y = r * rh;
          const tint = Math.floor((rand() - 0.5) * 16);
          const isAccent = r === 4 && c === 3;
          ctx.fillStyle = isAccent
            ? `rgb(${176 + tint},${136 + tint},${124 + tint})`
            : `rgb(${178 + tint},${175 + tint},${164 + tint})`;
          ctx.beginPath();
          ctx.moveTo(x + 2, y + 2);
          ctx.lineTo(x + cw * 0.5, y + 6);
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
    2,
    18,
    texs,
  );

  const printPointTex = makeCanvasTex(
    512,
    96,
    (ctx, w, h) => {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.font = 'bold 46px sans-serif';
      ctx.fillText('PRINT POINT', w / 2, 64);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const adminBannerTex = makeCanvasTex(
    512,
    112,
    (ctx, w, h) => {
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#dbeafe';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('ಆಡಳಿತ ಭವನ', w / 2, 42);
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('ADMINISTRATIVE BLOCK', w / 2, 86);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // ---------- MATERIALS ----------
  const roadMat = new THREE.MeshStandardMaterial({ map: sharedAsphaltTex, roughness: 0.88 });
  const ybCurbMat = new THREE.MeshStandardMaterial({ map: ybCurbTex, roughness: 0.8 });
  const whiteLineMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const studMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.25, roughness: 0.3 });
  const grayPaverMat = new THREE.MeshStandardMaterial({ map: grayPaverTex, roughness: 0.86 });
  const printSignMat = new THREE.MeshStandardMaterial({ map: printPointTex, roughness: 0.45 });
  const kioskWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c583c, roughness: 0.88 });
  const kioskRoofMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72, metalness: 0.25 });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x628c3a, roughness: 0.94 });
  const palmTrunkMat = new THREE.MeshStandardMaterial({ color: 0x857f72, roughness: 0.92 });
  const redBandMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.7 });
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x365f26, roughness: 0.84 });
  const treeCanopyMat = new THREE.MeshStandardMaterial({ color: 0x4c7830, roughness: 0.86 });
  const treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
  const lampGlobeMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.4, roughness: 0.25 });
  const bougMat = new THREE.MeshStandardMaterial({ color: 0xdb2777, roughness: 0.85 });
  const stoneWallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92 });
  const creamWallMat = new THREE.MeshStandardMaterial({ color: 0xf5f0e2, roughness: 0.8 });
  const yellowWallMat = new THREE.MeshStandardMaterial({ color: 0xdcc580, roughness: 0.82 });
  const terraRoofMat = new THREE.MeshStandardMaterial({ color: 0xc26346, roughness: 0.74 });
  const blueGlassMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.16, metalness: 0.65 });
  const adminSignMat = new THREE.MeshStandardMaterial({ map: adminBannerTex, roughness: 0.35 });
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.86 });

  mats.push(
    roadMat, ybCurbMat, whiteLineMat, studMat, grayPaverMat, printSignMat, kioskWoodMat,
    kioskRoofMat, grassMat, palmTrunkMat, redBandMat, frondMat, treeCanopyMat, treeTrunkMat,
    lampGlobeMat, bougMat, stoneWallMat, creamWallMat, yellowWallMat, terraRoofMat, blueGlassMat,
    adminSignMat, stepMat,
  );

  // ---------- 1. WIDE ROUNDABOUT APPROACH & DIRECT BOULEVARD ROAD ----------
  const plazaGeo = new THREE.PlaneGeometry(36, 32);
  const plaza = new THREE.Mesh(plazaGeo, roadMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(0, 0.0, -8);
  plaza.receiveShadow = true;
  root.add(plaza);

  const blvdLen = 84;
  const blvdGeo = new THREE.PlaneGeometry(11.5, blvdLen);
  const blvd = new THREE.Mesh(blvdGeo, roadMat);
  blvd.rotation.x = -Math.PI / 2;
  blvd.position.set(-1.5, 0.004, -22 - blvdLen / 2);
  blvd.receiveShadow = true;
  root.add(blvd);

  // Central yellow-black flagpole island at start (00:00–00:02)
  const islandGeo = new THREE.BoxGeometry(2.0, 0.3, 10.5);
  const island = new THREE.Mesh(islandGeo, ybCurbMat);
  island.position.set(-5.8, 0.15, -4);
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 10.5, 8);
  const pole = new THREE.Mesh(poleGeo, stepMat);
  pole.position.set(-5.8, 5.25, -4);
  root.add(island, pole);

  // PRINT POINT stall on right side of Junction 2 (00:04–00:06)
  const kioskGeo = new THREE.BoxGeometry(6.8, 3.0, 3.8);
  const kiosk = new THREE.Mesh(kioskGeo, kioskWoodMat);
  kiosk.position.set(14.5, 1.5, -2.5);
  kiosk.rotation.y = -0.35;
  kiosk.castShadow = true;
  const kioskRoofGeo = new THREE.ConeGeometry(4.8, 1.8, 4);
  const kioskRoof = new THREE.Mesh(kioskRoofGeo, kioskRoofMat);
  kioskRoof.position.set(14.5, 3.8, -2.5);
  kioskRoof.rotation.y = -0.35 + Math.PI / 4;
  const kioskSignGeo = new THREE.PlaneGeometry(4.2, 0.85);
  const kioskSign = new THREE.Mesh(kioskSignGeo, printSignMat);
  kioskSign.position.set(13.6, 2.2, -0.55);
  kioskSign.rotation.y = -0.35;
  root.add(kiosk, kioskRoof, kioskSign);

  // Diverging white divider + dashed crossing + yellow reflectors (00:07–00:36)
  const dashGeo = new THREE.PlaneGeometry(0.24, 1.15);
  const studGeo = new THREE.BoxGeometry(0.16, 0.04, 0.12);
  for (let i = 0; i < 12; i++) {
    const zPos = -8 - i * 2.1;
    const d = new THREE.Mesh(dashGeo, whiteLineMat);
    d.rotation.x = -Math.PI / 2;
    d.position.set(1.8, 0.02, zPos);
    root.add(d);
    if (i % 2 === 0) {
      const st = new THREE.Mesh(studGeo, studMat);
      st.position.set(1.8, 0.03, zPos - 0.5);
      root.add(st);
    }
  }
  const edgeRightGeo = new THREE.PlaneGeometry(0.22, blvdLen);
  const edgeRight = new THREE.Mesh(edgeRightGeo, whiteLineMat);
  edgeRight.rotation.x = -Math.PI / 2;
  edgeRight.position.set(3.4, 0.018, -22 - blvdLen / 2);
  root.add(edgeRight);

  geos.push(plazaGeo, blvdGeo, islandGeo, poleGeo, kioskGeo, kioskRoofGeo, kioskSignGeo, dashGeo, studGeo, edgeRightGeo);

  // ---------- 2. LEFT ROYAL PALM MEDIAN & RIGHT RAISED PAVER SIDEWALK ----------
  const curbGeo = new THREE.BoxGeometry(0.45, 0.28, blvdLen);
  const curbL = new THREE.Mesh(curbGeo, ybCurbMat);
  curbL.position.set(-7.1, 0.14, -22 - blvdLen / 2);
  const curbR = new THREE.Mesh(curbGeo, ybCurbMat);
  curbR.position.set(4.1, 0.14, -22 - blvdLen / 2);
  root.add(curbL, curbR);

  // Wide raised gray zig-zag paver sidewalk on the right (00:46–01:25)
  const swGeo = new THREE.BoxGeometry(4.6, 0.26, blvdLen);
  const sw = new THREE.Mesh(swGeo, grayPaverMat);
  sw.position.set(6.5, 0.13, -22 - blvdLen / 2);
  sw.receiveShadow = true;
  root.add(sw);

  // Low retaining curb behind sidewalk + green shade trees
  const backCurbGeo = new THREE.BoxGeometry(0.45, 0.72, blvdLen);
  const backCurb = new THREE.Mesh(backCurbGeo, stepMat);
  backCurb.position.set(8.9, 0.36, -22 - blvdLen / 2);
  root.add(backCurb);

  const treeTrunkGeo = new THREE.CylinderGeometry(0.2, 0.28, 3.6, 7);
  const canopyGeo = new THREE.IcosahedronGeometry(2.6, 1);
  for (let tz = -30; tz >= -96; tz -= 9.5) {
    const tr = new THREE.Mesh(treeTrunkGeo, treeTrunkMat);
    tr.position.set(11.6, 1.8, tz);
    const cn = new THREE.Mesh(canopyGeo, treeCanopyMat);
    cn.position.set(11.6, 4.4, tz);
    cn.scale.set(1.2, 0.85, 1.15);
    cn.castShadow = true;
    swayList.push({ obj: cn, baseRotZ: 0, phase: rand() * Math.PI * 2, amp: 0.02 });
    root.add(tr, cn);
  }

  // Tall royal palm row with red painted bands & globe lamps along the left median (00:38–01:30)
  const pTrunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 9.6, 8);
  const pBandGeo = new THREE.CylinderGeometry(0.29, 0.31, 0.6, 8);
  const frondGeo = new THREE.ConeGeometry(0.55, 3.5, 5);
  const lampPostGeo = new THREE.CylinderGeometry(0.06, 0.08, 1.5, 8);
  const globeGeo = new THREE.SphereGeometry(0.22, 10, 10);

  const medianGrassGeo = new THREE.PlaneGeometry(4.4, blvdLen);
  const medianGrass = new THREE.Mesh(medianGrassGeo, grassMat);
  medianGrass.rotation.x = -Math.PI / 2;
  medianGrass.position.set(-9.5, 0.04, -22 - blvdLen / 2);
  root.add(medianGrass);

  for (let pz = -28; pz >= -94; pz -= 9.0) {
    const tr = new THREE.Mesh(pTrunkGeo, palmTrunkMat);
    tr.position.set(-8.6, 4.8, pz);
    tr.castShadow = true;
    const band = new THREE.Mesh(pBandGeo, redBandMat);
    band.position.set(-8.6, 2.2, pz);
    const crown = new THREE.Group();
    crown.position.set(-8.6, 9.5, pz);
    for (let i = 0; i < 7; i++) {
      const f = new THREE.Mesh(frondGeo, frondMat);
      const a = (i / 7) * Math.PI * 2;
      f.rotation.z = Math.PI * 0.42;
      f.rotation.y = a;
      f.position.set(Math.cos(a) * 1.15, 0.1, Math.sin(a) * 1.15);
      crown.add(f);
    }
    swayList.push({ obj: crown, baseRotZ: 0, phase: rand() * Math.PI * 2, amp: 0.03 });
    root.add(tr, band, crown);

    if (Math.abs(pz) % 18 === 10) {
      const lp = new THREE.Mesh(lampPostGeo, stepMat);
      lp.position.set(-7.9, 0.85, pz + 4.2);
      const gl = new THREE.Mesh(globeGeo, lampGlobeMat);
      gl.position.set(-7.9, 1.7, pz + 4.2);
      root.add(lp, gl);
    }
  }

  // Bright pink bougainvillea shrub near the end of the left median (01:27–01:31)
  const bougGeo = new THREE.IcosahedronGeometry(1.45, 1);
  const boug = new THREE.Mesh(bougGeo, bougMat);
  boug.position.set(-8.4, 1.35, -96.5);
  boug.scale.set(1.25, 0.9, 1.1);
  root.add(boug);

  geos.push(
    curbGeo, swGeo, backCurbGeo, treeTrunkGeo, canopyGeo, pTrunkGeo, pBandGeo, frondGeo,
    lampPostGeo, globeGeo, medianGrassGeo, bougGeo,
  );

  // ---------- 3. GRAND ADMINISTRATIVE BLOCK FRONT FACADE (01:27–01:31) ----------
  const adminGroup = new THREE.Group();
  adminGroup.position.set(-2.5, 0, -112.0);
  root.add(adminGroup);

  const stoneWallGeo = new THREE.BoxGeometry(34, 2.2, 1.2);
  const stoneWall = new THREE.Mesh(stoneWallGeo, stoneWallMat);
  stoneWall.position.set(2.5, 1.1, 8.2);
  adminGroup.add(stoneWall);

  const bodyGeo = new THREE.BoxGeometry(28, 12.6, 12.5);
  const body = new THREE.Mesh(bodyGeo, creamWallMat);
  body.position.set(0, 6.3, -2.0);
  body.castShadow = true;
  const lowBandGeo = new THREE.BoxGeometry(28.2, 4.4, 12.7);
  const lowBand = new THREE.Mesh(lowBandGeo, yellowWallMat);
  lowBand.position.set(0, 2.2, -2.0);

  const hipGeo = new THREE.ConeGeometry(8.5, 2.8, 4);
  for (const hx of [-9.5, 0, 9.5]) {
    const rf = new THREE.Mesh(hipGeo, terraRoofMat);
    rf.position.set(hx, 14.0, -2.0);
    rf.rotation.y = Math.PI / 4;
    adminGroup.add(rf);
  }

  // Tall reflective blue glass atrium + overhanging white canopy + blue fascia sign
  const glassGeo = new THREE.BoxGeometry(6.8, 9.8, 0.4);
  const glass = new THREE.Mesh(glassGeo, blueGlassMat);
  glass.position.set(-5.2, 5.8, 4.45);
  const adminCanopyGeo = new THREE.BoxGeometry(9.6, 0.9, 5.2);
  const canopy = new THREE.Mesh(adminCanopyGeo, creamWallMat);
  canopy.position.set(-5.2, 7.6, 6.4);
  canopy.castShadow = true;
  const signGeo = new THREE.BoxGeometry(7.2, 1.8, 0.25);
  const sign = new THREE.Mesh(signGeo, adminSignMat);
  sign.position.set(-5.2, 12.2, 4.65);

  // Cream arched gatehouse canopy over front steps
  const archGeo = new THREE.CylinderGeometry(1.75, 1.75, 3.2, 12, 1, false, 0, Math.PI);
  const arch = new THREE.Mesh(archGeo, yellowWallMat);
  arch.rotation.z = Math.PI / 2;
  arch.rotation.y = Math.PI / 2;
  arch.position.set(-2.5, 3.0, 9.8);
  const stepGeo = new THREE.BoxGeometry(5.6, 0.45, 2.2);
  const steps = new THREE.Mesh(stepGeo, stepMat);
  steps.position.set(-2.5, 0.22, 11.4);

  adminGroup.add(body, lowBand, glass, canopy, sign, arch, steps);

  geos.push(stoneWallGeo, bodyGeo, lowBandGeo, hipGeo, glassGeo, adminCanopyGeo, signGeo, archGeo, stepGeo);

  // ---------- 4. WORLD-SPACE ROUTE CURVE ----------
  root.updateMatrixWorld(true);
  const localPts = [
    new THREE.Vector3(0.5, 0.14, 4.0),    // Junction 2 beside BGS Block I & flagpole island
    new THREE.Vector3(1.8, 0.14, -10.0),  // Crossing dashed white divider past PRINT POINT
    new THREE.Vector3(1.5, 0.14, -26.0),  // Entering grand palm-lined boulevard
    new THREE.Vector3(0.2, 0.14, -52.0),  // Between royal palm median (left) & gray paver sidewalk (right)
    new THREE.Vector3(-0.6, 0.14, -80.0), // Passing lamp posts & shade trees along curb
    new THREE.Vector3(-1.4, 0.14, -96.5), // Approaching pink bougainvillea & stone retaining wall
    new THREE.Vector3(-3.2, 0.14, -102.5),// Arrived directly facing Administrative Block!
  ];
  const worldPts = localPts.map((p) => p.applyMatrix4(root.matrixWorld));
  const jct2ToAdminCurve = new THREE.CatmullRomCurve3(worldPts, false, 'centripetal', 0.35);

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
  };

  return {
    group,
    jct2ToAdminCurve,
    swayingCanopies: swayList,
    dispose,
  };
}
