import React, { useEffect, useMemo, useState } from 'react';
import {
  requestCampusGpsFix,
  saveLocalGpsAnchor,
} from '../utils/campusGps.ts';
import {
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  FolderOpen,
  ImageOff,
  ImagePlus,
  MapPin,
  Plus,
  RefreshCw,
  Route,
  Shield,
  Trash2,
  Upload,
  Video,
  XCircle,
} from 'lucide-react';
import {
  OFFICIAL_IMAGE_FOLDERS,
  type CampusLocation,
  type LandmarkImageRecord,
  type OfficialImageFolder,
  type PathwayEdge,
  type UserProfile,
  type VideoProcessingJob,
  type VisualRouteSequence,
} from '../shared/types.ts';
import { calculateAStarRoute } from '../shared/astar.ts';
import { runCampusNavigationTestSuite } from '../shared/astarTests.ts';
import { extractDescriptorFromDataUrl, extractDescriptorFromImageFile } from '../vision/cameraService.ts';
import { authFetch } from '../lib/firebase.ts';
import { CampusSvgMap } from '../components/CampusSvgMap.tsx';

interface AdminDashboardPageProps {
  userProfile: UserProfile | null;
  locations: CampusLocation[];
  pathways: PathwayEdge[];
  landmarks: LandmarkImageRecord[];
  visualRoutes: VisualRouteSequence[];
  videoJobs: VideoProcessingJob[];
  initialTab?: AdminTab;
  onRefreshData: () => Promise<void>;
  onSignIn: () => Promise<void>;
}

type AdminTab = 'landmarks' | 'video' | 'map' | 'tests';

const FOLDER_DEFAULT_SLUG: Record<OfficialImageFolder, string> = {
  'Main Entrance': 'ait-main-entrance',
  'Administrative Block': 'administrative-block',
  'A Block': 'a-block',
  'B Block': 'b-block',
  'C Block': 'c-block',
  'D Block': 'd-block',
  'E Block': 'e-block',
  'BGS Block I': 'bgs-block-1',
  'BGS Block II': 'bgs-block-2',
  'Central Library': 'central-library',
  'Boys Senior Hostel': 'boys-senior-hostel',
  'Boys Junior Hostel': 'boys-junior-hostel',
  'Canteen': 'canteen',
  'Polytechnic Block': 'polytechnic-block',
  'AIBM Block': 'aibm-block',
  'Amphitheatre': 'amphitheater',
  'Play Ground': 'play-ground',
  'Gardens': 'lawn-garden-west',
  'Parking Areas': 'student-parking',
  'Other verified facilities': 'red-cross-unit',
};

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  userProfile,
  locations,
  pathways,
  landmarks,
  visualRoutes,
  videoJobs,
  initialTab = 'landmarks',
  onRefreshData,
  onSignIn,
}) => {
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Video Processing State
  const [intervalSec, setIntervalSec] = useState(1.5);
  const [processingVideo, setProcessingVideo] = useState(false);

  // Authentic Campus Image Library & Verification State
  const [selectedFolder, setSelectedFolder] = useState<'ALL' | OfficialImageFolder>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'VERIFIED' | 'UNVERIFIED' | 'REJECTED'>('ALL');
  const [uploadFolder, setUploadFolder] = useState<OfficialImageFolder>('Main Entrance');
  const [uploadLocId, setUploadLocId] = useState<number>(
    () => locations.find((l) => l.slug === 'ait-main-entrance')?.id ?? locations[0]?.id ?? 1,
  );
  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadSourceUrl, setUploadSourceUrl] = useState('https://aitckm.edu.in/');
  const [uploadExterior, setUploadExterior] = useState(true);
  const [uploadVerifyNow, setUploadVerifyNow] = useState(false);
  const [uploadViewAngle, setUploadViewAngle] = useState('front');
  const [uploadHeadingDeg, setUploadHeadingDeg] = useState<string>('');
  const [uploadIndoorZone, setUploadIndoorZone] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [replacingId, setReplacingId] = useState<number | null>(null);

  // Map & Graph Editor State
  const [calibrationDrag, setCalibrationDrag] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const [newNodeName, setNewNodeName] = useState('');
  const [newNodeSlug, setNewNodeSlug] = useState('');
  const [newNodeCode, setNewNodeCode] = useState('');
  const [newNodeCat, setNewNodeCat] = useState('Academic');
  const [newNodeType, setNewNodeType] = useState('building');
  const [newNodeX, setNewNodeX] = useState(500);
  const [newNodeY, setNewNodeY] = useState(350);
  const [newNodeLat, setNewNodeLat] = useState('');
  const [newNodeLng, setNewNodeLng] = useState('');
  const [newNodeDesc, setNewNodeDesc] = useState('');
  const [editLat, setEditLat] = useState('');
  const [editLng, setEditLng] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editVerified, setEditVerified] = useState(false);
  const [newEdgeFrom, setNewEdgeFrom] = useState<number>(locations[0]?.id ?? 1);
  const [newEdgeTo, setNewEdgeTo] = useState<number>(locations[1]?.id ?? 2);
  const [newEdgeDist, setNewEdgeDist] = useState(45);
  const [newEdgeStatus, setNewEdgeStatus] = useState<'measured' | 'estimated'>('measured');
  const [newEdgePathType, setNewEdgePathType] = useState('pedestrian_walkway');
  const [newEdgeDirectionNote, setNewEdgeDirectionNote] = useState('');
  const [testStartId, setTestStartId] = useState<number>(
    () => locations.find((l) => l.slug === 'ait-main-entrance')?.id ?? locations[0]?.id ?? 1,
  );
  const [testEndId, setTestEndId] = useState<number>(
    () => locations.find((l) => l.slug === 'administrative-block')?.id ?? locations[1]?.id ?? 2,
  );

  // Logs & Tests State
  const [testResults, setTestResults] = useState(() =>
    runCampusNavigationTestSuite(locations, pathways),
  );
  const [adminLogs, setAdminLogs] = useState<Array<{
    id: number;
    eventType: string;
    detectedLocationName: string;
    confidence: number;
    details: string;
    createdAt: string;
  }>>([]);
  const [registeredUsers, setRegisteredUsers] = useState<UserProfile[]>([]);

  // Strictly separate Authentic Campus Photos from Video-Extracted Keyframes
  const authenticLandmarks = useMemo(
    () => landmarks.filter((lm) => lm.sourceType !== 'video_keyframe'),
    [landmarks],
  );
  const videoKeyframes = useMemo(
    () => landmarks.filter((lm) => lm.sourceType === 'video_keyframe'),
    [landmarks],
  );

  const folderStats = useMemo(() => {
    const map = new Map<string, { total: number; verified: number; unverified: number }>();
    for (const folder of OFFICIAL_IMAGE_FOLDERS) {
      map.set(folder, { total: 0, verified: 0, unverified: 0 });
    }
    for (const lm of authenticLandmarks) {
      const key = lm.folderCategory || 'Other verified facilities';
      const entry = map.get(key) ?? { total: 0, verified: 0, unverified: 0 };
      entry.total += 1;
      if (lm.verificationStatus === 'VERIFIED') entry.verified += 1;
      if (lm.verificationStatus === 'UNVERIFIED') entry.unverified += 1;
      map.set(key, entry);
    }
    return map;
  }, [authenticLandmarks]);

  const filteredAuthenticLandmarks = useMemo(() => {
    return authenticLandmarks.filter((lm) => {
      if (selectedFolder !== 'ALL' && lm.folderCategory !== selectedFolder) return false;
      if (statusFilter !== 'ALL' && lm.verificationStatus !== statusFilter) return false;
      return true;
    });
  }, [authenticLandmarks, selectedFolder, statusFilter]);

  const verifiedExteriorCount = useMemo(
    () =>
      authenticLandmarks.filter(
        (lm) => lm.verificationStatus === 'VERIFIED' && lm.isExteriorLandmark,
      ).length,
    [authenticLandmarks],
  );

  const missingFolderCount = useMemo(
    () =>
      OFFICIAL_IMAGE_FOLDERS.filter((f) => (folderStats.get(f)?.verified ?? 0) === 0).length,
    [folderStats],
  );

  const selectedNode = useMemo(
    () => locations.find((l) => l.id === selectedNodeId) ?? null,
    [locations, selectedNodeId],
  );

  useEffect(() => {
    if (!selectedNode) return;
    setEditLat(selectedNode.latitude != null ? String(selectedNode.latitude) : '');
    setEditLng(selectedNode.longitude != null ? String(selectedNode.longitude) : '');
    setEditCode(selectedNode.buildingCode ?? '');
    setEditDesc(selectedNode.description ?? '');
    setEditVerified(Boolean(selectedNode.verified));
  }, [selectedNode]);

  const selectedNodeStats = useMemo(() => {
    if (!selectedNode) return null;
    const verifiedPhotos = landmarks.filter(
      (lm) => lm.locationId === selectedNode.id && lm.verificationStatus === 'VERIFIED',
    ).length;
    const connectedEdges = pathways.filter(
      (e) => e.fromLocationId === selectedNode.id || e.toLocationId === selectedNode.id,
    ).length;
    return { verifiedPhotos, connectedEdges };
  }, [selectedNode, landmarks, pathways]);

  const testRoute = useMemo(
    () => calculateAStarRoute(locations, pathways, testStartId, testEndId),
    [locations, pathways, testStartId, testEndId],
  );

  const handleSelectFolder = (folder: 'ALL' | OfficialImageFolder) => {
    setSelectedFolder(folder);
    if (folder !== 'ALL') {
      setUploadFolder(folder);
      const defaultSlug = FOLDER_DEFAULT_SLUG[folder];
      const matchedLoc = locations.find((l) => l.slug === defaultSlug);
      if (matchedLoc) setUploadLocId(matchedLoc.id);
    }
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingVideo(true);
    setErrorBanner(null);
    setStatusBanner(null);
    try {
      const arrayBuf = await file.arrayBuffer();
      const res = await authFetch('/api/video/process', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Filename': file.name,
          'X-Interval-Sec': String(intervalSec),
        },
        body: arrayBuf,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Video processing failed');
      setStatusBanner(
        `Processed ${file.name}: extracted ${data.report.totalExtractedFrames} frames, selected ${data.report.selectedKeyframes} sharp keyframes (${data.report.detectedTurns} turns detected). Video frames remain UNVERIFIED and separate from official campus photos until approved.`,
      );
      await onRefreshData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Video upload failed');
    } finally {
      setProcessingVideo(false);
      e.target.value = '';
    }
  };

  const handleUpdateLandmark = async (
    id: number,
    updates: {
      verificationStatus?: 'VERIFIED' | 'UNVERIFIED' | 'REJECTED';
      locationId?: number;
      folderCategory?: string;
      isExteriorLandmark?: boolean;
    },
  ) => {
    setErrorBanner(null);
    try {
      const res = await authFetch(`/api/landmarks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      if (!res.ok) throw new Error('Failed to update landmark metadata');
      await onRefreshData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleReplacePhoto = async (lm: LandmarkImageRecord, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReplacingId(lm.id);
    setErrorBanner(null);
    try {
      const frame = await extractDescriptorFromImageFile(file);
      const res = await authFetch(`/api/landmarks/${lm.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          imageDataUrl: frame.previewDataUrl,
          descriptor: frame.descriptor,
          verificationStatus: 'VERIFIED',
          sourceUrl: lm.sourceUrl || 'admin://direct-replacement',
        }),
      });
      if (!res.ok) throw new Error('Failed to replace photograph');
      setStatusBanner(`Replaced photograph and recomputed descriptor for "${lm.label}".`);
      await onRefreshData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Photo replacement failed');
    } finally {
      setReplacingId(null);
      e.target.value = '';
    }
  };

  const handleDeleteLandmark = async (id: number) => {
    try {
      await authFetch(`/api/landmarks/${id}`, { method: 'DELETE' });
      setStatusBanner('Removed photograph from database.');
      await onRefreshData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const [assigningKeyframeId, setAssigningKeyframeId] = useState<string | null>(null);
  const [unassignedSelections, setUnassignedSelections] = useState<Record<string, number>>({});

  const handleAssignUnassignedKeyframe = async (
    job: VideoProcessingJob,
    kf: VideoProcessingJob['reportJson']['identifiedLandmarks'][number],
    targetLocationId: number,
  ) => {
    const key = `${job.id}-${kf.frameNumber}`;
    setAssigningKeyframeId(key);
    setErrorBanner(null);
    try {
      const targetLoc = locations.find((l) => l.id === targetLocationId);
      if (!targetLoc) throw new Error('Select a valid campus location or junction.');
      const payload = await extractDescriptorFromDataUrl(kf.imageDataUrl);
      const res = await authFetch('/api/landmarks', {
        method: 'POST',
        body: JSON.stringify({
          locationId: targetLocationId,
          folderCategory: 'Other verified facilities',
          label: `${targetLoc.name} (${kf.timestampSec}s)`,
          imageDataUrl: kf.imageDataUrl,
          descriptor: payload.descriptor,
          sourceType: 'video_keyframe',
          sourceUrl: `video://${job.filename}#t=${kf.timestampSec}s`,
          verificationStatus: 'VERIFIED',
          isExteriorLandmark: true,
          videoTimestampSec: kf.timestampSec,
          frameNumber: kf.frameNumber,
          jobId: job.id,
          verified: true,
        }),
      });
      if (!res.ok) throw new Error('Failed to attach and approve video keyframe.');
      setStatusBanner(`Attached Frame #${kf.frameNumber} to ${targetLoc.name} and verified for live AR tracking.`);
      await onRefreshData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to attach keyframe');
    } finally {
      setAssigningKeyframeId(null);
    }
  };

  const handleBuildVisualRouteFromJob = async (job: VideoProcessingJob) => {
    const entrance = locations.find((l) => l.slug === 'ait-main-entrance') ?? locations[0];
    const admin = locations.find((l) => l.slug === 'administrative-block') ?? locations[1];
    if (!entrance || !admin) return;

    const steps = (job.reportJson.identifiedLandmarks || []).map((item, idx) => {
      const lmRecord = item.landmarkImageId
        ? landmarks.find((l) => l.id === item.landmarkImageId)
        : undefined;
      const effectiveLocationId = lmRecord?.locationId ?? item.suggestedLocationId ?? null;
      const effectiveLocName =
        locations.find((l) => l.id === effectiveLocationId)?.name ?? item.suggestedLocationName;

      return {
        order: idx + 1,
        locationId: effectiveLocationId,
        label: effectiveLocName,
        timestampSec: item.timestampSec,
        landmarkImageId: item.landmarkImageId,
        verified: Boolean(effectiveLocationId),
      };
    });

    try {
      const res = await authFetch('/api/video/routes', {
        method: 'POST',
        body: JSON.stringify({
          name: `Entrance to Administrative Block (${job.filename})`,
          startLocationId: entrance.id,
          endLocationId: admin.id,
          orderedStepsJson: steps,
          jobId: job.id,
          approveMatchedKeyframes: true,
        }),
      });
      if (!res.ok) throw new Error('Failed to store visual route sequence');
      const data = (await res.json()) as { approvedKeyframeCount?: number };
      setStatusBanner(
        `Visual route saved and activated ${data.approvedKeyframeCount ?? 0} assigned video keyframes for live AR recognition.`,
      );
      await onRefreshData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to build route');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setUploadingPhoto(true);
    setErrorBanner(null);
    try {
      const targetLoc = locations.find((l) => l.id === uploadLocId);
      const status = uploadVerifyNow ? 'VERIFIED' : 'UNVERIFIED';
      const parsedHeading =
        uploadHeadingDeg.trim() !== '' && Number.isFinite(Number(uploadHeadingDeg))
          ? Number(uploadHeadingDeg)
          : null;
      let savedCount = 0;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const frame = await extractDescriptorFromImageFile(file);
        const angleTag = uploadViewAngle !== 'front' ? ` [${uploadViewAngle}]` : '';
        const baseLabel =
          uploadLabel.trim() || `${targetLoc?.name ?? uploadFolder}${angleTag} Photo`;
        const label = files.length > 1 ? `${baseLabel} #${i + 1}` : baseLabel;
        const res = await authFetch('/api/landmarks', {
          method: 'POST',
          body: JSON.stringify({
            locationId: uploadLocId,
            folderCategory: uploadFolder,
            label,
            imageDataUrl: frame.previewDataUrl,
            descriptor: frame.descriptor,
            sourceUrl: uploadSourceUrl.trim() || 'admin://direct-campus-capture',
            verificationStatus: status,
            isExteriorLandmark: uploadExterior,
            viewAngle: uploadViewAngle,
            headingDeg: parsedHeading,
            indoorZone: uploadIndoorZone,
            verified: uploadVerifyNow,
          }),
        });
        if (!res.ok) throw new Error(`Failed to store image ${file.name}`);
        savedCount++;
      }
      setUploadLabel('');
      setStatusBanner(
        `Saved ${savedCount} ${status} photograph(s) (${uploadViewAngle}${uploadIndoorZone ? ', indoor' : ''}) to "${uploadFolder}" (${targetLoc?.name ?? 'Node'}).`,
      );
      await onRefreshData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Photo upload failed');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleCaptureDeviceGps = (target: 'new' | 'edit') => {
    setErrorBanner(null);
    requestCampusGpsFix(
      (reading) => {
        const lat = (Math.round(reading.latitude * 1_000_000) / 1_000_000).toString();
        const lng = (Math.round(reading.longitude * 1_000_000) / 1_000_000).toString();
        if (target === 'new') {
          setNewNodeLat(lat);
          setNewNodeLng(lng);
        } else {
          setEditLat(lat);
          setEditLng(lng);
        }
        const sourceLabel = reading.mode === 'balanced' ? 'Wi-Fi/Cell' : 'GPS';
        setStatusBanner(
          `Captured ${sourceLabel} coordinates: ${lat}, ${lng} (±${Math.round(reading.accuracyMeters)}m)`,
        );
      },
      (msg) => setErrorBanner(msg),
    );
  };

  const handleMoveNode = async (id: number, x: number, y: number) => {
    try {
      await authFetch(`/api/locations/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ x, y }),
      });
      await onRefreshData();
    } catch {
      // ignore transient drag error
    }
  };

  const handleAddNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNodeName.trim()) return;
    try {
      const latNum = newNodeLat.trim() !== '' && Number.isFinite(Number(newNodeLat)) ? Number(newNodeLat) : null;
      const lngNum = newNodeLng.trim() !== '' && Number.isFinite(Number(newNodeLng)) ? Number(newNodeLng) : null;
      const res = await authFetch('/api/locations', {
        method: 'POST',
        body: JSON.stringify({
          slug: newNodeSlug.trim() || undefined,
          name: newNodeName.trim(),
          buildingCode: newNodeCode.trim(),
          category: newNodeCat,
          nodeType: newNodeCat === 'Junction' ? 'junction' : newNodeType,
          x: newNodeX,
          y: newNodeY,
          latitude: latNum,
          longitude: lngNum,
          description: newNodeDesc.trim(),
          accessible: true,
          walkable: true,
          verified: false,
        }),
      });
      if (!res.ok) throw new Error('Failed to add location');
      setNewNodeName('');
      setNewNodeSlug('');
      setNewNodeCode('');
      setNewNodeLat('');
      setNewNodeLng('');
      setNewNodeDesc('');
      setStatusBanner('Added new campus node (unverified until real reference photos are approved).');
      await onRefreshData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Add location failed');
    }
  };

  const handleSaveSelectedNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNode) return;
    try {
      const latNum = editLat.trim() !== '' && Number.isFinite(Number(editLat)) ? Number(editLat) : null;
      const lngNum = editLng.trim() !== '' && Number.isFinite(Number(editLng)) ? Number(editLng) : null;
      const res = await authFetch(`/api/locations/${selectedNode.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          buildingCode: editCode.trim(),
          latitude: latNum,
          longitude: lngNum,
          description: editDesc.trim(),
          verified: editVerified,
        }),
      });
      if (!res.ok) throw new Error('Failed to update node details');
      saveLocalGpsAnchor(selectedNode.slug, latNum, lngNum);
      setStatusBanner(`Updated "${selectedNode.name}" metadata & GPS coordinates.`);
      await onRefreshData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleAddPathway = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/pathways', {
        method: 'POST',
        body: JSON.stringify({
          fromLocationId: newEdgeFrom,
          toLocationId: newEdgeTo,
          distanceMeters: newEdgeDist,
          distanceStatus: newEdgeStatus,
          pathType: newEdgePathType,
          directionNote: newEdgeDirectionNote.trim(),
          accessible: newEdgePathType !== 'steps_accessible',
          restricted: false,
          verified: true,
          bidirectional: true,
        }),
      });
      if (!res.ok) throw new Error('Failed to create pathway');
      setNewEdgeDirectionNote('');
      setStatusBanner('Connected new pathway edge with direction note.');
      await onRefreshData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Create pathway failed');
    }
  };

  const handleToggleRestrictEdge = async (edge: PathwayEdge) => {
    try {
      await authFetch(`/api/pathways/${edge.id}`, {
        method: 'PUT',
        body: JSON.stringify({ restricted: !edge.restricted }),
      });
      await onRefreshData();
    } catch {
      // ignore
    }
  };

  const handleLoadLogsAndTests = async () => {
    setTestResults(runCampusNavigationTestSuite(locations, pathways));
    try {
      const res = await authFetch('/api/admin/logs');
      if (res.ok) {
        const data = await res.json();
        setAdminLogs(data.events ?? []);
        setRegisteredUsers(data.users ?? []);
      }
    } catch {
      // ignore
    }
  };

  const selectedFolderCount =
    selectedFolder === 'ALL' ? authenticLandmarks.length : folderStats.get(selectedFolder)?.verified ?? 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-medium text-emerald-800">
            AIT Chikkamagaluru · Official Image Verification &amp; Blueprint Operations
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#0B1E3B]">
            Admin Studio &amp; Campus Image Library
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!userProfile ? (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#162f59]"
            >
              <Shield className="h-3.5 w-3.5" />
              Sign in with Google to Tag Uploads
            </button>
          ) : (
            <div className="text-xs text-slate-600">
              Signed in as <span className="font-semibold text-slate-900">{userProfile.email}</span> ({userProfile.role})
            </div>
          )}
        </div>
      </div>

      {/* Segmented Navigation Tabs */}
      <div className="mb-6 flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1.5">
        <button
          type="button"
          onClick={() => setTab('landmarks')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'landmarks' ? 'bg-white text-[#0B1E3B] shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FolderOpen className="h-3.5 w-3.5" />
          Authentic Image Library ({authenticLandmarks.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('video')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'video' ? 'bg-white text-[#0B1E3B] shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Video className="h-3.5 w-3.5" />
          Video Survey Frames ({videoKeyframes.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('map')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'map' ? 'bg-white text-[#0B1E3B] shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <MapPin className="h-3.5 w-3.5" />
          Blueprint &amp; Graph Editor
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('tests');
            handleLoadLogsAndTests();
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'tests' ? 'bg-white text-[#0B1E3B] shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FlaskConical className="h-3.5 w-3.5" />
          Automated Tests &amp; Logs
        </button>
      </div>

      {statusBanner && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          {statusBanner}
        </div>
      )}
      {errorBanner && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-900">
          {errorBanner}
        </div>
      )}

      {/* TAB 1: AUTHENTIC CAMPUS IMAGE LIBRARY (20 FOLDERS) & VERIFICATION DASHBOARD */}
      {tab === 'landmarks' && (
        <div className="space-y-6">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
            <div>
              <div className="text-xs text-slate-500">Verified Official Photos</div>
              <div className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
                {authenticLandmarks.filter((l) => l.verificationStatus === 'VERIFIED').length}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Active Exterior CV Refs</div>
              <div className="mt-1 font-mono text-xl font-semibold text-[#0B1E3B] tabular-nums">
                {verifiedExteriorCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Pending Verification</div>
              <div className="mt-1 font-mono text-xl font-semibold text-amber-700 tabular-nums">
                {authenticLandmarks.filter((l) => l.verificationStatus === 'UNVERIFIED').length}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Folders Requiring AIT Photo</div>
              <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {missingFolderCount} / {OFFICIAL_IMAGE_FOLDERS.length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Sidebar: 20 Campus Building Folders */}
            <aside className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-[#0B1E3B]">Campus Image Folders (20)</h2>
                <span className="text-[11px] text-slate-500">Verified count</span>
              </div>

              <div className="mt-3 max-h-[620px] space-y-1 overflow-y-auto pr-1 text-xs">
                <button
                  type="button"
                  onClick={() => handleSelectFolder('ALL')}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left font-semibold transition-colors ${
                    selectedFolder === 'ALL'
                      ? 'bg-[#0B1E3B] text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>All Authentic Folders</span>
                  <span className="font-mono tabular-nums">{authenticLandmarks.length}</span>
                </button>

                {OFFICIAL_IMAGE_FOLDERS.map((folder) => {
                  const stat = folderStats.get(folder) ?? { total: 0, verified: 0, unverified: 0 };
                  const isSelected = selectedFolder === folder;
                  const needsPhoto = stat.verified === 0;
                  return (
                    <button
                      key={folder}
                      type="button"
                      onClick={() => handleSelectFolder(folder)}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition-colors ${
                        isSelected
                          ? 'bg-[#0B1E3B] text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="truncate pr-2 font-medium">{folder}</span>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                          isSelected
                            ? 'text-slate-200'
                            : needsPhoto
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {stat.verified > 0 ? `${stat.verified} verified` : 'Photo req.'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Right Main Panel: Upload Form + Verification Cards */}
            <div className="space-y-6 lg:col-span-8">
              {/* Upload Authentic Photograph Card */}
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-bold text-[#0B1E3B]">
                  Upload Authentic AIT Campus Photograph
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Only verified authentic AIT Chikkamagaluru photographs are stored here (separate
                  from video survey frames). Only photos marked VERIFIED + Exterior Landmark are
                  matched by live camera localization.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Image Folder
                    </label>
                    <select
                      value={uploadFolder}
                      onChange={(e) => {
                        const f = e.target.value as OfficialImageFolder;
                        setUploadFolder(f);
                        const match = locations.find((l) => l.slug === FOLDER_DEFAULT_SLUG[f]);
                        if (match) setUploadLocId(match.id);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      {OFFICIAL_IMAGE_FOLDERS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Associated Campus Building / Zone
                    </label>
                    <select
                      value={uploadLocId}
                      onChange={(e) => setUploadLocId(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      {locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} ({l.nodeType === 'junction' ? 'Junction' : l.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Photo Description / Signboard Label
                    </label>
                    <input
                      type="text"
                      value={uploadLabel}
                      onChange={(e) => setUploadLabel(e.target.value)}
                      placeholder="e.g. Main Entrance Gate Archway"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Official Source URL (or Campus Capture Note)
                    </label>
                    <input
                      type="text"
                      value={uploadSourceUrl}
                      onChange={(e) => setUploadSourceUrl(e.target.value)}
                      placeholder="https://aitckm.edu.in/galerry/"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Capture View Angle
                    </label>
                    <select
                      value={uploadViewAngle}
                      onChange={(e) => setUploadViewAngle(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="front">Front facade</option>
                      <option value="left">Left 45° angle</option>
                      <option value="right">Right 45° angle</option>
                      <option value="rear">Rear / exit view</option>
                      <option value="signboard">Signboard close-up</option>
                      <option value="entrance">Entrance / doorway</option>
                      <option value="junction">Pathway junction / fork</option>
                      <option value="corridor">Indoor corridor</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      Compass Heading (° optional, 0–359)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={359}
                      value={uploadHeadingDeg}
                      onChange={(e) => setUploadHeadingDeg(e.target.value)}
                      placeholder="e.g. 90 (East)"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={uploadExterior}
                        onChange={(e) => setUploadExterior(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      Active in live camera CV
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={uploadIndoorZone}
                        onChange={(e) => setUploadIndoorZone(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      Indoor corridor/room
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={uploadVerifyNow}
                        onChange={(e) => setUploadVerifyNow(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      Mark VERIFIED (authentic AIT ref)
                    </label>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162f59]">
                    <ImagePlus className="h-4 w-4" />
                    {uploadingPhoto ? 'Computing Descriptors...' : `Upload Photo(s) to ${uploadFolder}`}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={uploadingPhoto}
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-bold text-[#0B1E3B]">
                  {selectedFolder === 'ALL' ? 'All Authentic Campus Photographs' : selectedFolder} (
                  {filteredAuthenticLandmarks.length})
                </div>
                <div className="flex flex-wrap gap-1">
                  {(['ALL', 'VERIFIED', 'UNVERIFIED', 'REJECTED'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        statusFilter === st
                          ? 'bg-[#0B1E3B] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Explicit "AIT photograph required" Empty Folder Placeholder */}
              {selectedFolder !== 'ALL' && selectedFolderCount === 0 && (
                <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-5 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-3">
                    <ImageOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        AIT photograph required — {selectedFolder}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">
                        No verified official AIT Chikkamagaluru photograph was found for this folder.
                        Stock, AI-generated, and unrelated college images are strictly blocked. Upload an
                        actual campus photograph below.
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#162f59] whitespace-nowrap shrink-0">
                    <Upload className="h-3.5 w-3.5" />
                    Upload Photo
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingPhoto}
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              {/* Verification Cards Grid */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {filteredAuthenticLandmarks.map((lm) => {
                  const locName = locations.find((l) => l.id === lm.locationId)?.name ?? 'Campus';
                  const isVerified = lm.verificationStatus === 'VERIFIED';
                  const isRejected = lm.verificationStatus === 'REJECTED';

                  return (
                    <div
                      key={lm.id}
                      className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white"
                    >
                      <img
                        src={lm.imageDataUrl}
                        alt={lm.label}
                        className="aspect-[16/10] w-full object-cover"
                      />
                      <div className="flex flex-1 flex-col justify-between p-4 text-xs">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-slate-500">
                              {lm.folderCategory} · {locName}
                            </span>
                            <span
                              className={`shrink-0 font-mono text-[11px] font-bold ${
                                isVerified
                                  ? 'text-emerald-700'
                                  : isRejected
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                              }`}
                            >
                              {lm.verificationStatus}
                            </span>
                          </div>
                          <div className="mt-1 text-sm font-semibold text-slate-900">{lm.label}</div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                            {lm.sourceUrl.startsWith('http') ? (
                              <a
                                href={lm.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-[#0B1E3B] hover:underline"
                              >
                                Source URL <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span>Source: {lm.sourceUrl}</span>
                            )}
                            <span>·</span>
                            <span>{lm.descriptor.length}-dim</span>
                            {lm.viewAngle && (
                              <>
                                <span>·</span>
                                <span>{lm.viewAngle}</span>
                              </>
                            )}
                            {lm.indoorZone && (
                              <>
                                <span>·</span>
                                <span className="font-semibold text-sky-700">Indoor</span>
                              </>
                            )}
                            {lm.headingDeg != null && (
                              <>
                                <span>·</span>
                                <span className="font-mono">{Math.round(lm.headingDeg)}°</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={lm.locationId}
                              onChange={(e) =>
                                handleUpdateLandmark(lm.id, { locationId: Number(e.target.value) })
                              }
                              aria-label="Reassign building"
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                            >
                              {locations
                                .filter((l) => l.nodeType !== 'junction')
                                .map((l) => (
                                  <option key={l.id} value={l.id}>
                                    {l.name}
                                  </option>
                                ))}
                            </select>

                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateLandmark(lm.id, {
                                  isExteriorLandmark: !lm.isExteriorLandmark,
                                })
                              }
                              className={`rounded border px-2 py-1 text-[11px] font-medium ${
                                lm.isExteriorLandmark
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-200 bg-slate-50 text-slate-600'
                              }`}
                            >
                              {lm.isExteriorLandmark ? 'Exterior CV: ON' : 'Reference Only'}
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateLandmark(lm.id, { verificationStatus: 'VERIFIED' })
                              }
                              className={`flex-1 rounded px-2.5 py-1.5 text-[11px] font-semibold ${
                                isVerified
                                  ? 'bg-emerald-700 text-white'
                                  : 'border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50'
                              }`}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateLandmark(lm.id, { verificationStatus: 'REJECTED' })
                              }
                              className={`flex-1 rounded px-2.5 py-1.5 text-[11px] font-semibold ${
                                isRejected
                                  ? 'bg-red-700 text-white'
                                  : 'border border-red-200 bg-white text-red-700 hover:bg-red-50'
                              }`}
                            >
                              Reject
                            </button>
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
                              <RefreshCw className="h-3 w-3" />
                              {replacingId === lm.id ? 'Saving...' : 'Replace'}
                              <input
                                type="file"
                                accept="image/*"
                                disabled={replacingId === lm.id}
                                onChange={(e) => handleReplacePhoto(lm, e)}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              title="Delete photograph"
                              onClick={() => handleDeleteLandmark(lm.id)}
                              className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: VIDEO PROCESSING PIPELINE (SEPARATE FROM AUTHENTIC PHOTOGRAPHS) */}
      {tab === 'video' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-bold text-[#0B1E3B]">
              Upload Entrance-to-Administrative-Block Survey Video
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Supports MP4, MOV, and WebM. FFmpeg extracts sharp frames, filters blurry/duplicate frames,
              and detects pathway turns. Extracted video frames (<code className="font-mono text-xs">video_keyframe</code>)
              are kept strictly separate from the Authentic Campus Image Library and default to{' '}
              <span className="font-semibold text-amber-800">UNVERIFIED</span> until reviewed below.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <label htmlFor="intervalInput">Extraction Interval (sec):</label>
                <input
                  id="intervalInput"
                  type="number"
                  step={0.5}
                  min={0.5}
                  max={5}
                  value={intervalSec}
                  onChange={(e) => setIntervalSec(Number(e.target.value))}
                  className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                />
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0B1E3B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#162f59]">
                <Upload className="h-4 w-4" />
                {processingVideo ? 'Running FFmpeg Pipeline...' : 'Upload & Process Video'}
                <input
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                  disabled={processingVideo}
                  onChange={handleVideoUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Complete Campus & Indoor ARCore Dataset Capture Guide */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-5 text-xs text-slate-800">
            <h3 className="text-sm font-bold text-[#0B1E3B]">
              Dataset Capture Guide (Outdoor Pathways &amp; Indoor Corridors)
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <div className="font-semibold text-[#0B1E3B]">1. Outdoor Buildings &amp; Junctions</div>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700">
                  <li>Take 4–6 landscape photos per building: front, left 45°, right 45°, opposite view, and signboard close-up.</li>
                  <li>For each junction/roundabout, capture one clear photo facing each connected road (tag heading°).</li>
                  <li>Avoid blurry, backlit, or aerial shots for ground-level matching.</li>
                </ul>
              </div>
              <div>
                <div className="font-semibold text-[#0B1E3B]">2. Short Pathway &amp; Indoor Videos</div>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700">
                  <li>Record 10–25s MP4 clips per segment at steady walking pace (landscape phone orientation).</li>
                  <li>Indoor corridors: capture doorway/room plaques, stairs, lifts, notice boards, and corridor turns.</li>
                  <li>Pause ~1 second at every intersection so FFmpeg keeps sharp turn keyframes.</li>
                </ul>
              </div>
              <div>
                <div className="font-semibold text-[#0B1E3B]">3. Verify &amp; Connect to Blueprint</div>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700">
                  <li>Add missing buildings, indoor rooms, or junctions in <strong>Blueprint &amp; Graph Editor</strong> with real coordinates &amp; GPS.</li>
                  <li>Assign extracted video keyframes to their exact node before clicking Approve.</li>
                  <li>Note: Full 6-DoF indoor SLAM needs native ARCore consuming <code className="font-mono">/api/campus</code>, <code className="font-mono">/api/route</code> &amp; <code className="font-mono">/api/vision/identify</code>.</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Processed Video Jobs & Keyframe Approval Gallery */}
          {videoJobs.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No survey videos processed yet. Upload a real Entrance-to-Administrative-Block recording above.
            </div>
          ) : (
            videoJobs.map((job) => (
              <div key={job.id} className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="text-xs text-slate-500">
                      Job #{job.id} · Status: {job.status} · {new Date(job.createdAt).toLocaleString()}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-[#0B1E3B]">{job.filename}</h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleBuildVisualRouteFromJob(job)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <Route className="h-3.5 w-3.5" />
                    Approve Keyframes &amp; Save Visual Route
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-xs sm:grid-cols-5">
                  <div>
                    <div className="text-slate-500">Duration</div>
                    <div className="font-mono text-base font-semibold tabular-nums">
                      {job.durationSec}s
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Extracted</div>
                    <div className="font-mono text-base font-semibold tabular-nums">
                      {job.totalExtractedFrames}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Blurry Removed</div>
                    <div className="font-mono text-base font-semibold tabular-nums">
                      {job.reportJson.filteredBlurryFrames ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Keyframes Kept</div>
                    <div className="font-mono text-base font-semibold text-emerald-700 tabular-nums">
                      {job.selectedKeyframes}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Turns Detected</div>
                    <div className="font-mono text-base font-semibold text-amber-700 tabular-nums">
                      {job.detectedTurns}
                    </div>
                  </div>
                </div>

                {job.reportJson.identifiedLandmarks?.length > 0 && (
                  <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {job.reportJson.identifiedLandmarks.map((kf) => {
                      const lmRecord = landmarks.find((l) => l.id === kf.landmarkImageId);
                      return (
                        <div
                          key={`${job.id}-${kf.frameNumber}`}
                          className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                        >
                          <img
                            src={kf.imageDataUrl}
                            alt={kf.suggestedLocationName}
                            className="aspect-video w-full object-cover"
                          />
                          <div className="p-3 text-xs">
                            <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                              <span>
                                Frame #{kf.frameNumber} · t={kf.timestampSec}s
                              </span>
                              <span>Sharp {kf.sharpnessScore}</span>
                            </div>
                            <div className="mt-1 flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">
                                {kf.suggestedLocationName}
                              </span>
                              {lmRecord && (
                                <span
                                  className={`font-mono text-[10px] font-bold ${
                                    lmRecord.verificationStatus === 'VERIFIED'
                                      ? 'text-emerald-700'
                                      : lmRecord.verificationStatus === 'REJECTED'
                                        ? 'text-red-700'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  {lmRecord.verificationStatus}
                                </span>
                              )}
                            </div>

                            {lmRecord ? (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                <select
                                  value={lmRecord.locationId}
                                  onChange={(e) =>
                                    handleUpdateLandmark(lmRecord.id, {
                                      locationId: Number(e.target.value),
                                    })
                                  }
                                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                                >
                                  {locations
                                    .filter((l) => l.walkable)
                                    .map((l) => (
                                      <option key={l.id} value={l.id}>
                                        {l.name}
                                      </option>
                                    ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateLandmark(lmRecord.id, {
                                      verificationStatus: 'VERIFIED',
                                    })
                                  }
                                  className={`flex-1 rounded px-2.5 py-1.5 text-xs font-semibold ${
                                    lmRecord.verificationStatus === 'VERIFIED'
                                      ? 'bg-emerald-700 text-white'
                                      : 'border border-slate-300 bg-white text-slate-800'
                                  }`}
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateLandmark(lmRecord.id, {
                                      verificationStatus: 'REJECTED',
                                    })
                                  }
                                  className={`flex-1 rounded px-2.5 py-1.5 text-xs font-semibold ${
                                    lmRecord.verificationStatus === 'REJECTED'
                                      ? 'bg-red-700 text-white'
                                      : 'border border-red-200 bg-white text-red-700'
                                  }`}
                                >
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLandmark(lmRecord.id)}
                                  className="rounded border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              (() => {
                                const frameKey = `${job.id}-${kf.frameNumber}`;
                                const walkableLocs = locations.filter((l) => l.walkable);
                                const pickedId = unassignedSelections[frameKey] ?? walkableLocs[0]?.id ?? 0;
                                return (
                                  <div className="mt-2.5 space-y-2 border-t border-slate-200 pt-2">
                                    <div className="text-[11px] font-medium text-amber-800">
                                      Unassigned walkway frame — select node to use in AR:
                                    </div>
                                    <select
                                      value={pickedId}
                                      onChange={(e) =>
                                        setUnassignedSelections((prev) => ({
                                          ...prev,
                                          [frameKey]: Number(e.target.value),
                                        }))
                                      }
                                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                                    >
                                      {walkableLocs.map((l) => (
                                        <option key={l.id} value={l.id}>
                                          {l.name}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={!pickedId || assigningKeyframeId === frameKey}
                                      onClick={() => handleAssignUnassignedKeyframe(job, kf, pickedId)}
                                      className="w-full rounded bg-[#0B1E3B] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#162f59] disabled:opacity-50"
                                    >
                                      {assigningKeyframeId === frameKey
                                        ? 'Attaching...'
                                        : 'Assign Node & Approve Frame'}
                                    </button>
                                  </div>
                                );
                              })()
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))
          )}

          {visualRoutes.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-bold text-[#0B1E3B]">
                Reconstructed Visual Route Sequences
              </h3>
              <div className="mt-3 space-y-3">
                {visualRoutes.map((vr) => (
                  <div key={vr.id} className="rounded-lg border border-slate-200 p-4 text-xs">
                    <div className="font-semibold text-slate-900">{vr.name}</div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-slate-600">
                      {vr.orderedStepsJson.map((s, idx) => (
                        <React.Fragment key={s.order}>
                          <span className="font-medium text-slate-800">
                            {s.label} ({s.timestampSec}s)
                          </span>
                          {idx < vr.orderedStepsJson.length - 1 && <span>→</span>}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: INTERACTIVE MAP & GRAPH EDITOR */}
      {tab === 'map' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={calibrationDrag}
                  onChange={(e) => setCalibrationDrag(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Enable Drag-to-Calibrate Coordinates (saves to PostgreSQL)
              </label>
              {selectedNode && (
                <span className="font-mono text-slate-600">
                  Selected: {selectedNode.name} ({selectedNode.x}, {selectedNode.y})
                </span>
              )}
            </div>

            <div className="h-[520px] w-full">
              <CampusSvgMap
                locations={locations}
                pathways={pathways}
                activeRoute={testRoute}
                startLocationId={testStartId}
                destinationLocationId={testEndId}
                selectedLocationId={selectedNodeId}
                calibrationMode={calibrationDrag}
                onSelectLocation={(loc) => setSelectedNodeId(loc.id)}
                onUpdateNodePosition={handleMoveNode}
              />
            </div>

            {/* Test A* Connection Bar */}
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-bold text-[#0B1E3B]">Test Graph A* Connection</div>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  value={testStartId}
                  onChange={(e) => setTestStartId(Number(e.target.value))}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  {locations.filter((l) => l.walkable).map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
                <select
                  value={testEndId}
                  onChange={(e) => setTestEndId(Number(e.target.value))}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  {locations.filter((l) => l.walkable).map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
                <div className="flex items-center font-mono text-xs font-semibold text-emerald-800">
                  {testRoute.found
                    ? `${testRoute.totalDistanceMeters} m (${testRoute.nodes.length} nodes)`
                    : 'No valid route'}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            {/* Edit Selected Node Metadata, GPS & Dataset Readiness */}
            {selectedNode && (
              <form onSubmit={handleSaveSelectedNode} className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-medium text-sky-800">
                      Selected Node · ID #{selectedNode.id} ({selectedNode.slug})
                    </div>
                    <h3 className="text-sm font-bold text-[#0B1E3B]">{selectedNode.name}</h3>
                  </div>
                  <span className="font-mono text-[11px] text-slate-600">
                    ({Math.round(selectedNode.x)}, {Math.round(selectedNode.y)})
                  </span>
                </div>
                {selectedNodeStats && (
                  <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-700">
                    <span>Photos verified: <strong>{selectedNodeStats.verifiedPhotos}</strong></span>
                    <span>Connected edges: <strong>{selectedNodeStats.connectedEdges}</strong></span>
                    <span>GPS: <strong>{selectedNode.latitude != null ? 'Recorded' : 'Not set'}</strong></span>
                  </div>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                    placeholder="Building code"
                    className="col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="number"
                    step="any"
                    value={editLat}
                    onChange={(e) => setEditLat(e.target.value)}
                    placeholder="GPS Latitude"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
                  />
                  <input
                    type="number"
                    step="any"
                    value={editLng}
                    onChange={(e) => setEditLng(e.target.value)}
                    placeholder="GPS Longitude"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => handleCaptureDeviceGps('edit')}
                    className="col-span-2 rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 font-semibold text-sky-900 hover:bg-sky-50"
                  >
                    Use Current Device GPS
                  </button>
                  <input
                    type="text"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Description / indoor floor & room notes"
                    className="col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={editVerified}
                      onChange={(e) => setEditVerified(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    Verified reference data
                  </label>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#0B1E3B] px-3 py-1.5 font-semibold text-white hover:bg-[#162f59]"
                  >
                    Save Node
                  </button>
                </div>
              </form>
            )}

            {/* Add Building / Junction */}
            <form onSubmit={handleAddNode} className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-[#0B1E3B]">Add Campus Building or Junction</h3>
              <div className="mt-3 space-y-2.5 text-xs">
                <input
                  type="text"
                  required
                  value={newNodeName}
                  onChange={(e) => setNewNodeName(e.target.value)}
                  placeholder="Building, Indoor Room, or Junction Name"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newNodeSlug}
                    onChange={(e) => setNewNodeSlug(e.target.value)}
                    placeholder="Unique ID / slug (optional)"
                    className="rounded-lg border border-slate-300 px-2.5 py-2 font-mono"
                  />
                  <input
                    type="text"
                    value={newNodeCode}
                    onChange={(e) => setNewNodeCode(e.target.value)}
                    placeholder="Code (e.g. D-204)"
                    className="rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newNodeCat}
                    onChange={(e) => setNewNodeCat(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2 py-2"
                  >
                    <option value="Academic">Academic</option>
                    <option value="Administrative">Administrative</option>
                    <option value="Entrance">Entrance</option>
                    <option value="Facility">Facility</option>
                    <option value="Hostel">Hostel</option>
                    <option value="Parking">Parking</option>
                    <option value="Junction">Junction</option>
                  </select>
                  <select
                    value={newNodeType}
                    onChange={(e) => setNewNodeType(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2 py-2"
                  >
                    <option value="building">Building</option>
                    <option value="junction">Junction</option>
                    <option value="pathway">Indoor Corridor / Node</option>
                    <option value="entrance">Entrance / Door</option>
                    <option value="facility">Facility / Room</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    value={newNodeX}
                    onChange={(e) => setNewNodeX(Number(e.target.value))}
                    placeholder="Blueprint X (0-1000)"
                    className="rounded-lg border border-slate-300 px-2 py-2 font-mono"
                  />
                  <input
                    type="number"
                    value={newNodeY}
                    onChange={(e) => setNewNodeY(Number(e.target.value))}
                    placeholder="Blueprint Y (0-700)"
                    className="rounded-lg border border-slate-300 px-2 py-2 font-mono"
                  />
                  <input
                    type="number"
                    step="any"
                    value={newNodeLat}
                    onChange={(e) => setNewNodeLat(e.target.value)}
                    placeholder="GPS Lat (optional)"
                    className="rounded-lg border border-slate-300 px-2 py-2 font-mono"
                  />
                  <input
                    type="number"
                    step="any"
                    value={newNodeLng}
                    onChange={(e) => setNewNodeLng(e.target.value)}
                    placeholder="GPS Lng (optional)"
                    className="rounded-lg border border-slate-300 px-2 py-2 font-mono"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleCaptureDeviceGps('new')}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                >
                  Use Current Device GPS
                </button>
                <input
                  type="text"
                  value={newNodeDesc}
                  onChange={(e) => setNewNodeDesc(e.target.value)}
                  placeholder="Floor / room / landmark notes"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 py-2 font-semibold text-white hover:bg-[#162f59]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Node (Unverified Until Photo Approved)
                </button>
              </div>
            </form>

            {/* Connect Pathway Edge */}
            <form onSubmit={handleAddPathway} className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-[#0B1E3B]">Connect Graph Nodes (Pathway Edge)</h3>
              <div className="mt-3 space-y-2.5 text-xs">
                <select
                  value={newEdgeFrom}
                  onChange={(e) => setNewEdgeFrom(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                >
                  {locations.filter((l) => l.walkable).map((l) => (
                    <option key={l.id} value={l.id}>From: {l.name}</option>
                  ))}
                </select>
                <select
                  value={newEdgeTo}
                  onChange={(e) => setNewEdgeTo(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                >
                  {locations.filter((l) => l.walkable).map((l) => (
                    <option key={l.id} value={l.id}>To: {l.name}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    value={newEdgeDist}
                    onChange={(e) => setNewEdgeDist(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 px-2.5 py-2 font-mono"
                  />
                  <select
                    value={newEdgeStatus}
                    onChange={(e) => setNewEdgeStatus(e.target.value as 'measured' | 'estimated')}
                    className="rounded-lg border border-slate-300 px-2.5 py-2"
                  >
                    <option value="measured">Measured (m)</option>
                    <option value="estimated">Estimated (m)</option>
                  </select>
                </div>
                <select
                  value={newEdgePathType}
                  onChange={(e) => setNewEdgePathType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                >
                  <option value="pedestrian_walkway">Pedestrian Walkway</option>
                  <option value="paved_road">Paved Road</option>
                  <option value="campus_corridor">Indoor Corridor</option>
                  <option value="steps_accessible">Stairs / Steps</option>
                </select>
                <input
                  type="text"
                  value={newEdgeDirectionNote}
                  onChange={(e) => setNewEdgeDirectionNote(e.target.value)}
                  placeholder="Direction note (e.g. Turn right past lab corridor)"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                />
                <button
                  type="submit"
                  className="w-full rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white hover:bg-emerald-800"
                >
                  Connect Pedestrian Pathway
                </button>
              </div>
            </form>

            {/* Pathway Restriction Controls */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-[#0B1E3B]">Pathway Edges ({pathways.length})</h3>
              <div className="mt-2 max-h-56 divide-y divide-slate-100 overflow-y-auto text-xs">
                {pathways.map((edge) => {
                  const fromName = locations.find((l) => l.id === edge.fromLocationId)?.name ?? edge.fromLocationId;
                  const toName = locations.find((l) => l.id === edge.toLocationId)?.name ?? edge.toLocationId;
                  return (
                    <div key={edge.id} className="flex items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-slate-900">
                          {fromName} ↔ {toName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {edge.distanceMeters} m ({edge.distanceStatus}) · {edge.pathType}
                        </div>
                        {edge.directionNote && (
                          <div className="truncate text-[10px] text-slate-600">
                            Dir: {edge.directionNote}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleRestrictEdge(edge)}
                        className={`shrink-0 rounded px-2 py-1 text-[11px] font-semibold ${
                          edge.restricted
                            ? 'bg-red-100 text-red-700'
                            : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {edge.restricted ? 'Restricted' : 'Open'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: AUTOMATED TESTS & LOGS */}
      {tab === 'tests' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#0B1E3B]">
                  Automated A* &amp; Campus Integrity Test Suite
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Verifies shortest path optimality, non-walkable exclusions, missing/disconnected
                  nodes, accessibility filters, wrong-turn rerouting, and campus map accuracy rules.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadLogsAndTests}
                className="rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162f59]"
              >
                Re-run Test Suite
              </button>
            </div>

            <div className="mt-4 divide-y divide-slate-100">
              {testResults.map((t) => (
                <div key={t.id} className="flex items-start justify-between gap-4 py-3 text-xs">
                  <div className="flex items-start gap-2.5">
                    {t.passed ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    )}
                    <div>
                      <div className="font-semibold text-slate-900">
                        {t.id} · {t.name}
                      </div>
                      <div className="mt-0.5 text-slate-600">{t.details}</div>
                    </div>
                  </div>
                  <span className={`font-mono font-semibold ${t.passed ? 'text-emerald-700' : 'text-red-700'}`}>
                    {t.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-bold text-[#0B1E3B]">Navigation Telemetry Logs</h3>
              {adminLogs.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No navigation events logged yet.</p>
              ) : (
                <div className="mt-3 max-h-64 divide-y divide-slate-100 overflow-y-auto text-xs">
                  {adminLogs.map((ev) => (
                    <div key={ev.id} className="py-2">
                      <div className="font-semibold text-slate-900">
                        {ev.eventType} · {ev.detectedLocationName}
                      </div>
                      <div className="text-slate-600">{ev.details}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-bold text-[#0B1E3B]">Registered Users &amp; Roles</h3>
              {registeredUsers.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">Sign in to manage user roles.</p>
              ) : (
                <div className="mt-3 divide-y divide-slate-100 text-xs">
                  {registeredUsers.map((u) => (
                    <div key={u.id} className="flex items-center justify-between py-2">
                      <div>
                        <div className="font-semibold text-slate-900">{u.displayName}</div>
                        <div className="text-slate-500">{u.email}</div>
                      </div>
                      <span className="font-mono font-semibold text-slate-800">{u.role}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
