import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen V-B Legendary quests (#210):
 * `legendary.tornadus`, `legendary.thundurus`, `legendary.reshiram`, and
 * `legendary.zekrom`.
 *
 * The ordered trials reuse the two-member exclusive-group pattern from
 * Diancie and Mewtwo: a `held` flag means the step is set, and its reset
 * partner is chosen when the step is attempted out of order. The Reveal
 * Glass handlers are quest-level capture handlers, invoked by the unique
 * capture closure after the acquisition: the single shared item is granted
 * only while the bag has none.
 */
export const TORNADUS_TURNING_GALE_HANDLER_ID =
  'legendary.tornadus.turning-gale';
export const TORNADUS_REVEAL_GLASS_HANDLER_ID =
  'legendary.tornadus.reveal-glass';
export const THUNDURUS_ENRICHING_BOLT_HANDLER_ID =
  'legendary.thundurus.enriching-bolt';
export const THUNDURUS_REVEAL_GLASS_HANDLER_ID =
  'legendary.thundurus.reveal-glass';
export const RESHIRAM_THREE_TESTIMONIES_HANDLER_ID =
  'legendary.reshiram.three-testimonies';
export const RESHIRAM_RINGING_TESTIMONY_HANDLER_ID =
  'legendary.reshiram.ringing-testimony';
export const ZEKROM_THREE_SUBSTATIONS_HANDLER_ID =
  'legendary.zekrom.three-substations';
export const ZEKROM_UNLIT_DISTRICT_HANDLER_ID =
  'legendary.zekrom.unlit-district';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface CheckedTrialStep extends TrialStep {
  readonly checkFlag: string;
}

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step
 * is held. Anything else resets the attempted step. The attempted step is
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

function setFlagForInteraction(
  invocation: QuestHandlerInvocation,
  byInteraction: Readonly<Record<string, string>>,
): readonly Effect[] {
  const interactionId = invocation.interactionId;
  if (interactionId === undefined) return [];
  const flagId = byInteraction[interactionId];
  return flagId === undefined ? [] : [{ setFlag: flagId }];
}

/**
 * The shared Reveal Glass is one permanent item across the Forces of Nature
 * quests. The unique capture closure runs this against the post-acquisition
 * snapshot, so the grant lands in the same commit as the capture and is
 * skipped when an earlier quest already delivered it.
 */
function revealGlassEffects(invocation: QuestHandlerInvocation): readonly Effect[] {
  const owned = invocation.snapshot.bag.items.some(
    (stack) => stack.itemId === 'reveal-glass' && stack.quantity > 0,
  );
  return owned ? [] : [{ grantItem: { itemId: 'reveal-glass', quantity: 1 } }];
}

const TORNADUS_WHEEL_FLAGS: Readonly<Record<string, string>> = {
  'tornadus-wheel-thaw': 'legendary.tornadus.wheel-thaw-turned',
  'tornadus-wheel-sun': 'legendary.tornadus.wheel-sun-turned',
  'tornadus-wheel-frost': 'legendary.tornadus.wheel-frost-turned',
};

const TORNADUS_GALE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'tornadus-gale-thaw',
    heldFlag: 'legendary.tornadus.gale-thaw-held',
    resetFlag: 'legendary.tornadus.gale-thaw-unheld',
  },
  {
    interactionId: 'tornadus-gale-sun',
    heldFlag: 'legendary.tornadus.gale-sun-held',
    resetFlag: 'legendary.tornadus.gale-sun-unheld',
  },
  {
    interactionId: 'tornadus-gale-frost',
    heldFlag: 'legendary.tornadus.gale-frost-held',
    resetFlag: 'legendary.tornadus.gale-frost-unheld',
  },
];

const TORNADUS_LOCK_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'tornadus-lock-thaw',
    heldFlag: 'legendary.tornadus.lock-thaw-held',
    resetFlag: 'legendary.tornadus.lock-thaw-unheld',
  },
  {
    interactionId: 'tornadus-lock-sun',
    heldFlag: 'legendary.tornadus.lock-sun-held',
    resetFlag: 'legendary.tornadus.lock-sun-unheld',
  },
  {
    interactionId: 'tornadus-lock-frost',
    heldFlag: 'legendary.tornadus.lock-frost-held',
    resetFlag: 'legendary.tornadus.lock-frost-unheld',
  },
];

const turningGale: QuestHandlerImplementation = (invocation) => {
  const wheel = setFlagForInteraction(invocation, TORNADUS_WHEEL_FLAGS);
  if (wheel.length > 0) return wheel;
  if (
    TORNADUS_GALE_STEPS.some(
      (step) => step.interactionId === invocation.interactionId,
    )
  ) {
    return orderedTrialEffects(invocation, TORNADUS_GALE_STEPS);
  }
  return orderedTrialEffects(invocation, TORNADUS_LOCK_STEPS);
};

const THUNDURUS_MARK_FLAGS: Readonly<Record<string, string>> = {
  'thundurus-mark-1': 'legendary.thundurus.dead-target-1',
  'thundurus-mark-2': 'legendary.thundurus.dead-target-2',
  'thundurus-mark-3': 'legendary.thundurus.dead-target-3',
};

const THUNDURUS_BOLT_STEPS: readonly CheckedTrialStep[] = [
  {
    interactionId: 'thundurus-bolt-1',
    heldFlag: 'legendary.thundurus.bolt-1-held',
    resetFlag: 'legendary.thundurus.bolt-1-unheld',
    checkFlag: 'legendary.thundurus.dead-target-1',
  },
  {
    interactionId: 'thundurus-bolt-2',
    heldFlag: 'legendary.thundurus.bolt-2-held',
    resetFlag: 'legendary.thundurus.bolt-2-unheld',
    checkFlag: 'legendary.thundurus.dead-target-2',
  },
  {
    interactionId: 'thundurus-bolt-3',
    heldFlag: 'legendary.thundurus.bolt-3-held',
    resetFlag: 'legendary.thundurus.bolt-3-unheld',
    checkFlag: 'legendary.thundurus.dead-target-3',
  },
];

const enrichingBolt: QuestHandlerImplementation = (invocation) => {
  if (invocation.interactionId === 'thundurus-ash-bowl') {
    return [{ setFlag: 'legendary.thundurus.ash-bowl-filled' }];
  }
  const mark = setFlagForInteraction(invocation, THUNDURUS_MARK_FLAGS);
  if (mark.length > 0) return mark;
  const step = THUNDURUS_BOLT_STEPS.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (step === undefined) return [];
  const targetMarked = hasFlag(invocation.snapshot, step.checkFlag);
  return [
    { choose: targetMarked ? step.heldFlag : step.resetFlag },
  ];
};

const RESHIRAM_TESTIMONY_STEPS: readonly CheckedTrialStep[] = [
  {
    interactionId: 'reshiram-witness-stone-1',
    heldFlag: 'legendary.reshiram.testimony-1-held',
    resetFlag: 'legendary.reshiram.testimony-1-unheld',
    checkFlag: 'world.reshiram.clue-banner-read',
  },
  {
    interactionId: 'reshiram-witness-stone-2',
    heldFlag: 'legendary.reshiram.testimony-2-held',
    resetFlag: 'legendary.reshiram.testimony-2-unheld',
    checkFlag: 'world.reshiram.clue-seal-read',
  },
  {
    interactionId: 'reshiram-witness-stone-3',
    heldFlag: 'legendary.reshiram.testimony-3-held',
    resetFlag: 'legendary.reshiram.testimony-3-unheld',
    checkFlag: 'world.reshiram.clue-tally-read',
  },
];

const threeTestimonies: QuestHandlerImplementation = (invocation) => {
  const step = RESHIRAM_TESTIMONY_STEPS.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (step === undefined) return [];
  const proven = hasFlag(invocation.snapshot, step.checkFlag);
  return [{ choose: proven ? step.heldFlag : step.resetFlag }];
};

const RESHIRAM_RING_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'reshiram-ring-1',
    heldFlag: 'legendary.reshiram.ring-1-held',
    resetFlag: 'legendary.reshiram.ring-1-unheld',
  },
  {
    interactionId: 'reshiram-ring-2',
    heldFlag: 'legendary.reshiram.ring-2-held',
    resetFlag: 'legendary.reshiram.ring-2-unheld',
  },
  {
    interactionId: 'reshiram-ring-3',
    heldFlag: 'legendary.reshiram.ring-3-held',
    resetFlag: 'legendary.reshiram.ring-3-unheld',
  },
];

const ringingTestimony: QuestHandlerImplementation = (invocation) => {
  if (invocation.interactionId === 'reshiram-niche-truth') {
    return [{ choose: 'legendary.reshiram.niche-set' }];
  }
  if (invocation.interactionId === 'reshiram-niche-ideals') {
    return [{ choose: 'legendary.reshiram.niche-reset' }];
  }
  return orderedTrialEffects(invocation, RESHIRAM_RING_STEPS);
};

const ZEKROM_SUBSTATION_FLAGS: Readonly<Record<string, string>> = {
  'zekrom-substation-city-balanced':
    'legendary.zekrom.substation-city-balanced',
  'zekrom-substation-city-greedy':
    'legendary.zekrom.substation-city-unbalanced',
  'zekrom-substation-works-balanced':
    'legendary.zekrom.substation-works-balanced',
  'zekrom-substation-works-greedy':
    'legendary.zekrom.substation-works-unbalanced',
  'zekrom-substation-field-balanced':
    'legendary.zekrom.substation-field-balanced',
  'zekrom-substation-field-greedy':
    'legendary.zekrom.substation-field-unbalanced',
};

const threeSubstations: QuestHandlerImplementation = (invocation) => {
  const interactionId = invocation.interactionId;
  if (interactionId === undefined) return [];
  const flagId = ZEKROM_SUBSTATION_FLAGS[interactionId];
  return flagId === undefined ? [] : [{ choose: flagId }];
};

const ZEKROM_ROUTE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'zekrom-route-1',
    heldFlag: 'legendary.zekrom.route-1-held',
    resetFlag: 'legendary.zekrom.route-1-unheld',
  },
  {
    interactionId: 'zekrom-route-2',
    heldFlag: 'legendary.zekrom.route-2-held',
    resetFlag: 'legendary.zekrom.route-2-unheld',
  },
  {
    interactionId: 'zekrom-route-3',
    heldFlag: 'legendary.zekrom.route-3-held',
    resetFlag: 'legendary.zekrom.route-3-unheld',
  },
];

const unlitDistrict: QuestHandlerImplementation = (invocation) => {
  if (invocation.interactionId === 'zekrom-dynamo-niche') {
    return [{ setFlag: 'legendary.zekrom.niche-set' }];
  }
  return orderedTrialEffects(invocation, ZEKROM_ROUTE_STEPS);
};

export const GEN5B_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [TORNADUS_TURNING_GALE_HANDLER_ID]: turningGale,
    [TORNADUS_REVEAL_GLASS_HANDLER_ID]: revealGlassEffects,
    [THUNDURUS_ENRICHING_BOLT_HANDLER_ID]: enrichingBolt,
    [THUNDURUS_REVEAL_GLASS_HANDLER_ID]: revealGlassEffects,
    [RESHIRAM_THREE_TESTIMONIES_HANDLER_ID]: threeTestimonies,
    [RESHIRAM_RINGING_TESTIMONY_HANDLER_ID]: ringingTestimony,
    [ZEKROM_THREE_SUBSTATIONS_HANDLER_ID]: threeSubstations,
    [ZEKROM_UNLIT_DISTRICT_HANDLER_ID]: unlitDistrict,
  };
