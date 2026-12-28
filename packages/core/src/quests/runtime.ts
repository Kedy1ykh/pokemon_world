import type {
  JournalDiscovery,
  Quest,
  QuestKind,
} from '../content/records/quests';
import { replaceSaveBody } from '../save/mutate';
import type { SaveContentFacts } from '../save/records';
import type { SaveSnapshot } from '../save/snapshot';
import { evaluateQuestCondition, type ConditionFacts } from './condition';
import {
  applyQuestEffects,
  type QuestEffectContext,
  type QuestEffectFailureReason,
} from './effects';
import { conditionFactsFromSave } from './facts';

/**
 * The pure quest runtime (#42/#82). Content supplies quest definitions,
 * flag groups, and domain hooks; this module owns beat ordering, objective
 * derivation, once-only effects/rewards, and the journal projection.
 */
export interface QuestRuntimeOptions {
  readonly questDefinitions: Readonly<Record<string, Quest>>;
  readonly flagGroups?: Readonly<Record<string, string>>;
  /** Save content facts for effect validation (admitted item ids). */
  readonly facts?: SaveContentFacts;
  /** The current zone's derived weather, never stored in the save. */
  readonly weather?: string;
  /** Registry initial-true flags, visible even on saves that predate them. */
  readonly initialFlags?: readonly string[];
  /** The one domain acquisition operation, injected by the application. */
  readonly acquireUnique?: QuestEffectContext['acquireUnique'];
}

export interface QuestBeatCompletedEvent {
  readonly type: 'beat-complete';
  readonly questId: string;
  readonly beatId: string;
}

export interface QuestCompletedEvent {
  readonly type: 'quest-complete';
  readonly questId: string;
}

export type QuestAdvanceEvent = QuestBeatCompletedEvent | QuestCompletedEvent;

export type QuestAdvanceFailureReason =
  | QuestEffectFailureReason
  | 'advance-loop';

export type QuestAdvanceResult =
  | {
      readonly ok: true;
      readonly snapshot: SaveSnapshot;
      readonly events: readonly QuestAdvanceEvent[];
    }
  | {
      readonly ok: false;
      readonly reason: QuestAdvanceFailureReason;
      readonly questId: string;
      readonly beatId: string;
      readonly effectIndex?: number;
    };

function effectContext(
  options: QuestRuntimeOptions,
): QuestEffectContext {
  return {
    ...(options.facts === undefined ? {} : { facts: options.facts }),
    ...(options.flagGroups === undefined
      ? {}
      : { flagGroups: options.flagGroups }),
    ...(options.acquireUnique === undefined
      ? {}
      : { acquireUnique: options.acquireUnique }),
    discoverQuest: (snapshot, questId) =>
      discoverQuestInSnapshot(snapshot, questId, options.questDefinitions),
  };
}

/**
 * Add a discovered quest at its first beat. Discovery is idempotent: an
 * already-discovered quest keeps its current beat and status.
 */
export function discoverQuestInSnapshot(
  snapshot: SaveSnapshot,
  questId: string,
  questDefinitions: Readonly<Record<string, Quest>>,
): SaveSnapshot {
  if (snapshot.quests[questId] !== undefined) return snapshot;
  const firstBeat = questDefinitions[questId]?.beats[0];
  if (firstBeat === undefined) return snapshot;
  return replaceSaveBody(snapshot, {
    quests: {
      ...snapshot.quests,
      [questId]: { status: 'active', beatId: firstBeat.id },
    },
  });
}

/** The current beat index for a saved quest, or -1 when it cannot resolve. */
export function questBeatIndex(
  quest: Quest,
  entry: { readonly beatId: string },
): number {
  return quest.beats.findIndex((beat) => beat.id === entry.beatId);
}

/**
 * The active beat's objectives with derived done/progress. Objectives are
 * all-required and may complete in any order; nothing here is stored.
 */
function objectivesDone(
  beat: Quest['beats'][number],
  facts: ConditionFacts,
): Set<string> {
  const done = new Set<string>();
  for (const objective of beat.objectives) {
    if (evaluateQuestCondition(objective.doneWhen, facts)) {
      done.add(objective.id);
    }
  }
  return done;
}

/**
 * Advance every discovered quest as far as its derived conditions allow:
 * apply a completed beat's effects once, activate the next beat, and on the
 * final beat apply the quest rewards once and mark the quest complete.
 *
 * Effects are applied through the shared effect path, so this never writes a
 * save section directly. The returned snapshot is the input snapshot when no
 * beat was completed.
 */
export function advanceQuests(
  snapshot: SaveSnapshot,
  options: QuestRuntimeOptions,
): QuestAdvanceResult {
  let current = snapshot;
  const events: QuestAdvanceEvent[] = [];
  const context = effectContext(options);
  const guard = Object.keys(snapshot.quests).length * 8 + 8;
  for (let pass = 0; pass < guard; pass += 1) {
    let advanced = false;
    for (const questId of Object.keys(current.quests).sort()) {
      const entry = current.quests[questId]!;
      if (entry.status !== 'active') continue;
      const quest = options.questDefinitions[questId];
      if (quest === undefined) continue;
      const beatIndex = questBeatIndex(quest, entry);
      if (beatIndex < 0) continue;
      const beat = quest.beats[beatIndex]!;
      const facts = conditionFactsFromSave(current, {
        questDefinitions: options.questDefinitions,
        ...(options.weather === undefined ? {} : { weather: options.weather }),
        ...(options.initialFlags === undefined
          ? {}
          : { initialFlags: options.initialFlags }),
        objectiveQuestId: questId,
      });
      const done = objectivesDone(beat, facts);
      const objectivesComplete = beat.objectives.every((objective) =>
        done.has(objective.id),
      );
      if (!objectivesComplete) continue;
      if (
        beat.completeWhen !== undefined &&
        !evaluateQuestCondition(beat.completeWhen, facts)
      ) {
        continue;
      }
      if (beat.effects !== undefined && beat.effects.length > 0) {
        const applied = applyQuestEffects(current, beat.effects, context);
        if (!applied.ok) {
          return {
            ok: false,
            reason: applied.reason,
            questId,
            beatId: beat.id,
            effectIndex: applied.effectIndex,
          };
        }
        current = applied.snapshot;
      }
      events.push({ type: 'beat-complete', questId, beatId: beat.id });
      if (beatIndex === quest.beats.length - 1) {
        if (quest.rewards !== undefined && quest.rewards.length > 0) {
          const rewarded = applyQuestEffects(current, quest.rewards, context);
          if (!rewarded.ok) {
            return {
              ok: false,
              reason: rewarded.reason,
              questId,
              beatId: beat.id,
              effectIndex: rewarded.effectIndex,
            };
          }
          current = rewarded.snapshot;
        }
        current = replaceSaveBody(current, {
          quests: {
            ...current.quests,
            [questId]: { status: 'complete', beatId: beat.id },
          },
        });
        events.push({ type: 'quest-complete', questId });
      } else {
        const next = quest.beats[beatIndex + 1]!;
        current = replaceSaveBody(current, {
          quests: {
            ...current.quests,
            [questId]: { status: 'active', beatId: next.id },
          },
        });
      }
      advanced = true;
      break;
    }
    if (!advanced) {
      return { ok: true, snapshot: current, events };
    }
  }
  const last = Object.keys(current.quests).sort()[0] ?? '';
  return {
    ok: false,
    reason: 'advance-loop',
    questId: last,
    beatId: current.quests[last]?.beatId ?? '',
  };
}

export const JOURNAL_CATEGORIES = [
  'main',
  'side',
  'legendary-mythical',
  'discoveries',
] as const;
export type JournalCategory = (typeof JOURNAL_CATEGORIES)[number];

export interface JournalObjectiveView {
  readonly id: string;
  readonly text: string;
  readonly done: boolean;
  /** Present only for objectives declared with a flag-count progress. */
  readonly current?: number;
  readonly target?: number;
  readonly assistHint?: string;
}

export interface JournalQuestEntryView {
  readonly kind: 'quest';
  readonly id: string;
  readonly category: Exclude<JournalCategory, 'discoveries'>;
  readonly title: string;
  readonly prose: string;
  readonly status: 'active' | 'complete';
  readonly beatId: string;
  readonly beatTitle: string;
  readonly beatGoal: string;
  readonly beatJournalLead?: string;
  readonly objectives: readonly JournalObjectiveView[];
}

export interface JournalDiscoveryEntryView {
  readonly kind: 'discovery';
  readonly id: string;
  readonly category: 'discoveries';
  readonly title: string;
  readonly prose: string;
}

export type JournalEntryView =
  | JournalQuestEntryView
  | JournalDiscoveryEntryView;

export interface JournalView {
  readonly entries: readonly JournalEntryView[];
}

export interface JournalProjectionOptions {
  readonly questDefinitions: Readonly<Record<string, Quest>>;
  readonly discoveries: readonly JournalDiscovery[];
  /** The current zone's derived weather, never stored in the save. */
  readonly weather?: string;
  /** Registry initial-true flags, visible even on saves that predate them. */
  readonly initialFlags?: readonly string[];
}

function categoryOrder(kind: QuestKind): number {
  return JOURNAL_CATEGORIES.indexOf(kind);
}

function progressCount(
  flags: readonly string[],
  facts: ConditionFacts,
): number {
  let count = 0;
  for (const flagId of flags) {
    if (facts.flags?.has(flagId) === true) count += 1;
  }
  return count;
}

/**
 * The derived journal (#42): only discovered quests and recorded discoveries
 * appear, and every objective's done/progress is recomputed from the save.
 */
export function projectJournal(
  snapshot: SaveSnapshot,
  options: JournalProjectionOptions,
): JournalView {
  const factOptions = {
    questDefinitions: options.questDefinitions,
    ...(options.weather === undefined ? {} : { weather: options.weather }),
    ...(options.initialFlags === undefined
      ? {}
      : { initialFlags: options.initialFlags }),
  };
  const baseFacts = conditionFactsFromSave(snapshot, factOptions);
  const questEntries: JournalQuestEntryView[] = [];
  for (const questId of Object.keys(snapshot.quests).sort()) {
    const entry = snapshot.quests[questId]!;
    const quest = options.questDefinitions[questId];
    if (quest === undefined) continue;
    const beatIndex = questBeatIndex(quest, entry);
    if (beatIndex < 0) continue;
    const beat = quest.beats[beatIndex]!;
    const facts = conditionFactsFromSave(snapshot, {
      ...factOptions,
      objectiveQuestId: questId,
    });
    const objectives = beat.objectives.map((objective) => {
      const done = evaluateQuestCondition(objective.doneWhen, facts);
      return {
        id: objective.id,
        text: objective.text,
        done,
        ...(objective.progress === undefined
          ? {}
          : {
              current: progressCount(objective.progress.flags, facts),
              target: objective.progress.target,
            }),
        ...(objective.assistHint === undefined
          ? {}
          : { assistHint: objective.assistHint }),
      };
    });
    questEntries.push({
      kind: 'quest',
      id: quest.id,
      category: quest.kind,
      title: quest.title,
      prose: quest.journal.lead,
      status: entry.status,
      beatId: beat.id,
      beatTitle: beat.title,
      beatGoal: beat.goal,
      ...(beat.journalLead === undefined
        ? {}
        : { beatJournalLead: beat.journalLead }),
      objectives,
    });
  }
  const sortedQuests = [...questEntries].sort(
    (left, right) =>
      categoryOrder(left.category) - categoryOrder(right.category) ||
      (left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
  );
  const entries: JournalEntryView[] = [...sortedQuests];
  for (const discovery of [...options.discoveries].sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
  )) {
    if (baseFacts.flags?.has(`discovery.${discovery.id}`) !== true) continue;
    entries.push({
      kind: 'discovery',
      id: discovery.id,
      category: 'discoveries',
      title: discovery.title,
      prose: discovery.prose,
    });
  }
  return { entries };
}
