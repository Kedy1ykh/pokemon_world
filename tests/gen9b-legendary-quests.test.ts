import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  advanceQuests,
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

const OKIDOGI = 'legendary.okidogi';
const MUNKIDORI = 'legendary.munkidori';
const FEZANDIPITI = 'legendary.fezandipiti';
const OGERPON = 'legendary.ogerpon';
const LEGENDARY_IDS = [OKIDOGI, MUNKIDORI, FEZANDIPITI, OGERPON];
const OTHER_LEGENDARY_IDS = [
  'legendary.mewtwo',
  'mythical.diancie',
  'mythical.mew',
];

const OKIDOGI_HANDLER = 'legendary.okidogi.small-dogs-paw';
const MUNKIDORI_HANDLER = 'legendary.munkidori.whispering-well';
const FEZANDIPITI_HANDLER = 'legendary.fezandipiti.flattering-glass';
const OGERPON_HANDLER = 'legendary.ogerpon.four-mask-ballad';

const OGERPON_MASKS = [
  'wellspring-mask',
  'hearthflame-mask',
  'cornerstone-mask',
] as const;

function loadQuest(fileName: string) {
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

const okidogi = loadQuest('legendary.okidogi.json');
const munkidori = loadQuest('legendary.munkidori.json');
const fezandipiti = loadQuest('legendary.fezandipiti.json');
const ogerpon = loadQuest('legendary.ogerpon.json');
const quests = [okidogi, munkidori, fezandipiti, ogerpon];

const AUTH_SCENARIOS = [
  {
    quest: okidogi,
    id: OKIDOGI,
    species: 'okidogi',
    title: "The Small Dog's Paw",
    journalLead:
      "Harborline's Loyalty Festival swears by three heroes, but the Maskwright's heir says the 'kind' hero was only ever a small, weak dog. Okidogi's statue has shifted on its plinth, the town's smallest dogs will not go near the old cemetery, and one of the festival's kind vows is not kind at all.",
    beatIds: [
      'hero-statue',
      'three-vows',
      'small-dogs-trail',
      'small-dogs-paw',
      'champions-barrow',
    ],
    beatTitles: [
      "The Hero's Statue",
      'The Three Vows',
      "The Small Dog's Trail",
      "The Small Dog's Paw",
      "The Champion's Barrow",
    ],
    signature: 'legendary.okidogi.small-dogs-paw',
    site: { lairId: 'old-cemetery-lair' },
    level: 18,
    questHandlerId: undefined,
    finalFlags: ['true-record-set', 'small-dogs-return'],
    heldByBeat: [
      [],
      ['vow-bone-held', 'vow-ribbon-held', 'vow-fire-held'],
      ['trail-followed', 'dog-fed'],
      ['paw-held'],
      [],
    ],
    beatEffects: [
      [],
      ['heroes-yard-open'],
      ['barrow-open'],
      ['inner-barrow-open', 'chain-marks-seen'],
      [],
    ],
    leadFlags: [
      'world.okidogi.heir-heard',
      'world.okidogi.vow-keeper-heard',
      'world.okidogi.statue-seam-read',
      'world.okidogi.kind-vow-read',
    ],
  },
  {
    quest: munkidori,
    id: MUNKIDORI,
    species: 'munkidori',
    title: 'The Whispering Well',
    journalLead:
      "Harborline's three fortune-tellers have started telling the same future, each for a different fee. The Maskwright's heir says the 'wise hero' Munkidori never had wisdom of his own — only a mochi-given chain. The predictions all trace back to the old Fortune-Well under the Drowned Tier.",
    beatIds: [
      'same-future',
      'three-predictions',
      'whisper-gallery',
      'whispering-well',
      'fortune-well',
    ],
    beatTitles: [
      'The Same Future',
      'The Three Predictions',
      'The Whisper-Gallery',
      'The Whispering Well',
      'The Fortune-Well',
    ],
    signature: 'legendary.munkidori.whispering-well',
    site: { lairId: 'drowned-tier-lair' },
    level: 18,
    questHandlerId: undefined,
    finalFlags: ['predictions-stop', 'well-cleared'],
    heldByBeat: [
      [],
      ['forecast-success-held', 'forecast-safety-held', 'forecast-rival-held'],
      ['mouth-1-held', 'mouth-2-held', 'mouth-3-held'],
      ['answer-success-held', 'answer-safety-held', 'answer-rival-held'],
      [],
    ],
    beatEffects: [
      [],
      ['charm-broken', 'stair-open'],
      ['inner-chamber-open'],
      ['chain-marks-seen', 'inner-shrine-open'],
      [],
    ],
    leadFlags: [
      'world.munkidori.heir-heard',
      'world.munkidori.fortune-tellers-heard',
      'world.munkidori.predictions-read',
      'world.munkidori.well-rattle-read',
    ],
  },
  {
    quest: fezandipiti,
    id: FEZANDIPITI,
    species: 'fezandipiti',
    title: 'The Flattering Glass',
    journalLead:
      "Harborline's beauty contestants keep being charmed and robbed, and a lovely song drifts out of the Sea Caves' reflecting grotto. The Maskwright's heir says the 'beautiful hero' Fezandipiti was a dull pheasant given beauty by a mochi-chain, and he cannot stop looking at his own reflection.",
    beatIds: [
      'beauty-contest',
      'three-trinkets',
      'echo-cove',
      'flattering-glass',
      'reflecting-grotto',
    ],
    beatTitles: [
      'The Beauty Contest',
      'The Three Trinkets',
      'The Echo-Cove',
      'The Flattering Glass',
      'The Reflecting Grotto',
    ],
    signature: 'legendary.fezandipiti.flattering-glass',
    site: { lairId: 'sea-caves-lair' },
    level: 18,
    questHandlerId: undefined,
    finalFlags: ['charm-broken', 'song-quieted'],
    heldByBeat: [
      [],
      ['trinket-1-held', 'trinket-2-held', 'trinket-3-held'],
      ['echo-1-held', 'echo-2-held', 'echo-3-held'],
      ['mirror-1-held', 'mirror-2-held', 'mirror-3-held'],
      [],
    ],
    beatEffects: [
      [],
      ['trinkets-returned'],
      ['mirror-path-open'],
      ['mask-niche-revealed', 'inner-grotto-open'],
      [],
    ],
    leadFlags: [
      'world.fezandipiti.heir-heard',
      'world.fezandipiti.contestant-heard',
      'world.fezandipiti.tidepools-read',
      'world.fezandipiti.song-heard',
    ],
  },
  {
    quest: ogerpon,
    id: OGERPON,
    species: 'ogerpon',
    title: 'The Four-Mask Ballad',
    journalLead:
      "The Maskwright's heir says Harborline's 'ogre' was never an ogre — the Maskwright carved four masks for a gentle creature, and the three 'heroes' stole three of them. The three stolen masks still rest behind the niche-locks of the hero-shrines, and the Teal Mask waits on the old mask-stand in the Dreaded Den.",
    beatIds: [
      'ogres-name',
      'maskwrights-rite',
      'three-stolen-masks',
      'four-mask-ballad',
      'dreaded-den',
    ],
    beatTitles: [
      "The Ogre's Name",
      "The Maskwright's Rite",
      'The Three Stolen Masks',
      'The Four-Mask Ballad',
      'The Dreaded Den',
    ],
    signature: 'legendary.ogerpon.four-mask-ballad',
    site: { lairId: 'root-caves-lair' },
    level: 14,
    questHandlerId: OGERPON_HANDLER,
    finalFlags: ['roots-green', 'true-history-rewritten'],
    heldByBeat: [
      [],
      ['key-wellspring-held', 'key-hearthflame-held', 'key-cornerstone-held'],
      ['mask-wellspring-held', 'mask-hearthflame-held', 'mask-cornerstone-held'],
      [
        'stand-wellspring-held',
        'stand-hearthflame-held',
        'stand-cornerstone-held',
        'stand-teal-held',
      ],
      [],
    ],
    beatEffects: [
      [],
      ['shrines-marked'],
      ['den-door-open'],
      ['mask-light-lit'],
      [],
    ],
    leadFlags: [
      'world.ogerpon.heir-heard',
      'world.ogerpon.ballad-read',
      'world.ogerpon.mask-stand-seen',
      'world.ogerpon.niche-cemetery-read',
      'world.ogerpon.niche-drowned-tier-read',
      'world.ogerpon.niche-sea-caves-read',
    ],
  },
];

function loadInteractions() {
  const directory = path.join(repoRoot, 'content/quests/interactions');
  return readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(path.join(directory, name), 'utf8')));
}

const allInteractions = loadInteractions();

describe('Gen IX-B authored Legendary content', () => {
  it('authors the four accepted five-beat quests with their signature beats and encounters', () => {
    for (const scenario of AUTH_SCENARIOS) {
      const { quest, species } = scenario;
      const prefix = `legendary.${species}.`;
      expect(quest).toMatchObject({
        id: scenario.id,
        kind: 'legendary-mythical',
        speciesId: species,
        title: scenario.title,
        uniqueEncounter: {
          speciesId: species,
          site: scenario.site,
          level: scenario.level,
          acquisition: 'capture',
        },
      });
      expect(quest.journal.lead).toBe(scenario.journalLead);
      expect(quest.leads.map((lead) => lead.kind)).toEqual(
        expect.arrayContaining(['social', 'environmental']),
      );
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
      expect(quest.beats[3]?.signatureId).toBe(scenario.signature);
      for (const beatIndex of [1, 2, 3] as const) {
        const beat = quest.beats[beatIndex]!;
        for (const suffix of scenario.heldByBeat[beatIndex]!) {
          expect(JSON.stringify(beat.objectives)).toContain(
            `${prefix}${suffix}`,
          );
        }
        expect(beat.effects).toEqual(
          expect.arrayContaining(
            scenario.beatEffects[beatIndex]!.map((suffix) => ({
              setFlag: `${prefix}${suffix}`,
            })),
          ),
        );
      }
      const finalBeat = quest.beats[4]!;
      expect(finalBeat.objectives[0]?.doneWhen).toEqual({
        uniqueSlot: { speciesId: species, state: 'acquired' },
      });
      expect(finalBeat.effects).toEqual(
        expect.arrayContaining([
          { acquireUnique: { speciesId: species } },
          ...scenario.finalFlags.map((suffix) => ({
            setFlag: `${prefix}${suffix}`,
          })),
        ]),
      );
      expect(quest.handlerId).toBe(scenario.questHandlerId);
      expect(quest.uniqueEncounter.formChoice).toBeUndefined();
      expect(scenario.questHandlerId).toBe(
        species === 'ogerpon' ? OGERPON_HANDLER : undefined,
      );
    }
  });

  it('delivers the three Ogerpon masks only through the capture-time handler, never as a static effect', () => {
    for (const quest of quests) {
      expect(quest.rewards ?? []).toEqual([]);
      const effects = quest.beats.flatMap((beat) => beat.effects ?? []);
      expect(
        effects.some(
          (effect) =>
            'grantItem' in effect ||
            'grantMoney' in effect ||
            'grantFieldAbility' in effect ||
            'discoverWaypoint' in effect ||
            'recordDiscovery' in effect,
        ),
      ).toBe(false);
    }
    expect(ogerpon.handlerId).toBe(OGERPON_HANDLER);
    const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
      (candidate) => candidate.id === OGERPON_HANDLER,
    );
    expect(declaration).toMatchObject({
      scope: OGERPON,
      milestone: 'M3',
      allowedEffectKinds: ['choose', 'grantItem'],
    });
    expect(
      [...(declaration?.allowedFlagWrites ?? [])].sort(),
    ).toEqual(
      [
        ...heldUnheld(OGERPON, [
          'key-wellspring',
          'key-hearthflame',
          'key-cornerstone',
          'mask-wellspring',
          'mask-hearthflame',
          'mask-cornerstone',
          'stand-wellspring',
          'stand-hearthflame',
          'stand-cornerstone',
          'stand-teal',
        ]),
      ].sort(),
    );
  });

  it('gives every quest independent social and environmental leads with discoverQuest producers', () => {
    for (const scenario of AUTH_SCENARIOS) {
      const social = scenario.quest.leads.filter(
        (lead) => lead.kind === 'social',
      );
      const environmental = scenario.quest.leads.filter(
        (lead) => lead.kind === 'environmental',
      );
      expect(social.length).toBeGreaterThanOrEqual(1);
      expect(environmental.length).toBeGreaterThanOrEqual(1);
      const socialSources = new Set(
        social.map((lead) => JSON.stringify(lead.source)),
      );
      const environmentalSources = new Set(
        environmental.map((lead) => JSON.stringify(lead.source)),
      );
      expect(
        [...socialSources].some((source) => !environmentalSources.has(source)),
      ).toBe(true);
      for (const lead of scenario.quest.leads) {
        const source = lead.source;
        if (!('interactionId' in source)) continue;
        const interaction = allInteractions.find(
          (candidate) => candidate.id === source.interactionId,
        );
        if (interaction === undefined) {
          throw new Error(`Missing lead interaction ${source.interactionId}.`);
        }
        expect(interaction.effects).toEqual(
          expect.arrayContaining([
            { discoverQuest: scenario.quest.id },
          ]),
        );
      }
      for (const flag of scenario.leadFlags) {
        const producer = allInteractions.find((interaction) =>
          (interaction.effects ?? []).some(
            (effect: { setFlag?: string }) => effect.setFlag === flag,
          ),
        );
        expect(producer, flag).toBeDefined();
      }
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
    for (const scenario of AUTH_SCENARIOS) {
      const reads = scenario.quest.beats
        .flatMap((beat) =>
          beat.objectives.map((objective) => objective.doneWhen),
        )
        .filter((condition) => JSON.stringify(condition).includes('uniqueSlot'));
      expect(reads).toEqual([
        { uniqueSlot: { speciesId: scenario.species, state: 'acquired' } },
      ]);
      // A shared discovery route (the Maskwright's heir) may name several
      // quests; discovery is not gating. Progression conditions, handler
      // wiring, and non-discovery effects must never name another quest.
      const related = allInteractions
        .filter((interaction) =>
          JSON.stringify(interaction).includes(scenario.quest.id),
        )
        .map((interaction) => ({
          id: interaction.id,
          condition: interaction.condition ?? null,
          handlerId: interaction.handlerId ?? null,
          effects: (interaction.effects ?? []).filter(
            (effect: { discoverQuest?: string }) =>
              effect.discoverQuest === undefined,
          ),
        }));
      const blob = JSON.stringify({ quest: scenario.quest, interactions: related });
      for (const other of [
        ...LEGENDARY_IDS.filter((id) => id !== scenario.quest.id),
        ...OTHER_LEGENDARY_IDS,
      ]) {
        expect(blob).not.toContain(other);
      }
    }
  });
});

function heldUnheld(questId: string, suffixes: readonly string[]): string[] {
  return suffixes.flatMap((suffix) => [
    `${questId}.${suffix}-held`,
    `${questId}.${suffix}-unheld`,
  ]);
}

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

function expectOrderedTrial(
  handlerId: string,
  questId: string,
  interactionIds: readonly string[],
  flagNames: readonly string[],
): void {
  expect(interactionIds).toHaveLength(flagNames.length);
  const held = flagNames.map((name) => `${questId}.${name}-held`);
  const reset = flagNames.map((name) => `${questId}.${name}-unheld`);
  let flags: string[] = [];
  for (let index = 0; index < interactionIds.length; index += 1) {
    expect(
      trialResult(handlerId, questId, flags, interactionIds[index]!),
    ).toMatchObject({ ok: true, effects: [{ choose: held[index] }] });
    flags = [...flags, held[index]!];
  }
  if (interactionIds.length > 1) {
    expect(
      trialResult(handlerId, questId, [], interactionIds[1]!),
    ).toMatchObject({ ok: true, effects: [{ choose: reset[1] }] });
  }
  expect(
    trialResult(handlerId, questId, flags, interactionIds[0]!),
  ).toMatchObject({ ok: true, effects: [{ choose: reset[0] }] });
}

describe('Gen IX-B code-owned handlers', () => {
  const expectedDeclarations = [
    {
      id: OKIDOGI_HANDLER,
      questId: OKIDOGI,
      kinds: ['setFlag', 'choose'],
      flags: [
        ...heldUnheld(OKIDOGI, ['vow-bone', 'vow-ribbon', 'vow-fire']),
        `${OKIDOGI}.trail-followed`,
        `${OKIDOGI}.dog-fed`,
        `${OKIDOGI}.dog-unfed`,
        `${OKIDOGI}.paw-held`,
        `${OKIDOGI}.paw-unheld`,
      ],
    },
    {
      id: MUNKIDORI_HANDLER,
      questId: MUNKIDORI,
      kinds: ['choose'],
      flags: heldUnheld(MUNKIDORI, [
        'forecast-success',
        'forecast-safety',
        'forecast-rival',
        'mouth-1',
        'mouth-2',
        'mouth-3',
        'answer-success',
        'answer-safety',
        'answer-rival',
      ]),
    },
    {
      id: FEZANDIPITI_HANDLER,
      questId: FEZANDIPITI,
      kinds: ['choose'],
      flags: heldUnheld(FEZANDIPITI, [
        'trinket-1',
        'trinket-2',
        'trinket-3',
        'echo-1',
        'echo-2',
        'echo-3',
        'mirror-1',
        'mirror-2',
        'mirror-3',
      ]),
    },
    {
      id: OGERPON_HANDLER,
      questId: OGERPON,
      kinds: ['choose', 'grantItem'],
      flags: heldUnheld(OGERPON, [
        'key-wellspring',
        'key-hearthflame',
        'key-cornerstone',
        'mask-wellspring',
        'mask-hearthflame',
        'mask-cornerstone',
        'stand-wellspring',
        'stand-hearthflame',
        'stand-cornerstone',
        'stand-teal',
      ]),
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

  it('orders the three kindness vows and finds the small dog\'s paw at the champion-stone', () => {
    expectOrderedTrial(
      OKIDOGI_HANDLER,
      OKIDOGI,
      ['okidogi-vow-bone', 'okidogi-vow-ribbon', 'okidogi-vow-fire'],
      ['vow-bone', 'vow-ribbon', 'vow-fire'],
    );
    expect(
      trialResult(OKIDOGI_HANDLER, OKIDOGI, [], 'okidogi-small-dog-echo'),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: `${OKIDOGI}.trail-followed` }],
    });
    expect(
      trialResult(OKIDOGI_HANDLER, OKIDOGI, [], 'okidogi-dog-bowl'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: `${OKIDOGI}.dog-unfed` }],
    });
    expect(
      trialResult(
        OKIDOGI_HANDLER,
        OKIDOGI,
        [`${OKIDOGI}.trail-followed`],
        'okidogi-dog-bowl',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: `${OKIDOGI}.dog-fed` }],
    });
    expect(
      trialResult(OKIDOGI_HANDLER, OKIDOGI, [], 'okidogi-paw-print'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: `${OKIDOGI}.paw-held` }],
    });
    for (const wrongMark of ['okidogi-hero-mark-1', 'okidogi-hero-mark-2']) {
      expect(
        trialResult(OKIDOGI_HANDLER, OKIDOGI, [], wrongMark),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `${OKIDOGI}.paw-unheld` }],
      });
    }
  });

  it('matches the Munkidori predictions, mouths, and whisper answers in their set order', () => {
    expectOrderedTrial(
      MUNKIDORI_HANDLER,
      MUNKIDORI,
      [
        'munkidori-forecast-success',
        'munkidori-forecast-safety',
        'munkidori-forecast-rival',
      ],
      ['forecast-success', 'forecast-safety', 'forecast-rival'],
    );
    expectOrderedTrial(
      MUNKIDORI_HANDLER,
      MUNKIDORI,
      ['munkidori-mouth-1', 'munkidori-mouth-2', 'munkidori-mouth-3'],
      ['mouth-1', 'mouth-2', 'mouth-3'],
    );
    expectOrderedTrial(
      MUNKIDORI_HANDLER,
      MUNKIDORI,
      [
        'munkidori-answer-success',
        'munkidori-answer-safety',
        'munkidori-answer-rival',
      ],
      ['answer-success', 'answer-safety', 'answer-rival'],
    );
  });

  it('returns the Fezandipiti trinkets, quiets the echoes, and turns the mirrors in order', () => {
    expectOrderedTrial(
      FEZANDIPITI_HANDLER,
      FEZANDIPITI,
      [
        'fezandipiti-tidepool-1',
        'fezandipiti-tidepool-2',
        'fezandipiti-tidepool-3',
      ],
      ['trinket-1', 'trinket-2', 'trinket-3'],
    );
    expectOrderedTrial(
      FEZANDIPITI_HANDLER,
      FEZANDIPITI,
      ['fezandipiti-echo-hole-1', 'fezandipiti-echo-hole-2', 'fezandipiti-echo-hole-3'],
      ['echo-1', 'echo-2', 'echo-3'],
    );
    expectOrderedTrial(
      FEZANDIPITI_HANDLER,
      FEZANDIPITI,
      ['fezandipiti-mirror-1', 'fezandipiti-mirror-2', 'fezandipiti-mirror-3'],
      ['mirror-1', 'mirror-2', 'mirror-3'],
    );
  });

  it('sets the Ogerpon niche-key faces, lifts the three shrine masks in ballad order, and sets the four masks', () => {
    expectOrderedTrial(
      OGERPON_HANDLER,
      OGERPON,
      [
        'ogerpon-key-wellspring',
        'ogerpon-key-hearthflame',
        'ogerpon-key-cornerstone',
      ],
      ['key-wellspring', 'key-hearthflame', 'key-cornerstone'],
    );
    expectOrderedTrial(
      OGERPON_HANDLER,
      OGERPON,
      [
        'ogerpon-niche-lock-drowned-tier',
        'ogerpon-niche-lock-sea-caves',
        'ogerpon-niche-lock-cemetery',
      ],
      ['mask-wellspring', 'mask-hearthflame', 'mask-cornerstone'],
    );
    expectOrderedTrial(
      OGERPON_HANDLER,
      OGERPON,
      [
        'ogerpon-stand-wellspring',
        'ogerpon-stand-hearthflame',
        'ogerpon-stand-cornerstone',
        'ogerpon-stand-teal',
      ],
      [
        'stand-wellspring',
        'stand-hearthflame',
        'stand-cornerstone',
        'stand-teal',
      ],
    );
  });

  it('delivers only the missing Ogerpon masks on the capture invocation', () => {
    const capture = (owned: readonly string[]) => {
      const snapshot = gameSnapshot({
        bag: {
          items: owned.map((itemId) => ({ itemId, quantity: 1 })),
          keyItems: [],
          tms: [],
        },
      });
      return runQuestHandler(
        {
          handlerId: OGERPON_HANDLER,
          ownerQuestId: OGERPON,
          snapshot,
          facts: conditionFactsFromSave(snapshot),
        },
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        PRODUCTION_QUEST_HANDLER_REGISTRY,
      );
    };
    const allMasks = OGERPON_MASKS.map((itemId) => ({
      grantItem: { itemId, quantity: 1 },
    }));
    expect(capture([])).toMatchObject({ ok: true, effects: allMasks });
    expect(capture(['wellspring-mask'])).toMatchObject({
      ok: true,
      effects: allMasks.slice(1),
    });
    expect(capture([...OGERPON_MASKS])).toMatchObject({
      ok: true,
      effects: [],
    });
    expect(
      trialResult(OGERPON_HANDLER, OGERPON, [], 'ogerpon-key-wellspring'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: `${OGERPON}.key-wellspring-held` }],
    });
  });
});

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
  for (const speciesId of ['okidogi', 'munkidori', 'fezandipiti', 'ogerpon']) {
    snapshot = withUniqueSlot(snapshot, speciesId, 'unacquired');
  }
  return snapshot;
}

const PROGRESSION = [
  {
    quest: okidogi,
    questId: OKIDOGI,
    speciesId: 'okidogi',
    leadBeat: 'hero-statue',
    seedFlags: [
      'world.okidogi.heir-heard',
      'world.okidogi.vow-keeper-heard',
      'world.okidogi.statue-seam-read',
      'world.okidogi.kind-vow-read',
    ],
    steps: [
      { add: [], nextBeat: 'three-vows', adds: [] },
      {
        add: [
          'legendary.okidogi.vow-bone-held',
          'legendary.okidogi.vow-ribbon-held',
          'legendary.okidogi.vow-fire-held',
        ],
        nextBeat: 'small-dogs-trail',
        adds: ['legendary.okidogi.heroes-yard-open'],
      },
      {
        add: ['legendary.okidogi.trail-followed', 'legendary.okidogi.dog-fed'],
        nextBeat: 'small-dogs-paw',
        adds: ['legendary.okidogi.barrow-open'],
      },
      {
        add: ['legendary.okidogi.paw-held'],
        nextBeat: 'champions-barrow',
        adds: [
          'legendary.okidogi.inner-barrow-open',
          'legendary.okidogi.chain-marks-seen',
        ],
      },
    ],
    finalFlags: [
      'legendary.okidogi.true-record-set',
      'legendary.okidogi.small-dogs-return',
    ],
  },
  {
    quest: munkidori,
    questId: MUNKIDORI,
    speciesId: 'munkidori',
    leadBeat: 'same-future',
    seedFlags: [
      'world.munkidori.heir-heard',
      'world.munkidori.fortune-tellers-heard',
      'world.munkidori.predictions-read',
      'world.munkidori.well-rattle-read',
    ],
    steps: [
      { add: [], nextBeat: 'three-predictions', adds: [] },
      {
        add: [
          'legendary.munkidori.forecast-success-held',
          'legendary.munkidori.forecast-safety-held',
          'legendary.munkidori.forecast-rival-held',
        ],
        nextBeat: 'whisper-gallery',
        adds: [
          'legendary.munkidori.charm-broken',
          'legendary.munkidori.stair-open',
        ],
      },
      {
        add: [
          'legendary.munkidori.mouth-1-held',
          'legendary.munkidori.mouth-2-held',
          'legendary.munkidori.mouth-3-held',
        ],
        nextBeat: 'whispering-well',
        adds: ['legendary.munkidori.inner-chamber-open'],
      },
      {
        add: [
          'legendary.munkidori.answer-success-held',
          'legendary.munkidori.answer-safety-held',
          'legendary.munkidori.answer-rival-held',
        ],
        nextBeat: 'fortune-well',
        adds: [
          'legendary.munkidori.chain-marks-seen',
          'legendary.munkidori.inner-shrine-open',
        ],
      },
    ],
    finalFlags: [
      'legendary.munkidori.predictions-stop',
      'legendary.munkidori.well-cleared',
    ],
  },
  {
    quest: fezandipiti,
    questId: FEZANDIPITI,
    speciesId: 'fezandipiti',
    leadBeat: 'beauty-contest',
    seedFlags: [
      'world.fezandipiti.heir-heard',
      'world.fezandipiti.contestant-heard',
      'world.fezandipiti.tidepools-read',
      'world.fezandipiti.song-heard',
    ],
    steps: [
      { add: [], nextBeat: 'three-trinkets', adds: [] },
      {
        add: [
          'legendary.fezandipiti.trinket-1-held',
          'legendary.fezandipiti.trinket-2-held',
          'legendary.fezandipiti.trinket-3-held',
        ],
        nextBeat: 'echo-cove',
        adds: ['legendary.fezandipiti.trinkets-returned'],
      },
      {
        add: [
          'legendary.fezandipiti.echo-1-held',
          'legendary.fezandipiti.echo-2-held',
          'legendary.fezandipiti.echo-3-held',
        ],
        nextBeat: 'flattering-glass',
        adds: ['legendary.fezandipiti.mirror-path-open'],
      },
      {
        add: [
          'legendary.fezandipiti.mirror-1-held',
          'legendary.fezandipiti.mirror-2-held',
          'legendary.fezandipiti.mirror-3-held',
        ],
        nextBeat: 'reflecting-grotto',
        adds: [
          'legendary.fezandipiti.mask-niche-revealed',
          'legendary.fezandipiti.inner-grotto-open',
        ],
      },
    ],
    finalFlags: [
      'legendary.fezandipiti.charm-broken',
      'legendary.fezandipiti.song-quieted',
    ],
  },
  {
    quest: ogerpon,
    questId: OGERPON,
    speciesId: 'ogerpon',
    leadBeat: 'ogres-name',
    seedFlags: [
      'world.ogerpon.heir-heard',
      'world.ogerpon.ballad-read',
      'world.ogerpon.mask-stand-seen',
      'world.ogerpon.niche-cemetery-read',
      'world.ogerpon.niche-drowned-tier-read',
      'world.ogerpon.niche-sea-caves-read',
    ],
    steps: [
      { add: [], nextBeat: 'maskwrights-rite', adds: [] },
      {
        add: [
          'legendary.ogerpon.key-wellspring-held',
          'legendary.ogerpon.key-hearthflame-held',
          'legendary.ogerpon.key-cornerstone-held',
        ],
        nextBeat: 'three-stolen-masks',
        adds: ['legendary.ogerpon.shrines-marked'],
      },
      {
        add: [
          'legendary.ogerpon.mask-wellspring-held',
          'legendary.ogerpon.mask-hearthflame-held',
          'legendary.ogerpon.mask-cornerstone-held',
        ],
        nextBeat: 'four-mask-ballad',
        adds: ['legendary.ogerpon.den-door-open'],
      },
      {
        add: [
          'legendary.ogerpon.stand-wellspring-held',
          'legendary.ogerpon.stand-hearthflame-held',
          'legendary.ogerpon.stand-cornerstone-held',
          'legendary.ogerpon.stand-teal-held',
        ],
        nextBeat: 'dreaded-den',
        adds: ['legendary.ogerpon.mask-light-lit'],
      },
    ],
    finalFlags: [
      'legendary.ogerpon.roots-green',
      'legendary.ogerpon.true-history-rewritten',
    ],
  },
];

describe('Gen IX-B beat progression', () => {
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

describe('Gen IX-B negative validator mutations', () => {
  afterAll(cleanupTempDirs);

  it('emits QST-UNIQUE when Okidogi loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.okidogi.json'),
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
      'quests/legendary.okidogi.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when the Munkidori encounter level drifts from the lair band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.munkidori.json',
      ),
      (value) => {
        value.uniqueEncounter.level = 17;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.munkidori.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when the Maskwright heir no longer discovers Okidogi', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/interactions/corwin-talk.json'),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest !== 'legendary.okidogi',
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.okidogi.json.leads[0].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Fezandipiti trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/fezandipiti-mirror-1.json',
      ),
      (value) => {
        value.handlerId = 'legendary.fezandipiti.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/fezandipiti-mirror-1.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Okidogi trial handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'okidogi-vow-bone',
      'okidogi-vow-ribbon',
      'okidogi-vow-fire',
      'okidogi-small-dog-echo',
      'okidogi-dog-bowl',
      'okidogi-hero-mark-1',
      'okidogi-hero-mark-2',
      'okidogi-paw-print',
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
            candidate.id === 'legendary.ogerpon.den-door-open',
        );
        flag.owner = 'legendary.okidogi';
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

  it('emits QST-GATE for a badge read in an Ogerpon objective', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.ogerpon.json',
      ),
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
      'quests/legendary.ogerpon.json',
    );
  });

  it('emits QST-GATE when a Fezandipiti objective reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.fezandipiti.json',
      ),
      (value) => {
        value.beats[2].objectives[0].doneWhen = {
          all: [
            value.beats[2].objectives[0].doneWhen,
            { questStatus: 'legendary.okidogi', status: 'complete' },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.fezandipiti.json',
    );
  });
});
