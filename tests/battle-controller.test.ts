import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_IMPLEMENTATIONS,
  experienceForLevel,
  replaceSaveBody,
  validateSaveSnapshot,
  type ActiveSpawn,
  type GameContent,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  createAppController,
  selectPauseAvailability,
  type AppController,
  type AudioService,
} from '@pokeworld/application';
import {
  buildGameBattleContent,
  gameInstance,
  testGameContent,
} from './support/game-content';
import { testStarterCatalog, zeroRandom } from './support/save-facts';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import { testLabMap, testTownMap, testWorld } from './support/world-fixtures';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const FIXED_TIME = { now: () => new Date(FIXED_NOW) };

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 2000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected battle state was not reached.');
}

class RecordingAudio implements AudioService {
  unlocked = true;
  readonly music: string[] = [];
  readonly stingers: string[] = [];
  readonly sfx: string[] = [];
  readonly cries: string[] = [];
  isSuspended(): boolean {
    return false;
  }
  getMix() {
    return { music: 0.7, sfx: 0.8, cries: 0.7, muted: false };
  }
  setMix(): void {}
  async unlock(): Promise<void> {}
  async suspend(): Promise<void> {}
  async resume(): Promise<void> {}
  async playMusic(assetId: string): Promise<void> {
    this.music.push(assetId);
  }
  async stopMusic(): Promise<void> {}
  currentMusicId(): string | null {
    return this.music[this.music.length - 1] ?? null;
  }
  async playStinger(assetId: string): Promise<void> {
    this.stingers.push(assetId);
  }
  async playSfx(assetId: string): Promise<void> {
    this.sfx.push(assetId);
  }
  async playCry(formKey: string): Promise<void> {
    this.cries.push(formKey);
  }
  async playAmbience(): Promise<void> {}
  async stopAmbience(): Promise<void> {}
  async preloadSfx(): Promise<void> {}
  dispose(): void {}
}

interface BattleHarness {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
  readonly content: GameContent;
  readonly audio: RecordingAudio;
  readonly combatant: { speciesId: string; formKey: string; level: number };
}

async function createBattleHarness(
  options: {
    readonly wildLevel?: number;
    readonly wildSpeciesId?: string;
    readonly wildHabitatId?: string;
    readonly bag?: SaveSnapshot['bag'];
    readonly playerLevel?: number;
    readonly includeStarter?: boolean;
    readonly lastHealingPoint?: SaveSnapshot['lastHealingPoint'];
    readonly fighterMoves?: readonly { readonly moveId: string }[];
    readonly fighterExperience?: number;
    readonly fighterHp?: number;
    readonly useProductionHandlers?: boolean;
  } = {},
): Promise<BattleHarness> {
  const content = testGameContent();
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.save),
  });
  const wildSpeciesId = options.wildSpeciesId ?? 'species-g';
  const wildLevel = options.wildLevel ?? 1;
  const baseMap = testTownMap();
  const map = {
    ...baseMap,
    spawns: [
      ...baseMap.spawns,
      {
        id: 'wild-node-1',
        role: 'wild' as const,
        anchorId: 'wild-node-1',
        referenceId: 'wild-appearance-1',
        tileX: 2,
        tileY: 3,
        facing: 'down' as const,
      },
    ],
  };
  const world = testWorld({
    maps: [map, testLabMap()],
    appearances: [
      {
        id: 'wild-appearance-1',
        entryId: 'wild-entry-1',
        zoneId: 'hearthplain',
        habitatId: options.wildHabitatId ?? 'town_city_port_market',
        rarity: 'common',
        level: wildLevel,
        tierWeight: 50,
        spawnWeight: 1,
        activeSpawnRange: { min: 1, max: 1 },
        placement: 'primary',
        respawnRule: 'sub-area-leave-or-rest',
      },
    ],
    entries: [
      {
        id: 'wild-entry-1',
        kind: 'species',
        speciesId: wildSpeciesId,
        formKey: wildSpeciesId,
      },
    ],
  });
  const battleContent = buildGameBattleContent(
    options.useProductionHandlers === true
      ? { handlers: [...BATTLE_HANDLER_IMPLEMENTATIONS] }
      : undefined,
    content,
  );
  const audio = new RecordingAudio();
  let counter = 0;
  const controller = createAppController({
    save: memory.service,
    catalog: testStarterCatalog(),
    facts: content.save,
    clock: FIXED_TIME,
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world: world.catalog,
    game: content,
    battleContent: async () => battleContent,
    audio,
  });
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
  controller.dispatch({ type: 'newGame.submitName', name: 'Ash' });
  await until(
    () =>
      controller.store.getState().phase === 'starter-pending' &&
      controller.store.getState().slots[0]?.state === 'available',
  );
  const candidate = controller.store.getState().save?.starterRoll.candidates[0];
  if (candidate === undefined) throw new Error('No starter candidate.');
  controller.dispatch({
    type: 'starter.confirm',
    speciesId: candidate.speciesId,
    nickname: 'Mochi',
  });
  await until(
    () =>
      controller.store.getState().phase === 'handoff' &&
      controller.store.getState().saveStatus === 'saved',
  );
  controller.dispatch({ type: 'intro.begin' });
  controller.dispatch({ type: 'world.enter' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world !== null &&
      state.saveStatus === 'saved' &&
      !state.busy
    );
  });
  const snapshot = controller.currentSnapshot();
  if (snapshot === null) throw new Error('No active journey.');
  const fighter = gameInstance(content, {
    id: 'fighter-1',
    speciesId: 'species-a',
    level: options.playerLevel ?? 50,
    moves: options.fighterMoves ?? [{ moveId: 'move-a' }, { moveId: 'move-b' }],
    ...(options.fighterHp === undefined
      ? {}
      : { currentHp: options.fighterHp }),
    ...(options.fighterExperience === undefined
      ? {}
      : { experience: options.fighterExperience }),
  });
  controller.applySnapshot(
    replaceSaveBody(snapshot, {
      party: {
        instances:
          options.includeStarter === false
            ? [fighter]
            : [...snapshot.party.instances, fighter],
      },
      bag: options.bag ?? {
        items: [{ itemId: 'master-ball', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
      ...(options.lastHealingPoint === undefined
        ? {}
        : { lastHealingPoint: options.lastHealingPoint }),
    }),
  );
  return {
    controller,
    memory,
    content,
    audio,
    combatant: { speciesId: 'species-a', formKey: 'species-a', level: 50 },
  };
}

function visibleWildSpawn(controller: AppController): ActiveSpawn | undefined {
  return controller
    .store.getState()
    .world?.spawns.spawns.find((spawn) => spawn.spawnId === 'wild-node-1');
}

async function startBattle(controller: AppController): Promise<void> {
  controller.dispatch({ type: 'world.step', direction: 'down' });
  await until(() => controller.store.getState().battle !== null);
}

async function winBattle(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 60; guard += 1) {
    await until(() => !controller.store.getState().busy);
    const battle = controller.store.getState().battle;
    if (battle === null || battle.finished) return;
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
    if (battle.state.phase !== 'active') return;
    const active = battle.state.player.party[battle.state.player.activeIndex];
    if (active === undefined) return;
    const move =
      active.moves.find((entry) => entry.pp > 0)?.moveId ?? active.moves[0]?.moveId;
    if (move === undefined) return;
    controller.dispatch({ type: 'battle.useMove', moveId: move });
    await until(() => !controller.store.getState().busy);
  }
}

describe('wild encounter orchestration', () => {
  it('selects the #29 battle backdrop from the spawn habitat', async () => {
    const h = await createBattleHarness({ wildHabitatId: 'forest' });
    await startBattle(h.controller);
    expect(h.controller.store.getState().battle!.backdrop).toBe('forest');
    expect(h.controller.store.getState().world!.spawns.spawns[0]!.habitatId).toBe(
      'forest',
    );
    h.controller.dispose();
  });

  it('starts the battle with the device Shift/Set battle style', async () => {
    const h = await createBattleHarness();
    expect(
      h.controller.store.getState().deviceSettings.battle.style,
    ).toBe('shift');
    h.controller.dispatch({
      type: 'settings.setBattle',
      patch: { style: 'set' },
    });
    await startBattle(h.controller);
    expect(h.controller.store.getState().battle!.state.style).toBe('set');
    h.controller.dispose();
  });

  it('starts from a visible spawn, blocks pause, wins, removes the spawn, and restores the same overworld position', async () => {
    const h = await createBattleHarness();
    const before = h.controller.store.getState();
    expect(visibleWildSpawn(h.controller)).toBeDefined();
    const mapId = before.world!.mapId;
    const player = before.world!.player;
    await startBattle(h.controller);
    let state = h.controller.store.getState();
    expect(state.battle).not.toBeNull();
    expect(state.battle!.kind).toBe('wild');
    expect(state.battle!.spawnId).toBe('wild-node-1');
    expect(state.blockers).toContain('battle');
    expect(selectPauseAvailability(state)).toMatchObject({
      available: false,
      reason: 'battle',
    });
    // The overworld state is preserved and paused, not replaced.
    expect(state.world!.mapId).toBe(mapId);
    expect(state.world!.player).toEqual({ ...player, facing: 'down' });
    expect(state.battle!.beats.map((beat) => beat.kind)).toContain(
      'wild-appeared',
    );
    expect(h.audio.music).toContain('music:battle-wild');
    h.controller.dispatch({ type: 'menu.open' });
    expect(h.controller.store.getState().screen).toBe('overworld');
    h.controller.dispatch({ type: 'menu.openScreen', screen: 'settings' });
    expect(h.controller.store.getState().screen).toBe('overworld');
    expect(h.controller.store.getState().error?.code).toBe(
      'error.menu-unavailable',
    );
    await winBattle(h.controller);
    await until(() => h.controller.store.getState().battle?.finished === true);
    state = h.controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    expect(visibleWildSpawn(h.controller)).toBeUndefined();
    expect(state.world!.mapId).toBe(mapId);
    expect(state.world!.player).toEqual({ ...player, facing: 'down' });
    expect(h.audio.stingers).toContain('stinger:victory');
    h.controller.dispatch({ type: 'battle.end' });
    await until(() => h.controller.store.getState().battle === null);
    // The settled battle queues the evolution check; cancelling it leaves the
    // overworld free to walk again.
    while (h.controller.store.getState().evolution !== null) {
      h.controller.dispatch({ type: 'evolution.cancel' });
    }
    state = h.controller.store.getState();
    expect(state.blockers).not.toContain('battle');
    expect(state.blockers).not.toContain('scripted');
    expect(state.world!.mapId).toBe(mapId);
    expect(state.world!.player).toEqual({ ...player, facing: 'down' });
    expect(selectPauseAvailability(state).available).toBe(true);
    expect(h.audio.music).toContain('music:town');
    h.controller.dispose();
  });

  it('captures with a ball, commits the caught Pokémon at battle end, and survives reload', async () => {
    const h = await createBattleHarness();
    await startBattle(h.controller);
    h.controller.dispatch({ type: 'battle.throwBall', ballId: 'master-ball' });
    await until(() => {
      const state = h.controller.store.getState();
      return state.battle?.finished === true && !state.busy;
    });
    let state = h.controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('captured');
    expect(state.save!.bag.items).toEqual([]);
    const caught = state.save!.party.instances.find(
      (instance) => instance.speciesId === 'species-g',
    );
    expect(caught).toBeDefined();
    expect(caught!.moves.length).toBeGreaterThan(0);
    expect(h.audio.stingers).toContain('stinger:victory');
    expect(visibleWildSpawn(h.controller)).toBeUndefined();
    h.controller.dispatch({ type: 'battle.end' });
    await until(() => h.controller.store.getState().battle === null);
    const stored = h.memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored).toBeDefined();
    expect(stored!.bag.items).toEqual([]);
    expect(
      stored!.party.instances.some(
        (instance) => instance.speciesId === 'species-g',
      ),
    ).toBe(true);
    expect(validateSaveSnapshot(stored!, h.content.save)).toEqual([]);
    h.controller.dispose();

    const reloaded = createAppController({
      save: h.memory.service,
      catalog: testStarterCatalog(),
      facts: h.content.save,
      clock: FIXED_TIME,
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-reload` },
      world: undefined,
      game: h.content,
    });
    await reloaded.ready;
    reloaded.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => {
      const current = reloaded.store.getState();
      return current.save !== null && current.busy === false;
    });
    const reloadedState = reloaded.store.getState();
    const caughtAfterReload = reloadedState.save!.party.instances.find(
      (instance) => instance.speciesId === 'species-g',
    );
    expect(caughtAfterReload).toBeDefined();
    expect(caughtAfterReload!.moves.length).toBeGreaterThan(0);
    expect(caughtAfterReload!.currentHp).toBeGreaterThan(0);
    reloaded.dispose();
  });

  it('heals with a Potion through the battle Bag and consumes it from the save', async () => {
    const h = await createBattleHarness({
      includeStarter: false,
      fighterHp: 10,
      useProductionHandlers: true,
      bag: {
        items: [{ itemId: 'potion', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    await startBattle(h.controller);
    const before = h.controller.store.getState().battle!.state.player.party[0]!.hp;
    expect(before).toBe(10);
    h.controller.dispatch({
      type: 'battle.useItem',
      itemId: 'potion',
      targetPartyIndex: 0,
    });
    await until(() => {
      const state = h.controller.store.getState();
      return state.battle?.state.turn === 1 && !state.busy;
    });
    const state = h.controller.store.getState();
    expect(state.battle!.state.player.party[0]!.hp).toBeGreaterThan(before);
    expect(
      state.save!.bag.items.some((stack) => stack.itemId === 'potion'),
    ).toBe(false);
    h.controller.dispose();
  });

  it('leaves the Potion and turn untouched when used at full HP in battle', async () => {
    const h = await createBattleHarness({
      includeStarter: false,
      useProductionHandlers: true,
      bag: {
        items: [{ itemId: 'potion', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    await startBattle(h.controller);
    h.controller.dispatch({
      type: 'battle.useItem',
      itemId: 'potion',
      targetPartyIndex: 0,
    });
    await until(() => {
      const state = h.controller.store.getState();
      return (
        state.battle?.beats.some(
          (beat) => beat.message === "It won't have any effect.",
        ) ?? false
      );
    });
    const state = h.controller.store.getState();
    expect(state.battle!.state.turn).toBe(0);
    expect(state.save!.bag.items).toEqual([{ itemId: 'potion', quantity: 1 }]);
    h.controller.dispose();
  });

  it('flees, keeps the visible spawn, and returns to the same overworld state', async () => {
    const h = await createBattleHarness();
    const before = h.controller.store.getState();
    const mapId = before.world!.mapId;
    const player = before.world!.player;
    await startBattle(h.controller);
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await until(() => !h.controller.store.getState().busy);
      const battle = h.controller.store.getState().battle;
      if (battle === null || battle.finished) break;
      if (battle.state.phase !== 'active') break;
      h.controller.dispatch({ type: 'battle.run' });
      await until(() => !h.controller.store.getState().busy);
    }
    await until(() => {
      const state = h.controller.store.getState();
      return state.battle?.finished === true && !state.busy;
    });
    const state = h.controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('fled');
    expect(visibleWildSpawn(h.controller)).toBeDefined();
    expect(state.world!.mapId).toBe(mapId);
    expect(state.world!.player).toEqual({ ...player, facing: 'down' });
    h.controller.dispatch({ type: 'battle.end' });
    await until(() => h.controller.store.getState().battle === null);
    expect(visibleWildSpawn(h.controller)).toBeDefined();
    h.controller.dispose();
  });

  it('handles defeat by committing the battle end and returning to the last healing point', async () => {
    const h = await createBattleHarness({
      wildLevel: 60,
      wildSpeciesId: 'species-b',
      playerLevel: 1,
      includeStarter: false,
      lastHealingPoint: {
        zoneId: 'hearthplain',
        subAreaId: 'starter-town',
        anchorId: 'town-start',
      },
    });
    await startBattle(h.controller);
    const started = h.controller.store.getState();
    expect(started.battle!.spawnId).toBe('wild-node-1');
    await winBattle(h.controller);
    await until(() => h.controller.store.getState().battle?.finished === true);
    const state = h.controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('defeat');
    expect(state.battle!.state.outcome?.winner).toBe('opponent');
    // The battle-end commit already wrote the fainted party; the whiteout
    // restore then returns to the last healing point with a full party.
    await until(() => {
      const current = h.controller.store.getState();
      return (
        current.notice?.code === 'notice.whiteout' &&
        current.world !== null &&
        !current.busy
      );
    });
    const healed = h.controller.store.getState();
    expect(healed.save!.location).toEqual({
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
    });
    expect(healed.world!.mapId).toBe('test-town');
    expect(healed.save!.party.instances[0]!.currentHp).toBeGreaterThan(0);
    expect(healed.save!.party.instances[0]!.status).toBe('none');
    // Defeat does not remove the visible spawn; the new map visit reseeds it.
    expect(visibleWildSpawn(h.controller)).toBeDefined();
    h.controller.dispatch({ type: 'battle.end' });
    await until(() => h.controller.store.getState().battle === null);
    expect(h.controller.store.getState().blockers).not.toContain('battle');
    h.controller.dispose();
  });

  it('holds the battle-end save until a full-set move-learning decision is made', async () => {
    const h = await createBattleHarness({
      playerLevel: 5,
      includeStarter: false,
      fighterMoves: [
        { moveId: 'move-a' },
        { moveId: 'move-b' },
        { moveId: 'move-c' },
        { moveId: 'move-g' },
      ],
      fighterExperience: experienceForLevel('medium-fast', 6) - 1,
    });
    const before = h.controller
      .store.getState()
      .save!.party.instances.find((instance) => instance.id === 'fighter-1');
    expect(before!.level).toBe(5);
    expect(before!.moves).toHaveLength(4);
    const storedBefore = h.memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(storedBefore).toBeDefined();
    await startBattle(h.controller);
    await winBattle(h.controller);
    await until(() => {
      const state = h.controller.store.getState();
      return (
        state.battle?.reward?.pendingMoveLearn !== null &&
        state.battle?.reward?.pendingMoveLearn !== undefined
      );
    });
    let state = h.controller.store.getState();
    expect(state.battle!.finished).toBe(false);
    expect(state.battle!.reward!.pendingMoveLearn).toMatchObject({
      instanceId: 'fighter-1',
      level: 6,
      moveId: 'move-d',
    });
    expect(state.pendingEvolution).toBeNull();
    // No battle-end write has happened while the prompt is unresolved.
    expect(h.memory.stored.get('slot-1')?.[0]?.snapshot.party.instances).toEqual(
      storedBefore!.party.instances,
    );
    h.controller.dispatch({
      type: 'battle.resolveMoveLearn',
      action: 'learn',
      moveId: 'move-a',
    });
    await until(() => h.controller.store.getState().battle?.finished === true);
    state = h.controller.store.getState();
    const after = state.save!.party.instances.find(
      (instance) => instance.id === 'fighter-1',
    );
    expect(after!.level).toBe(6);
    expect(after!.moves.map((move) => move.moveId)).toEqual([
      'move-d',
      'move-b',
      'move-c',
      'move-g',
    ]);
    expect(state.pendingEvolution?.afterWhiteout).toBe(false);
    expect(
      state.pendingEvolution?.offers.some((offer) =>
        offer.options.some((option) => option.targetFormKey === 'species-b'),
      ),
    ).toBe(true);
    const storedAfter = h.memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(
      storedAfter!.party.instances.find(
        (instance) => instance.id === 'fighter-1',
      )!.level,
    ).toBe(6);
    h.controller.dispose();
  });
});
