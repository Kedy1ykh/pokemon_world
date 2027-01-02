import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  advanceQuests,
  conditionFactsFromSave,
  questSchema,
  replaceSaveBody,
  runQuestHandler,
  type Quest,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  repoRoot,
  runCli,
} from './support/content-fixtures';
import { gameSnapshot } from './support/game-content';

afterEach(cleanupTempDirs);

const CRESSELIA_QUEST_ID = 'legendary.cresselia';
const PHIONE_QUEST_ID = 'mythical.phione';
const MANAPHY_QUEST_ID = 'mythical.manaphy';
const CRESSELIA_HANDLER_ID = 'legendary.cresselia.lunar-bower';
const PHIONE_HANDLER_ID = 'mythical.phione.seas-legend';
const MANAPHY_SEA_CROWN_HANDLER_ID = 'mythical.manaphy.sea-crown';
const MANAPHY_HATCH_HANDLER_ID = 'mythical.manaphy.prince-of-the-sea';

function loadQuest(fileName: string): Extract<Quest, { kind: 'legendary-mythical' }> {
  const parsed = questSchema.parse(
    JSON.parse(
      readFileSync(
        path.join(repoRoot, `content/quests/quests/${fileName}`),
        'utf8',
      ),
    ),
  );
  if (parsed.kind !== 'legendary-mythical') {
    throw new Error(`${fileName} must be a Legendary/Mythical quest.`);
  }
  return parsed;
}

const cresseliaQuest = loadQuest('legendary.cresselia.json');
const phioneQuest = loadQuest('mythical.phione.json');
const manaphyQuest = loadQuest('mythical.manaphy.json');

const CRESSELIA_DREAM_ACTS: readonly (readonly [string, string, string])[] = [
  ['cresselia-dream-toy', 'legendary.cresselia.dream-toy', 'legendary.cresselia.bud-toy-open'],
  ['cresselia-dream-notes', 'legendary.cresselia.dream-notes', 'legendary.cresselia.bud-notes-open'],
  ['cresselia-dream-net', 'legendary.cresselia.dream-net', 'legendary.cresselia.bud-net-open'],
];
const CRESSELIA_BLOOM_ACTS: readonly (readonly [string, string, string])[] = [
  ['cresselia-bloom-toy', 'legendary.cresselia.bud-toy-open', 'legendary.cresselia.bloom-toy'],
  ['cresselia-bloom-notes', 'legendary.cresselia.bud-notes-open', 'legendary.cresselia.bloom-notes'],
  ['cresselia-bloom-net', 'legendary.cresselia.bud-net-open', 'legendary.cresselia.bloom-net'],
];
const CRESSELIA_HANDLER_FLAGS = [
  ...CRESSELIA_DREAM_ACTS.flatMap(([, dream, bud]) => [dream, bud]),
  ...CRESSELIA_BLOOM_ACTS.map(([, , bloom]) => bloom),
];

const PHIONE_TABLET_STEPS: readonly (readonly [string, string, string])[] = [
  ['phione-tablet-return', 'mythical.phione.tablet-return-held', 'mythical.phione.tablet-return-unheld'],
  ['phione-tablet-warmth', 'mythical.phione.tablet-warmth-held', 'mythical.phione.tablet-warmth-unheld'],
  ['phione-tablet-salt', 'mythical.phione.tablet-salt-held', 'mythical.phione.tablet-salt-unheld'],
];
const PHIONE_ALTAR_STEPS: readonly (readonly [string, string, string])[] = [
  ['phione-altar-shell', 'world.phione.pink-shell', 'mythical.phione.offering-shell'],
  ['phione-altar-stone', 'world.phione.warm-stone', 'mythical.phione.offering-stone'],
  ['phione-altar-grass', 'world.phione.sea-grass', 'mythical.phione.offering-grass'],
];
const PHIONE_HANDLER_FLAGS = [
  ...PHIONE_TABLET_STEPS.flatMap(([, held, unheld]) => [held, unheld]),
  ...PHIONE_ALTAR_STEPS.map(([, , offering]) => offering),
];
const PHIONE_HANDLER_INTERACTIONS = [
  ...PHIONE_TABLET_STEPS.map(([interactionId]) => interactionId),
  ...PHIONE_ALTAR_STEPS.map(([interactionId]) => interactionId),
];

const MANAPHY_REUNIONS: readonly (readonly [string, string, string])[] = [
  ['manaphy-petal-1', 'mythical.manaphy.reunion-1', 'mythical.manaphy.petal-1-open'],
  ['manaphy-petal-2', 'mythical.manaphy.reunion-2', 'mythical.manaphy.petal-2-open'],
  ['manaphy-petal-3', 'mythical.manaphy.reunion-3', 'mythical.manaphy.petal-3-open'],
];
const MANAPHY_SEA_CROWN_FLAGS = [
  ...MANAPHY_REUNIONS.flatMap(([, reunion, petal]) => [reunion, petal]),
  'mythical.manaphy.inner-crown-open',
  'mythical.manaphy.central-altar',
];

function progressionJson(quest: {
  readonly leads: readonly unknown[];
  readonly beats: readonly {
    readonly objectives: readonly unknown[];
    readonly completeWhen?: unknown;
  }[];
}): string {
  return JSON.stringify({
    leads: quest.leads,
    beats: quest.beats.map((beat) => ({
      objectives: beat.objectives,
      ...(beat.completeWhen === undefined ? {} : { completeWhen: beat.completeWhen }),
    })),
  });
}

function interactionsWithHandler(handlerId: string): string[] {
  const directory = path.join(repoRoot, 'content/quests/interactions');
  return readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map(
      (name) =>
        JSON.parse(readFileSync(path.join(directory, name), 'utf8')) as {
          id: string;
          handlerId?: string;
        },
    )
    .filter((interaction) => interaction.handlerId === handlerId)
    .map((interaction) => interaction.id);
}

function flagGroups(): Record<string, string> {
  const registry = JSON.parse(
    readFileSync(path.join(repoRoot, 'content/quests/flags.json'), 'utf8'),
  ) as { flags: { id: string; group?: string }[] };
  const groups: Record<string, string> = {};
  for (const flag of registry.flags) {
    if (flag.group !== undefined) groups[flag.id] = flag.group;
  }
  return groups;
}

function withFlags(snapshot: SaveSnapshot, added: readonly string[]): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    flags: [...new Set([...snapshot.flags, ...added])],
  });
}

function withUniqueSlot(
  snapshot: SaveSnapshot,
  speciesId: string,
  state: 'acquired' | 'unacquired',
): SaveSnapshot {
  const slots = snapshot.uniqueSlots.some((slot) => slot.speciesId === speciesId)
    ? snapshot.uniqueSlots
    : [...snapshot.uniqueSlots, { speciesId, state: 'unacquired' as const }];
  return replaceSaveBody(snapshot, {
    uniqueSlots: slots.map((slot) =>
      slot.speciesId === speciesId
        ? state === 'acquired'
          ? {
              speciesId,
              state: 'acquired' as const,
              ownerInstanceId: `${speciesId}-owner`,
            }
          : { speciesId, state: 'unacquired' as const }
        : slot,
    ),
  });
}

function handlerResult(
  handlerId: string,
  ownerQuestId: string,
  interactionId: string,
  input: {
    readonly flags?: readonly string[];
    readonly questbeat?: string;
  } = {},
) {
  const snapshot = gameSnapshot({
    flags: input.flags ?? [],
    ...(input.questbeat === undefined
      ? {}
      : {
          quests: {
            [ownerQuestId]: {
              status: 'active' as const,
              beatId: input.questbeat,
            },
          },
        }),
  });
  return runQuestHandler(
    {
      handlerId,
      ownerQuestId,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId,
    },
    PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
    PRODUCTION_QUEST_HANDLER_REGISTRY,
  );
}

describe('Gen IV-C authored Legendary/Mythical content', () => {
  it('authors Cresselia as four ordered beats with the Lunar Bower signature', () => {
    expect(cresseliaQuest).toMatchObject({
      id: CRESSELIA_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'cresselia',
      title: 'The Lunar Bower',
      journal: {
        lead:
          "The observatory keeper says the dreamers wake exhausted and the dream-pool has lost the moon. Three moon-buds stand closed on the terrace, and the keeper's moon-thread can carry a sleeper into the dream.",
      },
      uniqueEncounter: {
        speciesId: 'cresselia',
        site: { lairId: 'lunar-solar-observatory-lair' },
        level: 44,
        acquisition: 'capture',
      },
    });
    expect(cresseliaQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(cresseliaQuest.leads).toEqual(
      expect.arrayContaining([
        { id: 'observatory-keeper-account', kind: 'social', source: { interactionId: 'osric-talk' } },
        { id: 'dark-pool-and-buds', kind: 'environmental', source: { interactionId: 'cresselia-dream-pool' } },
      ]),
    );
    expect(cresseliaQuest.beats.map((beat) => beat.id)).toEqual([
      'dark-moon',
      'three-sleepers-dreams',
      'lunar-bower',
      'fullmoon-bower',
    ]);
    expect(cresseliaQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(cresseliaQuest.beats.map((beat) => beat.title)).toEqual([
      'The Dark Moon',
      "The Three Sleepers' Dreams",
      'The Lunar Bower',
      'The Fullmoon Bower',
    ]);
    expect(cresseliaQuest.beats[2]?.signatureId).toBe(
      'legendary.cresselia.lunar-bower',
    );
    expect(cresseliaQuest.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'legendary.cresselia.dream-restored' },
        { setFlag: 'legendary.cresselia.bower-open' },
      ]),
    );
    expect(cresseliaQuest.beats[3]?.objectives).toEqual([
      {
        id: 'capture-cresselia',
        text: 'Capture Cresselia',
        doneWhen: { uniqueSlot: { speciesId: 'cresselia', state: 'acquired' } },
      },
    ]);
    expect(cresseliaQuest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'cresselia' } },
        { setFlag: 'legendary.cresselia.dreamers-rest' },
      ]),
    );
  });

  it('authors Phione as three ordered beats with the Sea\'s Legend signature', () => {
    expect(phioneQuest).toMatchObject({
      id: PHIONE_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'phione',
      title: "The Sea's Legend",
      journal: {
        lead:
          'The tide-priest says the warm current has left the outer islets and the sea-drifters have not been seen since. Three tablets stand above the cold pools; the old salt-mark says the sea returns to those who return what they take.',
      },
      uniqueEncounter: {
        speciesId: 'phione',
        site: { lairId: 'island-shrines-lair' },
        level: 46,
        acquisition: 'capture',
      },
    });
    expect(phioneQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(phioneQuest.leads).toEqual(
      expect.arrayContaining([
        { id: 'tide-priest-account', kind: 'social', source: { interactionId: 'isla-talk' } },
        { id: 'tablets-and-cold-pools', kind: 'environmental', source: { interactionId: 'phione-cold-tidepool' } },
      ]),
    );
    expect(phioneQuest.beats.map((beat) => beat.id)).toEqual([
      'cold-shallows',
      "seas-legend",
      'warm-current-hollow',
    ]);
    expect(phioneQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'confrontation',
    ]);
    expect(phioneQuest.beats.map((beat) => beat.title)).toEqual([
      'The Cold Shallows',
      "The Sea's Legend",
      'The Warm-Current Hollow',
    ]);
    expect(phioneQuest.beats[1]?.signatureId).toBe(
      'mythical.phione.seas-legend',
    );
    expect(phioneQuest.beats[1]?.objectives.map((objective) => objective.id)).toEqual([
      'read-the-tablets',
      'set-the-offerings',
    ]);
    expect(phioneQuest.beats[1]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'mythical.phione.warm-current-restored' },
        { setFlag: 'mythical.phione.warm-current-hollow-open' },
      ]),
    );
    expect(phioneQuest.beats[2]?.objectives).toEqual([
      {
        id: 'capture-phione',
        text: 'Capture Phione',
        doneWhen: { uniqueSlot: { speciesId: 'phione', state: 'acquired' } },
      },
    ]);
    expect(phioneQuest.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'phione' } },
        { setFlag: 'mythical.phione.shallows-bloom' },
      ]),
    );
  });

  it('authors Manaphy as a four-beat non-capture hatch with the Sea Crown signature', () => {
    expect(manaphyQuest).toMatchObject({
      id: MANAPHY_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'manaphy',
      title: 'The Sea Crown',
      journal: {
        lead:
          'The tide-priest says the Sea Crown has begun to sing beneath the deep and a single egg lies in its outer shrine. Three crown-petals are sealed shut, and the cold current that should carry the egg has stopped.',
      },
      uniqueEncounter: {
        speciesId: 'manaphy',
        site: { lairId: 'tideglass-deep-lair' },
        level: 46,
        acquisition: 'gift',
      },
    });
    expect(manaphyQuest.uniqueEncounter.acquisition).not.toBe('capture');
    expect(manaphyQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(manaphyQuest.leads).toEqual(
      expect.arrayContaining([
        { id: 'tide-priest-account', kind: 'social', source: { interactionId: 'isla-talk' } },
        { id: 'singing-shrine-and-egg', kind: 'environmental', source: { interactionId: 'manaphy-egg-shrine' } },
      ]),
    );
    expect(manaphyQuest.beats.map((beat) => beat.id)).toEqual([
      'singing-egg',
      'three-reunions',
      'sea-crown',
      'prince-of-the-sea',
    ]);
    expect(manaphyQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(manaphyQuest.beats.map((beat) => beat.title)).toEqual([
      'The Singing Egg',
      'The Three Reunions',
      'The Sea Crown',
      'The Prince of the Sea',
    ]);
    expect(manaphyQuest.beats[2]?.signatureId).toBe(
      'mythical.manaphy.sea-crown',
    );
    expect(manaphyQuest.beats[0]?.effects).toEqual(
      expect.arrayContaining([{ setFlag: 'mythical.manaphy.sea-crown-open' }]),
    );
    expect(manaphyQuest.beats[2]?.objectives.map((objective) => objective.id)).toEqual([
      'open-the-inner-crown',
      'reach-the-central-altar',
    ]);
    expect(manaphyQuest.beats[3]?.objectives).toEqual([
      {
        id: 'hatch-manaphy',
        text: 'Let the Manaphy Egg hatch at the central altar',
        doneWhen: { uniqueSlot: { speciesId: 'manaphy', state: 'acquired' } },
      },
    ]);
    expect(manaphyQuest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'manaphy' } },
        { setFlag: 'mythical.manaphy.crown-settled' },
      ]),
    );
  });

  it('grants no inventory item, currency, form choice, or other form', () => {
    for (const quest of [cresseliaQuest, phioneQuest, manaphyQuest]) {
      expect(quest.rewards ?? []).toEqual([]);
      const effects = quest.beats.flatMap((beat) => beat.effects ?? []);
      expect(effects.length).toBeGreaterThan(0);
      expect(
        effects.every(
          (effect) => 'setFlag' in effect || 'acquireUnique' in effect,
        ),
      ).toBe(true);
      expect(
        effects.some(
          (effect) =>
            'grantItem' in effect ||
            'grantMoney' in effect ||
            'grantFieldAbility' in effect ||
            'discoverWaypoint' in effect ||
            'recordDiscovery' in effect ||
            'choose' in effect ||
            'discoverQuest' in effect ||
            'setCompletionMark' in effect,
        ),
      ).toBe(false);
      expect(quest.uniqueEncounter.formChoice).toBeUndefined();
    }
  });

  it('keeps every progression condition on its own flags and its own unique slot', () => {
    const cases = [
      {
        quest: cresseliaQuest,
        others: [PHIONE_QUEST_ID, MANAPHY_QUEST_ID],
        species: 'cresselia',
      },
      {
        quest: phioneQuest,
        others: [CRESSELIA_QUEST_ID, MANAPHY_QUEST_ID],
        species: 'phione',
      },
      {
        quest: manaphyQuest,
        others: [CRESSELIA_QUEST_ID, PHIONE_QUEST_ID],
        species: 'manaphy',
      },
    ];
    for (const { quest, others, species } of cases) {
      const text = progressionJson(quest);
      expect(text).not.toContain('badgeAtLeast');
      expect(text).not.toContain('"badge"');
      expect(text).not.toContain('completionMark');
      expect(text).not.toContain('questStatus');
      expect(text).not.toContain('itemAtLeast');
      expect(text).not.toContain('moneyAtLeast');
      expect(text).not.toContain('variantFlag');
      expect(text).not.toContain('fieldAbility');
      expect(text).not.toContain('"owned"');
      for (const other of others) expect(text).not.toContain(other);
      expect(
        [...text.matchAll(/"uniqueSlot":\{"speciesId":"([^"]+)"/g)].map(
          (match) => match[1],
        ),
      ).toEqual([species]);
    }
  });
});

describe('Gen IV-C code-owned handlers', () => {
  it('declares and implements every species handler with scoped writes', () => {
    const expectedDeclarations: {
      id: string;
      questId: string;
      kinds: string[];
      flags: string[];
      interactions: string[];
    }[] = [
      {
        id: CRESSELIA_HANDLER_ID,
        questId: CRESSELIA_QUEST_ID,
        kinds: ['setFlag'],
        flags: CRESSELIA_HANDLER_FLAGS,
        interactions: [
          ...CRESSELIA_DREAM_ACTS.map(([interactionId]) => interactionId),
          ...CRESSELIA_BLOOM_ACTS.map(([interactionId]) => interactionId),
        ],
      },
      {
        id: PHIONE_HANDLER_ID,
        questId: PHIONE_QUEST_ID,
        kinds: ['choose', 'setFlag'],
        flags: PHIONE_HANDLER_FLAGS,
        interactions: PHIONE_HANDLER_INTERACTIONS,
      },
      {
        id: MANAPHY_SEA_CROWN_HANDLER_ID,
        questId: MANAPHY_QUEST_ID,
        kinds: ['setFlag'],
        flags: MANAPHY_SEA_CROWN_FLAGS,
        interactions: [
          ...MANAPHY_REUNIONS.map(([interactionId]) => interactionId),
          'manaphy-crown-heart',
        ],
      },
      {
        id: MANAPHY_HATCH_HANDLER_ID,
        questId: MANAPHY_QUEST_ID,
        kinds: ['acquireUnique', 'setFlag'],
        flags: ['mythical.manaphy.hatched'],
        interactions: ['manaphy-central-altar'],
      },
    ];
    for (const expected of expectedDeclarations) {
      const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === expected.id,
      );
      expect(declaration, expected.id).toBeDefined();
      expect(declaration).toMatchObject({
        scope: expected.questId,
        milestone: 'M3',
        allowedEffectKinds: expected.kinds,
      });
      expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
        [...expected.flags].sort(),
      );
      for (const flagId of declaration?.allowedFlagWrites ?? []) {
        expect(flagId.startsWith(`${expected.questId}.`)).toBe(true);
      }
      expect(
        typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[expected.id],
      ).toBe('function');
      expect(interactionsWithHandler(expected.id).sort()).toEqual(
        [...expected.interactions].sort(),
      );
    }
    for (const questId of [
      CRESSELIA_QUEST_ID,
      PHIONE_QUEST_ID,
      MANAPHY_QUEST_ID,
    ]) {
      expect(
        PRODUCTION_QUEST_HANDLER_REGISTRY.some(
          (declaration) =>
            declaration.milestone === 'M3' && declaration.scope === questId,
        ),
        questId,
      ).toBe(true);
    }
  });

  it('opens one moon-bud per hope act only while the moon-thread is carried', () => {
    for (const [interactionId, dreamFlag, budFlag] of CRESSELIA_DREAM_ACTS) {
      expect(
        handlerResult(
          CRESSELIA_HANDLER_ID,
          CRESSELIA_QUEST_ID,
          interactionId,
          {
            flags: ['world.cresselia.moon-thread'],
            questbeat: 'three-sleepers-dreams',
          },
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ setFlag: dreamFlag }, { setFlag: budFlag }],
      });
      expect(
        handlerResult(
          CRESSELIA_HANDLER_ID,
          CRESSELIA_QUEST_ID,
          interactionId,
          { questbeat: 'three-sleepers-dreams' },
        ),
      ).toMatchObject({ ok: true, effects: [] });
    }
  });

  it('sets the hope-bloom light only on an opened moon-bud', () => {
    for (const [interactionId, budFlag, bloomFlag] of CRESSELIA_BLOOM_ACTS) {
      expect(
        handlerResult(
          CRESSELIA_HANDLER_ID,
          CRESSELIA_QUEST_ID,
          interactionId,
          { flags: [budFlag], questbeat: 'lunar-bower' },
        ),
      ).toMatchObject({ ok: true, effects: [{ setFlag: bloomFlag }] });
      expect(
        handlerResult(
          CRESSELIA_HANDLER_ID,
          CRESSELIA_QUEST_ID,
          interactionId,
          { questbeat: 'lunar-bower' },
        ),
      ).toMatchObject({ ok: true, effects: [] });
    }
    expect(
      handlerResult(CRESSELIA_HANDLER_ID, CRESSELIA_QUEST_ID, 'unknown', {
        flags: ['world.cresselia.moon-thread'],
        questbeat: 'three-sleepers-dreams',
      }),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('reads the Sea\'s Legend tablets in the tide-priest\'s order and resets wrong reads', () => {
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of PHIONE_TABLET_STEPS) {
      expect(
        handlerResult(PHIONE_HANDLER_ID, PHIONE_QUEST_ID, interactionId, {
          flags,
          questbeat: 'seas-legend',
        }),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    expect(
      handlerResult(PHIONE_HANDLER_ID, PHIONE_QUEST_ID, 'phione-tablet-warmth', {
        questbeat: 'seas-legend',
      }),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.phione.tablet-warmth-unheld' }],
    });
    expect(
      handlerResult(PHIONE_HANDLER_ID, PHIONE_QUEST_ID, 'phione-tablet-return', {
        flags: [
          'mythical.phione.tablet-return-held',
          'mythical.phione.tablet-warmth-held',
        ],
        questbeat: 'seas-legend',
      }),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.phione.tablet-return-unheld' }],
    });
    expect(
      handlerResult(PHIONE_HANDLER_ID, PHIONE_QUEST_ID, 'phione-tablet-return', {
        questbeat: 'cold-shallows',
      }),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('lights a current-marker only after the matching offering is gathered', () => {
    for (const [interactionId, worldFlag, offeringFlag] of PHIONE_ALTAR_STEPS) {
      expect(
        handlerResult(PHIONE_HANDLER_ID, PHIONE_QUEST_ID, interactionId, {
          flags: [worldFlag],
          questbeat: 'seas-legend',
        }),
      ).toMatchObject({ ok: true, effects: [{ setFlag: offeringFlag }] });
      expect(
        handlerResult(PHIONE_HANDLER_ID, PHIONE_QUEST_ID, interactionId, {
          questbeat: 'seas-legend',
        }),
      ).toMatchObject({ ok: true, effects: [] });
    }
    expect(
      handlerResult(PHIONE_HANDLER_ID, PHIONE_QUEST_ID, 'unknown', {
        questbeat: 'seas-legend',
      }),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('reopens each crown-petal only while the egg-carrying journey is at the reunion beat', () => {
    for (const [interactionId, reunionFlag, petalFlag] of MANAPHY_REUNIONS) {
      expect(
        handlerResult(
          MANAPHY_SEA_CROWN_HANDLER_ID,
          MANAPHY_QUEST_ID,
          interactionId,
          {
            flags: ['world.manaphy.egg-carried'],
            questbeat: 'three-reunions',
          },
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ setFlag: reunionFlag }, { setFlag: petalFlag }],
      });
      expect(
        handlerResult(
          MANAPHY_SEA_CROWN_HANDLER_ID,
          MANAPHY_QUEST_ID,
          interactionId,
          { questbeat: 'three-reunions' },
        ),
      ).toMatchObject({ ok: true, effects: [] });
    }
    const petals = MANAPHY_REUNIONS.map(([, , petal]) => petal);
    expect(
      handlerResult(
        MANAPHY_SEA_CROWN_HANDLER_ID,
        MANAPHY_QUEST_ID,
        'manaphy-crown-heart',
        {
          flags: ['world.manaphy.egg-carried', ...petals],
          questbeat: 'sea-crown',
        },
      ),
    ).toMatchObject({
      ok: true,
      effects: [
        { setFlag: 'mythical.manaphy.inner-crown-open' },
        { setFlag: 'mythical.manaphy.central-altar' },
      ],
    });
    expect(
      handlerResult(
        MANAPHY_SEA_CROWN_HANDLER_ID,
        MANAPHY_QUEST_ID,
        'manaphy-crown-heart',
        { flags: ['world.manaphy.egg-carried'], questbeat: 'sea-crown' },
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('hatches Manaphy through the unique-slot effect without a capture battle', () => {
    const preconditions = {
      flags: ['world.manaphy.egg-carried', 'mythical.manaphy.central-altar'],
      questbeat: 'prince-of-the-sea',
    };
    const result = handlerResult(
      MANAPHY_HATCH_HANDLER_ID,
      MANAPHY_QUEST_ID,
      'manaphy-central-altar',
      preconditions,
    );
    expect(result).toMatchObject({
      ok: true,
      effects: [
        { acquireUnique: { speciesId: 'manaphy' } },
        { setFlag: 'mythical.manaphy.hatched' },
      ],
    });
    expect(
      handlerResult(
        MANAPHY_HATCH_HANDLER_ID,
        MANAPHY_QUEST_ID,
        'manaphy-central-altar',
        { ...preconditions, flags: [...preconditions.flags, 'mythical.manaphy.hatched'] },
      ),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(
        MANAPHY_HATCH_HANDLER_ID,
        MANAPHY_QUEST_ID,
        'manaphy-central-altar',
        { flags: ['world.manaphy.egg-carried'], questbeat: 'prince-of-the-sea' },
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('rejects a handler invocation with the wrong quest scope', () => {
    for (const [handlerId, interactionId] of [
      [CRESSELIA_HANDLER_ID, 'cresselia-dream-toy'],
      [PHIONE_HANDLER_ID, 'phione-tablet-return'],
      [MANAPHY_SEA_CROWN_HANDLER_ID, 'manaphy-petal-1'],
      [MANAPHY_HATCH_HANDLER_ID, 'manaphy-central-altar'],
    ] as const) {
      expect(
        handlerResult(handlerId, 'side.orchard-second-harvest', interactionId, {
          questbeat: 'prince-of-the-sea',
        }),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    }
  });
});

describe('Gen IV-C flags', () => {
  it('groups each ordered Phione tablet as an exclusive held/unheld pair', () => {
    const groups = flagGroups();
    for (const [, heldFlag, unheldFlag] of PHIONE_TABLET_STEPS) {
      expect(groups[heldFlag]).toBeDefined();
      expect(groups[heldFlag]).toBe(groups[unheldFlag]);
    }
    for (const [, dreamFlag, budFlag] of CRESSELIA_DREAM_ACTS) {
      expect(groups[dreamFlag]).toBeUndefined();
      expect(groups[budFlag]).toBeUndefined();
    }
  });

  it('declares every world flag read by the quests and every quest flag produced', () => {
    const registry = JSON.parse(
      readFileSync(path.join(repoRoot, 'content/quests/flags.json'), 'utf8'),
    ) as { flags: { id: string }[] };
    const declared = new Set(registry.flags.map((flag) => flag.id));
    for (const flagId of [
      'world.cresselia.observatory-keeper-heard',
      'world.cresselia.dream-pool-read',
      'world.cresselia.moon-bud.1',
      'world.cresselia.moon-bud.2',
      'world.cresselia.moon-bud.3',
      'world.cresselia.moon-thread',
      'world.phione.tide-priest-heard',
      'world.phione.cold-tidepool-read',
      'world.phione.tablet-1-examined',
      'world.phione.tablet-2-examined',
      'world.phione.tablet-3-examined',
      'world.phione.pink-shell',
      'world.phione.warm-stone',
      'world.phione.sea-grass',
      'world.manaphy.tide-priest-heard',
      'world.manaphy.egg-shrine-read',
      'world.manaphy.egg-carried',
      'world.manaphy.petal-1-sealed',
      'world.manaphy.petal-2-sealed',
      'world.manaphy.petal-3-sealed',
      'legendary.cresselia.dream-restored',
      'legendary.cresselia.bower-open',
      'legendary.cresselia.dreamers-rest',
      'mythical.phione.warm-current-restored',
      'mythical.phione.warm-current-hollow-open',
      'mythical.phione.shallows-bloom',
      'mythical.manaphy.sea-crown-open',
      'mythical.manaphy.inner-crown-open',
      'mythical.manaphy.central-altar',
      'mythical.manaphy.hatched',
      'mythical.manaphy.crown-settled',
    ]) {
      expect(declared.has(flagId), flagId).toBe(true);
    }
  });
});

describe('Gen IV-C beat progression', () => {
  const definitions = {
    [CRESSELIA_QUEST_ID]: cresseliaQuest,
    [PHIONE_QUEST_ID]: phioneQuest,
    [MANAPHY_QUEST_ID]: manaphyQuest,
  };

  function beatSeed(
    questId: string,
    beatId: string,
    flags: readonly string[],
    speciesId: string,
  ): SaveSnapshot {
    const base = withUniqueSlot(gameSnapshot(), speciesId, 'unacquired');
    return replaceSaveBody(base, {
      flags: [...flags],
      quests: { [questId]: { status: 'active' as const, beatId } },
    });
  }

  it('walks Cresselia from the Dark Moon through the dream and bower to the capture', () => {
    let current = beatSeed(CRESSELIA_QUEST_ID, 'dark-moon', [
      'world.cresselia.observatory-keeper-heard',
      'world.cresselia.dream-pool-read',
      'world.cresselia.moon-bud.1',
      'world.cresselia.moon-bud.2',
      'world.cresselia.moon-bud.3',
      'world.cresselia.moon-thread',
    ], 'cresselia');
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[CRESSELIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'three-sleepers-dreams',
    });

    current = withFlags(result.snapshot, [
      'legendary.cresselia.dream-toy',
      'legendary.cresselia.dream-notes',
      'legendary.cresselia.dream-net',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[CRESSELIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'lunar-bower',
    });

    current = withFlags(result.snapshot, [
      'legendary.cresselia.bloom-toy',
      'legendary.cresselia.bloom-notes',
      'legendary.cresselia.bloom-net',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[CRESSELIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'fullmoon-bower',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.cresselia.dream-restored',
        'legendary.cresselia.bower-open',
      ]),
    );

    current = withUniqueSlot(result.snapshot, 'cresselia', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[CRESSELIA_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'fullmoon-bower',
    });
    expect(result.snapshot.flags).toContain('legendary.cresselia.dreamers-rest');
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: CRESSELIA_QUEST_ID, beatId: 'fullmoon-bower' },
      { type: 'quest-complete', questId: CRESSELIA_QUEST_ID },
    ]);

    const notYet = advanceQuests(
      beatSeed(CRESSELIA_QUEST_ID, 'fullmoon-bower', [], 'cresselia'),
      { questDefinitions: definitions, acquireUnique: (snapshot) => snapshot },
    );
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[CRESSELIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'fullmoon-bower',
    });
  });

  it('walks Phione from the Cold Shallows through the Sea\'s Legend to the capture', () => {
    let current = beatSeed(PHIONE_QUEST_ID, 'cold-shallows', [
      'world.phione.tide-priest-heard',
      'world.phione.cold-tidepool-read',
      'world.phione.tablet-1-examined',
      'world.phione.tablet-2-examined',
      'world.phione.tablet-3-examined',
    ], 'phione');
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[PHIONE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'seas-legend',
    });

    current = withFlags(result.snapshot, [
      'mythical.phione.tablet-return-held',
      'mythical.phione.tablet-warmth-held',
      'mythical.phione.tablet-salt-held',
      'mythical.phione.offering-shell',
      'mythical.phione.offering-stone',
      'mythical.phione.offering-grass',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[PHIONE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'warm-current-hollow',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'mythical.phione.warm-current-restored',
        'mythical.phione.warm-current-hollow-open',
      ]),
    );

    current = withUniqueSlot(result.snapshot, 'phione', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[PHIONE_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'warm-current-hollow',
    });
    expect(result.snapshot.flags).toContain('mythical.phione.shallows-bloom');
  });

  it('walks Manaphy through the reunions and Sea Crown to the hatch', () => {
    let current = beatSeed(MANAPHY_QUEST_ID, 'singing-egg', [
      'world.manaphy.tide-priest-heard',
      'world.manaphy.egg-shrine-read',
      'world.manaphy.egg-carried',
      'world.manaphy.petal-1-sealed',
      'world.manaphy.petal-2-sealed',
      'world.manaphy.petal-3-sealed',
    ], 'manaphy');
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MANAPHY_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'three-reunions',
    });
    expect(result.snapshot.flags).toContain('mythical.manaphy.sea-crown-open');

    current = withFlags(result.snapshot, [
      'mythical.manaphy.reunion-1',
      'mythical.manaphy.reunion-2',
      'mythical.manaphy.reunion-3',
      'mythical.manaphy.petal-1-open',
      'mythical.manaphy.petal-2-open',
      'mythical.manaphy.petal-3-open',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MANAPHY_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'sea-crown',
    });

    current = withFlags(result.snapshot, [
      'mythical.manaphy.inner-crown-open',
      'mythical.manaphy.central-altar',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MANAPHY_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'prince-of-the-sea',
    });

    current = withUniqueSlot(result.snapshot, 'manaphy', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MANAPHY_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'prince-of-the-sea',
    });
    expect(result.snapshot.flags).toContain('mythical.manaphy.crown-settled');
  });
});

describe('Gen IV-C negative validator mutations', () => {
  it('validates the real quest corpus green', () => {
    const result = runCli('validate', ['--content-dir', copyProductionContent()]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({ ok: true, scope: 'production', issues: [] });
  });

  it('emits QST-UNIQUE when Cresselia loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.cresselia.json'),
      (value) => {
        value.beats[3].effects = value.beats[3].effects.filter(
          (effect: any) => effect.acquireUnique === undefined,
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.cresselia.json.beats[3].effects',
    );
  });

  it('emits QST-UNIQUE when the Phione encounter level drifts from the lair band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.phione.json'),
      (value) => {
        value.uniqueEncounter.level = 45;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.phione.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Osric no longer discovers Cresselia', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/interactions/osric-talk.json'),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest !== 'legendary.cresselia',
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      expect.stringContaining('quests/legendary.cresselia.json.leads[0].source'),
    );
  });

  it('emits QST-LEAD when Isla no longer discovers Manaphy', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/interactions/isla-talk.json'),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest !== 'mythical.manaphy',
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      expect.stringContaining('quests/mythical.manaphy.json.leads[0].source'),
    );
  });

  it('emits QST-HANDLER for an unregistered Cresselia trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/cresselia-dream-toy.json',
      ),
      (value) => {
        value.handlerId = 'legendary.cresselia.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/cresselia-dream-toy.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Phione handler stops producing its tablet flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of PHIONE_TABLET_STEPS.map(([id]) => id)) {
      editJson(
        path.join(
          path.dirname(contentDir),
          `quests/interactions/${interactionId}.json`,
        ),
        (value) => {
          delete value.handlerId;
        },
      );
    }
    for (const interactionId of PHIONE_ALTAR_STEPS.map(([id]) => id)) {
      editJson(
        path.join(
          path.dirname(contentDir),
          `quests/interactions/${interactionId}.json`,
        ),
        (value) => {
          delete value.handlerId;
        },
      );
    }
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      expect.stringContaining('flags.json'),
    );
  });

  it('emits QST-GATE for a badge read in a Cresselia objective', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.cresselia.json'),
      (value) => {
        value.beats[1].objectives[0].doneWhen = {
          all: [
            value.beats[1].objectives[0].doneWhen,
            { badgeAtLeast: 1 },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      expect.stringContaining('quests/legendary.cresselia.json.beats[1].objectives[0].doneWhen'),
    );
  });

  it('emits QST-GATE when a Manaphy objective reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.manaphy.json'),
      (value) => {
        value.beats[1].objectives[0].doneWhen = {
          all: [
            value.beats[1].objectives[0].doneWhen,
            { questStatus: 'mythical.phione', status: 'complete' },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      expect.stringContaining('quests/mythical.manaphy.json.beats[1].objectives[0].doneWhen'),
    );
  });
});
