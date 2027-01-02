import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for the Gen II-A Legendary beasts (#200).
 *
 * Raikou's Earthing Circuit, Entei's Mountain's Throat, and Suicune's
 * Cleansed Walk are ordered trials: each step owns a two-member exclusive flag
 * group, a `held` flag for the completed step and its `reset` partner for an
 * out-of-order attempt. `choose` is the only shared effect that can clear a
 * previously held member, so a wrong attempt resets that step alone without a
 * failure counter or pending instance. Raikou's grounding bolts and Entei's
 * summer beacon are order-free single-step actions and set their flag
 * directly.
 */
export const RAIKOU_EARTHING_CIRCUIT_HANDLER_ID =
  'legendary.raikou.earthing-circuit';
export const RAIKOU_CROWN_UNMADE_HANDLER_ID = 'legendary.raikou.crown-unmade';
export const ENTEI_MOUNTAINS_THROAT_HANDLER_ID =
  'legendary.entei.mountains-throat';
export const ENTEI_SUMMER_BEACON_HANDLER_ID = 'legendary.entei.summer-beacon';
export const SUICUNE_CLEANSED_WALK_HANDLER_ID = 'legendary.suicune.cleansed-walk';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface FlagStep {
  readonly interactionId: string;
  readonly flag: string;
}

const RAIKOU_EARTHING_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'raikou-ring-spoil',
    heldFlag: 'legendary.raikou.ring-spoil-held',
    resetFlag: 'legendary.raikou.ring-spoil-unheld',
  },
  {
    interactionId: 'raikou-ring-dead-line',
    heldFlag: 'legendary.raikou.ring-dead-line-held',
    resetFlag: 'legendary.raikou.ring-dead-line-unheld',
  },
  {
    interactionId: 'raikou-ring-steamheart',
    heldFlag: 'legendary.raikou.ring-steamheart-held',
    resetFlag: 'legendary.raikou.ring-steamheart-unheld',
  },
];

const RAIKOU_CROWN_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'raikou-crown-bolt-one',
    flag: 'legendary.raikou.bolt-one',
  },
  {
    interactionId: 'raikou-crown-bolt-two',
    flag: 'legendary.raikou.bolt-two',
  },
  {
    interactionId: 'raikou-crown-bolt-three',
    flag: 'legendary.raikou.bolt-three',
  },
];

const ENTEI_THROAT_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'entei-flue-ash-shrine',
    heldFlag: 'legendary.entei.flue-ash-held',
    resetFlag: 'legendary.entei.flue-ash-unheld',
  },
  {
    interactionId: 'entei-flue-lava-tubes',
    heldFlag: 'legendary.entei.flue-tubes-held',
    resetFlag: 'legendary.entei.flue-tubes-unheld',
  },
  {
    interactionId: 'entei-flue-boiling-crown',
    heldFlag: 'legendary.entei.flue-crown-held',
    resetFlag: 'legendary.entei.flue-crown-unheld',
  },
];

const ENTEI_BEACON_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'entei-beacon-light',
    flag: 'legendary.entei.beacon-lit',
  },
];

const SUICUNE_WALK_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'suicune-stain-sunken-lock',
    heldFlag: 'legendary.suicune.stain-sluice-held',
    resetFlag: 'legendary.suicune.stain-sluice-unheld',
  },
  {
    interactionId: 'suicune-stain-bog-sinkhole',
    heldFlag: 'legendary.suicune.stain-spring-held',
    resetFlag: 'legendary.suicune.stain-spring-unheld',
  },
  {
    interactionId: 'suicune-stain-drowned-bell',
    heldFlag: 'legendary.suicune.stain-bell-held',
    resetFlag: 'legendary.suicune.stain-bell-unheld',
  },
  {
    interactionId: 'suicune-ford-cross',
    heldFlag: 'legendary.suicune.ford-walked-held',
    resetFlag: 'legendary.suicune.ford-walked-unheld',
  },
  {
    interactionId: 'suicune-bell-ring',
    heldFlag: 'legendary.suicune.bell-rung-held',
    resetFlag: 'legendary.suicune.bell-rung-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step is
 * held. Anything else resets the attempted step, so the player must walk the
 * route in the authored order and cannot skip across the line.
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

function flagEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly FlagStep[],
): readonly Effect[] {
  const step = steps.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  return step === undefined ? [] : [{ setFlag: step.flag }];
}

const raikouEarthingCircuit: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, RAIKOU_EARTHING_STEPS);

const raikouCrownUnmade: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, RAIKOU_CROWN_STEPS);

const enteiMountainsThroat: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ENTEI_THROAT_STEPS);

const enteiSummerBeacon: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, ENTEI_BEACON_STEPS);

const suicuneCleansedWalk: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, SUICUNE_WALK_STEPS);

export const GEN2A_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [RAIKOU_EARTHING_CIRCUIT_HANDLER_ID]: raikouEarthingCircuit,
    [RAIKOU_CROWN_UNMADE_HANDLER_ID]: raikouCrownUnmade,
    [ENTEI_MOUNTAINS_THROAT_HANDLER_ID]: enteiMountainsThroat,
    [ENTEI_SUMMER_BEACON_HANDLER_ID]: enteiSummerBeacon,
    [SUICUNE_CLEANSED_WALK_HANDLER_ID]: suicuneCleansedWalk,
  };
