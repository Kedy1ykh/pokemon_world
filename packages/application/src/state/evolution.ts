import type { AcquiredCompanion, EvolutionOffer } from '@pokeworld/core';

/**
 * Transient #44 evolution/runtime state. It is never written to a save:
 * offers are derived from the settled post-battle snapshot, and each
 * completed evolution commits through the shared acquisition operation.
 */
export type EvolutionBeat = 1 | 2 | 3;

export interface EvolutionRefusalState {
  readonly outcomeId: string;
  readonly text: string;
}

export interface EvolutionSceneState {
  readonly beat: EvolutionBeat;
  readonly outcomeId: string;
  readonly instanceId: string;
  readonly sourceFormKey: string;
  readonly targetFormKey: string;
  readonly targetName: string;
  readonly instanceName: string;
  readonly startCaption: string;
  readonly endCaption: string;
  /** True once the reveal beat started its commit. */
  readonly revealRequested: boolean;
  /** Set by the internal commit result. */
  readonly committed: boolean;
  readonly uniqueSlotFilled: boolean;
  /** Extra instances that joined beside the selected evolution target. */
  readonly companions: readonly AcquiredCompanion[];
  /** True once the final beat is due to advance. */
  readonly done: boolean;
  /** Esc/Back skips the rest of the scene once the commit resolves. */
  readonly skipRequested: boolean;
}

export interface EvolutionRuntimeState {
  readonly offers: readonly EvolutionOffer[];
  readonly index: number;
  readonly selectedOutcomeId: string | null;
  readonly scene: EvolutionSceneState | null;
  readonly refusal: EvolutionRefusalState | null;
}

/** Post-battle GBA system lines waiting to be read before evolution checks. */
export interface ProgressBoxState {
  readonly lines: readonly string[];
  readonly index: number;
}
