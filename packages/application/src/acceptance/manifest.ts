import {
  acquisitionPlanSchema,
  canonicalJson,
  computeAcquisitionPlanHash,
  sha256Hex,
  sortIssues,
  validationIssue,
  type AcquisitionPlan,
  type ValidationIssue,
} from '@pokeworld/core';
import { isUint32Seed } from './seeds';

/**
 * The checked-in acceptance manifest is one document shared by the headless
 * and browser acceptance lanes. It names the lane seeds and the exact content,
 * save-schema, and manifest versions the run accepts. The plan hash is filled
 * by the acquisition planner (M2-24); until then it is explicitly absent.
 */
export const ACCEPTANCE_MANIFEST_VERSION = 1 as const;
export const ACCEPTANCE_FORMAT_VERSION = 1 as const;
const SHA256_PATTERN = /^sha256-[0-9a-f]{64}$/;
export const ACCEPTANCE_PLAN_HASH_PATTERN = SHA256_PATTERN;

/** The four acceptance lanes, each with one pinned uint32 seed. */
export const ACCEPTANCE_LANES = [
  'bootstrap',
  'completion',
  'uniqueness',
  'save-integrity',
] as const;
export type AcceptanceLane = (typeof ACCEPTANCE_LANES)[number];

export interface AcceptanceSeeds {
  readonly bootstrap: number;
  readonly completion: number;
  readonly uniqueness: number;
  readonly 'save-integrity': number;
}

export interface AcceptanceManifest {
  readonly manifestVersion: typeof ACCEPTANCE_MANIFEST_VERSION;
  readonly contentVersion: string;
  readonly contentFormatVersion: number;
  readonly saveSchemaVersion: number;
  readonly seeds: AcceptanceSeeds;
  /**
   * The canonical acquisition-plan hash. M2-24 records it together with the
   * plan; an explicit null means no plan has been recorded yet.
   */
  readonly planHash: string | null;
  /**
   * The canonical slice acquisition plan shared by the headless and browser
   * pilots. It is content-derived and deterministic for its content version.
   */
  readonly plan: AcquisitionPlan | null;
}

export interface AcceptanceManifestExpectations {
  readonly contentVersion?: string;
  readonly contentFormatVersion?: number;
  readonly saveSchemaVersion?: number;
  readonly manifestVersion?: number;
  /** The M2-24 gate and the pilots require a recorded plan hash. */
  readonly requirePlanHash?: boolean;
}

export interface AcceptanceManifestValidation {
  readonly manifest: AcceptanceManifest | null;
  readonly issues: readonly ValidationIssue[];
}

const MANIFEST_KEYS = new Set([
  'manifestVersion',
  'contentVersion',
  'contentFormatVersion',
  'saveSchemaVersion',
  'seeds',
  'planHash',
  'plan',
]);
const SEED_KEYS = new Set<string>(ACCEPTANCE_LANES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function schemaIssue(
  location: string,
  message: string,
  expected?: string,
  actual?: unknown,
): ValidationIssue {
  return validationIssue(
    'ACCEPTANCE-MANIFEST-SCHEMA',
    location,
    message,
    expected,
    actual,
  );
}

function validateManifestShape(input: unknown): {
  manifest: AcceptanceManifest | null;
  issues: ValidationIssue[];
} {
  if (!isRecord(input)) {
    return {
      manifest: null,
      issues: [
        schemaIssue(
          'acceptance.manifest',
          'The acceptance manifest must be an object.',
          'an object',
          input,
        ),
      ],
    };
  }
  const issues: ValidationIssue[] = [];
  for (const key of Object.keys(input)) {
    if (!MANIFEST_KEYS.has(key)) {
      issues.push(
        schemaIssue(
          `acceptance.manifest.${key}`,
          `Unknown acceptance manifest field "${key}".`,
        ),
      );
    }
  }
  for (const key of MANIFEST_KEYS) {
    if (!(key in input)) {
      issues.push(
        schemaIssue(
          `acceptance.manifest.${key}`,
          `The acceptance manifest is missing "${key}".`,
        ),
      );
    }
  }
  if (input.manifestVersion !== ACCEPTANCE_MANIFEST_VERSION) {
    issues.push(
      schemaIssue(
        'acceptance.manifest.manifestVersion',
        'The manifest version is not the accepted acceptance-manifest version.',
        String(ACCEPTANCE_MANIFEST_VERSION),
        input.manifestVersion,
      ),
    );
  }
  if (
    typeof input.contentVersion !== 'string' ||
    !SHA256_PATTERN.test(input.contentVersion)
  ) {
    issues.push(
      schemaIssue(
        'acceptance.manifest.contentVersion',
        'The contentVersion must be a sha256 content version.',
        'sha256-<64 hex characters>',
        input.contentVersion,
      ),
    );
  }
  if (!isPositiveInteger(input.contentFormatVersion)) {
    issues.push(
      schemaIssue(
        'acceptance.manifest.contentFormatVersion',
        'The contentFormatVersion must be a positive integer.',
        'a positive integer',
        input.contentFormatVersion,
      ),
    );
  }
  if (!isPositiveInteger(input.saveSchemaVersion)) {
    issues.push(
      schemaIssue(
        'acceptance.manifest.saveSchemaVersion',
        'The saveSchemaVersion must be a positive integer.',
        'a positive integer',
        input.saveSchemaVersion,
      ),
    );
  }
  if (!isRecord(input.seeds)) {
    issues.push(
      schemaIssue(
        'acceptance.manifest.seeds',
        'The seeds must be an object with one seed per lane.',
        ACCEPTANCE_LANES.join(', '),
        input.seeds,
      ),
    );
  } else {
    for (const key of Object.keys(input.seeds)) {
      if (!SEED_KEYS.has(key)) {
        issues.push(
          schemaIssue(
            `acceptance.manifest.seeds.${key}`,
            `Unknown acceptance lane seed "${key}".`,
          ),
        );
      }
    }
    for (const lane of ACCEPTANCE_LANES) {
      if (!(lane in input.seeds)) {
        issues.push(
          schemaIssue(
            `acceptance.manifest.seeds.${lane}`,
            `The acceptance manifest is missing the "${lane}" lane seed.`,
          ),
        );
      } else if (!isUint32Seed(input.seeds[lane])) {
        issues.push(
          schemaIssue(
            `acceptance.manifest.seeds.${lane}`,
            'A lane seed must be an unsigned 32-bit integer.',
            'an integer from 0 to 4294967295',
            input.seeds[lane],
          ),
        );
      }
    }
  }
  if (!('planHash' in input)) {
    issues.push(
      schemaIssue(
        'acceptance.manifest.planHash',
        'The acceptance manifest is missing "planHash".',
      ),
    );
  } else if (
    input.planHash !== null &&
    (typeof input.planHash !== 'string' ||
      !ACCEPTANCE_PLAN_HASH_PATTERN.test(input.planHash))
  ) {
    issues.push(
      schemaIssue(
        'acceptance.manifest.planHash',
        'planHash must be null or a sha256 plan hash.',
        'null or sha256-<64 hex characters>',
        input.planHash,
      ),
    );
  }
  if (!('plan' in input)) {
    issues.push(
      schemaIssue(
        'acceptance.manifest.plan',
        'The acceptance manifest is missing "plan".',
      ),
    );
  } else if (input.plan !== null) {
    const parsed = acquisitionPlanSchema.safeParse(input.plan);
    if (!parsed.success) {
      issues.push(
        schemaIssue(
          'acceptance.manifest.plan',
          'The recorded acquisition plan is not schema-valid.',
          'an acquisition plan or null',
          parsed.error.issues.map((issue) => issue.message),
        ),
      );
    }
  }
  if (issues.length > 0) {
    return { manifest: null, issues };
  }
  return {
    manifest: input as unknown as AcceptanceManifest,
    issues: [],
  };
}

/**
 * Parse and version-check the acceptance manifest. The manifest is not game
 * content: the checks here are the acceptance program's own contract.
 */
export function validateAcceptanceManifest(
  input: unknown,
  expectations: AcceptanceManifestExpectations = {},
): AcceptanceManifestValidation {
  const shape = validateManifestShape(input);
  if (shape.manifest === null) {
    return { manifest: null, issues: sortIssues(shape.issues) };
  }
  const manifest = shape.manifest;
  const issues: ValidationIssue[] = [];
  if (
    expectations.contentVersion !== undefined &&
    manifest.contentVersion !== expectations.contentVersion
  ) {
    issues.push(
      validationIssue(
        'ACCEPTANCE-MANIFEST-VERSION',
        'acceptance.manifest.contentVersion',
        'The acceptance manifest does not name the current content version.',
        expectations.contentVersion,
        manifest.contentVersion,
      ),
    );
  }
  if (
    expectations.contentFormatVersion !== undefined &&
    manifest.contentFormatVersion !== expectations.contentFormatVersion
  ) {
    issues.push(
      validationIssue(
        'ACCEPTANCE-MANIFEST-VERSION',
        'acceptance.manifest.contentFormatVersion',
        'The acceptance manifest does not name the current content format version.',
        expectations.contentFormatVersion,
        manifest.contentFormatVersion,
      ),
    );
  }
  if (
    expectations.saveSchemaVersion !== undefined &&
    manifest.saveSchemaVersion !== expectations.saveSchemaVersion
  ) {
    issues.push(
      validationIssue(
        'ACCEPTANCE-MANIFEST-VERSION',
        'acceptance.manifest.saveSchemaVersion',
        'The acceptance manifest does not name the current save schema version.',
        expectations.saveSchemaVersion,
        manifest.saveSchemaVersion,
      ),
    );
  }
  if (
    expectations.manifestVersion !== undefined &&
    manifest.manifestVersion !== expectations.manifestVersion
  ) {
    issues.push(
      validationIssue(
        'ACCEPTANCE-MANIFEST-VERSION',
        'acceptance.manifest.manifestVersion',
        'The acceptance manifest itself is not the accepted version.',
        expectations.manifestVersion,
        manifest.manifestVersion,
      ),
    );
  }
  if ((manifest.plan === null) !== (manifest.planHash === null)) {
    issues.push(
      validationIssue(
        'ACCEPTANCE-MANIFEST-PLAN',
        'acceptance.manifest.plan',
        'The recorded acquisition plan and its hash must both be present or both be absent.',
        'plan and planHash recorded together',
        { plan: manifest.plan !== null, planHash: manifest.planHash !== null },
      ),
    );
  }
  if (
    manifest.plan !== null &&
    manifest.planHash !== null &&
    computeAcceptancePlanHash(manifest.plan) !== manifest.planHash
  ) {
    issues.push(
      validationIssue(
        'ACCEPTANCE-MANIFEST-PLAN',
        'acceptance.manifest.planHash',
        'The recorded plan hash does not match the recorded acquisition plan.',
        computeAcceptancePlanHash(manifest.plan),
        manifest.planHash,
      ),
    );
  }
  if (
    manifest.plan !== null &&
    manifest.plan.contentVersion !== manifest.contentVersion
  ) {
    issues.push(
      validationIssue(
        'ACCEPTANCE-MANIFEST-VERSION',
        'acceptance.manifest.plan.contentVersion',
        'The recorded acquisition plan names a different content version.',
        manifest.contentVersion,
        manifest.plan.contentVersion,
      ),
    );
  }
  if (
    expectations.requirePlanHash === true &&
    (manifest.planHash === null || manifest.plan === null)
  ) {
    issues.push(
      validationIssue(
        'ACCEPTANCE-MANIFEST-PLAN',
        'acceptance.manifest.planHash',
        'No acquisition plan and hash are recorded in the acceptance manifest.',
        'a recorded plan and sha256 plan hash',
        { plan: manifest.plan !== null, planHash: manifest.planHash },
      ),
    );
  }
  return { manifest, issues: sortIssues(issues) };
}

/** Deterministic canonical hash of an acquisition plan. */
export function computeAcceptancePlanHash(plan: unknown): string {
  return computeAcquisitionPlanHash(plan);
}

/**
 * Derive one scenario seed from its lane seed without touching the save. The
 * derivation is stable across hosts: SHA-256 over the canonical pair, read as
 * the leading unsigned 32-bit integer.
 */
export function deriveScenarioSeed(
  laneSeed: number,
  scenarioId: string,
): number {
  if (!isUint32Seed(laneSeed)) {
    throw new RangeError('A lane seed is an unsigned 32-bit integer.');
  }
  if (scenarioId.length === 0) {
    throw new RangeError('A scenario id must not be empty.');
  }
  const digest = sha256Hex(canonicalJson([laneSeed, scenarioId]));
  return Number.parseInt(digest.slice(0, 8), 16) >>> 0;
}
