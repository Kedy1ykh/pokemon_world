import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  ABILITY_FAMILY_ID,
  BASE_TABLE_FAMILY_IDS,
  EVOLUTION_FAMILY_ID,
  FORM_FAMILY_ID,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_FAMILY_ID,
  LEARNSET_FAMILY_ID,
  MAPS_FAMILY_ID,
  MOVE_FAMILY_ID,
  QUEST_FAMILY_IDS,
  RIVAL_BATTLES_FAMILY_ID,
  RIVAL_BATTLE_MILESTONES,
  RIVAL_BATTLE_SCHEMA_VERSION,
  SPECIES_FAMILY_ID,
  ZONE_FAMILY_ID,
  interactionSchema,
  isRivalWinFlag,
  rivalBattleRecordSchema,
  validationIssue,
  type Interaction,
  type RivalBattleRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import {
  asRecord,
  recordsOf,
  type FamilyRecords,
  type RawRecord,
} from './familyRecords';
import { targetMatchesSite } from './gyms';
import { knownLeagueLearnsetMove } from './league';
import { isOrdinarySpecies, legalAtLevel } from './rosterLegality';

const RIVALS_DESIGN_FILE = 'design/rival-battles.json';

const rivalDesignFileSchema = z.strictObject({
  family: z.literal(RIVAL_BATTLES_FAMILY_ID),
  schemaVersion: z.literal(RIVAL_BATTLE_SCHEMA_VERSION),
  records: z.array(rivalBattleRecordSchema),
});

function readRivalDesignFile(
  contentDir: string,
  issues: ValidationIssue[],
): z.infer<typeof rivalDesignFileSchema> | null {
  const relative = RIVALS_DESIGN_FILE;
  const filePath = path.join(contentDir, relative);
  if (!existsSync(filePath)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    issues.push(
      validationIssue('RIVAL-SCHEMA', relative, 'The file is not valid JSON.'),
    );
    return null;
  }
  const parsed = rivalDesignFileSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push(
        validationIssue(
          'RIVAL-SCHEMA',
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
 * An NPC-target interaction is shared by every battle fought against that
 * cast, so the interaction's condition must name the rival's site to bind to
 * one record. Object-target interactions already carry their own site.
 */
function conditionNamesRivalSite(
  condition: Interaction['condition'],
  zoneId: string,
  subAreaId: string,
): boolean {
  if (condition === undefined) return false;
  const matches = (node: unknown): boolean => {
    if (typeof node !== 'object' || node === null) return false;
    const record = node as Record<string, unknown>;
    const site = record['subArea'];
    if (typeof site === 'object' && site !== null) {
      const reference = site as Record<string, unknown>;
      if (
        reference['zoneId'] === zoneId &&
        reference['subAreaId'] === subAreaId
      ) {
        return true;
      }
    }
    for (const key of ['all', 'any'] as const) {
      const group = record[key];
      if (Array.isArray(group) && group.some(matches)) return true;
    }
    return false;
  };
  return matches(condition);
}

function validateRival(
  rival: RivalBattleRecord,
  families: ReadonlyMap<string, FamilyRecords>,
  interactions: readonly Interaction[],
  issues: ValidationIssue[],
): void {
  const base = `${RIVALS_DESIGN_FILE}.records.${rival.id}`;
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

  if (zones[rival.zoneId] === undefined) {
    issues.push(
      validationIssue(
        'RIVAL-ZONE-UNKNOWN',
        `${base}.zoneId`,
        `Rival battle "${rival.id}" refers to unknown zone "${rival.zoneId}".`,
        'an admitted zone id',
        rival.zoneId,
      ),
    );
  }

  const cast = casts[rival.castId];
  if (cast === undefined) {
    issues.push(
      validationIssue(
        'RIVAL-CAST-UNKNOWN',
        `${base}.castId`,
        `Rival battle "${rival.id}" refers to unknown cast "${rival.castId}".`,
        'an authored cast id',
        rival.castId,
      ),
    );
  } else if (
    typeof cast['name'] === 'string' &&
    cast['name'] !== rival.trainerName
  ) {
    issues.push(
      validationIssue(
        'RIVAL-CAST-NAME',
        `${base}.trainerName`,
        `Rival battle "${rival.id}" names "${rival.trainerName}", but cast "${rival.castId}" is "${cast['name']}".`,
        cast['name'],
        rival.trainerName,
      ),
    );
  }

  if (!isRivalWinFlag(rival.winFlag)) {
    issues.push(
      validationIssue(
        'RIVAL-WIN-FLAG',
        `${base}.winFlag`,
        `Rival win flag "${rival.winFlag}" must live at world.rival.<id>.won.`,
        'world.rival.<id>.won',
        rival.winFlag,
      ),
    );
  }
  const flag = flags[rival.winFlag];
  if (flag === undefined) {
    issues.push(
      validationIssue(
        'RIVAL-WIN-FLAG',
        `${base}.winFlag`,
        `Rival win flag "${rival.winFlag}" is not declared in flags.json.`,
        'a declared flag id',
        rival.winFlag,
      ),
    );
  } else {
    if (flag['owner'] !== 'world') {
      issues.push(
        validationIssue(
          'RIVAL-WIN-FLAG',
          `${base}.winFlag`,
          `Rival win flag "${rival.winFlag}" must be owned by world, not "${String(flag['owner'])}".`,
          'world',
          flag['owner'],
        ),
      );
    }
    if (flag['refreshOnRest'] === true) {
      issues.push(
        validationIssue(
          'RIVAL-WIN-FLAG',
          `${base}.winFlag`,
          `Rival win flag "${rival.winFlag}" must persist across rests so a win never rematches.`,
          'no refreshOnRest',
          true,
        ),
      );
    }
    if (flag['initial'] === true) {
      issues.push(
        validationIssue(
          'RIVAL-WIN-FLAG',
          `${base}.winFlag`,
          `Rival win flag "${rival.winFlag}" must start false so the battle is available.`,
          false,
          true,
        ),
      );
    }
  }
  const milestone = RIVAL_BATTLE_MILESTONES.find(
    (entry) => entry.badgeCount === rival.badgeCount,
  );
  if (milestone === undefined) {
    issues.push(
      validationIssue(
        'RIVAL-BADGE-COUNT',
        `${base}.badgeCount`,
        `Rival battle "${rival.id}" uses badge count ${rival.badgeCount}, which is not an accepted rival milestone.`,
        RIVAL_BATTLE_MILESTONES.map((entry) => entry.badgeCount),
        rival.badgeCount,
      ),
    );
  } else {
    if (rival.level !== milestone.level) {
      issues.push(
        validationIssue(
          'RIVAL-LEVEL',
          `${base}.level`,
          `Rival battle "${rival.id}" at ${rival.badgeCount} badges must be level ${milestone.level}, found ${rival.level}.`,
          milestone.level,
          rival.level,
        ),
      );
    }
    const teamSize = rival.partners.length + 1;
    if (teamSize !== milestone.teamSize) {
      issues.push(
        validationIssue(
          'RIVAL-TEAM-SIZE',
          `${base}.partners`,
          `Rival battle "${rival.id}" at ${rival.badgeCount} badges must have ${milestone.teamSize} Pokémon including the starter ace, found ${teamSize}.`,
          milestone.teamSize,
          teamSize,
        ),
      );
    }
  }

  const itemless = rival.badgeCount < 4;
  const seenSpecies = new Set<string>();
  rival.partners.forEach((partner, index) => {
    const location = `${base}.partners[${index}]`;
    if (partner.level !== rival.level) {
      issues.push(
        validationIssue(
          'RIVAL-PARTNER-LEVEL',
          `${location}.level`,
          `Partner ${index} of "${rival.id}" is level ${partner.level}, not the battle level ${rival.level}.`,
          rival.level,
          partner.level,
        ),
      );
    }
    const memberSpecies = species[partner.speciesId];
    if (memberSpecies === undefined) {
      issues.push(
        validationIssue(
          'RIVAL-SPECIES-UNKNOWN',
          `${location}.speciesId`,
          `Rival battle "${rival.id}" partner ${index} uses unknown species "${partner.speciesId}".`,
          'an admitted species id',
          partner.speciesId,
        ),
      );
    } else {
      if (seenSpecies.has(partner.speciesId)) {
        issues.push(
          validationIssue(
            'RIVAL-SPECIES-DUPLICATE',
            `${location}.speciesId`,
            `Rival battle "${rival.id}" uses species "${partner.speciesId}" more than once.`,
            'no repeated species within a rival team',
            partner.speciesId,
          ),
        );
      }
      seenSpecies.add(partner.speciesId);
      if (!isOrdinarySpecies(memberSpecies)) {
        issues.push(
          validationIssue(
            'RIVAL-SPECIES-NON-ORDINARY',
            `${location}.speciesId`,
            `Rival partner "${partner.speciesId}" is not an ordinary species.`,
            'an ordinary species',
            partner.speciesId,
          ),
        );
      }
      const defaultForm = memberSpecies['defaultFormKey'];
      if (
        typeof defaultForm !== 'string' ||
        defaultForm !== partner.formKey
      ) {
        issues.push(
          validationIssue(
            'RIVAL-SPECIES-FORM',
            `${location}.formKey`,
            `Rival partner "${partner.speciesId}" must use its default form "${String(defaultForm)}".`,
            defaultForm ?? 'a default form',
            partner.formKey,
          ),
        );
      }
      if (!legalAtLevel(evolutions, partner.speciesId, rival.level)) {
        issues.push(
          validationIssue(
            'RIVAL-SPECIES-ILLEGAL-LEVEL',
            `${location}.speciesId`,
            `Rival partner "${partner.speciesId}" cannot be obtained by level ${rival.level}.`,
            `legal at level ${rival.level}`,
            partner.speciesId,
          ),
        );
      }
    }
    const form = forms[partner.formKey];
    if (form === undefined) {
      issues.push(
        validationIssue(
          'RIVAL-FORM-UNKNOWN',
          `${location}.formKey`,
          `Rival battle "${rival.id}" partner ${index} uses unknown form "${partner.formKey}".`,
          'an admitted form key',
          partner.formKey,
        ),
      );
    } else if (form['speciesId'] !== partner.speciesId) {
      issues.push(
        validationIssue(
          'RIVAL-FORM-SPECIES',
          `${location}.formKey`,
          `Form "${partner.formKey}" belongs to species "${String(form['speciesId'])}", not "${partner.speciesId}".`,
          partner.speciesId,
          form['speciesId'],
        ),
      );
    }
    if (abilities[partner.abilityId] === undefined) {
      issues.push(
        validationIssue(
          'RIVAL-ABILITY-UNKNOWN',
          `${location}.abilityId`,
          `Rival battle "${rival.id}" partner ${index} uses unknown ability "${partner.abilityId}".`,
          'an admitted ability id',
          partner.abilityId,
        ),
      );
    } else {
      const abilitySlots = Array.isArray(form?.['abilitySlots'])
        ? (form['abilitySlots'] as unknown[])
        : [];
      const admitted = abilitySlots.some((slot) => {
        const record = asRecord(slot);
        return record?.['abilityId'] === partner.abilityId;
      });
      if (!admitted) {
        issues.push(
          validationIssue(
            'RIVAL-ABILITY-ILLEGAL',
            `${location}.abilityId`,
            `Ability "${partner.abilityId}" is not on the ability slots of form "${partner.formKey}".`,
            'an ability on the form ability slots',
            partner.abilityId,
          ),
        );
      }
    }
    if (natures[partner.natureId] === undefined) {
      issues.push(
        validationIssue(
          'RIVAL-NATURE-UNKNOWN',
          `${location}.natureId`,
          `Rival battle "${rival.id}" partner ${index} uses unknown nature "${partner.natureId}".`,
          'an admitted nature id',
          partner.natureId,
        ),
      );
    }
    if (itemless) {
      if (partner.heldItemId !== undefined) {
        issues.push(
          validationIssue(
            'RIVAL-ITEM-RULE',
            `${location}.heldItemId`,
            `Rival battle "${rival.id}" is itemless at ${rival.badgeCount} badges; partner ${index} holds "${partner.heldItemId}".`,
            'no held item',
            partner.heldItemId,
          ),
        );
      }
    } else if (partner.heldItemId === undefined) {
      issues.push(
        validationIssue(
          'RIVAL-ITEM-RULE',
          `${location}.heldItemId`,
          `Rival battle "${rival.id}" must give partner ${index} its fixed held item.`,
          'a holdable, obtainable item',
          null,
        ),
      );
    } else {
      const heldItem = items[partner.heldItemId];
      if (heldItem === undefined) {
        issues.push(
          validationIssue(
            'RIVAL-ITEM-UNKNOWN',
            `${location}.heldItemId`,
            `Rival battle "${rival.id}" partner ${index} holds unknown item "${partner.heldItemId}".`,
            'an admitted item id',
            partner.heldItemId,
          ),
        );
      } else if (heldItem['holdable'] !== true) {
        issues.push(
          validationIssue(
            'RIVAL-ITEM-ILLEGAL',
            `${location}.heldItemId`,
            `Item "${partner.heldItemId}" cannot be held by a Pokémon.`,
            'a holdable item',
            partner.heldItemId,
          ),
        );
      } else if (economy[partner.heldItemId]?.['obtainable'] !== true) {
        issues.push(
          validationIssue(
            'RIVAL-ITEM-ILLEGAL',
            `${location}.heldItemId`,
            `Item "${partner.heldItemId}" is not obtainable.`,
            'an obtainable item',
            economy[partner.heldItemId]?.['obtainable'] ?? null,
          ),
        );
      }
    }
    for (const [moveIndex, moveId] of partner.moves.entries()) {
      if (moves[moveId] === undefined) {
        issues.push(
          validationIssue(
            'RIVAL-MOVE-UNKNOWN',
            `${location}.moves[${moveIndex}]`,
            `Rival battle "${rival.id}" partner ${index} uses unknown move "${moveId}".`,
            'an admitted move id',
            moveId,
          ),
        );
        continue;
      }
      // The accepted #40 rival fixed partners carry authored moves from the
      // form's latest canonical learnset by any admitted method, the same
      // rule the accepted League rosters use. The rolled starter ace keeps
      // its derived level-up-only moveset.
      if (!knownLeagueLearnsetMove(forms, learnsets, partner, moveId)) {
        issues.push(
          validationIssue(
            'RIVAL-MOVE-ILLEGAL',
            `${location}.moves[${moveIndex}]`,
            `Move "${moveId}" is not in the latest learnset for form "${partner.formKey}".`,
            'a latest-generation learnset move',
            moveId,
          ),
        );
      }
    }
  });

  const bound = interactions.filter(
    (interaction) =>
      interaction.handlerId === 'world.rival' &&
      interaction.event === 'interact' &&
      targetMatchesSite(
        interaction,
        rival.zoneId,
        rival.subAreaId,
        rival.objectId,
      ) &&
      (interaction.target.kind !== 'npc' ||
        conditionNamesRivalSite(
          interaction.condition,
          rival.zoneId,
          rival.subAreaId,
        )),
  );
  if (bound.length !== 1) {
    issues.push(
      validationIssue(
        'RIVAL-BINDING',
        `${base}.objectId`,
        `Rival battle "${rival.id}" needs exactly one world.rival interaction at "${rival.objectId}", found ${bound.length}.`,
        1,
        bound.length,
      ),
    );
  }
}

export interface RivalBattleCounts {
  readonly rivalBattles: number;
}

/**
 * Load and validate the rival-battle content family. Rival battles are
 * ordinary content records: the runtime and the validation pipeline resolve
 * them by id, with no rival-specific slice path.
 */
export function loadRivalsContent(
  contentDir: string,
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): { readonly families: Map<string, FamilyRecords>; readonly counts: RivalBattleCounts } {
  const design = readRivalDesignFile(contentDir, issues);
  if (design === null) {
    return { families: new Map(), counts: { rivalBattles: 0 } };
  }
  const interactions: Interaction[] = [];
  for (const raw of Object.values(recordsOf(families, QUEST_FAMILY_IDS.interactions))) {
    const parsed = interactionSchema.safeParse(raw);
    if (parsed.success) interactions.push(parsed.data);
  }
  const records: Record<string, RawRecord> = {};
  const seenCastMilestones = new Set<string>();
  const winFlagOwners = new Map<string, string>();
  for (const [index, rival] of design.records.entries()) {
    if (records[rival.id] !== undefined) {
      issues.push(
        validationIssue(
          'RIVAL-DUPLICATE',
          `${RIVALS_DESIGN_FILE}.records[${index}].id`,
          `Duplicate rival battle "${rival.id}".`,
          'a unique rival battle id',
          rival.id,
        ),
      );
      continue;
    }
    records[rival.id] = rival as unknown as RawRecord;
    validateRival(rival, families, interactions, issues);
    const milestoneKey = `${rival.castId}/${rival.badgeCount}`;
    if (seenCastMilestones.has(milestoneKey)) {
      issues.push(
        validationIssue(
          'RIVAL-MILESTONE-DUPLICATE',
          `${RIVALS_DESIGN_FILE}.records.${rival.id}.badgeCount`,
          `Rival "${rival.castId}" already has a battle at ${rival.badgeCount} badges.`,
          'one rival battle per cast and badge count',
          milestoneKey,
        ),
      );
    }
    seenCastMilestones.add(milestoneKey);
    const flagOwner = winFlagOwners.get(rival.winFlag);
    if (flagOwner !== undefined) {
      issues.push(
        validationIssue(
          'RIVAL-WIN-FLAG-DUPLICATE',
          `${RIVALS_DESIGN_FILE}.records.${rival.id}.winFlag`,
          `Rival win flag "${rival.winFlag}" is already used by battle "${flagOwner}".`,
          'one battle per win flag',
          rival.winFlag,
        ),
      );
    }
    winFlagOwners.set(rival.winFlag, rival.id);
  }
  return {
    families: new Map([
      [
        RIVAL_BATTLES_FAMILY_ID,
        {
          schemaVersion: RIVAL_BATTLE_SCHEMA_VERSION,
          records,
        },
      ],
    ]),
    counts: { rivalBattles: design.records.length },
  };
}

/**
 * Cross-check the rival site bindings against the compiled maps. The rival's
 * NPC or site object and its sub-area must both exist in authored map content.
 */
export function validateRivalBindings(
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): void {
  const maps = recordsOf(families, MAPS_FAMILY_ID);
  const byLocation = new Map<string, RawRecord>();
  for (const map of Object.values(maps)) {
    byLocation.set(`${String(map['zoneId'])}/${String(map['subAreaId'])}`, map);
  }
  for (const value of Object.values(recordsOf(families, RIVAL_BATTLES_FAMILY_ID))) {
    const rival = value as unknown as RivalBattleRecord;
    const map = byLocation.get(`${rival.zoneId}/${rival.subAreaId}`);
    if (map === undefined) {
      issues.push(
        validationIssue(
          'RIVAL-MAP-MISSING',
          `${RIVALS_DESIGN_FILE}.records.${rival.id}.subAreaId`,
          `Rival battle "${rival.id}" uses sub-area "${rival.subAreaId}", which has no compiled map.`,
          'an authored map for the rival sub-area',
          rival.subAreaId,
        ),
      );
      continue;
    }
    const objects = Array.isArray(map['objects'])
      ? (map['objects'] as unknown[])
      : [];
    const found = objects.some((object) => {
      const record = asRecord(object);
      return record?.['id'] === rival.objectId;
    });
    if (!found) {
      issues.push(
        validationIssue(
          'RIVAL-OBJECT',
          `maps.${rival.zoneId}/${rival.subAreaId}.${rival.objectId}`,
          `Rival battle "${rival.id}" is bound to object "${rival.objectId}", which is not authored in map "${rival.subAreaId}".`,
          'an authored map object',
          rival.objectId,
        ),
      );
    }
  }
}
