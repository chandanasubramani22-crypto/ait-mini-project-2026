import React, { useEffect, useRef, useState } from 'react';
import { Layers, LocateFixed, Minus, Plus, RotateCcw } from 'lucide-react';
import type { AlternateRouteOption } from '../navigation/liveGpsTracker.ts';
import type { AStarResult, CampusLocation, PathwayEdge } from '../shared/types.ts';

export interface LiveMapPosition {
  x: number;
  y: number;
  headingDeg?: number | null;
  accuracyMeters?: number | null;
  source?: 'gps' | 'camera';
}

interface CampusSvgMapProps {
  locations: CampusLocation[];
  pathways: PathwayEdge[];
  activeRoute: AStarResult | null;
  alternateRoutes?: AlternateRouteOption[];
  onSelectAlternateRoute?: (route: AStarResult) => void;
  startLocationId: number | null;
  destinationLocationId: number | null;
  selectedLocationId: number | null;
  currentStepIndex?: number;
  showJunctions?: boolean;
  calibrationMode?: boolean;
  defaultBlueprintOverlay?: boolean;
  showBlueprintOverlayExternal?: boolean;
  blueDottedRoute?: boolean;
  navigationPuckMode?: boolean;
  mapRotationDeg?: number;
  travelledCoords?: Array<{ x: number; y: number }>;
  remainingCoords?: Array<{ x: number; y: number }>;
  livePosition?: LiveMapPosition | null;
  metersPerUnit?: number;
  followLivePosition?: boolean;
  onUserPan?: () => void;
  hideInternalControls?: boolean;
  hideLegend?: boolean;
  onSelectLocation?: (location: CampusLocation) => void;
  onUpdateNodePosition?: (locationId: number, x: number, y: number) => void;
}

const STREET_BUILDING_PALETTE: Record<
  string,
  { fill: string; stroke: string; label: string; pinBg: string; pinGlyph: string }
> = {
  Entrance: { fill: '#E8F0FE', stroke: '#93C5FD', label: '#1E3A8A', pinBg: '#0E6B47', pinGlyph: 'G' },
  Administrative: { fill: '#F7DEC3', stroke: '#D4A373', label: '#7C2D12', pinBg: '#B45309', pinGlyph: 'A' },
  Academic: { fill: '#FFF4DC', stroke: '#DFC48F', label: '#475569', pinBg: '#2563EB', pinGlyph: 'B' },
  Library: { fill: '#E3F5F8', stroke: '#93C9D4', label: '#0E7490', pinBg: '#0E7490', pinGlyph: 'L' },
  Hostel: { fill: '#FCECD9', stroke: '#E0B98C', label: '#7C2D12', pinBg: '#C2410C', pinGlyph: 'H' },
  Dining: { fill: '#FEF0C7', stroke: '#E5BE67', label: '#92400E', pinBg: '#D97706', pinGlyph: 'C' },
  Parking: { fill: '#E9EEF5', stroke: '#CBD5E1', label: '#334155', pinBg: '#4285F4', pinGlyph: 'P' },
  Facility: { fill: '#E7F5EA', stroke: '#A7D7B2', label: '#166534', pinBg: '#15803D', pinGlyph: 'F' },
};

const ROAD_LABELS: Array<{ x: number; y: number; text: string; rot: number; size?: number }> = [
  { x: 120, y: 440, text: 'BGS Circle & NH 173', rot: -18.5, size: 7.5 },
  { x: 465, y: 245, text: 'Beekanahalli Rd', rot: -34, size: 7.5 },
  { x: 480, y: 615, text: 'Water Tank Road', rot: 0, size: 8 },
  { x: 356, y: 432, text: 'Main Ave', rot: 14, size: 7 },
  { x: 500, y: 416, text: 'Central Campus Rd', rot: -8, size: 7 },
  { x: 678, y: 374, text: 'Admin Ave', rot: 22, size: 6.8 },
  { x: 625, y: 286, text: 'Hostel Rd', rot: -65, size: 6.8 },
  { x: 455, y: 516, text: 'Back Gate Rd', rot: 54, size: 6.8 },
];

export const CampusSvgMap: React.FC<CampusSvgMapProps> = ({
  locations,
  pathways,
  activeRoute,
  alternateRoutes = [],
  onSelectAlternateRoute,
  startLocationId,
  destinationLocationId,
  selectedLocationId,
  currentStepIndex = 0,
  showJunctions = true,
  calibrationMode = false,
  defaultBlueprintOverlay = false,
  showBlueprintOverlayExternal,
  blueDottedRoute = true,
  navigationPuckMode = false,
  mapRotationDeg = 0,
  travelledCoords,
  remainingCoords,
  livePosition = null,
  metersPerUnit = 0.55,
  followLivePosition = false,
  onUserPan,
  hideInternalControls = false,
  hideLegend = false,
  onSelectLocation,
  onUpdateNodePosition,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(followLivePosition ? 1.85 : 1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [internalBlueprint, setInternalBlueprint] = useState(defaultBlueprintOverlay);
  const showBlueprint = showBlueprintOverlayExternal ?? internalBlueprint;

  const [draggingMap, setDraggingMap] = useState<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<number | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);

  const locationMap = new Map<number, CampusLocation>();
  for (const loc of locations) locationMap.set(loc.id, loc);

  const activeEdgeIds = new Set(activeRoute?.edges.map((e) => e.id) ?? []);
  const activeNodeIds = new Set(activeRoute?.nodes.map((n) => n.id) ?? []);

  // Smoothly follow live GPS or current navigation puck position
  useEffect(() => {
    if (!followLivePosition) return;
    const target =
      livePosition ??
      (startLocationId ? locationMap.get(startLocationId) : null) ??
      activeRoute?.nodes[0] ??
      null;
    if (!target) return;
    setPan({
      x: Math.max(-420, Math.min(420, 500 - target.x)),
      y: Math.max(-310, Math.min(310, 350 - target.y)),
    });
    setZoom((z) => (z < 1.6 ? 1.9 : z));
  }, [followLivePosition, livePosition?.x, livePosition?.y, startLocationId]);

  // Wheel zoom support on desktop
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.18 : 0.18;
      setZoom((z) => Math.max(0.75, Math.min(3.4, Math.round((z + delta) * 100) / 100)));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  // Pinch-to-zoom support on touch devices
  const handleTouchStart = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartZoomRef.current = zoom;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const scale = dist / pinchStartDistRef.current;
      setZoom(Math.max(0.75, Math.min(3.4, Math.round(pinchStartZoomRef.current * scale * 100) / 100)));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length < 2) {
      pinchStartDistRef.current = null;
    }
  };

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 500, y: 350 };
    const rect = svg.getBoundingClientRect();
    const vbWidth = 1000 / zoom;
    const vbHeight = 700 / zoom;
    const vbX = 500 - vbWidth / 2 - pan.x;
    const vbY = 350 - vbHeight / 2 - pan.y;
    const x = vbX + ((clientX - rect.left) / rect.width) * vbWidth;
    const y = vbY + ((clientY - rect.top) / rect.height) * vbHeight;
    return {
      x: Math.round(Math.max(20, Math.min(980, x))),
      y: Math.round(Math.max(20, Math.min(680, y))),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingNodeId !== null) return;
    setDraggingMap({
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (calibrationMode && draggingNodeId !== null && onUpdateNodePosition) {
      const coords = toSvgCoords(e.clientX, e.clientY);
      onUpdateNodePosition(draggingNodeId, coords.x, coords.y);
      return;
    }
    if (!draggingMap) return;
    const rawDx = (e.clientX - draggingMap.startX) / zoom;
    const rawDy = (e.clientY - draggingMap.startY) / zoom;
    const rad = (-mapRotationDeg * Math.PI) / 180;
    const dx = rawDx * Math.cos(rad) - rawDy * Math.sin(rad);
    const dy = rawDx * Math.sin(rad) + rawDy * Math.cos(rad);
    if (Math.hypot(dx, dy) > 4) onUserPan?.();
    setPan({
      x: Math.max(-420, Math.min(420, draggingMap.origX + dx)),
      y: Math.max(-310, Math.min(310, draggingMap.origY + dy)),
    });
  };

  const handlePointerUp = () => {
    setDraggingMap(null);
    setDraggingNodeId(null);
  };

  const recenterOnStart = () => {
    const focus = livePosition ?? (startLocationId ? locationMap.get(startLocationId) : null);
    if (focus) {
      setZoom(1.9);
      setPan({ x: 500 - focus.x, y: 350 - focus.y });
    } else {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  };

  const vbWidth = 1000 / zoom;
  const vbHeight = 700 / zoom;
  const vbX = 500 - vbWidth / 2 - pan.x;
  const vbY = 350 - vbHeight / 2 - pan.y;

  const zones = locations.filter((l) => l.nodeType === 'zone');
  const buildings = locations.filter((l) => l.nodeType !== 'zone' && l.nodeType !== 'junction');
  const junctions = locations.filter((l) => l.nodeType === 'junction');

  const routePoints =
    activeRoute && activeRoute.found && activeRoute.nodes.length > 1
      ? activeRoute.nodes.map((n) => `${n.x},${n.y}`).join(' ')
      : '';

  const travelledPointsStr =
    travelledCoords && travelledCoords.length > 1
      ? travelledCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
      : '';

  const remainingPointsStr =
    remainingCoords && remainingCoords.length > 1
      ? remainingCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
      : routePoints;

  const activeCurrentNode =
    livePosition ??
    (activeRoute && activeRoute.nodes[currentStepIndex]
      ? activeRoute.nodes[currentStepIndex]
      : startLocationId
        ? locationMap.get(startLocationId)
        : null);

  const accuracyRadiusUnits =
    livePosition?.accuracyMeters && Number.isFinite(livePosition.accuracyMeters)
      ? Math.max(12, Math.min(85, livePosition.accuracyMeters / Math.max(0.2, metersPerUnit)))
      : 0;

  const destNode = destinationLocationId ? locationMap.get(destinationLocationId) ?? null : null;

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl bg-[#EEF0F2]">
      {/* Internal Map Controls (hidden when full-screen navigation screen supplies its own floating stack) */}
      {!hideInternalControls && (
        <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-md">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3.4, Math.round((z + 0.3) * 100) / 100))}
            title="Zoom in"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.3) * 100) / 100))}
            title="Zoom out"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={recenterOnStart}
            title="Recenter on position"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
          >
            <LocateFixed className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setInternalBlueprint((b) => !b)}
            title="Toggle Blueprint Reference Overlay"
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
              showBlueprint ? 'bg-[#0E6B47] text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Layers className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            title="Reset view"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Compass & Scale Legend */}
      {!hideLegend && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-sm">
          <span className="font-mono font-semibold text-slate-900">N →</span>
          <span className="text-slate-300">|</span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-6 bg-slate-700" />
            <span className="font-mono tabular-nums">~50 m</span>
          </span>
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox={`${vbX} ${vbY} ${vbWidth} ${vbHeight}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={`h-full w-full touch-none select-none ${draggingMap ? 'cursor-grabbing' : 'cursor-grab'}`}
      >
        <defs>
          <pattern id="aitLawnDots" width="14" height="14" patternUnits="userSpaceOnUse">
            <rect width="14" height="14" fill="#CBEFD0" />
            <circle cx="4" cy="4" r="1.2" fill="#A6DFB0" />
            <circle cx="11" cy="10" r="1.0" fill="#95D6A1" />
          </pattern>
          <pattern id="aitTreeCanopy" width="22" height="22" patternUnits="userSpaceOnUse">
            <rect width="22" height="22" fill="#B6E0BC" />
            <circle cx="8" cy="8" r="5.5" fill="#94CE9D" opacity="0.5" />
            <circle cx="17" cy="16" r="4.5" fill="#82C28D" opacity="0.4" />
          </pattern>
          <filter id="aitSoftShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="1.2" stdDeviation="1.4" floodColor="#0F172A" floodOpacity="0.18" />
          </filter>
        </defs>

        <g
          transform={
            mapRotationDeg !== 0 && activeCurrentNode
              ? `rotate(${mapRotationDeg} ${activeCurrentNode.x} ${activeCurrentNode.y})`
              : undefined
          }
          style={{ transition: draggingMap ? 'none' : 'transform 280ms ease-out' }}
        >
          {/* Crisp Light Street-Map Base Canvas */}
          <rect x="-250" y="-250" width="1500" height="1200" fill="#EEF0F2" />

          {/* Campus Outer Parcel Polygon (from AIT blueprint) */}
          <polygon
            points="12,478 254,396 672,110 976,84 985,612 225,612"
            fill="#F7F8F9"
            stroke="#D6DCE2"
            strokeWidth="1.8"
          />

          {/* Optional Ground-Truth Blueprint Reference Layer */}
          {showBlueprint && (
            <image
              href="/assets/aistudio/blue_print_3b07aa7c.jpeg"
              x="0"
              y="78"
              width="1000"
              height="544"
              opacity="0.58"
              preserveAspectRatio="none"
            />
          )}

          {/* Non-Walkable Green Zones, Lawns, Play Grounds & Check Dam */}
          {!showBlueprint &&
            zones.map((zone) => {
              const isOvalGround = zone.slug === 'play-ground';
              const isCircleGround = zone.slug === 'play-ground-small';
              const isPlantation = zone.slug === 'tree-plantation';

              if (isOvalGround || isCircleGround) {
                return (
                  <g
                    key={zone.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectLocation?.(zone);
                    }}
                    className="cursor-pointer"
                  >
                    <ellipse
                      cx={zone.x}
                      cy={zone.y}
                      rx={zone.width / 2}
                      ry={zone.height / 2}
                      fill="#C5E9C8"
                      stroke="#9AD4A0"
                      strokeWidth="1.4"
                    />
                    {/* Subtle sports pitch markings */}
                    {isOvalGround && (
                      <ellipse
                        cx={zone.x}
                        cy={zone.y}
                        rx={zone.width * 0.34}
                        ry={zone.height * 0.3}
                        fill="none"
                        stroke="#A2DAA7"
                        strokeWidth="1.2"
                        strokeDasharray="4 4"
                      />
                    )}
                    <text
                      x={zone.x}
                      y={zone.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={isCircleGround ? '7.5' : '11'}
                      fontWeight="600"
                      fill="#1B5E20"
                      paintOrder="stroke"
                      stroke="#E9F7EB"
                      strokeWidth="2.5"
                      pointerEvents="none"
                    >
                      {zone.name}
                    </text>
                  </g>
                );
              }

              return (
                <g
                  key={zone.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectLocation?.(zone);
                  }}
                  className="cursor-pointer"
                >
                  {isPlantation ? (
                    <>
                      <path
                        d="M 800,110 Q 775,260 760,390 Q 730,515 718,610 L 986,610 L 976,84 Z"
                        fill="url(#aitTreeCanopy)"
                        stroke="#8EC997"
                        strokeWidth="1.2"
                      />
                      {/* Check Dam water body inside Tree Plantation (from AIT blueprint) */}
                      <polygon
                        points="835,455 868,470 872,510 830,520 824,480"
                        fill="#89C9F8"
                        stroke="#4BA3E3"
                        strokeWidth="1.2"
                      />
                      <text
                        x="850"
                        y="492"
                        textAnchor="middle"
                        fontSize="6.5"
                        fontWeight="600"
                        fill="#0C4A6E"
                        pointerEvents="none"
                      >
                        Check Dam
                      </text>
                      <text
                        x="892"
                        y="320"
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="600"
                        fill="#1B5E20"
                        paintOrder="stroke"
                        stroke="#D4F0D7"
                        strokeWidth="2.5"
                        pointerEvents="none"
                      >
                        Tree Plantation
                      </text>
                    </>
                  ) : (
                    <>
                      <rect
                        x={zone.x - zone.width / 2}
                        y={zone.y - zone.height / 2}
                        width={zone.width}
                        height={zone.height}
                        rx="10"
                        fill="url(#aitLawnDots)"
                        stroke="#A8DFB0"
                        strokeWidth="1"
                      />
                      <text
                        x={zone.x}
                        y={zone.y}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize="7.8"
                        fontWeight="600"
                        fill="#236B2F"
                        paintOrder="stroke"
                        stroke="#E9F7EB"
                        strokeWidth="2.2"
                        pointerEvents="none"
                      >
                        {zone.name}
                      </text>
                    </>
                  )}
                </g>
              );
            })}

          {/* Crisp Blueprint Boundary Roads (Google Maps Double-Cased White Roads) */}
          <g opacity={showBlueprint ? 0.5 : 1}>
            {/* NW Diagonal Road */}
            <path
              d="M -20 488 L 254 396 L 690 98"
              fill="none"
              stroke="#C5CCD3"
              strokeWidth="18"
              strokeLinecap="round"
            />
            <path
              d="M -20 488 L 254 396 L 690 98"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="14"
              strokeLinecap="round"
            />

            {/* Water Tank Road (South Boundary) */}
            <path
              d="M 40 615 L 1010 615"
              fill="none"
              stroke="#C5CCD3"
              strokeWidth="18"
              strokeLinecap="round"
            />
            <path
              d="M 40 615 L 1010 615"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="14"
              strokeLinecap="round"
            />
          </g>

          {/* Campus Internal Roads — Double-Stroke Street Casing Pass */}
          {pathways.map((edge) => {
            const from = locationMap.get(edge.fromLocationId);
            const to = locationMap.get(edge.toLocationId);
            if (!from || !to) return null;
            const isRoad = edge.pathType === 'paved_road';
            return (
              <line
                key={`casing-${edge.id}`}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={edge.restricted ? '#FCA5A5' : isRoad ? '#C7CED6' : '#DCE2E8'}
                strokeWidth={isRoad ? 11.5 : 5.5}
                strokeLinecap="round"
                opacity={showBlueprint ? 0.55 : 1}
              />
            );
          })}

          {/* Campus Internal Roads — Clean White Surface Pass */}
          {pathways.map((edge) => {
            const from = locationMap.get(edge.fromLocationId);
            const to = locationMap.get(edge.toLocationId);
            if (!from || !to) return null;
            const isRoad = edge.pathType === 'paved_road';
            return (
              <line
                key={`fill-${edge.id}`}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={edge.restricted ? '#FEE2E2' : isRoad ? '#FFFFFF' : '#F4F6F8'}
                strokeWidth={isRoad ? 8.5 : 3.2}
                strokeLinecap="round"
                strokeDasharray={edge.restricted ? '4 4' : isRoad ? 'none' : '5 3.5'}
                opacity={showBlueprint ? 0.65 : 1}
              />
            );
          })}

          {/* Subtle Rotated Road Labels */}
          {!showBlueprint &&
            ROAD_LABELS.map((lbl) => (
              <text
                key={lbl.text}
                x={lbl.x}
                y={lbl.y}
                textAnchor="middle"
                fontSize={lbl.size ?? 7.2}
                fontWeight="600"
                fill="#5F6368"
                paintOrder="stroke"
                stroke="#FFFFFF"
                strokeWidth="2.4"
                strokeLinejoin="round"
                transform={`rotate(${lbl.rot} ${lbl.x} ${lbl.y})`}
                pointerEvents="none"
              >
                {lbl.text}
              </text>
            ))}

          {/* Alternate A* Routes (Gray Dotted Paths + Floating Callout Pills) */}
          {alternateRoutes.map((alt, idx) => {
            const pts = alt.route.nodes.map((n) => `${n.x},${n.y}`).join(' ');
            const midNode = alt.route.nodes[Math.floor(alt.route.nodes.length / 2)];
            return (
              <g
                key={`alt-${idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectAlternateRoute?.(alt.route);
                }}
                className="cursor-pointer"
              >
                <polyline
                  points={pts}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="8.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.85"
                />
                <polyline
                  points={pts}
                  fill="none"
                  stroke="#80868B"
                  strokeWidth="4.6"
                  strokeDasharray="1 9.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {midNode && (
                  <g transform={`translate(${midNode.x}, ${midNode.y - 16})`} filter="url(#aitSoftShadow)">
                    <rect x="-32" y="-10" width="64" height="19" rx="6" fill="#FFFFFF" stroke="#DADCE0" strokeWidth="0.9" />
                    <text
                      x="0"
                      y="2.5"
                      textAnchor="middle"
                      fontSize="7.4"
                      fontWeight="600"
                      fill="#3C4043"
                    >
                      {alt.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Travelled Route Path (Muted Slate Gray) */}
          {travelledPointsStr && (
            <g pointerEvents="none">
              <polyline
                points={travelledPointsStr}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="9"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.85"
              />
              <polyline
                points={travelledPointsStr}
                fill="none"
                stroke="#9AA0A6"
                strokeWidth="4.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* Active A* Remaining Walking Route (Bold Dotted Blue Circles matching Reference) */}
          {remainingPointsStr && (
            <g pointerEvents="none">
              {blueDottedRoute ? (
                <>
                  <polyline
                    points={remainingPointsStr}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="10.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.94"
                  />
                  <polyline
                    points={remainingPointsStr}
                    fill="none"
                    stroke="#1A73E8"
                    strokeWidth="6"
                    strokeDasharray="0.5 10.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              ) : (
                <>
                  <polyline
                    points={remainingPointsStr}
                    fill="none"
                    stroke="#0E6B47"
                    strokeWidth="7.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.22"
                  />
                  <polyline
                    points={remainingPointsStr}
                    fill="none"
                    stroke="#0E6B47"
                    strokeWidth="4.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}
            </g>
          )}

          {/* Campus Building Footprints + Clean Category Micro-Pins */}
          {buildings.map((bld) => {
            const palette = STREET_BUILDING_PALETTE[bld.category] ?? STREET_BUILDING_PALETTE['Academic'];
            const isStart = startLocationId === bld.id;
            const isDest = destinationLocationId === bld.id;
            const isSelected = selectedLocationId === bld.id;
            const onRoute = activeNodeIds.has(bld.id);
            const isAmphi = bld.slug === 'amphitheater';
            const isParking = bld.category === 'Parking';
            const isAdmin = bld.slug === 'administrative-block';
            const showPin = isParking || bld.category === 'Dining' || bld.category === 'Library' || bld.category === 'Hostel';

            return (
              <g
                key={bld.id}
                onPointerDown={(e) => {
                  if (calibrationMode) {
                    e.stopPropagation();
                    setDraggingNodeId(bld.id);
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectLocation?.(bld);
                }}
                className="cursor-pointer"
                opacity={showBlueprint ? 0.88 : 1}
              >
                {(isSelected || isDest || isStart) && (
                  <rect
                    x={bld.x - bld.width / 2 - 3.5}
                    y={bld.y - bld.height / 2 - 3.5}
                    width={bld.width + 7}
                    height={bld.height + 7}
                    rx={isAmphi ? 38 : 8}
                    fill="none"
                    stroke={isDest ? '#DC2626' : isStart ? '#0E6B47' : '#1A73E8'}
                    strokeWidth="2.2"
                  />
                )}

                <rect
                  x={bld.x - bld.width / 2}
                  y={bld.y - bld.height / 2}
                  width={bld.width}
                  height={bld.height}
                  rx={isAmphi ? 36 : 5}
                  fill={isAdmin ? '#F7DEC3' : palette.fill}
                  stroke={onRoute ? '#1A73E8' : palette.stroke}
                  strokeWidth={onRoute ? 1.8 : 1.1}
                />

                {/* Small Google Maps-style circular category micro-pin */}
                {showPin && !showBlueprint && (
                  <g transform={`translate(${bld.x}, ${bld.y - bld.height / 2 - 2})`}>
                    <circle r="5.5" fill={palette.pinBg} stroke="#FFFFFF" strokeWidth="1.2" />
                    <text
                      y="2.2"
                      textAnchor="middle"
                      fontSize="6.2"
                      fontWeight="700"
                      fill="#FFFFFF"
                      pointerEvents="none"
                    >
                      {palette.pinGlyph}
                    </text>
                  </g>
                )}

                <text
                  x={bld.x}
                  y={bld.y + (bld.buildingCode ? -2 : 0.5)}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={bld.width < 60 ? '6.6' : '8'}
                  fontWeight="600"
                  fill={palette.label}
                  paintOrder="stroke"
                  stroke="#FFFFFF"
                  strokeWidth={showBlueprint ? '2.4' : '1.8'}
                  strokeLinejoin="round"
                  pointerEvents="none"
                >
                  {bld.name}
                </text>

                {bld.buildingCode && !isParking && (
                  <text
                    x={bld.x}
                    y={bld.y + 8}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="6.1"
                    fontWeight="500"
                    fill="#64748B"
                    pointerEvents="none"
                  >
                    {bld.buildingCode}
                  </text>
                )}
              </g>
            );
          })}

          {/* Road & Walkway Junctions (including Roundabout RA) */}
          {showJunctions &&
            junctions.map((jct) => {
              const onRoute = activeNodeIds.has(jct.id);
              const isSelected = selectedLocationId === jct.id;
              const isRA = jct.slug === 'jct-roundabout-ra';
              if (!isRA && !onRoute && !isSelected && !calibrationMode) return null;
              return (
                <g
                  key={jct.id}
                  onPointerDown={(e) => {
                    if (calibrationMode) {
                      e.stopPropagation();
                      setDraggingNodeId(jct.id);
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectLocation?.(jct);
                  }}
                  className="cursor-pointer"
                >
                  <circle
                    cx={jct.x}
                    cy={jct.y}
                    r={isRA ? 10 : isSelected ? 6 : 4}
                    fill={isRA ? '#EA580C' : isSelected ? '#F59E0B' : '#FFFFFF'}
                    stroke={isRA ? '#FFFFFF' : onRoute ? '#1A73E8' : '#64748B'}
                    strokeWidth={isRA ? 2 : 1.5}
                  />
                  {isRA && (
                    <text
                      x={jct.x}
                      y={jct.y + 0.5}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize="7"
                      fontWeight="700"
                      fill="#FFFFFF"
                      pointerEvents="none"
                    >
                      RA
                    </text>
                  )}
                </g>
              );
            })}

          {/* Destination Teardrop Pin */}
          {destNode && activeRoute?.found && (
            <g
              transform={`translate(${destNode.x}, ${destNode.y - destNode.height / 2 - 4})`}
              filter="url(#aitSoftShadow)"
              pointerEvents="none"
            >
              <path
                d="M 0 0 C -5 -7, -9 -11, -9 -16 A 9 9 0 1 1 9 -16 C 9 -11, 5 -7, 0 0 Z"
                fill="#EA4335"
                stroke="#FFFFFF"
                strokeWidth="1.6"
              />
              <circle cx="0" cy="-16" r="3.4" fill="#FFFFFF" />
            </g>
          )}

          {/* Live Blue Location Marker / Turn-by-Turn Navigation Puck */}
          {activeCurrentNode && (
            <g pointerEvents="none">
              {accuracyRadiusUnits > 0 && (
                <circle
                  cx={activeCurrentNode.x}
                  cy={activeCurrentNode.y}
                  r={accuracyRadiusUnits}
                  fill="#4285F4"
                  opacity="0.14"
                  stroke="#4285F4"
                  strokeWidth="0.9"
                  strokeOpacity="0.4"
                />
              )}

              {navigationPuckMode ? (
                <g
                  transform={`translate(${activeCurrentNode.x}, ${activeCurrentNode.y}) rotate(${
                    livePosition?.headingDeg != null && Number.isFinite(livePosition.headingDeg)
                      ? livePosition.headingDeg
                      : 0
                  })`}
                  filter="url(#aitSoftShadow)"
                >
                  {/* Subtle directional blue cone ahead of puck */}
                  <path
                    d="M 0 0 L -14 -30 A 33 33 0 0 1 14 -30 Z"
                    fill="#1A73E8"
                    opacity="0.22"
                  />
                  {/* Crisp white circular navigation puck matching reference screenshot */}
                  <circle r="12.5" fill="#FFFFFF" stroke="#DADCE0" strokeWidth="1" />
                  {/* Solid blue directional arrow chevron */}
                  <path
                    d="M 0 -8.5 L 6.8 6.5 L 0 3.2 L -6.8 6.5 Z"
                    fill="#1A73E8"
                  />
                </g>
              ) : (
                <>
                  {livePosition?.headingDeg != null && Number.isFinite(livePosition.headingDeg) && (
                    <path
                      d={`M ${activeCurrentNode.x} ${activeCurrentNode.y} L ${activeCurrentNode.x - 16} ${activeCurrentNode.y - 34} A 38 38 0 0 1 ${activeCurrentNode.x + 16} ${activeCurrentNode.y - 34} Z`}
                      fill="#1A73E8"
                      opacity="0.26"
                      transform={`rotate(${livePosition.headingDeg} ${activeCurrentNode.x} ${activeCurrentNode.y})`}
                    />
                  )}
                  <circle cx={activeCurrentNode.x} cy={activeCurrentNode.y} r="12" fill="#1A73E8" opacity="0.2" />
                  <circle
                    cx={activeCurrentNode.x}
                    cy={activeCurrentNode.y}
                    r="6.5"
                    fill="#1A73E8"
                    stroke="#FFFFFF"
                    strokeWidth="2.4"
                  />
                </>
              )}
            </g>
          )}
        </g>
      </svg>
    </div>
  );
};
