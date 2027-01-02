import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen VII-C Legendary/Mythical quests (#217):
 * `legendary.solgaleo`, `legendary.lunala`, `legendary.necrozma`, and
 * `mythical.magearna`.
 *
 * Each species owns one content-specific handler. The ordered trials reuse
 * the two-member exclusive-group pattern from Diancie and the other wave-3
 * batches: a `held` flag means the step is set, and its reset partner is
 * chosen when a step is attempted out of order. A species' single handler
 * owns every ordered trial in that species' quest, identified by the
 * interaction that fired.
 */
export const SOLGALEO_SUN_REED_DAWN_HANDLER_ID = 'legendary.solgaleo.sun-reed-dawn';
export const LUNALA_MOON_PHASE_VIGIL_HANDLER_ID =
  'legendary.lunala.moon-phase-vigil';
export const NECROZMA_PRISM_WOUND_HANDLER_ID = 'legendary.necrozma.prism-wound';
export const MAGEARNA_SOUL_HEART_WINDING_HANDLER_ID =
  'mythical.magearna.soul-heart-winding';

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

/** Try each ordered trial of a species; only one matches an interaction id. */
function trialEffect(
  invocation: QuestHandlerInvocation,
  trials: readonly (readonly TrialStep[])[],
): readonly Effect[] {
  for (const steps of trials) {
    const effects = orderedTrialEffects(invocation, steps);
    if (effects.length > 0) return effects;
  }
  return [];
}

const SOLGALEO_SEGMENT_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'solgaleo-sun-mirror-sunset',
    heldFlag: 'legendary.solgaleo.segment-sunset-held',
    resetFlag: 'legendary.solgaleo.segment-sunset-unheld',
  },
  {
    interactionId: 'solgaleo-sun-mirror-eclipse',
    heldFlag: 'legendary.solgaleo.segment-eclipse-held',
    resetFlag: 'legendary.solgaleo.segment-eclipse-unheld',
  },
  {
    interactionId: 'solgaleo-sun-mirror-sunrise',
    heldFlag: 'legendary.solgaleo.segment-sunrise-held',
    resetFlag: 'legendary.solgaleo.segment-sunrise-unheld',
  },
];

const SOLGALEO_STONE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'solgaleo-dawn-stone-sunset',
    heldFlag: 'legendary.solgaleo.stone-sunset-held',
    resetFlag: 'legendary.solgaleo.stone-sunset-unheld',
  },
  {
    interactionId: 'solgaleo-dawn-stone-eclipse',
    heldFlag: 'legendary.solgaleo.stone-eclipse-held',
    resetFlag: 'legendary.solgaleo.stone-eclipse-unheld',
  },
  {
    interactionId: 'solgaleo-dawn-stone-sunrise',
    heldFlag: 'legendary.solgaleo.stone-sunrise-held',
    resetFlag: 'legendary.solgaleo.stone-sunrise-unheld',
  },
];

const SOLGALEO_SIGNATURE_INTERACTION = 'solgaleo-sun-reed-dawn';

const LUNALA_LENS_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'lunala-moon-lens-new',
    heldFlag: 'legendary.lunala.lens-new-held',
    resetFlag: 'legendary.lunala.lens-new-unheld',
  },
  {
    interactionId: 'lunala-moon-lens-half',
    heldFlag: 'legendary.lunala.lens-half-held',
    resetFlag: 'legendary.lunala.lens-half-unheld',
  },
  {
    interactionId: 'lunala-moon-lens-full',
    heldFlag: 'legendary.lunala.lens-full-held',
    resetFlag: 'legendary.lunala.lens-full-unheld',
  },
];

const LUNALA_CLOCK_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'lunala-clock-new',
    heldFlag: 'legendary.lunala.clock-new-held',
    resetFlag: 'legendary.lunala.clock-new-unheld',
  },
  {
    interactionId: 'lunala-clock-half',
    heldFlag: 'legendary.lunala.clock-half-held',
    resetFlag: 'legendary.lunala.clock-half-unheld',
  },
  {
    interactionId: 'lunala-clock-full',
    heldFlag: 'legendary.lunala.clock-full-held',
    resetFlag: 'legendary.lunala.clock-full-unheld',
  },
];

const LUNALA_VIGIL_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'lunala-vigil-new',
    heldFlag: 'legendary.lunala.vigil-new-held',
    resetFlag: 'legendary.lunala.vigil-new-unheld',
  },
  {
    interactionId: 'lunala-vigil-half',
    heldFlag: 'legendary.lunala.vigil-half-held',
    resetFlag: 'legendary.lunala.vigil-half-unheld',
  },
  {
    interactionId: 'lunala-vigil-full',
    heldFlag: 'legendary.lunala.vigil-full-held',
    resetFlag: 'legendary.lunala.vigil-full-unheld',
  },
];

const NECROZMA_SHARD_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'necrozma-prism-shelf',
    heldFlag: 'legendary.necrozma.shard-crystal-held',
    resetFlag: 'legendary.necrozma.shard-crystal-unheld',
  },
  {
    interactionId: 'necrozma-sun-lamp',
    heldFlag: 'legendary.necrozma.shard-sun-held',
    resetFlag: 'legendary.necrozma.shard-sun-unheld',
  },
  {
    interactionId: 'necrozma-moon-lantern',
    heldFlag: 'legendary.necrozma.shard-moon-held',
    resetFlag: 'legendary.necrozma.shard-moon-unheld',
  },
];

const NECROZMA_GATE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'necrozma-gate-crystal',
    heldFlag: 'legendary.necrozma.gate-crystal-held',
    resetFlag: 'legendary.necrozma.gate-crystal-unheld',
  },
  {
    interactionId: 'necrozma-gate-sun',
    heldFlag: 'legendary.necrozma.gate-sun-held',
    resetFlag: 'legendary.necrozma.gate-sun-unheld',
  },
  {
    interactionId: 'necrozma-gate-moon',
    heldFlag: 'legendary.necrozma.gate-moon-held',
    resetFlag: 'legendary.necrozma.gate-moon-unheld',
  },
];

const NECROZMA_WOUND_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'necrozma-wound-crystal',
    heldFlag: 'legendary.necrozma.wound-crystal-held',
    resetFlag: 'legendary.necrozma.wound-crystal-unheld',
  },
  {
    interactionId: 'necrozma-wound-sun',
    heldFlag: 'legendary.necrozma.wound-sun-held',
    resetFlag: 'legendary.necrozma.wound-sun-unheld',
  },
  {
    interactionId: 'necrozma-wound-moon',
    heldFlag: 'legendary.necrozma.wound-moon-held',
    resetFlag: 'legendary.necrozma.wound-moon-unheld',
  },
];

const MAGEARNA_HEART_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'magearna-chamber-gear',
    heldFlag: 'mythical.magearna.heart-gear-held',
    resetFlag: 'mythical.magearna.heart-gear-unheld',
  },
  {
    interactionId: 'magearna-chamber-spring',
    heldFlag: 'mythical.magearna.heart-spring-held',
    resetFlag: 'mythical.magearna.heart-spring-unheld',
  },
  {
    interactionId: 'magearna-chamber-core',
    heldFlag: 'mythical.magearna.heart-core-held',
    resetFlag: 'mythical.magearna.heart-core-unheld',
  },
];

const MAGEARNA_WIND_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'magearna-wind-gear',
    heldFlag: 'mythical.magearna.wind-gear-held',
    resetFlag: 'mythical.magearna.wind-gear-unheld',
  },
  {
    interactionId: 'magearna-wind-spring',
    heldFlag: 'mythical.magearna.wind-spring-held',
    resetFlag: 'mythical.magearna.wind-spring-unheld',
  },
  {
    interactionId: 'magearna-wind-core',
    heldFlag: 'mythical.magearna.wind-core-held',
    resetFlag: 'mythical.magearna.wind-core-unheld',
  },
];

const solgaleoSunReedDawn: QuestHandlerImplementation = (invocation) => {
  if (invocation.interactionId === SOLGALEO_SIGNATURE_INTERACTION) {
    return [{ setFlag: 'legendary.solgaleo.sun-reed-restored' }];
  }
  return trialEffect(invocation, [SOLGALEO_SEGMENT_STEPS, SOLGALEO_STONE_STEPS]);
};

const lunalaMoonPhaseVigil: QuestHandlerImplementation = (invocation) =>
  trialEffect(invocation, [
    LUNALA_LENS_STEPS,
    LUNALA_CLOCK_STEPS,
    LUNALA_VIGIL_STEPS,
  ]);

const necrozmaPrismWound: QuestHandlerImplementation = (invocation) =>
  trialEffect(invocation, [
    NECROZMA_SHARD_STEPS,
    NECROZMA_GATE_STEPS,
    NECROZMA_WOUND_STEPS,
  ]);

const magearnaSoulHeartWinding: QuestHandlerImplementation = (invocation) =>
  trialEffect(invocation, [MAGEARNA_HEART_STEPS, MAGEARNA_WIND_STEPS]);

export const GEN7C_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [SOLGALEO_SUN_REED_DAWN_HANDLER_ID]: solgaleoSunReedDawn,
    [LUNALA_MOON_PHASE_VIGIL_HANDLER_ID]: lunalaMoonPhaseVigil,
    [NECROZMA_PRISM_WOUND_HANDLER_ID]: necrozmaPrismWound,
    [MAGEARNA_SOUL_HEART_WINDING_HANDLER_ID]: magearnaSoulHeartWinding,
  };
