import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for the Gen VI-B Mythical quests (#214).
 *
 * Hoopa's Three Ring-Marks, The Ringed Hoard, and The Hoard Returned are
 * ordered trials. The ring-marks and ring-gates are taken in the riddle's
 * given order; the stolen treasures are returned through their rings in the
 * reverse order. Each correct Ringed Hoard step also pockets its seal-piece.
 * Volcanion's Three Survey-Marks, The Level-Ground Vent, and The Springs'
 * Return are ordered trials that all follow the survey order.
 */
export const HOOPA_THREE_RING_MARKS_HANDLER_ID = 'mythical.hoopa.three-ring-marks';
export const HOOPA_RINGED_HOARD_HANDLER_ID = 'mythical.hoopa.ringed-hoard';
export const HOOPA_HOARD_RETURNED_HANDLER_ID = 'mythical.hoopa.hoard-returned';
export const VOLCANION_THREE_SURVEY_MARKS_HANDLER_ID =
  'mythical.volcanion.three-survey-marks';
export const VOLCANION_LEVEL_GROUND_VENT_HANDLER_ID =
  'mythical.volcanion.level-ground-vent';
export const VOLCANION_SPRINGS_RETURN_HANDLER_ID =
  'mythical.volcanion.springs-return';

interface OrderedStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
  /** Flags the step also sets when it is taken in the authored order. */
  readonly extraFlags?: readonly string[];
}

const HOOPA_ANCHOR_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'hoopa-anchor-sinkhole',
    heldFlag: 'mythical.hoopa.anchor-sinkhole-held',
    resetFlag: 'mythical.hoopa.anchor-sinkhole-unheld',
  },
  {
    interactionId: 'hoopa-anchor-tombs',
    heldFlag: 'mythical.hoopa.anchor-tombs-held',
    resetFlag: 'mythical.hoopa.anchor-tombs-unheld',
  },
  {
    interactionId: 'hoopa-anchor-deadline',
    heldFlag: 'mythical.hoopa.anchor-deadline-held',
    resetFlag: 'mythical.hoopa.anchor-deadline-unheld',
  },
];

const HOOPA_RING_GATE_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'hoopa-ring-gate-oasis',
    heldFlag: 'mythical.hoopa.gate-oasis-held',
    resetFlag: 'mythical.hoopa.gate-oasis-unheld',
    extraFlags: ['mythical.hoopa.seal-piece-oasis'],
  },
  {
    interactionId: 'hoopa-ring-gate-works',
    heldFlag: 'mythical.hoopa.gate-works-held',
    resetFlag: 'mythical.hoopa.gate-works-unheld',
    extraFlags: ['mythical.hoopa.seal-piece-works'],
  },
  {
    interactionId: 'hoopa-ring-gate-port',
    heldFlag: 'mythical.hoopa.gate-port-held',
    resetFlag: 'mythical.hoopa.gate-port-unheld',
    extraFlags: ['mythical.hoopa.seal-piece-port'],
  },
];

const HOOPA_RETURN_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'hoopa-ring-return-port',
    heldFlag: 'mythical.hoopa.treasure-port-held',
    resetFlag: 'mythical.hoopa.treasure-port-unheld',
  },
  {
    interactionId: 'hoopa-ring-return-works',
    heldFlag: 'mythical.hoopa.treasure-works-held',
    resetFlag: 'mythical.hoopa.treasure-works-unheld',
  },
  {
    interactionId: 'hoopa-ring-return-oasis',
    heldFlag: 'mythical.hoopa.treasure-oasis-held',
    resetFlag: 'mythical.hoopa.treasure-oasis-unheld',
  },
];

const VOLCANION_SURVEY_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'volcanion-survey-south-foot',
    heldFlag: 'mythical.volcanion.survey-south-foot-held',
    resetFlag: 'mythical.volcanion.survey-south-foot-unheld',
  },
  {
    interactionId: 'volcanion-survey-high-marker',
    heldFlag: 'mythical.volcanion.survey-high-marker-held',
    resetFlag: 'mythical.volcanion.survey-high-marker-unheld',
  },
  {
    interactionId: 'volcanion-survey-cave-rim',
    heldFlag: 'mythical.volcanion.survey-cave-rim-held',
    resetFlag: 'mythical.volcanion.survey-cave-rim-unheld',
  },
];

const VOLCANION_CHANNEL_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'volcanion-vent-channel-south-foot',
    heldFlag: 'mythical.volcanion.vent-channel-south-foot-held',
    resetFlag: 'mythical.volcanion.vent-channel-south-foot-unheld',
  },
  {
    interactionId: 'volcanion-vent-channel-high-marker',
    heldFlag: 'mythical.volcanion.vent-channel-high-marker-held',
    resetFlag: 'mythical.volcanion.vent-channel-high-marker-unheld',
  },
  {
    interactionId: 'volcanion-vent-channel-cave-rim',
    heldFlag: 'mythical.volcanion.vent-channel-cave-rim-held',
    resetFlag: 'mythical.volcanion.vent-channel-cave-rim-unheld',
  },
];

const VOLCANION_SPRING_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'volcanion-spring-gate-south-foot',
    heldFlag: 'mythical.volcanion.spring-gate-south-foot-held',
    resetFlag: 'mythical.volcanion.spring-gate-south-foot-unheld',
  },
  {
    interactionId: 'volcanion-spring-gate-high-marker',
    heldFlag: 'mythical.volcanion.spring-gate-high-marker-held',
    resetFlag: 'mythical.volcanion.spring-gate-high-marker-unheld',
  },
  {
    interactionId: 'volcanion-spring-gate-cave-rim',
    heldFlag: 'mythical.volcanion.spring-gate-cave-rim-held',
    resetFlag: 'mythical.volcanion.spring-gate-cave-rim-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step is
 * held. Anything else resets the attempted step, so the player must take the
 * steps in the authored order and cannot skip across the trial.
 */
function orderedTrialEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly OrderedStep[],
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
  if (!earlierHeld || laterHeld) return [{ choose: step.resetFlag }];
  return [
    { choose: step.heldFlag },
    ...(step.extraFlags ?? []).map((flag) => ({ setFlag: flag })),
  ];
}

const hoopaThreeRingMarks: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, HOOPA_ANCHOR_STEPS);

const hoopaRingedHoard: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, HOOPA_RING_GATE_STEPS);

const hoopaHoardReturned: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, HOOPA_RETURN_STEPS);

const volcanionThreeSurveyMarks: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, VOLCANION_SURVEY_STEPS);

const volcanionLevelGroundVent: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, VOLCANION_CHANNEL_STEPS);

const volcanionSpringsReturn: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, VOLCANION_SPRING_STEPS);

export const GEN6B_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [HOOPA_THREE_RING_MARKS_HANDLER_ID]: hoopaThreeRingMarks,
    [HOOPA_RINGED_HOARD_HANDLER_ID]: hoopaRingedHoard,
    [HOOPA_HOARD_RETURNED_HANDLER_ID]: hoopaHoardReturned,
    [VOLCANION_THREE_SURVEY_MARKS_HANDLER_ID]: volcanionThreeSurveyMarks,
    [VOLCANION_LEVEL_GROUND_VENT_HANDLER_ID]: volcanionLevelGroundVent,
    [VOLCANION_SPRINGS_RETURN_HANDLER_ID]: volcanionSpringsReturn,
  };
