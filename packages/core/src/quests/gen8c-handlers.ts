import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen VIII-C Legendary quests (#221):
 * `legendary.glastrier`, `legendary.spectrier`, `legendary.calyrex`, and
 * `legendary.enamorus`.
 *
 * Every choreographed trial is three ordered steps (Calyrex's Borrowed Vessel
 * has a consent step first, and Glastrier's Iceroot Harvest is a harvest then
 * plant). Each step owns a two-member exclusive flag group: the `held` flag for
 * the completed step and its reset partner for an out-of-order attempt. The
 * same pattern as Diancie and the Gen V-A batch keeps progress derived from
 * the held flags without a failure counter or pending instance.
 *
 * Enamorus's quest-level capture handler owns the single shared Reveal Glass:
 * the unique capture closure runs it against the post-acquisition snapshot, so
 * the grant lands in the same commit as the capture and is skipped when an
 * earlier Forces of Nature quest already delivered the item.
 */
export const GLASTRIER_FROZEN_LAKE_HANDLER_ID = 'legendary.glastrier.frozen-lake';
export const GLASTRIER_ICE_ROOT_BEDS_HANDLER_ID =
  'legendary.glastrier.ice-root-beds';
export const GLASTRIER_ICEROOT_HARVEST_HANDLER_ID =
  'legendary.glastrier.iceroot-harvest';
export const SPECTRIER_THREE_NIGHT_BELLS_HANDLER_ID =
  'legendary.spectrier.three-night-bells';
export const SPECTRIER_SHADE_ROOT_BED_HANDLER_ID =
  'legendary.spectrier.shade-root-bed';
export const SPECTRIER_MIDNIGHT_RIDE_HANDLER_ID =
  'legendary.spectrier.midnight-ride';
export const CALYREX_THREE_HARVEST_TOKENS_HANDLER_ID =
  'legendary.calyrex.three-harvest-tokens';
export const CALYREX_BORROWED_VESSEL_HANDLER_ID =
  'legendary.calyrex.borrowed-vessel';
export const CALYREX_STEED_TELLINGS_HANDLER_ID =
  'legendary.calyrex.steed-tellings';
export const ENAMORUS_THREE_THAWS_HANDLER_ID = 'legendary.enamorus.three-thaws';
export const ENAMORUS_FOURTH_OFFERING_HANDLER_ID =
  'legendary.enamorus.fourth-offering';
export const ENAMORUS_THAW_RITE_HANDLER_ID = 'legendary.enamorus.thaw-rite';
export const ENAMORUS_REVEAL_GLASS_HANDLER_ID =
  'legendary.enamorus.reveal-glass';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

const GLASTRIER_FROZEN_LAKE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'glastrier-frost-gate-first',
    heldFlag: 'legendary.glastrier.frost-gate-first-held',
    resetFlag: 'legendary.glastrier.frost-gate-first-unheld',
  },
  {
    interactionId: 'glastrier-frost-gate-second',
    heldFlag: 'legendary.glastrier.frost-gate-second-held',
    resetFlag: 'legendary.glastrier.frost-gate-second-unheld',
  },
  {
    interactionId: 'glastrier-frost-gate-third',
    heldFlag: 'legendary.glastrier.frost-gate-third-held',
    resetFlag: 'legendary.glastrier.frost-gate-third-unheld',
  },
];

const GLASTRIER_ICE_ROOT_BED_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'glastrier-bed-first',
    heldFlag: 'legendary.glastrier.ice-root-bed-first-held',
    resetFlag: 'legendary.glastrier.ice-root-bed-first-unheld',
  },
  {
    interactionId: 'glastrier-bed-second',
    heldFlag: 'legendary.glastrier.ice-root-bed-second-held',
    resetFlag: 'legendary.glastrier.ice-root-bed-second-unheld',
  },
  {
    interactionId: 'glastrier-bed-third',
    heldFlag: 'legendary.glastrier.ice-root-bed-third-held',
    resetFlag: 'legendary.glastrier.ice-root-bed-third-unheld',
  },
];

const GLASTRIER_HARVEST_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'glastrier-iceroot-harvest',
    heldFlag: 'legendary.glastrier.harvest-held',
    resetFlag: 'legendary.glastrier.harvest-unheld',
  },
  {
    interactionId: 'glastrier-root-niche',
    heldFlag: 'legendary.glastrier.plant-held',
    resetFlag: 'legendary.glastrier.plant-unheld',
  },
];

const SPECTRIER_NIGHT_BELL_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'spectrier-night-bell-first',
    heldFlag: 'legendary.spectrier.night-bell-first-held',
    resetFlag: 'legendary.spectrier.night-bell-first-unheld',
  },
  {
    interactionId: 'spectrier-night-bell-second',
    heldFlag: 'legendary.spectrier.night-bell-second-held',
    resetFlag: 'legendary.spectrier.night-bell-second-unheld',
  },
  {
    interactionId: 'spectrier-night-bell-third',
    heldFlag: 'legendary.spectrier.night-bell-third-held',
    resetFlag: 'legendary.spectrier.night-bell-third-unheld',
  },
];

const SPECTRIER_SHADE_BED_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'spectrier-shade-bed-first',
    heldFlag: 'legendary.spectrier.shade-bed-first-held',
    resetFlag: 'legendary.spectrier.shade-bed-first-unheld',
  },
  {
    interactionId: 'spectrier-shade-bed-second',
    heldFlag: 'legendary.spectrier.shade-bed-second-held',
    resetFlag: 'legendary.spectrier.shade-bed-second-unheld',
  },
  {
    interactionId: 'spectrier-shade-bed-third',
    heldFlag: 'legendary.spectrier.shade-bed-third-held',
    resetFlag: 'legendary.spectrier.shade-bed-third-unheld',
  },
];

const SPECTRIER_ROAD_STONE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'spectrier-road-stone-first',
    heldFlag: 'legendary.spectrier.road-stone-first-held',
    resetFlag: 'legendary.spectrier.road-stone-first-unheld',
  },
  {
    interactionId: 'spectrier-road-stone-second',
    heldFlag: 'legendary.spectrier.road-stone-second-held',
    resetFlag: 'legendary.spectrier.road-stone-second-unheld',
  },
  {
    interactionId: 'spectrier-road-stone-third',
    heldFlag: 'legendary.spectrier.road-stone-third-held',
    resetFlag: 'legendary.spectrier.road-stone-third-unheld',
  },
];

const CALYREX_TOKEN_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'calyrex-token-crown',
    heldFlag: 'legendary.calyrex.token-crown-held',
    resetFlag: 'legendary.calyrex.token-crown-unheld',
  },
  {
    interactionId: 'calyrex-token-seed',
    heldFlag: 'legendary.calyrex.token-seed-held',
    resetFlag: 'legendary.calyrex.token-seed-unheld',
  },
  {
    interactionId: 'calyrex-token-season',
    heldFlag: 'legendary.calyrex.token-season-held',
    resetFlag: 'legendary.calyrex.token-season-unheld',
  },
];

const CALYREX_VESSEL_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'calyrex-vessel-consent',
    heldFlag: 'legendary.calyrex.vessel-consent-held',
    resetFlag: 'legendary.calyrex.vessel-consent-unheld',
  },
  {
    interactionId: 'calyrex-vessel-word-crown',
    heldFlag: 'legendary.calyrex.word-crown-held',
    resetFlag: 'legendary.calyrex.word-crown-unheld',
  },
  {
    interactionId: 'calyrex-vessel-word-seed',
    heldFlag: 'legendary.calyrex.word-seed-held',
    resetFlag: 'legendary.calyrex.word-seed-unheld',
  },
  {
    interactionId: 'calyrex-vessel-word-season',
    heldFlag: 'legendary.calyrex.word-season-held',
    resetFlag: 'legendary.calyrex.word-season-unheld',
  },
];

const CALYREX_TELLING_FLAGS: Readonly<Record<string, string>> = {
  'calyrex-relief-winter': 'legendary.calyrex.winter-telling-read',
  'calyrex-relief-night': 'legendary.calyrex.night-telling-read',
};

const ENAMORUS_THAW_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'enamorus-thaw-water',
    heldFlag: 'legendary.enamorus.thaw-water-held',
    resetFlag: 'legendary.enamorus.thaw-water-unheld',
  },
  {
    interactionId: 'enamorus-thaw-wind',
    heldFlag: 'legendary.enamorus.thaw-wind-held',
    resetFlag: 'legendary.enamorus.thaw-wind-unheld',
  },
  {
    interactionId: 'enamorus-thaw-bloom',
    heldFlag: 'legendary.enamorus.thaw-bloom-held',
    resetFlag: 'legendary.enamorus.thaw-bloom-unheld',
  },
];

const ENAMORUS_OFFERING_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'enamorus-offering-water',
    heldFlag: 'legendary.enamorus.offering-water-held',
    resetFlag: 'legendary.enamorus.offering-water-unheld',
  },
  {
    interactionId: 'enamorus-offering-wind',
    heldFlag: 'legendary.enamorus.offering-wind-held',
    resetFlag: 'legendary.enamorus.offering-wind-unheld',
  },
  {
    interactionId: 'enamorus-offering-bloom',
    heldFlag: 'legendary.enamorus.offering-bloom-held',
    resetFlag: 'legendary.enamorus.offering-bloom-unheld',
  },
];

const ENAMORUS_RITE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'enamorus-rite-pour',
    heldFlag: 'legendary.enamorus.rite-pour-held',
    resetFlag: 'legendary.enamorus.rite-pour-unheld',
  },
  {
    interactionId: 'enamorus-rite-bloom',
    heldFlag: 'legendary.enamorus.rite-bloom-held',
    resetFlag: 'legendary.enamorus.rite-bloom-unheld',
  },
  {
    interactionId: 'enamorus-rite-hearth',
    heldFlag: 'legendary.enamorus.rite-hearth-held',
    resetFlag: 'legendary.enamorus.rite-hearth-unheld',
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

const glastrierFrozenLake: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, GLASTRIER_FROZEN_LAKE_STEPS);

const glastrierIceRootBeds: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, GLASTRIER_ICE_ROOT_BED_STEPS);

const glastrierIcerootHarvest: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, GLASTRIER_HARVEST_STEPS);

const spectrierThreeNightBells: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, SPECTRIER_NIGHT_BELL_STEPS);

const spectrierShadeRootBed: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, SPECTRIER_SHADE_BED_STEPS);

const spectrierMidnightRide: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, SPECTRIER_ROAD_STONE_STEPS);

const calyrexThreeHarvestTokens: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, CALYREX_TOKEN_STEPS);

const calyrexBorrowedVessel: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, CALYREX_VESSEL_STEPS);

const calyrexSteedTellings: QuestHandlerImplementation = (invocation) =>
  setFlagForInteraction(invocation, CALYREX_TELLING_FLAGS);

const enamorusThreeThaws: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ENAMORUS_THAW_STEPS);

const enamorusFourthOffering: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ENAMORUS_OFFERING_STEPS);

const enamorusThawRite: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ENAMORUS_RITE_STEPS);

const enamorusRevealGlass: QuestHandlerImplementation = (invocation) =>
  revealGlassEffects(invocation);

export const GEN8C_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [GLASTRIER_FROZEN_LAKE_HANDLER_ID]: glastrierFrozenLake,
    [GLASTRIER_ICE_ROOT_BEDS_HANDLER_ID]: glastrierIceRootBeds,
    [GLASTRIER_ICEROOT_HARVEST_HANDLER_ID]: glastrierIcerootHarvest,
    [SPECTRIER_THREE_NIGHT_BELLS_HANDLER_ID]: spectrierThreeNightBells,
    [SPECTRIER_SHADE_ROOT_BED_HANDLER_ID]: spectrierShadeRootBed,
    [SPECTRIER_MIDNIGHT_RIDE_HANDLER_ID]: spectrierMidnightRide,
    [CALYREX_THREE_HARVEST_TOKENS_HANDLER_ID]: calyrexThreeHarvestTokens,
    [CALYREX_BORROWED_VESSEL_HANDLER_ID]: calyrexBorrowedVessel,
    [CALYREX_STEED_TELLINGS_HANDLER_ID]: calyrexSteedTellings,
    [ENAMORUS_THREE_THAWS_HANDLER_ID]: enamorusThreeThaws,
    [ENAMORUS_FOURTH_OFFERING_HANDLER_ID]: enamorusFourthOffering,
    [ENAMORUS_THAW_RITE_HANDLER_ID]: enamorusThawRite,
    [ENAMORUS_REVEAL_GLASS_HANDLER_ID]: enamorusRevealGlass,
  };
