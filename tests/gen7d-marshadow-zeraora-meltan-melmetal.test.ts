import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MELMETAL_LIVING_FORGE_HANDLER_ID,
  MELTAN_SLUICE_BOX_HANDLER_ID,
  MARSHADOW_SHADOW_TRACE_HANDLER_ID,
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  ZERAORA_LIGHTNING_REDIRECTION_HANDLER_ID,
  acquire,
  advanceQuests,
  applyQuestEffects,
  calculateInstanceStats,
  computeItemEvolutionOffers,
  conditionFactsFromSave,
  createSaveExportEnvelope,
  defaultMoveSlotsForLevel,
  experienceForLevel,
  isTileBlocked,
  parseSaveExport,
  questSchema,
  releaseInstance,
  replaceSaveBody,
  runQuestHandler,
  serializeSaveFile,
  stepPlayer,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
  type PokemonInstance,
  type RuntimeMapRecord,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  createAppController,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadGymCatalog,
  loadQuestCatalog,
  loadWorldCatalog,
  selectJournalView,
  type AppController,
  type AudioService,
  type DialogueCatalog,
  type GymCatalog,
  type QuestCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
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
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import { SAVE_FIXTURE_PATH } from './support/save-fixture';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import {
  faceAndInteract,
  faceAndInteractDismissingTriggers,
  pathToAdjacent,
  tileBounds,
} from './support/world-navigation';

const MARSHADOW_QUEST_ID = 'mythical.marshadow';
const ZERAORA_QUEST_ID = 'mythical.zeraora';
const MELTAN_QUEST_ID = 'mythical.meltan';
const MELMETAL_QUEST_ID = 'mythical.melmetal';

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

const marshadowQuest = loadQuest('mythical.marshadow.json');
const zeraoraQuest = loadQuest('mythical.zeraora.json');
const meltanQuest = loadQuest('mythical.meltan.json');
const melmetalQuest = loadQuest('mythical.melmetal.json');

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
      ...(beat.completeWhen === undefined
        ? {}
        : { completeWhen: beat.completeWhen }),
    })),
  });
}

describe('Gen VII-D authored Mythical content', () => {
  it('authors Marshadow as four ordered beats with the Shadow Trace signature', () => {
    expect(marshadowQuest).toMatchObject({
      id: MARSHADOW_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'marshadow',
      title: 'The Shadow Trace',
      uniqueEncounter: {
        speciesId: 'marshadow',
        site: { lairId: 'haunted-grove-lair' },
        level: 14,
        acquisition: 'capture',
      },
    });
    expect(marshadowQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(marshadowQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'nettle-talk' },
      { interactionId: 'marshadow-shadow-mark-1' },
    ]);
    expect(marshadowQuest.beats.map((beat) => beat.id)).toEqual([
      'copied-moves',
      'three-shadow-stances',
      'shadow-trace',
      'shadow-ring',
    ]);
    expect(marshadowQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      marshadowQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['mythical.marshadow.shadow-trace']);
    expect(marshadowQuest.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'mythical.marshadow.shadow-ring-open' },
      ]),
    );
    expect(marshadowQuest.beats[3]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'marshadow', state: 'acquired' },
    });
    expect(marshadowQuest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'marshadow' } },
        { setFlag: 'mythical.marshadow.moves-returned' },
      ]),
    );
    expect(marshadowQuest.uniqueEncounter.formChoice).toBeUndefined();
  });

  it('authors Zeraora as four ordered beats with the Lightning Redirection signature', () => {
    expect(zeraoraQuest).toMatchObject({
      id: ZERAORA_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'zeraora',
      title: 'The Lightning Redirection',
      uniqueEncounter: {
        speciesId: 'zeraora',
        site: { lairId: 'first-marker-lair' },
        level: 50,
        acquisition: 'capture',
      },
    });
    expect(zeraoraQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'storm-warden-talk' },
      { interactionId: 'zeraora-charred-edge' },
    ]);
    expect(zeraoraQuest.beats.map((beat) => beat.id)).toEqual([
      'blamed-storm',
      'three-storm-rods',
      'lightning-redirection',
      'first-marker',
    ]);
    expect(zeraoraQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      zeraoraQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['mythical.zeraora.lightning-redirection']);
    expect(zeraoraQuest.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'mythical.zeraora.lightning-post-open' },
      ]),
    );
    expect(zeraoraQuest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'zeraora' } },
        { setFlag: 'mythical.zeraora.pass-safe' },
        { setFlag: 'mythical.zeraora.name-cleared' },
      ]),
    );
  });

  it('authors Meltan as four ordered beats with the Sluice-Box signature and the Meltan Candy', () => {
    expect(meltanQuest).toMatchObject({
      id: MELTAN_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'meltan',
      title: 'The Sluice-Box',
      uniqueEncounter: {
        speciesId: 'meltan',
        site: { lairId: 'millrace-cave-lair' },
        level: 10,
        acquisition: 'capture',
      },
    });
    expect(meltanQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'marlow-talk' },
      { interactionId: 'meltan-gnawed-iron' },
    ]);
    expect(meltanQuest.beats.map((beat) => beat.id)).toEqual([
      'vanishing-iron',
      'three-seals',
      'sluice-box',
      'sluice-box-chamber',
    ]);
    expect(meltanQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      meltanQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['mythical.meltan.sluice-box']);
    expect(meltanQuest.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'mythical.meltan.sluice-box-open' },
      ]),
    );
    expect(meltanQuest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'meltan' } },
        { grantItem: { itemId: 'meltan-candy', quantity: 1 } },
        { setFlag: 'mythical.meltan.iron-returns' },
      ]),
    );
    expect(meltanQuest.uniqueEncounter.formChoice).toBeUndefined();
  });

  it('authors Melmetal as four ordered beats with the Living Forge signature', () => {
    expect(melmetalQuest).toMatchObject({
      id: MELMETAL_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'melmetal',
      title: 'The Living Forge',
      uniqueEncounter: {
        speciesId: 'melmetal',
        site: { lairId: 'spoil-mines-lair' },
        level: 22,
        acquisition: 'capture',
      },
    });
    expect(melmetalQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'gorse-talk' },
      { interactionId: 'melmetal-cold-forge' },
    ]);
    expect(melmetalQuest.beats.map((beat) => beat.id)).toEqual([
      'cold-forge',
      'three-forge-hearts',
      'living-forge',
      'living-forge-chamber',
    ]);
    expect(melmetalQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      melmetalQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['mythical.melmetal.living-forge']);
    expect(melmetalQuest.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'mythical.melmetal.living-forge-open' },
      ]),
    );
    expect(melmetalQuest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'melmetal' } },
        { setFlag: 'mythical.melmetal.forge-relit' },
      ]),
    );
    expect(melmetalQuest.uniqueEncounter.formChoice).toBeUndefined();
  });

  it('delivers only the Meltan Candy and no forbidden reward', () => {
    for (const quest of [
      marshadowQuest,
      zeraoraQuest,
      meltanQuest,
      melmetalQuest,
    ]) {
      const effects = quest.beats.flatMap((beat) => beat.effects ?? []);
      expect(
        effects.filter((effect) => 'grantItem' in effect).map((effect) =>
          'grantItem' in effect ? effect.grantItem.itemId : null,
        ),
      ).toEqual(quest.id === MELTAN_QUEST_ID ? ['meltan-candy'] : []);
      expect(quest.rewards ?? []).toEqual([]);
      expect(quest.uniqueEncounter.formChoice).toBeUndefined();
      expect(
        effects.some(
          (effect) =>
            'grantMoney' in effect ||
            'grantFieldAbility' in effect ||
            'discoverWaypoint' in effect ||
            'choose' in effect ||
            'discoverQuest' in effect ||
            'setCompletionMark' in effect,
        ),
      ).toBe(false);
    }
  });

  it('adds the discovery effects to the existing named-cast talks instead of a new interaction', () => {
    const read = (id: string) =>
      JSON.parse(
        readFileSync(
          path.join(repoRoot, `content/quests/interactions/${id}.json`),
          'utf8',
        ),
      ) as { effects?: unknown[] };
    expect(read('nettle-talk').effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: MARSHADOW_QUEST_ID },
        { setFlag: 'world.marshadow.shadow-boxer-heard' },
      ]),
    );
    expect(read('marlow-talk').effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: MELTAN_QUEST_ID },
        { setFlag: 'world.meltan.miller-heard' },
      ]),
    );
    expect(read('gorse-talk').effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: MELMETAL_QUEST_ID },
        { setFlag: 'world.melmetal.forge-master-heard' },
      ]),
    );
    const stormWardenTalk = JSON.parse(
      readFileSync(
        path.join(
          repoRoot,
          'content/quests/interactions/storm-warden-talk.json',
        ),
        'utf8',
      ),
    ) as { target: unknown; effects: unknown[] };
    expect(stormWardenTalk.target).toEqual({
      kind: 'npc',
      castId: 'storm-warden',
    });
    expect(stormWardenTalk.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: ZERAORA_QUEST_ID },
        { setFlag: 'world.zeraora.storm-warden-heard' },
      ]),
    );
  });

  it('keeps every progression condition on its own flags and its own unique slot', () => {
    const cases = [
      {
        quest: marshadowQuest,
        others: [ZERAORA_QUEST_ID, MELTAN_QUEST_ID, MELMETAL_QUEST_ID],
        species: 'marshadow',
      },
      {
        quest: zeraoraQuest,
        others: [MARSHADOW_QUEST_ID, MELTAN_QUEST_ID, MELMETAL_QUEST_ID],
        species: 'zeraora',
      },
      {
        quest: meltanQuest,
        others: [MARSHADOW_QUEST_ID, ZERAORA_QUEST_ID, MELMETAL_QUEST_ID],
        species: 'meltan',
      },
      {
        quest: melmetalQuest,
        others: [MARSHADOW_QUEST_ID, ZERAORA_QUEST_ID, MELTAN_QUEST_ID],
        species: 'melmetal',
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

const MARSHADOW_HANDLER_FLAGS: string[] = [
  ...[1, 2, 3].flatMap((n) => [
    `mythical.marshadow.stance-${n}-held`,
    `mythical.marshadow.stance-${n}-unheld`,
    `mythical.marshadow.trace-${n}-held`,
    `mythical.marshadow.trace-${n}-unheld`,
  ]),
];
const ZERAORA_HANDLER_FLAGS: string[] = [
  ...[1, 2, 3].flatMap((n) => [
    `mythical.zeraora.rod-key-${n}-held`,
    `mythical.zeraora.rod-key-${n}-unheld`,
    `mythical.zeraora.redirection-${n}-held`,
    `mythical.zeraora.redirection-${n}-unheld`,
  ]),
];
const MELTAN_HANDLER_FLAGS: string[] = [
  ...[1, 2, 3].flatMap((n) => [
    `mythical.meltan.tide-screw-${n}-held`,
    `mythical.meltan.tide-screw-${n}-unheld`,
    `mythical.meltan.seal-${n}-held`,
    `mythical.meltan.seal-${n}-unheld`,
  ]),
];
const MELMETAL_HANDLER_FLAGS: string[] = [
  ...[1, 2, 3].flatMap((n) => [
    `mythical.melmetal.heart-${n}-held`,
    `mythical.melmetal.heart-${n}-unheld`,
    `mythical.melmetal.forge-${n}-held`,
    `mythical.melmetal.forge-${n}-unheld`,
  ]),
];

describe('Gen VII-D code-owned handlers', () => {
  it('declares and implements every species handler with scoped writes', () => {
    const expectedDeclarations: {
      id: string;
      questId: string;
      kinds: string[];
      flags: string[];
      interactions: string[];
    }[] = [
      {
        id: MARSHADOW_SHADOW_TRACE_HANDLER_ID,
        questId: MARSHADOW_QUEST_ID,
        kinds: ['choose'],
        flags: MARSHADOW_HANDLER_FLAGS,
        interactions: [
          'marshadow-stance-1',
          'marshadow-stance-2',
          'marshadow-stance-3',
          'marshadow-trace-1',
          'marshadow-trace-2',
          'marshadow-trace-3',
        ],
      },
      {
        id: ZERAORA_LIGHTNING_REDIRECTION_HANDLER_ID,
        questId: ZERAORA_QUEST_ID,
        kinds: ['choose'],
        flags: ZERAORA_HANDLER_FLAGS,
        interactions: [
          'zeraora-rod-key-1',
          'zeraora-rod-key-2',
          'zeraora-rod-key-3',
          'zeraora-raise-rod-1',
          'zeraora-raise-rod-2',
          'zeraora-raise-rod-3',
        ],
      },
      {
        id: MELTAN_SLUICE_BOX_HANDLER_ID,
        questId: MELTAN_QUEST_ID,
        kinds: ['choose'],
        flags: MELTAN_HANDLER_FLAGS,
        interactions: [
          'meltan-tide-screw-1',
          'meltan-tide-screw-2',
          'meltan-tide-screw-3',
          'meltan-seal-key-1',
          'meltan-seal-key-2',
          'meltan-seal-key-3',
        ],
      },
      {
        id: MELMETAL_LIVING_FORGE_HANDLER_ID,
        questId: MELMETAL_QUEST_ID,
        kinds: ['choose'],
        flags: MELMETAL_HANDLER_FLAGS,
        interactions: [
          'melmetal-seam-1',
          'melmetal-seam-2',
          'melmetal-seam-3',
          'melmetal-forge-heart-1',
          'melmetal-forge-heart-2',
          'melmetal-forge-heart-3',
        ],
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
    const scopes = new Set(
      PRODUCTION_QUEST_HANDLER_REGISTRY.filter(
        (declaration) => declaration.milestone === 'M3',
      ).map((declaration) => declaration.scope),
    );
    expect(scopes.has(MARSHADOW_QUEST_ID)).toBe(true);
    expect(scopes.has(ZERAORA_QUEST_ID)).toBe(true);
    expect(scopes.has(MELTAN_QUEST_ID)).toBe(true);
    expect(scopes.has(MELMETAL_QUEST_ID)).toBe(true);
  });

  it('traces Marshadow\'s stances and shadow trace in order and resets the whole ring on a wrong stance', () => {
    for (const [prefix, label] of [
      ['stance', 'stance'],
      ['trace', 'trace'],
    ] as const) {
      let held: string[] = [];
      for (const n of [1, 2, 3]) {
        expect(
          trialResult(
            MARSHADOW_SHADOW_TRACE_HANDLER_ID,
            MARSHADOW_QUEST_ID,
            held,
            `marshadow-${prefix}-${n}`,
          ),
        ).toMatchObject({
          ok: true,
          effects: [{ choose: `mythical.marshadow.${label}-${n}-held` }],
        });
        held = [...held, `mythical.marshadow.${label}-${n}-held`];
      }
      const wrong = trialResult(
        MARSHADOW_SHADOW_TRACE_HANDLER_ID,
        MARSHADOW_QUEST_ID,
        [],
        `marshadow-${prefix}-2`,
      );
      expect(wrong).toMatchObject({ ok: true });
      if (wrong.ok) {
        expect(wrong.effects).toHaveLength(3);
        expect(
          wrong.effects.every(
            (effect) =>
              'choose' in effect && effect.choose.endsWith('-unheld'),
          ),
        ).toBe(true);
      }
    }
    expect(
      trialResult(
        MARSHADOW_SHADOW_TRACE_HANDLER_ID,
        MARSHADOW_QUEST_ID,
        [],
        'marshadow-unknown-stance',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('sets Zeraora\'s rod keys and redirection in order, resetting only the wrong rod', () => {
    for (const [prefix, flagPrefix] of [
      ['rod-key', 'rod-key'],
      ['raise-rod', 'redirection'],
    ] as const) {
      let held: string[] = [];
      for (const n of [1, 2, 3]) {
        expect(
          trialResult(
            ZERAORA_LIGHTNING_REDIRECTION_HANDLER_ID,
            ZERAORA_QUEST_ID,
            held,
            `zeraora-${prefix}-${n}`,
          ),
        ).toMatchObject({
          ok: true,
          effects: [{ choose: `mythical.zeraora.${flagPrefix}-${n}-held` }],
        });
        held = [...held, `mythical.zeraora.${flagPrefix}-${n}-held`];
      }
      expect(
        trialResult(
          ZERAORA_LIGHTNING_REDIRECTION_HANDLER_ID,
          ZERAORA_QUEST_ID,
          [],
          `zeraora-${prefix}-2`,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `mythical.zeraora.${flagPrefix}-2-unheld` }],
      });
      expect(
        trialResult(
          ZERAORA_LIGHTNING_REDIRECTION_HANDLER_ID,
          ZERAORA_QUEST_ID,
          held,
          `zeraora-${prefix}-1`,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `mythical.zeraora.${flagPrefix}-1-unheld` }],
      });
    }
    expect(
      trialResult(
        ZERAORA_LIGHTNING_REDIRECTION_HANDLER_ID,
        ZERAORA_QUEST_ID,
        [],
        'zeraora-unknown-rod',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('turns Meltan\'s tide-screws and seal-keys in order, resetting only the wrong key', () => {
    for (const [prefix, flagPrefix] of [
      ['tide-screw', 'tide-screw'],
      ['seal-key', 'seal'],
    ] as const) {
      let held: string[] = [];
      for (const n of [1, 2, 3]) {
        expect(
          trialResult(
            MELTAN_SLUICE_BOX_HANDLER_ID,
            MELTAN_QUEST_ID,
            held,
            `meltan-${prefix}-${n}`,
          ),
        ).toMatchObject({
          ok: true,
          effects: [{ choose: `mythical.meltan.${flagPrefix}-${n}-held` }],
        });
        held = [...held, `mythical.meltan.${flagPrefix}-${n}-held`];
      }
      expect(
        trialResult(
          MELTAN_SLUICE_BOX_HANDLER_ID,
          MELTAN_QUEST_ID,
          [],
          `meltan-${prefix}-3`,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `mythical.meltan.${flagPrefix}-3-unheld` }],
      });
    }
    expect(
      trialResult(
        MELTAN_SLUICE_BOX_HANDLER_ID,
        MELTAN_QUEST_ID,
        [],
        'meltan-unknown-screw',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('sets Melmetal\'s forge-hearts and living forge in order, resetting only the wrong seam', () => {
    for (const [prefix, flagPrefix] of [
      ['seam', 'heart'],
      ['forge-heart', 'forge'],
    ] as const) {
      let held: string[] = [];
      for (const n of [1, 2, 3]) {
        expect(
          trialResult(
            MELMETAL_LIVING_FORGE_HANDLER_ID,
            MELMETAL_QUEST_ID,
            held,
            `melmetal-${prefix}-${n}`,
          ),
        ).toMatchObject({
          ok: true,
          effects: [{ choose: `mythical.melmetal.${flagPrefix}-${n}-held` }],
        });
        held = [...held, `mythical.melmetal.${flagPrefix}-${n}-held`];
      }
      expect(
        trialResult(
          MELMETAL_LIVING_FORGE_HANDLER_ID,
          MELMETAL_QUEST_ID,
          [],
          `melmetal-${prefix}-2`,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `mythical.melmetal.${flagPrefix}-2-unheld` }],
      });
    }
    expect(
      trialResult(
        MELMETAL_LIVING_FORGE_HANDLER_ID,
        MELMETAL_QUEST_ID,
        [],
        'melmetal-unknown-seam',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('rejects a handler invocation with the wrong quest scope', () => {
    const snapshot = gameSnapshot();
    for (const [handlerId, interactionId] of [
      [MARSHADOW_SHADOW_TRACE_HANDLER_ID, 'marshadow-stance-1'],
      [ZERAORA_LIGHTNING_REDIRECTION_HANDLER_ID, 'zeraora-rod-key-1'],
      [MELTAN_SLUICE_BOX_HANDLER_ID, 'meltan-tide-screw-1'],
      [MELMETAL_LIVING_FORGE_HANDLER_ID, 'melmetal-seam-1'],
    ] as const) {
      expect(
        runQuestHandler(
          {
            handlerId,
            ownerQuestId: 'side.orchard-second-harvest',
            snapshot,
            facts: conditionFactsFromSave(snapshot),
            interactionId,
          },
          PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
          PRODUCTION_QUEST_HANDLER_REGISTRY,
        ),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    }
  });

  it('guards undeclared effect kinds and flag writes', () => {
    const declaration = {
      id: 'mythical.marshadow.test-guard',
      scope: MARSHADOW_QUEST_ID,
      milestone: 'M3' as const,
      allowedFlagWrites: [],
      allowedEffectKinds: [],
    };
    const snapshot = gameSnapshot();
    const invocation = {
      handlerId: declaration.id,
      ownerQuestId: MARSHADOW_QUEST_ID,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId: 'marshadow-stance-1',
    };
    const implementation = () => [
      { choose: 'mythical.marshadow.stance-1-held' as const },
    ];
    const registry = { [declaration.id]: implementation };
    expect(runQuestHandler(invocation, registry, [declaration])).toMatchObject({
      ok: false,
      reason: 'undeclared-effect',
    });
    expect(
      runQuestHandler(invocation, registry, [
        { ...declaration, allowedEffectKinds: ['choose'] },
      ]),
    ).toMatchObject({ ok: false, reason: 'undeclared-flag-write' });
  });
});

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

describe('Gen VII-D beat progression', () => {
  const definitions = {
    [MARSHADOW_QUEST_ID]: marshadowQuest,
    [ZERAORA_QUEST_ID]: zeraoraQuest,
    [MELTAN_QUEST_ID]: meltanQuest,
    [MELMETAL_QUEST_ID]: melmetalQuest,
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

  function walk(
    questId: string,
    speciesId: string,
    beats: readonly {
      readonly id: string;
      readonly flags: readonly string[];
      readonly expectFlags?: readonly string[];
      readonly next: string | null;
    }[],
  ): SaveSnapshot {
    let current = beatSeed(questId, beats[0]!.id, beats[0]!.flags, speciesId);
    for (let index = 0; index < beats.length; index += 1) {
      const beat = beats[index]!;
      const next = beats[index + 1];
      if (index > 0) current = withFlags(current, beat.flags);
      if (next === undefined || next === null) {
        current = withUniqueSlot(current, speciesId, 'acquired');
      }
      const result = advanceQuests(current, {
        questDefinitions: definitions,
        acquireUnique: (snapshot: SaveSnapshot) => snapshot,
      });
      if (!result.ok) throw new Error(result.reason);
      current = result.snapshot;
      if (next === undefined || next === null) {
        expect(current.quests[questId]).toEqual({
          status: 'complete',
          beatId: beat.id,
        });
      } else {
        expect(current.quests[questId]).toEqual({
          status: 'active',
          beatId: next.id,
        });
      }
      if (beat.expectFlags !== undefined) {
        expect(current.flags).toEqual(
          expect.arrayContaining([...beat.expectFlags]),
        );
      }
    }
    return current;
  }

  it('walks Marshadow from the copied moves through the stance trial to the Shadow Ring capture', () => {
    const final = walk(MARSHADOW_QUEST_ID, 'marshadow', [
      {
        id: 'copied-moves',
        flags: [
          'world.marshadow.shadow-boxer-heard',
          'world.marshadow.shadow-mark-1-read',
          'world.marshadow.shadow-mark-2-read',
          'world.marshadow.shadow-mark-3-read',
          'world.marshadow.shadow-ring-read',
        ],
        next: 'three-shadow-stances',
      },
      {
        id: 'three-shadow-stances',
        flags: [
          'mythical.marshadow.stance-1-held',
          'mythical.marshadow.stance-2-held',
          'mythical.marshadow.stance-3-held',
        ],
        next: 'shadow-trace',
      },
      {
        id: 'shadow-trace',
        flags: [
          'mythical.marshadow.trace-1-held',
          'mythical.marshadow.trace-2-held',
          'mythical.marshadow.trace-3-held',
        ],
        next: 'shadow-ring',
        expectFlags: ['mythical.marshadow.shadow-ring-open'],
      },
      {
        id: 'shadow-ring',
        flags: [],
        next: null,
        expectFlags: ['mythical.marshadow.moves-returned'],
      },
    ]);
    expect(final.bag.items).toEqual([]);
    const notYet = advanceQuests(
      beatSeed(MARSHADOW_QUEST_ID, 'shadow-ring', [], 'marshadow'),
      {
        questDefinitions: definitions,
        acquireUnique: (snapshot: SaveSnapshot) => snapshot,
      },
    );
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
  });

  it('walks Zeraora from the blamed storm through the storm-rods to the First Marker capture', () => {
    const final = walk(ZERAORA_QUEST_ID, 'zeraora', [
      {
        id: 'blamed-storm',
        flags: [
          'world.zeraora.storm-warden-heard',
          'world.zeraora.charred-edge-read',
          'world.zeraora.lightning-marks-read',
          'world.zeraora.storm-rod-1-read',
          'world.zeraora.storm-rod-2-read',
          'world.zeraora.storm-rod-3-read',
        ],
        next: 'three-storm-rods',
      },
      {
        id: 'three-storm-rods',
        flags: [
          'mythical.zeraora.rod-key-1-held',
          'mythical.zeraora.rod-key-2-held',
          'mythical.zeraora.rod-key-3-held',
        ],
        next: 'lightning-redirection',
      },
      {
        id: 'lightning-redirection',
        flags: [
          'mythical.zeraora.redirection-1-held',
          'mythical.zeraora.redirection-2-held',
          'mythical.zeraora.redirection-3-held',
        ],
        next: 'first-marker',
        expectFlags: ['mythical.zeraora.lightning-post-open'],
      },
      {
        id: 'first-marker',
        flags: [],
        next: null,
        expectFlags: [
          'mythical.zeraora.pass-safe',
          'mythical.zeraora.name-cleared',
        ],
      },
    ]);
    expect(final.bag.items).toEqual([]);
  });

  it('walks Meltan from the vanishing iron through the seals to the Sluice-Box capture and candy', () => {
    const final = walk(MELTAN_QUEST_ID, 'meltan', [
      {
        id: 'vanishing-iron',
        flags: [
          'world.meltan.miller-heard',
          'world.meltan.gnawed-iron-read',
          'world.meltan.sluice-box-read',
        ],
        next: 'three-seals',
      },
      {
        id: 'three-seals',
        flags: [
          'mythical.meltan.tide-screw-1-held',
          'mythical.meltan.tide-screw-2-held',
          'mythical.meltan.tide-screw-3-held',
        ],
        next: 'sluice-box',
      },
      {
        id: 'sluice-box',
        flags: [
          'mythical.meltan.seal-1-held',
          'mythical.meltan.seal-2-held',
          'mythical.meltan.seal-3-held',
        ],
        next: 'sluice-box-chamber',
        expectFlags: ['mythical.meltan.sluice-box-open'],
      },
      {
        id: 'sluice-box-chamber',
        flags: [],
        next: null,
        expectFlags: ['mythical.meltan.iron-returns'],
      },
    ]);
    expect(
      final.bag.items.find((stack) => stack.itemId === 'meltan-candy'),
    ).toMatchObject({ quantity: 1 });
  });

  it('walks Melmetal from the cold forge through the hearts to the Living Forge capture', () => {
    const final = walk(MELMETAL_QUEST_ID, 'melmetal', [
      {
        id: 'cold-forge',
        flags: [
          'world.melmetal.forge-master-heard',
          'world.melmetal.cold-forge-read',
          'world.melmetal.empty-heart-1-read',
          'world.melmetal.empty-heart-2-read',
          'world.melmetal.empty-heart-3-read',
        ],
        next: 'three-forge-hearts',
      },
      {
        id: 'three-forge-hearts',
        flags: [
          'mythical.melmetal.heart-1-held',
          'mythical.melmetal.heart-2-held',
          'mythical.melmetal.heart-3-held',
        ],
        next: 'living-forge',
      },
      {
        id: 'living-forge',
        flags: [
          'mythical.melmetal.forge-1-held',
          'mythical.melmetal.forge-2-held',
          'mythical.melmetal.forge-3-held',
        ],
        next: 'living-forge-chamber',
        expectFlags: ['mythical.melmetal.living-forge-open'],
      },
      {
        id: 'living-forge-chamber',
        flags: [],
        next: null,
        expectFlags: ['mythical.melmetal.forge-relit'],
      },
    ]);
    expect(final.bag.items).toEqual([]);
  });

  it('resolves Melmetal\'s quest against an owned Melmetal without a second capture', () => {
    let current = withUniqueSlot(
      gameSnapshot(),
      'melmetal',
      'acquired',
    );
    current = replaceSaveBody(current, {
      flags: [
        ...MELMETAL_LEAD_FLAGS,
        'mythical.melmetal.heart-1-held',
        'mythical.melmetal.heart-2-held',
        'mythical.melmetal.heart-3-held',
        'mythical.melmetal.forge-1-held',
        'mythical.melmetal.forge-2-held',
        'mythical.melmetal.forge-3-held',
      ],
      quests: {
        [MELMETAL_QUEST_ID]: {
          status: 'active' as const,
          beatId: 'living-forge',
        },
      },
    });
    const result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot: SaveSnapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MELMETAL_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'living-forge-chamber',
    });
    expect(result.snapshot.flags).toContain('mythical.melmetal.forge-relit');
    expect(result.snapshot.uniqueSlots).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          speciesId: 'melmetal',
          state: 'acquired',
          ownerInstanceId: 'melmetal-owner',
        }),
      ]),
    );
  });

  it('clears the whole Marshadow ring through its exclusive groups', () => {
    const groups = flagGroups();
    const snapshot = gameSnapshot({
      flags: ['mythical.marshadow.stance-1-held'],
    });
    const result = runQuestHandler(
      {
        handlerId: MARSHADOW_SHADOW_TRACE_HANDLER_ID,
        ownerQuestId: MARSHADOW_QUEST_ID,
        snapshot,
        facts: conditionFactsFromSave(snapshot),
        interactionId: 'marshadow-stance-3',
      },
      PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
      PRODUCTION_QUEST_HANDLER_REGISTRY,
    );
    if (!result.ok) throw new Error(result.reason);
    const applied = applyQuestEffects(snapshot, result.effects, {
      flagGroups: groups,
    });
    if (!applied.ok) throw new Error(applied.reason);
    expect(applied.snapshot.flags).toEqual(
      expect.arrayContaining([
        'mythical.marshadow.stance-1-unheld',
        'mythical.marshadow.stance-2-unheld',
        'mythical.marshadow.stance-3-unheld',
      ]),
    );
    expect(applied.snapshot.flags).not.toContain(
      'mythical.marshadow.stance-1-held',
    );
  });
});

/* ------------------------------------------------------------------ */
/* Production integration: maps, leads, handlers, capture, retry      */
/* ------------------------------------------------------------------ */

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

let content: ProductionSaveContent;
let game: GameContent;
let world: WorldCatalog;
let questCatalog: QuestCatalog;
let dialogue: DialogueCatalog;
let battleContent: BattleContent;
let gyms: GymCatalog;

const fixture = JSON.parse(
  readFileSync(SAVE_FIXTURE_PATH, 'utf8'),
) as SaveSnapshot;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [game, world, questCatalog, dialogue, battleContent, gyms] = await Promise.all([
    loadGameplayContent(content.session),
    loadWorldCatalog(content.session),
    loadQuestCatalog(content.session),
    loadDialogueCatalog(content.session),
    loadBattleContent(content.session),
    loadGymCatalog(content.session),
  ]);
}, 180000);

afterAll(cleanupTempDirs);

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 4000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected production-content state was not reached.');
}

class RecordingAudio implements AudioService {
  unlocked = true;
  readonly music: string[] = [];
  readonly stingers: string[] = [];
  readonly sfx: string[] = [];
  readonly cries: string[] = [];
  isSuspended(): boolean {
    return false;
  }
  getMix() {
    return { music: 0.7, sfx: 0.8, cries: 0.7, muted: false };
  }
  setMix(): void {}
  async unlock(): Promise<void> {}
  async suspend(): Promise<void> {}
  async resume(): Promise<void> {}
  async playMusic(assetId: string): Promise<void> {
    this.music.push(assetId);
  }
  async stopMusic(): Promise<void> {}
  currentMusicId(): string | null {
    return this.music[this.music.length - 1] ?? null;
  }
  async playStinger(assetId: string): Promise<void> {
    this.stingers.push(assetId);
  }
  async playSfx(assetId: string): Promise<void> {
    this.sfx.push(assetId);
  }
  async playCry(formKey: string): Promise<void> {
    this.cries.push(formKey);
  }
  async playAmbience(): Promise<void> {}
  async stopAmbience(): Promise<void> {}
  async preloadSfx(): Promise<void> {}
  dispose(): void {}
}

function seededSave(input: {
  readonly questId: string;
  readonly beatId: string;
  readonly flags: readonly string[];
  readonly location: LocationState;
}): SaveSnapshot {
  const party = fixture.party.instances.map((instance) => {
    if (instance.id !== 'pokemon-1') return instance;
    const species = game.progression.species[instance.speciesId];
    if (species === undefined) throw new Error('Missing Eevee species facts.');
    const leveled = {
      ...instance,
      level: 50,
      experience: experienceForLevel(species.growthRate, 50),
    };
    const maxHp = calculateInstanceStats(leveled, game.progression).maxHp;
    return { ...leveled, currentHp: maxHp };
  });
  return replaceSaveBody(fixture, {
    party: { instances: party },
    location: input.location,
    quests: {
      [input.questId]: { status: 'active' as const, beatId: input.beatId },
    },
    flags: [...input.flags],
    bag: {
      items: [{ itemId: 'master-ball', quantity: 1 }],
      keyItems: [],
      tms: [],
    },
  });
}

function atLocation(location: LocationState): SaveSnapshot {
  return replaceSaveBody(fixture, { location, quests: {}, flags: [] });
}

function makeController(
  memory: MemorySaveServiceHandle,
  audio: RecordingAudio,
): AppController {
  let counter = 0;
  return createAppController({
    save: memory.service,
    catalog: content.catalog,
    facts: content.facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: { nextUint32: () => 0 },
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    game,
    quests: questCatalog,
    gyms,
    battleContent: async () => battleContent,
    audio,
  });
}

async function continueJourney(controller: AppController): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'overworld' && state.world !== null && !state.busy;
  });
}

interface Journey {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
  readonly audio: RecordingAudio;
}

async function openJourney(snapshot: SaveSnapshot): Promise<Journey> {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  const audio = new RecordingAudio();
  const controller = makeController(memory, audio);
  await continueJourney(controller);
  return { controller, memory, audio };
}

async function resumeJourney(
  memory: MemorySaveServiceHandle,
): Promise<Journey> {
  const audio = new RecordingAudio();
  const controller = makeController(memory, audio);
  await continueJourney(controller);
  return { controller, memory, audio };
}

async function closeDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await until(() => !controller.store.getState().busy);
  }
  await until(() => controller.store.getState().dialogue === null);
}

function spawnTilesOf(map: RuntimeMapRecord): Set<string> {
  return new Set(map.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`));
}

function assertPropReachable(
  map: RuntimeMapRecord,
  start: { readonly tileX: number; readonly tileY: number },
  objectId: string,
): void {
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined || target.kind === 'light') {
    throw new Error(`Unknown interactable map object ${objectId}.`);
  }
  const route = pathToAdjacent(
    map,
    { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
    tileBounds(map, target),
    spawnTilesOf(map),
  );
  expect(route.length).toBeGreaterThanOrEqual(0);
}

function assertSpawnApproachable(
  map: RuntimeMapRecord,
  start: { readonly tileX: number; readonly tileY: number },
  spawnId: string,
): void {
  const spawn = map.spawns.find((candidate) => candidate.id === spawnId);
  if (spawn === undefined) throw new Error(`Unknown spawn ${spawnId}.`);
  expect(isTileBlocked(map, spawn.tileX, spawn.tileY)).toBe(false);
  const route = pathToAdjacent(
    map,
    { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
    tileBounds(map, {
      x: spawn.tileX * 16,
      y: spawn.tileY * 16,
      width: 16,
      height: 16,
    }),
    spawnTilesOf(map),
  );
  expect(route.length).toBeGreaterThanOrEqual(0);
}

function playerStart(map: RuntimeMapRecord) {
  const spawn = map.spawns.find(
    (candidate) => candidate.role === 'player-start',
  );
  if (spawn === undefined) {
    throw new Error(`${map.id} needs a player-start spawn.`);
  }
  return spawn;
}

function stepOnto(
  map: RuntimeMapRecord,
  transitionId: string,
  flags: ReadonlySet<string>,
) {
  const transition = map.objects.find(
    (object) => object.kind === 'transition' && object.id === transitionId,
  );
  if (transition === undefined) {
    throw new Error(`Unknown transition ${transitionId}.`);
  }
  const tileX = Math.floor(transition.x / 16);
  const tileY = Math.floor(transition.y / 16);
  for (const [dx, dy, direction] of [
    [0, 1, 'up'],
    [0, -1, 'down'],
    [1, 0, 'left'],
    [-1, 0, 'right'],
  ] as const) {
    const result = stepPlayer(
      map,
      { tileX: tileX + dx, tileY: tileY + dy, facing: direction },
      direction,
      flags,
    );
    if (result.transition?.id === transitionId) return result;
  }
  return null;
}

async function walkToUnique(controller: AppController): Promise<void> {
  for (let step = 1; step <= 5; step += 1) {
    controller.dispatch({ type: 'world.step', direction: 'up' });
    await until(
      () => controller.store.getState().world?.player.tileY === 10 - step,
    );
  }
  controller.dispatch({ type: 'world.step', direction: 'up' });
  await until(() => controller.store.getState().battle !== null);
}

interface RoomConfig {
  readonly id: string;
  readonly zoneId: string;
  readonly speciesId: string;
  readonly uniqueId: string;
  readonly exitId: string;
  readonly targetSubArea: string;
  readonly targetAnchor: string;
  readonly reason: RegExp;
  readonly props: readonly string[];
}

const ROOMS: readonly RoomConfig[] = [
  {
    id: 'haunted-grove-shadow-ring',
    zoneId: 'glimmerwood',
    speciesId: 'marshadow',
    uniqueId: 'shadow-ring-marshadow',
    exitId: 'shadow-ring-exit',
    targetSubArea: 'haunted-grove',
    targetAnchor: 'haunted-grove-shadow-ring-exit',
    reason: /Shadow Ring/,
    props: ['shadow-ring-moves-returned'],
  },
  {
    id: 'south-foot-lightning-post',
    zoneId: 'spireward',
    speciesId: 'zeraora',
    uniqueId: 'lightning-post-zeraora',
    exitId: 'lightning-post-exit',
    targetSubArea: 'south-foot',
    targetAnchor: 'south-foot-lightning-post-exit',
    reason: /Lightning Post/,
    props: ['lightning-post-calm'],
  },
  {
    id: 'millrace-run-sluice-box',
    zoneId: 'hearthplain',
    speciesId: 'meltan',
    uniqueId: 'sluice-box-meltan',
    exitId: 'sluice-box-exit',
    targetSubArea: 'millrace-run',
    targetAnchor: 'millrace-run-sluice-box-exit',
    reason: /Sluice-Box/,
    props: [],
  },
  {
    id: 'spoil-mines-living-forge',
    zoneId: 'cinderworks',
    speciesId: 'melmetal',
    uniqueId: 'living-forge-melmetal',
    exitId: 'living-forge-exit',
    targetSubArea: 'spoil-mines',
    targetAnchor: 'spoil-mines-living-forge-exit',
    reason: /Living Forge/,
    props: [],
  },
];

describe('Gen VII-D map wiring and reachability', () => {
  it('wires the Shadow Ring room and Marshadow\'s Haunted Grove trials', async () => {
    const room = ROOMS[0]!;
    const grove = await world.loadMap('haunted-grove');
    expect(grove.spawns.some((spawn) => spawn.role === 'unique')).toBe(false);
    for (const objectId of [
      'marshadow-shadow-ring',
      'marshadow-stance-1',
      'marshadow-stance-2',
      'marshadow-stance-3',
      'marshadow-trace-1',
      'marshadow-trace-2',
      'marshadow-trace-3',
    ]) {
      expect(grove.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(grove, playerStart(grove), objectId);
    }
    for (const objectId of [
      'marshadow-shadow-mark-1',
      'marshadow-shadow-mark-2',
      'marshadow-shadow-mark-3',
    ]) {
      expect(grove.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(grove, playerStart(grove), objectId);
    }
    expect(
      grove.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'haunted-grove-shadow-ring-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'mythical.marshadow.shadow-ring-open',
      target: {
        zoneId: 'glimmerwood',
        subAreaId: 'haunted-grove-shadow-ring',
        anchorId: 'shadow-ring-entry',
      },
    });
    expect(grove.spawns).toContainEqual(
      expect.objectContaining({
        id: 'haunted-grove-shadow-ring-exit',
        role: 'entry',
      }),
    );
    expect(
      stepOnto(
        grove,
        'haunted-grove-shadow-ring-entrance',
        new Set(),
      ),
    ).toBeNull();
    expect(
      stepOnto(
        grove,
        'haunted-grove-shadow-ring-entrance',
        new Set(['mythical.marshadow.shadow-ring-open']),
      )?.transition?.id,
    ).toBe('haunted-grove-shadow-ring-entrance');
    const loaded = await world.loadMap(room.id);
    expect(loaded).toMatchObject({
      id: room.id,
      zoneId: room.zoneId,
      subAreaId: room.id,
      environment: 'interior',
    });
    const index = world.worldIndexByMapId[room.id];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(room.reason);
    expect(loaded.spawns).toContainEqual(
      expect.objectContaining({
        id: room.uniqueId,
        role: 'unique',
        referenceId: room.speciesId,
      }),
    );
    const entry = loaded.spawns.find((spawn) => spawn.role === 'entry');
    if (entry === undefined) throw new Error('The room needs an entry spawn.');
    expect(
      stepPlayer(
        loaded,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe(room.exitId);
    expect(
      loaded.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === room.exitId,
      ),
    ).toMatchObject({
      target: {
        zoneId: room.zoneId,
        subAreaId: room.targetSubArea,
        anchorId: room.targetAnchor,
      },
    });
    assertSpawnApproachable(loaded, entry, room.uniqueId);
    for (const objectId of room.props) {
      assertPropReachable(loaded, entry, objectId);
    }
    expect(
      loaded.objects.find(
        (object) =>
          object.kind === 'prop' &&
          object.id === 'shadow-ring-moves-returned',
      ),
    ).toMatchObject({
      visibleWhenFlag: 'mythical.marshadow.moves-returned',
    });
    expect(
      loaded.objects.filter((object) => object.kind === 'light').length,
    ).toBeLessThanOrEqual(10);
  }, 240000);

  it('wires the Lightning Post room, Zeraora\'s Spireward marks, and the storm-warden', async () => {
    const room = ROOMS[1]!;
    const pass = await world.loadMap('pass');
    const southFoot = await world.loadMap('south-foot');
    expect(pass.spawns.some((spawn) => spawn.role === 'unique')).toBe(false);
    expect(southFoot.spawns.some((spawn) => spawn.role === 'unique')).toBe(
      false,
    );
    expect(pass.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'storm-warden',
        interactionId: 'storm-warden-talk',
      }),
    );
    for (const [map, ids] of [
      [
        pass,
        [
          'zeraora-charred-edge',
          'zeraora-lightning-marks',
          'zeraora-pass-safe',
        ],
      ],
      [
        southFoot,
        [
          'zeraora-storm-rod-1',
          'zeraora-storm-rod-2',
          'zeraora-storm-rod-3',
          'zeraora-rod-key-1',
          'zeraora-rod-key-2',
          'zeraora-rod-key-3',
          'zeraora-lightning-post',
          'zeraora-raise-rod-1',
          'zeraora-raise-rod-2',
          'zeraora-raise-rod-3',
        ],
      ],
    ] as const) {
      for (const objectId of ids) {
        const mapObject = map.objects.find((object) => object.id === objectId);
        expect(mapObject, objectId).toBeDefined();
        assertPropReachable(map, playerStart(map), objectId);
      }
    }
    expect(
      southFoot.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'south-foot-lightning-post-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'mythical.zeraora.lightning-post-open',
      target: {
        zoneId: 'spireward',
        subAreaId: 'south-foot-lightning-post',
        anchorId: 'lightning-post-entry',
      },
    });
    expect(southFoot.spawns).toContainEqual(
      expect.objectContaining({
        id: 'south-foot-lightning-post-exit',
        role: 'entry',
      }),
    );
    expect(pass.objects.find((object) => object.id === 'zeraora-pass-safe')).toMatchObject(
      { visibleWhenFlag: 'mythical.zeraora.pass-safe' },
    );
    expect(
      stepOnto(southFoot, 'south-foot-lightning-post-entrance', new Set()),
    ).toBeNull();
    expect(
      stepOnto(
        southFoot,
        'south-foot-lightning-post-entrance',
        new Set(['mythical.zeraora.lightning-post-open']),
      )?.transition?.id,
    ).toBe('south-foot-lightning-post-entrance');
    const loaded = await world.loadMap(room.id);
    expect(loaded).toMatchObject({
      id: room.id,
      zoneId: room.zoneId,
      subAreaId: room.id,
      environment: 'interior',
    });
    const index = world.worldIndexByMapId[room.id];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(room.reason);
    expect(loaded.spawns).toContainEqual(
      expect.objectContaining({
        id: room.uniqueId,
        role: 'unique',
        referenceId: room.speciesId,
      }),
    );
    const entry = loaded.spawns.find((spawn) => spawn.role === 'entry');
    if (entry === undefined) throw new Error('The room needs an entry spawn.');
    expect(
      stepPlayer(
        loaded,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe(room.exitId);
    expect(
      loaded.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === room.exitId,
      ),
    ).toMatchObject({
      target: {
        zoneId: room.zoneId,
        subAreaId: room.targetSubArea,
        anchorId: room.targetAnchor,
      },
    });
    assertSpawnApproachable(loaded, entry, room.uniqueId);
    for (const objectId of room.props) {
      assertPropReachable(loaded, entry, objectId);
    }
    expect(
      loaded.objects.find(
        (object) => object.kind === 'prop' && object.id === 'lightning-post-calm',
      ),
    ).toMatchObject({ visibleWhenFlag: 'mythical.zeraora.name-cleared' });
    expect(
      loaded.objects.filter((object) => object.kind === 'light').length,
    ).toBeLessThanOrEqual(10);
  }, 240000);

  it('wires the Sluice-Box room and Meltan\'s Millrace trials', async () => {
    const room = ROOMS[2]!;
    const run = await world.loadMap('millrace-run');
    expect(run.spawns.some((spawn) => spawn.role === 'unique')).toBe(false);
    for (const objectId of [
      'meltan-gnawed-iron',
      'meltan-sluice-box',
      'meltan-tide-screw-1',
      'meltan-tide-screw-2',
      'meltan-tide-screw-3',
      'meltan-seal-key-1',
      'meltan-seal-key-2',
      'meltan-seal-key-3',
      'meltan-iron-returned',
    ]) {
      expect(run.objects, objectId).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
        }),
      );
      assertPropReachable(run, playerStart(run), objectId);
    }
    expect(
      run.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'millrace-run-sluice-box-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'mythical.meltan.sluice-box-open',
      target: {
        zoneId: 'hearthplain',
        subAreaId: 'millrace-run-sluice-box',
        anchorId: 'sluice-box-entry',
      },
    });
    expect(run.spawns).toContainEqual(
      expect.objectContaining({
        id: 'millrace-run-sluice-box-exit',
        role: 'entry',
      }),
    );
    expect(
      run.objects.find((object) => object.id === 'meltan-iron-returned'),
    ).toMatchObject({ visibleWhenFlag: 'mythical.meltan.iron-returns' });
    expect(
      stepOnto(run, 'millrace-run-sluice-box-entrance', new Set()),
    ).toBeNull();
    expect(
      stepOnto(
        run,
        'millrace-run-sluice-box-entrance',
        new Set(['mythical.meltan.sluice-box-open']),
      )?.transition?.id,
    ).toBe('millrace-run-sluice-box-entrance');
    const loaded = await world.loadMap(room.id);
    expect(loaded).toMatchObject({
      id: room.id,
      zoneId: room.zoneId,
      subAreaId: room.id,
      environment: 'interior',
    });
    const index = world.worldIndexByMapId[room.id];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(room.reason);
    expect(loaded.spawns).toContainEqual(
      expect.objectContaining({
        id: room.uniqueId,
        role: 'unique',
        referenceId: room.speciesId,
      }),
    );
    const entry = loaded.spawns.find((spawn) => spawn.role === 'entry');
    if (entry === undefined) throw new Error('The room needs an entry spawn.');
    expect(
      stepPlayer(
        loaded,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe(room.exitId);
    expect(
      loaded.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === room.exitId,
      ),
    ).toMatchObject({
      target: {
        zoneId: room.zoneId,
        subAreaId: room.targetSubArea,
        anchorId: room.targetAnchor,
      },
    });
    assertSpawnApproachable(loaded, entry, room.uniqueId);
    expect(
      loaded.objects.filter((object) => object.kind === 'light').length,
    ).toBeLessThanOrEqual(10);
  }, 240000);

  it('wires the Living Forge room and Melmetal\'s Spoil Mines trials', async () => {
    const room = ROOMS[3]!;
    const mines = await world.loadMap('spoil-mines');
    expect(mines.spawns.some((spawn) => spawn.role === 'unique')).toBe(false);
    for (const objectId of [
      'melmetal-cold-forge',
      'melmetal-empty-heart-1',
      'melmetal-empty-heart-2',
      'melmetal-empty-heart-3',
      'melmetal-seam-1',
      'melmetal-seam-2',
      'melmetal-seam-3',
      'melmetal-forge-heart-1',
      'melmetal-forge-heart-2',
      'melmetal-forge-heart-3',
      'melmetal-forge-relit',
    ]) {
      expect(mines.objects, objectId).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
        }),
      );
      assertPropReachable(mines, playerStart(mines), objectId);
    }
    expect(
      mines.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'spoil-mines-living-forge-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'mythical.melmetal.living-forge-open',
      target: {
        zoneId: 'cinderworks',
        subAreaId: 'spoil-mines-living-forge',
        anchorId: 'living-forge-entry',
      },
    });
    expect(mines.spawns).toContainEqual(
      expect.objectContaining({
        id: 'spoil-mines-living-forge-exit',
        role: 'entry',
      }),
    );
    expect(
      mines.objects.find((object) => object.id === 'melmetal-forge-relit'),
    ).toMatchObject({ visibleWhenFlag: 'mythical.melmetal.forge-relit' });
    expect(
      stepOnto(mines, 'spoil-mines-living-forge-entrance', new Set()),
    ).toBeNull();
    expect(
      stepOnto(
        mines,
        'spoil-mines-living-forge-entrance',
        new Set(['mythical.melmetal.living-forge-open']),
      )?.transition?.id,
    ).toBe('spoil-mines-living-forge-entrance');
    const loaded = await world.loadMap(room.id);
    expect(loaded).toMatchObject({
      id: room.id,
      zoneId: room.zoneId,
      subAreaId: room.id,
      environment: 'interior',
    });
    const index = world.worldIndexByMapId[room.id];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(room.reason);
    expect(loaded.spawns).toContainEqual(
      expect.objectContaining({
        id: room.uniqueId,
        role: 'unique',
        referenceId: room.speciesId,
      }),
    );
    const entry = loaded.spawns.find((spawn) => spawn.role === 'entry');
    if (entry === undefined) throw new Error('The room needs an entry spawn.');
    expect(
      stepPlayer(
        loaded,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe(room.exitId);
    expect(
      loaded.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === room.exitId,
      ),
    ).toMatchObject({
      target: {
        zoneId: room.zoneId,
        subAreaId: room.targetSubArea,
        anchorId: room.targetAnchor,
      },
    });
    assertSpawnApproachable(loaded, entry, room.uniqueId);
    expect(
      loaded.objects.filter((object) => object.kind === 'light').length,
    ).toBeLessThanOrEqual(10);
  }, 240000);
});

const MARSHADOW_LEAD_FLAGS = [
  'world.marshadow.shadow-boxer-heard',
  'world.marshadow.shadow-mark-1-read',
  'world.marshadow.shadow-mark-2-read',
  'world.marshadow.shadow-mark-3-read',
  'world.marshadow.shadow-ring-read',
];
const ZERAORA_LEAD_FLAGS = [
  'world.zeraora.storm-warden-heard',
  'world.zeraora.charred-edge-read',
  'world.zeraora.lightning-marks-read',
  'world.zeraora.storm-rod-1-read',
  'world.zeraora.storm-rod-2-read',
  'world.zeraora.storm-rod-3-read',
];
const MELTAN_LEAD_FLAGS = [
  'world.meltan.miller-heard',
  'world.meltan.gnawed-iron-read',
  'world.meltan.sluice-box-read',
];
const MELMETAL_LEAD_FLAGS = [
  'world.melmetal.forge-master-heard',
  'world.melmetal.cold-forge-read',
  'world.melmetal.empty-heart-1-read',
  'world.melmetal.empty-heart-2-read',
  'world.melmetal.empty-heart-3-read',
];


function productionInstance(
  id: string,
  speciesId: string,
  level: number,
): PokemonInstance {
  const form = game.progression.forms[speciesId];
  const species = game.progression.species[speciesId];
  const template = fixture.party.instances[0];
  if (form === undefined || species === undefined || template === undefined) {
    throw new Error(`Unknown production species ${speciesId}.`);
  }
  const abilityId =
    form.abilitySlots.find((slot) => !slot.hidden)?.abilityId ??
    form.abilitySlots[0]?.abilityId;
  if (abilityId === undefined) {
    throw new Error(`No ability slot for ${speciesId}.`);
  }
  const base = {
    ...template,
    id,
    nickname: null,
    speciesId,
    formKey: form.key,
    level,
    experience: experienceForLevel(species.growthRate, level),
    abilityId,
    gender: 'genderless' as const,
    currentHp: 1,
    status: 'none' as const,
    moves: defaultMoveSlotsForLevel(
      game.progression,
      form,
      'genderless',
      level,
    ),
    heldItemId: null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
  };
  const maxHp = calculateInstanceStats(base, game.progression).maxHp;
  return { ...base, currentHp: maxHp };
}

interface UniqueScenario {
  readonly questId: string;
  readonly beatId: string;
  readonly flags: readonly string[];
  readonly zoneId: string;
  readonly subAreaId: string;
  readonly entryAnchor: string;
  readonly spawnId: string;
  readonly speciesId: string;
  readonly level: number;
  readonly worldChangeFlags: readonly string[];
  readonly itemId?: string;
}

const MARSHADOW_SCENARIO: UniqueScenario = {
  questId: MARSHADOW_QUEST_ID,
  beatId: 'shadow-ring',
  flags: [
    ...MARSHADOW_LEAD_FLAGS,
    ...[1, 2, 3].map((n) => `mythical.marshadow.stance-${n}-held`),
    ...[1, 2, 3].map((n) => `mythical.marshadow.trace-${n}-held`),
    'mythical.marshadow.shadow-ring-open',
  ],
  zoneId: 'glimmerwood',
  subAreaId: 'haunted-grove-shadow-ring',
  entryAnchor: 'shadow-ring-entry',
  spawnId: 'shadow-ring-marshadow',
  speciesId: 'marshadow',
  level: 14,
  worldChangeFlags: ['mythical.marshadow.moves-returned'],
};

const ZERAORA_SCENARIO: UniqueScenario = {
  questId: ZERAORA_QUEST_ID,
  beatId: 'first-marker',
  flags: [
    ...ZERAORA_LEAD_FLAGS,
    ...[1, 2, 3].map((n) => `mythical.zeraora.rod-key-${n}-held`),
    ...[1, 2, 3].map((n) => `mythical.zeraora.redirection-${n}-held`),
    'mythical.zeraora.lightning-post-open',
  ],
  zoneId: 'spireward',
  subAreaId: 'south-foot-lightning-post',
  entryAnchor: 'lightning-post-entry',
  spawnId: 'lightning-post-zeraora',
  speciesId: 'zeraora',
  level: 50,
  worldChangeFlags: [
    'mythical.zeraora.pass-safe',
    'mythical.zeraora.name-cleared',
  ],
};

const MELTAN_SCENARIO: UniqueScenario = {
  questId: MELTAN_QUEST_ID,
  beatId: 'sluice-box-chamber',
  flags: [
    ...MELTAN_LEAD_FLAGS,
    ...[1, 2, 3].map((n) => `mythical.meltan.tide-screw-${n}-held`),
    ...[1, 2, 3].map((n) => `mythical.meltan.seal-${n}-held`),
    'mythical.meltan.sluice-box-open',
  ],
  zoneId: 'hearthplain',
  subAreaId: 'millrace-run-sluice-box',
  entryAnchor: 'sluice-box-entry',
  spawnId: 'sluice-box-meltan',
  speciesId: 'meltan',
  level: 10,
  worldChangeFlags: ['mythical.meltan.iron-returns'],
  itemId: 'meltan-candy',
};

const MELMETAL_SCENARIO: UniqueScenario = {
  questId: MELMETAL_QUEST_ID,
  beatId: 'living-forge-chamber',
  flags: [
    ...MELMETAL_LEAD_FLAGS,
    ...[1, 2, 3].map((n) => `mythical.melmetal.heart-${n}-held`),
    ...[1, 2, 3].map((n) => `mythical.melmetal.forge-${n}-held`),
    'mythical.melmetal.living-forge-open',
  ],
  zoneId: 'cinderworks',
  subAreaId: 'spoil-mines-living-forge',
  entryAnchor: 'living-forge-entry',
  spawnId: 'living-forge-melmetal',
  speciesId: 'melmetal',
  level: 22,
  worldChangeFlags: ['mythical.melmetal.forge-relit'],
};

function scenarioSnapshot(scenario: UniqueScenario): SaveSnapshot {
  return seededSave({
    questId: scenario.questId,
    beatId: scenario.beatId,
    flags: scenario.flags,
    location: {
      zoneId: scenario.zoneId,
      subAreaId: scenario.subAreaId,
      anchorId: scenario.entryAnchor,
    },
  });
}

describe('Gen VII-D runtime quest flow', () => {
  it('discovers each Mythical from its named-cast social lead', async () => {
    const cases = [
      {
        castId: 'nettle',
        questId: MARSHADOW_QUEST_ID,
        beatId: 'copied-moves',
        flag: 'world.marshadow.shadow-boxer-heard',
        location: {
          zoneId: 'glimmerwood',
          subAreaId: 'hollowheart',
          anchorId: 'at-34-23',
        },
      },
      {
        castId: 'storm-warden',
        questId: ZERAORA_QUEST_ID,
        beatId: 'blamed-storm',
        flag: 'world.zeraora.storm-warden-heard',
        location: {
          zoneId: 'spireward',
          subAreaId: 'pass',
          anchorId: 'at-30-19',
        },
      },
      {
        castId: 'marlow',
        questId: MELTAN_QUEST_ID,
        beatId: 'vanishing-iron',
        flag: 'world.meltan.miller-heard',
        location: {
          zoneId: 'hearthplain',
          subAreaId: 'marlow-gym',
          anchorId: 'at-8-5',
        },
      },
      {
        castId: 'gorse',
        questId: MELMETAL_QUEST_ID,
        beatId: 'cold-forge',
        flag: 'world.melmetal.forge-master-heard',
        location: {
          zoneId: 'cinderworks',
          subAreaId: 'industrial-town',
          anchorId: 'at-28-26',
        },
      },
    ] as const;
    for (const entry of cases) {
      const journey = await openJourney(
        atLocation(entry.location as LocationState),
      );
      await faceAndInteract(journey.controller, entry.castId);
      const state = journey.controller.store.getState();
      expect(state.error, entry.castId).toBeNull();
      expect(state.save?.quests[entry.questId]).toEqual({
        status: 'active',
        beatId: entry.beatId,
      });
      expect(state.save?.flags).toContain(entry.flag);
      journey.controller.dispose();
    }
  }, 300000);

  it('discovers each Mythical from its environmental lead as well', async () => {
    const cases = [
      {
        questId: MARSHADOW_QUEST_ID,
        beatId: 'copied-moves',
        flag: 'world.marshadow.shadow-mark-1-read',
        objectId: 'marshadow-shadow-mark-1',
        location: {
          zoneId: 'glimmerwood',
          subAreaId: 'haunted-grove',
          anchorId: 'at-14-7',
        },
      },
      {
        questId: ZERAORA_QUEST_ID,
        beatId: 'blamed-storm',
        flag: 'world.zeraora.charred-edge-read',
        objectId: 'zeraora-charred-edge',
        location: {
          zoneId: 'spireward',
          subAreaId: 'pass',
          anchorId: 'at-31-19',
        },
      },
      {
        questId: MELTAN_QUEST_ID,
        beatId: 'vanishing-iron',
        flag: 'world.meltan.gnawed-iron-read',
        objectId: 'meltan-gnawed-iron',
        location: {
          zoneId: 'hearthplain',
          subAreaId: 'millrace-run',
          anchorId: 'at-29-27',
        },
      },
      {
        questId: MELMETAL_QUEST_ID,
        beatId: 'cold-forge',
        flag: 'world.melmetal.cold-forge-read',
        objectId: 'melmetal-cold-forge',
        location: {
          zoneId: 'cinderworks',
          subAreaId: 'spoil-mines',
          anchorId: 'at-38-8',
        },
      },
    ] as const;
    for (const entry of cases) {
      const journey = await openJourney(
        atLocation(entry.location as LocationState),
      );
      await faceAndInteractDismissingTriggers(journey.controller, entry.objectId);
      const state = journey.controller.store.getState();
      expect(state.error, entry.objectId).toBeNull();
      expect(state.save?.quests[entry.questId]).toEqual({
        status: 'active',
        beatId: entry.beatId,
      });
      expect(state.save?.flags).toContain(entry.flag);
      await closeDialogue(journey.controller);
      journey.controller.dispose();
    }
  }, 300000);
});

describe('Gen VII-D trial runtime', () => {
  it('walks Marshadow\'s stances and shadow trace through the production interactions', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: MARSHADOW_QUEST_ID,
        beatId: 'three-shadow-stances',
        flags: [...MARSHADOW_LEAD_FLAGS],
        location: {
          zoneId: 'glimmerwood',
          subAreaId: 'haunted-grove',
          anchorId: 'haunted-grove-shadow-ring-exit',
        },
      }),
    );
    for (const [objectId, flagId] of [
      ['marshadow-stance-1', 'mythical.marshadow.stance-1-held'],
      ['marshadow-stance-2', 'mythical.marshadow.stance-2-held'],
      ['marshadow-stance-3', 'mythical.marshadow.stance-3-held'],
      ['marshadow-trace-1', 'mythical.marshadow.trace-1-held'],
      ['marshadow-trace-2', 'mythical.marshadow.trace-2-held'],
      ['marshadow-trace-3', 'mythical.marshadow.trace-3-held'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, objectId);
      const state = controller.store.getState();
      expect(state.error, objectId).toBeNull();
      expect(state.save?.flags, objectId).toContain(flagId);
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.quests[MARSHADOW_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'shadow-ring',
    });
    expect(state.save?.flags).toContain('mythical.marshadow.shadow-ring-open');
    controller.dispose();
  }, 240000);

  it('walks Zeraora\'s rod keys and redirection through the production interactions', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: ZERAORA_QUEST_ID,
        beatId: 'three-storm-rods',
        flags: [...ZERAORA_LEAD_FLAGS],
        location: {
          zoneId: 'spireward',
          subAreaId: 'south-foot',
          anchorId: 'south-foot-lightning-post-exit',
        },
      }),
    );
    for (const [objectId, flagId] of [
      ['zeraora-rod-key-1', 'mythical.zeraora.rod-key-1-held'],
      ['zeraora-rod-key-2', 'mythical.zeraora.rod-key-2-held'],
      ['zeraora-rod-key-3', 'mythical.zeraora.rod-key-3-held'],
      ['zeraora-raise-rod-1', 'mythical.zeraora.redirection-1-held'],
      ['zeraora-raise-rod-2', 'mythical.zeraora.redirection-2-held'],
      ['zeraora-raise-rod-3', 'mythical.zeraora.redirection-3-held'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, objectId);
      const state = controller.store.getState();
      expect(state.error, objectId).toBeNull();
      expect(state.save?.flags, objectId).toContain(flagId);
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.quests[ZERAORA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'first-marker',
    });
    expect(state.save?.flags).toContain(
      'mythical.zeraora.lightning-post-open',
    );
    controller.dispose();
  }, 240000);

  it('walks Meltan\'s tide-screws and seal-keys through the production interactions', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: MELTAN_QUEST_ID,
        beatId: 'three-seals',
        flags: [...MELTAN_LEAD_FLAGS],
        location: {
          zoneId: 'hearthplain',
          subAreaId: 'millrace-run',
          anchorId: 'millrace-run-sluice-box-exit',
        },
      }),
    );
    for (const [objectId, flagId] of [
      ['meltan-tide-screw-1', 'mythical.meltan.tide-screw-1-held'],
      ['meltan-tide-screw-2', 'mythical.meltan.tide-screw-2-held'],
      ['meltan-tide-screw-3', 'mythical.meltan.tide-screw-3-held'],
      ['meltan-seal-key-1', 'mythical.meltan.seal-1-held'],
      ['meltan-seal-key-2', 'mythical.meltan.seal-2-held'],
      ['meltan-seal-key-3', 'mythical.meltan.seal-3-held'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, objectId);
      const state = controller.store.getState();
      expect(state.error, objectId).toBeNull();
      expect(state.save?.flags, objectId).toContain(flagId);
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.quests[MELTAN_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'sluice-box-chamber',
    });
    expect(state.save?.flags).toContain('mythical.meltan.sluice-box-open');
    controller.dispose();
  }, 240000);

  it('walks Melmetal\'s forge-hearts and living forge through the production interactions', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: MELMETAL_QUEST_ID,
        beatId: 'three-forge-hearts',
        flags: [...MELMETAL_LEAD_FLAGS],
        location: {
          zoneId: 'cinderworks',
          subAreaId: 'spoil-mines',
          anchorId: 'spoil-mines-living-forge-exit',
        },
      }),
    );
    for (const [objectId, flagId] of [
      ['melmetal-seam-1', 'mythical.melmetal.heart-1-held'],
      ['melmetal-seam-2', 'mythical.melmetal.heart-2-held'],
      ['melmetal-seam-3', 'mythical.melmetal.heart-3-held'],
      ['melmetal-forge-heart-1', 'mythical.melmetal.forge-1-held'],
      ['melmetal-forge-heart-2', 'mythical.melmetal.forge-2-held'],
      ['melmetal-forge-heart-3', 'mythical.melmetal.forge-3-held'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, objectId);
      const state = controller.store.getState();
      expect(state.error, objectId).toBeNull();
      expect(state.save?.flags, objectId).toContain(flagId);
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.quests[MELMETAL_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'living-forge-chamber',
    });
    expect(state.save?.flags).toContain(
      'mythical.melmetal.living-forge-open',
    );
    controller.dispose();
  }, 240000);
});

describe('Gen VII-D unique encounter runtime', () => {
  it('keeps each unique hidden until its confrontation beat', async () => {
    const seeds = [
      { scenario: MARSHADOW_SCENARIO, beatId: 'shadow-trace' },
      { scenario: ZERAORA_SCENARIO, beatId: 'lightning-redirection' },
      { scenario: MELTAN_SCENARIO, beatId: 'sluice-box' },
      { scenario: MELMETAL_SCENARIO, beatId: 'living-forge' },
    ];
    for (const { scenario, beatId } of seeds) {
      const journey = await openJourney(
        seededSave({
          questId: scenario.questId,
          beatId,
          flags: scenario.flags,
          location: {
            zoneId: scenario.zoneId,
            subAreaId: scenario.subAreaId,
            anchorId: scenario.entryAnchor,
          },
        }),
      );
      expect(
        journey.controller.store.getState().world?.spawns.uniqueSpawns ?? [],
      ).toEqual([]);
      journey.controller.dispose();
    }
  }, 300000);

  async function captureScenario(scenario: UniqueScenario): Promise<void> {
    const { controller, memory, audio } = await openJourney(
      scenarioSnapshot(scenario),
    );
    let state = controller.store.getState();
    expect(state.world?.mapId).toBe(scenario.subAreaId);
    expect(state.world?.fastTravelDisabledReason).toBeTruthy();
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain(scenario.spawnId);

    await walkToUnique(controller);
    state = controller.store.getState();
    expect(state.battle?.kind).toBe('unique');
    expect(state.battle?.state.ai.tier).toBe('wild');
    expect(state.battle?.state.opponent.party[0]).toMatchObject({
      speciesId: scenario.speciesId,
      level: scenario.level,
    });
    expect(
      state.save?.dexRecords.find(
        (record) => record.speciesId === scenario.speciesId,
      )?.seen,
    ).toBe(true);

    controller.dispatch({ type: 'battle.throwBall', ballId: 'master-ball' });
    await until(() => {
      const current = controller.store.getState();
      return current.battle?.finished === true && !current.busy;
    });
    state = controller.store.getState();
    expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
    expect(audio.stingers).toContain('stinger:acquisition');
    expect(state.world?.spawns.uniqueSpawns ?? []).toEqual([]);
    expect(state.save?.quests[scenario.questId]).toEqual({
      status: 'complete',
      beatId: scenario.beatId,
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([...scenario.worldChangeFlags]),
    );
    if (scenario.itemId !== undefined) {
      expect(
        state.save?.bag.items.find(
          (stack) => stack.itemId === scenario.itemId,
        ),
      ).toMatchObject({ quantity: 1 });
    } else {
      expect(state.save?.bag.items).toEqual([]);
    }
    const captured = [
      ...(state.save?.party.instances ?? []),
      ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
    ].find((instance) => instance.speciesId === scenario.speciesId);
    expect(captured, scenario.speciesId).toBeDefined();
    expect(captured).toMatchObject({ level: scenario.level });
    expect(
      state.save?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      ),
    ).toMatchObject({
      state: 'acquired',
      ownerInstanceId: captured?.id,
    });
    expect(
      state.save?.dexRecords.find(
        (record) => record.speciesId === scenario.speciesId,
      ),
    ).toMatchObject({ seen: true, caught: true });

    expect(memory.stored.get('slot-1')).toHaveLength(2);
    const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored?.quests[scenario.questId]).toEqual({
      status: 'complete',
      beatId: scenario.beatId,
    });
    expect(stored?.flags).toEqual(
      expect.arrayContaining([...scenario.worldChangeFlags]),
    );
    if (scenario.itemId !== undefined) {
      expect(
        stored?.bag.items.find(
          (stack) => stack.itemId === scenario.itemId,
        ),
      ).toMatchObject({ quantity: 1 });
    } else {
      expect(stored?.bag.items).toEqual([]);
    }
    expect(
      stored?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      )?.state,
    ).toBe('acquired');
    expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
    expect(
      releaseInstance(stored!, captured!.id, content.facts),
    ).toMatchObject({ ok: false, reason: 'unique-cannot-release' });

    const exported = createSaveExportEnvelope(stored!, FIXED_NOW);
    const parsed = parseSaveExport(JSON.parse(serializeSaveFile(exported)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.snapshot).toEqual(stored);
      expect(validateSaveSnapshot(parsed.snapshot, content.facts)).toEqual([]);
    }

    const journal = selectJournalView(state, questCatalog);
    expect(
      journal.entries.find((entry) => entry.id === scenario.questId),
    ).toMatchObject({
      kind: 'quest',
      category: 'legendary-mythical',
      status: 'complete',
    });
    controller.dispose();
  }

  it('captures the level-14 Marshadow and commits slot, dex, world change, and stinger', async () => {
    await captureScenario(MARSHADOW_SCENARIO);
  }, 300000);

  it('captures the level-50 Zeraora and commits slot, dex, both world changes, and stinger', async () => {
    await captureScenario(ZERAORA_SCENARIO);
  }, 300000);

  it('captures the level-10 Meltan and commits slot, dex, Meltan Candy, world change, and stinger', async () => {
    await captureScenario(MELTAN_SCENARIO);
  }, 300000);

  it('captures the level-22 Melmetal and commits slot, dex, world change, and stinger', async () => {
    await captureScenario(MELMETAL_SCENARIO);
  }, 300000);

  it('retreats each unique without acquiring and reloads before acquisition', async () => {
    for (const scenario of [
      MARSHADOW_SCENARIO,
      ZERAORA_SCENARIO,
      MELTAN_SCENARIO,
      MELMETAL_SCENARIO,
    ]) {
      const { controller, memory, audio } = await openJourney(
        scenarioSnapshot(scenario),
      );
      await walkToUnique(controller);
      for (let attempt = 0; attempt < 12; attempt += 1) {
        await until(() => !controller.store.getState().busy);
        const battle = controller.store.getState().battle;
        if (battle === null || battle.finished) break;
        if (battle.state.phase !== 'active') break;
        controller.dispatch({ type: 'battle.run' });
        await until(() => !controller.store.getState().busy);
      }
      await until(() => {
        const state = controller.store.getState();
        return state.battle?.finished === true && !state.busy;
      });
      let state = controller.store.getState();
      expect(state.battle?.state.outcome).toMatchObject({
        kind: 'fled',
        uniqueRetreat: true,
      });
      expect(audio.stingers).not.toContain('stinger:acquisition');
      expect(state.save?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.beatId,
      });
      expect(
        state.save?.uniqueSlots.find(
          (slot) => slot.speciesId === scenario.speciesId,
        )?.state,
      ).toBe('unacquired');
      for (const flag of scenario.worldChangeFlags) {
        expect(state.save?.flags ?? []).not.toContain(flag);
      }
      if (scenario.itemId !== undefined) {
        expect(
          state.save?.bag.items.some(
            (stack) => stack.itemId === scenario.itemId,
          ),
        ).toBe(false);
      }
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(scenario.spawnId);
      const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(failed?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.beatId,
      });
      expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);

      controller.dispatch({ type: 'battle.end' });
      await until(() => controller.store.getState().battle === null);
      state = controller.store.getState();
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(scenario.spawnId);
      controller.dispose();

      const reloaded = await resumeJourney(memory);
      const reloadedState = reloaded.controller.store.getState();
      expect(reloadedState.world?.mapId).toBe(scenario.subAreaId);
      expect(reloadedState.save?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.beatId,
      });
      expect(
        reloadedState.save?.uniqueSlots.find(
          (slot) => slot.speciesId === scenario.speciesId,
        )?.state,
      ).toBe('unacquired');
      expect(
        reloadedState.world?.spawns.uniqueSpawns?.map(
          (spawn) => spawn.spawnId,
        ),
      ).toContain(scenario.spawnId);
      for (const flag of scenario.worldChangeFlags) {
        expect(reloadedState.save?.flags ?? []).not.toContain(flag);
      }
      reloaded.controller.dispose();
    }
  }, 600000);

  it('evolves Meltan into Melmetal with the Meltan Candy only while Melmetal\'s slot is free', async () => {
    expect(game.progression.species.meltan).toBeDefined();
    const meltan = productionInstance('meltan-1', 'meltan', 10);
    const free = replaceSaveBody(fixture, {
      party: { instances: [meltan] },
      bag: {
        items: [{ itemId: 'meltan-candy', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
      uniqueSlots: fixture.uniqueSlots.map((slot) =>
        slot.speciesId === 'meltan'
          ? {
              speciesId: 'meltan',
              state: 'acquired' as const,
              ownerInstanceId: 'meltan-1',
            }
          : slot,
      ),
    });
    const offers = computeItemEvolutionOffers({
      snapshot: free,
      itemId: 'meltan-candy',
      instanceId: 'meltan-1',
      content: game,
    });
    expect(offers[0]?.options).toContainEqual(
      expect.objectContaining({
        outcomeId: 'evo-melmetal',
        targetSpeciesId: 'melmetal',
        disabled: false,
      }),
    );
    const evolved = acquire(
      free,
      { kind: 'evolution', instanceId: 'meltan-1', outcomeId: 'evo-melmetal' },
      game,
    );
    expect(evolved.ok).toBe(true);
    if (!evolved.ok) return;
    expect(evolved.acquired).toMatchObject({
      method: 'evolution',
      speciesId: 'melmetal',
      uniqueSlotFilled: true,
      uniqueSpeciesId: 'melmetal',
    });
    expect(
      evolved.snapshot.uniqueSlots.find(
        (slot) => slot.speciesId === 'melmetal',
      ),
    ).toMatchObject({ state: 'acquired', ownerInstanceId: 'meltan-1' });
    expect(evolved.snapshot.bag.items).toEqual([]);
    expect(evolved.snapshot.party.instances[0]).toMatchObject({
      id: 'meltan-1',
      speciesId: 'melmetal',
      level: 10,
    });

    const melmetal = productionInstance('melmetal-other', 'melmetal', 22);
    const occupied = replaceSaveBody(fixture, {
      party: { instances: [meltan] },
      boxes: { boxes: [{ id: 'box-1', name: 'Box 1', instances: [melmetal] }] },
      bag: {
        items: [{ itemId: 'meltan-candy', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
      uniqueSlots: fixture.uniqueSlots.map((slot) =>
        slot.speciesId === 'melmetal'
          ? {
              speciesId: 'melmetal',
              state: 'acquired' as const,
              ownerInstanceId: 'melmetal-other',
            }
          : slot,
      ),
    });
    expect(
      computeItemEvolutionOffers({
        snapshot: occupied,
        itemId: 'meltan-candy',
        instanceId: 'meltan-1',
        content: game,
      }),
    ).toEqual([]);
    const refused = acquire(
      occupied,
      { kind: 'evolution', instanceId: 'meltan-1', outcomeId: 'evo-melmetal' },
      game,
    );
    expect(refused).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
    expect(occupied.bag.items).toEqual([
      { itemId: 'meltan-candy', quantity: 1 },
    ]);
  });
});

describe('Gen VII-D negative validator mutations', () => {
  it('emits QST-UNIQUE when Marshadow loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/mythical.marshadow.json',
      ),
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
      'quests/mythical.marshadow.json.beats[3].effects',
    );
  });

  it('emits QST-UNIQUE when the Meltan encounter level drifts from the site band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/mythical.meltan.json',
      ),
      (value) => {
        value.uniqueEncounter.level = 11;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.meltan.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when the shadow-boxer no longer discovers Marshadow', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/interactions/nettle-talk.json'),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest === undefined,
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      expect.stringContaining('quests/mythical.marshadow.json.leads[0].source'),
    );
  });

  it('emits QST-HANDLER for an unregistered Zeraora rod handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/zeraora-rod-key-1.json',
      ),
      (value) => {
        value.handlerId = 'mythical.zeraora.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/zeraora-rod-key-1.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Meltan handler stops producing its trial flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'meltan-tide-screw-1',
      'meltan-tide-screw-2',
      'meltan-tide-screw-3',
      'meltan-seal-key-1',
      'meltan-seal-key-2',
      'meltan-seal-key-3',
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

  it('emits QST-FLAG when a Melmetal quest flag is reassigned outside its owner namespace', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/flags.json'),
      (value) => {
        const flag = value.flags.find(
          (candidate: any) =>
            candidate.id === 'mythical.melmetal.forge-relit',
        );
        flag.owner = MELTAN_QUEST_ID;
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

  it('emits QST-GATE for a badge read in a Marshadow quest objective', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/mythical.marshadow.json',
      ),
      (value) => {
        value.beats[0].objectives[0].doneWhen = {
          all: [value.beats[0].objectives[0].doneWhen, { badgeAtLeast: 1 }],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/mythical.marshadow.json',
    );
  });

  it('emits QST-GATE when a Zeraora objective reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/mythical.zeraora.json',
      ),
      (value) => {
        value.beats[0].objectives[0].doneWhen = {
          all: [
            value.beats[0].objectives[0].doneWhen,
            { questStatus: MARSHADOW_QUEST_ID, status: 'complete' },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/mythical.zeraora.json',
    );
  });
});
