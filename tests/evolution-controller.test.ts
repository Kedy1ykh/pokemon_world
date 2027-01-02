import { describe, expect, it } from 'vitest';
import {
  experienceForLevel,
  replaceSaveBody,
  validateSaveSnapshot,
  type BagState,
  type EvolutionOutcome,
  type GameContent,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  createAppController,
  type AppController,
  type AudioService,
} from '@pokeworld/application';
import {
  GAME_EVOLUTION_OUTCOMES,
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

const FIXED_TIME = { now: () => new Date('2026-01-02T03:04:05.000Z') };

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 2000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected evolution state was not reached.');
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

interface EvolutionHarness {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
  readonly content: GameContent;
  readonly audio: RecordingAudio;
  stored(): SaveSnapshot;
  storedCount(): number;
}

async function createHarness(
  options: {
    readonly fighterLevel?: number;
    readonly fighterExperience?: number;
    readonly wildLevel?: number;
    readonly wildSpeciesId?: string;
    readonly lastHealingPoint?: SaveSnapshot['lastHealingPoint'];
    readonly evolutionOutcomes?: readonly EvolutionOutcome[];
    readonly bag?: BagState;
  } = {},
): Promise<EvolutionHarness> {
  const content = testGameContent(
    options.evolutionOutcomes === undefined
      ? {}
      : { evolutionOutcomes: options.evolutionOutcomes },
  );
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
        habitatId: 'town_city_port_market',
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
  const battleContent = buildGameBattleContent(undefined, content);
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
    level: options.fighterLevel ?? 5,
    moves: [{ moveId: 'move-a' }, { moveId: 'move-b' }],
    ...(options.fighterExperience === undefined
      ? {}
      : { experience: options.fighterExperience }),
  });
  controller.applySnapshot(
    replaceSaveBody(snapshot, {
      party: { instances: [fighter] },
      ...(options.bag === undefined ? {} : { bag: options.bag }),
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
    stored: () => memory.stored.get('slot-1')![0]!.snapshot,
    storedCount: () => memory.stored.get('slot-1')!.length,
  };
}

async function startBattle(controller: AppController): Promise<void> {
  controller.dispatch({ type: 'world.step', direction: 'down' });
  await until(() => controller.store.getState().battle !== null);
}

async function winBattle(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 80; guard += 1) {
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
      active.moves.find((entry) => entry.pp > 0)?.moveId ??
      active.moves[0]?.moveId;
    if (move === undefined) return;
    controller.dispatch({ type: 'battle.useMove', moveId: move });
    await until(() => !controller.store.getState().busy);
  }
}

function fighterOf(snapshot: SaveSnapshot) {
  return snapshot.party.instances.find(
    (instance) => instance.id === 'fighter-1',
  );
}

describe('post-battle evolution orchestration', () => {
  it('shows result lines, starts the queue after them, and commits at the reveal with its own autosave', async () => {
    const h = await createHarness({
      fighterLevel: 5,
      fighterExperience: experienceForLevel('medium-fast', 6) - 1,
    });
    await startBattle(h.controller);
    await winBattle(h.controller);
    await until(() => h.controller.store.getState().battle?.finished === true);
    let state = h.controller.store.getState();
    // No evolution happens mid-battle; the offers are only queued.
    expect(state.evolution).toBeNull();
    expect(state.pendingEvolution?.offers).toHaveLength(1);
    expect(state.pendingEvolution?.offers[0]?.instanceId).toBe('fighter-1');
    expect(fighterOf(state.save!)?.level).toBe(6);
    const battleEndStored = h.stored();
    const battleEndEntryId = h.memory.stored.get('slot-1')![0]!.id;
    const battleEndCount = h.storedCount();
    expect(fighterOf(battleEndStored)?.speciesId).toBe('species-a');
    expect(fighterOf(battleEndStored)?.level).toBe(6);

    h.controller.dispatch({ type: 'battle.end' });
    await until(() => h.controller.store.getState().battle === null);
    state = h.controller.store.getState();
    expect(state.progressBox).not.toBeNull();
    expect(state.evolution).toBeNull();
    expect(h.storedCount()).toBe(battleEndCount);
    expect(
      state.progressBox?.lines.some((line) =>
        line.includes('grew to Lv. 6!'),
      ),
    ).toBe(true);
    // Each line is read in the GBA box, under the Progress Message Log label.
    while (h.controller.store.getState().progressBox !== null) {
      h.controller.dispatch({ type: 'progress.advance' });
    }
    state = h.controller.store.getState();
    expect(state.progressBox).toBeNull();
    expect(state.evolution?.offers[0]?.instanceId).toBe('fighter-1');
    expect(state.pendingEvolution).toBeNull();
    expect(state.messageLog.entries.some((entry) => entry.kind === 'progress')).toBe(
      true,
    );
    expect(h.storedCount()).toBe(battleEndCount);

    h.controller.dispatch({ type: 'evolution.confirm' });
    state = h.controller.store.getState();
    expect(state.evolution?.scene?.beat).toBe(1);
    expect(h.audio.sfx).toContain('sfx:evolution');
    h.controller.dispatch({ type: 'evolution.advance' });
    expect(h.controller.store.getState().evolution?.scene?.beat).toBe(2);
    h.controller.dispatch({ type: 'evolution.advance' });
    // The reveal beat applies the shared acquisition before its write settles.
    expect(fighterOf(h.controller.currentSnapshot()!)?.speciesId).toBe(
      'species-b',
    );
    expect(fighterOf(h.controller.currentSnapshot()!)?.id).toBe('fighter-1');
    await until(
      () =>
        h.controller.store.getState().evolution?.scene?.committed === true &&
        fighterOf(h.stored())?.speciesId === 'species-b',
    );
    state = h.controller.store.getState();
    expect(state.evolution?.scene?.beat).toBe(3);
    expect(state.evolution?.scene?.uniqueSlotFilled).toBe(false);
    expect(h.audio.cries).toContain('species-b');
    expect(h.memory.stored.get('slot-1')![0]!.id).not.toBe(battleEndEntryId);
    expect(h.memory.stored.get('slot-1')![1]!.snapshot).toEqual(battleEndStored);
    expect(fighterOf(h.stored())?.level).toBe(6);
    expect(
      Object.keys(h.stored()).some((key) =>
        /pendingEvolution|evolution/i.test(key),
      ),
    ).toBe(false);
    h.controller.dispatch({ type: 'evolution.advance' });
    state = h.controller.store.getState();
    expect(state.evolution).toBeNull();
    expect(state.blockers).toEqual([]);
    expect(state.pendingEvolution).toBeNull();

    const reloaded = createAppController({
      save: h.memory.service,
      catalog: testStarterCatalog(),
      facts: h.content.save,
      clock: FIXED_TIME,
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-reload` },
      game: h.content,
    });
    await reloaded.ready;
    reloaded.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => {
      const current = reloaded.store.getState();
      return current.save !== null && current.busy === false;
    });
    expect(fighterOf(reloaded.store.getState().save!)?.speciesId).toBe(
      'species-b',
    );
    expect(fighterOf(reloaded.store.getState().save!)?.id).toBe('fighter-1');
    reloaded.dispose();
    h.controller.dispose();
  });

  it('reports an add-on companion on the committed scene and in the stored save', async () => {
    const addOn: EvolutionOutcome = {
      id: 'evo-species-a-species-g',
      sourceFormKey: 'species-a',
      targetFormKey: 'species-g',
      method: 'special',
      conditions: [
        { kind: 'level', level: 6 },
        { kind: 'party', requirement: { kind: 'free-slot' } },
      ],
      itemUse: { itemId: 'poke-ball', consumed: true },
      cancellable: true,
      designText: 'an add-on joins when the main evolution happens',
    };
    const h = await createHarness({
      fighterLevel: 5,
      fighterExperience: experienceForLevel('medium-fast', 6) - 1,
      evolutionOutcomes: [...GAME_EVOLUTION_OUTCOMES, addOn],
      bag: {
        items: [{ itemId: 'poke-ball', quantity: 2 }],
        keyItems: [],
        tms: [],
      },
    });
    await startBattle(h.controller);
    await winBattle(h.controller);
    await until(() => h.controller.store.getState().battle?.finished === true);
    let state = h.controller.store.getState();
    expect(state.pendingEvolution?.offers).toHaveLength(1);
    expect(
      state.pendingEvolution?.offers[0]?.options.map(
        (option) => option.targetFormKey,
      ),
    ).toEqual(['species-b']);
    h.controller.dispatch({ type: 'battle.end' });
    await until(() => h.controller.store.getState().battle === null);
    while (h.controller.store.getState().progressBox !== null) {
      h.controller.dispatch({ type: 'progress.advance' });
    }
    state = h.controller.store.getState();
    expect(state.evolution?.offers[0]?.instanceId).toBe('fighter-1');
    h.controller.dispatch({ type: 'evolution.confirm' });
    h.controller.dispatch({ type: 'evolution.advance' });
    h.controller.dispatch({ type: 'evolution.advance' });
    await until(
      () => h.controller.store.getState().evolution?.scene?.committed === true,
    );
    state = h.controller.store.getState();
    expect(state.evolution?.scene?.companions).toEqual([
      {
        instanceId: 'fighter-1-species-g',
        speciesId: 'species-g',
        formKey: 'species-g',
        placed: 'party',
      },
    ]);
    expect(
      state.save?.party.instances.map((instance) => instance.formKey),
    ).toEqual(['species-b', 'species-g']);
    expect(state.save?.bag.items).toEqual([
      { itemId: 'poke-ball', quantity: 1 },
    ]);
    expect(h.stored().party.instances.map((instance) => instance.formKey)).toEqual(
      ['species-b', 'species-g'],
    );
    expect(h.stored().bag.items).toEqual([
      { itemId: 'poke-ball', quantity: 1 },
    ]);
    h.controller.dispatch({ type: 'evolution.advance' });
    await until(() => h.controller.store.getState().evolution === null);
    h.controller.dispose();
  });

  it('cancelling leaves the snapshot and the stored save untouched', async () => {
    const h = await createHarness({ fighterLevel: 6 });
    await startBattle(h.controller);
    await winBattle(h.controller);
    await until(() => h.controller.store.getState().battle?.finished === true);
    h.controller.dispatch({ type: 'battle.end' });
    await until(() => h.controller.store.getState().battle === null);
    await until(() => h.controller.store.getState().evolution !== null);
    const beforeSave = h.controller.currentSnapshot();
    const beforeStored = h.stored();
    const beforeCount = h.storedCount();
    h.controller.dispatch({ type: 'evolution.cancel' });
    await until(() => h.controller.store.getState().evolution === null);
    expect(h.controller.currentSnapshot()).toBe(beforeSave);
    expect(h.stored()).toBe(beforeStored);
    expect(h.storedCount()).toBe(beforeCount);
    expect(fighterOf(h.controller.currentSnapshot()!)?.speciesId).toBe(
      'species-a',
    );
    h.controller.dispose();
  });

  it('defers the evolution check until the whiteout restore has finished', async () => {
    const h = await createHarness({
      fighterLevel: 6,
      wildLevel: 60,
      wildSpeciesId: 'species-b',
      lastHealingPoint: {
        zoneId: 'hearthplain',
        subAreaId: 'starter-town',
        anchorId: 'town-start',
      },
    });
    await startBattle(h.controller);
    await winBattle(h.controller);
    await until(() => {
      const state = h.controller.store.getState();
      return (
        state.battle?.finished === true &&
        state.notice?.code === 'notice.whiteout' &&
        state.world !== null &&
        !state.busy
      );
    });
    let state = h.controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('defeat');
    expect(state.evolution).toBeNull();
    expect(state.pendingEvolution?.offers[0]?.instanceId).toBe('fighter-1');
    expect(state.pendingEvolution?.afterWhiteout).toBe(false);
    // The party was restored for free before the deferred check.
    expect(fighterOf(state.save!)?.currentHp).toBeGreaterThan(0);
    h.controller.dispatch({ type: 'battle.end' });
    await until(() => h.controller.store.getState().battle === null);
    await until(() => h.controller.store.getState().evolution !== null);
    state = h.controller.store.getState();
    expect(state.evolution?.offers[0]?.instanceId).toBe('fighter-1');
    expect(state.pendingEvolution).toBeNull();
    const storedBeforeCancel = h.stored();
    const countBeforeCancel = h.storedCount();
    h.controller.dispatch({ type: 'evolution.cancel' });
    await until(() => h.controller.store.getState().evolution === null);
    expect(h.stored()).toBe(storedBeforeCancel);
    expect(h.storedCount()).toBe(countBeforeCancel);
    h.controller.dispose();
  });
});
