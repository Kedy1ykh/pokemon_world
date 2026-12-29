import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CONTENT_FORMAT_VERSION,
  SAVE_SCHEMA_VERSION,
} from '@pokeworld/core';
import {
  ACCEPTANCE_LANES,
  ACCEPTANCE_MANIFEST_VERSION,
  computeAcceptancePlanHash,
  deriveScenarioSeed,
  validateAcceptanceManifest,
  type AcceptanceManifest,
} from '@pokeworld/application/acceptance';

const manifestPath = fileURLToPath(
  new URL('../acceptance/manifest.json', import.meta.url),
);
const generatedManifestPath = fileURLToPath(
  new URL('../.generated/content/manifest.json', import.meta.url),
);

function checkedInManifest(): AcceptanceManifest {
  const validation = validateAcceptanceManifest(
    JSON.parse(readFileSync(manifestPath, 'utf8')),
  );
  expect(validation.issues).toEqual([]);
  expect(validation.manifest).not.toBeNull();
  return validation.manifest!;
}

function withManifest(
  manifest: AcceptanceManifest,
  change: Partial<AcceptanceManifest>,
): AcceptanceManifest {
  return { ...manifest, ...change };
}

describe('acceptance manifest', () => {
  it('carries the four lane seeds and the accepted versions', () => {
    const manifest = checkedInManifest();
    expect(manifest.manifestVersion).toBe(ACCEPTANCE_MANIFEST_VERSION);
    expect(manifest.contentFormatVersion).toBe(CONTENT_FORMAT_VERSION);
    expect(manifest.saveSchemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(Object.keys(manifest.seeds).sort()).toEqual(
      [...ACCEPTANCE_LANES].sort(),
    );
    for (const lane of ACCEPTANCE_LANES) {
      expect(Number.isInteger(manifest.seeds[lane])).toBe(true);
      expect(manifest.seeds[lane]).toBeGreaterThanOrEqual(0);
      expect(manifest.seeds[lane]).toBeLessThanOrEqual(0xffff_ffff);
    }
    expect('planHash' in manifest).toBe(true);
    expect('plan' in manifest).toBe(true);
    expect(manifest.plan).not.toBeNull();
    expect(manifest.planHash).not.toBeNull();
    expect(manifest.plan!.contentVersion).toBe(manifest.contentVersion);
    expect(computeAcceptancePlanHash(manifest.plan!)).toBe(manifest.planHash);
    expect(
      manifest.planHash === null ||
        /^sha256-[0-9a-f]{64}$/.test(manifest.planHash),
    ).toBe(true);
  });

  it('pins the content version when generated content is present', () => {
    if (!existsSync(generatedManifestPath)) return;
    const generated = JSON.parse(
      readFileSync(generatedManifestPath, 'utf8'),
    ) as { contentVersion: string };
    expect(checkedInManifest().contentVersion).toBe(generated.contentVersion);
  });

  it('flags a mismatched content, content-format, save-schema, or manifest version', () => {
    const manifest = checkedInManifest();
    const result = validateAcceptanceManifest(manifest, {
      contentVersion: `sha256-${'f'.repeat(64)}`,
      contentFormatVersion: manifest.contentFormatVersion + 1,
      saveSchemaVersion: manifest.saveSchemaVersion + 1,
      manifestVersion: manifest.manifestVersion + 1,
    });
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'ACCEPTANCE-MANIFEST-VERSION',
        'ACCEPTANCE-MANIFEST-VERSION',
        'ACCEPTANCE-MANIFEST-VERSION',
        'ACCEPTANCE-MANIFEST-VERSION',
      ]),
    );
    expect(
      result.issues.filter(
        (issue) => issue.code === 'ACCEPTANCE-MANIFEST-VERSION',
      ),
    ).toHaveLength(4);
  });

  it('requires a recorded plan hash when the plan gate asks for it', () => {
    const manifest = checkedInManifest();
    const result = validateAcceptanceManifest(manifest, {
      requirePlanHash: true,
    });
    if (manifest.planHash === null) {
      expect(result.issues).toContainEqual(
        expect.objectContaining({
          code: 'ACCEPTANCE-MANIFEST-PLAN',
          location: 'acceptance.manifest.planHash',
        }),
      );
    } else {
      expect(result.issues).toEqual([]);
    }
  });

  it('rejects malformed lanes, seeds, versions, plan hashes, and unknown fields', () => {
    const manifest = checkedInManifest();
    const missingLane = withManifest(manifest, {
      seeds: {
        bootstrap: manifest.seeds.bootstrap,
        completion: manifest.seeds.completion,
        uniqueness: manifest.seeds.uniqueness,
      } as unknown as AcceptanceManifest['seeds'],
    });
    expect(
      validateAcceptanceManifest(missingLane).issues.map((issue) => issue.code),
    ).toContain('ACCEPTANCE-MANIFEST-SCHEMA');

    const outOfRange = withManifest(manifest, {
      seeds: { ...manifest.seeds, bootstrap: 0x1_0000_0000 },
    });
    expect(validateAcceptanceManifest(outOfRange).manifest).toBeNull();

    const badPlan = withManifest(manifest, { planHash: 'not-a-hash' });
    expect(validateAcceptanceManifest(badPlan).manifest).toBeNull();

    const badPlanShape = validateAcceptanceManifest({
      ...manifest,
      plan: { schemaVersion: 1 },
    });
    expect(badPlanShape.manifest).toBeNull();
    expect(badPlanShape.issues[0]?.code).toBe('ACCEPTANCE-MANIFEST-SCHEMA');

    const missingPlan = validateAcceptanceManifest(
      Object.fromEntries(
        Object.entries(manifest).filter(([key]) => key !== 'plan'),
      ),
    );
    expect(missingPlan.manifest).toBeNull();
    expect(missingPlan.issues[0]?.code).toBe('ACCEPTANCE-MANIFEST-SCHEMA');

    const badContent = withManifest(manifest, { contentVersion: 'nope' });
    expect(validateAcceptanceManifest(badContent).manifest).toBeNull();

    const badSchema = withManifest(manifest, { saveSchemaVersion: 0 });
    expect(validateAcceptanceManifest(badSchema).manifest).toBeNull();

    const unknownField = validateAcceptanceManifest({
      ...manifest,
      unexpected: true,
    });
    expect(unknownField.manifest).toBeNull();
    expect(unknownField.issues[0]?.code).toBe('ACCEPTANCE-MANIFEST-SCHEMA');

    expect(validateAcceptanceManifest(null).manifest).toBeNull();
  });

  it('rejects a recorded plan that disagrees with its hash or content version', () => {
    const manifest = checkedInManifest();
    const staleHash = validateAcceptanceManifest(
      withManifest(manifest, {
        planHash: `sha256-${'f'.repeat(64)}`,
      }),
    );
    expect(staleHash.manifest).not.toBeNull();
    expect(staleHash.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACCEPTANCE-MANIFEST-PLAN',
        location: 'acceptance.manifest.planHash',
      }),
    );

    const halfRecorded = validateAcceptanceManifest(
      withManifest(manifest, { plan: null }),
    );
    expect(halfRecorded.manifest).not.toBeNull();
    expect(halfRecorded.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['ACCEPTANCE-MANIFEST-PLAN']),
    );

    const drift = {
      ...manifest.plan!,
      contentVersion: `sha256-${'e'.repeat(64)}`,
    };
    const driftedVersion = validateAcceptanceManifest(
      withManifest(manifest, {
        plan: drift,
        planHash: computeAcceptancePlanHash(drift),
      }),
    );
    expect(driftedVersion.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACCEPTANCE-MANIFEST-VERSION',
        location: 'acceptance.manifest.plan.contentVersion',
      }),
    );
  });
});

describe('acceptance plan hash and scenario seeds', () => {
  it('hashes a canonical plan deterministically and changes with the plan', () => {
    const first = computeAcceptancePlanHash({ steps: [{ id: 'a' }] });
    const second = computeAcceptancePlanHash({ steps: [{ id: 'a' }] });
    const changed = computeAcceptancePlanHash({ steps: [{ id: 'b' }] });
    expect(first).toMatch(/^sha256-[0-9a-f]{64}$/);
    expect(second).toBe(first);
    expect(changed).not.toBe(first);
    // Canonical JSON makes key order irrelevant.
    expect(computeAcceptancePlanHash({ a: 1, b: 2 })).toBe(
      computeAcceptancePlanHash({ b: 2, a: 1 }),
    );
  });

  it('derives stable scenario seeds from a lane seed', () => {
    const lane = 1592590337;
    const first = deriveScenarioSeed(lane, 'hearthplain/wild');
    expect(deriveScenarioSeed(lane, 'hearthplain/wild')).toBe(first);
    expect(deriveScenarioSeed(lane, 'diancie')).not.toBe(first);
    expect(deriveScenarioSeed(lane + 1, 'hearthplain/wild')).not.toBe(first);
    expect(Number.isInteger(first)).toBe(true);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThanOrEqual(0xffff_ffff);
    expect(() => deriveScenarioSeed(-1, 'x')).toThrow(RangeError);
    expect(() => deriveScenarioSeed(lane, '')).toThrow(RangeError);
  });
});
