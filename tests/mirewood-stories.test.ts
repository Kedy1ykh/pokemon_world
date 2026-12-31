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
  miniBossBattleState,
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
  MAP_DIRECTION_OFFSETS,
  QUEST_FAMILY_IDS,
  castEntrySchema,
  dialogueScriptSchema,
  experienceForLevel,
  isTileBlocked,
  journalDiscoverySchema,
  maxHpAtLevel,
  objectTileBounds,
  objectVisibleWithFlags,
  replaceSaveBody,
  resolveOrdinaryTrainerRoster,
  startingMoveIds,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
  type MapDirection,
  type PokemonInstance,
  type RuntimeMapRecord,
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

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const M1 = 'side.lock-keepers-float';
const M2 = 'side.counting-posts';
const M3 = 'side.net-house';
const WIN_FLAG = 'world.miniboss.minter.won';
const STILT_HAMLET: LocationState = {
  zoneId: 'mirewood',
  subAreaId: 'stilt-hamlet',
  anchorId: 'stilt-hamlet-start',
};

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

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected Mirewood story state was not reached.');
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

function storySnapshot(location: LocationState): SaveSnapshot {
  const base = buildSaveFixture(content);
  const handedOff = replaceSaveBody(base, {
    flags: [...base.flags, 'world.handoff-complete'],
  });
  return replaceSaveBody(handedOff, {
    location,
    lastHealingPoint: location,
  });
}

function boostStarter(snapshot: SaveSnapshot, level: number): SaveSnapshot {
  const starter = snapshot.party.instances[0]!;
  const facts = content.catalog.factsById[starter.speciesId]!;
  const boosted: PokemonInstance = {
    ...starter,
    level,
    experience: experienceForLevel(facts.growthRate, level),
    currentHp: maxHpAtLevel(
      facts.baseStats.hp,
      level,
      content.catalog.battleRules.ivs,
      content.catalog.battleRules.evs,
    ),
    moves: startingMoveIds(facts.learnsetEntries, level).map((moveId) => ({
      moveId,
      currentPp: battleContent.moves[moveId]!.pp,
    })),
  };
  return replaceSaveBody(snapshot, {
    party: { instances: [boosted] },
  });
}

function baseSnapshot(level: number): SaveSnapshot {
  return boostStarter(storySnapshot(STILT_HAMLET), level);
}

function m3TrialSnapshot(level: number): SaveSnapshot {
  const base = baseSnapshot(level);
  return replaceSaveBody(base, {
    flags: [
      ...base.flags,
      'world.net-house.winch-freed',
      'world.net-house.rack-reset',
      'side.net-house.hoist-cleared',
    ],
    quests: {
      [M3]: {
        status: 'active',
        beatId: 'settle-net-house',
      },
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

function newestStored(memory: MemorySaveServiceHandle): SaveSnapshot {
  const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
  if (stored === undefined) throw new Error('No stored snapshot.');
  return stored;
}

function itemCount(snapshot: SaveSnapshot, itemId: string): number {
  return (
    snapshot.bag.items.find((stack) => stack.itemId === itemId)?.quantity ?? 0
  );
}

async function startAt(
  controller: AppController,
  mapId: string,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === mapId &&
      !state.busy
    );
  });
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

async function finishPostBattlePanels(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 50; guard += 1) {
    const state = controller.store.getState();
    if (state.progressBox !== null) {
      controller.dispatch({ type: 'progress.advance' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    if (state.evolution !== null) {
      if (state.evolution.scene !== null) {
        throw new Error('Unexpected evolution scene in the Mirewood story test.');
      }
      controller.dispatch({ type: 'evolution.cancel' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    return;
  }
  throw new Error('The post-battle panels did not close.');
}

function tileBounds(
  map: RuntimeMapRecord,
  object: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  },
): { minX: number; minY: number; maxX: number; maxY: number } {
  return objectTileBounds(map, object);
}

function containsTile(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  x: number,
  y: number,
): boolean {
  return x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
}

function isAdjacent(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  x: number,
  y: number,
): boolean {
  const dx =
    x < bounds.minX
      ? bounds.minX - x
      : x > bounds.maxX
        ? x - bounds.maxX
        : 0;
  const dy =
    y < bounds.minY
      ? bounds.minY - y
      : y > bounds.maxY
        ? y - bounds.maxY
        : 0;
  return dx + dy === 1;
}

function directionToward(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  x: number,
  y: number,
): MapDirection {
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = MAP_DIRECTION_OFFSETS[direction];
    if (containsTile(bounds, x + offset.dx, y + offset.dy)) return direction;
  }
  throw new Error('The target is not adjacent.');
}

function pathToAdjacent(
  map: RuntimeMapRecord,
  start: { tileX: number; tileY: number; facing: MapDirection },
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  spawnTiles: ReadonlySet<string>,
): MapDirection[] {
  const transitionTiles = new Set<string>();
  for (const object of map.objects) {
    if (object.kind !== 'transition') continue;
    const transitionBounds = tileBounds(map, object);
    for (let x = transitionBounds.minX; x <= transitionBounds.maxX; x += 1) {
      for (let y = transitionBounds.minY; y <= transitionBounds.maxY; y += 1) {
        transitionTiles.add(`${x},${y}`);
      }
    }
  }
  const key = (x: number, y: number): string => `${x},${y}`;
  const targetTiles = new Set<string>();
  for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
    for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
      targetTiles.add(key(x, y));
    }
  }
  const walkable = (x: number, y: number): boolean =>
    !isTileBlocked(map, x, y) &&
    !spawnTiles.has(key(x, y)) &&
    !transitionTiles.has(key(x, y)) &&
    !targetTiles.has(key(x, y));
  const bfs = (goalX: number, goalY: number): MapDirection[] | null => {
    const queue: Array<{ x: number; y: number; path: MapDirection[] }> = [
      { x: start.tileX, y: start.tileY, path: [] },
    ];
    const seen = new Set<string>([key(start.tileX, start.tileY)]);
    while (queue.length > 0) {
      const node = queue.shift()!;
      if (node.x === goalX && node.y === goalY) return node.path;
      for (const direction of ['up', 'down', 'left', 'right'] as const) {
        const offset = MAP_DIRECTION_OFFSETS[direction];
        const x = node.x + offset.dx;
        const y = node.y + offset.dy;
        const id = key(x, y);
        if (seen.has(id) || !walkable(x, y)) continue;
        seen.add(id);
        queue.push({ x, y, path: [...node.path, direction] });
      }
    }
    return null;
  };
  for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
    for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
      for (const direction of ['up', 'down', 'left', 'right'] as const) {
        const offset = MAP_DIRECTION_OFFSETS[direction];
        const tileX = x + offset.dx;
        const tileY = y + offset.dy;
        if (!isAdjacent(bounds, tileX, tileY)) continue;
        if (!walkable(tileX, tileY)) continue;
        const toward = directionToward(bounds, tileX, tileY);
        const towardOffset = MAP_DIRECTION_OFFSETS[toward];
        const fromX = tileX - towardOffset.dx;
        const fromY = tileY - towardOffset.dy;
        if (!walkable(fromX, fromY)) continue;
        const prefix = bfs(fromX, fromY);
        if (prefix !== null) return [...prefix, toward];
      }
    }
  }
  throw new Error('No walkable path to the target.');
}

async function faceAndInteract(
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
  const bounds = tileBounds(map, target);
  const spawnTiles = new Set(
    state.world.spawns.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`),
  );
  for (const spawn of state.world.spawns.uniqueSpawns ?? []) {
    spawnTiles.add(`${spawn.tileX},${spawn.tileY}`);
  }
  const path = pathToAdjacent(map, state.world.player, bounds, spawnTiles);
  for (const direction of path) {
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
  }
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
}

function chosenAttack(active: {
  readonly moves: readonly { readonly moveId: string; readonly pp: number }[];
}): string | null {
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
    .sort(
      (left, right) =>
        (right.move?.basePower ?? 0) - (left.move?.basePower ?? 0),
    );
  return (
    candidates[0]?.slot.moveId ??
    active.moves.find((slot) => slot.pp > 0)?.moveId ??
    null
  );
}

async function fightToEnd(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 300; guard += 1) {
    await until(() => !controller.store.getState().busy);
    const state = controller.store.getState();
    const battle = state.battle;
    if (battle === null) return;
    if (battle.reward?.pendingMoveLearn !== null && battle.reward !== null) {
      const pending = battle.reward.pendingMoveLearn;
      controller.dispatch({
        type: 'battle.resolveMoveLearn',
        action: 'decline',
      });
      await until(() => {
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
      await until(() => {
        const next = controller.store.getState().battle;
        return next === null || next.finished;
      });
      return;
    }
    if (battle.state.phase === 'shift-prompt') {
      controller.dispatch({ type: 'battle.shift', accept: false });
      await until(() => !controller.store.getState().busy);
      continue;
    }
    if (battle.state.phase === 'replacement') {
      const activeIndex = battle.state.player.activeIndex;
      const bench = battle.state.player.party.findIndex(
        (combatant, index) => index !== activeIndex && !combatant.fainted,
      );
      if (bench < 0) return;
      controller.dispatch({ type: 'battle.switch', partyIndex: bench });
      await until(() => !controller.store.getState().busy);
      continue;
    }
    if (battle.state.phase !== 'active') {
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    const active =
      battle.state.player.party[battle.state.player.activeIndex];
    if (active === undefined) throw new Error('No active player Pokémon.');
    const moveId = chosenAttack(active);
    if (moveId === null) throw new Error('The player has no usable move.');
    controller.dispatch({ type: 'battle.useMove', moveId });
    await until(() => !controller.store.getState().busy);
  }
  throw new Error('The Mirewood mini-boss battle did not finish.');
}

describe('Mirewood Basin stories content', () => {
  it('authors M1, M2, and M3 under the #42 side-quest contract', async () => {
    const m1 = quests.quests[M1]!;
    const m2 = quests.quests[M2]!;
    const m3 = quests.quests[M3]!;
    if (m1.kind !== 'side' || m2.kind !== 'side' || m3.kind !== 'side') {
      throw new Error('Expected three Mirewood side quests.');
    }

    expect(m1).toMatchObject({
      shape: 'request',
      zoneId: 'mirewood',
      leads: [
        {
          id: 'sedge-lock-keepers-float',
          kind: 'social',
          source: { interactionId: 'sedge-talk' },
        },
      ],
      rewards: [
        { grantMoney: 1000 },
        { grantItem: { itemId: 'mystic-water', quantity: 1 } },
      ],
    });
    expect(m1.beats.map((beat) => beat.id)).toEqual([
      'recover-floats',
      'refit-gauge',
    ]);
    expect(m1.journal.lead).toContain('depth-gauge');
    expect(m1.beats[0]!.objectives[0]!.progress).toEqual({
      flags: [
        'world.mirewood.gauge-float.1',
        'world.mirewood.gauge-float.2',
        'world.mirewood.gauge-float.3',
      ],
      target: 3,
    });

    expect(m2).toMatchObject({
      shape: 'mystery',
      zoneId: 'mirewood',
      leads: [
        {
          id: 'stilt-post-tallies-environmental',
          kind: 'environmental',
          source: { interactionId: 'counting-posts-tallies' },
        },
      ],
      rewards: [
        { recordDiscovery: 'mirewood-drowned-logbook' },
        { grantItem: { itemId: 'great-ball', quantity: 1 } },
      ],
    });
    expect(m2.beats.map((beat) => beat.id)).toEqual([
      'read-tallies',
      'find-niche',
    ]);
    expect(m2.journal.lead).toContain('tide-tallies');
    expect(m2.beats[1]!.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'side.counting-posts.logbook-recovered' },
        { setFlag: 'side.counting-posts.counting-post-restored' },
      ]),
    );

    expect(m3).toMatchObject({
      shape: 'site-trial',
      zoneId: 'mirewood',
      leads: [
        {
          id: 'sedge-net-house-site-trial',
          kind: 'social',
          source: { interactionId: 'sedge-talk' },
        },
      ],
      miniBoss: {
        castId: 'minter',
        trainerClassId: 'angler',
        roster: { tier: 'T1', variant: 'rematch' },
        level: 14,
        aiTier: 'boss',
      },
      rewards: [{ grantItem: { itemId: 'expert-belt', quantity: 1 } }],
    });
    expect(m3.beats.map((beat) => beat.id)).toEqual([
      'clear-net-hoist',
      'settle-net-house',
    ]);
    expect(m3.journal.lead).toContain('net-house');
    expect(m3.beats[1]!.objectives[0]!.doneWhen).toEqual({ flag: WIN_FLAG });
    expect(m3.beats[1]!.handlerId).toBeUndefined();
    expect(m3.beats[1]!.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'side.net-house.hoist-works' },
        { setFlag: 'side.net-house.boardwalk-shortcut-open' },
      ]),
    );

    // No story reads another quest, a badge, a completion mark, or a unique
    // slot for progression; every story stands on its own world facts.
    for (const quest of [m1, m2, m3]) {
      const serialized = JSON.stringify(quest.beats);
      expect(serialized).not.toContain('questStatus');
      expect(serialized).not.toContain('badgeAtLeast');
      expect(serialized).not.toContain('completionMark');
      expect(serialized).not.toContain('uniqueSlot');
    }

    const discovery = await content.session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      'mirewood-drowned-logbook',
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: 'mirewood-drowned-logbook',
      title: 'The Drowned Delta Logbook',
      site: { zoneId: 'mirewood', subAreaId: 'stilt-hamlet' },
    });
    expect(discovery.prose.length).toBeGreaterThan(80);

    const minter = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'minter',
      castEntrySchema,
    );
    expect(minter).toMatchObject({
      kind: 'one-off',
      scriptId: 'minter-net-house-script',
    });
    // Mirewood adds no gym, no battle-cast leader, and no legendary quest.
    expect((await content.session.listGyms()).every((gym) => gym.zoneId !== 'mirewood')).toBe(
      true,
    );
    expect(
      Object.values(quests.quests)
        .filter((quest) => quest.kind === 'legendary-mythical')
        .map((quest) => quest.id),
    ).toEqual(['mythical.diancie']);
  });

  it('keys Sedge and Fenwick to the accepted four and two story-flag states', async () => {
    const sedge = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'sedge',
      castEntrySchema,
    );
    const fenwick = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'fenwick',
      castEntrySchema,
    );
    expect(sedge.scriptId).toBe('sedge-talk-script');
    expect(fenwick.scriptId).toBe('fenwick-talk-script');
    const sedgeScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'sedge-talk-script',
      dialogueScriptSchema,
    );
    const fenwickScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'fenwick-talk-script',
      dialogueScriptSchema,
    );
    expect(sedgeScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(fenwickScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [sedgeScript, fenwickScript]) {
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('questStatus');
        expect(text).not.toContain('badgeAtLeast');
      }
    }
    expect(JSON.stringify(sedgeScript.variants)).toContain(
      'side.net-house.boardwalk-shortcut-open',
    );
    expect(JSON.stringify(fenwickScript.variants)).toContain(
      'side.lock-keepers-float.depth-gauge-reads',
    );
  });
});

describe('The Lock-Keeper\'s Float (M1 Request)', () => {
  it('is led by Sedge, recovers three floats, refits with Fenwick, and pays once', async () => {
    const memory = seededMemory(storySnapshot(STILT_HAMLET));
    const controller = createController(memory);
    await startAt(controller, 'stilt-hamlet');
    const moneyBefore = controller.store.getState().save!.player.money;

    await faceAndInteract(controller, 'sedge');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'sedge-talk-script',
    );
    expect(controller.store.getState().dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[M1]?.beatId ===
        'recover-floats',
    );
    let state = controller.store.getState();
    expect(state.save?.quests[M1]).toEqual({
      status: 'active',
      beatId: 'recover-floats',
    });
    expect(state.save?.quests[M3]).toEqual({
      status: 'active',
      beatId: 'clear-net-hoist',
    });
    expect(state.save?.flags).not.toContain(
      'world.mirewood.depth-gauge-restored',
    );

    for (const [objectId, flag] of [
      ['gauge-float-1', 'world.mirewood.gauge-float.1'],
      ['gauge-float-2', 'world.mirewood.gauge-float.2'],
      ['gauge-float-3', 'world.mirewood.gauge-float.3'],
    ] as const) {
      await faceAndInteract(controller, objectId);
      expect(controller.store.getState().dialogue?.scriptId).toBe(
        'gauge-float-script',
      );
      await advanceDialogue(controller);
      await until(
        () => controller.store.getState().save?.flags.includes(flag) === true,
      );
    }
    await until(
      () =>
        controller.store.getState().save?.quests[M1]?.beatId === 'refit-gauge',
    );
    state = controller.store.getState();
    expect(state.save?.flags).toContain(
      'side.lock-keepers-float.floats-recovered',
    );
    expect(state.save?.flags).not.toContain(
      'world.mirewood.depth-gauge-restored',
    );

    await faceAndInteract(controller, 'fenwick');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'fenwick-fit-gauge-script',
    );
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[M1]?.status === 'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests[M1]).toEqual({
      status: 'complete',
      beatId: 'refit-gauge',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.mirewood.depth-gauge-restored',
        'side.lock-keepers-float.depth-gauge-reads',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(state.save!, 'mystic-water')).toBe(1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    // M3 was discovered from the same Sedge lead and remains untouched.
    expect(state.save?.quests[M3]).toEqual({
      status: 'active',
      beatId: 'clear-net-hoist',
    });

    await until(
      () => newestStored(memory).quests[M1]?.status === 'complete',
    );
    const stored = newestStored(memory);
    expect(stored.flags).toEqual(
      expect.arrayContaining([
        'world.mirewood.depth-gauge-restored',
        'side.lock-keepers-float.depth-gauge-reads',
      ]),
    );
    expect(itemCount(stored, 'mystic-water')).toBe(1);
    controller.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'stilt-hamlet');
    expect(reloaded.store.getState().save?.quests[M1]?.status).toBe('complete');
    expect(reloaded.store.getState().save?.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(reloaded.store.getState().save!, 'mystic-water')).toBe(1);
    reloaded.dispose();

    const stilt = await world.loadMap('stilt-hamlet');
    const gauge = stilt.objects.find((object) => object.id === 'depth-gauge');
    const restored = stilt.objects.find(
      (object) => object.id === 'depth-gauge-restored',
    );
    const restoredFlags = new Set([
      'side.lock-keepers-float.depth-gauge-reads',
    ]);
    expect(gauge).toBeDefined();
    expect(restored).toBeDefined();
    expect(objectVisibleWithFlags(gauge!, new Set())).toBe(true);
    expect(objectVisibleWithFlags(gauge!, restoredFlags)).toBe(false);
    expect(objectVisibleWithFlags(restored!, new Set())).toBe(false);
    expect(objectVisibleWithFlags(restored!, restoredFlags)).toBe(true);
    const float = stilt.objects.find(
      (object) => object.id === 'gauge-float-1',
    );
    expect(float).toBeDefined();
    expect(objectVisibleWithFlags(float!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        float!,
        new Set(['world.mirewood.gauge-float.1']),
      ),
    ).toBe(false);
  });
});

describe('The Counting Posts (M2 Mystery)', () => {
  it('is discovered from the stilt-post tallies without Sedge and restores the counting post', async () => {
    const memory = seededMemory(storySnapshot(STILT_HAMLET));
    const controller = createController(memory);
    await startAt(controller, 'stilt-hamlet');
    const moneyBefore = controller.store.getState().save!.player.money;

    await faceAndInteract(controller, 'counting-post-tallies');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'counting-posts-tallies-script',
    );
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[M2]?.beatId === 'find-niche',
    );
    let state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [M2]: { status: 'active', beatId: 'find-niche' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.mirewood.tide-tallies-read',
        'side.counting-posts.clue-found',
      ]),
    );

    await faceAndInteract(controller, 'counting-post-niche');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'counting-post-niche-script',
    );
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[M2]?.status === 'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests[M2]).toEqual({
      status: 'complete',
      beatId: 'find-niche',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.mirewood.tally-niche-opened',
        'world.mirewood.logbook-recovered',
        'side.counting-posts.logbook-recovered',
        'side.counting-posts.counting-post-restored',
        'discovery.mirewood-drowned-logbook',
      ]),
    );
    expect(itemCount(state.save!, 'great-ball')).toBe(1);
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    // The mystery needs neither Sedge's hub nor either other story.
    expect(state.save?.quests[M1]).toBeUndefined();
    expect(state.save?.quests[M3]).toBeUndefined();

    await until(
      () => newestStored(memory).quests[M2]?.status === 'complete',
    );
    const stored = newestStored(memory);
    expect(stored.flags).toContain('discovery.mirewood-drowned-logbook');
    expect(itemCount(stored, 'great-ball')).toBe(1);
    controller.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'stilt-hamlet');
    expect(reloaded.store.getState().save?.quests[M2]?.status).toBe('complete');
    expect(itemCount(reloaded.store.getState().save!, 'great-ball')).toBe(1);
    reloaded.dispose();

    const stilt = await world.loadMap('stilt-hamlet');
    const tallies = stilt.objects.find(
      (object) => object.id === 'counting-post-tallies',
    );
    const restored = stilt.objects.find(
      (object) => object.id === 'counting-post-restored',
    );
    const logbook = stilt.objects.find(
      (object) => object.id === 'counting-post-logbook',
    );
    expect(tallies).toBeDefined();
    expect(restored).toBeDefined();
    expect(logbook).toBeDefined();
    const restoredFlags = new Set([
      'side.counting-posts.counting-post-restored',
    ]);
    expect(objectVisibleWithFlags(tallies!, new Set())).toBe(true);
    expect(objectVisibleWithFlags(tallies!, restoredFlags)).toBe(false);
    expect(objectVisibleWithFlags(restored!, new Set())).toBe(false);
    expect(objectVisibleWithFlags(restored!, restoredFlags)).toBe(true);
    expect(objectVisibleWithFlags(logbook!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        logbook!,
        new Set(['world.mirewood.logbook-recovered']),
      ),
    ).toBe(false);
  });
});

describe('The Net-House (M3 Site trial)', () => {
  it('clears the hoist and uses the Angler T1 rematch roster for Minter', async () => {
    const memory = seededMemory(baseSnapshot(60));
    const controller = createController(memory);
    await startAt(controller, 'stilt-hamlet');

    await faceAndInteract(controller, 'sedge');
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[M3]?.beatId === 'clear-net-hoist',
    );
    let state = controller.store.getState();
    expect(state.save?.quests[M1]).toEqual({
      status: 'active',
      beatId: 'recover-floats',
    });
    expect(state.save?.flags).not.toContain(
      'world.mirewood.gauge-float.1',
    );

    await faceAndInteract(controller, 'net-house-hoist');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'net-house-hoist-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.flags.includes(
          'world.net-house.winch-freed',
        ) === true,
    );
    await faceAndInteract(controller, 'net-house-rack');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'net-house-rack-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[M3]?.beatId ===
        'settle-net-house',
    );
    state = controller.store.getState();
    expect(state.save?.quests[M3]).toEqual({
      status: 'active',
      beatId: 'settle-net-house',
    });
    expect(state.save?.flags).toContain('side.net-house.hoist-cleared');

    await faceAndInteract(controller, 'minter');
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('minter-net-house-script');
    expect(state.dialogue?.variantId).toBe('pre-battle');
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);

    state = controller.store.getState();
    const battle = state.battle!;
    const roster = findTrainerRoster(trainers, 'angler', 'T1', 'rematch');
    expect(roster).not.toBeNull();
    const expected = resolveOrdinaryTrainerRoster(
      roster!,
      14,
      game.progression,
    );
    expect(battle.kind).toBe('trainer');
    expect(battle.state.opponent.trainerName).toBe('Minter');
    expect(battle.state.opponent.trainerKind).toBe('regular');
    expect(battle.state.ai.tier).toBe('boss');
    expect(battle.state.ai.plan).toBeNull();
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
    expect(
      battle.state.opponent.party.every(
        (member) => member.level === 14 && member.heldItemId === null,
      ),
    ).toBe(true);
    controller.dispose();
  });

  it('pays the standard trainer prize and grants the Expert Belt and shortcut once', async () => {
    const memory = seededMemory(m3TrialSnapshot(60));
    const controller = createController(memory);
    await startAt(controller, 'stilt-hamlet');
    const moneyBefore = controller.store.getState().save!.player.money;

    await faceAndInteract(controller, 'minter');
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    await fightToEnd(controller);
    await until(() => controller.store.getState().battle?.finished === true);

    let state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    // 50 x the highest opponent level (14), standard 1x trainer prize.
    expect(state.battle!.state.outcome?.prizeMoney).toBe(700);
    expect(state.save!.player.money).toBe(moneyBefore + 700);
    expect(state.save!.flags).toContain(WIN_FLAG);
    expect(state.save!.quests[M3]).toEqual({
      status: 'complete',
      beatId: 'settle-net-house',
    });
    expect(state.save!.flags).toEqual(
      expect.arrayContaining([
        'side.net-house.hoist-works',
        'side.net-house.boardwalk-shortcut-open',
      ]),
    );
    expect(itemCount(state.save!, 'expert-belt')).toBe(1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);

    const storedAfterWin = newestStored(memory);
    expect(storedAfterWin.flags).toContain(WIN_FLAG);
    expect(storedAfterWin.quests[M3]?.status).toBe('complete');
    expect(storedAfterWin.flags).toEqual(
      expect.arrayContaining([
        'side.net-house.hoist-works',
        'side.net-house.boardwalk-shortcut-open',
      ]),
    );
    expect(itemCount(storedAfterWin, 'expert-belt')).toBe(1);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);

    await faceAndInteract(controller, 'minter');
    state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-win');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    expect(itemCount(controller.store.getState().save!, 'expert-belt')).toBe(1);
    expect(controller.store.getState().save!.player.money).toBe(
      moneyBefore + 700,
    );
    controller.dispose();

    const reloaded = createController(seededMemory(newestStored(memory)));
    await startAt(reloaded, 'stilt-hamlet');
    expect(reloaded.store.getState().save?.flags).toContain(WIN_FLAG);
    expect(reloaded.store.getState().battle).toBeNull();
    await faceAndInteract(reloaded, 'minter');
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-win');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    expect(itemCount(reloaded.store.getState().save!, 'expert-belt')).toBe(1);
    reloaded.dispose();

    const stilt = await world.loadMap('stilt-hamlet');
    const hoist = stilt.objects.find((object) => object.id === 'net-house-hoist');
    const working = stilt.objects.find(
      (object) => object.id === 'net-house-hoist-working',
    );
    const shortcut = stilt.objects.find(
      (object) => object.id === 'net-house-boardwalk-shortcut',
    );
    expect(hoist).toBeDefined();
    expect(working).toBeDefined();
    expect(shortcut).toBeDefined();
    const wonFlags = new Set([
      'world.net-house.winch-freed',
      'side.net-house.hoist-works',
      'side.net-house.boardwalk-shortcut-open',
    ]);
    expect(objectVisibleWithFlags(hoist!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(hoist!, new Set(['world.net-house.winch-freed'])),
    ).toBe(false);
    expect(objectVisibleWithFlags(working!, new Set())).toBe(false);
    expect(objectVisibleWithFlags(working!, wonFlags)).toBe(true);
    expect(objectVisibleWithFlags(shortcut!, new Set())).toBe(false);
    expect(objectVisibleWithFlags(shortcut!, wonFlags)).toBe(true);
  });

  it('is independently attemptable without M1 progress', async () => {
    const snapshot = m3TrialSnapshot(60);
    const controller = createController(seededMemory(snapshot));
    await startAt(controller, 'stilt-hamlet');
    expect(controller.store.getState().save?.quests[M1]).toBeUndefined();
    expect(controller.store.getState().save?.quests[M2]).toBeUndefined();
    await faceAndInteract(controller, 'minter');
    expect(controller.store.getState().dialogue?.variantId).toBe('pre-battle');
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    expect(controller.store.getState().battle?.state.opponent.trainerName).toBe(
      'Minter',
    );
    controller.dispose();
  });

  it('leaves the trial re-challengeable after a whiteout and grants the reward once on the retry win', async () => {
    const weakBase = m3TrialSnapshot(2);
    const weakStarter = weakBase.party.instances[0]!;
    const weakSnapshot = replaceSaveBody(weakBase, {
      party: { instances: [{ ...weakStarter, currentHp: 1 }] },
    });
    const weak = createController(seededMemory(weakSnapshot));
    await startAt(weak, 'stilt-hamlet');
    await faceAndInteract(weak, 'minter');
    await advanceDialogue(weak);
    await until(() => weak.store.getState().battle !== null);
    await fightToEnd(weak);
    await until(() => {
      const state = weak.store.getState();
      return (
        state.battle?.finished === true &&
        state.notice?.code === 'notice.whiteout' &&
        !state.busy
      );
    });
    let lost = weak.store.getState();
    expect(lost.battle!.state.outcome?.kind).toBe('defeat');
    expect(lost.battle!.state.outcome?.prizeMoney).toBe(0);
    expect(lost.save!.flags).not.toContain(WIN_FLAG);
    expect(lost.save!.quests[M3]).toEqual({
      status: 'active',
      beatId: 'settle-net-house',
    });
    expect(lost.save!.flags).not.toContain('side.net-house.hoist-works');
    expect(itemCount(lost.save!, 'expert-belt')).toBe(0);
    const quest = quests.quests[M3]!;
    if (quest.kind !== 'side') throw new Error('Expected a side quest.');
    expect(miniBossBattleState(lost.save!, quest)).toMatchObject({
      available: true,
      won: false,
    });
    weak.dispatch({ type: 'battle.end' });
    await until(() => weak.store.getState().battle === null);
    lost = weak.store.getState();
    weak.dispose();

    const retrySnapshot = replaceSaveBody(boostStarter(lost.save!, 60), {
      location: STILT_HAMLET,
      lastHealingPoint: STILT_HAMLET,
    });
    const retry = createController(seededMemory(retrySnapshot));
    await startAt(retry, 'stilt-hamlet');
    await faceAndInteract(retry, 'minter');
    expect(retry.store.getState().dialogue?.variantId).toBe('pre-battle');
    await advanceDialogue(retry);
    await until(() => retry.store.getState().battle !== null);
    expect(retry.store.getState().battle?.state.opponent.trainerKind).toBe(
      'regular',
    );
    expect(retry.store.getState().save?.flags).not.toContain(WIN_FLAG);
    await fightToEnd(retry);
    await until(() => retry.store.getState().battle?.finished === true);
    const won = retry.store.getState();
    expect(won.battle!.state.outcome?.kind).toBe('victory');
    expect(won.save!.flags).toContain(WIN_FLAG);
    expect(won.save!.quests[M3]).toEqual({
      status: 'complete',
      beatId: 'settle-net-house',
    });
    expect(itemCount(won.save!, 'expert-belt')).toBe(1);
    retry.dispose();
  });
});
