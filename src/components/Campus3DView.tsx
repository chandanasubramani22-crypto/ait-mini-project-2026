import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Layers,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
  Route as RouteIcon,
} from 'lucide-react';
import type { AStarResult, CampusLocation, PathwayEdge } from '../shared/types.ts';
import {
  BLUEPRINT_SCALE,
  buildCampusBuildingMesh,
  buildInstancedPlantationTrees,
  buildNonWalkableZoneMesh,
  buildPathwayRoadNetwork,
  createCampusMaterials,
  toWorldCoords,
} from './campus3d/campusGeometry.ts';

export interface Live3DPosition {
  x: number;
  y: number;
  headingDeg?: number | null;
  accuracyMeters?: number | null;
  source?: 'gps' | 'camera';
}

interface Campus3DViewProps {
  locations: CampusLocation[];
  pathways: PathwayEdge[];
  activeRoute: AStarResult | null;
  startLocationId: number | null;
  destinationLocationId: number | null;
  selectedLocationId: number | null;
  onSelectLocation: (loc: CampusLocation) => void;
  liveMode?: boolean;
  livePosition?: Live3DPosition | null;
  travelledCoords?: Array<{ x: number; y: number }>;
  remainingCoords?: Array<{ x: number; y: number }>;
  metersPerUnit?: number;
}

type CameraPreset = 'overview' | 'isometric' | 'top' | 'follow';
type LabelMode = 'key' | 'all' | 'off';

const KEY_BUILDING_SLUGS = new Set([
  'ait-main-entrance',
  'back-gate',
  'administrative-block',
  'a-block',
  'b-block',
  'c-block',
  'd-block',
  'e-block',
  'bgs-block-1',
  'bgs-block-2',
  'polytechnic-block',
  'aibm-block',
  'central-library',
  'boys-senior-hostel',
  'boys-junior-hostel',
  'canteen',
  'amphitheater',
  'play-ground',
  'check-dam',
  'jct-roundabout-ra',
  'tree-plantation',
]);

const _projVec = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _curvePoint = new THREE.Vector3();
const _curveTangent = new THREE.Vector3();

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

export const Campus3DView: React.FC<Campus3DViewProps> = ({
  locations,
  pathways,
  activeRoute,
  startLocationId,
  destinationLocationId,
  selectedLocationId,
  onSelectLocation,
  liveMode = false,
  livePosition = null,
  travelledCoords,
  remainingCoords,
  metersPerUnit = 0.55,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  const [dockExpanded, setDockExpanded] = useState(!liveMode);
  const [preset, setPreset] = useState<CameraPreset>(liveMode ? 'follow' : 'overview');
  const [labelMode, setLabelMode] = useState<LabelMode>('key');
  const [showBlueprintGround, setShowBlueprintGround] = useState(true);
  const [isPlayingRoute, setIsPlayingRoute] = useState(!liveMode);
  const [routeProgress, setRouteProgress] = useState(0);
  const [hoveredLoc, setHoveredLoc] = useState<CampusLocation | null>(null);

  const labelModeRef = useRef(labelMode);
  labelModeRef.current = labelMode;
  const showBlueprintRef = useRef(showBlueprintGround);
  showBlueprintRef.current = showBlueprintGround;
  const isPlayingRef = useRef(isPlayingRoute);
  isPlayingRef.current = isPlayingRoute;
  const routeProgressRef = useRef(routeProgress);
  routeProgressRef.current = routeProgress;
  const presetRef = useRef<CameraPreset>(preset);
  presetRef.current = preset;
  const liveModeRef = useRef(liveMode);
  liveModeRef.current = liveMode;
  const livePosRef = useRef<Live3DPosition | null>(livePosition);
  livePosRef.current = livePosition;
  const travelledRef = useRef(travelledCoords);
  travelledRef.current = travelledCoords;
  const remainingRef = useRef(remainingCoords);
  remainingRef.current = remainingCoords;
  const metersPerUnitRef = useRef(metersPerUnit);
  metersPerUnitRef.current = metersPerUnit;
  const dynamicRouteDirtyRef = useRef(true);
  useEffect(() => {
    dynamicRouteDirtyRef.current = true;
  }, [travelledCoords, remainingCoords, activeRoute]);

  const sceneIdsRef = useRef({
    startLocationId,
    destinationLocationId,
    selectedLocationId,
  });
  sceneIdsRef.current = { startLocationId, destinationLocationId, selectedLocationId };

  // Flag so camera preset transition doesn't fight user OrbitControls drag
  const cameraTransitionActiveRef = useRef(false);
  const cameraDestRef = useRef({
    pos: new THREE.Vector3(0, 62, 74),
    target: new THREE.Vector3(0, 0, 2),
  });

  // Label candidates (non-junction + major RA + playgrounds)
  const labeledLocations = useMemo(
    () =>
      locations.filter(
        (l) => l.nodeType !== 'junction' || l.slug === 'jct-roundabout-ra',
      ),
    [locations],
  );

  // Active route step lookup based on routeProgress [0..1]
  const currentRouteStepInfo = useMemo(() => {
    if (!activeRoute?.found || activeRoute.steps.length === 0) return null;
    const totalMeters = Math.max(1, activeRoute.totalDistanceMeters);
    const targetDist = routeProgress * totalMeters;
    let accum = 0;
    for (const step of activeRoute.steps) {
      accum += step.distanceMeters;
      if (targetDist <= accum || step.stepIndex === activeRoute.steps.length) {
        return {
          step,
          coveredMeters: Math.min(totalMeters, Math.round(targetDist)),
          remainingMeters: Math.max(0, Math.round(totalMeters - targetDist)),
        };
      }
    }
    return null;
  }, [activeRoute, routeProgress]);

  // Apply camera preset
  const applyPreset = (nextPreset: CameraPreset) => {
    setPreset(nextPreset);
    presetRef.current = nextPreset;
    if (nextPreset === 'overview') {
      cameraDestRef.current.pos.set(0, 60, 72);
      cameraDestRef.current.target.set(0, 0, 2);
      cameraTransitionActiveRef.current = true;
    } else if (nextPreset === 'isometric') {
      cameraDestRef.current.pos.set(-54, 42, 54);
      cameraDestRef.current.target.set(2, 1, 0);
      cameraTransitionActiveRef.current = true;
    } else if (nextPreset === 'top') {
      cameraDestRef.current.pos.set(0, 108, 6);
      cameraDestRef.current.target.set(0, 0, 0);
      cameraTransitionActiveRef.current = true;
    } else if (nextPreset === 'follow') {
      cameraTransitionActiveRef.current = true;
    }
  };

  // Focus gently on a selected building without hijacking Follow mode
  const focusSelectedBuilding = () => {
    const focusId = selectedLocationId ?? destinationLocationId ?? startLocationId;
    if (!focusId) return;
    const loc = locations.find((l) => l.id === focusId);
    if (!loc) return;
    const { wx, wz } = toWorldCoords(loc.x, loc.y);
    setPreset('overview');
    cameraDestRef.current.target.set(wx, 1.2, wz);
    cameraDestRef.current.pos.set(wx - 18, 22, wz + 24);
    cameraTransitionActiveRef.current = true;
  };

  // Reset route progress when route changes (preview mode only)
  useEffect(() => {
    setRouteProgress(0);
    if (!liveMode && activeRoute?.found && activeRoute.nodes.length >= 2) {
      setIsPlayingRoute(true);
    } else if (liveMode) {
      setIsPlayingRoute(false);
    }
  }, [activeRoute, liveMode]);

  // Main Three.js campus scene setup
  useEffect(() => {
    const container = mountRef.current;
    if (!container || locations.length === 0) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe6edf5);
    scene.fog = new THREE.FogExp2(0xe6edf5, 0.0024);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 450);
    camera.position.set(0, 60, 72);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    if (!isSoftwareGl) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enableRotate = true;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.minDistance = 12;
    controls.maxDistance = 160;
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.target.set(0, 0, 2);
    controls.update();

    // Immediately cancel automated camera transitions on user interaction
    const cancelAutoCam = () => {
      cameraTransitionActiveRef.current = false;
      if (presetRef.current === 'follow') {
        presetRef.current = 'overview';
        setPreset('overview');
      }
    };
    controls.addEventListener('start', cancelAutoCam);

    // Environment & lighting
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x475569, 0.9);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.85);
    sun.position.set(55, 84, 48);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.width = 2048;
      sun.shadow.mapSize.height = 2048;
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 220;
      sun.shadow.camera.left = -85;
      sun.shadow.camera.right = 85;
      sun.shadow.camera.top = 65;
      sun.shadow.camera.bottom = -65;
      sun.shadow.bias = -0.0005;
    }
    scene.add(sun);

    const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const mats = createCampusMaterials(maxAniso, isSoftwareGl);

    // Outer terrain apron + calibrated 1000x700 blueprint pad
    const apronGeo = new THREE.PlaneGeometry(460, 460);
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0xd9e3ee,
      roughness: 0.95,
      metalness: 0.0,
    });
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.05;
    apron.receiveShadow = true;
    scene.add(apron);

    const campusPadGeo = new THREE.PlaneGeometry(1000 * BLUEPRINT_SCALE, 700 * BLUEPRINT_SCALE);
    const campusPadMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.92,
      metalness: 0.0,
    });
    const campusPad = new THREE.Mesh(campusPadGeo, campusPadMat);
    campusPad.rotation.x = -Math.PI / 2;
    campusPad.position.y = 0;
    campusPad.receiveShadow = true;
    scene.add(campusPad);

    // Actual AIT Blueprint Ground Reference Layer
    const blueprintPlaneGeo = new THREE.PlaneGeometry(1000 * BLUEPRINT_SCALE, 700 * BLUEPRINT_SCALE);
    const blueprintPlaneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.88,
    });
    const blueprintPlane = new THREE.Mesh(blueprintPlaneGeo, blueprintPlaneMat);
    blueprintPlane.rotation.x = -Math.PI / 2;
    blueprintPlane.position.y = 0.015;
    blueprintPlane.receiveShadow = true;
    scene.add(blueprintPlane);

    let blueprintTexture: THREE.Texture | null = null;
    const texLoader = new THREE.TextureLoader();
    texLoader.load('/assets/aistudio/blue_print_3b07aa7c.jpeg', (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      blueprintTexture = tex;
      blueprintPlaneMat.map = tex;
      blueprintPlaneMat.needsUpdate = true;
    });

    // Build Campus Road & Pathway Network
    const networkGroup = buildPathwayRoadNetwork(locations, pathways, mats);
    scene.add(networkGroup);

    // Build Campus Buildings & Non-Walkable Zones
    const campusGroup = new THREE.Group();
    const pickableMeshes: THREE.Object3D[] = [];
    const locWorldPosMap = new Map<number, { wx: number; wz: number; heightY: number; loc: CampusLocation }>();

    for (const loc of locations) {
      const { wx, wz } = toWorldCoords(loc.x, loc.y);
      if (loc.nodeType === 'junction') {
        locWorldPosMap.set(loc.id, { wx, wz, heightY: 1.0, loc });
        continue;
      }

      const objGroup = !loc.walkable
        ? buildNonWalkableZoneMesh(loc, mats)
        : buildCampusBuildingMesh(loc, mats, !isSoftwareGl);

      objGroup.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.userData.locationId = loc.id;
          pickableMeshes.push(child);
        }
      });
      campusGroup.add(objGroup);

      const labelY = !loc.walkable
        ? 1.4
        : loc.slug === 'administrative-block'
          ? 5.0
          : loc.category === 'Hostel'
            ? 5.2
            : 4.4;
      locWorldPosMap.set(loc.id, { wx, wz, heightY: labelY, loc });
    }
    scene.add(campusGroup);

    // Eastern Tree Plantation & perimeter shade trees
    const treesGroup = buildInstancedPlantationTrees(mats, !isSoftwareGl);
    scene.add(treesGroup);

    // Selection / Start / Destination Highlight Rings
    const ringGeo = new THREE.RingGeometry(2.6, 3.35, 36);
    const startRingMat = new THREE.MeshBasicMaterial({
      color: 0x059669,
      side: THREE.DoubleSide,
    });
    const destRingMat = new THREE.MeshBasicMaterial({
      color: 0xd97706,
      side: THREE.DoubleSide,
    });
    const selectRingMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      side: THREE.DoubleSide,
    });

    const startRing = new THREE.Mesh(ringGeo, startRingMat);
    startRing.rotation.x = -Math.PI / 2;
    startRing.position.y = 0.09;
    startRing.visible = false;

    const destRing = new THREE.Mesh(ringGeo, destRingMat);
    destRing.rotation.x = -Math.PI / 2;
    destRing.position.y = 0.1;
    destRing.visible = false;

    const selectRing = new THREE.Mesh(ringGeo, selectRingMat);
    selectRing.rotation.x = -Math.PI / 2;
    selectRing.position.y = 0.08;
    selectRing.visible = false;

    scene.add(startRing, destRing, selectRing);

    // Destination vertical beacon pole & floating spire
    const destBeaconGroup = new THREE.Group();
    const poleGeo = new THREE.CylinderGeometry(0.14, 0.14, 8.5, 10);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.4 });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 4.25;
    const diamondGeo = new THREE.OctahedronGeometry(0.95, 0);
    const diamondMat = new THREE.MeshPhysicalMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.5,
      metalness: 0.25,
      roughness: 0.18,
    });
    const diamond = new THREE.Mesh(diamondGeo, diamondMat);
    diamond.position.y = 9.3;
    destBeaconGroup.add(pole, diamond);
    destBeaconGroup.visible = false;
    scene.add(destBeaconGroup);

    // Route & Live GPS Marker Group
    const routeGroup = new THREE.Group();
    scene.add(routeGroup);

    let routeCurve: THREE.CatmullRomCurve3 | null = null;
    let routeTraveler: THREE.Group | null = null;
    let routeMeshesToDispose: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];

    // Live GPS Google Maps blue dot marker + directional heading cone + accuracy halo
    const liveMarkerGroup = new THREE.Group();
    const liveCoreGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.36, 20);
    const liveCoreMat = new THREE.MeshStandardMaterial({
      color: 0x1a73e8,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.15,
    });
    const liveCore = new THREE.Mesh(liveCoreGeo, liveCoreMat);
    liveCore.position.y = 1.02;

    const liveRimGeo = new THREE.RingGeometry(0.92, 1.32, 24);
    const liveRimMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const liveRim = new THREE.Mesh(liveRimGeo, liveRimMat);
    liveRim.rotation.x = -Math.PI / 2;
    liveRim.position.y = 1.22;

    const liveAccGeo = new THREE.CircleGeometry(1, 32);
    const liveAccMat = new THREE.MeshBasicMaterial({
      color: 0x1a73e8,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const liveAccRing = new THREE.Mesh(liveAccGeo, liveAccMat);
    liveAccRing.rotation.x = -Math.PI / 2;
    liveAccRing.position.y = 0.22;
    liveAccRing.visible = false;

    const headingShape = new THREE.Shape();
    headingShape.moveTo(0, 0);
    headingShape.lineTo(-1.35, -3.4);
    headingShape.absarc(0, 0, 3.65, -Math.PI * 0.62, -Math.PI * 0.38, false);
    headingShape.closePath();
    const headingGeo = new THREE.ShapeGeometry(headingShape);
    headingGeo.rotateX(Math.PI / 2);
    const headingMat = new THREE.MeshBasicMaterial({
      color: 0x1a73e8,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const headingCone = new THREE.Mesh(headingGeo, headingMat);
    headingCone.position.y = 0.85;
    headingCone.visible = false;

    liveMarkerGroup.add(liveAccRing, headingCone, liveCore, liveRim);
    liveMarkerGroup.visible = false;
    scene.add(liveMarkerGroup);

    // Dynamic travelled vs remaining blue dotted beads group (rebuilt only when route progress changes)
    const dynamicRouteGroup = new THREE.Group();
    scene.add(dynamicRouteGroup);
    let dynToDispose: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];

    const rebuildDynamicRouteMeshes = () => {
      dynToDispose.forEach(({ geo, mat }) => {
        geo.dispose();
        mat.dispose();
      });
      dynToDispose = [];
      dynamicRouteGroup.clear();

      const travPtsRaw = travelledRef.current;
      const remPtsRaw = remainingRef.current ?? activeRoute?.nodes;

      if (travPtsRaw && travPtsRaw.length >= 2) {
        const tPts = travPtsRaw.map((p) => {
          const { wx, wz } = toWorldCoords(p.x, p.y);
          return new THREE.Vector3(wx, 0.36, wz);
        });
        const tCurve = new THREE.CatmullRomCurve3(tPts, false, 'centripetal', 0.12);
        const tGeo = new THREE.TubeGeometry(tCurve, Math.max(16, tPts.length * 10), 0.32, 8, false);
        const tMat = new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          roughness: 0.75,
          metalness: 0.05,
        });
        dynamicRouteGroup.add(new THREE.Mesh(tGeo, tMat));
        dynToDispose.push({ geo: tGeo, mat: tMat });
      }

      if (remPtsRaw && remPtsRaw.length >= 2) {
        const rPts = remPtsRaw.map((p) => {
          const { wx, wz } = toWorldCoords(p.x, p.y);
          return new THREE.Vector3(wx, 0.44, wz);
        });
        const rCurve = new THREE.CatmullRomCurve3(rPts, false, 'centripetal', 0.12);
        const totalLen = Math.max(1, rCurve.getLength());
        const dotCount = Math.max(6, Math.min(120, Math.floor(totalLen / 1.35)));
        const dotGeo = new THREE.SphereGeometry(0.36, 10, 10);
        const dotMat = new THREE.MeshStandardMaterial({
          color: 0x1a73e8,
          emissive: 0x1d4ed8,
          emissiveIntensity: 0.45,
          roughness: 0.25,
          metalness: 0.1,
        });
        const dots = new THREE.InstancedMesh(dotGeo, dotMat, dotCount);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < dotCount; i++) {
          const t = i / Math.max(1, dotCount - 1);
          rCurve.getPointAt(t, _curvePoint);
          dummy.position.set(_curvePoint.x, 0.62, _curvePoint.z);
          dummy.updateMatrix();
          dots.setMatrixAt(i, dummy.matrix);
        }
        dots.instanceMatrix.needsUpdate = true;
        dots.computeBoundingSphere();
        dynamicRouteGroup.add(dots);
        dynToDispose.push({ geo: dotGeo, mat: dotMat });

        // White casing ribbon under the blue dots for contrast on asphalt roads
        const casingGeo = new THREE.TubeGeometry(rCurve, Math.max(24, rPts.length * 10), 0.16, 6, false);
        const casingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 });
        dynamicRouteGroup.add(new THREE.Mesh(casingGeo, casingMat));
        dynToDispose.push({ geo: casingGeo, mat: casingMat });
      }
    };

    if (activeRoute?.found && activeRoute.nodes.length >= 2) {
      const pts = activeRoute.nodes.map((n) => {
        const { wx, wz } = toWorldCoords(n.x, n.y);
        return new THREE.Vector3(wx, 0.48, wz);
      });

      routeCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.18);

      // In liveMode we use dynamicRouteGroup (blue dotted beads + travelled gray line) exclusively
      if (!liveModeRef.current) {
        const totalLen = routeCurve.getLength();
        const dotCount = Math.max(8, Math.min(100, Math.floor(totalLen / 1.4)));
        const dotGeo = new THREE.SphereGeometry(0.34, 10, 10);
        const dotMat = new THREE.MeshStandardMaterial({
          color: 0x1a73e8,
          emissive: 0x1d4ed8,
          emissiveIntensity: 0.48,
          roughness: 0.25,
        });
        const dots = new THREE.InstancedMesh(dotGeo, dotMat, dotCount);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < dotCount; i++) {
          const t = i / Math.max(1, dotCount - 1);
          routeCurve.getPointAt(t, _curvePoint);
          dummy.position.set(_curvePoint.x, 0.65, _curvePoint.z);
          dummy.updateMatrix();
          dots.setMatrixAt(i, dummy.matrix);
        }
        dots.instanceMatrix.needsUpdate = true;
        dots.computeBoundingSphere();
        routeGroup.add(dots);
        routeMeshesToDispose.push({ geo: dotGeo, mat: dotMat });

        // Animated preview traveler (hidden in liveMode!)
        routeTraveler = new THREE.Group();
        const travMat = new THREE.MeshPhysicalMaterial({
          color: 0x1a73e8,
          emissive: 0x1d4ed8,
          emissiveIntensity: 0.45,
          metalness: 0.25,
          roughness: 0.2,
        });
        const coneGeo = new THREE.ConeGeometry(0.85, 1.9, 12);
        coneGeo.rotateX(Math.PI / 2);
        const cone = new THREE.Mesh(coneGeo, travMat);
        cone.position.y = 1.45;
        const haloGeo = new THREE.TorusGeometry(1.15, 0.1, 10, 24);
        const haloMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 0.95;
        routeTraveler.add(cone, halo);
        routeGroup.add(routeTraveler);
        routeMeshesToDispose.push({ geo: coneGeo, mat: travMat });
        routeMeshesToDispose.push({ geo: haloGeo, mat: haloMat });
      }

      // Subtle waypoint turn nodes along route
      const turnGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.22, 16);
      const turnMat = new THREE.MeshStandardMaterial({
        color: 0x1e40af,
        emissive: 0x2563eb,
        emissiveIntensity: 0.35,
      });
      routeMeshesToDispose.push({ geo: turnGeo, mat: turnMat });
      for (let i = 1; i < pts.length - 1; i++) {
        const marker = new THREE.Mesh(turnGeo, turnMat);
        marker.position.set(pts[i].x, 0.32, pts[i].z);
        routeGroup.add(marker);
      }
    }

    // Pointer picking (building click & hover)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const getHitLocation = (clientX: number, clientY: number): CampusLocation | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      if (hits.length === 0) return null;
      const locId = hits[0].object.userData.locationId as number | undefined;
      if (!locId) return null;
      return locWorldPosMap.get(locId)?.loc ?? null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const handlePointerMove = (e: PointerEvent) => {
      const hit = getHitLocation(e.clientX, e.clientY);
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
      setHoveredLoc((prev) => (prev?.id === hit?.id ? prev : hit));
    };
    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return;
      const hit = getHitLocation(e.clientX, e.clientY);
      if (hit) onSelectRef.current(hit);
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    let lastUiSync = 0;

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
          frameId = window.setTimeout(cb, 75);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();

      // Toggle blueprint base visibility
      blueprintPlane.visible = showBlueprintRef.current;

      // Update highlight rings
      const { startLocationId: sId, destinationLocationId: dId, selectedLocationId: selId } =
        sceneIdsRef.current;
      const sEntry = sId ? locWorldPosMap.get(sId) : null;
      const dEntry = dId ? locWorldPosMap.get(dId) : null;
      const selEntry = selId ? locWorldPosMap.get(selId) : null;

      if (sEntry) {
        startRing.visible = true;
        startRing.position.set(sEntry.wx, 0.09, sEntry.wz);
      } else {
        startRing.visible = false;
      }

      if (dEntry) {
        destRing.visible = true;
        destRing.position.set(dEntry.wx, 0.1, dEntry.wz);
        destBeaconGroup.visible = true;
        destBeaconGroup.position.set(dEntry.wx, 0, dEntry.wz);
        diamond.rotation.y = elapsed * 1.4;
        diamond.position.y = 9.3 + Math.sin(elapsed * 2.2) * 0.35;
      } else {
        destRing.visible = false;
        destBeaconGroup.visible = false;
      }

      if (selEntry && selId !== dId && selId !== sId) {
        selectRing.visible = true;
        selectRing.position.set(selEntry.wx, 0.08, selEntry.wz);
      } else {
        selectRing.visible = false;
      }

      // Rebuild live travelled vs remaining blue dotted beads when props update
      if (liveModeRef.current && dynamicRouteDirtyRef.current) {
        dynamicRouteDirtyRef.current = false;
        rebuildDynamicRouteMeshes();
      }

      // Update real live GPS location marker in 3D space (smoothly damped)
      const live = livePosRef.current;
      if (live) {
        const { wx, wz } = toWorldCoords(live.x, live.y);
        if (!liveMarkerGroup.visible) {
          liveMarkerGroup.position.set(wx, 0, wz);
        } else {
          liveMarkerGroup.position.x = THREE.MathUtils.damp(liveMarkerGroup.position.x, wx, 7, dt);
          liveMarkerGroup.position.z = THREE.MathUtils.damp(liveMarkerGroup.position.z, wz, 7, dt);
        }
        liveMarkerGroup.visible = true;

        if (live.accuracyMeters && Number.isFinite(live.accuracyMeters)) {
          const accUnits = live.accuracyMeters / Math.max(0.2, metersPerUnitRef.current);
          const worldRadius = Math.max(1.5, Math.min(12, accUnits * BLUEPRINT_SCALE));
          liveAccRing.scale.set(worldRadius, worldRadius, 1);
          liveAccRing.visible = true;
        } else {
          liveAccRing.visible = false;
        }

        if (live.headingDeg != null && Number.isFinite(live.headingDeg)) {
          headingCone.rotation.z = 0;
          headingCone.rotation.y = (-live.headingDeg * Math.PI) / 180;
          headingCone.visible = true;
        } else {
          headingCone.visible = false;
        }

        if (liveModeRef.current && presetRef.current === 'follow') {
          _targetLookAt.set(liveMarkerGroup.position.x, 1.0, liveMarkerGroup.position.z);
          _targetCamPos.set(
            liveMarkerGroup.position.x - 10,
            26,
            liveMarkerGroup.position.z + 24,
          );
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 3.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 3.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 3.5, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLookAt.x, 4.5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLookAt.y, 4.5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLookAt.z, 4.5, dt);
        }
      } else {
        liveMarkerGroup.visible = false;
      }

      // Advance animated traveler along A* route (preview mode only, never in live GPS mode)
      if (!liveModeRef.current && routeCurve && routeTraveler) {
        let p = routeProgressRef.current;
        if (isPlayingRef.current) {
          const durationScale = Math.max(8, Math.min(24, routeCurve.getLength() * 0.22));
          p = (p + dt / durationScale) % 1;
          routeProgressRef.current = p;
          if (elapsed - lastUiSync > 0.08) {
            lastUiSync = elapsed;
            setRouteProgress(p);
          }
        }
        routeCurve.getPointAt(p, _curvePoint);
        routeCurve.getTangentAt(p, _curveTangent);
        routeTraveler.position.copy(_curvePoint);
        routeTraveler.lookAt(
          _curvePoint.x + _curveTangent.x,
          _curvePoint.y,
          _curvePoint.z + _curveTangent.z,
        );

        // Follow camera mode smoothly trails behind traveler
        if (presetRef.current === 'follow') {
          _targetLookAt.set(_curvePoint.x, 1.5, _curvePoint.z);
          _targetCamPos.set(
            _curvePoint.x - _curveTangent.x * 18,
            13.5,
            _curvePoint.z - _curveTangent.z * 18,
          );
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 4, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 4, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 4, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLookAt.x, 5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLookAt.y, 5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLookAt.z, 5, dt);
        }
      }

      // Smooth damped camera preset transitions
      if (cameraTransitionActiveRef.current && presetRef.current !== 'follow') {
        const dest = cameraDestRef.current;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, dest.pos.x, 6, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, dest.pos.y, 6, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, dest.pos.z, 6, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, dest.target.x, 6, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, dest.target.y, 6, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, dest.target.z, 6, dt);

        if (
          camera.position.distanceTo(dest.pos) < 0.15 &&
          controls.target.distanceTo(dest.target) < 0.15
        ) {
          cameraTransitionActiveRef.current = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      // Update projected DOM labels cleanly without React re-renders
      const w = renderer.domElement.clientWidth || 800;
      const h = renderer.domElement.clientHeight || 520;
      const lMode = labelModeRef.current;

      labelRefs.current.forEach((btn, id) => {
        if (lMode === 'off') {
          btn.style.display = 'none';
          return;
        }
        const entry = locWorldPosMap.get(id);
        if (!entry) {
          btn.style.display = 'none';
          return;
        }
        const isPriority =
          id === sId || id === dId || id === selId || KEY_BUILDING_SLUGS.has(entry.loc.slug);
        if (lMode === 'key' && !isPriority) {
          btn.style.display = 'none';
          return;
        }

        _projVec.set(entry.wx, entry.heightY + 1.1, entry.wz);
        _projVec.project(camera);
        if (_projVec.z > 1 || _projVec.z < -1) {
          btn.style.display = 'none';
          return;
        }
        const sx = (_projVec.x * 0.5 + 0.5) * w;
        const sy = (-_projVec.y * 0.5 + 0.5) * h;
        if (sx < -60 || sx > w + 60 || sy < -30 || sy > h + 30) {
          btn.style.display = 'none';
          return;
        }

        btn.style.display = 'block';
        btn.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      });

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', cancelAutoCam);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);

      campusGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
      });
      networkGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
      });
      treesGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
      });
      routeMeshesToDispose.forEach(({ geo, mat }) => {
        geo.dispose();
        mat.dispose();
      });
      dynToDispose.forEach(({ geo, mat }) => {
        geo.dispose();
        mat.dispose();
      });
      liveCoreGeo.dispose();
      liveCoreMat.dispose();
      liveRimGeo.dispose();
      liveRimMat.dispose();
      liveAccGeo.dispose();
      liveAccMat.dispose();
      headingGeo.dispose();
      headingMat.dispose();
      apronGeo.dispose();
      apronMat.dispose();
      campusPadGeo.dispose();
      campusPadMat.dispose();
      blueprintPlaneGeo.dispose();
      blueprintPlaneMat.dispose();
      if (blueprintTexture) blueprintTexture.dispose();
      ringGeo.dispose();
      startRingMat.dispose();
      destRingMat.dispose();
      selectRingMat.dispose();
      poleGeo.dispose();
      poleMat.dispose();
      diamondGeo.dispose();
      diamondMat.dispose();
      mats.dispose();
      renderer.dispose();
    };
  }, [locations, pathways, activeRoute]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-slate-200 bg-[#e6edf5]">
      {/* WebGL Canvas Container */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Projected 3D Building Labels (no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {labeledLocations.map((loc) => {
          const isStart = loc.id === startLocationId;
          const isDest = loc.id === destinationLocationId;
          const isSelected = loc.id === selectedLocationId;
          return (
            <button
              key={loc.id}
              type="button"
              ref={(el) => {
                if (el) labelRefs.current.set(loc.id, el);
                else labelRefs.current.delete(loc.id);
              }}
              onClick={() => onSelectLocation(loc)}
              style={{ display: 'none' }}
              className={`pointer-events-auto absolute top-0 left-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap shadow-sm transition-colors ${
                isStart
                  ? 'border-emerald-500 bg-emerald-700 text-white'
                  : isDest
                    ? 'border-amber-400 bg-amber-600 text-white'
                    : isSelected
                      ? 'border-sky-400 bg-[#0B1E3B] text-white'
                      : !loc.walkable
                        ? 'border-emerald-700/40 bg-emerald-950/85 text-emerald-100'
                        : 'border-slate-300 bg-white/95 text-slate-900 hover:border-[#0B1E3B]'
              }`}
            >
              {loc.buildingCode && loc.buildingCode !== loc.name
                ? `${loc.buildingCode} · ${loc.name}`
                : loc.name}
            </button>
          );
        })}
      </div>

      {/* Top-Left Compact 360° Hint & Hover Chip (solid slate background, no blur) */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
        <div className="rounded-lg border border-slate-700/70 bg-slate-900/90 px-2.5 py-1 text-[11px] font-medium text-slate-100">
          360° Interactive Blueprint · Drag to rotate · Scroll to zoom · Right-drag to pan
        </div>
        {hoveredLoc && (
          <div className="rounded-lg border border-sky-400/50 bg-[#0B1E3B] px-2.5 py-1 text-[11px] font-semibold text-white">
            {hoveredLoc.name}
          </div>
        )}
      </div>

      {/* Active Route Live Step Readout (Top-Right when route active in preview mode) */}
      {!liveMode && activeRoute?.found && activeRoute.steps.length > 0 && (
        <div className="pointer-events-none absolute top-3 right-3 z-10 max-w-xs rounded-xl border border-slate-700/70 bg-slate-950/90 px-3 py-2 text-xs text-white">
          <div className="flex items-center justify-between gap-3 text-[10px] font-semibold text-sky-300">
            <span className="inline-flex items-center gap-1">
              <RouteIcon className="h-3 w-3" />
              3D Route Preview
            </span>
            <span className="font-mono tabular-nums">
              {currentRouteStepInfo?.coveredMeters ?? 0} / {activeRoute.totalDistanceMeters} m
            </span>
          </div>
          {currentRouteStepInfo && (
            <div className="mt-1 font-medium text-white">
              Step {currentRouteStepInfo.step.stepIndex}: {currentRouteStepInfo.step.instruction}
            </div>
          )}
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (no side panels occluding canvas) */}
      <div className="absolute right-3 bottom-3 left-3 z-20 flex flex-col items-center gap-1.5 pointer-events-none">
        {dockExpanded ? (
          <div className="pointer-events-auto flex w-full max-w-3xl flex-col gap-2 rounded-xl border border-slate-700/80 bg-slate-950/92 p-2.5 text-white shadow-lg">
            {/* Row 1: Camera Presets + Layers */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['overview', 'Overview'],
                    ['isometric', 'Isometric'],
                    ['top', 'Top Blueprint'],
                  ] as Array<[CameraPreset, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyPreset(key)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      preset === key
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                {activeRoute?.found && activeRoute.nodes.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => applyPreset('follow')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      preset === 'follow'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    <Compass className="h-3 w-3" />
                    Follow Route
                  </button>
                )}
                {(selectedLocationId || destinationLocationId || startLocationId) && (
                  <button
                    type="button"
                    onClick={focusSelectedBuilding}
                    className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <Eye className="h-3 w-3" />
                    Focus Pin
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setLabelMode((m) => (m === 'key' ? 'all' : m === 'all' ? 'off' : 'key'))
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
                >
                  <Layers className="h-3 w-3 text-sky-400" />
                  Labels: {labelMode === 'key' ? 'Key' : labelMode === 'all' ? 'All' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowBlueprintGround((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                    showBlueprintGround
                      ? 'border-sky-500/60 bg-sky-950 text-sky-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  <MapIcon className="h-3 w-3" />
                  Blueprint Base
                </button>
                <button
                  type="button"
                  onClick={() => setDockExpanded(false)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                  Hide
                </button>
              </div>
            </div>

            {/* Row 2: Route Animation Playback Scrubber (preview mode only — never fake movement in live GPS mode) */}
            {!liveMode && activeRoute?.found && activeRoute.nodes.length >= 2 && (
              <div className="flex items-center gap-2 border-t border-slate-800 pt-2">
                <button
                  type="button"
                  onClick={() => setIsPlayingRoute((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                >
                  {isPlayingRoute ? (
                    <>
                      <Pause className="h-3 w-3" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3" /> Play
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    routeProgressRef.current = 0;
                    setRouteProgress(0);
                    setIsPlayingRoute(true);
                  }}
                  title="Replay animated route"
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={routeProgress}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    routeProgressRef.current = val;
                    setRouteProgress(val);
                  }}
                  className="flex-1 accent-sky-400"
                />
                <span className="w-14 text-right font-mono text-[11px] text-slate-300 tabular-nums">
                  {Math.round(routeProgress * 100)}%
                </span>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDockExpanded(true)}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-1.5 text-[11px] font-semibold text-white shadow"
          >
            <ChevronUp className="h-3.5 w-3.5" />
            Show 3D Controls
          </button>
        )}
      </div>
    </div>
  );
};
