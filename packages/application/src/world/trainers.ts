import {
  ordinaryTrainerLevel,
  ordinaryTrainerState,
  TRAINER_CLASSES_FAMILY_ID,
  TRAINER_PLACEMENTS_FAMILY_ID,
  TRAINER_ROSTERS_FAMILY_ID,
  trainerPlacementRecordSchema,
  trainerRosterKey,
  type RosterTier,
  type RosterVariant,
  type SaveSnapshot,
  type TrainerPlacementRecord,
  type TrainerClassRecord,
  type TrainerRosterRecord,
} from '@pokeworld/core';
import type { ContentSession } from '../index';

/** Authored ordinary-trainer classes and their 96 tier rosters. */
export interface TrainerCatalog {
  readonly classes: Readonly<Record<string, TrainerClassRecord>>;
  readonly rosters: Readonly<Record<string, TrainerRosterRecord>>;
  readonly placements: Readonly<Record<string, TrainerPlacementRecord>>;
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
  const placementIds = [
    ...session.listRecordIds(TRAINER_PLACEMENTS_FAMILY_ID),
  ].sort();
  const [classes, rosters, placements] = await Promise.all([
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
    Promise.all(
      placementIds.map((id) =>
        session.getRecord(
          TRAINER_PLACEMENTS_FAMILY_ID,
          id,
          trainerPlacementRecordSchema,
        ),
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
    placements: Object.fromEntries(
      placements.map((record) => [record.id, record] as const),
    ),
  };
}

/**
 * The authored placement an ordinary-trainer interaction targets. The map
 * NPC binds the interaction through its explicit `interactionId`, so the
 * interaction carries the placement's object id and site.
 */
export function findTrainerPlacementAt(
  catalog: TrainerCatalog,
  target: {
    readonly kind: string;
    readonly objectId?: string;
    readonly site?: {
      readonly zoneId: string;
      readonly subAreaId: string;
    };
  },
): TrainerPlacementRecord | null {
  if (target.kind !== 'object' || target.objectId === undefined || target.site === undefined) {
    return null;
  }
  const placement = catalog.placements[target.objectId];
  if (
    placement === undefined ||
    placement.zoneId !== target.site.zoneId ||
    placement.subAreaId !== target.site.subAreaId
  ) {
    return null;
  }
  return placement;
}
