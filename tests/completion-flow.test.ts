import { describe, expect, it } from 'vitest';
import {
  createInitialAppState,
  handleAppCommand,
  type AppState,
} from '@pokeworld/application';
import {
  COMPLETION_MARK_IDS,
  recordLeagueChampionVictory,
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
    expect(closed.state.save).toBeNull();
    expect(closed.effects).toEqual([]);
  });

  it('re-offers the shared credits when a new mark is acknowledged after credits were seen', () => {
    const next = handleAppCommand(
      overworldState({ save: saveWith(['champion'], true) }),
      {
        type: 'internal.gameplaySnapshot',
        snapshot: saveWith(['champion', 'pokedex-complete'], true),
      },
    );
    expect(next.state.screen).toBe('certificate');
    expect(next.state.menuStack).toEqual(['certificate']);
    expect(next.state.completionOffer).toBe(true);

    const dismissed = handleAppCommand(next.state, {
      type: 'completion.leave',
    });
    expect(dismissed.state.screen).toBe('overworld');
    expect(dismissed.state.completionOffer).toBe(false);
    expect(dismissed.state.save?.completion).toEqual({
      marks: ['champion', 'pokedex-complete'],
      creditsSeen: true,
    });
    expect(dismissed.effects).toEqual([]);
  });

  it('does not re-offer credits or re-acknowledge marks merely by loading a save', () => {
    const loaded = overworldState({
      save: saveWith(['champion', 'pokedex-complete'], true),
    });
    expect(loaded.completionAck).toBeNull();
    expect(loaded.completionOffer).toBe(false);
    const checked = handleAppCommand(loaded, {
      type: 'internal.completionCheck',
    });
    expect(checked.state.screen).toBe('overworld');
    expect(checked.state.completionAck).toBeNull();
    expect(checked.state.completionOffer).toBe(false);
    expect(checked.effects).toEqual([]);
  });

  it('never locks or ends the save after a certificate or credits acknowledgement', () => {
    const state = overworldState({
      save: saveWith([...COMPLETION_MARK_IDS], true),
    });
    const certificate = handleAppCommand(
      { ...state, screen: 'certificate', menuStack: ['certificate'] },
      { type: 'completion.leave' },
    );
    expect(certificate.state.phase).toBe('overworld');
    expect(certificate.state.blockers).toEqual([]);
    expect(certificate.state.save).not.toBeNull();
    const resumed = handleAppCommand(certificate.state, {
      type: 'menu.open',
    });
    expect(resumed.state.screen).toBe('pause');
    expect(resumed.state.save?.completion.marks).toEqual([
      ...COMPLETION_MARK_IDS,
    ]);
  });

  it('acknowledges the Champion mark from the League victory and the Renewed Bargain mark from the main quest', () => {
    const before = overworldState({ save: saveWith([], false) });
    const champion = handleAppCommand(before, {
      type: 'internal.gameplaySnapshot',
      snapshot: recordLeagueChampionVictory(before.save!),
    });
    expect(champion.state.screen).toBe('certificate');
    expect(champion.state.save?.completion.marks).toEqual(['champion']);
    expect(champion.state.save?.progress.league.championDefeated).toBe(true);
    expect(champion.state.completionOffer).toBe(true);

    const renewed = handleAppCommand(overworldState(), {
      type: 'internal.interactionEffects',
      effects: [{ setCompletionMark: 'renewed-bargain' }],
    });
    const presented = handleAppCommand(renewed.state, {
      type: 'internal.completionCheck',
    });
    expect(presented.state.screen).toBe('certificate');
    expect(presented.state.save?.completion.marks).toEqual([
      'renewed-bargain',
    ]);
    expect(presented.state.completionOffer).toBe(true);
  });
});
