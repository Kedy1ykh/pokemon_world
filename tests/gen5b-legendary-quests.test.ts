import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  advanceQuests,
  applyQuestEffects,
  conditionFactsFromSave,
  questSchema,
  replaceSaveBody,
  runQuestHandler,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  expectIssuePrefix,
  repoRoot,
  runCli,
} from './support/content-fixtures';
import { gameSnapshot } from './support/game-content';

const TORNADUS = 'legendary.tornadus';
const THUNDURUS = 'legendary.thundurus';
const RESHIRAM = 'legendary.reshiram';
const ZEKROM = 'legendary.zekrom';
const LEGENDARY_IDS = [TORNADUS, THUNDURUS, RESHIRAM, ZEKROM];
const OTHER_LEGENDARY_IDS = [
  'legendary.mewtwo',
  'mythical.diancie',
  'mythical.mew',
];
const ALL_OTHER_IDS = [...OTHER_LEGENDARY_IDS];

const TORNADUS_GALE = 'legendary.tornadus.turning-gale';
const TORNADUS_GLASS = 'legendary.tornadus.reveal-glass';
const THUNDURUS_BOLT = 'legendary.thundurus.enriching-bolt';
const THUNDURUS_GLASS = 'legendary.thundurus.reveal-glass';
const RESHIRAM_TESTIMONIES = 'legendary.reshiram.three-testimonies';
const RESHIRAM_RING = 'legendary.reshiram.ringing-testimony';
const ZEKROM_SUBSTATIONS = 'legendary.zekrom.three-substations';
const ZEKROM_DISTRICT = 'legendary.zekrom.unlit-district';

function loadQuest(fileName: string) {
  const parsed = questSchema.parse(
    JSON.parse(
      readFileSync(path.join(repoRoot, `content/quests/quests/${fileName}`), 'utf8'),
    ),
  );
  if (parsed.kind !== 'legendary-mythical') {
    throw new Error(`${fileName} must be a Legendary/Mythical quest.`);
  }
  return parsed;
}

const tornadus = loadQuest('legendary.tornadus.json');
const thundurus = loadQuest('legendary.thundurus.json');
const reshiram = loadQuest('legendary.reshiram.json');
const zekrom = loadQuest('legendary.zekrom.json');
const quests = [tornadus, thundurus, reshiram, zekrom];

const AUTH_SCENARIOS = [
  {
    quest: tornadus,
    id: TORNADUS,
    species: 'tornadus',
    title: 'The Turning Gale',
    journalLead:
      'The orchard-warden says the harvest wind has come early and cold, and the season-wheels at the field-shrine have been turning backward since. Three wheels stand over the frosted blossoms; the shrine mark says: when the wind forgets its turn, climb and turn it back.',
    beatIds: [
      'wind-out-of-season',
      'three-season-wheels',
      'turning-gale',
      'eyes-threshold',
      'eye-of-the-gale',
    ],
    beatTitles: [
      'The Wind Out of Season',
      'The Three Season-Wheels',
      'The Turning Gale',
      "The Eye's Threshold",
      'The Eye of the Gale',
    ],
    signature: TORNADUS_GALE,
    site: { lairId: 'aurora-spire-lair' },
    level: 36,
    handlerId: TORNADUS_GLASS,
    finalFlags: [
      'legendary.tornadus.false-winter-lifted',
      'legendary.tornadus.wind-vane-restored',
    ],
    discovery: undefined,
  },
  {
    quest: thundurus,
    id: THUNDURUS,
    species: 'thundurus',
    title: 'The Enriching Bolt',
    journalLead:
      "The grove-keeper says a storm has hung over the Haunted Grove since the dry-season fire, and the burnt ground grows greener while the living branches blacken. Three scorch-rings mark the grove's edge; the old mark says: the bolt that feeds must take only the dead.",
    beatIds: [
      'storm-that-stays',
      'scorch-rings',
      'enriching-bolt',
      'field-shrines-ash',
      'charred-heart',
    ],
    beatTitles: [
      'The Storm That Stays',
      'The Scorch-Rings',
      'The Enriching Bolt',
      "The Field-Shrine's Ash",
      'The Charred Heart',
    ],
    signature: THUNDURUS_BOLT,
    site: { lairId: 'haunted-grove-lair' },
    level: 14,
    handlerId: THUNDURUS_GLASS,
    finalFlags: ['legendary.thundurus.storm-cleared'],
    discovery: undefined,
  },
  {
    quest: reshiram,
    id: RESHIRAM,
    species: 'reshiram',
    title: 'The Ringing Testimony',
    journalLead:
      "The epigrapher says the court in the Tombs has not rung true since the Light Shard dimmed, and the three witness-stones still hold two accounts of the heirs' quarrel apiece. The Shard's niche is dark; the carved lintel says: truth is what the bell can bear.",
    beatIds: [
      'court-forgot-verdict',
      'three-testimonies',
      'ringing-testimony',
      'light-shards-niche',
      'hall-of-true-testimony',
    ],
    beatTitles: [
      'The Court That Forgot Its Verdict',
      'The Three Testimonies',
      'The Ringing Testimony',
      "The Light Shard's Niche",
      'The Hall of True Testimony',
    ],
    signature: RESHIRAM_RING,
    site: { lairId: 'tombs-lair' },
    level: 44,
    handlerId: undefined,
    finalFlags: ['legendary.reshiram.chronicle-whole'],
    discovery: {
      beatIndex: 2,
      id: 'wayfarer-split-dragon-truth',
    },
  },
  {
    quest: zekrom,
    id: ZEKROM,
    species: 'zekrom',
    title: 'The Unlit District',
    journalLead:
      "The works' engineer says the new ideal district has stood dark since the grid began drawing too hard, and the wild fields beyond the works have gone dim. Three street-lamps stand unlit above the district; the mark over the tunnels says: an ideal that darkens the field is not yet an ideal.",
    beatIds: [
      'dark-district',
      'three-substations',
      'unlit-district',
      'dark-shard',
      'dark-dynamo',
    ],
    beatTitles: [
      'The Dark District',
      'The Three Substations',
      'The Unlit District',
      'The Dark Shard',
      'The Dark Dynamo',
    ],
    signature: ZEKROM_DISTRICT,
    site: { lairId: 'works-tunnels-lair' },
    level: 22,
    handlerId: undefined,
    finalFlags: ['legendary.zekrom.district-lit'],
    discovery: {
      beatIndex: 3,
      id: 'cinderworks-split-dragon-ideals',
    },
  },
] as const;

function loadInteractions() {
  const directory = path.join(repoRoot, 'content/quests/interactions');
  return readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(path.join(directory, name), 'utf8')));
}

const allInteractions = loadInteractions();

describe('Gen V-B authored Legendary content', () => {
  it('authors the four accepted five-beat quests with their signature beats and encounters', () => {
    for (const scenario of AUTH_SCENARIOS) {
      const { quest } = scenario;
      expect(quest).toMatchObject({
        id: scenario.id,
        kind: 'legendary-mythical',
        speciesId: scenario.species,
        title: scenario.title,
        uniqueEncounter: {
          speciesId: scenario.species,
          site: scenario.site,
          level: scenario.level,
          acquisition: 'capture',
        },
      });
      expect(quest.journal.lead).toBe(scenario.journalLead);
      expect(quest.leads.map((lead) => lead.kind).sort()).toEqual([
        'environmental',
        'social',
      ]);
      expect(quest.beats.map((beat) => beat.id)).toEqual([
        ...scenario.beatIds,
      ]);
      expect(quest.beats.map((beat) => beat.role)).toEqual([
        'lead',
        'trial',
        'trial',
        'trial',
        'confrontation',
      ]);
      expect(quest.beats.map((beat) => beat.title)).toEqual([
        ...scenario.beatTitles,
      ]);
      expect(
        quest.beats.filter((beat) => beat.signatureId !== undefined),
      ).toHaveLength(1);
      expect(quest.beats[2]?.signatureId).toBe(scenario.signature);
      const finalBeat = quest.beats[4]!;
      expect(finalBeat.objectives[0]?.doneWhen).toEqual({
        uniqueSlot: { speciesId: scenario.species, state: 'acquired' },
      });
      expect(finalBeat.effects).toEqual(
        expect.arrayContaining([
          { acquireUnique: { speciesId: scenario.species } },
          ...scenario.finalFlags.map((flag) => ({ setFlag: flag })),
        ]),
      );
      expect(quest.handlerId).toBe(scenario.handlerId);
      expect(quest.uniqueEncounter.formChoice).toBeUndefined();
      if (scenario.discovery !== undefined) {
        const discoveryBeat = quest.beats[scenario.discovery.beatIndex]!;
        expect(discoveryBeat.effects).toEqual(
          expect.arrayContaining([
            { recordDiscovery: scenario.discovery.id },
          ]),
        );
      }
    }
  });

  it('delivers the shared Reveal Glass only through the capture handlers, never as a static effect', () => {
    for (const quest of quests) {
      expect(quest.rewards ?? []).toEqual([]);
      const effects = quest.beats.flatMap((beat) => beat.effects ?? []);
      expect(
        effects.some(
          (effect) =>
            'grantItem' in effect ||
            'grantMoney' in effect ||
            'grantFieldAbility' in effect ||
            'discoverWaypoint' in effect,
        ),
      ).toBe(false);
    }
    expect(tornadus.handlerId).toBe(TORNADUS_GLASS);
    expect(thundurus.handlerId).toBe(THUNDURUS_GLASS);
    expect(reshiram.handlerId).toBeUndefined();
    expect(zekrom.handlerId).toBeUndefined();
    const grantDeclarations = PRODUCTION_QUEST_HANDLER_REGISTRY.filter(
      (declaration) =>
        declaration.allowedEffectKinds.includes('grantItem') &&
        declaration.scope !== 'world',
    );
    expect(
      grantDeclarations
        .filter((declaration) => declaration.milestone === 'M3')
        .map((declaration) => declaration.id)
        .sort(),
    ).toEqual(
      expect.arrayContaining([
        TORNADUS_GLASS,
        THUNDURUS_GLASS,
      ]),
    );
  });

  it('records the two Split Dragon journal discoveries at their designed beats', () => {
    const truth = JSON.parse(
      readFileSync(
        path.join(
          repoRoot,
          'content/quests/discoveries/wayfarer-split-dragon-truth.json',
        ),
        'utf8',
      ),
    );
    const ideals = JSON.parse(
      readFileSync(
        path.join(
          repoRoot,
          'content/quests/discoveries/cinderworks-split-dragon-ideals.json',
        ),
        'utf8',
      ),
    );
    expect(truth).toMatchObject({
      id: 'wayfarer-split-dragon-truth',
      title: "The Split Dragon: The Elder's Truth",
      site: { zoneId: 'wayfarer', subAreaId: 'tombs' },
    });
    expect(ideals).toMatchObject({
      id: 'cinderworks-split-dragon-ideals',
      title: "The Split Dragon: The Younger's Ideals",
      site: { zoneId: 'cinderworks', subAreaId: 'steamheart' },
    });
    for (const [questId, discoveryId] of [
      [RESHIRAM, 'wayfarer-split-dragon-truth'],
      [ZEKROM, 'cinderworks-split-dragon-ideals'],
    ] as const) {
      const quest = quests.find((candidate) => candidate.id === questId)!;
      expect(
        quest.beats.some((beat) =>
          (beat.effects ?? []).some(
            (effect) =>
              'recordDiscovery' in effect &&
              effect.recordDiscovery === discoveryId,
          ),
        ),
      ).toBe(true);
    }
  });

  it('uses only its own facts in progression and never gates on badges, completion marks, or another quest', () => {
    const conditions = JSON.stringify(
      quests.flatMap((quest) => [
        quest.leads.map((lead) => lead.condition ?? null),
        quest.beats.map((beat) => ({
          objectives: beat.objectives.map((objective) => objective.doneWhen),
          completeWhen: beat.completeWhen ?? null,
        })),
      ]),
    );
    expect(conditions).not.toContain('badgeAtLeast');
    expect(conditions).not.toContain('"badge"');
    expect(conditions).not.toContain('completionMark');
    expect(conditions).not.toContain('questStatus');
    for (const quest of quests) {
      const reads = quest.beats
        .flatMap((beat) =>
          beat.objectives.map((objective) => objective.doneWhen),
        )
        .filter((condition) => JSON.stringify(condition).includes('uniqueSlot'));
      expect(reads).toEqual([
        { uniqueSlot: { speciesId: quest.speciesId, state: 'acquired' } },
      ]);
      const related = allInteractions.filter((interaction) =>
        JSON.stringify(interaction).includes(quest.id),
      );
      const blob = JSON.stringify({ quest, interactions: related });
      for (const other of [
        ...LEGENDARY_IDS.filter((id) => id !== quest.id),
        ...ALL_OTHER_IDS,
      ]) {
        expect(blob).not.toContain(other);
      }
    }
  });
});

describe('Gen V-B code-owned handlers', () => {
  const expectedDeclarations = [
    {
      id: TORNADUS_GALE,
      questId: TORNADUS,
      kinds: ['setFlag', 'choose'],
      flags: [
        'legendary.tornadus.wheel-thaw-turned',
        'legendary.tornadus.wheel-sun-turned',
        'legendary.tornadus.wheel-frost-turned',
        'legendary.tornadus.gale-thaw-held',
        'legendary.tornadus.gale-thaw-unheld',
        'legendary.tornadus.gale-sun-held',
        'legendary.tornadus.gale-sun-unheld',
        'legendary.tornadus.gale-frost-held',
        'legendary.tornadus.gale-frost-unheld',
        'legendary.tornadus.lock-thaw-held',
        'legendary.tornadus.lock-thaw-unheld',
        'legendary.tornadus.lock-sun-held',
        'legendary.tornadus.lock-sun-unheld',
        'legendary.tornadus.lock-frost-held',
        'legendary.tornadus.lock-frost-unheld',
      ],
    },
    {
      id: TORNADUS_GLASS,
      questId: TORNADUS,
      kinds: ['grantItem'],
      flags: [],
    },
    {
      id: THUNDURUS_BOLT,
      questId: THUNDURUS,
      kinds: ['setFlag', 'choose'],
      flags: [
        'legendary.thundurus.dead-target-1',
        'legendary.thundurus.dead-target-2',
        'legendary.thundurus.dead-target-3',
        'legendary.thundurus.bolt-1-held',
        'legendary.thundurus.bolt-1-unheld',
        'legendary.thundurus.bolt-2-held',
        'legendary.thundurus.bolt-2-unheld',
        'legendary.thundurus.bolt-3-held',
        'legendary.thundurus.bolt-3-unheld',
        'legendary.thundurus.ash-bowl-filled',
      ],
    },
    {
      id: THUNDURUS_GLASS,
      questId: THUNDURUS,
      kinds: ['grantItem'],
      flags: [],
    },
    {
      id: RESHIRAM_TESTIMONIES,
      questId: RESHIRAM,
      kinds: ['choose'],
      flags: [
        'legendary.reshiram.testimony-1-held',
        'legendary.reshiram.testimony-1-unheld',
        'legendary.reshiram.testimony-2-held',
        'legendary.reshiram.testimony-2-unheld',
        'legendary.reshiram.testimony-3-held',
        'legendary.reshiram.testimony-3-unheld',
      ],
    },
    {
      id: RESHIRAM_RING,
      questId: RESHIRAM,
      kinds: ['choose'],
      flags: [
        'legendary.reshiram.ring-1-held',
        'legendary.reshiram.ring-1-unheld',
        'legendary.reshiram.ring-2-held',
        'legendary.reshiram.ring-2-unheld',
        'legendary.reshiram.ring-3-held',
        'legendary.reshiram.ring-3-unheld',
        'legendary.reshiram.niche-set',
        'legendary.reshiram.niche-reset',
      ],
    },
    {
      id: ZEKROM_SUBSTATIONS,
      questId: ZEKROM,
      kinds: ['choose'],
      flags: [
        'legendary.zekrom.substation-city-balanced',
        'legendary.zekrom.substation-city-unbalanced',
        'legendary.zekrom.substation-works-balanced',
        'legendary.zekrom.substation-works-unbalanced',
        'legendary.zekrom.substation-field-balanced',
        'legendary.zekrom.substation-field-unbalanced',
      ],
    },
    {
      id: ZEKROM_DISTRICT,
      questId: ZEKROM,
      kinds: ['choose', 'setFlag'],
      flags: [
        'legendary.zekrom.route-1-held',
        'legendary.zekrom.route-1-unheld',
        'legendary.zekrom.route-2-held',
        'legendary.zekrom.route-2-unheld',
        'legendary.zekrom.route-3-held',
        'legendary.zekrom.route-3-unheld',
        'legendary.zekrom.niche-set',
      ],
    },
  ] as const;

  it('declares and implements every species handler with scoped writes', () => {
    for (const expected of expectedDeclarations) {
      const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === expected.id,
      );
      expect(declaration).toMatchObject({
        scope: expected.questId,
        milestone: 'M3',
        allowedEffectKinds: [...expected.kinds],
      });
      expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
        [...expected.flags].sort(),
      );
      expect(
        typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[expected.id],
      ).toBe('function');
    }
    const scopes = new Set(
      PRODUCTION_QUEST_HANDLER_REGISTRY.filter(
        (declaration) => declaration.milestone === 'M3',
      ).map((declaration) => declaration.scope),
    );
    for (const questId of LEGENDARY_IDS) {
      expect(scopes.has(questId)).toBe(true);
    }
  });

  it('turns the Tornadus wheels, then orders the gale vanes and the Eye locks', () => {
    for (const [interactionId, flag] of [
      ['tornadus-wheel-thaw', 'legendary.tornadus.wheel-thaw-turned'],
      ['tornadus-wheel-sun', 'legendary.tornadus.wheel-sun-turned'],
      ['tornadus-wheel-frost', 'legendary.tornadus.wheel-frost-turned'],
    ] as const) {
      expect(
        trialResult(TORNADUS_GALE, TORNADUS, [], interactionId),
      ).toMatchObject({ ok: true, effects: [{ setFlag: flag }] });
    }
    for (const [prefix, interactionNames, heldSuffixes] of [
      [
        'legendary.tornadus.gale',
        ['tornadus-gale-thaw', 'tornadus-gale-sun', 'tornadus-gale-frost'],
        ['thaw', 'sun', 'frost'],
      ],
      [
        'legendary.tornadus.lock',
        ['tornadus-lock-thaw', 'tornadus-lock-sun', 'tornadus-lock-frost'],
        ['thaw', 'sun', 'frost'],
      ],
    ] as const) {
      let flags: string[] = [];
      for (let index = 0; index < interactionNames.length; index += 1) {
        const heldFlag = `${prefix}-${heldSuffixes[index]}-held`;
        expect(
          trialResult(
            TORNADUS_GALE,
            TORNADUS,
            flags,
            interactionNames[index]!,
          ),
        ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
        flags = [...flags, heldFlag];
      }
      // Attempting the second step first resets it because the first is not held.
      expect(
        trialResult(TORNADUS_GALE, TORNADUS, [], interactionNames[1]!),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `${prefix}-${heldSuffixes[1]}-unheld` }],
      });
      // Returning to an earlier step after a later one is held resets it.
      expect(
        trialResult(
          TORNADUS_GALE,
          TORNADUS,
          flags,
          interactionNames[0]!,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `${prefix}-${heldSuffixes[0]}-unheld` }],
      });
    }
  });

  it('marks Thundurus dead heartwood, then draws each bolt only into a marked target', () => {
    for (const [interactionId, flag] of [
      ['thundurus-mark-1', 'legendary.thundurus.dead-target-1'],
      ['thundurus-mark-2', 'legendary.thundurus.dead-target-2'],
      ['thundurus-mark-3', 'legendary.thundurus.dead-target-3'],
    ] as const) {
      expect(
        trialResult(THUNDURUS_BOLT, THUNDURUS, [], interactionId),
      ).toMatchObject({ ok: true, effects: [{ setFlag: flag }] });
    }
    for (let index = 1; index <= 3; index += 1) {
      expect(
        trialResult(
          THUNDURUS_BOLT,
          THUNDURUS,
          [],
          `thundurus-bolt-${index}`,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `legendary.thundurus.bolt-${index}-unheld` }],
      });
      expect(
        trialResult(
          THUNDURUS_BOLT,
          THUNDURUS,
          [`legendary.thundurus.dead-target-${index}`],
          `thundurus-bolt-${index}`,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `legendary.thundurus.bolt-${index}-held` }],
      });
    }
    expect(
      trialResult(THUNDURUS_BOLT, THUNDURUS, [], 'thundurus-ash-bowl'),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'legendary.thundurus.ash-bowl-filled' }],
    });
  });

  it('resolves Reshiram witness-stones only from their clues and orders the testimony rings', () => {
    const clues = [
      ['reshiram-witness-stone-1', 'world.reshiram.clue-banner-read', '1'],
      ['reshiram-witness-stone-2', 'world.reshiram.clue-seal-read', '2'],
      ['reshiram-witness-stone-3', 'world.reshiram.clue-tally-read', '3'],
    ] as const;
    for (const [interactionId, clueFlag, index] of clues) {
      expect(
        trialResult(
          RESHIRAM_TESTIMONIES,
          RESHIRAM,
          [],
          interactionId,
        ),
      ).toMatchObject({
        ok: true,
        effects: [
          { choose: `legendary.reshiram.testimony-${index}-unheld` },
        ],
      });
      expect(
        trialResult(
          RESHIRAM_TESTIMONIES,
          RESHIRAM,
          [clueFlag],
          interactionId,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `legendary.reshiram.testimony-${index}-held` }],
      });
    }
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of [
      ['reshiram-ring-1', 'legendary.reshiram.ring-1-held'],
      ['reshiram-ring-2', 'legendary.reshiram.ring-2-held'],
      ['reshiram-ring-3', 'legendary.reshiram.ring-3-held'],
    ] as const) {
      expect(
        trialResult(RESHIRAM_RING, RESHIRAM, flags, interactionId),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    expect(
      trialResult(RESHIRAM_RING, RESHIRAM, [], 'reshiram-ring-2'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.reshiram.ring-2-unheld' }],
    });
    expect(
      trialResult(RESHIRAM_RING, RESHIRAM, [], 'reshiram-niche-truth'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.reshiram.niche-set' }],
    });
    expect(
      trialResult(RESHIRAM_RING, RESHIRAM, [], 'reshiram-niche-ideals'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.reshiram.niche-reset' }],
    });
  });

  it('sets Zekrom substations to balanced or greedy feeds and orders the three routes', () => {
    for (const [substation, expectedBalanced, expectedGreedy] of [
      [
        'city',
        'legendary.zekrom.substation-city-balanced',
        'legendary.zekrom.substation-city-unbalanced',
      ],
      [
        'works',
        'legendary.zekrom.substation-works-balanced',
        'legendary.zekrom.substation-works-unbalanced',
      ],
      [
        'field',
        'legendary.zekrom.substation-field-balanced',
        'legendary.zekrom.substation-field-unbalanced',
      ],
    ] as const) {
      expect(
        trialResult(
          ZEKROM_SUBSTATIONS,
          ZEKROM,
          [],
          `zekrom-substation-${substation}-balanced`,
        ),
      ).toMatchObject({ ok: true, effects: [{ choose: expectedBalanced }] });
      expect(
        trialResult(
          ZEKROM_SUBSTATIONS,
          ZEKROM,
          [],
          `zekrom-substation-${substation}-greedy`,
        ),
      ).toMatchObject({ ok: true, effects: [{ choose: expectedGreedy }] });
    }
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of [
      ['zekrom-route-1', 'legendary.zekrom.route-1-held'],
      ['zekrom-route-2', 'legendary.zekrom.route-2-held'],
      ['zekrom-route-3', 'legendary.zekrom.route-3-held'],
    ] as const) {
      expect(
        trialResult(ZEKROM_DISTRICT, ZEKROM, flags, interactionId),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    expect(
      trialResult(ZEKROM_DISTRICT, ZEKROM, [], 'zekrom-route-2'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.zekrom.route-2-unheld' }],
    });
    expect(
      trialResult(ZEKROM_DISTRICT, ZEKROM, [], 'zekrom-dynamo-niche'),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'legendary.zekrom.niche-set' }],
    });
  });

  it('grants the single Reveal Glass only while the bag owns none', () => {
    const empty = gameSnapshot();
    const owned = gameSnapshot({
      bag: {
        items: [{ itemId: 'reveal-glass', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    for (const [handlerId, questId] of [
      [TORNADUS_GLASS, TORNADUS],
      [THUNDURUS_GLASS, THUNDURUS],
    ] as const) {
      expect(
        runQuestSnapshot(handlerId, questId, empty),
      ).toMatchObject({
        ok: true,
        effects: [{ grantItem: { itemId: 'reveal-glass', quantity: 1 } }],
      });
      expect(runQuestSnapshot(handlerId, questId, owned)).toMatchObject({
        ok: true,
        effects: [],
      });
    }
  });

  it('rejects every handler invocation with the wrong quest scope', () => {
    const snapshot = gameSnapshot();
    for (const handlerId of [
      TORNADUS_GALE,
      TORNADUS_GLASS,
      THUNDURUS_BOLT,
      THUNDURUS_GLASS,
      RESHIRAM_TESTIMONIES,
      RESHIRAM_RING,
      ZEKROM_SUBSTATIONS,
      ZEKROM_DISTRICT,
    ]) {
      expect(
        runQuestHandler(
          {
            handlerId,
            ownerQuestId: 'side.orchard-second-harvest',
            snapshot,
            facts: conditionFactsFromSave(snapshot),
            interactionId: 'tornadus-wheel-thaw',
          },
          PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
          PRODUCTION_QUEST_HANDLER_REGISTRY,
        ),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    }
  });

  it('guards undeclared effect kinds and flag writes', () => {
    const declaration = {
      id: 'legendary.tornadus.test-guard',
      scope: TORNADUS,
      milestone: 'M3' as const,
      allowedFlagWrites: [],
      allowedEffectKinds: [],
    };
    const snapshot = gameSnapshot();
    const invocation = {
      handlerId: declaration.id,
      ownerQuestId: TORNADUS,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId: 'tornadus-wheel-thaw',
    };
    const implementation = () => [
      { setFlag: 'legendary.tornadus.gale-turned' as const },
    ];
    const registry = { [declaration.id]: implementation };
    expect(
      runQuestHandler(invocation, registry, [declaration]),
    ).toMatchObject({ ok: false, reason: 'undeclared-effect' });
    expect(
      runQuestHandler(invocation, registry, [
        { ...declaration, allowedEffectKinds: ['setFlag'] },
      ]),
    ).toMatchObject({ ok: false, reason: 'undeclared-flag-write' });
  });

  it('clears a held trial step through its exclusive group when a later step resets it', () => {
    const snapshot = gameSnapshot({
      flags: [
        'legendary.reshiram.ring-1-held',
        'legendary.reshiram.ring-2-held',
      ],
    });
    const applied = applyQuestEffects(
      snapshot,
      [{ choose: 'legendary.reshiram.ring-1-unheld' }],
      {
        flagGroups: {
          'legendary.reshiram.ring-1-held': 'reshiram-ring-1',
          'legendary.reshiram.ring-1-unheld': 'reshiram-ring-1',
        },
      },
    );
    if (!applied.ok) throw new Error('The reset effect did not apply.');
    expect(applied.snapshot.flags).toContain(
      'legendary.reshiram.ring-1-unheld',
    );
    expect(applied.snapshot.flags).not.toContain(
      'legendary.reshiram.ring-1-held',
    );
    expect(applied.snapshot.flags).toContain(
      'legendary.reshiram.ring-2-held',
    );
  });
});

function trialResult(
  handlerId: string,
  ownerQuestId: string,
  flags: readonly string[],
  interactionId: string,
) {
  const snapshot = gameSnapshot({ flags });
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

function runQuestSnapshot(
  handlerId: string,
  ownerQuestId: string,
  snapshot: SaveSnapshot,
) {
  return runQuestHandler(
    {
      handlerId,
      ownerQuestId,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
    },
    PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
    PRODUCTION_QUEST_HANDLER_REGISTRY,
  );
}

function withFlags(
  snapshot: SaveSnapshot,
  added: readonly string[],
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    flags: [...new Set([...snapshot.flags, ...added])],
  });
}

function withUniqueSlot(
  snapshot: SaveSnapshot,
  speciesId: string,
  state: 'acquired' | 'unacquired',
): SaveSnapshot {
  const slots = snapshot.uniqueSlots.some(
    (slot) => slot.speciesId === speciesId,
  )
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

function snapshotWithSlots(): SaveSnapshot {
  let snapshot = gameSnapshot();
  for (const speciesId of ['tornadus', 'thundurus', 'reshiram', 'zekrom']) {
    snapshot = withUniqueSlot(snapshot, speciesId, 'unacquired');
  }
  return snapshot;
}

const PROGRESSION = [
  {
    quest: tornadus,
    questId: TORNADUS,
    speciesId: 'tornadus',
    leadBeat: 'wind-out-of-season',
    seedFlags: [
      'world.tornadus.warden-heard',
      'world.tornadus.wheels-read',
      'world.tornadus.shrine-mark-read',
    ],
    steps: [
      {
        add: [],
        nextBeat: 'three-season-wheels',
        adds: [],
      },
      {
        add: [
          'legendary.tornadus.wheel-thaw-turned',
          'legendary.tornadus.wheel-sun-turned',
          'legendary.tornadus.wheel-frost-turned',
        ],
        nextBeat: 'turning-gale',
        adds: [],
      },
      {
        add: [
          'legendary.tornadus.gale-thaw-held',
          'legendary.tornadus.gale-sun-held',
          'legendary.tornadus.gale-frost-held',
        ],
        nextBeat: 'eyes-threshold',
        adds: ['legendary.tornadus.gale-turned'],
      },
      {
        add: [
          'legendary.tornadus.lock-thaw-held',
          'legendary.tornadus.lock-sun-held',
          'legendary.tornadus.lock-frost-held',
        ],
        nextBeat: 'eye-of-the-gale',
        adds: ['legendary.tornadus.eye-open'],
      },
    ],
    finalFlags: [
      'legendary.tornadus.false-winter-lifted',
      'legendary.tornadus.wind-vane-restored',
    ],
  },
  {
    quest: thundurus,
    questId: THUNDURUS,
    speciesId: 'thundurus',
    leadBeat: 'storm-that-stays',
    seedFlags: [
      'world.thundurus.keeper-heard',
      'world.thundurus.scorch-rings-read',
      'world.thundurus.green-burn-read',
    ],
    steps: [
      {
        add: [
          'legendary.thundurus.dead-target-1',
          'legendary.thundurus.dead-target-2',
          'legendary.thundurus.dead-target-3',
        ],
        nextBeat: 'enriching-bolt',
        adds: [],
      },
      {
        add: [
          'legendary.thundurus.bolt-1-held',
          'legendary.thundurus.bolt-2-held',
          'legendary.thundurus.bolt-3-held',
        ],
        nextBeat: 'field-shrines-ash',
        adds: ['legendary.thundurus.outer-seal-released'],
      },
      {
        add: ['legendary.thundurus.ash-bowl-filled'],
        nextBeat: 'charred-heart',
        adds: [
          'legendary.thundurus.inner-seal-released',
          'legendary.thundurus.charred-heart-open',
        ],
      },
    ],
    finalFlags: ['legendary.thundurus.storm-cleared'],
  },
  {
    quest: reshiram,
    questId: RESHIRAM,
    speciesId: 'reshiram',
    leadBeat: 'court-forgot-verdict',
    seedFlags: [
      'world.reshiram.epigrapher-heard',
      'world.reshiram.shard-niche-read',
      'world.reshiram.witness-stones-read',
    ],
    steps: [
      {
        add: [
          'legendary.reshiram.testimony-1-held',
          'legendary.reshiram.testimony-2-held',
          'legendary.reshiram.testimony-3-held',
        ],
        nextBeat: 'ringing-testimony',
        adds: [],
      },
      {
        add: [
          'legendary.reshiram.ring-1-held',
          'legendary.reshiram.ring-2-held',
          'legendary.reshiram.ring-3-held',
        ],
        nextBeat: 'light-shards-niche',
        adds: [
          'legendary.reshiram.light-shard-relit',
          'discovery.wayfarer-split-dragon-truth',
        ],
      },
      {
        add: ['legendary.reshiram.niche-set'],
        nextBeat: 'hall-of-true-testimony',
        adds: ['legendary.reshiram.hall-open'],
      },
    ],
    finalFlags: ['legendary.reshiram.chronicle-whole'],
  },
  {
    quest: zekrom,
    questId: ZEKROM,
    speciesId: 'zekrom',
    leadBeat: 'dark-district',
    seedFlags: [
      'world.zekrom.engineer-heard',
      'world.zekrom.lamp-1-read',
      'world.zekrom.lamp-2-read',
      'world.zekrom.lamp-3-read',
      'world.zekrom.shard-niche-read',
    ],
    steps: [
      {
        add: [
          'legendary.zekrom.substation-city-balanced',
          'legendary.zekrom.substation-works-balanced',
          'legendary.zekrom.substation-field-balanced',
        ],
        nextBeat: 'unlit-district',
        adds: [],
      },
      {
        add: [
          'legendary.zekrom.route-1-held',
          'legendary.zekrom.route-2-held',
          'legendary.zekrom.route-3-held',
        ],
        nextBeat: 'dark-shard',
        adds: [
          'legendary.zekrom.streets-lit',
          'legendary.zekrom.field-lamp-steady',
        ],
      },
      {
        add: ['legendary.zekrom.niche-set'],
        nextBeat: 'dark-dynamo',
        adds: [
          'legendary.zekrom.dynamo-open',
          'discovery.cinderworks-split-dragon-ideals',
        ],
      },
    ],
    finalFlags: ['legendary.zekrom.district-lit'],
  },
] as const;

describe('Gen V-B beat progression', () => {
  function seed(
    questId: string,
    beatId: string,
    flags: readonly string[],
  ): SaveSnapshot {
    return replaceSaveBody(snapshotWithSlots(), {
      flags: [...flags],
      quests: { [questId]: { status: 'active', beatId } },
    });
  }

  for (const scenario of PROGRESSION) {
    it(`walks ${scenario.questId} beat by beat to completion`, () => {
      const definitions = { [scenario.questId]: scenario.quest };
      let current = seed(scenario.questId, scenario.leadBeat, scenario.seedFlags);
      for (const step of scenario.steps) {
        current = withFlags(current, step.add);
        const result = advanceQuests(current, {
          questDefinitions: definitions,
        });
        if (!result.ok) throw new Error(result.reason);
        current = result.snapshot;
        expect(current.quests[scenario.questId]).toEqual({
          status: 'active',
          beatId: step.nextBeat,
        });
        expect(current.flags).toEqual(
          expect.arrayContaining([...step.adds]),
        );
      }
      const finalBeat = scenario.quest.beats[4]!;
      expect(current.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: finalBeat.id,
      });

      // Without the species' own unique slot the final beat cannot complete.
      const notYet = advanceQuests(current, {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      });
      if (!notYet.ok) throw new Error(notYet.reason);
      expect(notYet.events).toEqual([]);
      expect(notYet.snapshot.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: finalBeat.id,
      });

      current = withUniqueSlot(current, scenario.speciesId, 'acquired');
      const done = advanceQuests(current, {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      });
      if (!done.ok) throw new Error(done.reason);
      expect(done.snapshot.quests[scenario.questId]).toEqual({
        status: 'complete',
        beatId: finalBeat.id,
      });
      expect(done.snapshot.flags).toEqual(
        expect.arrayContaining([...scenario.finalFlags]),
      );
      expect(done.events).toEqual([
        {
          type: 'beat-complete',
          questId: scenario.questId,
          beatId: finalBeat.id,
        },
        { type: 'quest-complete', questId: scenario.questId },
      ]);
    });
  }
});

describe('Gen V-B negative validator mutations', () => {
  afterAll(cleanupTempDirs);

  it('emits QST-UNIQUE when Reshiram loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.reshiram.json'),
      (value) => {
        value.beats[4].effects = value.beats[4].effects.filter(
          (effect: any) => effect.acquireUnique === undefined,
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.reshiram.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when the Zekrom encounter level drifts from the lair band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.zekrom.json'),
      (value) => {
        value.uniqueEncounter.level = 21;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.zekrom.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when the orchard-warden no longer discovers the Tornadus quest', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/interactions/orris-talk.json'),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest !== 'legendary.tornadus',
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.tornadus.json.leads[0].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Tornadus trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/tornadus-gale-thaw.json',
      ),
      (value) => {
        value.handlerId = 'legendary.tornadus.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/tornadus-gale-thaw.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Tornadus trial handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'tornadus-wheel-thaw',
      'tornadus-wheel-sun',
      'tornadus-wheel-frost',
      'tornadus-gale-thaw',
      'tornadus-gale-sun',
      'tornadus-gale-frost',
      'tornadus-lock-thaw',
      'tornadus-lock-sun',
      'tornadus-lock-frost',
    ]) {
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

  it('emits QST-FLAG when a quest flag is reassigned outside its owner namespace', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/flags.json'),
      (value) => {
        const flag = value.flags.find(
          (candidate: any) =>
            candidate.id === 'legendary.reshiram.hall-open',
        );
        flag.owner = 'legendary.zekrom';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      expect.stringContaining('flags.json'),
    );
  });

  it('emits QST-GATE for a badge read in a Zekrom objective', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.zekrom.json'),
      (value) => {
        value.beats[0].objectives[0].doneWhen = {
          all: [
            value.beats[0].objectives[0].doneWhen,
            { badgeAtLeast: 1 },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.zekrom.json',
    );
  });

  it('emits QST-GATE when a Reshiram objective reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.reshiram.json'),
      (value) => {
        value.beats[2].objectives[0].doneWhen = {
          all: [
            value.beats[2].objectives[0].doneWhen,
            { questStatus: 'legendary.zekrom', status: 'complete' },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.reshiram.json',
    );
  });
});
