import { describe, expect, it } from 'vitest';
import {
  FIRST_HOUR_TUTORIAL_CATALOG,
  createInitialAppState,
  handleAppCommand,
  resetDeviceTutorials,
  selectTutorialPrompt,
  updateDeviceTutorials,
  type AppState,
  type TutorialPrompt,
  type TutorialPromptCatalog,
  type TutorialSurface,
} from '@pokeworld/application';
import {
  FIELD_ABILITY_IDS,
  SAVE_AUTOSAVE_TRIGGERS,
  saveSnapshotBodyV2Schema,
} from '@pokeworld/core';
import { gameSnapshot } from './support/game-content';
import { testTutorialCatalog } from './support/tutorial-fixtures';
import { testWorldRuntime } from './support/world-fixtures';

function overworldState(overrides: Partial<AppState> = {}): AppState {
  return {
    ...createInitialAppState(),
    slotsLoaded: true,
    phase: 'overworld',
    screen: 'overworld',
    activeSlotId: 'slot-1',
    save: gameSnapshot(),
    world: testWorldRuntime(),
    ...overrides,
  };
}

function wildBattleState(): AppState {
  const save = gameSnapshot({
    bag: {
      items: [{ itemId: 'poke-ball', quantity: 1 }],
      keyItems: [],
      tms: [],
    },
  });
  return overworldState({
    save,
    battle: {
      battleId: 'battle-1',
      kind: 'wild',
      spawnId: 'wild-1',
      backdrop: 'grassland',
      opponentSpeciesId: 'species-b',
      opponentFormKey: 'species-b',
      state: { phase: 'active' },
      beats: [],
      eventId: 1,
      reward: null,
      finished: false,
    } as unknown as NonNullable<AppState['battle']>,
  });
}

function catalogWithIds(...ids: readonly string[]): TutorialPromptCatalog {
  return {
    prompts: FIRST_HOUR_TUTORIAL_CATALOG.prompts.filter((prompt) =>
      ids.includes(prompt.id),
    ),
  };
}

function promptCatalog(
  overrides: Partial<TutorialPrompt> &
    Pick<TutorialPrompt, 'id' | 'trigger'>,
): TutorialPromptCatalog {
  return {
    prompts: [
      {
        surfaces: ['overworld'],
        title: `Title ${overrides.id}`,
        body: `Body ${overrides.id}`,
        ...overrides,
      },
    ],
  };
}

describe('tutorial prompt runtime', () => {
  it('is on by default and selects the prompt for the current contextual moment', () => {
    const catalog = testTutorialCatalog();
    const state = overworldState();
    expect(state.deviceSettings.tutorials).toEqual({
      enabled: true,
      dismissed: [],
    });
    expect(
      selectTutorialPrompt(state, catalog, { surface: 'overworld' })?.id,
    ).toBe('fixture-first-control');

    const paused: AppState = {
      ...state,
      screen: 'pause',
      menuStack: ['pause'],
    };
    expect(
      selectTutorialPrompt(paused, catalog, { surface: 'pause' })?.id,
    ).toBe('fixture-pause-hub');
    expect(
      selectTutorialPrompt(state, catalog, { surface: 'pause' }),
    ).toBeNull();
  });

  it('surfaces one prompt on several anchors and queues the saving moment when a save succeeds', () => {
    const catalog = promptCatalog({
      id: 'pause-or-save',
      trigger: { moment: 'pause-hub' },
      surfaces: ['pause', 'overworld'],
    });
    const idle = overworldState();
    expect(
      selectTutorialPrompt(idle, catalog, { surface: 'overworld' }),
    ).toBeNull();
    const saved = handleAppCommand(
      idle,
      {
        type: 'internal.writeSucceeded',
        slotId: 'slot-1',
        snapshot: idle.save!,
        purpose: 'save',
        snapshotId: 'slot-1:1',
      },
      {},
    ).state;
    expect(saved.tutorialTriggers).toEqual([{ moment: 'pause-hub' }]);
    expect(
      selectTutorialPrompt(saved, catalog, { surface: 'overworld' })?.id,
    ).toBe('pause-or-save');
    const savedAgain = handleAppCommand(
      saved,
      {
        type: 'internal.writeSucceeded',
        slotId: 'slot-1',
        snapshot: idle.save!,
        purpose: 'save',
        snapshotId: 'slot-1:2',
      },
      {},
    ).state;
    expect(savedAgain.tutorialTriggers).toEqual([{ moment: 'pause-hub' }]);
    const paused = overworldState({
      screen: 'pause',
      menuStack: ['pause'],
    });
    expect(
      selectTutorialPrompt(paused, catalog, { surface: 'pause' })?.id,
    ).toBe('pause-or-save');
  });

  it('shows battle prompts and requires a held Ball for the catching prompt', () => {
    const catalog = testTutorialCatalog();
    const battle = { kind: 'wild' } as NonNullable<AppState['battle']>;
    const inBattle: AppState = { ...overworldState(), battle };
    expect(
      selectTutorialPrompt(inBattle, catalog, { surface: 'battle' })?.id,
    ).toBe('fixture-battle');

    const catchingOnly: TutorialPromptCatalog = {
      prompts: catalog.prompts.filter(
        (entry) => entry.trigger.moment === 'catching',
      ),
    };
    expect(
      selectTutorialPrompt(inBattle, catchingOnly, { surface: 'battle' }),
    ).toBeNull();
    expect(
      selectTutorialPrompt(inBattle, catchingOnly, {
        surface: 'battle',
        holdingBall: true,
      })?.id,
    ).toBe('fixture-catching');
  });

  it('hides prompts when tutorials are globally skipped and restores them on reset', () => {
    const catalog = testTutorialCatalog();
    const state = overworldState();
    const skipped: AppState = {
      ...state,
      deviceSettings: updateDeviceTutorials(state.deviceSettings, {
        enabled: false,
      }),
    };
    expect(selectTutorialPrompt(skipped, catalog)).toBeNull();

    const restored: AppState = {
      ...skipped,
      deviceSettings: resetDeviceTutorials(skipped.deviceSettings),
    };
    expect(
      selectTutorialPrompt(restored, catalog, { surface: 'overworld' })?.id,
    ).toBe('fixture-first-control');
  });

  it('dismisses one prompt individually, writes the device-level id, and advances to the next matching prompt', () => {
    const state = overworldState();
    const catalog: TutorialPromptCatalog = {
      prompts: [
        promptCatalog({
          id: 'first',
          trigger: { moment: 'first-control' },
        }).prompts[0]!,
        promptCatalog({
          id: 'second',
          trigger: { moment: 'first-control' },
        }).prompts[0]!,
      ],
    };
    const first = selectTutorialPrompt(state, catalog);
    expect(first?.id).toBe('first');

    const outcome = handleAppCommand(
      state,
      { type: 'tutorial.dismiss', promptId: 'first' },
      {},
    );
    expect(outcome.state.deviceSettings.tutorials.dismissed).toEqual(['first']);
    expect(outcome.state.save).toBe(state.save);
    expect(outcome.effects).toEqual([
      {
        type: 'device.writeSettings',
        settings: outcome.state.deviceSettings,
      },
    ]);
    expect(selectTutorialPrompt(outcome.state, catalog)?.id).toBe('second');

    const repeated = handleAppCommand(
      outcome.state,
      { type: 'tutorial.dismiss', promptId: 'first' },
      {},
    );
    expect(repeated.effects).toEqual([]);
    expect(repeated.state.deviceSettings.tutorials.dismissed).toEqual([
      'first',
    ]);
  });

  it('matches field-task site and earned triggers by task and step and hides them during dialogue', () => {
    const surface: TutorialSurface = 'overworld';
    const siteTrigger = {
      moment: 'field-ability' as const,
      fieldTaskStage: 'site' as const,
      fieldTaskId: 'bike-dash',
      fieldTaskStepId: 'crank-pin',
    };
    const state = overworldState();
    const triggered = handleAppCommand(
      state,
      { type: 'internal.tutorialTrigger', trigger: siteTrigger },
      {},
    ).state;
    expect(triggered.tutorialTriggers).toEqual([siteTrigger]);
    expect(
      handleAppCommand(
        triggered,
        { type: 'internal.tutorialTrigger', trigger: siteTrigger },
        {},
      ).state.tutorialTriggers,
    ).toEqual([siteTrigger]);

    const catalog: TutorialPromptCatalog = {
      prompts: [
        promptCatalog({
          id: 'concept',
          trigger: { moment: 'field-ability', fieldTaskStage: 'site' },
        }).prompts[0]!,
        promptCatalog({
          id: 'bike-site',
          trigger: {
            moment: 'field-ability',
            fieldTaskStage: 'site',
            fieldTaskId: 'bike-dash',
          },
        }).prompts[0]!,
        promptCatalog({
          id: 'climb-site',
          trigger: {
            moment: 'field-ability',
            fieldTaskStage: 'site',
            fieldTaskId: 'climb',
          },
        }).prompts[0]!,
        promptCatalog({
          id: 'bike-earned',
          trigger: {
            moment: 'field-ability',
            fieldTaskStage: 'earned',
            fieldTaskId: 'bike-dash',
          },
        }).prompts[0]!,
      ],
    };
    expect(selectTutorialPrompt(triggered, catalog, { surface })?.id).toBe(
      'concept',
    );
    const conceptDismissed = handleAppCommand(
      triggered,
      { type: 'tutorial.dismiss', promptId: 'concept' },
      {},
    ).state;
    expect(
      selectTutorialPrompt(conceptDismissed, catalog, { surface })?.id,
    ).toBe('bike-site');
    const siteDismissed = handleAppCommand(
      conceptDismissed,
      { type: 'tutorial.dismiss', promptId: 'bike-site' },
      {},
    ).state;
    expect(selectTutorialPrompt(siteDismissed, catalog, { surface })).toBeNull();

    const earned = handleAppCommand(
      siteDismissed,
      {
        type: 'internal.tutorialTrigger',
        trigger: { ...siteTrigger, fieldTaskStage: 'earned' },
      },
      {},
    ).state;
    expect(selectTutorialPrompt(earned, catalog, { surface })?.id).toBe(
      'bike-earned',
    );

    const talking: AppState = {
      ...earned,
      dialogue: {} as NonNullable<AppState['dialogue']>,
    };
    expect(selectTutorialPrompt(talking, catalog, { surface })).toBeNull();
  });

  it('limits prompts to their own context and exposes healing and evolution moments', () => {
    const catalog = testTutorialCatalog();
    const state = overworldState();
    expect(
      selectTutorialPrompt(state, catalog, { surface: 'healing' }),
    ).toBeNull();

    const healing: AppState = { ...state, screen: 'healing' };
    expect(
      selectTutorialPrompt(healing, catalog, { surface: 'healing' })?.id,
    ).toBe('fixture-healing');

    const evolution: AppState = {
      ...state,
      evolution: {} as NonNullable<AppState['evolution']>,
    };
    expect(
      selectTutorialPrompt(evolution, catalog, { surface: 'evolution' })?.id,
    ).toBe('fixture-evolution');
  });

  it('does not show a prompt while the player is not in free control and clears event triggers on title', () => {
    const catalog = testTutorialCatalog();
    const state = overworldState();
    expect(
      selectTutorialPrompt(
        {
          ...state,
          world: { ...state.world!, transitioning: true },
        },
        catalog,
      ),
    ).toBeNull();
    expect(
      selectTutorialPrompt(
        {
          ...state,
          blockers: ['battle'],
        },
        catalog,
      ),
    ).toBeNull();
    expect(
      selectTutorialPrompt(
        {
          ...state,
          messageLog: { ...state.messageLog, open: true },
        },
        catalog,
      ),
    ).toBeNull();

    const triggered = handleAppCommand(
      state,
      {
        type: 'internal.tutorialTrigger',
        trigger: {
          moment: 'field-ability',
          fieldTaskStage: 'site',
          fieldTaskId: 'bike-dash',
        },
      },
      {},
    ).state;
    expect(triggered.tutorialTriggers).toHaveLength(1);
    const titled = handleAppCommand(triggered, { type: 'title.open' }, {});
    expect(titled.state.tutorialTriggers).toEqual([]);
  });
});

describe('first-hour prompt action labels', () => {
  it('resolves action tokens from the current primary bindings when a prompt is selected', () => {
    let state = overworldState();
    const initial = selectTutorialPrompt(state, FIRST_HOUR_TUTORIAL_CATALOG, {
      surface: 'overworld',
    });
    expect(initial?.id).toBe('first-hour-move-interact');
    expect(initial?.body).toContain('Move with W, A, S, and D');
    expect(initial?.body).toContain('hold Left Shift to move faster');
    expect(initial?.body).toContain('press E to talk');
    expect(initial?.body).not.toMatch(/[{}]/);

    const remaps = [
      ['interact', 'KeyF'],
      ['menu', 'KeyQ'],
      ['move-up', 'KeyI'],
      ['run', 'ControlLeft'],
    ] as const;
    for (const [action, code] of remaps) {
      state = handleAppCommand(
        state,
        {
          type: 'settings.setControlBinding',
          action,
          slot: 'primary',
          code,
        },
        {},
      ).state;
    }

    const remapped = selectTutorialPrompt(state, FIRST_HOUR_TUTORIAL_CATALOG, {
      surface: 'overworld',
    });
    expect(remapped?.body).toContain('Move with I, A, S, and D');
    expect(remapped?.body).toContain('hold Left Ctrl to move faster');
    expect(remapped?.body).toContain('press F to talk');
    expect(remapped?.body).not.toContain('press E to talk');
    expect(remapped?.body).not.toMatch(/[{}]/);

    const paused: AppState = {
      ...state,
      screen: 'pause',
      menuStack: ['pause'],
    };
    const pausePrompt = selectTutorialPrompt(paused, FIRST_HOUR_TUTORIAL_CATALOG, {
      surface: 'pause',
    });
    expect(pausePrompt?.id).toBe('first-hour-pause-save');
    expect(pausePrompt?.body).toContain('Open the pause hub with Q');
    expect(pausePrompt?.body).not.toMatch(/[{}]/);
  });

  it('restores the default action labels for the next selection after resetting controls', () => {
    let state = overworldState();
    state = handleAppCommand(
      state,
      {
        type: 'settings.setControlBinding',
        action: 'interact',
        slot: 'primary',
        code: 'KeyF',
      },
      {},
    ).state;
    expect(
      selectTutorialPrompt(state, FIRST_HOUR_TUTORIAL_CATALOG, {
        surface: 'overworld',
      })?.body,
    ).toContain('press F to talk');

    state = handleAppCommand(state, { type: 'settings.resetControls' }, {}).state;
    const restored = selectTutorialPrompt(state, FIRST_HOUR_TUTORIAL_CATALOG, {
      surface: 'overworld',
    });
    expect(restored?.body).toContain('press E to talk');
    expect(restored?.body).not.toContain('press F to talk');
  });

  it('leaves token-free fixture prompt text unchanged', () => {
    const prompt = selectTutorialPrompt(
      overworldState(),
      testTutorialCatalog(),
      { surface: 'overworld' },
    );
    expect(prompt?.title).toBe('Moving around');
    expect(prompt?.body).toBe(
      'Walk with WASD or the arrow keys, and press E to interact.',
    );
  });
});

describe('first-control prompt location gate', () => {
  it('offers the first-hour prompt only inside Hearthplain Starter Town', () => {
    const catalog = catalogWithIds('first-hour-move-interact');
    const inTown = overworldState();
    expect(
      selectTutorialPrompt(inTown, catalog, { surface: 'overworld' })?.id,
    ).toBe('first-hour-move-interact');

    const otherSubArea = overworldState({
      world: { ...inTown.world!, subAreaId: 'starter-archive' },
    });
    expect(
      selectTutorialPrompt(otherSubArea, catalog, { surface: 'overworld' }),
    ).toBeNull();

    const otherZone = overworldState({
      world: { ...inTown.world!, zoneId: 'glimmerwood' },
    });
    expect(
      selectTutorialPrompt(otherZone, catalog, { surface: 'overworld' }),
    ).toBeNull();
  });
});

describe('guided first catch prompts', () => {
  it('offers guidance in a wild battle holding a Ball and advances to the guide on accept', () => {
    const catalog = FIRST_HOUR_TUTORIAL_CATALOG;
    const initial = wildBattleState();
    expect(
      selectTutorialPrompt(initial, catalog, {
        surface: 'battle',
        holdingBall: true,
      })?.id,
    ).toBe('first-hour-battle');
    const battling = handleAppCommand(
      initial,
      { type: 'tutorial.dismiss', promptId: 'first-hour-battle' },
      {},
    ).state;

    const offer = selectTutorialPrompt(battling, catalog, {
      surface: 'battle',
      holdingBall: true,
    });
    expect(offer?.id).toBe('first-hour-catch-offer');
    expect(offer?.accept).toEqual({ label: 'Accept' });
    expect(offer?.dismissAlso).toEqual(['first-hour-catch-guide']);

    const accepted = handleAppCommand(
      battling,
      { type: 'tutorial.dismiss', promptId: 'first-hour-catch-offer' },
      {},
    );
    expect(accepted.state.save).toBe(battling.save);
    expect(accepted.state.battle).toBe(battling.battle);
    expect(accepted.effects).toEqual([
      { type: 'device.writeSettings', settings: accepted.state.deviceSettings },
    ]);
    expect(accepted.state.deviceSettings.tutorials.dismissed).toEqual([
      'first-hour-battle',
      'first-hour-catch-offer',
    ]);
    const guide = selectTutorialPrompt(accepted.state, catalog, {
      surface: 'battle',
      holdingBall: true,
    });
    expect(guide?.id).toBe('first-hour-catch-guide');
    expect(guide?.accept).toBeUndefined();
  });

  it('declines the offer and its guide in one atomic device write and restores them on reset', () => {
    const catalog = FIRST_HOUR_TUTORIAL_CATALOG;
    const initial = wildBattleState();
    const battling = handleAppCommand(
      initial,
      { type: 'tutorial.dismiss', promptId: 'first-hour-battle' },
      {},
    ).state;

    const declined = handleAppCommand(
      battling,
      {
        type: 'tutorial.dismiss',
        promptId: 'first-hour-catch-offer',
        alsoPromptIds: ['first-hour-catch-guide'],
      },
      {},
    );
    expect(declined.state.save).toBe(battling.save);
    expect(declined.state.battle).toBe(battling.battle);
    expect(declined.effects).toEqual([
      { type: 'device.writeSettings', settings: declined.state.deviceSettings },
    ]);
    expect(declined.state.deviceSettings.tutorials.dismissed).toEqual([
      'first-hour-battle',
      'first-hour-catch-offer',
      'first-hour-catch-guide',
    ]);
    expect(
      selectTutorialPrompt(declined.state, catalog, {
        surface: 'battle',
        holdingBall: true,
      }),
    ).toBeNull();

    // Repeating the same decline is idempotent and writes nothing.
    const repeated = handleAppCommand(
      declined.state,
      {
        type: 'tutorial.dismiss',
        promptId: 'first-hour-catch-offer',
        alsoPromptIds: ['first-hour-catch-guide'],
      },
      {},
    );
    expect(repeated.effects).toEqual([]);

    const reset = handleAppCommand(
      declined.state,
      { type: 'settings.resetTutorials' },
      {},
    ).state;
    expect(reset.deviceSettings.tutorials.dismissed).toEqual([]);
    const battedAgain = handleAppCommand(
      reset,
      { type: 'tutorial.dismiss', promptId: 'first-hour-battle' },
      {},
    ).state;
    expect(
      selectTutorialPrompt(battedAgain, catalog, {
        surface: 'battle',
        holdingBall: true,
      })?.id,
    ).toBe('first-hour-catch-offer');
  });

  it('leaves the ordinary battle throw path untouched after accepting the guide', () => {
    const initial = wildBattleState();
    let state = handleAppCommand(
      initial,
      { type: 'tutorial.dismiss', promptId: 'first-hour-battle' },
      {},
    ).state;
    state = handleAppCommand(
      state,
      { type: 'tutorial.dismiss', promptId: 'first-hour-catch-offer' },
      {},
    ).state;

    const thrown = handleAppCommand(
      state,
      { type: 'battle.throwBall', ballId: 'poke-ball' },
      {},
    );
    expect(thrown.state.save).toBe(state.save);
    expect(thrown.state.battle).toBe(state.battle);
    expect(thrown.effects).toEqual([
      { type: 'battle.act', action: { type: 'catch', ballId: 'poke-ball' } },
    ]);
  });
});

describe('first-hour prompt families: triggers and suppression', () => {
  it('shows movement and interaction only under free overworld control', () => {
    const catalog = catalogWithIds('first-hour-move-interact');
    const state = overworldState();
    expect(
      selectTutorialPrompt(state, catalog, { surface: 'overworld' })?.id,
    ).toBe('first-hour-move-interact');

    const suppressed: readonly AppState[] = [
      { ...state, screen: 'party', menuStack: ['party'] },
      { ...state, dialogue: {} as NonNullable<AppState['dialogue']> },
      {
        ...state,
        battle: { kind: 'wild' } as NonNullable<AppState['battle']>,
      },
      { ...state, world: { ...state.world!, transitioning: true } },
      { ...state, blockers: ['battle'] },
      { ...state, messageLog: { ...state.messageLog, open: true } },
    ];
    for (const candidate of suppressed) {
      expect(
        selectTutorialPrompt(candidate, catalog, { surface: 'overworld' }),
      ).toBeNull();
    }
  });

  it('shows pause-hub and saving on pause-open and after a successful save, waiting for free control', () => {
    const catalog = catalogWithIds('first-hour-pause-save');
    const idle = overworldState();
    expect(
      selectTutorialPrompt(idle, catalog, { surface: 'overworld' }),
    ).toBeNull();

    const paused: AppState = {
      ...idle,
      screen: 'pause',
      menuStack: ['pause'],
    };
    expect(
      selectTutorialPrompt(paused, catalog, { surface: 'pause' })?.id,
    ).toBe('first-hour-pause-save');
    expect(
      selectTutorialPrompt(paused, catalog, { surface: 'overworld' })?.id,
    ).toBe('first-hour-pause-save');

    const saved = handleAppCommand(
      idle,
      {
        type: 'internal.writeSucceeded',
        slotId: 'slot-1',
        snapshot: idle.save!,
        purpose: 'save',
        snapshotId: 'slot-1:1',
      },
      {},
    ).state;
    expect(saved.tutorialTriggers).toEqual([{ moment: 'pause-hub' }]);
    expect(
      selectTutorialPrompt(saved, catalog, { surface: 'overworld' })?.id,
    ).toBe('first-hour-pause-save');
    const talking: AppState = {
      ...saved,
      dialogue: {} as NonNullable<AppState['dialogue']>,
    };
    expect(
      selectTutorialPrompt(talking, catalog, { surface: 'overworld' }),
    ).toBeNull();
    // The queued prompt is not lost; it returns once free control does.
    expect(
      selectTutorialPrompt(saved, catalog, { surface: 'overworld' })?.id,
    ).toBe('first-hour-pause-save');
  });

  it('shows the battle callout for wild and trainer battles only', () => {
    const catalog = catalogWithIds('first-hour-battle');
    const wild = wildBattleState();
    expect(
      selectTutorialPrompt(wild, catalog, { surface: 'battle' })?.id,
    ).toBe('first-hour-battle');
    const trainer: AppState = {
      ...wild,
      battle: { ...wild.battle!, kind: 'trainer' },
    };
    expect(
      selectTutorialPrompt(trainer, catalog, { surface: 'battle' })?.id,
    ).toBe('first-hour-battle');
    expect(
      selectTutorialPrompt(overworldState(), catalog, { surface: 'battle' }),
    ).toBeNull();
  });

  it('suppresses catching prompts without a Ball or outside wild battles', () => {
    const catalog = catalogWithIds(
      'first-hour-catch-offer',
      'first-hour-catch-guide',
    );
    const wild = wildBattleState();
    expect(
      selectTutorialPrompt(wild, catalog, {
        surface: 'battle',
        holdingBall: false,
      }),
    ).toBeNull();
    expect(
      selectTutorialPrompt(wild, catalog, {
        surface: 'battle',
        holdingBall: true,
      })?.id,
    ).toBe('first-hour-catch-offer');

    const trainer: AppState = {
      ...wild,
      battle: { ...wild.battle!, kind: 'trainer' },
    };
    expect(
      selectTutorialPrompt(trainer, catalog, {
        surface: 'battle',
        holdingBall: true,
      }),
    ).toBeNull();
  });

  it('shows healing and rest only on the healing surface or service', () => {
    const catalog = catalogWithIds('first-hour-healing');
    const state = overworldState();
    expect(
      selectTutorialPrompt(state, catalog, { surface: 'healing' }),
    ).toBeNull();
    const healing: AppState = { ...state, screen: 'healing' };
    expect(
      selectTutorialPrompt(healing, catalog, { surface: 'healing' })?.id,
    ).toBe('first-hour-healing');
    const service: AppState = {
      ...state,
      service: {
        kind: 'healing',
        point: {
          zoneId: 'hearthplain',
          subAreaId: 'starter-town',
          anchorId: 'healing-1',
          label: 'Healing point',
          objectId: 'healing-1',
          siteKind: 'healing',
          field: false,
        },
      },
    };
    expect(
      selectTutorialPrompt(service, catalog, { surface: 'healing' })?.id,
    ).toBe('first-hour-healing');
    expect(
      selectTutorialPrompt(state, catalog, { surface: 'overworld' }),
    ).toBeNull();
  });

  it('offers the field-ability concept once, then each task site and earned notice', () => {
    const catalog = FIRST_HOUR_TUTORIAL_CATALOG;
    let state = handleAppCommand(
      overworldState(),
      { type: 'tutorial.dismiss', promptId: 'first-hour-move-interact' },
      {},
    ).state;
    const site = (taskId: string) => ({
      moment: 'field-ability' as const,
      fieldTaskStage: 'site' as const,
      fieldTaskId: taskId,
      fieldTaskStepId: 'not-an-authored-step',
    });
    const earned = (taskId: string) => ({
      ...site(taskId),
      fieldTaskStage: 'earned' as const,
    });

    state = handleAppCommand(
      state,
      {
        type: 'internal.tutorialTrigger',
        trigger: site(FIELD_ABILITY_IDS[0]),
      },
      {},
    ).state;
    expect(
      selectTutorialPrompt(state, catalog, { surface: 'overworld' })?.id,
    ).toBe('first-hour-field-ability-concept');
    state = handleAppCommand(
      state,
      {
        type: 'tutorial.dismiss',
        promptId: 'first-hour-field-ability-concept',
      },
      {},
    ).state;

    for (const abilityId of FIELD_ABILITY_IDS) {
      state = handleAppCommand(
        state,
        { type: 'internal.tutorialTrigger', trigger: site(abilityId) },
        {},
      ).state;
      expect(
        selectTutorialPrompt(state, catalog, { surface: 'overworld' })?.id,
        `site prompt for ${abilityId}`,
      ).toBe(`first-hour-field-ability-${abilityId}-site`);
      state = handleAppCommand(
        state,
        {
          type: 'tutorial.dismiss',
          promptId: `first-hour-field-ability-${abilityId}-site`,
        },
        {},
      ).state;

      state = handleAppCommand(
        state,
        { type: 'internal.tutorialTrigger', trigger: earned(abilityId) },
        {},
      ).state;
      expect(
        selectTutorialPrompt(state, catalog, { surface: 'overworld' })?.id,
        `earned prompt for ${abilityId}`,
      ).toBe(`first-hour-field-ability-${abilityId}-earned`);
      state = handleAppCommand(
        state,
        {
          type: 'tutorial.dismiss',
          promptId: `first-hour-field-ability-${abilityId}-earned`,
        },
        {},
      ).state;
    }
    expect(
      selectTutorialPrompt(state, catalog, { surface: 'overworld' }),
    ).toBeNull();
  });

  it('hides queued field-ability prompts during dialogue and clears them on title', () => {
    const catalog = catalogWithIds(
      'first-hour-field-ability-concept',
      ...FIELD_ABILITY_IDS.map(
        (abilityId) => `first-hour-field-ability-${abilityId}-site`,
      ),
    );
    const triggered = handleAppCommand(
      overworldState(),
      {
        type: 'internal.tutorialTrigger',
        trigger: {
          moment: 'field-ability',
          fieldTaskStage: 'site',
          fieldTaskId: 'bike-dash',
          fieldTaskStepId: 'not-an-authored-step',
        },
      },
      {},
    ).state;
    expect(
      selectTutorialPrompt(triggered, catalog, { surface: 'overworld' })?.id,
    ).toBe('first-hour-field-ability-concept');

    const talking: AppState = {
      ...triggered,
      dialogue: {} as NonNullable<AppState['dialogue']>,
    };
    expect(
      selectTutorialPrompt(talking, catalog, { surface: 'overworld' }),
    ).toBeNull();

    const titled = handleAppCommand(
      triggered,
      { type: 'title.open' },
      {},
    ).state;
    expect(titled.tutorialTriggers).toEqual([]);
  });

  it('shows evolution only while an evolution is active or pending', () => {
    const catalog = catalogWithIds('first-hour-evolution');
    const state = overworldState();
    expect(
      selectTutorialPrompt(state, catalog, { surface: 'evolution' }),
    ).toBeNull();
    const active: AppState = {
      ...state,
      evolution: {} as NonNullable<AppState['evolution']>,
    };
    expect(
      selectTutorialPrompt(active, catalog, { surface: 'evolution' })?.id,
    ).toBe('first-hour-evolution');
    const pending: AppState = {
      ...state,
      pendingEvolution: {} as NonNullable<AppState['pendingEvolution']>,
    };
    expect(
      selectTutorialPrompt(pending, catalog, { surface: 'evolution' })?.id,
    ).toBe('first-hour-evolution');
    expect(
      selectTutorialPrompt(state, catalog, { surface: 'overworld' }),
    ).toBeNull();
  });

  it('suppresses the production catalog globally and after an individual dismissal', () => {
    const state = overworldState();
    expect(
      selectTutorialPrompt(state, FIRST_HOUR_TUTORIAL_CATALOG, {
        surface: 'overworld',
      })?.id,
    ).toBe('first-hour-move-interact');

    const skipped: AppState = {
      ...state,
      deviceSettings: updateDeviceTutorials(state.deviceSettings, {
        enabled: false,
      }),
    };
    expect(
      selectTutorialPrompt(skipped, FIRST_HOUR_TUTORIAL_CATALOG, {
        surface: 'overworld',
      }),
    ).toBeNull();

    const dismissed = handleAppCommand(
      state,
      { type: 'tutorial.dismiss', promptId: 'first-hour-move-interact' },
      {},
    ).state;
    expect(
      selectTutorialPrompt(dismissed, FIRST_HOUR_TUTORIAL_CATALOG, {
        surface: 'overworld',
      }),
    ).toBeNull();
  });
});

describe('tutorial state stays device-level', () => {
  it('adds no save field and no new autosave trigger', () => {
    const snapshot = gameSnapshot();
    const { checksum: _checksum, ...body } = snapshot;
    expect(saveSnapshotBodyV2Schema.safeParse(body).success).toBe(true);
    expect(
      saveSnapshotBodyV2Schema.safeParse({
        ...body,
        tutorials: { enabled: true, dismissed: [] },
      }).success,
    ).toBe(false);
    expect(
      saveSnapshotBodyV2Schema.safeParse({
        ...body,
        tutorialTriggers: [],
      }).success,
    ).toBe(false);
    expect('tutorials' in snapshot).toBe(false);
    expect('tutorialTriggers' in snapshot).toBe(false);
    expect(SAVE_AUTOSAVE_TRIGGERS).toEqual([
      'zone-transition',
      'battle-end',
      'healing-rest',
      'unique-acquisition',
      'evolution',
      'key-item-pickup',
      'quest-beat',
      'gym-league-milestone',
      'tab-hidden',
    ]);
  });

  it('never changes the save or emits a save effect for tutorial events', () => {
    const state = wildBattleState();
    const events = [
      handleAppCommand(
        state,
        {
          type: 'internal.tutorialTrigger',
          trigger: { moment: 'pause-hub' },
        },
        {},
      ),
      handleAppCommand(
        state,
        { type: 'tutorial.dismiss', promptId: 'first-hour-move-interact' },
        {},
      ),
      handleAppCommand(
        state,
        {
          type: 'tutorial.dismiss',
          promptId: 'first-hour-catch-offer',
          alsoPromptIds: ['first-hour-catch-guide'],
        },
        {},
      ),
      handleAppCommand(
        state,
        { type: 'settings.setTutorials', patch: { enabled: false } },
        {},
      ),
      handleAppCommand(
        state,
        { type: 'settings.resetTutorials' },
        {},
      ),
    ];
    for (const outcome of events) {
      expect(outcome.state.save).toBe(state.save);
      for (const effect of outcome.effects) {
        expect(effect.type.startsWith('save.')).toBe(false);
      }
    }
  });
});
