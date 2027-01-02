import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  ABILITY_FAMILY_ID,
  BASE_TABLE_FAMILY_IDS,
  EVOLUTION_FAMILY_ID,
  FORM_FAMILY_ID,
  GYMS_FAMILY_ID,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_FAMILY_ID,
  LEAGUE_FAMILY_ID,
  LEAGUE_OPPONENT_SCHEDULE,
  LEAGUE_SCHEMA_VERSION,
  LEARNSET_FAMILY_ID,
  MAPS_FAMILY_ID,
  MOVE_FAMILY_ID,
  QUEST_FAMILY_IDS,
  SPECIES_FAMILY_ID,
  ZONE_FAMILY_ID,
  interactionSchema,
  isLeagueOpponentCategory,
  leagueRecordSchema,
  validationIssue,
  type Interaction,
  type LeagueRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import {
  asRecord,
  recordsOf,
  type FamilyRecords,
  type RawRecord,
} from './familyRecords';
import { targetMatchesSite } from './gyms';
import { isOrdinarySpecies, legalAtLevel } from './rosterLegality';

const LEAGUE_DESIGN_FILE = 'design/league.json';

/** The accepted #40 field-lead story battle: six at 46-48 with the ace last. */
export const FIELD_LEAD_TEAM_SIZE = 6;
export const FIELD_LEAD_MIN_LEVEL = 46;
export const FIELD_LEAD_MAX_LEVEL = 48;
export const FIELD_LEAD_ACE_LEVEL = 48;

const leagueDesignFileSchema = z.strictObject({
  family: z.literal(LEAGUE_FAMILY_ID),
  schemaVersion: z.literal(LEAGUE_SCHEMA_VERSION),
  records: z.array(leagueRecordSchema),
});

function readLeagueDesignFile(
  contentDir: string,
  issues: ValidationIssue[],
): z.infer<typeof leagueDesignFileSchema> | null {
  const relative = LEAGUE_DESIGN_FILE;
  const filePath = path.join(contentDir, relative);
  if (!existsSync(filePath)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    issues.push(
      validationIssue('LEAGUE-SCHEMA', relative, 'The file is not valid JSON.'),
    );
    return null;
  }
  const parsed = leagueDesignFileSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push(
        validationIssue(
          'LEAGUE-SCHEMA',
          [relative, ...issue.path.map(String)].join('.'),
          issue.message,
        ),
      );
    }
    return null;
  }
  return parsed.data;
}

/**
 * Whether a League member may know a move. The accepted #40 review rule
 * (#17's `legal_moves()`) accepts every latest-generation learnset method —
 * level-up, machine, tutor, egg — without level-gating, so a Champion-level
 * roster may carry its accepted TM moves. Moves absent from the form's
 * canonical learnset fail.
 */
export function knownLeagueLearnsetMove(
  forms: Record<string, RawRecord>,
  learnsets: Record<string, RawRecord>,
  member: LeagueRecord['roster'][number],
  moveId: string,
): boolean {
  const form = forms[member.formKey];
  if (form === undefined) return false;
  const learnsetId =
    typeof form['learnsetId'] === 'string' ? form['learnsetId'] : member.formKey;
  const learnset = learnsets[learnsetId];
  if (learnset === undefined) return false;
  const entries = Array.isArray(learnset['entries'])
    ? (learnset['entries'] as unknown[])
    : [];
  for (const rawEntry of entries) {
    const entry = asRecord(rawEntry);
    if (entry === null || entry['moveId'] !== moveId) continue;
    const methods = asRecord(entry['methods']);
    if (methods === null) continue;
    if (
      Object.values(methods).some(
        (value) => value === true || typeof value === 'number',
      )
    ) {
      return true;
    }
  }
  return false;
}

function gymSpeciesOwners(
  families: ReadonlyMap<string, FamilyRecords>,
): Map<string, string> {
  const owners = new Map<string, string>();
  for (const [gymId, raw] of Object.entries(
    recordsOf(families, GYMS_FAMILY_ID),
  )) {
    const roster = Array.isArray(raw['roster']) ? (raw['roster'] as unknown[]) : [];
    for (const rawMember of roster) {
      const member = asRecord(rawMember);
      const speciesId = member?.['speciesId'];
      if (typeof speciesId === 'string' && !owners.has(speciesId)) {
        owners.set(speciesId, gymId);
      }
    }
  }
  return owners;
}

function validateLeagueRecord(
  record: LeagueRecord,
  families: ReadonlyMap<string, FamilyRecords>,
  interactions: readonly Interaction[],
  gymSpecies: ReadonlyMap<string, string>,
  issues: ValidationIssue[],
): void {
  const base = `${LEAGUE_DESIGN_FILE}.records.${record.id}`;
  const species = recordsOf(families, SPECIES_FAMILY_ID);
  const forms = recordsOf(families, FORM_FAMILY_ID);
  const learnsets = recordsOf(families, LEARNSET_FAMILY_ID);
  const moves = recordsOf(families, MOVE_FAMILY_ID);
  const abilities = recordsOf(families, ABILITY_FAMILY_ID);
  const natures = recordsOf(families, BASE_TABLE_FAMILY_IDS.natures);
  const items = recordsOf(families, ITEM_FAMILY_ID);
  const economy = recordsOf(families, ITEM_ECONOMY_FAMILY_ID);
  const evolutions = recordsOf(families, EVOLUTION_FAMILY_ID);
  const zones = recordsOf(families, ZONE_FAMILY_ID);
  const casts = recordsOf(families, QUEST_FAMILY_IDS.cast);
  const flags = recordsOf(families, QUEST_FAMILY_IDS.flags);

  const isOpponent = isLeagueOpponentCategory(record.category);
  if (zones[record.zoneId] === undefined) {
    issues.push(
      validationIssue(
        'LEAGUE-ZONE-UNKNOWN',
        `${base}.zoneId`,
        `League record "${record.id}" refers to unknown zone "${record.zoneId}".`,
        'an admitted zone id',
        record.zoneId,
      ),
    );
  }

  const cast = casts[record.castId];
  if (cast === undefined) {
    issues.push(
      validationIssue(
        'LEAGUE-CAST-UNKNOWN',
        `${base}.castId`,
        `League record "${record.id}" refers to unknown cast "${record.castId}".`,
        'an authored cast id',
        record.castId,
      ),
    );
  } else {
    if (
      typeof cast['name'] === 'string' &&
      cast['name'] !== record.trainerName
    ) {
      issues.push(
        validationIssue(
          'LEAGUE-CAST-NAME',
          `${base}.trainerName`,
          `League record "${record.id}" names "${record.trainerName}", but cast "${record.castId}" is "${cast['name']}".`,
          cast['name'],
          record.trainerName,
        ),
      );
    }
    if (isOpponent && cast['kind'] !== 'battle') {
      issues.push(
        validationIssue(
          'LEAGUE-CAST-KIND',
          `${base}.castId`,
          `League opponent "${record.id}" must use a battle-cast entry, found kind "${String(cast['kind'])}".`,
          'battle',
          cast['kind'],
        ),
      );
    }
    if (!isOpponent && cast['kind'] !== 'core') {
      issues.push(
        validationIssue(
          'LEAGUE-CAST-KIND',
          `${base}.castId`,
          `Field-lead record "${record.id}" must use a core-cast entry, found kind "${String(cast['kind'])}".`,
          'core',
          cast['kind'],
        ),
      );
    }
  }

  if (isOpponent) {
    if (record.leagueOrder === undefined) {
      issues.push(
        validationIssue(
          'LEAGUE-ORDER',
          `${base}.leagueOrder`,
          `League opponent "${record.id}" must declare a gauntlet order.`,
          'a League order 1-5',
          null,
        ),
      );
    } else {
      const schedule = LEAGUE_OPPONENT_SCHEDULE.find(
        (entry) => entry.order === record.leagueOrder,
      );
      if (schedule === undefined) {
        issues.push(
          validationIssue(
            'LEAGUE-ORDER',
            `${base}.leagueOrder`,
            `League opponent "${record.id}" uses order ${record.leagueOrder}, which is not in the accepted gauntlet.`,
            LEAGUE_OPPONENT_SCHEDULE.map((entry) => entry.order),
            record.leagueOrder,
          ),
        );
      } else {
        if (schedule.category !== record.category) {
          issues.push(
            validationIssue(
              'LEAGUE-CATEGORY',
              `${base}.category`,
              `League order ${record.leagueOrder} is a ${schedule.category} slot, not "${record.category}".`,
              schedule.category,
              record.category,
            ),
          );
        }
        if (record.roster.length !== schedule.teamSize) {
          issues.push(
            validationIssue(
              'LEAGUE-TEAM-SIZE',
              `${base}.roster`,
              `League ${record.category} "${record.id}" must field ${schedule.teamSize} Pokémon, found ${record.roster.length}.`,
              schedule.teamSize,
              record.roster.length,
            ),
          );
        }
        for (const [index, member] of record.roster.entries()) {
          if (
            member.level < schedule.minLevel ||
            member.level > schedule.maxLevel
          ) {
            issues.push(
              validationIssue(
                'LEAGUE-LEVEL',
                `${base}.roster[${index}].level`,
                `League ${record.category} "${record.id}" member ${index} is level ${member.level}, outside the accepted ${schedule.minLevel}-${schedule.maxLevel}.`,
                `${schedule.minLevel}-${schedule.maxLevel}`,
                member.level,
              ),
            );
          }
        }
        if (schedule.category === 'champion') {
          const lastIndex = record.roster.length - 1;
          const last = record.roster[lastIndex];
          if (last !== undefined && last.level !== schedule.maxLevel) {
            issues.push(
              validationIssue(
                'LEAGUE-ACE-LEVEL',
                `${base}.roster[${lastIndex}].level`,
                `Champion "${record.id}" must close with its ace at level ${schedule.maxLevel}.`,
                schedule.maxLevel,
                last.level,
              ),
            );
          }
          for (const [index, member] of record.roster.entries()) {
            if (index !== lastIndex && member.level === schedule.maxLevel) {
              issues.push(
                validationIssue(
                  'LEAGUE-ACE-LEVEL',
                  `${base}.roster[${index}].level`,
                  `Champion "${record.id}" may field its level ${schedule.maxLevel} ace only in the final slot.`,
                  `one level ${schedule.maxLevel} ace last`,
                  member.level,
                ),
              );
            }
          }
          if (
            !record.roster.some((member) => member.level === schedule.minLevel)
          ) {
            issues.push(
              validationIssue(
                'LEAGUE-LEVEL',
                `${base}.roster`,
                `Champion "${record.id}" must span the accepted levels ${schedule.minLevel}-${schedule.maxLevel}.`,
                `a level ${schedule.minLevel} member`,
                record.roster.map((member) => member.level),
              ),
            );
          }
        }
      }
    }
  } else if (record.leagueOrder !== undefined) {
    issues.push(
      validationIssue(
        'LEAGUE-ORDER',
        `${base}.leagueOrder`,
        `Field-lead record "${record.id}" must not declare a League gauntlet order.`,
        null,
        record.leagueOrder,
      ),
    );
  }

  if (!isOpponent) {
    if (record.roster.length !== FIELD_LEAD_TEAM_SIZE) {
      issues.push(
        validationIssue(
          'LEAGUE-TEAM-SIZE',
          `${base}.roster`,
          `Field-lead "${record.id}" must field ${FIELD_LEAD_TEAM_SIZE} Pokémon, found ${record.roster.length}.`,
          FIELD_LEAD_TEAM_SIZE,
          record.roster.length,
        ),
      );
    }
    for (const [index, member] of record.roster.entries()) {
      if (
        member.level < FIELD_LEAD_MIN_LEVEL ||
        member.level > FIELD_LEAD_MAX_LEVEL
      ) {
        issues.push(
          validationIssue(
            'LEAGUE-LEVEL',
            `${base}.roster[${index}].level`,
            `Field-lead "${record.id}" member ${index} is level ${member.level}, outside the accepted ${FIELD_LEAD_MIN_LEVEL}-${FIELD_LEAD_MAX_LEVEL}.`,
            `${FIELD_LEAD_MIN_LEVEL}-${FIELD_LEAD_MAX_LEVEL}`,
            member.level,
          ),
        );
      }
    }
    const lastIndex = record.roster.length - 1;
    const last = record.roster[lastIndex];
    if (last !== undefined && last.level !== FIELD_LEAD_ACE_LEVEL) {
      issues.push(
        validationIssue(
          'LEAGUE-ACE-LEVEL',
          `${base}.roster[${lastIndex}].level`,
          `Field-lead "${record.id}" must close with its ace at level ${FIELD_LEAD_ACE_LEVEL}.`,
          FIELD_LEAD_ACE_LEVEL,
          last.level,
        ),
      );
    }
    if (!record.roster.some((member) => member.level === FIELD_LEAD_MIN_LEVEL)) {
      issues.push(
        validationIssue(
          'LEAGUE-LEVEL',
          `${base}.roster`,
          `Field-lead "${record.id}" must span the accepted levels ${FIELD_LEAD_MIN_LEVEL}-${FIELD_LEAD_MAX_LEVEL}.`,
          `a level ${FIELD_LEAD_MIN_LEVEL} member`,
          record.roster.map((member) => member.level),
        ),
      );
    }
  }

  const expectedFlag = `${isOpponent ? 'world.league' : 'world.field-lead'}.${record.id}.won`;
  if (record.winFlag !== expectedFlag) {
    issues.push(
      validationIssue(
        'LEAGUE-WIN-FLAG',
        `${base}.winFlag`,
        `League record "${record.id}" must record its win at "${expectedFlag}", found "${record.winFlag}".`,
        expectedFlag,
        record.winFlag,
      ),
    );
  }
  const flag = flags[record.winFlag];
  if (flag === undefined) {
    issues.push(
      validationIssue(
        'LEAGUE-WIN-FLAG',
        `${base}.winFlag`,
        `League win flag "${record.winFlag}" is not declared in flags.json.`,
        'a declared flag id',
        record.winFlag,
      ),
    );
  } else {
    if (flag['owner'] !== 'world') {
      issues.push(
        validationIssue(
          'LEAGUE-WIN-FLAG',
          `${base}.winFlag`,
          `League win flag "${record.winFlag}" must be owned by world, not "${String(flag['owner'])}".`,
          'world',
          flag['owner'],
        ),
      );
    }
    if (flag['refreshOnRest'] === true) {
      issues.push(
        validationIssue(
          'LEAGUE-WIN-FLAG',
          `${base}.winFlag`,
          `League win flag "${record.winFlag}" must persist across rests so a win never rematches.`,
          'no refreshOnRest',
          true,
        ),
      );
    }
    if (flag['initial'] === true) {
      issues.push(
        validationIssue(
          'LEAGUE-WIN-FLAG',
          `${base}.winFlag`,
          `League win flag "${record.winFlag}" must start false so the battle is available.`,
          false,
          true,
        ),
      );
    }
  }

  const seenSpecies = new Set<string>();
  record.roster.forEach((member, index) => {
    const location = `${base}.roster[${index}]`;
    const memberSpecies = species[member.speciesId];
    if (memberSpecies === undefined) {
      issues.push(
        validationIssue(
          'LEAGUE-SPECIES-UNKNOWN',
          `${location}.speciesId`,
          `League record "${record.id}" member ${index} uses unknown species "${member.speciesId}".`,
          'an admitted species id',
          member.speciesId,
        ),
      );
    } else {
      if (seenSpecies.has(member.speciesId)) {
        issues.push(
          validationIssue(
            'LEAGUE-SPECIES-DUPLICATE',
            `${location}.speciesId`,
            `League record "${record.id}" uses species "${member.speciesId}" more than once.`,
            'no repeated species within a League team',
            member.speciesId,
          ),
        );
      }
      seenSpecies.add(member.speciesId);
      if (!isOrdinarySpecies(memberSpecies)) {
        issues.push(
          validationIssue(
            'LEAGUE-SPECIES-NON-ORDINARY',
            `${location}.speciesId`,
            `League member "${member.speciesId}" is not an ordinary species.`,
            'an ordinary species',
            member.speciesId,
          ),
        );
      }
      const defaultForm = memberSpecies['defaultFormKey'];
      if (
        typeof defaultForm !== 'string' ||
        defaultForm !== member.formKey
      ) {
        issues.push(
          validationIssue(
            'LEAGUE-SPECIES-FORM',
            `${location}.formKey`,
            `League member "${member.speciesId}" must use its default form "${String(defaultForm)}".`,
            defaultForm ?? 'a default form',
            member.formKey,
          ),
        );
      }
      if (!legalAtLevel(evolutions, member.speciesId, member.level)) {
        issues.push(
          validationIssue(
            'LEAGUE-SPECIES-ILLEGAL-LEVEL',
            `${location}.speciesId`,
            `League member "${member.speciesId}" cannot be obtained by level ${member.level}.`,
            `legal at level ${member.level}`,
            member.speciesId,
          ),
        );
      }
      const gymOwner = gymSpecies.get(member.speciesId);
      if (gymOwner !== undefined) {
        issues.push(
          validationIssue(
            'LEAGUE-SPECIES-SHARED',
            `${location}.speciesId`,
            `League member "${member.speciesId}" is already fielded by gym "${gymOwner}"; gym and League teams share no species.`,
            'a species not fielded by any gym',
            gymOwner,
          ),
        );
      }
    }
    const form = forms[member.formKey];
    if (form === undefined) {
      issues.push(
        validationIssue(
          'LEAGUE-FORM-UNKNOWN',
          `${location}.formKey`,
          `League record "${record.id}" member ${index} uses unknown form "${member.formKey}".`,
          'an admitted form key',
          member.formKey,
        ),
      );
    } else if (form['speciesId'] !== member.speciesId) {
      issues.push(
        validationIssue(
          'LEAGUE-FORM-SPECIES',
          `${location}.formKey`,
          `Form "${member.formKey}" belongs to species "${String(form['speciesId'])}", not "${member.speciesId}".`,
          member.speciesId,
          form['speciesId'],
        ),
      );
    }
    if (abilities[member.abilityId] === undefined) {
      issues.push(
        validationIssue(
          'LEAGUE-ABILITY-UNKNOWN',
          `${location}.abilityId`,
          `League record "${record.id}" member ${index} uses unknown ability "${member.abilityId}".`,
          'an admitted ability id',
          member.abilityId,
        ),
      );
    } else {
      const abilitySlots = Array.isArray(form?.['abilitySlots'])
        ? (form['abilitySlots'] as unknown[])
        : [];
      const admitted = abilitySlots.some((slot) => {
        const ability = asRecord(slot);
        return ability?.['abilityId'] === member.abilityId;
      });
      if (!admitted) {
        issues.push(
          validationIssue(
            'LEAGUE-ABILITY-ILLEGAL',
            `${location}.abilityId`,
            `Ability "${member.abilityId}" is not on the ability slots of form "${member.formKey}".`,
            'an ability on the form ability slots',
            member.abilityId,
          ),
        );
      }
    }
    if (natures[member.natureId] === undefined) {
      issues.push(
        validationIssue(
          'LEAGUE-NATURE-UNKNOWN',
          `${location}.natureId`,
          `League record "${record.id}" member ${index} uses unknown nature "${member.natureId}".`,
          'an admitted nature id',
          member.natureId,
        ),
      );
    }
    if (member.heldItemId === undefined) {
      issues.push(
        validationIssue(
          'LEAGUE-ITEM-RULE',
          `${location}.heldItemId`,
          `League record "${record.id}" must give member ${index} its fixed held item.`,
          'a holdable, obtainable item',
          null,
        ),
      );
    } else {
      const heldItem = items[member.heldItemId];
      if (heldItem === undefined) {
        issues.push(
          validationIssue(
            'LEAGUE-ITEM-UNKNOWN',
            `${location}.heldItemId`,
            `League record "${record.id}" member ${index} holds unknown item "${member.heldItemId}".`,
            'an admitted item id',
            member.heldItemId,
          ),
        );
      } else if (heldItem['holdable'] !== true) {
        issues.push(
          validationIssue(
            'LEAGUE-ITEM-ILLEGAL',
            `${location}.heldItemId`,
            `Item "${member.heldItemId}" cannot be held by a Pokémon.`,
            'a holdable item',
            member.heldItemId,
          ),
        );
      } else if (economy[member.heldItemId]?.['obtainable'] !== true) {
        issues.push(
          validationIssue(
            'LEAGUE-ITEM-ILLEGAL',
            `${location}.heldItemId`,
            `Item "${member.heldItemId}" is not obtainable.`,
            'an obtainable item',
            economy[member.heldItemId]?.['obtainable'] ?? null,
          ),
        );
      }
    }
    for (const [moveIndex, moveId] of member.moves.entries()) {
      if (moves[moveId] === undefined) {
        issues.push(
          validationIssue(
            'LEAGUE-MOVE-UNKNOWN',
            `${location}.moves[${moveIndex}]`,
            `League record "${record.id}" member ${index} uses unknown move "${moveId}".`,
            'an admitted move id',
            moveId,
          ),
        );
        continue;
      }
      if (!knownLeagueLearnsetMove(forms, learnsets, member, moveId)) {
        issues.push(
          validationIssue(
            'LEAGUE-MOVE-ILLEGAL',
            `${location}.moves[${moveIndex}]`,
            `Move "${moveId}" is not in the latest learnset for form "${member.formKey}".`,
            'a latest-generation learnset move',
            moveId,
          ),
        );
      }
    }
  });

  const rosterMoves = new Set(
    record.roster.flatMap((member) => member.moves),
  );
  const leadMoves = new Set(record.roster[0]?.moves ?? []);
  const plan = record.ai.plan;
  if (plan.openingMoveId !== undefined && !leadMoves.has(plan.openingMoveId)) {
    issues.push(
      validationIssue(
        'LEAGUE-PLAN-OPENING',
        `${base}.ai.plan.openingMoveId`,
        `Opening move "${plan.openingMoveId}" is not known by the lead Pokémon of "${record.id}".`,
        'a move known by the lead roster member',
        plan.openingMoveId,
      ),
    );
  }
  for (const [moveIndex, moveId] of (
    plan.preferredMoveIds ?? []
  ).entries()) {
    if (!rosterMoves.has(moveId)) {
      issues.push(
        validationIssue(
          'LEAGUE-PLAN-MOVE',
          `${base}.ai.plan.preferredMoveIds[${moveIndex}]`,
          `Preferred move "${moveId}" is not known by any member of "${record.id}".`,
          'a move known by a roster member',
          moveId,
        ),
      );
    }
  }
  for (const [itemIndex, itemId] of (
    plan.healingItemIds ?? []
  ).entries()) {
    const item = items[itemId];
    if (item === undefined) {
      issues.push(
        validationIssue(
          'LEAGUE-PLAN-ITEM',
          `${base}.ai.plan.healingItemIds[${itemIndex}]`,
          `Boss plan healing item "${itemId}" is not an admitted item.`,
          'an admitted item id',
          itemId,
        ),
      );
    } else if (item['consumable'] !== true) {
      issues.push(
        validationIssue(
          'LEAGUE-PLAN-ITEM',
          `${base}.ai.plan.healingItemIds[${itemIndex}]`,
          `Boss plan healing item "${itemId}" is not consumable.`,
          'a consumable item',
          itemId,
        ),
      );
    }
  }
  if (
    plan.healBelowHpFraction !== undefined &&
    (plan.healingItemIds === undefined || plan.healingItemIds.length === 0)
  ) {
    issues.push(
      validationIssue(
        'LEAGUE-PLAN-HEAL',
        `${base}.ai.plan.healBelowHpFraction`,
        'Boss plan heal threshold is set without a healing item.',
        'a non-empty healingItemIds list',
        plan.healingItemIds ?? [],
      ),
    );
  }
  if (
    plan.switchWhenHpBelowFraction !== undefined &&
    record.roster.length < 2
  ) {
    issues.push(
      validationIssue(
        'LEAGUE-PLAN-SWITCH',
        `${base}.ai.plan.switchWhenHpBelowFraction`,
        'Boss plan switch threshold is set but the roster has no bench.',
        'at least two roster members',
        record.roster.length,
      ),
    );
  }
  if (
    plan.switchToPartyIndex !== undefined &&
    plan.switchToPartyIndex >= record.roster.length
  ) {
    issues.push(
      validationIssue(
        'LEAGUE-PLAN-SWITCH',
        `${base}.ai.plan.switchToPartyIndex`,
        `Boss plan switch target ${plan.switchToPartyIndex} is not a roster slot.`,
        `0-${record.roster.length - 1}`,
        plan.switchToPartyIndex,
      ),
    );
  }

  const handlerId = isOpponent ? 'world.league' : 'world.field-lead';
  const bound = interactions.filter(
    (interaction) =>
      interaction.handlerId === handlerId &&
      interaction.event === 'interact' &&
      targetMatchesSite(
        interaction,
        record.zoneId,
        record.subAreaId,
        record.objectId,
      ),
  );
  if (bound.length !== 1) {
    issues.push(
      validationIssue(
        'LEAGUE-BINDING',
        `${base}.objectId`,
        `League record "${record.id}" needs exactly one ${handlerId} interaction at "${record.objectId}", found ${bound.length}.`,
        1,
        bound.length,
      ),
    );
  }
}

export interface LeagueCounts {
  readonly league: number;
}

/**
 * Load and validate the League content family. The same family holds the
 * accepted Elite Four and Champion gauntlet plus the `field-lead` story
 * battle; the M3 League opponent count filters to elite-four/champion.
 */
export function loadLeagueContent(
  contentDir: string,
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): { readonly families: Map<string, FamilyRecords>; readonly counts: LeagueCounts } {
  const design = readLeagueDesignFile(contentDir, issues);
  if (design === null) {
    return { families: new Map(), counts: { league: 0 } };
  }
  const interactions: Interaction[] = [];
  for (const raw of Object.values(
    recordsOf(families, QUEST_FAMILY_IDS.interactions),
  )) {
    const parsed = interactionSchema.safeParse(raw);
    if (parsed.success) interactions.push(parsed.data);
  }
  const gymSpecies = gymSpeciesOwners(families);
  const records: Record<string, RawRecord> = {};
  const orderOwners = new Map<number, string>();
  const castOwners = new Map<string, string>();
  const winFlagOwners = new Map<string, string>();
  const speciesOwners = new Map<string, string>();
  for (const [index, record] of design.records.entries()) {
    if (records[record.id] !== undefined) {
      issues.push(
        validationIssue(
          'LEAGUE-DUPLICATE',
          `${LEAGUE_DESIGN_FILE}.records[${index}].id`,
          `Duplicate League record "${record.id}".`,
          'a unique League record id',
          record.id,
        ),
      );
      continue;
    }
    records[record.id] = record as unknown as RawRecord;
    validateLeagueRecord(record, families, interactions, gymSpecies, issues);
    if (
      isLeagueOpponentCategory(record.category) &&
      record.leagueOrder !== undefined
    ) {
      const owner = orderOwners.get(record.leagueOrder);
      if (owner !== undefined) {
        issues.push(
          validationIssue(
            'LEAGUE-ORDER-DUPLICATE',
            `${LEAGUE_DESIGN_FILE}.records.${record.id}.leagueOrder`,
            `League order ${record.leagueOrder} is already used by "${owner}".`,
            'one League opponent per gauntlet order',
            record.leagueOrder,
          ),
        );
      } else {
        orderOwners.set(record.leagueOrder, record.id);
      }
    }
    const castOwner = castOwners.get(record.castId);
    if (castOwner !== undefined) {
      issues.push(
        validationIssue(
          'LEAGUE-CAST-DUPLICATE',
          `${LEAGUE_DESIGN_FILE}.records.${record.id}.castId`,
          `Cast "${record.castId}" already fields League record "${castOwner}".`,
          'one League record per cast',
          record.castId,
        ),
      );
    } else {
      castOwners.set(record.castId, record.id);
    }
    const flagOwner = winFlagOwners.get(record.winFlag);
    if (flagOwner !== undefined) {
      issues.push(
        validationIssue(
          'LEAGUE-WIN-FLAG-DUPLICATE',
          `${LEAGUE_DESIGN_FILE}.records.${record.id}.winFlag`,
          `League win flag "${record.winFlag}" is already used by "${flagOwner}".`,
          'one League record per win flag',
          record.winFlag,
        ),
      );
    } else {
      winFlagOwners.set(record.winFlag, record.id);
    }
    record.roster.forEach((member, memberIndex) => {
      const owner = speciesOwners.get(member.speciesId);
      if (owner !== undefined && owner !== record.id) {
        issues.push(
          validationIssue(
            'LEAGUE-SPECIES-SHARED',
            `${LEAGUE_DESIGN_FILE}.records.${record.id}.roster[${memberIndex}].speciesId`,
            `League record "${record.id}" shares species "${member.speciesId}" with "${owner}"; League teams share no species.`,
            'a species not fielded by another League team',
            member.speciesId,
          ),
        );
      } else {
        speciesOwners.set(member.speciesId, record.id);
      }
    });
  }
  return {
    families: new Map([
      [
        LEAGUE_FAMILY_ID,
        {
          schemaVersion: LEAGUE_SCHEMA_VERSION,
          records,
        },
      ],
    ]),
    counts: { league: design.records.length },
  };
}

/**
 * Cross-check the League site bindings against the compiled maps. The record's
 * NPC or site object and its sub-area must both exist in authored map content.
 */
export function validateLeagueBindings(
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): void {
  const maps = recordsOf(families, MAPS_FAMILY_ID);
  const byLocation = new Map<string, RawRecord>();
  for (const map of Object.values(maps)) {
    byLocation.set(`${String(map['zoneId'])}/${String(map['subAreaId'])}`, map);
  }
  for (const value of Object.values(recordsOf(families, LEAGUE_FAMILY_ID))) {
    const record = value as unknown as LeagueRecord;
    const map = byLocation.get(`${record.zoneId}/${record.subAreaId}`);
    if (map === undefined) {
      issues.push(
        validationIssue(
          'LEAGUE-MAP-MISSING',
          `${LEAGUE_DESIGN_FILE}.records.${record.id}.subAreaId`,
          `League record "${record.id}" uses sub-area "${record.subAreaId}", which has no compiled map.`,
          'an authored map for the League sub-area',
          record.subAreaId,
        ),
      );
      continue;
    }
    const objects = Array.isArray(map['objects'])
      ? (map['objects'] as unknown[])
      : [];
    const found = objects.some((object) => {
      const entry = asRecord(object);
      return entry?.['id'] === record.objectId;
    });
    if (!found) {
      issues.push(
        validationIssue(
          'LEAGUE-OBJECT',
          `maps.${record.zoneId}/${record.subAreaId}.${record.objectId}`,
          `League record "${record.id}" is bound to object "${record.objectId}", which is not authored in map "${record.subAreaId}".`,
          'an authored map object',
          record.objectId,
        ),
      );
    }
  }
}
