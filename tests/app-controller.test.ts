import { describe, expect, it } from 'vitest';
import {
  createAppController,
  selectCanRetrySave,
  selectChosenStarterName,
  selectImportTarget,
  selectSlots,
  selectStarterCandidates,
  type AppController,
  type SaveService,
} from '@pokeworld/application';
import {
  createSaveExportEnvelope,
  createStarterPendingSnapshot,
  parseSaveExport,
  rollStarterCandidates,
  saveRawExportSchema,
  serializeSaveFile,
  validateSaveSnapshot,
  type SaveSlotId,
} from '@pokeworld/core';
import {
  TEST_CONTENT_VERSION,
  TEST_NATURE_IDS,
  testSaveFacts,
  testStarterCatalog,
  testStarterPool,
  zeroRandom,
} from './support/save-facts';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const LATER_NOW = '2026-01-02T04:00:00.000Z';
const EXPORTED_AT = '2026-01-03T00:00:00.000Z';

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected application state was not reached.');
}

interface Harness {
  readonly facts: ReturnType<typeof testSaveFacts>;
  readonly memory: MemorySaveServiceHandle;
  readonly controller: AppController;
  readonly service: SaveService;
  readonly downloads: Array<{ filename: string; text: string }>;
  readonly makeController: () => AppController;
  readonly setNow: (value: string) => void;
}

function createHarness(
  beforeStart?: (handle: MemorySaveServiceHandle) => void,
): Harness {
  const facts = testSaveFacts();
  const catalog = testStarterCatalog();
  const memory = createMemorySaveService({
    validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
  });
  beforeStart?.(memory);
  let now = FIXED_NOW;
  const clock = { now: () => new Date(now) };
  const downloads: Array<{ filename: string; text: string }> = [];
  const makeController = (): AppController => {
    let counter = 0;
    return createAppController({
      save: memory.service,
      catalog,
      facts,
      clock,
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-${++counter}` },
      download: (file) => downloads.push(file),
    });
  };
  const controller = makeController();
  return {
    facts,
    memory,
    controller,
    service: memory.service,
    downloads,
    makeController,
    setNow: (value) => {
      now = value;
    },
  };
}

async function startNewGame(
  controller: AppController,
  name = 'Player',
  slotId: SaveSlotId = 'slot-1',
): Promise<void> {
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'newGame.request', slotId });
  controller.dispatch({ type: 'newGame.submitName', name });
  await until(
    () =>
      controller.store.getState().phase === 'starter-pending' &&
      controller.store.getState().screen === 'starter-select',
  );
  await until(
    () => controller.store.getState().slots[0]?.state === 'available',
  );
}

function exportFile(playerName: string): unknown {
  const snapshot = createStarterPendingSnapshot({
    facts: testSaveFacts(),
    contentVersion: TEST_CONTENT_VERSION,
    playerName,
    starterRoll: rollStarterCandidates(
      testStarterPool(),
      TEST_NATURE_IDS,
      zeroRandom(),
    ),
    savedAt: FIXED_NOW,
  });
  return JSON.parse(
    serializeSaveFile(createSaveExportEnvelope(snapshot, EXPORTED_AT)),
  );
}

describe('title and save list', () => {
  it('loads three independent empty slots at boot', async () => {
    const h = createHarness();
    await h.controller.ready;
    const state = h.controller.store.getState();
    expect(state.slotsLoaded).toBe(true);
    expect(state.screen).toBe('title');
    expect(state.slots.map((slot) => slot.slotId)).toEqual([
      'slot-1',
      'slot-2',
      'slot-3',
    ]);
    expect(state.slots.every((slot) => slot.state === 'empty')).toBe(true);
    expect(h.memory.stored.size).toBe(0);
  });

  it('reports an unavailable store instead of pretending the slots loaded', async () => {
    const h = createHarness((memory) => {
      memory.faults.listFailure = true;
    });
    await h.controller.ready;
    const state = h.controller.store.getState();
    expect(state.slotsLoaded).toBe(true);
    expect(state.error).toEqual({ code: 'error.storage-unavailable' });
    expect(state.slots.every((slot) => slot.state === 'empty')).toBe(true);
  });
});

describe('new game and starter-pending save', () => {
  it('writes a starter-pending save immediately with six stored rolled values', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller, '  Ash  ');
    const state = h.controller.store.getState();
    const save = state.save!;
    expect(save.schemaVersion).toBe(2);
    expect(save.player).toEqual({ name: 'Ash', money: 3000 });
    expect(save.chosenStarter).toBeNull();
    expect(save.rivalStarter).toBeNull();
    expect(save.party.instances).toEqual([]);
    expect(save.dexRecords).toHaveLength(h.facts.species.length);
    expect(save.uniqueSlots).toHaveLength(h.facts.uniqueSpeciesIds.length);
    expect(save.starterRoll.candidates).toHaveLength(6);
    expect(
      new Set(save.starterRoll.candidates.map((c) => c.speciesId)).size,
    ).toBe(6);
    for (const candidate of save.starterRoll.candidates) {
      expect(h.facts.starterPoolSpeciesIds).toContain(candidate.speciesId);
    }
    expect(state.phase).toBe('starter-pending');
    expect(state.screen).toBe('starter-select');
    expect(state.saveStatus).toBe('saved');
    expect(state.pendingWrite).toBeNull();
    const stored = h.memory.stored.get('slot-1')!;
    expect(stored).toHaveLength(1);
    expect(stored[0]!.snapshot).toEqual(save);
    expect(validateSaveSnapshot(save, h.facts)).toEqual([]);
  });

  it('validates the player name before writing anything', async () => {
    const h = createHarness();
    await h.controller.ready;
    h.controller.dispatch({ type: 'title.openSaveList' });
    h.controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
    expect(h.controller.store.getState().screen).toBe('name-entry');

    h.controller.dispatch({ type: 'newGame.submitName', name: '   ' });
    expect(h.controller.store.getState().error).toEqual({
      code: 'error.name-empty',
    });
    h.controller.dispatch({ type: 'newGame.submitName', name: 'a'.repeat(13) });
    expect(h.controller.store.getState().error).toEqual({
      code: 'error.name-too-long',
    });
    h.controller.dispatch({ type: 'newGame.submitName', name: 'Ash@' });
    expect(h.controller.store.getState().error).toEqual({
      code: 'error.name-invalid-character',
    });
    expect(h.controller.store.getState().screen).toBe('name-entry');
    expect(h.controller.store.getState().busy).toBe(false);
    expect(h.memory.stored.size).toBe(0);
  });

  it('reopens a starter-pending save to the same six without rerolling', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller, 'Ash');
    const first = h.controller.store.getState().save!;
    const second = h.makeController();
    await second.ready;
    second.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(
      () => second.store.getState().phase === 'starter-pending',
    );
    const reopened = second.store.getState().save!;
    expect(reopened.starterRoll).toEqual(first.starterRoll);
    expect(reopened.player.name).toBe('Ash');
    expect(second.store.getState().screen).toBe('starter-select');
    expect(h.memory.stored.get('slot-1')).toHaveLength(1);
  });
});

describe('starter commitment', () => {
  it('commits the chosen starter seen and caught, rolls the rival, and saves', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller, 'Ash');
    const before = h.controller.store.getState().save!;
    const candidate = before.starterRoll.candidates[0]!;

    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: 'unknown-species',
      nickname: '',
    });
    expect(h.controller.store.getState().error).toEqual({
      code: 'error.unknown-starter',
    });
    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidate.speciesId,
      nickname: '@@@',
    });
    expect(h.controller.store.getState().error).toEqual({
      code: 'error.nickname-invalid',
    });
    expect(h.memory.stored.get('slot-1')).toHaveLength(1);

    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidate.speciesId,
      nickname: '  Mochi  ',
    });
    await until(
      () => h.controller.store.getState().phase === 'handoff',
    );
    const state = h.controller.store.getState();
    const save = state.save!;
    expect(state.screen).toBe('handoff');
    expect(state.saveStatus).toBe('saved');
    expect(state.pendingWrite).toBeNull();
    expect(save.starterRoll).toEqual(before.starterRoll);
    expect(save.chosenStarter).toEqual({
      instanceId: 'pokemon-1',
      speciesId: candidate.speciesId,
    });
    expect(save.party.instances).toHaveLength(1);
    expect(save.party.instances[0]).toMatchObject({
      id: 'pokemon-1',
      nickname: 'Mochi',
      speciesId: candidate.speciesId,
      level: 5,
      abilityId: candidate.abilityId,
      nature: candidate.nature,
      gender: candidate.gender,
    });
    expect(save.party.instances[0]!.moves).toHaveLength(4);
    expect(save.rivalStarter).not.toBeNull();
    expect(save.rivalStarter!.speciesId).not.toBe(candidate.speciesId);
    expect(h.facts.starterPoolSpeciesIds).toContain(
      save.rivalStarter!.speciesId,
    );
    expect(save.rivalStarter!.level).toBe(5);
    expect(
      save.dexRecords
        .filter((record) => record.caught)
        .map((record) => record.speciesId),
    ).toEqual([candidate.speciesId]);
    const stored = h.memory.stored.get('slot-1')!;
    expect(stored).toHaveLength(2);
    expect(stored[0]!.snapshot).toEqual(save);
    expect(stored[1]!.snapshot.chosenStarter).toBeNull();
    await until(
      () => h.controller.store.getState().slots[0]?.starterPending === false,
    );
  });

  it('reopens a committed save into the handoff route', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    const candidate =
      h.controller.store.getState().save!.starterRoll.candidates[0]!;
    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidate.speciesId,
      nickname: '',
    });
    await until(() => h.controller.store.getState().phase === 'handoff');
    const second = h.makeController();
    await second.ready;
    second.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => second.store.getState().phase === 'handoff');
    expect(second.store.getState().screen).toBe('handoff');
    expect(second.store.getState().save!.chosenStarter).not.toBeNull();
    expect(second.store.getState().save!.rivalStarter).not.toBeNull();
  });
});

describe('overwrite, delete, export, and import', () => {
  it('requires explicit overwrite confirmation and replaces history on commit', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller, 'First');
    const candidate =
      h.controller.store.getState().save!.starterRoll.candidates[0]!;
    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidate.speciesId,
      nickname: '',
    });
    await until(() => h.controller.store.getState().phase === 'handoff');
    expect(h.memory.stored.get('slot-1')).toHaveLength(2);

    h.controller.dispatch({ type: 'title.open' });
    h.controller.dispatch({ type: 'title.openSaveList' });
    h.controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
    expect(h.controller.store.getState().screen).toBe('confirm-overwrite');
    expect(h.memory.stored.get('slot-1')).toHaveLength(2);

    h.controller.dispatch({ type: 'newGame.confirmOverwrite' });
    expect(h.controller.store.getState().screen).toBe('name-entry');
    h.controller.dispatch({ type: 'newGame.cancel' });
    expect(h.controller.store.getState().screen).toBe('save-list');
    expect(h.memory.stored.get('slot-1')).toHaveLength(2);

    h.controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
    h.controller.dispatch({ type: 'newGame.confirmOverwrite' });
    h.controller.dispatch({
      type: 'newGame.submitName',
      name: 'Replacement',
    });
    await until(
      () =>
        h.controller.store.getState().phase === 'starter-pending' &&
        h.controller.store.getState().save?.player.name === 'Replacement',
    );
    expect(h.memory.stored.get('slot-1')).toHaveLength(1);
    expect(
      h.controller.store.getState().save!.starterRoll.candidates,
    ).toHaveLength(6);
  });

  it('deletes only after confirmation and removes the slot and its recovery history', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    const candidate =
      h.controller.store.getState().save!.starterRoll.candidates[0]!;
    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidate.speciesId,
      nickname: '',
    });
    await until(() => h.controller.store.getState().phase === 'handoff');
    expect(h.memory.stored.get('slot-1')).toHaveLength(2);

    h.controller.dispatch({ type: 'title.open' });
    h.controller.dispatch({ type: 'title.openSaveList' });
    h.controller.dispatch({ type: 'slot.deleteRequest', slotId: 'slot-1' });
    expect(h.controller.store.getState().screen).toBe('confirm-delete');
    h.controller.dispatch({ type: 'slot.cancelDialog' });
    expect(h.controller.store.getState().screen).toBe('save-list');
    expect(h.memory.stored.get('slot-1')).toHaveLength(2);

    h.memory.faults.deleteFailure = true;
    h.controller.dispatch({ type: 'slot.deleteRequest', slotId: 'slot-1' });
    h.controller.dispatch({ type: 'slot.deleteConfirm' });
    await until(
      () =>
        !h.controller.store.getState().busy &&
        h.controller.store.getState().error !== null,
    );
    expect(h.controller.store.getState().error).toEqual({
      code: 'error.delete-failed',
    });
    expect(h.memory.stored.get('slot-1')).toHaveLength(2);

    h.memory.faults.deleteFailure = false;
    h.controller.dispatch({ type: 'slot.deleteConfirm' });
    await until(() => h.memory.stored.get('slot-1') === undefined);
    await until(
      () => h.controller.store.getState().slots[0]?.state === 'empty',
    );
    expect(h.controller.store.getState().screen).toBe('save-list');
    expect(h.controller.store.getState().notice).toEqual({
      code: 'notice.deleted',
    });
  });

  it('exports one checksummed JSON file and raw recovery data', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    const candidate =
      h.controller.store.getState().save!.starterRoll.candidates[0]!;
    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidate.speciesId,
      nickname: '',
    });
    await until(() => h.controller.store.getState().phase === 'handoff');

    h.controller.dispatch({ type: 'slot.exportRequest', slotId: 'slot-1' });
    await until(() => h.downloads.length === 1);
    expect(h.downloads[0]!.filename).toBe('pokeworld-save-slot-1.json');
    expect(h.downloads[0]!.text.endsWith('\n')).toBe(true);
    const parsed = parseSaveExport(JSON.parse(h.downloads[0]!.text));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.snapshot).toEqual(
        h.controller.store.getState().save,
      );
    }
    await until(
      () => h.controller.store.getState().notice?.code === 'notice.exported',
    );
    expect(h.controller.store.getState().busy).toBe(false);

    h.controller.dispatch({
      type: 'slot.exportRawRequest',
      slotId: 'slot-1',
    });
    await until(() => h.downloads.length === 2);
    expect(h.downloads[1]!.filename).toBe(
      'pokeworld-save-slot-1-raw.json',
    );
    const raw = saveRawExportSchema.parse(
      JSON.parse(h.downloads[1]!.text),
    );
    expect(Object.keys(raw.snapshots)).toHaveLength(2);

    h.memory.faults.exportFailure = true;
    h.controller.dispatch({ type: 'slot.exportRequest', slotId: 'slot-1' });
    await until(
      () =>
        !h.controller.store.getState().busy &&
        h.controller.store.getState().error !== null,
    );
    expect(h.controller.store.getState().error).toEqual({
      code: 'error.export-failed',
    });
    expect(h.downloads).toHaveLength(2);
  });

  it('imports as a new slot, migrates/validates, and needs an explicit replacement when full', async () => {
    const h = createHarness();
    await h.controller.ready;
    h.controller.dispatch({ type: 'title.openSaveList' });
    h.controller.dispatch({
      type: 'import.inspect',
      input: exportFile('Imported'),
    });
    await until(
      () => h.controller.store.getState().screen === 'import',
    );
    const importState = h.controller.store.getState().importState!;
    expect(importState.targetSlotId).toBe('slot-1');
    expect(importState.needsReplacement).toBe(false);
    expect(h.memory.stored.size).toBe(0);
    h.controller.dispatch({ type: 'import.confirm' });
    await until(
      () =>
        h.controller.store.getState().screen === 'save-list' &&
        h.controller.store.getState().slots[0]?.state === 'available',
    );
    expect(
      h.memory.stored.get('slot-1')![0]!.snapshot.player.name,
    ).toBe('Imported');
    expect(h.controller.store.getState().notice).toEqual({
      code: 'notice.imported',
    });
    expect(h.controller.store.getState().importState).toBeNull();
    expect(h.memory.stored.get('slot-1')).toHaveLength(1);

    // Fill the other two slots, then import again: all slots are full.
    for (const slotId of ['slot-2', 'slot-3'] as const) {
      const result = await h.service.writeSnapshot(
        slotId,
        createStarterPendingSnapshot({
          facts: h.facts,
          contentVersion: TEST_CONTENT_VERSION,
          playerName: slotId === 'slot-2' ? 'Filled2' : 'Filled3',
          starterRoll: rollStarterCandidates(
            testStarterPool(),
            TEST_NATURE_IDS,
            zeroRandom(),
          ),
          savedAt: FIXED_NOW,
        }),
        { replace: true },
      );
      expect(result.ok).toBe(true);
    }
    h.controller.dispatch({ type: 'title.openSaveList' });
    await until(
      () =>
        h.controller.store.getState().slots.every(
          (slot) => slot.state === 'available',
        ),
    );
    h.controller.dispatch({
      type: 'import.inspect',
      input: exportFile('Imported2'),
    });
    await until(
      () => h.controller.store.getState().screen === 'import',
    );
    const fullState = h.controller.store.getState().importState!;
    expect(fullState.needsReplacement).toBe(true);
    expect(fullState.targetSlotId).toBeNull();
    h.controller.dispatch({ type: 'import.confirm' });
    expect(h.controller.store.getState().screen).toBe('import');
    h.controller.dispatch({
      type: 'import.chooseTarget',
      slotId: 'slot-3',
    });
    h.controller.dispatch({ type: 'import.confirm' });
    await until(
      () => h.controller.store.getState().screen === 'save-list',
    );
    expect(
      h.memory.stored.get('slot-3')![0]!.snapshot.player.name,
    ).toBe('Imported2');
    expect(h.memory.stored.get('slot-3')).toHaveLength(1);
    expect(
      h.memory.stored.get('slot-1')![0]!.snapshot.player.name,
    ).toBe('Imported');
  });

  it('rejects an invalid import without touching existing slots', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    h.controller.dispatch({ type: 'title.open' });
    h.controller.dispatch({ type: 'title.openSaveList' });
    h.controller.dispatch({ type: 'import.inspect', input: { hello: 'world' } });
    await until(
      () =>
        !h.controller.store.getState().busy &&
        h.controller.store.getState().error !== null,
    );
    expect(h.controller.store.getState().error).toEqual({
      code: 'error.import-invalid',
    });
    expect(h.controller.store.getState().screen).toBe('save-list');
    expect(h.memory.stored.get('slot-1')).toHaveLength(1);
    expect(h.controller.store.getState().importState).toBeNull();

    h.memory.faults.inspectFailure = true;
    h.controller.dispatch({ type: 'import.inspect', input: {} });
    await until(
      () =>
        !h.controller.store.getState().busy &&
        h.controller.store.getState().error?.code === 'error.import-failed',
    );
    expect(h.memory.stored.get('slot-1')).toHaveLength(1);
  });
});

describe('failed writes and retry', () => {
  it('reports a failed starter-pending write as not saved and retries the same roll', async () => {
    const h = createHarness();
    await h.controller.ready;
    h.memory.faults.writeFailure = 'quota';
    h.controller.dispatch({ type: 'title.openSaveList' });
    h.controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
    h.controller.dispatch({ type: 'newGame.submitName', name: 'Ash' });
    await until(
      () => h.controller.store.getState().saveStatus === 'failed',
    );
    let state = h.controller.store.getState();
    expect(state.screen).toBe('name-entry');
    expect(state.error).toEqual({ code: 'error.save-failed-quota' });
    expect(state.pendingWrite).not.toBeNull();
    expect(state.save).toBeNull();
    expect(state.busy).toBe(false);
    expect(h.memory.stored.has('slot-1')).toBe(false);
    const roll = state.pendingWrite!.snapshot.starterRoll;

    h.memory.faults.writeFailure = null;
    h.controller.dispatch({ type: 'save.retryPending' });
    await until(
      () => h.controller.store.getState().phase === 'starter-pending',
    );
    state = h.controller.store.getState();
    expect(state.save!.starterRoll).toEqual(roll);
    expect(state.saveStatus).toBe('saved');
    expect(state.pendingWrite).toBeNull();
    expect(h.memory.stored.get('slot-1')).toHaveLength(1);
  });

  it('locks the committed starter on a failed commit write and retries without rerolling the rival', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller, 'Ash');
    const candidate =
      h.controller.store.getState().save!.starterRoll.candidates[0]!;
    h.memory.faults.writeFailure = 'aborted';
    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidate.speciesId,
      nickname: 'Mochi',
    });
    await until(
      () =>
        h.controller.store.getState().phase === 'handoff' &&
        h.controller.store.getState().saveStatus === 'failed',
    );
    let state = h.controller.store.getState();
    expect(state.screen).toBe('handoff');
    expect(state.error).toEqual({ code: 'error.save-failed-aborted' });
    expect(state.pendingWrite).not.toBeNull();
    expect(state.save!.chosenStarter!.speciesId).toBe(candidate.speciesId);
    const rival = state.save!.rivalStarter!;
    expect(h.memory.stored.get('slot-1')).toHaveLength(1);

    h.memory.faults.writeFailure = null;
    h.controller.dispatch({ type: 'save.retryPending' });
    await until(
      () => h.controller.store.getState().saveStatus === 'saved',
    );
    state = h.controller.store.getState();
    expect(state.save!.rivalStarter).toEqual(rival);
    expect(state.save!.chosenStarter!.speciesId).toBe(candidate.speciesId);
    expect(state.pendingWrite).toBeNull();
    expect(h.memory.stored.get('slot-1')).toHaveLength(2);
  });
});

describe('manual save and autosave', () => {
  it('queues the pause-hub tutorial trigger from the first autosave', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    const candidate =
      h.controller.store.getState().save!.starterRoll.candidates[0]!;
    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidate.speciesId,
      nickname: '',
    });
    await until(() => h.controller.store.getState().phase === 'handoff');
    expect(h.controller.store.getState().tutorialTriggers).toEqual([]);

    h.controller.triggerAutosave('battle-end');
    await h.controller.flushAutosave();
    const state = h.controller.store.getState();
    expect(state.saveStatus).toBe('saved');
    expect(state.tutorialTriggers).toEqual([{ moment: 'pause-hub' }]);
  });

  it('touches the timestamp on manual save and coalesces autosave triggers', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    const candidate =
      h.controller.store.getState().save!.starterRoll.candidates[0]!;
    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidate.speciesId,
      nickname: '',
    });
    await until(() => h.controller.store.getState().phase === 'handoff');
    expect(h.memory.stored.get('slot-1')).toHaveLength(2);

    h.setNow(LATER_NOW);
    h.controller.dispatch({ type: 'save.now' });
    await until(
      () =>
        !h.controller.store.getState().busy &&
        h.controller.store.getState().save?.lastSavedAt === LATER_NOW,
    );
    expect(h.controller.store.getState().saveStatus).toBe('saved');
    expect(h.memory.stored.get('slot-1')).toHaveLength(3);
    expect(h.controller.store.getState().save!.lastSavedAt).toBe(LATER_NOW);

    h.controller.triggerAutosave('battle-end');
    h.controller.triggerAutosave('quest-beat');
    await h.controller.flushAutosave();
    expect(h.memory.stored.get('slot-1')).toHaveLength(4);
    expect(h.controller.store.getState().saveStatus).toBe('saved');
  });

  it('reports an autosave failure truthfully and retries on the next trigger', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    const candidate =
      h.controller.store.getState().save!.starterRoll.candidates[0]!;
    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidate.speciesId,
      nickname: '',
    });
    await until(() => h.controller.store.getState().phase === 'handoff');
    const storedBefore = h.memory.stored.get('slot-1')!.length;

    h.memory.faults.writeFailure = 'quota';
    h.controller.triggerAutosave('zone-transition');
    await h.controller.flushAutosave();
    let state = h.controller.store.getState();
    expect(state.saveStatus).toBe('failed');
    expect(state.error).toEqual({ code: 'error.save-failed-quota' });
    expect(h.memory.stored.get('slot-1')).toHaveLength(storedBefore);
    expect(state.pendingWrite).not.toBeNull();

    h.memory.faults.writeFailure = null;
    h.controller.triggerAutosave('zone-transition');
    await h.controller.flushAutosave();
    state = h.controller.store.getState();
    expect(state.saveStatus).toBe('saved');
    expect(state.error).toBeNull();
    expect(h.memory.stored.get('slot-1')).toHaveLength(storedBefore + 1);
  });
});

describe('selectors', () => {
  it('derives starter candidates, the chosen starter name, and retry/target flags', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller, 'Ash');
    const catalog = testStarterCatalog();
    let state = h.controller.store.getState();
    expect(selectSlots(state)).toHaveLength(3);
    const candidates = selectStarterCandidates(state, catalog);
    expect(candidates).toHaveLength(6);
    expect(selectChosenStarterName(state, catalog)).toBeNull();
    expect(selectCanRetrySave(state)).toBe(false);
    expect(selectImportTarget(state)).toBeNull();

    h.controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidates[0]!.speciesId,
      nickname: 'Mochi',
    });
    await until(() => h.controller.store.getState().phase === 'handoff');
    state = h.controller.store.getState();
    expect(selectStarterCandidates(state, catalog)).toEqual([]);
    expect(selectChosenStarterName(state, catalog)).toBe('Mochi');
    expect(selectCanRetrySave(state)).toBe(false);
    expect(selectImportTarget(state)).toBeNull();
  });
});
