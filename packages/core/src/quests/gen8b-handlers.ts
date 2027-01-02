import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned handlers for the Gen VIII-B Legendary/Mythical quests (#220):
 * `legendary.urshifu`, `mythical.zarude`, `legendary.regieleki`, and
 * `legendary.regidrago`.
 *
 * Urshifu's Armor's Purpose, Champion Form, and Cliff-Race; Zarude's Pack's
 * Trust and Green Pact; Regieleki's Three Pylons and Ringed Current; and
 * Regidrago's Three Crystal Seams and Unfinished Head are ordered trials. Each
 * step owns a two-member exclusive flag group: a `held` flag for the completed
 * step and its `reset` partner for an out-of-order attempt. `choose` is the
 * only shared effect that can clear a previously held member, so a wrong
 * attempt resets the attempted step without a failure counter or pending
 * instance; the earlier steps stay held. Regieleki's and Regidrago's Later
 * Stanza handlers are single-step reads that set their own Testament flags.
 *
 * Urshifu never delivers a Scroll here: his quest only uses the runtime-derived
 * unique slot, so an Urshifu obtained by evolving Kubfu fills the slot first,
 * hides the unique, and resolves the quest against the owned instance.
 */
export const URSHIFU_ARMORS_PURPOSE_HANDLER_ID =
  'legendary.urshifu.armors-purpose';
export const URSHIFU_CHAMPION_FORM_HANDLER_ID =
  'legendary.urshifu.champion-form';
export const URSHIFU_CLIFF_RACE_HANDLER_ID = 'legendary.urshifu.cliff-race';
export const ZARUDE_PACKS_TRUST_HANDLER_ID = 'mythical.zarude.packs-trust';
export const ZARUDE_GREEN_PACT_HANDLER_ID = 'mythical.zarude.green-pact';
export const REGIELEKI_THREE_PYLONS_HANDLER_ID =
  'legendary.regieleki.three-pylons';
export const REGIELEKI_RINGED_CURRENT_HANDLER_ID =
  'legendary.regieleki.ringed-current';
export const REGIELEKI_LATER_STANZA_HANDLER_ID =
  'legendary.regieleki.later-stanza';
export const REGIDRAGO_THREE_CRYSTAL_SEAMS_HANDLER_ID =
  'legendary.regidrago.three-crystal-seams';
export const REGIDRAGO_UNFINISHED_HEAD_HANDLER_ID =
  'legendary.regidrago.unfinished-head';
export const REGIDRAGO_LATER_STANZA_HANDLER_ID =
  'legendary.regidrago.later-stanza';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

const URSHIFU_WATCH_POST_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'urshifu-watch-post-one',
    heldFlag: 'legendary.urshifu.watch-post-one-held',
    resetFlag: 'legendary.urshifu.watch-post-one-unheld',
  },
  {
    interactionId: 'urshifu-watch-post-two',
    heldFlag: 'legendary.urshifu.watch-post-two-held',
    resetFlag: 'legendary.urshifu.watch-post-two-unheld',
  },
  {
    interactionId: 'urshifu-watch-post-three',
    heldFlag: 'legendary.urshifu.watch-post-three-held',
    resetFlag: 'legendary.urshifu.watch-post-three-unheld',
  },
];

const URSHIFU_FORM_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'urshifu-form-advance',
    heldFlag: 'legendary.urshifu.form-advance-held',
    resetFlag: 'legendary.urshifu.form-advance-unheld',
  },
  {
    interactionId: 'urshifu-form-guard',
    heldFlag: 'legendary.urshifu.form-guard-held',
    resetFlag: 'legendary.urshifu.form-guard-unheld',
  },
  {
    interactionId: 'urshifu-form-strike',
    heldFlag: 'legendary.urshifu.form-strike-held',
    resetFlag: 'legendary.urshifu.form-strike-unheld',
  },
];

const URSHIFU_CLIFF_GATE_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'urshifu-cliff-gate-one',
    heldFlag: 'legendary.urshifu.cliff-gate-one-held',
    resetFlag: 'legendary.urshifu.cliff-gate-one-unheld',
  },
  {
    interactionId: 'urshifu-cliff-gate-two',
    heldFlag: 'legendary.urshifu.cliff-gate-two-held',
    resetFlag: 'legendary.urshifu.cliff-gate-two-unheld',
  },
  {
    interactionId: 'urshifu-cliff-gate-three',
    heldFlag: 'legendary.urshifu.cliff-gate-three-held',
    resetFlag: 'legendary.urshifu.cliff-gate-three-unheld',
  },
];

const ZARUDE_STATION_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'zarude-vine-station-one',
    heldFlag: 'mythical.zarude.vine-station-one-held',
    resetFlag: 'mythical.zarude.vine-station-one-unheld',
  },
  {
    interactionId: 'zarude-vine-station-two',
    heldFlag: 'mythical.zarude.vine-station-two-held',
    resetFlag: 'mythical.zarude.vine-station-two-unheld',
  },
  {
    interactionId: 'zarude-vine-station-three',
    heldFlag: 'mythical.zarude.vine-station-three-held',
    resetFlag: 'mythical.zarude.vine-station-three-unheld',
  },
];

const ZARUDE_BOUNDARY_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'zarude-boundary-stone-one',
    heldFlag: 'mythical.zarude.boundary-stone-one-held',
    resetFlag: 'mythical.zarude.boundary-stone-one-unheld',
  },
  {
    interactionId: 'zarude-boundary-stone-two',
    heldFlag: 'mythical.zarude.boundary-stone-two-held',
    resetFlag: 'mythical.zarude.boundary-stone-two-unheld',
  },
  {
    interactionId: 'zarude-boundary-stone-three',
    heldFlag: 'mythical.zarude.boundary-stone-three-held',
    resetFlag: 'mythical.zarude.boundary-stone-three-unheld',
  },
];

const REGIELEKI_PYLON_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'regieleki-pylon-one',
    heldFlag: 'legendary.regieleki.pylon-one-held',
    resetFlag: 'legendary.regieleki.pylon-one-unheld',
  },
  {
    interactionId: 'regieleki-pylon-two',
    heldFlag: 'legendary.regieleki.pylon-two-held',
    resetFlag: 'legendary.regieleki.pylon-two-unheld',
  },
  {
    interactionId: 'regieleki-pylon-three',
    heldFlag: 'legendary.regieleki.pylon-three-held',
    resetFlag: 'legendary.regieleki.pylon-three-unheld',
  },
];

const REGIELEKI_RING_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'regieleki-ring-one',
    heldFlag: 'legendary.regieleki.ring-one-held',
    resetFlag: 'legendary.regieleki.ring-one-unheld',
  },
  {
    interactionId: 'regieleki-ring-two',
    heldFlag: 'legendary.regieleki.ring-two-held',
    resetFlag: 'legendary.regieleki.ring-two-unheld',
  },
  {
    interactionId: 'regieleki-ring-three',
    heldFlag: 'legendary.regieleki.ring-three-held',
    resetFlag: 'legendary.regieleki.ring-three-unheld',
  },
];

const REGIDRAGO_SEAM_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'regidrago-crystal-seam-one',
    heldFlag: 'legendary.regidrago.seam-one-held',
    resetFlag: 'legendary.regidrago.seam-one-unheld',
  },
  {
    interactionId: 'regidrago-crystal-seam-two',
    heldFlag: 'legendary.regidrago.seam-two-held',
    resetFlag: 'legendary.regidrago.seam-two-unheld',
  },
  {
    interactionId: 'regidrago-crystal-seam-three',
    heldFlag: 'legendary.regidrago.seam-three-held',
    resetFlag: 'legendary.regidrago.seam-three-unheld',
  },
];

const REGIDRAGO_CRYSTAL_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'regidrago-crystal-one',
    heldFlag: 'legendary.regidrago.crystal-one-held',
    resetFlag: 'legendary.regidrago.crystal-one-unheld',
  },
  {
    interactionId: 'regidrago-crystal-two',
    heldFlag: 'legendary.regidrago.crystal-two-held',
    resetFlag: 'legendary.regidrago.crystal-two-unheld',
  },
  {
    interactionId: 'regidrago-crystal-three',
    heldFlag: 'legendary.regidrago.crystal-three-held',
    resetFlag: 'legendary.regidrago.crystal-three-unheld',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step is
 * held. Anything else resets the attempted step, so the player must work the
 * trial in the authored order and cannot skip across it.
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

function setFlagForInteraction(
  invocation: QuestHandlerInvocation,
  byInteraction: Readonly<Record<string, string>>,
): readonly Effect[] {
  const interactionId = invocation.interactionId;
  if (interactionId === undefined) return [];
  const flagId = byInteraction[interactionId];
  return flagId === undefined ? [] : [{ setFlag: flagId }];
}

const urshifuArmorsPurpose: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, URSHIFU_WATCH_POST_STEPS);

const urshifuChampionForm: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, URSHIFU_FORM_STEPS);

const urshifuCliffRace: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, URSHIFU_CLIFF_GATE_STEPS);

const zarudePacksTrust: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ZARUDE_STATION_STEPS);

const zarudeGreenPact: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, ZARUDE_BOUNDARY_STEPS);

const regielekiThreePylons: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, REGIELEKI_PYLON_STEPS);

const regielekiRingedCurrent: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, REGIELEKI_RING_STEPS);

const regielekiLaterStanza: QuestHandlerImplementation = (invocation) =>
  setFlagForInteraction(invocation, {
    'regieleki-testament-read': 'legendary.regieleki.testament-read',
  });

const regidragoThreeCrystalSeams: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, REGIDRAGO_SEAM_STEPS);

const regidragoUnfinishedHead: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, REGIDRAGO_CRYSTAL_STEPS);

const regidragoLaterStanza: QuestHandlerImplementation = (invocation) =>
  setFlagForInteraction(invocation, {
    'regidrago-testament-read': 'legendary.regidrago.testament-read',
  });

export const GEN8B_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [URSHIFU_ARMORS_PURPOSE_HANDLER_ID]: urshifuArmorsPurpose,
    [URSHIFU_CHAMPION_FORM_HANDLER_ID]: urshifuChampionForm,
    [URSHIFU_CLIFF_RACE_HANDLER_ID]: urshifuCliffRace,
    [ZARUDE_PACKS_TRUST_HANDLER_ID]: zarudePacksTrust,
    [ZARUDE_GREEN_PACT_HANDLER_ID]: zarudeGreenPact,
    [REGIELEKI_THREE_PYLONS_HANDLER_ID]: regielekiThreePylons,
    [REGIELEKI_RINGED_CURRENT_HANDLER_ID]: regielekiRingedCurrent,
    [REGIELEKI_LATER_STANZA_HANDLER_ID]: regielekiLaterStanza,
    [REGIDRAGO_THREE_CRYSTAL_SEAMS_HANDLER_ID]:
      regidragoThreeCrystalSeams,
    [REGIDRAGO_UNFINISHED_HEAD_HANDLER_ID]: regidragoUnfinishedHead,
    [REGIDRAGO_LATER_STANZA_HANDLER_ID]: regidragoLaterStanza,
  };
