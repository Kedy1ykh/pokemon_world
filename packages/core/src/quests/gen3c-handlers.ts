import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for the Gen III-C Mythical quests (#204).
 *
 * Jirachi's Three True Wishes is an order-free set of three wish-tags. Its
 * Thousand-Year Song is an ordered trial: each wish owns a two-member
 * exclusive flag group, a `held` flag for the correct comet-light position
 * and an `unheld` partner for an out-of-order attempt. Deoxys's Aurora Gate
 * seats the Aurora Sliver, and The Four Faces passes four order-free faces,
 * each of which also tunes its signal tower.
 */
export const JIRACHI_THREE_TRUE_WISHES_HANDLER_ID =
  'mythical.jirachi.three-true-wishes';
export const JIRACHI_THOUSAND_YEAR_SONG_HANDLER_ID =
  'mythical.jirachi.thousand-year-song';
export const DEOXYS_AURORA_GATE_HANDLER_ID = 'mythical.deoxys.aurora-gate';
export const DEOXYS_FOUR_FACES_HANDLER_ID = 'mythical.deoxys.four-faces';

interface OrderedStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface FlagStep {
  readonly interactionId: string;
  readonly flags: readonly string[];
}

const JIRACHI_WISH_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'jirachi-wish-watch',
    flags: ['mythical.jirachi.wish-watch'],
  },
  {
    interactionId: 'jirachi-wish-lamps',
    flags: ['mythical.jirachi.wish-lamps'],
  },
  {
    interactionId: 'jirachi-wish-tray',
    flags: ['mythical.jirachi.wish-lab'],
  },
];

const JIRACHI_SONG_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'jirachi-song-watch',
    heldFlag: 'mythical.jirachi.song-watch-held',
    resetFlag: 'mythical.jirachi.song-watch-unheld',
  },
  {
    interactionId: 'jirachi-song-lamps',
    heldFlag: 'mythical.jirachi.song-lamps-held',
    resetFlag: 'mythical.jirachi.song-lamps-unheld',
  },
  {
    interactionId: 'jirachi-song-lab',
    heldFlag: 'mythical.jirachi.song-lab-held',
    resetFlag: 'mythical.jirachi.song-lab-unheld',
  },
];

const DEOXYS_GATE_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'deoxys-signal-array-seat',
    flags: ['mythical.deoxys.sliver-seated'],
  },
];

const DEOXYS_FACE_STEPS: readonly FlagStep[] = [
  {
    interactionId: 'deoxys-face-speed',
    flags: ['mythical.deoxys.face-speed', 'mythical.deoxys.tower-speed'],
  },
  {
    interactionId: 'deoxys-face-attack',
    flags: ['mythical.deoxys.face-attack', 'mythical.deoxys.tower-attack'],
  },
  {
    interactionId: 'deoxys-face-defense',
    flags: ['mythical.deoxys.face-defense', 'mythical.deoxys.tower-defense'],
  },
  {
    interactionId: 'deoxys-face-wit',
    flags: ['mythical.deoxys.face-wit', 'mythical.deoxys.tower-wit'],
  },
];

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

/**
 * A step is correct only when every earlier step is held and no later step is
 * held. Anything else resets the attempted step, so the player must sing the
 * three wishes in the comet-light order and cannot skip across the song.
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

function flagEffects(
  invocation: QuestHandlerInvocation,
  steps: readonly FlagStep[],
): readonly Effect[] {
  const step = steps.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  return step === undefined
    ? []
    : step.flags.map((flag) => ({ setFlag: flag }));
}

const jirachiThreeTrueWishes: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, JIRACHI_WISH_STEPS);

const jirachiThousandYearSong: QuestHandlerImplementation = (invocation) =>
  orderedTrialEffects(invocation, JIRACHI_SONG_STEPS);

const deoxysAuroraGate: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, DEOXYS_GATE_STEPS);

const deoxysFourFaces: QuestHandlerImplementation = (invocation) =>
  flagEffects(invocation, DEOXYS_FACE_STEPS);

export const GEN3C_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [JIRACHI_THREE_TRUE_WISHES_HANDLER_ID]: jirachiThreeTrueWishes,
    [JIRACHI_THOUSAND_YEAR_SONG_HANDLER_ID]: jirachiThousandYearSong,
    [DEOXYS_AURORA_GATE_HANDLER_ID]: deoxysAuroraGate,
    [DEOXYS_FOUR_FACES_HANDLER_ID]: deoxysFourFaces,
  };
