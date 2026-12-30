import * as THREE from 'three';

export interface PolytechnicExtensionResult {
  group: THREE.Group;
  junction1Curve: THREE.CatmullRomCurve3;
  polytechnicCurve: THREE.CatmullRomCurve3;
  entranceToPolytechnicCurve: THREE.CatmullRomCurve3;
  aibmCurve: THREE.CatmullRomCurve3;
  entranceToAibmCurve: THREE.CatmullRomCurve3;
  staffParkingCurve: THREE.CatmullRomCurve3;
  entranceToStaffParkingCurve: THREE.CatmullRomCurve3;
  swayingCanopies: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }>;
  dispose: () => void;
}

function makeCanvasTex(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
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

function buildSign(
  texture: THREE.CanvasTexture,
  boardW: number,
  boardH: number,
  postHeight: number,
  postColor: number,
  twinPosts: boolean,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
): THREE.Group {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: postColor, roughness: 0.45, metalness: 0.65 });
  const backMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.5, metalness: 0.35 });
  const faceMat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.48, metalness: 0.05 });
  mats.push(postMat, backMat, faceMat);

  const postGeo = new THREE.CylinderGeometry(0.05, 0.06, postHeight, 10);
  geos.push(postGeo);
  if (twinPosts) {
    for (const sx of [-boardW * 0.37, boardW * 0.37]) {
      const p = new THREE.Mesh(postGeo, postMat);
      p.position.set(sx, postHeight / 2, 0);
      p.castShadow = true;
      g.add(p);
    }
  } else {
    const p = new THREE.Mesh(postGeo, postMat);
    p.position.set(0, postHeight / 2, 0);
    p.castShadow = true;
    g.add(p);
  }

  const plateGeo = new THREE.BoxGeometry(boardW, boardH, 0.06);
  const faceGeo = new THREE.PlaneGeometry(boardW - 0.04, boardH - 0.04);
  geos.push(plateGeo, faceGeo);

  const plate = new THREE.Mesh(plateGeo, backMat);
  plate.position.set(0, postHeight - boardH * 0.35, 0);
  plate.castShadow = true;
  const front = new THREE.Mesh(faceGeo, faceMat);
  front.position.set(0, postHeight - boardH * 0.35, 0.032);
  const back = new THREE.Mesh(faceGeo, faceMat);
  back.position.set(0, postHeight - boardH * 0.35, -0.032);
  back.rotation.y = Math.PI;
  g.add(plate, front, back);
  return g;
}

function buildShadeTree(
  scale: number,
  rand: () => number,
  trunkMat: THREE.Material,
  canopyMats: THREE.Material[],
  geos: THREE.BufferGeometry[],
): THREE.Group {
  const tree = new THREE.Group();
  const trunkH = 3.6 + rand() * 1.3;
  const trunkGeo = new THREE.CylinderGeometry(0.16 * scale, 0.28 * scale, trunkH * scale, 8);
  geos.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = (trunkH * scale) / 2;
  trunk.rotation.z = (rand() - 0.5) * 0.07;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  const branchGeo = new THREE.CylinderGeometry(0.08 * scale, 0.14 * scale, 2.2 * scale, 6);
  geos.push(branchGeo);
  for (let b = 0; b < 2; b++) {
    const br = new THREE.Mesh(branchGeo, trunkMat);
    br.position.set((b === 0 ? -0.45 : 0.45) * scale, trunkH * scale * 0.85, (rand() - 0.5) * 0.4 * scale);
    br.rotation.z = b === 0 ? 0.54 : -0.5;
    br.rotation.x = (rand() - 0.5) * 0.32;
    br.castShadow = true;
    tree.add(br);
  }

  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  geos.push(puffGeo);
  const crown = new THREE.Group();
  crown.position.y = trunkH * scale;
  crown.userData['isCanopy'] = true;
  const count = 6 + Math.floor(rand() * 3);
  for (let i = 0; i < count; i++) {
    const puff = new THREE.Mesh(puffGeo, canopyMats[Math.floor(rand() * canopyMats.length)]);
    puff.scale.set((1.65 + rand() * 1.1) * scale, (1.0 + rand() * 0.65) * scale, (1.6 + rand() * 1.1) * scale);
    const ang = (i / count) * Math.PI * 2 + rand() * 0.45;
    const dist = (i === 0 ? 0.1 : 1.0 + rand() * 1.3) * scale;
    puff.position.set(
      Math.cos(ang) * dist,
      (0.55 + (i === 0 ? 1.1 : rand() * 1.1)) * scale,
      Math.sin(ang) * dist,
    );
    puff.rotation.set(rand(), rand(), rand());
    puff.castShadow = true;
    puff.receiveShadow = true;
    crown.add(puff);
  }
  tree.add(crown);
  return tree;
}

/** Builds a composite car (hatchback/sedan/SUV) matching parked vehicles in campus videos */
function buildCar(
  colorHex: number,
  isSuv: boolean,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
): THREE.Group {
  const car = new THREE.Group();
  const paintMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.26, metalness: 0.38 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.12, metalness: 0.72 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.8 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, emissive: 0x7f1d1d, emissiveIntensity: 0.25 });
  mats.push(paintMat, glassMat, tireMat, rimMat, tailMat);

  const lowerGeo = new THREE.BoxGeometry(isSuv ? 1.88 : 1.76, isSuv ? 0.86 : 0.72, isSuv ? 4.2 : 3.7);
  const cabinGeo = new THREE.BoxGeometry(isSuv ? 1.66 : 1.56, isSuv ? 0.72 : 0.64, isSuv ? 2.75 : 2.25);
  const windshieldGeo = new THREE.BoxGeometry(isSuv ? 1.58 : 1.48, isSuv ? 0.5 : 0.46, isSuv ? 2.8 : 2.3);
  const wheelGeo = new THREE.CylinderGeometry(isSuv ? 0.36 : 0.32, isSuv ? 0.36 : 0.32, 0.22, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.24, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const tailGeo = new THREE.BoxGeometry(0.32, 0.16, 0.08);
  geos.push(lowerGeo, cabinGeo, windshieldGeo, wheelGeo, rimGeo, tailGeo);

  const lower = new THREE.Mesh(lowerGeo, paintMat);
  lower.position.y = isSuv ? 0.74 : 0.62;
  lower.castShadow = true;
  lower.receiveShadow = true;

  const cabin = new THREE.Mesh(cabinGeo, paintMat);
  cabin.position.set(0, isSuv ? 1.46 : 1.24, isSuv ? -0.35 : -0.25);
  cabin.castShadow = true;

  const glass = new THREE.Mesh(windshieldGeo, glassMat);
  glass.position.set(0, isSuv ? 1.44 : 1.22, isSuv ? -0.35 : -0.25);
  car.add(lower, cabin, glass);

  const wzOff = isSuv ? 1.32 : 1.15;
  const wxOff = isSuv ? 0.9 : 0.86;
  const wy = isSuv ? 0.36 : 0.32;
  for (const [wx, wz] of [
    [-wxOff, wzOff],
    [wxOff, wzOff],
    [-wxOff, -wzOff],
    [wxOff, -wzOff],
  ]) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    const r = new THREE.Mesh(rimGeo, rimMat);
    r.position.set(wx, wy, wz);
    car.add(w, r);
  }
  const tz = isSuv ? -2.11 : -1.86;
  for (const tx of [-0.62, 0.62]) {
    const tl = new THREE.Mesh(tailGeo, tailMat);
    tl.position.set(tx, isSuv ? 0.92 : 0.78, tz);
    car.add(tl);
  }
  return car;
}

/** Builds a white composite hatchback car (matching the parked Swift near Staff Vehicle sign) */
function buildWhiteHatchback(geos: THREE.BufferGeometry[], mats: THREE.Material[]): THREE.Group {
  return buildCar(0xf8fafc, false, geos, mats);
}

/**
 * Extends Route 1 past the AIT security barriers to Junction 1, then turns RIGHT
 * along the shaded Polytechnic Avenue past AIBM, crosswalk, Staff Vehicle sign,
 * white parked car, academic wing, and covered shed right up to the checkered
 * portico of Adichunchanagiri Polytechnic.
 */
export function buildPolytechnicExtension(
  maxAniso: number,
  rand: () => number,
  asphaltTex: THREE.CanvasTexture,
  dappleTex: THREE.CanvasTexture,
): PolytechnicExtensionResult {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const swayList: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }> = [];

  const registerSway = (obj: THREE.Object3D, amp = 0.022) => {
    const target = obj.children.find((c) => c.userData['isCanopy']) ?? obj;
    swayList.push({ obj: target, baseRotZ: target.rotation.z, phase: rand() * Math.PI * 2, amp });
  };

  // ---------- PROCEDURAL SIGN & FLOOR TEXTURES ----------
  const aibmTex = makeCanvasTex(
    512,
    180,
    (ctx, w, h) => {
      ctx.fillStyle = '#0f4c9c';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('ADICHUNCHANAGIRI INSTITUTE OF', w / 2, h * 0.36);
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('BUSINESS MANAGEMENT', w / 2, h * 0.68);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const dirBoardTex = makeCanvasTex(
    320,
    384,
    (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#0f4c9c';
      ctx.fillRect(16, 16, w - 32, 48);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CAMPUS GUIDE', w / 2, 48);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'left';
      const lines = [
        '→ Polytechnic Block',
        '→ AIBM Block',
        '→ Staff 4W Parking',
        '↑ Administrative Block',
        '↑ Central Library',
        '← Boys Hostels',
      ];
      lines.forEach((l, i) => ctx.fillText(l, 28, 108 + i * 42));
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const staffSignTex = makeCanvasTex(
    384,
    272,
    (ctx, w, h) => {
      ctx.fillStyle = '#0b5cab';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('STAFF VEHICLE', w / 2, 86);
      ctx.fillText('ONLY ALLOWED', w / 2, 148);
      // Red left-turn arrow matching real sign at 00:56
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(86, 206);
      ctx.lineTo(148, 174);
      ctx.lineTo(148, 194);
      ctx.lineTo(298, 194);
      ctx.lineTo(298, 218);
      ctx.lineTo(148, 218);
      ctx.lineTo(148, 238);
      ctx.closePath();
      ctx.fill();
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const polySignTex = makeCanvasTex(
    1024,
    240,
    (ctx, w, h) => {
      ctx.fillStyle = '#0758a6';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 52px sans-serif';
      ctx.fillText('ಆದಿಚುಂಚನಗಿರಿ ಪಾಲಿಟೆಕ್ನಿಕ್', w / 2, 82);
      ctx.font = 'bold 56px sans-serif';
      ctx.fillText('ADICHUNCHANAGIRI POLYTECHNIC', w / 2, 168);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const checkerTex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const cells = 8;
      const cs = w / cells;
      for (let r = 0; r < cells; r++) {
        for (let c = 0; c < cells; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#e7e5e0' : '#4b3b36';
          ctx.fillRect(c * cs, r * cs, cs, cs);
        }
      }
    },
    maxAniso,
    3,
    2,
    texs,
  );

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
    2,
    1,
    texs,
  );

  const rwCurbTex = makeCanvasTex(
    256,
    64,
    (ctx, w, h) => {
      for (let x = 0; x < w; x += 32) {
        ctx.fillStyle = (x / 32) % 2 === 0 ? '#dc2626' : '#f8fafc';
        ctx.fillRect(x, 0, 32, h);
      }
    },
    maxAniso,
    3,
    1,
    texs,
  );

  const roofTileTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#99332b';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#6f1f19';
      ctx.lineWidth = 4;
      for (let y = 0; y < h; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      for (let x = 0; x < w; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    },
    maxAniso,
    4,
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
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xcbd0d3, roughness: 0.88 });
  const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.72 });
  const rwCurbMat = new THREE.MeshStandardMaterial({ map: rwCurbTex, roughness: 0.76 });
  const studMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
  const canopyMats = [
    new THREE.MeshStandardMaterial({ color: 0x3f6e29, roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ color: 0x4f7f31, roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: 0x2f5a21, roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: 0x5e8a38, roughness: 0.82 }),
  ];
  mats.push(roadMat, dappleMat, lineMat, curbMat, hazardMat, rwCurbMat, studMat, trunkMat, ...canopyMats);

  // ---------- 1. EXTENDED GROUND PLANE ----------
  const extGroundGeo = new THREE.PlaneGeometry(265, 200);
  const extGroundMat = new THREE.MeshStandardMaterial({ color: 0xbfa981, roughness: 0.96 });
  const extGround = new THREE.Mesh(extGroundGeo, extGroundMat);
  extGround.rotation.x = -Math.PI / 2;
  extGround.position.set(112, -0.055, -124);
  extGround.receiveShadow = true;
  group.add(extGround);
  geos.push(extGroundGeo);
  mats.push(extGroundMat);

  // ---------- 2. EXTENDED MAIN AVENUE (Z = -82 -> -116) & JUNCTION 1 FORK ----------
  const nRoadGeo = new THREE.PlaneGeometry(9.6, 36);
  const nRoad = new THREE.Mesh(nRoadGeo, roadMat);
  nRoad.rotation.x = -Math.PI / 2;
  nRoad.position.set(0, 0.0, -99);
  nRoad.receiveShadow = true;
  group.add(nRoad);

  const nDapGeo = new THREE.PlaneGeometry(9.8, 36);
  const nDap = new THREE.Mesh(nDapGeo, dappleMat);
  nDap.rotation.x = -Math.PI / 2;
  nDap.position.set(0, 0.012, -99);
  group.add(nDap);

  const jctApronGeo = new THREE.PlaneGeometry(24, 15.5);
  const jctApron = new THREE.Mesh(jctApronGeo, roadMat);
  jctApron.rotation.x = -Math.PI / 2;
  jctApron.position.set(4.5, 0.002, -108);
  jctApron.receiveShadow = true;
  group.add(jctApron);

  // Yellow-and-black striped right corner curb entering Junction 1
  const ybCurbGeo = new THREE.BoxGeometry(1.4, 0.52, 4.2);
  const ybCurb = new THREE.Mesh(ybCurbGeo, hazardMat);
  ybCurb.position.set(5.5, 0.26, -101.2);
  ybCurb.castShadow = true;
  group.add(ybCurb);

  // Left curb extending along Route 1 north of Z = -82
  const nLeftCurbGeo = new THREE.BoxGeometry(2.2, 0.24, 34);
  const nLeftCurb = new THREE.Mesh(nLeftCurbGeo, curbMat);
  nLeftCurb.position.set(-5.9, 0.12, -99);
  nLeftCurb.receiveShadow = true;
  group.add(nLeftCurb);

  // Red-and-white striped corner curb at AIBM Junction 1
  const rwCornerGeo = new THREE.BoxGeometry(8.5, 0.36, 0.65);
  const rwCorner = new THREE.Mesh(rwCornerGeo, rwCurbMat);
  rwCorner.position.set(1.5, 0.18, -115.6);
  rwCorner.receiveShadow = true;
  group.add(rwCorner);

  // Overhead yellow-black raised boom barrier pole at existing AIT booth (Z = -67.5)
  const boomGeo = new THREE.BoxGeometry(0.11, 0.11, 7.6);
  const boomPole = new THREE.Mesh(boomGeo, hazardMat);
  boomPole.position.set(3.8, 3.65, -67.5);
  boomPole.rotation.z = 0.62;
  boomPole.rotation.y = Math.PI / 2;
  group.add(boomPole);

  // Green cylindrical dustbin + White directory board + Blue AIBM sign at Junction 1
  const greenBinGeo = new THREE.CylinderGeometry(0.32, 0.27, 0.86, 14);
  const greenBinMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.36 });
  const greenBin = new THREE.Mesh(greenBinGeo, greenBinMat);
  greenBin.position.set(1.0, 0.43, -113.8);
  greenBin.castShadow = true;
  group.add(greenBin);

  const dirSign = buildSign(dirBoardTex, 1.85, 2.25, 2.75, 0x334155, true, geos, mats);
  dirSign.position.set(2.9, 0, -114.2);
  dirSign.rotation.y = -0.35;
  group.add(dirSign);

  const aibmSign = buildSign(aibmTex, 4.4, 1.38, 3.15, 0x1e293b, true, geos, mats);
  aibmSign.position.set(8.2, 0, -114.8);
  aibmSign.rotation.y = -0.52;
  group.add(aibmSign);

  geos.push(nRoadGeo, nDapGeo, jctApronGeo, ybCurbGeo, nLeftCurbGeo, rwCornerGeo, boomGeo, greenBinGeo);
  mats.push(greenBinMat);

  // ---------- 3. POLYTECHNIC AVENUE (X = +10 -> +108, Z = -108) ----------
  const polyRoadLen = 100;
  const pRoadGeo = new THREE.PlaneGeometry(polyRoadLen, 9.0);
  const pRoad = new THREE.Mesh(pRoadGeo, roadMat);
  pRoad.rotation.x = -Math.PI / 2;
  pRoad.position.set(60, 0.0, -108);
  pRoad.receiveShadow = true;
  group.add(pRoad);

  const pDapGeo = new THREE.PlaneGeometry(polyRoadLen, 9.2);
  const pDap = new THREE.Mesh(pDapGeo, dappleMat);
  pDap.rotation.x = -Math.PI / 2;
  pDap.position.set(60, 0.012, -108);
  group.add(pDap);

  // White edge lines & dashed white markings approaching Polytechnic portico
  const pLineGeo = new THREE.PlaneGeometry(polyRoadLen, 0.16);
  const pLineN = new THREE.Mesh(pLineGeo, lineMat);
  pLineN.rotation.x = -Math.PI / 2;
  pLineN.position.set(60, 0.016, -112.1);
  const pLineS = new THREE.Mesh(pLineGeo, lineMat);
  pLineS.rotation.x = -Math.PI / 2;
  pLineS.position.set(60, 0.016, -103.9);
  group.add(pLineN, pLineS);

  const dashGeo = new THREE.PlaneGeometry(1.8, 0.18);
  for (let dx = 66; dx <= 98; dx += 3.6) {
    const dash = new THREE.Mesh(dashGeo, lineMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(dx, 0.018, -108.0);
    group.add(dash);
  }

  // White crosswalk rumble grid at X = +19 .. +24
  const cBarGeo = new THREE.PlaneGeometry(0.2, 8.2);
  const studGeo = new THREE.BoxGeometry(0.1, 0.045, 0.14);
  for (let i = 0; i < 4; i++) {
    const cx = 19.2 + i * 1.45;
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

  // Concrete curbs along Polytechnic Avenue (with Staff 4W Parking turn-in opening on north at X = 43.5..53.5)
  const pCurbN1Geo = new THREE.BoxGeometry(31.5, 0.22, 1.0);
  const pCurbN1 = new THREE.Mesh(pCurbN1Geo, curbMat);
  pCurbN1.position.set(27.75, 0.11, -113.0);
  pCurbN1.receiveShadow = true;
  group.add(pCurbN1);

  const pCurbN2Geo = new THREE.BoxGeometry(30.5, 0.22, 1.0);
  const pCurbN2 = new THREE.Mesh(pCurbN2Geo, curbMat);
  pCurbN2.position.set(68.75, 0.11, -113.0);
  pCurbN2.receiveShadow = true;
  group.add(pCurbN2);

  const pCurbS1Geo = new THREE.BoxGeometry(56, 0.22, 1.0);
  const pCurbS1 = new THREE.Mesh(pCurbS1Geo, curbMat);
  pCurbS1.position.set(40, 0.11, -103.0);
  pCurbS1.receiveShadow = true;
  group.add(pCurbS1);

  const pCurbS2Geo = new THREE.BoxGeometry(20, 0.22, 1.0);
  const pCurbS2 = new THREE.Mesh(pCurbS2Geo, curbMat);
  pCurbS2.position.set(98, 0.11, -103.0);
  pCurbS2.receiveShadow = true;
  group.add(pCurbS2);

  geos.push(pRoadGeo, pDapGeo, pLineGeo, dashGeo, cBarGeo, studGeo, pCurbN1Geo, pCurbN2Geo, pCurbS1Geo, pCurbS2Geo);

  // ---------- 4. STAFF VEHICLE SIGN, WHITE HATCHBACK & BLUE DUSTBIN ----------
  const staffSign = buildSign(staffSignTex, 1.65, 1.1, 2.6, 0x1e293b, false, geos, mats);
  staffSign.position.set(38.0, 0, -112.9);
  staffSign.rotation.y = -Math.PI / 2 + 0.15;
  group.add(staffSign);

  const whiteCar = buildWhiteHatchback(geos, mats);
  whiteCar.position.set(41.8, 0.0, -110.5);
  whiteCar.rotation.y = Math.PI / 2;
  group.add(whiteCar);

  const blueBinGeo = new THREE.CylinderGeometry(0.3, 0.26, 0.85, 14);
  const blueBinMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 });
  const blueBin = new THREE.Mesh(blueBinGeo, blueBinMat);
  blueBin.position.set(57.2, 0.56, -113.0);
  blueBin.castShadow = true;
  group.add(blueBin);
  geos.push(blueBinGeo);
  mats.push(blueBinMat);

  // ---------- 5. COVERED PARKING SHED & SANDY OPENING (RIGHT / SOUTH SIDE) ----------
  const dirtPadGeo = new THREE.PlaneGeometry(24, 18);
  const dirtPadMat = new THREE.MeshStandardMaterial({ color: 0xc2956e, roughness: 0.96 });
  const dirtPad = new THREE.Mesh(dirtPadGeo, dirtPadMat);
  dirtPad.rotation.x = -Math.PI / 2;
  dirtPad.position.set(78, 0.015, -94);
  dirtPad.receiveShadow = true;
  group.add(dirtPad);

  const shedRoofGeo = new THREE.BoxGeometry(16, 0.18, 6.2);
  const shedRoofMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.65 });
  const shedPostGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.8, 8);
  const shedRoof = new THREE.Mesh(shedRoofGeo, shedRoofMat);
  shedRoof.position.set(78, 2.9, -89.5);
  shedRoof.rotation.x = 0.08;
  shedRoof.castShadow = true;
  group.add(shedRoof);
  for (const px of [71, 78, 85]) {
    for (const pz of [-92, -87]) {
      const p = new THREE.Mesh(shedPostGeo, shedRoofMat);
      p.position.set(px, 1.4, pz);
      group.add(p);
    }
  }
  geos.push(dirtPadGeo, shedRoofGeo, shedPostGeo);
  mats.push(dirtPadMat, shedRoofMat);

  // ---------- 6. PINK/PEACH POLYTECHNIC ACADEMIC WING (LEFT / NORTH SIDE) ----------
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd99e8e, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x9b2c2c, roughness: 0.68 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.22, metalness: 0.55 });
  mats.push(wallMat, trimMat, winMat);

  const wingGeo = new THREE.BoxGeometry(52, 11.5, 11);
  const wingParapetGeo = new THREE.BoxGeometry(52.8, 0.85, 11.6);
  const wingWinGeo = new THREE.BoxGeometry(46, 1.15, 0.25);
  const wing = new THREE.Mesh(wingGeo, wallMat);
  wing.position.set(82, 5.75, -124.2);
  wing.castShadow = true;
  wing.receiveShadow = true;
  const wingRoof = new THREE.Mesh(wingParapetGeo, trimMat);
  wingRoof.position.set(82, 11.7, -124.2);
  group.add(wing, wingRoof);
  for (let f = 0; f < 3; f++) {
    const ws = new THREE.Mesh(wingWinGeo, winMat);
    ws.position.set(82, 3.2 + f * 3.1, -118.6);
    group.add(ws);
  }
  geos.push(wingGeo, wingParapetGeo, wingWinGeo);

  // ---------- 7. HERO LANDMARK: ADICHUNCHANAGIRI POLYTECHNIC PORTICO ----------
  const porchFloorGeo = new THREE.BoxGeometry(12.4, 0.16, 7.6);
  const porchFloorMat = new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.58 });
  const porchFloor = new THREE.Mesh(porchFloorGeo, porchFloorMat);
  porchFloor.position.set(93.5, 0.08, -115.6);
  porchFloor.receiveShadow = true;
  group.add(porchFloor);

  const pillarGeo = new THREE.BoxGeometry(0.56, 3.9, 0.56);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55 });
  for (const px of [88.3, 98.7]) {
    for (const pz of [-112.6, -118.2]) {
      const col = new THREE.Mesh(pillarGeo, pillarMat);
      col.position.set(px, 2.03, pz);
      col.castShadow = true;
      group.add(col);
    }
  }

  // Fascia beam & sloped red-tile gable roof
  const fasciaGeo = new THREE.BoxGeometry(12.8, 1.35, 0.4);
  const fasciaMat = new THREE.MeshStandardMaterial({ color: 0x881337, roughness: 0.58 });
  const fascia = new THREE.Mesh(fasciaGeo, fasciaMat);
  fascia.position.set(93.5, 4.35, -112.5);
  fascia.castShadow = true;
  group.add(fascia);

  const gableRoofMat = new THREE.MeshStandardMaterial({ map: roofTileTex, roughness: 0.72 });
  const roofSlopeGeo = new THREE.BoxGeometry(7.2, 0.24, 7.8);
  const roofL = new THREE.Mesh(roofSlopeGeo, gableRoofMat);
  roofL.position.set(90.5, 5.75, -115.6);
  roofL.rotation.z = 0.28;
  const roofR = new THREE.Mesh(roofSlopeGeo, gableRoofMat);
  roofR.position.set(96.5, 5.75, -115.6);
  roofR.rotation.z = -0.28;
  group.add(roofL, roofR);

  // Iconic blue & white bilingual Polytechnic Signboard
  const polySignGeo = new THREE.PlaneGeometry(11.8, 1.85);
  const polySignMat = new THREE.MeshStandardMaterial({ map: polySignTex, roughness: 0.4 });
  const polyBoard = new THREE.Mesh(polySignGeo, polySignMat);
  polyBoard.position.set(93.5, 4.45, -112.26);
  group.add(polyBoard);

  // Double dark glass lobby doors + steps at back of portico
  const doorFrameGeo = new THREE.BoxGeometry(4.2, 2.8, 0.3);
  const doorFrame = new THREE.Mesh(doorFrameGeo, winMat);
  doorFrame.position.set(93.5, 1.68, -118.6);
  const stepGeo = new THREE.BoxGeometry(5.6, 0.26, 1.2);
  const stepMesh = new THREE.Mesh(stepGeo, curbMat);
  stepMesh.position.set(93.5, 0.22, -118.0);
  group.add(doorFrame, stepMesh);

  geos.push(porchFloorGeo, pillarGeo, fasciaGeo, roofSlopeGeo, polySignGeo, doorFrameGeo, stepGeo);
  mats.push(porchFloorMat, pillarMat, fasciaMat, gableRoofMat, polySignMat);

  // ---------- 8. AIBM BLOCK EXTENSION STRAIGHT PAST POLYTECHNIC (X = +108 -> +168) ----------
  const aibmBoardTex = makeCanvasTex(
    420,
    460,
    (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#0f4c9c';
      ctx.fillRect(22, 22, w - 44, 62);
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('AIBM', w / 2, 62);
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('ADICHUNCHANAGIRI', w / 2, 150);
      ctx.fillText('INSTITUTE OF', w / 2, 190);
      ctx.fillText('BUSINESS', w / 2, 230);
      ctx.fillText('MANAGEMENT', w / 2, 270);
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(36, 320, w - 72, 74);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText('B.COM | BBA | BCA', w / 2, 368);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const aibmRoadLen = 62;
  const aRoadGeo = new THREE.PlaneGeometry(aibmRoadLen, 9.0);
  const aRoad = new THREE.Mesh(aRoadGeo, roadMat);
  aRoad.rotation.x = -Math.PI / 2;
  aRoad.position.set(139, 0.0, -108);
  aRoad.receiveShadow = true;
  group.add(aRoad);

  const aDapGeo = new THREE.PlaneGeometry(aibmRoadLen, 9.2);
  const aDap = new THREE.Mesh(aDapGeo, dappleMat);
  aDap.rotation.x = -Math.PI / 2;
  aDap.position.set(139, 0.012, -108);
  group.add(aDap);

  const aLineGeo = new THREE.PlaneGeometry(aibmRoadLen, 0.16);
  const aLineN = new THREE.Mesh(aLineGeo, lineMat);
  aLineN.rotation.x = -Math.PI / 2;
  aLineN.position.set(139, 0.016, -112.1);
  const aLineS = new THREE.Mesh(aLineGeo, lineMat);
  aLineS.rotation.x = -Math.PI / 2;
  aLineS.position.set(139, 0.016, -103.9);
  group.add(aLineN, aLineS);

  // Yellow road studs along AIBM approach line
  for (let sx = 114; sx <= 156; sx += 8) {
    const st = new THREE.Mesh(studGeo, studMat);
    st.position.set(sx, 0.03, -112.1);
    group.add(st);
  }

  // Second long covered parking shed opposite Polytechnic -> AIBM gap
  const shed2RoofGeo = new THREE.BoxGeometry(20, 0.18, 5.8);
  const shed2Roof = new THREE.Mesh(shed2RoofGeo, shedRoofMat);
  shed2Roof.position.set(116, 2.9, -95.2);
  shed2Roof.rotation.x = 0.08;
  shed2Roof.castShadow = true;
  group.add(shed2Roof);
  for (const px of [108, 116, 124]) {
    for (const pz of [-97.8, -92.6]) {
      const p = new THREE.Mesh(shedPostGeo, shedRoofMat);
      p.position.set(px, 1.4, pz);
      group.add(p);
    }
  }

  // Freestanding white AIBM Signboard (B.COM | BBA | BCA) on concrete plinth
  const plinthGeo = new THREE.BoxGeometry(2.8, 0.55, 0.72);
  const plinth = new THREE.Mesh(plinthGeo, curbMat);
  plinth.position.set(133.5, 0.275, -113.8);
  plinth.castShadow = true;
  group.add(plinth);
  const aibmFrontSign = buildSign(aibmBoardTex, 2.3, 2.5, 3.0, 0x1e293b, true, geos, mats);
  aibmFrontSign.position.set(133.5, 0.5, -113.8);
  aibmFrontSign.rotation.y = -Math.PI / 2 + 0.16;
  group.add(aibmFrontSign);

  // Ornamental green hedge + crimson croton bushes in front of AIBM Block
  const hedgeGreenMat = new THREE.MeshStandardMaterial({ color: 0x3f6e29, roughness: 0.9 });
  const crotonRedMat = new THREE.MeshStandardMaterial({ color: 0x8b1e24, roughness: 0.86 });
  const hedgeGeo = new THREE.BoxGeometry(10.5, 1.15, 1.4);
  const bushGeo = new THREE.IcosahedronGeometry(1.15, 1);
  const hedge = new THREE.Mesh(hedgeGeo, hedgeGreenMat);
  hedge.position.set(127.5, 0.58, -115.6);
  const croton1 = new THREE.Mesh(bushGeo, crotonRedMat);
  croton1.position.set(132.2, 1.2, -115.5);
  croton1.scale.set(1.1, 1.25, 0.95);
  const croton2 = new THREE.Mesh(bushGeo, crotonRedMat);
  croton2.position.set(134.8, 1.1, -116.2);
  croton2.scale.set(0.95, 1.15, 0.85);
  group.add(hedge, croton1, croton2);

  // HERO: AIBM Block Building (peach/pink + cream upper floor + vertical crimson windows + blue fascia portico)
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf5efe6, roughness: 0.78 });
  const aibmPeachMat = new THREE.MeshStandardMaterial({ color: 0xe6a89c, roughness: 0.76 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.7 });
  const aibmBodyGeo = new THREE.BoxGeometry(30, 10.6, 12);
  const aibmTopGeo = new THREE.BoxGeometry(30.4, 3.8, 12.2);
  const aibmBandGeo = new THREE.BoxGeometry(30.6, 0.45, 12.4);
  const aibmCanopyGeo = new THREE.BoxGeometry(11.6, 0.42, 6.2);
  const aibmFasciaGeo = new THREE.PlaneGeometry(11.2, 1.35);
  const aibmStepGeo = new THREE.BoxGeometry(6.8, 0.3, 1.8);
  const aibmDoorGeo = new THREE.BoxGeometry(4.6, 2.9, 0.3);
  const railGeo = new THREE.BoxGeometry(0.1, 0.95, 3.6);
  const accentWinGeo = new THREE.BoxGeometry(0.85, 2.3, 0.28);

  const aibmLower = new THREE.Mesh(aibmBodyGeo, aibmPeachMat);
  aibmLower.position.set(142, 5.3, -125.0);
  aibmLower.castShadow = true;
  aibmLower.receiveShadow = true;
  const aibmUpper = new THREE.Mesh(aibmTopGeo, creamMat);
  aibmUpper.position.set(142, 9.2, -124.8);
  const aibmBand = new THREE.Mesh(aibmBandGeo, trimMat);
  aibmBand.position.set(142, 11.2, -124.8);
  group.add(aibmLower, aibmUpper, aibmBand);

  for (let wx = 129; wx <= 155; wx += 4.3) {
    const wStrip = new THREE.Mesh(accentWinGeo, winMat);
    wStrip.position.set(wx, 8.8, -118.6);
    const wLow = new THREE.Mesh(accentWinGeo, winMat);
    wLow.position.set(wx, 4.9, -118.9);
    group.add(wStrip, wLow);
  }

  // AIBM entrance portico with royal-blue fascia sign, concrete steps & dark glass doors
  const aibmCanopy = new THREE.Mesh(aibmCanopyGeo, aibmPeachMat);
  aibmCanopy.position.set(142.5, 4.2, -116.4);
  aibmCanopy.castShadow = true;
  const aibmFascia = new THREE.Mesh(aibmFasciaGeo, new THREE.MeshStandardMaterial({ map: aibmTex, roughness: 0.42 }));
  aibmFascia.position.set(142.5, 4.25, -113.28);
  mats.push(aibmFascia.material as THREE.Material);
  const aibmSteps = new THREE.Mesh(aibmStepGeo, curbMat);
  aibmSteps.position.set(142.5, 0.15, -117.6);
  const aibmDoors = new THREE.Mesh(aibmDoorGeo, winMat);
  aibmDoors.position.set(142.5, 1.7, -118.9);
  for (const rx of [139.2, 145.8]) {
    const rl = new THREE.Mesh(railGeo, railMat);
    rl.position.set(rx, 0.55, -116.2);
    group.add(rl);
  }
  const aibmPillarL = new THREE.Mesh(pillarGeo, aibmPeachMat);
  aibmPillarL.position.set(137.4, 2.1, -113.8);
  const aibmPillarR = new THREE.Mesh(pillarGeo, aibmPeachMat);
  aibmPillarR.position.set(147.6, 2.1, -113.8);
  group.add(aibmCanopy, aibmFascia, aibmSteps, aibmDoors, aibmPillarL, aibmPillarR);

  geos.push(
    aRoadGeo, aDapGeo, aLineGeo, shed2RoofGeo, plinthGeo, hedgeGeo, bushGeo,
    aibmBodyGeo, aibmTopGeo, aibmBandGeo, aibmCanopyGeo, aibmFasciaGeo,
    aibmStepGeo, aibmDoorGeo, railGeo, accentWinGeo,
  );
  mats.push(hedgeGreenMat, crotonRedMat, creamMat, aibmPeachMat, railMat);

  // ---------- 8B. STAFF 4-WHEELER PARKING BAY (TURN LEFT AT STAFF SIGN, X = 34..58, Z = -113..-158) ----------
  const staffPaverTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#8b8a87';
      ctx.fillRect(0, 0, w, h);
      const rows = 8;
      const cols = 4;
      const rh = h / rows;
      const cw = w / cols;
      for (let r = 0; r < rows; r++) {
        const off = r % 2 === 0 ? 0 : cw / 2;
        for (let c = -1; c <= cols; c++) {
          ctx.fillStyle = (r + c) % 3 === 0 ? '#9c9288' : (r + c) % 2 === 0 ? '#84827f' : '#969490';
          ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
        }
      }
    },
    maxAniso,
    8,
    14,
    texs,
  );
  const staffPaverMat = new THREE.MeshStandardMaterial({ map: staffPaverTex, roughness: 0.9 });
  const staffLotGeo = new THREE.PlaneGeometry(24, 46);
  const staffLot = new THREE.Mesh(staffLotGeo, staffPaverMat);
  staffLot.rotation.x = -Math.PI / 2;
  staffLot.position.set(46, 0.012, -136);
  staffLot.receiveShadow = true;
  group.add(staffLot);

  const staffDapGeo = new THREE.PlaneGeometry(24, 46);
  const staffDap = new THREE.Mesh(staffDapGeo, dappleMat);
  staffDap.rotation.x = -Math.PI / 2;
  staffDap.position.set(46, 0.02, -136);
  group.add(staffDap);

  // Long covered metal-roofed parking shed along LEFT edge of Staff Parking (X = 36.6, Z = -119..-151)
  const stShedGeo = new THREE.BoxGeometry(6.0, 0.2, 34);
  const stShedMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.55 });
  const stShedRoof = new THREE.Mesh(stShedGeo, stShedMat);
  stShedRoof.position.set(36.8, 3.05, -135.5);
  stShedRoof.rotation.z = -0.09;
  stShedRoof.castShadow = true;
  stShedRoof.receiveShadow = true;
  group.add(stShedRoof);
  for (const px of [34.4, 39.2]) {
    for (let pz = -120; pz >= -151; pz -= 6.2) {
      const sp = new THREE.Mesh(shedPostGeo, shedRoofMat);
      sp.position.set(px, 1.5, pz);
      sp.castShadow = true;
      group.add(sp);
    }
  }

  // Row of parked staff cars under the left covered shed (facing east into the bay)
  const leftCars: Array<[number, number, boolean]> = [
    [-123.5, 0xe2e8f0, false],
    [-127.6, 0xf8fafc, false],
    [-132.0, 0x334155, false],
    [-136.4, 0xcbd5e1, false],
    [-141.0, 0xf1f5f9, true],
    [-145.6, 0x64748b, false],
  ];
  for (const [cz, col, suv] of leftCars) {
    const c = buildCar(col, suv, geos, mats);
    c.position.set(36.6, 0.01, cz);
    c.rotation.y = Math.PI / 2;
    group.add(c);
  }

  // Two-wheelers parked along the front of the covered shed (matching 01:00)
  const bikeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.45 });
  const bikeSeatGeo = new THREE.BoxGeometry(0.42, 0.82, 1.65);
  for (let bz = -119.5; bz >= -121.6; bz -= 1.05) {
    const bk = new THREE.Mesh(bikeSeatGeo, bikeMat);
    bk.position.set(39.4, 0.55, bz);
    bk.rotation.y = Math.PI / 2 - 0.15;
    bk.castShadow = true;
    group.add(bk);
  }

  // Right-side parked cars (including hero maroon Renault Duster SUV from 01:05!)
  const rightCars: Array<[number, number, boolean]> = [
    [-124.2, 0x94a3b8, false],
    [-129.8, 0x9f1239, true],  // Hero maroon/red SUV on right!
    [-136.8, 0xf8fafc, false], // White hatchback parked ahead on right
  ];
  for (const [cz, col, suv] of rightCars) {
    const c = buildCar(col, suv, geos, mats);
    c.position.set(50.2, 0.01, cz);
    c.rotation.y = Math.PI;
    group.add(c);
  }

  // Curved peach/cream academic wing flanking the RIGHT edge of Staff 4W Parking (X = 62, Z = -138)
  const stWingGeo = new THREE.BoxGeometry(11.5, 11.2, 28);
  const stWing = new THREE.Mesh(stWingGeo, aibmPeachMat);
  stWing.position.set(62.2, 5.6, -138);
  stWing.castShadow = true;
  stWing.receiveShadow = true;
  group.add(stWing);
  const stWinStripGeo = new THREE.BoxGeometry(0.28, 1.25, 22);
  for (let f = 0; f < 3; f++) {
    const sw = new THREE.Mesh(stWinStripGeo, winMat);
    sw.position.set(56.35, 2.8 + f * 3.2, -138);
    group.add(sw);
  }

  // Bright blue retaining wall & railing closing the far north end (01:08)
  const blueWallMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.55 });
  const blueWallGeo = new THREE.BoxGeometry(20, 1.45, 0.6);
  const blueWall = new THREE.Mesh(blueWallGeo, blueWallMat);
  blueWall.position.set(45.5, 0.72, -158.0);
  blueWall.castShadow = true;
  group.add(blueWall);

  geos.push(staffLotGeo, staffDapGeo, stShedGeo, bikeSeatGeo, stWingGeo, stWinStripGeo, blueWallGeo);
  mats.push(staffPaverMat, stShedMat, bikeMat, blueWallMat);

  // ---------- 9. SHADE TREES ALONG EXTENDED ROAD, POLYTECHNIC, AIBM & STAFF PARKING ----------
  const treeCoords: Array<[number, number, number]> = [
    // North of AIT barriers to Junction 1
    [-7.6, -86, 1.2],
    [-7.6, -98, 1.25],
    [8.2, -88, 1.18],
    [8.4, -96, 1.14],
    [-8.5, -116, 1.28],
    [1.5, -120, 1.3],
    // Polytechnic Avenue north (-Z) trees
    [15, -116.5, 1.22],
    [26, -115.8, 1.18],
    [34.5, -115.5, 1.25],
    [55.5, -116.2, 1.2],
    [62, -115.5, 1.15],
    [75, -115.8, 1.12],
    [106, -115.0, 1.26],
    [118, -115.8, 1.18],
    [152, -114.6, 1.2],
    // Trees framing Staff 4-Wheeler Parking
    [31.5, -126, 1.3],
    [31.5, -142, 1.32],
    [35.5, -162, 1.36],
    [47.5, -164, 1.38],
    [57.5, -161, 1.3],
    // Polytechnic & AIBM Avenue south (+Z) trees
    [16, -99.5, 1.2],
    [28, -99.2, 1.22],
    [40, -99.5, 1.18],
    [52, -99.2, 1.24],
    [63, -99.5, 1.15],
    [94, -99.0, 1.22],
    [106, -100.5, 1.28],
    [122, -100.2, 1.22],
    [136, -99.6, 1.25],
    [152, -100.0, 1.22],
    // Far horizon trees closing eastern edge cleanly
    [172, -108, 1.4],
    [174, -120, 1.36],
    [174, -96, 1.34],
    [42, -84, 1.35],
    [58, -82, 1.3],
  ];
  for (const [tx, tz, ts] of treeCoords) {
    const t = buildShadeTree(ts, rand, trunkMat, canopyMats, geos);
    t.position.set(tx, 0, tz);
    registerSway(t, 0.02);
    group.add(t);
  }

  // ---------- 10. CONNECTED ROUTE CURVES ----------
  const junction1Pts = [
    new THREE.Vector3(-1.8, 0.14, 0.5),
    new THREE.Vector3(-1.8, 0.14, -14),
    new THREE.Vector3(-1.6, 0.14, -30),
    new THREE.Vector3(-1.2, 0.14, -48),
    new THREE.Vector3(0.0, 0.14, -67.5),  // Straight between red AIT barriers
    new THREE.Vector3(0.0, 0.14, -84),
    new THREE.Vector3(0.4, 0.14, -100.5),
    new THREE.Vector3(2.8, 0.14, -106.5), // Turning right at Junction 1
    new THREE.Vector3(9.5, 0.14, -108.0),
  ];
  const polytechnicPts = [
    new THREE.Vector3(9.5, 0.14, -108.0),
    new THREE.Vector3(22.0, 0.14, -108.0), // Crosswalk rumble strip
    new THREE.Vector3(41.5, 0.14, -107.4), // Past Staff Vehicle sign & white car
    new THREE.Vector3(60.0, 0.14, -107.6), // Past blue dustbin & building wing
    new THREE.Vector3(78.5, 0.14, -107.6), // Opposite covered parking shed
    new THREE.Vector3(91.0, 0.14, -108.2), // Turn left toward portico
    new THREE.Vector3(93.5, 0.18, -112.2), // Crossing checkered threshold
    new THREE.Vector3(93.5, 0.24, -116.4), // Inside Adichunchanagiri Polytechnic portico!
  ];
  const aibmPts = [
    new THREE.Vector3(9.5, 0.14, -108.0),
    new THREE.Vector3(22.0, 0.14, -108.0), // Crosswalk rumble strip
    new THREE.Vector3(41.5, 0.14, -107.4), // Past Staff Vehicle sign & parked cars
    new THREE.Vector3(62.0, 0.14, -107.6), // Past blue dustbin & wing
    new THREE.Vector3(93.5, 0.14, -107.8), // Straight past Polytechnic portico on left
    new THREE.Vector3(118.0, 0.14, -108.0), // Past covered parking shed
    new THREE.Vector3(133.5, 0.14, -108.4), // Past freestanding AIBM B.Com/BBA/BCA sign
    new THREE.Vector3(141.5, 0.18, -112.0), // Turning left into AIBM portico
    new THREE.Vector3(142.5, 0.24, -116.0), // AIBM Block entrance lobby!
  ];
  const staffParkingPts = [
    new THREE.Vector3(9.5, 0.14, -108.0),
    new THREE.Vector3(22.0, 0.14, -108.0),  // Crosswalk rumble strip
    new THREE.Vector3(38.0, 0.14, -108.2),  // Approaching Staff Vehicle Only Allowed sign
    new THREE.Vector3(44.2, 0.14, -110.2),  // Starting left turn past white Swift hatchback
    new THREE.Vector3(45.8, 0.14, -116.8),  // Entering wavy paver blocks
    new THREE.Vector3(45.8, 0.14, -126.5),  // Between covered shed (left) & maroon SUV (right)
    new THREE.Vector3(45.6, 0.14, -138.0),  // Walking toward blue back wall & peach wing
    new THREE.Vector3(45.4, 0.14, -146.5),  // Staff 4-Wheeler Parking bay center
  ];

  const junction1Curve = new THREE.CatmullRomCurve3(junction1Pts, false, 'centripetal', 0.35);
  const polytechnicCurve = new THREE.CatmullRomCurve3(polytechnicPts, false, 'centripetal', 0.35);
  const entranceToPolytechnicCurve = new THREE.CatmullRomCurve3(
    [...junction1Pts, ...polytechnicPts.slice(1)],
    false,
    'centripetal',
    0.35,
  );
  const aibmCurve = new THREE.CatmullRomCurve3(aibmPts, false, 'centripetal', 0.35);
  const entranceToAibmCurve = new THREE.CatmullRomCurve3(
    [...junction1Pts, ...aibmPts.slice(1)],
    false,
    'centripetal',
    0.35,
  );
  const staffParkingCurve = new THREE.CatmullRomCurve3(staffParkingPts, false, 'centripetal', 0.35);
  const entranceToStaffParkingCurve = new THREE.CatmullRomCurve3(
    [...junction1Pts, ...staffParkingPts.slice(1)],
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
    junction1Curve,
    polytechnicCurve,
    entranceToPolytechnicCurve,
    aibmCurve,
    entranceToAibmCurve,
    staffParkingCurve,
    entranceToStaffParkingCurve,
    swayingCanopies: swayList,
    dispose,
  };
}
