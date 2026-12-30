import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PathwaySegmentMode } from '../data/pathwayScenes.ts';
import {
  buildEntranceToTwoWheelerScene,
  type EntranceSceneResources,
} from './campus3d/entranceRoadScene.ts';

export type AnimatedCameraPreset = 'walk' | 'chase' | 'orbit';
export type AnimatedLookStyle = 'golden' | 'graphic' | 'neon';

interface EntranceAnimated3DPlayerProps {
  mode: PathwaySegmentMode;
  isPlaying: boolean;
  speed: number;
  durationSec: number;
  seekTimeRef: React.MutableRefObject<number | null>;
  cameraPreset: AnimatedCameraPreset;
  lookStyle: AnimatedLookStyle;
  onTimeUpdate: (sec: number) => void;
}

// Pre-allocated math helpers outside the animation loop (zero per-frame GC)
const _pos = new THREE.Vector3();
const _look = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _dotPos = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _targetGoal = new THREE.Vector3();
const _dummy = new THREE.Object3D();

const STYLE_PALETTES: Record<
  AnimatedLookStyle,
  {
    bg: number;
    fog: number;
    fogDensity: number;
    sunColor: number;
    sunIntensity: number;
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    exposure: number;
  }
> = {
  golden: {
    bg: 0x9ec9e6,
    fog: 0xd9e8ef,
    fogDensity: 0.0082,
    sunColor: 0xfff1cc,
    sunIntensity: 2.35,
    hemiSky: 0xaad6ff,
    hemiGround: 0x8f7d5e,
    hemiIntensity: 1.05,
    exposure: 1.08,
  },
  graphic: {
    bg: 0x7cbde8,
    fog: 0xcbe4f5,
    fogDensity: 0.007,
    sunColor: 0xfff7dc,
    sunIntensity: 2.55,
    hemiSky: 0x8dd2ff,
    hemiGround: 0x6f8b52,
    hemiIntensity: 1.15,
    exposure: 1.12,
  },
  neon: {
    bg: 0x162447,
    fog: 0x1d315e,
    fogDensity: 0.011,
    sunColor: 0x93c5fd,
    sunIntensity: 1.25,
    hemiSky: 0x38bdf8,
    hemiGround: 0x4c1d3d,
    hemiIntensity: 0.85,
    exposure: 0.96,
  },
};

function detectSoftwareWebGL(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

/**
 * Interactive, video-matched Three.js Animated 3D walkthrough of the
 * Main Entrance -> Speed Limit 20 -> NCC Board -> Crosswalk Grid -> Utility Box ->
 * Students Vehicle Parking Sign -> Ramp -> Banded Palms -> Wavy Paver Parking Lot.
 */
export const EntranceAnimated3DPlayer: React.FC<EntranceAnimated3DPlayerProps> = ({
  mode,
  isPlaying,
  speed,
  durationSec,
  seekTimeRef,
  cameraPreset,
  lookStyle,
  onTimeUpdate,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const durationRef = useRef(durationSec);
  durationRef.current = durationSec;
  const cameraPresetRef = useRef(cameraPreset);
  cameraPresetRef.current = cameraPreset;
  const lookStyleRef = useRef(lookStyle);
  lookStyleRef.current = lookStyle;
  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;

  const progressSecRef = useRef(0);
  const lastReportedRef = useRef(-1);
  const userOrbitingRef = useRef(false);
  const lastPresetRef = useRef<AnimatedCameraPreset>(cameraPreset);
  const lightRefs = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    sun: THREE.DirectionalLight;
    hemi: THREE.HemisphereLight;
    fog: THREE.FogExp2;
    appliedStyle: AnimatedLookStyle;
  } | null>(null);

  // Sync look palette dynamically without tearing down WebGL context
  useEffect(() => {
    const refs = lightRefs.current;
    if (!refs || refs.appliedStyle === lookStyle) return;
    const p = STYLE_PALETTES[lookStyle];
    refs.scene.background = new THREE.Color(p.bg);
    refs.fog.color.setHex(p.fog);
    refs.fog.density = p.fogDensity;
    refs.sun.color.setHex(p.sunColor);
    refs.sun.intensity = p.sunIntensity;
    refs.hemi.color.setHex(p.hemiSky);
    refs.hemi.groundColor.setHex(p.hemiGround);
    refs.hemi.intensity = p.hemiIntensity;
    refs.renderer.toneMappingExposure = p.exposure;
    refs.appliedStyle = lookStyle;
  }, [lookStyle]);

  const snapCameraRef = useRef<((preset: AnimatedCameraPreset, t: number) => void) | null>(null);

  // Reset timeline and snap camera cleanly when route mode changes
  useEffect(() => {
    progressSecRef.current = 0;
    lastReportedRef.current = -1;
    userOrbitingRef.current = false;
    snapCameraRef.current?.(cameraPresetRef.current, 0);
  }, [mode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    const palette = STYLE_PALETTES[lookStyleRef.current];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(palette.bg);
    const fog = new THREE.FogExp2(palette.fog, palette.fogDensity);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(58, width / height, 0.2, 420);
    camera.position.set(-1.8, 1.72, 1.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = palette.exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Procedural studio environment map for crisp vehicle paint & metal signposts
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Warm golden-hour key light + cool sky/ground HemisphereLight fill
    const hemi = new THREE.HemisphereLight(
      palette.hemiSky,
      palette.hemiGround,
      palette.hemiIntensity,
    );
    hemi.position.set(0, 50, 0);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(palette.sunColor, palette.sunIntensity);
    sun.position.set(34, 42, -16);
    sun.target.position.set(-8, 0, -40);
    scene.add(sun.target);
    sun.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      sun.shadow.mapSize.width = 2048;
      sun.shadow.mapSize.height = 2048;
      sun.shadow.camera.near = 5;
      sun.shadow.camera.far = 140;
      sun.shadow.camera.left = -56;
      sun.shadow.camera.right = 56;
      sun.shadow.camera.top = 56;
      sun.shadow.camera.bottom = -56;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.025;
    }
    scene.add(sun);

    const rimLight = new THREE.DirectionalLight(0xcbe8ff, 0.45);
    rimLight.position.set(-28, 22, 18);
    scene.add(rimLight);

    lightRefs.current = {
      scene,
      renderer,
      sun,
      hemi,
      fog,
      appliedStyle: lookStyleRef.current,
    };

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const resources: EntranceSceneResources = buildEntranceToTwoWheelerScene(maxAniso);
    scene.add(resources.group);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 4;
    controls.maxDistance = 90;
    controls.target.set(-1.8, 1.5, -12);
    controls.addEventListener('start', () => {
      if (cameraPresetRef.current === 'orbit') {
        userOrbitingRef.current = true;
      }
    });

    const getActiveCurve = () => {
      if (modeRef.current === 'reverse') return resources.reverseCurve;
      if (modeRef.current === 'path1') return resources.path1Curve;
      if (modeRef.current === 'junction1') return resources.junction1Curve;
      if (modeRef.current === 'polytechnic') return resources.polytechnicCurve;
      if (modeRef.current === 'entrance_polytechnic') return resources.entranceToPolytechnicCurve;
      if (modeRef.current === 'aibm') return resources.aibmCurve;
      if (modeRef.current === 'entrance_aibm') return resources.entranceToAibmCurve;
      if (modeRef.current === 'staff_parking') return resources.staffParkingCurve;
      if (modeRef.current === 'entrance_staff_parking') return resources.entranceToStaffParkingCurve;
      if (modeRef.current === 'd_block') return resources.dBlockCurve;
      if (modeRef.current === 'entrance_d_block') return resources.entranceToDBlockCurve;
      if (modeRef.current === 'bgs2') return resources.bgs2Curve;
      if (modeRef.current === 'entrance_bgs2') return resources.entranceToBgs2Curve;
      if (modeRef.current === 'e_block') return resources.eBlockCurve;
      if (modeRef.current === 'entrance_e_block') return resources.entranceToEBlockCurve;
      if (modeRef.current === 'd_block_jct2') return resources.dBlockToJunction2Curve;
      if (modeRef.current === 'jct2_a_block') return resources.jct2ToABlockCurve;
      if (modeRef.current === 'jct2_bgs1') return resources.jct2ToBgs1Curve;
      if (modeRef.current === 'bgs1_library') return resources.bgs1ToLibraryCurve;
      if (modeRef.current === 'bgs1_amphitheater') return resources.bgs1ToAmphitheaterCurve;
      if (modeRef.current === 'bgs1_jct3_hostel') return resources.bgs1ToJct3HostelCurve;
      if (modeRef.current === 'jct3_admin') return resources.jct3ToAdminCurve;
      if (modeRef.current === 'jct2_admin') return resources.jct2ToAdminCurve;
      return resources.forwardCurve;
    };

    // Place camera immediately at starting position of chosen curve
    const snapCameraForPreset = (preset: AnimatedCameraPreset, t: number) => {
      const curve = getActiveCurve();
      curve.getPointAt(t, _pos);
      curve.getTangentAt(t, _tan).normalize();
      if (preset === 'orbit') {
        camera.position.set(_pos.x + 20, 22, _pos.z + 24);
        controls.target.set(_pos.x - 4, 1.5, _pos.z - 12);
      } else if (preset === 'chase') {
        camera.position.set(_pos.x - _tan.x * 7.5, 4.4, _pos.z - _tan.z * 7.5);
        controls.target.set(_pos.x + _tan.x * 11, 1.6, _pos.z + _tan.z * 11);
      } else {
        camera.position.set(_pos.x, 1.72, _pos.z);
        controls.target.set(_pos.x + _tan.x * 14, 1.62, _pos.z + _tan.z * 14);
      }
      controls.update();
    };

    snapCameraRef.current = snapCameraForPreset;
    snapCameraForPreset(cameraPresetRef.current, 0);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 1);
        const h = Math.max(entry.contentRect.height, 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let frameId = 0;
    let disposed = false;
    let lastPerf = performance.now();
    let elapsedTotal = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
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

    const updateRouteIndicators = (curve: THREE.CatmullRomCurve3, t: number, elapsed: number) => {
      const dotCount = resources.routeDots.count;
      for (let i = 0; i < dotCount; i++) {
        const u = i / (dotCount - 1);
        curve.getPointAt(u, _dotPos);
        const isAhead = u >= t - 0.01;
        const pulse = isAhead ? 1 + 0.14 * Math.sin(elapsed * 4.2 - i * 0.45) : 0.48;
        _dummy.position.set(_dotPos.x, _dotPos.y + 0.04, _dotPos.z);
        _dummy.scale.setScalar(pulse);
        _dummy.updateMatrix();
        resources.routeDots.setMatrixAt(i, _dummy.matrix);
      }
      resources.routeDots.instanceMatrix.needsUpdate = true;

      // Hovering directional chevron 6% ahead of walker
      const arrowU = Math.min(0.995, t + 0.065);
      curve.getPointAt(arrowU, _pos);
      curve.getTangentAt(arrowU, _tan);
      resources.chevronArrow.position.set(
        _pos.x,
        _pos.y + 0.12 + Math.sin(elapsed * 3.5) * 0.07,
        _pos.z,
      );
      resources.chevronArrow.rotation.y = Math.atan2(_tan.x, _tan.z);
      resources.chevronArrow.visible = cameraPresetRef.current !== 'walk' || t < 0.94;
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.1, (now - lastPerf) / 1000);
      lastPerf = now;
      elapsedTotal += dt;

      // Apply pending external seek from scrubber/replay
      if (seekTimeRef.current !== null) {
        progressSecRef.current = Math.max(0, Math.min(durationRef.current, seekTimeRef.current));
        seekTimeRef.current = null;
        lastReportedRef.current = -1;
      }

      // Advance playback clock smoothly (loops seamlessly just like the video)
      if (isPlayingRef.current) {
        progressSecRef.current += dt * speedRef.current;
        if (progressSecRef.current >= durationRef.current) {
          progressSecRef.current = 0;
        }
      }

      const dur = Math.max(1, durationRef.current);
      const t = Math.max(0, Math.min(1, progressSecRef.current / dur));
      const curve = getActiveCurve();

      // Gentle breeze sway on shade tree canopies & palm fronds
      const swayList = resources.swayingCanopies;
      for (let i = 0; i < swayList.length; i++) {
        const s = swayList[i];
        s.obj.rotation.z = s.baseRotZ + Math.sin(elapsedTotal * 1.15 + s.phase) * s.amp;
      }

      // Animate the two college students walking down Route 1 with alternating stride
      for (const w of resources.animatedWalkers) {
        const walkLoop = (elapsedTotal * 0.9 + w.offset) % 36;
        w.group.position.set(w.baseX, 0, w.baseZ - walkLoop * 0.85);
        const stride = Math.sin(elapsedTotal * 5.2 + w.offset) * 0.38;
        w.leftLeg.rotation.x = stride;
        w.rightLeg.rotation.x = -stride;
      }

      updateRouteIndicators(curve, t, elapsedTotal);

      // Camera transition & mode handling
      const preset = cameraPresetRef.current;
      if (preset !== lastPresetRef.current) {
        lastPresetRef.current = preset;
        if (preset !== 'orbit') userOrbitingRef.current = false;
        else userOrbitingRef.current = false;
        snapCameraForPreset(preset, t);
      }

      curve.getPointAt(t, _pos);
      curve.getTangentAt(t, _tan).normalize();

      // Keep directional sun shadow frustum centered near the walker along the full 200m route
      if (!isSoftwareGl) {
        sun.target.position.set(_pos.x, 0, _pos.z - 8);
        sun.position.set(_pos.x + 34, 42, _pos.z + 18);
      }

      if (preset === 'orbit') {
        controls.enabled = true;
        if (!userOrbitingRef.current) {
          _camGoal.set(_pos.x + 18, 20, _pos.z + 22);
          _targetGoal.set(_pos.x - 3, 1.5, _pos.z - 8);
          camera.position.lerp(_camGoal, 1 - Math.exp(-3.0 * dt));
          controls.target.lerp(_targetGoal, 1 - Math.exp(-3.5 * dt));
        }
        controls.update();
      } else if (preset === 'chase') {
        controls.enabled = false;
        _camGoal.set(_pos.x - _tan.x * 7.8, 4.35, _pos.z - _tan.z * 7.8);
        _look.set(_pos.x + _tan.x * 12, 1.65, _pos.z + _tan.z * 12);
        camera.position.lerp(_camGoal, 1 - Math.exp(-4.5 * dt));
        controls.target.lerp(_look, 1 - Math.exp(-6.0 * dt));
        camera.lookAt(controls.target);
      } else {
        // First-person realistic walking view matching the video eye height & slight step bob
        controls.enabled = false;
        const bob = isPlayingRef.current ? Math.sin(elapsedTotal * 6.4) * 0.035 : 0;
        const swayX = isPlayingRef.current ? Math.cos(elapsedTotal * 3.2) * 0.02 : 0;
        _camGoal.set(_pos.x + swayX, 1.72 + bob, _pos.z);
        _look.set(_pos.x + _tan.x * 15, 1.64 + bob * 0.5, _pos.z + _tan.z * 15);
        camera.position.lerp(_camGoal, 1 - Math.exp(-8.0 * dt));
        controls.target.lerp(_look, 1 - Math.exp(-8.0 * dt));
        camera.lookAt(controls.target);
      }

      // Report clock back to parent HUD at ~10Hz to keep React super lean
      if (Math.abs(progressSecRef.current - lastReportedRef.current) >= 0.09) {
        lastReportedRef.current = progressSecRef.current;
        onTimeUpdateRef.current(progressSecRef.current);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      resources.dispose();
      envTarget.dispose();
      renderer.dispose();
      lightRefs.current = null;
      snapCameraRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [seekTimeRef]);

  return (
    <div
      ref={mountRef}
      className="h-full w-full cursor-grab active:cursor-grabbing"
      aria-label="Interactive Animated 3D walkthrough of Main Entrance to Two-Wheeler Parking"
    />
  );
};
