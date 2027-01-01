import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * Code-owned signature-trial handlers for the Generation I birds (#198):
 * Articuno's Whiteout Passage, Zapdos's Struck Spire, and Moltres's Borrowed
 * Ember.
 *
 * Each trial is a short ordered set of steps. Every step owns a two-member
 * exclusive flag group: a `held` flag means that keystone / coil / shelter /
 * bowl is set, and its `reset` partner is chosen when the step is attempted
 * out of order. `choose` is the only effect in the shared vocabulary that can
 * clear a previously held step, so a wrong attempt pushes the player back to
 * the last completed landing without any failure counter or pending instance.
 * Progress is derived from the held flags; the quest beat completes on the
 * count and never reads another quest's state.
 */
export const ARTICUNO_WHITEOUT_PASSAGE_HANDLER_ID =
  'legendary.articuno.whiteout-passage';
export const ZAPDOS_STRUCK_SPIRE_HANDLER_ID = 'legendary.zapdos.struck-spire';
export const MOLTRES_BORROWED_EMBER_HANDLER_ID =
  'legendary.moltres.borrowed-ember';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

const WHITEOUT_PASSAGE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'articuno-keystone-first',
    heldFlag: 'legendary.articuno.keystone-first-held',
    resetFlag: 'legendary.articuno.keystone-first-unheld',
  },
  {
    interactionId: 'articuno-keystone-second',
    heldFlag: 'legendary.articuno.keystone-second-held',
    resetFlag: 'legendary.articuno.keystone-second-unheld',
  },
  {
    interactionId: 'articuno-keystone-third',
    heldFlag: 'legendary.articuno.keystone-third-held',
    resetFlag: 'legendary.articuno.keystone-third-unheld',
  },
];

const STRUCK_SPIRE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'zapdos-coil-windward',
    heldFlag: 'legendary.zapdos.coil-windward-held',
    resetFlag: 'legendary.zapdos.coil-windward-unheld',
  },
  {
    interactionId: 'zapdos-coil-leeward',
    heldFlag: 'legendary.zapdos.coil-leeward-held',
    resetFlag: 'legendary.zapdos.coil-leeward-unheld',
  },
  {
    interactionId: 'zapdos-coil-crown',
    heldFlag: 'legendary.zapdos.coil-crown-held',
    resetFlag: 'legendary.zapdos.coil-crown-unheld',
  },
  {
    interactionId: 'zapdos-vane-ring',
    heldFlag: 'legendary.zapdos.vane-rung-held',
    resetFlag: 'legendary.zapdos.vane-rung-unheld',
  },
];

const BORROWED_EMBER_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'moltres-old-vent',
    heldFlag: 'legendary.moltres.ember-taken-held',
    resetFlag: 'legendary.moltres.ember-taken-unheld',
  },
  {
    interactionId: 'moltres-wind-shelter-lower',
    heldFlag: 'legendary.moltres.ember-sheltered-lower-held',
    resetFlag: 'legendary.moltres.ember-sheltered-lower-unheld',
  },
  {
    interactionId: 'moltres-wind-shelter-upper',
    heldFlag: 'legendary.moltres.ember-sheltered-upper-held',
    resetFlag: 'legendary.moltres.ember-sheltered-upper-unheld',
  },
  {
    interactionId: 'moltres-fire-bowl',
    heldFlag: 'legendary.moltres.fire-bowl-lit-held',
    resetFlag: 'legendary.moltres.fire-bowl-lit-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step
 * is held. Anything else resets the attempted step; the whiteout, the storm,
 * or the rim wind pushes the player back to the last landing.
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

const whiteoutPassage: QuestHandlerImplementation = (invocation) =>
  trialEffects(invocation, WHITEOUT_PASSAGE_STEPS);

const struckSpire: QuestHandlerImplementation = (invocation) =>
  trialEffects(invocation, STRUCK_SPIRE_STEPS);

const borrowedEmber: QuestHandlerImplementation = (invocation) =>
  trialEffects(invocation, BORROWED_EMBER_STEPS);

export const BIRD_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [ARTICUNO_WHITEOUT_PASSAGE_HANDLER_ID]: whiteoutPassage,
    [ZAPDOS_STRUCK_SPIRE_HANDLER_ID]: struckSpire,
    [MOLTRES_BORROWED_EMBER_HANDLER_ID]: borrowedEmber,
  };
