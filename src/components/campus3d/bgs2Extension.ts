import * as THREE from 'three';

export interface Bgs2ExtensionResult {
  group: THREE.Group;
  bgs2Curve: THREE.CatmullRomCurve3;
  entranceToBgs2Curve: THREE.CatmullRomCurve3;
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

function buildSignboard(
  tex: THREE.CanvasTexture,
  boardW: number,
  boardH: number,
  postH: number,
  postColor: number,
  twinPosts: boolean,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
): THREE.Group {
  const grp = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: postColor, roughness: 0.55, metalness: 0.45 });
  const backMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });
  const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48, metalness: 0.05 });
  mats.push(postMat, backMat, faceMat);

  const postGeo = new THREE.CylinderGeometry(0.05, 0.06, postH, 8);
  const plateGeo = new THREE.BoxGeometry(boardW, boardH, 0.06);
  const faceGeo = new THREE.PlaneGeometry(boardW - 0.04, boardH - 0.04);
  geos.push(postGeo, plateGeo, faceGeo);

  if (twinPosts) {
    const off = boardW * 0.34;
    const p1 = new THREE.Mesh(postGeo, postMat);
    p1.position.set(-off, postH / 2, 0);
    p1.castShadow = true;
    const p2 = new THREE.Mesh(postGeo, postMat);
    p2.position.set(off, postH / 2, 0);
    p2.castShadow = true;
    grp.add(p1, p2);
  } else {
    const p = new THREE.Mesh(postGeo, postMat);
    p.position.set(0, postH / 2, 0);
    p.castShadow = true;
    grp.add(p);
  }

  const plate = new THREE.Mesh(plateGeo, backMat);
  plate.position.set(0, postH - boardH * 0.25, 0);
  plate.castShadow = true;
  const front = new THREE.Mesh(faceGeo, faceMat);
  front.position.set(0, postH - boardH * 0.25, 0.032);
  const back = new THREE.Mesh(faceGeo, faceMat);
  back.position.set(0, postH - boardH * 0.25, -0.032);
  back.rotation.y = Math.PI;
  grp.add(plate, front, back);
  return grp;
}

/**
 * Extends Route 1 further WEST beyond D-Block (X = -88..-190, Z = -108) past the
 * white campus directory board, interlocking paver steps, crimson croton hedges, and
 * salmon-peach BGS BLOCK - II building, continuing out past the blue-base bench to
 * the C-Block (AI&ML / Civil Engineering), Youth Red Cross / Anikatan Cultural Forum
 * signboards, and the iconic blue-glass Administrative Block with dual red staircases.
 */
export function buildBgs2Extension(
  maxAniso: number,
  rand: () => number,
  asphaltTex: THREE.CanvasTexture,
  dappleTex: THREE.CanvasTexture,
): Bgs2ExtensionResult {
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

  const orangeStripeTex = makeCanvasTex(
    256,
    64,
    (ctx, w, h) => {
      for (let x = 0; x < w; x += 32) {
        ctx.fillStyle = (x / 32) % 2 === 0 ? '#c2410c' : '#fed7aa';
        ctx.fillRect(x, 0, 32, h);
      }
    },
    maxAniso,
    4,
    1,
    texs,
  );

  const hexPaverTex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#736f6a';
      ctx.fillRect(0, 0, w, h);
      const r = 28;
      const dx = r * 1.65;
      const dy = r * 1.48;
      for (let row = -1; row <= h / dy + 1; row++) {
        for (let col = -1; col <= w / dx + 1; col++) {
          const cx = col * dx + (row % 2 === 0 ? 0 : dx / 2);
          const cy = row * dy;
          const warm = (row + col) % 5 === 0;
          ctx.fillStyle = warm ? '#a57c70' : '#9c9a94';
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
            const px = cx + Math.cos(a) * (r - 2);
            const py = cy + Math.sin(a) * (r - 2);
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(40,38,35,0.45)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    },
    maxAniso,
    3,
    6,
    texs,
  );

  const dirBoardTex = makeCanvasTex(
    512,
    600,
    (ctx, w, h) => {
      ctx.fillStyle = '#eef2f6';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('• Dept. of MBA', 44, 96);
      ctx.fillText('• Dept. of MCA', 44, 146);
      ctx.fillText('• BGS Block - II', 44, 196);
      ctx.fillText('• Administrative Block', 44, 246);
      // Yellow notice poster matching frame 1:35
      ctx.fillStyle = '#facc15';
      ctx.fillRect(190, 290, 175, 190);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(225, 340, 130, 135);
      // Small black emblem sticker on left
      ctx.fillStyle = '#18181b';
      ctx.fillRect(46, 330, 118, 92);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('← BGS-II', 58, 382);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const bgs2SignTex = makeCanvasTex(
    512,
    96,
    (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 54px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BGS BLOCK - II', w / 2, h / 2);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const redCrossTex = makeCanvasTex(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('YOUTH RED CROSS', w / 2, 92);
      ctx.fillText('SOCIETY', w / 2, 134);
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('INDIAN RED CROSS SOCIETY', w / 2, 194);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const anikatanTex = makeCanvasTex(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText('ANIKATAN', w / 2, 102);
      ctx.font = 'bold 32px sans-serif';
      ctx.fillText('CULTURAL FORUM', w / 2, 158);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const nssTex = makeCanvasTex(
    420,
    220,
    (ctx, w, h) => {
      ctx.fillStyle = '#1e40af';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#dbeafe';
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 32px sans-serif';
      ctx.fillText('NATIONAL SERVICE', w / 2, 98);
      ctx.fillText('SCHEME (NSS)', w / 2, 146);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const civilSignTex = makeCanvasTex(
    512,
    110,
    (ctx, w, h) => {
      ctx.fillStyle = '#3b82b6';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('CIVIL ENGINEERING', w / 2, h / 2);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const aimlSignTex = makeCanvasTex(
    512,
    100,
    (ctx, w, h) => {
      ctx.fillStyle = '#1d4f91';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('DEPARTMENT OF', w / 2, 30);
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('ARTIFICIAL INTELLIGENCE & ML', w / 2, 68);
    },
    maxAniso,
    1,
    1,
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
  const orangeWallMat = new THREE.MeshStandardMaterial({ map: orangeStripeTex, roughness: 0.78 });
  const hexPaverMat = new THREE.MeshStandardMaterial({ map: hexPaverTex, roughness: 0.88 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xbcbab3, roughness: 0.9 });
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
  const crotonMat = new THREE.MeshStandardMaterial({ color: 0x8b3a3a, roughness: 0.88 });
  const lawnMat = new THREE.MeshStandardMaterial({ color: 0x7a8d4f, roughness: 0.96 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.6 });
  const benchBlueMat = new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.65 });
  const graniteMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.3 });

  mats.push(
    roadMat, dappleMat, lineMat, hazardMat, orangeWallMat, hexPaverMat, concreteMat, studMat,
    trunkMat, bandWhiteMat, bandRedMat, ...canopyMats, crotonMat, lawnMat, darkMetalMat,
    benchBlueMat, graniteMat,
  );

  // ---------- 1. EXTENDED FAR-WEST GROUND & LAWN ----------
  const groundGeo = new THREE.PlaneGeometry(142, 130);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0xb7a078, roughness: 0.96 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(-178, -0.06, -118);
  ground.receiveShadow = true;
  group.add(ground);
  geos.push(groundGeo);
  mats.push(groundMat);

  const bgsLawnGeo = new THREE.PlaneGeometry(42, 34);
  const bgsLawn = new THREE.Mesh(bgsLawnGeo, lawnMat);
  bgsLawn.rotation.x = -Math.PI / 2;
  bgsLawn.position.set(-145, -0.018, -132);
  bgsLawn.receiveShadow = true;
  group.add(bgsLawn);
  geos.push(bgsLawnGeo);

  // ---------- 2. CONTINUED WEST BOULEVARD (X = -88 .. -196, Z = -108) ----------
  const extLen = 108;
  const roadGeo = new THREE.PlaneGeometry(extLen, 9.6);
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(-142, 0.0, -108);
  road.receiveShadow = true;
  group.add(road);

  const dapGeo = new THREE.PlaneGeometry(extLen, 9.8);
  const dap = new THREE.Mesh(dapGeo, dappleMat);
  dap.rotation.x = -Math.PI / 2;
  dap.position.set(-142, 0.012, -108);
  group.add(dap);

  // White edge lines + dashed centerline with yellow cat's-eye studs
  const edgeGeo = new THREE.PlaneGeometry(extLen, 0.16);
  const edgeN = new THREE.Mesh(edgeGeo, lineMat);
  edgeN.rotation.x = -Math.PI / 2;
  edgeN.position.set(-142, 0.016, -112.4);
  const edgeS = new THREE.Mesh(edgeGeo, lineMat);
  edgeS.rotation.x = -Math.PI / 2;
  edgeS.position.set(-142, 0.016, -103.6);
  group.add(edgeN, edgeS);

  const dashGeo = new THREE.PlaneGeometry(2.6, 0.16);
  const studGeo = new THREE.BoxGeometry(0.12, 0.045, 0.12);
  for (let x = -94; x >= -190; x -= 6.5) {
    const dash = new THREE.Mesh(dashGeo, lineMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(x, 0.017, -108);
    group.add(dash);
    const stud = new THREE.Mesh(studGeo, studMat);
    stud.position.set(x + 1.4, 0.03, -108);
    group.add(stud);
  }

  // Yellow-black striped curbs flanking boulevard (right-side gap at X = -141.5 .. -149 for BGS-II)
  const curbSGeo = new THREE.BoxGeometry(84, 0.34, 0.72);
  const curbS = new THREE.Mesh(curbSGeo, hazardMat);
  curbS.position.set(-132, 0.17, -102.9);
  curbS.receiveShadow = true;

  const curbN1Geo = new THREE.BoxGeometry(53, 0.34, 0.72);
  const curbN1 = new THREE.Mesh(curbN1Geo, hazardMat);
  curbN1.position.set(-115, 0.17, -113.1);
  curbN1.receiveShadow = true;

  const curbN2Geo = new THREE.BoxGeometry(36, 0.34, 0.72);
  const curbN2 = new THREE.Mesh(curbN2Geo, hazardMat);
  curbN2.position.set(-167, 0.17, -113.1);
  curbN2.receiveShadow = true;
  group.add(curbS, curbN1, curbN2);

  // Wide Y-fork asphalt apron toward Administrative Block & C-Block
  const forkGeo = new THREE.PlaneGeometry(36, 26);
  const fork = new THREE.Mesh(forkGeo, roadMat);
  fork.rotation.x = -Math.PI / 2;
  fork.position.set(-188, -0.005, -108);
  fork.receiveShadow = true;
  group.add(fork);

  // Pink-base streetlamps on left curb (matching 1:05–1:12)
  const pinkBaseGeo = new THREE.BoxGeometry(0.55, 0.6, 0.55);
  const pinkBaseMat = new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.7 });
  const lampPoleGeo = new THREE.CylinderGeometry(0.06, 0.08, 6.4, 8);
  const poleMetalMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.45, metalness: 0.7 });
  mats.push(pinkBaseMat, poleMetalMat);
  for (const lx of [-114, -138, -164]) {
    const base = new THREE.Mesh(pinkBaseGeo, pinkBaseMat);
    base.position.set(lx, 0.45, -102.3);
    const pole = new THREE.Mesh(lampPoleGeo, poleMetalMat);
    pole.position.set(lx, 3.6, -102.3);
    pole.castShadow = true;
    group.add(base, pole);
  }

  geos.push(roadGeo, dapGeo, edgeGeo, dashGeo, studGeo, curbSGeo, curbN1Geo, curbN2Geo, forkGeo, pinkBaseGeo, lampPoleGeo);

  // ---------- 3. BGS BLOCK II ENTRANCE: DIRECTORY, STEPS, HEDGE WALKWAY & BENCH ----------
  // Interlocking sidewalk apron & directory board with yellow notice poster
  const apronGeo = new THREE.PlaneGeometry(16, 4.6);
  const apron = new THREE.Mesh(apronGeo, hexPaverMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(-145, 0.08, -115.6);
  apron.receiveShadow = true;
  group.add(apron);

  const orangeWallGeo = new THREE.BoxGeometry(5.5, 0.55, 0.45);
  const orangeWall = new THREE.Mesh(orangeWallGeo, orangeWallMat);
  orangeWall.position.set(-140.4, 0.28, -117.2);
  group.add(orangeWall);

  const dirBoard = buildSignboard(dirBoardTex, 2.2, 2.55, 3.1, 0x5c3424, true, geos, mats);
  dirBoard.position.set(-141.6, 0, -114.9);
  dirBoard.rotation.y = 0.08;
  group.add(dirBoard);

  // Concrete approach steps rising north (-Z) beside red-brown wing wall
  const stepGeo = new THREE.BoxGeometry(4.2, 0.16, 0.55);
  for (let i = 0; i < 4; i++) {
    const st = new THREE.Mesh(stepGeo, concreteMat);
    st.position.set(-145, 0.12 + i * 0.16, -117.6 - i * 0.5);
    st.receiveShadow = true;
    st.castShadow = true;
    group.add(st);
  }
  const wingWallGeo = new THREE.BoxGeometry(0.45, 1.35, 3.0);
  const wingWallMat = new THREE.MeshStandardMaterial({ color: 0x3f2e2b, roughness: 0.78 });
  const wingWall = new THREE.Mesh(wingWallGeo, wingWallMat);
  wingWall.position.set(-142.8, 0.68, -118.4);
  wingWall.castShadow = true;
  group.add(wingWall);
  mats.push(wingWallMat);

  // Interlocking hex-paver garden walkway leading straight to BGS BLOCK - II
  const walkGeo = new THREE.PlaneGeometry(4.8, 22);
  const walk = new THREE.Mesh(walkGeo, hexPaverMat);
  walk.rotation.x = -Math.PI / 2;
  walk.position.set(-145, 0.7, -130.5);
  walk.receiveShadow = true;
  group.add(walk);

  // Trimmed crimson-red croton hedges lining both sides of the BGS-II walkway
  const hedgeGeo = new THREE.BoxGeometry(0.95, 0.72, 16.5);
  const hedgeL = new THREE.Mesh(hedgeGeo, crotonMat);
  hedgeL.position.set(-148.0, 1.06, -129.0);
  hedgeL.castShadow = true;
  const hedgeR = new THREE.Mesh(hedgeGeo, crotonMat);
  hedgeR.position.set(-142.0, 1.06, -129.0);
  hedgeR.castShadow = true;
  group.add(hedgeL, hedgeR);

  const bushGeo = new THREE.IcosahedronGeometry(1.15, 1);
  for (const [bx, bz, bs] of [
    [-147.8, -139.2, 1.15],
    [-142.2, -139.2, 1.15],
    [-149.4, -140.4, 0.85],
    [-140.4, -140.4, 0.85],
  ]) {
    const b = new THREE.Mesh(bushGeo, crotonMat);
    b.position.set(bx, 1.35, bz);
    b.scale.set(bs * 1.1, bs * 0.9, bs);
    b.castShadow = true;
    group.add(b);
  }

  // Dark curved corrugated canopy overhang on right edge (matching frame 1:45)
  const canopyRoofGeo = new THREE.CylinderGeometry(3.2, 3.2, 5.2, 12, 1, true, 0, Math.PI * 0.55);
  canopyRoofGeo.rotateZ(Math.PI / 2);
  const canopyRoofMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.65, side: THREE.DoubleSide });
  const canopyRoof = new THREE.Mesh(canopyRoofGeo, canopyRoofMat);
  canopyRoof.position.set(-140.8, 3.1, -123.5);
  canopyRoof.castShadow = true;
  group.add(canopyRoof);
  mats.push(canopyRoofMat);

  // Iconic blue-base black granite bench beside sidewalk exit (matching frame 1:53)
  const benchLegGeo = new THREE.BoxGeometry(0.28, 0.52, 0.48);
  const benchTopGeo = new THREE.BoxGeometry(2.1, 0.1, 0.6);
  for (const bx of [-152.2, -155.2]) {
    const legL = new THREE.Mesh(benchLegGeo, benchBlueMat);
    legL.position.set(bx - 0.78, 0.34, -114.8);
    const legR = new THREE.Mesh(benchLegGeo, benchBlueMat);
    legR.position.set(bx + 0.78, 0.34, -114.8);
    const top = new THREE.Mesh(benchTopGeo, graniteMat);
    top.position.set(bx, 0.65, -114.8);
    top.castShadow = true;
    group.add(legL, legR, top);
  }

  geos.push(apronGeo, orangeWallGeo, stepGeo, wingWallGeo, walkGeo, hedgeGeo, bushGeo, canopyRoofGeo, benchLegGeo, benchTopGeo);

  // ---------- 4. BGS BLOCK - II BUILDING (3-story salmon-peach & white portico) ----------
  const bgsPeachMat = new THREE.MeshStandardMaterial({ color: 0xe6a18a, roughness: 0.76 });
  const bgsWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f6, roughness: 0.72 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.28, metalness: 0.45 });
  const bgsSignMat = new THREE.MeshStandardMaterial({ map: bgs2SignTex, roughness: 0.4 });
  mats.push(bgsPeachMat, bgsWhiteMat, winMat, bgsSignMat);

  const bgsBodyGeo = new THREE.BoxGeometry(36, 12.2, 11);
  const bgsBody = new THREE.Mesh(bgsBodyGeo, bgsPeachMat);
  bgsBody.position.set(-145, 6.7, -147.5);
  bgsBody.castShadow = true;
  bgsBody.receiveShadow = true;
  group.add(bgsBody);

  const bgsPorticoGeo = new THREE.BoxGeometry(11.4, 4.4, 3.6);
  const bgsPortico = new THREE.Mesh(bgsPorticoGeo, bgsWhiteMat);
  bgsPortico.position.set(-145, 2.8, -141.6);
  bgsPortico.castShadow = true;
  const bgsSignGeo = new THREE.PlaneGeometry(7.6, 1.3);
  const bgsSign = new THREE.Mesh(bgsSignGeo, bgsSignMat);
  bgsSign.position.set(-145, 4.45, -139.78);
  const bgsDoorGeo = new THREE.BoxGeometry(4.4, 2.9, 0.4);
  const bgsDoor = new THREE.Mesh(bgsDoorGeo, winMat);
  bgsDoor.position.set(-145, 2.15, -139.85);
  group.add(bgsPortico, bgsSign, bgsDoor);

  const bgsWinGeo = new THREE.BoxGeometry(2.2, 1.45, 0.25);
  for (let floor = 0; floor < 3; floor++) {
    for (let wx = -159; wx <= -131; wx += 4.2) {
      if (floor === 0 && Math.abs(wx + 145) < 6) continue;
      const w = new THREE.Mesh(bgsWinGeo, winMat);
      w.position.set(wx, 2.6 + floor * 3.6, -141.95);
      group.add(w);
    }
  }
  geos.push(bgsBodyGeo, bgsPorticoGeo, bgsSignGeo, bgsDoorGeo, bgsWinGeo);

  // ---------- 5. C-BLOCK (AI&ML / CIVIL), RED CROSS SIGNS & BLUE ADMINISTRATIVE BLOCK ----------
  const nssSign = buildSignboard(nssTex, 2.5, 1.3, 2.9, 0x334155, false, geos, mats);
  nssSign.position.set(-167.5, 0, -101.8);
  nssSign.rotation.y = Math.PI * 0.14;
  group.add(nssSign);

  const dirForkSign = buildSignboard(dirBoardTex, 2.1, 2.4, 3.0, 0x5c3424, true, geos, mats);
  dirForkSign.position.set(-173.2, 0, -101.4);
  dirForkSign.rotation.y = Math.PI * 0.42;
  group.add(dirForkSign);

  const rcSign = buildSignboard(redCrossTex, 2.8, 1.35, 3.3, 0x475569, true, geos, mats);
  rcSign.position.set(-177.2, 0, -101.8);
  rcSign.rotation.y = Math.PI * 0.48;
  group.add(rcSign);

  const anikatanSign = buildSignboard(anikatanTex, 2.7, 1.35, 3.3, 0x475569, true, geos, mats);
  anikatanSign.position.set(-180.4, 0, -102.2);
  anikatanSign.rotation.y = Math.PI * 0.48;
  group.add(anikatanSign);

  // Cream multi-story C-Block with blue plinth & department fascia banners
  const cBlockCreamMat = new THREE.MeshStandardMaterial({ color: 0xded9cb, roughness: 0.78 });
  const cBlockBlueBaseMat = new THREE.MeshStandardMaterial({ color: 0x476b8c, roughness: 0.7 });
  const civilBannerMat = new THREE.MeshStandardMaterial({ map: civilSignTex, roughness: 0.42 });
  const aimlBannerMat = new THREE.MeshStandardMaterial({ map: aimlSignTex, roughness: 0.42 });
  mats.push(cBlockCreamMat, cBlockBlueBaseMat, civilBannerMat, aimlBannerMat);

  const cBodyGeo = new THREE.BoxGeometry(24, 15.5, 13);
  const cBaseGeo = new THREE.BoxGeometry(24.4, 1.4, 13.4);
  const cBody = new THREE.Mesh(cBodyGeo, cBlockCreamMat);
  cBody.position.set(-189, 7.75, -92);
  cBody.castShadow = true;
  cBody.receiveShadow = true;
  const cBase = new THREE.Mesh(cBaseGeo, cBlockBlueBaseMat);
  cBase.position.set(-189, 0.7, -92);
  group.add(cBody, cBase);

  const cBannerGeo = new THREE.PlaneGeometry(8.5, 1.55);
  const civilBanner = new THREE.Mesh(cBannerGeo, civilBannerMat);
  civilBanner.position.set(-176.95, 5.2, -93.5);
  civilBanner.rotation.y = Math.PI / 2;
  const aimlBanner = new THREE.Mesh(cBannerGeo, aimlBannerMat);
  aimlBanner.position.set(-176.95, 8.9, -93.5);
  aimlBanner.rotation.y = Math.PI / 2;
  group.add(civilBanner, aimlBanner);
  geos.push(cBodyGeo, cBaseGeo, cBannerGeo);

  // Iconic Blue Glass & White Administrative Block with dual red staircases (visible straight down boulevard!)
  const adminWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.58 });
  const adminGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x0c4a8a, roughness: 0.16, metalness: 0.65, clearcoat: 0.8 });
  const stairRedMat = new THREE.MeshStandardMaterial({ color: 0x8b3a44, roughness: 0.78 });
  mats.push(adminWhiteMat, adminGlassMat, stairRedMat);

  const adminBodyGeo = new THREE.BoxGeometry(11, 13, 24);
  const adminBody = new THREE.Mesh(adminBodyGeo, adminWhiteMat);
  adminBody.position.set(-212, 6.5, -108);
  adminBody.castShadow = true;
  adminBody.receiveShadow = true;
  group.add(adminBody);

  const glassBayGeo = new THREE.BoxGeometry(0.4, 9.6, 4.4);
  for (const gz of [-115, -108, -101]) {
    const gb = new THREE.Mesh(glassBayGeo, adminGlassMat);
    gb.position.set(-206.35, 6.2, gz);
    group.add(gb);
  }
  const stairGeo = new THREE.BoxGeometry(6.2, 0.7, 3.6);
  for (let i = 0; i < 6; i++) {
    const sL = new THREE.Mesh(stairGeo, stairRedMat);
    sL.position.set(-205.8 + i * 0.85, 3.4 - i * 0.55, -103.5);
    const sR = new THREE.Mesh(stairGeo, stairRedMat);
    sR.position.set(-205.8 + i * 0.85, 3.4 - i * 0.55, -112.5);
    group.add(sL, sR);
  }
  geos.push(adminBodyGeo, glassBayGeo, stairGeo);

  // ---------- 6. SHADE TREES & PALMS ALONG CONTINUED BOULEVARD ----------
  const treeCoords: Array<[number, number, number, boolean]> = [
    [-96, -100.2, 1.3, false],
    [-106, -116.0, 1.25, true],
    [-116, -100.0, 1.32, true],
    [-126, -116.2, 1.28, false],
    [-132, -100.4, 1.24, false],
    [-153, -100.2, 1.32, true],
    [-156, -116.4, 1.25, false],
    [-165, -116.2, 1.28, false],
    [-174, -118.2, 1.36, false],
    [-186, -119.0, 1.3, false],
    [-162, -138.0, 1.35, false],
    [-128, -138.0, 1.32, false],
  ];
  for (const [tx, tz, ts, banded] of treeCoords) {
    const t = buildShadeTree(ts, banded, rand, trunkMat, bandWhiteMat, bandRedMat, canopyMats, geos);
    t.position.set(tx, 0, tz);
    registerSway(t, 0.02);
    group.add(t);
  }

  // ---------- 7. CONNECTED ROUTE CURVES ----------
  const junction1LeftPts = [
    new THREE.Vector3(-1.8, 0.14, 0.5),
    new THREE.Vector3(-1.8, 0.14, -14),
    new THREE.Vector3(-1.6, 0.14, -30),
    new THREE.Vector3(-1.2, 0.14, -48),
    new THREE.Vector3(0.0, 0.14, -67.5),
    new THREE.Vector3(0.0, 0.14, -84),
    new THREE.Vector3(-0.4, 0.14, -100.5),
    new THREE.Vector3(-2.6, 0.14, -106.5),
    new THREE.Vector3(-9.5, 0.14, -108.0),
  ];

  const bgs2Pts = [
    new THREE.Vector3(-9.5, 0.14, -108.0),
    new THREE.Vector3(-23.0, 0.14, -108.0),   // Crosswalk grid
    new THREE.Vector3(-68.0, 0.14, -108.0),   // Past D-Block stone walkway on left
    new THREE.Vector3(-106.0, 0.14, -108.0),  // Mid boulevard with dashed centerline
    new THREE.Vector3(-138.5, 0.14, -109.5),  // Approaching white directory board
    new THREE.Vector3(-145.0, 0.25, -115.6),  // Interlocking paver apron
    new THREE.Vector3(-145.0, 0.85, -124.5),  // Up steps along crimson croton hedges
    new THREE.Vector3(-145.0, 0.85, -135.5),  // In front of BGS BLOCK - II portico!
    new THREE.Vector3(-145.0, 0.85, -124.5),  // Return back down walkway
    new THREE.Vector3(-149.5, 0.16, -114.2),  // Past blue-base granite bench
    new THREE.Vector3(-164.0, 0.14, -108.5),  // Toward C-Block & Red Cross signs
    new THREE.Vector3(-181.0, 0.14, -107.8),  // Facing Civil/AI&ML wing & blue Admin block!
  ];

  const bgs2Curve = new THREE.CatmullRomCurve3(bgs2Pts, false, 'centripetal', 0.35);
  const entranceToBgs2Curve = new THREE.CatmullRomCurve3(
    [...junction1LeftPts, ...bgs2Pts.slice(1)],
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
    bgs2Curve,
    entranceToBgs2Curve,
    swayingCanopies: swayList,
    dispose,
  };
}
