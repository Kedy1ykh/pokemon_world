import type { Condition } from '../content/records/quests';

/** One non-composite condition leaf with its address in the condition tree. */
export interface ConditionLeaf {
  readonly location: string;
  readonly condition: Condition;
}

/**
 * Flatten a condition tree into its leaves. `all`, `any`, and `not` are
 * structural; every other variant is a leaf. One traversal keeps content
 * validation, progression analysis, and world selection in sync when the
 * closed vocabulary grows.
 */
export function collectConditionLeaves(
  condition: Condition,
  location = '',
): ConditionLeaf[] {
  if ('all' in condition) {
    return condition.all.flatMap((entry, index) =>
      collectConditionLeaves(entry, `${location}.all[${index}]`),
    );
  }
  if ('any' in condition) {
    return condition.any.flatMap((entry, index) =>
      collectConditionLeaves(entry, `${location}.any[${index}]`),
    );
  }
  if ('not' in condition) {
    return collectConditionLeaves(condition.not, `${location}.not`);
  }
  const key = Object.keys(condition)[0]!;
  return [{ location: `${location}.${key}`, condition }];
}

/**
 * The read-only facts a condition evaluates against. The application builds
 * these from a save snapshot and derived world facts; content never reaches
 * into storage. Later quest runtime work (#82) extends the same vocabulary.
 */
export interface ConditionFacts {
  readonly flags?: ReadonlySet<string>;
  readonly quests?: Readonly<
    Record<
      string,
      {
        readonly status: 'active' | 'complete';
        readonly beatId: string;
        readonly completedBeatIds?: readonly string[];
      }
    >
  >;
  readonly items?: Readonly<Record<string, number>>;
  readonly money?: number;
  readonly dex?: Readonly<
    Record<string, { readonly seen: boolean; readonly caught: boolean }>
  >;
  /** Keys are `${speciesId}/${formKey}` for obtained variant forms. */
  readonly variantFlags?: ReadonlySet<string>;
  /** speciesId -> acquired. Absence means the slot is unacquired. */
  readonly uniqueSlots?: Readonly<Record<string, boolean>>;
  /** Keys are speciesId or `${speciesId}/${formKey}`. */
  readonly owned?: ReadonlySet<string>;
  readonly fieldAbilities?: ReadonlySet<string>;
  readonly badges?: number;
  /** Badge ids earned in this save. Absence means no badge matches. */
  readonly earnedBadges?: ReadonlySet<string>;
  readonly completionMarks?: ReadonlySet<string>;
  readonly zone?: string;
  readonly subArea?: { readonly zoneId: string; readonly subAreaId: string };
  readonly timePhase?: string;
  readonly weather?: string;
  /** Objective ids whose done condition is derived true. */
  readonly objectives?: ReadonlySet<string>;
}

/**
 * Evaluate the closed #42 condition grammar. Missing facts are false, never
 * a permissive default: content that reads a fact the runtime does not yet
 * provide must not accidentally pass a gate.
 */
export function evaluateQuestCondition(
  condition: Condition,
  facts: ConditionFacts,
): boolean {
  if ('all' in condition) {
    return condition.all.every((entry) => evaluateQuestCondition(entry, facts));
  }
  if ('any' in condition) {
    return condition.any.some((entry) => evaluateQuestCondition(entry, facts));
  }
  if ('not' in condition) {
    return !evaluateQuestCondition(condition.not, facts);
  }
  if ('flag' in condition) {
    return facts.flags?.has(condition.flag) === true;
  }
  if ('questStatus' in condition) {
    const quest = facts.quests?.[condition.questStatus];
    if (quest === undefined) return false;
    if (condition.status !== undefined && quest.status !== condition.status) {
      return false;
    }
    if (condition.beatId !== undefined) {
      return (
        quest.beatId === condition.beatId ||
        quest.completedBeatIds?.includes(condition.beatId) === true
      );
    }
    return true;
  }
  if ('itemAtLeast' in condition) {
    const count = facts.items?.[condition.itemAtLeast.itemId] ?? 0;
    return count >= condition.itemAtLeast.count;
  }
  if ('moneyAtLeast' in condition) {
    return (facts.money ?? 0) >= condition.moneyAtLeast;
  }
  if ('dex' in condition) {
    const record = facts.dex?.[condition.dex.speciesId];
    if (record === undefined) return false;
    return condition.dex.state === 'caught' ? record.caught : record.seen;
  }
  if ('variantFlag' in condition) {
    return (
      facts.variantFlags?.has(
        `${condition.variantFlag.speciesId}/${condition.variantFlag.formKey}`,
      ) === true
    );
  }
  if ('uniqueSlot' in condition) {
    const acquired = facts.uniqueSlots?.[condition.uniqueSlot.speciesId] === true;
    return condition.uniqueSlot.state === 'acquired' ? acquired : !acquired;
  }
  if ('owned' in condition) {
    const owned = facts.owned;
    if (owned === undefined) return false;
    if (condition.owned.formKey === undefined) {
      return owned.has(condition.owned.speciesId);
    }
    return owned.has(`${condition.owned.speciesId}/${condition.owned.formKey}`);
  }
  if ('fieldAbility' in condition) {
    return facts.fieldAbilities?.has(condition.fieldAbility) === true;
  }
  if ('badgeAtLeast' in condition) {
    return (facts.badges ?? 0) >= condition.badgeAtLeast;
  }
  if ('badge' in condition) {
    return facts.earnedBadges?.has(condition.badge) === true;
  }
  if ('completionMark' in condition) {
    return facts.completionMarks?.has(condition.completionMark) === true;
  }
  if ('zone' in condition) {
    return facts.zone === condition.zone;
  }
  if ('subArea' in condition) {
    return (
      facts.subArea?.zoneId === condition.subArea.zoneId &&
      facts.subArea?.subAreaId === condition.subArea.subAreaId
    );
  }
  if ('timePhase' in condition) {
    return facts.timePhase === condition.timePhase;
  }
  if ('weather' in condition) {
    return facts.weather === condition.weather;
  }
  if ('countAtLeast' in condition) {
    let total = 0;
    for (const flagId of condition.countAtLeast.flags ?? []) {
      if (facts.flags?.has(flagId) === true) total += 1;
    }
    for (const objectiveId of condition.countAtLeast.objectives ?? []) {
      if (facts.objectives?.has(objectiveId) === true) total += 1;
    }
    return total >= condition.countAtLeast.n;
  }
  return false;
}
