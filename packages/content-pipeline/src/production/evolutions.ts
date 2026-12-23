import {
  ABILITY_FAMILY_ID,
  BASE_TABLE_FAMILY_IDS,
  EVOLUTION_GRAPH_FAMILY_ID,
  FORM_FAMILY_ID,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_FAMILY_ID,
  MOVE_FAMILY_ID,
  SPECIES_FAMILY_ID,
  WILD_ENTRY_FAMILY_ID,
  ZONE_FAMILY_ID,
  validationIssue,
  type AbilityRecord,
  type EvolutionCondition,
  type EvolutionOutcome,
  type FormRecord,
  type ItemEconomyRecord,
  type ItemRecord,
  type MoveRecord,
  type Nature,
  type SpeciesRecord,
  type ValidationIssue,
  type WildEntryRecord,
  type ZoneRecord,
} from '@pokeworld/core';
import { compareRecordIds } from './json';
import type { FamilyRecords } from './familyRecords';
import type {
  CanonicalEvolutionFactsFile,
  EvolutionsDesignFile,
  FormsDesignFile,
  ItemsDesignFile,
} from './schemas';

type ConditionKind = EvolutionCondition['kind'];
type ConditionOf<K extends ConditionKind> = Extract<EvolutionCondition, { kind: K }>;

function conditionsOf<K extends ConditionKind>(
  outcome: EvolutionOutcome,
  kind: K,
): ConditionOf<K>[] {
  return outcome.conditions.filter(
    (condition): condition is ConditionOf<K> => condition.kind === kind,
  );
}

function conditionOf<K extends ConditionKind>(
  outcome: EvolutionOutcome,
  kind: K,
): ConditionOf<K> | undefined {
  return conditionsOf(outcome, kind)[0];
}

/**
 * The twelve non-regional-pre-evolution regional forms whose design keeps the
 * canonical condition but requires it in a Troth-analogue zone. The default
 * form keeps its own route anywhere else.
 */
const REGIONAL_TROTH_ZONES: Readonly<Record<string, string>> = {
  'avalugg-hisui': 'frostveil',
  'braviary-hisui': 'spireward',
  'decidueye-hisui': 'glimmerwood',
  'exeggutor-alola': 'tideglass',
  'lilligant-hisui': 'sunscar',
  'marowak-alola': 'tideglass',
  'mr-mime-galar': 'frostveil',
  'raichu-alola': 'tideglass',
  'samurott-hisui': 'mirewood',
  'sliggoo-hisui': 'mirewood',
  'typhlosion-hisui': 'cinder-caldera',
  'weezing-galar': 'cinderworks',
};

const FORBIDDEN_DESIGN_TEXT = [
  'trade',
  'region:',
  'beauty:',
  'upside',
  'dragon cheer',
  'dragon-cheer',
] as const;

function validateExpectedOutcomeSet(
  designEvolutions: EvolutionsDesignFile,
  canonicalFacts: CanonicalEvolutionFactsFile | null,
  designForms: FormsDesignFile,
  formRecords: Record<string, FormRecord>,
  speciesRecords: Record<string, SpeciesRecord>,
  graphRecords: Record<string, Record<string, unknown>>,
  issues: ValidationIssue[],
  outcomesByTarget: Map<string, EvolutionOutcome>,
): Set<string> {
  const rulesByKey = new Map(designForms.records.map((rule) => [rule.id, rule] as const));
  const expectedTargets = new Set<string>();
  for (const rule of designForms.records) {
    if (rule.acquisition.kind === 'evolution') expectedTargets.add(rule.id);
  }

  const expectedUniqueSpecies = new Set<string>();
  if (canonicalFacts) {
    for (const [factId, fact] of Object.entries(canonicalFacts.records)) {
      const rule = rulesByKey.get(fact.targetFormKey);
      if (!rule) continue;
      const species = speciesRecords[rule.speciesId];
      if (
        species &&
        (species.isLegendary || species.isMythical) &&
        species.defaultFormKey === fact.targetFormKey
      ) {
        expectedUniqueSpecies.add(species.id);
        expectedTargets.add(fact.targetFormKey);
      }
      if (formRecords[fact.targetFormKey] === undefined) {
        issues.push(
          validationIssue(
            'EVOLUTION-FACT-FORM-UNKNOWN',
            `canonical/evolutions.json.records.${factId}.targetFormKey`,
            `Canonical evolution fact targets form "${fact.targetFormKey}" which is not admitted.`,
            'an admitted form key',
            fact.targetFormKey,
          ),
        );
      }
      if (formRecords[fact.sourceFormKey] === undefined) {
        issues.push(
          validationIssue(
            'EVOLUTION-FACT-FORM-UNKNOWN',
            `canonical/evolutions.json.records.${factId}.sourceFormKey`,
            `Canonical evolution fact starts from form "${fact.sourceFormKey}" which is not admitted.`,
            'an admitted form key',
            fact.sourceFormKey,
          ),
        );
      }
    }
  }

  const actualTargets = new Set(designEvolutions.records.map((outcome) => outcome.targetFormKey));
  for (const target of [...expectedTargets].sort(compareRecordIds)) {
    if (!actualTargets.has(target)) {
      issues.push(
        validationIssue(
          'EVOLUTION-OUTCOME-MISSING',
          'design/evolutions.json.records',
          `Design evolution outcomes are missing the expected target form "${target}".`,
          target,
          undefined,
        ),
      );
    }
  }
  for (const target of [...actualTargets].sort(compareRecordIds)) {
    if (!expectedTargets.has(target)) {
      issues.push(
        validationIssue(
          'EVOLUTION-OUTCOME-UNEXPECTED',
          `design/evolutions.json.records.${outcomesByTarget.get(target)?.id ?? target}`,
          `Design evolution outcome targets form "${target}" which the research evolution matrix does not expect.`,
          'an expected evolution target form',
          target,
        ),
      );
    }
  }

  if (canonicalFacts) {
    const factTargets = new Set(
      Object.values(canonicalFacts.records).map((fact) => fact.targetFormKey),
    );
    for (const target of [...expectedTargets].sort(compareRecordIds)) {
      if (!factTargets.has(target)) {
        issues.push(
          validationIssue(
            'EVOLUTION-GRAPH-MISSING',
            'canonical/evolutions.json.records',
            `Retained canonical evolution facts are missing target form "${target}".`,
            target,
            undefined,
          ),
        );
      }
    }
    for (const target of [...factTargets].sort(compareRecordIds)) {
      if (!expectedTargets.has(target)) {
        issues.push(
          validationIssue(
            'EVOLUTION-GRAPH-UNEXPECTED',
            'canonical/evolutions.json.records',
            `Retained canonical evolution facts target form "${target}" which is not an expected admitted evolution target.`,
            'an expected evolution target form',
            target,
          ),
        );
      }
    }
  }

  for (const target of [...expectedTargets].sort(compareRecordIds)) {
    if (graphRecords[target] === undefined) {
      issues.push(
        validationIssue(
          'EVOLUTION-CANONICAL-GRAPH-MISSING',
          'canonical/evolution-graph.json.records',
          `Canonical evolution graph is missing expected target form "${target}".`,
          target,
          undefined,
        ),
      );
    }
  }
  for (const target of Object.keys(graphRecords).sort(compareRecordIds)) {
    if (!expectedTargets.has(target)) {
      issues.push(
        validationIssue(
          'EVOLUTION-CANONICAL-GRAPH-UNEXPECTED',
          `canonical/evolution-graph.json.records.${target}`,
          `Canonical evolution graph targets form "${target}" which is not an expected admitted evolution target.`,
          'an expected evolution target form',
          target,
        ),
      );
    }
  }

  for (const target of [...expectedUniqueSpecies].sort(compareRecordIds)) {
    const hasUniqueOutcome = [...outcomesByTarget.values()].some((outcome) => {
      const rule = rulesByKey.get(outcome.targetFormKey);
      return rule?.speciesId === target && outcome.uniqueSlotRule === 'fills-if-free';
    });
    if (!hasUniqueOutcome) {
      issues.push(
        validationIssue(
          'EVOLUTION-UNIQUE-SLOT-RULE',
          `canonical/evolutions.json.records.${target}`,
          `Unique species "${target}" has an evolution route but no outcome encodes the fills-if-free unique-slot rule.`,
          'fills-if-free',
          undefined,
        ),
      );
    }
  }
  return expectedTargets;
}

function validateCanonicalGraph(
  canonicalFacts: CanonicalEvolutionFactsFile | null,
  graphRecords: Record<string, Record<string, unknown>>,
  formRecords: Record<string, FormRecord>,
  issues: ValidationIssue[],
): void {
  if (!canonicalFacts) return;
  const expected = new Map<string, { sourceFormKey: string; triggers: Set<string> }>();
  for (const fact of Object.values(canonicalFacts.records)) {
    const existing = expected.get(fact.targetFormKey);
    if (existing === undefined) {
      expected.set(fact.targetFormKey, {
        sourceFormKey: fact.sourceFormKey,
        triggers: new Set([fact.trigger]),
      });
    } else {
      if (existing.sourceFormKey !== fact.sourceFormKey) {
        issues.push(
          validationIssue(
            'EVOLUTION-FACT-SOURCE-CONFLICT',
            `canonical/evolutions.json.records.${fact.id}`,
            `Canonical evolution facts give target "${fact.targetFormKey}" more than one admitted source form.`,
            existing.sourceFormKey,
            fact.sourceFormKey,
          ),
        );
      }
      existing.triggers.add(fact.trigger);
    }
  }
  for (const [target, expectedEdge] of [...expected].sort(([left], [right]) =>
    compareRecordIds(left, right),
  )) {
    const actual = graphRecords[target];
    if (!actual) continue;
    const source = actual.sourceFormKey as string;
    const targetFormKey = actual.targetFormKey as string;
    const triggers = Array.isArray(actual.canonicalTriggers)
      ? (actual.canonicalTriggers as string[])
      : [];
    if (actual.id !== target || targetFormKey !== target) {
      issues.push(
        validationIssue(
          'EVOLUTION-GRAPH-IDENTITY',
          `canonical/evolution-graph.json.records.${target}`,
          `Canonical evolution graph record must be keyed by its target form key.`,
          target,
          [actual.id, targetFormKey],
        ),
      );
    }
    if (formRecords[source] === undefined || formRecords[targetFormKey] === undefined) {
      issues.push(
        validationIssue(
          'EVOLUTION-GRAPH-FORM-UNKNOWN',
          `canonical/evolution-graph.json.records.${target}`,
          `Canonical evolution graph edge "${source}" -> "${targetFormKey}" names a form that is not admitted.`,
          'admitted form keys',
          [source, targetFormKey],
        ),
      );
    }
    if (source !== expectedEdge.sourceFormKey) {
      issues.push(
        validationIssue(
          'EVOLUTION-GRAPH-SOURCE-MISMATCH',
          `canonical/evolution-graph.json.records.${target}.sourceFormKey`,
          `Canonical evolution graph source for "${target}" disagrees with the retained PokeAPI facts.`,
          expectedEdge.sourceFormKey,
          source,
        ),
      );
    }
    const expectedTriggers = [...expectedEdge.triggers].sort(compareRecordIds);
    const sortedTriggers = [...triggers].sort(compareRecordIds);
    if (
      expectedTriggers.length !== sortedTriggers.length ||
      expectedTriggers.some((trigger, index) => trigger !== sortedTriggers[index])
    ) {
      issues.push(
        validationIssue(
          'EVOLUTION-GRAPH-TRIGGER-MISMATCH',
          `canonical/evolution-graph.json.records.${target}.canonicalTriggers`,
          `Canonical evolution graph triggers for "${target}" disagree with the retained PokeAPI facts.`,
          expectedTriggers,
          sortedTriggers,
        ),
      );
    }
  }
  for (const target of Object.keys(graphRecords).sort(compareRecordIds)) {
    if (!expected.has(target) && formRecords[target] !== undefined) {
      issues.push(
        validationIssue(
          'EVOLUTION-GRAPH-UNEXPECTED',
          `canonical/evolution-graph.json.records.${target}`,
          `Canonical evolution graph has an edge for "${target}" with no retained PokeAPI fact.`,
        ),
      );
    }
  }
}

function validateOfflineConditions(
  outcome: EvolutionOutcome,
  location: string,
  issues: ValidationIssue[],
): void {
  const text = outcome.designText.toLowerCase();
  for (const forbidden of FORBIDDEN_DESIGN_TEXT) {
    if (text.includes(forbidden)) {
      issues.push(
        validationIssue(
          'EVOLUTION-CONDITION-EXTERNAL',
          `${location}.designText`,
          `Evolution outcome "${outcome.targetFormKey}" keeps an external or non-portable condition "${forbidden}".`,
          'an offline Troth equivalent',
          forbidden,
        ),
      );
    }
  }
  if (outcome.method === 'use-item' && outcome.itemUse === undefined) {
    issues.push(
      validationIssue(
        'EVOLUTION-ITEM-MISSING',
        `${location}.itemUse`,
        `Item evolution "${outcome.targetFormKey}" must name the consumed item.`,
        'a consumed item',
        undefined,
      ),
    );
  }
  if (outcome.itemUse !== undefined && outcome.itemUse.consumed !== true) {
    issues.push(
      validationIssue(
        'EVOLUTION-ITEM-CONSUMPTION',
        `${location}.itemUse.consumed`,
        `Evolution item "${outcome.itemUse.itemId}" must be consumed.`,
        true,
        outcome.itemUse.consumed,
      ),
    );
  }
}

function validateReferences(
  outcome: EvolutionOutcome,
  location: string,
  formRecords: Record<string, FormRecord>,
  moveRecords: Record<string, MoveRecord>,
  abilityRecords: Record<string, AbilityRecord>,
  itemRecords: Record<string, ItemRecord>,
  designItemsById: ReadonlyMap<string, { roles: readonly string[] }>,
  zoneRecords: Record<string, ZoneRecord>,
  natureRecords: Record<string, Nature>,
  speciesRecords: Record<string, SpeciesRecord>,
  itemsAreObtainable: (itemId: string) => boolean,
  issues: ValidationIssue[],
): void {
  if (formRecords[outcome.sourceFormKey] === undefined) {
    issues.push(
      validationIssue(
        'EVOLUTION-FORM-UNKNOWN',
        `${location}.sourceFormKey`,
        `Evolution outcome "${outcome.targetFormKey}" starts from unknown form "${outcome.sourceFormKey}".`,
        'an admitted form key',
        outcome.sourceFormKey,
      ),
    );
  }
  if (formRecords[outcome.targetFormKey] === undefined) {
    issues.push(
      validationIssue(
        'EVOLUTION-FORM-UNKNOWN',
        `${location}.targetFormKey`,
        `Evolution outcome "${outcome.id}" targets unknown form "${outcome.targetFormKey}".`,
        'an admitted form key',
        outcome.targetFormKey,
      ),
    );
  }

  const checkItem = (itemId: string, itemLocation: string, roleRequired: boolean): void => {
    if (itemRecords[itemId] === undefined) {
      issues.push(
        validationIssue(
          'EVOLUTION-ITEM-UNKNOWN',
          itemLocation,
          `Evolution outcome "${outcome.targetFormKey}" references unknown item "${itemId}".`,
          'an admitted item id',
          itemId,
        ),
      );
      return;
    }
    const designItem = designItemsById.get(itemId);
    if (
      roleRequired &&
      (designItem === undefined ||
        !designItem.roles.some((role) =>
          ['evolution', 'held', 'ball', 'form_change'].includes(role),
        ))
    ) {
      issues.push(
        validationIssue(
          'EVOLUTION-ITEM-ROLE',
          itemLocation,
          `Item "${itemId}" is used by an evolution outcome but has no evolution, held, ball, or form-change role.`,
          ['evolution', 'held', 'ball', 'form_change'],
          designItem?.roles ?? [],
        ),
      );
    }
    if (!itemsAreObtainable(itemId)) {
      issues.push(
        validationIssue(
          'EVOLUTION-ITEM-UNAVAILABLE',
          itemLocation,
          `Evolution outcome "${outcome.targetFormKey}" needs item "${itemId}" which has no offline obtain route.`,
          'an obtainable item',
          itemId,
        ),
      );
    }
  };

  if (outcome.itemUse !== undefined) {
    checkItem(outcome.itemUse.itemId, `${location}.itemUse.itemId`, true);
  }

  for (const condition of outcome.conditions) {
    switch (condition.kind) {
      case 'known-move':
        if (moveRecords[condition.moveId] === undefined) {
          issues.push(
            validationIssue(
              'EVOLUTION-MOVE-UNKNOWN',
              `${location}.conditions.known-move`,
              `Evolution outcome "${outcome.targetFormKey}" requires move "${condition.moveId}" which is not admitted.`,
              'an admitted move id',
              condition.moveId,
            ),
          );
        }
        break;
      case 'known-move-type':
        break;
      case 'zone':
        if (zoneRecords[condition.zoneId] === undefined) {
          issues.push(
            validationIssue(
              'EVOLUTION-ZONE-UNKNOWN',
              `${location}.conditions.zone`,
              `Evolution outcome "${outcome.targetFormKey}" requires zone "${condition.zoneId}" which is not admitted.`,
              'an admitted zone id',
              condition.zoneId,
            ),
          );
        }
        break;
      case 'weather': {
        const knownWeather = new Set<string>();
        for (const zone of Object.values(zoneRecords)) {
          for (const state of Object.values(zone.weatherCycle)) knownWeather.add(state);
        }
        for (const state of condition.states) {
          if (!knownWeather.has(state)) {
            issues.push(
              validationIssue(
                'EVOLUTION-WEATHER-UNKNOWN',
                `${location}.conditions.weather`,
                `Evolution outcome "${outcome.targetFormKey}" requires weather "${state}" which no admitted zone produces.`,
                [...knownWeather].sort(compareRecordIds),
                state,
              ),
            );
          }
        }
        const zoneCondition = conditionOf(outcome, 'zone');
        const timeCondition = conditionOf(outcome, 'time');
        if (zoneCondition && zoneRecords[zoneCondition.zoneId]) {
          const zone = zoneRecords[zoneCondition.zoneId]!;
          const allowedStates = new Set(Object.values(zone.weatherCycle));
          for (const state of condition.states) {
            if (!allowedStates.has(state)) {
              issues.push(
                validationIssue(
                  'EVOLUTION-WEATHER-ZONE',
                  `${location}.conditions.weather`,
                  `Evolution outcome "${outcome.targetFormKey}" requires weather "${state}" outside zone "${zone.id}"'s cycle.`,
                  [...allowedStates].sort(compareRecordIds),
                  state,
                ),
              );
            }
          }
        }
        if (timeCondition) {
          const phases = timeCondition.phases;
          const possible = Object.values(zoneRecords).some((zone) => {
            if (zoneCondition && zone.id !== zoneCondition.zoneId) return false;
            return phases.some((phase) =>
              condition.states.includes(zone.weatherCycle[phase]),
            );
          });
          if (!possible) {
            issues.push(
              validationIssue(
                'EVOLUTION-WEATHER-IMPOSSIBLE',
                `${location}.conditions.weather`,
                `Evolution outcome "${outcome.targetFormKey}" has no zone and time phase that produces its required weather.`,
                condition.states,
                phases,
              ),
            );
          }
        }
        break;
      }
      case 'stat-compare':
        break;
      case 'party':
        if (
          (condition.requirement.kind === 'species' ||
            condition.requirement.kind === 'leader') &&
          speciesRecords[condition.requirement.speciesId] === undefined
        ) {
          issues.push(
            validationIssue(
              'EVOLUTION-PARTY-UNKNOWN',
              `${location}.conditions.party`,
              `Evolution outcome "${outcome.targetFormKey}" requires party species "${condition.requirement.speciesId}" which is not admitted.`,
              'an admitted species id',
              condition.requirement.speciesId,
            ),
          );
        }
        break;
      case 'nature':
        for (const nature of condition.natures) {
          if (natureRecords[nature] === undefined) {
            issues.push(
              validationIssue(
                'EVOLUTION-NATURE-UNKNOWN',
                `${location}.conditions.nature`,
                `Evolution outcome "${outcome.targetFormKey}" requires nature "${nature}" which is not admitted.`,
                Object.keys(natureRecords).sort(compareRecordIds),
                nature,
              ),
            );
          }
        }
        break;
      case 'coins':
        checkItem(condition.itemId, `${location}.conditions.coins`, false);
        break;
      case 'damage-taken':
        if (zoneRecords[condition.zoneId] === undefined) {
          issues.push(
            validationIssue(
              'EVOLUTION-ZONE-UNKNOWN',
              `${location}.conditions.damage-taken`,
              `Evolution outcome "${outcome.targetFormKey}" names damage site zone "${condition.zoneId}" which is not admitted.`,
              'an admitted zone id',
              condition.zoneId,
            ),
          );
        }
        break;
      case 'defeated-species':
        if (speciesRecords[condition.speciesId] === undefined) {
          issues.push(
            validationIssue(
              'EVOLUTION-SPECIES-UNKNOWN',
              `${location}.conditions.defeated-species`,
              `Evolution outcome "${outcome.targetFormKey}" counts defeats of unknown species "${condition.speciesId}".`,
              'an admitted species id',
              condition.speciesId,
            ),
          );
        }
        break;
      case 'ability':
        if (abilityRecords[condition.abilityId] === undefined) {
          issues.push(
            validationIssue(
              'EVOLUTION-ABILITY-UNKNOWN',
              `${location}.conditions.ability`,
              `Evolution outcome "${outcome.targetFormKey}" tests ability "${condition.abilityId}" which is not admitted.`,
              'an admitted ability id',
              condition.abilityId,
            ),
          );
        }
        break;
      default:
        break;
    }
  }

  if (outcome.choiceGroup) {
    for (const option of outcome.choiceGroup.options) {
      if (formRecords[option] === undefined) {
        issues.push(
          validationIssue(
            'EVOLUTION-CHOICE-FORM-UNKNOWN',
            `${location}.choiceGroup.options`,
            `Choice group "${outcome.choiceGroup.id}" names form "${option}" which is not admitted.`,
            'an admitted form key',
            option,
          ),
        );
      }
    }
    if (!outcome.choiceGroup.options.includes(outcome.targetFormKey)) {
      issues.push(
        validationIssue(
          'EVOLUTION-CHOICE-GROUP',
          `${location}.choiceGroup.options`,
          `Choice group "${outcome.choiceGroup.id}" does not include its own target form "${outcome.targetFormKey}".`,
          outcome.choiceGroup.options,
          outcome.targetFormKey,
        ),
      );
    }
  }
}

function validateSpecialRules(
  outcomesByTarget: ReadonlyMap<string, EvolutionOutcome>,
  designForms: FormsDesignFile,
  speciesRecords: Record<string, SpeciesRecord>,
  issues: ValidationIssue[],
): void {
  const outcomeFor = (target: string): EvolutionOutcome | undefined =>
    outcomesByTarget.get(target);
  const requireSpecial = (
    target: string,
    description: string,
    predicate: (outcome: EvolutionOutcome) => boolean,
  ): void => {
    const outcome = outcomeFor(target);
    if (outcome === undefined) return;
    if (!predicate(outcome)) {
      issues.push(
        validationIssue(
          'EVOLUTION-SPECIAL-CONDITION',
          `design/evolutions.json.records.${outcome.id}.conditions`,
          `Evolution outcome "${target}" does not encode the accepted special condition: ${description}.`,
          description,
          outcome.designText,
        ),
      );
    }
  };
  const hasKnownMove = (target: string, moveId: string): void =>
    requireSpecial(target, `knows ${moveId}`, (outcome) =>
      conditionsOf(outcome, 'known-move').some((condition) => condition.moveId === moveId),
    );
  const hasItem = (target: string, itemId: string): void =>
    requireSpecial(target, `uses ${itemId}`, (outcome) =>
      outcome.itemUse?.itemId === itemId && outcome.itemUse.consumed === true,
    );

  hasKnownMove('hydrapple', 'dragon-pulse');
  hasKnownMove('malamar', 'topsy-turvy');
  hasKnownMove('annihilape', 'rage-fist');
  hasKnownMove('wyrdeer', 'psyshield-bash');
  hasKnownMove('overqwil', 'barb-barrage');
  hasItem('milotic', 'prism-scale');
  hasItem('alcremie', 'strawberry-sweet');
  hasItem('ursaluna', 'peat-block');
  hasItem('gholdengo', 'gimmighoul-coin');
  hasItem('escavalier', 'linking-cord');
  hasItem('accelgor', 'linking-cord');
  hasItem('shedinja', 'poke-ball');
  requireSpecial('basculegion', '294 recoil damage', (outcome) =>
    conditionsOf(outcome, 'recoil-damage').some((condition) => condition.minimum >= 294),
  );
  requireSpecial('runerigus', '49 damage at the Written Stair in Wayfarer Ruins', (outcome) =>
    conditionsOf(outcome, 'damage-taken').some(
      (condition) =>
        condition.minimum >= 49 &&
        condition.zoneId === 'wayfarer' &&
        condition.site === 'written-stair',
    ),
  );
  requireSpecial('gholdengo', '999 Gimmighoul Coins', (outcome) =>
    conditionsOf(outcome, 'coins').some(
      (condition) => condition.minimum >= 999 && condition.itemId === 'gimmighoul-coin',
    ),
  );
  requireSpecial('escavalier', 'Shelmet in the party', (outcome) =>
    conditionsOf(outcome, 'party').some(
      (condition) =>
        condition.requirement.kind === 'species' &&
        condition.requirement.speciesId === 'shelmet',
    ),
  );
  requireSpecial('accelgor', 'Karrablast in the party', (outcome) =>
    conditionsOf(outcome, 'party').some(
      (condition) =>
        condition.requirement.kind === 'species' &&
        condition.requirement.speciesId === 'karrablast',
    ),
  );
  requireSpecial('shedinja', 'Shedinja extra instance conditions', (outcome) =>
    outcome.method === 'special' &&
    outcome.sourceFormKey === 'nincada' &&
    conditionsOf(outcome, 'party').some(
      (condition) => condition.requirement.kind === 'free-slot',
    ) &&
    conditionsOf(outcome, 'level').some((condition) => condition.level === 20),
  );
  requireSpecial('sirfetchd', '3 critical hits in one battle', (outcome) =>
    conditionsOf(outcome, 'critical-hits').some(
      (condition) => condition.count === 3 && condition.inOneBattle === true,
    ),
  );
  requireSpecial('sylveon', 'friendship 160 while knowing a Fairy-type move', (outcome) =>
    conditionsOf(outcome, 'friendship').some((condition) => condition.minimum >= 160) &&
    conditionsOf(outcome, 'known-move-type').some(
      (condition) => condition.typeId === 'fairy',
    ),
  );
  requireSpecial('lycanroc', 'Midday without Own Tempo in the day', (outcome) =>
    conditionsOf(outcome, 'ability').some(
      (condition) => condition.abilityId === 'own-tempo' && condition.present === false,
    ) &&
    conditionsOf(outcome, 'time').some((condition) => condition.phases.includes('day')),
  );
  requireSpecial('lycanroc-midnight', 'Midnight without Own Tempo at night', (outcome) =>
    conditionsOf(outcome, 'ability').some(
      (condition) => condition.abilityId === 'own-tempo' && condition.present === false,
    ) &&
    conditionsOf(outcome, 'time').some((condition) => condition.phases.includes('night')),
  );
  requireSpecial('lycanroc-dusk', 'Dusk with Own Tempo at dusk', (outcome) =>
    conditionsOf(outcome, 'ability').some(
      (condition) => condition.abilityId === 'own-tempo' && condition.present === true,
    ) &&
    conditionsOf(outcome, 'time').some((condition) => condition.phases.includes('dusk')),
  );

  // Player choice groups: every option must be the target of an outcome in the
  // same group, and all members must share the options.
  const groups = new Map<string, EvolutionOutcome[]>();
  for (const outcome of outcomesByTarget.values()) {
    if (!outcome.choiceGroup) continue;
    const group = groups.get(outcome.choiceGroup.id) ?? [];
    group.push(outcome);
    groups.set(outcome.choiceGroup.id, group);
  }
  for (const [groupId, members] of groups) {
    const optionSet = new Set(members[0]!.choiceGroup!.options);
    for (const option of optionSet) {
      if (!members.some((member) => member.targetFormKey === option)) {
        issues.push(
          validationIssue(
            'EVOLUTION-CHOICE-GROUP',
            'design/evolutions.json.records',
            `Choice group "${groupId}" names option "${option}" without a matching evolution outcome.`,
            [...optionSet].sort(compareRecordIds),
            option,
          ),
        );
      }
    }
    for (const member of members) {
      const memberOptions = [...member.choiceGroup!.options].sort(compareRecordIds);
      const expectedOptions = [...optionSet].sort(compareRecordIds);
      if (
        memberOptions.length !== expectedOptions.length ||
        memberOptions.some((option, index) => option !== expectedOptions[index])
      ) {
        issues.push(
          validationIssue(
            'EVOLUTION-CHOICE-GROUP',
            `design/evolutions.json.records.${member.id}.choiceGroup`,
            `Choice group "${groupId}" members must share one option set.`,
            expectedOptions,
            memberOptions,
          ),
        );
      }
    }
  }

  // Regional Troth zones and the region-zone absence rule.
  for (const rule of designForms.records) {
    if (rule.kind !== 'regional') continue;
    const outcome = outcomeFor(rule.id);
    if (!outcome) continue;
    const zones = conditionsOf(outcome, 'zone').map((condition) => condition.zoneId);
    const expectedZone = REGIONAL_TROTH_ZONES[rule.id];
    if (expectedZone === undefined) {
      if (zones.length > 0) {
        issues.push(
          validationIssue(
            'EVOLUTION-REGIONAL-ZONE',
            `design/evolutions.json.records.${outcome.id}.conditions`,
            `Regional evolution "${rule.id}" has a zone condition but research assigns it no Troth zone.`,
            [],
            zones,
          ),
        );
      }
    } else if (zones.length !== 1 || zones[0] !== expectedZone) {
      issues.push(
        validationIssue(
          'EVOLUTION-REGIONAL-ZONE',
          `design/evolutions.json.records.${outcome.id}.conditions`,
          `Regional evolution "${rule.id}" must require its Troth zone "${expectedZone}".`,
          [expectedZone],
          zones,
        ),
      );
    }
  }

  // Gourgeist keeps Pumpkaboo's size through the Linking Cord.
  for (const target of ['gourgeist', 'gourgeist-small', 'gourgeist-large', 'gourgeist-super']) {
    const outcome = outcomeFor(target);
    if (!outcome) continue;
    const expectedSource =
      target === 'gourgeist' ? 'pumpkaboo' : target.replace('gourgeist', 'pumpkaboo');
    if (outcome.sourceFormKey !== expectedSource) {
      issues.push(
        validationIssue(
          'EVOLUTION-GOURGEIST-PRE-FORM',
          `design/evolutions.json.records.${outcome.id}.sourceFormKey`,
          `Gourgeist outcome "${target}" must preserve Pumpkaboo's pre-evolution size.`,
          expectedSource,
          outcome.sourceFormKey,
        ),
      );
    }
  }

  // The six Legendary/Mythical evolution routes keep their accepted conditions.
  const legendaryConditions: Readonly<Record<string, { description: string; predicate: (outcome: EvolutionOutcome) => boolean }>> = {
    silvally: {
      description: 'friendship 160',
      predicate: (outcome) =>
        conditionsOf(outcome, 'friendship').some((condition) => condition.minimum >= 160),
    },
    cosmoem: {
      description: 'level 43',
      predicate: (outcome) =>
        conditionsOf(outcome, 'level').some((condition) => condition.level === 43),
    },
    solgaleo: {
      description: 'level 53 and the Solgaleo/Lunala choice',
      predicate: (outcome) =>
        conditionsOf(outcome, 'level').some((condition) => condition.level === 53) &&
        outcome.choiceGroup?.options.includes('solgaleo') === true &&
        outcome.choiceGroup.options.includes('lunala'),
    },
    lunala: {
      description: 'level 53 and the Solgaleo/Lunala choice',
      predicate: (outcome) =>
        conditionsOf(outcome, 'level').some((condition) => condition.level === 53) &&
        outcome.choiceGroup?.options.includes('solgaleo') === true &&
        outcome.choiceGroup.options.includes('lunala'),
    },
    urshifu: {
      description: 'Scroll of Darkness',
      predicate: (outcome) =>
        outcome.itemUse?.itemId === 'scroll-of-darkness' && outcome.itemUse.consumed === true,
    },
    'urshifu-rapid-strike': {
      description: 'Scroll of Waters',
      predicate: (outcome) =>
        outcome.itemUse?.itemId === 'scroll-of-waters' && outcome.itemUse.consumed === true,
    },
    melmetal: {
      description: 'Meltan Candy',
      predicate: (outcome) =>
        outcome.itemUse?.itemId === 'meltan-candy' && outcome.itemUse.consumed === true,
    },
  };
  for (const [target, expected] of Object.entries(legendaryConditions)) {
    const outcome = outcomeFor(target);
    if (!outcome) continue;
    if (!expected.predicate(outcome)) {
      issues.push(
        validationIssue(
          'EVOLUTION-SPECIAL-CONDITION',
          `design/evolutions.json.records.${outcome.id}.conditions`,
          `Unique-species evolution "${target}" does not encode the accepted route condition: ${expected.description}.`,
          expected.description,
          outcome.designText,
        ),
      );
    }
  }

  // Choice group membership for Cosmoem and Burmy.
  requireSpecial('solgaleo', 'Solgaleo/Lunala choice group', (outcome) =>
    outcome.choiceGroup?.id === 'cosmoem-level-53',
  );
  requireSpecial('lunala', 'Solgaleo/Lunala choice group', (outcome) =>
    outcome.choiceGroup?.id === 'cosmoem-level-53',
  );
  for (const target of ['wormadam', 'wormadam-sandy', 'wormadam-trash']) {
    requireSpecial(target, 'Plant/Sandy/Trash cloak choice for a female Burmy', (outcome) =>
      outcome.choiceGroup?.id === 'burmy-level-20-cloak' &&
      conditionsOf(outcome, 'gender').some((condition) => condition.gender === 'female'),
    );
  }

  // Unique species form: every outcome targeting one of their forms must carry
  // the fills-if-free rule; no other outcome may carry it.
  const formRuleByKey = new Map(designForms.records.map((rule) => [rule.id, rule] as const));
  for (const outcome of outcomesByTarget.values()) {
    const rule = formRuleByKey.get(outcome.targetFormKey);
    if (!rule) continue;
    const species = speciesRecords[rule.speciesId];
    const isUnique = species !== undefined && (species.isLegendary || species.isMythical);
    if (isUnique && outcome.uniqueSlotRule !== 'fills-if-free') {
      issues.push(
        validationIssue(
          'EVOLUTION-UNIQUE-SLOT-RULE',
          `design/evolutions.json.records.${outcome.id}.uniqueSlotRule`,
          `Evolution into unique species "${rule.speciesId}" must fill its unique slot only when free.`,
          'fills-if-free',
          outcome.uniqueSlotRule,
        ),
      );
    }
    if (!isUnique && outcome.uniqueSlotRule !== undefined) {
      issues.push(
        validationIssue(
          'EVOLUTION-UNIQUE-SLOT-RULE',
          `design/evolutions.json.records.${outcome.id}.uniqueSlotRule`,
          `Evolution outcome "${outcome.targetFormKey}" targets a non-unique species and cannot claim a unique slot rule.`,
          undefined,
          outcome.uniqueSlotRule,
        ),
      );
    }
  }
}

function detectCycles(
  outcomes: readonly EvolutionOutcome[],
  issues: ValidationIssue[],
): void {
  const adjacency = new Map<string, { target: string; outcomeId: string }[]>();
  for (const outcome of outcomes) {
    const bucket = adjacency.get(outcome.sourceFormKey) ?? [];
    bucket.push({ target: outcome.targetFormKey, outcomeId: outcome.id });
    adjacency.set(outcome.sourceFormKey, bucket);
  }
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];
  const reported = new Set<string>();
  const visit = (node: string): void => {
    state.set(node, 'visiting');
    stack.push(node);
    for (const edge of adjacency.get(node) ?? []) {
      const nextState = state.get(edge.target);
      if (nextState === 'visiting') {
        if (!reported.has(edge.outcomeId)) {
          reported.add(edge.outcomeId);
          issues.push(
            validationIssue(
              'EVOLUTION-CYCLE',
              `design/evolutions.json.records.${edge.outcomeId}`,
              `The design evolution graph has a cycle through "${edge.target}".`,
              'an acyclic evolution graph',
              [...stack, edge.target],
            ),
          );
        }
      } else if (nextState === undefined) {
        visit(edge.target);
      }
    }
    stack.pop();
    state.set(node, 'done');
  };
  for (const node of [...adjacency.keys()].sort(compareRecordIds)) {
    if (state.get(node) === undefined) visit(node);
  }
}

function validateRoutes(
  outcomesByTarget: ReadonlyMap<string, EvolutionOutcome>,
  designForms: FormsDesignFile,
  formRecords: Record<string, FormRecord>,
  speciesRecords: Record<string, SpeciesRecord>,
  wildEntryRecords: Record<string, WildEntryRecord>,
  economyRecords: Record<string, ItemEconomyRecord>,
  issues: ValidationIssue[],
): void {
  const itemObtainable = (itemId: string): boolean =>
    economyRecords[itemId]?.obtainable === true;
  const wildForms = new Set(Object.values(wildEntryRecords).map((entry) => entry.formKey));
  const rulesByKey = new Map(designForms.records.map((rule) => [rule.id, rule] as const));
  const formChangeItems = new Map<string, readonly string[]>();
  for (const rule of designForms.records) {
    if (rule.acquisition.kind === 'form-change') {
      formChangeItems.set(rule.id, rule.acquisition.itemIds);
    }
  }
  const reachable = new Set<string>();
  for (const formKey of wildForms) {
    if (formRecords[formKey]) reachable.add(formKey);
  }
  for (const rule of designForms.records) {
    if (rule.acquisition.kind !== 'quest') continue;
    if (outcomesByTarget.has(rule.id)) continue;
    reachable.add(rule.id);
  }

  const outcomeIsSatisfiable = (outcome: EvolutionOutcome): boolean => {
    if (outcome.itemUse && !itemObtainable(outcome.itemUse.itemId)) return false;
    for (const condition of outcome.conditions) {
      if (condition.kind === 'coins' && !itemObtainable(condition.itemId)) return false;
    }
    return true;
  };

  let changed = true;
  while (changed) {
    changed = false;
    for (const outcome of outcomesByTarget.values()) {
      if (reachable.has(outcome.targetFormKey)) continue;
      if (!reachable.has(outcome.sourceFormKey)) continue;
      if (!outcomeIsSatisfiable(outcome)) continue;
      reachable.add(outcome.targetFormKey);
      changed = true;
    }
    for (const rule of designForms.records) {
      if (reachable.has(rule.id)) continue;
      if (rule.acquisition.kind === 'form-change') {
        const items = formChangeItems.get(rule.id) ?? [];
        const defaultForm = speciesRecords[rule.speciesId]?.defaultFormKey;
        if (
          defaultForm !== undefined &&
          reachable.has(defaultForm) &&
          items.every((itemId) => itemObtainable(itemId))
        ) {
          reachable.add(rule.id);
          changed = true;
        }
      } else if (rule.kind === 'battle' && rule.battleForm) {
        if (reachable.has(rule.battleForm.baseFormKey)) {
          reachable.add(rule.id);
          changed = true;
        }
      }
    }
  }

  for (const rule of designForms.records) {
    const location = `design/forms.json.records.${rule.id}`;
    const species = speciesRecords[rule.speciesId];
    const isUnique = species !== undefined && (species.isLegendary || species.isMythical);
    const isEvolutionTarget = outcomesByTarget.has(rule.id);
    if (rule.kind !== 'battle' && !reachable.has(rule.id)) {
      issues.push(
        validationIssue(
          'EVOLUTION-ROUTE-MISSING',
          location,
          `Form "${rule.id}" has no offline acquisition route from shipped content.`,
          'an offline route',
          undefined,
        ),
      );
    }
    if (rule.kind === 'persistent' && !reachable.has(rule.id)) {
      issues.push(
        validationIssue(
          'EVOLUTION-ROUTE-PERSISTENT',
          location,
          `Admitted persistent form "${rule.id}" has no offline route.`,
          'an offline route',
          undefined,
        ),
      );
    }
    if (rule.acquisition.kind === 'wild' && !wildForms.has(rule.id)) {
      issues.push(
        validationIssue(
          'EVOLUTION-ROUTE-CLASS',
          location,
          `Form "${rule.id}" is marked wild-acquired but has no wild entry.`,
          'a wild entry for this form',
          undefined,
        ),
      );
    }
    if (rule.acquisition.kind !== 'wild' && wildForms.has(rule.id)) {
      issues.push(
        validationIssue(
          'EVOLUTION-ROUTE-CLASS',
          location,
          `Form "${rule.id}" has a wild entry but is not marked wild-acquired.`,
          'wild acquisition',
          rule.acquisition.kind,
        ),
      );
    }
    if (rule.acquisition.kind === 'evolution' && !isEvolutionTarget) {
      issues.push(
        validationIssue(
          'EVOLUTION-ROUTE-CLASS',
          location,
          `Evolution-acquisition form "${rule.id}" has no design evolution outcome.`,
          'an evolution outcome targeting this form',
          undefined,
        ),
      );
    }
    if (rule.acquisition.kind === 'quest') {
      if (!isUnique) {
        issues.push(
          validationIssue(
            'EVOLUTION-ROUTE-QUEST',
            location,
            `Quest-acquired form "${rule.id}" belongs to a non-unique species.`,
            'a Legendary or Mythical species',
            species?.id,
          ),
        );
      }
      if (!isEvolutionTarget && rule.kind === 'regional' && rule.perSaveAlternative === undefined) {
        issues.push(
          validationIssue(
            'EVOLUTION-ROUTE-QUEST',
            location,
            `Quest-acquired regional form "${rule.id}" is not a per-save choice against its base form.`,
            'a per-save alternative',
            undefined,
          ),
        );
      }
    }
    if (rule.kind === 'battle') {
      if (rule.battleForm && !reachable.has(rule.battleForm.baseFormKey)) {
        issues.push(
          validationIssue(
            'EVOLUTION-ROUTE-BATTLE',
            location,
            `Battle form "${rule.id}" has an unreachable base form.`,
            'a reachable base form',
            rule.battleForm.baseFormKey,
          ),
        );
      }
    }
    if (rule.acquisition.kind === 'form-change') {
      const items = formChangeItems.get(rule.id) ?? [];
      for (const itemId of items) {
        if (!itemObtainable(itemId)) {
          issues.push(
            validationIssue(
              'EVOLUTION-ROUTE-ITEM',
              location,
              `Form-change form "${rule.id}" needs item "${itemId}" which has no offline obtain route.`,
              'an obtainable item',
              itemId,
            ),
          );
        }
      }
    }
  }

  for (const [speciesId, species] of Object.entries(speciesRecords).sort(([left], [right]) =>
    compareRecordIds(left, right),
  )) {
    if (!reachable.has(species.defaultFormKey)) {
      issues.push(
        validationIssue(
          'EVOLUTION-ROUTE-SPECIES',
          `canonical/species.records.${speciesId}.defaultFormKey`,
          `Species "${speciesId}" has no offline route to its default form "${species.defaultFormKey}".`,
          'an offline route',
          species.defaultFormKey,
        ),
      );
    }
    if (species.isLegendary || species.isMythical) {
      const defaultRule = rulesByKey.get(species.defaultFormKey);
      if (defaultRule?.acquisition.kind !== 'quest') {
        issues.push(
          validationIssue(
            'EVOLUTION-ROUTE-QUEST',
            `design/forms.json.records.${species.defaultFormKey}.acquisition`,
            `Legendary/Mythical species "${speciesId}" must be quest-routed through its default form.`,
            'quest',
            defaultRule?.acquisition.kind,
          ),
        );
      }
    }
  }
}

export function validateEvolutionFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designEvolutions: EvolutionsDesignFile | null,
  canonicalFacts: CanonicalEvolutionFactsFile | null,
  designForms: FormsDesignFile | null,
  designItems: ItemsDesignFile | null,
  issues: ValidationIssue[],
): void {
  if (!designEvolutions || !designForms) return;
  const formRecords = (families.get(FORM_FAMILY_ID)?.records ?? {}) as Record<string, FormRecord>;
  const speciesRecords = (families.get(SPECIES_FAMILY_ID)?.records ?? {}) as Record<
    string,
    SpeciesRecord
  >;
  const moveRecords = (families.get(MOVE_FAMILY_ID)?.records ?? {}) as Record<string, MoveRecord>;
  const abilityRecords = (families.get(ABILITY_FAMILY_ID)?.records ?? {}) as Record<
    string,
    AbilityRecord
  >;
  const itemRecords = (families.get(ITEM_FAMILY_ID)?.records ?? {}) as Record<string, ItemRecord>;
  const economyRecords = (families.get(ITEM_ECONOMY_FAMILY_ID)?.records ?? {}) as Record<
    string,
    ItemEconomyRecord
  >;
  const zoneRecords = (families.get(ZONE_FAMILY_ID)?.records ?? {}) as Record<string, ZoneRecord>;
  const natureRecords = (families.get(BASE_TABLE_FAMILY_IDS.natures)?.records ?? {}) as Record<
    string,
    Nature
  >;
  const wildEntryRecords = (families.get(WILD_ENTRY_FAMILY_ID)?.records ?? {}) as Record<
    string,
    WildEntryRecord
  >;
  const graphRecords = families.get(EVOLUTION_GRAPH_FAMILY_ID)?.records ?? {};
  const designItemsById = new Map(
    (designItems?.records ?? []).map((entry) => [entry.id, entry] as const),
  );
  const outcomesByTarget = new Map<string, EvolutionOutcome>();
  const seenTargets = new Map<string, string>();
  for (const outcome of designEvolutions.records) {
    const duplicate = seenTargets.get(outcome.targetFormKey);
    if (duplicate !== undefined) {
      issues.push(
        validationIssue(
          'EVOLUTION-DUPLICATE-TARGET',
          `design/evolutions.json.records.${outcome.id}`,
          `Target form "${outcome.targetFormKey}" already has evolution outcome "${duplicate}".`,
          'one outcome per target form',
          duplicate,
        ),
      );
    } else {
      seenTargets.set(outcome.targetFormKey, outcome.id);
      outcomesByTarget.set(outcome.targetFormKey, outcome);
    }
  }

  for (const outcome of designEvolutions.records) {
    const location = `design/evolutions.json.records.${outcome.id}`;
    validateOfflineConditions(outcome, location, issues);
    validateReferences(
      outcome,
      location,
      formRecords,
      moveRecords,
      abilityRecords,
      itemRecords,
      designItemsById,
      zoneRecords,
      natureRecords,
      speciesRecords,
      (itemId) => economyRecords[itemId]?.obtainable === true,
      issues,
    );
  }

  validateExpectedOutcomeSet(
    designEvolutions,
    canonicalFacts,
    designForms,
    formRecords,
    speciesRecords,
    graphRecords,
    issues,
    outcomesByTarget,
  );
  validateCanonicalGraph(canonicalFacts, graphRecords, formRecords, issues);
  detectCycles(designEvolutions.records, issues);
  validateSpecialRules(outcomesByTarget, designForms, speciesRecords, issues);
  validateRoutes(
    outcomesByTarget,
    designForms,
    formRecords,
    speciesRecords,
    wildEntryRecords,
    economyRecords,
    issues,
  );
}
