import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  GIRATINA_MIRROR_STEP_HANDLER_ID,
  HEATRAN_MAGMA_TIDE_HANDLER_ID,
  PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
  advanceQuests,
  applyQuestEffects,
  calculateInstanceStats,
  conditionFactsFromSave,
  createSaveExportEnvelope,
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
  pathToAdjacent,
  tileBounds,
} from './support/world-navigation';

const PALKIA_QUEST_ID = 'legendary.palkia';
const HEATRAN_QUEST_ID = 'legendary.heatran';
const REGIGIGAS_QUEST_ID = 'legendary.regigigas';
const GIRATINA_QUEST_ID = 'legendary.giratina';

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

const palkiaQuest = loadQuest('legendary.palkia.json');
const heatranQuest = loadQuest('legendary.heatran.json');
const regigigasQuest = loadQuest('legendary.regigigas.json');
const giratinaQuest = loadQuest('legendary.giratina.json');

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

describe('Gen IV-B authored Legendary/Mythical content', () => {
  it('authors Palkia as five ordered beats with the Folded Districts signature', () => {
    expect(palkiaQuest).toMatchObject({
      id: PALKIA_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'palkia',
      title: 'The Folded Districts',
      uniqueEncounter: {
        speciesId: 'palkia',
        site: { seamLayer: 'rift' },
        level: 70,
        acquisition: 'capture',
      },
    });
    expect(palkiaQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(palkiaQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'quill-talk' },
      { interactionId: 'palkia-folded-threshold' },
    ]);
    expect(palkiaQuest.beats.map((beat) => beat.id)).toEqual([
      'wrong-street',
      'three-fold-points',
      'folded-districts',
      'straight-way',
      'torn-ribbon',
    ]);
    expect(palkiaQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      palkiaQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['legendary.palkia.folded-districts']);
    expect(palkiaQuest.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'palkia', state: 'acquired' },
    });
    expect(palkiaQuest.beats[4]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'palkia' } },
        { grantItem: { itemId: 'lustrous-globe', quantity: 1 } },
        { recordDiscovery: 'first-egg-space-stanza' },
        { setFlag: 'legendary.palkia.rift-settled' },
      ]),
    );
    expect(palkiaQuest.uniqueEncounter.formChoice).toBeUndefined();
    expect(palkiaQuest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'legendary.palkia.torn-ribbon-open' },
      ]),
    );
  });

  it('authors Heatran as four ordered beats with the Magma Tide signature', () => {
    expect(heatranQuest).toMatchObject({
      id: HEATRAN_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'heatran',
      title: 'The Magma Tide',
      uniqueEncounter: {
        speciesId: 'heatran',
        site: { lairId: 'ash-shrine-lair' },
        level: 28,
        acquisition: 'capture',
      },
    });
    expect(heatranQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'rhea-talk' },
      { interactionId: 'heatran-sluice-stone-1' },
    ]);
    expect(heatranQuest.beats.map((beat) => beat.id)).toEqual([
      'rising-ash',
      'magma-tide',
      'stone-returned',
      'boiling-heart',
    ]);
    expect(heatranQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      heatranQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['legendary.heatran.magma-tide']);
    expect(heatranQuest.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'legendary.heatran.boiling-heart-open' },
      ]),
    );
    expect(heatranQuest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'heatran' } },
        { setFlag: 'legendary.heatran.caldera-steadied' },
      ]),
    );
  });

  it('authors Regigigas as four ordered beats with the Seven-Eyed Pattern signature', () => {
    expect(regigigasQuest).toMatchObject({
      id: REGIGIGAS_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'regigigas',
      title: 'The Seven-Eyed Pattern',
      uniqueEncounter: {
        speciesId: 'regigigas',
        site: { lairId: 'snowbound-ruins-lair' },
        level: 36,
        acquisition: 'capture',
      },
    });
    expect(regigigasQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'quill-talk' },
      { interactionId: 'regigigas-maker-stanza' },
    ]);
    expect(regigigasQuest.beats.map((beat) => beat.id)).toEqual([
      'makers-stanza',
      'seven-sleepers',
      'seven-eyed-pattern',
      'kneeling-hall',
    ]);
    expect(regigigasQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      regigigasQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['legendary.regigigas.seven-eyed-pattern']);
    expect(regigigasQuest.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'legendary.regigigas.pattern-completed' },
        { setFlag: 'legendary.regigigas.heart-awake' },
        { setFlag: 'legendary.regigigas.kneeling-hall-open' },
      ]),
    );
    expect(regigigasQuest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'regigigas' } },
        { setFlag: 'legendary.regigigas.maker-stanza-complete' },
        { setFlag: 'legendary.regigigas.ruin-heart-warmed' },
      ]),
    );
  });

  it('authors Giratina as five ordered beats with the Mirror Step signature', () => {
    expect(giratinaQuest).toMatchObject({
      id: GIRATINA_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'giratina',
      title: 'The Mirror Step',
      uniqueEncounter: {
        speciesId: 'giratina',
        site: { seamLayer: 'inverse' },
        level: 70,
        acquisition: 'capture',
      },
    });
    expect(giratinaQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'quill-talk' },
      { interactionId: 'giratina-brass-shadow' },
    ]);
    expect(giratinaQuest.beats.map((beat) => beat.id)).toEqual([
      'wrong-shadow',
      'reverse-stair',
      'mirror-step',
      'anti-altar',
      'reverse-side',
    ]);
    expect(giratinaQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      giratinaQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['legendary.giratina.mirror-step']);
    expect(giratinaQuest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'legendary.giratina.reverse-side-open' },
      ]),
    );
    expect(giratinaQuest.beats[4]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'giratina' } },
        { grantItem: { itemId: 'griseous-core', quantity: 1 } },
        { recordDiscovery: 'first-egg-antimatter-stanza' },
        { setFlag: 'legendary.giratina.shadows-returned' },
      ]),
    );
  });

  it('delivers only the four admitted Gen IV form-change items', () => {
    for (const quest of [palkiaQuest, heatranQuest, regigigasQuest, giratinaQuest]) {
      const effects = quest.beats.flatMap((beat) => beat.effects ?? []);
      expect(
        effects.filter((effect) => 'grantItem' in effect).map((effect) =>
          'grantItem' in effect ? effect.grantItem.itemId : null,
        ),
      ).toEqual(
        quest.id === PALKIA_QUEST_ID
          ? ['lustrous-globe']
          : quest.id === GIRATINA_QUEST_ID
            ? ['griseous-core']
            : [],
      );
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

  it('keeps every progression condition on its own flags and its own unique slot', () => {
    const cases = [
      {
        quest: palkiaQuest,
        others: [HEATRAN_QUEST_ID, REGIGIGAS_QUEST_ID, GIRATINA_QUEST_ID],
        species: 'palkia',
      },
      {
        quest: heatranQuest,
        others: [PALKIA_QUEST_ID, REGIGIGAS_QUEST_ID, GIRATINA_QUEST_ID],
        species: 'heatran',
      },
      {
        quest: regigigasQuest,
        others: [PALKIA_QUEST_ID, HEATRAN_QUEST_ID, GIRATINA_QUEST_ID],
        species: 'regigigas',
      },
      {
        quest: giratinaQuest,
        others: [PALKIA_QUEST_ID, HEATRAN_QUEST_ID, REGIGIGAS_QUEST_ID],
        species: 'giratina',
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

const PALKIA_HANDLER_FLAGS: string[] = [
  'legendary.palkia.hinge-street',
  'legendary.palkia.hinge-stair',
  'legendary.palkia.hinge-rail',
  ...['fold-street', 'fold-stair', 'fold-rail'].flatMap((slug) => [
    `legendary.palkia.${slug}-held`,
    `legendary.palkia.${slug}-unheld`,
  ]),
  ...[1, 2, 3].flatMap((n) => [
    `legendary.palkia.seam-${n}-held`,
    `legendary.palkia.seam-${n}-unheld`,
  ]),
];
const HEATRAN_HANDLER_FLAGS: string[] = [
  ...[1, 2, 3].flatMap((n) => [
    `legendary.heatran.sluice-${n}-held`,
    `legendary.heatran.sluice-${n}-unheld`,
  ]),
  'legendary.heatran.stone-seated',
];
const REGIGIGAS_HANDLER_FLAGS: string[] = [
  'legendary.regigigas.token-stone',
  'legendary.regigigas.token-ice',
  'legendary.regigigas.token-iron',
  ...[1, 2, 3, 4, 5, 6, 7].map(
    (n) => `legendary.regigigas.eye-lamp-${n}`,
  ),
  ...[1, 2, 3, 4, 5, 6, 7].flatMap((n) => [
    `legendary.regigigas.pattern-${n}-held`,
    `legendary.regigigas.pattern-${n}-unheld`,
  ]),
];
const GIRATINA_HANDLER_FLAGS: string[] = [
  'legendary.giratina.inverse-entered',
  ...[1, 2, 3].flatMap((n) => [
    `legendary.giratina.crack-${n}-held`,
    `legendary.giratina.crack-${n}-unheld`,
  ]),
  'legendary.giratina.anti-altar-set',
];

describe('Gen IV-B code-owned handlers', () => {
  it('declares and implements every species handler with scoped writes', () => {
    const expectedDeclarations: {
      id: string;
      questId: string;
      kinds: string[];
      flags: string[];
      interactions: string[];
    }[] = [
      {
        id: PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
        questId: PALKIA_QUEST_ID,
        kinds: ['setFlag', 'choose'],
        flags: PALKIA_HANDLER_FLAGS,
        interactions: [
          'palkia-hinge-street',
          'palkia-hinge-stair',
          'palkia-hinge-rail',
          'palkia-fold-street',
          'palkia-fold-stair',
          'palkia-fold-rail',
          'palkia-seam-1',
          'palkia-seam-2',
          'palkia-seam-3',
        ],
      },
      {
        id: HEATRAN_MAGMA_TIDE_HANDLER_ID,
        questId: HEATRAN_QUEST_ID,
        kinds: ['setFlag', 'choose'],
        flags: HEATRAN_HANDLER_FLAGS,
        interactions: [
          'heatran-sluice-wheel-1',
          'heatran-sluice-wheel-2',
          'heatran-sluice-wheel-3',
          'heatran-vent-socket',
        ],
      },
      {
        id: REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
        questId: REGIGIGAS_QUEST_ID,
        kinds: ['setFlag', 'choose'],
        flags: REGIGIGAS_HANDLER_FLAGS,
        interactions: [
          'regigigas-token-stone',
          'regigigas-token-ice',
          'regigigas-token-iron',
          'regigigas-socket-stone',
          'regigigas-socket-ice',
          'regigigas-socket-iron',
          ...[1, 2, 3, 4, 5, 6, 7].map(
            (n) => `regigigas-pattern-${n}`,
          ),
        ],
      },
      {
        id: GIRATINA_MIRROR_STEP_HANDLER_ID,
        questId: GIRATINA_QUEST_ID,
        kinds: ['setFlag', 'choose'],
        flags: GIRATINA_HANDLER_FLAGS,
        interactions: [
          'giratina-summit-reflection',
          'giratina-crack-1',
          'giratina-crack-2',
          'giratina-crack-3',
          'giratina-anti-altar',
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
    expect(scopes.has(PALKIA_QUEST_ID)).toBe(true);
    expect(scopes.has(HEATRAN_QUEST_ID)).toBe(true);
    expect(scopes.has(REGIGIGAS_QUEST_ID)).toBe(true);
    expect(scopes.has(GIRATINA_QUEST_ID)).toBe(true);
  });

  it('reads Palkia\'s hinges and aligns the folds and seams in order', () => {
    for (const interactionId of [
      'palkia-hinge-street',
      'palkia-hinge-stair',
      'palkia-hinge-rail',
    ]) {
      const flagId = `legendary.palkia.${interactionId.replace('palkia-', '')}`;
      expect(
        trialResult(
          PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
          PALKIA_QUEST_ID,
          [],
          interactionId,
        ),
      ).toMatchObject({ ok: true, effects: [{ setFlag: flagId }] });
      expect(
        trialResult(
          PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
          PALKIA_QUEST_ID,
          [flagId],
          interactionId,
        ),
      ).toMatchObject({ ok: true, effects: [] });
    }
    expect(
      trialResult(
        PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
        PALKIA_QUEST_ID,
        [],
        'palkia-fold-street',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.palkia.fold-street-held' }],
    });
    expect(
      trialResult(
        PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
        PALKIA_QUEST_ID,
        ['legendary.palkia.fold-street-held'],
        'palkia-fold-stair',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.palkia.fold-stair-held' }],
    });
    expect(
      trialResult(
        PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
        PALKIA_QUEST_ID,
        ['legendary.palkia.fold-street-held'],
        'palkia-fold-rail',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.palkia.fold-rail-unheld' }],
    });
    expect(
      trialResult(
        PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
        PALKIA_QUEST_ID,
        [
          'legendary.palkia.fold-street-held',
          'legendary.palkia.fold-stair-held',
        ],
        'palkia-fold-rail',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.palkia.fold-rail-held' }],
    });
    expect(
      trialResult(
        PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
        PALKIA_QUEST_ID,
        ['legendary.palkia.fold-street-held'],
        'palkia-fold-street',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.palkia.fold-street-held' }],
    });

    let seamFlags: string[] = [];
    for (const n of [1, 2, 3]) {
      expect(
        trialResult(
          PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
          PALKIA_QUEST_ID,
          seamFlags,
          `palkia-seam-${n}`,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `legendary.palkia.seam-${n}-held` }],
      });
      seamFlags = [...seamFlags, `legendary.palkia.seam-${n}-held`];
    }
    expect(
      trialResult(
        PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
        PALKIA_QUEST_ID,
        [],
        'palkia-seam-2',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.palkia.seam-2-unheld' }],
    });
    expect(
      trialResult(
        PALKIA_FOLDED_DISTRICTS_HANDLER_ID,
        PALKIA_QUEST_ID,
        [],
        'palkia-unknown-seam',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('opens Heatran\'s sluices in order, resets the tide, and seats the Magma Stone', () => {
    let sluiceFlags: string[] = [];
    for (const n of [1, 2, 3]) {
      expect(
        trialResult(
          HEATRAN_MAGMA_TIDE_HANDLER_ID,
          HEATRAN_QUEST_ID,
          sluiceFlags,
          `heatran-sluice-wheel-${n}`,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `legendary.heatran.sluice-${n}-held` }],
      });
      sluiceFlags = [...sluiceFlags, `legendary.heatran.sluice-${n}-held`];
    }
    expect(
      trialResult(
        HEATRAN_MAGMA_TIDE_HANDLER_ID,
        HEATRAN_QUEST_ID,
        [],
        'heatran-sluice-wheel-2',
      ),
    ).toMatchObject({
      ok: true,
      effects: [
        { choose: 'legendary.heatran.sluice-1-unheld' },
        { choose: 'legendary.heatran.sluice-2-unheld' },
        { choose: 'legendary.heatran.sluice-3-unheld' },
      ],
    });
    expect(
      trialResult(
        HEATRAN_MAGMA_TIDE_HANDLER_ID,
        HEATRAN_QUEST_ID,
        [
          'legendary.heatran.sluice-1-held',
          'legendary.heatran.sluice-3-held',
        ],
        'heatran-sluice-wheel-1',
      ),
    ).toMatchObject({
      ok: true,
      effects: [
        { choose: 'legendary.heatran.sluice-1-unheld' },
        { choose: 'legendary.heatran.sluice-2-unheld' },
        { choose: 'legendary.heatran.sluice-3-unheld' },
      ],
    });
    expect(
      trialResult(
        HEATRAN_MAGMA_TIDE_HANDLER_ID,
        HEATRAN_QUEST_ID,
        [],
        'heatran-vent-socket',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'legendary.heatran.stone-seated' }],
    });
    expect(
      trialResult(
        HEATRAN_MAGMA_TIDE_HANDLER_ID,
        HEATRAN_QUEST_ID,
        ['legendary.heatran.stone-seated'],
        'heatran-vent-socket',
      ),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      trialResult(
        HEATRAN_MAGMA_TIDE_HANDLER_ID,
        HEATRAN_QUEST_ID,
        [],
        'heatran-unknown-valve',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('gathers Regigigas\'s tokens, wakes the seven lamps, and resets the pattern on a wrong beat', () => {
    for (const token of ['stone', 'ice', 'iron']) {
      const flagId = `legendary.regigigas.token-${token}`;
      expect(
        trialResult(
          REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
          REGIGIGAS_QUEST_ID,
          [],
          `regigigas-token-${token}`,
        ),
      ).toMatchObject({ ok: true, effects: [{ setFlag: flagId }] });
      expect(
        trialResult(
          REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
          REGIGIGAS_QUEST_ID,
          [flagId],
          `regigigas-token-${token}`,
        ),
      ).toMatchObject({ ok: true, effects: [] });
    }
    expect(
      trialResult(
        REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
        REGIGIGAS_QUEST_ID,
        [],
        'regigigas-socket-stone',
      ),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      trialResult(
        REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
        REGIGIGAS_QUEST_ID,
        ['legendary.regigigas.token-stone'],
        'regigigas-socket-stone',
      ),
    ).toMatchObject({
      ok: true,
      effects: [
        { setFlag: 'legendary.regigigas.eye-lamp-1' },
        { setFlag: 'legendary.regigigas.eye-lamp-2' },
        { setFlag: 'legendary.regigigas.eye-lamp-7' },
      ],
    });
    expect(
      trialResult(
        REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
        REGIGIGAS_QUEST_ID,
        [
          'legendary.regigigas.token-stone',
          'legendary.regigigas.eye-lamp-1',
          'legendary.regigigas.eye-lamp-2',
          'legendary.regigigas.eye-lamp-7',
        ],
        'regigigas-socket-stone',
      ),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      trialResult(
        REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
        REGIGIGAS_QUEST_ID,
        ['legendary.regigigas.token-ice'],
        'regigigas-socket-ice',
      ),
    ).toMatchObject({
      ok: true,
      effects: [
        { setFlag: 'legendary.regigigas.eye-lamp-3' },
        { setFlag: 'legendary.regigigas.eye-lamp-4' },
        { setFlag: 'legendary.regigigas.eye-lamp-7' },
      ],
    });
    expect(
      trialResult(
        REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
        REGIGIGAS_QUEST_ID,
        ['legendary.regigigas.token-iron'],
        'regigigas-socket-iron',
      ),
    ).toMatchObject({
      ok: true,
      effects: [
        { setFlag: 'legendary.regigigas.eye-lamp-5' },
        { setFlag: 'legendary.regigigas.eye-lamp-6' },
        { setFlag: 'legendary.regigigas.eye-lamp-7' },
      ],
    });

    expect(
      trialResult(
        REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
        REGIGIGAS_QUEST_ID,
        [],
        'regigigas-pattern-1',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.regigigas.pattern-1-held' }],
    });
    expect(
      trialResult(
        REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
        REGIGIGAS_QUEST_ID,
        ['legendary.regigigas.pattern-1-held'],
        'regigigas-pattern-2',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.regigigas.pattern-2-held' }],
    });
    const wrongBeat = trialResult(
      REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
      REGIGIGAS_QUEST_ID,
      ['legendary.regigigas.pattern-1-held'],
      'regigigas-pattern-3',
    );
    expect(wrongBeat).toMatchObject({ ok: true });
    if (wrongBeat.ok) {
      expect(wrongBeat.effects).toHaveLength(7);
      expect(wrongBeat.effects).toContainEqual({
        choose: 'legendary.regigigas.pattern-1-unheld',
      });
      expect(wrongBeat.effects).toContainEqual({
        choose: 'legendary.regigigas.pattern-7-unheld',
      });
      expect(
        wrongBeat.effects.every(
          (effect) =>
            'choose' in effect && effect.choose.endsWith('-unheld'),
        ),
      ).toBe(true);
    }
    const earlyStep = trialResult(
      REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
      REGIGIGAS_QUEST_ID,
      [
        'legendary.regigigas.pattern-1-held',
        'legendary.regigigas.pattern-2-held',
        'legendary.regigigas.pattern-4-held',
      ],
      'regigigas-pattern-3',
    );
    expect(earlyStep).toMatchObject({ ok: true });
    if (earlyStep.ok) {
      expect(earlyStep.effects).toHaveLength(7);
    }
    expect(
      trialResult(
        REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
        REGIGIGAS_QUEST_ID,
        [],
        'regigigas-unknown-plate',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('opens Giratina\'s reflection with the shard, repairs the three cracks in order, and sets the anti-altar', () => {
    expect(
      trialResult(
        GIRATINA_MIRROR_STEP_HANDLER_ID,
        GIRATINA_QUEST_ID,
        [],
        'giratina-summit-reflection',
      ),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      trialResult(
        GIRATINA_MIRROR_STEP_HANDLER_ID,
        GIRATINA_QUEST_ID,
        ['world.giratina.mirror-shard'],
        'giratina-summit-reflection',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'legendary.giratina.inverse-entered' }],
    });
    expect(
      trialResult(
        GIRATINA_MIRROR_STEP_HANDLER_ID,
        GIRATINA_QUEST_ID,
        [
          'world.giratina.mirror-shard',
          'legendary.giratina.inverse-entered',
        ],
        'giratina-summit-reflection',
      ),
    ).toMatchObject({ ok: true, effects: [] });

    const shard = 'world.giratina.mirror-shard';
    expect(
      trialResult(
        GIRATINA_MIRROR_STEP_HANDLER_ID,
        GIRATINA_QUEST_ID,
        [],
        'giratina-crack-1',
      ),
    ).toMatchObject({ ok: true, effects: [] });
    let crackFlags = [shard];
    for (const n of [1, 2, 3]) {
      expect(
        trialResult(
          GIRATINA_MIRROR_STEP_HANDLER_ID,
          GIRATINA_QUEST_ID,
          crackFlags,
          `giratina-crack-${n}`,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: `legendary.giratina.crack-${n}-held` }],
      });
      crackFlags = [...crackFlags, `legendary.giratina.crack-${n}-held`];
    }
    expect(
      trialResult(
        GIRATINA_MIRROR_STEP_HANDLER_ID,
        GIRATINA_QUEST_ID,
        [shard],
        'giratina-crack-2',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.giratina.crack-2-unheld' }],
    });
    expect(
      trialResult(
        GIRATINA_MIRROR_STEP_HANDLER_ID,
        GIRATINA_QUEST_ID,
        [shard, 'legendary.giratina.crack-2-held'],
        'giratina-crack-1',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.giratina.crack-1-unheld' }],
    });
    expect(
      trialResult(
        GIRATINA_MIRROR_STEP_HANDLER_ID,
        GIRATINA_QUEST_ID,
        [],
        'giratina-anti-altar',
      ),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      trialResult(
        GIRATINA_MIRROR_STEP_HANDLER_ID,
        GIRATINA_QUEST_ID,
        [shard],
        'giratina-anti-altar',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'legendary.giratina.anti-altar-set' }],
    });
    expect(
      trialResult(
        GIRATINA_MIRROR_STEP_HANDLER_ID,
        GIRATINA_QUEST_ID,
        [shard, 'legendary.giratina.anti-altar-set'],
        'giratina-anti-altar',
      ),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      trialResult(
        GIRATINA_MIRROR_STEP_HANDLER_ID,
        GIRATINA_QUEST_ID,
        [shard],
        'giratina-unknown-crack',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('rejects a handler invocation with the wrong quest scope', () => {
    const snapshot = gameSnapshot();
    for (const [handlerId, interactionId] of [
      [PALKIA_FOLDED_DISTRICTS_HANDLER_ID, 'palkia-fold-street'],
      [HEATRAN_MAGMA_TIDE_HANDLER_ID, 'heatran-sluice-wheel-1'],
      [REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID, 'regigigas-pattern-1'],
      [GIRATINA_MIRROR_STEP_HANDLER_ID, 'giratina-crack-1'],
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
      id: 'legendary.palkia.test-guard',
      scope: PALKIA_QUEST_ID,
      milestone: 'M3' as const,
      allowedFlagWrites: [],
      allowedEffectKinds: [],
    };
    const snapshot = gameSnapshot();
    const invocation = {
      handlerId: declaration.id,
      ownerQuestId: PALKIA_QUEST_ID,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId: 'palkia-fold-street',
    };
    const implementation = () => [
      { setFlag: 'legendary.palkia.rift-settled' as const },
    ];
    const registry = { [declaration.id]: implementation };
    expect(runQuestHandler(invocation, registry, [declaration])).toMatchObject({
      ok: false,
      reason: 'undeclared-effect',
    });
    expect(
      runQuestHandler(invocation, registry, [
        { ...declaration, allowedEffectKinds: ['setFlag'] },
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

describe('Gen IV-B beat progression', () => {
  const definitions = {
    [PALKIA_QUEST_ID]: palkiaQuest,
    [HEATRAN_QUEST_ID]: heatranQuest,
    [REGIGIGAS_QUEST_ID]: regigigasQuest,
    [GIRATINA_QUEST_ID]: giratinaQuest,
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

  it('walks Palkia from the Wrong-Street through the Folded Districts and the Straight Way to the capture', () => {
    let current = beatSeed(
      PALKIA_QUEST_ID,
      'wrong-street',
      [
        'world.palkia.epigrapher-heard',
        'world.palkia.threshold-read',
        'world.palkia.fragment-street-read',
        'world.palkia.fragment-stair-read',
        'world.palkia.fragment-rail-read',
      ],
      'palkia',
    );
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[PALKIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'three-fold-points',
    });

    current = withFlags(result.snapshot, [
      'legendary.palkia.hinge-street',
      'legendary.palkia.hinge-stair',
      'legendary.palkia.hinge-rail',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[PALKIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'folded-districts',
    });

    current = withFlags(result.snapshot, [
      'legendary.palkia.fold-street-held',
      'legendary.palkia.fold-stair-held',
      'legendary.palkia.fold-rail-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[PALKIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'straight-way',
    });
    expect(result.snapshot.flags).toContain('legendary.palkia.path-unfolded');

    current = withFlags(result.snapshot, [
      'legendary.palkia.seam-1-held',
      'legendary.palkia.seam-2-held',
      'legendary.palkia.seam-3-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[PALKIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'torn-ribbon',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.palkia.torn-ribbon-open',
    );

    current = withUniqueSlot(result.snapshot, 'palkia', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[PALKIA_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'torn-ribbon',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.palkia.rift-settled',
        'discovery.first-egg-space-stanza',
      ]),
    );
    expect(
      result.snapshot.bag.items.find(
        (stack) => stack.itemId === 'lustrous-globe',
      ),
    ).toMatchObject({ quantity: 1 });
    expect(result.events).toEqual([
      {
        type: 'beat-complete',
        questId: PALKIA_QUEST_ID,
        beatId: 'torn-ribbon',
      },
      { type: 'quest-complete', questId: PALKIA_QUEST_ID },
    ]);

    const notYet = advanceQuests(
      beatSeed(PALKIA_QUEST_ID, 'torn-ribbon', [], 'palkia'),
      {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      },
    );
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[PALKIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'torn-ribbon',
    });
  });

  it('walks Heatran from the Rising Ash through the Magma Tide and the returned stone to the capture', () => {
    let current = beatSeed(
      HEATRAN_QUEST_ID,
      'rising-ash',
      [
        'world.heatran.keeper-heard',
        'world.heatran.sluice-stone-1-read',
        'world.heatran.sluice-stone-2-read',
        'world.heatran.sluice-stone-3-read',
        'world.heatran.magma-socket-read',
      ],
      'heatran',
    );
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[HEATRAN_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'magma-tide',
    });

    current = withFlags(result.snapshot, [
      'legendary.heatran.sluice-1-held',
      'legendary.heatran.sluice-2-held',
      'legendary.heatran.sluice-3-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[HEATRAN_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'stone-returned',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.heatran.path-cooled',
        'legendary.heatran.magma-stone-revealed',
      ]),
    );

    current = withFlags(result.snapshot, [
      'legendary.heatran.stone-seated',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[HEATRAN_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'boiling-heart',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.heatran.boiling-heart-open',
    );

    current = withUniqueSlot(result.snapshot, 'heatran', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[HEATRAN_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'boiling-heart',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.heatran.caldera-steadied',
    );
    expect(result.snapshot.bag.items).toEqual([]);

    const notYet = advanceQuests(
      beatSeed(HEATRAN_QUEST_ID, 'boiling-heart', [], 'heatran'),
      {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      },
    );
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[HEATRAN_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'boiling-heart',
    });
  });

  it('walks Regigigas from the Maker stanza through the lamps and the pattern to the capture', () => {
    let current = beatSeed(
      REGIGIGAS_QUEST_ID,
      'makers-stanza',
      [
        'world.regigigas.epigrapher-heard',
        'world.regigigas.maker-stanza-read',
        'world.regigigas.seal-read',
      ],
      'regigigas',
    );
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[REGIGIGAS_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'seven-sleepers',
    });

    current = withFlags(result.snapshot, [
      'legendary.regigigas.token-stone',
      'legendary.regigigas.token-ice',
      'legendary.regigigas.token-iron',
      ...[1, 2, 3, 4, 5, 6, 7].map(
        (n) => `legendary.regigigas.eye-lamp-${n}`,
      ),
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[REGIGIGAS_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'seven-eyed-pattern',
    });

    current = withFlags(result.snapshot, [
      ...[1, 2, 3, 4, 5, 6, 7].map(
        (n) => `legendary.regigigas.pattern-${n}-held`,
      ),
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[REGIGIGAS_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'kneeling-hall',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.regigigas.pattern-completed',
        'legendary.regigigas.heart-awake',
        'legendary.regigigas.kneeling-hall-open',
      ]),
    );

    current = withUniqueSlot(result.snapshot, 'regigigas', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[REGIGIGAS_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'kneeling-hall',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.regigigas.maker-stanza-complete',
        'legendary.regigigas.ruin-heart-warmed',
      ]),
    );
    expect(result.snapshot.bag.items).toEqual([]);

    const notYet = advanceQuests(
      beatSeed(REGIGIGAS_QUEST_ID, 'kneeling-hall', [], 'regigigas'),
      {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      },
    );
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[REGIGIGAS_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'kneeling-hall',
    });
  });

  it('walks Giratina from the Wrong Shadow through the mirror cracks and the anti-altar to the capture', () => {
    let current = beatSeed(
      GIRATINA_QUEST_ID,
      'wrong-shadow',
      [
        'world.giratina.epigrapher-heard',
        'world.giratina.brass-shadow-read',
        'world.giratina.mirror-crack-1-read',
        'world.giratina.mirror-crack-2-read',
        'world.giratina.mirror-crack-3-read',
        'world.giratina.mirror-shard',
      ],
      'giratina',
    );
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[GIRATINA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'reverse-stair',
    });

    current = withFlags(result.snapshot, [
      'legendary.giratina.inverse-entered',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[GIRATINA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'mirror-step',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.giratina.reverse-stair-mapped',
    );

    current = withFlags(result.snapshot, [
      'legendary.giratina.crack-1-held',
      'legendary.giratina.crack-2-held',
      'legendary.giratina.crack-3-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[GIRATINA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'anti-altar',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.giratina.mirror-stair-repaired',
    );

    current = withFlags(result.snapshot, [
      'legendary.giratina.anti-altar-set',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[GIRATINA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'reverse-side',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.giratina.reverse-side-open',
    );

    current = withUniqueSlot(result.snapshot, 'giratina', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[GIRATINA_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'reverse-side',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.giratina.shadows-returned',
        'discovery.first-egg-antimatter-stanza',
      ]),
    );
    expect(
      result.snapshot.bag.items.find(
        (stack) => stack.itemId === 'griseous-core',
      ),
    ).toMatchObject({ quantity: 1 });

    const notYet = advanceQuests(
      beatSeed(GIRATINA_QUEST_ID, 'reverse-side', [], 'giratina'),
      {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      },
    );
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[GIRATINA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'reverse-side',
    });
  });

  it('clears the whole Heatran tide and the whole Regigigas pattern through their exclusive groups', () => {
    const groups = flagGroups();
    const heatranSnapshot = gameSnapshot({
      flags: [
        'legendary.heatran.sluice-1-held',
        'legendary.heatran.sluice-3-held',
      ],
    });
    const heatranResult = runQuestHandler(
      {
        handlerId: HEATRAN_MAGMA_TIDE_HANDLER_ID,
        ownerQuestId: HEATRAN_QUEST_ID,
        snapshot: heatranSnapshot,
        facts: conditionFactsFromSave(heatranSnapshot),
        interactionId: 'heatran-sluice-wheel-2',
      },
      PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
      PRODUCTION_QUEST_HANDLER_REGISTRY,
    );
    if (!heatranResult.ok) throw new Error(heatranResult.reason);
    const heatranApplied = applyQuestEffects(
      heatranSnapshot,
      heatranResult.effects,
      { flagGroups: groups },
    );
    if (!heatranApplied.ok) throw new Error(heatranApplied.reason);
    expect(heatranApplied.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.heatran.sluice-1-unheld',
        'legendary.heatran.sluice-2-unheld',
        'legendary.heatran.sluice-3-unheld',
      ]),
    );
    expect(heatranApplied.snapshot.flags).not.toContain(
      'legendary.heatran.sluice-1-held',
    );
    expect(heatranApplied.snapshot.flags).not.toContain(
      'legendary.heatran.sluice-2-held',
    );

    const regigigasSnapshot = gameSnapshot({
      flags: [
        'legendary.regigigas.pattern-1-held',
      ],
    });
    const regigigasResult = runQuestHandler(
      {
        handlerId: REGIGIGAS_SEVEN_EYED_PATTERN_HANDLER_ID,
        ownerQuestId: REGIGIGAS_QUEST_ID,
        snapshot: regigigasSnapshot,
        facts: conditionFactsFromSave(regigigasSnapshot),
        interactionId: 'regigigas-pattern-3',
      },
      PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
      PRODUCTION_QUEST_HANDLER_REGISTRY,
    );
    if (!regigigasResult.ok) throw new Error(regigigasResult.reason);
    const regigigasApplied = applyQuestEffects(
      regigigasSnapshot,
      regigigasResult.effects,
      { flagGroups: groups },
    );
    if (!regigigasApplied.ok) throw new Error(regigigasApplied.reason);
    expect(regigigasApplied.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.regigigas.pattern-1-unheld',
        'legendary.regigigas.pattern-2-unheld',
        'legendary.regigigas.pattern-7-unheld',
      ]),
    );
    expect(regigigasApplied.snapshot.flags).not.toContain(
      'legendary.regigigas.pattern-1-held',
    );
    expect(regigigasApplied.snapshot.flags).not.toContain(
      'legendary.regigigas.pattern-2-held',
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

describe('Gen IV-B map wiring and reachability', () => {
  async function expectRoom(config: {
    readonly id: string;
    readonly zoneId: string;
    readonly speciesId: string;
    readonly uniqueId: string;
    readonly exitId: string;
    readonly targetSubArea: string;
    readonly targetAnchor: string;
    readonly reason: RegExp;
    readonly props: readonly string[];
  }) {
    const room = await world.loadMap(config.id);
    expect(room).toMatchObject({
      id: config.id,
      zoneId: config.zoneId,
      subAreaId: config.id,
      environment: 'interior',
    });
    const index = world.worldIndexByMapId[config.id];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(config.reason);
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: config.uniqueId,
        role: 'unique',
        referenceId: config.speciesId,
      }),
    );
    const entry = room.spawns.find((spawn) => spawn.role === 'entry');
    if (entry === undefined) throw new Error('The room needs an entry spawn.');
    expect(
      stepPlayer(
        room,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe(config.exitId);
    expect(
      room.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === config.exitId,
      ),
    ).toMatchObject({
      target: {
        zoneId: config.zoneId,
        subAreaId: config.targetSubArea,
        anchorId: config.targetAnchor,
      },
    });
    assertSpawnApproachable(room, entry, config.uniqueId);
    for (const objectId of config.props) {
      assertPropReachable(room, entry, objectId);
    }
    expect(
      room.objects.filter((object) => object.kind === 'light').length,
    ).toBeLessThanOrEqual(10);
  }

  it('gates the Torn Ribbon and wires Palkia\'s Rift trials', async () => {
    const rift = await world.loadMap('seam-rift');
    expect(rift.spawns.some((spawn) => spawn.role === 'unique')).toBe(false);
    for (const objectId of [
      'palkia-folded-threshold',
      'palkia-fragment-street',
      'palkia-fragment-stair',
      'palkia-fragment-rail',
      'palkia-hinge-street',
      'palkia-hinge-stair',
      'palkia-hinge-rail',
      'palkia-fold-street',
      'palkia-fold-stair',
      'palkia-fold-rail',
      'palkia-seam-1',
      'palkia-seam-2',
      'palkia-seam-3',
    ]) {
      expect(rift.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(rift, playerStart(rift), objectId);
    }
    expect(
      rift.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'seam-rift-torn-ribbon-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.palkia.torn-ribbon-open',
      target: {
        zoneId: 'seam',
        subAreaId: 'seam-rift-torn-ribbon',
        anchorId: 'torn-ribbon-entry',
      },
    });
    expect(rift.spawns).toContainEqual(
      expect.objectContaining({
        id: 'seam-rift-torn-ribbon-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(
        rift,
        { tileX: 33, tileY: 16, facing: 'up' },
        'up',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        rift,
        { tileX: 33, tileY: 16, facing: 'up' },
        'up',
        new Set(['legendary.palkia.torn-ribbon-open']),
      ).transition?.id,
    ).toBe('seam-rift-torn-ribbon-entrance');
    await expectRoom({
      id: 'seam-rift-torn-ribbon',
      zoneId: 'seam',
      speciesId: 'palkia',
      uniqueId: 'torn-ribbon-palkia',
      exitId: 'torn-ribbon-exit',
      targetSubArea: 'rift',
      targetAnchor: 'seam-rift-torn-ribbon-exit',
      reason: /Torn Ribbon/,
      props: [
        'torn-ribbon-fold-west',
        'torn-ribbon-fold-east',
        'torn-ribbon-rift-settled',
      ],
    });
  }, 240000);

  it('gates the Boiling Heart and wires Heatran\'s Ash Shrine trials', async () => {
    const shrine = await world.loadMap('ash-shrine');
    expect(shrine.spawns.some((spawn) => spawn.role === 'unique')).toBe(false);
    for (const objectId of [
      'heatran-sluice-stone-1',
      'heatran-sluice-stone-2',
      'heatran-sluice-stone-3',
      'heatran-magma-socket',
      'heatran-sluice-wheel-1',
      'heatran-sluice-wheel-2',
      'heatran-sluice-wheel-3',
      'heatran-vent-socket',
    ]) {
      expect(shrine.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(shrine, playerStart(shrine), objectId);
    }
    expect(
      shrine.objects.find(
        (object) => object.kind === 'prop' && object.id === 'heatran-magma-stone',
      ),
    ).toMatchObject({
      kind: 'prop',
      visibleWhenFlag: 'legendary.heatran.magma-stone-revealed',
    });
    assertPropReachable(shrine, playerStart(shrine), 'heatran-magma-stone');
    expect(
      shrine.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'ash-shrine-boiling-heart-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.heatran.boiling-heart-open',
      target: {
        zoneId: 'cinder-caldera',
        subAreaId: 'ash-shrine-boiling-heart',
        anchorId: 'boiling-heart-entry',
      },
    });
    expect(shrine.spawns).toContainEqual(
      expect.objectContaining({
        id: 'ash-shrine-boiling-heart-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(
        shrine,
        { tileX: 30, tileY: 19, facing: 'up' },
        'up',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        shrine,
        { tileX: 30, tileY: 19, facing: 'up' },
        'up',
        new Set(['legendary.heatran.boiling-heart-open']),
      ).transition?.id,
    ).toBe('ash-shrine-boiling-heart-entrance');
    await expectRoom({
      id: 'ash-shrine-boiling-heart',
      zoneId: 'cinder-caldera',
      speciesId: 'heatran',
      uniqueId: 'boiling-heart-heatran',
      exitId: 'boiling-heart-exit',
      targetSubArea: 'ash-shrine',
      targetAnchor: 'ash-shrine-boiling-heart-exit',
      reason: /Boiling Heart/,
      props: [
        'boiling-heart-vent-west',
        'boiling-heart-vent-east',
        'boiling-heart-caldera-steadied',
      ],
    });
  }, 240000);

  it('gates the Kneeling Hall and wires Regigigas\'s Snowbound Ruins trials', async () => {
    const ruins = await world.loadMap('snowbound-ruins');
    expect(ruins.spawns.some((spawn) => spawn.role === 'unique')).toBe(false);
    for (const objectId of [
      'regigigas-seven-eye-seal',
      'regigigas-token-stone',
      'regigigas-token-ice',
      'regigigas-token-iron',
      'regigigas-socket-stone',
      'regigigas-socket-ice',
      'regigigas-socket-iron',
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => `regigigas-pattern-${n}`),
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => `regigigas-eye-lamp-${n}`),
    ]) {
      expect(ruins.objects).toContainEqual(
        expect.objectContaining({ kind: 'prop', id: objectId }),
      );
      assertPropReachable(ruins, playerStart(ruins), objectId);
    }
    for (const [n, objectId] of [1, 2, 3, 4, 5, 6, 7].map(
      (value) => [value, `regigigas-eye-lamp-${value}`] as const,
    )) {
      expect(
        ruins.objects.find(
          (object) => object.kind === 'prop' && object.id === objectId,
        ),
      ).toMatchObject({
        visibleWhenFlag: `legendary.regigigas.eye-lamp-${n}`,
      });
    }
    expect(
      ruins.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'snowbound-ruins-kneeling-hall-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.regigigas.kneeling-hall-open',
      target: {
        zoneId: 'frostveil',
        subAreaId: 'snowbound-ruins-kneeling-hall',
        anchorId: 'kneeling-hall-entry',
      },
    });
    expect(ruins.spawns).toContainEqual(
      expect.objectContaining({
        id: 'snowbound-ruins-kneeling-hall-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(
        ruins,
        { tileX: 12, tileY: 10, facing: 'up' },
        'up',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        ruins,
        { tileX: 12, tileY: 10, facing: 'up' },
        'up',
        new Set(['legendary.regigigas.kneeling-hall-open']),
      ).transition?.id,
    ).toBe('snowbound-ruins-kneeling-hall-entrance');
    await expectRoom({
      id: 'snowbound-ruins-kneeling-hall',
      zoneId: 'frostveil',
      speciesId: 'regigigas',
      uniqueId: 'kneeling-hall-regigigas',
      exitId: 'kneeling-hall-exit',
      targetSubArea: 'snowbound-ruins',
      targetAnchor: 'snowbound-ruins-kneeling-hall-exit',
      reason: /Kneeling Hall/,
      props: [
        'kneeling-hall-eye-west',
        'kneeling-hall-eye-east',
        'kneeling-hall-heart-warm',
      ],
    });

    const stair = await world.loadMap('written-stair');
    expect(stair.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'regigigas-maker-stanza',
        interactionId: 'regigigas-maker-stanza',
      }),
    );
    assertPropReachable(stair, playerStart(stair), 'regigigas-maker-stanza');
  }, 240000);

  it('gates the Reverse Side, wires Giratina\'s Written Stair and Inverse trials, and opens the mirror', async () => {
    const stair = await world.loadMap('written-stair');
    for (const objectId of [
      'giratina-brass-shadow',
      'giratina-summit-reflection',
      'giratina-mirror-crack-1',
      'giratina-mirror-crack-2',
      'giratina-mirror-crack-3',
      'giratina-mirror-shard',
      'written-stair-shadows-restored',
    ]) {
      expect(stair.objects).toContainEqual(
        expect.objectContaining({ kind: 'prop', id: objectId }),
      );
      assertPropReachable(stair, playerStart(stair), objectId);
    }
    expect(
      stair.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'written-stair-giratina-mirror',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.giratina.inverse-entered',
      target: {
        zoneId: 'seam',
        subAreaId: 'inverse',
        anchorId: 'seam-inverse-giratina-reflection-entry',
      },
    });
    expect(
      stepPlayer(
        stair,
        { tileX: 12, tileY: 7, facing: 'down' },
        'down',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        stair,
        { tileX: 12, tileY: 7, facing: 'down' },
        'down',
        new Set(['legendary.giratina.inverse-entered']),
      ).transition?.id,
    ).toBe('written-stair-giratina-mirror');

    const inverse = await world.loadMap('seam-inverse');
    expect(inverse.spawns.some((spawn) => spawn.role === 'unique')).toBe(false);
    for (const objectId of [
      'giratina-crack-1',
      'giratina-crack-2',
      'giratina-crack-3',
      'giratina-anti-altar',
      'seam-inverse-cracks-closed',
    ]) {
      expect(inverse.objects).toContainEqual(
        expect.objectContaining({ kind: 'prop', id: objectId }),
      );
      assertPropReachable(inverse, playerStart(inverse), objectId);
    }
    expect(inverse.spawns).toContainEqual(
      expect.objectContaining({
        id: 'seam-inverse-giratina-reflection-entry',
        role: 'entry',
      }),
    );
    expect(
      inverse.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'seam-inverse-reverse-side-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.giratina.reverse-side-open',
      target: {
        zoneId: 'seam',
        subAreaId: 'seam-inverse-reverse-side',
        anchorId: 'reverse-side-entry',
      },
    });
    expect(inverse.spawns).toContainEqual(
      expect.objectContaining({
        id: 'seam-inverse-reverse-side-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(
        inverse,
        { tileX: 23, tileY: 10, facing: 'up' },
        'up',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        inverse,
        { tileX: 23, tileY: 10, facing: 'up' },
        'up',
        new Set(['legendary.giratina.reverse-side-open']),
      ).transition?.id,
    ).toBe('seam-inverse-reverse-side-entrance');
    await expectRoom({
      id: 'seam-inverse-reverse-side',
      zoneId: 'seam',
      speciesId: 'giratina',
      uniqueId: 'reverse-side-giratina',
      exitId: 'reverse-side-exit',
      targetSubArea: 'inverse',
      targetAnchor: 'seam-inverse-reverse-side-exit',
      reason: /Reverse Side/,
      props: [
        'reverse-side-mirror-west',
        'reverse-side-mirror-east',
        'reverse-side-shadows-returned',
      ],
    });
  }, 240000);
});

const PALKIA_LEAD_FLAGS = [
  'world.palkia.epigrapher-heard',
  'world.palkia.threshold-read',
  'world.palkia.fragment-street-read',
  'world.palkia.fragment-stair-read',
  'world.palkia.fragment-rail-read',
] as const;
const HEATRAN_LEAD_FLAGS = [
  'world.heatran.keeper-heard',
  'world.heatran.sluice-stone-1-read',
  'world.heatran.sluice-stone-2-read',
  'world.heatran.sluice-stone-3-read',
  'world.heatran.magma-socket-read',
] as const;
const REGIGIGAS_LEAD_FLAGS = [
  'world.regigigas.epigrapher-heard',
  'world.regigigas.maker-stanza-read',
  'world.regigigas.seal-read',
] as const;
const GIRATINA_LEAD_FLAGS = [
  'world.giratina.epigrapher-heard',
  'world.giratina.brass-shadow-read',
  'world.giratina.mirror-crack-1-read',
  'world.giratina.mirror-crack-2-read',
  'world.giratina.mirror-crack-3-read',
  'world.giratina.mirror-shard',
] as const;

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
  readonly discoveryId?: string;
}

const PALKIA_SCENARIO: UniqueScenario = {
  questId: PALKIA_QUEST_ID,
  beatId: 'torn-ribbon',
  flags: [
    ...PALKIA_LEAD_FLAGS,
    'legendary.palkia.hinge-street',
    'legendary.palkia.hinge-stair',
    'legendary.palkia.hinge-rail',
    'legendary.palkia.fold-street-held',
    'legendary.palkia.fold-stair-held',
    'legendary.palkia.fold-rail-held',
    'legendary.palkia.path-unfolded',
    'legendary.palkia.seam-1-held',
    'legendary.palkia.seam-2-held',
    'legendary.palkia.seam-3-held',
    'legendary.palkia.torn-ribbon-open',
  ],
  zoneId: 'seam',
  subAreaId: 'seam-rift-torn-ribbon',
  entryAnchor: 'torn-ribbon-entry',
  spawnId: 'torn-ribbon-palkia',
  speciesId: 'palkia',
  level: 70,
  worldChangeFlags: ['legendary.palkia.rift-settled'],
  itemId: 'lustrous-globe',
  discoveryId: 'first-egg-space-stanza',
};

const HEATRAN_SCENARIO: UniqueScenario = {
  questId: HEATRAN_QUEST_ID,
  beatId: 'boiling-heart',
  flags: [
    ...HEATRAN_LEAD_FLAGS,
    'legendary.heatran.sluice-1-held',
    'legendary.heatran.sluice-2-held',
    'legendary.heatran.sluice-3-held',
    'legendary.heatran.path-cooled',
    'legendary.heatran.magma-stone-revealed',
    'legendary.heatran.stone-seated',
    'legendary.heatran.boiling-heart-open',
  ],
  zoneId: 'cinder-caldera',
  subAreaId: 'ash-shrine-boiling-heart',
  entryAnchor: 'boiling-heart-entry',
  spawnId: 'boiling-heart-heatran',
  speciesId: 'heatran',
  level: 28,
  worldChangeFlags: ['legendary.heatran.caldera-steadied'],
};

const REGIGIGAS_SCENARIO: UniqueScenario = {
  questId: REGIGIGAS_QUEST_ID,
  beatId: 'kneeling-hall',
  flags: [
    ...REGIGIGAS_LEAD_FLAGS,
    'legendary.regigigas.token-stone',
    'legendary.regigigas.token-ice',
    'legendary.regigigas.token-iron',
    ...[1, 2, 3, 4, 5, 6, 7].map(
      (n) => `legendary.regigigas.eye-lamp-${n}`,
    ),
    ...[1, 2, 3, 4, 5, 6, 7].map(
      (n) => `legendary.regigigas.pattern-${n}-held`,
    ),
    'legendary.regigigas.pattern-completed',
    'legendary.regigigas.heart-awake',
    'legendary.regigigas.kneeling-hall-open',
  ],
  zoneId: 'frostveil',
  subAreaId: 'snowbound-ruins-kneeling-hall',
  entryAnchor: 'kneeling-hall-entry',
  spawnId: 'kneeling-hall-regigigas',
  speciesId: 'regigigas',
  level: 36,
  worldChangeFlags: [
    'legendary.regigigas.maker-stanza-complete',
    'legendary.regigigas.ruin-heart-warmed',
  ],
};

const GIRATINA_SCENARIO: UniqueScenario = {
  questId: GIRATINA_QUEST_ID,
  beatId: 'reverse-side',
  flags: [
    ...GIRATINA_LEAD_FLAGS,
    'legendary.giratina.inverse-entered',
    'legendary.giratina.reverse-stair-mapped',
    'legendary.giratina.crack-1-held',
    'legendary.giratina.crack-2-held',
    'legendary.giratina.crack-3-held',
    'legendary.giratina.mirror-stair-repaired',
    'legendary.giratina.anti-altar-set',
    'legendary.giratina.reverse-side-open',
  ],
  zoneId: 'seam',
  subAreaId: 'seam-inverse-reverse-side',
  entryAnchor: 'reverse-side-entry',
  spawnId: 'reverse-side-giratina',
  speciesId: 'giratina',
  level: 70,
  worldChangeFlags: ['legendary.giratina.shadows-returned'],
  itemId: 'griseous-core',
  discoveryId: 'first-egg-antimatter-stanza',
};

describe('Gen IV-B runtime quest flow', () => {
  it('discovers Palkia, Regigigas, and Giratina from the dig-camp epigrapher', async () => {
    const { controller } = await openJourney(
      atLocation({
        zoneId: 'wayfarer',
        subAreaId: 'dig-camp',
        anchorId: 'at-12-13',
      }),
    );
    await faceAndInteract(controller, 'quill');
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[PALKIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'wrong-street',
    });
    expect(state.save?.quests[REGIGIGAS_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'makers-stanza',
    });
    expect(state.save?.quests[GIRATINA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'wrong-shadow',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.palkia.epigrapher-heard',
        'world.regigigas.epigrapher-heard',
        'world.giratina.epigrapher-heard',
      ]),
    );
    controller.dispose();
  }, 180000);

  it('discovers Heatran from the hot-springs keeper in the Cinder Caldera gym', async () => {
    const { controller } = await openJourney(
      atLocation({
        zoneId: 'cinder-caldera',
        subAreaId: 'rhea-gym',
        anchorId: 'at-7-5',
      }),
    );
    await faceAndInteract(controller, 'rhea');
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[HEATRAN_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'rising-ash',
    });
    expect(state.save?.flags).toContain('world.heatran.keeper-heard');
    controller.dispose();
  }, 180000);

  it('discovers each quest from its environmental lead as well', async () => {
    const cases = [
      {
        questId: PALKIA_QUEST_ID,
        beatId: 'wrong-street',
        flag: 'world.palkia.threshold-read',
        objectId: 'palkia-folded-threshold',
        location: {
          zoneId: 'seam',
          subAreaId: 'rift',
          anchorId: 'at-4-4',
        },
      },
      {
        questId: HEATRAN_QUEST_ID,
        beatId: 'rising-ash',
        flag: 'world.heatran.sluice-stone-1-read',
        objectId: 'heatran-sluice-stone-1',
        location: {
          zoneId: 'cinder-caldera',
          subAreaId: 'ash-shrine',
          anchorId: 'at-5-23',
        },
      },
      {
        questId: REGIGIGAS_QUEST_ID,
        beatId: 'makers-stanza',
        flag: 'world.regigigas.maker-stanza-read',
        objectId: 'regigigas-maker-stanza',
        discoveryFlag: 'discovery.regigigas-maker-stanza',
        location: {
          zoneId: 'wayfarer',
          subAreaId: 'written-stair',
          anchorId: 'at-22-27',
        },
      },
      {
        questId: GIRATINA_QUEST_ID,
        beatId: 'wrong-shadow',
        flag: 'world.giratina.brass-shadow-read',
        objectId: 'giratina-brass-shadow',
        location: {
          zoneId: 'wayfarer',
          subAreaId: 'written-stair',
          anchorId: 'at-14-7',
        },
      },
    ];
    for (const entry of cases) {
      const journey = await openJourney(
        atLocation(entry.location as LocationState),
      );
      await faceAndInteract(journey.controller, entry.objectId);
      const state = journey.controller.store.getState();
      expect(state.error, entry.objectId).toBeNull();
      expect(state.save?.quests[entry.questId]).toEqual({
        status: 'active',
        beatId: entry.beatId,
      });
      expect(state.save?.flags).toContain(entry.flag);
      if ('discoveryFlag' in entry && entry.discoveryFlag !== undefined) {
        expect(state.save?.flags).toContain(entry.discoveryFlag);
      }
      journey.controller.dispose();
    }
  }, 240000);
});

describe('Gen IV-B trial runtime', () => {
  it('walks Palkia\'s hinges, folds, and seams through the production interactions', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: PALKIA_QUEST_ID,
        beatId: 'three-fold-points',
        flags: [...PALKIA_LEAD_FLAGS],
        location: {
          zoneId: 'seam',
          subAreaId: 'rift',
          anchorId: 'at-4-4',
        },
      }),
    );
    const steps = [
      ['palkia-hinge-street', 'legendary.palkia.hinge-street'],
      ['palkia-hinge-stair', 'legendary.palkia.hinge-stair'],
      ['palkia-hinge-rail', 'legendary.palkia.hinge-rail'],
      ['palkia-fold-street', 'legendary.palkia.fold-street-held'],
      ['palkia-fold-stair', 'legendary.palkia.fold-stair-held'],
      ['palkia-fold-rail', 'legendary.palkia.fold-rail-held'],
      ['palkia-seam-1', 'legendary.palkia.seam-1-held'],
      ['palkia-seam-2', 'legendary.palkia.seam-2-held'],
      ['palkia-seam-3', 'legendary.palkia.seam-3-held'],
    ] as const;
    for (const [objectId, flagId] of steps) {
      await faceAndInteract(controller, objectId);
      const state = controller.store.getState();
      expect(state.error, objectId).toBeNull();
      expect(state.save?.flags, objectId).toContain(flagId);
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.quests[PALKIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'torn-ribbon',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.palkia.path-unfolded',
        'legendary.palkia.torn-ribbon-open',
      ]),
    );
    controller.dispose();
  }, 240000);

  it('walks Heatran\'s sluices and seats the Magma Stone through the production interactions', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: HEATRAN_QUEST_ID,
        beatId: 'magma-tide',
        flags: [...HEATRAN_LEAD_FLAGS],
        location: {
          zoneId: 'cinder-caldera',
          subAreaId: 'ash-shrine',
          anchorId: 'at-18-15',
        },
      }),
    );
    for (const [objectId, flagId] of [
      ['heatran-sluice-wheel-1', 'legendary.heatran.sluice-1-held'],
      ['heatran-sluice-wheel-2', 'legendary.heatran.sluice-2-held'],
      ['heatran-sluice-wheel-3', 'legendary.heatran.sluice-3-held'],
      ['heatran-vent-socket', 'legendary.heatran.stone-seated'],
    ] as const) {
      await faceAndInteract(controller, objectId);
      const state = controller.store.getState();
      expect(state.error, objectId).toBeNull();
      expect(state.save?.flags, objectId).toContain(flagId);
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.quests[HEATRAN_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'boiling-heart',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.heatran.path-cooled',
        'legendary.heatran.magma-stone-revealed',
        'legendary.heatran.boiling-heart-open',
      ]),
    );
    controller.dispose();
  }, 240000);

  it('walks Regigigas\'s lamps and seven-eyed pattern through the production interactions', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: REGIGIGAS_QUEST_ID,
        beatId: 'seven-sleepers',
        flags: [...REGIGIGAS_LEAD_FLAGS],
        location: {
          zoneId: 'frostveil',
          subAreaId: 'snowbound-ruins',
          anchorId: 'at-9-9',
        },
      }),
    );
    const steps = [
      ['regigigas-token-stone', 'legendary.regigigas.token-stone'],
      ['regigigas-token-ice', 'legendary.regigigas.token-ice'],
      ['regigigas-token-iron', 'legendary.regigigas.token-iron'],
      ['regigigas-socket-stone', 'legendary.regigigas.eye-lamp-1'],
      ['regigigas-socket-ice', 'legendary.regigigas.eye-lamp-3'],
      ['regigigas-socket-iron', 'legendary.regigigas.eye-lamp-5'],
      ['regigigas-pattern-1', 'legendary.regigigas.pattern-1-held'],
      ['regigigas-pattern-2', 'legendary.regigigas.pattern-2-held'],
      ['regigigas-pattern-3', 'legendary.regigigas.pattern-3-held'],
      ['regigigas-pattern-4', 'legendary.regigigas.pattern-4-held'],
      ['regigigas-pattern-5', 'legendary.regigigas.pattern-5-held'],
      ['regigigas-pattern-6', 'legendary.regigigas.pattern-6-held'],
      ['regigigas-pattern-7', 'legendary.regigigas.pattern-7-held'],
    ] as const;
    for (const [objectId, flagId] of steps) {
      await faceAndInteract(controller, objectId);
      const state = controller.store.getState();
      expect(state.error, objectId).toBeNull();
      expect(state.save?.flags, objectId).toContain(flagId);
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.quests[REGIGIGAS_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'kneeling-hall',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.regigigas.token-stone',
        'legendary.regigigas.token-ice',
        'legendary.regigigas.token-iron',
        ...[1, 2, 3, 4, 5, 6, 7].map(
          (n) => `legendary.regigigas.eye-lamp-${n}`,
        ),
        'legendary.regigigas.pattern-completed',
        'legendary.regigigas.heart-awake',
        'legendary.regigigas.kneeling-hall-open',
      ]),
    );
    controller.dispose();
  }, 240000);

  it('walks Giratina\'s reflection, mirror cracks, and anti-altar through the production interactions', async () => {
    const summit = await openJourney(
      seededSave({
        questId: GIRATINA_QUEST_ID,
        beatId: 'reverse-stair',
        flags: [...GIRATINA_LEAD_FLAGS],
        location: {
          zoneId: 'wayfarer',
          subAreaId: 'written-stair',
          anchorId: 'at-14-7',
        },
      }),
    );
    await faceAndInteract(summit.controller, 'giratina-summit-reflection');
    let state = summit.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('legendary.giratina.inverse-entered');
    await closeDialogue(summit.controller);
    state = summit.controller.store.getState();
    expect(state.save?.quests[GIRATINA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'mirror-step',
    });
    expect(state.save?.flags).toContain(
      'legendary.giratina.reverse-stair-mapped',
    );
    summit.controller.dispose();

    const inverse = await openJourney(
      seededSave({
        questId: GIRATINA_QUEST_ID,
        beatId: 'mirror-step',
        flags: [
          ...GIRATINA_LEAD_FLAGS,
          'legendary.giratina.inverse-entered',
          'legendary.giratina.reverse-stair-mapped',
        ],
        location: {
          zoneId: 'seam',
          subAreaId: 'inverse',
          anchorId: 'at-8-9',
        },
      }),
    );
    for (const [objectId, flagId] of [
      ['giratina-crack-1', 'legendary.giratina.crack-1-held'],
      ['giratina-crack-2', 'legendary.giratina.crack-2-held'],
      ['giratina-crack-3', 'legendary.giratina.crack-3-held'],
      ['giratina-anti-altar', 'legendary.giratina.anti-altar-set'],
    ] as const) {
      await faceAndInteract(inverse.controller, objectId);
      state = inverse.controller.store.getState();
      expect(state.error, objectId).toBeNull();
      expect(state.save?.flags, objectId).toContain(flagId);
      await closeDialogue(inverse.controller);
    }
    state = inverse.controller.store.getState();
    expect(state.save?.quests[GIRATINA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'reverse-side',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.giratina.mirror-stair-repaired',
        'legendary.giratina.reverse-side-open',
      ]),
    );
    inverse.controller.dispose();
  }, 240000);
});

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

describe('Gen IV-B unique encounter runtime', () => {
  it('keeps each unique hidden until its confrontation beat', async () => {
    const seeds = [
      { scenario: PALKIA_SCENARIO, beatId: 'straight-way' },
      { scenario: HEATRAN_SCENARIO, beatId: 'stone-returned' },
      { scenario: REGIGIGAS_SCENARIO, beatId: 'seven-eyed-pattern' },
      { scenario: GIRATINA_SCENARIO, beatId: 'anti-altar' },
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
  }, 240000);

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
    if (scenario.discoveryId !== undefined) {
      expect(state.save?.flags).toContain(
        `discovery.${scenario.discoveryId}`,
      );
    }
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
    if (scenario.discoveryId !== undefined) {
      expect(stored?.flags).toContain(`discovery.${scenario.discoveryId}`);
    }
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

  it('captures the level-70 Palkia and commits slot, dex, Lustrous Globe, First Egg stanza, world change, and stinger', async () => {
    await captureScenario(PALKIA_SCENARIO);
  }, 300000);

  it('captures the level-28 Heatran and commits slot, dex, world change, and stinger', async () => {
    await captureScenario(HEATRAN_SCENARIO);
  }, 300000);

  it('captures the level-36 Regigigas and commits slot, dex, Maker stanza completion, world change, and stinger', async () => {
    await captureScenario(REGIGIGAS_SCENARIO);
  }, 300000);

  it('captures the level-70 Giratina and commits slot, dex, Griseous Core, First Egg stanza, world change, and stinger', async () => {
    await captureScenario(GIRATINA_SCENARIO);
  }, 300000);

  async function retreatScenario(scenario: UniqueScenario): Promise<void> {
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
    if (scenario.discoveryId !== undefined) {
      expect(state.save?.flags ?? []).not.toContain(
        `discovery.${scenario.discoveryId}`,
      );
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
    expect(
      failed?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      )?.state,
    ).toBe('unacquired');
    for (const flag of scenario.worldChangeFlags) {
      expect(failed?.flags ?? []).not.toContain(flag);
    }
    if (scenario.discoveryId !== undefined) {
      expect(failed?.flags ?? []).not.toContain(
        `discovery.${scenario.discoveryId}`,
      );
    }
    if (scenario.itemId !== undefined) {
      expect(
        failed?.bag.items.some(
          (stack) => stack.itemId === scenario.itemId,
        ),
      ).toBe(false);
    }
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
    if (scenario.discoveryId !== undefined) {
      expect(reloadedState.save?.flags ?? []).not.toContain(
        `discovery.${scenario.discoveryId}`,
      );
    }
    if (scenario.itemId !== undefined) {
      expect(
        reloadedState.save?.bag.items.some(
          (stack) => stack.itemId === scenario.itemId,
        ),
      ).toBe(false);
    }
    reloaded.controller.dispose();
  }

  it('retreats Palkia without acquiring and reloads before acquisition', async () => {
    await retreatScenario(PALKIA_SCENARIO);
  }, 300000);

  it('retreats Heatran without acquiring and reloads before acquisition', async () => {
    await retreatScenario(HEATRAN_SCENARIO);
  }, 300000);

  it('retreats Regigigas without acquiring and reloads before acquisition', async () => {
    await retreatScenario(REGIGIGAS_SCENARIO);
  }, 300000);

  it('retreats Giratina without acquiring and reloads before acquisition', async () => {
    await retreatScenario(GIRATINA_SCENARIO);
  }, 300000);
});

describe('Gen IV-B negative validator mutations', () => {
  it('emits QST-UNIQUE when Palkia loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.palkia.json',
      ),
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
      'quests/legendary.palkia.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when the Giratina encounter level drifts from the Seam rule', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.giratina.json',
      ),
      (value) => {
        value.uniqueEncounter.level = 69;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.giratina.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when the Rift threshold no longer discovers Palkia', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/palkia-folded-threshold.json',
      ),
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
      expect.stringContaining('quests/legendary.palkia.json.leads[1].source'),
    );
  });

  it('emits QST-LEAD when the hot-springs keeper no longer discovers Heatran', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/rhea-talk.json',
      ),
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
      expect.stringContaining('quests/legendary.heatran.json.leads[0].source'),
    );
  });

  it('emits QST-HANDLER for an unregistered Palkia hinge handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/palkia-hinge-street.json',
      ),
      (value) => {
        value.handlerId = 'legendary.palkia.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/palkia-hinge-street.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Palkia handler stops producing its hinge, fold, and seam flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'palkia-hinge-street',
      'palkia-hinge-stair',
      'palkia-hinge-rail',
      'palkia-fold-street',
      'palkia-fold-stair',
      'palkia-fold-rail',
      'palkia-seam-1',
      'palkia-seam-2',
      'palkia-seam-3',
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

  it('emits QST-FLAG when a Giratina quest flag is reassigned outside its owner namespace', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/flags.json'),
      (value) => {
        const flag = value.flags.find(
          (candidate: any) =>
            candidate.id === 'legendary.giratina.anti-altar-set',
        );
        flag.owner = 'legendary.heatran';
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

  it('emits QST-GATE for a badge read in a Palkia quest objective', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.palkia.json',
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
      'quests/legendary.palkia.json',
    );
  });

  it('emits QST-GATE when a Heatran objective reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.heatran.json',
      ),
      (value) => {
        value.beats[0].objectives[0].doneWhen = {
          all: [
            value.beats[0].objectives[0].doneWhen,
            { questStatus: 'legendary.palkia', status: 'complete' },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.heatran.json',
    );
  });
});
