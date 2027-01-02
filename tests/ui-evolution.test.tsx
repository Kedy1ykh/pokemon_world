// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import {
  EvolutionView,
  ProgressBox,
  UI_STRINGS,
} from '@pokeworld/adapters/browser';
import type {
  AppCommand,
  AppState,
  BattleCatalog,
  EvolutionRuntimeState,
  EvolutionSceneState,
} from '@pokeworld/application';
import { createInitialAppState } from '@pokeworld/application';
import type { EvolutionOffer } from '@pokeworld/core';

const assets: BattleCatalog = {
  contentVersion: 'test',
  sprites: {
    'species-a': 'a.png',
    'species-b': 'b.png',
    'species-c': 'c.png',
  },
  backSprites: {
    'species-a': 'a-back.png',
    'species-b': 'b-back.png',
    'species-c': 'c-back.png',
  },
  animatedSprites: {
    'species-a': 'a-animated.gif',
    'species-b': 'b-animated.gif',
    'species-c': 'c-animated.gif',
  },
  ballSprites: {},
  backdropUrl: null,
  battlePanelUrl: null,
  typeBadges: {},
  statusBadges: {},
};

function offer(overrides: Partial<EvolutionOffer> = {}): EvolutionOffer {
  return {
    instanceId: 'member',
    sourceFormKey: 'species-a',
    instanceName: 'Mochi',
    available: true,
    options: [
      {
        outcomeId: 'evo-a-b',
        targetFormKey: 'species-b',
        targetSpeciesId: 'species-b',
        targetName: 'Species B',
        disabled: false,
        disabledReason: null,
      },
    ],
    ...overrides,
  };
}

function branchedOffer(): EvolutionOffer {
  return offer({
    options: [
      {
        outcomeId: 'evo-a-b',
        targetFormKey: 'species-b',
        targetSpeciesId: 'species-b',
        targetName: 'Species B',
        disabled: false,
        disabledReason: null,
      },
      {
        outcomeId: 'evo-a-c',
        targetFormKey: 'species-c',
        targetSpeciesId: 'species-c',
        targetName: 'Species C',
        disabled: false,
        disabledReason: null,
      },
      {
        outcomeId: 'evo-filled',
        targetFormKey: 'unique-b',
        targetSpeciesId: 'unique-b',
        targetName: 'Unique B',
        disabled: true,
        disabledReason: 'unique-slot-filled',
      },
    ],
  });
}

function appState(
  evolution: EvolutionRuntimeState,
  reducedMotion = false,
): AppState {
  const base = createInitialAppState();
  return {
    ...base,
    evolution,
    deviceSettings: {
      ...base.deviceSettings,
      dialogue: {
        textSpeed: 'instant',
        autoAdvance: 'off',
      },
      accessibility: {
        ...base.deviceSettings.accessibility,
        reducedMotion,
      },
    },
  };
}

function confirmState(
  evolutionOffer: EvolutionOffer = offer(),
  selectedOutcomeId: string | null =
    evolutionOffer.options.find((option) => !option.disabled)?.outcomeId ??
    null,
): EvolutionRuntimeState {
  return {
    offers: [evolutionOffer],
    index: 0,
    selectedOutcomeId,
    scene: null,
    refusal: null,
  };
}

function sceneState(
  overrides: Partial<EvolutionSceneState> = {},
): EvolutionRuntimeState {
  return {
    offers: [offer()],
    index: 0,
    selectedOutcomeId: 'evo-a-b',
    refusal: null,
    scene: {
      beat: 1,
      outcomeId: 'evo-a-b',
      instanceId: 'member',
      sourceFormKey: 'species-a',
      targetFormKey: 'species-b',
      targetName: 'Species B',
      instanceName: 'Mochi',
      startCaption: 'What? Mochi is evolving!',
      endCaption: 'Mochi evolved into Species B!',
      revealRequested: false,
      committed: false,
      uniqueSlotFilled: false,
      companions: [],
      done: false,
      skipRequested: false,
      ...overrides,
    },
  };
}

function renderEvolution(
  evolution: EvolutionRuntimeState,
  options: { readonly reducedMotion?: boolean } = {},
) {
  const dispatch = vi.fn<(command: AppCommand) => void>();
  const view = render(
    <EvolutionView
      state={appState(evolution, options.reducedMotion ?? false)}
      dispatch={dispatch}
      battleAssets={assets}
    />,
  );
  return { ...view, dispatch };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('evolution confirmation modal', () => {
  it('shows current/target sprites and names, defaults focus to Cancel, and cancels with Escape', () => {
    const { dispatch } = renderEvolution(confirmState());
    expect(
      screen.getByRole('dialog', { name: /Mochi is ready to evolve/ }),
    ).not.toBeNull();
    expect(
      screen.getByText(UI_STRINGS.evolution.ready('Mochi')),
    ).not.toBeNull();
    expect(
      screen.getByText(UI_STRINGS.evolution.confirmTarget('Species B')),
    ).not.toBeNull();
    expect(screen.getByAltText('Mochi sprite').getAttribute('src')).toBe(
      'a.png',
    );
    expect(screen.getByAltText('Species B sprite').getAttribute('src')).toBe(
      'b.png',
    );
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    const evolve = screen.getByRole('button', { name: 'Evolve' });
    expect(document.activeElement).toBe(cancel);
    fireEvent.click(evolve);
    expect(dispatch).toHaveBeenCalledWith({ type: 'evolution.confirm' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'evolution.cancel' });
  });

  it('lists eligible branches, shows the disabled reason, and selects explicitly', () => {
    const { dispatch } = renderEvolution(confirmState(branchedOffer()));
    expect(screen.getByText(UI_STRINGS.evolution.choose)).not.toBeNull();
    const disabled = screen.getByRole('button', { name: /Unique B/ });
    expect((disabled as HTMLButtonElement).disabled).toBe(true);
    expect(disabled.textContent).toContain(
      UI_STRINGS.evolution.disabledReasons['unique-slot-filled'],
    );
    fireEvent.click(screen.getByRole('button', { name: /Species C/ }));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'evolution.select',
      outcomeId: 'evo-a-c',
    });
    fireEvent.click(disabled);
    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'evolution.select', outcomeId: 'evo-filled' }),
    );
  });

  it('shows the selected branch target and keeps focus inside the dialog', () => {
    renderEvolution(confirmState(branchedOffer(), 'evo-a-c'));
    expect(
      screen.getByText(UI_STRINGS.evolution.confirmTarget('Species C')),
    ).not.toBeNull();
    expect(screen.getByAltText('Species C sprite').getAttribute('src')).toBe(
      'c.png',
    );
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    cancel.focus();
    fireEvent.keyDown(cancel, { key: 'Tab' });
    expect(document.activeElement).not.toBe(document.body);
    expect(
      screen.getByRole('dialog', { name: /Mochi is ready to evolve/ }).contains(
        document.activeElement,
      ),
    ).toBe(true);
    fireEvent.keyDown(document.activeElement!, {
      key: 'Tab',
      shiftKey: true,
    });
    expect(
      screen.getByRole('dialog', { name: /Mochi is ready to evolve/ }).contains(
        document.activeElement,
      ),
    ).toBe(true);
  });
});

describe('evolution scene', () => {
  it('shows the old sprite and start caption, and confirms with Enter', () => {
    const { dispatch } = renderEvolution(sceneState());
    const scene = document.querySelector('[data-evolution-scene="true"]');
    expect(scene?.getAttribute('data-beat')).toBe('1');
    expect(screen.getByAltText('Mochi sprite').getAttribute('src')).toBe(
      'a.png',
    );
    expect(
      document.querySelector('[data-evolution-caption="true"]')?.textContent,
    ).toBe('What? Mochi is evolving!');
    expect(document.activeElement).toBe(scene);
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(dispatch).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'evolution.advance' });
  });

  it('shows the evolved sprite and end caption at beat 3 and skips with Esc', () => {
    const { dispatch } = renderEvolution(
      sceneState({ beat: 3, revealRequested: true }),
    );
    expect(
      document.querySelector('[data-evolution-scene="true"]')?.getAttribute(
        'data-beat',
      ),
    ).toBe('3');
    expect(screen.getByAltText('Species B sprite').getAttribute('src')).toBe(
      'b.png',
    );
    expect(
      document.querySelector('[data-evolution-caption="true"]')?.textContent,
    ).toBe('Mochi evolved into Species B!');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'evolution.skip' });
    fireEvent.keyDown(document, { key: 'Backspace' });
    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it('uses the static reduced-motion mapping: no animation wait and the cut beat advances', () => {
    vi.useFakeTimers();
    const { dispatch } = renderEvolution(sceneState(), { reducedMotion: true });
    expect(
      document
        .querySelector('[data-evolution-scene="true"]')
        ?.getAttribute('data-reduced-motion'),
    ).toBe('true');
    fireEvent.click(document.querySelector('[data-evolution-scene="true"]')!);
    expect(dispatch).toHaveBeenCalledWith({ type: 'evolution.advance' });

    cleanup();
    const cut = renderEvolution(sceneState({ beat: 2 }), {
      reducedMotion: true,
    });
    act(() => {
      vi.runAllTimers();
    });
    expect(cut.dispatch).toHaveBeenCalledWith({ type: 'evolution.advance' });
  });

  it('waits for the default beat timing and lets confirm jump the animation', () => {
    vi.useFakeTimers();
    const { dispatch } = renderEvolution(
      sceneState(),
      { reducedMotion: false },
    );
    fireEvent.click(document.querySelector('[data-evolution-scene="true"]')!);
    expect(dispatch).not.toHaveBeenCalled();
    fireEvent.click(document.querySelector('[data-evolution-scene="true"]')!);
    expect(dispatch).toHaveBeenCalledWith({ type: 'evolution.advance' });
    expect(dispatch).toHaveBeenCalledTimes(1);
    fireEvent.click(document.querySelector('[data-evolution-scene="true"]')!);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});

describe('post-battle GBA system box', () => {
  it('renders a Progress line without a speaker tab and advances on confirm', () => {
    const dispatch = vi.fn<(command: AppCommand) => void>();
    const base = createInitialAppState();
    const state: AppState = {
      ...base,
      progressBox: {
        lines: ['Mochi grew to Lv. 6!', 'Mochi learned Move D!'],
        index: 1,
      },
      deviceSettings: {
        ...base.deviceSettings,
        dialogue: {
          textSpeed: 'instant',
          autoAdvance: 'off',
        },
        accessibility: {
          ...base.deviceSettings.accessibility,
          reducedMotion: false,
        },
      },
    };
    render(<ProgressBox state={state} dispatch={dispatch} />);
    expect(
      document.querySelector('[data-system-box="progress"]'),
    ).not.toBeNull();
    expect(screen.queryByText('Progress')).toBeNull();
    expect(
      document.querySelector('[data-system-text="true"]')?.textContent,
    ).toBe('Mochi learned Move D!');
    fireEvent.click(document.querySelector('[data-system-box="progress"]')!);
    expect(dispatch).toHaveBeenCalledWith({ type: 'progress.advance' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('shows an evolution refusal line with the Progress label and dismisses with Escape', () => {
    const { dispatch } = renderEvolution({
      offers: [offer()],
      index: 0,
      selectedOutcomeId: 'evo-a-b',
      scene: null,
      refusal: {
        outcomeId: 'evo-a-b',
        text: "Mochi can't evolve because you already have Species B.",
      },
    });
    expect(
      document.querySelector('[data-system-box="refusal"]'),
    ).not.toBeNull();
    expect(
      document.querySelector('[data-system-text="true"]')?.textContent,
    ).toBe("Mochi can't evolve because you already have Species B.");
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'evolution.advance' });
  });
});
