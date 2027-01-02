import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen V-C Legendary/Mythical quests (#211):
 * `legendary.landorus`, `legendary.kyurem`, and `mythical.keldeo`.
 *
 * Each species owns one content-specific trial handler. The ordered trials
 * reuse the two-member exclusive-group pattern from Diancie and Mewtwo: a
 * `held` flag means the step is set, and its reset partner is chosen when a
 * step is attempted out of order. The Reveal Glass handler is a quest-level
 * capture handler, invoked by the unique capture closure after the
 * acquisition: the single shared item is granted only while the bag has none.
 */
export const LANDORUS_TAILS_FURROW_HANDLER_ID =
  'legendary.landorus.tails-furrow';
export const LANDORUS_REVEAL_GLASS_HANDLER_ID =
  'legendary.landorus.reveal-glass';
export const KYUREM_UNFILLED_SEAT_HANDLER_ID =
  'legendary.kyurem.unfilled-seat';
export const KELDEO_PLEDGE_BASIN_HANDLER_ID =
  'mythical.keldeo.pledge-basin';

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

function chooseForInteraction(
  invocation: QuestHandlerInvocation,
  byInteraction: Readonly<Record<string, string>>,
): readonly Effect[] {
  const interactionId = invocation.interactionId;
  if (interactionId === undefined) return [];
  const flagId = byInteraction[interactionId];
  return flagId === undefined ? [] : [{ choose: flagId }];
}

/**
 * The shared Reveal Glass is one permanent item across the Forces of Nature
 * quests. The unique capture closure runs this against the post-acquisition
 * snapshot, so the grant lands in the same commit as the capture and is
 * skipped when an earlier quest already delivered it.
 */
function revealGlassEffects(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const owned = invocation.snapshot.bag.items.some(
    (stack) => stack.itemId === 'reveal-glass' && stack.quantity > 0,
  );
  return owned ? [] : [{ grantItem: { itemId: 'reveal-glass', quantity: 1 } }];
}

const LANDORUS_BOUNDARY_CHOICES: Readonly<Record<string, string>> = {
  'landorus-boundary-orchard-old':
    'legendary.landorus.boundary-orchard-held',
  'landorus-boundary-orchard-shifted':
    'legendary.landorus.boundary-orchard-unheld',
  'landorus-boundary-terrace-old':
    'legendary.landorus.boundary-terrace-held',
  'landorus-boundary-terrace-shifted':
    'legendary.landorus.boundary-terrace-unheld',
  'landorus-boundary-barrow-old':
    'legendary.landorus.boundary-barrow-held',
  'landorus-boundary-barrow-shifted':
    'legendary.landorus.boundary-barrow-unheld',
};

const LANDORUS_FURROW_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'landorus-furrow-wind',
    heldFlag: 'legendary.landorus.furrow-wind-held',
    resetFlag: 'legendary.landorus.furrow-wind-unheld',
  },
  {
    interactionId: 'landorus-furrow-bolt',
    heldFlag: 'legendary.landorus.furrow-bolt-held',
    resetFlag: 'legendary.landorus.furrow-bolt-unheld',
  },
  {
    interactionId: 'landorus-furrow-seed',
    heldFlag: 'legendary.landorus.furrow-seed-held',
    resetFlag: 'legendary.landorus.furrow-seed-unheld',
  },
];

const landorusTailsFurrow: QuestHandlerImplementation = (invocation) => {
  if (invocation.interactionId === 'landorus-seed-bowl') {
    return [{ setFlag: 'legendary.landorus.seed-bowl-filled' }];
  }
  const boundary = chooseForInteraction(
    invocation,
    LANDORUS_BOUNDARY_CHOICES,
  );
  if (boundary.length > 0) return boundary;
  return orderedTrialEffects(invocation, LANDORUS_FURROW_STEPS);
};

const KYUREM_TESTAMENT_CHOICES: Readonly<Record<string, string>> = {
  'kyurem-rim-star-iron': 'legendary.kyurem.testament-star-iron-held',
  'kyurem-rim-living-crystal':
    'legendary.kyurem.testament-star-iron-unheld',
  'kyurem-wall-shed-scale': 'legendary.kyurem.testament-shed-scale-held',
  'kyurem-wall-false-shard':
    'legendary.kyurem.testament-shed-scale-unheld',
};

const KYUREM_SCALE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'kyurem-scale-star-iron',
    heldFlag: 'legendary.kyurem.scale-star-iron-held',
    resetFlag: 'legendary.kyurem.scale-star-iron-unheld',
  },
  {
    interactionId: 'kyurem-scale-shed-scale',
    heldFlag: 'legendary.kyurem.scale-shed-scale-held',
    resetFlag: 'legendary.kyurem.scale-shed-scale-unheld',
  },
  {
    interactionId: 'kyurem-scale-third-empty',
    heldFlag: 'legendary.kyurem.scale-third-empty-held',
    resetFlag: 'legendary.kyurem.scale-third-empty-unheld',
  },
];

const KYUREM_WATCH_LAMP_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'kyurem-watch-lamp-1',
    heldFlag: 'legendary.kyurem.watch-lamp-1-held',
    resetFlag: 'legendary.kyurem.watch-lamp-1-unheld',
  },
  {
    interactionId: 'kyurem-watch-lamp-2',
    heldFlag: 'legendary.kyurem.watch-lamp-2-held',
    resetFlag: 'legendary.kyurem.watch-lamp-2-unheld',
  },
  {
    interactionId: 'kyurem-watch-lamp-3',
    heldFlag: 'legendary.kyurem.watch-lamp-3-held',
    resetFlag: 'legendary.kyurem.watch-lamp-3-unheld',
  },
];

const kyuremUnfilledSeat: QuestHandlerImplementation = (invocation) => {
  if (invocation.interactionId === 'kyurem-scale-third-fill') {
    // Filling the third scale with anything resets the whole weighing.
    return [
      { choose: 'legendary.kyurem.scale-star-iron-unheld' },
      { choose: 'legendary.kyurem.scale-shed-scale-unheld' },
      { choose: 'legendary.kyurem.scale-third-empty-unheld' },
    ];
  }
  const testament = chooseForInteraction(
    invocation,
    KYUREM_TESTAMENT_CHOICES,
  );
  if (testament.length > 0) return testament;
  if (
    KYUREM_SCALE_STEPS.some(
      (step) => step.interactionId === invocation.interactionId,
    )
  ) {
    return orderedTrialEffects(invocation, KYUREM_SCALE_STEPS);
  }
  return orderedTrialEffects(invocation, KYUREM_WATCH_LAMP_STEPS);
};

const KELDEO_POOL_FLAGS: Readonly<Record<string, string>> = {
  'keldeo-pool-cobalion': 'mythical.keldeo.pool-cobalion',
  'keldeo-pool-terrakion': 'mythical.keldeo.pool-terrakion',
  'keldeo-pool-virizion': 'mythical.keldeo.pool-virizion',
};

const KELDEO_CUP_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'keldeo-cup-cobalion',
    heldFlag: 'mythical.keldeo.cup-cobalion-held',
    resetFlag: 'mythical.keldeo.cup-cobalion-unheld',
  },
  {
    interactionId: 'keldeo-cup-terrakion',
    heldFlag: 'mythical.keldeo.cup-terrakion-held',
    resetFlag: 'mythical.keldeo.cup-terrakion-unheld',
  },
  {
    interactionId: 'keldeo-cup-virizion',
    heldFlag: 'mythical.keldeo.cup-virizion-held',
    resetFlag: 'mythical.keldeo.cup-virizion-unheld',
  },
];

const keldeoPledgeBasin: QuestHandlerImplementation = (invocation) => {
  const interactionId = invocation.interactionId;
  if (interactionId !== undefined) {
    const poolFlag = KELDEO_POOL_FLAGS[interactionId];
    if (poolFlag !== undefined) return [{ setFlag: poolFlag }];
    if (interactionId === 'keldeo-fourth-cut') {
      return [{ setFlag: 'mythical.keldeo.fourth-lesson' }];
    }
  }
  return orderedTrialEffects(invocation, KELDEO_CUP_STEPS);
};

export const GEN5C_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [LANDORUS_TAILS_FURROW_HANDLER_ID]: landorusTailsFurrow,
    [LANDORUS_REVEAL_GLASS_HANDLER_ID]: revealGlassEffects,
    [KYUREM_UNFILLED_SEAT_HANDLER_ID]: kyuremUnfilledSeat,
    [KELDEO_PLEDGE_BASIN_HANDLER_ID]: keldeoPledgeBasin,
  };
