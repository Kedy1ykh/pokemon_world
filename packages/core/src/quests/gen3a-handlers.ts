import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for the Gen III-A Legendary batch (#202).
 *
 * Regirock's Stonewrought Body, Regice's Everlasting Ice, Registeel's Ringing
 * Hammers, and Latias's Freely Given Down are ordered trials: each step owns a
 * two-member exclusive flag group, a `held` flag for the completed step and
 * its `reset` partner for an out-of-order attempt. `choose` is the only shared
 * effect that can clear a previously held member, so a wrong attempt resets the
 * attempted step (and, for the iron giant's "resets the plates", every held
 * plate) without a failure counter or pending instance. The borrowed stones,
 * melt-veins, ringing-shaft actions, net actions, and Testament reads are
 * order-free single steps and set their flag directly.
 */
export const REGIROCK_THREE_BORROWED_STONES_HANDLER_ID =
  'legendary.regirock.three-borrowed-stones';
export const REGIROCK_STONEWROUGHT_BODY_HANDLER_ID =
  'legendary.regirock.stonewrought-body';
export const REGIROCK_TESTAMENT_READ_HANDLER_ID =
  'legendary.regirock.testament-read';
export const REGICE_THREE_MELT_VEINS_HANDLER_ID =
  'legendary.regice.three-melt-veins';
export const REGICE_EVERLASTING_ICE_HANDLER_ID =
  'legendary.regice.everlasting-ice';
export const REGICE_COLD_SOCKET_HANDLER_ID = 'legendary.regice.cold-socket';
export const REGICE_TESTAMENT_READ_HANDLER_ID =
  'legendary.regice.testament-read';
export const REGISTEEL_RINGING_SHAFT_HANDLER_ID =
  'legendary.registeel.ringing-shaft';
export const REGISTEEL_RINGING_HAMMERS_HANDLER_ID =
  'legendary.registeel.ringing-hammers';
export const REGISTEEL_TESTAMENT_READ_HANDLER_ID =
  'legendary.registeel.testament-read';
export const LATIAS_COLLECTORS_NET_HANDLER_ID =
  'legendary.latias.collectors-net';
export const LATIAS_FREELY_GIVEN_DOWN_HANDLER_ID =
  'legendary.latias.freely-given-down';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface FlagStep {
  readonly interactionId: string;
  readonly flag: string;
}

const REGIROCK_BORROWED_STONE_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'regirock-borrowed-stone-one',
    flag: 'legendary.regirock.stone-one',
  },
  {
    interactionId: 'regirock-borrowed-stone-two',
    flag: 'legendary.regirock.stone-two',
  },
  {
    interactionId: 'regirock-borrowed-stone-three',
    flag: 'legendary.regirock.stone-three',
  },
];

const REGIROCK_SOCKET_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'regirock-socket-base',
    heldFlag: 'legendary.regirock.base-held',
    resetFlag: 'legendary.regirock.base-unheld',
  },
  {
    interactionId: 'regirock-socket-torso',
    heldFlag: 'legendary.regirock.torso-held',
    resetFlag: 'legendary.regirock.torso-unheld',
  },
  {
    interactionId: 'regirock-socket-crown',
    heldFlag: 'legendary.regirock.crown-held',
    resetFlag: 'legendary.regirock.crown-unheld',
  },
];

const REGICE_VEIN_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'regice-melt-vein-one',
    flag: 'legendary.regice.vein-one',
  },
  {
    interactionId: 'regice-melt-vein-two',
    flag: 'legendary.regice.vein-two',
  },
  {
    interactionId: 'regice-melt-vein-three',
    flag: 'legendary.regice.vein-three',
  },
];

const REGICE_CHANNEL_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'regice-outflow-channel-one',
    heldFlag: 'legendary.regice.channel-one-held',
    resetFlag: 'legendary.regice.channel-one-unheld',
  },
  {
    interactionId: 'regice-outflow-channel-two',
    heldFlag: 'legendary.regice.channel-two-held',
    resetFlag: 'legendary.regice.channel-two-unheld',
  },
  {
    interactionId: 'regice-outflow-channel-three',
    heldFlag: 'legendary.regice.channel-three-held',
    resetFlag: 'legendary.regice.channel-three-unheld',
  },
];

const REGISTEEL_SHAFT_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'registeel-brace-timbers',
    flag: 'legendary.registeel.timbers-braced',
  },
  {
    interactionId: 'registeel-clear-rubble',
    flag: 'legendary.registeel.rubble-cleared',
  },
  {
    interactionId: 'registeel-free-miners',
    flag: 'legendary.registeel.miners-freed',
  },
];

const REGISTEEL_PLATE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'registeel-plate-one',
    heldFlag: 'legendary.registeel.plate-one-held',
    resetFlag: 'legendary.registeel.plate-one-unheld',
  },
  {
    interactionId: 'registeel-plate-two',
    heldFlag: 'legendary.registeel.plate-two-held',
    resetFlag: 'legendary.registeel.plate-two-unheld',
  },
  {
    interactionId: 'registeel-plate-three',
    heldFlag: 'legendary.registeel.plate-three-held',
    resetFlag: 'legendary.registeel.plate-three-unheld',
  },
];

const LATIAS_NET_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'latias-net-weights',
    flag: 'legendary.latias.weights-freed',
  },
  {
    interactionId: 'latias-net-pokemon',
    flag: 'legendary.latias.pokemon-freed',
  },
];

const LATIAS_STEP_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'latias-light-step-one',
    heldFlag: 'legendary.latias.step-one-held',
    resetFlag: 'legendary.latias.step-one-unheld',
  },
  {
    interactionId: 'latias-light-step-two',
    heldFlag: 'legendary.latias.step-two-held',
    resetFlag: 'legendary.latias.step-two-unheld',
  },
  {
    interactionId: 'latias-light-step-three',
    heldFlag: 'legendary.latias.step-three-held',
    resetFlag: 'legendary.latias.step-three-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step is
 * held. Anything else resets the attempted step; a trial whose design resets
 * every plate (Registeel's "a wrong strike resets the plates") also clears
 * every currently held step in the same returned effect list.
 */
function orderedTrialEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly TrialStep[],
  resetEarlier: boolean,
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
  if (!resetEarlier) return [{ choose: step.resetFlag }];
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

const regirockThreeBorrowedStones: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, REGIROCK_BORROWED_STONE_STEPS);

const regirockStonewroughtBody: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, REGIROCK_SOCKET_STEPS, false);

const regirockTestamentRead: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, [
    {
      interactionId: 'regirock-testament-read',
      flag: 'legendary.regirock.testament-read',
    },
  ]);

const regiceThreeMeltVeins: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, REGICE_VEIN_STEPS);

const regiceEverlastingIce: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, REGICE_CHANNEL_STEPS, false);

const regiceColdSocket: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, [
    {
      interactionId: 'regice-cold-socket',
      flag: 'legendary.regice.heart-refrozen',
    },
  ]);

const regiceTestamentRead: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, [
    {
      interactionId: 'regice-testament-read',
      flag: 'legendary.regice.testament-read',
    },
  ]);

const registeelRingingShaft: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, REGISTEEL_SHAFT_STEPS);

const registeelRingingHammers: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, REGISTEEL_PLATE_STEPS, true);

const registeelTestamentRead: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, [
    {
      interactionId: 'registeel-testament-read',
      flag: 'legendary.registeel.testament-read',
    },
  ]);

const latiasCollectorsNet: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, LATIAS_NET_STEPS);

const latiasFreelyGivenDown: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, LATIAS_STEP_STEPS, false);

export const GEN3A_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [REGIROCK_THREE_BORROWED_STONES_HANDLER_ID]:
      regirockThreeBorrowedStones,
    [REGIROCK_STONEWROUGHT_BODY_HANDLER_ID]: regirockStonewroughtBody,
    [REGIROCK_TESTAMENT_READ_HANDLER_ID]: regirockTestamentRead,
    [REGICE_THREE_MELT_VEINS_HANDLER_ID]: regiceThreeMeltVeins,
    [REGICE_EVERLASTING_ICE_HANDLER_ID]: regiceEverlastingIce,
    [REGICE_COLD_SOCKET_HANDLER_ID]: regiceColdSocket,
    [REGICE_TESTAMENT_READ_HANDLER_ID]: regiceTestamentRead,
    [REGISTEEL_RINGING_SHAFT_HANDLER_ID]: registeelRingingShaft,
    [REGISTEEL_RINGING_HAMMERS_HANDLER_ID]: registeelRingingHammers,
    [REGISTEEL_TESTAMENT_READ_HANDLER_ID]: registeelTestamentRead,
    [LATIAS_COLLECTORS_NET_HANDLER_ID]: latiasCollectorsNet,
    [LATIAS_FREELY_GIVEN_DOWN_HANDLER_ID]: latiasFreelyGivenDown,
  };
