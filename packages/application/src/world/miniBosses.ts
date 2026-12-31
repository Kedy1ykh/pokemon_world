import {
  miniBossWinFlag,
  type Beat,
  type Condition,
  type InteractionTarget,
  type RosterVariant,
  type SaveSnapshot,
  type SideQuest,
  type TrainerRosterRecord,
} from '@pokeworld/core';
import type { QuestCatalog } from '../quests/catalog';
import {
  findTrainerRoster,
  type TrainerCatalog,
} from './trainers';

/**
 * The pending class-trainer battle reference carried through dialogue. Today
 * only a Site-trial mini-boss starts one; ordinary placements can add their
 * own kind to this union without new pending-battle plumbing.
 */
export interface ClassTrainerBattleRef {
  readonly kind: 'mini-boss';
  readonly questId: string;
}

export interface MiniBossBattleState {
  readonly available: boolean;
  readonly won: boolean;
  readonly trialBeatId: string | null;
}

export interface MiniBossBattleSelection {
  readonly roster: TrainerRosterRecord;
  readonly level: number;
  readonly variant: RosterVariant;
}

function conditionReadsFlag(condition: Condition, flagId: string): boolean {
  if ('all' in condition) {
    return condition.all.some((entry) => conditionReadsFlag(entry, flagId));
  }
  if ('any' in condition) {
    return condition.any.some((entry) => conditionReadsFlag(entry, flagId));
  }
  if ('not' in condition) {
    return conditionReadsFlag(condition.not, flagId);
  }
  if ('flag' in condition) return condition.flag === flagId;
  if ('countAtLeast' in condition) {
    return (condition.countAtLeast.flags ?? []).includes(flagId);
  }
  return false;
}

/** The quest's single trial beat: the objective that reads the derived win flag. */
export function miniBossTrialBeat(quest: SideQuest): Beat | null {
  const miniBoss = quest.miniBoss;
  if (miniBoss === undefined) return null;
  const winFlag = miniBossWinFlag(miniBoss.castId);
  return (
    quest.beats.find((beat) =>
      beat.objectives.some((objective) =>
        conditionReadsFlag(objective.doneWhen, winFlag),
      ),
    ) ?? null
  );
}

/** The authored Site-trial mini-boss bound to one NPC cast member. */
export function findMiniBossAt(
  quests: QuestCatalog,
  target: InteractionTarget,
): SideQuest | null {
  if (target.kind !== 'npc') return null;
  return (
    Object.values(quests.quests)
      .sort((left, right) =>
        left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
      )
      .find(
        (quest): quest is SideQuest =>
          quest.kind === 'side' &&
          quest.shape === 'site-trial' &&
          quest.miniBoss !== undefined &&
          quest.miniBoss.castId === target.castId,
      ) ?? null
  );
}

/**
 * The mini-boss battle is offered only while the quest is active at its trial
 * beat and the derived win flag is absent. A loss changes neither fact, so the
 * trial stays re-challengeable; a win is permanent and never rematches.
 */
export function miniBossBattleState(
  snapshot: Pick<SaveSnapshot, 'flags' | 'quests'>,
  quest: SideQuest,
): MiniBossBattleState {
  const miniBoss = quest.miniBoss;
  if (miniBoss === undefined) {
    return { available: false, won: false, trialBeatId: null };
  }
  const winFlag = miniBossWinFlag(miniBoss.castId);
  const won = snapshot.flags.includes(winFlag);
  const trialBeat = miniBossTrialBeat(quest);
  const entry = snapshot.quests[quest.id];
  return {
    available:
      !won &&
      trialBeat !== null &&
      entry?.status === 'active' &&
      entry.beatId === trialBeat.id,
    won,
    trialBeatId: trialBeat?.id ?? null,
  };
}

/** Resolve the authored T1 rematch roster for the available mini-boss battle. */
export function selectMiniBossBattle(
  snapshot: Pick<SaveSnapshot, 'flags' | 'quests'>,
  quest: SideQuest,
  trainers: TrainerCatalog,
): MiniBossBattleSelection | null {
  const miniBoss = quest.miniBoss;
  if (miniBoss === undefined) return null;
  if (!miniBossBattleState(snapshot, quest).available) return null;
  const roster = findTrainerRoster(
    trainers,
    miniBoss.trainerClassId,
    miniBoss.roster.tier,
    miniBoss.roster.variant,
  );
  if (roster === null) return null;
  return {
    roster,
    level: miniBoss.level,
    variant: miniBoss.roster.variant,
  };
}
