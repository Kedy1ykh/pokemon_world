import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  UNIQUE_SLOT_MATRIX_ROW_IDS,
  acquire,
  advanceQuests,
  changeInstanceForm,
  computeSaveChecksum,
  consumeBall,
  createSaveExportEnvelope,
  deriveUniqueSlotMatrix,
  depositInstance,
  markSpeciesSeen,
  parseSaveExport,
  releaseInstance,
  replaceSaveBody,
  saveSnapshotBodyV2Schema,
  serializeSaveFile,
  validateSaveSnapshot,
  type AcquisitionPlan,
  type AcquisitionRequest,
  type GameContent,
  type NewPokemonInstance,
  type PokemonInstance,
  type Quest,
  type SaveContentFacts,
  type SaveSnapshot,
  type UniqueSlot,
  type UniqueSlotMatrixReport,
  type UniqueSlotMatrixRow,
  type UniqueSlotMatrixRowId,
} from '@pokeworld/core';
import {
  acquireUniqueInSnapshot,
  createInitialAppState,
  handleAppCommand,
  loadGameplayContent,
  loadQuestCatalog,
  loadWorldCatalog,
  resolveActiveUniqueSpawns,
  type AppState,
  type QuestCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  cleanupTempDirs,
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import { SAVE_FIXTURE_PATH } from './support/save-fixture';
import {
  extendGameContent,
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';
import { createMemorySaveService } from './support/memory-save-service';
import { TOWN_START, testTownMap } from './support/world-fixtures';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

let content: ProductionSaveContent;
let game: GameContent;
let quests: QuestCatalog;
let world: WorldCatalog;
let fixture: SaveSnapshot;
let matrix: UniqueSlotMatrixReport;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [game, quests, world] = await Promise.all([
    loadGameplayContent(content.session),
    loadQuestCatalog(content.session),
    loadWorldCatalog(content.session),
  ]);
  fixture = JSON.parse(
    readFileSync(SAVE_FIXTURE_PATH, 'utf8'),
  ) as SaveSnapshot;
  const manifest = JSON.parse(
    readFileSync(
      new URL('../acceptance/manifest.json', import.meta.url),
      'utf8',
    ),
  ) as { plan: AcquisitionPlan };
  const plan = manifest.plan;
  const scopeSpecies = new Set(plan.targets.speciesIds);
  const uniqueQuests = Object.values(quests.quests)
    .filter(
      (quest): quest is Extract<Quest, { kind: 'legendary-mythical' }> =>
        quest.kind === 'legendary-mythical',
    )
    .map((quest) => ({
      questId: quest.id,
      speciesId: quest.speciesId,
      acquisition: quest.uniqueEncounter.acquisition,
    }));
  matrix = deriveUniqueSlotMatrix(
    {
      contentVersion: content.contentVersion,
      species: content.facts.species,
      uniqueSpeciesIds: content.facts.uniqueSpeciesIds,
      forms: content.facts.forms,
      uniqueEvolutionRoutes: content.facts.uniqueEvolutionRoutes ?? [],
      perSaveAlternatives: content.facts.perSaveAlternatives,
      uniqueQuests,
    },
    {
      speciesIds: plan.targets.speciesIds,
      formKeys: content.facts.forms
        .filter((form) => scopeSpecies.has(form.speciesId))
        .map((form) => form.key),
      questIds: plan.scope.questIds,
    },
  );
}, 180_000);

afterAll(cleanupTempDirs);

function allInstances(snapshot: SaveSnapshot): PokemonInstance[] {
  return [
    ...snapshot.party.instances,
    ...snapshot.boxes.boxes.flatMap((box) => box.instances),
  ];
}

function instancesOf(
  snapshot: SaveSnapshot,
  speciesId: string,
): PokemonInstance[] {
  return allInstances(snapshot).filter(
    (instance) => instance.speciesId === speciesId,
  );
}

function slotFor(snapshot: SaveSnapshot, speciesId: string): UniqueSlot {
  const slot = snapshot.uniqueSlots.find(
    (candidate) => candidate.speciesId === speciesId,
  );
  if (slot === undefined) throw new Error(`Missing unique slot "${speciesId}".`);
  return slot;
}

function rewriteSnapshot(
  snapshot: SaveSnapshot,
  changes: Partial<Omit<SaveSnapshot, 'checksum'>>,
): SaveSnapshot {
  const { checksum: _checksum, ...body } = snapshot;
  const parsed = saveSnapshotBodyV2Schema.parse({ ...body, ...changes });
  return { ...parsed, checksum: computeSaveChecksum(parsed) };
}

async function saveLoadBoundary(
  snapshot: SaveSnapshot,
  facts: SaveContentFacts,
): Promise<SaveSnapshot> {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, facts),
  });
  const write = await memory.service.writeSnapshot('slot-1', snapshot);
  expect(write.ok).toBe(true);
  const read = await memory.service.readSlot('slot-1');
  expect(read.outcome).toBe('loaded');
  if (read.outcome !== 'loaded' || read.snapshot === undefined) {
    throw new Error('The save/load boundary did not load the written save.');
  }
  expect(read.snapshot).toEqual(snapshot);
  expect(validateSaveSnapshot(read.snapshot, facts)).toEqual([]);
  return read.snapshot;
}

function productionInstance(
  targetGame: GameContent,
  speciesId: string,
  id: string,
  overrides: Partial<NewPokemonInstance> = {},
): NewPokemonInstance {
  const species = targetGame.progression.species[speciesId];
  if (species === undefined) throw new Error(`Unknown species "${speciesId}".`);
  const formKey = overrides.formKey ?? species.defaultFormKey;
  const form = targetGame.progression.forms[formKey];
  if (form === undefined) throw new Error(`Unknown form "${formKey}".`);
  const abilitySlot =
    form.abilitySlots.find((slot) => !slot.hidden) ?? form.abilitySlots[0];
  if (abilitySlot === undefined) {
    throw new Error(`Form "${formKey}" has no ability slots.`);
  }
  const nature = Object.keys(targetGame.progression.natures).sort()[0];
  if (nature === undefined) throw new Error('No natures are admitted.');
  return {
    id,
    speciesId,
    formKey,
    level: 10,
    abilityId: abilitySlot.abilityId,
    nature,
    gender: 'genderless',
    ...overrides,
  };
}

function acquireOrThrow(
  targetGame: GameContent,
  snapshot: SaveSnapshot,
  request: AcquisitionRequest,
) {
  const result = acquire(snapshot, request, targetGame);
  if (!result.ok) {
    throw new Error(
      `Expected a successful acquisition, got "${result.reason}".`,
    );
  }
  return result;
}

function acquireSpecies(
  snapshot: SaveSnapshot,
  speciesId: string,
  id: string,
  kind: 'capture' | 'gift' = 'capture',
  overrides: Partial<NewPokemonInstance> = {},
) {
  return acquireOrThrow(game, snapshot, {
    kind,
    instance: productionInstance(game, speciesId, id, overrides),
  });
}

function uniqueQuestForSpecies(speciesId: string): Quest | null {
  for (const quest of Object.values(quests.quests)) {
    if (
      quest.kind === 'legendary-mythical' &&
      quest.speciesId === speciesId
    ) {
      return quest;
    }
  }
  return null;
}

function questReadySnapshot(
  quest: Quest,
  items: readonly { readonly itemId: string; readonly quantity: number }[] = [],
): SaveSnapshot {
  const finalBeat = quest.beats[quest.beats.length - 1];
  if (finalBeat === undefined) throw new Error('A quest needs a beat.');
  return replaceSaveBody(fixture, {
    quests: {
      ...fixture.quests,
      [quest.id]: { status: 'active', beatId: finalBeat.id },
    },
    ...(items.length === 0
      ? {}
      : { bag: { items: [...items], keyItems: [], tms: [] } }),
  });
}

function advanceUniqueQuest(
  snapshot: SaveSnapshot,
  quest: Quest,
): SaveSnapshot {
  const result = advanceQuests(snapshot, {
    questDefinitions: { [quest.id]: quest },
    flagGroups: quests.flagGroups,
    facts: game.save,
    acquireUnique: (current, speciesId) =>
      acquireUniqueInSnapshot(current, speciesId, game, quests),
  });
  if (!result.ok) {
    throw new Error(`The quest could not advance: ${result.reason}.`);
  }
  return result.snapshot;
}

function failedUniqueAttempt(
  snapshot: SaveSnapshot,
  speciesId: string,
): SaveSnapshot {
  const consumed = consumeBall(snapshot, 'poke-ball');
  if (!consumed.ok) {
    throw new Error(`The failed attempt could not throw a ball: ${consumed.reason}.`);
  }
  return markSpeciesSeen(consumed.snapshot, speciesId);
}

async function uniqueSpawnMap(speciesId: string) {
  for (const mapId of Object.keys(world.indexByMapId).sort()) {
    const map = await world.loadMap(mapId);
    const spawn = map.spawns.find(
      (candidate) =>
        candidate.role === 'unique' && candidate.referenceId === speciesId,
    );
    if (spawn !== undefined) return { mapId, map, spawn };
  }
  throw new Error(`No authored unique spawn for "${speciesId}".`);
}

function mapScreenState(
  snapshot: SaveSnapshot,
  fastTravelDisabledReason: string,
): AppState {
  return {
    ...createInitialAppState(),
    slotsLoaded: true,
    phase: 'overworld',
    screen: 'map',
    activeSlotId: 'slot-1',
    save: replaceSaveBody(snapshot, {
      world: {
        ...snapshot.world,
        discoveredWaypoints: [
          ...new Set([...snapshot.world.discoveredWaypoints, 'test-waypoint']),
        ],
      },
    }),
    world: {
      mapId: 'test-town',
      map: testTownMap(),
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
      player: TOWN_START,
      transitioning: false,
      spawns: {
        mapId: 'test-town',
        timePhase: 'day',
        weather: 'clear',
        spawns: [],
        defeatedSpawnIds: [],
      },
      fastTravelDisabledReason,
    },
  };
}

function syntheticQuest(
  questId: string,
  speciesId: string,
  acquisition: 'capture' | 'gift' | 'choice' | 'evolution',
): Quest {
  return {
    id: questId,
    kind: 'legendary-mythical',
    speciesId,
    title: 'Fixture Unique',
    journal: { lead: 'A unique species waits at the fixture site.' },
    leads: [
      {
        id: 'fixture-lead',
        kind: 'environmental',
        source: { interactionId: 'fixture-lead' },
      },
    ],
    beats: [
      {
        id: 'confrontation',
        title: 'Fixture Confrontation',
        goal: 'Acquire the unique species.',
        objectives: [
          {
            id: 'unique-acquired',
            text: 'Acquire the unique species',
            doneWhen: {
              uniqueSlot: { speciesId, state: 'acquired' },
            },
          },
        ],
        effects: [{ acquireUnique: { speciesId } }],
      },
    ],
    uniqueEncounter: {
      speciesId,
      site: { lairId: 'fixture-lair' },
      level: 10,
      acquisition,
    },
  };
}

function fixtureCatalog(questList: readonly Quest[]): QuestCatalog {
  return {
    contentVersion: 'sha256-fixture',
    quests: Object.fromEntries(
      questList.map((quest) => [quest.id, quest] as const),
    ),
    discoveries: {},
    flags: [],
    flagGroups: {},
  };
}

function withActiveQuest(
  snapshot: SaveSnapshot,
  quest: Quest,
): SaveSnapshot {
  const finalBeat = quest.beats[quest.beats.length - 1];
  if (finalBeat === undefined) throw new Error('A quest needs a beat.');
  return replaceSaveBody(snapshot, {
    quests: {
      ...snapshot.quests,
      [quest.id]: { status: 'active', beatId: finalBeat.id },
    },
  });
}

function syntheticBase(): { readonly game: GameContent; readonly snapshot: SaveSnapshot } {
  const syntheticGame = testGameContent();
  return {
    game: syntheticGame,
    snapshot: gameSnapshot({
      party: [
        gameInstance(syntheticGame, {
          id: 'starter',
          speciesId: 'species-a',
        }),
      ],
    }),
  };
}

function acquireSyntheticUnique(
  syntheticGame: GameContent,
  snapshot: SaveSnapshot,
  speciesId: string,
  id: string,
  overrides: Partial<NewPokemonInstance> = {},
) {
  return acquireOrThrow(syntheticGame, snapshot, {
    kind: 'gift',
    instance: gameInstance(syntheticGame, {
      id,
      speciesId,
      level: 20,
      gender: 'genderless',
      ...overrides,
    }),
  });
}

function completeFixtureQuest(
  syntheticGame: GameContent,
  snapshot: SaveSnapshot,
  quest: Quest,
  catalog: QuestCatalog,
): SaveSnapshot {
  const result = advanceQuests(snapshot, {
    questDefinitions: { [quest.id]: quest },
    flagGroups: {},
    facts: syntheticGame.save,
    acquireUnique: (current, speciesId) =>
      acquireUniqueInSnapshot(current, speciesId, syntheticGame, catalog),
  });
  if (!result.ok) throw new Error(`The fixture quest failed: ${result.reason}.`);
  return result.snapshot;
}

function evolutionOutcomeFor(
  sourceFormKey: string,
  targetFormKey: string,
) {
  const outcome = game.progression.evolutionOutcomes.find(
    (candidate) =>
      candidate.sourceFormKey === sourceFormKey &&
      candidate.targetFormKey === targetFormKey,
  );
  if (outcome === undefined) {
    throw new Error(
      `Missing evolution outcome "${sourceFormKey}" -> "${targetFormKey}".`,
    );
  }
  return outcome;
}

function uniqueEvolutionOutcomeFor(
  sourceSpeciesId: string,
  targetSpeciesId: string,
) {
  const targetDefaultFormKey =
    game.progression.species[targetSpeciesId]?.defaultFormKey;
  const candidates = game.progression.evolutionOutcomes
    .filter((outcome) => {
      const source = game.progression.forms[outcome.sourceFormKey];
      const target = game.progression.forms[outcome.targetFormKey];
      return (
        source?.speciesId === sourceSpeciesId &&
        target?.speciesId === targetSpeciesId &&
        outcome.uniqueSlotRule === 'fills-if-free'
      );
    })
    .sort((left, right) => left.id.localeCompare(right.id));
  const outcome =
    candidates.find(
      (candidate) => candidate.targetFormKey === targetDefaultFormKey,
    ) ?? candidates[0];
  if (outcome === undefined) {
    throw new Error(
      `Missing unique evolution "${sourceSpeciesId}" -> "${targetSpeciesId}".`,
    );
  }
  return outcome;
}

function acquireAndEvolveUnique(
  sourceSpeciesId: string,
  targetSpeciesId: string,
  instanceId: string,
): SaveSnapshot {
  const outcome = uniqueEvolutionOutcomeFor(sourceSpeciesId, targetSpeciesId);
  let snapshot = acquireSpecies(
    fixture,
    sourceSpeciesId,
    instanceId,
    'gift',
    { level: 60 },
  ).snapshot;
  if (outcome.itemUse !== undefined) {
    snapshot = withBagItems(snapshot, [outcome.itemUse.itemId]);
  }
  const friendship = outcome.conditions.find(
    (condition) => condition.kind === 'friendship',
  );
  if (friendship !== undefined) {
    snapshot = withInstanceFriendship(
      snapshot,
      instanceId,
      friendship.minimum,
    );
  }
  return acquireOrThrow(game, snapshot, {
    kind: 'evolution',
    instanceId,
    outcomeId: outcome.id,
  }).snapshot;
}

function uniqueEvolutionPair(row: UniqueSlotMatrixRow): Array<{
  readonly sourceSpeciesId: string;
  readonly targetSpeciesId: string;
}> {
  return row.subjectIds.map((subject) => {
    const [sourceSpeciesId, targetSpeciesId] = subject.split('->');
    if (sourceSpeciesId === undefined || targetSpeciesId === undefined) {
      throw new Error(`Malformed unique evolution route "${subject}".`);
    }
    return { sourceSpeciesId, targetSpeciesId };
  });
}

function withBagItems(
  snapshot: SaveSnapshot,
  itemIds: readonly string[],
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    bag: {
      items: itemIds.map((itemId) => ({ itemId, quantity: 1 })),
      keyItems: [],
      tms: [],
    },
  });
}

function withInstanceFriendship(
  snapshot: SaveSnapshot,
  instanceId: string,
  friendship: number,
): SaveSnapshot {
  return rewriteSnapshot(snapshot, {
    party: {
      instances: snapshot.party.instances.map((instance) =>
        instance.id === instanceId ? { ...instance, friendship } : instance,
      ),
    },
    boxes: {
      boxes: snapshot.boxes.boxes.map((box) => ({
        ...box,
        instances: box.instances.map((instance) =>
          instance.id === instanceId ? { ...instance, friendship } : instance,
        ),
      })),
    },
  });
}

const ROW_HANDLERS: Partial<
  Record<UniqueSlotMatrixRowId, (row: UniqueSlotMatrixRow) => Promise<void> | void>
> = {
  async U1(row) {
    expect(row.subjectIds).toEqual(
      [...content.facts.uniqueSpeciesIds].sort(),
    );
    expect(fixture.uniqueSlots).toHaveLength(94);
    const unique = new Set(content.facts.uniqueSpeciesIds);
    for (const slot of fixture.uniqueSlots) {
      expect(unique.has(slot.speciesId)).toBe(true);
      expect(slot.state).toBe('unacquired');
      expect('ownerInstanceId' in slot).toBe(false);
    }
    expect(allInstances(fixture).filter((instance) => unique.has(instance.speciesId))).toEqual([]);
    for (const quest of Object.values(quests.quests)) {
      expect(fixture.quests[quest.id]?.status).not.toBe('complete');
    }
    await saveLoadBoundary(fixture, content.facts);
  },

  async U2(row) {
    for (const speciesId of row.subjectIds) {
      const first = acquireSpecies(fixture, speciesId, `${speciesId}-capture-1`);
      expect(first.acquired).toMatchObject({
        instanceId: `${speciesId}-capture-1`,
        speciesId,
        uniqueSlotFilled: true,
        uniqueSpeciesId: speciesId,
      });
      const acquired = first.snapshot;
      expect(instancesOf(acquired, speciesId)).toHaveLength(1);
      expect(slotFor(acquired, speciesId)).toEqual({
        speciesId,
        state: 'acquired',
        ownerInstanceId: `${speciesId}-capture-1`,
      });

      for (const kind of ['capture', 'gift'] as const) {
        const second = acquire(acquired, {
          kind,
          instance: productionInstance(
            game,
            speciesId,
            `${speciesId}-${kind}-2`,
          ),
        }, game);
        expect(second).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
      }
      const afterQuestEffect = acquireUniqueInSnapshot(
        acquired,
        speciesId,
        game,
        quests,
      );
      expect(instancesOf(afterQuestEffect, speciesId)).toHaveLength(1);
      expect(slotFor(afterQuestEffect, speciesId)).toEqual(
        slotFor(acquired, speciesId),
      );
      const afterEncounter = markSpeciesSeen(acquired, speciesId);
      expect(instancesOf(afterEncounter, speciesId)).toHaveLength(1);
      expect(slotFor(afterEncounter, speciesId).state).toBe('acquired');
      await saveLoadBoundary(acquired, content.facts);
    }
  },

  async U3(row) {
    expect(row.subjectIds.length).toBeGreaterThan(0);
    for (const questId of row.subjectIds) {
      const quest = quests.quests[questId];
      if (
        quest === undefined ||
        quest.kind !== 'legendary-mythical' ||
        (quest.uniqueEncounter.acquisition !== 'gift' &&
          quest.uniqueEncounter.acquisition !== 'choice')
      ) {
        throw new Error(
          `Expected a gift/choice unique quest "${questId}".`,
        );
      }
      const ready = questReadySnapshot(quest, [
        { itemId: 'poke-ball', quantity: 1 },
      ]);
      const acquired = acquireUniqueInSnapshot(
        ready,
        quest.speciesId,
        game,
        quests,
      );
      expect(slotFor(acquired, quest.speciesId)).toEqual({
        speciesId: quest.speciesId,
        state: 'acquired',
        ownerInstanceId: `unique-${quest.speciesId}`,
      });
      expect(instancesOf(acquired, quest.speciesId)).toHaveLength(1);
      // Gift and choice acquisition does not spend a capture ball.
      expect(acquired.bag).toEqual(ready.bag);
      const completed = advanceUniqueQuest(acquired, quest);
      expect(completed.quests[questId]).toEqual({
        status: 'complete',
        beatId: quest.beats[quest.beats.length - 1]!.id,
      });
      expect(instancesOf(completed, quest.speciesId)).toHaveLength(1);
      expect(validateSaveSnapshot(completed, content.facts)).toEqual([]);
      await saveLoadBoundary(completed, content.facts);
    }
  },

  async U4(row) {
    expect(row.subjectIds.length).toBeGreaterThan(0);
    for (const { sourceSpeciesId, targetSpeciesId } of uniqueEvolutionPair(row)) {
      const snapshot = acquireAndEvolveUnique(
        sourceSpeciesId,
        targetSpeciesId,
        `${sourceSpeciesId}-${targetSpeciesId}-u4`,
      );
      expect(instancesOf(snapshot, sourceSpeciesId)).toEqual([]);
      expect(instancesOf(snapshot, targetSpeciesId)).toHaveLength(1);
      expect(slotFor(snapshot, targetSpeciesId)).toEqual({
        speciesId: targetSpeciesId,
        state: 'acquired',
        ownerInstanceId: `${sourceSpeciesId}-${targetSpeciesId}-u4`,
      });
      expect(validateSaveSnapshot(snapshot, content.facts)).toEqual([]);
      await saveLoadBoundary(snapshot, content.facts);
    }
  },

  async U5(row) {
    expect(row.subjectIds.length).toBeGreaterThan(0);
    for (const { sourceSpeciesId, targetSpeciesId } of uniqueEvolutionPair(row)) {
      const outcome = uniqueEvolutionOutcomeFor(
        sourceSpeciesId,
        targetSpeciesId,
      );
      const sourceId = `${sourceSpeciesId}-${targetSpeciesId}-u5-source`;
      let snapshot = acquireSpecies(
        fixture,
        sourceSpeciesId,
        sourceId,
        'gift',
        { level: 60 },
      ).snapshot;
      snapshot = acquireSpecies(
        snapshot,
        targetSpeciesId,
        `${sourceSpeciesId}-${targetSpeciesId}-u5-owner`,
        'gift',
      ).snapshot;
      if (outcome.itemUse !== undefined) {
        snapshot = withBagItems(snapshot, [outcome.itemUse.itemId]);
      }
      const friendship = outcome.conditions.find(
        (condition) => condition.kind === 'friendship',
      );
      if (friendship !== undefined) {
        snapshot = withInstanceFriendship(
          snapshot,
          sourceId,
          friendship.minimum,
        );
      }
      const refused = acquire(snapshot, {
        kind: 'evolution',
        instanceId: sourceId,
        outcomeId: outcome.id,
      }, game);
      expect(refused).toMatchObject({
        ok: false,
        reason: 'unique-slot-filled',
      });
      expect(
        instancesOf(snapshot, sourceSpeciesId).some(
          (instance) => instance.id === sourceId,
        ),
      ).toBe(true);
      expect(instancesOf(snapshot, targetSpeciesId)).toHaveLength(1);
      expect(slotFor(snapshot, targetSpeciesId)).toEqual({
        speciesId: targetSpeciesId,
        state: 'acquired',
        ownerInstanceId: `${sourceSpeciesId}-${targetSpeciesId}-u5-owner`,
      });
      expect(validateSaveSnapshot(snapshot, content.facts)).toEqual([]);
      await saveLoadBoundary(snapshot, content.facts);
    }
  },

  async U6(row) {
    for (const questId of row.subjectIds) {
      const quest = quests.quests[questId];
      if (quest === undefined || quest.kind !== 'legendary-mythical') {
        throw new Error(`Expected a unique quest "${questId}".`);
      }
      const speciesId = quest.speciesId;
      const ready = questReadySnapshot(quest, [
        { itemId: 'poke-ball', quantity: 1 },
      ]);
      const spawn = await uniqueSpawnMap(speciesId);
      expect(
        resolveActiveUniqueSpawns({
          map: spawn.map,
          snapshot: ready,
          catalog: quests,
          game,
        }),
      ).toHaveLength(1);

      const keysBefore = Object.keys(ready).sort();
      const failed = failedUniqueAttempt(ready, speciesId);
      expect(Object.keys(failed).sort()).toEqual(keysBefore);
      expect(slotFor(failed, speciesId).state).toBe('unacquired');
      expect(instancesOf(failed, speciesId)).toEqual([]);
      expect(failed.quests[questId]).toEqual(ready.quests[questId]);
      expect(
        resolveActiveUniqueSpawns({
          map: spawn.map,
          snapshot: failed,
          catalog: quests,
          game,
        }),
      ).toHaveLength(1);

      const loaded = await saveLoadBoundary(failed, content.facts);
      expect(slotFor(loaded, speciesId).state).toBe('unacquired');
      expect(loaded.quests[questId]).toEqual(ready.quests[questId]);
      expect(
        resolveActiveUniqueSpawns({
          map: spawn.map,
          snapshot: loaded,
          catalog: quests,
          game,
        }),
      ).toHaveLength(1);
    }
  },

  async U7(row) {
    for (const questId of row.subjectIds) {
      const quest = quests.quests[questId];
      if (quest === undefined || quest.kind !== 'legendary-mythical') {
        throw new Error(`Expected a unique quest "${questId}".`);
      }
      const speciesId = quest.speciesId;
      const failed = failedUniqueAttempt(
        questReadySnapshot(quest, [{ itemId: 'poke-ball', quantity: 1 }]),
        speciesId,
      );
      const retried = acquireSpecies(
        failed,
        speciesId,
        `${speciesId}-retry-1`,
      );
      expect(retried.acquired).toMatchObject({
        instanceId: `${speciesId}-retry-1`,
        uniqueSlotFilled: true,
        uniqueSpeciesId: speciesId,
      });
      expect(instancesOf(retried.snapshot, speciesId)).toHaveLength(1);
      expect(slotFor(retried.snapshot, speciesId)).toEqual({
        speciesId,
        state: 'acquired',
        ownerInstanceId: `${speciesId}-retry-1`,
      });
      const again = acquire(retried.snapshot, {
        kind: 'capture',
        instance: productionInstance(game, speciesId, `${speciesId}-retry-2`),
      }, game);
      expect(again).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
      expect(retried.snapshot.quests[questId]).toEqual(failed.quests[questId]);
      const spawn = await uniqueSpawnMap(speciesId);
      expect(
        resolveActiveUniqueSpawns({
          map: spawn.map,
          snapshot: retried.snapshot,
          catalog: quests,
          game,
        }),
      ).toEqual([]);
      await saveLoadBoundary(retried.snapshot, content.facts);
    }
  },

  async U8(row) {
    for (const speciesId of row.subjectIds) {
      const quest = uniqueQuestForSpecies(speciesId);
      const initial = fixture;
      const failed =
        quest === null
          ? initial
          : failedUniqueAttempt(
              questReadySnapshot(quest, [
                { itemId: 'poke-ball', quantity: 1 },
              ]),
              speciesId,
            );
      const captured = acquireSpecies(
        initial,
        speciesId,
        `${speciesId}-u8`,
      ).snapshot;
      const completed =
        quest === null
          ? captured
          : advanceUniqueQuest(
              replaceSaveBody(captured, {
                quests: {
                  ...captured.quests,
                  [quest.id]: {
                    status: 'active',
                    beatId: quest.beats[quest.beats.length - 1]!.id,
                  },
                },
              }),
              quest,
            );

      for (const snapshot of [initial, failed, captured, completed]) {
        const loaded = await saveLoadBoundary(snapshot, content.facts);
        expect(loaded).toEqual(snapshot);
        expect(
          loaded.uniqueSlots.filter((slot) => slot.state === 'acquired'),
        ).toEqual(
          snapshot.uniqueSlots.filter((slot) => slot.state === 'acquired'),
        );
        expect(loaded.quests).toEqual(snapshot.quests);
        expect(allInstances(loaded)).toEqual(allInstances(snapshot));
      }

      const invalid = rewriteSnapshot(captured, {
        uniqueSlots: captured.uniqueSlots.map((slot) =>
          slot.speciesId === speciesId
            ? {
                speciesId,
                state: 'acquired' as const,
                ownerInstanceId: 'missing-owner',
              }
            : slot,
        ),
      });
      expect(validateSaveSnapshot(invalid, content.facts).map((issue) => issue.code)).toContain(
        'SAVE-UNIQUE-SLOT-OWNER-MISSING',
      );
      const memory = createMemorySaveService({
        validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
      });
      expect(
        await memory.service.writeSnapshot('slot-1', captured),
      ).toMatchObject({ ok: true });
      expect(
        await memory.service.writeSnapshot('slot-1', invalid),
      ).toMatchObject({ ok: false, reason: 'invalid' });
      const read = await memory.service.readSlot('slot-1');
      expect(read.outcome).toBe('loaded');
      if (read.outcome === 'loaded' && read.snapshot !== undefined) {
        expect(read.snapshot).toEqual(captured);
      }
    }
  },

  async U9(row) {
    for (const questId of row.subjectIds) {
      const quest = quests.quests[questId];
      if (quest === undefined || quest.kind !== 'legendary-mythical') {
        throw new Error(`Expected a unique quest "${questId}".`);
      }
      const speciesId = quest.speciesId;
      const spawn = await uniqueSpawnMap(speciesId);
      const index = world.worldIndexByMapId[spawn.mapId];
      expect(index?.fastTravel).toBe('disabled');
      expect(index?.fastTravelReason).toBeTruthy();

      const ready = questReadySnapshot(quest);
      const first = resolveActiveUniqueSpawns({
        map: spawn.map,
        snapshot: ready,
        catalog: quests,
        game,
      });
      const second = resolveActiveUniqueSpawns({
        map: spawn.map,
        snapshot: ready,
        catalog: quests,
        game,
      });
      expect(first).toHaveLength(1);
      expect(second).toEqual(first);
      expect(ready.quests[questId]).toEqual({
        status: 'active',
        beatId: quest.beats[quest.beats.length - 1]!.id,
      });
      expect(slotFor(ready, speciesId).state).toBe('unacquired');

      const acquired = acquireSpecies(
        ready,
        speciesId,
        `${speciesId}-u9`,
      ).snapshot;
      expect(
        resolveActiveUniqueSpawns({
          map: spawn.map,
          snapshot: acquired,
          catalog: quests,
          game,
        }),
      ).toEqual([]);
      expect(slotFor(acquired, speciesId).state).toBe('acquired');
      expect(acquired.quests[questId]).toEqual(ready.quests[questId]);
      const loaded = await saveLoadBoundary(acquired, content.facts);
      expect(slotFor(loaded, speciesId).state).toBe('acquired');
      expect(loaded.quests[questId]).toEqual(ready.quests[questId]);

      const blocked = handleAppCommand(
        mapScreenState(loaded, index!.fastTravelReason ?? 'Disabled.'),
        { type: 'world.fastTravel', waypointId: 'test-waypoint' },
        { game },
      );
      expect(blocked.state.error?.code).toBe('error.fast-travel-unavailable');
      expect(blocked.effects).toEqual([]);
      expect(blocked.state.save).toEqual(mapScreenState(loaded, index!.fastTravelReason ?? 'Disabled.').save);
    }
  },

  async U11(row) {
    for (const speciesId of row.subjectIds) {
      const acquired = acquireSpecies(
        fixture,
        speciesId,
        `${speciesId}-export`,
      ).snapshot;
      const envelope = createSaveExportEnvelope(acquired, FIXED_NOW);
      const parsed = parseSaveExport(JSON.parse(serializeSaveFile(envelope)));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.snapshot).toEqual(acquired);
      expect(validateSaveSnapshot(parsed.snapshot, content.facts)).toEqual([]);

      const memory = createMemorySaveService({
        validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
      });
      const inspection = await memory.service.inspectImport(
        JSON.parse(serializeSaveFile(envelope)),
      );
      expect(inspection).toMatchObject({ ok: true });
      await memory.service.writeSnapshot('slot-1', fixture);
      expect(
        await memory.service.importSnapshot('slot-2', parsed.snapshot),
      ).toMatchObject({ ok: true });
      expect(
        await memory.service.importSnapshot('slot-2', parsed.snapshot),
      ).toMatchObject({ ok: true });
      expect(memory.stored.get('slot-2')).toHaveLength(1);

      const imported = await memory.service.readSlot('slot-2');
      expect(imported.outcome).toBe('loaded');
      if (imported.outcome === 'loaded' && imported.snapshot !== undefined) {
        expect(imported.snapshot).toEqual(acquired);
        expect(slotFor(imported.snapshot, speciesId).state).toBe('acquired');
      }
      const independent = await memory.service.readSlot('slot-1');
      expect(independent.outcome).toBe('loaded');
      if (
        independent.outcome === 'loaded' &&
        independent.snapshot !== undefined
      ) {
        expect(slotFor(independent.snapshot, speciesId).state).toBe('unacquired');
      }
    }
  },

  async U12(row) {
    for (const speciesId of row.subjectIds) {
      const acquired = acquireSpecies(
        fixture,
        speciesId,
        `${speciesId}-recovery`,
      ).snapshot;
      const dangling = rewriteSnapshot(acquired, {
        uniqueSlots: acquired.uniqueSlots.map((slot) =>
          slot.speciesId === speciesId
            ? {
                speciesId,
                state: 'acquired' as const,
                ownerInstanceId: 'missing-owner',
              }
            : slot,
        ),
      });
      const extraInstance = rewriteSnapshot(acquired, {
        boxes: {
          boxes: [
            {
              id: 'box-1',
              name: 'Box 1',
              instances: [
                ...acquired.boxes.boxes.flatMap((box) => box.instances),
                {
                  ...instancesOf(acquired, speciesId)[0]!,
                  id: `${speciesId}-duplicate`,
                },
              ],
            },
          ],
        },
      });
      expect(validateSaveSnapshot(dangling, content.facts)).not.toEqual([]);
      expect(validateSaveSnapshot(extraInstance, content.facts)).not.toEqual([]);

      for (const good of [fixture, acquired]) {
        const memory = createMemorySaveService({
          validate: (candidate) =>
            validateSaveSnapshot(candidate, content.facts),
        });
        memory.stored.set('slot-1', [
          { id: 'corrupt-1', snapshot: dangling },
          { id: 'corrupt-2', snapshot: extraInstance },
          { id: 'good', snapshot: good },
        ]);
        const read = await memory.service.readSlot('slot-1');
        expect(read.outcome).toBe('recovered');
        if (read.outcome !== 'recovered' || read.snapshot === undefined) {
          continue;
        }
        expect(read.snapshot).toEqual(good);
        expect(validateSaveSnapshot(read.snapshot, content.facts)).toEqual([]);
        expect(slotFor(read.snapshot, speciesId)).toEqual(
          slotFor(good, speciesId),
        );
      }

      const allBad = createMemorySaveService({
        validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
      });
      allBad.stored.set('slot-1', [
        { id: 'corrupt-1', snapshot: dangling },
        { id: 'corrupt-2', snapshot: extraInstance },
      ]);
      expect((await allBad.service.readSlot('slot-1')).outcome).toBe(
        'unrecoverable',
      );
    }
  },

  async U13(row) {
    for (const speciesId of row.subjectIds) {
      const memory = createMemorySaveService({
        validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
      });
      const slotIds = ['slot-1', 'slot-2', 'slot-3'] as const;
      const snapshots = slotIds.map((slotId) => {
        let snapshot = acquireSpecies(
          fixture,
          speciesId,
          `${speciesId}-${slotId}`,
        ).snapshot;
        if (slotId === 'slot-1') {
          snapshot = replaceSaveBody(snapshot, {
            completion: {
              ...snapshot.completion,
              marks: ['pokedex-complete'],
            },
          });
        }
        return snapshot;
      });
      for (const [index, slotId] of slotIds.entries()) {
        expect(
          await memory.service.writeSnapshot(slotId, snapshots[index]!),
        ).toMatchObject({ ok: true });
      }
      for (const [index, slotId] of slotIds.entries()) {
        const read = await memory.service.readSlot(slotId);
        expect(read.outcome).toBe('loaded');
        if (read.outcome !== 'loaded' || read.snapshot === undefined) continue;
        expect(read.snapshot).toEqual(snapshots[index]);
        expect(slotFor(read.snapshot, speciesId).state).toBe('acquired');
      }
      const first = await memory.service.readSlot('slot-1');
      const second = await memory.service.readSlot('slot-2');
      if (
        first.outcome === 'loaded' &&
        second.outcome === 'loaded' &&
        first.snapshot !== undefined &&
        second.snapshot !== undefined
      ) {
        expect(first.snapshot.completion.marks).toEqual(['pokedex-complete']);
        expect(second.snapshot.completion.marks).toEqual([]);
      }
    }
  },

  async U14(row) {
    for (const speciesId of row.subjectIds) {
      const acquired = acquireSpecies(
        fixture,
        speciesId,
        `${speciesId}-release`,
      ).snapshot;
      const partyState: AppState = {
        ...createInitialAppState(),
        slotsLoaded: true,
        phase: 'overworld',
        screen: 'overworld',
        activeSlotId: 'slot-1',
        save: acquired,
        menuStack: ['party'],
      };
      const partyOutcome = handleAppCommand(
        partyState,
        { type: 'pokemon.release', instanceId: `${speciesId}-release` },
        { game },
      );
      expect(partyOutcome.state.error?.code).toBe(
        'error.unique-release-refused',
      );
      expect(partyOutcome.state.save).toEqual(acquired);

      const deposited = depositInstance(acquired, `${speciesId}-release`);
      if (!deposited.ok) throw new Error(deposited.reason);
      const storedState: AppState = {
        ...partyState,
        save: deposited.snapshot,
      };
      const storedOutcome = handleAppCommand(
        storedState,
        { type: 'pokemon.release', instanceId: `${speciesId}-release` },
        { game },
      );
      expect(storedOutcome.state.error?.code).toBe(
        'error.unique-release-refused',
      );
      expect(storedOutcome.state.save).toEqual(deposited.snapshot);
      expect(
        releaseInstance(acquired, `${speciesId}-release`, content.facts),
      ).toEqual({ ok: false, reason: 'unique-cannot-release' });
      await saveLoadBoundary(acquired, content.facts);
    }
  },

  async U15(row) {
    for (const speciesId of row.subjectIds) {
      const before = fixture;
      const after = acquireSpecies(
        fixture,
        speciesId,
        `${speciesId}-rollback`,
      ).snapshot;
      const memory = createMemorySaveService({
        validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
      });
      expect(
        await memory.service.writeSnapshot('slot-1', before),
      ).toMatchObject({ ok: true });
      expect(
        await memory.service.writeSnapshot('slot-1', after),
      ).toMatchObject({ ok: true });
      const active = await memory.service.readSlot('slot-1');
      expect(active.outcome).toBe('loaded');
      if (active.outcome === 'loaded' && active.snapshot !== undefined) {
        expect(active.snapshot).toEqual(after);
      }
      const history = memory.stored.get('slot-1');
      expect(history).toHaveLength(2);
      const previous = history?.[1]?.snapshot;
      expect(previous).toEqual(before);
      if (previous !== undefined) {
        expect(validateSaveSnapshot(previous, content.facts)).toEqual([]);
        expect(slotFor(previous, speciesId).state).toBe('unacquired');
        expect(instancesOf(previous, speciesId)).toEqual([]);
      }
      expect(slotFor(after, speciesId).state).toBe('acquired');
      expect(instancesOf(after, speciesId)).toHaveLength(1);
      await saveLoadBoundary(previous ?? before, content.facts);
    }
  },

  async U16(row) {
    expect(row.subjectIds.length).toBeGreaterThan(0);
    for (const targetSpeciesId of row.subjectIds) {
      const route = [...(content.facts.uniqueEvolutionRoutes ?? [])]
        .filter((candidate) => candidate.targetSpeciesId === targetSpeciesId)
        .sort((left, right) =>
          left.sourceSpeciesId.localeCompare(right.sourceSpeciesId),
        )[0];
      if (route === undefined) {
        throw new Error(
          `Missing unique evolution route into "${targetSpeciesId}".`,
        );
      }
      const instanceId = `${route.sourceSpeciesId}-${targetSpeciesId}-u16`;
      const evolved = acquireAndEvolveUnique(
        route.sourceSpeciesId,
        targetSpeciesId,
        instanceId,
      );
      expect(slotFor(evolved, targetSpeciesId)).toEqual({
        speciesId: targetSpeciesId,
        state: 'acquired',
        ownerInstanceId: instanceId,
      });
      const quest = uniqueQuestForSpecies(targetSpeciesId);
      if (quest === null) {
        throw new Error(`Missing unique quest for "${targetSpeciesId}".`);
      }
      const finalBeat = quest.beats[quest.beats.length - 1];
      if (finalBeat === undefined) {
        throw new Error('A quest needs a beat.');
      }
      const ready = replaceSaveBody(evolved, {
        quests: {
          ...evolved.quests,
          [quest.id]: { status: 'active', beatId: finalBeat.id },
        },
      });
      const completed = advanceUniqueQuest(ready, quest);
      expect(completed.quests[quest.id]).toEqual({
        status: 'complete',
        beatId: finalBeat.id,
      });
      expect(instancesOf(completed, targetSpeciesId)).toHaveLength(1);
      expect(slotFor(completed, targetSpeciesId)).toEqual({
        speciesId: targetSpeciesId,
        state: 'acquired',
        ownerInstanceId: instanceId,
      });
      expect(validateSaveSnapshot(completed, content.facts)).toEqual([]);
      await saveLoadBoundary(completed, content.facts);
    }
  },

  async U20(row) {
    for (const speciesId of row.subjectIds) {
      const acquired = acquireSpecies(
        fixture,
        speciesId,
        `${speciesId}-validation`,
      ).snapshot;
      const owner = `${speciesId}-validation`;
      const invalidCases: Array<{
        readonly name: string;
        readonly snapshot: SaveSnapshot;
        readonly code: string;
      }> = [
        {
          name: 'duplicate unique instance',
          snapshot: rewriteSnapshot(acquired, {
            boxes: {
              boxes: [
                {
                  id: 'box-1',
                  name: 'Box 1',
                  instances: [
                    ...acquired.boxes.boxes.flatMap((box) => box.instances),
                    {
                      ...instancesOf(acquired, speciesId)[0]!,
                      id: `${speciesId}-duplicate`,
                    },
                  ],
                },
              ],
            },
          }),
          code: 'SAVE-UNIQUE-SLOT-EXTRA-INSTANCE',
        },
        {
          name: 'dangling owner',
          snapshot: rewriteSnapshot(acquired, {
            uniqueSlots: acquired.uniqueSlots.map((slot) =>
              slot.speciesId === speciesId
                ? {
                    speciesId,
                    state: 'acquired' as const,
                    ownerInstanceId: 'missing-owner',
                  }
                : slot,
            ),
          }),
          code: 'SAVE-UNIQUE-SLOT-OWNER-MISSING',
        },
        {
          name: 'invalid lineage',
          snapshot: rewriteSnapshot(acquired, {
            party: {
              instances: acquired.party.instances.filter(
                (instance) => instance.id !== owner,
              ),
            },
            boxes: {
              boxes: acquired.boxes.boxes.map((box) => ({
                ...box,
                instances: box.instances.filter(
                  (instance) => instance.id !== owner,
                ),
              })),
            },
            uniqueSlots: acquired.uniqueSlots.map((slot) =>
              slot.speciesId === speciesId
                ? {
                    speciesId,
                    state: 'acquired' as const,
                    ownerInstanceId: 'pokemon-1',
                  }
                : slot,
            ),
          }),
          code: 'SAVE-UNIQUE-SLOT-OWNER-SPECIES',
        },
      ];
      for (const entry of invalidCases) {
        const codes = validateSaveSnapshot(entry.snapshot, content.facts).map(
          (issue) => issue.code,
        );
        expect(codes, entry.name).toContain(entry.code);
        const memory = createMemorySaveService({
          validate: (candidate) =>
            validateSaveSnapshot(candidate, content.facts),
        });
        const good = await memory.service.writeSnapshot('slot-1', fixture);
        expect(good).toMatchObject({ ok: true });
        expect(
          await memory.service.writeSnapshot('slot-1', entry.snapshot),
        ).toMatchObject({ ok: false, reason: 'invalid' });
        const inspection = await memory.service.inspectImport(
          JSON.parse(
            serializeSaveFile(
              createSaveExportEnvelope(entry.snapshot, FIXED_NOW),
            ),
          ),
        );
        expect(inspection, entry.name).toMatchObject({
          ok: false,
          code: 'SAVE-IMPORT-INVALID',
        });
        expect(
          await memory.service.importSnapshot('slot-2', entry.snapshot),
        ).toMatchObject({ ok: false, reason: 'invalid' });
        expect(memory.stored.has('slot-2')).toBe(false);
        const read = await memory.service.readSlot('slot-1');
        expect(read.outcome).toBe('loaded');
        if (read.outcome === 'loaded' && read.snapshot !== undefined) {
          expect(read.snapshot).toEqual(fixture);
        }
      }
      await saveLoadBoundary(fixture, content.facts);
    }
  },

  async U21(row) {
    const unique = new Set(content.facts.uniqueSpeciesIds);
    expect(row.subjectIds).toEqual([...unique].sort());
    const wildEntries = await content.session.listWildEntries();
    expect(wildEntries.length).toBeGreaterThan(0);
    expect(
      wildEntries.filter((entry) => unique.has(entry.speciesId)),
    ).toEqual([]);
    const wildEntryIds = new Set(wildEntries.map((entry) => entry.id));
    const wildEntryById = new Map(
      wildEntries.map((entry) => [entry.id, entry] as const),
    );
    const appearances = await content.session.listZoneAppearances();
    const appearanceById = new Map(
      appearances.map((appearance) => [appearance.id, appearance] as const),
    );
    for (const mapId of Object.keys(world.indexByMapId).sort()) {
      const map = await world.loadMap(mapId);
      for (const spawn of map.spawns) {
        if (spawn.role === 'unique') {
          expect(spawn.referenceId).toBeDefined();
          expect(unique.has(spawn.referenceId!)).toBe(true);
          expect(
            Object.values(quests.quests).some(
              (quest) =>
                quest.kind === 'legendary-mythical' &&
                quest.speciesId === spawn.referenceId,
            ),
          ).toBe(true);
          expect(
            resolveActiveUniqueSpawns({
              map,
              snapshot: fixture,
              catalog: quests,
              game,
            }),
          ).toEqual([]);
          continue;
        }
        if (spawn.role === 'wild') {
          const referenceId = spawn.referenceId ?? '';
          const appearance = appearanceById.get(referenceId);
          const entry =
            appearance === undefined
              ? wildEntryById.get(referenceId)
              : wildEntryById.get(appearance.entryId);
          if (appearance === undefined) {
            expect(wildEntryIds.has(referenceId)).toBe(true);
          }
          expect(entry).toBeDefined();
          if (entry !== undefined) {
            expect(unique.has(entry.speciesId)).toBe(false);
          }
        }
        expect(unique.has(spawn.referenceId ?? '')).toBe(false);
      }
    }
    await saveLoadBoundary(fixture, content.facts);
  },
  async U10(row) {
    expect(row.subjectIds.length).toBeGreaterThan(0);
    const uniqueForms = Object.values(game.progression.forms).filter(
      (form) =>
        content.facts.uniqueSpeciesIds.includes(form.speciesId) &&
        form.kind !== 'battle' &&
        form.key !==
          game.progression.species[form.speciesId]?.defaultFormKey &&
        (form.formChangeItemIds?.length ?? 0) > 0,
    );
    const targetForm = uniqueForms[0];
    if (targetForm === undefined) {
      throw new Error('No persistent unique form is admitted.');
    }
    const itemId = targetForm.formChangeItemIds![0]!;
    const speciesId = targetForm.speciesId;
    const acquired = acquireSpecies(
      fixture,
      speciesId,
      'unique-form-instance',
    ).snapshot;
    const withItem = replaceSaveBody(acquired, {
      bag: {
        items: [{ itemId, quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const changed = changeInstanceForm(
      withItem,
      'unique-form-instance',
      itemId,
      targetForm.key,
      game.progression,
    );
    if (!changed.ok) throw new Error(changed.reason);
    const after = changed.snapshot;
    const instance = allInstances(after).find(
      (candidate) => candidate.id === 'unique-form-instance',
    );
    expect(instance).toMatchObject({
      id: 'unique-form-instance',
      speciesId,
      formKey: targetForm.key,
    });
    expect(slotFor(after, speciesId)).toEqual({
      speciesId,
      state: 'acquired',
      ownerInstanceId: 'unique-form-instance',
    });
    const dex = after.dexRecords.find(
      (record) => record.speciesId === speciesId,
    );
    if (targetForm.variantFlag) {
      expect(dex?.obtainedVariantFlags).toContain(targetForm.key);
    }
    expect(
      after.uniqueSlots
        .filter((slot) => slot.state === 'acquired')
        .map((slot) => slot.speciesId),
    ).toEqual([speciesId]);

    const battleForm = Object.values(game.progression.forms).find(
      (form) =>
        content.facts.uniqueSpeciesIds.includes(form.speciesId) &&
        form.kind === 'battle',
    );
    if (battleForm === undefined) {
      throw new Error('No battle unique form is admitted.');
    }
    const battle = acquire(after, {
      kind: 'gift',
      instance: productionInstance(
        game,
        battleForm.speciesId,
        'battle-form-instance',
        { formKey: battleForm.key },
      ),
    }, game);
    expect(battle).toMatchObject({ ok: false, reason: 'battle-form-refused' });
    expect(validateSaveSnapshot(after, content.facts)).toEqual([]);
    await saveLoadBoundary(after, content.facts);
  },

  async U17(row) {
    expect(row.subjectIds).toHaveLength(94);
    const authoredQuests = Object.values(quests.quests).filter(
      (quest): quest is Extract<Quest, { kind: 'legendary-mythical' }> =>
        quest.kind === 'legendary-mythical',
    );
    expect(authoredQuests.length).toBeGreaterThan(0);
    for (const quest of authoredQuests) {
      expect(content.facts.uniqueSpeciesIds).toContain(quest.speciesId);
      const ready = questReadySnapshot(quest);
      const acquired = acquireUniqueInSnapshot(
        ready,
        quest.speciesId,
        game,
        quests,
      );
      expect(slotFor(acquired, quest.speciesId).state).toBe('acquired');
      const completed = advanceUniqueQuest(acquired, quest);
      expect(completed.quests[quest.id]).toEqual({
        status: 'complete',
        beatId: quest.beats[quest.beats.length - 1]!.id,
      });
      expect(instancesOf(completed, quest.speciesId)).toHaveLength(1);
      expect(validateSaveSnapshot(completed, content.facts)).toEqual([]);
      await saveLoadBoundary(completed, content.facts);
    }
  },

  async U18(row) {
    expect(row.subjectIds).toHaveLength(4);
    expect(content.facts.perSaveAlternatives).toHaveLength(4);
    for (const alternative of content.facts.perSaveAlternatives) {
      const alternativeForm =
        game.progression.forms[alternative.alternativeFormKey];
      const baseForm = game.progression.forms[alternative.baseFormKey];
      if (alternativeForm === undefined || baseForm === undefined) {
        throw new Error('A per-save alternative form is missing.');
      }
      const speciesId = alternativeForm.speciesId;
      const alternativeSnapshot = acquireSpecies(
        fixture,
        speciesId,
        `${speciesId}-alternative`,
        'gift',
        { formKey: alternativeForm.key },
      );
      expect(alternativeSnapshot.acquired.formKey).toBe(alternativeForm.key);
      expect(alternativeSnapshot.snapshot.dexRecords.find(
        (record) => record.speciesId === speciesId,
      )?.obtainedVariantFlags).toContain(alternativeForm.key);
      expect(instancesOf(alternativeSnapshot.snapshot, speciesId)).toHaveLength(1);
      expect(slotFor(alternativeSnapshot.snapshot, speciesId).state).toBe(
        'acquired',
      );

      const alternativeToBase = acquire(alternativeSnapshot.snapshot, {
        kind: 'gift',
        instance: productionInstance(game, speciesId, `${speciesId}-base-2`, {
          formKey: baseForm.key,
        }),
      }, game);
      expect(alternativeToBase.ok).toBe(false);
      expect(instancesOf(alternativeSnapshot.snapshot, speciesId)).toHaveLength(1);

      const baseSnapshot = acquireSpecies(
        fixture,
        speciesId,
        `${speciesId}-base`,
        'gift',
        { formKey: baseForm.key },
      );
      expect(baseSnapshot.acquired.variantFlagsAdded).toEqual([]);
      expect(baseSnapshot.snapshot.dexRecords.find(
        (record) => record.speciesId === speciesId,
      )?.obtainedVariantFlags ?? []).not.toContain(alternativeForm.key);
      expect(instancesOf(baseSnapshot.snapshot, speciesId)).toHaveLength(1);
      const baseToAlternative = acquire(baseSnapshot.snapshot, {
        kind: 'gift',
        instance: productionInstance(game, speciesId, `${speciesId}-alternative-2`, {
          formKey: alternativeForm.key,
        }),
      }, game);
      expect(baseToAlternative.ok).toBe(false);
      expect(instancesOf(baseSnapshot.snapshot, speciesId)).toHaveLength(1);

      await saveLoadBoundary(alternativeSnapshot.snapshot, content.facts);
      await saveLoadBoundary(baseSnapshot.snapshot, content.facts);
    }
  },

  async U19(row) {
    expect(row.subjectIds.length).toBeGreaterThan(0);
    const typeNullIsUnique =
      content.facts.uniqueSpeciesIds.includes('type-null');
    const chains: Array<{
      readonly name: string;
      readonly acquire: string;
      readonly steps: readonly (readonly [string, string])[];
      readonly slots: readonly string[];
      readonly uniqueSource: string | null;
    }> = [
      {
        name: 'cosmog-solgaleo',
        acquire: 'cosmog',
        steps: [
          ['cosmog', 'cosmoem'],
          ['cosmoem', 'solgaleo'],
        ],
        slots: ['cosmog', 'cosmoem', 'solgaleo'],
        uniqueSource: 'cosmog',
      },
      {
        name: 'cosmog-lunala',
        acquire: 'cosmog',
        steps: [
          ['cosmog', 'cosmoem'],
          ['cosmoem', 'lunala'],
        ],
        slots: ['cosmog', 'cosmoem', 'lunala'],
        uniqueSource: 'cosmog',
      },
      {
        name: 'kubfu-urshifu',
        acquire: 'kubfu',
        steps: [['kubfu', 'urshifu']],
        slots: ['kubfu', 'urshifu'],
        uniqueSource: 'kubfu',
      },
      {
        name: 'meltan-melmetal',
        acquire: 'meltan',
        steps: [['meltan', 'melmetal']],
        slots: ['meltan', 'melmetal'],
        uniqueSource: 'meltan',
      },
      {
        name: 'type-null-silvally',
        acquire: 'type-null',
        steps: [['type-null', 'silvally']],
        slots: typeNullIsUnique ? ['type-null', 'silvally'] : ['silvally'],
        uniqueSource: typeNullIsUnique ? 'type-null' : null,
      },
    ];
    for (const chain of chains) {
      const overrides: Partial<NewPokemonInstance> = {
        level: 60,
      };
      let snapshot = acquireSpecies(
        fixture,
        chain.acquire,
        'chain-1',
        chain.acquire === 'type-null' ? 'capture' : 'gift',
        overrides,
      ).snapshot;
      if (chain.name === 'type-null-silvally') {
        snapshot = withInstanceFriendship(snapshot, 'chain-1', 160);
      }
      for (const [sourceFormKey, targetFormKey] of chain.steps) {
        const outcome = evolutionOutcomeFor(sourceFormKey, targetFormKey);
        if (outcome.itemUse !== undefined) {
          snapshot = withBagItems(snapshot, [outcome.itemUse.itemId]);
        }
        snapshot = acquireOrThrow(game, snapshot, {
          kind: 'evolution',
          instanceId: 'chain-1',
          outcomeId: outcome.id,
        }).snapshot;
      }
      for (const slotSpecies of chain.slots) {
        expect(slotFor(snapshot, slotSpecies), chain.name).toEqual({
          speciesId: slotSpecies,
          state: 'acquired',
          ownerInstanceId: 'chain-1',
        });
      }
      expect(
        snapshot.uniqueSlots
          .filter((slot) => slot.state === 'acquired')
          .map((slot) => slot.speciesId)
          .sort(),
        chain.name,
      ).toEqual([...chain.slots].sort());
      const finalSpecies = chain.steps[chain.steps.length - 1]![1];
      expect(instancesOf(snapshot, finalSpecies), chain.name).toHaveLength(1);
      expect(instancesOf(snapshot, finalSpecies)[0]!.id, chain.name).toBe(
        'chain-1',
      );
      if (chain.uniqueSource !== null) {
        const reacquire = acquire(snapshot, {
          kind: 'gift',
          instance: productionInstance(
            game,
            chain.uniqueSource,
            'reacquire-1',
          ),
        }, game);
        expect(reacquire, chain.name).toMatchObject({
          ok: false,
          reason: 'unique-slot-filled',
        });
      }
      expect(validateSaveSnapshot(snapshot, content.facts), chain.name).toEqual(
        [],
      );
      await saveLoadBoundary(snapshot, content.facts);
    }

    // Every named chain refuses an evolution into an already-filled target
    // slot without changing the source instance or the target's owner.
    for (const chain of chains) {
      const steps = [...chain.steps];
      const finalStep = steps.pop();
      if (finalStep === undefined) continue;
      let snapshot = acquireSpecies(
        fixture,
        chain.acquire,
        'chain-source',
        chain.acquire === 'type-null' ? 'capture' : 'gift',
        { level: 60 },
      ).snapshot;
      if (chain.name === 'type-null-silvally') {
        snapshot = withInstanceFriendship(snapshot, 'chain-source', 160);
      }
      for (const [sourceFormKey, targetFormKey] of steps) {
        const outcome = evolutionOutcomeFor(sourceFormKey, targetFormKey);
        if (outcome.itemUse !== undefined) {
          snapshot = withBagItems(snapshot, [outcome.itemUse.itemId]);
        }
        snapshot = acquireOrThrow(game, snapshot, {
          kind: 'evolution',
          instanceId: 'chain-source',
          outcomeId: outcome.id,
        }).snapshot;
      }
      const [sourceFormKey, targetFormKey] = finalStep;
      const finalOutcome = evolutionOutcomeFor(sourceFormKey, targetFormKey);
      snapshot = acquireSpecies(snapshot, targetFormKey, 'target-owner', 'gift')
        .snapshot;
      if (finalOutcome.itemUse !== undefined) {
        snapshot = withBagItems(snapshot, [finalOutcome.itemUse.itemId]);
      }
      const refused = acquire(snapshot, {
        kind: 'evolution',
        instanceId: 'chain-source',
        outcomeId: finalOutcome.id,
      }, game);
      expect(refused, chain.name).toMatchObject({
        ok: false,
        reason: 'unique-slot-filled',
      });
      expect(
        instancesOf(snapshot, sourceFormKey).some(
          (instance) => instance.id === 'chain-source',
        ),
        chain.name,
      ).toBe(true);
      expect(instancesOf(snapshot, targetFormKey), chain.name).toHaveLength(1);
      expect(slotFor(snapshot, targetFormKey), chain.name).toEqual({
        speciesId: targetFormKey,
        state: 'acquired',
        ownerInstanceId: 'target-owner',
      });
      expect(validateSaveSnapshot(snapshot, content.facts), chain.name).toEqual(
        [],
      );
      await saveLoadBoundary(snapshot, content.facts);
    }

    // The non-unique source -> unique target edge is covered with the shared
    // synthetic fixture even when the production classification makes Type:
    // Null itself unique.
    const synthetic = syntheticBase();
    const extended = extendGameContent(synthetic.game, {
      evolutionOutcomes: [
        ...synthetic.game.progression.evolutionOutcomes,
        {
          id: 'evo-species-e-unique-b',
          sourceFormKey: 'species-e',
          targetFormKey: 'unique-b',
          method: 'level-up' as const,
          conditions: [{ kind: 'level' as const, level: 20 }],
          cancellable: true as const,
          uniqueSlotRule: 'fills-if-free' as const,
          designText: 'level up at level 20 into Unique B',
        },
      ],
    });
    const nonUnique = acquireOrThrow(extended, synthetic.snapshot, {
      kind: 'gift',
      instance: gameInstance(extended, {
        id: 'nonunique-source',
        speciesId: 'species-e',
        level: 20,
      }),
    });
    const evolved = acquireOrThrow(extended, nonUnique.snapshot, {
      kind: 'evolution',
      instanceId: 'nonunique-source',
      outcomeId: 'evo-species-e-unique-b',
    });
    expect(slotFor(evolved.snapshot, 'unique-b')).toEqual({
      speciesId: 'unique-b',
      state: 'acquired',
      ownerInstanceId: 'nonunique-source',
    });
    expect(instancesOf(evolved.snapshot, 'unique-b')).toHaveLength(1);
    expect(instancesOf(evolved.snapshot, 'species-e')).toEqual([]);
    expect(validateSaveSnapshot(evolved.snapshot, extended.save)).toEqual([]);
    await saveLoadBoundary(evolved.snapshot, extended.save);
  },

};

const FIXTURE_ROW_HANDLERS: Partial<
  Record<UniqueSlotMatrixRowId, (row: UniqueSlotMatrixRow) => Promise<void> | void>
> = {
  async U3() {
    for (const acquisition of ['gift', 'choice'] as const) {
      const { game: syntheticGame, snapshot: base } = syntheticBase();
      const quest = syntheticQuest(
        `mythical.fixture-${acquisition}`,
        'unique-a',
        acquisition,
      );
      const catalog = fixtureCatalog([quest]);
      const ready = withActiveQuest(base, quest);
      const acquired = acquireUniqueInSnapshot(
        ready,
        'unique-a',
        syntheticGame,
        catalog,
      );
      expect(slotFor(acquired, 'unique-a')).toEqual({
        speciesId: 'unique-a',
        state: 'acquired',
        ownerInstanceId: 'unique-unique-a',
      });
      expect(instancesOf(acquired, 'unique-a')).toHaveLength(1);
      const completed = completeFixtureQuest(
        syntheticGame,
        acquired,
        quest,
        catalog,
      );
      expect(completed.quests[quest.id]).toEqual({
        status: 'complete',
        beatId: 'confrontation',
      });
      expect(instancesOf(completed, 'unique-a')).toHaveLength(1);
      expect(validateSaveSnapshot(completed, syntheticGame.save)).toEqual([]);
      await saveLoadBoundary(completed, syntheticGame.save);
    }
  },

  async U4() {
    const { game: syntheticGame, snapshot: base } = syntheticBase();
    const first = acquireSyntheticUnique(
      syntheticGame,
      base,
      'unique-a',
      'unique-a-1',
    );
    const evolved = acquireOrThrow(syntheticGame, first.snapshot, {
      kind: 'evolution',
      instanceId: 'unique-a-1',
      outcomeId: 'evo-unique-a-unique-b',
    });
    expect(instancesOf(evolved.snapshot, 'unique-a')).toEqual([]);
    expect(instancesOf(evolved.snapshot, 'unique-b')).toHaveLength(1);
    expect(instancesOf(evolved.snapshot, 'unique-b')[0]!.id).toBe('unique-a-1');
    expect(slotFor(evolved.snapshot, 'unique-a')).toEqual({
      speciesId: 'unique-a',
      state: 'acquired',
      ownerInstanceId: 'unique-a-1',
    });
    expect(slotFor(evolved.snapshot, 'unique-b')).toEqual({
      speciesId: 'unique-b',
      state: 'acquired',
      ownerInstanceId: 'unique-a-1',
    });
    expect(validateSaveSnapshot(evolved.snapshot, syntheticGame.save)).toEqual(
      [],
    );
    await saveLoadBoundary(evolved.snapshot, syntheticGame.save);
  },

  async U5() {
    const { game: syntheticGame, snapshot: base } = syntheticBase();
    const withA = acquireSyntheticUnique(
      syntheticGame,
      base,
      'unique-a',
      'unique-a-1',
    ).snapshot;
    const withBoth = acquireSyntheticUnique(
      syntheticGame,
      withA,
      'unique-b',
      'unique-b-1',
    ).snapshot;
    const refused = acquire(withBoth, {
      kind: 'evolution',
      instanceId: 'unique-a-1',
      outcomeId: 'evo-unique-a-unique-b',
    }, syntheticGame);
    expect(refused).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
    expect(instancesOf(withBoth, 'unique-a')).toHaveLength(1);
    expect(instancesOf(withBoth, 'unique-a')[0]!.id).toBe('unique-a-1');
    expect(instancesOf(withBoth, 'unique-b')).toHaveLength(1);
    expect(slotFor(withBoth, 'unique-a').state).toBe('acquired');
    expect(slotFor(withBoth, 'unique-a')).toEqual({
      speciesId: 'unique-a',
      state: 'acquired',
      ownerInstanceId: 'unique-a-1',
    });
    expect(slotFor(withBoth, 'unique-b')).toEqual({
      speciesId: 'unique-b',
      state: 'acquired',
      ownerInstanceId: 'unique-b-1',
    });
    await saveLoadBoundary(withBoth, syntheticGame.save);
  },

  async U16() {
    const { game: syntheticGame, snapshot: base } = syntheticBase();
    const first = acquireSyntheticUnique(
      syntheticGame,
      base,
      'unique-a',
      'unique-a-1',
    );
    const evolved = acquireOrThrow(syntheticGame, first.snapshot, {
      kind: 'evolution',
      instanceId: 'unique-a-1',
      outcomeId: 'evo-unique-a-unique-b',
    }).snapshot;
    const quest = syntheticQuest(
      'mythical.fixture-evolution',
      'unique-b',
      'evolution',
    );
    const catalog = fixtureCatalog([quest]);
    const ready = withActiveQuest(evolved, quest);
    const completed = completeFixtureQuest(
      syntheticGame,
      ready,
      quest,
      catalog,
    );
    expect(completed.quests[quest.id]).toEqual({
      status: 'complete',
      beatId: 'confrontation',
    });
    expect(instancesOf(completed, 'unique-b')).toHaveLength(1);
    expect(instancesOf(completed, 'unique-b')[0]!.id).toBe('unique-a-1');
    expect(slotFor(completed, 'unique-b')).toEqual({
      speciesId: 'unique-b',
      state: 'acquired',
      ownerInstanceId: 'unique-a-1',
    });
    expect(validateSaveSnapshot(completed, syntheticGame.save)).toEqual([]);
    await saveLoadBoundary(completed, syntheticGame.save);
  },
};

function expectedPendingRowsFromContent(): UniqueSlotMatrixRowId[] {
  const scope = new Set(matrix.scope.speciesIds);
  const forms = new Set(matrix.scope.formKeys);
  const questIds = new Set(matrix.scope.questIds);
  const pending: UniqueSlotMatrixRowId[] = [];
  const uniqueQuests = Object.values(quests.quests).filter(
    (quest): quest is Extract<Quest, { kind: 'legendary-mythical' }> =>
      quest.kind === 'legendary-mythical',
  );
  if (!uniqueQuests.some((quest) => quest.uniqueEncounter.acquisition === 'capture' && questIds.has(quest.id) && scope.has(quest.speciesId))) {
    pending.push('U2');
  }
  if (
    !uniqueQuests.some(
      (quest) =>
        (quest.uniqueEncounter.acquisition === 'gift' ||
          quest.uniqueEncounter.acquisition === 'choice') &&
        questIds.has(quest.id) &&
        scope.has(quest.speciesId),
    )
  ) {
    pending.push('U3');
  }
  const routes = content.facts.uniqueEvolutionRoutes ?? [];
  if (!routes.some((route) => scope.has(route.sourceSpeciesId) && scope.has(route.targetSpeciesId))) {
    pending.push('U4', 'U5');
  }
  if (
    !uniqueQuests.some(
      (quest) =>
        quest.uniqueEncounter.acquisition === 'capture' &&
        questIds.has(quest.id) &&
        scope.has(quest.speciesId),
    )
  ) {
    pending.push('U6', 'U7', 'U9');
  }
  if (!content.facts.uniqueSpeciesIds.some((speciesId) => scope.has(speciesId))) {
    pending.push('U8', 'U11', 'U12', 'U13', 'U14', 'U15', 'U20');
  }
  const multiFormUniqueSpecies = content.facts.uniqueSpeciesIds.filter(
    (speciesId) =>
      content.facts.forms.filter((form) => form.speciesId === speciesId)
        .length > 1,
  );
  if (
    multiFormUniqueSpecies.some((speciesId) =>
      content.facts.forms.some(
        (form) =>
          form.speciesId === speciesId &&
          form.key !==
            content.facts.species.find((entry) => entry.id === speciesId)
              ?.defaultFormKey &&
          forms.has(form.key),
      ),
    ) === false
  ) {
    pending.push('U10');
  }
  const routeTargets = new Set(routes.map((route) => route.targetSpeciesId));
  if (
    ![...routeTargets].some((speciesId) => {
      const quest = uniqueQuests.find(
        (candidate) => candidate.speciesId === speciesId,
      );
      return (
        quest !== undefined &&
        questIds.has(quest.id) &&
        scope.has(speciesId) &&
        routes.some(
          (route) =>
            route.targetSpeciesId === speciesId &&
            scope.has(route.sourceSpeciesId),
        )
      );
    })
  ) {
    pending.push('U16');
  }
  if (
    content.facts.uniqueSpeciesIds.some(
      (speciesId) =>
        !uniqueQuests.some((quest) => quest.speciesId === speciesId) ||
        !uniqueQuests.some(
          (quest) =>
            quest.speciesId === speciesId && questIds.has(quest.id),
        ),
    )
  ) {
    pending.push('U17');
  }
  if (
    !content.facts.perSaveAlternatives.some(
      (alternative) =>
        forms.has(alternative.baseFormKey) &&
        forms.has(alternative.alternativeFormKey),
    )
  ) {
    pending.push('U18');
  }
  if (
    routes.length > 0 &&
    routes.some(
      (route) =>
        !scope.has(route.sourceSpeciesId) || !scope.has(route.targetSpeciesId),
    )
  ) {
    pending.push('U19');
  }
  return pending.sort(
    (left, right) =>
      UNIQUE_SLOT_MATRIX_ROW_IDS.indexOf(left) -
      UNIQUE_SLOT_MATRIX_ROW_IDS.indexOf(right),
  );
}

describe('U1–U21 content-derived uniqueness matrix', () => {
  it('derives all 21 rows green at the full 1,025-species / 99-flag / 94-quest scope', () => {
    expect(matrix.rows.map((row) => row.id)).toEqual([
      ...UNIQUE_SLOT_MATRIX_ROW_IDS,
    ]);
    expect(matrix.pendingRowIds).toEqual(expectedPendingRowsFromContent());
    expect(matrix.pendingRowIds).toEqual([]);
    expect(matrix.pendingContentIds).toEqual([]);
    expect(matrix.scope.speciesIds).toEqual(
      content.facts.species.map((species) => species.id).sort(),
    );
    expect(matrix.scope.questIds).toEqual(
      Object.values(quests.quests)
        .filter(
          (quest): quest is Extract<Quest, { kind: 'legendary-mythical' }> =>
            quest.kind === 'legendary-mythical',
        )
        .map((quest) => quest.id)
        .sort(),
    );
    expect(matrix.scope.formKeys).toEqual(
      content.facts.forms.map((form) => form.key).sort(),
    );
    expect(matrix.scope.speciesIds).toHaveLength(1025);
    expect(matrix.scope.questIds).toHaveLength(94);
    expect(content.facts.uniqueSpeciesIds).toHaveLength(94);
    for (const row of matrix.rows) {
      expect(row.status, row.id).toBe('green');
      expect(row.pendingContentIds, row.id).toEqual([]);
      expect(row.subjectIds.length, row.id).toBeGreaterThan(0);
    }
  });

  for (const rowId of UNIQUE_SLOT_MATRIX_ROW_IDS) {
    it(`${rowId} executes on the full production scope`, async () => {
      const row = matrix.rows.find((candidate) => candidate.id === rowId);
      if (row === undefined) throw new Error(`Missing matrix row "${rowId}".`);
      expect(row.status).toBe('green');
      const handler = ROW_HANDLERS[rowId];
      if (handler === undefined) {
        throw new Error(`Missing green-row handler for "${rowId}".`);
      }
      await handler(row);
    });
  }

  for (const rowId of Object.keys(
    FIXTURE_ROW_HANDLERS,
  ) as UniqueSlotMatrixRowId[]) {
    it(`${rowId} also exercises its fixture-only mechanics`, async () => {
      const row = matrix.rows.find((candidate) => candidate.id === rowId);
      if (row === undefined) throw new Error(`Missing matrix row "${rowId}".`);
      const handler = FIXTURE_ROW_HANDLERS[rowId];
      if (handler === undefined) {
        throw new Error(`Missing fixture handler for "${rowId}".`);
      }
      await handler(row);
    });
  }
});

describe('U-matrix legal operation sequences', () => {
  it('preserves the unique-slot ledger through generated legal sequences', async () => {
    const syntheticGame = testGameContent();
    const base = gameSnapshot({
      party: [
        gameInstance(syntheticGame, {
          id: 'starter',
          speciesId: 'species-a',
        }),
      ],
      bag: {
        items: [
          { itemId: 'master-ball', quantity: 1 },
          { itemId: 'poke-ball', quantity: 8 },
        ],
        keyItems: [],
        tms: [],
      },
    });
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 0, max: 100 }), {
          minLength: 1,
          maxLength: 10,
        }),
        async (draws) => {
          let snapshot = base;
          let sequence = 0;
          const acquiredEver = new Set<string>();
          const nextId = (prefix: string): string =>
            `${prefix}-${(sequence += 1)}`;
          const acquireWith = (
            request: AcquisitionRequest,
          ): SaveSnapshot =>
            acquireOrThrow(syntheticGame, snapshot, request).snapshot;

          for (const draw of draws) {
            const operations: Array<() => SaveSnapshot> = [];
            const slotA = slotFor(snapshot, 'unique-a');
            const slotB = slotFor(snapshot, 'unique-b');
            const ownedA = instancesOf(snapshot, 'unique-a');
            if (slotA.state === 'unacquired') {
              operations.push(() =>
                acquireWith({
                  kind: 'capture',
                  instance: gameInstance(syntheticGame, {
                    id: nextId('unique-a'),
                    speciesId: 'unique-a',
                    level: 20,
                    gender: 'genderless',
                  }),
                }),
              );
              operations.push(() => markSpeciesSeen(snapshot, 'unique-a'));
            }
            if (slotB.state === 'unacquired') {
              operations.push(() =>
                acquireWith({
                  kind: 'gift',
                  instance: gameInstance(syntheticGame, {
                    id: nextId('unique-b'),
                    speciesId: 'unique-b',
                    level: 20,
                    gender: 'genderless',
                  }),
                }),
              );
              operations.push(() => markSpeciesSeen(snapshot, 'unique-b'));
            }
            if (
              slotA.state === 'acquired' &&
              slotB.state === 'unacquired' &&
              ownedA.length === 1
            ) {
              const evolvingId = ownedA[0]!.id;
              operations.push(() =>
                acquireWith({
                  kind: 'evolution',
                  instanceId: evolvingId,
                  outcomeId: 'evo-unique-a-unique-b',
                }),
              );
            }
            for (const speciesId of ['unique-a', 'unique-b'] as const) {
              const owned = instancesOf(snapshot, speciesId);
              const slot = slotFor(snapshot, speciesId);
              if (
                owned.length > 0 ||
                (slot.state === 'acquired' &&
                  owned.some((instance) => instance.id === slot.ownerInstanceId))
              ) {
                const ownerInstanceId =
                  slot.state === 'acquired' ? slot.ownerInstanceId : null;
                const target = owned[0] ?? allInstances(snapshot).find(
                  (instance) => instance.id === ownerInstanceId,
                );
                if (target !== undefined) {
                  operations.push(() => {
                    const released = releaseInstance(
                      snapshot,
                      target.id,
                      syntheticGame.save,
                    );
                    expect(released).toMatchObject({
                      ok: false,
                      reason: 'unique-cannot-release',
                    });
                    return snapshot;
                  });
                }
              }
            }
            operations.push(() => snapshot);
            const operation = operations[draw % operations.length]!;
            snapshot = operation();
            expect(
              validateSaveSnapshot(snapshot, syntheticGame.save),
            ).toEqual([]);
            for (const speciesId of acquiredEver) {
              expect(slotFor(snapshot, speciesId).state).toBe('acquired');
            }
            for (const slot of snapshot.uniqueSlots) {
              if (slot.state === 'acquired') acquiredEver.add(slot.speciesId);
            }
            for (const speciesId of syntheticGame.save.uniqueSpeciesIds) {
              expect(
                instancesOf(snapshot, speciesId).length,
              ).toBeLessThanOrEqual(1);
            }
          }
          await saveLoadBoundary(snapshot, syntheticGame.save);
        },
      ),
      { seed: 20261230, numRuns: 25 },
    );
  });
});
