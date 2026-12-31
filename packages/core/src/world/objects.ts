import { z } from 'zod';
import { assetIdSchema } from '../assets/manifest';
import {
  flagIdSchema,
  interactionIdSchema,
  subAreaIdSchema,
  zoneIdSchema,
} from '../content/records/quests';

const kebabId = z.string().regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case id');

/** Four-direction tile movement. The same union is the player's facing. */
export const MAP_DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
export type MapDirection = (typeof MAP_DIRECTIONS)[number];
export const mapDirectionSchema = z.enum(MAP_DIRECTIONS);

/** Where an interaction happens when it is not triggered by stepping on it. */
export const MAP_TRANSITION_TRIGGERS = ['enter', 'interact'] as const;
export type MapTransitionTrigger = (typeof MAP_TRANSITION_TRIGGERS)[number];

/** Presentation family of a map: the zone ambience the scene plays. */
export const MAP_ENVIRONMENTS = ['town', 'field', 'interior'] as const;
export type MapEnvironment = (typeof MAP_ENVIRONMENTS)[number];

/**
 * Player-start, a transition entry anchor, a wild spawn node, or a unique
 * confrontation node (the unique's species is its `referenceId`).
 */
export const MAP_SPAWN_ROLES = [
  'player-start',
  'entry',
  'wild',
  'unique',
] as const;
export type MapSpawnRole = (typeof MAP_SPAWN_ROLES)[number];

const objectBase = {
  /** Stable authored id; also the target id quest interactions reference. */
  id: kebabId,
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
};

export const propObjectSchema = z.strictObject({
  ...objectBase,
  kind: z.literal('prop'),
  assetId: assetIdSchema,
  /** True when the prop footprint blocks movement. */
  blocks: z.boolean(),
  /** Frame name in the prop's T0 environment sheet; absent keeps the colour block. */
  artFrame: z.string().min(1).optional(),
  label: z.string().min(1).optional(),
  interactionId: interactionIdSchema.optional(),
  /**
   * Authored world change (#82): draw this prop only while the flag is set.
   * Hidden props stay in the map record because movement/interaction rules
   * read the same authored map; gated props are decorative (blocks false).
   */
  visibleWhenFlag: flagIdSchema.optional(),
  /** Draw this prop until the flag is set (a picked-up object). */
  hiddenWhenFlag: flagIdSchema.optional(),
});
export type MapPropObject = z.infer<typeof propObjectSchema>;

export const npcObjectSchema = z.strictObject({
  ...objectBase,
  kind: z.literal('npc'),
  name: z.string().min(1),
  label: z.string().min(1),
  facing: mapDirectionSchema,
  assetId: assetIdSchema,
  interactionId: interactionIdSchema.optional(),
  /** Draw this NPC only while the flag is set. */
  visibleWhenFlag: flagIdSchema.optional(),
  /** Draw this NPC until the flag is set. */
  hiddenWhenFlag: flagIdSchema.optional(),
});
export type MapNpcObject = z.infer<typeof npcObjectSchema>;

/**
 * A named world site (Hearthmark, healing service, shop, gym, archive lab,
 * waypoint, POI, lair entrance, ...). `siteKind` is an open kebab id so later
 * tickets add site kinds as content without widening this union.
 */
export const siteObjectSchema = z.strictObject({
  ...objectBase,
  kind: z.literal('site'),
  siteKind: kebabId,
  label: z.string().min(1),
  interactionId: interactionIdSchema.optional(),
});
export type MapSiteObject = z.infer<typeof siteObjectSchema>;

const transitionTargetSchema = z.strictObject({
  zoneId: zoneIdSchema,
  subAreaId: subAreaIdSchema,
  anchorId: kebabId,
});
export type MapTransitionTarget = z.infer<typeof transitionTargetSchema>;

export const transitionObjectSchema = z.strictObject({
  ...objectBase,
  kind: z.literal('transition'),
  trigger: z.enum(MAP_TRANSITION_TRIGGERS),
  target: transitionTargetSchema,
  label: z.string().min(1).optional(),
  /** Draw/trigger only while the flag is set (e.g. an opened lair gate). */
  visibleWhenFlag: flagIdSchema.optional(),
  /** Draw/trigger until the flag is set. */
  hiddenWhenFlag: flagIdSchema.optional(),
});
export type MapTransitionObject = z.infer<typeof transitionObjectSchema>;

export const lightObjectSchema = z.strictObject({
  kind: z.literal('light'),
  id: kebabId,
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  radius: z.number().positive(),
  /** `#rrggbb`; the scene multiplies it into an additive light pool. */
  // Built from a string because the architecture scanner tokenizes source
  // without regex rescanning and a literal `#` there loops it.
  color: z.string().regex(new RegExp('^#[0-9a-f]{6}$'), 'expected a #rrggbb colour'),
  intensity: z.number().min(0).max(1),
});
export type MapLightObject = z.infer<typeof lightObjectSchema>;

/**
 * The runtime map object union. Later tickets add kinds by appending a member
 * here and a compiler branch in `content-pipeline/src/production/maps.ts`;
 * the application, input and scene seams consume the union generically.
 */
export const runtimeMapObjectSchema = z.discriminatedUnion('kind', [
  propObjectSchema,
  npcObjectSchema,
  siteObjectSchema,
  transitionObjectSchema,
  lightObjectSchema,
]);
export type RuntimeMapObject = z.infer<typeof runtimeMapObjectSchema>;
export type RuntimeMapTransition = MapTransitionObject;

const spawnSchema = z.strictObject({
  id: kebabId,
  role: z.enum(MAP_SPAWN_ROLES),
  /** Authored anchor a save location or transition points at. */
  anchorId: kebabId,
  tileX: z.number().int().nonnegative(),
  tileY: z.number().int().nonnegative(),
  facing: mapDirectionSchema,
  /** Later wild spawns point at their appearance/entry id here. */
  referenceId: kebabId.optional(),
});
export type RuntimeMapSpawn = z.infer<typeof spawnSchema>;

export const runtimeMapSpawnSchema = spawnSchema;

/** Source-authored spawn before the compiler computes its tile position. */
export const mapSourceSpawnProperties = {
  role: z.enum(MAP_SPAWN_ROLES),
  anchorId: kebabId,
  facing: mapDirectionSchema.optional(),
  referenceId: kebabId.optional(),
} as const;
