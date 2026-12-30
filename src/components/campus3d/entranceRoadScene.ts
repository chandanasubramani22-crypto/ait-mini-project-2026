import * as THREE from 'three';
import { buildPolytechnicExtension } from './polytechnicExtension.ts';
import { buildDBlockExtension } from './dBlockExtension.ts';
import { buildBgs2Extension } from './bgs2Extension.ts';
import { buildEBlockExtension } from './eBlockExtension.ts';
import { buildJunction2Extension } from './junction2Extension.ts';
import { buildABlockExtension } from './aBlockExtension.ts';
import { buildLibraryExtension } from './libraryExtension.ts';
import { buildAmphitheaterExtension } from './amphitheaterExtension.ts';
import { buildJunction3HostelExtension } from './junction3HostelExtension.ts';
import { buildJct3AdminExtension } from './jct3AdminExtension.ts';
import { buildJct2AdminDirectExtension } from './jct2AdminDirectExtension.ts';

export interface EntranceSceneResources {
  group: THREE.Group;
  forwardCurve: THREE.CatmullRomCurve3;
  reverseCurve: THREE.CatmullRomCurve3;
  path1Curve: THREE.CatmullRomCurve3;
  junction1Curve: THREE.CatmullRomCurve3;
  polytechnicCurve: THREE.CatmullRomCurve3;
  entranceToPolytechnicCurve: THREE.CatmullRomCurve3;
  aibmCurve: THREE.CatmullRomCurve3;
  entranceToAibmCurve: THREE.CatmullRomCurve3;
  staffParkingCurve: THREE.CatmullRomCurve3;
  entranceToStaffParkingCurve: THREE.CatmullRomCurve3;
  dBlockCurve: THREE.CatmullRomCurve3;
  entranceToDBlockCurve: THREE.CatmullRomCurve3;
  bgs2Curve: THREE.CatmullRomCurve3;
  entranceToBgs2Curve: THREE.CatmullRomCurve3;
  eBlockCurve: THREE.CatmullRomCurve3;
  entranceToEBlockCurve: THREE.CatmullRomCurve3;
  dBlockToJunction2Curve: THREE.CatmullRomCurve3;
  jct2ToABlockCurve: THREE.CatmullRomCurve3;
  jct2ToBgs1Curve: THREE.CatmullRomCurve3;
  bgs1ToLibraryCurve: THREE.CatmullRomCurve3;
  bgs1ToAmphitheaterCurve: THREE.CatmullRomCurve3;
  bgs1ToJct3HostelCurve: THREE.CatmullRomCurve3;
  jct3ToAdminCurve: THREE.CatmullRomCurve3;
  jct2ToAdminCurve: THREE.CatmullRomCurve3;
  routeDots: THREE.InstancedMesh;
  chevronArrow: THREE.Group;
  animatedWalkers: Array<{
    group: THREE.Group;
    leftLeg: THREE.Mesh;
    rightLeg: THREE.Mesh;
    baseX: number;
    baseZ: number;
    offset: number;
  }>;
  swayingCanopies: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }>;
  dispose: () => void;
}

/** Deterministic PRNG so trees, leaves, and parked bikes stay identical across reloads */
function mulberry32(seed: number) {
  return function rand() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
  disposables: THREE.Texture[] = [],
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
  disposables.push(tex);
  return tex;
}

/** Builds a realistic composite signboard on twin or single steel posts */
function buildSignboard(
  texture: THREE.CanvasTexture,
  boardW: number,
  boardH: number,
  postHeight: number,
  postColor: number,
  twinPosts: boolean,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
): THREE.Group {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({
    color: postColor,
    roughness: 0.45,
    metalness: 0.65,
  });
  const backMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    roughness: 0.5,
    metalness: 0.4,
  });
  const faceMat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.48,
    metalness: 0.06,
  });
  mats.push(postMat, backMat, faceMat);

  const postGeo = new THREE.CylinderGeometry(0.045, 0.055, postHeight, 10);
  geos.push(postGeo);

  if (twinPosts) {
    const offX = boardW * 0.36;
    const p1 = new THREE.Mesh(postGeo, postMat);
    p1.position.set(-offX, postHeight / 2, 0);
    p1.castShadow = true;
    const p2 = new THREE.Mesh(postGeo, postMat);
    p2.position.set(offX, postHeight / 2, 0);
    p2.castShadow = true;
    group.add(p1, p2);
  } else {
    const p = new THREE.Mesh(postGeo, postMat);
    p.position.set(0, postHeight / 2, 0);
    p.castShadow = true;
    group.add(p);
  }

  const plateGeo = new THREE.BoxGeometry(boardW, boardH, 0.06);
  geos.push(plateGeo);
  const plate = new THREE.Mesh(plateGeo, backMat);
  plate.position.set(0, postHeight - boardH * 0.35, 0);
  plate.castShadow = true;
  group.add(plate);

  const faceGeo = new THREE.PlaneGeometry(boardW - 0.04, boardH - 0.04);
  geos.push(faceGeo);
  const front = new THREE.Mesh(faceGeo, faceMat);
  front.position.set(0, postHeight - boardH * 0.35, 0.032);
  const back = new THREE.Mesh(faceGeo, faceMat);
  back.position.set(0, postHeight - boardH * 0.35, -0.032);
  back.rotation.y = Math.PI;
  group.add(front, back);

  return group;
}

/** Builds a realistic multi-part leafy shade tree (trunk + branches + clustered canopy) */
function buildShadeTree(
  scale: number,
  rand: () => number,
  trunkMat: THREE.Material,
  canopyMats: THREE.Material[],
  geos: THREE.BufferGeometry[],
): THREE.Group {
  const tree = new THREE.Group();
  const trunkH = 3.6 + rand() * 1.4;
  const trunkGeo = new THREE.CylinderGeometry(0.16 * scale, 0.28 * scale, trunkH * scale, 8);
  geos.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = (trunkH * scale) / 2;
  trunk.rotation.z = (rand() - 0.5) * 0.08;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  // Two diverging secondary branches for natural silhouette
  const branchGeo = new THREE.CylinderGeometry(0.08 * scale, 0.14 * scale, 2.2 * scale, 6);
  geos.push(branchGeo);
  for (let b = 0; b < 2; b++) {
    const br = new THREE.Mesh(branchGeo, trunkMat);
    br.position.set((b === 0 ? -0.45 : 0.45) * scale, trunkH * scale * 0.85, (rand() - 0.5) * 0.4 * scale);
    br.rotation.z = b === 0 ? 0.55 : -0.5;
    br.rotation.x = (rand() - 0.5) * 0.35;
    br.castShadow = true;
    tree.add(br);
  }

  // Clustered irregular foliage blobs (not a single sphere!)
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  geos.push(puffGeo);
  const crownGroup = new THREE.Group();
  crownGroup.position.y = trunkH * scale;
  const clusterCount = 7 + Math.floor(rand() * 3);
  for (let i = 0; i < clusterCount; i++) {
    const mat = canopyMats[Math.floor(rand() * canopyMats.length)];
    const puff = new THREE.Mesh(puffGeo, mat);
    const rx = (1.65 + rand() * 1.15) * scale;
    const ry = (1.05 + rand() * 0.7) * scale;
    const rz = (1.6 + rand() * 1.15) * scale;
    puff.scale.set(rx, ry, rz);
    const ang = (i / clusterCount) * Math.PI * 2 + rand() * 0.45;
    const dist = (i === 0 ? 0.12 : 1.0 + rand() * 1.35) * scale;
    puff.position.set(
      Math.cos(ang) * dist,
      (0.55 + (i === 0 ? 1.15 : rand() * 1.15)) * scale,
      Math.sin(ang) * dist,
    );
    puff.rotation.set(rand(), rand(), rand());
    puff.castShadow = true;
    puff.receiveShadow = true;
    crownGroup.add(puff);
  }
  crownGroup.userData['isCanopy'] = true;
  tree.add(crownGroup);

  return tree;
}

/** Builds the distinctive red-and-white banded palm trunks at the Two-Wheeler Parking entrance */
function buildBandedPalm(
  height: number,
  bandedMat: THREE.Material,
  upperTrunkMat: THREE.Material,
  frondMat: THREE.Material,
  geos: THREE.BufferGeometry[],
): THREE.Group {
  const palm = new THREE.Group();
  const baseH = 2.6;
  const baseGeo = new THREE.CylinderGeometry(0.19, 0.24, baseH, 10);
  const upperGeo = new THREE.CylinderGeometry(0.13, 0.19, height - baseH, 10);
  geos.push(baseGeo, upperGeo);

  const base = new THREE.Mesh(baseGeo, bandedMat);
  base.position.y = baseH / 2;
  base.castShadow = true;
  base.receiveShadow = true;

  const upper = new THREE.Mesh(upperGeo, upperTrunkMat);
  upper.position.y = baseH + (height - baseH) / 2;
  upper.castShadow = true;
  palm.add(base, upper);

  // Palm frond crown
  const frondGroup = new THREE.Group();
  frondGroup.position.y = height;
  frondGroup.userData['isCanopy'] = true;
  const frondGeo = new THREE.ConeGeometry(0.45, 3.2, 5);
  frondGeo.scale(1, 1, 0.18);
  frondGeo.translate(0, 1.4, 0);
  geos.push(frondGeo);
  for (let i = 0; i < 9; i++) {
    const frond = new THREE.Mesh(frondGeo, frondMat);
    frond.rotation.y = (i / 9) * Math.PI * 2;
    frond.rotation.x = 1.02 + (i % 2) * 0.24;
    frond.castShadow = true;
    frondGroup.add(frond);
  }
  palm.add(frondGroup);

  return palm;
}

/** Builds a detailed composite parked motorcycle / scooter */
function buildTwoWheeler(
  bodyColor: number,
  isScooter: boolean,
  wheelGeo: THREE.BufferGeometry,
  tireMat: THREE.Material,
  metalMat: THREE.Material,
  seatMat: THREE.Material,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
): THREE.Group {
  const bike = new THREE.Group();
  const paintMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.28,
    metalness: 0.55,
  });
  mats.push(paintMat);

  const wheelY = isScooter ? 0.24 : 0.3;
  const fWheel = new THREE.Mesh(wheelGeo, tireMat);
  fWheel.position.set(0, wheelY, 0.62);
  fWheel.rotation.z = Math.PI / 2;
  fWheel.scale.setScalar(isScooter ? 0.8 : 1);
  fWheel.castShadow = true;

  const rWheel = new THREE.Mesh(wheelGeo, tireMat);
  rWheel.position.set(0, wheelY, -0.58);
  rWheel.rotation.z = Math.PI / 2;
  rWheel.scale.setScalar(isScooter ? 0.8 : 1);
  rWheel.castShadow = true;
  bike.add(fWheel, rWheel);

  const chassisGeo = new THREE.BoxGeometry(isScooter ? 0.38 : 0.3, isScooter ? 0.42 : 0.36, isScooter ? 1.05 : 0.95);
  const seatGeo = new THREE.BoxGeometry(isScooter ? 0.34 : 0.26, 0.14, 0.72);
  const forkGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.78, 6);
  const barGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.62, 6);
  barGeo.rotateZ(Math.PI / 2);
  const mirrorGeo = new THREE.BoxGeometry(0.09, 0.06, 0.03);
  geos.push(chassisGeo, seatGeo, forkGeo, barGeo, mirrorGeo);

  const chassis = new THREE.Mesh(chassisGeo, paintMat);
  chassis.position.set(0, isScooter ? 0.46 : 0.56, -0.05);
  chassis.castShadow = true;

  const seat = new THREE.Mesh(seatGeo, seatMat);
  seat.position.set(0, isScooter ? 0.72 : 0.78, -0.18);
  seat.castShadow = true;

  const fork = new THREE.Mesh(forkGeo, metalMat);
  fork.position.set(0, 0.68, 0.5);
  fork.rotation.x = -0.28;

  const bar = new THREE.Mesh(barGeo, metalMat);
  bar.position.set(0, 1.02, 0.38);

  const mL = new THREE.Mesh(mirrorGeo, metalMat);
  mL.position.set(-0.28, 1.13, 0.4);
  const mR = new THREE.Mesh(mirrorGeo, metalMat);
  mR.position.set(0.28, 1.13, 0.4);

  bike.add(chassis, seat, fork, bar, mL, mR);

  if (isScooter) {
    const apronGeo = new THREE.BoxGeometry(0.38, 0.62, 0.2);
    geos.push(apronGeo);
    const apron = new THREE.Mesh(apronGeo, paintMat);
    apron.position.set(0, 0.68, 0.46);
    apron.rotation.x = -0.22;
    bike.add(apron);
  } else {
    const tankGeo = new THREE.BoxGeometry(0.34, 0.26, 0.48);
    geos.push(tankGeo);
    const tank = new THREE.Mesh(tankGeo, paintMat);
    tank.position.set(0, 0.84, 0.14);
    bike.add(tank);
  }

  return bike;
}

/** Builds the silver parked sedan visible beside the red-white palm trunk at 01:08–01:10 */
function buildParkedSedan(geos: THREE.BufferGeometry[], mats: THREE.Material[]): THREE.Group {
  const car = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xa1a8b0,
    metalness: 0.62,
    roughness: 0.28,
    clearcoat: 0.7,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    metalness: 0.15,
    roughness: 0.12,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });
  mats.push(bodyMat, glassMat, tireMat);

  const lowerGeo = new THREE.BoxGeometry(1.78, 0.64, 4.15);
  const cabinGeo = new THREE.BoxGeometry(1.56, 0.56, 2.05);
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  geos.push(lowerGeo, cabinGeo, wheelGeo);

  const lower = new THREE.Mesh(lowerGeo, bodyMat);
  lower.position.y = 0.6;
  lower.castShadow = true;
  lower.receiveShadow = true;

  const cabin = new THREE.Mesh(cabinGeo, glassMat);
  cabin.position.set(0, 1.18, -0.15);
  cabin.castShadow = true;

  const roofGeo = new THREE.BoxGeometry(1.52, 0.08, 1.75);
  geos.push(roofGeo);
  const roof = new THREE.Mesh(roofGeo, bodyMat);
  roof.position.set(0, 1.48, -0.15);

  car.add(lower, cabin, roof);
  const wheelPositions = [
    [-0.86, 0.32, 1.32],
    [0.86, 0.32, 1.32],
    [-0.86, 0.32, -1.32],
    [0.86, 0.32, -1.32],
  ];
  for (const [x, y, z] of wheelPositions) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(x, y, z);
    w.castShadow = true;
    car.add(w);
  }
  return car;
}

/**
 * Constructs a realistic, video-matched 3D scene of:
 *   AIT Main Entrance Gate -> Route 1 (Half Road) -> Path 1 Left Turn -> Two-Wheeler Parking
 * Every signboard, curb, speed-breaker grid, utility box, dustbin, banded palm, wavy paver lot,
 * parked vehicles, playground, and background building mirrors the uploaded walkthrough video.
 */
export function buildEntranceToTwoWheelerScene(maxAniso: number): EntranceSceneResources {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const rand = mulberry32(20261221);

  const swayList: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }> = [];
  const registerSway = (root: THREE.Object3D, amp = 0.025) => {
    root.traverse((child) => {
      if (child.userData['isCanopy']) {
        swayList.push({
          obj: child,
          baseRotZ: child.rotation.z,
          phase: rand() * Math.PI * 2,
          amp,
        });
      }
    });
  };

  // ---------- GRADIENT SKY DOME (warm golden-hour Chikkamagaluru sky matching reference video) ----------
  const skyTex = makeCanvasTexture(
    64,
    256,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, '#2e6eb5');
      grad.addColorStop(0.28, '#5f9ed6');
      grad.addColorStop(0.49, '#b9d9ee');
      grad.addColorStop(0.64, '#f8e6c4');
      grad.addColorStop(0.75, '#f2d0a0');
      grad.addColorStop(1.0, '#c8b48e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
    maxAniso,
    1,
    1,
    texs,
  );
  const skyGeo = new THREE.SphereGeometry(195, 24, 16);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.position.set(-5, -10, -40);
  group.add(skyDome);
  geos.push(skyGeo);
  mats.push(skyMat);

  // ---------- PROCEDURAL PBR TEXTURES ----------
  // 1) Clean dark charcoal campus asphalt road with crisp dashed white center lane & edge lines
  //    (shared across ALL 11 road extension modules so every route matches the reference video!)
  const asphaltTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#383d45';
      ctx.fillRect(0, 0, w, h);
      // Subtle aggregate stone grain
      for (let i = 0; i < 6500; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const v = 46 + Math.floor(rand() * 32);
        ctx.fillStyle = `rgba(${v + 2},${v + 3},${v + 7},0.34)`;
        ctx.fillRect(x, y, 2 + rand() * 2.5, 2 + rand() * 2.5);
      }
      // Subtle tire-wear track sheen
      ctx.fillStyle = 'rgba(26,29,34,0.22)';
      ctx.fillRect(w * 0.19, 0, w * 0.16, h);
      ctx.fillRect(w * 0.65, 0, w * 0.16, h);
      // Crisp white edge shoulder lines
      ctx.fillStyle = 'rgba(241,245,249,0.88)';
      ctx.fillRect(w * 0.032, 0, w * 0.022, h);
      ctx.fillRect(w * 0.946, 0, w * 0.022, h);
      // Crisp white dashed center lane divider matching reference video
      ctx.fillStyle = 'rgba(248,250,252,0.92)';
      const dashLen = h * 0.24;
      const gapLen = h * 0.26;
      for (let y = h * 0.04; y < h; y += dashLen + gapLen) {
        ctx.fillRect(w * 0.486, y, w * 0.028, dashLen);
      }
    },
    maxAniso,
    1,
    10,
    texs,
  );

  // 1c) Signature black-and-white painted campus curb blocks (seen on EVERY road in reference video)
  const bwCurbTex = makeCanvasTexture(
    256,
    128,
    (ctx, w, h) => {
      const blocks = 2;
      const bw = w / blocks;
      for (let i = 0; i < blocks; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#1e2329' : '#f4f6f8';
        ctx.fillRect(i * bw, 0, bw, h);
        // Subtle weathering edge seam
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.fillRect(i * bw, 0, 3, h);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, h - 10, w, 10);
    },
    maxAniso,
    24,
    1,
    texs,
  );

  // 1d) Ashlar cut stone-brick pillar texture for AIT Main Entrance Gate
  const stoneBrickTex = makeCanvasTexture(
    256,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#d8d5cc'; // pale cream mortar
      ctx.fillRect(0, 0, w, h);
      const rows = 14;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        const cols = r % 2 === 0 ? 3 : 4;
        const cw = w / cols;
        for (let c = 0; c < cols; c++) {
          const shade = Math.floor((rand() - 0.5) * 26);
          const rr = 88 + shade;
          const gg = 97 + shade;
          const bb = 110 + shade;
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(c * cw + 3, r * rh + 3, cw - 6, rh - 6);
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(c * cw + 3, r * rh + 3, cw - 6, 4);
        }
      }
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // 1e) Archway cream-sandstone fascia texture with crisp AIT name & crest
  const mainGateArchTex = makeCanvasTexture(
    1024,
    160,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#f3d7a4');
      grad.addColorStop(0.5, '#e8c488');
      grad.addColorStop(1, '#d3a966');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#8b5e28';
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 12, w - 20, h - 24);
      ctx.fillStyle = '#432810';
      ctx.font = 'bold 38px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ADICHUNCHANAGIRI INSTITUTE OF TECHNOLOGY', w / 2, h / 2 + 2);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // 1f) Warm terracotta Admin Block gridded window facade texture (matches reference video)
  const adminFacadeTex = makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#d3a294';
      ctx.fillRect(0, 0, w, h);
      const floors = 4;
      const bays = 12;
      const fh = h / floors;
      const bw = w / bays;
      for (let f = 0; f < floors; f++) {
        // Horizontal cream cornice band per floor
        ctx.fillStyle = '#efe3da';
        ctx.fillRect(0, f * fh, w, 7);
        for (let b = 0; b < bays; b++) {
          ctx.fillStyle = '#475569';
          ctx.fillRect(b * bw + 8, f * fh + 16, bw - 16, fh - 28);
          // Warm sky reflection tint in glass panes
          ctx.fillStyle = 'rgba(186,214,235,0.34)';
          ctx.fillRect(b * bw + 10, f * fh + 18, (bw - 20) * 0.45, fh - 32);
          // Vertical white mullion
          ctx.fillStyle = '#e5dcd5';
          ctx.fillRect(b * bw + bw / 2 - 1, f * fh + 16, 2, fh - 28);
        }
      }
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // 1b) Dappled tree canopy sunlight & Main Entrance archway shadow overlay (matches original footage!)
  const dappleTex = makeCanvasTexture(
    512,
    1024,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      // Warm-cool gate shadow band near Z = +2..-6 (bottom of texture, since v=0 is south)
      ctx.fillStyle = 'rgba(30, 42, 54, 0.42)';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.90);
      ctx.lineTo(w * 0.46, h * 0.89);
      ctx.lineTo(w * 0.52, h * 0.85);
      ctx.lineTo(w, h * 0.86);
      ctx.lineTo(w, h * 0.95);
      ctx.lineTo(0, h * 0.96);
      ctx.closePath();
      ctx.fill();

      // Cool leafy canopy shadow band along mid-road (around Z = -28..-58)
      const grad = ctx.createLinearGradient(0, h * 0.22, 0, h * 0.68);
      grad.addColorStop(0.0, 'rgba(32, 48, 46, 0.0)');
      grad.addColorStop(0.28, 'rgba(32, 48, 46, 0.36)');
      grad.addColorStop(0.70, 'rgba(32, 48, 46, 0.32)');
      grad.addColorStop(1.0, 'rgba(32, 48, 46, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, h * 0.22, w * 0.72, h * 0.46);

      // Sun-dappled bright spots filtering through tree leaves across asphalt
      for (let i = 0; i < 160; i++) {
        const sx = rand() * w * 0.92;
        const sy = h * (0.14 + rand() * 0.66);
        const rx = 10 + rand() * 26;
        const ry = 8 + rand() * 20;
        const spot = ctx.createRadialGradient(sx, sy, 2, sx, sy, rx);
        spot.addColorStop(0, 'rgba(255, 240, 198, 0.46)');
        spot.addColorStop(1, 'rgba(255, 240, 198, 0)');
        ctx.fillStyle = spot;
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // 2) Interlocking wavy/zig-zag paver blocks (gray + terracotta-red bands matching 01:00–01:14)
  const paverTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#6f6c68';
      ctx.fillRect(0, 0, w, h);
      const rows = 12;
      const cols = 8;
      const rh = h / rows;
      const cw = w / cols;
      for (let r = 0; r < rows; r++) {
        const isRedBand = r % 5 === 1 || r % 5 === 2;
        for (let c = -1; c <= cols; c++) {
          const ox = c * cw + (r % 2 === 0 ? 0 : cw / 2);
          const oy = r * rh;
          const shade = Math.floor((rand() - 0.5) * 18);
          if (isRedBand) {
            ctx.fillStyle = `rgb(${156 + shade},${98 + Math.floor(shade * 0.6)},${92 + Math.floor(shade * 0.5)})`;
          } else {
            ctx.fillStyle = `rgb(${144 + shade},${142 + shade},${138 + shade})`;
          }
          ctx.beginPath();
          ctx.moveTo(ox + 2, oy + 2);
          ctx.bezierCurveTo(ox + cw * 0.35, oy - 4, ox + cw * 0.65, oy + 8, ox + cw - 2, oy + 2);
          ctx.lineTo(ox + cw - 2, oy + rh - 2);
          ctx.bezierCurveTo(
            ox + cw * 0.65,
            oy + rh + 6,
            ox + cw * 0.35,
            oy + rh - 6,
            ox + 2,
            oy + rh - 2,
          );
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(42,38,34,0.45)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    },
    maxAniso,
    7,
    6,
    texs,
  );

  // 3) Sunlit dry-grass / sandy AIT Play Ground texture
  const groundTex = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#c8af80';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 4200; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const warm = rand() > 0.45;
        ctx.fillStyle = warm ? 'rgba(182,150,100,0.38)' : 'rgba(128,136,84,0.28)';
        ctx.fillRect(x, y, 4 + rand() * 8, 3 + rand() * 6);
      }
    },
    maxAniso,
    8,
    10,
    texs,
  );

  // 4) Red-and-white safety-banded palm trunk texture
  const bandedTrunkTex = makeCanvasTexture(
    128,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#d8d2c7';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c2412d';
      ctx.fillRect(0, h * 0.25, w, h * 0.16);
      ctx.fillStyle = '#edeae2';
      ctx.fillRect(0, h * 0.41, w, h * 0.16);
      ctx.fillStyle = '#c2412d';
      ctx.fillRect(0, h * 0.57, w, h * 0.18);
      for (let y = 0; y < h; y += 14) {
        ctx.fillStyle = 'rgba(0,0,0,0.1)';
        ctx.fillRect(0, y, w, 2);
      }
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // 5) Crisp procedural signboard CanvasTextures matching exact video frames
  const kannadaSignTex = makeCanvasTexture(
    512,
    160,
    (ctx, w, h) => {
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 46px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ಬಿ.ಜಿ.ಎಸ್ ಕ್ರೀಡಾಂಗಣ', w / 2, h / 2 - 4);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const maroonBoardTex = makeCanvasTexture(
    512,
    280,
    (ctx, w, h) => {
      ctx.fillStyle = '#9f1239';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fecdd3';
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 19px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ADICHUNCHANAGIRI INSTITUTE OF TECHNOLOGY', w / 2, 52);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText('National Cadet Corps', w / 2, 118);
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('(NCC) · 3 KAR BN', w / 2, 166);
      ctx.fillStyle = '#f3f4f6';
      ctx.font = '18px sans-serif';
      ctx.fillText('Jyothinagar · Chikkamagaluru', w / 2, 224);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const speedLimitTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText('SPEED', w / 2, 68);
      ctx.fillText('LIMIT', w / 2, 112);
      ctx.font = 'bold 58px sans-serif';
      ctx.fillText('20 KM', w / 2, 186);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const greenDirSignTex = makeCanvasTexture(
    384,
    160,
    (ctx, w, h) => {
      ctx.fillStyle = '#14532d';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Main Campus Avenue', w / 2, 62);
      ctx.font = '20px sans-serif';
      ctx.fillStyle = '#bbf7d0';
      ctx.fillText('Parking Ahead ←', w / 2, 112);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const parkingSignTex = makeCanvasTexture(
    512,
    260,
    (ctx, w, h) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#b91c1c';
      ctx.lineWidth = 18;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#991b1b';
      ctx.textAlign = 'center';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('STUDENTS VEHICLE', w / 2, 74);
      ctx.fillText('PARKING', w / 2, 126);
      // Bold red left-pointing arrow matching frame 00:52–00:56
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(145, 148, 240, 22);
      ctx.beginPath();
      ctx.moveTo(85, 159);
      ctx.lineTo(165, 128);
      ctx.lineTo(165, 190);
      ctx.closePath();
      ctx.fill();
      // Two small black two-wheeler silhouettes matching the real signboard
      ctx.fillStyle = '#1f2937';
      for (const bx of [135, 360]) {
        ctx.beginPath();
        ctx.arc(bx - 16, 220, 11, 0, Math.PI * 2);
        ctx.arc(bx + 16, 220, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(bx - 14, 200, 28, 12);
      }
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const stopRoundTex = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 116, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef2f2';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 86, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#991b1b';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AIT', w / 2, h / 2 - 18);
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('SLOW', w / 2, h / 2 + 22);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  const barrierTex = makeCanvasTexture(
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

  // ---------- BASE TERRAIN & PLAY GROUND ----------
  const outerGeo = new THREE.PlaneGeometry(280, 260);
  const outerMat = new THREE.MeshStandardMaterial({
    color: 0xbda882,
    roughness: 0.96,
    metalness: 0,
  });
  const outerGround = new THREE.Mesh(outerGeo, outerMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.set(-5, -0.06, -42);
  outerGround.receiveShadow = true;
  group.add(outerGround);
  geos.push(outerGeo);
  mats.push(outerMat);

  // Play Ground field on right side (+X)
  const pgGeo = new THREE.PlaneGeometry(66, 108);
  const pgMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    roughness: 0.96,
    metalness: 0,
  });
  const playGround = new THREE.Mesh(pgGeo, pgMat);
  playGround.rotation.x = -Math.PI / 2;
  playGround.position.set(39, -0.02, -40);
  playGround.receiveShadow = true;
  group.add(playGround);
  geos.push(pgGeo);
  mats.push(pgMat);

  // ---------- MAIN ASPHALT ROAD (ROUTE 1 HALF ROAD) ----------
  const roadW = 9.6;
  const roadLen = 96;
  const roadGeo = new THREE.PlaneGeometry(roadW, roadLen);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.0, -34);
  road.receiveShadow = true;
  group.add(road);
  geos.push(roadGeo);
  mats.push(roadMat);

  // Dappled tree-leaf sunlight & gate shadow overlay (looks sunlit even on software WebGL!)
  const dappleGeo = new THREE.PlaneGeometry(roadW + 0.2, roadLen);
  const dappleMat = new THREE.MeshBasicMaterial({
    map: dappleTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const dappleOverlay = new THREE.Mesh(dappleGeo, dappleMat);
  dappleOverlay.rotation.x = -Math.PI / 2;
  dappleOverlay.position.set(0, 0.012, -34);
  group.add(dappleOverlay);
  geos.push(dappleGeo);
  mats.push(dappleMat);

  // Faded white edge lines on both sides
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xebe9e2,
    roughness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  mats.push(lineMat);

  const edgeLineGeo = new THREE.PlaneGeometry(0.18, roadLen);
  geos.push(edgeLineGeo);
  const leftLine = new THREE.Mesh(edgeLineGeo, lineMat);
  leftLine.rotation.x = -Math.PI / 2;
  leftLine.position.set(-4.3, 0.015, -34);
  const rightLine = new THREE.Mesh(edgeLineGeo, lineMat);
  rightLine.rotation.x = -Math.PI / 2;
  rightLine.position.set(4.3, 0.015, -34);
  group.add(leftLine, rightLine);

  // Cross-hatched white speed-breaker / crosswalk grid + yellow cat's-eye studs (Z = -26 to -31)
  const crossLineGeo = new THREE.PlaneGeometry(8.5, 0.2);
  const studGeo = new THREE.BoxGeometry(0.14, 0.045, 0.1);
  const studMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.2,
  });
  geos.push(crossLineGeo, studGeo);
  mats.push(studMat);
  for (let i = 0; i < 4; i++) {
    const zPos = -26.2 - i * 1.45;
    const bar = new THREE.Mesh(crossLineGeo, lineMat);
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(0, 0.02, zPos);
    group.add(bar);
    for (let sx = -3.8; sx <= 3.8; sx += 1.52) {
      const stud = new THREE.Mesh(studGeo, studMat);
      stud.position.set(sx, 0.03, zPos);
      group.add(stud);
    }
  }
  const diagGeo = new THREE.PlaneGeometry(0.18, 4.5);
  geos.push(diagGeo);
  for (let xPos = -3.6; xPos <= 3.6; xPos += 1.2) {
    const dBar = new THREE.Mesh(diagGeo, lineMat);
    dBar.rotation.x = -Math.PI / 2;
    dBar.position.set(xPos, 0.019, -28.4);
    group.add(dBar);
  }

  // ---------- BLACK-AND-WHITE STRIPED CONCRETE CURBS & LEFT SIDEWALK (matches reference video) ----------
  const curbMat = new THREE.MeshStandardMaterial({ map: bwCurbTex, roughness: 0.78 });
  const sidewalkTopMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x6b563e, roughness: 0.96 });
  const hedgeBorderMat = new THREE.MeshStandardMaterial({ color: 0x2f6d24, roughness: 0.86 });
  const hedgeBrightMat = new THREE.MeshStandardMaterial({ color: 0x529132, roughness: 0.84 });
  mats.push(curbMat, sidewalkTopMat, soilMat, hedgeBorderMat, hedgeBrightMat);

  // Left sidewalk segment 1 (Main gate Z = +8 to ramp Z = -47.5)
  const sw1Geo = new THREE.BoxGeometry(2.2, 0.24, 55.5);
  const sw1 = new THREE.Mesh(sw1Geo, sidewalkTopMat);
  sw1.position.set(-5.9, 0.12, -19.75);
  sw1.receiveShadow = true;
  sw1.castShadow = true;
  const sw1FaceGeo = new THREE.BoxGeometry(0.14, 0.25, 55.5);
  const sw1Face = new THREE.Mesh(sw1FaceGeo, curbMat);
  sw1Face.position.set(-4.82, 0.125, -19.75);
  group.add(sw1, sw1Face);
  geos.push(sw1Geo, sw1FaceGeo);

  // Trimmed lush green border hedge along left sidewalk (matching reference video)
  const hedgeLGeo = new THREE.BoxGeometry(0.95, 0.56, 48);
  const hedgeL = new THREE.Mesh(hedgeLGeo, hedgeBorderMat);
  hedgeL.position.set(-6.5, 0.5, -19);
  hedgeL.castShadow = true;
  hedgeL.receiveShadow = true;
  const hedgeLTopGeo = new THREE.BoxGeometry(0.75, 0.14, 47.6);
  const hedgeLTop = new THREE.Mesh(hedgeLTopGeo, hedgeBrightMat);
  hedgeLTop.position.set(-6.5, 0.8, -19);
  group.add(hedgeL, hedgeLTop);
  geos.push(hedgeLGeo, hedgeLTopGeo);

  // Left sidewalk segment 2 (after ramp Z = -56.5 to Z = -82)
  const sw2Geo = new THREE.BoxGeometry(2.2, 0.24, 25.5);
  const sw2 = new THREE.Mesh(sw2Geo, sidewalkTopMat);
  sw2.position.set(-5.9, 0.12, -69.25);
  sw2.receiveShadow = true;
  sw2.castShadow = true;
  const sw2FaceGeo = new THREE.BoxGeometry(0.14, 0.25, 25.5);
  const sw2Face = new THREE.Mesh(sw2FaceGeo, curbMat);
  sw2Face.position.set(-4.82, 0.125, -69.25);
  group.add(sw2, sw2Face);
  geos.push(sw2Geo, sw2FaceGeo);

  // Right black-and-white striped curb along Play Ground
  const rcGeo = new THREE.BoxGeometry(1.1, 0.22, 96);
  const rightCurb = new THREE.Mesh(rcGeo, sidewalkTopMat);
  rightCurb.position.set(5.35, 0.11, -34);
  rightCurb.receiveShadow = true;
  const rcFaceGeo = new THREE.BoxGeometry(0.14, 0.24, 96);
  const rcFace = new THREE.Mesh(rcFaceGeo, curbMat);
  rcFace.position.set(4.82, 0.12, -34);
  group.add(rightCurb, rcFace);
  geos.push(rcGeo, rcFaceGeo);

  // Right trimmed border hedge along Play Ground edge
  const hedgeRGeo = new THREE.BoxGeometry(0.85, 0.52, 86);
  const hedgeR = new THREE.Mesh(hedgeRGeo, hedgeBorderMat);
  hedgeR.position.set(6.0, 0.44, -34);
  hedgeR.castShadow = true;
  group.add(hedgeR);
  geos.push(hedgeRGeo);

  // Red brick/concrete electrical pillar boxes on left curb (00:34 & 00:42)
  const elecBoxMat = new THREE.MeshStandardMaterial({ color: 0xb4533c, roughness: 0.78 });
  const elecDoorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.5 });
  const poleMetalMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.45, metalness: 0.7 });
  mats.push(elecBoxMat, elecDoorMat, poleMetalMat);

  const boxGeo = new THREE.BoxGeometry(0.68, 0.96, 0.56);
  const doorGeo = new THREE.BoxGeometry(0.46, 0.56, 0.04);
  const lampPoleGeo = new THREE.CylinderGeometry(0.06, 0.08, 6.2, 8);
  geos.push(boxGeo, doorGeo, lampPoleGeo);

  for (const bz of [-33.5, -42.2]) {
    const eb = new THREE.Mesh(boxGeo, elecBoxMat);
    eb.position.set(-5.15, 0.72, bz);
    eb.castShadow = true;
    const door = new THREE.Mesh(doorGeo, elecDoorMat);
    door.position.set(-4.81, 0.74, bz);
    const lp = new THREE.Mesh(lampPoleGeo, poleMetalMat);
    lp.position.set(-5.25, 3.1, bz - 0.5);
    lp.castShadow = true;
    group.add(eb, door, lp);
  }

  // ---------- MAIN ENTRANCE GATE (ashlar stone pillars + wrought iron + AIT sandstone arch matching reference video) ----------
  const gateStoneMat = new THREE.MeshStandardMaterial({ map: stoneBrickTex, roughness: 0.85, metalness: 0.04 });
  const gateCreamMat = new THREE.MeshStandardMaterial({ color: 0xf1d6a2, roughness: 0.65, metalness: 0.05 });
  const gateArchFaceMat = new THREE.MeshStandardMaterial({ map: mainGateArchTex, roughness: 0.58, metalness: 0.05 });
  const gateGoldMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.3, metalness: 0.72 });
  const ironGateMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.75 });
  mats.push(gateStoneMat, gateCreamMat, gateArchFaceMat, gateGoldMat, ironGateMat);

  const pillarGeo = new THREE.BoxGeometry(1.55, 6.3, 1.55);
  const capGeo = new THREE.BoxGeometry(1.85, 0.38, 1.85);
  const lintelGeo = new THREE.BoxGeometry(14.8, 1.45, 1.4);
  const archSignGeo = new THREE.PlaneGeometry(13.6, 1.32);
  const crestGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.32, 24);
  crestGeo.rotateX(Math.PI / 2);
  const sideBarGeo = new THREE.CylinderGeometry(0.035, 0.035, 2.75, 6);
  geos.push(pillarGeo, capGeo, lintelGeo, archSignGeo, crestGeo, sideBarGeo);

  const pLeft = new THREE.Mesh(pillarGeo, gateStoneMat);
  pLeft.position.set(-6.1, 3.15, 3.2);
  pLeft.castShadow = true;
  const pLeftCap = new THREE.Mesh(capGeo, gateCreamMat);
  pLeftCap.position.set(-6.1, 6.3, 3.2);

  const pRight = new THREE.Mesh(pillarGeo, gateStoneMat);
  pRight.position.set(6.1, 3.15, 3.2);
  pRight.castShadow = true;
  const pRightCap = new THREE.Mesh(capGeo, gateCreamMat);
  pRightCap.position.set(6.1, 6.3, 3.2);

  const lintel = new THREE.Mesh(lintelGeo, gateCreamMat);
  lintel.position.set(0, 6.85, 3.2);
  lintel.castShadow = true;

  const archFront = new THREE.Mesh(archSignGeo, gateArchFaceMat);
  archFront.position.set(0, 6.85, 3.92);
  const archBack = new THREE.Mesh(archSignGeo, gateArchFaceMat);
  archBack.position.set(0, 6.85, 2.48);
  archBack.rotation.y = Math.PI;

  const crest = new THREE.Mesh(crestGeo, gateGoldMat);
  crest.position.set(0, 8.15, 3.2);
  crest.castShadow = true;
  group.add(pLeft, pLeftCap, pRight, pRightCap, lintel, archFront, archBack, crest);

  // Decorative wrought-iron side wings flanking both Main Gate pillars
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const bx = side * (7.25 + i * 0.42);
      const bar = new THREE.Mesh(sideBarGeo, ironGateMat);
      bar.position.set(bx, 1.4, 3.2);
      group.add(bar);
    }
    const outerP = new THREE.Mesh(pillarGeo, gateStoneMat);
    outerP.scale.set(0.75, 0.56, 0.75);
    outerP.position.set(side * 9.8, 1.76, 3.2);
    group.add(outerP);
  }

  // ---------- SIGNBOARDS (EXACT VIDEO POSITIONS) ----------
  // Blue Kannada stadium sign on RIGHT (00:00–00:04)
  const kannadaSign = buildSignboard(kannadaSignTex, 4.1, 1.25, 2.7, 0x334155, true, geos, mats);
  kannadaSign.position.set(7.6, 0, -7.8);
  kannadaSign.rotation.y = -0.28;
  group.add(kannadaSign);

  // Red/Maroon National Level signboard on RIGHT (00:00–00:13)
  const maroonSign = buildSignboard(maroonBoardTex, 3.6, 1.95, 3.2, 0x7f1d1d, true, geos, mats);
  maroonSign.position.set(7.9, 0, -12.8);
  maroonSign.rotation.y = -0.35;
  group.add(maroonSign);

  // Red SPEED LIMIT 20 KM sign on LEFT (00:02)
  const speedSign = buildSignboard(speedLimitTex, 1.05, 1.05, 2.55, 0x1e293b, false, geos, mats);
  speedSign.position.set(-5.6, 0, -6.2);
  speedSign.rotation.y = 0.2;
  group.add(speedSign);

  // Green directional board under left trees (00:07)
  const greenSign = buildSignboard(greenDirSignTex, 1.65, 0.72, 2.35, 0x1f2937, false, geos, mats);
  greenSign.position.set(-5.9, 0, -13.2);
  greenSign.rotation.y = 0.26;
  group.add(greenSign);

  // Round red-white sign on right curb beside Play Ground (00:28–00:31)
  const stopDiscGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.05, 24);
  stopDiscGeo.rotateX(Math.PI / 2);
  const stopPostGeo = new THREE.CylinderGeometry(0.04, 0.05, 2.2, 8);
  const stopFaceMat = new THREE.MeshStandardMaterial({ map: stopRoundTex, roughness: 0.45 });
  geos.push(stopDiscGeo, stopPostGeo);
  mats.push(stopFaceMat);
  const stopPost = new THREE.Mesh(stopPostGeo, poleMetalMat);
  stopPost.position.set(6.1, 1.1, -30.5);
  const stopDisc = new THREE.Mesh(stopDiscGeo, stopFaceMat);
  stopDisc.position.set(6.1, 2.1, -30.48);
  group.add(stopPost, stopDisc);

  // Concrete planter/well ring on right side near playground (00:28–00:39)
  const wellGeo = new THREE.CylinderGeometry(1.15, 1.2, 0.95, 20);
  const wellMat = new THREE.MeshStandardMaterial({ color: 0x9c6c4d, roughness: 0.9 });
  geos.push(wellGeo);
  mats.push(wellMat);
  const well = new THREE.Mesh(wellGeo, wellMat);
  well.position.set(9.2, 0.47, -34.2);
  well.castShadow = true;
  well.receiveShadow = true;
  group.add(well);

  // Prominent white/red-bordered STUDENTS VEHICLE PARKING left-arrow signboard (00:50–00:56)
  const parkingSign = buildSignboard(parkingSignTex, 2.05, 1.05, 2.55, 0x334155, false, geos, mats);
  parkingSign.position.set(-6.9, 0.2, -57.2);
  parkingSign.rotation.y = 0.2;
  group.add(parkingSign);

  // Bright blue plastic dustbin right next to parking sign (00:50–00:56)
  const binGeo = new THREE.CylinderGeometry(0.28, 0.24, 0.82, 14);
  const binMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35, metalness: 0.1 });
  geos.push(binGeo);
  mats.push(binMat);
  const dustbin = new THREE.Mesh(binGeo, binMat);
  dustbin.position.set(-5.95, 0.56, -56.9);
  dustbin.castShadow = true;
  group.add(dustbin);

  // ---------- SECURITY BARRIER & BLUE BOOTH STRAIGHT AHEAD ON ROUTE 1 (Z = -68) ----------
  const barMat = new THREE.MeshStandardMaterial({ map: barrierTex, roughness: 0.42, metalness: 0.25 });
  const barGeo = new THREE.BoxGeometry(3.0, 0.26, 0.12);
  const legGeo = new THREE.BoxGeometry(0.14, 1.05, 0.5);
  geos.push(barGeo, legGeo);
  mats.push(barMat);
  for (const bx of [-3.3, 3.3]) {
    const bBar = new THREE.Mesh(barGeo, barMat);
    bBar.position.set(bx, 0.85, -67.5);
    bBar.castShadow = true;
    const legL = new THREE.Mesh(legGeo, poleMetalMat);
    legL.position.set(bx - 1.25, 0.52, -67.5);
    const legR = new THREE.Mesh(legGeo, poleMetalMat);
    legR.position.set(bx + 1.25, 0.52, -67.5);
    group.add(bBar, legL, legR);
  }
  const boothGeo = new THREE.BoxGeometry(2.1, 2.5, 2.1);
  const boothMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.48 });
  geos.push(boothGeo);
  mats.push(boothMat);
  const booth = new THREE.Mesh(boothGeo, boothMat);
  booth.position.set(6.8, 1.25, -67.0);
  booth.castShadow = true;
  group.add(booth);

  // ---------- PATH 1: CONCRETE RAMP & INTERLOCKING WAVY PAVER PARKING LOT ----------
  const rampGeo = new THREE.BoxGeometry(4.9, 0.24, 9.0);
  const rampMat = new THREE.MeshStandardMaterial({ color: 0xb9b8b0, roughness: 0.9 });
  geos.push(rampGeo);
  mats.push(rampMat);
  const ramp = new THREE.Mesh(rampGeo, rampMat);
  ramp.position.set(-7.1, 0.04, -52.0);
  ramp.rotation.z = -0.045;
  ramp.receiveShadow = true;
  group.add(ramp);

  // Parking lot wavy paver block courtyard
  const lotGeo = new THREE.PlaneGeometry(40, 32);
  const lotMat = new THREE.MeshStandardMaterial({
    map: paverTex,
    roughness: 0.86,
    metalness: 0.02,
  });
  geos.push(lotGeo);
  mats.push(lotMat);
  const parkingLot = new THREE.Mesh(lotGeo, lotMat);
  parkingLot.rotation.x = -Math.PI / 2;
  parkingLot.position.set(-29.2, 0.16, -54.5);
  parkingLot.receiveShadow = true;
  group.add(parkingLot);

  // Concrete kerb planter divider separating two-wheeler bay from silver car lane (01:08–01:10)
  const islandGeo = new THREE.BoxGeometry(10.5, 0.24, 1.8);
  const islandTopGeo = new THREE.BoxGeometry(10.1, 0.1, 1.4);
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x3b6e28, roughness: 0.9 });
  geos.push(islandGeo, islandTopGeo);
  mats.push(hedgeMat);
  const island = new THREE.Mesh(islandGeo, curbMat);
  island.position.set(-19.5, 0.26, -58.8);
  const islandTop = new THREE.Mesh(islandTopGeo, hedgeMat);
  islandTop.position.set(-19.5, 0.42, -58.8);
  group.add(island, islandTop);

  // Red-and-white banded palm trunks lining the parking entrance (00:52 & 01:10)
  const bandedMat = new THREE.MeshStandardMaterial({ map: bandedTrunkTex, roughness: 0.82 });
  const upperPalmMat = new THREE.MeshStandardMaterial({ color: 0x8b8478, roughness: 0.92 });
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x3f6e29, roughness: 0.82 });
  mats.push(bandedMat, upperPalmMat, frondMat);

  for (const [px, pz, ph] of [
    [-8.8, -56.4, 7.6],
    [-8.8, -52.2, 7.4],
    [-8.8, -48.2, 7.2],
    [-16.0, -58.8, 7.4],
  ]) {
    const palm = buildBandedPalm(ph, bandedMat, upperPalmMat, frondMat, geos);
    palm.position.set(px, 0.16, pz);
    registerSway(palm, 0.032);
    group.add(palm);
  }

  // Scattered fallen golden leaves along left curb near utility box & ramp (matches 00:44 frame)
  const leafGeo = new THREE.PlaneGeometry(0.18, 0.12);
  leafGeo.rotateX(-Math.PI / 2);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xc29248, roughness: 0.9, side: THREE.DoubleSide });
  geos.push(leafGeo);
  mats.push(leafMat);
  const leafCount = 90;
  const fallenLeaves = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  const tmpLeafObj = new THREE.Object3D();
  for (let i = 0; i < leafCount; i++) {
    tmpLeafObj.position.set(-4.6 + rand() * 1.4, 0.025, -4.0 - rand() * 48.0);
    tmpLeafObj.rotation.set(0, rand() * Math.PI * 2, 0);
    tmpLeafObj.scale.setScalar(0.7 + rand() * 1.1);
    tmpLeafObj.updateMatrix();
    fallenLeaves.setMatrixAt(i, tmpLeafObj.matrix);
  }
  fallenLeaves.instanceMatrix.needsUpdate = true;
  fallenLeaves.computeBoundingSphere();
  group.add(fallenLeaves);

  // Parked motorcycles & scooters in realistic parallel facing rows inside lot (00:58–01:14)
  const wheelGeo = new THREE.TorusGeometry(0.24, 0.065, 8, 16);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.92 });
  const bikeMetalMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.35, metalness: 0.78 });
  const bikeSeatMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.78 });
  geos.push(wheelGeo);
  mats.push(tireMat, bikeMetalMat, bikeSeatMat);

  const bikeColors = [0x111827, 0x374151, 0x991b1b, 0x1d4ed8, 0xd1d5db, 0x0f766e, 0x4b5563, 0xf8fafc];
  const rowConfigs: Array<{ z: number; startX: number; endX: number; stepX: number; facing: number }> = [
    { z: -47.0, startX: -12.5, endX: -39.5, stepX: -1.45, facing: 0 },
    { z: -49.2, startX: -19.5, endX: -39.5, stepX: -1.45, facing: Math.PI },
    { z: -55.8, startX: -27.0, endX: -41.0, stepX: -1.45, facing: 0 },
    { z: -63.0, startX: -27.5, endX: -41.5, stepX: -1.45, facing: Math.PI },
  ];
  for (const row of rowConfigs) {
    for (let x = row.startX; x >= row.endX; x += row.stepX) {
      if (rand() < 0.1) continue;
      const color = bikeColors[Math.floor(rand() * bikeColors.length)];
      const scooter = rand() > 0.45;
      const bike = buildTwoWheeler(color, scooter, wheelGeo, tireMat, bikeMetalMat, bikeSeatMat, geos, mats);
      bike.position.set(x + (rand() - 0.5) * 0.18, 0.16, row.z + (rand() - 0.5) * 0.2);
      bike.rotation.y = row.facing + (rand() - 0.5) * 0.14;
      group.add(bike);
    }
  }

  // Silver sedan parked in adjacent car lane behind planter island + sandy back car row (frame 68s)
  const sandyBackGeo = new THREE.PlaneGeometry(36, 12);
  const sandyBackMat = new THREE.MeshStandardMaterial({ color: 0xcab293, roughness: 0.96 });
  geos.push(sandyBackGeo);
  mats.push(sandyBackMat);
  const sandyBack = new THREE.Mesh(sandyBackGeo, sandyBackMat);
  sandyBack.rotation.x = -Math.PI / 2;
  sandyBack.position.set(-34, 0.17, -69);
  sandyBack.receiveShadow = true;
  group.add(sandyBack);

  const sedan = buildParkedSedan(geos, mats);
  sedan.position.set(-20.2, 0.16, -63.5);
  sedan.rotation.y = 0.04;
  group.add(sedan);

  // Additional parked cars behind the two-wheeler rows matching frame 01:08
  for (const [cx, cz, ry] of [
    [-30.5, -69.5, 0.08],
    [-35.0, -69.2, -0.05],
    [-39.2, -68.8, 0.03],
  ]) {
    const parked = buildParkedSedan(geos, mats);
    parked.position.set(cx, 0.18, cz);
    parked.rotation.y = ry;
    group.add(parked);
  }

  // Two animated college students walking down the right edge of Route 1 (matches frames 01s & 12s)
  const animatedWalkers: Array<{
    group: THREE.Group;
    leftLeg: THREE.Mesh;
    rightLeg: THREE.Mesh;
    baseX: number;
    baseZ: number;
    offset: number;
  }> = [];
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68642, roughness: 0.85 });
  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.92 });
  const shirtWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.8 });
  const coatDarkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
  const headGeo = new THREE.SphereGeometry(0.16, 10, 10);
  const torsoGeo = new THREE.BoxGeometry(0.38, 0.56, 0.22);
  const legGeoW = new THREE.BoxGeometry(0.13, 0.72, 0.14);
  legGeoW.translate(0, -0.36, 0);
  geos.push(headGeo, torsoGeo, legGeoW);
  mats.push(skinMat, trouserMat, hairMat, shirtWhiteMat, coatDarkMat);

  for (const [wx, wz, topMat, off] of [
    [2.1, -11.5, shirtWhiteMat, 0],
    [2.85, -11.8, coatDarkMat, 1.5],
  ] as const) {
    const walker = new THREE.Group();
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 1.48;
    head.castShadow = true;
    const hair = new THREE.Mesh(headGeo, hairMat);
    hair.position.set(0, 1.52, -0.02);
    hair.scale.setScalar(1.03);
    const torso = new THREE.Mesh(torsoGeo, topMat);
    torso.position.y = 1.04;
    torso.castShadow = true;
    const legL = new THREE.Mesh(legGeoW, trouserMat);
    legL.position.set(-0.1, 0.72, 0);
    legL.castShadow = true;
    const legR = new THREE.Mesh(legGeoW, trouserMat);
    legR.position.set(0.1, 0.72, 0);
    legR.castShadow = true;
    walker.add(head, hair, torso, legL, legR);
    walker.position.set(wx, 0, wz);
    group.add(walker);
    animatedWalkers.push({ group: walker, leftLeg: legL, rightLeg: legR, baseX: wx, baseZ: wz, offset: off });
  }

  // ---------- TREES & SHRUBS (LEFT CANOPY + PLAY GROUND BORDER + PARKING BACKDROP) ----------
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
  const canopyMats = [
    new THREE.MeshStandardMaterial({ color: 0x3f6e29, roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ color: 0x4f7f31, roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: 0x2f5a21, roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: 0x5e8a38, roughness: 0.82 }),
  ];
  mats.push(trunkMat, ...canopyMats);

  // Left sidewalk shade trees casting dappled shadows across the asphalt road
  for (const [tx, tz, ts] of [
    [-7.8, -4, 1.08],
    [-8.4, -11, 1.2],
    [-7.6, -18, 1.18],
    [-7.5, -25, 1.3],
    [-7.4, -32, 1.22],
    [-7.8, -39, 1.15],
    [-8.0, -62, 1.12],
    [-8.2, -70, 1.16],
    [-16.0, -42.5, 1.18],
    [-25.0, -42.2, 1.22],
    [-35.0, -42.5, 1.2],
    // Arching outer road avenue ahead beyond security barrier (wide open road to Junction 1)
    [-8.2, -78, 1.25],
    [9.4, -76, 1.2],
    [-9.5, -86, 1.22],
  ]) {
    const tree = buildShadeTree(ts, rand, trunkMat, canopyMats, geos);
    tree.position.set(tx, 0, tz);
    registerSway(tree, 0.02);
    group.add(tree);
  }

  // Right side trees along Play Ground edge (sparse near start to show open sunny field, denser near barrier)
  for (const [tx, tz, ts] of [
    [9.5, -6, 1.05],
    [13.0, -14, 1.02],
    [10.2, -23, 0.98],
    [11.4, -44, 1.18],
    [10.2, -55, 1.2],
    [9.8, -66, 1.15],
  ]) {
    const tree = buildShadeTree(ts, rand, trunkMat, canopyMats, geos);
    tree.position.set(tx, 0, tz);
    registerSway(tree, 0.02);
    group.add(tree);
  }

  // Natural perimeter treeline framing the far horizon (no empty world edges!)
  const treelineCoords: Array<[number, number, number]> = [
    [-55, -56, 1.35],
    [-55, -74, 1.45],
    [-30, -82, 1.3],
    [-18, -80, 1.28],
    [22, -78, 1.32],
    [36, -74, 1.4],
    [52, -46, 1.35],
    [60, -28, 1.3],
    [62, -10, 1.25],
    [-22, -16, 1.3],
    [-28, -28, 1.28],
  ];
  for (const [tx, tz, ts] of treelineCoords) {
    const tree = buildShadeTree(ts, rand, trunkMat, canopyMats, geos);
    tree.position.set(tx, 0, tz);
    group.add(tree);
  }

  // Subtle overhead electric utility cable crossing near barrier (seen in 00:44 frame)
  const wireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-5.2, 6.2, -43),
    new THREE.Vector3(0, 5.7, -50),
    new THREE.Vector3(6.2, 6.1, -56),
  ]);
  const wireGeo = new THREE.TubeGeometry(wireCurve, 18, 0.025, 4, false);
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
  group.add(new THREE.Mesh(wireGeo, wireMat));
  geos.push(wireGeo);
  mats.push(wireMat);

  // Distant pink/terracotta multi-story AIT Admin-style building with realistic window grid & cream bands
  const terraWallMat = new THREE.MeshStandardMaterial({ map: adminFacadeTex, roughness: 0.72 });
  const terraTrimMat = new THREE.MeshStandardMaterial({ color: 0x9b4f3d, roughness: 0.68 });
  const aitRoofTex = makeCanvasTexture(
    256,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#efe5db';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#7f1d1d';
      ctx.font = 'bold 44px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AIT', w / 2, h / 2 + 2);
    },
    maxAniso,
    1,
    1,
    texs,
  );
  const aitRoofMat = new THREE.MeshStandardMaterial({ map: aitRoofTex, roughness: 0.55 });
  mats.push(terraWallMat, terraTrimMat, aitRoofMat);

  const bldgGeo = new THREE.BoxGeometry(28, 13.5, 10);
  const parapetGeo = new THREE.BoxGeometry(28.6, 0.9, 10.6);
  const aitSignGeo = new THREE.PlaneGeometry(7.2, 1.8);
  geos.push(bldgGeo, parapetGeo, aitSignGeo);

  const pinkBldg = new THREE.Mesh(bldgGeo, terraWallMat);
  pinkBldg.position.set(-46, 6.75, -64);
  pinkBldg.rotation.y = 0.22;
  pinkBldg.castShadow = true;
  pinkBldg.receiveShadow = true;
  const pinkRoof = new THREE.Mesh(parapetGeo, terraTrimMat);
  pinkRoof.position.set(-46, 13.6, -64);
  pinkRoof.rotation.y = 0.22;
  const aitRoofSign = new THREE.Mesh(aitSignGeo, aitRoofMat);
  aitRoofSign.position.set(-44.8, 14.9, -58.9);
  aitRoofSign.rotation.y = 0.22;
  group.add(pinkBldg, pinkRoof, aitRoofSign);

  // Distant cream/white building visible across the open Play Ground (00:28–00:39)
  const creamBldgMat = new THREE.MeshStandardMaterial({ color: 0xe7e2d5, roughness: 0.82 });
  mats.push(creamBldgMat);
  const farBldgGeo = new THREE.BoxGeometry(22, 10, 11);
  geos.push(farBldgGeo);
  const farBldg = new THREE.Mesh(farBldgGeo, creamBldgMat);
  farBldg.position.set(54, 5, -56);
  farBldg.rotation.y = -0.35;
  group.add(farBldg);

  // ---------- SMOOTH ANIMATED ROUTE CURVES (FORWARD, REVERSE, PATH 1 FOCUS) ----------
  const forwardPts = [
    new THREE.Vector3(-1.8, 0.14, 0.5),   // Main Entrance Gate
    new THREE.Vector3(-1.8, 0.14, -12),   // Past Kannada & Speed Limit 20 signs
    new THREE.Vector3(-1.8, 0.14, -28),   // Over crosswalk rumble strip & yellow studs
    new THREE.Vector3(-1.8, 0.14, -42),   // Past red utility box
    new THREE.Vector3(-2.6, 0.14, -49.2), // Beginning Path 1 left turn
    new THREE.Vector3(-6.8, 0.22, -52.0), // Concrete ramp beside parking signboard
    new THREE.Vector3(-14.5, 0.28, -52.4),// Entering wavy paver courtyard
    new THREE.Vector3(-24.5, 0.28, -52.4),// Inside Two-Wheeler Parking bay
  ];
  const forwardCurve = new THREE.CatmullRomCurve3(forwardPts, false, 'centripetal', 0.35);

  const reversePts = [...forwardPts].reverse().map((p) => p.clone());
  // Keep walking right/left realistic on exit without clipping
  reversePts[reversePts.length - 1].x = 1.6;
  reversePts[reversePts.length - 2].x = 1.6;
  reversePts[reversePts.length - 3].x = 1.6;
  const reverseCurve = new THREE.CatmullRomCurve3(reversePts, false, 'centripetal', 0.35);

  const path1Curve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-2.0, 0.14, -37),
      new THREE.Vector3(-2.0, 0.14, -45),
      new THREE.Vector3(-3.0, 0.14, -49.8),
      new THREE.Vector3(-7.0, 0.22, -52.0),
      new THREE.Vector3(-14.5, 0.28, -52.4),
      new THREE.Vector3(-24.5, 0.28, -52.4),
    ],
    false,
    'centripetal',
    0.35,
  );

  // Subtle white guide ribbon + Google Maps #1A73E8 blue dotted path on ground
  const dotGeo = new THREE.SphereGeometry(0.2, 10, 10);
  const dotMat = new THREE.MeshStandardMaterial({
    color: 0x1a73e8,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  geos.push(dotGeo);
  mats.push(dotMat);
  const dotCount = 64;
  const routeDots = new THREE.InstancedMesh(dotGeo, dotMat, dotCount);
  routeDots.frustumCulled = false;
  group.add(routeDots);

  // Sleek animated directional chevron hovering cleanly along the path ahead of camera
  const chevronArrow = new THREE.Group();
  const arrowMat = new THREE.MeshStandardMaterial({
    color: 0x1a73e8,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });
  const rimMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const coneGeo = new THREE.ConeGeometry(0.45, 1.05, 12);
  coneGeo.rotateX(Math.PI / 2);
  const ringGeo = new THREE.TorusGeometry(0.58, 0.06, 8, 22);
  ringGeo.rotateX(Math.PI / 2);
  geos.push(coneGeo, ringGeo);
  mats.push(arrowMat, rimMat);

  const arrowCone = new THREE.Mesh(coneGeo, arrowMat);
  arrowCone.position.y = 0.55;
  const arrowRing = new THREE.Mesh(ringGeo, rimMat);
  arrowRing.position.y = 0.14;
  chevronArrow.add(arrowCone, arrowRing);
  group.add(chevronArrow);

  // Connected extension: past AIT barriers -> Junction 1 -> Right turn -> Adichunchanagiri Polytechnic / AIBM / Staff 4W
  const polyExt = buildPolytechnicExtension(maxAniso, rand, asphaltTex, dappleTex);
  group.add(polyExt.group);
  swayList.push(...polyExt.swayingCanopies);

  // Connected extension: Junction 1 -> Left turn -> West boulevard -> Stone-slab garden walkway -> D-Block (AIT Main Building)
  const dBlockExt = buildDBlockExtension(maxAniso, rand, asphaltTex, dappleTex);
  group.add(dBlockExt.group);
  swayList.push(...dBlockExt.swayingCanopies);

  // Connected extension: continued West boulevard beyond D-Block -> BGS Block II -> C-Block / Administrative Plaza
  const bgs2Ext = buildBgs2Extension(maxAniso, rand, asphaltTex, dappleTex);
  group.add(bgs2Ext.group);
  swayList.push(...bgs2Ext.swayingCanopies);

  // Connected extension: Canteen footbridge -> green-glass E-Block atrium (serving B-Block & C-Block inside)
  const eBlockExt = buildEBlockExtension(maxAniso, rand);
  group.add(eBlockExt.group);
  swayList.push(...eBlockExt.swayingCanopies);

  // Alternate corridor: D-Block -> Junction 2 (opposite Canteen footbridge, beside E-Block)
  const jct2Ext = buildJunction2Extension(maxAniso, rand, asphaltTex);
  group.add(jct2Ext.group);
  swayList.push(...jct2Ext.swayingCanopies);

  // Extension: Junction 2 (E-Block atrium) -> BGS Block I (blue glass + red stairs) -> A-Block & Mechanical rotunda
  const aBlockExt = buildABlockExtension(maxAniso, rand);
  group.add(aBlockExt.group);
  swayList.push(...aBlockExt.swayingCanopies);

  // Extension: BGS Block I -> royal palm median fork -> shaded ashoka avenue -> Central Library porch
  const libExt = buildLibraryExtension(maxAniso, rand, asphaltTex);
  group.add(libExt.group);
  swayList.push(...libExt.swayingCanopies);

  // Extension: BGS Block I / Junction 2 Roundabout (RA) -> right path -> MILK POINT -> S.T.N Amphitheatre arch
  const amphiExt = buildAmphitheaterExtension(maxAniso, rand, asphaltTex);
  group.add(amphiExt.group);
  swayList.push(...amphiExt.swayingCanopies);

  // Extension: Central Library -> Junction 3 Y-fork -> Boys Hostel I & II
  const jct3Ext = buildJunction3HostelExtension(maxAniso, rand, asphaltTex);
  group.add(jct3Ext.group);
  swayList.push(...jct3Ext.swayingCanopies);

  // Extension: Junction 3 (Boys Hostel fork) -> ISE Wing & Amphitheatre Lawn -> Administrative Block
  const jct3AdminExt = buildJct3AdminExtension(maxAniso, rand, asphaltTex);
  group.add(jct3AdminExt.group);
  swayList.push(...jct3AdminExt.swayingCanopies);

  // Extension: Junction 2 (BGS Block I) -> direct royal palm boulevard -> Administrative Block
  const jct2AdminExt = buildJct2AdminDirectExtension(maxAniso, rand, asphaltTex);
  group.add(jct2AdminExt.group);
  swayList.push(...jct2AdminExt.swayingCanopies);

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
    polyExt.dispose();
    dBlockExt.dispose();
    bgs2Ext.dispose();
    eBlockExt.dispose();
    jct2Ext.dispose();
    aBlockExt.dispose();
    libExt.dispose();
    amphiExt.dispose();
    jct3Ext.dispose();
    jct3AdminExt.dispose();
    jct2AdminExt.dispose();
  };

  return {
    group,
    forwardCurve,
    reverseCurve,
    path1Curve,
    junction1Curve: polyExt.junction1Curve,
    polytechnicCurve: polyExt.polytechnicCurve,
    entranceToPolytechnicCurve: polyExt.entranceToPolytechnicCurve,
    aibmCurve: polyExt.aibmCurve,
    entranceToAibmCurve: polyExt.entranceToAibmCurve,
    staffParkingCurve: polyExt.staffParkingCurve,
    entranceToStaffParkingCurve: polyExt.entranceToStaffParkingCurve,
    dBlockCurve: dBlockExt.dBlockCurve,
    entranceToDBlockCurve: dBlockExt.entranceToDBlockCurve,
    bgs2Curve: bgs2Ext.bgs2Curve,
    entranceToBgs2Curve: bgs2Ext.entranceToBgs2Curve,
    eBlockCurve: eBlockExt.eBlockCurve,
    entranceToEBlockCurve: eBlockExt.entranceToEBlockCurve,
    dBlockToJunction2Curve: jct2Ext.dBlockToJunction2Curve,
    jct2ToABlockCurve: aBlockExt.jct2ToABlockCurve,
    jct2ToBgs1Curve: aBlockExt.jct2ToBgs1Curve,
    bgs1ToLibraryCurve: libExt.bgs1ToLibraryCurve,
    bgs1ToAmphitheaterCurve: amphiExt.bgs1ToAmphitheaterCurve,
    bgs1ToJct3HostelCurve: jct3Ext.bgs1ToJct3HostelCurve,
    jct3ToAdminCurve: jct3AdminExt.jct3ToAdminCurve,
    jct2ToAdminCurve: jct2AdminExt.jct2ToAdminCurve,
    routeDots,
    chevronArrow,
    animatedWalkers,
    swayingCanopies: swayList,
    dispose,
  };
}
