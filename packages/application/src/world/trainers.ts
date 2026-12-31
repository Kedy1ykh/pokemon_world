import {
  ordinaryTrainerLevel,
  ordinaryTrainerState,
  TRAINER_CLASSES_FAMILY_ID,
  TRAINER_ROSTERS_FAMILY_ID,
  trainerRosterKey,
  type RosterTier,
  type RosterVariant,
  type SaveSnapshot,
  type TrainerClassRecord,
  type TrainerRosterRecord,
} from '@pokeworld/core';
import type { ContentSession } from '../index';

/** Authored ordinary-trainer classes and their 96 tier rosters. */
export interface TrainerCatalog {
  readonly classes: Readonly<Record<string, TrainerClassRecord>>;
  readonly rosters: Readonly<Record<string, TrainerRosterRecord>>;
}

export function findTrainerRoster(
  catalog: TrainerCatalog,
  classId: string,
  tier: RosterTier,
  variant: RosterVariant,
): TrainerRosterRecord | null {
  return catalog.rosters[trainerRosterKey(classId, tier, variant)] ?? null;
}

export interface OrdinaryTrainerBattleSelection {
  readonly roster: TrainerRosterRecord;
  readonly level: number;
  readonly variant: RosterVariant;
}

/**
 * Resolve one placed ordinary trainer's next battle: the first fight uses the
 * base roster at band high - 2, a rest clears the rest-refreshed flag, and a
 * later fight uses the rematch roster at band high. Null means the trainer is
 * awaiting a rest or the class/tier roster does not exist.
 */
export function selectOrdinaryTrainerRoster(input: {
  readonly catalog: TrainerCatalog;
  readonly snapshot: Pick<SaveSnapshot, 'flags'>;
  readonly placementId: string;
  readonly classId: string;
  readonly tier: RosterTier;
  readonly zoneBandHigh: number;
}): OrdinaryTrainerBattleSelection | null {
  const state = ordinaryTrainerState(input.snapshot, input.placementId);
  if (!state.available) return null;
  const roster = findTrainerRoster(
    input.catalog,
    input.classId,
    input.tier,
    state.variant,
  );
  if (roster === null) return null;
  return {
    roster,
    level: ordinaryTrainerLevel(input.zoneBandHigh, state.variant),
    variant: state.variant,
  };
}

export async function loadTrainerCatalog(
  session: ContentSession,
): Promise<TrainerCatalog> {
  const classIds = [...session.listRecordIds(TRAINER_CLASSES_FAMILY_ID)].sort();
  const rosterIds = [...session.listRecordIds(TRAINER_ROSTERS_FAMILY_ID)].sort();
  const [classes, rosters] = await Promise.all([
    Promise.all(
      classIds.map((id) =>
        session.getTrainerClass(id),
      ),
    ),
    Promise.all(
      rosterIds.map((id) =>
        session.getTrainerRoster(id),
      ),
    ),
  ]);
  return {
    classes: Object.fromEntries(
      classes.map((record) => [record.id, record] as const),
    ),
    rosters: Object.fromEntries(
      rosters.map((record) => [record.id, record] as const),
    ),
  };
}
