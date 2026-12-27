import { describe, expect, it } from 'vitest';
import {
  createInitialAppState,
  handleAppCommand,
  type AppState,
} from '@pokeworld/application';
import {
  replaceSaveBody,
  setSaveLocation,
  type CompletionMarkId,
  type SaveSnapshot,
} from '@pokeworld/core';
import { testCommittedSnapshot } from './support/snapshots';
import { testWorldRuntime } from './support/world-fixtures';

function saveWith(
  marks: readonly CompletionMarkId[],
  creditsSeen: boolean,
): SaveSnapshot {
  const base = setSaveLocation(testCommittedSnapshot(), {
    zoneId: 'hearthplain',
    subAreaId: 'starter-town',
    anchorId: 'town-start',
  });
  return replaceSaveBody(base, {
    completion: { marks: [...marks], creditsSeen },
  });
}

function overworldState(overrides: Partial<AppState> = {}): AppState {
  return {
    ...createInitialAppState(),
    phase: 'overworld',
    screen: 'overworld',
    save: saveWith([], false),
    activeSlotId: 'slot-1',
    world: testWorldRuntime(),
    ...overrides,
  };
}

describe('completion acknowledgement flow', () => {
  it('queues an acknowledgement when an effect sets a completion mark', () => {
    const result = handleAppCommand(overworldState(), {
      type: 'internal.interactionEffects',
      effects: [{ setCompletionMark: 'champion' }],
    });
    expect(result.state.save?.completion.marks).toEqual(['champion']);
    expect(result.state.completionAck).toEqual(['champion']);
    expect(result.state.screen).toBe('overworld');
    expect(result.effects).toEqual([
      { type: 'save.autosave', trigger: 'quest-beat' },
    ]);
  });

  it('opens the certificate as a completion acknowledgement only when the beat is safe', () => {
    const queued = handleAppCommand(overworldState(), {
      type: 'internal.interactionEffects',
      effects: [{ setCompletionMark: 'champion' }],
    }).state;
    const presented = handleAppCommand(queued, {
      type: 'internal.completionCheck',
    });
    expect(presented.state.screen).toBe('certificate');
    expect(presented.state.menuStack).toEqual(['certificate']);
    expect(presented.state.completionAck).toBeNull();
    expect(presented.state.save?.completion.marks).toEqual(['champion']);

    const busy = handleAppCommand(
      { ...queued, busy: true },
      { type: 'internal.completionCheck' },
    );
    expect(busy.state.screen).toBe('overworld');
    expect(busy.state.completionAck).toEqual(['champion']);
  });

  it('acknowledges a mark added by an in-world snapshot and detects it once', () => {
    const state = overworldState();
    const next = handleAppCommand(state, {
      type: 'internal.gameplaySnapshot',
      snapshot: saveWith(['renewed-bargain'], false),
    });
    expect(next.state.screen).toBe('certificate');
    expect(next.state.completionAck).toBeNull();

    const again = handleAppCommand(next.state, {
      type: 'internal.completionCheck',
    });
    expect(again.state.screen).toBe('certificate');
    expect(again.state.completionAck).toBeNull();

    const unchanged = handleAppCommand(overworldState(), {
      type: 'internal.gameplaySnapshot',
      snapshot: saveWith([], false),
    });
    expect(unchanged.state.screen).toBe('overworld');
  });

  it('marks credits seen when the certificate credits offer is dismissed', () => {
    const result = handleAppCommand(
      overworldState({
        screen: 'certificate',
        menuStack: ['certificate'],
        save: saveWith(['champion'], false),
      }),
      { type: 'completion.leave' },
    );
    expect(result.state.save?.completion).toEqual({
      marks: ['champion'],
      creditsSeen: true,
    });
    expect(result.state.screen).toBe('overworld');
    expect(result.state.menuStack).toEqual([]);
    expect(result.effects).toEqual([{ type: 'save.writeCurrent' }]);
  });

  it('does not rewrite credits-seen for an already-seen or empty certificate', () => {
    const seen = handleAppCommand(
      overworldState({
        screen: 'certificate',
        menuStack: ['certificate'],
        save: saveWith(['champion'], true),
      }),
      { type: 'completion.leave' },
    );
    expect(seen.effects).toEqual([]);
    expect(seen.state.save?.completion.creditsSeen).toBe(true);

    const empty = handleAppCommand(
      overworldState({
        screen: 'certificate',
        menuStack: ['certificate'],
        save: saveWith([], false),
      }),
      { type: 'completion.leave' },
    );
    expect(empty.effects).toEqual([]);
    expect(empty.state.save?.completion.creditsSeen).toBe(false);
  });

  it('offers credits from the certificate and marks them seen on close', () => {
    const opened = handleAppCommand(
      overworldState({
        screen: 'certificate',
        menuStack: ['certificate'],
        save: saveWith(['champion'], false),
      }),
      { type: 'menu.openScreen', screen: 'credits' },
    );
    expect(opened.state.screen).toBe('credits');
    expect(opened.state.menuStack).toEqual(['certificate', 'credits']);

    const closed = handleAppCommand(opened.state, { type: 'completion.leave' });
    expect(closed.state.screen).toBe('certificate');
    expect(closed.state.menuStack).toEqual(['certificate']);
    expect(closed.state.save?.completion.creditsSeen).toBe(true);
    expect(closed.effects).toEqual([{ type: 'save.writeCurrent' }]);
  });

  it('replays credits from the title without touching a save', () => {
    const title = {
      ...createInitialAppState(),
      phase: 'title' as const,
      screen: 'title' as const,
    };
    const opened = handleAppCommand(title, {
      type: 'menu.openScreen',
      screen: 'credits',
    });
    expect(opened.state.screen).toBe('credits');
    expect(opened.state.menuStack).toEqual(['credits']);
    const closed = handleAppCommand(opened.state, { type: 'completion.leave' });
    expect(closed.state.screen).toBe('title');
    expect(closed.effects).toEqual([]);
  });
});
