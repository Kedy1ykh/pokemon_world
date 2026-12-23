import {
  FORM_FAMILY_ID,
  SPECIES_FAMILY_ID,
  UNIQUE_SPECIES_FAMILY_ID,
  VARIANT_FORMS_FAMILY_ID,
  validationIssue,
  type SpeciesRecord,
  type UniqueSpeciesEvolutionRoute,
  type ValidationIssue,
} from '@pokeworld/core';
import type { FamilyRecords } from './familyRecords';
import { compareRecordIds } from './json';
import type { EvolutionsDesignFile, FormsDesignFile } from './schemas';

const EXPECTED_UNIQUE_SPECIES_COUNT = 94;
const EXPECTED_VARIANT_FORM_COUNT = 99;
const EXPECTED_DUAL_ROUTE_UNIQUE_COUNT = 6;
const EXPECTED_PER_SAVE_ALTERNATIVE_COUNT = 4;

export function buildUniquenessFamilies(
  families: ReadonlyMap<string, FamilyRecords>,
  designForms: FormsDesignFile | null,
  designEvolutions: EvolutionsDesignFile | null,
): Map<string, FamilyRecords> | null {
  if (designForms === null || designEvolutions === null) return null;
  const speciesRecords = families.get(SPECIES_FAMILY_ID)?.records ?? {};
  const formSpecies = new Map(
    designForms.records.map((rule) => [rule.id, rule.speciesId] as const),
  );
  const routesBySpecies = new Map<string, UniqueSpeciesEvolutionRoute[]>();
  for (const outcome of designEvolutions.records) {
    const speciesId = formSpecies.get(outcome.targetFormKey);
    if (speciesId === undefined) continue;
    const bucket = routesBySpecies.get(speciesId) ?? [];
    bucket.push({
      outcomeId: outcome.id,
      sourceFormKey: outcome.sourceFormKey,
      targetFormKey: outcome.targetFormKey,
    });
    routesBySpecies.set(speciesId, bucket);
  }

  const uniqueRecords: Record<string, Record<string, unknown>> = {};
  for (const speciesId of Object.keys(speciesRecords).sort(compareRecordIds)) {
    const species = speciesRecords[speciesId] as Partial<SpeciesRecord> | undefined;
    if (species === undefined) continue;
    const legendary = species.isLegendary === true;
    const mythical = species.isMythical === true;
    if (!legendary && !mythical) continue;
    const evolutionRoutes = routesBySpecies.get(speciesId) ?? [];
    uniqueRecords[speciesId] = {
      id: speciesId,
      dexNumber: species.dexNumber,
      name: species.name,
      legendary,
      mythical,
      forms: species.formKeys ?? [speciesId],
      hasEvolutionRoute: evolutionRoutes.length > 0,
      evolutionRoutes,
    };
  }

  const variantRecords: Record<string, Record<string, unknown>> = {};
  for (const rule of designForms.records) {
    if (!rule.variantFlag) continue;
    if (rule.kind !== 'regional' && rule.kind !== 'persistent') continue;
    variantRecords[rule.id] = {
      id: rule.id,
      speciesId: rule.speciesId,
      kind: rule.kind,
      ...(rule.perSaveAlternative
        ? { alternativeTo: rule.perSaveAlternative.alternativeTo }
        : {}),
    };
  }

  return new Map<string, FamilyRecords>([
    [
      UNIQUE_SPECIES_FAMILY_ID,
      {
        schemaVersion: designForms.schemaVersion,
        records: uniqueRecords,
      },
    ],
    [
      VARIANT_FORMS_FAMILY_ID,
      {
        schemaVersion: designForms.schemaVersion,
        records: variantRecords,
      },
    ],
  ]);
}

export function validateUniquenessFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designForms: FormsDesignFile | null,
  designEvolutions: EvolutionsDesignFile | null,
  issues: ValidationIssue[],
): void {
  const uniqueRecords = families.get(UNIQUE_SPECIES_FAMILY_ID)?.records ?? {};
  const variantRecords =
    families.get(VARIANT_FORMS_FAMILY_ID)?.records ?? {};
  const speciesRecords = families.get(SPECIES_FAMILY_ID)?.records ?? {};
  const formRecords = families.get(FORM_FAMILY_ID)?.records ?? {};
  const rulesByKey = new Map(
    (designForms?.records ?? []).map((rule) => [rule.id, rule] as const),
  );
  const outcomesById = new Map(
    (designEvolutions?.records ?? []).map((outcome) => [
      outcome.id,
      outcome,
    ]),
  );

  const uniqueIds = Object.keys(uniqueRecords).sort(compareRecordIds);
  if (uniqueIds.length !== EXPECTED_UNIQUE_SPECIES_COUNT) {
    issues.push(
      validationIssue(
        'UNIQUE-COUNT-SPECIES',
        'design/forms.json.records',
        `Expected ${EXPECTED_UNIQUE_SPECIES_COUNT} unique Legendary/Mythical species, found ${uniqueIds.length}.`,
        EXPECTED_UNIQUE_SPECIES_COUNT,
        uniqueIds.length,
      ),
    );
  }
  let dualRouteCount = 0;
  for (const speciesId of uniqueIds) {
    const fact = uniqueRecords[speciesId] as
      | {
          forms?: readonly string[];
          hasEvolutionRoute?: boolean;
          evolutionRoutes?: readonly UniqueSpeciesEvolutionRoute[];
        }
      | undefined;
    if (fact === undefined) continue;
    const species = speciesRecords[speciesId] as
      | Partial<SpeciesRecord>
      | undefined;
    if (species === undefined) {
      issues.push(
        validationIssue(
          'UNIQUE-SPECIES-UNKNOWN',
          `unique-species.records.${speciesId}`,
          `Unique species fact "${speciesId}" does not resolve to an admitted species.`,
          'an admitted species id',
          speciesId,
        ),
      );
      continue;
    }
    const expectedForms = species.formKeys ?? [];
    const actualForms = fact.forms ?? [];
    if (
      expectedForms.length !== actualForms.length ||
      expectedForms.some((formKey, index) => formKey !== actualForms[index])
    ) {
      issues.push(
        validationIssue(
          'UNIQUE-FORMS-MISMATCH',
          `unique-species.records.${speciesId}.forms`,
          `Unique species "${speciesId}" must share its species-level slot across all ${expectedForms.length} of its forms.`,
          expectedForms,
          actualForms,
        ),
      );
    }
    const routes = fact.evolutionRoutes ?? [];
    for (const route of routes) {
      const outcome = outcomesById.get(route.outcomeId);
      if (outcome === undefined) {
        issues.push(
          validationIssue(
            'UNIQUE-ROUTE-UNKNOWN',
            `unique-species.records.${speciesId}.evolutionRoutes`,
            `Unique species "${speciesId}" references unknown evolution outcome "${route.outcomeId}".`,
            'an evolution outcome id',
            route.outcomeId,
          ),
        );
        continue;
      }
      const targetRule = rulesByKey.get(outcome.targetFormKey);
      if (targetRule?.speciesId !== speciesId) {
        issues.push(
          validationIssue(
            'UNIQUE-ROUTE-TARGET',
            `unique-species.records.${speciesId}.evolutionRoutes`,
            `Evolution outcome "${route.outcomeId}" does not target unique species "${speciesId}".`,
            speciesId,
            targetRule?.speciesId,
          ),
        );
      }
    }
    if ((fact.hasEvolutionRoute === true) !== (routes.length > 0)) {
      issues.push(
        validationIssue(
          'UNIQUE-ROUTE-FLAG',
          `unique-species.records.${speciesId}.hasEvolutionRoute`,
          `Unique species "${speciesId}" has an inconsistent evolution-route flag.`,
          routes.length > 0,
          fact.hasEvolutionRoute,
        ),
      );
    }
    if (routes.length > 0) dualRouteCount += 1;
  }

  if (dualRouteCount !== EXPECTED_DUAL_ROUTE_UNIQUE_COUNT) {
    issues.push(
      validationIssue(
        'UNIQUE-COUNT-DUAL-ROUTE',
        'unique-species.records',
        `Expected ${EXPECTED_DUAL_ROUTE_UNIQUE_COUNT} unique species with evolution routes, found ${dualRouteCount}.`,
        EXPECTED_DUAL_ROUTE_UNIQUE_COUNT,
        dualRouteCount,
      ),
    );
  }

  const variantIds = Object.keys(variantRecords).sort(compareRecordIds);
  if (variantIds.length !== EXPECTED_VARIANT_FORM_COUNT) {
    issues.push(
      validationIssue(
        'UNIQUE-COUNT-VARIANT-FORMS',
        'design/forms.json.records',
        `Expected ${EXPECTED_VARIANT_FORM_COUNT} variant-flag forms, found ${variantIds.length}.`,
        EXPECTED_VARIANT_FORM_COUNT,
        variantIds.length,
      ),
    );
  }
  for (const formKey of variantIds) {
    const fact = variantRecords[formKey] as
      | {
          speciesId?: string;
          kind?: string;
          alternativeTo?: string;
        }
      | undefined;
    const rule = rulesByKey.get(formKey);
    const form = formRecords[formKey] as { speciesId?: string } | undefined;
    if (
      rule === undefined ||
      form === undefined ||
      rule.variantFlag !== true ||
      (rule.kind !== 'regional' && rule.kind !== 'persistent') ||
      fact?.speciesId !== rule.speciesId ||
      fact?.kind !== rule.kind
    ) {
      issues.push(
        validationIssue(
          'UNIQUE-VARIANT-FORM-INVALID',
          `variant-forms.records.${formKey}`,
          `Variant form fact "${formKey}" does not match an admitted persistent form design rule.`,
          'an admitted variant-flag form',
          formKey,
        ),
      );
    }
  }

  const designAlternativeCount =
    designForms?.records.filter((rule) => rule.perSaveAlternative !== undefined)
      .length ?? 0;
  if (designAlternativeCount !== EXPECTED_PER_SAVE_ALTERNATIVE_COUNT) {
    issues.push(
      validationIssue(
        'UNIQUE-COUNT-PER-SAVE-ALTERNATIVES',
        'design/forms.json.records',
        `Expected ${EXPECTED_PER_SAVE_ALTERNATIVE_COUNT} per-save form alternatives, found ${designAlternativeCount}.`,
        EXPECTED_PER_SAVE_ALTERNATIVE_COUNT,
        designAlternativeCount,
      ),
    );
  }
}
