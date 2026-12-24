import type { SaveWriteResult } from './ports';

/** The accepted #25 autosave triggers; M1 adds no others. */
export const AUTOSAVE_TRIGGERS = [
  'zone-transition',
  'battle-end',
  'healing-rest',
  'unique-acquisition',
  'evolution',
  'key-item-pickup',
  'quest-beat',
  'gym-league-milestone',
  'tab-hidden',
] as const;
export type AutosaveTrigger = (typeof AUTOSAVE_TRIGGERS)[number];

export const AUTOSAVE_DEBOUNCE_MS = 400;

type TimerHandle = unknown;

export interface AutosaveSchedulerOptions {
  /** Writes the current snapshot. The storage port reports failures as data. */
  readonly write: (trigger: AutosaveTrigger) => Promise<SaveWriteResult>;
  readonly debounceMs?: number;
  readonly setTimer?: (callback: () => void, ms: number) => TimerHandle;
  readonly clearTimer?: (handle: TimerHandle) => void;
  readonly onSaving?: () => void;
  readonly onSettled?: (
    result: SaveWriteResult | null,
    trigger: AutosaveTrigger,
  ) => void;
}

export interface AutosaveScheduler {
  /** Debounced event-driven trigger. Repeated calls coalesce into one write. */
  trigger(trigger: AutosaveTrigger): void;
  /** Cancel the debounce and write any pending trigger immediately. */
  flush(): Promise<SaveWriteResult | null>;
  /** Resolves when no trigger is pending and no write is in flight. */
  whenIdle(): Promise<void>;
  isPending(): boolean;
  isWriting(): boolean;
  dispose(): void;
}

interface TimerGlobals {
  setTimeout?: (callback: () => void, ms: number) => TimerHandle;
  clearTimeout?: (handle: TimerHandle) => void;
}

/**
 * Event-driven autosave: debounce multiple triggers into one write and keep
 * at most one write in flight. A trigger that lands during a write schedules
 * exactly one follow-up after it settles. Failed writes never retry on their
 * own; the next trigger (or flush) retries, per #25.
 */
export function createAutosaveScheduler(
  options: AutosaveSchedulerOptions,
): AutosaveScheduler {
  const debounceMs = options.debounceMs ?? AUTOSAVE_DEBOUNCE_MS;
  const timerGlobals = globalThis as unknown as TimerGlobals;
  const setTimer =
    options.setTimer ??
    ((callback: () => void, ms: number): TimerHandle => {
      if (timerGlobals.setTimeout === undefined) {
        throw new Error('No timer is available; inject setTimer.');
      }
      return timerGlobals.setTimeout(callback, ms);
    });
  const clearTimer =
    options.clearTimer ??
    ((handle: TimerHandle): void => {
      timerGlobals.clearTimeout?.(handle);
    });

  let timer: TimerHandle | null = null;
  let running: Promise<SaveWriteResult | null> | null = null;
  let dirty = false;
  let disposed = false;
  let lastTrigger: AutosaveTrigger = 'zone-transition';
  let idleWaiters: Array<() => void> = [];

  const settleIdle = (): void => {
    if (dirty || timer !== null || running !== null) return;
    const waiters = idleWaiters;
    idleWaiters = [];
    for (const resolve of waiters) resolve();
  };

  const schedule = (): void => {
    if (timer !== null || disposed) return;
    timer = setTimer(() => {
      timer = null;
      void startWrite(lastTrigger);
    }, debounceMs);
  };

  const startWrite = (trigger: AutosaveTrigger): Promise<SaveWriteResult | null> => {
    if (disposed) return Promise.resolve(null);
    if (running !== null) {
      dirty = true;
      return running;
    }
    dirty = false;
    options.onSaving?.();
    const promise = (async () => {
      let result: SaveWriteResult | null = null;
      try {
        result = await options.write(trigger);
      } catch {
        // The port reports failures as data; a throw still must not leave the
        // scheduler wedged. The next trigger retries.
        result = null;
      }
      options.onSettled?.(result, trigger);
      return result;
    })();
    running = promise.finally(() => {
      running = null;
      if (dirty && !disposed) schedule();
      settleIdle();
    });
    return running;
  };

  return {
    trigger: (trigger) => {
      if (disposed) return;
      lastTrigger = trigger;
      dirty = true;
      if (running !== null) return;
      schedule();
    },
    flush: async () => {
      if (disposed) return null;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      if (running !== null) await running;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      if (dirty && !disposed) return startWrite(lastTrigger);
      return null;
    },
    whenIdle: () => {
      if (!dirty && timer === null && running === null) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        idleWaiters.push(resolve);
      });
    },
    isPending: () => dirty || timer !== null,
    isWriting: () => running !== null,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      dirty = false;
      settleIdle();
    },
  };
}
