import type { Effect } from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type {
  QuestHandlerImplementationRegistry,
  QuestHandlerInvocation,
} from './handlers';

/**
 * The code-owned trial handlers for `legendary.cresselia`, `mythical.phione`,
 * and `mythical.manaphy` (#207).
 *
 * Cresselia's Three Sleepers' Dreams opens one moon-bud per act of hope and
 * the Lunar Bower sets each hope-bloom's light only on an opened bud. Phione's
 * Sea's Legend reads the three tablets in the tide-priest's order (each step
 * owns a held/unheld exclusive pair) and lights a current-marker only once
 * that offering has been carried to its tide-altar. Manaphy's Three Reunions
 * reopens one crown-petal per mediated pair, the Sea Crown's heart opens the
 * inner crown only with all three petals and the carried egg, and the
 * Prince of the Sea hatch fills the unique slot through the shared effect
 * vocabulary without a capture battle.
 */
export const CRESSELIA_LUNAR_BOWER_HANDLER_ID =
  'legendary.cresselia.lunar-bower';
export const PHIONE_SEAS_LEGEND_HANDLER_ID = 'mythical.phione.seas-legend';
export const MANAPHY_SEA_CROWN_HANDLER_ID = 'mythical.manaphy.sea-crown';
export const MANAPHY_HATCH_HANDLER_ID = 'mythical.manaphy.prince-of-the-sea';

const CRESSELIA_QUEST_ID = 'legendary.cresselia';
const PHIONE_QUEST_ID = 'mythical.phione';
const MANAPHY_QUEST_ID = 'mythical.manaphy';

interface DreamAct {
  readonly interactionId: string;
  readonly dreamFlag: string;
  readonly budFlag: string;
}

interface BloomAct {
  readonly interactionId: string;
  readonly budFlag: string;
  readonly bloomFlag: string;
}

interface OrderedStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface OfferingStep {
  readonly interactionId: string;
  readonly carriedFlag: string;
  readonly offeringFlag: string;
}

interface ReunionStep {
  readonly interactionId: string;
  readonly reunionFlag: string;
  readonly petalFlag: string;
}

const CRESSELIA_DREAM_ACTS: readonly DreamAct[] = [
  {
    interactionId: 'cresselia-dream-toy',
    dreamFlag: 'legendary.cresselia.dream-toy',
    budFlag: 'legendary.cresselia.bud-toy-open',
  },
  {
    interactionId: 'cresselia-dream-notes',
    dreamFlag: 'legendary.cresselia.dream-notes',
    budFlag: 'legendary.cresselia.bud-notes-open',
  },
  {
    interactionId: 'cresselia-dream-net',
    dreamFlag: 'legendary.cresselia.dream-net',
    budFlag: 'legendary.cresselia.bud-net-open',
  },
];

const CRESSELIA_BLOOM_ACTS: readonly BloomAct[] = [
  {
    interactionId: 'cresselia-bloom-toy',
    budFlag: 'legendary.cresselia.bud-toy-open',
    bloomFlag: 'legendary.cresselia.bloom-toy',
  },
  {
    interactionId: 'cresselia-bloom-notes',
    budFlag: 'legendary.cresselia.bud-notes-open',
    bloomFlag: 'legendary.cresselia.bloom-notes',
  },
  {
    interactionId: 'cresselia-bloom-net',
    budFlag: 'legendary.cresselia.bud-net-open',
    bloomFlag: 'legendary.cresselia.bloom-net',
  },
];

const PHIONE_TABLET_STEPS: readonly OrderedStep[] = [
  {
    interactionId: 'phione-tablet-return',
    heldFlag: 'mythical.phione.tablet-return-held',
    resetFlag: 'mythical.phione.tablet-return-unheld',
  },
  {
    interactionId: 'phione-tablet-warmth',
    heldFlag: 'mythical.phione.tablet-warmth-held',
    resetFlag: 'mythical.phione.tablet-warmth-unheld',
  },
  {
    interactionId: 'phione-tablet-salt',
    heldFlag: 'mythical.phione.tablet-salt-held',
    resetFlag: 'mythical.phione.tablet-salt-unheld',
  },
];

const PHIONE_OFFERINGS: readonly OfferingStep[] = [
  {
    interactionId: 'phione-altar-shell',
    carriedFlag: 'world.phione.pink-shell',
    offeringFlag: 'mythical.phione.offering-shell',
  },
  {
    interactionId: 'phione-altar-stone',
    carriedFlag: 'world.phione.warm-stone',
    offeringFlag: 'mythical.phione.offering-stone',
  },
  {
    interactionId: 'phione-altar-grass',
    carriedFlag: 'world.phione.sea-grass',
    offeringFlag: 'mythical.phione.offering-grass',
  },
];

const MANAPHY_REUNIONS: readonly ReunionStep[] = [
  {
    interactionId: 'manaphy-petal-1',
    reunionFlag: 'mythical.manaphy.reunion-1',
    petalFlag: 'mythical.manaphy.petal-1-open',
  },
  {
    interactionId: 'manaphy-petal-2',
    reunionFlag: 'mythical.manaphy.reunion-2',
    petalFlag: 'mythical.manaphy.petal-2-open',
  },
  {
    interactionId: 'manaphy-petal-3',
    reunionFlag: 'mythical.manaphy.reunion-3',
    petalFlag: 'mythical.manaphy.petal-3-open',
  },
];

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

function cresseliaLunarBower(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const { snapshot } = invocation;
  const dream = CRESSELIA_DREAM_ACTS.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (dream !== undefined) {
    // The keeper's moon-thread is what carries the player into the dream.
    if (!hasFlag(snapshot, 'world.cresselia.moon-thread')) return [];
    if (!questActiveAt(snapshot, CRESSELIA_QUEST_ID, 'three-sleepers-dreams')) {
      return [];
    }
    return [{ setFlag: dream.dreamFlag }, { setFlag: dream.budFlag }];
  }
  const bloom = CRESSELIA_BLOOM_ACTS.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (bloom !== undefined) {
    if (!hasFlag(snapshot, bloom.budFlag)) return [];
    if (!questActiveAt(snapshot, CRESSELIA_QUEST_ID, 'lunar-bower')) return [];
    return [{ setFlag: bloom.bloomFlag }];
  }
  return [];
}

function phioneSeasLegend(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const { snapshot } = invocation;
  const tabletIndex = PHIONE_TABLET_STEPS.findIndex(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (tabletIndex >= 0) {
    if (!questActiveAt(snapshot, PHIONE_QUEST_ID, 'seas-legend')) return [];
    const step = PHIONE_TABLET_STEPS[tabletIndex]!;
    const earlierHeld = PHIONE_TABLET_STEPS.slice(0, tabletIndex).every(
      (earlier) => hasFlag(snapshot, earlier.heldFlag),
    );
    const laterHeld = PHIONE_TABLET_STEPS.slice(tabletIndex + 1).some(
      (later) => hasFlag(snapshot, later.heldFlag),
    );
    return [
      {
        choose:
          earlierHeld && !laterHeld ? step.heldFlag : step.resetFlag,
      },
    ];
  }
  const offering = PHIONE_OFFERINGS.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (offering !== undefined) {
    if (!questActiveAt(snapshot, PHIONE_QUEST_ID, 'seas-legend')) return [];
    // The offering must be carried from its island to the tide-altar first.
    if (!hasFlag(snapshot, offering.carriedFlag)) return [];
    return [{ setFlag: offering.offeringFlag }];
  }
  return [];
}

function manaphySeaCrown(
  invocation: QuestHandlerInvocation,
): readonly Effect[] {
  const { snapshot } = invocation;
  const reunion = MANAPHY_REUNIONS.find(
    (candidate) => candidate.interactionId === invocation.interactionId,
  );
  if (reunion !== undefined) {
    if (!questActiveAt(snapshot, MANAPHY_QUEST_ID, 'three-reunions')) return [];
    if (!hasFlag(snapshot, 'world.manaphy.egg-carried')) return [];
    return [
      { setFlag: reunion.reunionFlag },
      { setFlag: reunion.petalFlag },
    ];
  }
  if (invocation.interactionId === 'manaphy-crown-heart') {
    if (!questActiveAt(snapshot, MANAPHY_QUEST_ID, 'sea-crown')) return [];
    if (!hasFlag(snapshot, 'world.manaphy.egg-carried')) return [];
    const petalsOpen = MANAPHY_REUNIONS.every((candidate) =>
      hasFlag(snapshot, candidate.petalFlag),
    );
    if (!petalsOpen) return [];
    return [
      { setFlag: 'mythical.manaphy.inner-crown-open' },
      { setFlag: 'mythical.manaphy.central-altar' },
    ];
  }
  return [];
}

function manaphyHatch(invocation: QuestHandlerInvocation): readonly Effect[] {
  if (invocation.interactionId !== 'manaphy-central-altar') return [];
  const { snapshot } = invocation;
  if (!questActiveAt(snapshot, MANAPHY_QUEST_ID, 'prince-of-the-sea')) return [];
  if (hasFlag(snapshot, 'mythical.manaphy.hatched')) return [];
  if (!hasFlag(snapshot, 'world.manaphy.egg-carried')) return [];
  if (!hasFlag(snapshot, 'mythical.manaphy.central-altar')) return [];
  // The hatch is the authored non-capture acquisition: the unique slot fills
  // through the shared acquireUnique effect and the quest closes through its
  // own beat, with no battle and no catch roll.
  return [
    { acquireUnique: { speciesId: 'manaphy' } },
    { setFlag: 'mythical.manaphy.hatched' },
  ];
}

export const GEN4C_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [CRESSELIA_LUNAR_BOWER_HANDLER_ID]: cresseliaLunarBower,
    [PHIONE_SEAS_LEGEND_HANDLER_ID]: phioneSeasLegend,
    [MANAPHY_SEA_CROWN_HANDLER_ID]: manaphySeaCrown,
    [MANAPHY_HATCH_HANDLER_ID]: manaphyHatch,
  };
