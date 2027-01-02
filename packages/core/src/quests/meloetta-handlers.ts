import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The two code-owned trial handlers for `mythical.meloetta` (#212).
 *
 * `Three Verses` sets one recovered harbor verse into the tide-chime at a
 * time. Each verse is only accepted after its harbor folk was heard, and a
 * verse attempted out of order resets that chime. `Three-Part Round` rings
 * the three bells as call-and-response rounds: each completed round restores
 * its verse and lights a choir-niche, while a missed round resets that round
 * and darkens its niche. Both trials use the same held/reset exclusive-group
 * pattern as Diancie's ledges, so a wrong attempt clears the step without a
 * failure counter or pending instance.
 */
export const MELOETTA_THREE_VERSES_HANDLER_ID = 'mythical.meloetta.three-verses';
export const MELOETTA_THREE_PART_ROUND_HANDLER_ID =
  'mythical.meloetta.three-part-round';

interface VerseStep {
  readonly interactionId: string;
  readonly heardFlag: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

const THREE_VERSE_STEPS: readonly VerseStep[] = [
  {
    interactionId: 'meloetta-set-verse-one',
    heardFlag: 'world.meloetta.festival-master-heard',
    heldFlag: 'mythical.meloetta.verse-one-held',
    resetFlag: 'mythical.meloetta.verse-one-unheld',
  },
  {
    interactionId: 'meloetta-set-verse-two',
    heardFlag: 'world.meloetta.boat-song-singer-heard',
    heldFlag: 'mythical.meloetta.verse-two-held',
    resetFlag: 'mythical.meloetta.verse-two-unheld',
  },
  {
    interactionId: 'meloetta-set-verse-three',
    heardFlag: 'world.meloetta.tune-keeper-heard',
    heldFlag: 'mythical.meloetta.verse-three-held',
    resetFlag: 'mythical.meloetta.verse-three-unheld',
  },
];

interface RoundStep {
  readonly interactionId: string;
  readonly verseFlag: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
  readonly nicheLitFlag: string;
  readonly nicheDarkFlag: string;
}

const THREE_PART_ROUND_STEPS: readonly RoundStep[] = [
  {
    interactionId: 'meloetta-round-one',
    verseFlag: 'mythical.meloetta.verse-one-held',
    heldFlag: 'mythical.meloetta.round-one-held',
    resetFlag: 'mythical.meloetta.round-one-unheld',
    nicheLitFlag: 'mythical.meloetta.niche-one-lit',
    nicheDarkFlag: 'mythical.meloetta.niche-one-dark',
  },
  {
    interactionId: 'meloetta-round-two',
    verseFlag: 'mythical.meloetta.verse-two-held',
    heldFlag: 'mythical.meloetta.round-two-held',
    resetFlag: 'mythical.meloetta.round-two-unheld',
    nicheLitFlag: 'mythical.meloetta.niche-two-lit',
    nicheDarkFlag: 'mythical.meloetta.niche-two-dark',
  },
  {
    interactionId: 'meloetta-round-three',
    verseFlag: 'mythical.meloetta.verse-three-held',
    heldFlag: 'mythical.meloetta.round-three-held',
    resetFlag: 'mythical.meloetta.round-three-unheld',
    nicheLitFlag: 'mythical.meloetta.niche-three-lit',
    nicheDarkFlag: 'mythical.meloetta.niche-three-dark',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step holds only when its prerequisite is satisfied, every earlier step
 * is held, and no later step is held. Returning to an earlier step after a
 * later one is held unwinds the order: attempt the later held steps first to
 * reset them, then redo the round from the start.
 */
function orderedStepHolds(
  invocation: QuestHandlerInvocation,
  steps: readonly { readonly interactionId: string; readonly heldFlag: string }[],
  stepIndex: number,
  prerequisite: boolean,
): boolean {
  if (!prerequisite) return false;
  const earlierHeld = steps
    .slice(0, stepIndex)
    .every((earlier) => hasFlag(invocation.snapshot, earlier.heldFlag));
  const laterHeld = steps
    .slice(stepIndex + 1)
    .some((later) => hasFlag(invocation.snapshot, later.heldFlag));
  return earlierHeld && !laterHeld;
}

const threeVerses: QuestHandlerImplementation = (invocation) => {
  const stepIndex = THREE_VERSE_STEPS.findIndex(
    (step) => step.interactionId === invocation.interactionId,
  );
  if (stepIndex < 0) return [];
  const step = THREE_VERSE_STEPS[stepIndex]!;
  const holds = orderedStepHolds(
    invocation,
    THREE_VERSE_STEPS,
    stepIndex,
    hasFlag(invocation.snapshot, step.heardFlag),
  );
  const effect: Effect = { choose: holds ? step.heldFlag : step.resetFlag };
  return [effect];
};

const threePartRound: QuestHandlerImplementation = (invocation) => {
  const stepIndex = THREE_PART_ROUND_STEPS.findIndex(
    (step) => step.interactionId === invocation.interactionId,
  );
  if (stepIndex < 0) return [];
  const step = THREE_PART_ROUND_STEPS[stepIndex]!;
  const holds = orderedStepHolds(
    invocation,
    THREE_PART_ROUND_STEPS,
    stepIndex,
    hasFlag(invocation.snapshot, step.verseFlag),
  );
  return [
    { choose: holds ? step.heldFlag : step.resetFlag },
    { choose: holds ? step.nicheLitFlag : step.nicheDarkFlag },
  ];
};

export const MELOETTA_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [MELOETTA_THREE_VERSES_HANDLER_ID]: threeVerses,
    [MELOETTA_THREE_PART_ROUND_HANDLER_ID]: threePartRound,
  };
