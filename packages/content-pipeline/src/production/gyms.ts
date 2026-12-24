import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  ABILITY_FAMILY_ID,
  BASE_TABLE_FAMILY_IDS,
  FORM_FAMILY_ID,
  GYMS_FAMILY_ID,
  GYM_SCHEMA_VERSION,
  ITEM_FAMILY_ID,
  LEARNSET_FAMILY_ID,
  MAPS_FAMILY_ID,
  MOVE_FAMILY_ID,
  QUEST_FAMILY_IDS,
  SPECIES_FAMILY_ID,
  ZONE_FAMILY_ID,
  gymRecordSchema,
  interactionSchema,
  validationIssue,
  type GymRecord,
  type Interaction,
  type ValidationIssue,
} from '@pokeworld/core';
import type { FamilyRecords } from './familyRecords';

const GYMS_DESIGN_FILE = 'design/gyms.json';

const gymDesignFileSchema = z.strictObject({
  family: z.literal(GYMS_FAMILY_ID),
  schemaVersion: z.literal(GYM_SCHEMA_VERSION),
  records: z.array(gymRecordSchema),
});

interface RawRecord {
  readonly [key: string]: unknown;
}

function readGymDesignFile(
  contentDir: string,
  issues: ValidationIssue[],
): z.infer<typeof gymDesignFileSchema> | null {
  const relative = GYMS_DESIGN_FILE;
  const filePath = path.join(contentDir, relative);
  if (!existsSync(filePath)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    issues.push(
      validationIssue('GYM-SCHEMA', relative, 'The file is not valid JSON.'),
    );
    return null;
  }
  const parsed = gymDesignFileSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push(
        validationIssue(
          'GYM-SCHEMA',
          [relative, ...issue.path.map(String)].join('.'),
          issue.message,
        ),
      );
    }
    return null;
  }
  return parsed.data;
}

function recordsOf(
  families: ReadonlyMap<string, FamilyRecords>,
  familyId: string,
): Record<string, RawRecord> {
  return families.get(familyId)?.records ?? {};
}

function asRecord(value: unknown): RawRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as RawRecord)
    : null;
}

function targetMatchesSite(
  interaction: Interaction,
  zoneId: string,
  subAreaId: string,
  objectId: string,
): boolean {
  const target = interaction.target;
  if (target.kind === 'npc') return target.castId === objectId;
  if (target.kind === 'object') {
    return (
      target.objectId === objectId &&
      target.site.zoneId === zoneId &&
      target.site.subAreaId === subAreaId
    );
  }
  return false;
}

function knownLearnsetMove(
  forms: Record<string, RawRecord>,
  learnsets: Record<string, RawRecord>,
  member: GymRecord['roster'][number],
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
    const level = methods?.['level-up'];
    if (typeof level === 'number' && level <= member.level) return true;
  }
  return false;
}

function validateGym(
  gym: GymRecord,
  families: ReadonlyMap<string, FamilyRecords>,
  interactions: readonly Interaction[],
  issues: ValidationIssue[],
): void {
  const base = `${GYMS_DESIGN_FILE}.records.${gym.id}`;
  const species = recordsOf(families, SPECIES_FAMILY_ID);
  const forms = recordsOf(families, FORM_FAMILY_ID);
  const learnsets = recordsOf(families, LEARNSET_FAMILY_ID);
  const moves = recordsOf(families, MOVE_FAMILY_ID);
  const abilities = recordsOf(families, ABILITY_FAMILY_ID);
  const natures = recordsOf(families, BASE_TABLE_FAMILY_IDS.natures);
  const items = recordsOf(families, ITEM_FAMILY_ID);
  const zones = recordsOf(families, ZONE_FAMILY_ID);
  const casts = recordsOf(families, QUEST_FAMILY_IDS.cast);

  const zone = zones[gym.zoneId];
  if (zone === undefined) {
    issues.push(
      validationIssue(
        'GYM-ZONE-UNKNOWN',
        `${base}.zoneId`,
        `Gym "${gym.id}" refers to unknown zone "${gym.zoneId}".`,
        'an admitted zone id',
        gym.zoneId,
      ),
    );
  }
  const band = asRecord(zone?.['levelBand']);
  const minLevel = typeof band?.['min'] === 'number' ? band['min'] : null;
  const maxLevel = typeof band?.['max'] === 'number' ? band['max'] : null;

  for (const [index, member] of gym.roster.entries()) {
    const location = `${base}.roster[${index}]`;
    if (species[member.speciesId] === undefined) {
      issues.push(
        validationIssue(
          'GYM-SPECIES-UNKNOWN',
          `${location}.speciesId`,
          `Gym "${gym.id}" member ${index} uses unknown species "${member.speciesId}".`,
          'an admitted species id',
          member.speciesId,
        ),
      );
    }
    const form = forms[member.formKey];
    if (form === undefined) {
      issues.push(
        validationIssue(
          'GYM-FORM-UNKNOWN',
          `${location}.formKey`,
          `Gym "${gym.id}" member ${index} uses unknown form "${member.formKey}".`,
          'an admitted form key',
          member.formKey,
        ),
      );
    } else if (form['speciesId'] !== member.speciesId) {
      issues.push(
        validationIssue(
          'GYM-FORM-SPECIES',
          `${location}.formKey`,
          `Form "${member.formKey}" belongs to species "${String(form['speciesId'])}", not "${member.speciesId}".`,
          member.speciesId,
          form['speciesId'],
        ),
      );
    }
    if (
      minLevel !== null &&
      maxLevel !== null &&
      (member.level < minLevel || member.level > maxLevel)
    ) {
      issues.push(
        validationIssue(
          'GYM-LEVEL-BAND',
          `${location}.level`,
          `Gym "${gym.id}" member ${index} is level ${member.level}, outside the zone band ${minLevel}-${maxLevel}.`,
          `${minLevel}-${maxLevel}`,
          member.level,
        ),
      );
    }
    if (abilities[member.abilityId] === undefined) {
      issues.push(
        validationIssue(
          'GYM-ABILITY-UNKNOWN',
          `${location}.abilityId`,
          `Gym "${gym.id}" member ${index} uses unknown ability "${member.abilityId}".`,
          'an admitted ability id',
          member.abilityId,
        ),
      );
    } else {
      const abilitySlots = Array.isArray(form?.['abilitySlots'])
        ? (form['abilitySlots'] as unknown[])
        : [];
      const admitted = abilitySlots.some((slot) => {
        const record = asRecord(slot);
        return record?.['abilityId'] === member.abilityId;
      });
      if (!admitted) {
        issues.push(
          validationIssue(
            'GYM-ABILITY-ILLEGAL',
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
          'GYM-NATURE-UNKNOWN',
          `${location}.natureId`,
          `Gym "${gym.id}" member ${index} uses unknown nature "${member.natureId}".`,
          'an admitted nature id',
          member.natureId,
        ),
      );
    }
    if (member.heldItemId !== undefined) {
      const heldItem = items[member.heldItemId];
      if (heldItem === undefined) {
        issues.push(
          validationIssue(
            'GYM-ITEM-UNKNOWN',
            `${location}.heldItemId`,
            `Gym "${gym.id}" member ${index} holds unknown item "${member.heldItemId}".`,
            'an admitted item id',
            member.heldItemId,
          ),
        );
      } else if (heldItem['holdable'] !== true) {
        issues.push(
          validationIssue(
            'GYM-ITEM-ILLEGAL',
            `${location}.heldItemId`,
            `Item "${member.heldItemId}" cannot be held by a Pokémon.`,
            'a holdable item',
            member.heldItemId,
          ),
        );
      }
    }
    for (const [moveIndex, moveId] of member.moves.entries()) {
      if (moves[moveId] === undefined) {
        issues.push(
          validationIssue(
            'GYM-MOVE-UNKNOWN',
            `${location}.moves[${moveIndex}]`,
            `Gym "${gym.id}" member ${index} uses unknown move "${moveId}".`,
            'an admitted move id',
            moveId,
          ),
        );
        continue;
      }
      if (!knownLearnsetMove(forms, learnsets, member, moveId)) {
        issues.push(
          validationIssue(
            'GYM-MOVE-ILLEGAL',
            `${location}.moves[${moveIndex}]`,
            `Move "${moveId}" is not a level-up move at or below level ${member.level} for form "${member.formKey}".`,
            'a level-up move at or below the member level',
            moveId,
          ),
        );
      }
    }
  }
  if (
    minLevel !== null &&
    maxLevel !== null &&
    !gym.roster.some((member) => member.level === maxLevel)
  ) {
    issues.push(
      validationIssue(
        'GYM-LEVEL-TOP',
        `${base}.roster`,
        `Gym "${gym.id}" has no member at the top of its zone band (level ${maxLevel}).`,
        `at least one level ${maxLevel} member`,
        gym.roster.map((member) => member.level),
      ),
    );
  }

  if (casts[gym.leader.castId] === undefined) {
    issues.push(
      validationIssue(
        'GYM-LEADER-CAST',
        `${base}.leader.castId`,
        `Gym "${gym.id}" leader cast "${gym.leader.castId}" has no cast entry.`,
        'an authored cast id',
        gym.leader.castId,
      ),
    );
  }

  const rosterMoves = new Set(gym.roster.flatMap((member) => member.moves));
  const leadMoves = new Set(gym.roster[0]?.moves ?? []);
  const plan = gym.ai.plan;
  if (plan.openingMoveId !== undefined && !leadMoves.has(plan.openingMoveId)) {
    issues.push(
      validationIssue(
        'GYM-PLAN-OPENING',
        `${base}.ai.plan.openingMoveId`,
        `Opening move "${plan.openingMoveId}" is not known by the lead Pokémon of gym "${gym.id}".`,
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
          'GYM-PLAN-MOVE',
          `${base}.ai.plan.preferredMoveIds[${moveIndex}]`,
          `Preferred move "${moveId}" is not known by any member of gym "${gym.id}".`,
          'a move known by a roster member',
          moveId,
        ),
      );
    }
  }
  for (const [itemIndex, itemId] of (plan.healingItemIds ?? []).entries()) {
    const item = items[itemId];
    if (item === undefined) {
      issues.push(
        validationIssue(
          'GYM-PLAN-ITEM',
          `${base}.ai.plan.healingItemIds[${itemIndex}]`,
          `Boss plan healing item "${itemId}" is not an admitted item.`,
          'an admitted item id',
          itemId,
        ),
      );
    } else if (item['consumable'] !== true) {
      issues.push(
        validationIssue(
          'GYM-PLAN-ITEM',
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
        'GYM-PLAN-HEAL',
        `${base}.ai.plan.healBelowHpFraction`,
        `Boss plan heal threshold is set without a healing item.`,
        'a non-empty healingItemIds list',
        plan.healingItemIds ?? [],
      ),
    );
  }
  if (
    plan.switchWhenHpBelowFraction !== undefined &&
    gym.roster.length < 2
  ) {
    issues.push(
      validationIssue(
        'GYM-PLAN-SWITCH',
        `${base}.ai.plan.switchWhenHpBelowFraction`,
        `Boss plan switch threshold is set but the roster has no bench.`,
        'at least two roster members',
        gym.roster.length,
      ),
    );
  }
  if (
    plan.switchToPartyIndex !== undefined &&
    plan.switchToPartyIndex >= gym.roster.length
  ) {
    issues.push(
      validationIssue(
        'GYM-PLAN-SWITCH',
        `${base}.ai.plan.switchToPartyIndex`,
        `Boss plan switch target ${plan.switchToPartyIndex} is not a roster slot.`,
        `0-${gym.roster.length - 1}`,
        plan.switchToPartyIndex,
      ),
    );
  }

  const bound = interactions.filter(
    (interaction) =>
      interaction.handlerId === 'world.gym' &&
      interaction.event === 'interact' &&
      targetMatchesSite(
        interaction,
        gym.zoneId,
        gym.subAreaId,
        gym.objectId,
      ),
  );
  if (bound.length !== 1) {
    issues.push(
      validationIssue(
        'GYM-BINDING',
        `${base}.objectId`,
        `Gym "${gym.id}" needs exactly one world.gym interaction at "${gym.objectId}", found ${bound.length}.`,
        1,
        bound.length,
      ),
    );
  }
}

export interface GymServiceCounts {
  readonly gyms: number;
}

/**
 * Load and validate the gym content family. Gyms are ordinary content records:
 * the slice root lookup, the generic pipeline validation, and the runtime
 * session all see them without a slice-only registry.
 */
export function loadGymsContent(
  contentDir: string,
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): { readonly families: Map<string, FamilyRecords>; readonly counts: GymServiceCounts } {
  const design = readGymDesignFile(contentDir, issues);
  if (design === null) {
    return { families: new Map(), counts: { gyms: 0 } };
  }
  const interactions: Interaction[] = [];
  for (const raw of Object.values(recordsOf(families, QUEST_FAMILY_IDS.interactions))) {
    const parsed = interactionSchema.safeParse(raw);
    if (parsed.success) interactions.push(parsed.data);
  }
  const records: Record<string, RawRecord> = {};
  const badgeOwners = new Map<string, string>();
  for (const [index, gym] of design.records.entries()) {
    if (records[gym.id] !== undefined) {
      issues.push(
        validationIssue(
          'GYM-DUPLICATE',
          `${GYMS_DESIGN_FILE}.records[${index}].id`,
          `Duplicate gym record "${gym.id}".`,
          'unique gym id',
          gym.id,
        ),
      );
      continue;
    }
    records[gym.id] = gym as unknown as RawRecord;
    validateGym(gym, families, interactions, issues);
    const badgeOwner = badgeOwners.get(gym.badgeId);
    if (badgeOwner !== undefined) {
      issues.push(
        validationIssue(
          'GYM-BADGE-DUPLICATE',
          `${GYMS_DESIGN_FILE}.records.${gym.id}.badgeId`,
          `Badge "${gym.badgeId}" is already awarded by gym "${badgeOwner}".`,
          'a unique badge id',
          gym.badgeId,
        ),
      );
    } else {
      badgeOwners.set(gym.badgeId, gym.id);
    }
  }
  return {
    families: new Map([
      [
        GYMS_FAMILY_ID,
        {
          schemaVersion: GYM_SCHEMA_VERSION,
          records,
        },
      ],
    ]),
    counts: { gyms: design.records.length },
  };
}

/**
 * Cross-check the gym site bindings against the compiled maps. The gym's NPC
 * or site object and its sub-area must both exist in authored map content.
 */
export function validateGymBindings(
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): void {
  const maps = recordsOf(families, MAPS_FAMILY_ID);
  const byLocation = new Map<string, RawRecord>();
  for (const map of Object.values(maps)) {
    byLocation.set(`${String(map['zoneId'])}/${String(map['subAreaId'])}`, map);
  }
  for (const value of Object.values(recordsOf(families, GYMS_FAMILY_ID))) {
    const gym = value as unknown as GymRecord;
    const map = byLocation.get(`${gym.zoneId}/${gym.subAreaId}`);
    if (map === undefined) {
      issues.push(
        validationIssue(
          'GYM-MAP-MISSING',
          `${GYMS_DESIGN_FILE}.records.${gym.id}.subAreaId`,
          `Gym "${gym.id}" uses sub-area "${gym.subAreaId}", which has no compiled map.`,
          'an authored map for the gym sub-area',
          gym.subAreaId,
        ),
      );
      continue;
    }
    const objects = Array.isArray(map['objects'])
      ? (map['objects'] as unknown[])
      : [];
    const found = objects.some((object) => {
      const record = asRecord(object);
      return record?.['id'] === gym.objectId;
    });
    if (!found) {
      issues.push(
        validationIssue(
          'GYM-OBJECT',
          `maps.${gym.zoneId}/${gym.subAreaId}.${gym.objectId}`,
          `Gym "${gym.id}" is bound to object "${gym.objectId}", which is not authored in map "${gym.subAreaId}".`,
          'an authored map object',
          gym.objectId,
        ),
      );
    }
  }
}
