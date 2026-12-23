import { z } from 'zod';
import { chunkIdSchema } from '@pokeworld/core';

export const FIXTURE_FAMILY_ID = 'fixture-records';
export const FIXTURE_FAMILY_SCHEMA_VERSION = 1;

const fixtureIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const canonicalFixtureRecordSchema = z.object({
  id: fixtureIdSchema,
  displayName: z.string().min(1),
  power: z.number().int().nonnegative(),
  tags: z.array(z.string().min(1)).min(1),
  notes: z.string().min(1).optional(),
});

export type CanonicalFixtureRecord = z.infer<typeof canonicalFixtureRecordSchema>;

export const fixtureDesignSchema = z.object({
  role: z.enum(['starter', 'wild', 'excluded']),
});

export const fixtureRecordSchema = canonicalFixtureRecordSchema.extend({
  design: fixtureDesignSchema,
});

export type FixtureRecord = z.infer<typeof fixtureRecordSchema>;

export const fixtureSnapshotSchema = z.object({
  schemaVersion: z.literal(FIXTURE_FAMILY_SCHEMA_VERSION),
  family: z.literal(FIXTURE_FAMILY_ID),
  entries: z
    .array(
      z.object({
        rawId: fixtureIdSchema,
        label: z.string().min(1),
        power: z.number().int().nonnegative(),
        tags: z.array(z.string().min(1)).min(1),
        notes: z.string().min(1).optional(),
      }),
    )
    .min(1),
});

export type FixtureSnapshot = z.infer<typeof fixtureSnapshotSchema>;

export const fixtureLockSchema = z.object({
  family: z.literal(FIXTURE_FAMILY_ID),
  schemaVersion: z.literal(FIXTURE_FAMILY_SCHEMA_VERSION),
  snapshotDate: dateSchema,
  sources: z
    .array(
      z.object({
        name: z.string().min(1),
        revision: z.string().min(1),
        files: z.record(z.string().min(1), z.string().regex(/^sha256-[0-9a-f]{64}$/)),
      }),
    )
    .min(1),
});

export type FixtureLock = z.infer<typeof fixtureLockSchema>;

const overrideSourceSchema = z.object({
  name: z.string().min(1),
  retrievedAt: dateSchema,
});

const overrideBase = {
  entity: fixtureIdSchema,
  field: z.string().min(1),
  source: overrideSourceSchema,
  reason: z.string().min(1),
};

export const fixtureOverrideSchema = z.discriminatedUnion('operation', [
  z.object({
    ...overrideBase,
    operation: z.literal('set'),
    value: z.unknown(),
  }),
  z.object({
    ...overrideBase,
    operation: z.literal('remove'),
  }),
]);

export type FixtureOverride = z.infer<typeof fixtureOverrideSchema>;

export const fixtureOverridesFileSchema = z.object({
  schemaVersion: z.literal(FIXTURE_FAMILY_SCHEMA_VERSION),
  family: z.literal(FIXTURE_FAMILY_ID),
  overrides: z.array(fixtureOverrideSchema),
});

export type FixtureOverridesFile = z.infer<typeof fixtureOverridesFileSchema>;

export const fixtureDesignFileSchema = z.object({
  schemaVersion: z.literal(FIXTURE_FAMILY_SCHEMA_VERSION),
  family: z.literal(FIXTURE_FAMILY_ID),
  records: z.record(fixtureIdSchema, fixtureDesignSchema),
});

export type FixtureDesignFile = z.infer<typeof fixtureDesignFileSchema>;

export const fixtureBundlePlanSchema = z.object({
  schemaVersion: z.literal(FIXTURE_FAMILY_SCHEMA_VERSION),
  bootChunks: z.array(chunkIdSchema).min(1),
  chunks: z
    .array(
      z.object({
        id: chunkIdSchema,
        records: z.array(fixtureIdSchema),
        dependencies: z.array(chunkIdSchema),
      }),
    )
    .min(1),
});

export type FixtureBundlePlan = z.infer<typeof fixtureBundlePlanSchema>;
