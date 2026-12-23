import {
  FORM_FAMILY_ID,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_FAMILY_ID,
  validationIssue,
  type FormDesignRule,
  type ItemEconomyRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import type { FamilyRecords } from './familyRecords';
import type { FormsDesignFile, LimitsDesignFile } from './schemas';

const EXPECTED_ITEM_LIMITS: Readonly<Record<string, number>> = {
  'gimmighoul-coin': 999,
  'master-ball': 1,
  'scroll-of-darkness': 1,
  'scroll-of-waters': 1,
};
const EXPECTED_LIMIT_COUNT = 7;
const EXPECTED_FORM_ALTERNATIVE_LIMIT_COUNT = 4;

function itemLimitLocation(limitId: string): string {
  return `design/limits.json.records.${limitId}`;
}

export function validateLimitFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designLimits: LimitsDesignFile | null,
  designForms: FormsDesignFile | null,
  issues: ValidationIssue[],
): void {
  if (!designLimits) return;
  const itemRecords = families.get(ITEM_FAMILY_ID)?.records ?? {};
  const economyRecords = families.get(ITEM_ECONOMY_FAMILY_ID)?.records ?? {};
  const formRecords = families.get(FORM_FAMILY_ID)?.records ?? {};
  const rulesByKey = new Map(
    (designForms?.records ?? []).map((rule) => [rule.id, rule] as const),
  );

  const seenLimitIds = new Set<string>();
  const itemCoverage = new Map<
    string,
    { id: string; record: Extract<LimitsDesignFile['records'][number], { kind: 'item' }> }
  >();
  const formAlternativeRecords: Extract<
    LimitsDesignFile['records'][number],
    { kind: 'form-alternative' }
  >[] = [];
  const formAlternativeBases = new Map<string, string>();
  const formAlternativeBranches = new Map<string, string>();

  for (const [index, record] of designLimits.records.entries()) {
    if (seenLimitIds.has(record.id)) {
      issues.push(
        validationIssue(
          'LIMIT-DUPLICATE-ID',
          `design/limits.json.records[${index}].id`,
          `Duplicate per-save limit id "${record.id}".`,
          'unique limit ids',
          record.id,
        ),
      );
    }
    seenLimitIds.add(record.id);

    if (record.kind === 'item') {
      for (const itemId of record.itemIds) {
        if (itemCoverage.has(itemId)) {
          issues.push(
            validationIssue(
              'LIMIT-DOUBLE-SPEND',
              itemLimitLocation(record.id),
              `Item "${itemId}" is already governed by per-save limit "${itemCoverage.get(itemId)!.id}".`,
              'one item limit per item',
              itemId,
            ),
          );
        } else {
          itemCoverage.set(itemId, { id: record.id, record });
        }
        if (itemRecords[itemId] === undefined) {
          issues.push(
            validationIssue(
              'LIMIT-UNKNOWN-ITEM',
              itemLimitLocation(record.id),
              `Per-save limit "${record.id}" references unknown item "${itemId}".`,
              'an admitted item id',
              itemId,
            ),
          );
          continue;
        }
        if (EXPECTED_ITEM_LIMITS[itemId] === undefined) {
          issues.push(
            validationIssue(
              'LIMIT-ITEM-UNEXPECTED',
              itemLimitLocation(record.id),
              `Item "${itemId}" is not one of the accepted per-save item limits.`,
              Object.keys(EXPECTED_ITEM_LIMITS).sort(),
              itemId,
            ),
          );
        }
        const economy = economyRecords[itemId] as
          | ItemEconomyRecord
          | undefined;
        if (economy === undefined) {
          issues.push(
            validationIssue(
              'LIMIT-ECONOMY-MISSING',
              itemLimitLocation(record.id),
              `Per-save limit "${record.id}" references item "${itemId}" which has no economy row.`,
              'an item-economy row',
              itemId,
            ),
          );
          continue;
        }
        if (economy.perSaveLimit !== record.limit) {
          issues.push(
            validationIssue(
              'LIMIT-ECONOMY-MISMATCH',
              `design/item-economy.json.records.${itemId}.perSaveLimit`,
              `Item "${itemId}" economy limit is ${String(economy.perSaveLimit)} but limit "${record.id}" says ${record.limit}.`,
              record.limit,
              economy.perSaveLimit,
            ),
          );
        }
      }
    } else {
      formAlternativeRecords.push(record);
    }
  }

  for (const [itemId, expectedLimit] of Object.entries(
    EXPECTED_ITEM_LIMITS,
  ).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
    const coverage = itemCoverage.get(itemId);
    if (coverage === undefined) {
      issues.push(
        validationIssue(
          'LIMIT-ITEM-MISSING',
          'design/limits.json.records',
          `The accepted per-save limit for item "${itemId}" is missing.`,
          expectedLimit,
          undefined,
        ),
      );
      continue;
    }
    if (coverage.record.limit !== expectedLimit) {
      issues.push(
        validationIssue(
          'LIMIT-EXPECTED',
          itemLimitLocation(coverage.id),
          `Item "${itemId}" must keep its accepted per-save limit of ${expectedLimit}.`,
          expectedLimit,
          coverage.record.limit,
        ),
      );
    }
  }

  const darkness = itemCoverage.get('scroll-of-darkness');
  const waters = itemCoverage.get('scroll-of-waters');
  if (
    darkness !== undefined &&
    waters !== undefined &&
    darkness.record !== waters.record
  ) {
    issues.push(
      validationIssue(
        'LIMIT-KUBFU-SCROLL-GROUP',
        'design/limits.json.records',
        'Scroll of Darkness and Scroll of Waters must share one per-save Kubfu Scroll limit.',
        'one shared limit record',
        [darkness.id, waters.id].sort(),
      ),
    );
  }

  for (const [itemId, rawEconomy] of Object.entries(economyRecords)) {
    const economy = rawEconomy as unknown as ItemEconomyRecord;
    if (
      economy.perSaveLimit !== null &&
      !itemCoverage.has(itemId)
    ) {
      issues.push(
        validationIssue(
          'LIMIT-ECONOMY-UNCOVERED',
          `design/item-economy.json.records.${itemId}.perSaveLimit`,
          `Item "${itemId}" declares per-save limit ${economy.perSaveLimit} with no named limit record.`,
          'a matching limits record',
          economy.perSaveLimit,
        ),
      );
    }
  }

  if (designLimits.records.length !== EXPECTED_LIMIT_COUNT) {
    issues.push(
      validationIssue(
        'LIMIT-COUNT',
        'design/limits.json.records',
        `Expected ${EXPECTED_LIMIT_COUNT} per-save limit records, found ${designLimits.records.length}.`,
        EXPECTED_LIMIT_COUNT,
        designLimits.records.length,
      ),
    );
  }

  const expectedAlternatives = new Map<string, FormDesignRule>();
  for (const rule of designForms?.records ?? []) {
    if (rule.perSaveAlternative) expectedAlternatives.set(rule.id, rule);
  }
  if (expectedAlternatives.size !== EXPECTED_FORM_ALTERNATIVE_LIMIT_COUNT) {
    issues.push(
      validationIssue(
        'LIMIT-FORM-ALTERNATIVE-COUNT',
        'design/forms.json.records',
        `Expected ${EXPECTED_FORM_ALTERNATIVE_LIMIT_COUNT} per-save form alternatives, found ${expectedAlternatives.size}.`,
        EXPECTED_FORM_ALTERNATIVE_LIMIT_COUNT,
        expectedAlternatives.size,
      ),
    );
  }

  for (const record of formAlternativeRecords) {
    const location = itemLimitLocation(record.id);
    const baseForm = formRecords[record.baseFormKey];
    const alternativeForm = formRecords[record.alternativeFormKey];
    const baseRule = rulesByKey.get(record.baseFormKey);
    const alternativeRule = rulesByKey.get(record.alternativeFormKey);
    if (baseForm === undefined || alternativeForm === undefined) {
      issues.push(
        validationIssue(
          'LIMIT-UNKNOWN-FORM',
          location,
          `Per-save form alternative "${record.id}" references an unknown form.`,
          [
            record.baseFormKey,
            record.alternativeFormKey,
          ],
          undefined,
        ),
      );
      continue;
    }
    if (
      baseRule === undefined ||
      alternativeRule === undefined ||
      baseRule.kind !== 'default' ||
      alternativeRule.kind === 'default' ||
      alternativeRule.kind === 'battle'
    ) {
      issues.push(
        validationIssue(
          'LIMIT-FORM-ALTERNATIVE-MISMATCH',
          location,
          `Per-save form alternative "${record.id}" must pair a default base form with a persistent alternative branch.`,
          'default base form and persistent alternative form',
          [record.baseFormKey, record.alternativeFormKey],
        ),
      );
    }
    if (alternativeRule?.perSaveAlternative?.alternativeTo !== record.baseFormKey) {
      issues.push(
        validationIssue(
          'LIMIT-FORM-ALTERNATIVE-MISMATCH',
          location,
          `Form "${record.alternativeFormKey}" is not the declared per-save alternative to "${record.baseFormKey}".`,
          record.baseFormKey,
          alternativeRule?.perSaveAlternative?.alternativeTo,
        ),
      );
    }
    if (baseForm.speciesId !== alternativeForm.speciesId) {
      issues.push(
        validationIssue(
          'LIMIT-FORM-ALTERNATIVE-MISMATCH',
          location,
          `Per-save form alternative "${record.id}" must stay within one species.`,
          baseForm.speciesId,
          alternativeForm.speciesId,
        ),
      );
    }
    if (record.limit !== 1) {
      issues.push(
        validationIssue(
          'LIMIT-FORM-ALTERNATIVE-VALUE',
          location,
          `Per-save form alternative "${record.id}" must have limit 1.`,
          1,
          record.limit,
        ),
      );
    }
    if (record.alternativeFormKey === record.baseFormKey) {
      issues.push(
        validationIssue(
          'LIMIT-FORM-ALTERNATIVE-BOTH-BRANCHES',
          location,
          `Per-save form alternative "${record.id}" names the same form as both branches.`,
          'two distinct forms',
          record.baseFormKey,
        ),
      );
    }
    if (
      formAlternativeBases.has(record.baseFormKey) ||
      formAlternativeBranches.has(record.alternativeFormKey) ||
      formAlternativeBranches.has(record.baseFormKey) ||
      formAlternativeBases.has(record.alternativeFormKey)
    ) {
      issues.push(
        validationIssue(
          'LIMIT-FORM-ALTERNATIVE-BOTH-BRANCHES',
          location,
          `Per-save form alternative "${record.id}" reuses a form already used as the other branch of an alternative.`,
          'one alternative pair per form',
          [record.baseFormKey, record.alternativeFormKey],
        ),
      );
    }
    formAlternativeBases.set(record.baseFormKey, record.alternativeFormKey);
    formAlternativeBranches.set(record.alternativeFormKey, record.baseFormKey);
    if (!expectedAlternatives.has(record.alternativeFormKey)) {
      issues.push(
        validationIssue(
          'LIMIT-FORM-ALTERNATIVE-MISMATCH',
          location,
          `Limit "${record.id}" names form "${record.alternativeFormKey}" which is not a per-save alternative in the form design.`,
          'a per-save alternative form',
          record.alternativeFormKey,
        ),
      );
    }
  }

  for (const [alternativeFormKey, rule] of [...expectedAlternatives].sort(
    ([left], [right]) => (left < right ? -1 : left > right ? 1 : 0),
  )) {
    const covered = formAlternativeRecords.some(
      (record) =>
        record.alternativeFormKey === alternativeFormKey &&
        record.baseFormKey === rule.perSaveAlternative?.alternativeTo,
    );
    if (!covered) {
      issues.push(
        validationIssue(
          'LIMIT-FORM-ALTERNATIVE-MISSING',
          'design/limits.json.records',
          `Per-save form alternative "${alternativeFormKey}" has no limit record.`,
          'one limit record per form alternative',
          alternativeFormKey,
        ),
      );
    }
  }
}
