import {
  ORDINARY_TRAINER_NATURE_ID,
  type TrainerRosterRecord,
} from '../content/records/trainers';
import type { RosterVariant } from '../content/records/quests';
import { ORDINARY_TRAINER_BASE_LEVEL_OFFSET } from '../content/records/trainers';
import type {
  ProgressionContent,
  ProgressionFormFacts,
} from '../progression/types';
import { startingMoveIds } from '../save/starter';
import type { SaveSnapshot } from '../save/snapshot';

/**
 * The two content flags one placed ordinary trainer uses. The `rematch` flag
 * is declared with `refreshOnRest`, so resting at a healing point clears it
 * and makes the trainer available again; the `defeated` flag is monotonic and
 * selects the rematch roster after the first win.
 */
export interface OrdinaryTrainerFlags {
  readonly defeated: string;
  readonly rematch: string;
}

export const ORDINARY_TRAINER_REMATCH_FLAG_PREFIX = 'world.rematch.' as const;
const ORDINARY_TRAINER_DEFEATED_FLAG_PREFIX = 'world.trainer.' as const;
const ORDINARY_TRAINER_DEFEATED_FLAG_SUFFIX = '.defeated' as const;

/** Whether a flag is an ordinary trainer's rest-refreshed rematch flag. */
export function isOrdinaryTrainerRematchFlag(flagId: string): boolean {
  return flagId.startsWith(ORDINARY_TRAINER_REMATCH_FLAG_PREFIX);
}

/** Whether a flag is an ordinary trainer's monotonic defeat record. */
export function isOrdinaryTrainerDefeatedFlag(flagId: string): boolean {
  return (
    flagId.startsWith(ORDINARY_TRAINER_DEFEATED_FLAG_PREFIX) &&
    flagId.endsWith(ORDINARY_TRAINER_DEFEATED_FLAG_SUFFIX) &&
    flagId.length >
      ORDINARY_TRAINER_DEFEATED_FLAG_PREFIX.length +
        ORDINARY_TRAINER_DEFEATED_FLAG_SUFFIX.length
  );
}

export function ordinaryTrainerFlags(placementId: string): OrdinaryTrainerFlags {
  return {
    defeated: `${ORDINARY_TRAINER_DEFEATED_FLAG_PREFIX}${placementId}${ORDINARY_TRAINER_DEFEATED_FLAG_SUFFIX}`,
    rematch: `${ORDINARY_TRAINER_REMATCH_FLAG_PREFIX}${placementId}`,
  };
}

export interface OrdinaryTrainerState {
  readonly available: boolean;
  readonly variant: RosterVariant;
}

/**
 * Resolve one placed ordinary trainer's battle state. The first battle uses
 * the base roster. A win sets both flags, making the trainer unavailable until
 * a rest clears the rest-refreshed flag; the preserved defeat flag then picks
 * the rematch roster. Further rests allow further rematches the same way.
 */
export function ordinaryTrainerState(
  snapshot: Pick<SaveSnapshot, 'flags'>,
  placementId: string,
): OrdinaryTrainerState {
  const flags = ordinaryTrainerFlags(placementId);
  const variant: RosterVariant = snapshot.flags.includes(flags.defeated)
    ? 'rematch'
    : 'base';
  return {
    available: !snapshot.flags.includes(flags.rematch),
    variant,
  };
}

/**
 * One member of a resolved ordinary-trainer roster, in the same shape a gym
 * roster member uses at battle start. Every derived field comes from the
 * content facts, never from a hardcoded species table.
 */
export interface OrdinaryTrainerMember {
  readonly speciesId: string;
  readonly formKey: string;
  readonly level: number;
  readonly abilityId: string;
  readonly natureId: string;
  readonly heldItemId?: string;
  readonly moves: readonly string[];
}

/**
 * The accepted ordinary-trainer level rule: a base roster sits two levels
 * below the zone band high, and a rematch roster sits at the band high.
 */
export function ordinaryTrainerLevel(
  zoneBandHigh: number,
  variant: RosterVariant,
): number {
  const base =
    variant === 'base'
      ? zoneBandHigh - ORDINARY_TRAINER_BASE_LEVEL_OFFSET
      : zoneBandHigh;
  return Math.max(1, base);
}

/** The first non-hidden ability slot, by slot order. */
function firstNonHiddenAbility(
  form: ProgressionFormFacts,
): string {
  const slots = [...form.abilitySlots].sort(
    (left, right) => left.slot - right.slot,
  );
  const normal = slots.find((slot) => !slot.hidden) ?? slots[0];
  if (normal === undefined) {
    throw new Error(`Form "${form.key}" has no ability slot.`);
  }
  return normal.abilityId;
}

/**
 * Resolve one ordinary-trainer roster at a battle level (#40): each teammate's
 * moves are the last four level-up moves available at or below the level, its
 * ability is the first non-hidden slot, and its nature is Hardy. The ace's
 * held item is the authored one; the rest of the item rules are enforced by
 * the content validator.
 */
export function resolveOrdinaryTrainerRoster(
  roster: TrainerRosterRecord,
  level: number,
  content: ProgressionContent,
): readonly OrdinaryTrainerMember[] {
  if (!Number.isInteger(level) || level < 1 || level > 100) {
    throw new Error(`Ordinary-trainer level must be 1-100, got ${level}.`);
  }
  if (content.natures[ORDINARY_TRAINER_NATURE_ID] === undefined) {
    throw new Error(`Unknown nature "${ORDINARY_TRAINER_NATURE_ID}".`);
  }
  return roster.rows.map((row) => {
    const species = content.species[row.speciesId];
    if (species === undefined) {
      throw new Error(`Unknown trainer species "${row.speciesId}".`);
    }
    const formKey = species.defaultFormKey;
    const form = content.forms[formKey];
    if (form === undefined) {
      throw new Error(`Unknown trainer form "${formKey}".`);
    }
    const moves = startingMoveIds(form.learnsetEntries, level);
    if (moves.length === 0) {
      throw new Error(
        `Trainer species "${row.speciesId}" has no level-up moves at level ${level}.`,
      );
    }
    return {
      speciesId: row.speciesId,
      formKey,
      level,
      abilityId: firstNonHiddenAbility(form),
      natureId: ORDINARY_TRAINER_NATURE_ID,
      ...(row.heldItemId === undefined
        ? {}
        : { heldItemId: row.heldItemId }),
      moves,
    };
  });
}
