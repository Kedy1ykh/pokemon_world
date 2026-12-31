import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAppController,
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
  findTrainerRoster,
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
  experienceForLevel,
  isTileBlocked,
  maxHpAtLevel,
  objectTileBounds,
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
const WIN_FLAG = 'world.miniboss.dabney.won';
const MILLRACE: LocationState = {
  zoneId: 'hearthplain',
  subAreaId: 'millrace-run',
  anchorId: 'millrace-run-start',
};
const HOLLOWHEART: LocationState = {
  zoneId: 'glimmerwood',
  subAreaId: 'hollowheart',
  anchorId: 'hollowheart-start',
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
  throw new Error('The expected mini-boss state was not reached.');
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
  const base = buildSaveFixture(content);
  const handedOff = replaceSaveBody(base, {
    flags: [...base.flags, 'world.handoff-complete'],
  });
  return replaceSaveBody(boostStarter(handedOff, level), {
    location: MILLRACE,
    lastHealingPoint: MILLRACE,
  });
}

function trialSnapshot(level: number): SaveSnapshot {
  const base = baseSnapshot(level);
  return replaceSaveBody(base, {
    flags: [
      ...base.flags,
      'side.siding-signal.signal-box-freed',
      'world.siding.lever-reset',
      'world.siding.crank-freed',
    ],
    quests: {
      'side.siding-signal': {
        status: 'active',
        beatId: 'settle-siding',
      },
    },
  });
}

function larkBaseSnapshot(level: number): SaveSnapshot {
  const base = buildSaveFixture(content);
  const handedOff = replaceSaveBody(base, {
    flags: [...base.flags, 'world.handoff-complete'],
  });
  return replaceSaveBody(boostStarter(handedOff, level), {
    location: HOLLOWHEART,
    lastHealingPoint: HOLLOWHEART,
  });
}

function larkTrialSnapshot(level: number): SaveSnapshot {
  const base = larkBaseSnapshot(level);
  return replaceSaveBody(base, {
    flags: [
      ...base.flags,
      'world.high-walk.hatch-freed',
      'side.high-walk.hatch-freed',
    ],
    quests: {
      'side.high-walk': {
        status: 'active',
        beatId: 'settle-high-walk',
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

async function startInMillrace(controller: AppController): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === 'millrace-run' &&
      !state.busy
    );
  });
}

async function startInHollowheart(controller: AppController): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === 'hollowheart' &&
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
        throw new Error('Unexpected evolution scene in the mini-boss flow test.');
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
  // The final step into the tile in front of the target sets the facing, so a
  // non-blocking prop is never stepped on. Start from the tile two steps away
  // on the chosen side.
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
  const path = pathToAdjacent(
    map,
    state.world.player,
    bounds,
    spawnTiles,
  );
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
  throw new Error('The mini-boss battle did not finish.');
}

function magnetCount(snapshot: SaveSnapshot): number {
  return (
    snapshot.bag.items.find((stack) => stack.itemId === 'magnet')?.quantity ?? 0
  );
}

function scopeLensCount(snapshot: SaveSnapshot): number {
  return (
    snapshot.bag.items.find((stack) => stack.itemId === 'scope-lens')
      ?.quantity ?? 0
  );
}

describe('The Siding Signal mini-boss', () => {
  it('starts from the binding only at the trial beat and uses the Tinker T1 rematch roster', async () => {
    const controller = createController(seededMemory(trialSnapshot(60)));
    await startInMillrace(controller);
    await faceAndInteract(controller, 'dabney');
    let state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('dabney-siding-script');
    expect(state.dialogue?.variantId).toBe('pre-battle');
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);

    state = controller.store.getState();
    const battle = state.battle!;
    const roster = findTrainerRoster(trainers, 'tinker', 'T1', 'rematch');
    expect(roster).not.toBeNull();
    const expected = resolveOrdinaryTrainerRoster(
      roster!,
      10,
      game.progression,
    );
    expect(battle.kind).toBe('trainer');
    expect(battle.state.opponent.trainerName).toBe('Dabney');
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
        (member) => member.level === 10 && member.heldItemId === null,
      ),
    ).toBe(true);
    controller.dispose();
  });

  it('does not start a battle before the trial beat and fills the neutral post-win state', async () => {
    const base = baseSnapshot(60);
    const early = replaceSaveBody(base, {
      quests: {
        'side.siding-signal': { status: 'active', beatId: 'free-signal-box' },
      },
    });
    const controller = createController(seededMemory(early));
    await startInMillrace(controller);
    await faceAndInteract(controller, 'dabney');
    let state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('base');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    state = controller.store.getState();
    expect(state.battle).toBeNull();
    expect(state.save?.flags).not.toContain(WIN_FLAG);
    controller.dispose();
  });

  it('pays the standard trainer prize, grants the once-only trial rewards in the win snapshot, and never rematches', async () => {
    const memory = seededMemory(trialSnapshot(60));
    const controller = createController(memory);
    await startInMillrace(controller);
    const moneyBefore = controller.store.getState().save!.player.money;

    await faceAndInteract(controller, 'dabney');
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    await fightToEnd(controller);
    await until(() => controller.store.getState().battle?.finished === true);

    let state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    // 50 x the highest opponent level (10), standard 1x trainer prize.
    expect(state.battle!.state.outcome?.prizeMoney).toBe(500);
    expect(state.save!.player.money).toBe(moneyBefore + 500);
    expect(state.save!.flags).toContain(WIN_FLAG);
    expect(state.save!.quests['side.siding-signal']).toEqual({
      status: 'complete',
      beatId: 'settle-siding',
    });
    expect(state.save!.quests['side.orchard-second-harvest']).toBeUndefined();
    expect(state.save!.flags).toEqual(
      expect.arrayContaining([
        'side.siding-signal.signal-lamp-lit',
        'side.siding-signal.lineside-walk-open',
      ]),
    );
    expect(magnetCount(state.save!)).toBe(1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);

    // The victory flag, quest completion, world changes, and reward land in
    // the same stored battle-end snapshot.
    const storedAfterWin = newestStored(memory);
    expect(storedAfterWin.flags).toContain(WIN_FLAG);
    expect(storedAfterWin.quests['side.siding-signal']?.status).toBe('complete');
    expect(storedAfterWin.flags).toEqual(
      expect.arrayContaining([
        'side.siding-signal.signal-lamp-lit',
        'side.siding-signal.lineside-walk-open',
      ]),
    );
    expect(magnetCount(storedAfterWin)).toBe(1);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);

    await faceAndInteract(controller, 'dabney');
    state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-win');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    expect(magnetCount(controller.store.getState().save!)).toBe(1);
    expect(controller.store.getState().save!.player.money).toBe(
      moneyBefore + 500,
    );
    controller.dispose();

    // Reload from the stored save: the win persists and the trial stays closed.
    const reloaded = createController(seededMemory(newestStored(memory)));
    await startInMillrace(reloaded);
    expect(reloaded.store.getState().save?.flags).toContain(WIN_FLAG);
    expect(reloaded.store.getState().battle).toBeNull();
    await faceAndInteract(reloaded, 'dabney');
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-win');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    expect(magnetCount(reloaded.store.getState().save!)).toBe(1);
    reloaded.dispose();
  });

  it('leaves the trial re-challengeable after a whiteout and grants nothing on a loss', async () => {
    const weakBase = trialSnapshot(2);
    const weakStarter = weakBase.party.instances[0]!;
    const weakSnapshot = replaceSaveBody(weakBase, {
      party: { instances: [{ ...weakStarter, currentHp: 1 }] },
    });
    const weakController = createController(seededMemory(weakSnapshot));
    await startInMillrace(weakController);
    await faceAndInteract(weakController, 'dabney');
    await advanceDialogue(weakController);
    await until(() => weakController.store.getState().battle !== null);
    await fightToEnd(weakController);
    await until(() => {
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
    expect(lost.save!.flags).not.toContain(WIN_FLAG);
    expect(lost.save!.quests['side.siding-signal']).toEqual({
      status: 'active',
      beatId: 'settle-siding',
    });
    expect(lost.save!.flags).not.toContain(
      'side.siding-signal.signal-lamp-lit',
    );
    expect(magnetCount(lost.save!)).toBe(0);
    const quest = quests.quests['side.siding-signal']!;
    if (quest.kind !== 'side') throw new Error('Expected a side quest.');
    expect(miniBossBattleState(lost.save!, quest)).toMatchObject({
      available: true,
      won: false,
    });
    weakController.dispatch({ type: 'battle.end' });
    await until(() => weakController.store.getState().battle === null);
    lost = weakController.store.getState();
    weakController.dispose();

    // Retry from the post-defeat snapshot with a healed, stronger party.
    const retrySnapshot = replaceSaveBody(boostStarter(lost.save!, 60), {
      location: MILLRACE,
      lastHealingPoint: MILLRACE,
    });
    const retry = createController(seededMemory(retrySnapshot));
    await startInMillrace(retry);
    await faceAndInteract(retry, 'dabney');
    expect(retry.store.getState().dialogue?.variantId).toBe('pre-battle');
    await advanceDialogue(retry);
    await until(() => retry.store.getState().battle !== null);
    expect(
      retry.store.getState().battle?.state.opponent.trainerKind,
    ).toBe('regular');
    expect(retry.store.getState().save?.flags).not.toContain(WIN_FLAG);
    retry.dispose();
  });
});

describe('The High Walk mini-boss', () => {
  const LARK_WIN_FLAG = 'world.miniboss.lark.won';

  it('starts from the binding only at the trial beat and uses the Duelist T1 rematch roster at level 14', async () => {
    const controller = createController(seededMemory(larkTrialSnapshot(60)));
    await startInHollowheart(controller);
    await faceAndInteract(controller, 'lark');
    let state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('lark-high-walk-script');
    expect(state.dialogue?.variantId).toBe('pre-battle');
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);

    state = controller.store.getState();
    const battle = state.battle!;
    const roster = findTrainerRoster(trainers, 'duelist', 'T1', 'rematch');
    expect(roster).not.toBeNull();
    const expected = resolveOrdinaryTrainerRoster(
      roster!,
      14,
      game.progression,
    );
    expect(battle.kind).toBe('trainer');
    expect(battle.state.opponent.trainerName).toBe('Lark');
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

  it('does not start a battle before the trial beat and fills the neutral post-win state', async () => {
    const base = larkBaseSnapshot(60);
    const early = replaceSaveBody(base, {
      quests: {
        'side.high-walk': { status: 'active', beatId: 'free-hatch' },
      },
    });
    const controller = createController(seededMemory(early));
    await startInHollowheart(controller);
    await faceAndInteract(controller, 'lark');
    let state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('base');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    state = controller.store.getState();
    expect(state.battle).toBeNull();
    expect(state.save?.flags).not.toContain(LARK_WIN_FLAG);
    controller.dispose();
  });

  it('pays the standard trainer prize, grants the once-only Scope Lens and high-walk change in the win snapshot, and never rematches', async () => {
    const memory = seededMemory(larkTrialSnapshot(60));
    const controller = createController(memory);
    await startInHollowheart(controller);
    const moneyBefore = controller.store.getState().save!.player.money;

    await faceAndInteract(controller, 'lark');
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    await fightToEnd(controller);
    await until(() => controller.store.getState().battle?.finished === true);

    let state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    // 50 x the highest opponent level (14), standard 1x trainer prize.
    expect(state.battle!.state.outcome?.prizeMoney).toBe(700);
    expect(state.save!.player.money).toBe(moneyBefore + 700);
    expect(state.save!.flags).toContain(LARK_WIN_FLAG);
    expect(state.save!.quests['side.high-walk']).toEqual({
      status: 'complete',
      beatId: 'settle-high-walk',
    });
    expect(state.save!.quests['side.moss-clock']).toBeUndefined();
    expect(
      state.save!.quests['side.lantern-in-the-flower-glade'],
    ).toBeUndefined();
    expect(state.save!.flags).toEqual(
      expect.arrayContaining([
        'side.high-walk.hatch-freed',
        'side.high-walk.opened',
      ]),
    );
    expect(scopeLensCount(state.save!)).toBe(1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);

    const storedAfterWin = newestStored(memory);
    expect(storedAfterWin.flags).toContain(LARK_WIN_FLAG);
    expect(storedAfterWin.quests['side.high-walk']?.status).toBe('complete');
    expect(storedAfterWin.flags).toContain('side.high-walk.opened');
    expect(scopeLensCount(storedAfterWin)).toBe(1);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);

    await faceAndInteract(controller, 'lark');
    state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-win');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    expect(scopeLensCount(controller.store.getState().save!)).toBe(1);
    expect(controller.store.getState().save!.player.money).toBe(
      moneyBefore + 700,
    );
    controller.dispose();

    const reloaded = createController(seededMemory(newestStored(memory)));
    await startInHollowheart(reloaded);
    expect(reloaded.store.getState().save?.flags).toContain(LARK_WIN_FLAG);
    expect(reloaded.store.getState().battle).toBeNull();
    await faceAndInteract(reloaded, 'lark');
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-win');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    expect(scopeLensCount(reloaded.store.getState().save!)).toBe(1);
    reloaded.dispose();
  });

  it('leaves the trial re-challengeable after a whiteout and grants nothing on a loss', async () => {
    const weakBase = larkTrialSnapshot(2);
    const weakStarter = weakBase.party.instances[0]!;
    const weakSnapshot = replaceSaveBody(weakBase, {
      party: { instances: [{ ...weakStarter, currentHp: 1 }] },
    });
    const weakController = createController(seededMemory(weakSnapshot));
    await startInHollowheart(weakController);
    await faceAndInteract(weakController, 'lark');
    await advanceDialogue(weakController);
    await until(() => weakController.store.getState().battle !== null);
    await fightToEnd(weakController);
    await until(() => {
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
    expect(lost.save!.flags).not.toContain(LARK_WIN_FLAG);
    expect(lost.save!.quests['side.high-walk']).toEqual({
      status: 'active',
      beatId: 'settle-high-walk',
    });
    expect(lost.save!.flags).not.toContain('side.high-walk.opened');
    expect(scopeLensCount(lost.save!)).toBe(0);
    const quest = quests.quests['side.high-walk']!;
    if (quest.kind !== 'side') throw new Error('Expected a side quest.');
    expect(miniBossBattleState(lost.save!, quest)).toMatchObject({
      available: true,
      won: false,
    });
    weakController.dispatch({ type: 'battle.end' });
    await until(() => weakController.store.getState().battle === null);
    lost = weakController.store.getState();
    weakController.dispose();

    const retrySnapshot = replaceSaveBody(boostStarter(lost.save!, 60), {
      location: HOLLOWHEART,
      lastHealingPoint: HOLLOWHEART,
    });
    const retry = createController(seededMemory(retrySnapshot));
    await startInHollowheart(retry);
    await faceAndInteract(retry, 'lark');
    expect(retry.store.getState().dialogue?.variantId).toBe('pre-battle');
    await advanceDialogue(retry);
    await until(() => retry.store.getState().battle !== null);
    expect(retry.store.getState().battle?.state.opponent.trainerKind).toBe(
      'regular',
    );
    expect(retry.store.getState().save?.flags).not.toContain(LARK_WIN_FLAG);
    retry.dispose();
  });
});
