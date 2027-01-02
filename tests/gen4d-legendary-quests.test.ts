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
  type QuestHandlerDeclaration,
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

const DARKRAI = 'mythical.darkrai';
const SHAYMIN = 'mythical.shaymin';
const ARCEUS = 'mythical.arceus';
const DARKRAI_WATCH = 'mythical.darkrai.newmoon-vigil';
const DARKRAI_FEAR = 'mythical.darkrai.dreamers-fear';
const SHAYMIN_THANKS = 'mythical.shaymin.three-thanks';
const SHAYMIN_BLOOM = 'mythical.shaymin.gratitude-bloom';
const ARCEUS_STANZAS = 'mythical.arceus.six-stanzas';
const ARCEUS_UNWRITTEN = 'mythical.arceus.unwritten-type';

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

const darkrai = loadQuest('mythical.darkrai.json');
const shaymin = loadQuest('mythical.shaymin.json');
const arceus = loadQuest('mythical.arceus.json');

const DARKRAI_WATCH_STEPS: readonly (readonly [string, string, string])[] = [
  ['darkrai-watch-fire-1', 'mythical.darkrai.watch-one-held', 'mythical.darkrai.watch-one-unheld'],
  ['darkrai-watch-fire-2', 'mythical.darkrai.watch-two-held', 'mythical.darkrai.watch-two-unheld'],
  ['darkrai-watch-fire-3', 'mythical.darkrai.watch-three-held', 'mythical.darkrai.watch-three-unheld'],
];
const DARKRAI_WATCH_HELD = DARKRAI_WATCH_STEPS.map(([, held]) => held);
const DARKRAI_WATCH_FLAGS = DARKRAI_WATCH_STEPS.flatMap(([, held, unheld]) => [held, unheld]);

const SHAYMIN_THANKS_STEPS: readonly (readonly [string, string, string])[] = [
  ['shaymin-seed-pack', 'mythical.shaymin.thanks-seed', 'mythical.shaymin.petal-one'],
  ['shaymin-garden-fence', 'mythical.shaymin.thanks-fence', 'mythical.shaymin.petal-two'],
  ['shaymin-choked-spring', 'mythical.shaymin.thanks-spring', 'mythical.shaymin.petal-three'],
];
const SHAYMIN_PETALS = SHAYMIN_THANKS_STEPS.map(([, , petal]) => petal);
const SHAYMIN_THANKS_FLAGS = SHAYMIN_THANKS_STEPS.flatMap(([, thanks, petal]) => [thanks, petal]);

const ARCEUS_STANZA_STEPS: readonly (readonly [string, string])[] = [
  ['arceus-niche-time', 'mythical.arceus.stanza-time'],
  ['arceus-niche-space', 'mythical.arceus.stanza-space'],
  ['arceus-niche-antimatter', 'mythical.arceus.stanza-antimatter'],
  ['arceus-niche-knowledge', 'mythical.arceus.stanza-knowledge'],
  ['arceus-niche-emotion', 'mythical.arceus.stanza-emotion'],
  ['arceus-niche-will', 'mythical.arceus.stanza-will'],
];
const ARCEUS_STANZAS_FLAGS = ARCEUS_STANZA_STEPS.map(([, flag]) => flag);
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
const ARCEUS_LIT_FLAGS = ARCEUS_JUDGMENT_TYPES.map(
  (type) => `mythical.arceus.judgment-${type}-lit`,
);
const ARCEUS_DARK_FLAGS = ARCEUS_JUDGMENT_TYPES.map(
  (type) => `mythical.arceus.judgment-${type}-dark`,
);
const ARCEUS_JUDGMENT_FLAGS = [...ARCEUS_LIT_FLAGS, ...ARCEUS_DARK_FLAGS];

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
    readonly beat?: string;
  } = {},
) {
  const snapshot = gameSnapshot({
    flags: input.flags ?? [],
    ...(input.beat === undefined
      ? {}
      : {
          quests: {
            [ownerQuestId]: {
              status: 'active' as const,
              beatId: input.beat,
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

describe('Gen IV-D authored Legendary/Mythical content', () => {
  it('authors Darkrai as four ordered beats with the Newmoon Vigil signature', () => {
    expect(darkrai).toMatchObject({
      id: DARKRAI,
      kind: 'legendary-mythical',
      speciesId: 'darkrai',
      title: 'The Newmoon Vigil',
      journal: {
        lead:
          "The observatory keeper says the sleepers cannot wake, and three watch-fires on the lower terrace keep going out before dawn. A new-moon mark glows beneath the terrace, and the keeper's newmoon card fits it.",
      },
      uniqueEncounter: {
        speciesId: 'darkrai',
        site: { lairId: 'lunar-solar-observatory-lair' },
        level: 44,
        acquisition: 'capture',
      },
    });
    expect(darkrai.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'environmental',
      'social',
    ]);
    expect(darkrai.leads).toEqual(
      expect.arrayContaining([
        { id: 'darkrai-observatory-keeper', kind: 'social', source: { interactionId: 'osric-talk' } },
        { id: 'darkrai-watch-fires', kind: 'environmental', source: { interactionId: 'darkrai-watch-fire-1' } },
        { id: 'darkrai-newmoon-mark', kind: 'environmental', source: { interactionId: 'darkrai-newmoon-mark' } },
      ]),
    );
    expect(darkrai.beats.map((beat) => beat.id)).toEqual([
      'moonless-terrace',
      'newmoon-vigil',
      'dreamers-fear',
      'newmoon-room',
    ]);
    expect(darkrai.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(darkrai.beats.map((beat) => beat.title)).toEqual([
      'The Moonless Terrace',
      'The Newmoon Vigil',
      "The Dreamer's Fear",
      'The Newmoon Room',
    ]);
    expect(darkrai.beats[1]?.signatureId).toBe('mythical.darkrai.newmoon-vigil');
    expect(darkrai.beats[1]?.effects).toEqual(
      expect.arrayContaining([{ setFlag: 'mythical.darkrai.dream-door-open' }]),
    );
    expect(darkrai.beats[2]?.effects).toEqual(
      expect.arrayContaining([{ setFlag: 'mythical.darkrai.newmoon-room-open' }]),
    );
    expect(darkrai.beats[3]?.objectives).toEqual([
      {
        id: 'capture-darkrai',
        text: 'Capture Darkrai',
        doneWhen: { uniqueSlot: { speciesId: 'darkrai', state: 'acquired' } },
      },
    ]);
    expect(darkrai.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'darkrai' } },
        { setFlag: 'mythical.darkrai.sleepers-wake' },
      ]),
    );
  });

  it('authors Shaymin as four ordered beats with the Gratitude Bloom signature and the Gracidea', () => {
    expect(shaymin).toMatchObject({
      id: SHAYMIN,
      kind: 'legendary-mythical',
      speciesId: 'shaymin',
      title: 'The Gratitude Bloom',
      journal: {
        lead:
          "The garden-keeper says the Moss Shrines' flower garden has not bloomed since the ash came, and the Gracidea bud in its heart is closed. Three gratitude-beds stand empty; the old mark says the flower opens only for thanks freely given.",
      },
      uniqueEncounter: {
        speciesId: 'shaymin',
        site: { lairId: 'moss-shrines-lair' },
        level: 14,
        acquisition: 'capture',
      },
    });
    expect(shaymin.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'environmental',
      'social',
    ]);
    expect(shaymin.leads).toEqual(
      expect.arrayContaining([
        { id: 'shaymin-garden-keeper', kind: 'social', source: { interactionId: 'bracken-talk' } },
        { id: 'shaymin-gracidea-bud', kind: 'environmental', source: { interactionId: 'shaymin-gracidea-bud' } },
        { id: 'shaymin-gratitude-beds', kind: 'environmental', source: { interactionId: 'shaymin-gratitude-bed-1' } },
      ]),
    );
    expect(shaymin.beats.map((beat) => beat.id)).toEqual([
      'withered-garden',
      'three-thanks',
      'gratitude-bloom',
      'gratitude-garden',
    ]);
    expect(shaymin.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(shaymin.beats.map((beat) => beat.title)).toEqual([
      'The Withered Garden',
      'The Three Thanks',
      'The Gratitude Bloom',
      'The Gratitude Garden',
    ]);
    expect(shaymin.beats[2]?.signatureId).toBe('mythical.shaymin.gratitude-bloom');
    expect(shaymin.beats[2]?.effects).toEqual(
      expect.arrayContaining([{ setFlag: 'mythical.shaymin.garden-open' }]),
    );
    expect(shaymin.beats[3]?.objectives).toEqual([
      {
        id: 'capture-shaymin',
        text: 'Capture Shaymin',
        doneWhen: { uniqueSlot: { speciesId: 'shaymin', state: 'acquired' } },
      },
    ]);
    expect(shaymin.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'shaymin' } },
        { grantItem: { itemId: 'gracidea', quantity: 1 } },
        { setFlag: 'mythical.shaymin.air-clears' },
      ]),
    );
    expect(shaymin.uniqueEncounter.formChoice).toBeUndefined();
  });

  it('authors Arceus as five ordered beats with the Seventeen Judgments signature', () => {
    expect(arceus).toMatchObject({
      id: ARCEUS,
      kind: 'legendary-mythical',
      speciesId: 'arceus',
      title: 'The Seventeen Judgments',
      journal: {
        lead:
          "The epigrapher says the Written Stair's testament stops in the middle of its last line, and the Hall's seventeen type-reliefs have gone dark. Six stanzas are still legible on the stair; the last dais is blank.",
      },
      uniqueEncounter: {
        speciesId: 'arceus',
        site: { lairId: 'written-stair-lair' },
        level: 44,
        acquisition: 'capture',
      },
    });
    expect(arceus.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'environmental',
      'social',
    ]);
    expect(arceus.leads).toEqual(
      expect.arrayContaining([
        { id: 'arceus-dig-epigrapher', kind: 'social', source: { interactionId: 'quill-talk' } },
        { id: 'arceus-broken-stanza', kind: 'environmental', source: { interactionId: 'arceus-broken-stanza' } },
        { id: 'arceus-dark-reliefs', kind: 'environmental', source: { interactionId: 'arceus-antechamber' } },
      ]),
    );
    expect(arceus.beats.map((beat) => beat.id)).toEqual([
      'unwritten-stanza',
      'six-stanzas',
      'seventeen-judgments',
      'unwritten-type',
      'hall-of-origin',
    ]);
    expect(arceus.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(arceus.beats.map((beat) => beat.title)).toEqual([
      'The Unwritten Stanza',
      'The Six Stanzas',
      'The Seventeen Judgments',
      'The Unwritten Type',
      'The Hall of Origin',
    ]);
    expect(arceus.beats[2]?.signatureId).toBe('mythical.arceus.seventeen-judgments');
    expect(arceus.beats[2]?.effects).toEqual(
      expect.arrayContaining([{ setFlag: 'mythical.arceus.inner-gate-open' }]),
    );
    expect(arceus.beats[3]?.effects).toEqual(
      expect.arrayContaining([{ setFlag: 'mythical.arceus.hall-open' }]),
    );
    expect(arceus.beats[4]?.objectives).toEqual([
      {
        id: 'capture-arceus',
        text: 'Capture Arceus',
        doneWhen: { uniqueSlot: { speciesId: 'arceus', state: 'acquired' } },
      },
    ]);
    expect(arceus.beats[4]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'arceus' } },
        { setFlag: 'mythical.arceus.testament-complete' },
      ]),
    );
    expect(arceus.uniqueEncounter.formChoice).toBeUndefined();
  });

  it('delivers only the Gracidea and none of the seventeen Plates', () => {
    const darkraiEffects = darkrai.beats.flatMap((beat) => beat.effects ?? []);
    expect(
      darkraiEffects.some(
        (effect) => 'grantItem' in effect || 'grantMoney' in effect || 'recordDiscovery' in effect,
      ),
    ).toBe(false);
    const arceusEffects = arceus.beats.flatMap((beat) => beat.effects ?? []);
    expect(
      arceusEffects.some(
        (effect) =>
          'grantItem' in effect ||
          'grantMoney' in effect ||
          'recordDiscovery' in effect ||
          'grantFieldAbility' in effect ||
          'discoverWaypoint' in effect ||
          'choose' in effect ||
          'discoverQuest' in effect ||
          'setCompletionMark' in effect,
      ),
    ).toBe(false);
    const shayminItems = shaymin.beats
      .flatMap((beat) => beat.effects ?? [])
      .flatMap((effect) => ('grantItem' in effect ? [effect.grantItem.itemId] : []));
    expect(shayminItems).toEqual(['gracidea']);
    expect(shaymin.rewards ?? []).toEqual([]);
    expect(darkrai.rewards ?? []).toEqual([]);
    expect(arceus.rewards ?? []).toEqual([]);
  });

  it('keeps every progression condition on its own flags and its own unique slot', () => {
    const cases = [
      { quest: darkrai, others: [SHAYMIN, ARCEUS], species: 'darkrai' },
      { quest: shaymin, others: [DARKRAI, ARCEUS], species: 'shaymin' },
      { quest: arceus, others: [DARKRAI, SHAYMIN], species: 'arceus' },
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

describe('Gen IV-D code-owned handlers', () => {
  it('declares and implements every species handler with scoped writes', () => {
    const expectedDeclarations: {
      id: string;
      questId: string;
      kinds: string[];
      flags: string[];
      interactions: string[];
    }[] = [
      {
        id: DARKRAI_WATCH,
        questId: DARKRAI,
        kinds: ['choose'],
        flags: DARKRAI_WATCH_FLAGS,
        interactions: DARKRAI_WATCH_STEPS.map(([interactionId]) => interactionId),
      },
      {
        id: DARKRAI_FEAR,
        questId: DARKRAI,
        kinds: ['setFlag'],
        flags: ['mythical.darkrai.fear-faced', 'mythical.darkrai.nightmare-lifted'],
        interactions: ['darkrai-dreamers-fear'],
      },
      {
        id: SHAYMIN_THANKS,
        questId: SHAYMIN,
        kinds: ['setFlag'],
        flags: SHAYMIN_THANKS_FLAGS,
        interactions: SHAYMIN_THANKS_STEPS.map(([interactionId]) => interactionId),
      },
      {
        id: SHAYMIN_BLOOM,
        questId: SHAYMIN,
        kinds: ['setFlag'],
        flags: ['mythical.shaymin.bloom'],
        interactions: ['shaymin-gratitude-bloom'],
      },
      {
        id: ARCEUS_STANZAS,
        questId: ARCEUS,
        kinds: ['setFlag'],
        flags: ARCEUS_STANZAS_FLAGS,
        interactions: ARCEUS_STANZA_STEPS.map(([interactionId]) => interactionId),
      },
      {
        id: ARCEUS_UNWRITTEN,
        questId: ARCEUS,
        kinds: ['setFlag'],
        flags: ['mythical.arceus.unwritten-type'],
        interactions: ['arceus-unwritten-dais'],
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
      expect(typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[expected.id]).toBe(
        'function',
      );
      expect(interactionsWithHandler(expected.id).sort()).toEqual(
        [...expected.interactions].sort(),
      );
    }
    for (const questId of [DARKRAI, SHAYMIN, ARCEUS]) {
      expect(
        PRODUCTION_QUEST_HANDLER_REGISTRY.some(
          (declaration) =>
            declaration.milestone === 'M3' && declaration.scope === questId,
        ),
        questId,
      ).toBe(true);
    }
  });

  it('keeps the three watch-fires lit in order and resets an out-of-order watch', () => {
    let flags = ['world.darkrai.newmoon-card-given'];
    for (const [interactionId, heldFlag] of DARKRAI_WATCH_STEPS) {
      expect(
        handlerResult(DARKRAI_WATCH, DARKRAI, interactionId, {
          flags,
          beat: 'newmoon-vigil',
        }),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    expect(
      handlerResult(DARKRAI_WATCH, DARKRAI, 'darkrai-watch-fire-2', {
        flags: ['world.darkrai.newmoon-card-given'],
        beat: 'newmoon-vigil',
      }),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.darkrai.watch-two-unheld' }],
    });
    expect(
      handlerResult(DARKRAI_WATCH, DARKRAI, 'darkrai-watch-fire-1', {
        flags: [
          'world.darkrai.newmoon-card-given',
          'mythical.darkrai.watch-two-held',
        ],
        beat: 'newmoon-vigil',
      }),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.darkrai.watch-one-unheld' }],
    });
    expect(
      handlerResult(DARKRAI_WATCH, DARKRAI, 'darkrai-watch-fire-1', {
        beat: 'newmoon-vigil',
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(DARKRAI_WATCH, DARKRAI, 'darkrai-watch-fire-1', {
        flags: ['world.darkrai.newmoon-card-given'],
        beat: 'moonless-terrace',
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(DARKRAI_WATCH, DARKRAI, 'unknown', {
        flags: ['world.darkrai.newmoon-card-given'],
        beat: 'newmoon-vigil',
      }),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('faces the Dreamer\'s Fear only after the watch and the dream door', () => {
    const ready = {
      flags: [
        'mythical.darkrai.dream-door-open',
        ...DARKRAI_WATCH_HELD,
      ],
      beat: 'dreamers-fear',
    };
    expect(
      handlerResult(DARKRAI_FEAR, DARKRAI, 'darkrai-dreamers-fear', ready),
    ).toMatchObject({
      ok: true,
      effects: [
        { setFlag: 'mythical.darkrai.fear-faced' },
        { setFlag: 'mythical.darkrai.nightmare-lifted' },
      ],
    });
    expect(
      handlerResult(DARKRAI_FEAR, DARKRAI, 'darkrai-dreamers-fear', {
        ...ready,
        flags: DARKRAI_WATCH_HELD,
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(DARKRAI_FEAR, DARKRAI, 'darkrai-dreamers-fear', {
        flags: ['mythical.darkrai.dream-door-open'],
        beat: 'dreamers-fear',
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(DARKRAI_FEAR, DARKRAI, 'darkrai-dreamers-fear', {
        ...ready,
        beat: 'newmoon-vigil',
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(DARKRAI_FEAR, DARKRAI, 'unknown', ready),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('opens one petal per Glimmerwood thanks act while the live bud is carried', () => {
    for (const [interactionId, thanksFlag, petalFlag] of SHAYMIN_THANKS_STEPS) {
      expect(
        handlerResult(SHAYMIN_THANKS, SHAYMIN, interactionId, {
          flags: ['world.shaymin.live-bud-taken'],
          beat: 'three-thanks',
        }),
      ).toMatchObject({
        ok: true,
        effects: [{ setFlag: thanksFlag }, { setFlag: petalFlag }],
      });
      expect(
        handlerResult(SHAYMIN_THANKS, SHAYMIN, interactionId, {
          beat: 'three-thanks',
        }),
      ).toMatchObject({ ok: true, effects: [] });
      expect(
        handlerResult(SHAYMIN_THANKS, SHAYMIN, interactionId, {
          flags: ['world.shaymin.live-bud-taken'],
          beat: 'withered-garden',
        }),
      ).toMatchObject({ ok: true, effects: [] });
    }
    expect(
      handlerResult(SHAYMIN_THANKS, SHAYMIN, 'unknown', {
        flags: ['world.shaymin.live-bud-taken'],
        beat: 'three-thanks',
      }),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('opens the Gratitude Bloom only with the live bud and all three petals', () => {
    expect(
      handlerResult(SHAYMIN_BLOOM, SHAYMIN, 'shaymin-gratitude-bloom', {
        flags: ['world.shaymin.live-bud-taken', ...SHAYMIN_PETALS],
        beat: 'gratitude-bloom',
      }),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'mythical.shaymin.bloom' }],
    });
    expect(
      handlerResult(SHAYMIN_BLOOM, SHAYMIN, 'shaymin-gratitude-bloom', {
        flags: ['world.shaymin.live-bud-taken', 'mythical.shaymin.petal-one'],
        beat: 'gratitude-bloom',
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(SHAYMIN_BLOOM, SHAYMIN, 'shaymin-gratitude-bloom', {
        flags: SHAYMIN_PETALS,
        beat: 'gratitude-bloom',
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(SHAYMIN_BLOOM, SHAYMIN, 'shaymin-gratitude-bloom', {
        flags: ['world.shaymin.live-bud-taken', ...SHAYMIN_PETALS],
        beat: 'three-thanks',
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(SHAYMIN_BLOOM, SHAYMIN, 'unknown', {
        flags: ['world.shaymin.live-bud-taken', ...SHAYMIN_PETALS],
        beat: 'gratitude-bloom',
      }),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('reads the six Arceus stanzas in any order and raises the dais only after all seventeen judgments', () => {
    for (const [interactionId, flag] of ARCEUS_STANZA_STEPS) {
      expect(
        handlerResult(ARCEUS_STANZAS, ARCEUS, interactionId, {
          beat: 'six-stanzas',
        }),
      ).toMatchObject({ ok: true, effects: [{ setFlag: flag }] });
      expect(
        handlerResult(ARCEUS_STANZAS, ARCEUS, interactionId, {
          beat: 'unwritten-stanza',
        }),
      ).toMatchObject({ ok: true, effects: [] });
    }
    expect(
      handlerResult(ARCEUS_STANZAS, ARCEUS, 'unknown', {
        beat: 'six-stanzas',
      }),
    ).toMatchObject({ ok: true, effects: [] });

    const ready = {
      flags: [
        'mythical.arceus.inner-gate-open',
        ...ARCEUS_STANZAS_FLAGS,
        ...ARCEUS_LIT_FLAGS,
      ],
      beat: 'unwritten-type',
    };
    expect(
      handlerResult(ARCEUS_UNWRITTEN, ARCEUS, 'arceus-unwritten-dais', ready),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'mythical.arceus.unwritten-type' }],
    });
    expect(
      handlerResult(ARCEUS_UNWRITTEN, ARCEUS, 'arceus-unwritten-dais', {
        ...ready,
        flags: ready.flags.filter(
          (flag) => flag !== 'mythical.arceus.judgment-fairy-lit',
        ),
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(ARCEUS_UNWRITTEN, ARCEUS, 'arceus-unwritten-dais', {
        ...ready,
        flags: ready.flags.filter(
          (flag) => flag !== 'mythical.arceus.stanza-will',
        ),
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(ARCEUS_UNWRITTEN, ARCEUS, 'arceus-unwritten-dais', {
        ...ready,
        flags: ready.flags.filter(
          (flag) => flag !== 'mythical.arceus.inner-gate-open',
        ),
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(ARCEUS_UNWRITTEN, ARCEUS, 'arceus-unwritten-dais', {
        ...ready,
        beat: 'seventeen-judgments',
      }),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      handlerResult(ARCEUS_UNWRITTEN, ARCEUS, 'unknown', ready),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('rejects a handler invocation with the wrong quest scope', () => {
    for (const [handlerId, interactionId, beat] of [
      [DARKRAI_WATCH, 'darkrai-watch-fire-1', 'newmoon-vigil'],
      [DARKRAI_FEAR, 'darkrai-dreamers-fear', 'dreamers-fear'],
      [SHAYMIN_THANKS, 'shaymin-seed-pack', 'three-thanks'],
      [SHAYMIN_BLOOM, 'shaymin-gratitude-bloom', 'gratitude-bloom'],
      [ARCEUS_STANZAS, 'arceus-niche-time', 'six-stanzas'],
      [ARCEUS_UNWRITTEN, 'arceus-unwritten-dais', 'unwritten-type'],
    ] as const) {
      expect(
        handlerResult(handlerId, 'side.orchard-second-harvest', interactionId, {
          flags: [
            'world.darkrai.newmoon-card-given',
            'world.shaymin.live-bud-taken',
            'mythical.arceus.inner-gate-open',
            ...DARKRAI_WATCH_HELD,
            ...SHAYMIN_PETALS,
            ...ARCEUS_STANZAS_FLAGS,
            ...ARCEUS_LIT_FLAGS,
          ],
          beat,
        }),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    }
  });

  it('rejects an undeclared handler flag write and an undeclared effect kind', () => {
    const watchDeclaration: QuestHandlerDeclaration = {
      id: DARKRAI_WATCH,
      scope: DARKRAI,
      milestone: 'M3',
      allowedFlagWrites: [],
      allowedEffectKinds: ['choose'],
    };
    const watchSnapshot = gameSnapshot({
      flags: ['world.darkrai.newmoon-card-given'],
      quests: {
        [DARKRAI]: { status: 'active' as const, beatId: 'newmoon-vigil' },
      },
    });
    expect(
      runQuestHandler(
        {
          handlerId: DARKRAI_WATCH,
          ownerQuestId: DARKRAI,
          snapshot: watchSnapshot,
          facts: conditionFactsFromSave(watchSnapshot),
          interactionId: 'darkrai-watch-fire-1',
        },
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        [watchDeclaration],
      ),
    ).toMatchObject({ ok: false, reason: 'undeclared-flag-write' });

    const fearDeclaration: QuestHandlerDeclaration = {
      id: DARKRAI_FEAR,
      scope: DARKRAI,
      milestone: 'M3',
      allowedFlagWrites: [
        'mythical.darkrai.fear-faced',
        'mythical.darkrai.nightmare-lifted',
      ],
      allowedEffectKinds: ['choose'],
    };
    const fearSnapshot = gameSnapshot({
      flags: ['mythical.darkrai.dream-door-open', ...DARKRAI_WATCH_HELD],
      quests: {
        [DARKRAI]: { status: 'active' as const, beatId: 'dreamers-fear' },
      },
    });
    expect(
      runQuestHandler(
        {
          handlerId: DARKRAI_FEAR,
          ownerQuestId: DARKRAI,
          snapshot: fearSnapshot,
          facts: conditionFactsFromSave(fearSnapshot),
          interactionId: 'darkrai-dreamers-fear',
        },
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        [fearDeclaration],
      ),
    ).toMatchObject({ ok: false, reason: 'undeclared-effect' });
  });
});

describe('Gen IV-D flags', () => {
  it('groups each watch-fire and each type-relief as an exclusive pair', () => {
    const groups = flagGroups();
    for (const [, heldFlag, unheldFlag] of DARKRAI_WATCH_STEPS) {
      expect(groups[heldFlag]).toBeDefined();
      expect(groups[heldFlag]).toBe(groups[unheldFlag]);
    }
    for (const type of ARCEUS_JUDGMENT_TYPES) {
      const lit = `mythical.arceus.judgment-${type}-lit`;
      const dark = `mythical.arceus.judgment-${type}-dark`;
      expect(groups[lit]).toBeDefined();
      expect(groups[lit]).toBe(groups[dark]);
    }
  });

  it('declares every world flag read by the quests and every quest flag produced', () => {
    const registry = JSON.parse(
      readFileSync(path.join(repoRoot, 'content/quests/flags.json'), 'utf8'),
    ) as { flags: { id: string; initial: boolean }[] };
    const declared = new Map(registry.flags.map((flag) => [flag.id, flag]));
    const worldFlags = [
      'world.darkrai.observatory-keeper-heard',
      'world.darkrai.newmoon-card-given',
      'world.darkrai.watch-fire.1',
      'world.darkrai.watch-fire.2',
      'world.darkrai.watch-fire.3',
      'world.darkrai.newmoon-mark-read',
      'world.shaymin.garden-keeper-heard',
      'world.shaymin.bud-examined',
      'world.shaymin.live-bud-taken',
      'world.shaymin.gratitude-bed.1',
      'world.shaymin.gratitude-bed.2',
      'world.shaymin.gratitude-bed.3',
      'world.arceus.epigrapher-heard',
      'world.arceus.broken-stanza-read',
      'world.arceus.reliefs-seen',
    ];
    const questFlags = [
      ...DARKRAI_WATCH_FLAGS,
      'mythical.darkrai.dream-door-open',
      'mythical.darkrai.fear-faced',
      'mythical.darkrai.nightmare-lifted',
      'mythical.darkrai.newmoon-room-open',
      'mythical.darkrai.sleepers-wake',
      ...SHAYMIN_THANKS_FLAGS,
      'mythical.shaymin.bloom',
      'mythical.shaymin.garden-open',
      'mythical.shaymin.air-clears',
      ...ARCEUS_STANZAS_FLAGS,
      ...ARCEUS_JUDGMENT_FLAGS,
      'mythical.arceus.antechamber-lit',
      'mythical.arceus.inner-gate-open',
      'mythical.arceus.unwritten-type',
      'mythical.arceus.hall-open',
      'mythical.arceus.testament-complete',
    ];
    for (const flagId of [...worldFlags, ...questFlags]) {
      expect(declared.has(flagId), flagId).toBe(true);
      expect(declared.get(flagId)?.initial, flagId).toBe(false);
    }
  });
});

describe('Gen IV-D beat progression', () => {
  const definitions = {
    [DARKRAI]: darkrai,
    [SHAYMIN]: shaymin,
    [ARCEUS]: arceus,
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

  it('walks Darkrai from the Moonless Terrace through the vigils to the capture', () => {
    let current = beatSeed(
      DARKRAI,
      'moonless-terrace',
      [
        'world.darkrai.observatory-keeper-heard',
        'world.darkrai.newmoon-card-given',
        'world.darkrai.watch-fire.1',
        'world.darkrai.watch-fire.2',
        'world.darkrai.watch-fire.3',
        'world.darkrai.newmoon-mark-read',
      ],
      'darkrai',
    );
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[DARKRAI]).toEqual({
      status: 'active',
      beatId: 'newmoon-vigil',
    });

    current = withFlags(result.snapshot, DARKRAI_WATCH_HELD);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[DARKRAI]).toEqual({
      status: 'active',
      beatId: 'dreamers-fear',
    });
    expect(result.snapshot.flags).toContain('mythical.darkrai.dream-door-open');

    current = withFlags(result.snapshot, ['mythical.darkrai.fear-faced']);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[DARKRAI]).toEqual({
      status: 'active',
      beatId: 'newmoon-room',
    });
    expect(result.snapshot.flags).toContain('mythical.darkrai.newmoon-room-open');

    current = withUniqueSlot(result.snapshot, 'darkrai', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[DARKRAI]).toEqual({
      status: 'complete',
      beatId: 'newmoon-room',
    });
    expect(result.snapshot.flags).toContain('mythical.darkrai.sleepers-wake');
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: DARKRAI, beatId: 'newmoon-room' },
      { type: 'quest-complete', questId: DARKRAI },
    ]);
  });

  it('walks Shaymin from the Withered Garden through the thanks to the capture', () => {
    let current = beatSeed(
      SHAYMIN,
      'withered-garden',
      [
        'world.shaymin.garden-keeper-heard',
        'world.shaymin.bud-examined',
        'world.shaymin.live-bud-taken',
        'world.shaymin.gratitude-bed.1',
        'world.shaymin.gratitude-bed.2',
        'world.shaymin.gratitude-bed.3',
      ],
      'shaymin',
    );
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[SHAYMIN]).toEqual({
      status: 'active',
      beatId: 'three-thanks',
    });

    current = withFlags(result.snapshot, SHAYMIN_PETALS);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[SHAYMIN]).toEqual({
      status: 'active',
      beatId: 'gratitude-bloom',
    });

    current = withFlags(result.snapshot, ['mythical.shaymin.bloom']);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[SHAYMIN]).toEqual({
      status: 'active',
      beatId: 'gratitude-garden',
    });
    expect(result.snapshot.flags).toContain('mythical.shaymin.garden-open');

    current = withUniqueSlot(result.snapshot, 'shaymin', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[SHAYMIN]).toEqual({
      status: 'complete',
      beatId: 'gratitude-garden',
    });
    expect(result.snapshot.flags).toContain('mythical.shaymin.air-clears');
  });

  it('walks Arceus from the Unwritten Stanza through the judgments to the capture', () => {
    let current = beatSeed(
      ARCEUS,
      'unwritten-stanza',
      [
        'world.arceus.epigrapher-heard',
        'world.arceus.broken-stanza-read',
        'world.arceus.reliefs-seen',
      ],
      'arceus',
    );
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[ARCEUS]).toEqual({
      status: 'active',
      beatId: 'six-stanzas',
    });

    current = withFlags(result.snapshot, ARCEUS_STANZAS_FLAGS);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[ARCEUS]).toEqual({
      status: 'active',
      beatId: 'seventeen-judgments',
    });
    expect(result.snapshot.flags).toContain('mythical.arceus.antechamber-lit');

    current = withFlags(result.snapshot, ARCEUS_LIT_FLAGS);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[ARCEUS]).toEqual({
      status: 'active',
      beatId: 'unwritten-type',
    });
    expect(result.snapshot.flags).toContain('mythical.arceus.inner-gate-open');

    current = withFlags(result.snapshot, ['mythical.arceus.unwritten-type']);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[ARCEUS]).toEqual({
      status: 'active',
      beatId: 'hall-of-origin',
    });
    expect(result.snapshot.flags).toContain('mythical.arceus.hall-open');

    current = withUniqueSlot(result.snapshot, 'arceus', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[ARCEUS]).toEqual({
      status: 'complete',
      beatId: 'hall-of-origin',
    });
    expect(result.snapshot.flags).toContain('mythical.arceus.testament-complete');
  });
});

describe('Gen IV-D negative validator mutations', () => {
  it('validates the real quest corpus green', () => {
    const result = runCli('validate', ['--content-dir', copyProductionContent()]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({ ok: true, scope: 'production', issues: [] });
  });

  it('emits QST-UNIQUE when Darkrai loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.darkrai.json'),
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
      'quests/mythical.darkrai.json.beats[3].effects',
    );
  });

  it('emits QST-UNIQUE when the Shaymin encounter level drifts from the lair band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.shaymin.json'),
      (value) => {
        value.uniqueEncounter.level = 15;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.shaymin.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Osric no longer discovers Darkrai', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/interactions/osric-talk.json'),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest !== 'mythical.darkrai',
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      expect.stringContaining('quests/mythical.darkrai.json.leads[0].source'),
    );
  });

  it('emits QST-LEAD when Quill no longer discovers Arceus', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/interactions/quill-talk.json'),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest !== 'mythical.arceus',
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      expect.stringContaining('quests/mythical.arceus.json.leads[0].source'),
    );
  });

  it('emits QST-HANDLER for an unregistered Arceus trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/arceus-niche-time.json',
      ),
      (value) => {
        value.handlerId = 'mythical.arceus.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/arceus-niche-time.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Arceus stanza handler stops producing its flags', () => {
    const contentDir = copyProductionContent();
    for (const [interactionId] of ARCEUS_STANZA_STEPS) {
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

  it('emits QST-GATE for a badge read in a Darkrai objective', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.darkrai.json'),
      (value) => {
        value.beats[1].objectives[0].doneWhen = {
          all: [value.beats[1].objectives[0].doneWhen, { badgeAtLeast: 1 }],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      expect.stringContaining('quests/mythical.darkrai.json.beats[1].objectives[0].doneWhen'),
    );
  });

  it('emits QST-GATE when a Shaymin objective reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.shaymin.json'),
      (value) => {
        value.beats[1].objectives[0].doneWhen = {
          all: [
            value.beats[1].objectives[0].doneWhen,
            { questStatus: 'mythical.darkrai', status: 'complete' },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      expect.stringContaining('quests/mythical.shaymin.json.beats[1].objectives[0].doneWhen'),
    );
  });
});
