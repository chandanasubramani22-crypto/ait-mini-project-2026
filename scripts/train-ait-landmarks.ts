import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  DESCRIPTOR_HEIGHT,
  DESCRIPTOR_WIDTH,
  computeDescriptorFromPixels,
} from '../src/shared/visionMatcher.ts';
import { AIT_OFFICIAL_PHOTO_LIBRARY } from '../src/shared/aitCampusSeed.ts';

interface VideoSegmentSpec {
  file: string;
  locationSlug: string;
  label: string;
  /** Normalized [startFrac, endFrac] window where target building/landmark is visible */
  startFrac: number;
  endFrac: number;
  samples: number;
  sourceTag: 'real_video' | 'animated_video';
}

export interface TrainedPrototype {
  slug: string;
  label: string;
  source: 'official_photo' | 'real_video' | 'animated_video';
  /** Compact 280-dim descriptor rounded to 3 decimals */
  d: number[];
}

const VIDEO_DIR = path.resolve(process.cwd(), 'public/assets/campus-movies');
const OUT_FILE = path.resolve(process.cwd(), 'src/server/data/aitTrainedIndex.json');

const VIDEO_SEGMENTS: VideoSegmentSpec[] = [
  // Main Entrance & entrance avenue
  { file: 'route1_entrance_to_junction1_edit.mp4', locationSlug: 'ait-main-entrance', label: 'Main Entrance Gate (road approach)', startFrac: 0.01, endFrac: 0.11, samples: 5, sourceTag: 'real_video' },
  { file: 'route1_entrance_to_junction1_animated.mp4', locationSlug: 'ait-main-entrance', label: 'Main Entrance Gate (golden)', startFrac: 0.02, endFrac: 0.12, samples: 3, sourceTag: 'animated_video' },
  { file: 'entrance_to_2_wheelers_edit.mp4', locationSlug: 'ait-main-entrance', label: 'Main Entrance Gate (walk start)', startFrac: 0.01, endFrac: 0.12, samples: 4, sourceTag: 'real_video' },
  { file: 'route1_entrance_to_junction1_edit.mp4', locationSlug: 'ncc-unit', label: 'NCC Signboard & Play Ground', startFrac: 0.13, endFrac: 0.25, samples: 4, sourceTag: 'real_video' },
  { file: 'route1_entrance_to_junction1_edit.mp4', locationSlug: 'jct-entrance-fork', label: 'Junction 1 (Entrance Fork)', startFrac: 0.80, endFrac: 0.97, samples: 5, sourceTag: 'real_video' },
  { file: 'route1_entrance_to_junction1_animated.mp4', locationSlug: 'jct-entrance-fork', label: 'Junction 1 (golden)', startFrac: 0.82, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // Two-wheeler parking
  { file: 'entrance_to_2_wheelers_edit.mp4', locationSlug: 'two-wheeler-parking', label: 'Two Wheeler Parking Bay', startFrac: 0.68, endFrac: 0.97, samples: 6, sourceTag: 'real_video' },
  { file: 'entrance_to_2_wheelers_animated.mp4', locationSlug: 'two-wheeler-parking', label: 'Two Wheeler Parking (golden)', startFrac: 0.72, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },
  { file: 'path1_parking_turn_edit.mp4', locationSlug: 'two-wheeler-parking', label: 'Parking Turn Sign & Ramp', startFrac: 0.25, endFrac: 0.92, samples: 5, sourceTag: 'real_video' },

  // D-Block
  { file: 'junction1_to_d_block_edit.mp4', locationSlug: 'd-block', label: 'D-Block Main Building', startFrac: 0.60, endFrac: 0.97, samples: 7, sourceTag: 'real_video' },
  { file: 'junction1_to_d_block_animated.mp4', locationSlug: 'd-block', label: 'D-Block (golden)', startFrac: 0.65, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // BGS Block II
  { file: 'junction1_to_bgs2_edit.mp4', locationSlug: 'bgs-block-2', label: 'BGS Block II Facade', startFrac: 0.65, endFrac: 0.97, samples: 7, sourceTag: 'real_video' },
  { file: 'junction1_to_bgs2_animated.mp4', locationSlug: 'bgs-block-2', label: 'BGS Block II (golden)', startFrac: 0.68, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // Canteen & E-Block
  { file: 'junction1_to_e_block_edit.mp4', locationSlug: 'canteen', label: 'Canteen & Footbridge', startFrac: 0.50, endFrac: 0.70, samples: 6, sourceTag: 'real_video' },
  { file: 'junction1_to_e_block_edit.mp4', locationSlug: 'e-block', label: 'E-Block Glass Entrance', startFrac: 0.74, endFrac: 0.97, samples: 7, sourceTag: 'real_video' },
  { file: 'junction1_to_e_block_animated.mp4', locationSlug: 'e-block', label: 'E-Block (golden)', startFrac: 0.76, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // Polytechnic Block
  { file: 'junction1_to_polytechnic_edit.mp4', locationSlug: 'polytechnic-block', label: 'Polytechnic Block Exterior', startFrac: 0.65, endFrac: 0.97, samples: 7, sourceTag: 'real_video' },

  // AIBM Block
  { file: 'junction1_to_aibm_edit.mp4', locationSlug: 'aibm-block', label: 'AIBM Block & Signboard', startFrac: 0.62, endFrac: 0.97, samples: 7, sourceTag: 'real_video' },
  { file: 'junction1_to_aibm_animated.mp4', locationSlug: 'aibm-block', label: 'AIBM Block (golden)', startFrac: 0.66, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // Staff 4-Wheeler Parking
  { file: 'junction1_to_staff_parking_edit.mp4', locationSlug: 'staff-four-wheeler-parking', label: 'Staff 4W Parking Lot', startFrac: 0.62, endFrac: 0.97, samples: 6, sourceTag: 'real_video' },
  { file: 'junction1_to_staff_parking_animated.mp4', locationSlug: 'staff-four-wheeler-parking', label: 'Staff 4W Parking (golden)', startFrac: 0.66, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // Junction 2 (Canteen spur)
  { file: 'd_block_to_junction2_edit.mp4', locationSlug: 'jct-canteen-spur', label: 'Junction 2 Crossing', startFrac: 0.70, endFrac: 0.97, samples: 6, sourceTag: 'real_video' },
  { file: 'd_block_to_junction2_animated.mp4', locationSlug: 'jct-canteen-spur', label: 'Junction 2 (golden)', startFrac: 0.72, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // BGS Block I
  { file: 'junction2_to_bgs1_edit.mp4', locationSlug: 'bgs-block-1', label: 'BGS Block I Approach', startFrac: 0.62, endFrac: 0.97, samples: 7, sourceTag: 'real_video' },
  { file: 'junction2_to_bgs1_animated.mp4', locationSlug: 'bgs-block-1', label: 'BGS Block I (golden)', startFrac: 0.65, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // A-Block
  { file: 'junction2_to_a_block_edit.mp4', locationSlug: 'a-block', label: 'A-Block & Mechanical Wing', startFrac: 0.64, endFrac: 0.97, samples: 7, sourceTag: 'real_video' },
  { file: 'junction2_to_a_block_animated.mp4', locationSlug: 'a-block', label: 'A-Block (golden)', startFrac: 0.68, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // Central Library
  { file: 'bgs1_to_library_edit.mp4', locationSlug: 'central-library', label: 'Central Library Front', startFrac: 0.62, endFrac: 0.97, samples: 7, sourceTag: 'real_video' },
  { file: 'bgs1_to_library_animated.mp4', locationSlug: 'central-library', label: 'Central Library (golden)', startFrac: 0.66, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // Amphitheatre
  { file: 'bgs1_to_amphitheater_edit.mp4', locationSlug: 'amphitheater', label: 'Amphitheatre Arch & Entry', startFrac: 0.62, endFrac: 0.97, samples: 7, sourceTag: 'real_video' },
  { file: 'bgs1_to_amphitheater_animated.mp4', locationSlug: 'amphitheater', label: 'Amphitheatre (golden)', startFrac: 0.66, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // Junction 3 & Boys Hostels
  { file: 'bgs1_to_jct3_hostel_edit.mp4', locationSlug: 'jct-hostel-fork', label: 'Junction 3 Hostel Fork', startFrac: 0.45, endFrac: 0.64, samples: 5, sourceTag: 'real_video' },
  { file: 'bgs1_to_jct3_hostel_edit.mp4', locationSlug: 'boys-junior-hostel', label: 'Boys Hostel Exterior', startFrac: 0.72, endFrac: 0.97, samples: 6, sourceTag: 'real_video' },
  { file: 'bgs1_to_jct3_hostel_animated.mp4', locationSlug: 'boys-junior-hostel', label: 'Boys Hostel (golden)', startFrac: 0.76, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },

  // Administrative Block (both approaches)
  { file: 'jct2_to_admin_edit.mp4', locationSlug: 'administrative-block', label: 'Admin Block Boulevard', startFrac: 0.68, endFrac: 0.97, samples: 6, sourceTag: 'real_video' },
  { file: 'jct2_to_admin_animated.mp4', locationSlug: 'administrative-block', label: 'Admin Block Boulevard (golden)', startFrac: 0.72, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },
  { file: 'jct3_to_admin_edit.mp4', locationSlug: 'administrative-block', label: 'Admin Block Lawn Approach', startFrac: 0.68, endFrac: 0.97, samples: 6, sourceTag: 'real_video' },
  { file: 'jct3_to_admin_animated.mp4', locationSlug: 'administrative-block', label: 'Admin Block Lawn (golden)', startFrac: 0.72, endFrac: 0.96, samples: 3, sourceTag: 'animated_video' },
];

function getDuration(filePath: string): number {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', filePath],
    { encoding: 'utf8' },
  ).trim();
  const val = Number(out);
  return Number.isFinite(val) && val > 0 ? val : 0;
}

function roundVec(v: number[]): number[] {
  return v.map((n) => Math.round(n * 1000) / 1000);
}

function extractCropDescriptorsFromImage(filePath: string, seekSec?: number): Array<{ d: number[]; sharpness: number; lowLight: boolean; overexposed: boolean }> {
  const crops: Array<{ scaleExpr: string; tag: string }> = [
    { scaleExpr: `scale=${DESCRIPTOR_WIDTH}:${DESCRIPTOR_HEIGHT}:force_original_aspect_ratio=increase,crop=${DESCRIPTOR_WIDTH}:${DESCRIPTOR_HEIGHT}`, tag: 'center' },
    { scaleExpr: `crop=iw*0.80:ih*0.80:iw*0.10:ih*0.10,scale=${DESCRIPTOR_WIDTH}:${DESCRIPTOR_HEIGHT}:force_original_aspect_ratio=increase,crop=${DESCRIPTOR_WIDTH}:${DESCRIPTOR_HEIGHT}`, tag: 'zoom80' },
  ];

  const results: Array<{ d: number[]; sharpness: number; lowLight: boolean; overexposed: boolean }> = [];
  for (const crop of crops) {
    const args = ['-v', 'error'];
    if (typeof seekSec === 'number') {
      args.push('-ss', seekSec.toFixed(2));
    }
    args.push(
      '-i', filePath,
      '-vf', crop.scaleExpr,
      '-frames:v', '1',
      '-f', 'rawvideo',
      '-pix_fmt', 'rgba',
      'pipe:1',
    );
    try {
      const buf = execFileSync('ffmpeg', args, { maxBuffer: DESCRIPTOR_WIDTH * DESCRIPTOR_HEIGHT * 4 + 4096 });
      const expected = DESCRIPTOR_WIDTH * DESCRIPTOR_HEIGHT * 4;
      if (buf.length < expected) continue;
      const rgba = new Uint8Array(buf.buffer, buf.byteOffset, expected);
      const { descriptor, quality } = computeDescriptorFromPixels(rgba, DESCRIPTOR_WIDTH, DESCRIPTOR_HEIGHT, 4);
      results.push({
        d: roundVec(descriptor),
        sharpness: quality.sharpnessScore,
        lowLight: quality.isLowLight,
        overexposed: quality.isOverexposed,
      });
    } catch {
      // skip unreadable frame
    }
  }
  return results;
}

function main() {
  const prototypes: TrainedPrototype[] = [];
  const counts = new Map<string, number>();

  // 1) Official verified exterior photos (center + zoom80)
  for (const item of AIT_OFFICIAL_PHOTO_LIBRARY) {
    if (item.verificationStatus !== 'VERIFIED' || !item.isExteriorLandmark) continue;
    const fullPath = path.resolve(process.cwd(), 'public', item.localPath.replace(/^\/+/, ''));
    if (!fs.existsSync(fullPath)) continue;
    const extracted = extractCropDescriptorsFromImage(fullPath);
    for (let i = 0; i < extracted.length; i++) {
      const e = extracted[i];
      if (e.lowLight || e.overexposed) continue;
      prototypes.push({
        slug: item.locationSlug,
        label: i === 0 ? item.label : `${item.label} (zoom)`,
        source: 'official_photo',
        d: e.d,
      });
      counts.set(item.locationSlug, (counts.get(item.locationSlug) ?? 0) + 1);
    }
  }

  // 2) Multi-angle real & golden-hour animated video keyframes
  const durCache = new Map<string, number>();
  for (const seg of VIDEO_SEGMENTS) {
    const fullPath = path.join(VIDEO_DIR, seg.file);
    if (!fs.existsSync(fullPath)) continue;
    let dur = durCache.get(seg.file);
    if (dur === undefined) {
      dur = getDuration(fullPath);
      durCache.set(seg.file, dur);
    }
    if (dur <= 2) continue;

    for (let s = 0; s < seg.samples; s++) {
      const frac =
        seg.samples === 1
          ? (seg.startFrac + seg.endFrac) / 2
          : seg.startFrac + ((seg.endFrac - seg.startFrac) * s) / (seg.samples - 1);
      const sec = Math.max(0.5, Math.min(dur - 0.8, dur * frac));
      const extracted = extractCropDescriptorsFromImage(fullPath, sec);
      for (let i = 0; i < extracted.length; i++) {
        const e = extracted[i];
        // Filter out blurry/dark/glare transition frames
        if (e.lowLight || e.overexposed || e.sharpness < 5.0) continue;
        // Only store center crop for animated clips to keep index tight and crisp
        if (seg.sourceTag === 'animated_video' && i > 0) continue;
        prototypes.push({
          slug: seg.locationSlug,
          label: `${seg.label} @${sec.toFixed(0)}s`,
          source: seg.sourceTag,
          d: e.d,
        });
        counts.set(seg.locationSlug, (counts.get(seg.locationSlug) ?? 0) + 1);
      }
    }
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  const payload = {
    version: 2,
    trainedAt: new Date().toISOString(),
    totalPrototypes: prototypes.length,
    locationCount: counts.size,
    prototypes,
  };
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload));
  const stat = fs.statSync(OUT_FILE);
  console.log(`Trained ${prototypes.length} multi-view prototypes across ${counts.size} AIT locations (${(stat.size / 1024).toFixed(1)} KB)`);
  for (const [slug, cnt] of Array.from(counts.entries()).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${slug.padEnd(28)} ${cnt}`);
  }
}

main();
