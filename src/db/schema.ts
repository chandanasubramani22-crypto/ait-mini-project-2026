import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Campus Visitor'),
  role: text('role').notNull().default('student'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const campusLocations = pgTable('campus_locations', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  altName: text('alt_name').notNull().default(''),
  category: text('category').notNull(), // 'Academic' | 'Administrative' | 'Library' | 'Hostel' | 'Dining' | 'Parking' | 'Sports & Grounds' | 'Junction' | 'Entrance'
  nodeType: text('node_type').notNull(), // 'building' | 'entrance' | 'junction' | 'pathway' | 'facility' | 'parking' | 'zone'
  x: doublePrecision('x').notNull(), // Normalized 0..1000 campus coordinate X
  y: doublePrecision('y').notNull(), // Normalized 0..700 campus coordinate Y
  latitude: doublePrecision('latitude'), // Optional verified GPS latitude
  longitude: doublePrecision('longitude'), // Optional verified GPS longitude
  width: doublePrecision('width').notNull().default(46),
  height: doublePrecision('height').notNull().default(30),
  buildingCode: text('building_code').notNull().default(''),
  description: text('description').notNull().default(''),
  departments: jsonb('departments').$type<string[]>().notNull().default([]),
  facilities: jsonb('facilities').$type<string[]>().notNull().default([]),
  searchableRooms: jsonb('searchable_rooms').$type<string[]>().notNull().default([]),
  accessible: boolean('accessible').notNull().default(true),
  walkable: boolean('walkable').notNull().default(true),
  sourceUrl: text('source_url').notNull().default('https://aitckm.edu.in/'),
  verified: boolean('verified').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const pathways = pgTable('pathways', {
  id: serial('id').primaryKey(),
  fromLocationId: integer('from_location_id')
    .references(() => campusLocations.id, { onDelete: 'cascade' })
    .notNull(),
  toLocationId: integer('to_location_id')
    .references(() => campusLocations.id, { onDelete: 'cascade' })
    .notNull(),
  distanceMeters: doublePrecision('distance_meters').notNull(),
  distanceStatus: text('distance_status').notNull().default('estimated'), // 'measured' | 'estimated'
  pathType: text('path_type').notNull().default('pedestrian_walkway'), // 'pedestrian_walkway' | 'paved_road' | 'campus_corridor' | 'steps_accessible'
  accessible: boolean('accessible').notNull().default(true),
  restricted: boolean('restricted').notNull().default(false),
  verified: boolean('verified').notNull().default(true),
  bidirectional: boolean('bidirectional').notNull().default(true),
  directionNote: text('direction_note').notNull().default(''),
  notes: text('notes').notNull().default(''),
});

export const landmarkImages = pgTable('landmark_images', {
  id: serial('id').primaryKey(),
  locationId: integer('location_id')
    .references(() => campusLocations.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  folderCategory: text('folder_category').notNull().default('Other verified facilities'),
  imageDataUrl: text('image_data_url').notNull(),
  descriptor: jsonb('descriptor').$type<number[]>().notNull().default([]),
  sourceType: text('source_type').notNull().default('admin_upload'), // 'official_ait' | 'admin_upload' | 'video_keyframe'
  sourceUrl: text('source_url').notNull().default(''),
  verificationStatus: text('verification_status').notNull().default('UNVERIFIED'), // 'VERIFIED' | 'UNVERIFIED' | 'REJECTED'
  isExteriorLandmark: boolean('is_exterior_landmark').notNull().default(true),
  viewAngle: text('view_angle').notNull().default('front'), // 'front' | 'left' | 'right' | 'rear' | 'signboard' | 'corridor' | 'junction' | 'entrance'
  headingDeg: doublePrecision('heading_deg'), // Optional compass heading (0..359)
  indoorZone: boolean('indoor_zone').notNull().default(false),
  videoTimestampSec: doublePrecision('video_timestamp_sec'),
  frameNumber: integer('frame_number'),
  confidenceThreshold: doublePrecision('confidence_threshold').notNull().default(0.62),
  verified: boolean('verified').notNull().default(false),
  uploadedByUid: text('uploaded_by_uid').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const videoProcessingJobs = pgTable('video_processing_jobs', {
  id: serial('id').primaryKey(),
  filename: text('filename').notNull(),
  durationSec: doublePrecision('duration_sec').notNull().default(0),
  totalExtractedFrames: integer('total_extracted_frames').notNull().default(0),
  selectedKeyframes: integer('selected_keyframes').notNull().default(0),
  detectedTurns: integer('detected_turns').notNull().default(0),
  reportJson: jsonb('report_json').$type<Record<string, unknown>>().notNull().default({}),
  status: text('status').notNull().default('pending_review'),
  uploadedByUid: text('uploaded_by_uid').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const visualRouteSequences = pgTable('visual_route_sequences', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  startLocationId: integer('start_location_id')
    .references(() => campusLocations.id, { onDelete: 'cascade' })
    .notNull(),
  endLocationId: integer('end_location_id')
    .references(() => campusLocations.id, { onDelete: 'cascade' })
    .notNull(),
  orderedStepsJson: jsonb('ordered_steps_json').$type<Array<{
    order: number;
    locationId: number | null;
    label: string;
    timestampSec: number;
    landmarkImageId?: number;
    verified: boolean;
  }>>().notNull().default([]),
  verified: boolean('verified').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const navigationHistory = pgTable('navigation_history', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  startLocationId: integer('start_location_id').references(() => campusLocations.id, { onDelete: 'set null' }),
  endLocationId: integer('end_location_id').references(() => campusLocations.id, { onDelete: 'set null' }),
  startName: text('start_name').notNull(),
  endName: text('end_name').notNull(),
  distanceMeters: doublePrecision('distance_meters').notNull().default(0),
  durationSec: integer('duration_sec').notNull().default(0),
  status: text('status').notNull().default('in_progress'), // 'in_progress' | 'completed' | 'rerouted' | 'cancelled'
  rerouteCount: integer('reroute_count').notNull().default(0),
  verifiedArrival: boolean('verified_arrival').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const navigationEvents = pgTable('navigation_events', {
  id: serial('id').primaryKey(),
  historyId: integer('history_id')
    .references(() => navigationHistory.id, { onDelete: 'cascade' })
    .notNull(),
  eventType: text('event_type').notNull(), // 'start' | 'landmark_verified' | 'wrong_path' | 'reroute' | 'arrival_verified'
  detectedLocationName: text('detected_location_name').notNull().default(''),
  confidence: doublePrecision('confidence').notNull().default(0),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const campusLocationsRelations = relations(campusLocations, ({ many }) => ({
  outgoingPathways: many(pathways, { relationName: 'fromLocation' }),
  incomingPathways: many(pathways, { relationName: 'toLocation' }),
  landmarks: many(landmarkImages),
}));

export const pathwaysRelations = relations(pathways, ({ one }) => ({
  fromLocation: one(campusLocations, {
    fields: [pathways.fromLocationId],
    references: [campusLocations.id],
    relationName: 'fromLocation',
  }),
  toLocation: one(campusLocations, {
    fields: [pathways.toLocationId],
    references: [campusLocations.id],
    relationName: 'toLocation',
  }),
}));

export const landmarkImagesRelations = relations(landmarkImages, ({ one }) => ({
  location: one(campusLocations, {
    fields: [landmarkImages.locationId],
    references: [campusLocations.id],
  }),
}));

export const navigationHistoryRelations = relations(navigationHistory, ({ one, many }) => ({
  user: one(users, {
    fields: [navigationHistory.userId],
    references: [users.id],
  }),
  events: many(navigationEvents),
}));

export const navigationEventsRelations = relations(navigationEvents, ({ one }) => ({
  history: one(navigationHistory, {
    fields: [navigationEvents.historyId],
    references: [navigationHistory.id],
  }),
}));
