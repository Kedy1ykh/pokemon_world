import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAppController,
  findTrainerRoster,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadGymCatalog,
  loadQuestCatalog,
  loadRivalCatalog,
  loadServiceCatalog,
  loadTrainerCatalog,
  loadWorldCatalog,
  type AppController,
  type DialogueCatalog,
  type GymCatalog,
  type QuestCatalog,
  type RivalCatalog,
  type ServiceCatalog,
  type TrainerCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  replaceSaveBody,
  resolveOrdinaryTrainerRoster,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type SaveSnapshot,
} from '@pokeworld/core';
import { cleanupTempDirs } from './support/content-fixtures';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import { buildSaveFixture } from './support/save-fixture';
import { zeroRandom } from './support/save-facts';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import {
  pathToAdjacent,
  startAtMap,
  tileBounds,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-03T03:04:05.000Z';
const PLACEMENT_ID = 'canopy-campsite-keeper-1';

let content: ProductionSaveContent;
let world: WorldCatalog;
let dialogue: DialogueCatalog;
let services: ServiceCatalog;
let quests: QuestCatalog;
let gyms: GymCatalog;
let rivals: RivalCatalog;
let trainers: TrainerCatalog;
let game: GameContent;
let battleContent: BattleContent;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  const session = content.session;
  [
    world,
    dialogue,
    services,
    quests,
    gyms,
    rivals,
    trainers,
    game,
    battleContent,
  ] = await Promise.all([
    loadWorldCatalog(session),
    loadDialogueCatalog(session),
    loadServiceCatalog(session),
    loadQuestCatalog(session),
    loadGymCatalog(session),
    loadRivalCatalog(session),
    loadTrainerCatalog(session),
    loadGameplayContent(session),
    loadBattleContent(session),
  ]);
}, 180000);

afterAll(cleanupTempDirs);

const until = (predicate: () => boolean): Promise<void> =>
  waitUntil(predicate, 'The expected Canopy Reach trainer state was not reached.');

function canopySnapshot(): SaveSnapshot {
  const base = buildSaveFixture(content);
  const handedOff = replaceSaveBody(base, {
    flags: [...base.flags, 'world.handoff-complete'],
  });
  return replaceSaveBody(handedOff, {
    location: {
      zoneId: 'canopy',
      subAreaId: 'terraced-camp',
      anchorId: 'terraced-camp-start',
    },
    lastHealingPoint: {
      zoneId: 'canopy',
      subAreaId: 'terraced-camp',
      anchorId: 'terraced-camp-healing-door',
    },
  });
}

function seededMemory(snapshot: SaveSnapshot): MemorySaveServiceHandle {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  return memory;
}

function createController(memory: MemorySaveServiceHandle): AppController {
  let counter = 0;
  return createAppController({
    save: memory.service,
    catalog: content.catalog,
    facts: content.facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    services,
    quests,
    gyms,
    rivals,
    trainers,
    game,
    battleContent: async () => battleContent,
  });
}

async function faceTrainerAndInteract(
  controller: AppController,
  objectId: string,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined || target.kind === 'light') {
    throw new Error(`Unknown trainer object ${objectId}.`);
  }
  const spawnTiles = new Set(
    state.world.spawns.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`),
  );
  const path = pathToAdjacent(
    map,
    state.world.player,
    tileBounds(map, target),
    spawnTiles,
  );
  for (const direction of path) {
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
  }
  controller.dispatch({ type: 'world.interact' });
  await until(
    () =>
      controller.store.getState().battle !== null ||
      controller.store.getState().error !== null,
  );
}

describe('Canopy Reach placed ordinary trainers', () => {
  it('starts a Trainer-AI T3 base battle from the map interaction', async () => {
    const memory = seededMemory(canopySnapshot());
    const controller = createController(memory);
    await startAtMap(controller, 'terraced-camp', until);
    await faceTrainerAndInteract(controller, PLACEMENT_ID);

    const state = controller.store.getState();
    expect(state.error).toBeNull();
    const battle = state.battle;
    expect(battle).not.toBeNull();
    expect(battle).toMatchObject({
      kind: 'trainer',
      state: {
        opponent: {
          trainerName: 'Campsite keeper',
          trainerKind: 'regular',
        },
        ai: { tier: 'trainer', plan: null },
      },
    });
    const roster = findTrainerRoster(trainers, 'campsite-keeper', 'T3', 'base');
    expect(roster).not.toBeNull();
    const expected = resolveOrdinaryTrainerRoster(roster!, 30, game.progression);
    expect(
      battle!.state.opponent.party.map((member) => ({
        speciesId: member.speciesId,
        formKey: member.formKey,
        level: member.level,
        abilityId: member.abilityId,
        natureId: member.natureId,
        heldItemId: member.heldItemId,
        moves: member.moves.map((move) => move.moveId),
      })),
    ).toEqual(
      expected.map((member) => ({
        speciesId: member.speciesId,
        formKey: member.formKey,
        level: member.level,
        abilityId: member.abilityId,
        natureId: member.natureId,
        heldItemId: member.heldItemId ?? null,
        moves: [...member.moves],
      })),
    );
    expect(battle!.state.opponent.party.every((member) => member.level === 30)).toBe(true);
    expect(battle!.state.opponent.party.every((member) => member.heldItemId === null)).toBe(true);
    controller.dispose();
  });
});
