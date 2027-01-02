import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen IX-B Legendary quests (#223):
 * `legendary.okidogi`, `legendary.munkidori`, `legendary.fezandipiti`, and
 * `legendary.ogerpon`.
 *
 * Each species owns one handler. The Maskwright's Truth trials reuse the
 * two-member exclusive-group pattern from Diancie: a `held` flag means the
 * step is set, and its unheld partner is chosen when a step is attempted out
 * of order. The Ogerpon handler is also the quest-level capture handler: on
 * the capture invocation (no interaction id) it delivers the three admitted
 * mask items only when the bag does not already hold them.
 */
export const OKIDOGI_SMALL_DOGS_PAW_HANDLER_ID =
  'legendary.okidogi.small-dogs-paw';
export const MUNKIDORI_WHISPERING_WELL_HANDLER_ID =
  'legendary.munkidori.whispering-well';
export const FEZANDIPITI_FLATTERING_GLASS_HANDLER_ID =
  'legendary.fezandipiti.flattering-glass';
export const OGERPON_FOUR_MASK_BALLAD_HANDLER_ID =
  'legendary.ogerpon.four-mask-ballad';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

function includesInteraction(
  steps: readonly TrialStep[],
  interactionId: string | undefined,
): boolean {
  return steps.some((step) => step.interactionId === interactionId);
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

const OKIDOGI_VOW_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'okidogi-vow-bone',
    heldFlag: 'legendary.okidogi.vow-bone-held',
    resetFlag: 'legendary.okidogi.vow-bone-unheld',
  },
  {
    interactionId: 'okidogi-vow-ribbon',
    heldFlag: 'legendary.okidogi.vow-ribbon-held',
    resetFlag: 'legendary.okidogi.vow-ribbon-unheld',
  },
  {
    interactionId: 'okidogi-vow-fire',
    heldFlag: 'legendary.okidogi.vow-fire-held',
    resetFlag: 'legendary.okidogi.vow-fire-unheld',
  },
];

const smallDogsPaw: QuestHandlerImplementation = (invocation) => {
  const interactionId = invocation.interactionId;
  if (interactionId === 'okidogi-small-dog-echo') {
    return [{ setFlag: 'legendary.okidogi.trail-followed' }];
  }
  if (interactionId === 'okidogi-dog-bowl') {
    return [
      {
        choose: hasFlag(invocation.snapshot, 'legendary.okidogi.trail-followed')
          ? 'legendary.okidogi.dog-fed'
          : 'legendary.okidogi.dog-unfed',
      },
    ];
  }
  if (interactionId === 'okidogi-paw-print') {
    return [{ choose: 'legendary.okidogi.paw-held' }];
  }
  if (
    interactionId === 'okidogi-hero-mark-1' ||
    interactionId === 'okidogi-hero-mark-2'
  ) {
    return [{ choose: 'legendary.okidogi.paw-unheld' }];
  }
  return orderedTrialEffects(invocation, OKIDOGI_VOW_STEPS);
};

const MUNKIDORI_FORECAST_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'munkidori-forecast-success',
    heldFlag: 'legendary.munkidori.forecast-success-held',
    resetFlag: 'legendary.munkidori.forecast-success-unheld',
  },
  {
    interactionId: 'munkidori-forecast-safety',
    heldFlag: 'legendary.munkidori.forecast-safety-held',
    resetFlag: 'legendary.munkidori.forecast-safety-unheld',
  },
  {
    interactionId: 'munkidori-forecast-rival',
    heldFlag: 'legendary.munkidori.forecast-rival-held',
    resetFlag: 'legendary.munkidori.forecast-rival-unheld',
  },
];

const MUNKIDORI_MOUTH_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'munkidori-mouth-1',
    heldFlag: 'legendary.munkidori.mouth-1-held',
    resetFlag: 'legendary.munkidori.mouth-1-unheld',
  },
  {
    interactionId: 'munkidori-mouth-2',
    heldFlag: 'legendary.munkidori.mouth-2-held',
    resetFlag: 'legendary.munkidori.mouth-2-unheld',
  },
  {
    interactionId: 'munkidori-mouth-3',
    heldFlag: 'legendary.munkidori.mouth-3-held',
    resetFlag: 'legendary.munkidori.mouth-3-unheld',
  },
];

const MUNKIDORI_ANSWER_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'munkidori-answer-success',
    heldFlag: 'legendary.munkidori.answer-success-held',
    resetFlag: 'legendary.munkidori.answer-success-unheld',
  },
  {
    interactionId: 'munkidori-answer-safety',
    heldFlag: 'legendary.munkidori.answer-safety-held',
    resetFlag: 'legendary.munkidori.answer-safety-unheld',
  },
  {
    interactionId: 'munkidori-answer-rival',
    heldFlag: 'legendary.munkidori.answer-rival-held',
    resetFlag: 'legendary.munkidori.answer-rival-unheld',
  },
];

const whisperingWell: QuestHandlerImplementation = (invocation) => {
  const interactionId = invocation.interactionId;
  if (includesInteraction(MUNKIDORI_FORECAST_STEPS, interactionId)) {
    return orderedTrialEffects(invocation, MUNKIDORI_FORECAST_STEPS);
  }
  if (includesInteraction(MUNKIDORI_MOUTH_STEPS, interactionId)) {
    return orderedTrialEffects(invocation, MUNKIDORI_MOUTH_STEPS);
  }
  if (includesInteraction(MUNKIDORI_ANSWER_STEPS, interactionId)) {
    return orderedTrialEffects(invocation, MUNKIDORI_ANSWER_STEPS);
  }
  return [];
};

const FEZANDIPITI_TRINKET_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'fezandipiti-tidepool-1',
    heldFlag: 'legendary.fezandipiti.trinket-1-held',
    resetFlag: 'legendary.fezandipiti.trinket-1-unheld',
  },
  {
    interactionId: 'fezandipiti-tidepool-2',
    heldFlag: 'legendary.fezandipiti.trinket-2-held',
    resetFlag: 'legendary.fezandipiti.trinket-2-unheld',
  },
  {
    interactionId: 'fezandipiti-tidepool-3',
    heldFlag: 'legendary.fezandipiti.trinket-3-held',
    resetFlag: 'legendary.fezandipiti.trinket-3-unheld',
  },
];

const FEZANDIPITI_ECHO_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'fezandipiti-echo-hole-1',
    heldFlag: 'legendary.fezandipiti.echo-1-held',
    resetFlag: 'legendary.fezandipiti.echo-1-unheld',
  },
  {
    interactionId: 'fezandipiti-echo-hole-2',
    heldFlag: 'legendary.fezandipiti.echo-2-held',
    resetFlag: 'legendary.fezandipiti.echo-2-unheld',
  },
  {
    interactionId: 'fezandipiti-echo-hole-3',
    heldFlag: 'legendary.fezandipiti.echo-3-held',
    resetFlag: 'legendary.fezandipiti.echo-3-unheld',
  },
];

const FEZANDIPITI_MIRROR_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'fezandipiti-mirror-1',
    heldFlag: 'legendary.fezandipiti.mirror-1-held',
    resetFlag: 'legendary.fezandipiti.mirror-1-unheld',
  },
  {
    interactionId: 'fezandipiti-mirror-2',
    heldFlag: 'legendary.fezandipiti.mirror-2-held',
    resetFlag: 'legendary.fezandipiti.mirror-2-unheld',
  },
  {
    interactionId: 'fezandipiti-mirror-3',
    heldFlag: 'legendary.fezandipiti.mirror-3-held',
    resetFlag: 'legendary.fezandipiti.mirror-3-unheld',
  },
];

const flatteringGlass: QuestHandlerImplementation = (invocation) => {
  const interactionId = invocation.interactionId;
  if (includesInteraction(FEZANDIPITI_TRINKET_STEPS, interactionId)) {
    return orderedTrialEffects(invocation, FEZANDIPITI_TRINKET_STEPS);
  }
  if (includesInteraction(FEZANDIPITI_ECHO_STEPS, interactionId)) {
    return orderedTrialEffects(invocation, FEZANDIPITI_ECHO_STEPS);
  }
  if (includesInteraction(FEZANDIPITI_MIRROR_STEPS, interactionId)) {
    return orderedTrialEffects(invocation, FEZANDIPITI_MIRROR_STEPS);
  }
  return [];
};

const OGERPON_KEY_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'ogerpon-key-wellspring',
    heldFlag: 'legendary.ogerpon.key-wellspring-held',
    resetFlag: 'legendary.ogerpon.key-wellspring-unheld',
  },
  {
    interactionId: 'ogerpon-key-hearthflame',
    heldFlag: 'legendary.ogerpon.key-hearthflame-held',
    resetFlag: 'legendary.ogerpon.key-hearthflame-unheld',
  },
  {
    interactionId: 'ogerpon-key-cornerstone',
    heldFlag: 'legendary.ogerpon.key-cornerstone-held',
    resetFlag: 'legendary.ogerpon.key-cornerstone-unheld',
  },
];

const OGERPON_MASK_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'ogerpon-niche-lock-drowned-tier',
    heldFlag: 'legendary.ogerpon.mask-wellspring-held',
    resetFlag: 'legendary.ogerpon.mask-wellspring-unheld',
  },
  {
    interactionId: 'ogerpon-niche-lock-sea-caves',
    heldFlag: 'legendary.ogerpon.mask-hearthflame-held',
    resetFlag: 'legendary.ogerpon.mask-hearthflame-unheld',
  },
  {
    interactionId: 'ogerpon-niche-lock-cemetery',
    heldFlag: 'legendary.ogerpon.mask-cornerstone-held',
    resetFlag: 'legendary.ogerpon.mask-cornerstone-unheld',
  },
];

const OGERPON_STAND_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'ogerpon-stand-wellspring',
    heldFlag: 'legendary.ogerpon.stand-wellspring-held',
    resetFlag: 'legendary.ogerpon.stand-wellspring-unheld',
  },
  {
    interactionId: 'ogerpon-stand-hearthflame',
    heldFlag: 'legendary.ogerpon.stand-hearthflame-held',
    resetFlag: 'legendary.ogerpon.stand-hearthflame-unheld',
  },
  {
    interactionId: 'ogerpon-stand-cornerstone',
    heldFlag: 'legendary.ogerpon.stand-cornerstone-held',
    resetFlag: 'legendary.ogerpon.stand-cornerstone-unheld',
  },
  {
    interactionId: 'ogerpon-stand-teal',
    heldFlag: 'legendary.ogerpon.stand-teal-held',
    resetFlag: 'legendary.ogerpon.stand-teal-unheld',
  },
];

const OGERPON_MASK_ITEM_IDS = [
  'wellspring-mask',
  'hearthflame-mask',
  'cornerstone-mask',
] as const;

function ownsItem(snapshot: SaveSnapshot, itemId: string): boolean {
  return snapshot.bag.items.some(
    (stack) => stack.itemId === itemId && stack.quantity > 0,
  );
}

/**
 * The address of the capture closure is an invocation without an interaction
 * id: it runs after the acquisition and the final-beat effects, so it can
 * deliver only the mask items the bag does not already hold. Trial
 * interactions always carry an interaction id.
 */
const fourMaskBallad: QuestHandlerImplementation = (invocation) => {
  if (invocation.interactionId === undefined) {
    return OGERPON_MASK_ITEM_IDS.filter(
      (itemId) => !ownsItem(invocation.snapshot, itemId),
    ).map((itemId) => ({ grantItem: { itemId, quantity: 1 } }));
  }
  const interactionId = invocation.interactionId;
  if (includesInteraction(OGERPON_KEY_STEPS, interactionId)) {
    return orderedTrialEffects(invocation, OGERPON_KEY_STEPS);
  }
  if (includesInteraction(OGERPON_MASK_STEPS, interactionId)) {
    return orderedTrialEffects(invocation, OGERPON_MASK_STEPS);
  }
  if (includesInteraction(OGERPON_STAND_STEPS, interactionId)) {
    return orderedTrialEffects(invocation, OGERPON_STAND_STEPS);
  }
  return [];
};

export const GEN9B_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [OKIDOGI_SMALL_DOGS_PAW_HANDLER_ID]: smallDogsPaw,
    [MUNKIDORI_WHISPERING_WELL_HANDLER_ID]: whisperingWell,
    [FEZANDIPITI_FLATTERING_GLASS_HANDLER_ID]: flatteringGlass,
    [OGERPON_FOUR_MASK_BALLAD_HANDLER_ID]: fourMaskBallad,
  };
