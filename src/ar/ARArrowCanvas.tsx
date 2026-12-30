import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { normalizeAngleDelta } from '../shared/astar.ts';

interface ARArrowCanvasProps {
  targetBearingDeg: number;
  deviceHeadingDeg: number;
  hasRoute?: boolean;
  uncertain?: boolean;
  isWrongDirection: boolean;
  arrived: boolean;
  nextTurnDeltaDeg?: number;
  nextDistanceMeters?: number;
  motionSpeed?: number;
}

const DOT_COUNT = 12;
const ARROW_COUNT = 4;
const _dummy = new THREE.Object3D();
const _p0 = new THREE.Vector3();
const _p1 = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _pt = new THREE.Vector3();
const _tan = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function evalQuadraticBezier(
  t: number,
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  out: THREE.Vector3,
) {
  const mt = 1 - t;
  out.set(
    mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    mt * mt * p0.z + 2 * mt * t * p1.z + t * t * p2.z,
  );
}

/**
 * Builds a bold forward-pointing arrow silhouette (tip pointing along +Y in 2D shape space).
 */
function createArrowShape(scale = 1): THREE.Shape {
  const s = scale;
  const shape = new THREE.Shape();
  shape.moveTo(0, 1.05 * s);
  shape.lineTo(0.95 * s, 0.05 * s);
  shape.lineTo(0.42 * s, 0.05 * s);
  shape.lineTo(0.42 * s, -0.82 * s);
  shape.lineTo(0, -0.52 * s);
  shape.lineTo(-0.42 * s, -0.82 * s);
  shape.lineTo(-0.42 * s, 0.05 * s);
  shape.lineTo(-0.95 * s, 0.05 * s);
  shape.closePath();
  return shape;
}

export const ARArrowCanvas: React.FC<ARArrowCanvasProps> = ({
  targetBearingDeg,
  deviceHeadingDeg,
  hasRoute = true,
  uncertain = false,
  isWrongDirection,
  arrived,
  nextTurnDeltaDeg = 0,
  nextDistanceMeters = 40,
  motionSpeed = 1,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({
    targetBearingDeg,
    deviceHeadingDeg,
    hasRoute,
    uncertain,
    isWrongDirection,
    arrived,
    nextTurnDeltaDeg,
    nextDistanceMeters,
    motionSpeed,
  });

  useEffect(() => {
    stateRef.current = {
      targetBearingDeg,
      deviceHeadingDeg,
      hasRoute,
      uncertain,
      isWrongDirection,
      arrived,
      nextTurnDeltaDeg,
      nextDistanceMeters,
      motionSpeed,
    };
  }, [
    targetBearingDeg,
    deviceHeadingDeg,
    hasRoute,
    uncertain,
    isWrongDirection,
    arrived,
    nextTurnDeltaDeg,
    nextDistanceMeters,
    motionSpeed,
  ]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth || 360;
    const height = container.clientHeight || window.innerHeight || 560;

    const scene = new THREE.Scene();
    // Framed so the dotted path & all 4 floating 3D arrows sit clearly in the center third
    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 100);
    camera.position.set(0, 1.95, 4.9);
    camera.lookAt(0, 0.45, -3.6);

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x0f172a, 1.15);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    keyLight.position.set(2.5, 6.5, 5.5);
    scene.add(keyLight);

    // Materials with bright contrast so AR arrows stay unmistakably visible over bright outdoors or dark scenes
    const blueDotMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.72,
      metalness: 0.15,
      roughness: 0.2,
      clearcoat: isSoftwareGl ? 0.3 : 0.9,
      transparent: true,
      opacity: 0.96,
    });
    const whiteCollarMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe0f2fe,
      emissiveIntensity: 0.48,
      roughness: 0.3,
      metalness: 0.1,
      transparent: true,
      opacity: 0.95,
    });
    const arrowBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0369a1,
      emissiveIntensity: 0.85,
      metalness: 0.25,
      roughness: 0.18,
      clearcoat: isSoftwareGl ? 0.35 : 0.95,
      transparent: true,
      opacity: 0.98,
    });
    const arrowRimMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xf8fafc,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.05,
      transparent: true,
      opacity: 0.94,
    });
    const arrowShadowMat = new THREE.MeshBasicMaterial({
      color: 0x020617,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const arrivalRingMat = new THREE.MeshPhysicalMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.75,
      metalness: 0.25,
      roughness: 0.2,
    });

    // 1. Ground Dotted Path (Instanced discs + crisp white border collars)
    const dotGeo = new THREE.CylinderGeometry(0.24, 0.27, 0.07, 22);
    const collarGeo = new THREE.CylinderGeometry(0.35, 0.37, 0.035, 22);
    const dotMesh = new THREE.InstancedMesh(dotGeo, blueDotMat, DOT_COUNT);
    const collarMesh = new THREE.InstancedMesh(collarGeo, whiteCollarMat, DOT_COUNT);
    dotMesh.frustumCulled = false;
    collarMesh.frustumCulled = false;
    scene.add(collarMesh, dotMesh);

    // 2. Composite 3-Part Bold 3D Directional Arrows (Solid Beveled Body + White Contrast Rim + Ground Shadow)
    const arrowBodyGeo = new THREE.ExtrudeGeometry(createArrowShape(1.0), {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.035,
      bevelSegments: 2,
    });
    arrowBodyGeo.center();
    // Map +Y tip -> -Z forward and tilt nose upward slightly so the arrow face reads head-on clearly
    arrowBodyGeo.rotateX(-Math.PI / 2 + 0.52);

    const arrowRimGeo = new THREE.ExtrudeGeometry(createArrowShape(1.13), {
      depth: 0.08,
      bevelEnabled: false,
    });
    arrowRimGeo.center();
    arrowRimGeo.rotateX(-Math.PI / 2 + 0.52);

    const shadowDiscGeo = new THREE.CircleGeometry(0.68, 20);
    shadowDiscGeo.rotateX(-Math.PI / 2);

    const arrowGroups: THREE.Group[] = [];
    const arrowShadows: THREE.Mesh[] = [];
    for (let i = 0; i < ARROW_COUNT; i++) {
      const group = new THREE.Group();
      const rimMesh = new THREE.Mesh(arrowRimGeo, arrowRimMat);
      rimMesh.position.set(0, -0.055, 0.05);
      const bodyMesh = new THREE.Mesh(arrowBodyGeo, arrowBodyMat);
      group.add(rimMesh, bodyMesh);
      scene.add(group);
      arrowGroups.push(group);

      const shadow = new THREE.Mesh(shadowDiscGeo, arrowShadowMat);
      shadow.position.y = 0.01;
      scene.add(shadow);
      arrowShadows.push(shadow);
    }

    // 3. Central Hero Foreground Guide Arrow Base Ring
    const haloGeo = new THREE.TorusGeometry(0.92, 0.05, 14, 42);
    const haloMesh = new THREE.Mesh(haloGeo, whiteCollarMat);
    haloMesh.rotation.x = Math.PI / 2;
    haloMesh.position.set(0, 0.04, 1.35);
    scene.add(haloMesh);

    // 4. Destination Arrival Beacon (shown ONLY when arrived === true)
    const arrivalGroup = new THREE.Group();
    arrivalGroup.position.set(0, 0.25, -2.8);
    const arrRingGeo = new THREE.TorusGeometry(1.55, 0.1, 16, 48);
    const arrRing = new THREE.Mesh(arrRingGeo, arrivalRingMat);
    arrRing.rotation.x = Math.PI / 2;
    const arrDiamondGeo = new THREE.OctahedronGeometry(0.72, 0);
    const arrDiamond = new THREE.Mesh(arrDiamondGeo, arrivalRingMat);
    arrDiamond.position.y = 1.5;
    arrivalGroup.add(arrRing, arrDiamond);
    arrivalGroup.visible = false;
    scene.add(arrivalGroup);

    let smoothYaw = 0;
    let smoothNextBend = 0;
    let flowPhase = 0;
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function setVisibility(showPath: boolean, showArrival: boolean) {
      dotMesh.visible = showPath;
      collarMesh.visible = showPath;
      haloMesh.visible = showPath;
      for (let i = 0; i < arrowGroups.length; i++) {
        arrowGroups[i].visible = showPath;
        arrowShadows[i].visible = showPath;
      }
      arrivalGroup.visible = showArrival;
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const st = stateRef.current;

      flowPhase = (flowPhase + dt * (1.25 + Math.max(0, st.motionSpeed) * 0.55)) % 1;

      if (st.arrived) {
        setVisibility(false, true);
        arrDiamond.rotation.y = elapsed * 1.6;
        arrDiamond.position.y = 1.5 + Math.sin(elapsed * 2.4) * 0.16;
      } else if (!st.hasRoute) {
        setVisibility(false, false);
      } else {
        setVisibility(true, false);

        if (st.isWrongDirection) {
          blueDotMat.color.setHex(0xf59e0b);
          blueDotMat.emissive.setHex(0xd97706);
          arrowBodyMat.color.setHex(0xfbbf24);
          arrowBodyMat.emissive.setHex(0xb45309);
          arrowBodyMat.opacity = 0.98;
        } else if (st.uncertain) {
          // Keep arrows clearly visible while rescanning — tinted soft cyan so they never disappear
          blueDotMat.color.setHex(0x38bdf8);
          blueDotMat.emissive.setHex(0x0369a1);
          arrowBodyMat.color.setHex(0x7dd3fc);
          arrowBodyMat.emissive.setHex(0x0284c7);
          arrowBodyMat.opacity = 0.88;
        } else {
          blueDotMat.color.setHex(0x0ea5e9);
          blueDotMat.emissive.setHex(0x0284c7);
          arrowBodyMat.color.setHex(0x38bdf8);
          arrowBodyMat.emissive.setHex(0x0369a1);
          arrowBodyMat.opacity = 0.98;
        }

        // Smooth bearing angle relative to current camera heading
        const relDeg = normalizeAngleDelta(st.targetBearingDeg - st.deviceHeadingDeg);
        const clampedDeg = Math.max(-100, Math.min(100, relDeg));
        const targetYaw = (clampedDeg * Math.PI) / 180;
        smoothYaw = THREE.MathUtils.damp(smoothYaw, targetYaw, 7, dt);

        const targetBendRad = (Math.max(-55, Math.min(55, st.nextTurnDeltaDeg)) * Math.PI) / 180;
        smoothNextBend = THREE.MathUtils.damp(smoothNextBend, targetBendRad, 5, dt);

        // Quadratic Bezier path starting clearly inside the unobstructed lower-middle viewport
        const reachDist = Math.max(8.2, Math.min(11.5, st.nextDistanceMeters * 0.22));
        _p0.set(0, 0.04, 1.35);
        _p1.set(
          Math.sin(smoothYaw) * (reachDist * 0.48),
          0.04,
          1.35 - Math.cos(smoothYaw) * (reachDist * 0.48),
        );
        const farYaw = smoothYaw + smoothNextBend * 0.42;
        _p2.set(
          Math.sin(farYaw) * reachDist,
          0.04,
          1.35 - Math.cos(farYaw) * reachDist,
        );

        // Ground dots with traveling forward pulse
        for (let i = 0; i < DOT_COUNT; i++) {
          const baseT = i / (DOT_COUNT - 1);
          evalQuadraticBezier(baseT, _p0, _p1, _p2, _pt);

          const waveDist = Math.abs((baseT - flowPhase + 1) % 1);
          const wave = waveDist < 0.22 ? Math.cos((waveDist / 0.22) * (Math.PI / 2)) : 0;
          const distScale = 1.0 - baseT * 0.22;
          const s = distScale * (1 + wave * 0.22);

          _dummy.position.set(_pt.x, _pt.y + wave * 0.04, _pt.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(s, 1 + wave * 0.3, s);
          _dummy.updateMatrix();
          dotMesh.setMatrixAt(i, _dummy.matrix);
          collarMesh.setMatrixAt(i, _dummy.matrix);
        }
        dotMesh.instanceMatrix.needsUpdate = true;
        collarMesh.instanceMatrix.needsUpdate = true;

        // 4 bold composite floating 3D arrows marching steadily forward along the path
        for (let aIdx = 0; aIdx < arrowGroups.length; aIdx++) {
          const base = aIdx / ARROW_COUNT;
          const t = 0.08 + ((base + flowPhase * 0.55) % 0.88);
          evalQuadraticBezier(t, _p0, _p1, _p2, _pt);
          evalQuadraticBezier(Math.min(1, t + 0.04), _p0, _p1, _p2, _tan);

          const grp = arrowGroups[aIdx];
          const hoverY = 0.72 + Math.sin(elapsed * 3.0 + aIdx * 1.1) * 0.06;
          grp.position.set(_pt.x, hoverY, _pt.z);

          const angle = Math.atan2(_tan.x - _pt.x, -(_tan.z - _pt.z));
          grp.rotation.set(0, -angle, 0);

          // Scale boldly near center-foreground, gently taper into distance
          const sc = 1.05 - t * 0.32;
          grp.scale.setScalar(sc);

          const shadow = arrowShadows[aIdx];
          shadow.position.set(_pt.x, 0.02, _pt.z);
          shadow.scale.setScalar(sc * 0.9);
        }
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    const updateSize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth || 360;
      const h = container.clientHeight || window.innerHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const ro = new ResizeObserver(updateSize);
    ro.observe(container);
    window.addEventListener('resize', updateSize);
    tick();

    return () => {
      disposed = true;
      ro.disconnect();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', updateSize);
      dotGeo.dispose();
      collarGeo.dispose();
      arrowBodyGeo.dispose();
      arrowRimGeo.dispose();
      shadowDiscGeo.dispose();
      haloGeo.dispose();
      arrRingGeo.dispose();
      arrDiamondGeo.dispose();
      blueDotMat.dispose();
      whiteCollarMat.dispose();
      arrowBodyMat.dispose();
      arrowRimMat.dispose();
      arrowShadowMat.dispose();
      arrivalRingMat.dispose();
      renderer.dispose();
    };
  }, []);

  return <div ref={mountRef} className="pointer-events-none h-full w-full" />;
};
