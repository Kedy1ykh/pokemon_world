import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  validateSaveSnapshot,
  type SaveSlotId,
} from '@pokeworld/core';
import {
  createAppController,
  type AppController,
  type SaveService,
} from '@pokeworld/application';
import {
  ACCEPTANCE_BRIDGE_GLOBAL,
  createAcceptanceBridge,
  createAcceptanceSavePort,
  createDeterministicIdGenerator,
  createSeededRandomSource,
  validateAcceptanceManifest,
  type AcceptanceBridge,
  type AcceptanceManifest,
} from '@pokeworld/application/acceptance';
import { testStarterCatalog } from './support/save-facts';
import { testGameContent, testGameSaveFacts } from './support/game-content';
import { createMemorySaveService } from './support/memory-save-service';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected application state was not reached.');
}

function manifest(seeds?: Partial<AcceptanceManifest['seeds']>): AcceptanceManifest {
  const validation = validateAcceptanceManifest(
    JSON.parse(
      readFileSync(
        fileURLToPath(new URL('../acceptance/manifest.json', import.meta.url)),
        'utf8',
      ),
    ),
  );
  if (validation.manifest === null) {
    throw new Error('The checked-in acceptance manifest is invalid.');
  }
  const checkedIn = validation.manifest;
  return {
    ...checkedIn,
    seeds: {
      ...checkedIn.seeds,
      ...seeds,
    },
  };
}

function access() {
  return {
    waypointIds: ['waypoint-a', 'waypoint-b'],
    fieldAbilityIds: [],
  };
}

interface Harness {
  readonly bridge: AcceptanceBridge;
  readonly controller: AppController;
  readonly memory: ReturnType<typeof createMemorySaveService>;
  readonly game: ReturnType<typeof testGameContent>;
  readonly save: SaveService;
}

function createHarness(manifestInput: AcceptanceManifest = manifest()): Harness {
  const game = testGameContent();
  const facts = testGameSaveFacts();
  const memory = createMemorySaveService({
    validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
    now: () => FIXED_NOW,
  });
  const savePort = createAcceptanceSavePort(memory.service);
  const random = createSeededRandomSource(0);
  const ids = createDeterministicIdGenerator(0);
  const controller = createAppController({
    save: savePort.service,
    catalog: testStarterCatalog(),
    facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random,
    ids,
  });
  const bridge = createAcceptanceBridge({
    manifest: manifestInput,
    controller,
    savePort,
    game,
    access: access(),
    random,
    ids,
    clock: { now: () => new Date(FIXED_NOW) },
  });
  return { bridge, controller, memory, game, save: savePort.service };
}

async function startNewGame(
  h: Harness,
  name = 'Player',
  slotId: SaveSlotId = 'slot-1',
): Promise<void> {
  await h.controller.ready;
  h.bridge.dispatch({ type: 'title.openSaveList' });
  h.bridge.dispatch({ type: 'newGame.request', slotId });
  h.bridge.dispatch({ type: 'newGame.submitName', name });
  await until(
    () =>
      h.bridge.getState().phase === 'starter-pending' &&
      h.bridge.getState().screen === 'starter-select',
  );
  const candidate = h.bridge.currentSnapshot()!.starterRoll.candidates[0]!;
  h.bridge.dispatch({
    type: 'starter.confirm',
    speciesId: candidate.speciesId,
    nickname: '',
  });
  await until(() => h.bridge.getState().phase === 'handoff');
}

describe('acceptance bridge', () => {
  it('exposes the semantic command surface and refuses internal state setters', async () => {
    const h = createHarness();
    await startNewGame(h);
    expect(h.bridge.getState().phase).toBe('handoff');
    expect(() =>
      h.bridge.dispatch({ type: 'internal.saveStarted' }),
    ).toThrow(/internal command/);
    // A read copy never mutates the controller's state.
    const state = h.bridge.getState();
    state.save!.player.money = 999999;
    expect(h.bridge.getState().save!.player.money).toBe(3000);
  });

  it('seeds the same bootstrap lane round to the same rolled values', async () => {
    const left = createHarness();
    const right = createHarness();
    await startNewGame(left);
    await startNewGame(right);
    expect(left.bridge.currentSnapshot()!.starterRoll).toEqual(
      right.bridge.currentSnapshot()!.starterRoll,
    );
    expect(left.bridge.sessionSeed).toBe(1592590337);
    expect(left.bridge.manifest.seeds.bootstrap).toBe(1592590337);

    const changed = createHarness();
    changed.bridge.seedSession(1592590400);
    await startNewGame(changed);
    expect(changed.bridge.currentSnapshot()!.starterRoll).not.toEqual(
      left.bridge.currentSnapshot()!.starterRoll,
    );
  });

  it('persists the rollout values without a seed or any new save field', async () => {
    const h = createHarness();
    await startNewGame(h);
    const snapshot = h.bridge.currentSnapshot()!;
    expect(snapshot).not.toHaveProperty('seed');
    expect(snapshot).not.toHaveProperty('rng');
    expect(h.bridge.getState().save).toEqual(snapshot);
    const stored = h.memory.stored.get('slot-1')!;
    expect(stored[0]!.snapshot).toEqual(snapshot);
    expect(validateSaveSnapshot(snapshot, h.game.save)).toEqual([]);
  });

  it('commits the bootstrap loadout through the save service and refuses it in completion', async () => {
    const h = createHarness();
    await startNewGame(h);
    const before = h.bridge.currentSnapshot()!;
    const result = await h.bridge.bootstrapLoadout({
      level: 100,
      money: 500000,
      items: [{ itemId: 'poke-ball', quantity: 30 }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.write).toMatchObject({ ok: true, slotId: 'slot-1' });
    expect(h.bridge.getState().save).toEqual(result.snapshot);
    expect(h.memory.stored.get('slot-1')![0]!.snapshot).toEqual(
      result.snapshot,
    );
    expect(result.snapshot.dexRecords).toEqual(before.dexRecords);
    expect(result.snapshot.uniqueSlots).toEqual(before.uniqueSlots);
    expect(result.snapshot.quests).toEqual(before.quests);
    expect(result.snapshot.world.fieldAbilities).toEqual(
      [...new Set([...h.bridge.getState().save!.world.fieldAbilities])].sort(),
    );
    expect(result.snapshot.party.instances[0]!.level).toBe(100);

    h.bridge.beginCompletion();
    expect(h.bridge.phase).toBe('completion');
    expect(h.bridge.sessionSeed).toBe(1592590338);
    await expect(
      h.bridge.bootstrapLoadout({ level: 100 }),
    ).resolves.toMatchObject({ ok: false, code: 'completion-phase' });
    expect(() => h.bridge.beginCompletion()).toThrow();
  });

  it('applies the save barrier before commit and reports an injected write failure', async () => {
    const h = createHarness();
    await startNewGame(h);
    const beforeStored = h.memory.stored.get('slot-1')!.length;
    h.bridge.armSaveBarrier('interrupt-bootstrap');
    const pending = h.bridge.bootstrapLoadout({ level: 100 });
    await expect(h.bridge.waitForSaveBarrier()).resolves.toBe(
      'interrupt-bootstrap',
    );
    expect(h.memory.stored.get('slot-1')!.length).toBe(beforeStored);
    expect(h.bridge.currentSnapshot()!.party.instances[0]!.level).toBe(5);
    h.bridge.releaseSaveBarrier();
    await expect(pending).resolves.toMatchObject({ ok: true });
    expect(h.memory.stored.get('slot-1')!.length).toBe(beforeStored + 1);
    expect(h.bridge.currentSnapshot()!.party.instances[0]!.level).toBe(100);

    h.bridge.setSaveWriteFailure('quota');
    const failed = await h.bridge.bootstrapLoadout({ level: 90 });
    expect(failed).toMatchObject({ ok: false, code: 'write-failed' });
    if (!failed.ok) {
      expect(failed.write).toMatchObject({ ok: false, reason: 'quota' });
    }
    expect(h.bridge.currentSnapshot()!.party.instances[0]!.level).toBe(100);
    h.bridge.setSaveWriteFailure(null);
  });

  it('keeps the bridge global name stable for the browser pilot', () => {
    expect(ACCEPTANCE_BRIDGE_GLOBAL).toBe('__POKEWORLD_ACCEPTANCE_BRIDGE__');
  });

  it('reads slots and settles autosave through the production save service', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h);
    const before = await h.bridge.readSlot('slot-1');
    expect(before.outcome).toBe('loaded');
    const committed = await h.bridge.commitAutosave('quest-beat');
    expect(committed).toMatchObject({ ok: true, slotId: 'slot-1' });
    const after = await h.bridge.readSlot('slot-1');
    expect(after.outcome).toBe('loaded');
    expect(after.activeSnapshotId).not.toBe(before.activeSnapshotId);
    await h.bridge.flushAutosave();
    expect((await h.bridge.readSlot('slot-1')).outcome).toBe('loaded');
  });
});
