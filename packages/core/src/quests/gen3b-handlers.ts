import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for the Gen III-B Legendary quests (#203).
 *
 * Latios's Sight-Sharing Rite, Kyogre's tide-valves/pressure-gate/Tide Knot,
 * Groudon's Fault-Walk/Ash Knot, and Rayquaza's Sky Watch/Sky Knot are ordered
 * trials: each step owns a two-member exclusive flag group, a `held` flag for
 * the completed step and its `reset` partner for an out-of-order attempt.
 * `choose` is the only shared effect that can clear a previously held member,
 * so a wrong attempt resets that step alone without a failure counter or
 * pending instance. Latios's search-lines, Groudon's land-nails, and
 * Rayquaza's wind-vanes are order-free single-step actions and set their flag
 * directly.
 */
export const LATIOS_SEARCH_BELOW_THE_FALLS_HANDLER_ID =
  'legendary.latios.search-below-the-falls';
export const LATIOS_SIGHT_SHARING_RITE_HANDLER_ID =
  'legendary.latios.sight-sharing-rite';
export const KYOGRE_THREE_TIDE_VALVES_HANDLER_ID =
  'legendary.kyogre.three-tide-valves';
export const KYOGRE_PRESSURE_GATE_HANDLER_ID = 'legendary.kyogre.pressure-gate';
export const KYOGRE_TIDE_KNOT_HANDLER_ID = 'legendary.kyogre.tide-knot';
export const GROUDON_THREE_LAND_NAILS_HANDLER_ID =
  'legendary.groudon.three-land-nails';
export const GROUDON_FAULT_WALK_HANDLER_ID = 'legendary.groudon.fault-walk';
export const GROUDON_ASH_KNOT_HANDLER_ID = 'legendary.groudon.ash-knot';
export const RAYQUAZA_THREE_WIND_VANES_HANDLER_ID =
  'legendary.rayquaza.three-wind-vanes';
export const RAYQUAZA_SKY_WATCH_HANDLER_ID = 'legendary.rayquaza.sky-watch';
export const RAYQUAZA_SKY_KNOT_HANDLER_ID = 'legendary.rayquaza.sky-knot';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface FlagStep {
  readonly interactionId: string;
  readonly flag: string;
}

const LATIOS_SEARCH_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'latios-search-line-one',
    flag: 'legendary.latios.search-line-one',
  },
  {
    interactionId: 'latios-search-line-two',
    flag: 'legendary.latios.search-line-two',
  },
  {
    interactionId: 'latios-search-line-three',
    flag: 'legendary.latios.search-line-three',
  },
];

const LATIOS_SIGHT_SHARING_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'latios-free-swift',
    heldFlag: 'legendary.latios.sight-shared-held',
    resetFlag: 'legendary.latios.sight-shared-unheld',
  },
  {
    interactionId: 'latios-guide-rangers',
    heldFlag: 'legendary.latios.child-rescued-held',
    resetFlag: 'legendary.latios.child-rescued-unheld',
  },
];

const KYOGRE_VALVE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'kyogre-valve-one',
    heldFlag: 'legendary.kyogre.valve-one-held',
    resetFlag: 'legendary.kyogre.valve-one-unheld',
  },
  {
    interactionId: 'kyogre-valve-two',
    heldFlag: 'legendary.kyogre.valve-two-held',
    resetFlag: 'legendary.kyogre.valve-two-unheld',
  },
  {
    interactionId: 'kyogre-valve-three',
    heldFlag: 'legendary.kyogre.valve-three-held',
    resetFlag: 'legendary.kyogre.valve-three-unheld',
  },
];

const KYOGRE_VENT_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'kyogre-vent-one',
    heldFlag: 'legendary.kyogre.vent-one-held',
    resetFlag: 'legendary.kyogre.vent-one-unheld',
  },
  {
    interactionId: 'kyogre-vent-two',
    heldFlag: 'legendary.kyogre.vent-two-held',
    resetFlag: 'legendary.kyogre.vent-two-unheld',
  },
  {
    interactionId: 'kyogre-vent-three',
    heldFlag: 'legendary.kyogre.vent-three-held',
    resetFlag: 'legendary.kyogre.vent-three-unheld',
  },
];

const KYOGRE_CORD_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'kyogre-cord-one',
    heldFlag: 'legendary.kyogre.cord-one-held',
    resetFlag: 'legendary.kyogre.cord-one-unheld',
  },
  {
    interactionId: 'kyogre-cord-two',
    heldFlag: 'legendary.kyogre.cord-two-held',
    resetFlag: 'legendary.kyogre.cord-two-unheld',
  },
  {
    interactionId: 'kyogre-cord-three',
    heldFlag: 'legendary.kyogre.cord-three-held',
    resetFlag: 'legendary.kyogre.cord-three-unheld',
  },
];

const GROUDON_LAND_NAIL_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'groudon-land-nail-one',
    flag: 'legendary.groudon.land-nail-one',
  },
  {
    interactionId: 'groudon-land-nail-two',
    flag: 'legendary.groudon.land-nail-two',
  },
  {
    interactionId: 'groudon-land-nail-three',
    flag: 'legendary.groudon.land-nail-three',
  },
];

const GROUDON_PULSE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'groudon-pulse-one',
    heldFlag: 'legendary.groudon.pulse-one-held',
    resetFlag: 'legendary.groudon.pulse-one-unheld',
  },
  {
    interactionId: 'groudon-pulse-two',
    heldFlag: 'legendary.groudon.pulse-two-held',
    resetFlag: 'legendary.groudon.pulse-two-unheld',
  },
  {
    interactionId: 'groudon-pulse-three',
    heldFlag: 'legendary.groudon.pulse-three-held',
    resetFlag: 'legendary.groudon.pulse-three-unheld',
  },
];

const GROUDON_CORD_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'groudon-cord-one',
    heldFlag: 'legendary.groudon.cord-one-held',
    resetFlag: 'legendary.groudon.cord-one-unheld',
  },
  {
    interactionId: 'groudon-cord-two',
    heldFlag: 'legendary.groudon.cord-two-held',
    resetFlag: 'legendary.groudon.cord-two-unheld',
  },
  {
    interactionId: 'groudon-cord-three',
    heldFlag: 'legendary.groudon.cord-three-held',
    resetFlag: 'legendary.groudon.cord-three-unheld',
  },
];

const RAYQUAZA_VANE_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'rayquaza-vane-rain',
    flag: 'legendary.rayquaza.vane-rain',
  },
  {
    interactionId: 'rayquaza-vane-sun',
    flag: 'legendary.rayquaza.vane-sun',
  },
  {
    interactionId: 'rayquaza-vane-clean',
    flag: 'legendary.rayquaza.vane-clean',
  },
];

const RAYQUAZA_PATTERN_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'rayquaza-pattern-first',
    heldFlag: 'legendary.rayquaza.pattern-first-held',
    resetFlag: 'legendary.rayquaza.pattern-first-unheld',
  },
  {
    interactionId: 'rayquaza-pattern-second',
    heldFlag: 'legendary.rayquaza.pattern-second-held',
    resetFlag: 'legendary.rayquaza.pattern-second-unheld',
  },
  {
    interactionId: 'rayquaza-pattern-third',
    heldFlag: 'legendary.rayquaza.pattern-third-held',
    resetFlag: 'legendary.rayquaza.pattern-third-unheld',
  },
];

const RAYQUAZA_CORD_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'rayquaza-cord-one',
    heldFlag: 'legendary.rayquaza.cord-one-held',
    resetFlag: 'legendary.rayquaza.cord-one-unheld',
  },
  {
    interactionId: 'rayquaza-cord-two',
    heldFlag: 'legendary.rayquaza.cord-two-held',
    resetFlag: 'legendary.rayquaza.cord-two-unheld',
  },
  {
    interactionId: 'rayquaza-cord-three',
    heldFlag: 'legendary.rayquaza.cord-three-held',
    resetFlag: 'legendary.rayquaza.cord-three-unheld',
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

const latiosSearchBelowTheFalls: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, LATIOS_SEARCH_STEPS);

const latiosSightSharingRite: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, LATIOS_SIGHT_SHARING_STEPS);

const kyogreThreeTideValves: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, KYOGRE_VALVE_STEPS);

const kyogrePressureGate: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, KYOGRE_VENT_STEPS);

const kyogreTideKnot: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, KYOGRE_CORD_STEPS);

const groudonThreeLandNails: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, GROUDON_LAND_NAIL_STEPS);

const groudonFaultWalk: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, GROUDON_PULSE_STEPS);

const groudonAshKnot: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, GROUDON_CORD_STEPS);

const rayquazaThreeWindVanes: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, RAYQUAZA_VANE_STEPS);

const rayquazaSkyWatch: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, RAYQUAZA_PATTERN_STEPS);

const rayquazaSkyKnot: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, RAYQUAZA_CORD_STEPS);

export const GEN3B_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [LATIOS_SEARCH_BELOW_THE_FALLS_HANDLER_ID]: latiosSearchBelowTheFalls,
    [LATIOS_SIGHT_SHARING_RITE_HANDLER_ID]: latiosSightSharingRite,
    [KYOGRE_THREE_TIDE_VALVES_HANDLER_ID]: kyogreThreeTideValves,
    [KYOGRE_PRESSURE_GATE_HANDLER_ID]: kyogrePressureGate,
    [KYOGRE_TIDE_KNOT_HANDLER_ID]: kyogreTideKnot,
    [GROUDON_THREE_LAND_NAILS_HANDLER_ID]: groudonThreeLandNails,
    [GROUDON_FAULT_WALK_HANDLER_ID]: groudonFaultWalk,
    [GROUDON_ASH_KNOT_HANDLER_ID]: groudonAshKnot,
    [RAYQUAZA_THREE_WIND_VANES_HANDLER_ID]: rayquazaThreeWindVanes,
    [RAYQUAZA_SKY_WATCH_HANDLER_ID]: rayquazaSkyWatch,
    [RAYQUAZA_SKY_KNOT_HANDLER_ID]: rayquazaSkyKnot,
  };
