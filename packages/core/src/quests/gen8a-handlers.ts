import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen VIII-A Legendary quests (#219):
 * `legendary.zacian`, `legendary.zamazenta`, `legendary.eternatus`, and
 * `legendary.kubfu`.
 *
 * Every choreographed trial is three ordered steps. Each step owns a
 * two-member exclusive flag group: the `held` flag for the completed step and
 * its reset partner for an out-of-order attempt. The pattern matches Diancie
 * and the other wave-3 batches: progress derives from the held flags and no
 * failure counter or pending instance is stored.
 *
 * Kubfu's quest-level capture handler owns the one Scroll: the unique capture
 * closure runs it against the post-acquisition snapshot, so the grant lands in
 * the same commit as the capture. It delivers exactly the Scroll locked by the
 * Two Fists choice and refuses a second Scroll of either kind.
 */
export const ZACIAN_THREE_ILLUSION_MARKS_HANDLER_ID =
  'legendary.zacian.three-illusion-marks';
export const ZACIAN_WEALD_OF_ILLUSIONS_HANDLER_ID =
  'legendary.zacian.weald-of-illusions';
export const ZAMAZENTA_THREE_GATE_LOCKS_HANDLER_ID =
  'legendary.zamazenta.three-gate-locks';
export const ZAMAZENTA_HELD_GATE_HANDLER_ID =
  'legendary.zamazenta.held-gate';
export const ETERNATUS_THREE_STAR_WELLS_HANDLER_ID =
  'legendary.eternatus.three-star-wells';
export const ETERNATUS_STAR_WARDENS_SEAL_HANDLER_ID =
  'legendary.eternatus.star-wardens-seal';
export const ETERNATUS_STAR_RAIN_DESCENT_HANDLER_ID =
  'legendary.eternatus.star-rain-descent';
export const KUBFU_THREE_BREATHS_HANDLER_ID = 'legendary.kubfu.three-breaths';
export const KUBFU_CUBS_TRAIL_HANDLER_ID = 'legendary.kubfu.cubs-trail';
export const KUBFU_DELIVER_SCROLL_HANDLER_ID =
  'legendary.kubfu.deliver-scroll';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

const ZACIAN_ILLUSION_MARK_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'zacian-illusion-mark-first',
    heldFlag: 'legendary.zacian.illusion-mark-first-held',
    resetFlag: 'legendary.zacian.illusion-mark-first-unheld',
  },
  {
    interactionId: 'zacian-illusion-mark-second',
    heldFlag: 'legendary.zacian.illusion-mark-second-held',
    resetFlag: 'legendary.zacian.illusion-mark-second-unheld',
  },
  {
    interactionId: 'zacian-illusion-mark-third',
    heldFlag: 'legendary.zacian.illusion-mark-third-held',
    resetFlag: 'legendary.zacian.illusion-mark-third-unheld',
  },
];

const ZACIAN_ILLUSION_COURT_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'zacian-illusion-court-first',
    heldFlag: 'legendary.zacian.illusion-court-first-held',
    resetFlag: 'legendary.zacian.illusion-court-first-unheld',
  },
  {
    interactionId: 'zacian-illusion-court-second',
    heldFlag: 'legendary.zacian.illusion-court-second-held',
    resetFlag: 'legendary.zacian.illusion-court-second-unheld',
  },
  {
    interactionId: 'zacian-illusion-court-third',
    heldFlag: 'legendary.zacian.illusion-court-third-held',
    resetFlag: 'legendary.zacian.illusion-court-third-unheld',
  },
];

const ZAMAZENTA_GATE_LOCK_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'zamazenta-gate-lock-first',
    heldFlag: 'legendary.zamazenta.gate-lock-first-held',
    resetFlag: 'legendary.zamazenta.gate-lock-first-unheld',
  },
  {
    interactionId: 'zamazenta-gate-lock-second',
    heldFlag: 'legendary.zamazenta.gate-lock-second-held',
    resetFlag: 'legendary.zamazenta.gate-lock-second-unheld',
  },
  {
    interactionId: 'zamazenta-gate-lock-third',
    heldFlag: 'legendary.zamazenta.gate-lock-third-held',
    resetFlag: 'legendary.zamazenta.gate-lock-third-unheld',
  },
];

const ZAMAZENTA_WAVE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'zamazenta-wave-first',
    heldFlag: 'legendary.zamazenta.wave-first-held',
    resetFlag: 'legendary.zamazenta.wave-first-unheld',
  },
  {
    interactionId: 'zamazenta-wave-second',
    heldFlag: 'legendary.zamazenta.wave-second-held',
    resetFlag: 'legendary.zamazenta.wave-second-unheld',
  },
  {
    interactionId: 'zamazenta-wave-third',
    heldFlag: 'legendary.zamazenta.wave-third-held',
    resetFlag: 'legendary.zamazenta.wave-third-unheld',
  },
];

const ETERNATUS_RING_WELL_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'eternatus-ring-well-seal-first',
    heldFlag: 'legendary.eternatus.ring-well-first-held',
    resetFlag: 'legendary.eternatus.ring-well-first-unheld',
  },
  {
    interactionId: 'eternatus-ring-well-seal-second',
    heldFlag: 'legendary.eternatus.ring-well-second-held',
    resetFlag: 'legendary.eternatus.ring-well-second-unheld',
  },
  {
    interactionId: 'eternatus-ring-well-seal-third',
    heldFlag: 'legendary.eternatus.ring-well-third-held',
    resetFlag: 'legendary.eternatus.ring-well-third-unheld',
  },
];

const ETERNATUS_CRATER_STONE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'eternatus-crater-stone-first',
    heldFlag: 'legendary.eternatus.crater-stone-first-held',
    resetFlag: 'legendary.eternatus.crater-stone-first-unheld',
  },
  {
    interactionId: 'eternatus-crater-stone-second',
    heldFlag: 'legendary.eternatus.crater-stone-second-held',
    resetFlag: 'legendary.eternatus.crater-stone-second-unheld',
  },
  {
    interactionId: 'eternatus-crater-stone-third',
    heldFlag: 'legendary.eternatus.crater-stone-third-held',
    resetFlag: 'legendary.eternatus.crater-stone-third-unheld',
  },
];

const ETERNATUS_SHAFT_SEAL_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'eternatus-shaft-seal-first',
    heldFlag: 'legendary.eternatus.shaft-seal-first-held',
    resetFlag: 'legendary.eternatus.shaft-seal-first-unheld',
  },
  {
    interactionId: 'eternatus-shaft-seal-second',
    heldFlag: 'legendary.eternatus.shaft-seal-second-held',
    resetFlag: 'legendary.eternatus.shaft-seal-second-unheld',
  },
  {
    interactionId: 'eternatus-shaft-seal-third',
    heldFlag: 'legendary.eternatus.shaft-seal-third-held',
    resetFlag: 'legendary.eternatus.shaft-seal-third-unheld',
  },
];

const KUBFU_BREATH_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'kubfu-breath-earth',
    heldFlag: 'legendary.kubfu.breath-earth-held',
    resetFlag: 'legendary.kubfu.breath-earth-unheld',
  },
  {
    interactionId: 'kubfu-breath-water',
    heldFlag: 'legendary.kubfu.breath-water-held',
    resetFlag: 'legendary.kubfu.breath-water-unheld',
  },
  {
    interactionId: 'kubfu-breath-air',
    heldFlag: 'legendary.kubfu.breath-air-held',
    resetFlag: 'legendary.kubfu.breath-air-unheld',
  },
];

const KUBFU_TRAIL_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'kubfu-trail-breath',
    heldFlag: 'legendary.kubfu.trail-breath-held',
    resetFlag: 'legendary.kubfu.trail-breath-unheld',
  },
  {
    interactionId: 'kubfu-trail-stance',
    heldFlag: 'legendary.kubfu.trail-stance-held',
    resetFlag: 'legendary.kubfu.trail-stance-unheld',
  },
  {
    interactionId: 'kubfu-trail-strike',
    heldFlag: 'legendary.kubfu.trail-strike-held',
    resetFlag: 'legendary.kubfu.trail-strike-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step is
 * held. Anything else resets the attempted step, so the player must work the
 * trial in the authored order and cannot skip across it.
 */
function orderedTrialEffects(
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

/**
 * The Kubfu Scroll is one evolution item across the Scroll of Darkness and the
 * Scroll of Waters. The capture closure runs this against the post-acquisition
 * snapshot, so the locked Scroll lands in the same commit as the capture. A
 * bag that already holds either Scroll receives nothing.
 */
function kubfuScrollEffects(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const ownsScroll = invocation.snapshot.bag.items.some(
    (stack) =>
      (stack.itemId === 'scroll-of-darkness' ||
        stack.itemId === 'scroll-of-waters') &&
      stack.quantity > 0,
  );
  if (ownsScroll) return [];
  if (hasFlag(invocation.snapshot, 'legendary.kubfu.scroll-darkness')) {
    return [{ grantItem: { itemId: 'scroll-of-darkness', quantity: 1 } }];
  }
  if (hasFlag(invocation.snapshot, 'legendary.kubfu.scroll-waters')) {
    return [{ grantItem: { itemId: 'scroll-of-waters', quantity: 1 } }];
  }
  return [];
}

const zacianThreeIllusionMarks: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ZACIAN_ILLUSION_MARK_STEPS);

const zacianWealdOfIllusions: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ZACIAN_ILLUSION_COURT_STEPS);

const zamazentaThreeGateLocks: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ZAMAZENTA_GATE_LOCK_STEPS);

const zamazentaHeldGate: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ZAMAZENTA_WAVE_STEPS);

const eternatusThreeStarWells: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ETERNATUS_RING_WELL_STEPS);

const eternatusStarWardensSeal: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ETERNATUS_CRATER_STONE_STEPS);

const eternatusStarRainDescent: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ETERNATUS_SHAFT_SEAL_STEPS);

const kubfuThreeBreaths: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, KUBFU_BREATH_STEPS);

const kubfuCubsTrail: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, KUBFU_TRAIL_STEPS);

const kubfuDeliverScroll: QuestHandlerImplementation = (invocation) =>
  kubfuScrollEffects(invocation);

export const GEN8A_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [ZACIAN_THREE_ILLUSION_MARKS_HANDLER_ID]: zacianThreeIllusionMarks,
    [ZACIAN_WEALD_OF_ILLUSIONS_HANDLER_ID]: zacianWealdOfIllusions,
    [ZAMAZENTA_THREE_GATE_LOCKS_HANDLER_ID]: zamazentaThreeGateLocks,
    [ZAMAZENTA_HELD_GATE_HANDLER_ID]: zamazentaHeldGate,
    [ETERNATUS_THREE_STAR_WELLS_HANDLER_ID]: eternatusThreeStarWells,
    [ETERNATUS_STAR_WARDENS_SEAL_HANDLER_ID]: eternatusStarWardensSeal,
    [ETERNATUS_STAR_RAIN_DESCENT_HANDLER_ID]: eternatusStarRainDescent,
    [KUBFU_THREE_BREATHS_HANDLER_ID]: kubfuThreeBreaths,
    [KUBFU_CUBS_TRAIL_HANDLER_ID]: kubfuCubsTrail,
    [KUBFU_DELIVER_SCROLL_HANDLER_ID]: kubfuDeliverScroll,
  };
