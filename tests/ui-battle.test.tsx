// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import {
  BattleView,
  UI_STRINGS,
} from '@pokeworld/adapters/browser';
import {
  FIRST_HOUR_TUTORIAL_CATALOG,
  buildBattleBeats,
  createInitialAppState,
  type AppCommand,
  type AppState,
  type AudioService,
  type BattleCatalog,
  type BattleRuntimeState,
  type TutorialPromptCatalog,
} from '@pokeworld/application';
import {
  createBattle,
  type BattleState,
  type GameContent,
} from '@pokeworld/core';
import {
  buildGameBattleContent,
  battleSideFromInstances,
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';
import {
  constantRng,
  makeBattleInit,
  makeCombatant,
  makeSide,
} from './support/battle-fixtures';
import { testMenuCatalog } from './support/menu-catalog';

const content: GameContent = testGameContent();
const battleContent = buildGameBattleContent(undefined, content);
const playerInstance = gameInstance(content, {
  id: 'player-1',
  speciesId: 'species-a',
  level: 5,
  moves: [{ moveId: 'move-a' }, { moveId: 'move-b' }],
});
const snapshot = gameSnapshot({
  party: [playerInstance],
  bag: {
    items: [
      { itemId: 'poke-ball', quantity: 2 },
      { itemId: 'potion', quantity: 1 },
    ],
    keyItems: [],
    tms: [],
  },
});
const assets: BattleCatalog = {
  contentVersion: 'test',
  sprites: { 'species-a': 'a.png', 'species-b': 'b.png', 'species-g': 'g.png' },
  backSprites: {
    'species-a': 'a-back.png',
    'species-b': 'b-back.png',
    'species-g': 'g-back.png',
  },
  animatedSprites: { 'species-b': 'b-animated.gif' },
  ballSprites: { 'poke-ball': 'ball.png' },
  backdropUrl: 'backdrop.png',
  battlePanelUrl: 'battle-panel.png',
  typeBadges: { normal: 'type.png' },
  statusBadges: { brn: 'status.png' },
};

function battleState(options: {
  readonly trainer?: boolean;
  readonly phase?: BattleState['phase'];
  readonly shiftTarget?: string;
} = {}): BattleState {
  const init = makeBattleInit({
    kind: options.trainer === true ? 'trainer' : 'wild',
    player: battleSideFromInstances([playerInstance], battleContent),
    opponent: makeSide(
      [
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'species-b',
          level: 5,
          abilityId: 'ability-a',
          natureId: 'adamant',
          moves: [{ moveId: 'move-a' }],
        }),
      ],
      options.trainer === true
        ? { trainerName: 'Trainer', trainerKind: 'regular' }
        : {},
    ),
  });
  const created = createBattle(init, battleContent, constantRng(1));
  return {
    ...created.state,
    ...(options.phase === undefined ? {} : { phase: options.phase }),
    ...(options.shiftTarget === undefined
      ? {}
      : {
          shiftPrompt: {
            targetPartyIndex: 0,
            targetName: options.shiftTarget,
          },
        }),
  };
}

function runtimeFor(
  state: BattleState,
  overrides: Partial<BattleRuntimeState> = {},
): BattleRuntimeState {
  return {
    battleId: 'battle-1',
    kind: 'wild',
    spawnId: 'wild-1',
    backdrop: 'grassland',
    opponentSpeciesId: 'species-b',
    opponentFormKey: 'species-b',
    state,
    beats: [],
    eventId: 1,
    reward: null,
    finished: false,
    ...overrides,
  };
}

function appState(
  battle: BattleRuntimeState,
  overrides: Partial<AppState> = {},
): AppState {
  return {
    ...createInitialAppState(),
    phase: 'overworld',
    screen: 'overworld',
    activeSlotId: 'slot-1',
    save: snapshot,
    battle,
    busy: false,
    ...overrides,
  };
}

function recordingAudio(): AudioService & {
  readonly sfx: ReturnType<typeof vi.fn>;
  readonly cries: ReturnType<typeof vi.fn>;
} {
  const sfx = vi.fn(async () => undefined);
  const cries = vi.fn(async () => undefined);
  return {
    unlocked: true,
    isSuspended: () => false,
    getMix: () => ({ music: 0.7, sfx: 0.8, cries: 0.7, muted: false }),
    setMix: () => undefined,
    unlock: async () => undefined,
    suspend: async () => undefined,
    resume: async () => undefined,
    playMusic: async () => undefined,
    stopMusic: async () => undefined,
    currentMusicId: () => null,
    playStinger: async () => undefined,
    playSfx: sfx,
    playCry: cries,
    playAmbience: async () => undefined,
    stopAmbience: async () => undefined,
    preloadSfx: async () => undefined,
    dispose: () => undefined,
    sfx,
    cries,
  };
}

function renderBattle(
  battle: BattleRuntimeState,
  options: {
    readonly overrides?: Partial<AppState>;
    readonly audio?: AudioService;
    readonly tutorial?: TutorialPromptCatalog;
  } = {},
) {
  const dispatch = vi.fn<(command: AppCommand) => void>();
  const audio = options.audio ?? recordingAudio();
  const view = render(
    <BattleView
      state={appState(battle, options.overrides)}
      dispatch={dispatch}
      game={content}
      menu={testMenuCatalog()}
      battleAssets={assets}
      audio={audio}
      {...(options.tutorial === undefined ? {} : { tutorial: options.tutorial })}
    />,
  );
  return { ...view, dispatch, audio };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('battle command UI', () => {
  it('applies the content-resolved T0 battle frame to the battle shell', () => {
    const { container } = renderBattle(runtimeFor(battleState()));
    const battle = container.querySelector<HTMLElement>('.pw-battle');
    expect(battle?.dataset.skin).toBe('t0');
    expect(battle?.style.getPropertyValue('--pw-panel-url')).toContain(
      'battle-panel.png',
    );
  });

  it('renders the opponent front from the animated slot with a static fallback', () => {
    const { container } = renderBattle(runtimeFor(battleState()));
    expect(
      container
        .querySelector('[data-battle-opponent-art-animated="true"]')
        ?.getAttribute('src'),
    ).toBe('b-animated.gif');
    expect(
      container
        .querySelector('[data-battle-opponent-art-fallback="true"]')
        ?.getAttribute('src'),
    ).toBe('b.png');
    expect(
      container.querySelector('.pw-battle-token--opponent'),
    ).toBeNull();
  });

  it('keeps the static opponent front under the reduced-motion setting', () => {
    const base = appState(runtimeFor(battleState()));
    const { container } = renderBattle(runtimeFor(battleState()), {
      overrides: {
        deviceSettings: {
          ...base.deviceSettings,
          accessibility: {
            ...base.deviceSettings.accessibility,
            reducedMotion: true,
          },
        },
      },
    });
    expect(
      container.querySelector('[data-battle-opponent-art-animated="true"]'),
    ).toBeNull();
    expect(
      container
        .querySelector('[data-battle-opponent-art-fallback="true"]')
        ?.getAttribute('src'),
    ).toBe('b.png');
  });

  it('renders the 2x2 command panel, focuses Fight, and navigates with the keyboard', () => {
    const { dispatch } = renderBattle(runtimeFor(battleState()));
    const fight = screen.getByRole('button', {
      name: UI_STRINGS.battle.commands.fight,
    });
    const bag = screen.getByRole('button', {
      name: UI_STRINGS.battle.commands.bag,
    });
    const party = screen.getByRole('button', {
      name: UI_STRINGS.battle.commands.party,
    });
    const run = screen.getByRole('button', {
      name: UI_STRINGS.battle.commands.run,
    });
    expect([fight, bag, party, run]).toHaveLength(4);
    expect(document.activeElement).toBe(fight);
    fireEvent.keyDown(fight, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(bag);
    fireEvent.keyDown(bag, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(run);
    fireEvent.keyDown(run, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(bag);
    fireEvent.keyDown(bag, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(fight);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('opens the move grid with PP and type badges, then dispatches a move', () => {
    const { dispatch } = renderBattle(runtimeFor(battleState()));
    fireEvent.click(
      screen.getByRole('button', { name: UI_STRINGS.battle.commands.fight }),
    );
    const moveA = screen.getByRole('button', { name: /Move A/ });
    expect(moveA.getAttribute('data-battle-move')).toBe('move-a');
    expect(moveA.textContent).toContain('PP 35/35');
    expect(moveA.textContent).toContain('Normal');
    expect(screen.getByRole('button', { name: UI_STRINGS.back })).not.toBeNull();
    fireEvent.click(moveA);
    expect(dispatch).toHaveBeenCalledWith({
      type: 'battle.useMove',
      moveId: 'move-a',
    });
  });

  it('explains a disabled move with zero PP in visible text', () => {
    const state = battleState();
    const noPp: BattleState = {
      ...state,
      player: {
        ...state.player,
        party: state.player.party.map((combatant) => ({
          ...combatant,
          moves: combatant.moves.map((slot) => ({ ...slot, pp: 0 })),
        })),
      },
    };
    renderBattle(runtimeFor(noPp));
    fireEvent.click(
      screen.getByRole('button', { name: UI_STRINGS.battle.commands.fight }),
    );
    const move = screen.getByRole('button', {
      name: /Move A/,
    }) as HTMLButtonElement;
    expect(move.disabled).toBe(true);
    expect(screen.getByText(UI_STRINGS.battle.noPp)).toBeTruthy();
    expect(move.getAttribute('aria-describedby')).toBe('pw-battle-no-pp');
  });

  it('unwinds the move grid with Escape and opens the Bag and Party screens with Back', () => {
    const { dispatch } = renderBattle(runtimeFor(battleState()));
    fireEvent.click(
      screen.getByRole('button', { name: UI_STRINGS.battle.commands.fight }),
    );
    expect(screen.getByRole('button', { name: /Move A/ })).not.toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      screen.getByRole('button', { name: UI_STRINGS.battle.commands.fight }),
    ).not.toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: UI_STRINGS.battle.commands.bag }),
    );
    const ball = screen.getByRole('button', { name: /Poké Ball|Poke Ball/ });
    fireEvent.click(ball);
    expect(dispatch).toHaveBeenCalledWith({
      type: 'battle.throwBall',
      ballId: 'poke-ball',
    });
    fireEvent.click(
      screen.getByRole('button', { name: UI_STRINGS.battle.commands.party }),
    );
    expect(
      document.querySelector('[data-battle-party-list="true"]'),
    ).not.toBeNull();
  });

  it('offers Bag target selection for a consumable item', () => {
    const { dispatch } = renderBattle(runtimeFor(battleState()));
    fireEvent.click(
      screen.getByRole('button', { name: UI_STRINGS.battle.commands.bag }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Potion/ }));
    expect(screen.getByText(/Use Potion on/)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Species A/ }));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'battle.useItem',
      itemId: 'potion',
      targetPartyIndex: 0,
    });
  });

  it('never offers pause, Save, or Settings in battle', () => {
    renderBattle(runtimeFor(battleState()));
    expect(screen.queryByRole('button', { name: /Save/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Settings/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Pause/i })).toBeNull();
  });

  it('disables Run outside wild and unique encounters and explains why', () => {
    renderBattle(
      runtimeFor(battleState({ trainer: true }), { kind: 'trainer' }),
    );
    expect(
      (screen.getByRole('button', {
        name: UI_STRINGS.battle.commands.run,
      }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText(UI_STRINGS.battle.runUnavailable)).not.toBeNull();
  });

  it('does not offer balls in a trainer battle bag, while keeping healing items', () => {
    renderBattle(
      runtimeFor(battleState({ trainer: true }), { kind: 'trainer' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: UI_STRINGS.battle.commands.bag }),
    );
    expect(screen.queryByRole('button', { name: /Poké Ball|Poke Ball/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Potion/ })).not.toBeNull();
    expect(
      document.querySelector('[data-battle-bag-item="poke-ball"]'),
    ).toBeNull();
    expect(
      document.querySelector('[data-battle-bag-item="potion"]'),
    ).not.toBeNull();
  });
});

describe('battle HUD, message stream, and log', () => {
  it('shows both HUD cards, the player HP number, EXP bar, status badge, and move PP', () => {
    const state = battleState();
    const damaged: BattleState = {
      ...state,
      player: {
        ...state.player,
        party: state.player.party.map((combatant) => ({
          ...combatant,
          hp: 3,
          status: 'brn' as const,
        })),
      },
    };
    renderBattle(runtimeFor(damaged));
    const playerCard = document.querySelector('[data-hud="player"]');
    const opponentCard = document.querySelector('[data-hud="opponent"]');
    expect(playerCard?.getAttribute('data-hp')).toBe('3');
    expect(playerCard?.textContent).toContain('3/');
    expect(playerCard?.textContent).toContain('BRN');
    expect(playerCard?.querySelector('[data-status="brn"]')).not.toBeNull();
    expect(opponentCard?.textContent ?? '').not.toMatch(/\d+\/\d+/);
    expect(screen.getByRole('progressbar', { name: /Species A EXP/ })).not.toBeNull();
    expect(screen.getAllByText('Lv. 5').length).toBeGreaterThan(0);
  });

  it('appends battle messages to the Message Log under the Battle kind and opens the log', () => {
    const state = battleState();
    const beats = buildBattleBeats(
      [
        {
          kind: 'move-used',
          side: 'player',
          moveId: 'move-a',
          moveName: 'Move A',
          message: 'Species A used Move A!',
        },
      ],
      { state, content: battleContent, reducedMotion: false },
    );
    const { dispatch } = renderBattle(runtimeFor(state, { beats }));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'messageLog.append',
      kind: 'battle',
      text: 'Species A used Move A!',
    });
    fireEvent.click(
      screen.getByRole('button', { name: UI_STRINGS.battle.messageLog }),
    );
    expect(dispatch).toHaveBeenCalledWith({ type: 'messageLog.open' });
  });

  it('completes typewriter text, jumps animation, and advances on skip input', () => {
    const state = battleState();
    const beats = buildBattleBeats(
      [
        {
          kind: 'move-used',
          side: 'player',
          moveId: 'move-a',
          moveName: 'Move A',
          message: 'Species A used Move A!',
        },
      ],
      { state, content: battleContent, reducedMotion: false },
    );
    const { dispatch } = renderBattle(runtimeFor(state, { beats }));
    const message = document.querySelector('[data-battle-message="true"]');
    if (message === null) throw new Error('No battle message box.');
    expect(document.querySelector('[data-battle-command="fight"]')).toBeNull();
    // First click completes the typewriter.
    fireEvent.click(message);
    expect(message.textContent).toContain('Species A used Move A!');
    expect(document.querySelector('[data-battle-command="fight"]')).toBeNull();
    // Second click jumps the still-running animation; the beat is not done yet.
    fireEvent.click(message);
    expect(document.querySelector('[data-battle-command="fight"]')).toBeNull();
    // Third click advances past the beat to the command menu.
    fireEvent.click(message);
    expect(
      screen.getByRole('button', { name: UI_STRINGS.battle.commands.fight }),
    ).not.toBeNull();
    expect(dispatch).toHaveBeenCalledWith({
      type: 'messageLog.append',
      kind: 'battle',
      text: 'Species A used Move A!',
    });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('advances a message-less readout beat after the move message', async () => {
    const state = battleState();
    const beats = buildBattleBeats(
      [
        {
          kind: 'move-used',
          side: 'player',
          moveId: 'move-a',
          moveName: 'Move A',
          message: 'Species A used Move A!',
        },
        {
          kind: 'pp-spent',
          side: 'player',
          moveId: 'move-a',
          pp: 9,
          maxPp: 10,
        },
      ],
      { state, content: battleContent, reducedMotion: false },
    );
    renderBattle(runtimeFor(state, { beats }));
    const message = document.querySelector('[data-battle-message="true"]');
    if (message === null) throw new Error('No battle message box.');
    // Complete the message, finish its animation, and advance to the PP beat.
    fireEvent.click(message);
    fireEvent.click(message);
    fireEvent.click(message);
    // The PP beat has no message or animation and must not require a second
    // decision from the player: it vanishes and the command menu appears.
    expect(
      await screen.findByRole('button', {
        name: UI_STRINGS.battle.commands.fight,
      }),
    ).not.toBeNull();
  });

  it('plays beat SFX and cries through the audio service', () => {
    const audio = recordingAudio();
    const state = battleState();
    const beats = buildBattleBeats(
      [
        {
          kind: 'sent-out',
          side: 'opponent',
          instanceId: 'opponent-1',
          name: 'Species B',
          speciesId: 'species-b',
          formKey: 'species-b',
          message: 'The opposing trainer sent out Species B!',
        },
      ],
      { state, content: battleContent, reducedMotion: false },
    );
    renderBattle(runtimeFor(state, { beats }), { audio });
    expect(audio.cries).toHaveBeenCalledWith('species-b');
  });
});

describe('battle prompts and catch sequence', () => {
  it('offers the guided first catch inside battle with Accept and an atomic Dismiss', () => {
    const base = createInitialAppState();
    const overrides: Partial<AppState> = {
      deviceSettings: {
        ...base.deviceSettings,
        tutorials: {
          enabled: true,
          dismissed: ['first-hour-battle'],
        },
      },
    };
    const { dispatch } = renderBattle(runtimeFor(battleState()), {
      overrides,
      tutorial: FIRST_HOUR_TUTORIAL_CATALOG,
    });

    const offer = screen.getByRole('note', { name: 'Tutorial' });
    expect(offer.getAttribute('data-tutorial-id')).toBe(
      'first-hour-catch-offer',
    );
    expect(within(offer).getByText('Try a guided first catch?')).toBeTruthy();
    expect(within(offer).getByText(/normal Generation IX rule/)).toBeTruthy();
    expect(within(offer).getByText(/never guaranteed/)).toBeTruthy();

    fireEvent.click(
      within(offer).getByRole('button', {
        name: 'Accept tutorial: Try a guided first catch?',
      }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'tutorial.dismiss',
      promptId: 'first-hour-catch-offer',
    });

    fireEvent.click(
      within(offer).getByRole('button', {
        name: 'Dismiss tutorial: Try a guided first catch?',
      }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'tutorial.dismiss',
      promptId: 'first-hour-catch-offer',
      alsoPromptIds: ['first-hour-catch-guide'],
    });
  });

  it('shows the reveal-only catch guide after the offer, with no Accept control', () => {
    const base = createInitialAppState();
    const overrides: Partial<AppState> = {
      deviceSettings: {
        ...base.deviceSettings,
        tutorials: {
          enabled: true,
          dismissed: ['first-hour-battle', 'first-hour-catch-offer'],
        },
      },
    };
    renderBattle(runtimeFor(battleState()), {
      overrides,
      tutorial: FIRST_HOUR_TUTORIAL_CATALOG,
    });
    const guide = screen.getByRole('note', { name: 'Tutorial' });
    expect(guide.getAttribute('data-tutorial-id')).toBe(
      'first-hour-catch-guide',
    );
    expect(
      within(guide).queryByRole('button', { name: /^Accept/ }),
    ).toBeNull();
    expect(
      within(guide).getByRole('button', {
        name: 'Dismiss tutorial: Weaken, then throw a Poké Ball',
      }),
    ).toBeTruthy();
  });

  it('shows the Shift prompt with Yes focused by default and Esc selecting No', () => {
    const state = battleState({ phase: 'shift-prompt', shiftTarget: 'Species B' });
    const { dispatch } = renderBattle(runtimeFor(state));
    expect(screen.getByText('Shift to Species B?')).not.toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: UI_STRINGS.battle.yes }),
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'battle.shift', accept: false });
    fireEvent.click(screen.getByRole('button', { name: UI_STRINGS.battle.no }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'battle.shift', accept: false });
    fireEvent.click(screen.getByRole('button', { name: UI_STRINGS.battle.yes }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'battle.shift', accept: true });
  });

  it('stops auto-advance at the Shift prompt instead of choosing for the player', () => {
    vi.useFakeTimers();
    const state = battleState({ phase: 'shift-prompt', shiftTarget: 'Species B' });
    const beats = buildBattleBeats(
      [
        {
          kind: 'shift-prompt',
          targetPartyIndex: 0,
          name: 'Species B',
          message: 'Shift to Species B?',
        },
      ],
      { state, content: battleContent, reducedMotion: true },
    );
    const { dispatch } = renderBattle(runtimeFor(state, { beats }), {
      overrides: {
        deviceSettings: {
          ...createInitialAppState().deviceSettings,
          dialogue: {
            textSpeed: 'instant',
            autoAdvance: 'fast',
          },
          accessibility: {
            ...createInitialAppState().deviceSettings.accessibility,
            reducedMotion: true,
          },
        },
      },
    });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(
      screen.getByRole('button', { name: UI_STRINGS.battle.yes }),
    ).not.toBeNull();
    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'battle.shift' }),
    );
  });

  it('renders catch shakes as pips and, under reduced motion, as text too', () => {
    const state = battleState();
    const beats = buildBattleBeats(
      [
        { kind: 'catch-shakes', shakes: 3, checks: [true, true, true] },
        {
          kind: 'catch-succeeded',
          side: 'player',
          targetName: 'Species B',
          speciesId: 'species-b',
          ballId: 'poke-ball',
          message: 'Gotcha! Species B was caught!',
        },
      ],
      { state, content: battleContent, reducedMotion: true },
    );
    renderBattle(runtimeFor(state, { beats }), {
      overrides: {
        deviceSettings: {
          ...createInitialAppState().deviceSettings,
          dialogue: {
            textSpeed: 'instant',
            autoAdvance: 'off',
          },
          accessibility: {
            ...createInitialAppState().deviceSettings.accessibility,
            reducedMotion: true,
          },
        },
      },
    });
    const pips = document.querySelectorAll('.pw-battle-pip');
    expect(pips).toHaveLength(3);
    expect(
      [...pips].every((pip) => pip.getAttribute('data-filled') === 'true'),
    ).toBe(true);
    expect(screen.getByText('Shakes: 3')).not.toBeNull();
    expect(
      document.querySelector('[data-fx-kind="catch"]'),
    ).not.toBeNull();
  });

  it('keeps the catch-shake count available to assistive tech with motion on', () => {
    const state = battleState();
    const beats = buildBattleBeats(
      [
        { kind: 'catch-shakes', shakes: 2, checks: [false, false] },
        {
          kind: 'catch-succeeded',
          side: 'player',
          targetName: 'Species B',
          speciesId: 'species-b',
          ballId: 'poke-ball',
          message: 'Gotcha! Species B was caught!',
        },
      ],
      { state, content: battleContent, reducedMotion: false },
    );
    renderBattle(runtimeFor(state, { beats }));
    expect(document.querySelectorAll('.pw-battle-pip')).toHaveLength(3);
    expect(screen.getByText('Shakes: 2')).toBeTruthy();
  });

  it('shows the move-learning prompt and dispatches learn and decline decisions', () => {
    const state = battleState();
    const moveLearn: BattleRuntimeState['reward'] = {
      pendingMoveLearn: {
        instanceId: 'player-1',
        level: 6,
        moveId: 'move-b',
        knownMoves: playerInstance.moves,
        move: content.progression.moves['move-b']!,
      },
      lines: [],
      resultBeats: [],
      acquisition: null,
      deferredEvolutionCheck: false,
      leveledInstanceIds: [],
    };
    const { dispatch } = renderBattle(
      runtimeFor(state, { reward: moveLearn }),
    );
    expect(screen.getByText(/Learn Move B\?/)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Forget Move A/ }));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'battle.resolveMoveLearn',
      action: 'learn',
      moveId: 'move-a',
    });
    fireEvent.click(
      screen.getByRole('button', { name: UI_STRINGS.battle.dontLearn }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'battle.resolveMoveLearn',
      action: 'decline',
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'battle.resolveMoveLearn',
      action: 'decline',
    });
    expect(dispatch).toHaveBeenCalledTimes(3);
  });
});
