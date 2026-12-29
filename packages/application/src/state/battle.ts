import type {
  AcquiredSummary,
  BattleBackdropArchetype,
  BattleKind,
  BattleState,
  EvolutionOffer,
  MoveLearnOffer,
  ProgressionLine,
} from '@pokeworld/core';
import type { BattlePresentationBeat } from '../battle/presentation';

/**
 * Transient battle presentation state. The engine owns every rule; this holds
 * the settled engine snapshot, the latest event batch to narrate, and the
 * reward follow-ups that must finish before the battle closes. It is never
 * written to a save.
 */
export interface BattleRewardRuntimeState {
  /** A full-set move-learning prompt is waiting for a decision. */
  readonly pendingMoveLearn: MoveLearnOffer | null;
  /** Progression lines shown after the battle box, under the Progress label. */
  readonly lines: readonly ProgressionLine[];
  /** The prepared Progress beats for the post-battle result lines. */
  readonly resultBeats: readonly BattlePresentationBeat[];
  readonly acquisition: AcquiredSummary | null;
  readonly deferredEvolutionCheck: boolean;
  readonly leveledInstanceIds: readonly string[];
}

export interface BattleRuntimeState {
  readonly battleId: string;
  readonly kind: BattleKind;
  readonly spawnId: string | null;
  /** The #29 environment stage selected for this battle. */
  readonly backdrop: BattleBackdropArchetype;
  readonly opponentSpeciesId: string;
  readonly opponentFormKey: string;
  readonly state: BattleState;
  /** The prepared beat stream for the latest settled event batch (#29). */
  readonly beats: readonly BattlePresentationBeat[];
  /** Increments for every settled batch, so the view resets its beat. */
  readonly eventId: number;
  readonly reward: BattleRewardRuntimeState | null;
  /** True after the battle-end save settled and results are ready to show. */
  readonly finished: boolean;
}

/** Queued evolution offers handed to the #81 evolution flow. */
export interface PendingEvolutionState {
  readonly offers: readonly EvolutionOffer[];
  /** A lost battle defers the check until the whiteout restore completes. */
  readonly afterWhiteout: boolean;
}
