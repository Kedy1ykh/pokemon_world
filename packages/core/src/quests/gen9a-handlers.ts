import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen IX-A Legendary quests (#222):
 * `legendary.wo-chien`, `legendary.chien-pao`, `legendary.ting-lu`, and
 * `legendary.chi-yu`.
 *
 * Each species owns one content-specific handler. The ordered trials reuse
 * the two-member exclusive-group pattern from Diancie and the earlier wave-3
 * batches: a `held` flag means the step is set, and its reset partner is
 * chosen when a step is attempted out of order. Ting-Lu's vessel-note trial
 * is a true-note choice rather than a running order: only the greed side
 * holds the note, and a wrong side resets it. A species' single handler owns
 * every trial in that species' quest, identified by the interaction that
 * fired.
 */
export const WO_CHIEN_SCRIBES_LAST_LINE_HANDLER_ID =
  'legendary.wo-chien.scribes-last-line';
export const CHIEN_PAO_HUNDRED_TON_SNOW_PLAY_HANDLER_ID =
  'legendary.chien-pao.hundred-ton-snow-play';
export const TING_LU_FISSURE_WALK_HANDLER_ID = 'legendary.ting-lu.fissure-walk';
export const CHI_YU_JADE_SWIM_HANDLER_ID = 'legendary.chi-yu.jade-swim';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step
 * is held. Anything else resets the attempted step; the attempted step is
 * identified by the interaction, not by reading the map layer.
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

/** Try each ordered trial of a species; only one matches an interaction id. */
function trialEffect(
  invocation: QuestHandlerInvocation,
  trials: readonly (readonly TrialStep[])[],
): readonly Effect[] {
  for (const steps of trials) {
    const effects = orderedTrialEffects(invocation, steps);
    if (effects.length > 0) return effects;
  }
  return [];
}

const WO_CHIEN_DEED_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'wo-chien-deed-greed',
    heldFlag: 'legendary.wo-chien.deed-greed-held',
    resetFlag: 'legendary.wo-chien.deed-greed-unheld',
  },
  {
    interactionId: 'wo-chien-deed-warning',
    heldFlag: 'legendary.wo-chien.deed-warning-held',
    resetFlag: 'legendary.wo-chien.deed-warning-unheld',
  },
  {
    interactionId: 'wo-chien-deed-fall',
    heldFlag: 'legendary.wo-chien.deed-fall-held',
    resetFlag: 'legendary.wo-chien.deed-fall-unheld',
  },
];

const WO_CHIEN_STAKE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'wo-chien-stake-one',
    heldFlag: 'legendary.wo-chien.stake-one-held',
    resetFlag: 'legendary.wo-chien.stake-one-unheld',
  },
  {
    interactionId: 'wo-chien-stake-two',
    heldFlag: 'legendary.wo-chien.stake-two-held',
    resetFlag: 'legendary.wo-chien.stake-two-unheld',
  },
  {
    interactionId: 'wo-chien-stake-three',
    heldFlag: 'legendary.wo-chien.stake-three-held',
    resetFlag: 'legendary.wo-chien.stake-three-unheld',
  },
  {
    interactionId: 'wo-chien-stake-four',
    heldFlag: 'legendary.wo-chien.stake-four-held',
    resetFlag: 'legendary.wo-chien.stake-four-unheld',
  },
];

const WO_CHIEN_PEN_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'wo-chien-pen-greed',
    heldFlag: 'legendary.wo-chien.pen-greed-held',
    resetFlag: 'legendary.wo-chien.pen-greed-unheld',
  },
  {
    interactionId: 'wo-chien-pen-warning',
    heldFlag: 'legendary.wo-chien.pen-warning-held',
    resetFlag: 'legendary.wo-chien.pen-warning-unheld',
  },
  {
    interactionId: 'wo-chien-pen-fall',
    heldFlag: 'legendary.wo-chien.pen-fall-held',
    resetFlag: 'legendary.wo-chien.pen-fall-unheld',
  },
];

const CHIEN_PAO_HALF_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'chien-pao-second-half',
    heldFlag: 'legendary.chien-pao.second-half-held',
    resetFlag: 'legendary.chien-pao.second-half-unheld',
  },
  {
    interactionId: 'chien-pao-blade-memory',
    heldFlag: 'legendary.chien-pao.blade-memory-held',
    resetFlag: 'legendary.chien-pao.blade-memory-unheld',
  },
];

const CHIEN_PAO_STAKE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'chien-pao-stake-one',
    heldFlag: 'legendary.chien-pao.stake-one-held',
    resetFlag: 'legendary.chien-pao.stake-one-unheld',
  },
  {
    interactionId: 'chien-pao-stake-two',
    heldFlag: 'legendary.chien-pao.stake-two-held',
    resetFlag: 'legendary.chien-pao.stake-two-unheld',
  },
  {
    interactionId: 'chien-pao-stake-three',
    heldFlag: 'legendary.chien-pao.stake-three-held',
    resetFlag: 'legendary.chien-pao.stake-three-unheld',
  },
  {
    interactionId: 'chien-pao-stake-four',
    heldFlag: 'legendary.chien-pao.stake-four-held',
    resetFlag: 'legendary.chien-pao.stake-four-unheld',
  },
];

const CHIEN_PAO_SLIDE_PATH_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'chien-pao-slide-path-one',
    heldFlag: 'legendary.chien-pao.slide-path-one-held',
    resetFlag: 'legendary.chien-pao.slide-path-one-unheld',
  },
  {
    interactionId: 'chien-pao-slide-path-two',
    heldFlag: 'legendary.chien-pao.slide-path-two-held',
    resetFlag: 'legendary.chien-pao.slide-path-two-unheld',
  },
  {
    interactionId: 'chien-pao-slide-path-three',
    heldFlag: 'legendary.chien-pao.slide-path-three-held',
    resetFlag: 'legendary.chien-pao.slide-path-three-unheld',
  },
];

const TING_LU_STAKE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'ting-lu-stake-one',
    heldFlag: 'legendary.ting-lu.stake-one-held',
    resetFlag: 'legendary.ting-lu.stake-one-unheld',
  },
  {
    interactionId: 'ting-lu-stake-two',
    heldFlag: 'legendary.ting-lu.stake-two-held',
    resetFlag: 'legendary.ting-lu.stake-two-unheld',
  },
  {
    interactionId: 'ting-lu-stake-three',
    heldFlag: 'legendary.ting-lu.stake-three-held',
    resetFlag: 'legendary.ting-lu.stake-three-unheld',
  },
  {
    interactionId: 'ting-lu-stake-four',
    heldFlag: 'legendary.ting-lu.stake-four-held',
    resetFlag: 'legendary.ting-lu.stake-four-unheld',
  },
];

const TING_LU_BEND_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'ting-lu-fissure-bend-one',
    heldFlag: 'legendary.ting-lu.fissure-bend-one-held',
    resetFlag: 'legendary.ting-lu.fissure-bend-one-unheld',
  },
  {
    interactionId: 'ting-lu-fissure-bend-two',
    heldFlag: 'legendary.ting-lu.fissure-bend-two-held',
    resetFlag: 'legendary.ting-lu.fissure-bend-two-unheld',
  },
  {
    interactionId: 'ting-lu-fissure-bend-three',
    heldFlag: 'legendary.ting-lu.fissure-bend-three-held',
    resetFlag: 'legendary.ting-lu.fissure-bend-three-unheld',
  },
];

const TING_LU_VESSEL_NOTE_HELD = 'legendary.ting-lu.vessel-note-held';
const TING_LU_VESSEL_NOTE_UNHELD = 'legendary.ting-lu.vessel-note-unheld';
const TING_LU_WRONG_NOTES = new Set([
  'ting-lu-vessel-hunger',
  'ting-lu-vessel-darkness',
]);
const TING_LU_TRUE_NOTE = 'ting-lu-vessel-greed';

const CHI_YU_BIDDING_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'chi-yu-bidding-post-one',
    heldFlag: 'legendary.chi-yu.bidding-post-one-held',
    resetFlag: 'legendary.chi-yu.bidding-post-one-unheld',
  },
  {
    interactionId: 'chi-yu-bidding-post-two',
    heldFlag: 'legendary.chi-yu.bidding-post-two-held',
    resetFlag: 'legendary.chi-yu.bidding-post-two-unheld',
  },
  {
    interactionId: 'chi-yu-bidding-post-three',
    heldFlag: 'legendary.chi-yu.bidding-post-three-held',
    resetFlag: 'legendary.chi-yu.bidding-post-three-unheld',
  },
];

const CHI_YU_STAKE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'chi-yu-stake-one',
    heldFlag: 'legendary.chi-yu.stake-one-held',
    resetFlag: 'legendary.chi-yu.stake-one-unheld',
  },
  {
    interactionId: 'chi-yu-stake-two',
    heldFlag: 'legendary.chi-yu.stake-two-held',
    resetFlag: 'legendary.chi-yu.stake-two-unheld',
  },
  {
    interactionId: 'chi-yu-stake-three',
    heldFlag: 'legendary.chi-yu.stake-three-held',
    resetFlag: 'legendary.chi-yu.stake-three-unheld',
  },
  {
    interactionId: 'chi-yu-stake-four',
    heldFlag: 'legendary.chi-yu.stake-four-held',
    resetFlag: 'legendary.chi-yu.stake-four-unheld',
  },
];

const CHI_YU_BRIDGE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'chi-yu-bridge-mark-one',
    heldFlag: 'legendary.chi-yu.bridge-mark-one-held',
    resetFlag: 'legendary.chi-yu.bridge-mark-one-unheld',
  },
  {
    interactionId: 'chi-yu-bridge-mark-two',
    heldFlag: 'legendary.chi-yu.bridge-mark-two-held',
    resetFlag: 'legendary.chi-yu.bridge-mark-two-unheld',
  },
  {
    interactionId: 'chi-yu-bridge-mark-three',
    heldFlag: 'legendary.chi-yu.bridge-mark-three-held',
    resetFlag: 'legendary.chi-yu.bridge-mark-three-unheld',
  },
];

const woChienScribesLastLine: QuestHandlerImplementation = (invocation) =>
  trialEffect(invocation, [
    WO_CHIEN_DEED_STEPS,
    WO_CHIEN_STAKE_STEPS,
    WO_CHIEN_PEN_STEPS,
  ]);

const chienPaoHundredTonSnowPlay: QuestHandlerImplementation = (invocation) =>
  trialEffect(invocation, [
    CHIEN_PAO_HALF_STEPS,
    CHIEN_PAO_STAKE_STEPS,
    CHIEN_PAO_SLIDE_PATH_STEPS,
  ]);

const tingLuFissureWalk: QuestHandlerImplementation = (invocation) => {
  if (TING_LU_WRONG_NOTES.has(invocation.interactionId ?? '')) {
    return [{ choose: TING_LU_VESSEL_NOTE_UNHELD }];
  }
  if (invocation.interactionId === TING_LU_TRUE_NOTE) {
    return [{ choose: TING_LU_VESSEL_NOTE_HELD }];
  }
  return trialEffect(invocation, [TING_LU_STAKE_STEPS, TING_LU_BEND_STEPS]);
};

const chiYuJadeSwim: QuestHandlerImplementation = (invocation) =>
  trialEffect(invocation, [
    CHI_YU_BIDDING_STEPS,
    CHI_YU_STAKE_STEPS,
    CHI_YU_BRIDGE_STEPS,
  ]);

export const GEN9A_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [WO_CHIEN_SCRIBES_LAST_LINE_HANDLER_ID]: woChienScribesLastLine,
    [CHIEN_PAO_HUNDRED_TON_SNOW_PLAY_HANDLER_ID]:
      chienPaoHundredTonSnowPlay,
    [TING_LU_FISSURE_WALK_HANDLER_ID]: tingLuFissureWalk,
    [CHI_YU_JADE_SWIM_HANDLER_ID]: chiYuJadeSwim,
  };
