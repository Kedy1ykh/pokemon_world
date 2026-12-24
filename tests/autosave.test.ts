import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAutosaveScheduler,
  type AutosaveTrigger,
  type SaveWriteResult,
} from '@pokeworld/application';

const OK: SaveWriteResult = {
  ok: true,
  slotId: 'slot-1',
  snapshotId: 'slot-1:1',
  summary: {
    playerName: 'Player',
    playtimeSeconds: 0,
    caughtCount: 0,
    location: null,
    lastSavedAt: '2026-01-02T03:04:05.000Z',
    completionMarks: [],
    starterPending: false,
    schemaVersion: 1,
    contentVersion: `sha256-${'a'.repeat(64)}`,
  },
};

const FAILED: SaveWriteResult = {
  ok: false,
  slotId: 'slot-1',
  reason: 'quota',
  message: 'quota exceeded',
};

interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('event-driven autosave', () => {
  it('debounces several triggers into one write with the latest reason', async () => {
    vi.useFakeTimers();
    const calls: AutosaveTrigger[] = [];
    const scheduler = createAutosaveScheduler({
      write: async (trigger) => {
        calls.push(trigger);
        return OK;
      },
      debounceMs: 100,
    });
    scheduler.trigger('battle-end');
    scheduler.trigger('quest-beat');
    await vi.advanceTimersByTimeAsync(99);
    expect(calls).toHaveLength(0);
    expect(scheduler.isPending()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    await scheduler.whenIdle();
    expect(calls).toEqual(['quest-beat']);
    expect(scheduler.isPending()).toBe(false);
    expect(scheduler.isWriting()).toBe(false);
  });

  it('keeps one write in flight and coalesces triggers received during it', async () => {
    vi.useFakeTimers();
    const calls: AutosaveTrigger[] = [];
    const pending: Deferred<SaveWriteResult>[] = [];
    const scheduler = createAutosaveScheduler({
      write: (trigger) => {
        calls.push(trigger);
        const next = deferred<SaveWriteResult>();
        pending.push(next);
        return next.promise;
      },
      debounceMs: 100,
    });
    scheduler.trigger('battle-end');
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual(['battle-end']);
    expect(scheduler.isWriting()).toBe(true);

    scheduler.trigger('quest-beat');
    scheduler.trigger('evolution');
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toEqual(['battle-end']);

    pending[0]!.resolve(OK);
    await Promise.resolve();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual(['battle-end', 'evolution']);
    expect(pending).toHaveLength(2);
    pending[1]!.resolve(OK);
    await scheduler.whenIdle();
    expect(scheduler.isPending()).toBe(false);
  });

  it('reports a failed write and retries only on the next trigger, not on its own', async () => {
    vi.useFakeTimers();
    const calls: AutosaveTrigger[] = [];
    let attempt = 0;
    const scheduler = createAutosaveScheduler({
      write: async (trigger) => {
        calls.push(trigger);
        attempt += 1;
        return attempt === 1 ? FAILED : OK;
      },
      debounceMs: 100,
    });
    scheduler.trigger('battle-end');
    await vi.advanceTimersByTimeAsync(100);
    await scheduler.whenIdle();
    expect(calls).toEqual(['battle-end']);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toEqual(['battle-end']);

    scheduler.trigger('healing-rest');
    await vi.advanceTimersByTimeAsync(100);
    await scheduler.whenIdle();
    expect(calls).toEqual(['battle-end', 'healing-rest']);
  });

  it('flushes a pending debounce immediately', async () => {
    vi.useFakeTimers();
    const calls: AutosaveTrigger[] = [];
    const scheduler = createAutosaveScheduler({
      write: async (trigger) => {
        calls.push(trigger);
        return OK;
      },
      debounceMs: 400,
    });
    scheduler.trigger('battle-end');
    expect(calls).toHaveLength(0);
    const result = await scheduler.flush();
    expect(result).toEqual(OK);
    expect(calls).toEqual(['battle-end']);
    expect(scheduler.isPending()).toBe(false);
    await scheduler.whenIdle();
    expect(await scheduler.flush()).toBeNull();
  });

  it('cancels pending work when disposed', async () => {
    vi.useFakeTimers();
    const calls: AutosaveTrigger[] = [];
    const scheduler = createAutosaveScheduler({
      write: async (trigger) => {
        calls.push(trigger);
        return OK;
      },
      debounceMs: 100,
    });
    scheduler.trigger('battle-end');
    scheduler.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(0);
    scheduler.trigger('evolution');
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(0);
    await scheduler.whenIdle();
    expect(await scheduler.flush()).toBeNull();
  });

  it('surfaces saving and settled callbacks', async () => {
    vi.useFakeTimers();
    const events: string[] = [];
    const scheduler = createAutosaveScheduler({
      write: async () => OK,
      debounceMs: 10,
      onSaving: () => events.push('saving'),
      onSettled: (result, trigger) =>
        events.push(`settled:${result?.ok === true ? 'ok' : 'failed'}:${trigger}`),
    });
    scheduler.trigger('gym-league-milestone');
    await vi.advanceTimersByTimeAsync(10);
    await scheduler.whenIdle();
    expect(events).toEqual([
      'saving',
      'settled:ok:gym-league-milestone',
    ]);
  });
});
