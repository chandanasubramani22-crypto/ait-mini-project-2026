import * as THREE from 'three';

export interface EBlockExtensionResult {
  group: THREE.Group;
  eBlockCurve: THREE.CatmullRomCurve3;
  entranceToEBlockCurve: THREE.CatmullRomCurve3;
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
 * Adds the Canteen footbridge (sunburst tiles, green dustbin, white/maroon pillars,
 * curved black arched railings, wooden-glass Canteen doorway) and the iconic E-Block
 * green-tinted glass atrium entrance (also serving B-Block & C-Block inside) connected
 * directly to the BGS Block II west boulevard intersection.
 */
export function buildEBlockExtension(
  maxAniso: number,
  rand: () => number,
): EBlockExtensionResult {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const swayList: Array<{ obj: THREE.Object3D; baseRotZ: number; phase: number; amp: number }> = [];

  // ---------- PROCEDURAL TEXTURES ----------
  const sunburstTileTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#b99c92';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(72, 54, 48, 0.5)';
      ctx.lineWidth = 3;
      const cx = w / 2;
      const cy = h / 2;
      for (const r of [24, 52, 82, 114]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18);
        ctx.lineTo(cx + Math.cos(a) * 124, cy + Math.sin(a) * 124);
        ctx.stroke();
      }
    },
    maxAniso,
    2,
    8,
    texs,
  );

  const eBlockBannerTex = makeCanvasTex(
    512,
    110,
    (ctx, w, h) => {
      ctx.fillStyle = '#0f3c5c';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('E-BLOCK (B & C BLOCK INSIDE)', w / 2, h / 2);
    },
    maxAniso,
    1,
    1,
    texs,
  );

  // ---------- MATERIALS ----------
  const bridgeTileMat = new THREE.MeshStandardMaterial({ map: sunburstTileTex, roughness: 0.86 });
  const pillarWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72 });
  const maroonBaseMat = new THREE.MeshStandardMaterial({ color: 0x7f1d28, roughness: 0.75 });
  const archMetalMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45, metalness: 0.6 });
  const binGreenMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.45 });
  const canteenCreamMat = new THREE.MeshStandardMaterial({ color: 0xeadfce, roughness: 0.78 });
  const canteenDoorMat = new THREE.MeshStandardMaterial({ color: 0x7c3424, roughness: 0.55 });
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88 });
  const eWallCreamMat = new THREE.MeshStandardMaterial({ color: 0xe2ddd0, roughness: 0.75 });
  const eGreenGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e5c4e,
    roughness: 0.14,
    metalness: 0.55,
    clearcoat: 0.85,
  });
  const eDarkBaseMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.65 });
  const eMullionMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4, metalness: 0.7 });
  const eBannerMat = new THREE.MeshStandardMaterial({ map: eBlockBannerTex, roughness: 0.4 });
  const zebraMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.8,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const petalMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.85, side: THREE.DoubleSide });

  mats.push(
    bridgeTileMat, pillarWhiteMat, maroonBaseMat, archMetalMat, binGreenMat, canteenCreamMat,
    canteenDoorMat, stepMat, eWallCreamMat, eGreenGlassMat, eDarkBaseMat, eMullionMat, eBannerMat,
    zebraMat, petalMat,
  );

  // ---------- 1. CANTEEN FOOTBRIDGE (north of west boulevard at X = -182, Z = -114 .. -134) ----------
  const bridgeX = -182;
  const deckGeo = new THREE.BoxGeometry(5.2, 0.3, 21);
  const deck = new THREE.Mesh(deckGeo, bridgeTileMat);
  deck.position.set(bridgeX, 0.35, -124.5);
  deck.receiveShadow = true;
  group.add(deck);

  // Concrete ramp / approach steps at footbridge midpoint (matching frame 2:27)
  const bStepGeo = new THREE.BoxGeometry(5.2, 0.16, 0.55);
  for (let i = 0; i < 3; i++) {
    const st = new THREE.Mesh(bStepGeo, stepMat);
    st.position.set(bridgeX, 0.18 + i * 0.14, -120.0 - i * 0.45);
    st.receiveShadow = true;
    st.castShadow = true;
    group.add(st);
  }

  // Green dustbin at Canteen footbridge entrance (frame 2:22)
  const binGeo = new THREE.BoxGeometry(0.65, 0.95, 0.65);
  const bin = new THREE.Mesh(binGeo, binGreenMat);
  bin.position.set(bridgeX - 3.6, 0.48, -114.2);
  bin.castShadow = true;
  group.add(bin);

  // White pillars with maroon bases + curved black arched metal railings on both sides
  const pillarGeo = new THREE.BoxGeometry(0.45, 1.3, 0.45);
  const pBaseGeo = new THREE.BoxGeometry(0.48, 0.36, 0.48);
  const archGeo = new THREE.TorusGeometry(0.75, 0.045, 6, 16, Math.PI);
  archGeo.rotateY(Math.PI / 2);

  for (const side of [-2.45, 2.45]) {
    for (let pz = -115.5; pz >= -133.5; pz -= 4.5) {
      const pBase = new THREE.Mesh(pBaseGeo, maroonBaseMat);
      pBase.position.set(bridgeX + side, 0.66, pz);
      const pil = new THREE.Mesh(pillarGeo, pillarWhiteMat);
      pil.position.set(bridgeX + side, 1.48, pz);
      pil.castShadow = true;
      group.add(pBase, pil);

      if (pz > -133.5) {
        for (const az of [pz - 1.3, pz - 3.1]) {
          const ar = new THREE.Mesh(archGeo, archMetalMat);
          ar.position.set(bridgeX + side, 0.85, az);
          group.add(ar);
        }
      }
    }
  }

  // AIT Canteen entrance structure at north end of bridge (warm wooden/glass doorway)
  const cantBodyGeo = new THREE.BoxGeometry(10.5, 4.6, 5.5);
  const cantBody = new THREE.Mesh(cantBodyGeo, canteenCreamMat);
  cantBody.position.set(bridgeX, 2.5, -137.5);
  cantBody.castShadow = true;
  cantBody.receiveShadow = true;
  const cantDoorGeo = new THREE.BoxGeometry(3.4, 2.6, 0.35);
  const cantDoor = new THREE.Mesh(cantDoorGeo, canteenDoorMat);
  cantDoor.position.set(bridgeX, 1.7, -134.7);
  group.add(cantBody, cantDoor);

  geos.push(deckGeo, bStepGeo, binGeo, pillarGeo, pBaseGeo, archGeo, cantBodyGeo, cantDoorGeo);

  // ---------- 2. E-BLOCK BUILDING (GREEN GLASS ATRIUM) & ZEBRA CROSSWALK ----------
  // Positioned right beside C-Block Civil/AI&ML wing at X = -202, Z = -91 (facing +X/+Z intersection)
  const eX = -201;
  const eZ = -97;
  const eBaseGeo = new THREE.BoxGeometry(11.5, 1.2, 12.2);
  const eBase = new THREE.Mesh(eBaseGeo, eDarkBaseMat);
  eBase.position.set(eX, 0.6, eZ);
  group.add(eBase);

  const eRoofSlabGeo = new THREE.BoxGeometry(12.6, 0.9, 13.0);
  const eRoofSlab = new THREE.Mesh(eRoofSlabGeo, eWallCreamMat);
  eRoofSlab.position.set(eX, 8.6, eZ);
  eRoofSlab.castShadow = true;
  group.add(eRoofSlab);

  // Side concrete frame pillars & recessed dark entrance lobby
  const eFrameGeo = new THREE.BoxGeometry(1.4, 7.6, 12.2);
  const eFrameN = new THREE.Mesh(eFrameGeo, eWallCreamMat);
  eFrameN.position.set(eX, 4.4, eZ - 5.6);
  const eFrameS = new THREE.Mesh(eFrameGeo, eWallCreamMat);
  eFrameS.position.set(eX, 4.4, eZ + 5.6);
  const eBackGeo = new THREE.BoxGeometry(2.0, 7.6, 10.6);
  const eBack = new THREE.Mesh(eBackGeo, eDarkBaseMat);
  eBack.position.set(eX - 4.5, 4.4, eZ);
  group.add(eFrameN, eFrameS, eBack);

  // Wide steps leading up into E-Block (B & C Block Inside)
  const eStepGeo = new THREE.BoxGeometry(0.6, 0.16, 10.4);
  for (let i = 0; i < 4; i++) {
    const es = new THREE.Mesh(eStepGeo, stepMat);
    es.position.set(eX + 5.8 - i * 0.5, 0.12 + i * 0.16, eZ);
    es.receiveShadow = true;
    group.add(es);
  }

  // Iconic green-tinted curved/slanted upper glass atrium bay with vertical mullions (frame 2:38–2:44)
  const glassBayGeo = new THREE.BoxGeometry(0.45, 4.3, 10.2);
  const glassBay = new THREE.Mesh(glassBayGeo, eGreenGlassMat);
  glassBay.position.set(eX + 5.2, 6.2, eZ);
  glassBay.rotation.z = 0.08;
  group.add(glassBay);

  const mullionGeo = new THREE.BoxGeometry(0.55, 4.35, 0.12);
  for (let mz = eZ - 4.4; mz <= eZ + 4.4; mz += 1.45) {
    const mul = new THREE.Mesh(mullionGeo, eMullionMat);
    mul.position.set(eX + 5.26, 6.2, mz);
    mul.rotation.z = 0.08;
    group.add(mul);
  }

  // Clear banner identifying E-Block (B-Block & C-Block Inside)
  const eBannerGeo = new THREE.PlaneGeometry(8.6, 1.5);
  const eBanner = new THREE.Mesh(eBannerGeo, eBannerMat);
  eBanner.position.set(eX + 6.32, 8.6, eZ);
  eBanner.rotation.y = Math.PI / 2;
  group.add(eBanner);

  // Zebra crosswalk heading toward blue glass Administrative Block
  const zebraGeo = new THREE.PlaneGeometry(5.6, 0.45);
  for (let i = 0; i < 6; i++) {
    const zStripe = new THREE.Mesh(zebraGeo, zebraMat);
    zStripe.rotation.x = -Math.PI / 2;
    zStripe.position.set(-196.5, 0.025, -104.2 - i * 1.15);
    group.add(zStripe);
  }

  // Scattered bright orange Gulmohar flower petals on the road (frames 2:35–2:44)
  const petalGeo = new THREE.PlaneGeometry(0.28, 0.22);
  petalGeo.rotateX(-Math.PI / 2);
  const petals = new THREE.InstancedMesh(petalGeo, petalMat, 48);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 48; i++) {
    dummy.position.set(-178 - rand() * 19, 0.03, -98 - rand() * 15);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.65 + rand() * 0.9);
    dummy.updateMatrix();
    petals.setMatrixAt(i, dummy.matrix);
  }
  petals.instanceMatrix.needsUpdate = true;
  petals.computeBoundingSphere();
  group.add(petals);

  geos.push(eBaseGeo, eRoofSlabGeo, eFrameGeo, eBackGeo, eStepGeo, glassBayGeo, mullionGeo, eBannerGeo, zebraGeo, petalGeo);

  // ---------- 3. CONNECTED ROUTE CURVES ----------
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

  const eBlockPts = [
    new THREE.Vector3(-9.5, 0.14, -108.0),
    new THREE.Vector3(-23.0, 0.14, -108.0),
    new THREE.Vector3(-68.0, 0.14, -108.0),
    new THREE.Vector3(-106.0, 0.14, -108.0),
    new THREE.Vector3(-138.5, 0.14, -109.5),
    new THREE.Vector3(-145.0, 0.25, -115.6),
    new THREE.Vector3(-145.0, 0.85, -135.5), // BGS Block II glimpse
    new THREE.Vector3(-149.5, 0.16, -114.2),
    new THREE.Vector3(-164.0, 0.14, -108.5),
    new THREE.Vector3(-178.0, 0.14, -108.2), // C-Block & Red Cross corner
    new THREE.Vector3(-182.0, 0.35, -116.5), // Turning onto Canteen footbridge
    new THREE.Vector3(-182.0, 0.56, -132.5), // Canteen doorway!
    new THREE.Vector3(-182.0, 0.35, -116.5), // Back across bridge
    new THREE.Vector3(-185.0, 0.14, -104.0), // Crossing orange-petal road
    new THREE.Vector3(-192.5, 0.16, -98.0),  // Facing green-glass E-Block atrium (B & C Block inside)!
  ];

  const eBlockCurve = new THREE.CatmullRomCurve3(eBlockPts, false, 'centripetal', 0.35);
  const entranceToEBlockCurve = new THREE.CatmullRomCurve3(
    [...junction1LeftPts, ...eBlockPts.slice(1)],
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
    eBlockCurve,
    entranceToEBlockCurve,
    swayingCanopies: swayList,
    dispose,
  };
}
