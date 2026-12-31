import type { Quest } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import { evaluateQuestCondition, type ConditionFacts } from './condition';

/**
 * How the save is projected into the closed condition vocabulary (#42/#82).
 * This is the one place that reads storage; conditions themselves never do.
 */
export interface QuestFactOptions {
  /** The zone's deterministic weather, derived from the saved time phase. */
  readonly weather?: string;
  /**
   * Declared flags whose registry `initial` value is true. They read as set
   * even when an older save predates the content addition.
   */
  readonly initialFlags?: readonly string[];
  /**
   * Quest definitions let the projection derive completed beat ids and
   * objective done ids. Without them only the raw saved facts are exposed.
   */
  readonly questDefinitions?: Readonly<Record<string, Quest>>;
  /**
   * Restrict derived objective ids to one quest so `countAtLeast.objectives`
   * can never count another quest's ready objectives.
   */
  readonly objectiveQuestId?: string;
  /** An explicit derived-objective set, used by callers that already have one. */
  readonly objectives?: ReadonlySet<string>;
}

/**
 * The objective ids whose done conditions hold right now. Objectives are
 * beat-local, so the set is only meaningful for the active beats the caller
 * asks about; quest conditions that count objectives read this same set.
 */
function derivedObjectiveIds(
  snapshot: SaveSnapshot,
  questDefinitions: Readonly<Record<string, Quest>>,
  base: ConditionFacts,
  objectiveQuestId: string | undefined,
): Set<string> {
  const done = new Set<string>();
  let changed = true;
  let iterations = 0;
  while (changed && iterations < 64) {
    changed = false;
    iterations += 1;
    const facts: ConditionFacts = { ...base, objectives: done };
    const questIds =
      objectiveQuestId === undefined
        ? Object.keys(snapshot.quests).sort()
        : [objectiveQuestId];
    for (const questId of questIds) {
      const quest = questDefinitions[questId];
      const entry = snapshot.quests[questId];
      if (quest === undefined || entry === undefined) continue;
      const activeIndex = quest.beats.findIndex(
        (candidate) => candidate.id === entry.beatId,
      );
      if (activeIndex < 0) continue;
      const beats =
        entry.status === 'complete'
          ? quest.beats
          : quest.beats.slice(0, activeIndex + 1);
      for (const beat of beats) {
        for (const objective of beat.objectives) {
          if (done.has(objective.id)) continue;
          if (evaluateQuestCondition(objective.doneWhen, facts)) {
            done.add(objective.id);
            changed = true;
          }
        }
      }
    }
  }
  return done;
}

function completedBeatIdsFor(
  quest: Quest,
  entry: { readonly status: 'active' | 'complete'; readonly beatId: string },
): readonly string[] {
  if (entry.status === 'complete') return quest.beats.map((beat) => beat.id);
  const index = quest.beats.findIndex((beat) => beat.id === entry.beatId);
  if (index <= 0) return [];
  return quest.beats.slice(0, index).map((beat) => beat.id);
}

/**
 * Build the read-only facts a condition evaluates against from a save
 * snapshot. Missing facts stay absent rather than permissive.
 */
export function conditionFactsFromSave(
  snapshot: SaveSnapshot,
  options: QuestFactOptions = {},
): ConditionFacts {
  const items: Record<string, number> = {};
  for (const stack of [
    ...snapshot.bag.items,
    ...snapshot.bag.keyItems,
    ...snapshot.bag.tms,
  ]) {
    items[stack.itemId] = (items[stack.itemId] ?? 0) + stack.quantity;
  }
  const dex: Record<string, { seen: boolean; caught: boolean }> = {};
  const variantFlags = new Set<string>();
  for (const record of snapshot.dexRecords) {
    dex[record.speciesId] = { seen: record.seen, caught: record.caught };
    for (const formKey of record.obtainedVariantFlags) {
      variantFlags.add(`${record.speciesId}/${formKey}`);
    }
  }
  const uniqueSlots: Record<string, boolean> = {};
  for (const slot of snapshot.uniqueSlots) {
    uniqueSlots[slot.speciesId] = slot.state === 'acquired';
  }
  const owned = new Set<string>();
  const instances = [
    ...snapshot.party.instances,
    ...snapshot.boxes.boxes.flatMap((box) => box.instances),
  ];
  for (const instance of instances) {
    owned.add(instance.speciesId);
    owned.add(`${instance.speciesId}/${instance.formKey}`);
  }
  const location = snapshot.location;
  const definitions = options.questDefinitions;
  const quests: Record<
    string,
    {
      status: 'active' | 'complete';
      beatId: string;
      completedBeatIds?: readonly string[];
    }
  > = {};
  for (const [questId, entry] of Object.entries(snapshot.quests)) {
    const quest = definitions?.[questId];
    quests[questId] = {
      status: entry.status,
      beatId: entry.beatId,
      ...(quest === undefined
        ? {}
        : { completedBeatIds: completedBeatIdsFor(quest, entry) }),
    };
  }
  const base: ConditionFacts = {
    flags: new Set([...(options.initialFlags ?? []), ...snapshot.flags]),
    quests,
    items,
    money: snapshot.player.money,
    dex,
    variantFlags,
    uniqueSlots,
    owned,
    fieldAbilities: new Set(snapshot.world.fieldAbilities),
    badges: snapshot.progress.badges.length,
    earnedBadges: new Set(snapshot.progress.badges),
    completionMarks: new Set(snapshot.completion.marks),
    ...(location === null
      ? {}
      : {
          zone: location.zoneId,
          subArea: {
            zoneId: location.zoneId,
            subAreaId: location.subAreaId,
          },
        }),
    timePhase: snapshot.time.phase,
    ...(options.weather === undefined ? {} : { weather: options.weather }),
  };
  const objectives =
    options.objectives ??
    (definitions === undefined
      ? undefined
      : derivedObjectiveIds(
          snapshot,
          definitions,
          base,
          options.objectiveQuestId,
        ));
  return objectives === undefined ? base : { ...base, objectives };
}
