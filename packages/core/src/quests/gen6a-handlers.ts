import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for the Gen VI-A Legendary batch (#213).
 *
 * Xerneas's Rootheart Planting and Turning Read, Yveltal's Last-Lantern Wake
 * and Sea-Wall Drains, and Zygarde's Ordering Count and Flooded Verdict are
 * ordered trials: each step owns a two-member exclusive flag group, a `held`
 * flag for the completed step and its `reset` partner for an out-of-order
 * attempt. Yveltal's three borrowed years and Zygarde's three fixed
 * cell-caches are order-free single steps and set their flag directly.
 *
 * Xerneas's Three Grove-Tokens is the batch's prompt trial (a per-grove choice
 * in its own dialogue script), mirroring the accepted `choose`-based reset
 * pattern; it deliberately has no handler.
 */
export const XERNEAS_ROOTHEART_PLANTING_HANDLER_ID =
  'legendary.xerneas.rootheart-planting';
export const XERNEAS_TURNING_READ_HANDLER_ID =
  'legendary.xerneas.turning-read';
export const YVELTAL_THREE_BORROWED_YEARS_HANDLER_ID =
  'legendary.yveltal.three-borrowed-years';
export const YVELTAL_LAST_LANTERN_WAKE_HANDLER_ID =
  'legendary.yveltal.last-lantern-wake';
export const YVELTAL_SEA_WALL_DRAINS_HANDLER_ID =
  'legendary.yveltal.sea-wall-drains';
export const ZYGARDE_THREE_CELL_CACHES_HANDLER_ID =
  'legendary.zygarde.three-cell-caches';
export const ZYGARDE_ORDERING_COUNT_HANDLER_ID =
  'legendary.zygarde.ordering-count';
export const ZYGARDE_FLOODED_VERDICT_HANDLER_ID =
  'legendary.zygarde.flooded-verdict';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface FlagStep {
  readonly interactionId: string;
  readonly flag: string;
}

const XERNEAS_PLANT_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'xerneas-plant-orchard',
    heldFlag: 'legendary.xerneas.plant-orchard-held',
    resetFlag: 'legendary.xerneas.plant-orchard-unheld',
  },
  {
    interactionId: 'xerneas-plant-mist',
    heldFlag: 'legendary.xerneas.plant-mist-held',
    resetFlag: 'legendary.xerneas.plant-mist-unheld',
  },
  {
    interactionId: 'xerneas-plant-root',
    heldFlag: 'legendary.xerneas.plant-root-held',
    resetFlag: 'legendary.xerneas.plant-root-unheld',
  },
];

const XERNEAS_DIAL_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'xerneas-dial-life',
    heldFlag: 'legendary.xerneas.dial-life-held',
    resetFlag: 'legendary.xerneas.dial-life-unheld',
  },
  {
    interactionId: 'xerneas-dial-loss',
    heldFlag: 'legendary.xerneas.dial-loss-held',
    resetFlag: 'legendary.xerneas.dial-loss-unheld',
  },
  {
    interactionId: 'xerneas-dial-order',
    heldFlag: 'legendary.xerneas.dial-order-held',
    resetFlag: 'legendary.xerneas.dial-order-unheld',
  },
];

const YVELTAL_YEAR_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'yveltal-fisher-grave',
    flag: 'legendary.yveltal.year-reed-fisher',
  },
  {
    interactionId: 'yveltal-scholar-grave',
    flag: 'legendary.yveltal.year-reed-scholar',
  },
  {
    interactionId: 'yveltal-child-grave',
    flag: 'legendary.yveltal.year-reed-child',
  },
];

const YVELTAL_WAKE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'yveltal-wake-ebb',
    heldFlag: 'legendary.yveltal.wake-ebb-held',
    resetFlag: 'legendary.yveltal.wake-ebb-unheld',
  },
  {
    interactionId: 'yveltal-wake-slack',
    heldFlag: 'legendary.yveltal.wake-slack-held',
    resetFlag: 'legendary.yveltal.wake-slack-unheld',
  },
  {
    interactionId: 'yveltal-wake-flood',
    heldFlag: 'legendary.yveltal.wake-flood-held',
    resetFlag: 'legendary.yveltal.wake-flood-unheld',
  },
];

const YVELTAL_DRAIN_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'yveltal-drain-ebb',
    heldFlag: 'legendary.yveltal.drain-ebb-held',
    resetFlag: 'legendary.yveltal.drain-ebb-unheld',
  },
  {
    interactionId: 'yveltal-drain-slack',
    heldFlag: 'legendary.yveltal.drain-slack-held',
    resetFlag: 'legendary.yveltal.drain-slack-unheld',
  },
  {
    interactionId: 'yveltal-drain-flood',
    heldFlag: 'legendary.yveltal.drain-flood-held',
    resetFlag: 'legendary.yveltal.drain-flood-unheld',
  },
];

const ZYGARDE_CACHE_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'zygarde-underthroat-cache',
    flag: 'legendary.zygarde.cell-underthroat',
  },
  {
    interactionId: 'zygarde-crystal-gallery-cache',
    flag: 'legendary.zygarde.cell-crystal',
  },
  {
    interactionId: 'zygarde-sealed-ruin-cache',
    flag: 'legendary.zygarde.cell-sealed-ruin',
  },
];

const ZYGARDE_STONE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'zygarde-balance-life',
    heldFlag: 'legendary.zygarde.stone-life-held',
    resetFlag: 'legendary.zygarde.stone-life-unheld',
  },
  {
    interactionId: 'zygarde-balance-loss',
    heldFlag: 'legendary.zygarde.stone-loss-held',
    resetFlag: 'legendary.zygarde.stone-loss-unheld',
  },
  {
    interactionId: 'zygarde-balance-order',
    heldFlag: 'legendary.zygarde.stone-order-held',
    resetFlag: 'legendary.zygarde.stone-order-unheld',
  },
];

const ZYGARDE_VENT_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'zygarde-vent-life',
    heldFlag: 'legendary.zygarde.vent-life-held',
    resetFlag: 'legendary.zygarde.vent-life-unheld',
  },
  {
    interactionId: 'zygarde-vent-loss',
    heldFlag: 'legendary.zygarde.vent-loss-held',
    resetFlag: 'legendary.zygarde.vent-loss-unheld',
  },
  {
    interactionId: 'zygarde-vent-order',
    heldFlag: 'legendary.zygarde.vent-order-held',
    resetFlag: 'legendary.zygarde.vent-order-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step is
 * held. Anything else resets the attempted step; a trial whose design resets
 * every hand ("a wrong setting resets the dial", "relights all three lamps")
 * also clears every currently held step in the same returned effect list.
 */
function orderedTrialEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly TrialStep[],
  resetAll: boolean,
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
  if (earlierHeld && !laterHeld) return [{ choose: step.heldFlag }];
  if (!resetAll) return [{ choose: step.resetFlag }];
  const reset: Effect[] = [];
  steps.forEach((candidate, index) => {
    if (
      index === stepIndex ||
      hasFlag(invocation.snapshot, candidate.heldFlag)
    ) {
      reset.push({ choose: candidate.resetFlag });
    }
  });
  return reset;
}

function flagEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly FlagStep[],
): readonly Effect[] {
  const step = steps.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  return step === undefined ? [] : [{ setFlag: step.flag }];
}

const xerneasRootheartPlanting: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, XERNEAS_PLANT_STEPS, false);

const xerneasTurningRead: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, XERNEAS_DIAL_STEPS, true);

const yveltalThreeBorrowedYears: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, YVELTAL_YEAR_STEPS);

const yveltalLastLanternWake: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, YVELTAL_WAKE_STEPS, true);

const yveltalSeaWallDrains: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, YVELTAL_DRAIN_STEPS, false);

const zygardeThreeCellCaches: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, ZYGARDE_CACHE_STEPS);

const zygardeOrderingCount: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ZYGARDE_STONE_STEPS, false);

const zygardeFloodedVerdict: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ZYGARDE_VENT_STEPS, false);

export const GEN6A_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [XERNEAS_ROOTHEART_PLANTING_HANDLER_ID]: xerneasRootheartPlanting,
    [XERNEAS_TURNING_READ_HANDLER_ID]: xerneasTurningRead,
    [YVELTAL_THREE_BORROWED_YEARS_HANDLER_ID]: yveltalThreeBorrowedYears,
    [YVELTAL_LAST_LANTERN_WAKE_HANDLER_ID]: yveltalLastLanternWake,
    [YVELTAL_SEA_WALL_DRAINS_HANDLER_ID]: yveltalSeaWallDrains,
    [ZYGARDE_THREE_CELL_CACHES_HANDLER_ID]: zygardeThreeCellCaches,
    [ZYGARDE_ORDERING_COUNT_HANDLER_ID]: zygardeOrderingCount,
    [ZYGARDE_FLOODED_VERDICT_HANDLER_ID]: zygardeFloodedVerdict,
  };
