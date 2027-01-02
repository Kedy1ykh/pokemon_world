import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for `mythical.darkrai`, `mythical.shaymin`,
 * and `mythical.arceus` (#208).
 *
 * Darkrai's Newmoon Vigil keeps the three watch-fires lit through the night
 * in order (each step owns a held/unheld exclusive pair), then the Dreamer's
 * Fear acknowledges the dream without battle. Shaymin's Three Thanks opens
 * one petal per Glimmerwood act of gratitude while the live bud is carried,
 * and the Gratitude Bloom opens the bud only when all three petals are open.
 * Arceus's Six Stanzas reads the creation and spirit niches, the Seventeen
 * Judgments are the authored type-relief prompts, and the Unwritten Type
 * raises the blank dais only after all seventeen reliefs shine.
 */
export const DARKRAI_NEWMOON_VIGIL_HANDLER_ID =
  'mythical.darkrai.newmoon-vigil';
export const DARKRAI_DREAMERS_FEAR_HANDLER_ID =
  'mythical.darkrai.dreamers-fear';
export const SHAYMIN_THREE_THANKS_HANDLER_ID =
  'mythical.shaymin.three-thanks';
export const SHAYMIN_GRATITUDE_BLOOM_HANDLER_ID =
  'mythical.shaymin.gratitude-bloom';
export const ARCEUS_SIX_STANZAS_HANDLER_ID = 'mythical.arceus.six-stanzas';
export const ARCEUS_UNWRITTEN_TYPE_HANDLER_ID =
  'mythical.arceus.unwritten-type';

const DARKRAI_QUEST_ID = 'mythical.darkrai';
const SHAYMIN_QUEST_ID = 'mythical.shaymin';
const ARCEUS_QUEST_ID = 'mythical.arceus';

interface OrderedStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface ThanksStep {
  readonly interactionId: string;
  readonly thanksFlag: string;
  readonly petalFlag: string;
}

interface StanzaStep {
  readonly interactionId: string;
  readonly flag: string;
}

const DARKRAI_WATCH_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'darkrai-watch-fire-1',
    heldFlag: 'mythical.darkrai.watch-one-held',
    resetFlag: 'mythical.darkrai.watch-one-unheld',
  },
  {
    interactionId: 'darkrai-watch-fire-2',
    heldFlag: 'mythical.darkrai.watch-two-held',
    resetFlag: 'mythical.darkrai.watch-two-unheld',
  },
  {
    interactionId: 'darkrai-watch-fire-3',
    heldFlag: 'mythical.darkrai.watch-three-held',
    resetFlag: 'mythical.darkrai.watch-three-unheld',
  },
];

const DARKRAI_FEAR_INTERACTION = 'darkrai-dreamers-fear';

const SHAYMIN_THANKS_STEPS: readonly ThanksStep[] = [
  {
    interactionId: 'shaymin-seed-pack',
    thanksFlag: 'mythical.shaymin.thanks-seed',
    petalFlag: 'mythical.shaymin.petal-one',
  },
  {
    interactionId: 'shaymin-garden-fence',
    thanksFlag: 'mythical.shaymin.thanks-fence',
    petalFlag: 'mythical.shaymin.petal-two',
  },
  {
    interactionId: 'shaymin-choked-spring',
    thanksFlag: 'mythical.shaymin.thanks-spring',
    petalFlag: 'mythical.shaymin.petal-three',
  },
];

const SHAYMIN_BLOOM_INTERACTION = 'shaymin-gratitude-bloom';

const ARCEUS_STANZA_STEPS: readonly StanzaStep[] = [
  {
    interactionId: 'arceus-niche-time',
    flag: 'mythical.arceus.stanza-time',
  },
  {
    interactionId: 'arceus-niche-space',
    flag: 'mythical.arceus.stanza-space',
  },
  {
    interactionId: 'arceus-niche-antimatter',
    flag: 'mythical.arceus.stanza-antimatter',
  },
  {
    interactionId: 'arceus-niche-knowledge',
    flag: 'mythical.arceus.stanza-knowledge',
  },
  {
    interactionId: 'arceus-niche-emotion',
    flag: 'mythical.arceus.stanza-emotion',
  },
  {
    interactionId: 'arceus-niche-will',
    flag: 'mythical.arceus.stanza-will',
  },
];

const ARCEUS_JUDGMENT_TYPES = [
  'fire',
  'water',
  'electric',
  'grass',
  'ice',
  'fighting',
  'poison',
  'ground',
  'flying',
  'psychic',
  'bug',
  'rock',
  'ghost',
  'dragon',
  'dark',
  'steel',
  'fairy',
] as const;

const ARCEUS_DAIS_INTERACTION = 'arceus-unwritten-dais';

function hasFlag(snapshot: SaveSnapshot, flagId: string): boolean {
  return snapshot.flags.includes(flagId);
}

function questActiveAt(
  snapshot: SaveSnapshot,
  questId: string,
  beatId: string,
): boolean {
  const entry = snapshot.quests[questId];
  return entry?.status === 'active' && entry.beatId === beatId;
}

function orderedHeld(
  snapshot: SaveSnapshot,
  steps: readonly OrderedStep[],
  stepIndex: number,
): boolean {
  const earlierHeld = steps
    .slice(0, stepIndex)
    .every((earlier) => hasFlag(snapshot, earlier.heldFlag));
  const laterHeld = steps
    .slice(stepIndex + 1)
    .some((later) => hasFlag(snapshot, later.heldFlag));
  return earlierHeld && !laterHeld;
}

function darkraiNewmoonVigil(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const stepIndex = DARKRAI_WATCH_STEPS.findIndex(
    (step) => step.interactionId === invocation.interactionId,
  );
  if (stepIndex < 0) return [];
  const { snapshot } = invocation;
  if (!questActiveAt(snapshot, DARKRAI_QUEST_ID, 'newmoon-vigil')) return [];
  // The keeper's newmoon card is what carries the night watch.
  if (!hasFlag(snapshot, 'world.darkrai.newmoon-card-given')) return [];
  const step = DARKRAI_WATCH_STEPS[stepIndex]!;
  return [
    {
      choose: orderedHeld(snapshot, DARKRAI_WATCH_STEPS, stepIndex)
        ? step.heldFlag
        : step.resetFlag,
    },
  ];
}

function darkraiDreamersFear(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  if (invocation.interactionId !== DARKRAI_FEAR_INTERACTION) return [];
  const { snapshot } = invocation;
  if (!questActiveAt(snapshot, DARKRAI_QUEST_ID, 'dreamers-fear')) return [];
  if (!hasFlag(snapshot, 'mythical.darkrai.dream-door-open')) return [];
  if (
    !DARKRAI_WATCH_STEPS.every((step) => hasFlag(snapshot, step.heldFlag))
  ) {
    return [];
  }
  return [
    { setFlag: 'mythical.darkrai.fear-faced' },
    { setFlag: 'mythical.darkrai.nightmare-lifted' },
  ];
}

function shayminThreeThanks(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const step = SHAYMIN_THANKS_STEPS.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (step === undefined) return [];
  const { snapshot } = invocation;
  if (!questActiveAt(snapshot, SHAYMIN_QUEST_ID, 'three-thanks')) return [];
  if (!hasFlag(snapshot, 'world.shaymin.live-bud-taken')) return [];
  return [
    { setFlag: step.thanksFlag },
    { setFlag: step.petalFlag },
  ];
}

function shayminGratitudeBloom(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  if (invocation.interactionId !== SHAYMIN_BLOOM_INTERACTION) return [];
  const { snapshot } = invocation;
  if (!questActiveAt(snapshot, SHAYMIN_QUEST_ID, 'gratitude-bloom')) return [];
  if (!hasFlag(snapshot, 'world.shaymin.live-bud-taken')) return [];
  if (
    !SHAYMIN_THANKS_STEPS.every((step) =>
      hasFlag(snapshot, step.petalFlag),
    )
  ) {
    return [];
  }
  return [{ setFlag: 'mythical.shaymin.bloom' }];
}

function arceusSixStanzas(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const step = ARCEUS_STANZA_STEPS.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (step === undefined) return [];
  const { snapshot } = invocation;
  if (!questActiveAt(snapshot, ARCEUS_QUEST_ID, 'six-stanzas')) return [];
  return [{ setFlag: step.flag }];
}

function arceusUnwrittenType(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  if (invocation.interactionId !== ARCEUS_DAIS_INTERACTION) return [];
  const { snapshot } = invocation;
  if (!questActiveAt(snapshot, ARCEUS_QUEST_ID, 'unwritten-type')) return [];
  if (!hasFlag(snapshot, 'mythical.arceus.inner-gate-open')) return [];
  if (
    !ARCEUS_STANZA_STEPS.every((step) => hasFlag(snapshot, step.flag))
  ) {
    return [];
  }
  if (
    !ARCEUS_JUDGMENT_TYPES.every((type) =>
      hasFlag(snapshot, `mythical.arceus.judgment-${type}-lit`),
    )
  ) {
    return [];
  }
  return [{ setFlag: 'mythical.arceus.unwritten-type' }];
}

export const GEN4D_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [DARKRAI_NEWMOON_VIGIL_HANDLER_ID]: darkraiNewmoonVigil,
    [DARKRAI_DREAMERS_FEAR_HANDLER_ID]: darkraiDreamersFear,
    [SHAYMIN_THREE_THANKS_HANDLER_ID]: shayminThreeThanks,
    [SHAYMIN_GRATITUDE_BLOOM_HANDLER_ID]: shayminGratitudeBloom,
    [ARCEUS_SIX_STANZAS_HANDLER_ID]: arceusSixStanzas,
    [ARCEUS_UNWRITTEN_TYPE_HANDLER_ID]: arceusUnwrittenType,
  };
