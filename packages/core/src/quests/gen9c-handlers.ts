import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen IX-C Legendary/Mythical quests (#224):
 * `mythical.pecharunt`, `legendary.koraidon`, `legendary.miraidon`, and
 * `legendary.terapagos`.
 *
 * Every choreographed trial is three ordered steps. Each step owns a
 * two-member exclusive flag group: a `held` flag for the correct move and an
 * `unheld` partner for an out-of-order attempt (no damage, no failure counter).
 * A step holds only when every earlier step is held and no later step is;
 * anything else chooses the reset partner so the trial can be replayed in the
 * authored order.
 */
export const PECHARUNT_REQUEST_TABLE_HANDLER_ID =
  'mythical.pecharunt.request-table';
export const PECHARUNT_MOCHI_TRAIL_HANDLER_ID = 'mythical.pecharunt.mochi-trail';
export const PECHARUNT_ROLLING_PEACH_HANDLER_ID =
  'mythical.pecharunt.rolling-peach';
export const KORAIDON_PAST_ECHO_HANDLER_ID = 'legendary.koraidon.past-echo';
export const KORAIDON_TWO_KINGS_STANDOFF_HANDLER_ID =
  'legendary.koraidon.two-kings-standoff';
export const MIRAIDON_FUTURE_ECHO_HANDLER_ID = 'legendary.miraidon.future-echo';
export const MIRAIDON_CURRENTS_GROUND_HANDLER_ID =
  'legendary.miraidon.currents-ground';
export const TERAPAGOS_CRYSTAL_STEPS_HANDLER_ID =
  'legendary.terapagos.crystal-steps';
export const TERAPAGOS_HARNESS_HANDLER_ID = 'legendary.terapagos.harness';
export const TERAPAGOS_LONG_SLEEPS_END_HANDLER_ID =
  'legendary.terapagos.long-sleeps-end';

interface OrderedStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

const PECHARUNT_REQUEST_TABLE_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'pecharunt-bowl-first',
    heldFlag: 'mythical.pecharunt.bowl-first-held',
    resetFlag: 'mythical.pecharunt.bowl-first-unheld',
  },
  {
    interactionId: 'pecharunt-bowl-second',
    heldFlag: 'mythical.pecharunt.bowl-second-held',
    resetFlag: 'mythical.pecharunt.bowl-second-unheld',
  },
  {
    interactionId: 'pecharunt-bowl-third',
    heldFlag: 'mythical.pecharunt.bowl-third-held',
    resetFlag: 'mythical.pecharunt.bowl-third-unheld',
  },
];

const PECHARUNT_MOCHI_TRAIL_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'pecharunt-cairn-first',
    heldFlag: 'mythical.pecharunt.cairn-first-held',
    resetFlag: 'mythical.pecharunt.cairn-first-unheld',
  },
  {
    interactionId: 'pecharunt-cairn-second',
    heldFlag: 'mythical.pecharunt.cairn-second-held',
    resetFlag: 'mythical.pecharunt.cairn-second-unheld',
  },
  {
    interactionId: 'pecharunt-cairn-third',
    heldFlag: 'mythical.pecharunt.cairn-third-held',
    resetFlag: 'mythical.pecharunt.cairn-third-unheld',
  },
];

const PECHARUNT_ROLLING_PEACH_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'pecharunt-gate-first',
    heldFlag: 'mythical.pecharunt.gate-first-held',
    resetFlag: 'mythical.pecharunt.gate-first-unheld',
  },
  {
    interactionId: 'pecharunt-gate-second',
    heldFlag: 'mythical.pecharunt.gate-second-held',
    resetFlag: 'mythical.pecharunt.gate-second-unheld',
  },
  {
    interactionId: 'pecharunt-gate-third',
    heldFlag: 'mythical.pecharunt.gate-third-held',
    resetFlag: 'mythical.pecharunt.gate-third-unheld',
  },
];

const KORAIDON_PAST_ECHO_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'koraidon-past-echo-first',
    heldFlag: 'legendary.koraidon.past-echo-first-held',
    resetFlag: 'legendary.koraidon.past-echo-first-unheld',
  },
  {
    interactionId: 'koraidon-past-echo-second',
    heldFlag: 'legendary.koraidon.past-echo-second-held',
    resetFlag: 'legendary.koraidon.past-echo-second-unheld',
  },
  {
    interactionId: 'koraidon-past-echo-third',
    heldFlag: 'legendary.koraidon.past-echo-third-held',
    resetFlag: 'legendary.koraidon.past-echo-third-unheld',
  },
];

const KORAIDON_TWO_KINGS_STANDOFF_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'koraidon-era-stone-first',
    heldFlag: 'legendary.koraidon.era-stone-first-held',
    resetFlag: 'legendary.koraidon.era-stone-first-unheld',
  },
  {
    interactionId: 'koraidon-era-stone-second',
    heldFlag: 'legendary.koraidon.era-stone-second-held',
    resetFlag: 'legendary.koraidon.era-stone-second-unheld',
  },
  {
    interactionId: 'koraidon-era-stone-third',
    heldFlag: 'legendary.koraidon.era-stone-third-held',
    resetFlag: 'legendary.koraidon.era-stone-third-unheld',
  },
];

const MIRAIDON_FUTURE_ECHO_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'miraidon-charge-stone-first',
    heldFlag: 'legendary.miraidon.charge-stone-first-held',
    resetFlag: 'legendary.miraidon.charge-stone-first-unheld',
  },
  {
    interactionId: 'miraidon-charge-stone-second',
    heldFlag: 'legendary.miraidon.charge-stone-second-held',
    resetFlag: 'legendary.miraidon.charge-stone-second-unheld',
  },
  {
    interactionId: 'miraidon-charge-stone-third',
    heldFlag: 'legendary.miraidon.charge-stone-third-held',
    resetFlag: 'legendary.miraidon.charge-stone-third-unheld',
  },
];

const MIRAIDON_CURRENTS_GROUND_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'miraidon-junction-first',
    heldFlag: 'legendary.miraidon.junction-first-held',
    resetFlag: 'legendary.miraidon.junction-first-unheld',
  },
  {
    interactionId: 'miraidon-junction-second',
    heldFlag: 'legendary.miraidon.junction-second-held',
    resetFlag: 'legendary.miraidon.junction-second-unheld',
  },
  {
    interactionId: 'miraidon-junction-third',
    heldFlag: 'legendary.miraidon.junction-third-held',
    resetFlag: 'legendary.miraidon.junction-third-unheld',
  },
];

const TERAPAGOS_CRYSTAL_STEPS_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'terapagos-shelf-first',
    heldFlag: 'legendary.terapagos.shelf-first-held',
    resetFlag: 'legendary.terapagos.shelf-first-unheld',
  },
  {
    interactionId: 'terapagos-shelf-second',
    heldFlag: 'legendary.terapagos.shelf-second-held',
    resetFlag: 'legendary.terapagos.shelf-second-unheld',
  },
  {
    interactionId: 'terapagos-shelf-third',
    heldFlag: 'legendary.terapagos.shelf-third-held',
    resetFlag: 'legendary.terapagos.shelf-third-unheld',
  },
];

const TERAPAGOS_HARNESS_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'terapagos-valve-first',
    heldFlag: 'legendary.terapagos.valve-first-held',
    resetFlag: 'legendary.terapagos.valve-first-unheld',
  },
  {
    interactionId: 'terapagos-valve-second',
    heldFlag: 'legendary.terapagos.valve-second-held',
    resetFlag: 'legendary.terapagos.valve-second-unheld',
  },
  {
    interactionId: 'terapagos-valve-third',
    heldFlag: 'legendary.terapagos.valve-third-held',
    resetFlag: 'legendary.terapagos.valve-third-unheld',
  },
];

const TERAPAGOS_LONG_SLEEPS_END_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'terapagos-age-ring-first',
    heldFlag: 'legendary.terapagos.age-ring-first-held',
    resetFlag: 'legendary.terapagos.age-ring-first-unheld',
  },
  {
    interactionId: 'terapagos-age-ring-second',
    heldFlag: 'legendary.terapagos.age-ring-second-held',
    resetFlag: 'legendary.terapagos.age-ring-second-unheld',
  },
  {
    interactionId: 'terapagos-age-ring-third',
    heldFlag: 'legendary.terapagos.age-ring-third-held',
    resetFlag: 'legendary.terapagos.age-ring-third-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step is
 * held. Anything else resets the attempted step, so the player must perform
 * the three moves in the authored order and cannot skip across the trial.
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

function orderedTrial(steps: readonly OrderedStep[]): QuestHandlerImplementation {
  return (invocation) => orderedTrialEffects(invocation, steps);
}

export const GEN9C_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [PECHARUNT_REQUEST_TABLE_HANDLER_ID]: orderedTrial(
      PECHARUNT_REQUEST_TABLE_STEPS,
    ),
    [PECHARUNT_MOCHI_TRAIL_HANDLER_ID]: orderedTrial(PECHARUNT_MOCHI_TRAIL_STEPS),
    [PECHARUNT_ROLLING_PEACH_HANDLER_ID]: orderedTrial(
      PECHARUNT_ROLLING_PEACH_STEPS,
    ),
    [KORAIDON_PAST_ECHO_HANDLER_ID]: orderedTrial(KORAIDON_PAST_ECHO_STEPS),
    [KORAIDON_TWO_KINGS_STANDOFF_HANDLER_ID]: orderedTrial(
      KORAIDON_TWO_KINGS_STANDOFF_STEPS,
    ),
    [MIRAIDON_FUTURE_ECHO_HANDLER_ID]: orderedTrial(MIRAIDON_FUTURE_ECHO_STEPS),
    [MIRAIDON_CURRENTS_GROUND_HANDLER_ID]: orderedTrial(
      MIRAIDON_CURRENTS_GROUND_STEPS,
    ),
    [TERAPAGOS_CRYSTAL_STEPS_HANDLER_ID]: orderedTrial(
      TERAPAGOS_CRYSTAL_STEPS_STEPS,
    ),
    [TERAPAGOS_HARNESS_HANDLER_ID]: orderedTrial(TERAPAGOS_HARNESS_STEPS),
    [TERAPAGOS_LONG_SLEEPS_END_HANDLER_ID]: orderedTrial(
      TERAPAGOS_LONG_SLEEPS_END_STEPS,
    ),
  };
