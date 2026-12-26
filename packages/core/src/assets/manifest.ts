import { z } from 'zod';

export const ASSETS_FAMILY_ID = 'assets' as const;
export const ASSET_SCHEMA_VERSION = 1 as const;

/**
 * The asset stance (#10) names four provenance tiers. T3 (ripped or unknown
 * provenance) never ships; the pipeline rejects it with `ASSET-TIER-T3`.
 */
export const ASSET_TIERS = ['T0', 'T1', 'T2', 'T3'] as const;
export type AssetTier = (typeof ASSET_TIERS)[number];
export const SHIPPABLE_ASSET_TIERS = ['T0', 'T1', 'T2'] as const;
export type ShippableAssetTier = (typeof SHIPPABLE_ASSET_TIERS)[number];
export const assetTierSchema = z.enum(SHIPPABLE_ASSET_TIERS);

/**
 * Form slots are the three keys every form record carries (`battle:`,
 * `dex:`, `overworld:`) plus the four T1 battle variants, `cry:` and
 * `cry-fallback:`. The other art partitions cover the slice interface,
 * environment, original sprites and the OFL font. Audio partitions mirror the
 * accepted #21 first-build package.
 */
export const BATTLE_VARIANT_ASSET_PARTITIONS = [
  'battle-animated',
  'battle-back',
  'battle-shiny',
  'battle-back-shiny',
] as const;
export const ART_ASSET_PARTITIONS = [
  'battle',
  ...BATTLE_VARIANT_ASSET_PARTITIONS,
  'dex',
  'overworld',
  'ui',
  'env',
  'sprite',
  'font',
] as const;
export const AUDIO_ASSET_PARTITIONS = [
  'music',
  'stinger',
  'sfx',
  'ambience',
  'cry',
  'cry-fallback',
] as const;
export const PLACEHOLDER_ASSET_PARTITION = 'placeholder' as const;
export const ASSET_PARTITIONS = [
  ...ART_ASSET_PARTITIONS,
  ...AUDIO_ASSET_PARTITIONS,
  PLACEHOLDER_ASSET_PARTITION,
] as const;

export type ArtAssetPartition = (typeof ART_ASSET_PARTITIONS)[number];
export type AudioAssetPartition = (typeof AUDIO_ASSET_PARTITIONS)[number];
export type AssetPartition = (typeof ASSET_PARTITIONS)[number];
export type AssetCategory = 'art' | 'audio';

const ASSET_ID_PATTERN = new RegExp(
  `^(${ASSET_PARTITIONS.join('|')}):[a-z][a-z0-9-]*$`,
);

/** Stable logical asset id: a partition prefix plus a kebab-case slot. */
export const assetIdSchema = z.string().regex(ASSET_ID_PATTERN);

/** Asset files are local, relative to the asset files root, never a URL. */
export const assetFilePathSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)*$/);

export const ASSET_AUTHORSHIPS = [
  'human',
  'ai-generated',
  'placeholder',
] as const;
export type AssetAuthorship = (typeof ASSET_AUTHORSHIPS)[number];
export const assetAuthorshipSchema = z.enum(ASSET_AUTHORSHIPS);

/**
 * A content-authored fallback fill colour for an environment art asset. The
 * overworld uses it when drawing placeholder prop blocks, so scenes do not
 * hardcode per-asset ids or colours.
 */
export const assetFallbackColorSchema = z
  .string()
  // Built from a string so the architecture tokenizer never sees a literal
  // "#" inside a regex (it scans "#" as a PrivateIdentifier).
  .regex(new RegExp('^#[0-9a-f]{6}$'), 'expected a lowercase #rrggbb colour');
export type AssetFallbackColor = z.infer<typeof assetFallbackColorSchema>;

export const assetAudioSchema = z
  .strictObject({
    durationSeconds: z.number().positive(),
    loop: z.boolean(),
    loopStartSeconds: z.number().nonnegative(),
    loopEndSeconds: z.number().positive(),
  })
  .superRefine((audio, context) => {
    if (audio.loopStartSeconds >= audio.loopEndSeconds) {
      context.addIssue({
        code: 'custom',
        path: ['loopEndSeconds'],
        message: 'Audio loopEndSeconds must be greater than loopStartSeconds.',
      });
    }
    if (audio.loopEndSeconds > audio.durationSeconds) {
      context.addIssue({
        code: 'custom',
        path: ['loopEndSeconds'],
        message: 'Audio loopEndSeconds must not exceed durationSeconds.',
      });
    }
  });
export type AssetAudio = z.infer<typeof assetAudioSchema>;

/** Fixed frame grid for an animated image sheet (the T2 PMD overworld sheets). */
export const assetSpriteSheetSchema = z.strictObject({
  frameWidth: z.number().int().positive(),
  frameHeight: z.number().int().positive(),
  columns: z.number().int().positive(),
  rows: z.number().int().positive(),
});
export type AssetSpriteSheet = z.infer<typeof assetSpriteSheetSchema>;

/**
 * One slice asset. Every entry records authorship and provenance, its local
 * file, its fallback chain (logical ids tried in order), and its audio shape
 * when it is an audio asset. The provenance `url` is metadata only; runtime
 * playback reads `file` and never fetches.
 */
export const assetEntrySchema = z.strictObject({
  id: assetIdSchema,
  tier: assetTierSchema,
  placeholder: z.boolean(),
  authorship: assetAuthorshipSchema,
  source: z.string().min(1),
  author: z.string().min(1),
  license: z.string().min(1),
  licenseUrl: z.string().min(1).optional(),
  copyright: z.string().min(1).optional(),
  url: z.string().min(1),
  modifications: z.array(z.string()),
  format: z.string().min(1),
  file: assetFilePathSchema,
  fallback: z.array(assetIdSchema),
  fallbackColor: assetFallbackColorSchema.optional(),
  audio: assetAudioSchema.optional(),
  spriteSheet: assetSpriteSheetSchema.optional(),
});
export type AssetEntryRecord = z.infer<typeof assetEntrySchema>;

export function assetPartitionOf(assetId: string): AssetPartition | null {
  const separator = assetId.indexOf(':');
  if (separator <= 0) return null;
  const partition = assetId.slice(0, separator);
  return (ASSET_PARTITIONS as readonly string[]).includes(partition)
    ? (partition as AssetPartition)
    : null;
}

/** `placeholder` partition entries are usable by both art and audio. */
export function assetCategoryForPartition(
  partition: AssetPartition,
): AssetCategory | null {
  if ((ART_ASSET_PARTITIONS as readonly string[]).includes(partition)) return 'art';
  if ((AUDIO_ASSET_PARTITIONS as readonly string[]).includes(partition)) return 'audio';
  return null;
}

export function isAudioAssetPartition(partition: AssetPartition): boolean {
  return (AUDIO_ASSET_PARTITIONS as readonly string[]).includes(partition);
}

export function isPlaceholderAssetId(assetId: string): boolean {
  return assetId.startsWith(`${PLACEHOLDER_ASSET_PARTITION}:`);
}
