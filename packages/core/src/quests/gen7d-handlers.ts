import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen VII-D Mythical quests (#218):
 * `mythical.marshadow`, `mythical.zeraora`, `mythical.meltan`, and
 * `mythical.melmetal`.
 *
 * Every trial is an ordered held/reset group pair, the pattern used by Diancie
 * and the earlier legendary batches. Marshadow's wrong stance resets the whole
 * ring, while Zeraora, Meltan, and Melmetal reset only the attempted rod,
 * screw, or heart, matching their designs. The handlers never mutate the save:
 * they return effects through the shared vocabulary, and the interaction
 * conditions gate each step to its own beat.
 */
export const MARSHADOW_SHADOW_TRACE_HANDLER_ID =
  'mythical.marshadow.shadow-trace';
export const ZERAORA_LIGHTNING_REDIRECTION_HANDLER_ID =
  'mythical.zeraora.lightning-redirection';
export const MELTAN_SLUICE_BOX_HANDLER_ID = 'mythical.meltan.sluice-box';
export const MELMETAL_LIVING_FORGE_HANDLER_ID =
  'mythical.melmetal.living-forge';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

function stepEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly TrialStep[],
  reset: 'step' | 'all',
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
  return reset === 'all'
    ? steps.map((candidate) => ({ choose: candidate.resetFlag }))
    : [{ choose: step.resetFlag }];
}

const MARSHADOW_STANCE_STEPS: readonly TrialStep[] = [1, 2, 3].map((n) => ({
  interactionId: `marshadow-stance-${n}`,
  heldFlag: `mythical.marshadow.stance-${n}-held`,
  resetFlag: `mythical.marshadow.stance-${n}-unheld`,
}));

const MARSHADOW_TRACE_STEPS: readonly TrialStep[] = [1, 2, 3].map((n) => ({
  interactionId: `marshadow-trace-${n}`,
  heldFlag: `mythical.marshadow.trace-${n}-held`,
  resetFlag: `mythical.marshadow.trace-${n}-unheld`,
}));

function marshadowShadowTrace(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  return stepEffects(invocation, MARSHADOW_STANCE_STEPS, 'all').concat(
    stepEffects(invocation, MARSHADOW_TRACE_STEPS, 'all'),
  );
}

const ZERAORA_ROD_KEY_STEPS: readonly TrialStep[] = [1, 2, 3].map((n) => ({
  interactionId: `zeraora-rod-key-${n}`,
  heldFlag: `mythical.zeraora.rod-key-${n}-held`,
  resetFlag: `mythical.zeraora.rod-key-${n}-unheld`,
}));

const ZERAORA_REDIRECTION_STEPS: readonly TrialStep[] = [1, 2, 3].map((n) => ({
  interactionId: `zeraora-raise-rod-${n}`,
  heldFlag: `mythical.zeraora.redirection-${n}-held`,
  resetFlag: `mythical.zeraora.redirection-${n}-unheld`,
}));

function zeraoraLightningRedirection(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  return stepEffects(invocation, ZERAORA_ROD_KEY_STEPS, 'step').concat(
    stepEffects(invocation, ZERAORA_REDIRECTION_STEPS, 'step'),
  );
}

const MELTAN_TIDE_SCREW_STEPS: readonly TrialStep[] = [1, 2, 3].map((n) => ({
  interactionId: `meltan-tide-screw-${n}`,
  heldFlag: `mythical.meltan.tide-screw-${n}-held`,
  resetFlag: `mythical.meltan.tide-screw-${n}-unheld`,
}));

const MELTAN_SEAL_STEPS: readonly TrialStep[] = [1, 2, 3].map((n) => ({
  interactionId: `meltan-seal-key-${n}`,
  heldFlag: `mythical.meltan.seal-${n}-held`,
  resetFlag: `mythical.meltan.seal-${n}-unheld`,
}));

function meltanSluiceBox(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  return stepEffects(invocation, MELTAN_TIDE_SCREW_STEPS, 'step').concat(
    stepEffects(invocation, MELTAN_SEAL_STEPS, 'step'),
  );
}

const MELMETAL_HEART_STEPS: readonly TrialStep[] = [1, 2, 3].map((n) => ({
  interactionId: `melmetal-seam-${n}`,
  heldFlag: `mythical.melmetal.heart-${n}-held`,
  resetFlag: `mythical.melmetal.heart-${n}-unheld`,
}));

const MELMETAL_FORGE_STEPS: readonly TrialStep[] = [1, 2, 3].map((n) => ({
  interactionId: `melmetal-forge-heart-${n}`,
  heldFlag: `mythical.melmetal.forge-${n}-held`,
  resetFlag: `mythical.melmetal.forge-${n}-unheld`,
}));

function melmetalLivingForge(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  return stepEffects(invocation, MELMETAL_HEART_STEPS, 'step').concat(
    stepEffects(invocation, MELMETAL_FORGE_STEPS, 'step'),
  );
}

export const GEN7D_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [MARSHADOW_SHADOW_TRACE_HANDLER_ID]: marshadowShadowTrace,
    [ZERAORA_LIGHTNING_REDIRECTION_HANDLER_ID]: zeraoraLightningRedirection,
    [MELTAN_SLUICE_BOX_HANDLER_ID]: meltanSluiceBox,
    [MELMETAL_LIVING_FORGE_HANDLER_ID]: melmetalLivingForge,
  };
