import {
  SPECIES_FAMILY_ID,
  STARTER_POOL_COUNT,
  validationIssue,
  type SpeciesRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import type { FamilyRecords } from './familyRecords';
import { compareRecordIds } from './json';
import type {
  EvolutionsDesignFile,
  FormsDesignFile,
  M1GateConfigFile,
  M2GateConfigFile,
  StartersDesignFile,
} from './schemas';

/**
 * Derives the species-level starter eligibility rules from the merged roster,
 * design evolution outcomes, and design form rules: a Basic (no pre-evolution)
 * species that is not Legendary, Mythical, Baby, or an Ultra Beast, whose
 * default form has an evolution outcome, and whose evolution is not a
 * regional-form-only route. Eligibility is entirely derived from design facts;
 * no species id is special-cased in code.
 */
function deriveEligibleStarterIds(
  families: ReadonlyMap<string, FamilyRecords>,
  designForms: FormsDesignFile,
  designEvolutions: EvolutionsDesignFile,
): Set<string> {
  const speciesRecords = families.get(SPECIES_FAMILY_ID)?.records ?? {};
  const formSpecies = new Map(
    designForms.records.map((rule) => [rule.id, rule.speciesId] as const),
  );
  const evolvingSources = new Set<string>();
  const targetSpecies = new Set<string>();
  for (const outcome of designEvolutions.records) {
    evolvingSources.add(outcome.sourceFormKey);
    const targetSpeciesId = formSpecies.get(outcome.targetFormKey);
    if (targetSpeciesId !== undefined) targetSpecies.add(targetSpeciesId);
  }
  const eligible = new Set<string>();
  for (const speciesId of Object.keys(speciesRecords).sort(compareRecordIds)) {
    const species = speciesRecords[speciesId] as Partial<SpeciesRecord> | undefined;
    if (species === undefined) continue;
    if (species.isLegendary === true || species.isMythical === true) continue;
    if (species.isBaby === true || species.isUltraBeast === true) continue;
    if (species.defaultFormKey === undefined) continue;
    if (!evolvingSources.has(species.defaultFormKey)) continue;
    if (targetSpecies.has(speciesId)) continue;
    eligible.add(speciesId);
  }
  return eligible;
}

function ineligibilityDetail(
  species: Partial<SpeciesRecord>,
  defaultFormCanEvolve: boolean,
  hasPreEvolution: boolean,
): string {
  if (species.isLegendary === true) return 'Legendary species are never starters.';
  if (species.isMythical === true) return 'Mythical species are never starters.';
  if (species.isBaby === true) return 'Baby species are excluded from the starter pool.';
  if (species.isUltraBeast === true) {
    return 'Ultra Beasts are excluded from the starter pool.';
  }
  if (!defaultFormCanEvolve) {
    return 'The species default form has no evolution outcome.';
  }
  if (hasPreEvolution) {
    return 'The species is not Basic because it has a pre-evolution.';
  }
  return 'The species is excluded from the starter pool.';
}

export function validateStarterFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designStarters: StartersDesignFile | null,
  designForms: FormsDesignFile | null,
  designEvolutions: EvolutionsDesignFile | null,
  issues: ValidationIssue[],
): void {
  if (!designStarters) return;
  const speciesRecords = families.get(SPECIES_FAMILY_ID)?.records ?? {};
  const pool = designStarters.records;
  const seen = new Set<string>();
  for (const [index, entry] of pool.entries()) {
    if (seen.has(entry.id)) {
      issues.push(
        validationIssue(
          'STARTER-POOL-DUPLICATE',
          `design/starters.json.records[${index}].id`,
          `Starter species "${entry.id}" appears more than once in the pool.`,
          'one entry per species',
          entry.id,
        ),
      );
      continue;
    }
    seen.add(entry.id);
    if (speciesRecords[entry.id] === undefined) {
      issues.push(
        validationIssue(
          'STARTER-POOL-UNKNOWN-SPECIES',
          `design/starters.json.records[${index}].id`,
          `Starter entry "${entry.id}" does not resolve to an admitted species.`,
          'an admitted species id',
          entry.id,
        ),
      );
    }
  }

  if (pool.length !== STARTER_POOL_COUNT) {
    issues.push(
      validationIssue(
        'STARTER-POOL-COUNT',
        'design/starters.json.records',
        `Expected ${STARTER_POOL_COUNT} starter species, found ${pool.length}.`,
        STARTER_POOL_COUNT,
        pool.length,
      ),
    );
  }

  if (designForms !== null && designEvolutions !== null) {
    const expected = deriveEligibleStarterIds(
      families,
      designForms,
      designEvolutions,
    );
    if (expected.size !== STARTER_POOL_COUNT) {
      issues.push(
        validationIssue(
          'STARTER-ELIGIBLE-COUNT',
          'design/starters.json.records',
          `The merged roster and evolution data yield ${expected.size} eligible starter species, not ${STARTER_POOL_COUNT}.`,
          STARTER_POOL_COUNT,
          expected.size,
        ),
      );
    }
    const formSpecies = new Map(
      designForms.records.map((rule) => [rule.id, rule.speciesId] as const),
    );
    const evolvingSources = new Set(
      designEvolutions.records.map((outcome) => outcome.sourceFormKey),
    );
    const targetSpecies = new Set(
      designEvolutions.records
        .map((outcome) => formSpecies.get(outcome.targetFormKey))
        .filter((speciesId): speciesId is string => speciesId !== undefined),
    );
    for (const speciesId of [...seen].sort(compareRecordIds)) {
      if (expected.has(speciesId)) continue;
      const species = speciesRecords[speciesId] as
        | Partial<SpeciesRecord>
        | undefined;
      if (species === undefined) continue;
      issues.push(
        validationIssue(
          'STARTER-POOL-INELIGIBLE',
          `design/starters.json.records.${speciesId}`,
          `Starter "${speciesId}" is not eligible: ${ineligibilityDetail(
            species,
            species.defaultFormKey !== undefined &&
              evolvingSources.has(species.defaultFormKey),
            targetSpecies.has(speciesId),
          )}`,
          'an eligible starter species',
          speciesId,
        ),
      );
    }
    for (const speciesId of [...expected].sort(compareRecordIds)) {
      if (seen.has(speciesId)) continue;
      issues.push(
        validationIssue(
          'STARTER-POOL-MISSING',
          'design/starters.json.records',
          `Eligible starter species "${speciesId}" is missing from the pool.`,
          speciesId,
          undefined,
        ),
      );
    }
  }

  if (designStarters.selection.kind === 'subset') {
    designStarters.selection.speciesIds.forEach((speciesId, index) => {
      if (!seen.has(speciesId)) {
        issues.push(
          validationIssue(
            'STARTER-SELECTION-UNKNOWN',
            `design/starters.json.selection.speciesIds[${index}]`,
            `Starter selection names species "${speciesId}" which is not in the pool.`,
            'a species id in the starter pool',
            speciesId,
          ),
        );
      }
    });
  }
}

/**
 * The M1 gate pin is checked-in M1 configuration, separate from the mutable
 * design selection. Every pinned species must still resolve to the fixed
 * starter pool; the slice coverage derivation proves the pin is exactly the
 * slice's starter-eligible primary wild set.
 */
export function validateM1GatePin(
  pin: M1GateConfigFile | null,
  designStarters: StartersDesignFile | null,
  issues: ValidationIssue[],
): void {
  if (pin === null || designStarters === null) return;
  const pool = new Set(designStarters.records.map((entry) => entry.id));
  pin.starterSelection.speciesIds.forEach((speciesId, index) => {
    if (pool.has(speciesId)) return;
    issues.push(
      validationIssue(
        'M1-GATE-PIN-UNKNOWN-SPECIES',
        `design/m1-gate.json.starterSelection.speciesIds[${index}]`,
        `M1 gate pin names species "${speciesId}" which is not in the starter pool.`,
        'a species id in the starter pool',
        speciesId,
      ),
    );
  });
}

/**
 * The M2 gate pin preserves the full starter selection accepted at M2. The
 * pinned species list must still resolve to the fixed starter pool, so active
 * M3 content cannot quietly narrow the M2 contract.
 */
export function validateM2GatePin(
  pin: M2GateConfigFile | null,
  designStarters: StartersDesignFile | null,
  issues: ValidationIssue[],
): void {
  if (pin === null || designStarters === null) return;
  const poolIds = designStarters.records
    .map((entry) => entry.id)
    .sort(compareRecordIds);
  const pinned = [...pin.starterSpeciesIds].sort(compareRecordIds);
  if (
    pinned.length === poolIds.length &&
    pinned.every((speciesId, index) => speciesId === poolIds[index])
  ) {
    return;
  }
  const pool = new Set(poolIds);
  const pinnedSet = new Set(pinned);
  issues.push(
    validationIssue(
      'M2-GATE-PIN-STARTERS',
      'design/m2-gate.json.starterSpeciesIds',
      `The M2 gate pin must preserve the full ${poolIds.length}-species starter selection; it differs from the fixed starter pool.`,
      poolIds,
      {
        count: pinned.length,
        missing: poolIds.filter((speciesId) => !pinnedSet.has(speciesId)),
        extra: pinned.filter((speciesId) => !pool.has(speciesId)),
      },
    ),
  );
}
