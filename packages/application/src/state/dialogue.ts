import type {
  DialogueCursor,
  LocationState,
  MessageLogEntry,
} from '@pokeworld/core';
import type { AutosaveTrigger } from '../autosave';
import type { ClassTrainerBattleRef } from '../world/miniBosses';

/** New-game handoff is either waiting on its intro dialogue or ready to enter. */
export const HANDOFF_STAGES = ['ready', 'dialogue'] as const;
export type HandoffStage = (typeof HANDOFF_STAGES)[number];

/**
 * Transient dialogue position. The script id and variant are kept for
 * selectors and tests, while the save stores only the effects a prompt has
 * applied (kit, handoff flags) plus the resolved location. Reloading in the
 * middle of a line intentionally restarts the selected variant.
 */
export interface DialogueRuntimeState {
  readonly scriptId: string;
  readonly variantIndex: number;
  readonly variantId: string | null;
  readonly cursor: DialogueCursor;
  readonly castNames: Readonly<Record<string, string>>;
  /**
   * Set only for the new-game handoff script: finishing it resolves this
   * location and commits the handoff snapshot.
   */
  readonly handoffLocation: LocationState | null;
  /**
   * Commit this accepted autosave trigger when the script finishes. Field-task
   * steps and quest handlers use it so the commit happens after the player
   * has read the result, with no dialogue open.
   */
  readonly autosaveTrigger?: AutosaveTrigger;
  /**
   * Set for a pre-battle gym script: finishing it starts this gym's trainer
   * battle. The controller sets it only while the badge is unearned.
   */
  readonly battleGymId?: string;
  /**
   * Set for a pre-battle rival script: finishing it starts this rival's
   * battle. The controller sets it only while the battle is available.
   */
  readonly battleRivalId?: string;
  /**
   * Set for a League pre-battle script: finishing it starts this League
   * opponent's fixed Boss battle. The controller sets it only while the
   * gauntlet battle is available.
   */
  readonly battleLeagueId?: string;
  /**
   * Set for the main quest's pre-battle field-lead script: finishing it starts
   * the fixed Boss story battle. The controller sets it only while the story
   * battle is available.
   */
  readonly battleFieldLeadId?: string;
  /**
   * Set for a pre-battle class-trainer script: finishing it starts this
   * roster battle. A mini-boss sets it only while its trial is available.
   */
  readonly battleClassTrainer?: ClassTrainerBattleRef;
}

/** The last-100 log is session state; it is never part of a save snapshot. */
export interface MessageLogRuntimeState {
  readonly entries: readonly MessageLogEntry[];
  readonly nextId: number;
  readonly open: boolean;
}

export function emptyMessageLogRuntime(): MessageLogRuntimeState {
  return { entries: [], nextId: 1, open: false };
}
