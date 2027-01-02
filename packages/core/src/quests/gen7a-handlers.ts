import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen VII-A Legendary/Mythical quests (#215):
 * `legendary.type-null`, `legendary.silvally`, `legendary.tapu-koko`, and
 * `legendary.tapu-lele`.
 *
 * Each species owns one content-specific trial handler. The ordered trials
 * reuse the two-member exclusive-group pattern from Diancie and the other
 * wave-3 batches: a `held` flag means the step is set, and its reset partner
 * is chosen when a step is attempted out of order. A species' single handler
 * owns every ordered trial in that species' quest, identified by the
 * interaction that fired.
 */
export const TYPE_NULL_SUPPRESSION_ARRAY_HANDLER_ID =
  'legendary.type-null.suppression-array';
export const SILVALLY_MEMORY_CRADLE_HANDLER_ID =
  'legendary.silvally.memory-cradle';
export const TAPU_KOKO_STORM_DUEL_HANDLER_ID = 'legendary.tapu-koko.storm-duel';
export const TAPU_LELE_LIFE_MENDING_HANDLER_ID =
  'legendary.tapu-lele.life-mending';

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

const TYPE_NULL_SIGNAL_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'type-null-signal-post-first',
    heldFlag: 'legendary.type-null.signal-first-held',
    resetFlag: 'legendary.type-null.signal-first-unheld',
  },
  {
    interactionId: 'type-null-signal-post-second',
    heldFlag: 'legendary.type-null.signal-second-held',
    resetFlag: 'legendary.type-null.signal-second-unheld',
  },
  {
    interactionId: 'type-null-signal-post-third',
    heldFlag: 'legendary.type-null.signal-third-held',
    resetFlag: 'legendary.type-null.signal-third-unheld',
  },
];

const TYPE_NULL_ARRAY_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'type-null-array-first',
    heldFlag: 'legendary.type-null.key-first-held',
    resetFlag: 'legendary.type-null.key-first-unheld',
  },
  {
    interactionId: 'type-null-array-second',
    heldFlag: 'legendary.type-null.key-second-held',
    resetFlag: 'legendary.type-null.key-second-unheld',
  },
  {
    interactionId: 'type-null-array-third',
    heldFlag: 'legendary.type-null.key-third-held',
    resetFlag: 'legendary.type-null.key-third-unheld',
  },
];

const SILVALLY_SIGN_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'silvally-cradle-first',
    heldFlag: 'legendary.silvally.sign-first-held',
    resetFlag: 'legendary.silvally.sign-first-unheld',
  },
  {
    interactionId: 'silvally-cradle-second',
    heldFlag: 'legendary.silvally.sign-second-held',
    resetFlag: 'legendary.silvally.sign-second-unheld',
  },
  {
    interactionId: 'silvally-cradle-third',
    heldFlag: 'legendary.silvally.sign-third-held',
    resetFlag: 'legendary.silvally.sign-third-unheld',
  },
];

const SILVALLY_CREST_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'silvally-memory-cradle-first',
    heldFlag: 'legendary.silvally.crest-first-held',
    resetFlag: 'legendary.silvally.crest-first-unheld',
  },
  {
    interactionId: 'silvally-memory-cradle-second',
    heldFlag: 'legendary.silvally.crest-second-held',
    resetFlag: 'legendary.silvally.crest-second-unheld',
  },
  {
    interactionId: 'silvally-memory-cradle-third',
    heldFlag: 'legendary.silvally.crest-third-held',
    resetFlag: 'legendary.silvally.crest-third-unheld',
  },
];

const TAPU_KOKO_TIDE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'tapu-koko-hold-first',
    heldFlag: 'legendary.tapu-koko.tide-mark-first-held',
    resetFlag: 'legendary.tapu-koko.tide-mark-first-unheld',
  },
  {
    interactionId: 'tapu-koko-hold-second',
    heldFlag: 'legendary.tapu-koko.tide-mark-second-held',
    resetFlag: 'legendary.tapu-koko.tide-mark-second-unheld',
  },
  {
    interactionId: 'tapu-koko-hold-third',
    heldFlag: 'legendary.tapu-koko.tide-mark-third-held',
    resetFlag: 'legendary.tapu-koko.tide-mark-third-unheld',
  },
];

const TAPU_KOKO_ROD_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'tapu-koko-seat-first',
    heldFlag: 'legendary.tapu-koko.rod-first-held',
    resetFlag: 'legendary.tapu-koko.rod-first-unheld',
  },
  {
    interactionId: 'tapu-koko-seat-second',
    heldFlag: 'legendary.tapu-koko.rod-second-held',
    resetFlag: 'legendary.tapu-koko.rod-second-unheld',
  },
  {
    interactionId: 'tapu-koko-seat-third',
    heldFlag: 'legendary.tapu-koko.rod-third-held',
    resetFlag: 'legendary.tapu-koko.rod-third-unheld',
  },
];

const TAPU_KOKO_PARRY_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'tapu-koko-parry-first',
    heldFlag: 'legendary.tapu-koko.parry-first-held',
    resetFlag: 'legendary.tapu-koko.parry-first-unheld',
  },
  {
    interactionId: 'tapu-koko-parry-second',
    heldFlag: 'legendary.tapu-koko.parry-second-held',
    resetFlag: 'legendary.tapu-koko.parry-second-unheld',
  },
  {
    interactionId: 'tapu-koko-parry-third',
    heldFlag: 'legendary.tapu-koko.parry-third-held',
    resetFlag: 'legendary.tapu-koko.parry-third-unheld',
  },
];

const TAPU_LELE_CUTTING_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'tapu-lele-pool-first',
    heldFlag: 'legendary.tapu-lele.cutting-first-held',
    resetFlag: 'legendary.tapu-lele.cutting-first-unheld',
  },
  {
    interactionId: 'tapu-lele-pool-second',
    heldFlag: 'legendary.tapu-lele.cutting-second-held',
    resetFlag: 'legendary.tapu-lele.cutting-second-unheld',
  },
  {
    interactionId: 'tapu-lele-pool-third',
    heldFlag: 'legendary.tapu-lele.cutting-third-held',
    resetFlag: 'legendary.tapu-lele.cutting-third-unheld',
  },
];

const TAPU_LELE_GRAFT_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'tapu-lele-graft-first',
    heldFlag: 'legendary.tapu-lele.graft-first-held',
    resetFlag: 'legendary.tapu-lele.graft-first-unheld',
  },
  {
    interactionId: 'tapu-lele-graft-second',
    heldFlag: 'legendary.tapu-lele.graft-second-held',
    resetFlag: 'legendary.tapu-lele.graft-second-unheld',
  },
  {
    interactionId: 'tapu-lele-graft-third',
    heldFlag: 'legendary.tapu-lele.graft-third-held',
    resetFlag: 'legendary.tapu-lele.graft-third-unheld',
  },
];

const TAPU_LELE_OUTLET_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'tapu-lele-outlet-first',
    heldFlag: 'legendary.tapu-lele.outlet-first-held',
    resetFlag: 'legendary.tapu-lele.outlet-first-unheld',
  },
  {
    interactionId: 'tapu-lele-outlet-second',
    heldFlag: 'legendary.tapu-lele.outlet-second-held',
    resetFlag: 'legendary.tapu-lele.outlet-second-unheld',
  },
  {
    interactionId: 'tapu-lele-outlet-third',
    heldFlag: 'legendary.tapu-lele.outlet-third-held',
    resetFlag: 'legendary.tapu-lele.outlet-third-unheld',
  },
];

const typeNullSuppressionArray: QuestHandlerImplementation = (invocation) =>
  trialEffect(invocation, [TYPE_NULL_SIGNAL_STEPS, TYPE_NULL_ARRAY_STEPS]);

const silvallyMemoryCradle: QuestHandlerImplementation = (invocation) =>
  trialEffect(invocation, [SILVALLY_SIGN_STEPS, SILVALLY_CREST_STEPS]);

const tapuKokoStormDuel: QuestHandlerImplementation = (invocation) =>
  trialEffect(invocation, [
    TAPU_KOKO_TIDE_STEPS,
    TAPU_KOKO_ROD_STEPS,
    TAPU_KOKO_PARRY_STEPS,
  ]);

const tapuLeleLifeMending: QuestHandlerImplementation = (invocation) =>
  trialEffect(invocation, [
    TAPU_LELE_CUTTING_STEPS,
    TAPU_LELE_GRAFT_STEPS,
    TAPU_LELE_OUTLET_STEPS,
  ]);

export const GEN7A_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [TYPE_NULL_SUPPRESSION_ARRAY_HANDLER_ID]: typeNullSuppressionArray,
    [SILVALLY_MEMORY_CRADLE_HANDLER_ID]: silvallyMemoryCradle,
    [TAPU_KOKO_STORM_DUEL_HANDLER_ID]: tapuKokoStormDuel,
    [TAPU_LELE_LIFE_MENDING_HANDLER_ID]: tapuLeleLifeMending,
  };
