export type LocationCategory =
  | 'Entrance'
  | 'Administrative'
  | 'Academic'
  | 'Library'
  | 'Hostel'
  | 'Dining'
  | 'Parking'
  | 'Sports & Grounds'
  | 'Facility'
  | 'Junction';

export type NodeType =
  | 'building'
  | 'entrance'
  | 'junction'
  | 'pathway'
  | 'facility'
  | 'parking'
  | 'zone';

export interface CampusLocation {
  id: number;
  slug: string;
  name: string;
  altName: string;
  category: LocationCategory | string;
  nodeType: NodeType | string;
  x: number; // Normalized 0..1000
  y: number; // Normalized 0..700
  latitude?: number | null;
  longitude?: number | null;
  width: number;
  height: number;
  buildingCode: string;
  description: string;
  departments: string[];
  facilities: string[];
  searchableRooms: string[];
  accessible: boolean;
  walkable: boolean;
  sourceUrl: string;
  verified: boolean;
}

export interface PathwayEdge {
  id: number;
  fromLocationId: number;
  toLocationId: number;
  distanceMeters: number;
  distanceStatus: 'measured' | 'estimated' | string;
  pathType: 'pedestrian_walkway' | 'paved_road' | 'campus_corridor' | 'steps_accessible' | string;
  accessible: boolean;
  restricted: boolean;
  verified: boolean;
  bidirectional: boolean;
  directionNote?: string;
  notes: string;
}

export type TurnInstructionType =
  | 'start'
  | 'straight'
  | 'slight-left'
  | 'left'
  | 'sharp-left'
  | 'slight-right'
  | 'right'
  | 'sharp-right'
  | 'uturn'
  | 'arrive';

export interface RouteStep {
  stepIndex: number;
  fromNode: CampusLocation;
  toNode: CampusLocation;
  edge: PathwayEdge;
  distanceMeters: number;
  bearingDeg: number;
  turn: TurnInstructionType;
  instruction: string;
}

export interface AStarResult {
  found: boolean;
  error?: string;
  nodes: CampusLocation[];
  edges: PathwayEdge[];
  steps: RouteStep[];
  totalDistanceMeters: number;
  estimatedDurationSec: number;
  hasEstimatedEdges: boolean;
  visitedCount: number;
}

export const OFFICIAL_IMAGE_FOLDERS = [
  'Main Entrance',
  'Administrative Block',
  'A Block',
  'B Block',
  'C Block',
  'D Block',
  'E Block',
  'BGS Block I',
  'BGS Block II',
  'Central Library',
  'Boys Senior Hostel',
  'Boys Junior Hostel',
  'Canteen',
  'Polytechnic Block',
  'AIBM Block',
  'Amphitheatre',
  'Play Ground',
  'Gardens',
  'Parking Areas',
  'Other verified facilities',
] as const;

export type OfficialImageFolder = (typeof OFFICIAL_IMAGE_FOLDERS)[number];

export interface LandmarkImageRecord {
  id: number;
  locationId: number;
  locationName?: string;
  label: string;
  folderCategory: OfficialImageFolder | string;
  imageDataUrl: string;
  descriptor: number[];
  sourceType: 'official_ait' | 'admin_upload' | 'video_keyframe' | string;
  sourceUrl: string;
  verificationStatus: 'VERIFIED' | 'UNVERIFIED' | 'REJECTED' | string;
  isExteriorLandmark: boolean;
  viewAngle?: string;
  headingDeg?: number | null;
  indoorZone?: boolean;
  videoTimestampSec: number | null;
  frameNumber: number | null;
  confidenceThreshold: number;
  verified: boolean;
  uploadedByUid: string;
  createdAt: string;
}

export interface VisionMatchCandidate {
  landmarkId: number;
  locationId: number;
  locationName: string;
  label: string;
  similarity: number;
  imageDataUrl: string;
}

export interface VisionRecognitionResult {
  status: 'verified' | 'uncertain' | 'unknown' | 'no_reference_database' | 'poor_quality';
  detectedLocationId: number | null;
  detectedLocationName: string | null;
  confidence: number;
  message: string;
  qualityIssues: string[];
  candidates: VisionMatchCandidate[];
  aiSignboardHint?: string;
  frameTimestamp: number;
}

export interface VisualRouteStep {
  order: number;
  locationId: number | null;
  label: string;
  timestampSec: number;
  landmarkImageId?: number;
  verified: boolean;
}

export interface VisualRouteSequence {
  id: number;
  name: string;
  startLocationId: number;
  endLocationId: number;
  orderedStepsJson: VisualRouteStep[];
  verified: boolean;
  createdAt: string;
}

export interface VideoProcessingReport {
  durationSec: number;
  fps: number;
  resolution: string;
  totalExtractedFrames: number;
  filteredBlurryFrames: number;
  filteredDuplicateFrames: number;
  selectedKeyframes: number;
  detectedTurns: number;
  identifiedLandmarks: Array<{
    frameNumber: number;
    timestampSec: number;
    sharpnessScore: number;
    sceneDelta: number;
    isTurnCandidate: boolean;
    suggestedLocationId: number | null;
    suggestedLocationName: string;
    confidence: number;
    landmarkImageId?: number;
    imageDataUrl: string;
  }>;
  pathwaySegments: string[];
  errors: string[];
}

export interface VideoProcessingJob {
  id: number;
  filename: string;
  durationSec: number;
  totalExtractedFrames: number;
  selectedKeyframes: number;
  detectedTurns: number;
  reportJson: VideoProcessingReport;
  status: string;
  uploadedByUid: string;
  createdAt: string;
}

export interface NavigationHistoryRecord {
  id: number;
  startLocationId: number | null;
  endLocationId: number | null;
  startName: string;
  endName: string;
  distanceMeters: number;
  durationSec: number;
  status: string;
  rerouteCount: number;
  verifiedArrival: boolean;
  createdAt: string;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: 'student' | 'admin' | string;
}
