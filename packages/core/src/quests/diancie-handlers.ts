import type { Effect } from '../content/records/quests';
import type { SaveSnapshotV1 } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The two code-owned trial handlers for `mythical.diancie` (#84).
 *
 * A trial is three ordered steps. Each step owns a two-member exclusive flag
 * group: a `held` flag means the peg/strut is set, and its `reset` partner is
 * chosen when the step is attempted out of order. `choose` is the only effect
 * in the shared vocabulary that can clear a previously held step, so a wrong
 * attempt resets that step's ledge without any failure counter or pending
 * instance. Progress is derived from the three held flags.
 */
export const DIANCIE_CARBINK_DANCE_HANDLER_ID = 'mythical.diancie.carbink-dance';
export const DIANCIE_DIAMOND_STORM_HANDLER_ID = 'mythical.diancie.diamond-storm';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

const CARBINK_DANCE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'diancie-ledge-bow',
    heldFlag: 'mythical.diancie.peg-bow-held',
    resetFlag: 'mythical.diancie.peg-bow-unheld',
  },
  {
    interactionId: 'diancie-ledge-brace',
    heldFlag: 'mythical.diancie.peg-brace-held',
    resetFlag: 'mythical.diancie.peg-brace-unheld',
  },
  {
    interactionId: 'diancie-ledge-bloom',
    heldFlag: 'mythical.diancie.peg-bloom-held',
    resetFlag: 'mythical.diancie.peg-bloom-unheld',
  },
];

const DIAMOND_STORM_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'diancie-seam-bow',
    heldFlag: 'mythical.diancie.strut-bow-held',
    resetFlag: 'mythical.diancie.strut-bow-unheld',
  },
  {
    interactionId: 'diancie-seam-brace',
    heldFlag: 'mythical.diancie.strut-brace-held',
    resetFlag: 'mythical.diancie.strut-brace-unheld',
  },
  {
    interactionId: 'diancie-seam-bloom',
    heldFlag: 'mythical.diancie.strut-bloom-held',
    resetFlag: 'mythical.diancie.strut-bloom-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshotV1, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step
 * is held. Anything else resets the attempted step; a player who skips the
 * bow cannot brace or bloom past it, and returning to an earlier step after
 * a later one is held resets that earlier step.
 */
function trialEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly TrialStep[],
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
    {
      choose: earlierHeld && !laterHeld ? step.heldFlag : step.resetFlag,
    },
  ];
}

const carbinkDance: QuestHandlerImplementation = (invocation) =>
  trialEffects(invocation, CARBINK_DANCE_STEPS);

const diamondStorm: QuestHandlerImplementation = (invocation) =>
  trialEffects(invocation, DIAMOND_STORM_STEPS);

export const DIANCIE_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [DIANCIE_CARBINK_DANCE_HANDLER_ID]: carbinkDance,
    [DIANCIE_DIAMOND_STORM_HANDLER_ID]: diamondStorm,
  };
