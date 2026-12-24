import {
  acquire,
  type AcquisitionFailure,
  type AcquisitionRequest,
  type AcquiredSummary,
  type GameContent,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import type { AutosaveTrigger } from '../autosave';
import type { SaveWriteResult } from '../ports';
import type { GameplaySaveHost } from './host';

export type EvolutionAcquisitionRequest = Omit<
  Extract<AcquisitionRequest, { kind: 'evolution' }>,
  'kind'
>;

export interface AcquisitionCommitResult {
  readonly ok: true;
  readonly snapshot: SaveSnapshotV1;
  readonly acquired: AcquiredSummary;
  readonly write: SaveWriteResult;
}

export interface AcquisitionCommitFailure {
  readonly ok: false;
  readonly reason: AcquisitionFailure | 'no-active-save';
  readonly detail?: string;
}

export type GameplayAcquisitionResult =
  | AcquisitionCommitResult
  | AcquisitionCommitFailure;

/**
 * The accepted trigger for one acquisition. Captures are committed by the
 * battle-end autosave; each completed evolution commits at its reveal; a
 * unique gift uses the unique-acquisition trigger and an ordinary quest gift
 * rides the quest-beat trigger.
 */
export function acquisitionTrigger(
  request: Pick<AcquisitionRequest, 'kind'>,
  acquired: Pick<AcquiredSummary, 'uniqueSlotFilled'>,
): AutosaveTrigger {
  if (request.kind === 'capture') return 'battle-end';
  if (request.kind === 'evolution') return 'evolution';
  return acquired.uniqueSlotFilled ? 'unique-acquisition' : 'quest-beat';
}

/**
 * Commit one acquisition through the single domain operation and trigger the
 * matching autosave. The in-memory snapshot is applied before the write; the
 * save service is still the only writer and reports failures as data.
 */
export async function commitAcquisition(
  host: GameplaySaveHost,
  content: GameContent,
  request: AcquisitionRequest,
  options: { readonly trigger?: AutosaveTrigger } = {},
): Promise<GameplayAcquisitionResult> {
  const snapshot = host.currentSnapshot();
  if (snapshot === null) {
    return { ok: false, reason: 'no-active-save' };
  }
  const result = acquire(snapshot, request, content);
  if (!result.ok) {
    return result.detail === undefined
      ? { ok: false, reason: result.reason }
      : { ok: false, reason: result.reason, detail: result.detail };
  }
  host.applySnapshot(result.snapshot);
  const trigger = options.trigger ?? acquisitionTrigger(request, result.acquired);
  const write = await host.commitAutosave(trigger);
  return {
    ok: true,
    snapshot: result.snapshot,
    acquired: result.acquired,
    write,
  };
}

/** Commit a completed evolution at its reveal. */
export function commitEvolution(
  host: GameplaySaveHost,
  content: GameContent,
  request: EvolutionAcquisitionRequest,
): Promise<GameplayAcquisitionResult> {
  return commitAcquisition(
    host,
    content,
    { ...request, kind: 'evolution' },
    { trigger: 'evolution' },
  );
}

