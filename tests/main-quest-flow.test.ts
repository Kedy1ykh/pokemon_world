import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAppController,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadLeagueCatalog,
  loadQuestCatalog,
  loadWorldCatalog,
  selectDialogueView,
  selectJournalView,
  type AppController,
  type DialogueCatalog,
  type LeagueCatalog,
  type QuestCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  experienceForLevel,
  maxHpAtLevel,
  objectVisibleWithFlags,
  replaceSaveBody,
  typeEffectiveness,
  validateSaveSnapshot,
  type BattleContent,
  type BattleState,
  type GameContent,
  type LeagueRecord,
  type LocationState,
  type PokemonInstance,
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
  faceAndInteract,
  faceAndInteractDismissingTriggers,
  pathToAdjacent,
  startAtMap,
  tileBounds,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const MAIN_QUEST_ID = 'main.unfinished-bargain';
const FIELD_LEAD_ID = 'concord-field-lead';
const FIELD_LEAD_WIN_FLAG = `world.field-lead.${FIELD_LEAD_ID}.won`;
const RENEWED_BARGAIN_FLAG = 'main.unfinished-bargain.renewed-bargain';
const ROUTE_FLAGS = [
  'world.mirewood.drowned-bell-route-read',
  'world.cinderworks.works-tunnels-route-read',
  'world.wayfarer.written-stair-script-read',
] as const;

const STARTER_TOWN: LocationState = {
  zoneId: 'hearthplain',
  subAreaId: 'starter-town',
  anchorId: 'starter-town-start',
};
const ACADEMY: LocationState = {
  zoneId: 'harborline',
  subAreaId: 'academy-library',
  anchorId: 'academy-library-start',
};
const DROWNED_BELL: LocationState = {
  zoneId: 'mirewood',
  subAreaId: 'drowned-bell',
  anchorId: 'drowned-bell-start',
};
const STEAMHEART: LocationState = {
  zoneId: 'cinderworks',
  subAreaId: 'steamheart',
  anchorId: 'steamheart-start',
};
const WRITTEN_STAIR: LocationState = {
  zoneId: 'wayfarer',
  subAreaId: 'written-stair',
  anchorId: 'written-stair-start',
};
const STARTER_ARCHIVE: LocationState = {
  zoneId: 'hearthplain',
  subAreaId: 'starter-archive',
  anchorId: 'archives-start',
};
const STARTER_TOWN_HEALING: LocationState = {
  zoneId: 'hearthplain',
  subAreaId: 'starter-town-healing',
  anchorId: 'healing-start',
};

/** A level-100 party strong enough to take on the accepted field-lead team. */
const STRONG_TEAM = [
  {
    speciesId: 'garchomp',
    nature: 'jolly',
    moves: ['outrage', 'earthquake', 'stone-edge', 'iron-head'],
  },
  {
    speciesId: 'dragonite',
    nature: 'adamant',
    moves: ['outrage', 'earthquake', 'extreme-speed', 'fire-blast'],
  },
  {
    speciesId: 'metagross',
    nature: 'adamant',
    moves: ['meteor-mash', 'zen-headbutt', 'earthquake', 'iron-head'],
  },
  {
    speciesId: 'tyranitar',
    nature: 'adamant',
    moves: ['stone-edge', 'crunch', 'earthquake', 'iron-head'],
  },
  {
    speciesId: 'togekiss',
    nature: 'modest',
    moves: ['moonblast', 'dazzling-gleam', 'air-slash', 'aura-sphere'],
  },
  {
    speciesId: 'rotom',
    nature: 'timid',
    moves: ['thunderbolt', 'shadow-ball', 'ice-beam', 'flamethrower'],
  },
] as const;

let content: ProductionSaveContent;
let world: WorldCatalog;
let dialogue: DialogueCatalog;
let quests: QuestCatalog;
let league: LeagueCatalog;
let game: GameContent;
let battleContent: BattleContent;
let fieldLead: LeagueRecord;

interface StrongMember {
  readonly speciesId: string;
  readonly formKey: string;
  readonly level: number;
  readonly experience: number;
  readonly abilityId: string;
  readonly nature: string;
  readonly gender: 'male' | 'female' | 'genderless';
  readonly currentHp: number;
  readonly moves: readonly { readonly moveId: string; readonly currentPp: number }[];
}

let strongMembers: readonly StrongMember[];

beforeAll(async () => {
  content = await loadProductionSaveContent();
  const session = content.session;
  [world, dialogue, quests, league, game, battleContent] = await Promise.all([
    loadWorldCatalog(session),
    loadDialogueCatalog(session),
    loadQuestCatalog(session),
    loadLeagueCatalog(session),
    loadGameplayContent(session),
    loadBattleContent(session),
  ]);
  const record = league.records[FIELD_LEAD_ID];
  if (record === undefined) throw new Error('The field lead record is missing.');
  fieldLead = record;
  strongMembers = await Promise.all(
    STRONG_TEAM.map(async (entry) => {
      const species = await session.getSpecies(entry.speciesId);
      const form = await session.getForm(species.defaultFormKey);
      const level = 100;
      const ability =
        [...form.abilitySlots]
          .filter((slot) => !slot.hidden)
          .sort((left, right) => left.slot - right.slot)[0] ??
        form.abilitySlots[0];
      if (ability === undefined) {
        throw new Error(`No ability for ${entry.speciesId}.`);
      }
      return {
        speciesId: entry.speciesId,
        formKey: form.key,
        level,
        experience: experienceForLevel(species.growthRate, level),
        abilityId: ability.abilityId,
        nature: entry.nature,
        gender: species.genderRatio === null ? 'genderless' : 'male',
        currentHp: maxHpAtLevel(
          form.baseStats.hp,
          level,
          content.catalog.battleRules.ivs,
          content.catalog.battleRules.evs,
        ),
        moves: entry.moves.map((moveId) => {
          const move = battleContent.moves[moveId];
          if (move === undefined) throw new Error(`Missing move ${moveId}.`);
          return { moveId, currentPp: move.pp };
        }),
      };
    }),
  );
}, 240000);

afterAll(cleanupTempDirs);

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
    quests,
    league,
    game,
    battleContent: async () => battleContent,
  });
}

function seededMemory(snapshot: SaveSnapshot): MemorySaveServiceHandle {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  return memory;
}

function newestStored(memory: MemorySaveServiceHandle): SaveSnapshot {
  const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
  if (stored === undefined) throw new Error('No stored snapshot.');
  return stored;
}

function applyStrongParty(snapshot: SaveSnapshot): SaveSnapshot {
  const instances: PokemonInstance[] = strongMembers.map((member, index) => ({
    id: `strong-${index + 1}`,
    nickname: null,
    speciesId: member.speciesId,
    formKey: member.formKey,
    level: member.level,
    experience: member.experience,
    abilityId: member.abilityId,
    nature: member.nature,
    gender: member.gender,
    friendship: 70,
    currentHp: member.currentHp,
    status: 'none',
    moves: member.moves.map((move) => ({ ...move })),
    heldItemId: null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
  }));
  const owned = new Set<string>(STRONG_TEAM.map((entry) => entry.speciesId));
  const dexRecords = snapshot.dexRecords.map((record) =>
    owned.has(record.speciesId)
      ? { ...record, seen: true, caught: true }
      : record,
  );
  return replaceSaveBody(snapshot, { party: { instances }, dexRecords });
}

function applyWeakParty(snapshot: SaveSnapshot): SaveSnapshot {
  const starter = snapshot.party.instances[0]!;
  const weak: PokemonInstance = {
    ...starter,
    level: 2,
    experience: 0,
    currentHp: 1,
    moves: starter.moves.map((slot) => ({
      moveId: slot.moveId,
      currentPp: battleContent.moves[slot.moveId]?.pp ?? slot.currentPp,
    })),
  };
  return replaceSaveBody(snapshot, { party: { instances: [weak] } });
}

interface SnapshotOptions {
  readonly location: LocationState;
  readonly flags?: readonly string[];
  readonly weak?: boolean;
}

function makeSnapshot(options: SnapshotOptions): SaveSnapshot {
  let snapshot = buildSaveFixture(content);
  snapshot =
    options.weak === true
      ? applyWeakParty(snapshot)
      : applyStrongParty(snapshot);
  const flags = new Set([
    ...snapshot.flags,
    'world.handoff-complete',
    ...(options.flags ?? []),
  ]);
  return replaceSaveBody(snapshot, {
    flags: [...flags],
    location: options.location,
    lastHealingPoint: STARTER_TOWN_HEALING,
  });
}

function reckoningSnapshot(options: { readonly weak: boolean }): SaveSnapshot {
  const snapshot = makeSnapshot({
    location: STEAMHEART,
    weak: options.weak,
    flags: [
      'world.main.hearthmark-inspected',
      'world.main.charter-read',
      ...ROUTE_FLAGS,
      'main.unfinished-bargain.cracked-road-opened',
      'main.unfinished-bargain.reckoning-open',
    ],
  });
  return replaceSaveBody(snapshot, {
    quests: {
      [MAIN_QUEST_ID]: { status: 'active', beatId: 'the-reckoning' },
    },
  });
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 30; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

async function finishDialogueWithChoice(
  controller: AppController,
  optionIndex: number,
): Promise<void> {
  for (let guard = 0; guard < 40; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    const view = selectDialogueView(controller.store.getState());
    if (view?.kind === 'prompt') {
      controller.dispatch({ type: 'dialogue.choose', optionIndex });
    } else {
      controller.dispatch({ type: 'dialogue.advance' });
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The dialogue did not finish.');
}

async function dismissAnyDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    const state = controller.store.getState();
    if (state.dialogue === null) return;
    if (state.battle !== null) {
      throw new Error('A battle opened while walking to the target.');
    }
    controller.dispatch({ type: 'dialogue.advance' });
    await waitUntil(() => !controller.store.getState().busy);
  }
  throw new Error('An enter-triggered dialogue did not finish.');
}

/**
 * Walk onto an object whose interaction is an `enter` trigger. The path helper
 * stops adjacent and sets the facing; one more step puts the player on the
 * trigger tile and opens its dialogue.
 */
async function enterObject(
  controller: AppController,
  objectId: string,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined) throw new Error(`Unknown map object ${objectId}.`);
  if (target.kind === 'light') {
    throw new Error(`Map object ${objectId} has no interactable footprint.`);
  }
  const spawnTiles = new Set(
    state.world.spawns.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`),
  );
  for (const spawn of state.world.spawns.uniqueSpawns ?? []) {
    spawnTiles.add(`${spawn.tileX},${spawn.tileY}`);
  }
  const path = pathToAdjacent(
    map,
    state.world.player,
    tileBounds(map, target),
    spawnTiles,
  );
  for (const direction of path) {
    let moved = false;
    for (let attempt = 0; attempt < 20 && !moved; attempt += 1) {
      // An enter trigger on the route can open a dialogue asynchronously; it
      // must be cleared before the next step is accepted.
      await dismissAnyDialogue(controller);
      const before = controller.store.getState().world!.player;
      controller.dispatch({ type: 'world.step', direction });
      await waitUntil(() => !controller.store.getState().busy);
      await new Promise((resolve) => setTimeout(resolve, 0));
      const after = controller.store.getState().world!.player;
      moved = after.tileX !== before.tileX || after.tileY !== before.tileY;
      await dismissAnyDialogue(controller);
    }
    if (!moved) {
      throw new Error(
        `The player could not step ${direction} toward ${objectId}.`,
      );
    }
  }
  await dismissAnyDialogue(controller);
  let entered = false;
  for (let attempt = 0; attempt < 20 && !entered; attempt += 1) {
    await dismissAnyDialogue(controller);
    const before = controller.store.getState().world!.player;
    controller.dispatch({
      type: 'world.step',
      direction: controller.store.getState().world!.player.facing,
    });
    await waitUntil(() => !controller.store.getState().busy);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const after = controller.store.getState().world!.player;
    entered =
      after.tileX !== before.tileX || after.tileY !== before.tileY;
  }
  if (!entered) {
    throw new Error(`The player could not enter ${objectId}.`);
  }
  await waitUntil(() => controller.store.getState().dialogue !== null);
}

/**
 * Walk the starter-town player-start route to the Hearthmark. The direct
 * north path avoids the waypoint trigger immediately west of the site, whose
 * asynchronous dialogue would otherwise race the final step.
 */
async function enterHearthmark(controller: AppController): Promise<void> {
  for (const direction of ['up', 'up'] as const) {
    await dismissAnyDialogue(controller);
    const before = controller.store.getState().world!.player;
    controller.dispatch({ type: 'world.step', direction });
    await waitUntil(() => !controller.store.getState().busy);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const after = controller.store.getState().world!.player;
    if (after.tileX === before.tileX && after.tileY === before.tileY) {
      throw new Error(`The player could not step ${direction} toward the Hearthmark.`);
    }
    await dismissAnyDialogue(controller);
  }
  const before = controller.store.getState().world!.player;
  controller.dispatch({ type: 'world.step', direction: 'up' });
  await waitUntil(() => !controller.store.getState().busy);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const after = controller.store.getState().world!.player;
  if (after.tileX === before.tileX && after.tileY === before.tileY) {
    throw new Error('The player could not step onto the Hearthmark.');
  }
  await waitUntil(() => controller.store.getState().dialogue !== null);
}

function chosenAttack(
  active: BattleState['player']['party'][number],
  opponent: BattleState['opponent']['party'][number] | undefined,
): string | null {
  const defenderTypes =
    opponent === undefined
      ? []
      : (battleContent.forms[opponent.formKey]?.types ?? []);
  const candidates = active.moves
    .filter((slot) => slot.pp > 0)
    .map((slot) => ({ slot, move: battleContent.moves[slot.moveId] }))
    .filter(
      ({ move }) =>
        move !== undefined &&
        move.category !== 'status' &&
        (move.basePower ?? 0) > 0 &&
        move.effect.kind !== 'bespoke',
    )
    .map(({ slot, move }) => {
      const resolved = move!;
      const effectiveness =
        defenderTypes.length === 0
          ? 1
          : typeEffectiveness(
              battleContent.typeChart,
              resolved.type,
              defenderTypes,
            );
      return {
        slot,
        basePower: resolved.basePower ?? 0,
        score: (resolved.basePower ?? 0) * effectiveness,
      };
    })
    .filter((candidate) => candidate.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score || right.basePower - left.basePower,
    );
  return (
    candidates[0]?.slot.moveId ??
    active.moves.find((slot) => slot.pp > 0)?.moveId ??
    null
  );
}

async function fightToEnd(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 400; guard += 1) {
    await waitUntil(() => !controller.store.getState().busy);
    const state = controller.store.getState();
    const battle = state.battle;
    if (battle === null) return;
    if (battle.reward !== null && battle.reward.pendingMoveLearn !== null) {
      const pending = battle.reward.pendingMoveLearn;
      controller.dispatch({
        type: 'battle.resolveMoveLearn',
        action: 'decline',
      });
      await waitUntil(() => {
        const next = controller.store.getState().battle;
        return (
          next === null ||
          next.finished ||
          next.reward?.pendingMoveLearn !== pending
        );
      });
      continue;
    }
    if (battle.state.outcome !== null || battle.finished) {
      await waitUntil(() => {
        const next = controller.store.getState().battle;
        return next === null || next.finished;
      });
      return;
    }
    if (battle.state.phase === 'shift-prompt') {
      controller.dispatch({ type: 'battle.shift', accept: false });
      await waitUntil(() => !controller.store.getState().busy);
      continue;
    }
    if (battle.state.phase === 'replacement') {
      const activeIndex = battle.state.player.activeIndex;
      const bench = battle.state.player.party.findIndex(
        (combatant, index) =>
          index !== activeIndex && !combatant.fainted,
      );
      if (bench < 0) return;
      controller.dispatch({ type: 'battle.switch', partyIndex: bench });
      await waitUntil(() => !controller.store.getState().busy);
      continue;
    }
    if (battle.state.phase !== 'active') {
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    const active = battle.state.player.party[battle.state.player.activeIndex];
    if (active === undefined) throw new Error('No active player Pokémon.');
    const opponent =
      battle.state.opponent.party[battle.state.opponent.activeIndex];
    const moveId = chosenAttack(active, opponent);
    if (moveId === null) throw new Error('The player has no usable move.');
    controller.dispatch({ type: 'battle.useMove', moveId });
    await waitUntil(() => !controller.store.getState().busy);
  }
  throw new Error('The field-lead battle did not finish.');
}

async function finishPostBattlePanels(
  controller: AppController,
): Promise<void> {
  for (let guard = 0; guard < 200; guard += 1) {
    const state = controller.store.getState();
    if (state.progressBox !== null) {
      controller.dispatch({ type: 'progress.advance' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    if (state.evolution !== null) {
      if (state.evolution.scene !== null) {
        throw new Error('Unexpected evolution scene in the main quest flow test.');
      }
      controller.dispatch({ type: 'evolution.cancel' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    return;
  }
  throw new Error('The post-battle panels did not close.');
}

async function startFieldLeadBattle(
  controller: AppController,
  variantId: string | null,
): Promise<void> {
  await faceAndInteractDismissingTriggers(
    controller,
    FIELD_LEAD_ID,
    waitUntil,
  );
  const state = controller.store.getState();
  expect(state.dialogue?.scriptId).toBe('concord-field-lead-script');
  expect(state.dialogue?.variantId).toBe(variantId);
  await advanceDialogue(controller);
  await waitUntil(() => controller.store.getState().battle !== null);
}

describe('main quest flow', () => {
  it('plays from the Hearthmark to the Renewed Bargain with zero badges, no League progress, and no Legendary', async () => {
    // 1. A fresh journey has no main quest and no League/Legendary progress.
    let memory = seededMemory(makeSnapshot({ location: STARTER_TOWN }));
    let controller = createController(memory);
    await startAtMap(controller, 'starter-town', waitUntil);
    let state = controller.store.getState();
    expect(state.save!.quests[MAIN_QUEST_ID]).toBeUndefined();
    expect(state.save!.progress.badges).toEqual([]);
    expect(state.save!.progress.league.championDefeated).toBe(false);
    expect(state.save!.completion.marks).toEqual([]);

    // 2. The Hearthmark opens the quest and closes The Cracked Road.
    await enterHearthmark(controller);
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('hearthmark-examine-script');
    expect(state.save!.quests[MAIN_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'the-charter',
    });
    expect(state.save!.flags).toEqual(
      expect.arrayContaining([
        'world.main.hearthmark-inspected',
        'main.unfinished-bargain.cracked-road-opened',
      ]),
    );
    expect(state.save!.progress.badges).toEqual([]);
    await advanceDialogue(controller);
    await waitUntil(
      () =>
        newestStored(memory).quests[MAIN_QUEST_ID]?.beatId === 'the-charter',
    );
    let current = newestStored(memory);
    expect(current.progress.badges).toEqual([]);
    expect(current.progress.league.championDefeated).toBe(false);
    controller.dispose();

    // 3. The Academy charter ledger closes The Charter.
    {
      memory = seededMemory(replaceSaveBody(current, { location: ACADEMY }));
      controller = createController(memory);
      await startAtMap(controller, 'academy-library', waitUntil);
      await faceAndInteractDismissingTriggers(
        controller,
        'charter-ledger',
        waitUntil,
      );
      state = controller.store.getState();
      expect(state.dialogue?.scriptId).toBe('charter-ledger-script');
      expect(state.save!.flags).toContain('world.main.charter-read');
      expect(state.save!.quests[MAIN_QUEST_ID]).toEqual({
        status: 'active',
        beatId: 'the-terms-in-the-land',
      });
      await advanceDialogue(controller);
      await waitUntil(
        () =>
          newestStored(memory).quests[MAIN_QUEST_ID]?.beatId ===
          'the-terms-in-the-land',
      );
      current = newestStored(memory);
      controller.dispose();
    }

    // 4. The three route stones close The Terms in the Land and open The Reckoning.
    const stones = [
      {
        location: DROWNED_BELL,
        mapId: 'drowned-bell',
        objectId: 'drowned-bell-route-stone',
        flag: ROUTE_FLAGS[0],
      },
      {
        location: STEAMHEART,
        mapId: 'steamheart',
        objectId: 'works-tunnels-route-stone',
        flag: ROUTE_FLAGS[1],
      },
      {
        location: WRITTEN_STAIR,
        mapId: 'written-stair',
        objectId: 'written-stair-route-stone',
        flag: ROUTE_FLAGS[2],
      },
    ] as const;
    for (const [index, stone] of stones.entries()) {
      memory = seededMemory(replaceSaveBody(current, { location: stone.location }));
      controller = createController(memory);
      await startAtMap(controller, stone.mapId, waitUntil);
      await enterObject(controller, stone.objectId);
      state = controller.store.getState();
      expect(state.dialogue?.scriptId).toBe(`${stone.objectId}-script`);
      expect(state.save!.flags).toContain(stone.flag);
      if (index < stones.length - 1) {
        expect(state.save!.quests[MAIN_QUEST_ID]).toEqual({
          status: 'active',
          beatId: 'the-terms-in-the-land',
        });
      } else {
        expect(state.save!.quests[MAIN_QUEST_ID]).toEqual({
          status: 'active',
          beatId: 'the-reckoning',
        });
        expect(state.save!.flags).toContain(
          'main.unfinished-bargain.reckoning-open',
        );
      }
      await advanceDialogue(controller);
      current = controller.store.getState().save!;
      if (index === stones.length - 1) {
        // Only the closing read completes a beat, so only it commits a
        // quest-beat autosave.
        await waitUntil(
          () =>
            newestStored(memory).quests[MAIN_QUEST_ID]?.beatId ===
              'the-reckoning' &&
            newestStored(memory).flags.includes(stone.flag),
        );
        current = newestStored(memory);
      }
      controller.dispose();
    }
    expect(current.quests[MAIN_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'the-reckoning',
    });
    expect(current.flags).toContain('main.unfinished-bargain.reckoning-open');

    // 5. The Reckoning: the field lead is present, the Boss battle follows its
    // pre-battle script, and its win advances the quest in the same snapshot.
    {
      memory = seededMemory(
        replaceSaveBody(current, { location: STEAMHEART }),
      );
      controller = createController(memory);
      await startAtMap(controller, 'steamheart', waitUntil);
      state = controller.store.getState();
      const npc = state.world!.map.objects.find(
        (object) => object.id === FIELD_LEAD_ID,
      );
      expect(npc).toMatchObject({
        kind: 'npc',
        interactionId: 'field-lead-battle',
      });
      expect(
        objectVisibleWithFlags(npc!, new Set(state.save!.flags)),
      ).toBe(true);

      await startFieldLeadBattle(controller, null);
      state = controller.store.getState();
      const battle = state.battle!;
      expect(battle.kind).toBe('trainer');
      expect(battle.state.opponent.trainerName).toBe('The Concord field lead');
      expect(battle.state.opponent.trainerKind).toBe('field-lead');
      expect(battle.state.ai.tier).toBe('boss');
      expect(battle.state.ai.plan).toEqual(fieldLead.ai.plan);
      expect(
        battle.state.opponent.party.map((member) => ({
          speciesId: member.speciesId,
          formKey: member.formKey,
          level: member.level,
          abilityId: member.abilityId,
          natureId: member.natureId,
          heldItemId: member.heldItemId,
          moves: member.moves.map((move) => move.moveId),
        })),
      ).toEqual(
        fieldLead.roster.map((member) => ({
          speciesId: member.speciesId,
          formKey: member.formKey,
          level: member.level,
          abilityId: member.abilityId,
          natureId: member.natureId,
          heldItemId: member.heldItemId ?? null,
          moves: [...member.moves],
        })),
      );
      expect(state.save!.progress.badges).toEqual([]);
      expect(state.save!.progress.league.championDefeated).toBe(false);
      expect(state.save!.completion.marks).toEqual([]);
      const moneyBefore = state.save!.player.money;

      await fightToEnd(controller);
      await waitUntil(
        () => controller.store.getState().battle?.finished === true,
      );
      state = controller.store.getState();
      expect(state.battle!.state.outcome?.kind).toBe('victory');
      expect(state.battle!.state.outcome?.prizeMoney).toBe(4800);
      expect(state.save!.player.money).toBe(moneyBefore + 4800);
      expect(state.save!.flags).toContain(FIELD_LEAD_WIN_FLAG);
      expect(state.save!.quests[MAIN_QUEST_ID]).toEqual({
        status: 'active',
        beatId: 'the-renewed-bargain',
      });
      expect(state.save!.progress.badges).toEqual([]);
      expect(state.save!.completion.marks).toEqual([]);
      expect(state.save!.progress.league.championDefeated).toBe(false);

      const won = newestStored(memory);
      expect(won.flags).toContain(FIELD_LEAD_WIN_FLAG);
      expect(won.quests[MAIN_QUEST_ID]).toEqual({
        status: 'active',
        beatId: 'the-renewed-bargain',
      });
      expect(won.progress.badges).toEqual([]);
      expect(won.progress.league.championDefeated).toBe(false);
      expect(won.completion.marks).toEqual([]);
      expect(validateSaveSnapshot(won, content.facts)).toEqual([]);

      controller.dispatch({ type: 'battle.end' });
      await waitUntil(() => controller.store.getState().battle === null);
      await finishPostBattlePanels(controller);
      state = controller.store.getState();
      expect(state.screen).not.toBe('certificate');
      expect(state.save!.completion.marks).toEqual([]);
      controller.dispose();
      current = newestStored(memory);
    }

    // 6. Save/load: the won story battle never rematches and its post-battle
    // conversation is optional.
    {
      memory = seededMemory(
        replaceSaveBody(current, { location: STEAMHEART }),
      );
      controller = createController(memory);
      await startAtMap(controller, 'steamheart', waitUntil);
      await faceAndInteractDismissingTriggers(
        controller,
        FIELD_LEAD_ID,
        waitUntil,
      );
      state = controller.store.getState();
      expect(state.dialogue?.variantId).toBe('after-win');
      expect(state.save!.quests[MAIN_QUEST_ID]).toEqual({
        status: 'active',
        beatId: 'the-renewed-bargain',
      });
      await advanceDialogue(controller);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(controller.store.getState().battle).toBeNull();
      controller.dispose();
    }

    // 7. The Renewed Bargain at the Hearthmark closes the quest and sets the
    // mark and the permanent journal entry through the existing mechanism.
    {
      memory = seededMemory(
        replaceSaveBody(current, { location: STARTER_TOWN }),
      );
      controller = createController(memory);
      await startAtMap(controller, 'starter-town', waitUntil);
      await enterHearthmark(controller);
      state = controller.store.getState();
      expect(state.dialogue?.scriptId).toBe('hearthmark-examine-script');
      expect(state.dialogue?.variantId).toBe('the-renewed-bargain');
      expect(state.save!.quests[MAIN_QUEST_ID]).toEqual({
        status: 'active',
        beatId: 'the-renewed-bargain',
      });
      expect(state.save!.completion.marks).toEqual([]);

      await finishDialogueWithChoice(controller, 0);
      await waitUntil(() => controller.store.getState().dialogue === null);
      state = controller.store.getState();
      expect(state.save!.quests[MAIN_QUEST_ID]?.status).toBe('complete');
      expect(state.save!.flags).toEqual(
        expect.arrayContaining([
          'world.main.renewal',
          'main.unfinished-bargain.restored',
          RENEWED_BARGAIN_FLAG,
          'discovery.renewed-bargain',
        ]),
      );
      expect(state.save!.completion.marks).toContain('renewed-bargain');
      expect(state.save!.completion.marks).not.toContain('champion');
      expect(state.save!.completion.marks).not.toContain('pokedex-complete');
      expect(state.save!.progress.badges).toEqual([]);
      expect(state.save!.progress.league.championDefeated).toBe(false);
      expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);

      const journal = selectJournalView(state, quests);
      expect(
        journal.entries.find((entry) => entry.id === MAIN_QUEST_ID),
      ).toMatchObject({ kind: 'quest', status: 'complete' });
      expect(
        journal.entries.find((entry) => entry.id === 'renewed-bargain'),
      ).toMatchObject({
        kind: 'discovery',
        title: 'The Renewed Bargain',
      });

      // The existing certificate acknowledgement opens on the new mark; the
      // world stays open after leaving it.
      expect(state.screen).toBe('certificate');
      controller.dispatch({ type: 'completion.leave' });
      await waitUntil(() => {
        const next = controller.store.getState();
        return next.screen === 'overworld' && !next.busy;
      });
      controller.dispatch({ type: 'world.step', direction: 'down' });
      await waitUntil(() => !controller.store.getState().busy);
      expect(controller.store.getState().world).not.toBeNull();

      await waitUntil(() =>
        newestStored(memory).completion.marks.includes('renewed-bargain'),
      );
      const completed = newestStored(memory);
      expect(completed.quests[MAIN_QUEST_ID]?.status).toBe('complete');
      expect(completed.completion.marks).toContain('renewed-bargain');
      expect(completed.flags).toContain(RENEWED_BARGAIN_FLAG);
      expect(completed.flags).toContain('discovery.renewed-bargain');
      expect(completed.progress.badges).toEqual([]);
      expect(completed.progress.league.championDefeated).toBe(false);
      controller.dispose();
      current = completed;
    }

    // 8. Optional epilogue conversations and additive world recovery.
    {
      memory = seededMemory(
        replaceSaveBody(current, { location: STARTER_TOWN }),
      );
      controller = createController(memory);
      await startAtMap(controller, 'starter-town', waitUntil);
      const starterMap = await world.loadMap('starter-town');
      for (const id of [
        'hearthmark-renewal-flowers',
        'hearthmark-renewal-planter',
      ]) {
        const object = starterMap.objects.find((entry) => entry.id === id);
        expect(object, id).toBeDefined();
        expect(objectVisibleWithFlags(object!, new Set(current.flags))).toBe(
          true,
        );
      }
      await enterObject(controller, 'cracked-hearthmark');
      state = controller.store.getState();
      expect(state.dialogue?.variantId).toBe('renewed-bargain');
      await advanceDialogue(controller);
      controller.dispose();
    }
    {
      memory = seededMemory(
        replaceSaveBody(current, { location: STARTER_ARCHIVE }),
      );
      controller = createController(memory);
      await startAtMap(controller, 'starter-archive', waitUntil);
      await faceAndInteract(controller, 'archivist', waitUntil);
      state = controller.store.getState();
      expect(state.dialogue?.scriptId).toBe('starter-handoff');
      expect(state.dialogue?.variantId).toBe('renewed-bargain');
      await advanceDialogue(controller);
      expect(
        controller.store.getState().save!.quests[MAIN_QUEST_ID]?.status,
      ).toBe('complete');
      controller.dispose();
    }
    {
      memory = seededMemory(
        replaceSaveBody(current, { location: STEAMHEART }),
      );
      controller = createController(memory);
      await startAtMap(controller, 'steamheart', waitUntil);
      const steamheart = await world.loadMap('steamheart');
      const planter = steamheart.objects.find(
        (entry) => entry.id === 'steamheart-renewal-planter',
      );
      expect(planter).toBeDefined();
      expect(objectVisibleWithFlags(planter!, new Set(current.flags))).toBe(
        true,
      );
      controller.dispose();
    }
  }, 600000);

  it('writes nothing on a loss at the Reckoning and allows the field lead to be retried', async () => {
    const weakMemory = seededMemory(reckoningSnapshot({ weak: true }));
    const weakController = createController(weakMemory);
    await startAtMap(weakController, 'steamheart', waitUntil);
    const moneyBefore = weakController.store.getState().save!.player.money;
    await startFieldLeadBattle(weakController, null);
    await fightToEnd(weakController);
    await waitUntil(() => {
      const state = weakController.store.getState();
      return (
        state.battle?.finished === true &&
        state.notice?.code === 'notice.whiteout' &&
        !state.busy
      );
    });
    let lost = weakController.store.getState();
    expect(lost.battle!.state.outcome?.kind).toBe('defeat');
    expect(lost.battle!.state.outcome?.prizeMoney).toBe(0);
    expect(lost.save!.flags).not.toContain(FIELD_LEAD_WIN_FLAG);
    expect(lost.save!.quests[MAIN_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'the-reckoning',
    });
    expect(lost.save!.completion.marks).toEqual([]);
    expect(lost.save!.progress.badges).toEqual([]);
    expect(lost.save!.progress.league.championDefeated).toBe(false);
    expect(lost.save!.player.money).toBe(moneyBefore);
    expect(validateSaveSnapshot(lost.save!, content.facts)).toEqual([]);
    weakController.dispatch({ type: 'battle.end' });
    await waitUntil(() => weakController.store.getState().battle === null);
    lost = weakController.store.getState();
    weakController.dispose();

    // Retry the same story battle from the post-loss save with a strong party.
    const retrySnapshot = replaceSaveBody(applyStrongParty(lost.save!), {
      location: STEAMHEART,
    });
    const retry = createController(seededMemory(retrySnapshot));
    await startAtMap(retry, 'steamheart', waitUntil);
    await startFieldLeadBattle(retry, null);
    expect(retry.store.getState().battle?.state.opponent.trainerName).toBe(
      'The Concord field lead',
    );
    retry.dispose();
  }, 600000);
});
