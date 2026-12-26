import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  calculateInstanceStats,
  createSaveExportEnvelope,
  experienceForLevel,
  parseSaveExport,
  releaseInstance,
  replaceSaveBody,
  serializeSaveFile,
  stepPlayer,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import {
  createAppController,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadQuestCatalog,
  loadWorldCatalog,
  selectJournalView,
  type AppController,
  type AudioService,
  type DialogueCatalog,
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
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

let content: ProductionSaveContent;
let game: GameContent;
let world: WorldCatalog;
let quests: QuestCatalog;
let dialogue: DialogueCatalog;
let battleContent: BattleContent;

const fixture = JSON.parse(
  readFileSync(SAVE_FIXTURE_PATH, 'utf8'),
) as SaveSnapshotV1;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [game, world, quests, dialogue, battleContent] = await Promise.all([
    loadGameplayContent(content.session),
    loadWorldCatalog(content.session),
    loadQuestCatalog(content.session),
    loadDialogueCatalog(content.session),
    loadBattleContent(content.session),
  ]);
}, 180000);

afterAll(cleanupTempDirs);

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 4000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected production-content state was not reached.');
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

function boostedSave(
  beatId: string,
  flags: readonly string[],
  location: LocationState,
): SaveSnapshotV1 {
  const party = fixture.party.instances.map((instance) => {
    if (instance.id !== 'pokemon-1') return instance;
    const species = game.progression.species[instance.speciesId];
    if (species === undefined) throw new Error('Missing Eevee species facts.');
    const leveled = {
      ...instance,
      level: 50,
      experience: experienceForLevel(species.growthRate, 50),
    };
    const maxHp = calculateInstanceStats(leveled, game.progression).maxHp;
    return { ...leveled, currentHp: maxHp };
  });
  return replaceSaveBody(fixture, {
    party: { instances: party },
    location,
    quests: { 'mythical.diancie': { status: 'active', beatId } },
    flags: [...flags],
    bag: {
      items: [{ itemId: 'master-ball', quantity: 1 }],
      keyItems: [],
      tms: [],
    },
  });
}

function makeController(
  memory: MemorySaveServiceHandle,
  audio: RecordingAudio,
): AppController {
  let counter = 0;
  return createAppController({
    save: memory.service,
    catalog: content.catalog,
    facts: content.facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: { nextUint32: () => 0 },
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    game,
    quests,
    battleContent: async () => battleContent,
    audio,
  });
}

async function continueJourney(
  controller: AppController,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'overworld' && state.world !== null && !state.busy;
  });
}

interface Journey {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
  readonly audio: RecordingAudio;
}

async function openJourney(snapshot: SaveSnapshotV1): Promise<Journey> {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  const audio = new RecordingAudio();
  const controller = makeController(memory, audio);
  await continueJourney(controller);
  return { controller, memory, audio };
}

async function resumeJourney(
  memory: MemorySaveServiceHandle,
): Promise<Journey> {
  const audio = new RecordingAudio();
  const controller = makeController(memory, audio);
  await continueJourney(controller);
  return { controller, memory, audio };
}

describe('Heart-Cut content wiring', () => {
  it('gates the lair entrance, disables fast travel with a reason, and authors the unique node', async () => {
    const quarry = await world.loadMap('quarry-stair');
    expect(
      quarry.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'quarry-stair-heart-cut-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'mythical.diancie.heart-cut-open',
      target: {
        zoneId: 'hearthplain',
        subAreaId: 'quarry-stair-heart-cut',
        anchorId: 'heart-cut-entry',
      },
    });
    expect(quarry.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'quarry-stair-lair',
        siteKind: 'lair',
      }),
    );
    const start = { tileX: 26, tileY: 11, facing: 'up' as const };
    expect(
      stepPlayer(quarry, start, 'up', new Set()).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        quarry,
        start,
        'up',
        new Set(['mythical.diancie.heart-cut-open']),
      ).transition?.id,
    ).toBe('quarry-stair-heart-cut-entrance');

    const index = world.worldIndexByMapId['quarry-stair-heart-cut'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Heart-Cut/);
    const interior = await world.loadMap('quarry-stair-heart-cut');
    expect(interior.spawns).toContainEqual(
      expect.objectContaining({
        id: 'heart-cut-diancie',
        role: 'unique',
        referenceId: 'diancie',
      }),
    );
    expect(interior.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'heart-cut-colony-settled',
        visibleWhenFlag: 'mythical.diancie.colony-settled',
      }),
    );
  });
});

describe('Diancie trial handlers through production interactions', () => {
  it('runs the Carbink Dance handler at a real ledge and persists the peg across reload', async () => {
    const snapshot = boostedSave('carbink-dance', [], {
      zoneId: 'hearthplain',
      subAreaId: 'quarry-stair',
      anchorId: 'at-27-11',
    });
    const { controller, memory, audio } = await openJourney(snapshot);
    controller.dispatch({ type: 'world.step', direction: 'right' });
    await until(
      () => controller.store.getState().world?.player.facing === 'right',
    );
    controller.dispatch({ type: 'world.interact' });
    await until(() => {
      const state = controller.store.getState();
      return (
        state.dialogue !== null ||
        state.notice !== null ||
        state.error !== null
      );
    });
    let state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('mythical.diancie.peg-bow-held');
    expect(state.save?.quests['mythical.diancie']).toEqual({
      status: 'active',
      beatId: 'carbink-dance',
    });
    expect(state.dialogue?.variantId).toBe('held');
    const journal = selectJournalView(state, quests);
    const entry = journal.entries.find(
      (candidate) =>
        candidate.kind === 'quest' && candidate.id === 'mythical.diancie',
    );
    expect(entry?.kind).toBe('quest');
    if (entry?.kind === 'quest') {
      expect(entry.beatId).toBe('carbink-dance');
      expect(entry.objectives[0]).toMatchObject({
        current: 1,
        target: 3,
        done: false,
      });
    }

    controller.dispatch({ type: 'dialogue.advance' });
    await until(() => controller.store.getState().dialogue === null);
    expect(await controller.commitAutosave('quest-beat')).toMatchObject({
      ok: true,
    });
    expect(memory.stored.get('slot-1')?.[0]?.snapshot.flags).toContain(
      'mythical.diancie.peg-bow-held',
    );
    controller.dispose();

    const reloaded = await resumeJourney(memory);
    expect(reloaded.controller.store.getState().save?.flags).toContain(
      'mythical.diancie.peg-bow-held',
    );
    expect(
      reloaded.controller.store.getState().save?.quests['mythical.diancie'],
    ).toEqual({ status: 'active', beatId: 'carbink-dance' });
    reloaded.controller.dispose();
    expect(audio.stingers).toEqual([]);
  });

  it('advances the Carbink Dance beat at the third ledge and autosaves when its dialogue closes', async () => {
    const snapshot = boostedSave(
      'carbink-dance',
      [
        'mythical.diancie.peg-bow-held',
        'mythical.diancie.peg-brace-held',
      ],
      {
        zoneId: 'hearthplain',
        subAreaId: 'quarry-stair',
        anchorId: 'at-30-10',
      },
    );
    const { controller, memory } = await openJourney(snapshot);
    controller.dispatch({ type: 'world.interact' });
    await until(() => {
      const state = controller.store.getState();
      return (
        state.dialogue !== null ||
        state.notice !== null ||
        state.error !== null
      );
    });
    let state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('mythical.diancie.peg-bloom-held');
    expect(state.save?.flags).toContain('mythical.diancie.dance-learned');
    expect(state.save?.quests['mythical.diancie']).toEqual({
      status: 'active',
      beatId: 'diamond-storm',
    });
    expect(state.dialogue?.variantId).toBe('held');

    controller.dispatch({ type: 'dialogue.advance' });
    await until(() => controller.store.getState().dialogue === null);
    await until(
      () => (memory.stored.get('slot-1')?.length ?? 0) >= 2,
    );
    const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored?.quests['mythical.diancie']).toEqual({
      status: 'active',
      beatId: 'diamond-storm',
    });
    expect(stored?.flags).toEqual(
      expect.arrayContaining([
        'mythical.diancie.peg-bloom-held',
        'mythical.diancie.dance-learned',
      ]),
    );
    expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
    controller.dispose();
  });

  it('runs the Diamond Storm handler at a real crack-seam and keeps the trial order', async () => {
    const snapshot = boostedSave('diamond-storm', [], {
      zoneId: 'hearthplain',
      subAreaId: 'quarry-stair',
      anchorId: 'at-27-12',
    });
    const { controller } = await openJourney(snapshot);
    controller.dispatch({ type: 'world.step', direction: 'right' });
    await until(
      () => controller.store.getState().world?.player.facing === 'right',
    );
    controller.dispatch({ type: 'world.interact' });
    await until(() => {
      const state = controller.store.getState();
      return (
        state.dialogue !== null ||
        state.notice !== null ||
        state.error !== null
      );
    });
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('mythical.diancie.strut-bow-held');
    expect(state.save?.quests['mythical.diancie']).toEqual({
      status: 'active',
      beatId: 'diamond-storm',
    });
    expect(state.dialogue?.variantId).toBe('held');
    controller.dispose();
  });
});

describe('Diancie unique confrontation through real content', () => {
  async function walkToDiancie(controller: AppController): Promise<void> {
    for (let step = 1; step <= 5; step += 1) {
      controller.dispatch({ type: 'world.step', direction: 'up' });
      await until(
        () =>
          controller.store.getState().world?.player.tileY === 10 - step,
      );
    }
    controller.dispatch({ type: 'world.step', direction: 'up' });
    await until(() => controller.store.getState().battle !== null);
  }

  it('captures the level-10 unique and commits slot, dex, quest, world change, and stinger', async () => {
    const snapshot = boostedSave(
      'heart-cut',
      ['mythical.diancie.diamond-storm', 'mythical.diancie.heart-cut-open'],
      {
        zoneId: 'hearthplain',
        subAreaId: 'quarry-stair-heart-cut',
        anchorId: 'heart-cut-entry',
      },
    );
    const { controller, memory, audio } = await openJourney(snapshot);
    let state = controller.store.getState();
    expect(state.world?.mapId).toBe('quarry-stair-heart-cut');
    expect(state.world?.fastTravelDisabledReason).toBeTruthy();
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('heart-cut-diancie');

    await walkToDiancie(controller);
    state = controller.store.getState();
    expect(state.battle?.kind).toBe('unique');
    expect(state.battle?.state.ai.tier).toBe('wild');
    expect(state.battle?.state.opponent.party[0]).toMatchObject({
      speciesId: 'diancie',
      level: 10,
    });
    expect(
      state.save?.dexRecords.find((record) => record.speciesId === 'diancie')
        ?.seen,
    ).toBe(true);

    controller.dispatch({ type: 'battle.throwBall', ballId: 'master-ball' });
    await until(() => {
      const current = controller.store.getState();
      return current.battle?.finished === true && !current.busy;
    });
    state = controller.store.getState();
    expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
    expect(audio.stingers).toContain('stinger:acquisition');
    expect(state.world?.spawns.uniqueSpawns ?? []).toEqual([]);
    expect(state.save?.quests['mythical.diancie']).toEqual({
      status: 'complete',
      beatId: 'heart-cut',
    });
    expect(state.save?.flags).toContain('mythical.diancie.colony-settled');
    expect(
      state.save?.bag.items.some((stack) => stack.itemId === 'master-ball'),
    ).toBe(false);
    const diancie = [
      ...(state.save?.party.instances ?? []),
      ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
    ].find((instance) => instance.speciesId === 'diancie');
    expect(diancie).toMatchObject({ level: 10 });
    expect(
      state.save?.uniqueSlots.find((slot) => slot.speciesId === 'diancie'),
    ).toMatchObject({ state: 'acquired', ownerInstanceId: diancie?.id });
    expect(
      state.save?.dexRecords.find((record) => record.speciesId === 'diancie'),
    ).toMatchObject({ seen: true, caught: true });

    // The seed plus one battle-end write are the only writes.
    expect(memory.stored.get('slot-1')).toHaveLength(2);
    const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored?.quests['mythical.diancie']).toEqual({
      status: 'complete',
      beatId: 'heart-cut',
    });
    expect(stored?.flags).toContain('mythical.diancie.colony-settled');
    expect(
      stored?.uniqueSlots.find((slot) => slot.speciesId === 'diancie')?.state,
    ).toBe('acquired');
    expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
    expect(
      releaseInstance(stored!, diancie!.id, content.facts),
    ).toMatchObject({ ok: false, reason: 'unique-cannot-release' });

    const exported = createSaveExportEnvelope(stored!, FIXED_NOW);
    const parsed = parseSaveExport(JSON.parse(serializeSaveFile(exported)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.snapshot).toEqual(stored);
      expect(validateSaveSnapshot(parsed.snapshot, content.facts)).toEqual([]);
    }

    const journal = selectJournalView(state, quests);
    expect(
      journal.entries.find((entry) => entry.id === 'mythical.diancie'),
    ).toMatchObject({
      kind: 'quest',
      category: 'legendary-mythical',
      status: 'complete',
    });
    controller.dispose();
  });

  it('retreats without acquiring, leaves the same instance, and reloads before acquisition', async () => {
    const snapshot = boostedSave(
      'heart-cut',
      ['mythical.diancie.diamond-storm', 'mythical.diancie.heart-cut-open'],
      {
        zoneId: 'hearthplain',
        subAreaId: 'quarry-stair-heart-cut',
        anchorId: 'heart-cut-entry',
      },
    );
    const { controller, memory, audio } = await openJourney(snapshot);
    await walkToDiancie(controller);
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await until(() => !controller.store.getState().busy);
      const battle = controller.store.getState().battle;
      if (battle === null || battle.finished) break;
      if (battle.state.phase !== 'active') break;
      controller.dispatch({ type: 'battle.run' });
      await until(() => !controller.store.getState().busy);
    }
    await until(() => {
      const state = controller.store.getState();
      return state.battle?.finished === true && !state.busy;
    });
    let state = controller.store.getState();
    expect(state.battle?.state.outcome).toMatchObject({
      kind: 'fled',
      uniqueRetreat: true,
    });
    expect(audio.stingers).not.toContain('stinger:acquisition');
    expect(state.save?.quests['mythical.diancie']).toEqual({
      status: 'active',
      beatId: 'heart-cut',
    });
    expect(
      state.save?.uniqueSlots.find((slot) => slot.speciesId === 'diancie')
        ?.state,
    ).toBe('unacquired');
    expect(state.save?.flags ?? []).not.toContain(
      'mythical.diancie.colony-settled',
    );
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('heart-cut-diancie');
    const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(failed?.quests['mythical.diancie']).toEqual({
      status: 'active',
      beatId: 'heart-cut',
    });
    expect(
      failed?.uniqueSlots.find((slot) => slot.speciesId === 'diancie')?.state,
    ).toBe('unacquired');
    expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    state = controller.store.getState();
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('heart-cut-diancie');
    controller.dispose();

    const reloaded = await resumeJourney(memory);
    const reloadedState = reloaded.controller.store.getState();
    expect(reloadedState.world?.mapId).toBe('quarry-stair-heart-cut');
    expect(reloadedState.save?.quests['mythical.diancie']).toEqual({
      status: 'active',
      beatId: 'heart-cut',
    });
    expect(
      reloadedState.save?.uniqueSlots.find(
        (slot) => slot.speciesId === 'diancie',
      )?.state,
    ).toBe('unacquired');
    expect(
      reloadedState.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('heart-cut-diancie');
    reloaded.controller.dispose();
  });
});
