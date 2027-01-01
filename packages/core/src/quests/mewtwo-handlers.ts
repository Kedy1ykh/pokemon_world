import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The two code-owned trial handlers for `legendary.mewtwo` (#199).
 *
 * The Creators' Echo is a non-battle restraint trial: the three splice-vats
 * close in the ledgers' order and only then can the last sample be sealed.
 * The Quiet Descent mutes two echo crystals in the order the ledgers show.
 * As with Diancie's trials, each step owns a two-member exclusive flag group:
 * a `held` flag means the step is set, and its reset partner is chosen when a
 * step is attempted out of order. Progress is derived from the held flags.
 */
export const MEWTWO_CREATORS_ECHO_HANDLER_ID = 'legendary.mewtwo.creators-echo';
export const MEWTWO_QUIET_DESCENT_HANDLER_ID = 'legendary.mewtwo.quiet-descent';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

const CREATORS_ECHO_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'mewtwo-annex-vat-1',
    heldFlag: 'legendary.mewtwo.vat-1-held',
    resetFlag: 'legendary.mewtwo.vat-1-unheld',
  },
  {
    interactionId: 'mewtwo-annex-vat-2',
    heldFlag: 'legendary.mewtwo.vat-2-held',
    resetFlag: 'legendary.mewtwo.vat-2-unheld',
  },
  {
    interactionId: 'mewtwo-annex-vat-3',
    heldFlag: 'legendary.mewtwo.vat-3-held',
    resetFlag: 'legendary.mewtwo.vat-3-unheld',
  },
  {
    interactionId: 'mewtwo-annex-sample',
    heldFlag: 'legendary.mewtwo.sample-sealed',
    resetFlag: 'legendary.mewtwo.sample-unsealed',
  },
];

const QUIET_DESCENT_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'mewtwo-echo-west',
    heldFlag: 'legendary.mewtwo.echo-west-held',
    resetFlag: 'legendary.mewtwo.echo-west-unheld',
  },
  {
    interactionId: 'mewtwo-echo-east',
    heldFlag: 'legendary.mewtwo.echo-east-held',
    resetFlag: 'legendary.mewtwo.echo-east-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step
 * is held. Anything else resets the attempted step; a player who skips the
 * first vat cannot close past it, and returning to an earlier vat after a
 * later one is held resets that earlier vat.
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

const creatorsEcho: QuestHandlerImplementation = (invocation) =>
  trialEffects(invocation, CREATORS_ECHO_STEPS);

const quietDescent: QuestHandlerImplementation = (invocation) =>
  trialEffects(invocation, QUIET_DESCENT_STEPS);

export const MEWTWO_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [MEWTWO_CREATORS_ECHO_HANDLER_ID]: creatorsEcho,
    [MEWTWO_QUIET_DESCENT_HANDLER_ID]: quietDescent,
  };
