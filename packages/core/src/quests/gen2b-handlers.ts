import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for `legendary.lugia`, `legendary.ho-oh`, and
 * `mythical.celebi` (#201).
 *
 * Lugia's Partner's Bell requires the boatwright partner and the twin
 * tide-bells before a storm-shrine duet can calm its front; the three fronts
 * are independent weather events, so any order works. Ho-Oh's Rite of Seven
 * Colors rings the Clear Chime first and then steps the seven colored daises
 * in rainbow order; a wrong step resets the daises. Ho-Oh's Quill Returned
 * only resolves once the Prism Quill has been carried from the Hollowheart.
 * Celebi's Threefold Grove walks the same court in past, present, and future
 * order, anchored by the time-worn seed.
 *
 * As with Diancie's trials, each ordered step owns a two-member exclusive flag
 * group: a held flag means the step is set, and its reset partner is chosen
 * when a step is attempted out of order. Progress is derived from the held
 * flags.
 */
export const LUGIA_PARTNERS_BELL_HANDLER_ID = 'legendary.lugia.partners-bell';
export const HO_OH_RITE_HANDLER_ID =
  'legendary.ho-oh.rite-of-seven-colors';
export const HO_OH_QUILL_HANDLER_ID = 'legendary.ho-oh.quill-returned';
export const CELEBI_THREEFOLD_GROVE_HANDLER_ID =
  'mythical.celebi.threefold-grove';

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

const LUGIA_FRONTS: readonly TrialStep[] = [
  {
    interactionId: 'lugia-storm-shrine-1',
    heldFlag: 'legendary.lugia.front-island-1-held',
    resetFlag: 'legendary.lugia.front-island-1-unheld',
  },
  {
    interactionId: 'lugia-storm-shrine-2',
    heldFlag: 'legendary.lugia.front-island-2-held',
    resetFlag: 'legendary.lugia.front-island-2-unheld',
  },
  {
    interactionId: 'lugia-storm-shrine-3',
    heldFlag: 'legendary.lugia.front-storm-wreck-held',
    resetFlag: 'legendary.lugia.front-storm-wreck-unheld',
  },
];

const HO_OH_DAISES: readonly TrialStep[] = [
  {
    interactionId: 'ho-oh-dais-red',
    heldFlag: 'legendary.ho-oh.dais-red-held',
    resetFlag: 'legendary.ho-oh.dais-red-unheld',
  },
  {
    interactionId: 'ho-oh-dais-orange',
    heldFlag: 'legendary.ho-oh.dais-orange-held',
    resetFlag: 'legendary.ho-oh.dais-orange-unheld',
  },
  {
    interactionId: 'ho-oh-dais-yellow',
    heldFlag: 'legendary.ho-oh.dais-yellow-held',
    resetFlag: 'legendary.ho-oh.dais-yellow-unheld',
  },
  {
    interactionId: 'ho-oh-dais-green',
    heldFlag: 'legendary.ho-oh.dais-green-held',
    resetFlag: 'legendary.ho-oh.dais-green-unheld',
  },
  {
    interactionId: 'ho-oh-dais-blue',
    heldFlag: 'legendary.ho-oh.dais-blue-held',
    resetFlag: 'legendary.ho-oh.dais-blue-unheld',
  },
  {
    interactionId: 'ho-oh-dais-indigo',
    heldFlag: 'legendary.ho-oh.dais-indigo-held',
    resetFlag: 'legendary.ho-oh.dais-indigo-unheld',
  },
  {
    interactionId: 'ho-oh-dais-violet',
    heldFlag: 'legendary.ho-oh.dais-violet-held',
    resetFlag: 'legendary.ho-oh.dais-violet-unheld',
  },
];

const CELEBI_STEPS: readonly TrialStep[] = [
  {
    interactionId: 'celebi-seed-altar',
    heldFlag: 'mythical.celebi.seed-planted',
    resetFlag: 'mythical.celebi.seed-unplanted',
  },
  {
    interactionId: 'celebi-roots',
    heldFlag: 'mythical.celebi.roots-cleared',
    resetFlag: 'mythical.celebi.roots-uncleared',
  },
  {
    interactionId: 'celebi-time-niche',
    heldFlag: 'mythical.celebi.seed-returned',
    resetFlag: 'mythical.celebi.seed-unreturned',
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A duet needs both the boatwright's partnership and the twin tide-bells.
 * Without them the shrine's bells answer only the wind and the front resets.
 */
function lugiaPartnersBell(invocation: QuestHandlerInvocation): readonly Effect[] {
  const front = LUGIA_FRONTS.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (front === undefined) return [];
  const ready =
    hasFlag(invocation.snapshot, 'world.lugia.partner-joined') &&
    hasFlag(invocation.snapshot, 'world.lugia.twin-tide-bells');
  return [{ choose: ready ? front.heldFlag : front.resetFlag }];
}

/**
 * The Clear Chime is taken up at the chime-stand first. A dais stepped before
 * the chime, or out of rainbow order, resets every dais; the player then steps
 * the seven again from red.
 */
function hoOhRite(invocation: QuestHandlerInvocation): readonly Effect[] {
  if (invocation.interactionId === 'ho-oh-chime-stand') {
    return [{ setFlag: 'legendary.ho-oh.clear-chime-rung' }];
  }
  const stepIndex = HO_OH_DAISES.findIndex(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (stepIndex < 0) return [];
  const step = HO_OH_DAISES[stepIndex]!;
  const chimeRung = hasFlag(invocation.snapshot, 'legendary.ho-oh.clear-chime-rung');
  const earlierHeld = HO_OH_DAISES.slice(0, stepIndex).every((earlier) =>
    hasFlag(invocation.snapshot, earlier.heldFlag),
  );
  const laterHeld = HO_OH_DAISES.slice(stepIndex + 1).some((later) =>
    hasFlag(invocation.snapshot, later.heldFlag),
  );
  if (!chimeRung || !earlierHeld || laterHeld) {
    return HO_OH_DAISES.map((dais) => ({ choose: dais.resetFlag }));
  }
  return [{ choose: step.heldFlag }];
}

function hoOhQuillReturned(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const carriesQuill = hasFlag(invocation.snapshot, 'world.ho-oh.prism-quill');
  const alreadyReturned = hasFlag(
    invocation.snapshot,
    'legendary.ho-oh.quill-returned',
  );
  if (!carriesQuill || alreadyReturned) return [];
  return [{ setFlag: 'legendary.ho-oh.quill-returned' }];
}

/**
 * A step is correct only when the time-worn seed is carried, every earlier
 * state is held, and no later state is held. Anything else resets the
 * attempted state; the grove can then be walked again in order.
 */
function celebiThreefoldGrove(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const stepIndex = CELEBI_STEPS.findIndex(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (stepIndex < 0) return [];
  const step = CELEBI_STEPS[stepIndex]!;
  const carriesSeed = hasFlag(invocation.snapshot, 'world.celebi.time-worn-seed');
  const earlierHeld = CELEBI_STEPS.slice(0, stepIndex).every((earlier) =>
    hasFlag(invocation.snapshot, earlier.heldFlag),
  );
  const laterHeld = CELEBI_STEPS.slice(stepIndex + 1).some((later) =>
    hasFlag(invocation.snapshot, later.heldFlag),
  );
  return [
    {
      choose:
        carriesSeed && earlierHeld && !laterHeld
          ? step.heldFlag
          : step.resetFlag,
    },
  ];
}

export const GEN2B_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [LUGIA_PARTNERS_BELL_HANDLER_ID]: lugiaPartnersBell,
    [HO_OH_RITE_HANDLER_ID]: hoOhRite,
    [HO_OH_QUILL_HANDLER_ID]: hoOhQuillReturned,
    [CELEBI_THREEFOLD_GROVE_HANDLER_ID]: celebiThreefoldGrove,
  };
