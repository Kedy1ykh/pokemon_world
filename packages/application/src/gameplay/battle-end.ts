import {
  acquire,
  applyQuestEffects,
  applyBattleRewards,
  awardBadge,
  computePostBattleEvolutionOffers,
  createCapturedInstanceDraft,
  markSpeciesSeen,
  syncBattlePartyToSnapshot,
  type AcquiredSummary,
  type AcquisitionMetadata,
  type BattleOutcome,
  type BattleRewardResult,
  type BattleState,
  type EvolutionContext,
  type EvolutionOffer,
  type GameContent,
  type MoveLearnDecision,
  type MoveLearnOffer,
  type NewPokemonInstance,
  type ProgressionLine,
  type SaveSnapshot,
} from '@pokeworld/core';
import type { SaveWriteResult } from '../ports';
import type { GameplaySaveHost } from './host';

export interface BattleRewardSessionState {
  readonly snapshot: SaveSnapshot;
  readonly lines: readonly ProgressionLine[];
  readonly pendingOffer: MoveLearnOffer | null;
  readonly done: boolean;
  readonly experienceAwards: BattleRewardResult['experienceAwards'];
  readonly levelsGained: BattleRewardResult['levelsGained'];
}

export interface BattleEndResult {
  readonly write: SaveWriteResult;
  readonly snapshot: SaveSnapshot;
  readonly lines: readonly ProgressionLine[];
  readonly evolutionOffers: readonly EvolutionOffer[];
  /**
   * True for a lost battle: the caller processes the evolution queue only
   * after the whiteout restore has finished.
   */
  readonly deferredEvolutionCheck: boolean;
  readonly acquisition: AcquiredSummary | null;
  readonly leveledInstanceIds: readonly string[];
  readonly done: boolean;
}

export interface BattleRewardSessionOptions {
  readonly host: GameplaySaveHost;
  readonly content: GameContent;
  readonly outcome: BattleOutcome;
  /** The settled engine state; syncs HP/status/PP/held items back to the save. */
  readonly battleState?: BattleState;
  readonly captureTarget?: {
    readonly level?: number;
    readonly baseExperience?: number;
  };
  /** Explicit new-instance draft for a successful capture. */
  readonly capture?: {
    readonly instance: NewPokemonInstance;
  } & AcquisitionMetadata;
  /** Quest/flag/completion writes committed with an auto-derived capture. */
  readonly captureMetadata?: AcquisitionMetadata;
  /** Used with `battleState` to derive the captured instance from the target. */
  readonly captureInstanceId?: string;
  readonly nickname?: string | null;
  readonly seenSpeciesIds?: readonly string[];
  readonly evolutionContext?: EvolutionContext;
  /**
   * Badges this victory earns. The controller passes only the gym's badge;
   * the session awards it once, inside the same battle-end snapshot/autosave
   * as the rewards. A loss never awards a badge.
   */
  readonly badgeIds?: readonly string[];
  /**
   * Persistent flags this victory records. The controller passes only the
   * rival battle's win flag; the session writes it once, inside the same
   * battle-end snapshot/autosave as the rewards. A loss never writes flags.
   */
  readonly flagIds?: readonly string[];
  /**
   * Optional composition hook run after the victory flags are written and
   * before the battle-end snapshot is applied and autosaved. A mini-boss uses
   * it to advance its quest trial beat and pay the once-only reward in the
   * same snapshot; a loss never calls it.
   */
  readonly afterVictory?: (snapshot: SaveSnapshot) => SaveSnapshot;
  /**
   * Optional composition hook run after a successful capture's acquisition
   * and before the battle-end snapshot is applied and autosaved. A unique
   * capture uses it to apply the final beat's effects, quest rewards, and
   * capture-time handlers in the same commit as the unique-slot fill. A
   * failed, fled, or knocked-out attempt never calls it.
   */
  readonly afterCapture?: (
    snapshot: SaveSnapshot,
    acquisition: AcquiredSummary,
  ) => SaveSnapshot;
}

export interface BattleRewardSession {
  /** Current reward state; no save write has happened yet. */
  current(): BattleRewardSessionState;
  /** Resolve the pending full-set move-learning prompt and continue. */
  resolveMoveLearn(decision: MoveLearnDecision): BattleRewardSessionState;
  /**
   * Finish the battle: apply capture acquisition (if any), commit the
   * battle-end autosave, then compute the queued evolution offers.
   */
  commit(): Promise<BattleEndResult>;
}

interface CaptureRequestData {
  readonly instance: NewPokemonInstance;
  readonly metadata: AcquisitionMetadata;
}

function stateOf(result: BattleRewardResult): BattleRewardSessionState {
  return {
    snapshot: result.snapshot,
    lines: result.lines,
    pendingOffer: result.pendingOffer,
    done: result.done,
    experienceAwards: result.experienceAwards,
    levelsGained: result.levelsGained,
  };
}

/**
 * Start the headless battle-end flow. Rewards and level-up/move follow-ups
 * run against the final snapshot; nothing is written until `commit`, which
 * commits the battle-end autosave before returning queued evolution offers.
 */
export function createBattleRewardSession(
  options: BattleRewardSessionOptions,
): BattleRewardSession {
  const { host, content, outcome } = options;
  const initial = host.currentSnapshot();
  if (initial === null) throw new Error('No active journey to settle.');

  const targetCombatant =
    outcome.capture === null || options.battleState === undefined
      ? undefined
      : options.battleState.opponent.party.find(
          (combatant) =>
            combatant.instanceId === outcome.capture!.targetInstanceId,
        );

  let captureRequest: CaptureRequestData | null = null;
  if (outcome.capture !== null) {
    if (options.capture !== undefined) {
      const { instance, ...metadata } = options.capture;
      captureRequest = {
        instance,
        metadata: { ...(options.captureMetadata ?? {}), ...metadata },
      };
    } else {
      if (
        options.battleState === undefined ||
        options.captureInstanceId === undefined ||
        targetCombatant === undefined
      ) {
        throw new Error(
          'A successful capture needs the target instance or the settled battle state.',
        );
      }
      captureRequest = {
        instance: createCapturedInstanceDraft({
          instanceId: options.captureInstanceId,
          combatant: targetCombatant,
          content: content.progression,
          nickname: options.nickname ?? null,
        }),
        metadata: options.captureMetadata ?? {},
      };
    }
  }

  const seen = new Set(options.seenSpeciesIds ?? []);
  if (options.battleState !== undefined) {
    for (const combatant of options.battleState.opponent.party) {
      seen.add(combatant.speciesId);
    }
  }
  if (outcome.capture !== null) seen.add(outcome.capture.targetSpeciesId);
  let base = initial;
  for (const speciesId of seen) base = markSpeciesSeen(base, speciesId);
  if (options.battleState !== undefined) {
    base = syncBattlePartyToSnapshot(base, options.battleState);
  }

  const captureTarget =
    options.captureTarget !== undefined || targetCombatant === undefined
      ? options.captureTarget
      : { level: targetCombatant.level };
  let decisions: MoveLearnDecision[] = [];
  let result: BattleRewardResult = applyBattleRewards({
    snapshot: base,
    outcome,
    content: content.progression,
    moveDecisions: decisions,
    ...(captureTarget === undefined ? {} : { captureTarget }),
  });

  const evaluate = (): BattleRewardResult =>
    applyBattleRewards({
      snapshot: base,
      outcome,
      content: content.progression,
      moveDecisions: decisions,
      ...(captureTarget === undefined ? {} : { captureTarget }),
    });

  return {
    current: () => stateOf(result),
    resolveMoveLearn: (decision) => {
      const pending = result.pendingOffer;
      if (pending === null) {
        throw new Error('There is no pending move-learning offer.');
      }
      if (
        decision.instanceId !== pending.instanceId ||
        decision.level !== pending.level ||
        decision.moveId !== pending.moveId
      ) {
        throw new Error('The move-learning decision does not match the offer.');
      }
      decisions = [...decisions, decision];
      result = evaluate();
      return stateOf(result);
    },
    commit: async () => {
      if (!result.done) {
        throw new Error(
          'Resolve the pending move-learning offer before committing the battle end.',
        );
      }
      let snapshot = result.snapshot;
      let acquisition: AcquiredSummary | null = null;
      if (captureRequest !== null) {
        const acquired = acquire(
          snapshot,
          {
            kind: 'capture',
            instance: captureRequest.instance,
            ...captureRequest.metadata,
          },
          content,
        );
        if (!acquired.ok) {
          throw new Error(
            `Capture acquisition failed: ${acquired.reason}${
              acquired.detail === undefined ? '' : ` (${acquired.detail})`
            }`,
          );
        }
        snapshot = acquired.snapshot;
        acquisition = acquired.acquired;
      }
      if (acquisition !== null && options.afterCapture !== undefined) {
        snapshot = options.afterCapture(snapshot, acquisition);
      }
      if (outcome.kind === 'victory' && options.badgeIds !== undefined) {
        for (const badgeId of options.badgeIds) {
          snapshot = awardBadge(snapshot, badgeId);
        }
      }
      if (outcome.kind === 'victory' && options.flagIds !== undefined) {
        const applied = applyQuestEffects(
          snapshot,
          options.flagIds.map((flagId) => ({ setFlag: flagId })),
        );
        if (!applied.ok) {
          throw new Error(
            `Battle win flag application failed: ${applied.reason}`,
          );
        }
        snapshot = applied.snapshot;
      }
      if (outcome.kind === 'victory' && options.afterVictory !== undefined) {
        snapshot = options.afterVictory(snapshot);
      }
      host.applySnapshot(snapshot);
      const write = await host.commitAutosave('battle-end');
      const context: EvolutionContext = {
        ...(options.evolutionContext ?? {}),
        afterWhiteout: false,
        leveledInstanceIds: Object.keys(result.levelsGained),
      };
      const evolutionOffers = computePostBattleEvolutionOffers({
        snapshot,
        outcome,
        content,
        context,
      });
      return {
        write,
        snapshot,
        lines: result.lines,
        evolutionOffers,
        deferredEvolutionCheck: outcome.kind === 'defeat',
        acquisition,
        leveledInstanceIds: Object.keys(result.levelsGained),
        done: true,
      };
    },
  };
}
