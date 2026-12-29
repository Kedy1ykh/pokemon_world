import type {
  SaveService,
  SaveWriteFailureReason,
  SaveWriteResult,
} from '../ports';

export interface AcceptanceSaveFaultController {
  readonly service: SaveService;
  /**
   * Hold the next committed write at a named pre-commit barrier. The write
   * reaches the real save service only after `releaseBarrier`.
   */
  armBarrier(label?: string): void;
  /** Resolves with the barrier label once the held write reaches it. */
  waitForBarrier(): Promise<string>;
  releaseBarrier(): void;
  /** Fail every subsequent write with this reason until cleared (null). */
  setWriteFailure(reason: SaveWriteFailureReason | null): void;
}

interface ArmedBarrier {
  readonly label: string;
  readonly reached: Promise<string>;
  readonly resolveReached: (label: string) => void;
  readonly release: Promise<void>;
  readonly resolveRelease: () => void;
  consumed: boolean;
}

/**
 * Acceptance-only decorator around the production SaveService. It never
 * implements persistence itself: the real IndexedDB (or fake IndexedDB)
 * service always runs underneath. It can fail a write with a production
 * failure reason or hold one at a named pre-commit barrier for interruption
 * tests (#43 §8.3). The decorator is importable only from the acceptance
 * module; the release build contains neither it nor its enabling build mode.
 */
export function createAcceptanceSavePort(
  inner: SaveService,
): AcceptanceSaveFaultController {
  let barrier: ArmedBarrier | null = null;
  let writeFailure: SaveWriteFailureReason | null = null;

  async function holdAndMaybeFail(
    slotId: Parameters<SaveService['writeSnapshot']>[0],
  ): Promise<SaveWriteResult | null> {
    const held = barrier;
    if (held !== null && !held.consumed) {
      held.consumed = true;
      held.resolveReached(held.label);
      await held.release;
    }
    if (writeFailure !== null) {
      return {
        ok: false,
        slotId,
        reason: writeFailure,
        message: `Acceptance fault injected: ${writeFailure}.`,
      };
    }
    return null;
  }

  async function writeSnapshot(
    ...args: Parameters<SaveService['writeSnapshot']>
  ): Promise<SaveWriteResult> {
    const [slotId, snapshot, options] = args;
    const failure = await holdAndMaybeFail(slotId);
    if (failure !== null) return failure;
    return inner.writeSnapshot(slotId, snapshot, options);
  }

  async function importSnapshot(
    ...args: Parameters<SaveService['importSnapshot']>
  ): Promise<SaveWriteResult> {
    const [slotId, snapshot] = args;
    const failure = await holdAndMaybeFail(slotId);
    if (failure !== null) return failure;
    return inner.importSnapshot(slotId, snapshot);
  }

  const service: SaveService = {
    listSlots: () => inner.listSlots(),
    readSlot: (slotId) => inner.readSlot(slotId),
    writeSnapshot,
    deleteSlot: (slotId) => inner.deleteSlot(slotId),
    exportSlot: (slotId) => inner.exportSlot(slotId),
    exportRawSlot: (slotId) => inner.exportRawSlot(slotId),
    inspectImport: (input) => inner.inspectImport(input),
    importSnapshot,
    readDeviceSettings: () => inner.readDeviceSettings(),
    writeDeviceSettings: (settings) => inner.writeDeviceSettings(settings),
    requestPersistentStorage: () => inner.requestPersistentStorage(),
  };

  return {
    service,
    armBarrier: (label = 'pre-commit') => {
      if (barrier !== null) {
        throw new Error('A save barrier is already armed.');
      }
      let resolveReached: (label: string) => void = () => undefined;
      const reached = new Promise<string>((resolve) => {
        resolveReached = resolve;
      });
      let resolveRelease: () => void = () => undefined;
      const release = new Promise<void>((resolve) => {
        resolveRelease = resolve;
      });
      barrier = {
        label,
        reached,
        resolveReached: (value) => resolveReached(value),
        release,
        resolveRelease: () => resolveRelease(),
        consumed: false,
      };
    },
    waitForBarrier: () => {
      const current = barrier;
      if (current === null) {
        return Promise.reject(new Error('No save barrier is armed.'));
      }
      return current.reached;
    },
    releaseBarrier: () => {
      const current = barrier;
      barrier = null;
      current?.resolveRelease();
    },
    setWriteFailure: (reason) => {
      writeFailure = reason;
    },
  };
}
