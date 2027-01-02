import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The two code-owned trial handlers for `mythical.genesect` (#212).
 *
 * `Survey Notes` reads the three torn notes in their strata order: a cut read
 * before its earlier notes is missing the sequence and resets that cut.
 * `Four Hunter-Molts` frees the four amber-sealed molts with the elemental
 * cutters in the notes' order (douse, burn, shock, chill); applying a cutter
 * out of order cracks that amber and resets that molt. Both use the held/reset
 * exclusive-group pattern, so a miss clears the step without a failure counter.
 */
export const GENESECT_SURVEY_NOTES_HANDLER_ID = 'mythical.genesect.survey-notes';
export const GENESECT_FOUR_HUNTER_MOLTS_HANDLER_ID =
  'mythical.genesect.four-hunter-molts';

interface NoteStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

const SURVEY_NOTE_STEPS: readonly NoteStep[] = [
  {
    interactionId: 'genesect-survey-note-1',
    heldFlag: 'mythical.genesect.note-one-held',
    resetFlag: 'mythical.genesect.note-one-unheld',
  },
  {
    interactionId: 'genesect-survey-note-2',
    heldFlag: 'mythical.genesect.note-two-held',
    resetFlag: 'mythical.genesect.note-two-unheld',
  },
  {
    interactionId: 'genesect-survey-note-3',
    heldFlag: 'mythical.genesect.note-three-held',
    resetFlag: 'mythical.genesect.note-three-unheld',
  },
];

const FOUR_HUNTER_MOLT_STEPS: readonly NoteStep[] = [
  {
    interactionId: 'genesect-molt-douse',
    heldFlag: 'mythical.genesect.molt-douse-held',
    resetFlag: 'mythical.genesect.molt-douse-unheld',
  },
  {
    interactionId: 'genesect-molt-burn',
    heldFlag: 'mythical.genesect.molt-burn-held',
    resetFlag: 'mythical.genesect.molt-burn-unheld',
  },
  {
    interactionId: 'genesect-molt-shock',
    heldFlag: 'mythical.genesect.molt-shock-held',
    resetFlag: 'mythical.genesect.molt-shock-unheld',
  },
  {
    interactionId: 'genesect-molt-chill',
    heldFlag: 'mythical.genesect.molt-chill-held',
    resetFlag: 'mythical.genesect.molt-chill-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

function orderedTrialEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly NoteStep[],
): readonly Effect[] {
  const stepIndex = steps.findIndex(
    (step) => step.interactionId === invocation.interactionId,
  );
  if (stepIndex < 0) return [];
  const step = steps[stepIndex]!;
  const earlierHeld = steps
    .slice(0, stepIndex)
    .every((earlier) => hasFlag(invocation.snapshot, earlier.heldFlag));
  const laterHeld = steps
    .slice(stepIndex + 1)
    .some((later) => hasFlag(invocation.snapshot, later.heldFlag));
  return [
    { choose: earlierHeld && !laterHeld ? step.heldFlag : step.resetFlag },
  ];
}

const surveyNotes: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, SURVEY_NOTE_STEPS);

const fourHunterMolts: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, FOUR_HUNTER_MOLT_STEPS);

export const GENESECT_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [GENESECT_SURVEY_NOTES_HANDLER_ID]: surveyNotes,
    [GENESECT_FOUR_HUNTER_MOLTS_HANDLER_ID]: fourHunterMolts,
  };
