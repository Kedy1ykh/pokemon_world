import { describe, expect, it } from 'vitest';
import {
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
