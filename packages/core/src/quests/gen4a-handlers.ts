import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for the Gen IV-A Legendary/Mythical batch
 * (#205): Uxie, Mesprit, Azelf, and Dialga.
 *
 * Uxie's Forbidden Index reads the three memory-tags back in the page-margin
 * order and, while the eyes are closed, sets the three eye-niches in order;
 * a wrong reading or an opened eye resets the whole reading/placement.
 * Mesprit's Roaming Heart fills the three feeling-bowls, walks the lit path,
 * and sets the three feeling-locks; an out-of-order lock or a straying step
 * returns to the last marker rather than losing earlier progress. Azelf's
 * crossing steps the three lake stones in order and resets the whole crossing
 * when the voice's help is accepted. Dialga's Repeating Noon marks the three
 * changes, walks the three loops in mark order, and sets the three hands in
 * reverse order; each wrong order resets that trial group.
 *
 * As with the earlier batches, each ordered step owns a two-member exclusive
 * flag group: a held flag for the completed step and its reset partner for an
 * out-of-order attempt. Progress is derived from the held flags.
 */
export const UXIE_FORBIDDEN_INDEX_HANDLER_ID =
  'legendary.uxie.forbidden-index';
export const MESPRIT_ROAMING_HEART_HANDLER_ID =
  'legendary.mesprit.roaming-heart';
export const AZELF_THREE_REFUSALS_HANDLER_ID =
  'legendary.azelf.three-refusals';
export const DIALGA_REPEATING_NOON_HANDLER_ID =
  'legendary.dialga.repeating-noon';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface PageStep {
  readonly interactionId: string;
  readonly pageFlag: string;
  readonly memoryFlag: string;
}

interface FeelingAct {
  readonly interactionId: string;
  readonly feelingFlag: string;
  readonly bowlFlag: string;
}

const UXIE_PAGES: readonly PageStep[] = [
  {
    interactionId: 'uxie-page-1',
    pageFlag: 'legendary.uxie.page-1',
    memoryFlag: 'legendary.uxie.memory-1-restored',
  },
  {
    interactionId: 'uxie-page-2',
    pageFlag: 'legendary.uxie.page-2',
    memoryFlag: 'legendary.uxie.memory-2-restored',
  },
  {
    interactionId: 'uxie-page-3',
    pageFlag: 'legendary.uxie.page-3',
    memoryFlag: 'legendary.uxie.memory-3-restored',
  },
];

const UXIE_INDEX_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'uxie-lake-read-1',
    heldFlag: 'legendary.uxie.index-1-held',
    resetFlag: 'legendary.uxie.index-1-unheld',
  },
  {
    interactionId: 'uxie-lake-read-2',
    heldFlag: 'legendary.uxie.index-2-held',
    resetFlag: 'legendary.uxie.index-2-unheld',
  },
  {
    interactionId: 'uxie-lake-read-3',
    heldFlag: 'legendary.uxie.index-3-held',
    resetFlag: 'legendary.uxie.index-3-unheld',
  },
];

const UXIE_NICHE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'uxie-eye-niche-1',
    heldFlag: 'legendary.uxie.niche-1-held',
    resetFlag: 'legendary.uxie.niche-1-unheld',
  },
  {
    interactionId: 'uxie-eye-niche-2',
    heldFlag: 'legendary.uxie.niche-2-held',
    resetFlag: 'legendary.uxie.niche-2-unheld',
  },
  {
    interactionId: 'uxie-eye-niche-3',
    heldFlag: 'legendary.uxie.niche-3-held',
    resetFlag: 'legendary.uxie.niche-3-unheld',
  },
];

const MESPRIT_ACTS: readonly FeelingAct[] = [
  {
    interactionId: 'mesprit-joy-act',
    feelingFlag: 'legendary.mesprit.joy-feeling',
    bowlFlag: 'legendary.mesprit.joy-bowl',
  },
  {
    interactionId: 'mesprit-sorrow-act',
    feelingFlag: 'legendary.mesprit.sorrow-feeling',
    bowlFlag: 'legendary.mesprit.sorrow-bowl',
  },
  {
    interactionId: 'mesprit-pain-act',
    feelingFlag: 'legendary.mesprit.pain-feeling',
    bowlFlag: 'legendary.mesprit.pain-bowl',
  },
];

const MESPRIT_PATH_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'mesprit-path-1',
    heldFlag: 'legendary.mesprit.path-1-held',
    resetFlag: 'legendary.mesprit.path-1-unheld',
  },
  {
    interactionId: 'mesprit-path-2',
    heldFlag: 'legendary.mesprit.path-2-held',
    resetFlag: 'legendary.mesprit.path-2-unheld',
  },
  {
    interactionId: 'mesprit-path-3',
    heldFlag: 'legendary.mesprit.path-3-held',
    resetFlag: 'legendary.mesprit.path-3-unheld',
  },
];

const MESPRIT_LOCK_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'mesprit-lock-1',
    heldFlag: 'legendary.mesprit.lock-1-held',
    resetFlag: 'legendary.mesprit.lock-1-unheld',
  },
  {
    interactionId: 'mesprit-lock-2',
    heldFlag: 'legendary.mesprit.lock-2-held',
    resetFlag: 'legendary.mesprit.lock-2-unheld',
  },
  {
    interactionId: 'mesprit-lock-3',
    heldFlag: 'legendary.mesprit.lock-3-held',
    resetFlag: 'legendary.mesprit.lock-3-unheld',
  },
];

const AZELF_CROSSING_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'azelf-stepping-stone-1',
    heldFlag: 'legendary.azelf.crossing-1-held',
    resetFlag: 'legendary.azelf.crossing-1-unheld',
  },
  {
    interactionId: 'azelf-stepping-stone-2',
    heldFlag: 'legendary.azelf.crossing-2-held',
    resetFlag: 'legendary.azelf.crossing-2-unheld',
  },
  {
    interactionId: 'azelf-stepping-stone-3',
    heldFlag: 'legendary.azelf.crossing-3-held',
    resetFlag: 'legendary.azelf.crossing-3-unheld',
  },
];

const DIALGA_MARK_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'dialga-mark-water',
    heldFlag: 'legendary.dialga.mark-water-held',
    resetFlag: 'legendary.dialga.mark-water-unheld',
  },
  {
    interactionId: 'dialga-mark-bell',
    heldFlag: 'legendary.dialga.mark-bell-held',
    resetFlag: 'legendary.dialga.mark-bell-unheld',
  },
  {
    interactionId: 'dialga-mark-shadow',
    heldFlag: 'legendary.dialga.mark-shadow-held',
    resetFlag: 'legendary.dialga.mark-shadow-unheld',
  },
];

const DIALGA_LOOP_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'dialga-loop-water',
    heldFlag: 'legendary.dialga.loop-water-held',
    resetFlag: 'legendary.dialga.loop-water-unheld',
  },
  {
    interactionId: 'dialga-loop-bell',
    heldFlag: 'legendary.dialga.loop-bell-held',
    resetFlag: 'legendary.dialga.loop-bell-unheld',
  },
  {
    interactionId: 'dialga-loop-shadow',
    heldFlag: 'legendary.dialga.loop-shadow-held',
    resetFlag: 'legendary.dialga.loop-shadow-unheld',
  },
];

const DIALGA_HAND_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'dialga-hand-shadow',
    heldFlag: 'legendary.dialga.hand-shadow-held',
    resetFlag: 'legendary.dialga.hand-shadow-unheld',
  },
  {
    interactionId: 'dialga-hand-bell',
    heldFlag: 'legendary.dialga.hand-bell-held',
    resetFlag: 'legendary.dialga.hand-bell-unheld',
  },
  {
    interactionId: 'dialga-hand-water',
    heldFlag: 'legendary.dialga.hand-water-held',
    resetFlag: 'legendary.dialga.hand-water-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * Ordered trial steps. An already-held step is left alone so a re-read never
 * erases progress. A correct next step chooses its held flag. Anything else
 * resets either the whole group (`resetAll`) or the attempted step and every
 * later step, which keeps the completed prefix intact.
 */
function orderedStepEffects(
  steps: readonly TrialStep[],
  interactionId: string | undefined,
  flags: readonly string[],
  resetAll: boolean,
): readonly Effect[] {
  const index = steps.findIndex((step) => step.interactionId === interactionId);
  if (index < 0) return [];
  const step = steps[index]!;
  if (flags.includes(step.heldFlag)) return [];
  const earlierHeld = steps
    .slice(0, index)
    .every((earlier) => flags.includes(earlier.heldFlag));
  const laterHeld = steps
    .slice(index + 1)
    .some((later) => flags.includes(later.heldFlag));
  if (earlierHeld && !laterHeld) return [{ choose: step.heldFlag }];
  const resetSteps = resetAll ? steps : steps.slice(index);
  return resetSteps.map((candidate) => ({ choose: candidate.resetFlag }));
}

function uxieForbiddenIndex(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const page = UXIE_PAGES.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (page !== undefined) {
    if (!hasFlag(invocation.snapshot, 'world.uxie.blank-tag-taken')) return [];
    return [{ setFlag: page.pageFlag }, { setFlag: page.memoryFlag }];
  }
  const flags = invocation.snapshot.flags;
  if (invocation.interactionId === 'uxie-open-eyes') {
    if (!UXIE_NICHE_STEPS.some((step) => flags.includes(step.heldFlag))) {
      return [];
    }
    return UXIE_NICHE_STEPS.map((step) => ({ choose: step.resetFlag }));
  }
  if (
    UXIE_INDEX_STEPS.some(
      (step) => step.interactionId === invocation.interactionId,
    )
  ) {
    return orderedStepEffects(
      UXIE_INDEX_STEPS,
      invocation.interactionId,
      flags,
      true,
    );
  }
  if (
    UXIE_NICHE_STEPS.some(
      (step) => step.interactionId === invocation.interactionId,
    )
  ) {
    return orderedStepEffects(
      UXIE_NICHE_STEPS,
      invocation.interactionId,
      flags,
      true,
    );
  }
  return [];
}

function mespritRoamingHeart(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const act = MESPRIT_ACTS.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (act !== undefined) {
    return [{ setFlag: act.feelingFlag }, { setFlag: act.bowlFlag }];
  }
  const flags = invocation.snapshot.flags;
  if (
    MESPRIT_PATH_STEPS.some(
      (step) => step.interactionId === invocation.interactionId,
    )
  ) {
    const bowlsFilled = MESPRIT_ACTS.every((candidate) =>
      flags.includes(candidate.bowlFlag),
    );
    if (!bowlsFilled) return [];
    return orderedStepEffects(
      MESPRIT_PATH_STEPS,
      invocation.interactionId,
      flags,
      false,
    );
  }
  if (
    MESPRIT_LOCK_STEPS.some(
      (step) => step.interactionId === invocation.interactionId,
    )
  ) {
    return orderedStepEffects(
      MESPRIT_LOCK_STEPS,
      invocation.interactionId,
      flags,
      false,
    );
  }
  return [];
}

function azelfThreeRefusals(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  return orderedStepEffects(
    AZELF_CROSSING_STEPS,
    invocation.interactionId,
    invocation.snapshot.flags,
    true,
  );
}

function dialgaRepeatingNoon(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  for (const steps of [
    DIALGA_MARK_STEPS,
    DIALGA_LOOP_STEPS,
    DIALGA_HAND_STEPS,
  ]) {
    if (
      steps.some((step) => step.interactionId === invocation.interactionId)
    ) {
      return orderedStepEffects(
        steps,
        invocation.interactionId,
        invocation.snapshot.flags,
        true,
      );
    }
  }
  return [];
}

export const GEN4A_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [UXIE_FORBIDDEN_INDEX_HANDLER_ID]: uxieForbiddenIndex,
    [MESPRIT_ROAMING_HEART_HANDLER_ID]: mespritRoamingHeart,
    [AZELF_THREE_REFUSALS_HANDLER_ID]: azelfThreeRefusals,
    [DIALGA_REPEATING_NOON_HANDLER_ID]: dialgaRepeatingNoon,
  };
