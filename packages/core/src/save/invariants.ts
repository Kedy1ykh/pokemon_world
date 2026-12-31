import { z } from 'zod';
import { validationIssue as shapeIssue, type ValidationIssue } from '../content/report';
import type { SaveContentFacts } from './records';
import { saveSnapshotV2Schema, type SaveSnapshot } from './snapshot';
import { verifySaveChecksum } from './checksum';
import { validateSaveState } from './validate';

function schemaIssues(
  prefix: string,
  error: z.ZodError,
  root: string,
): ValidationIssue[] {
  return error.issues.map((issue) =>
    shapeIssue(
      `${prefix}-SCHEMA`,
      [root, ...issue.path.map(String)].join('.').replace(/\.$/, ''),
      issue.message,
    ),
  );
}

interface ContentIndex {
  readonly speciesById: ReadonlyMap<string, SaveContentFacts['species'][number]>;
  readonly formsByKey: ReadonlyMap<string, SaveContentFacts['forms'][number]>;
  readonly abilityIds: ReadonlySet<string>;
  readonly natureIds: ReadonlySet<string>;
  readonly itemIds: ReadonlySet<string>;
  readonly starterPool: ReadonlySet<string> | null;
}

function buildIndex(facts: SaveContentFacts): ContentIndex {
  return {
    speciesById: new Map(facts.species.map((species) => [species.id, species])),
    formsByKey: new Map(facts.forms.map((form) => [form.key, form])),
    abilityIds: new Set(facts.abilityIds),
    natureIds: new Set(facts.natureIds),
    itemIds: new Set(facts.itemIds),
    starterPool:
      facts.starterPoolSpeciesIds === undefined
        ? null
        : new Set(facts.starterPoolSpeciesIds),
  };
}

function candidateIssues(
  label: string,
  candidate: {
    readonly speciesId: string;
    readonly formKey: string;
    readonly abilityId: string;
    readonly nature: string;
  },
  index: ContentIndex,
  issues: ValidationIssue[],
): void {
  const species = index.speciesById.get(candidate.speciesId);
  if (species === undefined) {
    issues.push(
      shapeIssue(
        'SAVE-STARTER-SPECIES-UNKNOWN',
        `${label}.speciesId`,
        `Starter species "${candidate.speciesId}" is not admitted content.`,
        'an admitted species id',
        candidate.speciesId,
      ),
    );
  }
  const form = index.formsByKey.get(candidate.formKey);
  if (form === undefined) {
    issues.push(
      shapeIssue(
        'SAVE-STARTER-FORM-UNKNOWN',
        `${label}.formKey`,
        `Starter form "${candidate.formKey}" is not admitted content.`,
        'an admitted form key',
        candidate.formKey,
      ),
    );
  } else if (form.speciesId !== candidate.speciesId) {
    issues.push(
      shapeIssue(
        'SAVE-STARTER-FORM-SPECIES',
        `${label}.formKey`,
        `Starter form "${candidate.formKey}" belongs to species "${form.speciesId}".`,
        candidate.speciesId,
        form.speciesId,
      ),
    );
  }
  if (species !== undefined && candidate.formKey !== species.defaultFormKey) {
    issues.push(
      shapeIssue(
        'SAVE-STARTER-FORM-NOT-DEFAULT',
        `${label}.formKey`,
        `A rolled starter uses the species' default form.`,
        species.defaultFormKey,
        candidate.formKey,
      ),
    );
  }
  if (!index.abilityIds.has(candidate.abilityId)) {
    issues.push(
      shapeIssue(
        'SAVE-STARTER-ABILITY-UNKNOWN',
        `${label}.abilityId`,
        `Starter ability "${candidate.abilityId}" is not admitted content.`,
        'an admitted ability id',
        candidate.abilityId,
      ),
    );
  }
  if (!index.natureIds.has(candidate.nature)) {
    issues.push(
      shapeIssue(
        'SAVE-STARTER-NATURE-UNKNOWN',
        `${label}.nature`,
        `Starter nature "${candidate.nature}" is not admitted content.`,
        'an admitted nature id',
        candidate.nature,
      ),
    );
  }
  if (index.starterPool !== null && !index.starterPool.has(candidate.speciesId)) {
    issues.push(
      shapeIssue(
        'SAVE-STARTER-OUTSIDE-POOL',
        `${label}.speciesId`,
        `Starter species "${candidate.speciesId}" is outside the configured starter selection.`,
        'a configured starter species',
        candidate.speciesId,
      ),
    );
  }
}

/**
 * Full load-time validation of a current-schema save snapshot. This includes
 * every cross-record invariant of the M0 save validators plus #43/#48's
 * canonical-shape facts: one DexRecord per admitted species, one UniqueSlot
 * per unique species, bag contents, per-save item limits, starter roll/rival
 * consistency, and no owned instance for a species the dex never saw.
 *
 * A failure here refuses the load into the recovery path; the storage layer
 * additionally checks the checksum and schema version.
 */
export function validateSaveSnapshot(
  input: unknown,
  facts: SaveContentFacts,
): ValidationIssue[] {
  const parsed = saveSnapshotV2Schema.safeParse(input);
  if (!parsed.success) {
    return schemaIssues('SAVE-SNAPSHOT', parsed.error, 'save');
  }
  const snapshot: SaveSnapshot = parsed.data;
  const index = buildIndex(facts);
  const issues: ValidationIssue[] = [];

  if (!verifySaveChecksum(snapshot)) {
    issues.push(
      shapeIssue(
        'SAVE-CHECKSUM-INVALID',
        'checksum',
        'The snapshot checksum does not match its canonical body.',
      ),
    );
  }

  const dexBySpecies = new Map(
    snapshot.dexRecords.map((record) => [record.speciesId, record] as const),
  );
  for (const record of snapshot.dexRecords) {
    if (!index.speciesById.has(record.speciesId)) {
      issues.push(
        shapeIssue(
          'SAVE-DEX-SPECIES-UNKNOWN',
          `dexRecords.${record.speciesId}`,
          `Dex record species "${record.speciesId}" is not admitted content.`,
          'an admitted species id',
          record.speciesId,
        ),
      );
    }
  }
  for (const speciesId of [...index.speciesById.keys()].sort()) {
    if (!dexBySpecies.has(speciesId)) {
      issues.push(
        shapeIssue(
          'SAVE-DEX-MISSING',
          `dexRecords.${speciesId}`,
          `The save has no DexRecord for admitted species "${speciesId}".`,
          'one DexRecord per admitted species',
          speciesId,
        ),
      );
    }
  }

  const bagPockets = [
    ['items', snapshot.bag.items],
    ['keyItems', snapshot.bag.keyItems],
    ['tms', snapshot.bag.tms],
  ] as const;
  for (const [pocket, stacks] of bagPockets) {
    for (const stack of stacks) {
      if (!index.itemIds.has(stack.itemId)) {
        issues.push(
          shapeIssue(
            'SAVE-BAG-ITEM-UNKNOWN',
            `bag.${pocket}.${stack.itemId}`,
            `Bag item "${stack.itemId}" is not admitted content.`,
            'an admitted item id',
            stack.itemId,
          ),
        );
      }
    }
  }
  if (facts.itemLimits !== undefined) {
    const quantities = new Map<string, number>();
    for (const [, stacks] of bagPockets) {
      for (const stack of stacks) {
        quantities.set(
          stack.itemId,
          (quantities.get(stack.itemId) ?? 0) + stack.quantity,
        );
      }
    }
    for (const limit of facts.itemLimits) {
      const total = limit.itemIds.reduce(
        (sum, itemId) => sum + (quantities.get(itemId) ?? 0),
        0,
      );
      if (total > limit.limit) {
        issues.push(
          shapeIssue(
            'SAVE-ITEM-LIMIT',
            'bag',
            `The Bag holds ${total} copies across "${limit.itemIds.join('", "')}"; the per-save limit is ${limit.limit}.`,
            limit.limit,
            total,
          ),
        );
      }
    }
  }

  const boxIds = new Set<string>();
  for (const box of snapshot.boxes.boxes) {
    if (boxIds.has(box.id)) {
      issues.push(
        shapeIssue(
          'SAVE-BOX-ID-DUPLICATE',
          'boxes',
          `Storage box id "${box.id}" is used more than once.`,
          'unique box ids',
          box.id,
        ),
      );
    }
    boxIds.add(box.id);
  }

  const instances = [
    ...snapshot.party.instances,
    ...snapshot.boxes.boxes.flatMap((box) => box.instances),
  ];
  issues.push(
    ...validateSaveState(
      {
        instances,
        dexRecords: snapshot.dexRecords,
        uniqueSlots: snapshot.uniqueSlots,
      },
      facts,
    ),
  );

  for (const instance of instances) {
    const record = dexBySpecies.get(instance.speciesId);
    if (record !== undefined && (!record.seen || !record.caught)) {
      issues.push(
        shapeIssue(
          'SAVE-DEX-OWNED-NOT-CAUGHT',
          `instances.${instance.id}`,
          `Owned instance "${instance.id}" of species "${instance.speciesId}" is not registered as seen and caught.`,
          'seen true and caught true',
          { seen: record.seen, caught: record.caught },
        ),
      );
    }
  }

  snapshot.starterRoll.candidates.forEach((candidate, candidateIndex) => {
    candidateIssues(
      `starterRoll.candidates.${candidateIndex}`,
      candidate,
      index,
      issues,
    );
  });

  if (snapshot.chosenStarter === null) {
    if (snapshot.rivalStarter !== null) {
      issues.push(
        shapeIssue(
          'SAVE-STARTER-RIVAL-BEFORE-CHOICE',
          'rivalStarter',
          'A starter-pending save cannot already have a rival starter.',
          null,
          snapshot.rivalStarter.speciesId,
        ),
      );
    }
    if (instances.length > 0) {
      issues.push(
        shapeIssue(
          'SAVE-STARTER-PENDING-INSTANCES',
          'party',
          'A starter-pending save cannot already own Pokémon instances.',
          'no owned instances',
          instances.map((instance) => instance.id).sort(),
        ),
      );
    }
    if (snapshot.uniqueSlots.some((slot) => slot.state === 'acquired')) {
      issues.push(
        shapeIssue(
          'SAVE-STARTER-PENDING-UNIQUE',
          'uniqueSlots',
          'A starter-pending save cannot already have an acquired unique slot.',
          'all unique slots unacquired',
        ),
      );
    }
  } else {
    const chosen = snapshot.chosenStarter;
    if (
      !snapshot.starterRoll.candidates.some(
        (candidate) => candidate.speciesId === chosen.speciesId,
      )
    ) {
      issues.push(
        shapeIssue(
          'SAVE-STARTER-CHOSEN-NOT-ROLLED',
          'chosenStarter.speciesId',
          `The chosen starter "${chosen.speciesId}" is not one of the six rolled candidates.`,
          snapshot.starterRoll.candidates.map((candidate) => candidate.speciesId),
          chosen.speciesId,
        ),
      );
    }
    const chosenDex = dexBySpecies.get(chosen.speciesId);
    if (chosenDex !== undefined && (!chosenDex.seen || !chosenDex.caught)) {
      issues.push(
        shapeIssue(
          'SAVE-STARTER-CHOSEN-NOT-CAUGHT',
          'chosenStarter.speciesId',
          'The chosen starter is registered as seen and caught immediately.',
          'seen true and caught true',
          { seen: chosenDex.seen, caught: chosenDex.caught },
        ),
      );
    }
    if (snapshot.rivalStarter === null) {
      issues.push(
        shapeIssue(
          'SAVE-STARTER-RIVAL-MISSING',
          'rivalStarter',
          'A chosen starter commits the rival starter in the same snapshot.',
          'a rival starter',
          null,
        ),
      );
    } else {
      if (snapshot.rivalStarter.speciesId === chosen.speciesId) {
        issues.push(
          shapeIssue(
            'SAVE-STARTER-RIVAL-MIRROR',
            'rivalStarter.speciesId',
            'The rival starter cannot be the chosen species.',
            'a different species',
            snapshot.rivalStarter.speciesId,
          ),
        );
      }
      candidateIssues('rivalStarter', snapshot.rivalStarter, index, issues);
    }
  }

  if (facts.quests !== undefined) {
    const questById = new Map(
      facts.quests.map((quest) => [quest.id, quest] as const),
    );
    for (const questId of Object.keys(snapshot.quests).sort()) {
      const entry = snapshot.quests[questId]!;
      const quest = questById.get(questId);
      if (quest === undefined) {
        issues.push(
          shapeIssue(
            'SAVE-QUEST-UNKNOWN',
            `quests.${questId}`,
            `Quest "${questId}" is not admitted content.`,
            'an admitted quest id',
            questId,
          ),
        );
        continue;
      }
      const beatIndex = quest.beatIds.indexOf(entry.beatId);
      if (beatIndex < 0) {
        issues.push(
          shapeIssue(
            'SAVE-QUEST-BEAT-UNKNOWN',
            `quests.${questId}.beatId`,
            `Beat "${entry.beatId}" is not a beat of quest "${questId}".`,
            quest.beatIds,
            entry.beatId,
          ),
        );
        continue;
      }
      if (
        entry.status === 'complete' &&
        beatIndex !== quest.beatIds.length - 1
      ) {
        issues.push(
          shapeIssue(
            'SAVE-QUEST-STATE-INCONSISTENT',
            `quests.${questId}`,
            `A completed quest must sit on its final beat, not "${entry.beatId}".`,
            quest.beatIds[quest.beatIds.length - 1] ?? null,
            entry.beatId,
          ),
        );
      }
    }
  }

  if (facts.flags !== undefined) {
    const flagById = new Map(
      facts.flags.map((flag) => [flag.id, flag] as const),
    );
    const groupMembers = new Map<string, string[]>();
    for (const flagId of snapshot.flags) {
      const flag = flagById.get(flagId);
      if (flag === undefined) {
        const discoveryId = flagId.startsWith('discovery.')
          ? flagId.slice('discovery.'.length)
          : null;
        if (
          discoveryId !== null &&
          facts.discoveryIds?.includes(discoveryId) === true
        ) {
          continue;
        }
        issues.push(
          shapeIssue(
            'SAVE-FLAG-UNKNOWN',
            'flags',
            `Flag "${flagId}" is not declared content.`,
            'a declared flag id',
            flagId,
          ),
        );
        continue;
      }
      if (flag.group !== undefined) {
        const members = groupMembers.get(flag.group) ?? [];
        members.push(flagId);
        groupMembers.set(flag.group, members);
      }
    }
    for (const groupId of [...groupMembers.keys()].sort()) {
      const members = groupMembers.get(groupId)!;
      if (members.length > 1) {
        issues.push(
          shapeIssue(
            'SAVE-FLAG-GROUP-EXCLUSIVE',
            'flags',
            `Exclusive flag group "${groupId}" holds more than one member.`,
            'at most one member',
            [...members].sort(),
          ),
        );
      }
    }
  }

  if (snapshot.pins.length > 0) {
    const knownSites = new Set(facts.mapSiteIds);
    const discoveredSites = new Set([
      ...snapshot.world.discoveredWaypoints,
      ...snapshot.world.discoveredPois,
    ]);
    snapshot.pins.forEach((pin, pinIndex) => {
      const location = `pins[${pinIndex}]`;
      if (!knownSites.has(pin)) {
        issues.push(
          shapeIssue(
            'SAVE-PIN-UNKNOWN',
            location,
            `Player pin "${pin}" is not an authored map location.`,
            'an authored map site id',
            pin,
          ),
        );
        return;
      }
      if (!discoveredSites.has(pin)) {
        issues.push(
          shapeIssue(
            'SAVE-PIN-UNDISCOVERED',
            location,
            `Player pin "${pin}" names a location this save has not discovered.`,
            'a discovered waypoint or point of interest',
            pin,
          ),
        );
      }
    });
  }

  return issues;
}
