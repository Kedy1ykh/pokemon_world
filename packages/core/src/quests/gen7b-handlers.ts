import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for the Gen VII-B Legendary quests (#216):
 * Tapu Bulu, Tapu Fini, Cosmog, and Cosmoem.
 *
 * A trial is three ordered steps. Each step owns a two-member exclusive flag
 * group: a `held` flag means the garden/offering/fire/veil/mirror is set, and
 * its `unheld` partner is chosen when the step is attempted out of order.
 * `choose` is the only effect in the shared vocabulary that can clear a
 * previously held step, so a wrong attempt resets that step without any
 * failure counter or pending instance. Progress is derived from the three
 * held flags. The tide-marks and the star-signs are order-free readings and
 * set their own quest flags through `setFlag`.
 */
export const BULU_FESTIVAL_SEEDS_HANDLER_ID =
  'legendary.tapu-bulu.festival-seeds';
export const BULU_HARVEST_OFFERINGS_HANDLER_ID =
  'legendary.tapu-bulu.harvest-offerings';
export const BULU_FESTIVAL_KINDLING_HANDLER_ID =
  'legendary.tapu-bulu.festival-kindling';
export const FINI_TIDE_MARKS_HANDLER_ID = 'legendary.tapu-fini.tide-marks';
export const FINI_SOUL_LANTERN_HANDLER_ID =
  'legendary.tapu-fini.soul-lantern';
export const FINI_MIST_PASSAGE_HANDLER_ID =
  'legendary.tapu-fini.mist-passage';
export const COSMOG_STAR_SIGNS_HANDLER_ID = 'legendary.cosmog.star-signs';
export const COSMOG_CRADLE_CALM_HANDLER_ID = 'legendary.cosmog.cradle-calm';
export const COSMOG_OASIS_LAMPS_HANDLER_ID = 'legendary.cosmog.oasis-lamps';
export const COSMOEM_STAR_MIRRORS_HANDLER_ID =
  'legendary.cosmoem.star-mirrors';
export const COSMOEM_STARLIGHT_TITHE_HANDLER_ID =
  'legendary.cosmoem.starlight-tithe';
export const COSMOEM_METEOR_WARDS_HANDLER_ID =
  'legendary.cosmoem.meteor-wards';

interface OrderedStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface FlagStep {
  readonly interactionId: string;
  readonly flags: readonly string[];
}

const BULU_SEED_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'bulu-garden-first-fruit',
    heldFlag: 'legendary.tapu-bulu.seed-first-fruit-held',
    resetFlag: 'legendary.tapu-bulu.seed-first-fruit-unheld',
  },
  {
    interactionId: 'bulu-garden-blossom',
    heldFlag: 'legendary.tapu-bulu.seed-blossom-held',
    resetFlag: 'legendary.tapu-bulu.seed-blossom-unheld',
  },
  {
    interactionId: 'bulu-garden-grain',
    heldFlag: 'legendary.tapu-bulu.seed-grain-held',
    resetFlag: 'legendary.tapu-bulu.seed-grain-unheld',
  },
];

const BULU_OFFERING_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'bulu-offering-first-fruit',
    heldFlag: 'legendary.tapu-bulu.offering-first-fruit-held',
    resetFlag: 'legendary.tapu-bulu.offering-first-fruit-unheld',
  },
  {
    interactionId: 'bulu-offering-blossom',
    heldFlag: 'legendary.tapu-bulu.offering-blossom-held',
    resetFlag: 'legendary.tapu-bulu.offering-blossom-unheld',
  },
  {
    interactionId: 'bulu-offering-grain',
    heldFlag: 'legendary.tapu-bulu.offering-grain-held',
    resetFlag: 'legendary.tapu-bulu.offering-grain-unheld',
  },
];

const BULU_FIRE_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'bulu-fire-first-fruit',
    heldFlag: 'legendary.tapu-bulu.fire-first-fruit-held',
    resetFlag: 'legendary.tapu-bulu.fire-first-fruit-unheld',
  },
  {
    interactionId: 'bulu-fire-blossom',
    heldFlag: 'legendary.tapu-bulu.fire-blossom-held',
    resetFlag: 'legendary.tapu-bulu.fire-blossom-unheld',
  },
  {
    interactionId: 'bulu-fire-grain',
    heldFlag: 'legendary.tapu-bulu.fire-grain-held',
    resetFlag: 'legendary.tapu-bulu.fire-grain-unheld',
  },
];

const FINI_TIDE_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'fini-tide-mark-ebb',
    flags: ['legendary.tapu-fini.tide-ebb'],
  },
  {
    interactionId: 'fini-tide-mark-slack',
    flags: ['legendary.tapu-fini.tide-slack'],
  },
  {
    interactionId: 'fini-tide-mark-flood',
    flags: ['legendary.tapu-fini.tide-flood'],
  },
];

const FINI_VEIL_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'fini-veil-ebb',
    heldFlag: 'legendary.tapu-fini.veil-ebb-held',
    resetFlag: 'legendary.tapu-fini.veil-ebb-unheld',
  },
  {
    interactionId: 'fini-veil-slack',
    heldFlag: 'legendary.tapu-fini.veil-slack-held',
    resetFlag: 'legendary.tapu-fini.veil-slack-unheld',
  },
  {
    interactionId: 'fini-veil-flood',
    heldFlag: 'legendary.tapu-fini.veil-flood-held',
    resetFlag: 'legendary.tapu-fini.veil-flood-unheld',
  },
];

const FINI_TIDE_STONE_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'fini-tide-stone-ebb',
    heldFlag: 'legendary.tapu-fini.tide-stone-ebb-held',
    resetFlag: 'legendary.tapu-fini.tide-stone-ebb-unheld',
  },
  {
    interactionId: 'fini-tide-stone-slack',
    heldFlag: 'legendary.tapu-fini.tide-stone-slack-held',
    resetFlag: 'legendary.tapu-fini.tide-stone-slack-unheld',
  },
  {
    interactionId: 'fini-tide-stone-flood',
    heldFlag: 'legendary.tapu-fini.tide-stone-flood-held',
    resetFlag: 'legendary.tapu-fini.tide-stone-flood-unheld',
  },
];

const COSMOG_STAR_SIGN_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'cosmog-star-sign-light',
    flags: ['legendary.cosmog.star-sign-light'],
  },
  {
    interactionId: 'cosmog-star-sign-warmth',
    flags: ['legendary.cosmog.star-sign-warmth'],
  },
  {
    interactionId: 'cosmog-star-sign-stillness',
    flags: ['legendary.cosmog.star-sign-stillness'],
  },
];

const COSMOG_OFFERING_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'cosmog-offering-light',
    heldFlag: 'legendary.cosmog.offering-light-held',
    resetFlag: 'legendary.cosmog.offering-light-unheld',
  },
  {
    interactionId: 'cosmog-offering-warmth',
    heldFlag: 'legendary.cosmog.offering-warmth-held',
    resetFlag: 'legendary.cosmog.offering-warmth-unheld',
  },
  {
    interactionId: 'cosmog-offering-stillness',
    heldFlag: 'legendary.cosmog.offering-stillness-held',
    resetFlag: 'legendary.cosmog.offering-stillness-unheld',
  },
];

const COSMOG_LAMP_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'cosmog-lamp-light',
    heldFlag: 'legendary.cosmog.lamp-light-held',
    resetFlag: 'legendary.cosmog.lamp-light-unheld',
  },
  {
    interactionId: 'cosmog-lamp-warmth',
    heldFlag: 'legendary.cosmog.lamp-warmth-held',
    resetFlag: 'legendary.cosmog.lamp-warmth-unheld',
  },
  {
    interactionId: 'cosmog-lamp-stillness',
    heldFlag: 'legendary.cosmog.lamp-stillness-held',
    resetFlag: 'legendary.cosmog.lamp-stillness-unheld',
  },
];

const COSMOEM_MIRROR_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'cosmoem-mirror-first',
    heldFlag: 'legendary.cosmoem.mirror-first-held',
    resetFlag: 'legendary.cosmoem.mirror-first-unheld',
  },
  {
    interactionId: 'cosmoem-mirror-second',
    heldFlag: 'legendary.cosmoem.mirror-second-held',
    resetFlag: 'legendary.cosmoem.mirror-second-unheld',
  },
  {
    interactionId: 'cosmoem-mirror-third',
    heldFlag: 'legendary.cosmoem.mirror-third-held',
    resetFlag: 'legendary.cosmoem.mirror-third-unheld',
  },
];

const COSMOEM_TITHE_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'cosmoem-tithe-first',
    heldFlag: 'legendary.cosmoem.tithe-first-held',
    resetFlag: 'legendary.cosmoem.tithe-first-unheld',
  },
  {
    interactionId: 'cosmoem-tithe-second',
    heldFlag: 'legendary.cosmoem.tithe-second-held',
    resetFlag: 'legendary.cosmoem.tithe-second-unheld',
  },
  {
    interactionId: 'cosmoem-tithe-third',
    heldFlag: 'legendary.cosmoem.tithe-third-held',
    resetFlag: 'legendary.cosmoem.tithe-third-unheld',
  },
];

const COSMOEM_WARD_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'cosmoem-ward-first',
    heldFlag: 'legendary.cosmoem.ward-first-held',
    resetFlag: 'legendary.cosmoem.ward-first-unheld',
  },
  {
    interactionId: 'cosmoem-ward-second',
    heldFlag: 'legendary.cosmoem.ward-second-held',
    resetFlag: 'legendary.cosmoem.ward-second-unheld',
  },
  {
    interactionId: 'cosmoem-ward-third',
    heldFlag: 'legendary.cosmoem.ward-third-held',
    resetFlag: 'legendary.cosmoem.ward-third-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step
 * is held. Anything else resets the attempted step; the player cannot skip
 * ahead, and returning to an earlier step after a later one is held resets
 * that earlier step.
 */
function orderedTrialEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly OrderedStep[],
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

function orderFreeTrialEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly FlagStep[],
): readonly Effect[] {
  const step = steps.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (step === undefined) return [];
  return step.flags.map((flagId) => ({ setFlag: flagId }));
}

const buluFestivalSeeds: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, BULU_SEED_STEPS);
const buluHarvestOfferings: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, BULU_OFFERING_STEPS);
const buluFestivalKindling: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, BULU_FIRE_STEPS);

const finiTideMarks: QuestHandlerImplementation = (invocation) =>
  orderFreeTrialEffects(invocation, FINI_TIDE_STEPS);
const finiSoulLantern: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, FINI_VEIL_STEPS);
const finiMistPassage: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, FINI_TIDE_STONE_STEPS);

const cosmogStarSigns: QuestHandlerImplementation = (invocation) =>
  orderFreeTrialEffects(invocation, COSMOG_STAR_SIGN_STEPS);
const cosmogCradleCalm: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, COSMOG_OFFERING_STEPS);
const cosmogOasisLamps: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, COSMOG_LAMP_STEPS);

const cosmoemStarMirrors: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, COSMOEM_MIRROR_STEPS);
const cosmoemStarlightTithe: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, COSMOEM_TITHE_STEPS);
const cosmoemMeteorWards: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, COSMOEM_WARD_STEPS);

export const GEN7B_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [BULU_FESTIVAL_SEEDS_HANDLER_ID]: buluFestivalSeeds,
    [BULU_HARVEST_OFFERINGS_HANDLER_ID]: buluHarvestOfferings,
    [BULU_FESTIVAL_KINDLING_HANDLER_ID]: buluFestivalKindling,
    [FINI_TIDE_MARKS_HANDLER_ID]: finiTideMarks,
    [FINI_SOUL_LANTERN_HANDLER_ID]: finiSoulLantern,
    [FINI_MIST_PASSAGE_HANDLER_ID]: finiMistPassage,
    [COSMOG_STAR_SIGNS_HANDLER_ID]: cosmogStarSigns,
    [COSMOG_CRADLE_CALM_HANDLER_ID]: cosmogCradleCalm,
    [COSMOG_OASIS_LAMPS_HANDLER_ID]: cosmogOasisLamps,
    [COSMOEM_STAR_MIRRORS_HANDLER_ID]: cosmoemStarMirrors,
    [COSMOEM_STARLIGHT_TITHE_HANDLER_ID]: cosmoemStarlightTithe,
    [COSMOEM_METEOR_WARDS_HANDLER_ID]: cosmoemMeteorWards,
  };
