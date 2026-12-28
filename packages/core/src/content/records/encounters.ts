import { z } from 'zod';
import { battleBackdropArchetypeSchema } from '../../battle/backdrops';
import { assetIdSchema } from '../../assets/manifest';
import { speciesIdSchema } from './species';

export const ZONE_FAMILY_ID = 'zones' as const;
export const HABITAT_FAMILY_ID = 'habitats' as const;
export const WILD_ENTRY_FAMILY_ID = 'wild-entries' as const;
export const ZONE_APPEARANCE_FAMILY_ID = 'zone-appearances' as const;
export const GLASSHOUSE_EXHIBIT_FAMILY_ID = 'glasshouse-exhibits' as const;

export const TIME_PHASES = ['dawn', 'day', 'dusk', 'night'] as const;
export type TimePhase = (typeof TIME_PHASES)[number];
export const timePhaseSchema = z.enum(TIME_PHASES);

export const RARITY_TIERS = ['common', 'uncommon', 'rare', 'very_rare'] as const;
export type RarityTier = (typeof RARITY_TIERS)[number];
export const rarityTierSchema = z.enum(RARITY_TIERS);

export const ZONE_APPEARANCE_PLACEMENTS = ['primary', 'secondary'] as const;
export type ZoneAppearancePlacement = (typeof ZONE_APPEARANCE_PLACEMENTS)[number];
export const zoneAppearancePlacementSchema = z.enum(ZONE_APPEARANCE_PLACEMENTS);

export const RESPAWN_RULE_IDS = ['sub-area-leave-or-rest'] as const;
export type RespawnRule = (typeof RESPAWN_RULE_IDS)[number];
export const respawnRuleSchema = z.enum(RESPAWN_RULE_IDS);

export const GLASSHOUSE_BIOMES = ['savanna', 'coastal', 'canyon', 'polar'] as const;
export type GlasshouseBiome = (typeof GLASSHOUSE_BIOMES)[number];
export const glasshouseBiomeSchema = z.enum(GLASSHOUSE_BIOMES);

export const zoneIdSchema = speciesIdSchema;
export const wildEntryIdSchema = z
  .string()
  .regex(/^(sp-\d{4}|(?:rf|pf)-\d{4}-[a-z0-9-]+)$/);
export const habitatIdSchema = z.string().regex(/^[a-z][a-z0-9_]*$/);
export const weatherStateIdSchema = z.string().regex(/^[a-z][a-z0-9_]*$/);
export const glasshouseExhibitIdSchema = speciesIdSchema;

export const zoneLevelBandSchema = z
  .strictObject({
    min: z.number().int().min(1).max(100),
    max: z.number().int().min(1).max(100),
  })
  .refine((band) => band.min <= band.max, {
    message: 'A zone level band minimum cannot exceed its maximum.',
  });
export type ZoneLevelBand = z.infer<typeof zoneLevelBandSchema>;

export const zoneWeatherCycleSchema = z.strictObject({
  dawn: weatherStateIdSchema,
  day: weatherStateIdSchema,
  dusk: weatherStateIdSchema,
  night: weatherStateIdSchema,
});
export type ZoneWeatherCycle = z.infer<typeof zoneWeatherCycleSchema>;

const uniqueHabitatIdListSchema = z
  .array(habitatIdSchema)
  .refine((ids) => new Set(ids).size === ids.length, {
    message: 'Zone habitat ids must be unique.',
  });

export const zoneRecordSchema = z.strictObject({
  id: zoneIdSchema,
  name: z.string().min(1),
  levelBand: zoneLevelBandSchema,
  weatherCycle: zoneWeatherCycleSchema,
  habitats: uniqueHabitatIdListSchema.min(1),
  signatureHabitats: uniqueHabitatIdListSchema,
  firstHourBelt: z.boolean(),
  /**
   * The zone's field music cue. It is authored content (an audio asset id),
   * not a slice literal in rules or scenes.
   */
  fieldMusicId: assetIdSchema.optional(),
  /**
   * The #29 battle-stage archetype this zone's trainer and unique battles
   * use. Wild battles follow the spawn's authored habitat instead.
   */
  battleBackdrop: battleBackdropArchetypeSchema.optional(),
});
export type ZoneRecord = z.infer<typeof zoneRecordSchema>;

export const habitatRecordSchema = z.strictObject({
  id: habitatIdSchema,
  natural: z.boolean(),
  /** The #29 stage used by wild battles in this authored habitat. */
  battleBackdrop: battleBackdropArchetypeSchema.optional(),
});
export type HabitatRecord = z.infer<typeof habitatRecordSchema>;

export const WILD_ENTRY_KINDS = ['species', 'regional-form', 'persistent-form'] as const;
export type WildEntryKind = (typeof WILD_ENTRY_KINDS)[number];
export const wildEntryKindSchema = z.enum(WILD_ENTRY_KINDS);

/**
 * A wild entry identifies the species or admitted form that spawns. Species
 * roots use the default form key; regional and persistent wild forms point at
 * their admitted form key. The entry id is the research `sp-`/`rf-`/`pf-` id.
 */
export const wildEntryRecordSchema = z.strictObject({
  id: wildEntryIdSchema,
  kind: wildEntryKindSchema,
  speciesId: speciesIdSchema,
  formKey: speciesIdSchema,
});
export type WildEntryRecord = z.infer<typeof wildEntryRecordSchema>;

export const activeSpawnRangeSchema = z
  .strictObject({
    min: z.number().int().positive(),
    max: z.number().int().positive(),
  })
  .refine((range) => range.min <= range.max, {
    message: 'An active spawn range minimum cannot exceed its maximum.',
  });
export type ActiveSpawnRange = z.infer<typeof activeSpawnRangeSchema>;

/**
 * One zone placement of a wild entry. Tier weight is the zone rarity share
 * (50/30/15/5 for common/uncommon/rare/very_rare); spawn weight is the share
 * each appearance receives within its tier. Gates use the four in-game time
 * phases and the zone's authored weather states; respawns refresh after the
 * player leaves the sub-area or rests.
 */
export const zoneAppearanceRecordSchema = z.strictObject({
  id: zoneIdSchema,
  entryId: wildEntryIdSchema,
  zoneId: zoneIdSchema,
  habitatId: habitatIdSchema,
  rarity: rarityTierSchema,
  level: z.number().int().min(1).max(100),
  tierWeight: z.number().positive(),
  spawnWeight: z.number().positive(),
  activeSpawnRange: activeSpawnRangeSchema,
  timeGate: timePhaseSchema.optional(),
  weatherGate: weatherStateIdSchema.optional(),
  placement: zoneAppearancePlacementSchema,
  respawnRule: respawnRuleSchema,
  spawnAnchorId: zoneIdSchema.nullable().optional(),
  abilityGuarantee: speciesIdSchema.optional(),
});
export type ZoneAppearanceRecord = z.infer<typeof zoneAppearanceRecordSchema>;

export const glasshouseExhibitRecordSchema = z.strictObject({
  id: glasshouseExhibitIdSchema,
  speciesId: speciesIdSchema,
  biome: glasshouseBiomeSchema,
  level: z.number().int().min(1).max(100),
});
export type GlasshouseExhibitRecord = z.infer<typeof glasshouseExhibitRecordSchema>;
