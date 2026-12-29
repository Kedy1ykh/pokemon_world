// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  OverworldView,
  SystemBox,
} from '@pokeworld/adapters/browser';
import {
  createInitialAppState,
  normalizeControlBindings,
  type AppState,
  type ControlBindings,
} from '@pokeworld/application';
import { testCommittedSnapshot } from './support/snapshots';
import { testWorld, testWorldRuntime } from './support/world-fixtures';

vi.mock('../packages/adapters/src/scenes/overworld-scene', () => ({
  OVERWORLD_SCENE_KEY: 'overworld',
  createOverworldGame: () => ({
    scene: {
      getScene: () => ({ applyState: () => undefined }),
    },
    events: { once: () => undefined, off: () => undefined },
    destroy: () => undefined,
  }),
}));

afterEach(cleanup);

function overworldState(controls: ControlBindings): AppState {
  const base = createInitialAppState();
  return {
    ...base,
    phase: 'overworld',
    screen: 'overworld',
    save: testCommittedSnapshot('Ash'),
    world: testWorldRuntime(),
    interaction: { objectId: 'npc-1', kind: 'npc', label: 'Talk' },
    deviceSettings: { ...base.deviceSettings, controls },
  };
}

describe('binding-aware prompts', () => {
  it('keeps a persistent save-failed status in the overworld HUD', () => {
    const state: AppState = {
      ...overworldState(normalizeControlBindings({})),
      saveStatus: 'failed',
    };
    render(
      <OverworldView
        state={state}
        dispatch={() => undefined}
        world={testWorld().catalog}
      />,
    );
    expect(screen.getByText('Save failed — open Save')).toBeTruthy();
  });

  it('shows the zone-entry banner with the current zone and level band', () => {
    render(
      <OverworldView
        state={overworldState(normalizeControlBindings({}))}
        dispatch={() => undefined}
        world={testWorld().catalog}
      />,
    );
    const banner = document.querySelector('.pw-zone-banner');
    expect(banner?.textContent).toContain('Hearthplain');
    expect(banner?.getAttribute('role')).toBe('status');
  });

  it('shows Saved briefly and then clears it', () => {
    vi.useFakeTimers();
    try {
      const state: AppState = {
        ...overworldState(normalizeControlBindings({})),
        saveStatus: 'saved',
      };
      render(
        <OverworldView
          state={state}
          dispatch={() => undefined}
          world={testWorld().catalog}
        />,
      );
      expect(screen.getByText('Saved.')).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(2100);
      });
      expect(screen.queryByText('Saved.')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the current primary interact and menu bindings and follows remapping', () => {
    const world = testWorld().catalog;
    const first = normalizeControlBindings({
      interact: { primary: 'KeyF', alternate: null },
      menu: { primary: 'KeyP', alternate: null },
    });
    const view = render(
      <OverworldView
        state={overworldState(first)}
        dispatch={() => undefined}
        world={world}
      />,
    );
    expect(screen.getByText(/F\s+Talk/)).toBeTruthy();
    const menu = screen.getByRole('button', { name: /Menu/ });
    expect(menu.textContent).toContain('(P)');
    expect(menu.getAttribute('aria-keyshortcuts')).toBe('P Escape');

    const remapped = normalizeControlBindings({
      interact: { primary: 'KeyT', alternate: 'KeyE' },
      menu: { primary: 'KeyO', alternate: null },
    });
    view.rerender(
      <OverworldView
        state={overworldState(remapped)}
        dispatch={() => undefined}
        world={world}
      />,
    );
    expect(screen.getByText(/T\s+Talk/)).toBeTruthy();
    const remappedMenu = screen.getByRole('button', { name: /Menu/ });
    expect(remappedMenu.textContent).toContain('(O)');
    expect(remappedMenu.getAttribute('aria-keyshortcuts')).toBe('O Escape');
  });

  it('shows the current primary confirm binding in the system box hint', () => {
    const state = overworldState(
      normalizeControlBindings({
        confirm: { primary: 'KeyZ', alternate: 'Space' },
      }),
    );
    render(
      <SystemBox
        state={state}
        lines={['A system line.']}
        index={0}
        label="Progress"
        kind="progress"
        onAdvance={() => undefined}
      />,
    );
    expect(screen.getByText('Z to continue')).toBeTruthy();
  });

  it('keeps Enter as a fixed continue alias when Confirm is remapped', () => {
    const remapped = overworldState(
      normalizeControlBindings({
        confirm: { primary: 'KeyZ', alternate: null },
      }),
    );
    const state: AppState = {
      ...remapped,
      deviceSettings: {
        ...remapped.deviceSettings,
        dialogue: {
          ...remapped.deviceSettings.dialogue,
          textSpeed: 'instant',
        },
      },
    };
    let advanced = 0;
    render(
      <SystemBox
        state={state}
        lines={['A system line.']}
        index={0}
        label="Progress"
        kind="progress"
        onAdvance={() => {
          advanced += 1;
        }}
      />,
    );
    fireEvent.keyDown(document, { key: 'Enter', code: 'Enter' });
    expect(advanced).toBe(1);
    fireEvent.keyDown(document, { key: 'z', code: 'KeyZ' });
    expect(advanced).toBe(2);
  });
});
