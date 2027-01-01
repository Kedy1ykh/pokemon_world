import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for the Gen V-A Legendary/Mythical batch
 * (#209): Victini, Cobalion, Terrakion, and Virizion.
 *
 * Every choreographed trial is three ordered steps. Each step owns a
 * two-member exclusive flag group: a `held` flag for the completed step and
 * its `reset` partner for an out-of-order attempt. `choose` is the only shared
 * effect that can clear a previously held member, so a wrong attempt resets
 * that step alone without a failure counter or pending instance. Progress is
 * derived from the three held flags.
 *
 * Victini's Given Victory adds the "champion's lamp" action: keeping the last
 * aura resets all three gifts at once, which the same handler expresses as one
 * `choose` for each step's reset member.
 */
export const VICTINI_GIVEN_VICTORY_HANDLER_ID = 'mythical.victini.given-victory';
export const COBALION_STILL_COMMAND_HANDLER_ID = 'legendary.cobalion.still-command';
export const COBALION_VIGIL_READ_HANDLER_ID = 'legendary.cobalion.vigil-read';
export const TERRAKION_SHIELDED_SMALL_HANDLER_ID =
  'legendary.terrakion.shielded-small';
export const TERRAKION_ESCAPE_GATE_HANDLER_ID =
  'legendary.terrakion.escape-gate';
export const VIRIZION_QUICK_PATHS_HANDLER_ID = 'legendary.virizion.quick-paths';
export const VIRIZION_GALE_RUN_HANDLER_ID = 'legendary.virizion.gale-run';
export const VIRIZION_VIGIL_OF_GREEN_HANDLER_ID =
  'legendary.virizion.vigil-of-green';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

const VICTINI_RETURN_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'victini-niche-give-first',
    heldFlag: 'mythical.victini.return-first-held',
    resetFlag: 'mythical.victini.return-first-unheld',
  },
  {
    interactionId: 'victini-niche-give-second',
    heldFlag: 'mythical.victini.return-second-held',
    resetFlag: 'mythical.victini.return-second-unheld',
  },
  {
    interactionId: 'victini-niche-give-third',
    heldFlag: 'mythical.victini.return-third-held',
    resetFlag: 'mythical.victini.return-third-unheld',
  },
];

const COBALION_COMMAND_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'cobalion-command-stand',
    heldFlag: 'legendary.cobalion.command-stand-held',
    resetFlag: 'legendary.cobalion.command-stand-unheld',
  },
  {
    interactionId: 'cobalion-command-shelter',
    heldFlag: 'legendary.cobalion.command-shelter-held',
    resetFlag: 'legendary.cobalion.command-shelter-unheld',
  },
  {
    interactionId: 'cobalion-command-follow',
    heldFlag: 'legendary.cobalion.command-follow-held',
    resetFlag: 'legendary.cobalion.command-follow-unheld',
  },
];

const COBALION_VIGIL_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'cobalion-vigil-cup-first',
    heldFlag: 'legendary.cobalion.rubbing-first-held',
    resetFlag: 'legendary.cobalion.rubbing-first-unheld',
  },
  {
    interactionId: 'cobalion-vigil-cup-second',
    heldFlag: 'legendary.cobalion.rubbing-second-held',
    resetFlag: 'legendary.cobalion.rubbing-second-unheld',
  },
  {
    interactionId: 'cobalion-vigil-cup-third',
    heldFlag: 'legendary.cobalion.rubbing-third-held',
    resetFlag: 'legendary.cobalion.rubbing-third-unheld',
  },
];

const TERRAKION_SHIELD_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'terrakion-shield-first',
    heldFlag: 'legendary.terrakion.shield-first-held',
    resetFlag: 'legendary.terrakion.shield-first-unheld',
  },
  {
    interactionId: 'terrakion-shield-second',
    heldFlag: 'legendary.terrakion.shield-second-held',
    resetFlag: 'legendary.terrakion.shield-second-unheld',
  },
  {
    interactionId: 'terrakion-shield-third',
    heldFlag: 'legendary.terrakion.shield-third-held',
    resetFlag: 'legendary.terrakion.shield-third-unheld',
  },
];

const TERRAKION_GATE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'terrakion-gate-shield',
    heldFlag: 'legendary.terrakion.gate-shield-held',
    resetFlag: 'legendary.terrakion.gate-shield-unheld',
  },
  {
    interactionId: 'terrakion-gate-break',
    heldFlag: 'legendary.terrakion.gate-break-held',
    resetFlag: 'legendary.terrakion.gate-break-unheld',
  },
  {
    interactionId: 'terrakion-gate-carry',
    heldFlag: 'legendary.terrakion.gate-carry-held',
    resetFlag: 'legendary.terrakion.gate-carry-unheld',
  },
];

const VIRIZION_PATH_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'virizion-path-first',
    heldFlag: 'legendary.virizion.path-first-held',
    resetFlag: 'legendary.virizion.path-first-unheld',
  },
  {
    interactionId: 'virizion-path-second',
    heldFlag: 'legendary.virizion.path-second-held',
    resetFlag: 'legendary.virizion.path-second-unheld',
  },
  {
    interactionId: 'virizion-path-third',
    heldFlag: 'legendary.virizion.path-third-held',
    resetFlag: 'legendary.virizion.path-third-unheld',
  },
];

const VIRIZION_VENT_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'virizion-vent-first',
    heldFlag: 'legendary.virizion.vent-first-held',
    resetFlag: 'legendary.virizion.vent-first-unheld',
  },
  {
    interactionId: 'virizion-vent-second',
    heldFlag: 'legendary.virizion.vent-second-held',
    resetFlag: 'legendary.virizion.vent-second-unheld',
  },
  {
    interactionId: 'virizion-vent-third',
    heldFlag: 'legendary.virizion.vent-third-held',
    resetFlag: 'legendary.virizion.vent-third-unheld',
  },
];

const VIRIZION_GATE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'virizion-gate-horn',
    heldFlag: 'legendary.virizion.gate-horn-held',
    resetFlag: 'legendary.virizion.gate-horn-unheld',
  },
  {
    interactionId: 'virizion-gate-leaf',
    heldFlag: 'legendary.virizion.gate-leaf-held',
    resetFlag: 'legendary.virizion.gate-leaf-unheld',
  },
  {
    interactionId: 'virizion-gate-hoof',
    heldFlag: 'legendary.virizion.gate-hoof-held',
    resetFlag: 'legendary.virizion.gate-hoof-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step
 * is held. Anything else resets the attempted step, so the player must work
 * the trial in the authored order and cannot skip across it.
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

/**
 * Victini's Given Victory uses the ordered helper for the three gifts and
 * treats the champion's lamp as the "keep the last aura" reset: the rite
 * starts again at the first gift.
 */
const victiniGivenVictory: QuestHandlerImplementation = (invocation) => {
  if (invocation.interactionId === 'victini-champion-lamp') {
    return VICTINI_RETURN_STEPS.map((step) => ({ choose: step.resetFlag }));
  }
  return orderedTrialEffects(invocation, VICTINI_RETURN_STEPS);
};

const cobalionStillCommand: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, COBALION_COMMAND_STEPS);

const cobalionVigilRead: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, COBALION_VIGIL_STEPS);

const terrakionShieldedSmall: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, TERRAKION_SHIELD_STEPS);

const terrakionEscapeGate: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, TERRAKION_GATE_STEPS);

const virizionQuickPaths: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, VIRIZION_PATH_STEPS);

const virizionGaleRun: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, VIRIZION_VENT_STEPS);

const virizionVigilOfGreen: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, VIRIZION_GATE_STEPS);

export const GEN5A_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [VICTINI_GIVEN_VICTORY_HANDLER_ID]: victiniGivenVictory,
    [COBALION_STILL_COMMAND_HANDLER_ID]: cobalionStillCommand,
    [COBALION_VIGIL_READ_HANDLER_ID]: cobalionVigilRead,
    [TERRAKION_SHIELDED_SMALL_HANDLER_ID]: terrakionShieldedSmall,
    [TERRAKION_ESCAPE_GATE_HANDLER_ID]: terrakionEscapeGate,
    [VIRIZION_QUICK_PATHS_HANDLER_ID]: virizionQuickPaths,
    [VIRIZION_GALE_RUN_HANDLER_ID]: virizionGaleRun,
    [VIRIZION_VIGIL_OF_GREEN_HANDLER_ID]: virizionVigilOfGreen,
  };
