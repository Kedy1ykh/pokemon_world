import { describe, expect, it } from 'vitest';
import {
  runtimeMapSchema,
  validateSaveSnapshot,
  type DialogueScript,
  type Interaction,
  type RuntimeMapRecord,
  type StageAction,
} from '@pokeworld/core';
import {
  createAppController,
  selectDialogueView,
  selectMessageLog,
  type AppController,
  type StarterHandoffConfig,
  type DialogueCatalog,
} from '@pokeworld/application';
import {
  TEST_HANDOFF_CONFIG,
  testDialogueCatalog,
} from './support/dialogue-fixtures';
import {
  testSaveFacts,
  testStarterCatalog,
  zeroRandom,
} from './support/save-facts';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import {
  testLabMap,
  testTownMap,
  testWorld,
} from './support/world-fixtures';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected dialogue application state was not reached.');
}

interface Harness {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
  readonly world: ReturnType<typeof testWorld>;
  readonly makeController: () => AppController;
}

function createHarness(
  options: {
    readonly dialogue?: DialogueCatalog;
    readonly handoff?: StarterHandoffConfig;
    readonly world?: ReturnType<typeof testWorld>;
    readonly memory?: MemorySaveServiceHandle;
    readonly onDialogueStage?: (
      scriptId: string,
      actions: readonly StageAction[],
    ) => void;
  } = {},
): Harness {
  const facts = testSaveFacts();
  const catalog = testStarterCatalog();
  const memory =
    options.memory ??
    createMemorySaveService({
      validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
    });
  const world = options.world ?? testWorld();
  let counter = 0;
  const makeController = (): AppController =>
    createAppController({
      save: memory.service,
      catalog,
      facts,
      clock: { now: () => new Date(FIXED_NOW) },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-${++counter}` },
      world: world.catalog,
      ...(options.dialogue === undefined ? {} : { dialogue: options.dialogue }),
      ...(options.handoff === undefined ? {} : { handoff: options.handoff }),
      ...(options.onDialogueStage === undefined
        ? {}
        : { onDialogueStage: options.onDialogueStage }),
    });
  return { controller: makeController(), memory, world, makeController };
}

async function startNewGame(
  controller: AppController,
  name = 'Ash',
): Promise<void> {
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
  controller.dispatch({ type: 'newGame.submitName', name });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'starter-pending' && state.screen === 'starter-select';
  });
  await until(() => controller.store.getState().slots[0]?.state === 'available');
}

async function commitStarter(
  controller: AppController,
  nickname = '',
): Promise<void> {
  const chosen = controller.store.getState().save?.starterRoll.candidates[0];
  if (chosen === undefined) throw new Error('No starter candidate.');
  controller.dispatch({
    type: 'starter.confirm',
    speciesId: chosen.speciesId,
    nickname,
  });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'handoff' && state.saveStatus === 'saved';
  });
}

async function waitForDialogue(controller: AppController): Promise<void> {
  await until(() => controller.store.getState().dialogue !== null);
}

async function playHandoff(controller: AppController): Promise<void> {
  await waitForDialogue(controller);
  for (let guard = 0; guard < 20; guard += 1) {
    const view = selectDialogueView(controller.store.getState());
    if (view === null) break;
    if (view.kind === 'line') {
      controller.dispatch({ type: 'dialogue.advance' });
    } else {
      controller.dispatch({ type: 'dialogue.choose', optionIndex: 0 });
    }
  }
  await until(() => {
    const state = controller.store.getState();
    return (
      state.dialogue === null &&
      state.save?.location !== null &&
      !state.busy
    );
  });
}

async function enterWorld(controller: AppController): Promise<void> {
  controller.dispatch({ type: 'intro.begin' });
  controller.dispatch({ type: 'world.enter' });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'overworld' && state.world !== null && !state.busy;
  });
}

describe('starter handoff dialogue', () => {
  it('plays the content handoff, grants the kit once, saves the archive location, and enters the world', async () => {
    const h = createHarness({
      dialogue: testDialogueCatalog(),
      handoff: TEST_HANDOFF_CONFIG,
    });
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller, 'Mochi');
    await waitForDialogue(h.controller);

    let state = h.controller.store.getState();
    expect(state.handoffStage).toBe('dialogue');
    const rollBefore = state.save!.starterRoll;
    const chosenBefore = state.save!.chosenStarter;
    const rivalBefore = state.save!.rivalStarter;
    const caughtBefore = state.save!.dexRecords
      .filter((record) => record.caught)
      .map((record) => record.speciesId);

    let view = selectDialogueView(state);
    expect(view).toMatchObject({
      kind: 'line',
      speakerLabel: 'The Archivist',
      text: 'Six companions answered the roll.\nOne of them chose you.',
    });
    expect(view?.lines).toHaveLength(2);
    expect(view?.statementIndex).toBe(0);

    h.controller.dispatch({ type: 'dialogue.advance' });
    view = selectDialogueView(h.controller.store.getState());
    expect(view?.speakerLabel).toBe('Wren');
    h.controller.dispatch({ type: 'dialogue.advance' });
    view = selectDialogueView(h.controller.store.getState());
    expect(view?.speakerLabel).toBe('Cobb');
    h.controller.dispatch({ type: 'dialogue.advance' });
    view = selectDialogueView(h.controller.store.getState());
    expect(view).toMatchObject({
      kind: 'prompt',
      prompt: {
        prompt: 'Take the starter kit?',
        options: [{ label: 'Take the kit' }],
      },
    });
    // A prompt cannot be skipped with the confirm command.
    const cursorAtPrompt = h.controller.store.getState().dialogue?.cursor;
    h.controller.dispatch({ type: 'dialogue.advance' });
    expect(h.controller.store.getState().dialogue?.cursor).toEqual(cursorAtPrompt);

    h.controller.dispatch({ type: 'dialogue.choose', optionIndex: 0 });
    state = h.controller.store.getState();
    expect(state.save?.bag.items).toEqual([
      { itemId: 'poke-ball', quantity: 10 },
      { itemId: 'potion', quantity: 5 },
    ]);
    expect(state.save?.flags).toEqual([
      'world.starter-kit-given',
      'world.handoff-complete',
    ]);

    h.controller.dispatch({ type: 'dialogue.advance' });
    await until(() => {
      const current = h.controller.store.getState();
      return current.dialogue === null && !current.busy;
    });
    state = h.controller.store.getState();
    expect(state.handoffStage).toBe('ready');
    expect(state.save?.location).toEqual(TEST_HANDOFF_CONFIG.location);
    expect(state.save?.starterRoll).toEqual(rollBefore);
    expect(state.save?.chosenStarter).toEqual(chosenBefore);
    expect(state.save?.rivalStarter).toEqual(rivalBefore);
    expect(state.save?.player.money).toBe(3000);
    expect(
      state.save?.dexRecords
        .filter((record) => record.caught)
        .map((record) => record.speciesId),
    ).toEqual(caughtBefore);
    expect(
      state.save?.dexRecords.filter((record) => record.seen).map((record) => record.speciesId),
    ).toEqual(caughtBefore);
    expect(
      state.save?.dexRecords
        .filter((record) => record.caught === false)
        .every((record) => record.seen === false),
    ).toBe(true);
    expect(state.save?.dexRecords.find((record) => record.caught)?.seen).toBe(
      true,
    );

    const stored = h.memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored?.bag.items).toEqual(state.save?.bag.items);
    expect(stored?.location).toEqual(TEST_HANDOFF_CONFIG.location);
    expect(validateSaveSnapshot(stored, testSaveFacts())).toEqual([]);
    expect(JSON.stringify(state.save)).not.toContain(
      'Six companions answered the roll.',
    );

    await enterWorld(h.controller);
    state = h.controller.store.getState();
    expect(state.world?.mapId).toBe('test-lab');
    expect(state.world?.player).toEqual({
      tileX: 2,
      tileY: 2,
      facing: 'up',
    });
    expect(state.save?.location).toEqual(TEST_HANDOFF_CONFIG.location);
    const log = selectMessageLog(state);
    expect(log.entries.map((entry) => entry.label)).toContain('The Archivist');
    expect(log.entries.map((entry) => entry.label)).toContain('Cobb');
    expect(log.entries.map((entry) => entry.text)).toContain(
      'The Hearthplain is yours to walk.',
    );
  });

  it('reloads a completed handoff without rerolling, recommitting the starter, or granting the kit twice', async () => {
    const dialogue = testDialogueCatalog();
    const h = createHarness({ dialogue, handoff: TEST_HANDOFF_CONFIG });
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller, 'Mochi');
    await playHandoff(h.controller);
    await enterWorld(h.controller);
    const before = h.controller.store.getState();
    h.controller.dispose();

    const reloaded = createHarness({
      dialogue,
      handoff: TEST_HANDOFF_CONFIG,
      memory: h.memory,
    });
    await reloaded.controller.ready;
    reloaded.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => {
      const state = reloaded.controller.store.getState();
      return state.phase === 'overworld' && state.world !== null && !state.busy;
    });
    const after = reloaded.controller.store.getState();
    expect(after.save?.starterRoll).toEqual(before.save?.starterRoll);
    expect(after.save?.chosenStarter).toEqual(before.save?.chosenStarter);
    expect(after.save?.rivalStarter).toEqual(before.save?.rivalStarter);
    expect(after.save?.bag.items).toEqual([
      { itemId: 'poke-ball', quantity: 10 },
      { itemId: 'potion', quantity: 5 },
    ]);
    expect(after.save?.flags).toEqual([
      'world.starter-kit-given',
      'world.handoff-complete',
    ]);
    expect(after.save?.location).toEqual(TEST_HANDOFF_CONFIG.location);
    expect(after.world?.mapId).toBe('test-lab');
    expect(after.dialogue).toBeNull();
    expect(
      after.save?.dexRecords
        .filter((record) => record.caught)
        .map((record) => record.speciesId),
    ).toEqual(
      before.save?.dexRecords
        .filter((record) => record.caught)
        .map((record) => record.speciesId),
    );
    reloaded.controller.dispose();
  });

  it('reloads a committed but unfinished handoff into the handoff dialogue with the same roll', async () => {
    const dialogue = testDialogueCatalog();
    const h = createHarness({ dialogue, handoff: TEST_HANDOFF_CONFIG });
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller);
    await waitForDialogue(h.controller);
    const before = h.controller.store.getState();
    h.controller.dispose();

    const reloaded = createHarness({
      dialogue,
      handoff: TEST_HANDOFF_CONFIG,
      memory: h.memory,
    });
    await reloaded.controller.ready;
    reloaded.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => {
      const state = reloaded.controller.store.getState();
      return state.phase === 'handoff' && state.dialogue !== null;
    });
    const after = reloaded.controller.store.getState();
    expect(after.save?.starterRoll).toEqual(before.save?.starterRoll);
    expect(after.save?.chosenStarter).toEqual(before.save?.chosenStarter);
    expect(after.save?.rivalStarter).toEqual(before.save?.rivalStarter);
    expect(after.save?.bag.items).toEqual([]);
    expect(after.save?.location).toBeNull();
    expect(selectDialogueView(after)?.speakerLabel).toBe('The Archivist');
    reloaded.controller.dispose();
  });
});

describe('message log and dialogue interaction', () => {
  it('opens the log from dialogue, pauses advances, resumes on close, keeps the last 100, and clears on title', async () => {
    const h = createHarness({
      dialogue: testDialogueCatalog(),
      handoff: TEST_HANDOFF_CONFIG,
    });
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller);
    await waitForDialogue(h.controller);

    h.controller.dispatch({ type: 'messageLog.open' });
    let state = h.controller.store.getState();
    expect(state.messageLog.open).toBe(true);
    expect(selectMessageLog(state).entries[0]).toMatchObject({
      kind: 'dialogue',
      label: 'The Archivist',
    });
    const pausedCursor = state.dialogue?.cursor;
    h.controller.dispatch({ type: 'dialogue.advance' });
    expect(h.controller.store.getState().dialogue?.cursor).toEqual(pausedCursor);
    h.controller.dispatch({ type: 'dialogue.choose', optionIndex: 0 });
    expect(h.controller.store.getState().dialogue?.cursor).toEqual(pausedCursor);
    h.controller.dispatch({ type: 'messageLog.close' });
    h.controller.dispatch({ type: 'dialogue.advance' });
    expect(h.controller.store.getState().dialogue?.cursor).not.toEqual(
      pausedCursor,
    );

    for (let index = 0; index < 105; index += 1) {
      h.controller.dispatch({
        type: 'messageLog.append',
        kind: 'system',
        text: `system-${index}`,
      });
    }
    h.controller.dispatch({
      type: 'messageLog.append',
      kind: 'battle',
      text: 'Pidgey used Tackle!',
    });
    state = h.controller.store.getState();
    const log = selectMessageLog(state);
    expect(log.entries).toHaveLength(100);
    expect(log.entries[0]?.text).toBe('system-6');
    expect(log.entries.at(-1)).toMatchObject({
      kind: 'battle',
      label: 'Battle',
      text: 'Pidgey used Tackle!',
    });

    h.controller.dispatch({ type: 'title.open' });
    state = h.controller.store.getState();
    expect(state.messageLog).toEqual({
      entries: [],
      nextId: 1,
      open: false,
    });
  });

  it('clears the log when a New Game starts', async () => {
    const h = createHarness({
      dialogue: testDialogueCatalog(),
      handoff: TEST_HANDOFF_CONFIG,
    });
    await h.controller.ready;
    await startNewGame(h.controller);
    h.controller.dispatch({
      type: 'messageLog.append',
      kind: 'system',
      text: 'Old session message.',
    });
    expect(h.controller.store.getState().messageLog.entries).toHaveLength(1);
    h.controller.dispatch({ type: 'title.open' });
    h.controller.dispatch({
      type: 'messageLog.append',
      kind: 'system',
      text: 'New session message.',
    });
    h.controller.dispatch({ type: 'title.openSaveList' });
    h.controller.dispatch({ type: 'newGame.request', slotId: 'slot-2' });
    h.controller.dispatch({ type: 'newGame.submitName', name: 'New' });
    await until(
      () => h.controller.store.getState().phase === 'starter-pending',
    );
    expect(h.controller.store.getState().messageLog.entries).toEqual([]);
    expect(h.controller.store.getState().messageLog.open).toBe(false);
  });
});

describe('interaction dispatch', () => {
  function mapWithPlayerStart(
    base: RuntimeMapRecord,
    tileX: number,
    tileY: number,
    facing: 'up' | 'down' | 'left' | 'right',
  ): RuntimeMapRecord {
    return runtimeMapSchema.parse({
      ...base,
      spawns: base.spawns.map((spawn) =>
        spawn.role === 'player-start'
          ? { ...spawn, tileX, tileY, facing }
          : spawn,
      ),
    });
  }

  async function enterTownWithDialogue(
    dialogue: DialogueCatalog,
    world = testWorld(),
  ): Promise<Harness> {
    const h = createHarness({ dialogue, world });
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller);
    await until(() => {
      const state = h.controller.store.getState();
      return (
        state.phase === 'handoff' &&
        state.handoffStage === 'ready' &&
        state.dialogue === null
      );
    });
    await enterWorld(h.controller);
    return h;
  }

  it('dispatches NPC talk to content dialogue, pauses the world, and logs the speaker', async () => {
    const h = await enterTownWithDialogue(testDialogueCatalog());
    h.controller.dispatch({ type: 'world.step', direction: 'up' });
    h.controller.dispatch({ type: 'world.interact' });
    await waitForDialogue(h.controller);
    let state = h.controller.store.getState();
    expect(selectDialogueView(state)).toMatchObject({
      kind: 'line',
      speakerLabel: 'Townsfolk',
      text: 'The archive keeps the Hearthplain records.',
    });
    expect(selectMessageLog(state).entries.at(-1)).toMatchObject({
      label: 'Townsfolk',
      text: 'The archive keeps the Hearthplain records.',
    });
    const before = state.world?.player;
    h.controller.dispatch({ type: 'world.step', direction: 'down' });
    expect(h.controller.store.getState().world?.player).toEqual(before);

    h.controller.dispatch({ type: 'dialogue.advance' });
    expect(h.controller.store.getState().dialogue).toBeNull();
  });

  it('dispatches object examine interactions', async () => {
    const baseTown = testTownMap();
    const town = mapWithPlayerStart(
      runtimeMapSchema.parse({
        ...baseTown,
        objects: baseTown.objects.map((object) =>
          object.kind === 'prop' && object.id === 'sign'
            ? { ...object, label: 'Sign' }
            : object,
        ),
      }),
      1,
      0,
      'left',
    );
    const world = testWorld({ maps: [town, testLabMap()] });
    const h = await enterTownWithDialogue(testDialogueCatalog(), world);
    h.controller.dispatch({ type: 'world.interact' });
    await waitForDialogue(h.controller);
    expect(selectDialogueView(h.controller.store.getState())).toMatchObject({
      kind: 'line',
      speakerLabel: null,
      text: 'The sign reads: Starter Town.',
    });
  });

  it('applies interaction effects through the shared effect path and ignores condition-false bindings', async () => {
    const flagOnly: Interaction = {
      id: 'townsfolk-flag',
      target: { kind: 'npc', castId: 'townsfolk' },
      event: 'interact',
      effects: [{ setFlag: 'world.interaction-fired' }],
    };
    const dialogue = testDialogueCatalog({
      overrideInteractions: [flagOnly],
    });
    const h = await enterTownWithDialogue(dialogue);
    h.controller.dispatch({ type: 'world.step', direction: 'up' });
    h.controller.dispatch({ type: 'world.interact' });
    await until(() =>
      h.controller.store.getState().save?.flags.includes('world.interaction-fired') === true,
    );
    expect(h.controller.store.getState().dialogue).toBeNull();
  });

  it('fails gracefully when a later ticket owns the interaction handler', async () => {
    const handlerOnly: Interaction = {
      id: 'townsfolk-handler',
      target: { kind: 'npc', castId: 'townsfolk' },
      event: 'interact',
      handlerId: 'world.townsfolk-service',
    };
    const h = await enterTownWithDialogue(
      testDialogueCatalog({ overrideInteractions: [handlerOnly] }),
    );
    h.controller.dispatch({ type: 'world.step', direction: 'up' });
    h.controller.dispatch({ type: 'world.interact' });
    await until(
      () =>
        h.controller.store.getState().notice?.code ===
        'notice.interaction-unavailable',
    );
    expect(h.controller.store.getState().dialogue).toBeNull();
  });

  it('passes stage statements to the scene hook without blocking the first box', async () => {
    const stageScript: DialogueScript = {
      id: 'townsfolk-talk-script',
      variants: [
        {
          statements: [
            {
              kind: 'stage',
              actions: [{ enter: 'townsfolk' }, { cameraPan: 'left' }],
            },
            {
              kind: 'line',
              speakerId: 'townsfolk',
              text: 'Stage then line.',
            },
          ],
        },
      ],
    };
    const staged: Array<{ scriptId: string; actions: readonly StageAction[] }> = [];
    const h = createHarness({
      dialogue: testDialogueCatalog({
        overrideScripts: { 'townsfolk-talk-script': stageScript },
      }),
      onDialogueStage: (scriptId, actions) => staged.push({ scriptId, actions }),
    });
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller);
    await until(() => {
      const state = h.controller.store.getState();
      return state.phase === 'handoff' && state.handoffStage === 'ready';
    });
    await enterWorld(h.controller);
    h.controller.dispatch({ type: 'world.step', direction: 'up' });
    h.controller.dispatch({ type: 'world.interact' });
    await waitForDialogue(h.controller);
    expect(selectDialogueView(h.controller.store.getState())).toMatchObject({
      kind: 'line',
      speakerLabel: 'Townsfolk',
      text: 'Stage then line.',
    });
    expect(staged).toEqual([
      {
        scriptId: 'townsfolk-talk-script',
        actions: [{ enter: 'townsfolk' }, { cameraPan: 'left' }],
      },
    ]);
  });
});
