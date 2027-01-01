import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  calculateInstanceStats,
  createSaveExportEnvelope,
  advanceQuests,
  applyQuestEffects,
  conditionFactsFromSave,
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
  loadQuestCatalog,
  loadWorldCatalog,
  selectJournalView,
  type AppController,
  type AudioService,
  type DialogueCatalog,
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

const MEWTWO_QUEST_ID = 'legendary.mewtwo';
const MEW_QUEST_ID = 'mythical.mew';
const CREATORS_ECHO = 'legendary.mewtwo.creators-echo';
const QUIET_DESCENT = 'legendary.mewtwo.quiet-descent';
const MIRAGE_CENSUS = 'mythical.mew.mirage-census';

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

const mewtwo = loadQuest('legendary.mewtwo.json');
const mew = loadQuest('mythical.mew.json');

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

describe('Gen I-B authored Legendary/Mythical content', () => {
  it('authors Mewtwo as four ordered beats with the Creators Echo signature', () => {
    expect(mewtwo).toMatchObject({
      id: MEWTWO_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'mewtwo',
      journal: {
        lead:
          "The Academy librarian says the old wing was sealed after a researcher vanished, and the manifests were moved upstairs. The door to the sealed annex carries a double-helix plate; the manifest beside it lists 'Subject: Ancestor.'",
      },
      uniqueEncounter: {
        speciesId: 'mewtwo',
        site: { lairId: 'crystal-gallery-lair' },
        level: 64,
        acquisition: 'capture',
      },
    });
    expect(mewtwo.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(mewtwo.beats.map((beat) => beat.id)).toEqual([
      'sealed-annex',
      'creators-echo',
      'quiet-descent',
      'clones-cradle',
    ]);
    expect(mewtwo.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(mewtwo.beats.map((beat) => beat.title)).toEqual([
      'The Sealed Annex',
      "The Creators' Echo",
      'The Quiet Descent',
      "The Clone's Cradle",
    ]);
    expect(
      mewtwo.beats.filter((beat) => beat.signatureId !== undefined),
    ).toHaveLength(1);
    expect(mewtwo.beats[1]?.signatureId).toBe(CREATORS_ECHO);
    expect(mewtwo.beats[3]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'mewtwo', state: 'acquired' },
    });
    expect(mewtwo.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'mewtwo' } },
        { setFlag: 'legendary.mewtwo.project-closed' },
      ]),
    );
  });

  it('authors Mew as three ordered beats with the Mirage Census signature', () => {
    expect(mew).toMatchObject({
      id: MEW_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'mew',
      journal: {
        lead:
          "The fisher says a ninth island rises in the right fog, and that a pink shape once watched the boats from its trees. The chart stone at the Island Shrines is worn, but its tide-marks look like a bearing.",
      },
      uniqueEncounter: {
        speciesId: 'mew',
        site: { lairId: 'island-shrines-lair' },
        level: 46,
        acquisition: 'capture',
      },
    });
    expect(mew.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(mew.beats.map((beat) => beat.id)).toEqual([
      'ninth-island',
      'mirage-census',
      'ancestor',
    ]);
    expect(mew.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'confrontation',
    ]);
    expect(mew.beats.map((beat) => beat.title)).toEqual([
      'The Ninth Island',
      'The Mirage Census',
      'The Ancestor',
    ]);
    expect(
      mew.beats.filter((beat) => beat.signatureId !== undefined),
    ).toHaveLength(1);
    expect(mew.beats[1]?.signatureId).toBe(MIRAGE_CENSUS);
    expect(mew.beats[2]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'mew', state: 'acquired' },
    });
    expect(mew.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'mew' } },
        { setFlag: 'mythical.mew.ancestor-found' },
      ]),
    );
  });

  it('grants no inventory item, currency, form choice, or other form', () => {
    for (const quest of [mewtwo, mew]) {
      expect(quest.rewards ?? []).toEqual([]);
      const effects = quest.beats.flatMap((beat) => beat.effects ?? []);
      expect(
        effects.some(
          (effect) =>
            'grantItem' in effect ||
            'grantMoney' in effect ||
            'recordDiscovery' in effect,
        ),
      ).toBe(false);
      expect(quest.uniqueEncounter.formChoice).toBeUndefined();
      expect(quest.uniqueEncounter.acquisition).toBe('capture');
    }
    expect(mewtwo.speciesId).toBe('mewtwo');
    expect(mew.speciesId).toBe('mew');
  });

  it('uses only non-quest world facts in progression conditions', () => {
    const serialized = JSON.stringify(
      [mewtwo, mew].flatMap((quest) => [
        quest.leads.map((lead) => lead.condition ?? null),
        quest.beats.map((beat) => ({
          objectives: beat.objectives.map((objective) => objective.doneWhen),
          completeWhen: beat.completeWhen ?? null,
        })),
      ]),
    );
    expect(serialized).not.toContain('badgeAtLeast');
    expect(serialized).not.toContain('"badge"');
    expect(serialized).not.toContain('completionMark');
    expect(serialized).not.toContain('questStatus');
    // Each quest reads only its own unique slot, and only at confrontation.
    const mewtwoConditions = JSON.stringify(
      mewtwo.beats.flatMap((beat) =>
        beat.objectives.map((objective) => objective.doneWhen),
      ),
    );
    const mewConditions = JSON.stringify(
      mew.beats.flatMap((beat) =>
        beat.objectives.map((objective) => objective.doneWhen),
      ),
    );
    expect(mewtwoConditions).not.toContain('"speciesId":"mew"');
    expect(mewConditions).not.toContain('"speciesId":"mewtwo"');
    for (const [quest, speciesId] of [
      [mewtwo, 'mewtwo'],
      [mew, 'mew'],
    ] as const) {
      const reads = quest.beats
        .flatMap((beat) => beat.objectives.map((objective) => objective.doneWhen))
        .filter((condition) => JSON.stringify(condition).includes('uniqueSlot'));
      expect(reads).toEqual([
        { uniqueSlot: { speciesId, state: 'acquired' } },
      ]);
    }
  });
});

describe('Gen I-B code-owned handlers', () => {
  it('declares and implements each species handler with scoped writes', () => {
    const declarations = [
      {
        id: CREATORS_ECHO,
        questId: MEWTWO_QUEST_ID,
        kinds: ['choose'],
        flags: [
          'legendary.mewtwo.vat-1-held',
          'legendary.mewtwo.vat-1-unheld',
          'legendary.mewtwo.vat-2-held',
          'legendary.mewtwo.vat-2-unheld',
          'legendary.mewtwo.vat-3-held',
          'legendary.mewtwo.vat-3-unheld',
          'legendary.mewtwo.sample-sealed',
          'legendary.mewtwo.sample-unsealed',
        ],
      },
      {
        id: QUIET_DESCENT,
        questId: MEWTWO_QUEST_ID,
        kinds: ['choose'],
        flags: [
          'legendary.mewtwo.echo-west-held',
          'legendary.mewtwo.echo-west-unheld',
          'legendary.mewtwo.echo-east-held',
          'legendary.mewtwo.echo-east-unheld',
        ],
      },
      {
        id: MIRAGE_CENSUS,
        questId: MEW_QUEST_ID,
        kinds: ['setFlag'],
        flags: [
          'mythical.mew.restoration-tide-charm',
          'mythical.mew.restoration-net',
          'mythical.mew.restoration-offering',
        ],
      },
    ];
    for (const expected of declarations) {
      const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === expected.id,
      );
      expect(declaration).toMatchObject({
        scope: expected.questId,
        milestone: 'M3',
        allowedEffectKinds: expected.kinds,
      });
      expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
        [...expected.flags].sort(),
      );
      expect(
        typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[expected.id],
      ).toBe('function');
    }
    // Each species has at least one content-specific handler.
    const scopes = new Set(
      PRODUCTION_QUEST_HANDLER_REGISTRY.filter(
        (declaration) => declaration.milestone === 'M3',
      ).map((declaration) => declaration.scope),
    );
    expect(scopes.has(MEWTWO_QUEST_ID)).toBe(true);
    expect(scopes.has(MEW_QUEST_ID)).toBe(true);
  });

  it('holds the three splice-vats in order and only then seals the sample', () => {
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of [
      ['mewtwo-annex-vat-1', 'legendary.mewtwo.vat-1-held'],
      ['mewtwo-annex-vat-2', 'legendary.mewtwo.vat-2-held'],
      ['mewtwo-annex-vat-3', 'legendary.mewtwo.vat-3-held'],
      ['mewtwo-annex-sample', 'legendary.mewtwo.sample-sealed'],
    ] as const) {
      expect(
        trialResult(CREATORS_ECHO, MEWTWO_QUEST_ID, flags, interactionId),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
  });

  it('resets a vat attempted out of order and refuses the sample before the vats', () => {
    expect(
      trialResult(CREATORS_ECHO, MEWTWO_QUEST_ID, [], 'mewtwo-annex-vat-2'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.mewtwo.vat-2-unheld' }],
    });
    expect(
      trialResult(CREATORS_ECHO, MEWTWO_QUEST_ID, [], 'mewtwo-annex-sample'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.mewtwo.sample-unsealed' }],
    });
    expect(
      trialResult(
        CREATORS_ECHO,
        MEWTWO_QUEST_ID,
        [
          'legendary.mewtwo.vat-1-held',
          'legendary.mewtwo.vat-2-held',
          'legendary.mewtwo.vat-3-held',
        ],
        'mewtwo-annex-vat-1',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.mewtwo.vat-1-unheld' }],
    });
  });

  it('mutes the west echo crystal before the east and resets a wrong order', () => {
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of [
      ['mewtwo-echo-west', 'legendary.mewtwo.echo-west-held'],
      ['mewtwo-echo-east', 'legendary.mewtwo.echo-east-held'],
    ] as const) {
      expect(
        trialResult(QUIET_DESCENT, MEWTWO_QUEST_ID, flags, interactionId),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    expect(
      trialResult(QUIET_DESCENT, MEWTWO_QUEST_ID, [], 'mewtwo-echo-east'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.mewtwo.echo-east-unheld' }],
    });
    expect(
      trialResult(
        QUIET_DESCENT,
        MEWTWO_QUEST_ID,
        ['legendary.mewtwo.echo-east-held'],
        'mewtwo-echo-west',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.mewtwo.echo-west-unheld' }],
    });
  });

  it('records one Mew tide-shrine restoration per site', () => {
    for (const [interactionId, restoration] of [
      ['mew-tide-shrine-charm', 'mythical.mew.restoration-tide-charm'],
      ['mew-tide-shrine-net', 'mythical.mew.restoration-net'],
      ['mew-tide-shrine-offering', 'mythical.mew.restoration-offering'],
    ] as const) {
      expect(
        trialResult(MIRAGE_CENSUS, MEW_QUEST_ID, [], interactionId),
      ).toMatchObject({ ok: true, effects: [{ setFlag: restoration }] });
    }
    expect(
      trialResult(MIRAGE_CENSUS, MEW_QUEST_ID, [], 'mew-unknown-shrine'),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('clears a held change through the exclusive group when a wrong step resets', () => {
    const snapshot = gameSnapshot({
      flags: [
        'legendary.mewtwo.vat-1-held',
        'legendary.mewtwo.vat-2-held',
      ],
    });
    const applied = applyQuestEffects(
      snapshot,
      [{ choose: 'legendary.mewtwo.vat-1-unheld' }],
      {
        flagGroups: {
          'legendary.mewtwo.vat-1-held': 'mewtwo-vat-1',
          'legendary.mewtwo.vat-1-unheld': 'mewtwo-vat-1',
        },
      },
    );
    if (!applied.ok) throw new Error('The reset effect did not apply.');
    expect(applied.snapshot.flags).toContain('legendary.mewtwo.vat-1-unheld');
    expect(applied.snapshot.flags).not.toContain('legendary.mewtwo.vat-1-held');
    expect(applied.snapshot.flags).toContain('legendary.mewtwo.vat-2-held');
  });

  it('rejects a handler invocation with the wrong quest scope', () => {
    const snapshot = gameSnapshot();
    for (const handlerId of [
      CREATORS_ECHO,
      QUIET_DESCENT,
      MIRAGE_CENSUS,
    ]) {
      expect(
        runQuestHandler(
          {
            handlerId,
            ownerQuestId: 'side.orchard-second-harvest',
            snapshot,
            facts: conditionFactsFromSave(snapshot),
            interactionId: 'mewtwo-annex-vat-1',
          },
          PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
          PRODUCTION_QUEST_HANDLER_REGISTRY,
        ),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    }
  });

  it('guards undeclared effect kinds and flag writes', () => {
    const declaration = {
      id: 'legendary.mewtwo.test-guard',
      scope: MEWTWO_QUEST_ID,
      milestone: 'M3' as const,
      allowedFlagWrites: [],
      allowedEffectKinds: [],
    };
    const snapshot = gameSnapshot();
    const invocation = {
      handlerId: declaration.id,
      ownerQuestId: MEWTWO_QUEST_ID,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId: 'mewtwo-annex-vat-1',
    };
    const implementation = () => [
      { setFlag: 'legendary.mewtwo.project-closed' as const },
    ];
    const registry = { [declaration.id]: implementation };
    expect(
      runQuestHandler(invocation, registry, [declaration]),
    ).toMatchObject({ ok: false, reason: 'undeclared-effect' });
    expect(
      runQuestHandler(
        invocation,
        registry,
        [{ ...declaration, allowedEffectKinds: ['setFlag'] }],
      ),
    ).toMatchObject({ ok: false, reason: 'undeclared-flag-write' });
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

describe('Gen I-B beat progression', () => {
  const definitions = {
    [MEWTWO_QUEST_ID]: mewtwo,
    [MEW_QUEST_ID]: mew,
  };

  function seed(
    questId: string,
    beatId: string,
    flags: readonly string[],
  ): SaveSnapshot {
    const base = withUniqueSlot(gameSnapshot(), 'mewtwo', 'unacquired');
    return replaceSaveBody(withUniqueSlot(base, 'mew', 'unacquired'), {
      flags: [...flags],
      quests: { [questId]: { status: 'active', beatId } },
    });
  }

  it('walks Mewtwo from the Sealed Annex through both trials to the capture', () => {
    let current = seed(MEWTWO_QUEST_ID, 'sealed-annex', [
      'world.mewtwo.librarian-heard',
      'world.mewtwo.annex-door-read',
      'world.mewtwo.manifest-read',
    ]);
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'creators-echo',
    });
    expect(result.snapshot.flags).toContain('legendary.mewtwo.annex-access');

    current = withFlags(result.snapshot, [
      'legendary.mewtwo.vat-1-held',
      'legendary.mewtwo.vat-2-held',
      'legendary.mewtwo.vat-3-held',
      'legendary.mewtwo.sample-sealed',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'quiet-descent',
    });
    expect(result.snapshot.flags).toContain('legendary.mewtwo.annex-sealed');

    current = withFlags(result.snapshot, [
      'legendary.mewtwo.echo-west-held',
      'legendary.mewtwo.echo-east-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'clones-cradle',
    });
    expect(result.snapshot.flags).toContain('legendary.mewtwo.vault-open');

    current = withUniqueSlot(result.snapshot, 'mewtwo', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'clones-cradle',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.mewtwo.project-closed',
    );
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: MEWTWO_QUEST_ID, beatId: 'clones-cradle' },
      { type: 'quest-complete', questId: MEWTWO_QUEST_ID },
    ]);

    const notYet = advanceQuests(seed(MEWTWO_QUEST_ID, 'clones-cradle', []), {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'clones-cradle',
    });
  });

  it('walks Mew from the Ninth Island through the Mirage Census to the capture', () => {
    let current = seed(MEW_QUEST_ID, 'ninth-island', [
      'world.mew.fisher-heard',
      'world.mew.chart-stone-read',
    ]);
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MEW_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'mirage-census',
    });
    expect(result.snapshot.flags).toContain('mythical.mew.chart-taken');

    current = withFlags(result.snapshot, [
      'mythical.mew.restoration-tide-charm',
      'mythical.mew.restoration-net',
      'mythical.mew.restoration-offering',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MEW_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'ancestor',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'mythical.mew.chart-complete',
        'mythical.mew.ninth-island-open',
      ]),
    );

    current = withUniqueSlot(result.snapshot, 'mew', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MEW_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'ancestor',
    });
    expect(result.snapshot.flags).toContain('mythical.mew.ancestor-found');
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: MEW_QUEST_ID, beatId: 'ancestor' },
      { type: 'quest-complete', questId: MEW_QUEST_ID },
    ]);

    const notYet = advanceQuests(seed(MEW_QUEST_ID, 'ancestor', []), {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[MEW_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'ancestor',
    });
  });
});

/* ------------------------------------------------------------------ */
/* Production integration: maps, leads, handlers, capture, retry      */
/* ------------------------------------------------------------------ */

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

let content: ProductionSaveContent;
let game: GameContent;
let world: WorldCatalog;
let quests: QuestCatalog;
let dialogue: DialogueCatalog;
let battleContent: BattleContent;

const fixture = JSON.parse(
  readFileSync(SAVE_FIXTURE_PATH, 'utf8'),
) as SaveSnapshot;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [game, world, quests, dialogue, battleContent] = await Promise.all([
    loadGameplayContent(content.session),
    loadWorldCatalog(content.session),
    loadQuestCatalog(content.session),
    loadDialogueCatalog(content.session),
    loadBattleContent(content.session),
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
    quests,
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
  const path = pathToAdjacent(
    map,
    { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
    tileBounds(map, target),
    spawnTilesOf(map),
  );
  expect(path.length).toBeGreaterThan(0);
}

function assertSpawnApproachable(
  map: RuntimeMapRecord,
  start: { readonly tileX: number; readonly tileY: number },
  spawnId: string,
): void {
  const spawn = map.spawns.find((candidate) => candidate.id === spawnId);
  if (spawn === undefined) throw new Error(`Unknown spawn ${spawnId}.`);
  expect(isTileBlocked(map, spawn.tileX, spawn.tileY)).toBe(false);
  const path = pathToAdjacent(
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
  expect(path.length).toBeGreaterThan(0);
}

describe('Gen I-B map wiring and reachability', () => {
  it('gates the sealed annex and authors its trial interior', async () => {
    const academy = await world.loadMap('academy-library');
    expect(
      academy.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'academy-library-sealed-annex-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.mewtwo.annex-access',
      target: {
        zoneId: 'harborline',
        subAreaId: 'academy-library-sealed-annex',
        anchorId: 'sealed-annex-entry',
      },
    });
    expect(academy.spawns).toContainEqual(
      expect.objectContaining({
        id: 'academy-library-sealed-annex-exit',
        role: 'entry',
      }),
    );
    expect(academy.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'mewtwo-annex-door',
        interactionId: 'mewtwo-annex-door',
      }),
    );
    expect(academy.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'mewtwo-annex-manifest',
        interactionId: 'mewtwo-annex-manifest',
      }),
    );
    const start = { tileX: 8, tileY: 9, facing: 'up' as const };
    expect(stepPlayer(academy, start, 'up', new Set()).transition).toBeNull();
    expect(
      stepPlayer(
        academy,
        start,
        'up',
        new Set(['legendary.mewtwo.annex-access']),
      ).transition?.id,
    ).toBe('academy-library-sealed-annex-entrance');

    const annexIndex =
      world.worldIndexByMapId['academy-library-sealed-annex'];
    expect(annexIndex).toMatchObject({ fastTravel: 'disabled' });
    expect(annexIndex?.fastTravelReason).toMatch(/Sealed Annex/);
    const annex = await world.loadMap('academy-library-sealed-annex');
    expect(annex).toMatchObject({
      id: 'academy-library-sealed-annex',
      zoneId: 'harborline',
      subAreaId: 'academy-library-sealed-annex',
      environment: 'interior',
    });
    expect(annex.spawns.some((spawn) => spawn.role === 'unique')).toBe(false);
    for (const [objectId, interactionId] of [
      ['mewtwo-annex-vat-1', 'mewtwo-annex-vat-1'],
      ['mewtwo-annex-vat-2', 'mewtwo-annex-vat-2'],
      ['mewtwo-annex-vat-3', 'mewtwo-annex-vat-3'],
      ['mewtwo-annex-sample', 'mewtwo-annex-sample'],
      ['mewtwo-annex-ledger', 'mewtwo-annex-ledger'],
    ] as const) {
      expect(annex.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId,
        }),
      );
    }
    expect(annex.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'mewtwo-annex-echo',
        hiddenWhenFlag: 'legendary.mewtwo.annex-sealed',
      }),
    );
    expect(annex.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'mewtwo-annex-quiet',
        visibleWhenFlag: 'legendary.mewtwo.annex-sealed',
      }),
    );
    expect(
      annex.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === 'sealed-annex-exit',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'harborline',
        subAreaId: 'academy-library',
        anchorId: 'academy-library-sealed-annex-exit',
      },
    });
    const entry = annex.spawns.find((spawn) => spawn.role === 'entry');
    if (entry === undefined) throw new Error('The annex needs an entry spawn.');
    expect(
      stepPlayer(
        annex,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe('sealed-annex-exit');
    for (const objectId of [
      'mewtwo-annex-vat-1',
      'mewtwo-annex-vat-2',
      'mewtwo-annex-vat-3',
      'mewtwo-annex-sample',
      'mewtwo-annex-ledger',
    ]) {
      assertPropReachable(annex, entry, objectId);
    }
  });

  it('gates the Clone\'s Cradle and authors the Mewtwo confrontation room', async () => {
    const crystal = await world.loadMap('crystal-gallery');
    expect(
      crystal.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'crystal-gallery-clones-cradle-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.mewtwo.vault-open',
      target: {
        zoneId: 'deepreach',
        subAreaId: 'crystal-gallery-clones-cradle',
        anchorId: 'clones-cradle-entry',
      },
    });
    expect(crystal.spawns).toContainEqual(
      expect.objectContaining({
        id: 'crystal-gallery-clones-cradle-exit',
        role: 'entry',
      }),
    );
    const start = { tileX: 42, tileY: 9, facing: 'down' as const };
    expect(stepPlayer(crystal, start, 'down', new Set()).transition).toBeNull();
    expect(
      stepPlayer(
        crystal,
        start,
        'down',
        new Set(['legendary.mewtwo.vault-open']),
      ).transition?.id,
    ).toBe('crystal-gallery-clones-cradle-entrance');

    const index = world.worldIndexByMapId['crystal-gallery-clones-cradle'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Clone's Cradle/);
    const room = await world.loadMap('crystal-gallery-clones-cradle');
    expect(room).toMatchObject({
      zoneId: 'deepreach',
      subAreaId: 'crystal-gallery-clones-cradle',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'clones-cradle-mewtwo',
        role: 'unique',
        referenceId: 'mewtwo',
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'clones-cradle-quiet',
        visibleWhenFlag: 'legendary.mewtwo.project-closed',
      }),
    );
    expect(
      room.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === 'clones-cradle-exit',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'deepreach',
        subAreaId: 'crystal-gallery',
        anchorId: 'crystal-gallery-clones-cradle-exit',
      },
    });
    const entry = room.spawns.find((spawn) => spawn.role === 'entry');
    if (entry === undefined) throw new Error('The room needs an entry spawn.');
    expect(
      stepPlayer(
        room,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe('clones-cradle-exit');
    assertSpawnApproachable(room, entry, 'clones-cradle-mewtwo');

    const crystalStart = crystal.spawns.find(
      (spawn) => spawn.role === 'player-start',
    );
    if (crystalStart === undefined) {
      throw new Error('Crystal Gallery needs a player start.');
    }
    for (const objectId of ['mewtwo-echo-west', 'mewtwo-echo-east']) {
      assertPropReachable(crystal, crystalStart, objectId);
    }
  });

  it('gates the Ninth Island and authors the Mew confrontation room', async () => {
    const shrines = await world.loadMap('island-shrines');
    expect(
      shrines.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'island-shrines-ninth-island-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'mythical.mew.ninth-island-open',
      target: {
        zoneId: 'tideglass',
        subAreaId: 'island-shrines-ninth-island',
        anchorId: 'ninth-island-entry',
      },
    });
    expect(shrines.spawns).toContainEqual(
      expect.objectContaining({
        id: 'island-shrines-ninth-island-exit',
        role: 'entry',
      }),
    );
    const start = { tileX: 11, tileY: 10, facing: 'right' as const };
    expect(stepPlayer(shrines, start, 'right', new Set()).transition).toBeNull();
    expect(
      stepPlayer(
        shrines,
        start,
        'right',
        new Set(['mythical.mew.ninth-island-open']),
      ).transition?.id,
    ).toBe('island-shrines-ninth-island-entrance');

    const index = world.worldIndexByMapId['island-shrines-ninth-island'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Ninth Island/);
    const room = await world.loadMap('island-shrines-ninth-island');
    expect(room).toMatchObject({
      zoneId: 'tideglass',
      subAreaId: 'island-shrines-ninth-island',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'ninth-island-mew',
        role: 'unique',
        referenceId: 'mew',
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'ninth-island-quiet',
        visibleWhenFlag: 'mythical.mew.ancestor-found',
      }),
    );
    expect(
      room.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === 'ninth-island-exit',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'tideglass',
        subAreaId: 'island-shrines',
        anchorId: 'island-shrines-ninth-island-exit',
      },
    });
    const entry = room.spawns.find((spawn) => spawn.role === 'entry');
    if (entry === undefined) throw new Error('The room needs an entry spawn.');
    expect(
      stepPlayer(
        room,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe('ninth-island-exit');
    assertSpawnApproachable(room, entry, 'ninth-island-mew');

    const shrinesStart = shrines.spawns.find(
      (spawn) => spawn.role === 'player-start',
    );
    if (shrinesStart === undefined) {
      throw new Error('Island Shrines needs a player start.');
    }
    for (const objectId of [
      'mew-chart-stone',
      'mew-tide-shrine-charm',
      'mew-tide-shrine-net',
      'mew-tide-shrine-offering',
    ]) {
      assertPropReachable(shrines, shrinesStart, objectId);
    }
  });
});

describe('Gen I-B runtime quest flow', () => {
  it('discovers Mewtwo from Cora once and falls back to her talk script', async () => {
    const { controller } = await openJourney(
      atLocation({
        zoneId: 'harborline',
        subAreaId: 'academy-library',
        anchorId: 'at-21-11',
      }),
    );
    await faceAndInteract(controller, 'cora');
    let state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'sealed-annex',
    });
    expect(state.save?.flags).toContain('world.mewtwo.librarian-heard');
    expect(state.dialogue?.variantId).toBe('mewtwo-lead');
    await closeDialogue(controller);
    await faceAndInteract(controller, 'cora');
    state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('base');
    controller.dispose();
  }, 180000);

  it('discovers Mew from Heron once and falls back to his talk script', async () => {
    const { controller } = await openJourney(
      atLocation({
        zoneId: 'tideglass',
        subAreaId: 'fishing-hamlet',
        anchorId: 'at-16-13',
      }),
    );
    await faceAndInteract(controller, 'heron');
    let state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[MEW_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'ninth-island',
    });
    expect(state.save?.flags).toContain('world.mew.fisher-heard');
    expect(state.dialogue?.variantId).toBe('mew-lead');
    await closeDialogue(controller);
    await faceAndInteract(controller, 'heron');
    state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('base');
    controller.dispose();
  }, 180000);

  it('completes the Mewtwo lead from the annex door and manifest and opens the annex', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: MEWTWO_QUEST_ID,
        beatId: 'sealed-annex',
        flags: ['world.mewtwo.librarian-heard'],
        location: {
          zoneId: 'harborline',
          subAreaId: 'academy-library',
          anchorId: 'at-8-9',
        },
      }),
    );
    await faceAndInteract(controller, 'mewtwo-annex-door');
    let state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('world.mewtwo.annex-door-read');
    await closeDialogue(controller);
    await faceAndInteract(controller, 'mewtwo-annex-manifest');
    state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('world.mewtwo.manifest-read');
    expect(state.save?.flags).toContain('legendary.mewtwo.annex-access');
    expect(state.save?.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'creators-echo',
    });
    await closeDialogue(controller);
    controller.dispose();
  }, 180000);

  it('completes the Mew lead from the tide-marked chart stone', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: MEW_QUEST_ID,
        beatId: 'ninth-island',
        flags: ['world.mew.fisher-heard'],
        location: {
          zoneId: 'tideglass',
          subAreaId: 'island-shrines',
          anchorId: 'at-14-9',
        },
      }),
    );
    await faceAndInteract(controller, 'mew-chart-stone');
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('world.mew.chart-stone-read');
    expect(state.save?.flags).toContain('mythical.mew.chart-taken');
    expect(state.save?.quests[MEW_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'mirage-census',
    });
    await closeDialogue(controller);
    controller.dispose();
  }, 180000);

  it('runs the Creators Echo handler through the annex props', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: MEWTWO_QUEST_ID,
        beatId: 'creators-echo',
        flags: ['legendary.mewtwo.annex-access'],
        location: {
          zoneId: 'harborline',
          subAreaId: 'academy-library-sealed-annex',
          anchorId: 'sealed-annex-entry',
        },
      }),
    );
    let state = controller.store.getState();
    expect(state.world?.mapId).toBe('academy-library-sealed-annex');
    await faceAndInteract(controller, 'mewtwo-annex-vat-2');
    state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('legendary.mewtwo.vat-2-unheld');
    expect(state.save?.flags).not.toContain('legendary.mewtwo.vat-2-held');
    expect(state.save?.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'creators-echo',
    });
    expect(state.dialogue?.variantId).not.toBe('held');
    await closeDialogue(controller);
    for (const [interactionId, heldFlag] of [
      ['mewtwo-annex-vat-1', 'legendary.mewtwo.vat-1-held'],
      ['mewtwo-annex-vat-2', 'legendary.mewtwo.vat-2-held'],
      ['mewtwo-annex-vat-3', 'legendary.mewtwo.vat-3-held'],
      ['mewtwo-annex-sample', 'legendary.mewtwo.sample-sealed'],
    ] as const) {
      await faceAndInteract(controller, interactionId);
      state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(heldFlag);
      expect(state.dialogue?.variantId).toBe('held');
      await closeDialogue(controller);
    }
    state = controller.store.getState();
    expect(state.save?.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'quiet-descent',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.mewtwo.annex-sealed',
        'legendary.mewtwo.sample-sealed',
      ]),
    );
    controller.dispose();
  }, 180000);

  it('runs the Mirage Census handler at the three outer-islet shrines', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: MEW_QUEST_ID,
        beatId: 'mirage-census',
        flags: ['mythical.mew.chart-taken'],
        location: {
          zoneId: 'tideglass',
          subAreaId: 'island-shrines',
          anchorId: 'at-6-2',
        },
      }),
    );
    let state = controller.store.getState();
    expect(state.world?.mapId).toBe('island-shrines');
    for (const [interactionId, flag] of [
      ['mew-tide-shrine-charm', 'mythical.mew.restoration-tide-charm'],
      ['mew-tide-shrine-net', 'mythical.mew.restoration-net'],
      ['mew-tide-shrine-offering', 'mythical.mew.restoration-offering'],
    ] as const) {
      await faceAndInteract(controller, interactionId);
      state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(flag);
      await closeDialogue(controller);
    }
    state = controller.store.getState();
    expect(state.save?.quests[MEW_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'ancestor',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'mythical.mew.chart-complete',
        'mythical.mew.ninth-island-open',
      ]),
    );
    controller.dispose();
  }, 180000);

  it('keeps each unique hidden until its confrontation beat', async () => {
    const mewtwoJourney = await openJourney(
      seededSave({
        questId: MEWTWO_QUEST_ID,
        beatId: 'quiet-descent',
        flags: ['legendary.mewtwo.vault-open'],
        location: {
          zoneId: 'deepreach',
          subAreaId: 'crystal-gallery-clones-cradle',
          anchorId: 'clones-cradle-entry',
        },
      }),
    );
    expect(
      mewtwoJourney.controller.store.getState().world?.spawns.uniqueSpawns ??
        [],
    ).toEqual([]);
    mewtwoJourney.controller.dispose();
    const mewJourney = await openJourney(
      seededSave({
        questId: MEW_QUEST_ID,
        beatId: 'mirage-census',
        flags: ['mythical.mew.ninth-island-open'],
        location: {
          zoneId: 'tideglass',
          subAreaId: 'island-shrines-ninth-island',
          anchorId: 'ninth-island-entry',
        },
      }),
    );
    expect(
      mewJourney.controller.store.getState().world?.spawns.uniqueSpawns ?? [],
    ).toEqual([]);
    mewJourney.controller.dispose();
  }, 180000);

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

  it('captures the level-64 Mewtwo and commits slot, dex, quest, world change, and stinger', async () => {
    const snapshot = seededSave({
      questId: MEWTWO_QUEST_ID,
      beatId: 'clones-cradle',
      flags: [
        'legendary.mewtwo.annex-access',
        'legendary.mewtwo.annex-sealed',
        'legendary.mewtwo.vault-open',
      ],
      location: {
        zoneId: 'deepreach',
        subAreaId: 'crystal-gallery-clones-cradle',
        anchorId: 'clones-cradle-entry',
      },
    });
    const { controller, memory, audio } = await openJourney(snapshot);
    let state = controller.store.getState();
    expect(state.world?.mapId).toBe('crystal-gallery-clones-cradle');
    expect(state.world?.fastTravelDisabledReason).toBeTruthy();
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('clones-cradle-mewtwo');

    await walkToUnique(controller);
    state = controller.store.getState();
    expect(state.battle?.kind).toBe('unique');
    expect(state.battle?.state.ai.tier).toBe('wild');
    expect(state.battle?.state.opponent.party[0]).toMatchObject({
      speciesId: 'mewtwo',
      level: 64,
    });
    expect(
      state.save?.dexRecords.find((record) => record.speciesId === 'mewtwo')
        ?.seen,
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
    expect(state.save?.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'clones-cradle',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.mewtwo.project-closed',
        'legendary.mewtwo.annex-sealed',
        'legendary.mewtwo.vault-open',
      ]),
    );
    expect(
      state.save?.bag.items.some((stack) => stack.itemId === 'master-ball'),
    ).toBe(false);
    const owned = [
      ...(state.save?.party.instances ?? []),
      ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
    ].find((instance) => instance.speciesId === 'mewtwo');
    expect(owned).toMatchObject({ level: 64 });
    expect(
      state.save?.uniqueSlots.find((slot) => slot.speciesId === 'mewtwo'),
    ).toMatchObject({ state: 'acquired', ownerInstanceId: owned?.id });
    expect(
      state.save?.dexRecords.find((record) => record.speciesId === 'mewtwo'),
    ).toMatchObject({ seen: true, caught: true });

    expect(memory.stored.get('slot-1')).toHaveLength(2);
    const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored?.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'clones-cradle',
    });
    expect(stored?.flags).toContain('legendary.mewtwo.project-closed');
    expect(
      stored?.uniqueSlots.find((slot) => slot.speciesId === 'mewtwo')?.state,
    ).toBe('acquired');
    expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
    expect(
      releaseInstance(stored!, owned!.id, content.facts),
    ).toMatchObject({ ok: false, reason: 'unique-cannot-release' });
    const exported = createSaveExportEnvelope(stored!, FIXED_NOW);
    const parsed = parseSaveExport(JSON.parse(serializeSaveFile(exported)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.snapshot).toEqual(stored);
      expect(validateSaveSnapshot(parsed.snapshot, content.facts)).toEqual([]);
    }
    const journal = selectJournalView(state, quests);
    expect(
      journal.entries.find((entry) => entry.id === MEWTWO_QUEST_ID),
    ).toMatchObject({
      kind: 'quest',
      category: 'legendary-mythical',
      status: 'complete',
    });
    controller.dispose();
  }, 180000);

  it('captures the level-46 Mew and commits slot, dex, quest, world change, and stinger', async () => {
    const snapshot = seededSave({
      questId: MEW_QUEST_ID,
      beatId: 'ancestor',
      flags: [
        'mythical.mew.chart-taken',
        'mythical.mew.restoration-tide-charm',
        'mythical.mew.restoration-net',
        'mythical.mew.restoration-offering',
        'mythical.mew.chart-complete',
        'mythical.mew.ninth-island-open',
      ],
      location: {
        zoneId: 'tideglass',
        subAreaId: 'island-shrines-ninth-island',
        anchorId: 'ninth-island-entry',
      },
    });
    const { controller, memory, audio } = await openJourney(snapshot);
    let state = controller.store.getState();
    expect(state.world?.mapId).toBe('island-shrines-ninth-island');
    expect(state.world?.fastTravelDisabledReason).toBeTruthy();
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('ninth-island-mew');

    await walkToUnique(controller);
    state = controller.store.getState();
    expect(state.battle?.kind).toBe('unique');
    expect(state.battle?.state.ai.tier).toBe('wild');
    expect(state.battle?.state.opponent.party[0]).toMatchObject({
      speciesId: 'mew',
      level: 46,
    });
    expect(
      state.save?.dexRecords.find((record) => record.speciesId === 'mew')?.seen,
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
    expect(state.save?.quests[MEW_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'ancestor',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'mythical.mew.ancestor-found',
        'mythical.mew.chart-complete',
        'mythical.mew.ninth-island-open',
      ]),
    );
    expect(
      state.save?.bag.items.some((stack) => stack.itemId === 'master-ball'),
    ).toBe(false);
    const owned = [
      ...(state.save?.party.instances ?? []),
      ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
    ].find((instance) => instance.speciesId === 'mew');
    expect(owned).toMatchObject({ level: 46 });
    expect(
      state.save?.uniqueSlots.find((slot) => slot.speciesId === 'mew'),
    ).toMatchObject({ state: 'acquired', ownerInstanceId: owned?.id });
    expect(
      state.save?.dexRecords.find((record) => record.speciesId === 'mew'),
    ).toMatchObject({ seen: true, caught: true });

    expect(memory.stored.get('slot-1')).toHaveLength(2);
    const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored?.quests[MEW_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'ancestor',
    });
    expect(stored?.flags).toContain('mythical.mew.ancestor-found');
    expect(
      stored?.uniqueSlots.find((slot) => slot.speciesId === 'mew')?.state,
    ).toBe('acquired');
    expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
    expect(
      releaseInstance(stored!, owned!.id, content.facts),
    ).toMatchObject({ ok: false, reason: 'unique-cannot-release' });
    const journal = selectJournalView(state, quests);
    expect(
      journal.entries.find((entry) => entry.id === MEW_QUEST_ID),
    ).toMatchObject({
      kind: 'quest',
      category: 'legendary-mythical',
      status: 'complete',
    });
    controller.dispose();
  }, 180000);

  it('retreats Mewtwo without acquiring and reloads before acquisition', async () => {
    const snapshot = seededSave({
      questId: MEWTWO_QUEST_ID,
      beatId: 'clones-cradle',
      flags: ['legendary.mewtwo.vault-open'],
      location: {
        zoneId: 'deepreach',
        subAreaId: 'crystal-gallery-clones-cradle',
        anchorId: 'clones-cradle-entry',
      },
    });
    const { controller, memory, audio } = await openJourney(snapshot);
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
    expect(state.save?.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'clones-cradle',
    });
    expect(
      state.save?.uniqueSlots.find((slot) => slot.speciesId === 'mewtwo')
        ?.state,
    ).toBe('unacquired');
    expect(state.save?.flags ?? []).not.toContain(
      'legendary.mewtwo.project-closed',
    );
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('clones-cradle-mewtwo');
    const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(failed?.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'clones-cradle',
    });
    expect(
      failed?.uniqueSlots.find((slot) => slot.speciesId === 'mewtwo')?.state,
    ).toBe('unacquired');
    expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    state = controller.store.getState();
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('clones-cradle-mewtwo');
    controller.dispose();

    const reloaded = await resumeJourney(memory);
    const reloadedState = reloaded.controller.store.getState();
    expect(reloadedState.world?.mapId).toBe('crystal-gallery-clones-cradle');
    expect(reloadedState.save?.quests[MEWTWO_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'clones-cradle',
    });
    expect(
      reloadedState.save?.uniqueSlots.find(
        (slot) => slot.speciesId === 'mewtwo',
      )?.state,
    ).toBe('unacquired');
    expect(
      reloadedState.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('clones-cradle-mewtwo');
    reloaded.controller.dispose();
  }, 180000);

  it('retreats Mew without acquiring and reloads before acquisition', async () => {
    const snapshot = seededSave({
      questId: MEW_QUEST_ID,
      beatId: 'ancestor',
      flags: ['mythical.mew.ninth-island-open'],
      location: {
        zoneId: 'tideglass',
        subAreaId: 'island-shrines-ninth-island',
        anchorId: 'ninth-island-entry',
      },
    });
    const { controller, memory, audio } = await openJourney(snapshot);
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
    expect(state.save?.quests[MEW_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'ancestor',
    });
    expect(
      state.save?.uniqueSlots.find((slot) => slot.speciesId === 'mew')?.state,
    ).toBe('unacquired');
    expect(state.save?.flags ?? []).not.toContain(
      'mythical.mew.ancestor-found',
    );
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('ninth-island-mew');
    const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(failed?.quests[MEW_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'ancestor',
    });
    expect(
      failed?.uniqueSlots.find((slot) => slot.speciesId === 'mew')?.state,
    ).toBe('unacquired');
    expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    state = controller.store.getState();
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('ninth-island-mew');
    controller.dispose();

    const reloaded = await resumeJourney(memory);
    const reloadedState = reloaded.controller.store.getState();
    expect(reloadedState.world?.mapId).toBe('island-shrines-ninth-island');
    expect(reloadedState.save?.quests[MEW_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'ancestor',
    });
    expect(
      reloadedState.save?.uniqueSlots.find(
        (slot) => slot.speciesId === 'mew',
      )?.state,
    ).toBe('unacquired');
    expect(
      reloadedState.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain('ninth-island-mew');
    reloaded.controller.dispose();
  }, 180000);
});

describe('Gen I-B negative validator mutations', () => {
  it('emits QST-UNIQUE when Mewtwo loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.mewtwo.json',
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
      'quests/legendary.mewtwo.json.beats[3].effects',
    );
  });

  it('emits QST-UNIQUE when the Mew encounter level drifts from the lair band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.mew.json'),
      (value) => {
        value.uniqueEncounter.level = 45;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.mew.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when the Tideglass fisher no longer discovers the Mew quest', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/heron-mew-nine-island.json',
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
      expect.stringContaining('quests/mythical.mew.json.leads[0].source'),
    );
  });

  it('emits QST-HANDLER for an unregistered Mewtwo trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/mewtwo-annex-vat-1.json',
      ),
      (value) => {
        value.handlerId = 'legendary.mewtwo.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/mewtwo-annex-vat-1.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Mewtwo vat handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'mewtwo-annex-vat-1',
      'mewtwo-annex-vat-2',
      'mewtwo-annex-vat-3',
      'mewtwo-annex-sample',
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
            candidate.id === 'legendary.mewtwo.annex-access',
        );
        flag.owner = 'mythical.mew';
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

  it('emits QST-GATE for a badge read in a Mew quest objective', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.mew.json'),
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
      'quests/mythical.mew.json',
    );
  });

  it('emits QST-GATE when a Mewtwo objective reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.mewtwo.json',
      ),
      (value) => {
        value.beats[2].objectives[0].doneWhen = {
          all: [
            value.beats[2].objectives[0].doneWhen,
            { questStatus: 'mythical.mew', status: 'complete' },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.mewtwo.json',
    );
  });
});
