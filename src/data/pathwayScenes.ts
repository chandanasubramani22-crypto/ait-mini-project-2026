export type PathwaySegmentMode =
  | 'forward'
  | 'reverse'
  | 'path1'
  | 'junction1'
  | 'polytechnic'
  | 'entrance_polytechnic'
  | 'aibm'
  | 'entrance_aibm'
  | 'staff_parking'
  | 'entrance_staff_parking'
  | 'd_block'
  | 'entrance_d_block'
  | 'bgs2'
  | 'entrance_bgs2'
  | 'e_block'
  | 'entrance_e_block'
  | 'd_block_jct2'
  | 'jct2_a_block'
  | 'jct2_bgs1'
  | 'bgs1_library'
  | 'bgs1_amphitheater'
  | 'bgs1_jct3_hostel'
  | 'jct3_admin'
  | 'jct2_admin';

export interface PathwayMilestone {
  /** Normalized progress [0..1] along the full forward video (Main Entrance -> 2-Wheeler Parking) */
  t: number;
  title: string;
  detail: string;
  /** Natural English female narration line (no college name) */
  narration: string;
  chapter: string;
}

export interface PathwayNarrationCue {
  id: string;
  /** Normalized progress [0..1] inside THIS specific mode ('forward', 'reverse', 'path1') */
  atProgress: number;
  chapter: string;
  title: string;
  subtitle: string;
  speechText: string;
}

export interface CartoonPathwayScene {
  id: string;
  title: string;
  routeLabel: string;
  fromSlug: string;
  toSlug: string;
  distanceLabel: string;
  videoUrlByMode: Record<PathwaySegmentMode, string>;
  animatedVideoUrlByMode: Record<PathwaySegmentMode, string>;
  durationSecByMode: Record<PathwaySegmentMode, number>;
  description: string;
  milestones: PathwayMilestone[];
  cuesByMode: Record<PathwaySegmentMode, PathwayNarrationCue[]>;
}

export const ENTRANCE_TO_TWO_WHEELER_SCENE: CartoonPathwayScene = {
  id: 'route1-entrance-two-wheeler',
  title: 'Interactive Route Video: Main Entrance ↔ Two-Wheeler Parking',
  routeLabel: 'Main Entrance Gate ↔ Two Wheeler Parking',
  fromSlug: 'ait-main-entrance',
  toSlug: 'two-wheeler-parking',
  distanceLabel: '52 m (est.)',
  videoUrlByMode: {
    forward: '/assets/campus-movies/entrance_to_2_wheelers_edit.mp4',
    reverse: '/assets/campus-movies/two_wheelers_to_entrance_edit.mp4',
    path1: '/assets/campus-movies/path1_parking_turn_edit.mp4',
    junction1: '/assets/campus-movies/route1_entrance_to_junction1_edit.mp4',
    polytechnic: '/assets/campus-movies/junction1_to_polytechnic_edit.mp4',
    entrance_polytechnic: '/assets/campus-movies/route1_entrance_to_junction1_edit.mp4',
    aibm: '/assets/campus-movies/junction1_to_aibm_edit.mp4',
    entrance_aibm: '/assets/campus-movies/route1_entrance_to_junction1_edit.mp4',
    staff_parking: '/assets/campus-movies/junction1_to_staff_parking_edit.mp4',
    entrance_staff_parking: '/assets/campus-movies/route1_entrance_to_junction1_edit.mp4',
    d_block: '/assets/campus-movies/junction1_to_d_block_edit.mp4',
    entrance_d_block: '/assets/campus-movies/route1_entrance_to_junction1_edit.mp4',
    bgs2: '/assets/campus-movies/junction1_to_bgs2_edit.mp4',
    entrance_bgs2: '/assets/campus-movies/route1_entrance_to_junction1_edit.mp4',
    e_block: '/assets/campus-movies/junction1_to_e_block_edit.mp4',
    entrance_e_block: '/assets/campus-movies/route1_entrance_to_junction1_edit.mp4',
    d_block_jct2: '/assets/campus-movies/d_block_to_junction2_edit.mp4',
    jct2_a_block: '/assets/campus-movies/junction2_to_a_block_edit.mp4',
    jct2_bgs1: '/assets/campus-movies/junction2_to_bgs1_edit.mp4',
    bgs1_library: '/assets/campus-movies/bgs1_to_library_edit.mp4',
    bgs1_amphitheater: '/assets/campus-movies/bgs1_to_amphitheater_edit.mp4',
    bgs1_jct3_hostel: '/assets/campus-movies/bgs1_to_jct3_hostel_edit.mp4',
    jct3_admin: '/assets/campus-movies/jct3_to_admin_edit.mp4',
    jct2_admin: '/assets/campus-movies/jct2_to_admin_edit.mp4',
  },
  animatedVideoUrlByMode: {
    forward: '/assets/campus-movies/entrance_to_2_wheelers_animated.mp4',
    reverse: '/assets/campus-movies/two_wheelers_to_entrance_animated.mp4',
    path1: '/assets/campus-movies/path1_parking_turn_animated.mp4',
    junction1: '/assets/campus-movies/route1_entrance_to_junction1_animated.mp4',
    polytechnic: '/assets/campus-movies/junction1_to_polytechnic_edit.mp4',
    entrance_polytechnic: '/assets/campus-movies/route1_entrance_to_junction1_animated.mp4',
    aibm: '/assets/campus-movies/junction1_to_aibm_animated.mp4',
    entrance_aibm: '/assets/campus-movies/route1_entrance_to_junction1_animated.mp4',
    staff_parking: '/assets/campus-movies/junction1_to_staff_parking_animated.mp4',
    entrance_staff_parking: '/assets/campus-movies/route1_entrance_to_junction1_animated.mp4',
    d_block: '/assets/campus-movies/junction1_to_d_block_animated.mp4',
    entrance_d_block: '/assets/campus-movies/route1_entrance_to_junction1_animated.mp4',
    bgs2: '/assets/campus-movies/junction1_to_bgs2_animated.mp4',
    entrance_bgs2: '/assets/campus-movies/route1_entrance_to_junction1_animated.mp4',
    e_block: '/assets/campus-movies/junction1_to_e_block_animated.mp4',
    entrance_e_block: '/assets/campus-movies/route1_entrance_to_junction1_animated.mp4',
    d_block_jct2: '/assets/campus-movies/d_block_to_junction2_animated.mp4',
    jct2_a_block: '/assets/campus-movies/junction2_to_a_block_animated.mp4',
    jct2_bgs1: '/assets/campus-movies/junction2_to_bgs1_animated.mp4',
    bgs1_library: '/assets/campus-movies/bgs1_to_library_animated.mp4',
    bgs1_amphitheater: '/assets/campus-movies/bgs1_to_amphitheater_animated.mp4',
    bgs1_jct3_hostel: '/assets/campus-movies/bgs1_to_jct3_hostel_animated.mp4',
    jct3_admin: '/assets/campus-movies/jct3_to_admin_animated.mp4',
    jct2_admin: '/assets/campus-movies/jct2_to_admin_animated.mp4',
  },
  durationSecByMode: {
    forward: 74.7,
    reverse: 74.7,
    path1: 33.7,
    junction1: 126.7,
    polytechnic: 115.0,
    entrance_polytechnic: 241.6,
    aibm: 72.6,
    entrance_aibm: 199.3,
    staff_parking: 68.9,
    entrance_staff_parking: 195.5,
    d_block: 103.5,
    entrance_d_block: 230.2,
    bgs2: 127.5,
    entrance_bgs2: 254.2,
    e_block: 164.7,
    entrance_e_block: 291.4,
    d_block_jct2: 67.7,
    jct2_a_block: 96.8,
    jct2_bgs1: 77.7,
    bgs1_library: 85.3,
    bgs1_amphitheater: 61.0,
    bgs1_jct3_hostel: 117.4,
    jct3_admin: 68.6,
    jct2_admin: 91.5,
  },
  description:
    'Your exact entrance-to-two-wheeler footage enhanced with a golden-hour cinematic color grade, live corner minimap, readable step subtitles, and zero original audio. Voice narration stays off until you choose to turn it on.',
  milestones: [
    {
      t: 0.0,
      chapter: 'Scene 1',
      title: 'Main Entrance Gate',
      detail: 'Starting at the Main Entrance Gate looking straight down the main road.',
      narration:
        'Starting at the Main Entrance Gate. Walk straight ahead down the main road.',
    },
    {
      t: 0.14,
      chapter: 'Scene 2',
      title: 'Speed Limit 20 & NCC Board',
      detail:
        'Speed Limit 20 sign on the left curb; blue stadium board and maroon National Cadet Corps board on the right beside the playground.',
      narration:
        'Continue straight past the maroon National Cadet Corps board and the playground on your right, with shade trees along your left.',
    },
    {
      t: 0.36,
      chapter: 'Scene 3',
      title: 'Crosswalk Rumble Grid & Yellow Studs',
      detail:
        'Cross the white speed-breaker grid with yellow reflectors; open playground stays on your right.',
      narration:
        'Walk straight across the white speed-breaker grid with yellow road reflectors. The open playground is on your right.',
    },
    {
      t: 0.56,
      chapter: 'Scene 4',
      title: 'Utility Box & Security Barrier Ahead',
      detail:
        'Red utility pillar boxes along the left sidewalk; red-and-white security barriers visible straight ahead.',
      narration:
        'Pass the red utility box on the left sidewalk. Keep walking straight toward the concrete ramp on your left.',
    },
    {
      t: 0.72,
      chapter: 'Scene 5',
      title: 'Path 1: Turn Left to Two-Wheeler Parking',
      detail:
        'Follow the white-and-red STUDENTS VEHICLE PARKING arrow sign beside the blue dustbin up the concrete ramp.',
      narration:
        'Now take Path One on your left. Follow the Students Vehicle Parking arrow sign beside the blue dustbin and head up the ramp.',
    },
    {
      t: 0.85,
      chapter: 'Scene 6',
      title: 'Banded Palms & Wavy Paver Blocks',
      detail:
        'Walk onto the interlocking gray and terracotta paver blocks lined with red-white banded palm trees.',
      narration:
        'Walk onto the wavy gray and terracotta paver blocks past the red and white banded palm trees.',
    },
    {
      t: 0.94,
      chapter: 'Scene 7',
      title: 'Two-Wheeler Parking Bay',
      detail:
        'Reached the Students Two-Wheeler Parking area with rows of parked bikes and scooters.',
      narration:
        'You have reached the Students Two-Wheeler Parking area.',
    },
  ],
  cuesByMode: {
    forward: [
      {
        id: 'fwd-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Main Entrance Gate',
        subtitle: 'Starting at the Main Entrance Gate. Walk straight ahead down the main road.',
        speechText:
          'Starting at the Main Entrance Gate. Walk straight ahead down the main road.',
      },
      {
        id: 'fwd-2',
        atProgress: 0.14,
        chapter: 'Scene 2',
        title: 'National Cadet Corps Board & Main Road',
        subtitle: 'Continue straight past the maroon National Cadet Corps board and playground on your right.',
        speechText:
          'Continue straight past the maroon National Cadet Corps board and the playground on your right, with shade trees along your left.',
      },
      {
        id: 'fwd-3',
        atProgress: 0.36,
        chapter: 'Scene 3',
        title: 'Crosswalk Grid & Yellow Reflectors',
        subtitle: 'Walk straight across the white speed-breaker grid with yellow road reflectors.',
        speechText:
          'Walk straight across the white speed-breaker grid with yellow road reflectors. The open playground is on your right.',
      },
      {
        id: 'fwd-4',
        atProgress: 0.56,
        chapter: 'Scene 4',
        title: 'Red Utility Box & Ramp Ahead',
        subtitle: 'Pass the red utility box on the left sidewalk. Continue toward the concrete ramp.',
        speechText:
          'Pass the red utility box on the left sidewalk. Keep walking straight toward the concrete ramp on your left.',
      },
      {
        id: 'fwd-5',
        atProgress: 0.72,
        chapter: 'Scene 5',
        title: 'Path 1: Turn Left to Two-Wheeler Parking',
        subtitle: 'Turn left at the Students Vehicle Parking sign beside the blue dustbin.',
        speechText:
          'Now take Path One on your left. Follow the Students Vehicle Parking arrow sign beside the blue dustbin and head up the ramp.',
      },
      {
        id: 'fwd-6',
        atProgress: 0.85,
        chapter: 'Scene 6',
        title: 'Banded Palms & Wavy Paver Blocks',
        subtitle: 'Walk onto the gray and terracotta wavy paver blocks past the banded palm trees.',
        speechText:
          'Walk onto the wavy gray and terracotta paver blocks past the red and white banded palm trees.',
      },
      {
        id: 'fwd-7',
        atProgress: 0.94,
        chapter: 'Scene 7',
        title: 'Two-Wheeler Parking Bay',
        subtitle: 'You have reached the Students Two-Wheeler Parking area.',
        speechText:
          'You have reached the Students Two-Wheeler Parking area.',
      },
    ],
    reverse: [
      {
        id: 'rev-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Leaving Two-Wheeler Parking',
        subtitle: 'Starting from Two-Wheeler Parking. Walk across the wavy paver blocks toward the ramp.',
        speechText:
          'Starting from Two-Wheeler Parking. Walk forward across the wavy paver blocks toward the exit ramp.',
      },
      {
        id: 'rev-2',
        atProgress: 0.2,
        chapter: 'Scene 2',
        title: 'Exit Ramp & Right Turn onto Main Road',
        subtitle: 'Pass the banded palm trees and blue dustbin, then turn right onto the main road.',
        speechText:
          'Pass the banded palm trees and the blue dustbin. Walk down the concrete ramp and turn right onto the main road.',
      },
      {
        id: 'rev-3',
        atProgress: 0.44,
        chapter: 'Scene 3',
        title: 'Utility Box & Crosswalk Grid',
        subtitle: 'Walk straight past the red utility box on your right and across the white speed-breaker grid.',
        speechText:
          'Walk straight past the red utility box on your right, and continue across the white speed-breaker grid.',
      },
      {
        id: 'rev-4',
        atProgress: 0.72,
        chapter: 'Scene 4',
        title: 'Playground & NCC Board on Your Left',
        subtitle: 'Pass the playground and maroon National Cadet Corps board on your left.',
        speechText:
          'Continue straight with the playground and the maroon National Cadet Corps board on your left.',
      },
      {
        id: 'rev-5',
        atProgress: 0.92,
        chapter: 'Scene 5',
        title: 'Main Entrance Gate',
        subtitle: 'You have reached the Main Entrance Gate.',
        speechText:
          'You have reached the Main Entrance Gate.',
      },
    ],
    path1: [
      {
        id: 'p1-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Approach Path 1 Turn',
        subtitle: 'Walk along the left sidewalk toward the Students Vehicle Parking sign.',
        speechText:
          'Walk along the left edge of the road toward the Students Vehicle Parking arrow sign beside the blue dustbin.',
      },
      {
        id: 'p1-2',
        atProgress: 0.34,
        chapter: 'Scene 2',
        title: 'Turn Left Up the Ramp',
        subtitle: 'Turn left up the concrete ramp past the red and white banded palm trees.',
        speechText:
          'Turn left up the concrete ramp and walk past the red and white banded palm trees.',
      },
      {
        id: 'p1-3',
        atProgress: 0.74,
        chapter: 'Scene 3',
        title: 'Two-Wheeler Parking Bay',
        subtitle: 'Walk across the wavy paver blocks into the Two-Wheeler Parking area.',
        speechText:
          'Continue across the wavy paver blocks. You have reached the Students Two-Wheeler Parking area.',
      },
    ],
    junction1: [
      {
        id: 'j1-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Main Entrance Gate (Route 1)',
        subtitle: 'Starting at the Main Entrance Gate. Walk straight down the shaded main avenue.',
        speechText:
          'Starting Route One at the Main Entrance Gate. Walk straight ahead down the shaded main road.',
      },
      {
        id: 'j1-2',
        atProgress: 0.09,
        chapter: 'Scene 2',
        title: 'NCC & BGS Boards',
        subtitle: 'Pass the maroon National Cadet Corps board and blue BGS board on your right.',
        speechText:
          'Continue straight past the maroon National Cadet Corps board and the blue BGS board beside the playground on your right.',
      },
      {
        id: 'j1-3',
        atProgress: 0.19,
        chapter: 'Scene 3',
        title: 'Crosswalk Rumble Grid',
        subtitle: 'Cross the white speed-breaker grid with yellow road reflectors.',
        speechText:
          'Walk straight across the white speed-breaker grid with yellow road reflectors.',
      },
      {
        id: 'j1-4',
        atProgress: 0.30,
        chapter: 'Scene 4',
        title: 'Red Utility Box & Left Sidewalk',
        subtitle: 'Pass the red utility pillar box on the left sidewalk.',
        speechText:
          'Pass the red utility box on your left sidewalk and keep walking straight.',
      },
      {
        id: 'j1-5',
        atProgress: 0.40,
        chapter: 'Scene 5',
        title: 'Past Path 1 (Two-Wheeler Parking Left)',
        subtitle: 'Pass the Students Vehicle Parking left turn beside the blue dustbin and banded palms.',
        speechText:
          'Stay straight past the Students Vehicle Parking turn on your left beside the blue dustbin and banded palm trees.',
      },
      {
        id: 'j1-6',
        atProgress: 0.56,
        chapter: 'Scene 6',
        title: 'AIT Security Barriers & Guard Booth',
        subtitle: 'Walk straight between the red AIT security barriers beside the blue guard booth.',
        speechText:
          'Walk straight between the red security barriers with the blue guard booth on your right.',
      },
      {
        id: 'j1-7',
        atProgress: 0.76,
        chapter: 'Scene 7',
        title: 'Tree-Lined Avenue to Junction 1',
        subtitle: 'Continue straight along the shaded road past the banded trees.',
        speechText:
          'Keep walking straight down the shaded avenue past the red and white banded trees.',
      },
      {
        id: 'j1-8',
        atProgress: 0.90,
        chapter: 'Scene 8',
        title: 'Junction 1 · Turn Right for Polytechnic',
        subtitle: 'Reached Junction 1. Turn right at the yellow-black curb corner to go toward Polytechnic.',
        speechText:
          'You have reached Junction One. Turn right at the fork to continue toward the Polytechnic building.',
      },
    ],
    polytechnic: [
      {
        id: 'poly-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Junction 1 Right Turn',
        subtitle: 'Turning right from Junction 1 onto the shaded Polytechnic avenue.',
        speechText:
          'Starting at Junction One, follow the shaded road ahead toward the Polytechnic building.',
      },
      {
        id: 'poly-2',
        atProgress: 0.11,
        chapter: 'Scene 2',
        title: 'AIBM Signboard & Directory',
        subtitle: 'Pass the green dustbin, white campus directory board, and blue AIBM sign on your left.',
        speechText:
          'Pass the green dustbin, white campus directory board, and the blue Institute of Business Management sign on your left.',
      },
      {
        id: 'poly-3',
        atProgress: 0.17,
        chapter: 'Scene 3',
        title: 'Crosswalk Rumble Grid',
        subtitle: 'Walk straight across the white speed-breaker grid with yellow reflectors.',
        speechText:
          'Continue straight across the white speed-breaker grid and follow the tree-lined road ahead.',
      },
      {
        id: 'poly-4',
        atProgress: 0.34,
        chapter: 'Scene 4',
        title: 'Staff Vehicle Sign & Parked Cars',
        subtitle: 'Pass the blue Staff Vehicle Only Allowed sign and parked white car on your left.',
        speechText:
          'Pass the blue Staff Vehicle Only Allowed sign and the parked white car under the trees on your left.',
      },
      {
        id: 'poly-5',
        atProgress: 0.49,
        chapter: 'Scene 5',
        title: 'Academic Building Wing',
        subtitle: 'Continue straight past the blue dustbin and campus wing on your left.',
        speechText:
          'Keep walking straight past the blue dustbin and the building wing on your left.',
      },
      {
        id: 'poly-6',
        atProgress: 0.77,
        chapter: 'Scene 6',
        title: 'Covered Parking Shed on Right',
        subtitle: 'Pass the dirt parking turn-in with the covered two-wheeler shed on your right.',
        speechText:
          'You are passing the covered parking entrance on your right. Look left just ahead for the Polytechnic portico.',
      },
      {
        id: 'poly-7',
        atProgress: 0.85,
        chapter: 'Scene 7',
        title: 'Adichunchanagiri Polytechnic Building',
        subtitle: 'Turn left into the checkered entrance portico of Adichunchanagiri Polytechnic.',
        speechText:
          'Turn left at the checkered entrance porch. You have reached Adichunchanagiri Polytechnic.',
      },
    ],
    entrance_polytechnic: [
      {
        id: 'ep-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Main Entrance Gate (Full Route)',
        subtitle: 'Starting at Main Entrance Gate toward Junction 1 and Adichunchanagiri Polytechnic.',
        speechText:
          'Starting from the Main Entrance Gate. Walk straight ahead toward Junction One and the Polytechnic building.',
      },
      {
        id: 'ep-2',
        atProgress: 0.05,
        chapter: 'Scene 2',
        title: 'Speed Limit 20 & NCC / BGS Boards',
        subtitle: 'Pass Speed Limit 20 on the left and the maroon NCC and blue BGS boards on the right.',
        speechText:
          'Continue straight past the maroon National Cadet Corps board and blue BGS board beside the playground.',
      },
      {
        id: 'ep-3',
        atProgress: 0.11,
        chapter: 'Scene 3',
        title: 'Crosswalk Rumble Grid',
        subtitle: 'Cross the white speed-breaker grid with yellow road reflectors.',
        speechText:
          'Walk straight across the white speed-breaker grid with yellow road reflectors.',
      },
      {
        id: 'ep-4',
        atProgress: 0.21,
        chapter: 'Scene 4',
        title: 'Past Path 1 (Two-Wheeler Parking Left)',
        subtitle: 'Stay straight past the Students Vehicle Parking turn beside the blue dustbin.',
        speechText:
          'Stay straight past the Students Vehicle Parking turn on your left beside the blue dustbin and banded palms.',
      },
      {
        id: 'ep-5',
        atProgress: 0.30,
        chapter: 'Scene 5',
        title: 'AIT Security Barriers & Blue Booth',
        subtitle: 'Walk straight between the red AIT security barriers beside the blue guard booth.',
        speechText:
          'Walk straight between the red security barriers with the blue guard booth on your right.',
      },
      {
        id: 'ep-6',
        atProgress: 0.44,
        chapter: 'Scene 6',
        title: 'Approaching Junction 1',
        subtitle: 'Continue along the shaded avenue toward the yellow-black corner curb at Junction 1.',
        speechText:
          'Continue straight down the shaded avenue toward Junction One.',
      },
      {
        id: 'ep-7',
        atProgress: 0.52,
        chapter: 'Scene 7',
        title: 'Junction 1 · Turn Right',
        subtitle: 'Reached Junction 1! Turn right onto the shaded Polytechnic avenue.',
        speechText:
          'You have reached Junction One. Now turn right toward the Polytechnic building.',
      },
      {
        id: 'ep-8',
        atProgress: 0.58,
        chapter: 'Scene 8',
        title: 'AIBM Signboard & Directory',
        subtitle: 'Pass the green dustbin, white campus guide board, and blue AIBM sign on your left.',
        speechText:
          'Pass the green dustbin, white directory board, and blue Business Management sign on your left.',
      },
      {
        id: 'ep-9',
        atProgress: 0.63,
        chapter: 'Scene 9',
        title: 'Polytechnic Crosswalk Grid',
        subtitle: 'Cross the white speed-breaker grid on Polytechnic Avenue.',
        speechText:
          'Walk straight across the white speed-breaker grid on Polytechnic Avenue.',
      },
      {
        id: 'ep-10',
        atProgress: 0.70,
        chapter: 'Scene 10',
        title: 'Staff Vehicle Sign & White Car',
        subtitle: 'Pass the blue Staff Vehicle Only Allowed sign and parked white car on your left.',
        speechText:
          'Pass the blue Staff Vehicle Only Allowed sign and the parked white car under the trees on your left.',
      },
      {
        id: 'ep-11',
        atProgress: 0.88,
        chapter: 'Scene 11',
        title: 'Covered Parking Shed on Right',
        subtitle: 'Pass the dirt parking turn-in and covered shed on your right.',
        speechText:
          'Passing the covered parking shed on your right. Look left just ahead for the Polytechnic entrance.',
      },
      {
        id: 'ep-12',
        atProgress: 0.93,
        chapter: 'Scene 12',
        title: 'Adichunchanagiri Polytechnic Building',
        subtitle: 'Turn left onto the checkered portico of Adichunchanagiri Polytechnic.',
        speechText:
          'Turn left onto the checkered porch. You have reached Adichunchanagiri Polytechnic.',
      },
    ],
    aibm: [
      {
        id: 'aibm-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Junction 1 · AIBM Signboard & Directory',
        subtitle: 'Turn right at Junction 1 past the green dustbin, white directory board, and blue AIBM sign.',
        speechText:
          'Starting at Junction One, turn right past the white campus directory board and the blue AIBM sign on your left.',
      },
      {
        id: 'aibm-2',
        atProgress: 0.17,
        chapter: 'Scene 2',
        title: 'Staff Vehicle Sign & Parked Cars',
        subtitle: 'Pass the blue Staff Vehicle Only Allowed sign and parked cars on your left.',
        speechText:
          'Pass the Staff Vehicle Only Allowed sign and the parked cars under the shade trees on your left.',
      },
      {
        id: 'aibm-3',
        atProgress: 0.33,
        chapter: 'Scene 3',
        title: 'Academic Wing & Covered Shed',
        subtitle: 'Walk straight between the campus wing on your left and the covered parking shed on your right.',
        speechText:
          'Continue straight between the academic building wing on your left and the covered parking shed on your right.',
      },
      {
        id: 'aibm-4',
        atProgress: 0.62,
        chapter: 'Scene 4',
        title: 'Passing Polytechnic on Left',
        subtitle: 'Keep walking straight past the Adichunchanagiri Polytechnic entrance portico on your left.',
        speechText:
          'Keep walking straight past the Adichunchanagiri Polytechnic entrance portico on your left.',
      },
      {
        id: 'aibm-5',
        atProgress: 0.83,
        chapter: 'Scene 5',
        title: 'Straight Ahead to AIBM Block',
        subtitle: 'Continue straight past the yellow road reflectors along the white edge line.',
        speechText:
          'Continue straight down the shaded road past the yellow reflectors toward the AIBM Block.',
      },
      {
        id: 'aibm-6',
        atProgress: 0.91,
        chapter: 'Scene 6',
        title: 'AIBM Signboard (B.Com | BBA | BCA)',
        subtitle: 'Pass the freestanding white AIBM signboard and crimson croton bushes on your left.',
        speechText:
          'Look left at the freestanding white AIBM signboard surrounded by the red croton bushes.',
      },
      {
        id: 'aibm-7',
        atProgress: 0.96,
        chapter: 'Scene 7',
        title: 'AIBM Block Entrance Portico',
        subtitle: 'You have reached the AIBM Block entrance steps and blue fascia portico.',
        speechText:
          'Turn left at the entrance steps. You have reached the AIBM Block.',
      },
    ],
    entrance_aibm: [
      {
        id: 'ea-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Main Entrance Gate (Full Route)',
        subtitle: 'Starting at Main Entrance Gate toward Junction 1 and the AIBM Block.',
        speechText:
          'Starting from the Main Entrance Gate. Walk straight ahead toward Junction One and the AIBM Block.',
      },
      {
        id: 'ea-2',
        atProgress: 0.06,
        chapter: 'Scene 2',
        title: 'Speed Limit 20 & NCC / BGS Boards',
        subtitle: 'Pass Speed Limit 20 on the left and the maroon NCC and blue BGS boards on the right.',
        speechText:
          'Continue straight past the maroon National Cadet Corps board and blue BGS board beside the playground.',
      },
      {
        id: 'ea-3',
        atProgress: 0.12,
        chapter: 'Scene 3',
        title: 'Crosswalk Rumble Grid',
        subtitle: 'Cross the white speed-breaker grid with yellow road reflectors.',
        speechText:
          'Walk straight across the white speed-breaker grid with yellow road reflectors.',
      },
      {
        id: 'ea-4',
        atProgress: 0.25,
        chapter: 'Scene 4',
        title: 'Past Path 1 (Two-Wheeler Parking Left)',
        subtitle: 'Stay straight past the Students Vehicle Parking turn beside the blue dustbin.',
        speechText:
          'Stay straight past the Students Vehicle Parking turn on your left beside the blue dustbin and banded palms.',
      },
      {
        id: 'ea-5',
        atProgress: 0.36,
        chapter: 'Scene 5',
        title: 'AIT Security Barriers & Guard Booth',
        subtitle: 'Walk straight between the red AIT security barriers beside the blue guard booth.',
        speechText:
          'Walk straight between the red security barriers with the blue guard booth on your right.',
      },
      {
        id: 'ea-6',
        atProgress: 0.57,
        chapter: 'Scene 6',
        title: 'Junction 1 · Turn Right',
        subtitle: 'Reached Junction 1! Turn right onto the shaded avenue toward Polytechnic and AIBM.',
        speechText:
          'You have reached Junction One. Turn right onto the shaded avenue toward Polytechnic and the AIBM Block.',
      },
      {
        id: 'ea-7',
        atProgress: 0.64,
        chapter: 'Scene 7',
        title: 'AIBM Signboard & Directory (Junction 1)',
        subtitle: 'Pass the green dustbin, white campus directory board, and blue AIBM sign on your left.',
        speechText:
          'Pass the green dustbin, white campus directory board, and blue AIBM sign on your left.',
      },
      {
        id: 'ea-8',
        atProgress: 0.70,
        chapter: 'Scene 8',
        title: 'Staff Vehicle Sign & Parked Cars',
        subtitle: 'Pass the blue Staff Vehicle Only Allowed sign and parked cars on your left.',
        speechText:
          'Pass the Staff Vehicle Only Allowed sign and the parked cars under the trees on your left.',
      },
      {
        id: 'ea-9',
        atProgress: 0.76,
        chapter: 'Scene 9',
        title: 'Building Wing & Covered Parking Shed',
        subtitle: 'Continue straight between the building wing on your left and the covered shed on your right.',
        speechText:
          'Continue straight between the building wing on your left and the covered parking shed on your right.',
      },
      {
        id: 'ea-10',
        atProgress: 0.86,
        chapter: 'Scene 10',
        title: 'Passing Polytechnic Building on Left',
        subtitle: 'Stay straight past the Adichunchanagiri Polytechnic entrance portico on your left.',
        speechText:
          'Stay straight past the Adichunchanagiri Polytechnic entrance portico on your left.',
      },
      {
        id: 'ea-11',
        atProgress: 0.94,
        chapter: 'Scene 11',
        title: 'Freestanding AIBM Sign (B.Com | BBA | BCA)',
        subtitle: 'Pass the white AIBM signboard and crimson croton bushes on your left.',
        speechText:
          'Pass the freestanding white AIBM signboard and crimson croton bushes on your left.',
      },
      {
        id: 'ea-12',
        atProgress: 0.97,
        chapter: 'Scene 12',
        title: 'AIBM Block Entrance Portico',
        subtitle: 'Turn left at the steps to reach the AIBM Block entrance portico.',
        speechText:
          'Turn left at the entrance steps. You have reached the AIBM Block.',
      },
    ],
    staff_parking: [
      {
        id: 'sp-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Junction 1 · Right Turn',
        subtitle: 'Starting at Junction 1 facing the green dustbin, white directory board, and blue AIBM sign.',
        speechText:
          'Starting at Junction One, turn right onto the shaded road toward the staff four-wheeler parking area.',
      },
      {
        id: 'sp-2',
        atProgress: 0.36,
        chapter: 'Scene 2',
        title: 'Directory Board & AIBM Sign',
        subtitle: 'Pass the white campus guide board and blue AIBM signboard on your left.',
        speechText:
          'Pass the white campus guide board and the blue AIBM sign on your left.',
      },
      {
        id: 'sp-3',
        atProgress: 0.46,
        chapter: 'Scene 3',
        title: 'Crosswalk Rumble Grid',
        subtitle: 'Walk straight across the white speed-breaker grid with yellow road reflectors.',
        speechText:
          'Continue straight across the white speed-breaker grid with yellow road reflectors.',
      },
      {
        id: 'sp-4',
        atProgress: 0.68,
        chapter: 'Scene 4',
        title: 'Dashed Edge Line Approach',
        subtitle: 'Follow the dashed white line on your left toward the parking entrance.',
        speechText:
          'Keep following the dashed white edge line on your left toward the staff parking turn.',
      },
      {
        id: 'sp-5',
        atProgress: 0.78,
        chapter: 'Scene 5',
        title: 'Staff Vehicle Only Sign · Turn Left',
        subtitle: 'Turn left at the blue Staff Vehicle Only Allowed sign beside the white hatchback.',
        speechText:
          'At the blue Staff Vehicle Only Allowed sign beside the white hatchback, turn left into the parking lot.',
      },
      {
        id: 'sp-6',
        atProgress: 0.86,
        chapter: 'Scene 6',
        title: 'Covered Shed & Wavy Paver Blocks',
        subtitle: 'Walk onto the interlocking paver blocks past the long covered parking shed on your left.',
        speechText:
          'Walk onto the wavy paver blocks with the long covered parking shed on your left.',
      },
      {
        id: 'sp-7',
        atProgress: 0.94,
        chapter: 'Scene 7',
        title: 'Staff Four-Wheeler Parking Bay',
        subtitle: 'Reached Staff Four-Wheeler Parking between the covered shed and the curved academic wing.',
        speechText:
          'You have reached the Staff Four-Wheeler Parking area.',
      },
    ],
    entrance_staff_parking: [
      {
        id: 'esp-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Main Entrance Gate (Full Route)',
        subtitle: 'Starting at Main Entrance Gate toward Junction 1 and Staff Four-Wheeler Parking.',
        speechText:
          'Starting from the Main Entrance Gate. Walk straight ahead toward Junction One and the staff four-wheeler parking area.',
      },
      {
        id: 'esp-2',
        atProgress: 0.06,
        chapter: 'Scene 2',
        title: 'Speed Limit 20 & NCC / BGS Boards',
        subtitle: 'Pass Speed Limit 20 on the left and the maroon NCC and blue BGS boards on the right.',
        speechText:
          'Continue straight past the maroon National Cadet Corps board and blue BGS board beside the playground.',
      },
      {
        id: 'esp-3',
        atProgress: 0.12,
        chapter: 'Scene 3',
        title: 'Crosswalk Rumble Grid',
        subtitle: 'Cross the white speed-breaker grid with yellow road reflectors.',
        speechText:
          'Walk straight across the white speed-breaker grid with yellow road reflectors.',
      },
      {
        id: 'esp-4',
        atProgress: 0.25,
        chapter: 'Scene 4',
        title: 'Past Path 1 (Two-Wheeler Parking Left)',
        subtitle: 'Stay straight past the Students Vehicle Parking turn beside the blue dustbin.',
        speechText:
          'Stay straight past the Students Vehicle Parking turn on your left beside the blue dustbin and banded palms.',
      },
      {
        id: 'esp-5',
        atProgress: 0.36,
        chapter: 'Scene 5',
        title: 'AIT Security Barriers & Guard Booth',
        subtitle: 'Walk straight between the red AIT security barriers beside the blue guard booth.',
        speechText:
          'Walk straight between the red security barriers with the blue guard booth on your right.',
      },
      {
        id: 'esp-6',
        atProgress: 0.58,
        chapter: 'Scene 6',
        title: 'Junction 1 · Turn Right',
        subtitle: 'Reached Junction 1! Turn right onto the shaded avenue.',
        speechText:
          'You have reached Junction One. Turn right onto the shaded avenue.',
      },
      {
        id: 'esp-7',
        atProgress: 0.77,
        chapter: 'Scene 7',
        title: 'Directory Board & AIBM Sign',
        subtitle: 'Pass the white campus guide board and blue AIBM sign on your left.',
        speechText:
          'Pass the white campus guide board and blue AIBM sign on your left.',
      },
      {
        id: 'esp-8',
        atProgress: 0.81,
        chapter: 'Scene 8',
        title: 'Crosswalk Rumble Grid',
        subtitle: 'Walk straight across the white speed-breaker grid with yellow road reflectors.',
        speechText:
          'Continue straight across the white speed-breaker grid.',
      },
      {
        id: 'esp-9',
        atProgress: 0.92,
        chapter: 'Scene 9',
        title: 'Staff Vehicle Only Sign · Turn Left',
        subtitle: 'Turn left at the blue Staff Vehicle Only Allowed sign beside the white hatchback.',
        speechText:
          'At the blue Staff Vehicle Only Allowed sign beside the white hatchback, turn left into the parking lot.',
      },
      {
        id: 'esp-10',
        atProgress: 0.95,
        chapter: 'Scene 10',
        title: 'Covered Shed & Wavy Paver Blocks',
        subtitle: 'Walk past the covered parking shed on your left and parked cars on your right.',
        speechText:
          'Walk onto the wavy paver blocks with the covered parking shed on your left.',
      },
      {
        id: 'esp-11',
        atProgress: 0.98,
        chapter: 'Scene 11',
        title: 'Staff Four-Wheeler Parking Bay',
        subtitle: 'You have reached the Staff Four-Wheeler Parking area.',
        speechText:
          'You have reached the Staff Four-Wheeler Parking area.',
      },
    ],
    d_block: [
      {
        id: 'db-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Junction 1 · Turn Left for D-Block',
        subtitle: 'At Junction 1 beside the directory board and AIBM sign, turn left onto the shaded boulevard.',
        speechText:
          'Starting at Junction One, turn left onto the shaded boulevard toward D Block.',
      },
      {
        id: 'db-2',
        atProgress: 0.09,
        chapter: 'Scene 2',
        title: 'Crosswalk Rumble Grid',
        subtitle: 'Cross the white speed-breaker grid with yellow road reflectors along the striped curbs.',
        speechText:
          'Continue straight across the white speed-breaker grid along the yellow and black striped curbs.',
      },
      {
        id: 'db-3',
        atProgress: 0.29,
        chapter: 'Scene 3',
        title: 'Corner Bollard · Turn Left to D-Block',
        subtitle: 'Turn left at the dark corner bollard beside the curb opening onto the stone walkway.',
        speechText:
          'Turn left at the corner bollard onto the stone-slab walkway leading straight to D Block.',
      },
      {
        id: 'db-4',
        atProgress: 0.35,
        chapter: 'Scene 4',
        title: 'Stone-Slab Garden Walkway',
        subtitle: 'Walk straight between trimmed golden-green hedges, crimson crotons, and bougainvillea.',
        speechText:
          'Walk straight along the stone-slab garden path between the trimmed hedges and flowering bushes.',
      },
      {
        id: 'db-5',
        atProgress: 0.66,
        chapter: 'Scene 5',
        title: 'Concrete Approach Steps',
        subtitle: 'Climb the wide concrete steps flanked by croton shrubs and terracotta planters.',
        speechText:
          'Climb the wide concrete entrance steps toward the main portico.',
      },
      {
        id: 'db-6',
        atProgress: 0.78,
        chapter: 'Scene 6',
        title: 'D-Block Main Portico (AIT)',
        subtitle: 'Pass beneath the red corrugated portico roof crowned with the giant metallic AIT letters.',
        speechText:
          'Walk straight ahead beneath the giant metallic A I T letters and red portico roof.',
      },
      {
        id: 'db-7',
        atProgress: 0.92,
        chapter: 'Scene 7',
        title: 'Mosaic Terrazzo Lobby Steps',
        subtitle: 'You have reached the D-Block entrance steps and collapsible lobby gate.',
        speechText:
          'You have reached D Block, the main academic building.',
      },
    ],
    entrance_d_block: [
      {
        id: 'edb-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Main Entrance Gate (Full Route)',
        subtitle: 'Starting at Main Entrance Gate toward Junction 1 and D-Block.',
        speechText:
          'Starting from the Main Entrance Gate. Walk straight ahead toward Junction One and D Block.',
      },
      {
        id: 'edb-2',
        atProgress: 0.05,
        chapter: 'Scene 2',
        title: 'Speed Limit 20 & NCC / BGS Boards',
        subtitle: 'Pass Speed Limit 20 on the left and the maroon NCC and blue BGS boards on the right.',
        speechText:
          'Continue straight past the maroon National Cadet Corps board and blue BGS board beside the playground.',
      },
      {
        id: 'edb-3',
        atProgress: 0.11,
        chapter: 'Scene 3',
        title: 'Crosswalk Rumble Grid',
        subtitle: 'Cross the white speed-breaker grid with yellow road reflectors.',
        speechText:
          'Walk straight across the white speed-breaker grid with yellow road reflectors.',
      },
      {
        id: 'edb-4',
        atProgress: 0.22,
        chapter: 'Scene 4',
        title: 'Past Path 1 (Two-Wheeler Parking Left)',
        subtitle: 'Stay straight past the Students Vehicle Parking turn beside the blue dustbin.',
        speechText:
          'Stay straight past the Students Vehicle Parking turn on your left beside the blue dustbin.',
      },
      {
        id: 'edb-5',
        atProgress: 0.31,
        chapter: 'Scene 5',
        title: 'AIT Security Barriers & Guard Booth',
        subtitle: 'Walk straight between the red AIT security barriers beside the blue guard booth.',
        speechText:
          'Walk straight between the red security barriers with the blue guard booth on your right.',
      },
      {
        id: 'edb-6',
        atProgress: 0.50,
        chapter: 'Scene 6',
        title: 'Junction 1 · Turn Left',
        subtitle: 'Reached Junction 1! Turn left onto the shaded boulevard toward D-Block.',
        speechText:
          'You have reached Junction One. Turn left onto the shaded boulevard toward D Block.',
      },
      {
        id: 'edb-7',
        atProgress: 0.59,
        chapter: 'Scene 7',
        title: 'Boulevard Crosswalk Grid',
        subtitle: 'Cross the white speed-breaker grid along the yellow-and-black striped curbs.',
        speechText:
          'Walk straight across the boulevard speed-breaker grid.',
      },
      {
        id: 'edb-8',
        atProgress: 0.69,
        chapter: 'Scene 8',
        title: 'Corner Bollard · Turn Left',
        subtitle: 'Turn left at the dark corner bollard onto the stone-slab walkway.',
        speechText:
          'Turn left at the corner bollard onto the stone-slab walkway.',
      },
      {
        id: 'edb-9',
        atProgress: 0.72,
        chapter: 'Scene 9',
        title: 'Stone-Slab Garden Walkway',
        subtitle: 'Follow the stone path lined with golden-green hedges, crimson crotons, and bougainvillea.',
        speechText:
          'Follow the stone-slab garden path lined with green hedges and flowering bushes.',
      },
      {
        id: 'edb-10',
        atProgress: 0.85,
        chapter: 'Scene 10',
        title: 'Concrete Approach Steps',
        subtitle: 'Climb the wide concrete steps toward the D-Block entrance portico.',
        speechText:
          'Climb the concrete steps toward the D Block portico.',
      },
      {
        id: 'edb-11',
        atProgress: 0.90,
        chapter: 'Scene 11',
        title: 'AIT D-Block Portico',
        subtitle: 'Step beneath the giant metallic AIT letters and red corrugated roof.',
        speechText:
          'Walk under the giant metallic A I T letters and red portico roof.',
      },
      {
        id: 'edb-12',
        atProgress: 0.96,
        chapter: 'Scene 12',
        title: 'D-Block Entrance Lobby',
        subtitle: 'Reached the mosaic terrazzo floor and entrance steps of D-Block.',
        speechText:
          'You have reached D Block, the main academic building.',
      },
    ],
    bgs2: [
      {
        id: 'bgs2-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Junction 1 · Turn Left for BGS Block II',
        subtitle: 'At Junction 1 beside the green dustbin and white directory board, turn left onto the shaded boulevard.',
        speechText:
          'Starting at Junction One, turn left onto the shaded west boulevard toward B G S Block Two.',
      },
      {
        id: 'bgs2-2',
        atProgress: 0.10,
        chapter: 'Scene 2',
        title: 'Crosswalk Rumble Grid',
        subtitle: 'Walk straight across the white speed-breaker grid along the yellow-and-black striped curbs.',
        speechText:
          'Continue straight across the white speed-breaker grid along the striped curbs.',
      },
      {
        id: 'bgs2-3',
        atProgress: 0.18,
        chapter: 'Scene 3',
        title: 'Past D-Block Walkway on Left',
        subtitle: 'Continue straight past the stone-slab walkway to D-Block on your left.',
        speechText:
          'Keep walking straight past the D Block walkway on your left.',
      },
      {
        id: 'bgs2-4',
        atProgress: 0.36,
        chapter: 'Scene 4',
        title: 'Shaded Boulevard & Dashed Line',
        subtitle: 'Follow the white dashed centerline with yellow reflectors; the blue Administrative building appears ahead.',
        speechText:
          'Follow the shaded road straight ahead toward B G S Block Two.',
      },
      {
        id: 'bgs2-5',
        atProgress: 0.69,
        chapter: 'Scene 5',
        title: 'Directory Board · Turn Right',
        subtitle: 'Turn right onto the interlocking paver sidewalk beside the white directory board and orange wall.',
        speechText:
          'Turn right at the white directory board and climb the concrete steps.',
      },
      {
        id: 'bgs2-6',
        atProgress: 0.80,
        chapter: 'Scene 6',
        title: 'BGS Block II Entrance Walkway',
        subtitle: 'Walk down the hex-paver garden path lined with crimson croton hedges toward BGS BLOCK - II.',
        speechText:
          'Follow the hedge-lined paver path straight to B G S Block Two.',
      },
      {
        id: 'bgs2-7',
        atProgress: 0.90,
        chapter: 'Scene 7',
        title: 'Blue Bench & C-Block Plaza Fork',
        subtitle: 'Return past the blue granite bench toward the Youth Red Cross, Anikatan Cultural Forum, and Civil/AI&ML signs.',
        speechText:
          'Back on the main road, continue past the blue bench to the C Block and Administrative plaza.',
      },
    ],
    entrance_bgs2: [
      {
        id: 'eb2-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Main Entrance Gate (Full Route)',
        subtitle: 'Starting at Main Entrance Gate toward Junction 1 and BGS Block II.',
        speechText:
          'Starting from the Main Entrance Gate. Walk straight ahead toward Junction One and B G S Block Two.',
      },
      {
        id: 'eb2-2',
        atProgress: 0.05,
        chapter: 'Scene 2',
        title: 'Speed Limit 20 & NCC / BGS Boards',
        subtitle: 'Pass Speed Limit 20 on the left and the maroon NCC and blue BGS boards on the right.',
        speechText:
          'Continue straight past the maroon National Cadet Corps board and blue BGS board beside the playground.',
      },
      {
        id: 'eb2-3',
        atProgress: 0.11,
        chapter: 'Scene 3',
        title: 'Crosswalk Rumble Grid',
        subtitle: 'Cross the white speed-breaker grid with yellow road reflectors.',
        speechText:
          'Walk straight across the white speed-breaker grid with yellow road reflectors.',
      },
      {
        id: 'eb2-4',
        atProgress: 0.21,
        chapter: 'Scene 4',
        title: 'Past Path 1 (Two-Wheeler Parking Left)',
        subtitle: 'Stay straight past the Students Vehicle Parking turn beside the blue dustbin.',
        speechText:
          'Stay straight past the Students Vehicle Parking turn on your left beside the blue dustbin.',
      },
      {
        id: 'eb2-5',
        atProgress: 0.30,
        chapter: 'Scene 5',
        title: 'AIT Security Barriers & Guard Booth',
        subtitle: 'Walk straight between the red AIT security barriers beside the blue guard booth.',
        speechText:
          'Walk straight between the red security barriers with the blue guard booth on your right.',
      },
      {
        id: 'eb2-6',
        atProgress: 0.50,
        chapter: 'Scene 6',
        title: 'Junction 1 · Turn Left',
        subtitle: 'Reached Junction 1! Turn left onto the shaded west boulevard toward BGS Block II.',
        speechText:
          'You have reached Junction One. Turn left onto the shaded boulevard toward B G S Block Two.',
      },
      {
        id: 'eb2-7',
        atProgress: 0.55,
        chapter: 'Scene 7',
        title: 'Boulevard Crosswalk Grid',
        subtitle: 'Cross the white speed-breaker grid along the yellow-and-black striped curbs.',
        speechText:
          'Walk straight across the boulevard speed-breaker grid.',
      },
      {
        id: 'eb2-8',
        atProgress: 0.59,
        chapter: 'Scene 8',
        title: 'Past D-Block Walkway',
        subtitle: 'Stay straight past the stone-slab garden path leading to D-Block on your left.',
        speechText:
          'Stay straight past the D Block walkway on your left.',
      },
      {
        id: 'eb2-9',
        atProgress: 0.72,
        chapter: 'Scene 9',
        title: 'Shaded Boulevard Ahead',
        subtitle: 'Continue along the dashed white centerline under overhanging shade trees.',
        speechText:
          'Continue straight down the shaded boulevard.',
      },
      {
        id: 'eb2-10',
        atProgress: 0.85,
        chapter: 'Scene 10',
        title: 'Directory Board · Turn Right',
        subtitle: 'Turn right at the white directory board and orange retaining curb up the concrete steps.',
        speechText:
          'Turn right at the white directory board and climb the concrete steps.',
      },
      {
        id: 'eb2-11',
        atProgress: 0.90,
        chapter: 'Scene 11',
        title: 'BGS Block II Entrance Walkway',
        subtitle: 'Walk past the crimson croton hedges straight to the salmon-peach BGS BLOCK - II building.',
        speechText:
          'Follow the hedge-lined paver path straight to B G S Block Two.',
      },
      {
        id: 'eb2-12',
        atProgress: 0.96,
        chapter: 'Scene 12',
        title: 'C-Block & Administrative Plaza',
        subtitle: 'Exit past the blue granite bench toward the Red Cross, Cultural Forum, and Civil/AI&ML wing.',
        speechText:
          'You have reached B G S Block Two and the C Block plaza ahead.',
      },
    ],
    e_block: [
      {
        id: 'eb-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Junction 1 · Turn Left for Canteen & E-Block',
        subtitle: 'Turn left at Junction 1 past the green dustbin and white directory board onto the west boulevard.',
        speechText:
          'Starting at Junction One, turn left toward the Canteen and E Block. B Block and C Block are accessed inside E Block.',
      },
      {
        id: 'eb-2',
        atProgress: 0.08,
        chapter: 'Scene 2',
        title: 'Crosswalk Grid & Past D-Block',
        subtitle: 'Walk straight across the white speed-breaker grid and continue past the D-Block stone walkway on your left.',
        speechText:
          'Cross the speed-breaker grid and continue straight past the D Block walkway on your left.',
      },
      {
        id: 'eb-3',
        atProgress: 0.52,
        chapter: 'Scene 3',
        title: 'Past BGS Block II Entrance',
        subtitle: 'Continue past the white directory board, crimson croton hedge walkway to BGS Block II, and blue granite bench.',
        speechText:
          'Pass the B G S Block Two entrance and the blue granite bench on your right.',
      },
      {
        id: 'eb-4',
        atProgress: 0.72,
        chapter: 'Scene 4',
        title: 'Red Cross, Anikatan & Civil/AI&ML Corner',
        subtitle: 'Continue straight past the Youth Red Cross and Anikatan Cultural Forum signs into the main plaza.',
        speechText:
          'Continue straight past the Youth Red Cross and Cultural Forum signs toward the Canteen turn.',
      },
      {
        id: 'eb-5',
        atProgress: 0.87,
        chapter: 'Scene 5',
        title: 'Canteen Footbridge (Turn Right)',
        subtitle: 'Turn right beside the green dustbin onto the sunburst-tiled footbridge with arched railings leading to the Canteen.',
        speechText:
          'Turn right beside the green dustbin and walk up the arched footbridge to reach the Campus Canteen.',
      },
      {
        id: 'eb-6',
        atProgress: 0.94,
        chapter: 'Scene 6',
        title: 'E-Block Main Atrium (B & C Block Inside)',
        subtitle: 'Cross the road toward the green-tinted glass E-Block entrance beside Civil Engineering. B-Block and C-Block are inside.',
        speechText:
          'Cross straight ahead to the green-glass E Block main entrance. Both B Block and C Block are accessed inside E Block.',
      },
    ],
    entrance_e_block: [
      {
        id: 'eeb-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Main Entrance Gate (Full Route)',
        subtitle: 'Starting at Main Entrance Gate toward Junction 1, BGS Block II, Canteen, and E-Block (B & C Block inside).',
        speechText:
          'Starting from the Main Entrance Gate. Walk straight ahead toward Junction One, the Canteen, and E Block.',
      },
      {
        id: 'eeb-2',
        atProgress: 0.09,
        chapter: 'Scene 2',
        title: 'NCC / BGS Boards & Crosswalk Grid',
        subtitle: 'Pass the maroon NCC and blue BGS boards on your right and cross the white speed-breaker grid.',
        speechText:
          'Continue past the playground boards and cross the white speed-breaker grid.',
      },
      {
        id: 'eeb-3',
        atProgress: 0.25,
        chapter: 'Scene 3',
        title: 'Past Path 1 & Security Barriers',
        subtitle: 'Stay straight past Two-Wheeler Parking on your left and walk between the red AIT security barriers.',
        speechText:
          'Stay straight past two-wheeler parking and walk between the red security barriers.',
      },
      {
        id: 'eeb-4',
        atProgress: 0.44,
        chapter: 'Scene 4',
        title: 'Junction 1 · Turn Left',
        subtitle: 'At Junction 1 beside the directory board, turn left onto the shaded west boulevard.',
        speechText:
          'You have reached Junction One. Turn left onto the shaded west boulevard.',
      },
      {
        id: 'eeb-5',
        atProgress: 0.52,
        chapter: 'Scene 5',
        title: 'Past D-Block Walkway',
        subtitle: 'Cross the boulevard rumble grid and continue straight past the D-Block stone walkway on your left.',
        speechText:
          'Continue straight past the D Block walkway on your left.',
      },
      {
        id: 'eeb-6',
        atProgress: 0.72,
        chapter: 'Scene 6',
        title: 'Past BGS Block II Entrance',
        subtitle: 'Continue past the BGS Block II white directory board and crimson croton hedge path on your right.',
        speechText:
          'Pass the B G S Block Two entrance and blue granite bench on your right.',
      },
      {
        id: 'eeb-7',
        atProgress: 0.84,
        chapter: 'Scene 7',
        title: 'Red Cross & Civil/AI&ML Plaza',
        subtitle: 'Continue past the Youth Red Cross and Anikatan Cultural Forum signs into the main intersection.',
        speechText:
          'Walk through the plaza past the Red Cross and Cultural Forum signs.',
      },
      {
        id: 'eeb-8',
        atProgress: 0.92,
        chapter: 'Scene 8',
        title: 'Canteen Footbridge (Turn Right)',
        subtitle: 'Turn right beside the green dustbin onto the sunburst-tiled arched footbridge to the Campus Canteen.',
        speechText:
          'Turn right beside the green dustbin and climb the footbridge steps to reach the Campus Canteen.',
      },
      {
        id: 'eeb-9',
        atProgress: 0.96,
        chapter: 'Scene 9',
        title: 'E-Block Main Atrium (B & C Block Inside)',
        subtitle: 'You have reached E-Block with the green-glass upper atrium. B-Block and C-Block are accessed inside E-Block.',
        speechText:
          'Cross straight ahead to the green-glass E Block entrance. Both B Block and C Block are located inside E Block.',
      },
    ],
    d_block_jct2: [
      {
        id: 'j2-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'D-Block Start (Mosaic Apron)',
        subtitle: 'Starting from D-Block beside the pink-and-maroon wing on your left and trimmed green hedge on your right.',
        speechText:
          'Starting from D Block on the alternate road. Walk straight ahead with the pink building on your left.',
      },
      {
        id: 'j2-2',
        atProgress: 0.14,
        chapter: 'Scene 2',
        title: 'Garden Hedge & Solar Lamp',
        subtitle: 'Pass the flowering shrubs on the left and the crimson crotons and solar streetlamp along the right lawn.',
        speechText:
          'Continue straight past the trimmed green hedge and solar streetlamp on your right.',
      },
      {
        id: 'j2-3',
        atProgress: 0.56,
        chapter: 'Scene 3',
        title: 'Beside E-Block & Areca Palms',
        subtitle: 'Follow the black-and-yellow curb beside the E-Block rear wing (blue lower plinth) and dense areca palms.',
        speechText:
          'Follow the road beside E Block and the tall palm grove along your left.',
      },
      {
        id: 'j2-4',
        atProgress: 0.72,
        chapter: 'Scene 4',
        title: 'Junction 2 Approach',
        subtitle: 'Pass the vertical white corner board as the road opens into the T-junction opposite the Canteen.',
        speechText:
          'Approaching Junction Two, located directly opposite the Canteen and beside E Block.',
      },
      {
        id: 'j2-5',
        atProgress: 0.85,
        chapter: 'Scene 5',
        title: 'Opposite Canteen Seating',
        subtitle: 'Across the dashed boulevard stand the yellow-black curb, green benches, and red Canteen banner.',
        speechText:
          'You have reached Junction Two. The Campus Canteen is straight across the road.',
      },
      {
        id: 'j2-6',
        atProgress: 0.94,
        chapter: 'Scene 6',
        title: 'Turn Left · E-Block & Admin Block',
        subtitle: 'Turn left past the culvert slab for E-Block (B & C Block inside) and the blue Administrative Block.',
        speechText:
          'Turn left at Junction Two for E Block, which houses B Block and C Block, or straight along toward the Administrative Block.',
      },
    ],
    jct2_a_block: [
      {
        id: 'ab-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Junction 2 · E-Block & Crosswalk',
        subtitle: 'Starting at Junction 2 with the green-glass E-Block atrium on your left and blue BGS Block I ahead.',
        speechText:
          'Starting at Junction Two beside E Block. Walk straight across the zebra crosswalk toward B G S Block One.',
      },
      {
        id: 'ab-2',
        atProgress: 0.16,
        chapter: 'Scene 2',
        title: 'Hatched Divider & Red Twin Stairs',
        subtitle: 'Follow the white diagonal-hatched median toward the left side of the BGS Block red staircase.',
        speechText:
          'Stay along the left edge of the white hatched divider heading toward the red twin stairs.',
      },
      {
        id: 'ab-3',
        atProgress: 0.34,
        chapter: 'Scene 3',
        title: 'Turn Left Beside BGS Block · AIML',
        subtitle: 'Turn left along the yellow-and-black curb between Robotics & AI on the left and AIML on the right.',
        speechText:
          'Turn left along the yellow and black curb into the breezeway between Robotics and the A I M L wing.',
      },
      {
        id: 'ab-4',
        atProgress: 0.56,
        chapter: 'Scene 4',
        title: 'Covered Interlocking Paver Corridor',
        subtitle: 'Walk straight down the shaded interlocking paver corridor beneath the connecting skybridge.',
        speechText:
          'Continue straight through the covered interlocking paver corridor.',
      },
      {
        id: 'ab-5',
        atProgress: 0.70,
        chapter: 'Scene 5',
        title: 'WAY TO A BLOCK → Sign & Orange Columns',
        subtitle: 'Pass the bright orange vertical columns and blue gate marked WAY TO A BLOCK on your left.',
        speechText:
          'Pass the orange columns and the blue gate marked Way to A Block on your left.',
      },
      {
        id: 'ab-6',
        atProgress: 0.92,
        chapter: 'Scene 6',
        title: 'A-Block & Mechanical Engineering',
        subtitle: 'Exit into the sunlit courtyard. A-Block is beside you opposite the rounded Mechanical Engineering doorway.',
        speechText:
          'You have reached A Block, right across from the rounded Mechanical Engineering entrance.',
      },
    ],
    jct2_bgs1: [
      {
        id: 'b1-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Junction 2 · Cultural Forum & Civil Wing',
        subtitle: 'Starting at Junction 2 facing the Anulasya Cultural Forum sign and Civil / AI&ML wing on your left.',
        speechText:
          'Starting at Junction Two beside the Cultural Forum sign and Civil Engineering wing.',
      },
      {
        id: 'b1-2',
        atProgress: 0.25,
        chapter: 'Scene 2',
        title: 'Passing Canteen Footbridge (Right)',
        subtitle: 'Walk straight along the petal-scattered road past the green dustbin and Canteen footbridge on your right.',
        speechText:
          'Walk straight past the green dustbin and the arched Canteen footbridge on your right.',
      },
      {
        id: 'b1-3',
        atProgress: 0.55,
        chapter: 'Scene 3',
        title: 'Zebra Crosswalk & E-Block (CAPULUS)',
        subtitle: 'Cross the white zebra stripes past the green-tinted glass E-Block entrance on your left.',
        speechText:
          'Cross the zebra crosswalk beside the green glass E Block atrium on your left.',
      },
      {
        id: 'b1-4',
        atProgress: 0.72,
        chapter: 'Scene 4',
        title: 'Hatched Divider & Central Island',
        subtitle: 'Stay on the left lane alongside the diagonal white-hatched divider heading straight for the blue glass facade.',
        speechText:
          'Continue straight alongside the white hatched divider toward B G S Block One.',
      },
      {
        id: 'b1-5',
        atProgress: 0.90,
        chapter: 'Scene 5',
        title: 'BGS Block I (AIML · HRD)',
        subtitle: 'You have reached BGS Block I featuring the blue glass facade and wide red twin staircase.',
        speechText:
          'You have reached B G S Block One, home to A I M L and H R D.',
      },
    ],
    bgs1_library: [
      {
        id: 'lib-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'BGS Block I Front Plaza',
        subtitle: 'Starting at the blue-glass BGS Block I and HRD red twin staircase. Turn right onto the main road.',
        speechText:
          'Starting at B G S Block One, turn right onto the main road with the white edge lines and orange reflectors.',
      },
      {
        id: 'lib-2',
        atProgress: 0.14,
        chapter: 'Scene 2',
        title: 'Royal Palm Median & Fork',
        subtitle: 'Walk straight past the royal palm-lined median with yellow-and-black curbs and white direction board.',
        speechText:
          'Walk straight past the royal palm median toward the fork ahead.',
      },
      {
        id: 'lib-3',
        atProgress: 0.25,
        chapter: 'Scene 3',
        title: 'Bear Left at Portrait Signboard',
        subtitle: 'Keep left past the silver handrail, portrait signboard, and circular red sign into the shaded lane.',
        speechText:
          'Bear left at the portrait signboard onto the shaded avenue toward the library.',
      },
      {
        id: 'lib-4',
        atProgress: 0.50,
        chapter: 'Scene 4',
        title: 'Shaded Tree-Lined Library Avenue',
        subtitle: 'Continue straight along the dashed centerline between tall ashoka trees and the green lawn on your right.',
        speechText:
          'Follow the dashed line straight down the tree lined avenue with the green lawn on your right.',
      },
      {
        id: 'lib-5',
        atProgress: 0.88,
        chapter: 'Scene 5',
        title: 'Central Library & Information Centre',
        subtitle: 'Turn left up the concrete entry ramp past the young palms to the Department of Library & Information Centre.',
        speechText:
          'Turn left up the concrete ramp. You have reached the Department of Library and Information Centre.',
      },
    ],
    bgs1_amphitheater: [
      {
        id: 'amp-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'BGS Block I & Junction 2 Roundabout',
        subtitle: 'Starting at the blue-glass BGS Block I (AIML · HRD). Take the right path past the hatched white island.',
        speechText:
          'Starting at B G S Block One, head right across the roundabout past the white hatched island and flagpole.',
      },
      {
        id: 'amp-2',
        atProgress: 0.28,
        chapter: 'Scene 2',
        title: 'Roundabout Curve & Milk Point Stall',
        subtitle: 'Follow the yellow-and-black outer curb past the red masonry plinth and corrugated-roof Milk Point stall.',
        speechText:
          'Follow the yellow and black curb past the red plinth and Milk Point stall under the shade trees.',
      },
      {
        id: 'amp-3',
        atProgress: 0.56,
        chapter: 'Scene 3',
        title: 'Right Path Away from Library Fork',
        subtitle: 'Keep bearing right along the curved white road edge line toward the maroon overhead gate arch.',
        speechText:
          'Keep right at the fork along the curved road edge line toward the entrance arch ahead.',
      },
      {
        id: 'amp-4',
        atProgress: 0.85,
        chapter: 'Scene 4',
        title: 'S.T.N Amphi Theatre Arch',
        subtitle: 'You have reached the S.T.N Amphi Theatre (Rangamandira) arch framed by tall saffron banners and auditorium.',
        speechText:
          'You have reached the S T N Amphi Theatre entrance arch and Rangamandira auditorium.',
      },
    ],
    bgs1_jct3_hostel: [
      {
        id: 'jh-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'BGS Block I & Roundabout (RA)',
        subtitle: 'Starting from BGS Block I past the striped flagpole island toward the royal palm median.',
        speechText:
          'Starting from B G S Block One at the roundabout, walk straight past the royal palm median.',
      },
      {
        id: 'jh-2',
        atProgress: 0.14,
        chapter: 'Scene 2',
        title: 'Fork Left at Portrait Signboard',
        subtitle: 'Keep left past the portrait signboard and circular red sign onto the shaded ashoka avenue.',
        speechText:
          'Keep left at the portrait signboard onto the shaded tree lined avenue.',
      },
      {
        id: 'jh-3',
        atProgress: 0.34,
        chapter: 'Scene 3',
        title: 'Hostel Lawns (Right) & Campus Wing (Left)',
        subtitle: 'Follow the dashed line past the Boys Hostel buildings on your right and academic ramp on your left.',
        speechText:
          'Continue straight down the avenue. Both Boys Hostel blocks appear across the lawn on your right.',
      },
      {
        id: 'jh-4',
        atProgress: 0.56,
        chapter: 'Scene 4',
        title: 'Passing Central Library (Left)',
        subtitle: 'Stay straight past the Department of Library & Information Centre porch and young palms on your left.',
        speechText:
          'Keep walking straight past the Central Library porch on your left.',
      },
      {
        id: 'jh-5',
        atProgress: 0.72,
        chapter: 'Scene 5',
        title: 'Junction 3 · Blue-Shuttered Unit & AIT Sign',
        subtitle: 'Reached Junction 3 Y-fork directly ahead of the blue-shuttered building and red AIT rooftop letters.',
        speechText:
          'You have reached Junction Three facing the blue shuttered building and red A I T rooftop letters.',
      },
      {
        id: 'jh-6',
        atProgress: 0.88,
        chapter: 'Scene 6',
        title: 'Right Fork · Boys Senior & Junior Hostels',
        subtitle: 'Bear right along the dashed white curve past the cypress trees to view both Boys Hostel blocks.',
        speechText:
          'Follow the right fork past the cypress trees to reach both Boys Hostel buildings.',
      },
    ],
    jct3_admin: [
      {
        id: 'ja-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Junction 3 Fork (Near Boys Hostels)',
        subtitle: 'Starting at the Junction 3 asphalt fork near Boys Hostels. Curve right along the white edge line.',
        speechText:
          'Starting at Junction Three near the Boys Hostels, follow the curving white edge line to the right toward the paver walkway.',
      },
      {
        id: 'ja-2',
        atProgress: 0.16,
        chapter: 'Scene 2',
        title: 'Red-White Curb & Carved Boulder',
        subtitle: 'Cross the red-and-white entry curb onto the interlocking zig-zag pavers beside the crimson hedge and rock.',
        speechText:
          'Step onto the zig zag paver walkway past the red hedge and large carved boulder on your left.',
      },
      {
        id: 'ja-3',
        atProgress: 0.34,
        chapter: 'Scene 3',
        title: 'Department of ISE Wing & Green Lawn',
        subtitle: 'Walk straight past the cream-and-yellow Information Science wing on your left and palm-lined lawn on your right.',
        speechText:
          'Walk straight between the Information Science and Engineering wing on your left and the open green lawn on your right.',
      },
      {
        id: 'ja-4',
        atProgress: 0.68,
        chapter: 'Scene 4',
        title: 'Amphitheatre Arched Portal (Right)',
        subtitle: 'Continue straight past the curved corner; the arched cream Amphitheatre canopy and steps sit across the lawn on your right.',
        speechText:
          'Passing the curved wing corner, you can see the arched cream Amphitheatre entrance and concrete steps on your right.',
      },
      {
        id: 'ja-5',
        atProgress: 0.90,
        chapter: 'Scene 5',
        title: 'Administrative Block Grand Entrance',
        subtitle: 'Turn left at the curved pebble bed to reach the Administrative Block blue glass entrance and granite steps.',
        speechText:
          'Turn left at the curved pebble bed. You have reached the Administrative Block main entrance.',
      },
    ],
    jct2_admin: [
      {
        id: 'j2a-1',
        atProgress: 0.0,
        chapter: 'Scene 1',
        title: 'Junction 2 · BGS Block I & Flagpole Island',
        subtitle: 'Starting at Junction 2 beside BGS Block I (AIML · HRD) and the yellow-black central island.',
        speechText:
          'Starting at Junction Two beside B G S Block One, head straight across the roundabout past the flagpole island.',
      },
      {
        id: 'j2a-2',
        atProgress: 0.06,
        chapter: 'Scene 2',
        title: 'Print Point Stall & Right Curve',
        subtitle: 'Pass the Print Point stall tucked under the trees on your right as the road splits toward the Amphitheatre.',
        speechText:
          'Pass the Print Point stall on your right and stay straight along the white lane divider.',
      },
      {
        id: 'j2a-3',
        atProgress: 0.28,
        chapter: 'Scene 3',
        title: 'Dashed White Junction Crossing',
        subtitle: 'Follow the dashed white centerline with yellow studs straight ahead toward the royal palm median.',
        speechText:
          'Continue straight along the dashed white line with yellow reflectors onto the palm lined boulevard.',
      },
      {
        id: 'j2a-4',
        atProgress: 0.56,
        chapter: 'Scene 4',
        title: 'Royal Palm Median & Paver Sidewalk',
        subtitle: 'Walk straight along the wide gray zig-zag paver sidewalk on your right beside the tall red-banded palms on your left.',
        speechText:
          'Keep walking straight up the boulevard with the raised gray paver sidewalk on your right and tall royal palms on your left.',
      },
      {
        id: 'j2a-5',
        atProgress: 0.92,
        chapter: 'Scene 5',
        title: 'Administrative Block Front Facade',
        subtitle: 'Arrived directly at the Administrative Block blue glass atrium, white canopy, and arched entrance steps.',
        speechText:
          'You have arrived directly at the Administrative Block main entrance ahead.',
      },
    ],
  },
};

export const RECORDED_PATHWAY_SCENES: CartoonPathwayScene[] = [
  ENTRANCE_TO_TWO_WHEELER_SCENE,
];

/**
 * Picks the best matching route video mode based on selected A* start & destination slugs.
 */
export interface ResolvedPathwayStart {
  mode: PathwaySegmentMode;
  startProgress: number;
  startLabel: string | null;
}

/**
 * Resolves both the matching route video segment AND the exact normalized start progress [0..1]
 * so selecting any junction or building other than Main Entrance starts right from that spot.
 */
export function resolveRecordedPathwayStart(
  startSlug?: string | null,
  destSlug?: string | null,
): ResolvedPathwayStart {
  const mode = matchRecordedPathwayMode(startSlug, destSlug);
  const s = startSlug ?? '';
  if (!s || s === 'ait-main-entrance') {
    return { mode, startProgress: 0, startLabel: null };
  }

  // Junction 1 (jct-entrance-fork): start right at Junction 1 (skip entrance approach)
  if (s === 'jct-entrance-fork') {
    if (destSlug === 'polytechnic-block') return { mode: 'polytechnic', startProgress: 0, startLabel: 'Junction 1' };
    if (destSlug === 'aibm-block') return { mode: 'aibm', startProgress: 0, startLabel: 'Junction 1' };
    if (destSlug === 'staff-four-wheeler-parking') return { mode: 'staff_parking', startProgress: 0, startLabel: 'Junction 1' };
    if (destSlug === 'd-block') return { mode: 'd_block', startProgress: 0, startLabel: 'Junction 1' };
    if (destSlug === 'bgs-block-2') return { mode: 'bgs2', startProgress: 0, startLabel: 'Junction 1' };
    const eGroup = new Set(['e-block', 'b-block', 'c-block', 'canteen', 'jct-canteen-spur']);
    if (destSlug && eGroup.has(destSlug)) return { mode: 'e_block', startProgress: 0, startLabel: 'Junction 1' };
    return { mode: 'junction1', startProgress: 0.9, startLabel: 'Junction 1' };
  }

  // Two-Wheeler Parking / Path 1 turn
  if (s === 'two-wheeler-parking' || s === 'jct-parking-turn') {
    if (destSlug === 'ait-main-entrance') return { mode: 'reverse', startProgress: 0, startLabel: 'Two-Wheeler Parking' };
    return { mode: 'junction1', startProgress: 0.4, startLabel: 'Path 1 (Two-Wheeler Fork)' };
  }

  // Polytechnic / AIBM / Staff Parking mid-segment starts
  if (s === 'polytechnic-block' && destSlug === 'aibm-block') {
    return { mode: 'aibm', startProgress: 0.62, startLabel: 'Polytechnic Block' };
  }
  if (s === 'staff-four-wheeler-parking' && destSlug === 'polytechnic-block') {
    return { mode: 'polytechnic', startProgress: 0.34, startLabel: 'Staff Parking' };
  }
  if (s === 'staff-four-wheeler-parking' && destSlug === 'aibm-block') {
    return { mode: 'aibm', startProgress: 0.17, startLabel: 'Staff Parking' };
  }

  // D-Block & D-Block South junction
  if (s === 'd-block' || s === 'jct-d-block-south') {
    if (destSlug === 'bgs-block-1') return { mode: 'jct2_bgs1', startProgress: 0, startLabel: 'D-Block / Junction 2' };
    if (destSlug === 'a-block') return { mode: 'jct2_a_block', startProgress: 0, startLabel: 'D-Block / Junction 2' };
    if (destSlug === 'administrative-block' || destSlug === 'jct-admin-plaza') {
      return { mode: 'jct2_admin', startProgress: 0, startLabel: 'Junction 2' };
    }
    if (destSlug === 'bgs-block-2') return { mode: 'bgs2', startProgress: 0.18, startLabel: 'D-Block Walkway' };
    return { mode: 'd_block_jct2', startProgress: 0, startLabel: 'D-Block' };
  }

  // BGS Block II -> jump directly to the BGS-2 cue in e_block
  if (s === 'bgs-block-2') {
    const eGroup = new Set(['e-block', 'b-block', 'c-block', 'canteen', 'jct-canteen-spur']);
    if (destSlug && eGroup.has(destSlug)) {
      return { mode: 'e_block', startProgress: 0.42, startLabel: 'BGS Block II' };
    }
    return { mode: 'bgs2', startProgress: 0.8, startLabel: 'BGS Block II' };
  }

  // Canteen / Junction 2 / E-Block / B-Block / C-Block
  if (s === 'canteen' || s === 'jct-canteen-spur') {
    if (destSlug === 'bgs-block-1') return { mode: 'jct2_bgs1', startProgress: 0.25, startLabel: 'Canteen Junction' };
    if (destSlug === 'a-block') return { mode: 'jct2_a_block', startProgress: 0, startLabel: 'Junction 2' };
    if (destSlug === 'administrative-block' || destSlug === 'jct-admin-plaza') {
      return { mode: 'jct2_admin', startProgress: 0, startLabel: 'Junction 2' };
    }
    if (destSlug === 'e-block' || destSlug === 'b-block' || destSlug === 'c-block') {
      return { mode: 'e_block', startProgress: 0.88, startLabel: 'Canteen Footbridge' };
    }
    return { mode: 'd_block_jct2', startProgress: 0.72, startLabel: 'Junction 2' };
  }

  if (s === 'e-block' || s === 'b-block' || s === 'c-block') {
    if (destSlug === 'bgs-block-1') return { mode: 'jct2_bgs1', startProgress: 0.55, startLabel: 'E-Block' };
    if (destSlug === 'a-block') return { mode: 'jct2_a_block', startProgress: 0, startLabel: 'E-Block / Junction 2' };
    if (destSlug === 'administrative-block' || destSlug === 'jct-admin-plaza') {
      return { mode: 'jct2_admin', startProgress: 0, startLabel: 'Junction 2' };
    }
    return { mode: 'd_block_jct2', startProgress: 0.56, startLabel: 'Beside E-Block' };
  }

  // BGS Block I / Roundabout (RA)
  if (s === 'bgs-block-1' || s === 'jct-roundabout-ra') {
    if (destSlug === 'central-library' || destSlug === 'jct-library-east') {
      return { mode: 'bgs1_library', startProgress: 0, startLabel: 'BGS Block I / RA' };
    }
    if (destSlug === 'amphitheater' || destSlug === 'jct-amphi-entry') {
      return { mode: 'bgs1_amphitheater', startProgress: 0, startLabel: 'Roundabout (RA)' };
    }
    const hostelGroup = new Set(['boys-senior-hostel', 'boys-junior-hostel', 'jct-hostel-fork', 'utility-gate-hostel']);
    if (destSlug && hostelGroup.has(destSlug)) {
      return { mode: 'bgs1_jct3_hostel', startProgress: 0, startLabel: 'BGS Block I / RA' };
    }
    if (destSlug === 'administrative-block' || destSlug === 'jct-admin-plaza') {
      return { mode: 'jct2_admin', startProgress: 0, startLabel: 'BGS Block I / RA' };
    }
    return { mode: 'jct2_bgs1', startProgress: 0.9, startLabel: 'BGS Block I' };
  }

  // Central Library -> jump straight to library checkpoint when heading to Hostels / Junction 3
  if (s === 'central-library' || s === 'jct-library-east') {
    const hostelGroup = new Set(['boys-senior-hostel', 'boys-junior-hostel', 'jct-hostel-fork', 'utility-gate-hostel']);
    if (destSlug && hostelGroup.has(destSlug)) {
      return { mode: 'bgs1_jct3_hostel', startProgress: 0.56, startLabel: 'Central Library' };
    }
    if (destSlug === 'administrative-block' || destSlug === 'jct-admin-plaza') {
      return { mode: 'jct3_admin', startProgress: 0, startLabel: 'Library / Junction 3' };
    }
    return { mode: 'bgs1_library', startProgress: 0.88, startLabel: 'Central Library' };
  }

  // Junction 3 & Boys Hostels
  if (s === 'jct-hostel-fork') {
    if (destSlug === 'administrative-block' || destSlug === 'jct-admin-plaza') {
      return { mode: 'jct3_admin', startProgress: 0, startLabel: 'Junction 3' };
    }
    return { mode: 'bgs1_jct3_hostel', startProgress: 0.72, startLabel: 'Junction 3' };
  }

  if (s === 'boys-senior-hostel' || s === 'boys-junior-hostel' || s === 'utility-gate-hostel') {
    return { mode: 'jct3_admin', startProgress: 0, startLabel: 'Boys Hostels / Junction 3' };
  }

  // Amphitheatre entry
  if (s === 'amphitheater' || s === 'jct-amphi-entry') {
    if (destSlug === 'administrative-block' || destSlug === 'jct-admin-plaza') {
      return { mode: 'jct3_admin', startProgress: 0.68, startLabel: 'Amphitheatre' };
    }
    return { mode: 'bgs1_amphitheater', startProgress: 0.85, startLabel: 'Amphitheatre' };
  }

  return { mode, startProgress: 0, startLabel: null };
}

export function matchRecordedPathwayMode(
  startSlug?: string | null,
  destSlug?: string | null,
): PathwaySegmentMode {
  // Administrative Block & Plaza: Junction 3 path when starting near Boys Hostels, otherwise direct boulevard from Junction 2.
  if (destSlug === 'administrative-block' || destSlug === 'jct-admin-plaza') {
    const hostelStart = new Set([
      'boys-senior-hostel',
      'boys-junior-hostel',
      'jct-hostel-fork',
      'utility-gate-hostel',
    ]);
    return startSlug && hostelStart.has(startSlug) ? 'jct3_admin' : 'jct2_admin';
  }
  // Boys Hostels & Junction 3 share the extended avenue route past Central Library.
  if (
    destSlug === 'boys-senior-hostel' ||
    destSlug === 'boys-junior-hostel' ||
    destSlug === 'jct-hostel-fork' ||
    destSlug === 'utility-gate-hostel'
  ) {
    return 'bgs1_jct3_hostel';
  }
  // S.T.N Amphitheatre has a dedicated roundabout right-path route from BGS Block I / Junction 2.
  if (destSlug === 'amphitheater' || destSlug === 'jct-amphi-entry') {
    return 'bgs1_amphitheater';
  }
  // Central Library has a dedicated route from BGS Block I along the shaded avenue.
  if (destSlug === 'central-library' || destSlug === 'jct-library-east') {
    return 'bgs1_library';
  }
  // BGS Block I has a dedicated front-staircase route from Junction 2.
  if (destSlug === 'bgs-block-1') {
    return 'jct2_bgs1';
  }
  // Routing to A-Block from Junction 2 / E-Block uses the E-Block -> BGS Block -> A-Block video.
  if (destSlug === 'a-block') {
    return 'jct2_a_block';
  }
  // B-Block and C-Block are accessed inside E-Block, so route them directly to E-Block (along with Canteen).
  const eBlockGroup = new Set(['e-block', 'b-block', 'c-block', 'canteen', 'jct-canteen-spur']);
  // Starting from D-Block toward Junction 2 / Canteen / E-Block (B & C inside) / Admin Block uses the alternate road.
  if (
    startSlug === 'd-block' &&
    (!destSlug || eBlockGroup.has(destSlug) || destSlug === 'administrative-block' || destSlug === 'bgs-block-2')
  ) {
    return 'd_block_jct2';
  }
  if (startSlug === 'jct-entrance-fork' && destSlug && eBlockGroup.has(destSlug)) {
    return 'e_block';
  }
  if (destSlug && eBlockGroup.has(destSlug)) {
    return 'entrance_e_block';
  }
  if (startSlug === 'jct-entrance-fork' && destSlug === 'bgs-block-2') {
    return 'bgs2';
  }
  if (destSlug === 'bgs-block-2') {
    return 'entrance_bgs2';
  }
  if (startSlug === 'jct-entrance-fork' && destSlug === 'd-block') {
    return 'd_block';
  }
  if (destSlug === 'd-block') {
    return 'entrance_d_block';
  }
  if (startSlug === 'jct-entrance-fork' && destSlug === 'staff-four-wheeler-parking') {
    return 'staff_parking';
  }
  if (destSlug === 'staff-four-wheeler-parking') {
    return 'entrance_staff_parking';
  }
  if (startSlug === 'jct-entrance-fork' && destSlug === 'aibm-block') {
    return 'aibm';
  }
  if (destSlug === 'aibm-block') {
    return 'entrance_aibm';
  }
  if (startSlug === 'jct-entrance-fork' && destSlug === 'polytechnic-block') {
    return 'polytechnic';
  }
  if (destSlug === 'polytechnic-block') {
    return 'entrance_polytechnic';
  }
  if (startSlug === 'two-wheeler-parking' && destSlug === 'ait-main-entrance') {
    return 'reverse';
  }
  if (startSlug === 'two-wheeler-parking' && !destSlug) {
    return 'reverse';
  }
  return 'forward';
}

export interface RouteVideoClip {
  url: string;
  durationSec: number;
  label: string;
  isColorGradeFallback?: boolean;
}

const ENTRANCE_SECOND_LEG_MAP: Partial<Record<PathwaySegmentMode, PathwaySegmentMode>> = {
  entrance_polytechnic: 'polytechnic',
  entrance_aibm: 'aibm',
  entrance_staff_parking: 'staff_parking',
  entrance_d_block: 'd_block',
  entrance_bgs2: 'bgs2',
  entrance_e_block: 'e_block',
};

/**
 * Resolves any route mode into one or more verified, healthy MP4 clips.
 * Combined routes from Main Entrance seamlessly chain Entrance → Junction 1
 * followed by Junction 1 → destination without needing missing merged files.
 */
export function getRouteVideoPlaylist(
  mode: PathwaySegmentMode,
  kind: 'video' | 'animated',
): RouteVideoClip[] {
  const urlMap =
    kind === 'animated'
      ? ENTRANCE_TO_TWO_WHEELER_SCENE.animatedVideoUrlByMode
      : ENTRANCE_TO_TWO_WHEELER_SCENE.videoUrlByMode;
  const durMap = ENTRANCE_TO_TWO_WHEELER_SCENE.durationSecByMode;

  const secondLeg = ENTRANCE_SECOND_LEG_MAP[mode];
  if (secondLeg) {
    return [
      {
        url: urlMap.junction1,
        durationSec: durMap.junction1,
        label: 'Main Entrance → Junction 1',
      },
      {
        url: urlMap[secondLeg],
        durationSec: durMap[secondLeg],
        label: `Junction 1 → ${secondLeg.replace('_', ' ')}`,
        isColorGradeFallback: kind === 'animated' && secondLeg === 'polytechnic',
      },
    ];
  }

  return [
    {
      url: urlMap[mode],
      durationSec: durMap[mode],
      label: mode,
      isColorGradeFallback: kind === 'animated' && mode === 'polytechnic',
    },
  ];
}

