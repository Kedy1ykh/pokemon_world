import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAppController,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadGymCatalog,
  loadQuestCatalog,
  loadRivalCatalog,
  loadServiceCatalog,
  loadTrainerCatalog,
  loadWorldCatalog,
  selectJournalView,
  type AppController,
  type DialogueCatalog,
  type GymCatalog,
  type QuestCatalog,
  type RivalCatalog,
  type ServiceCatalog,
  type TrainerCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  QUEST_FAMILY_IDS,
  FIELD_TASKS_FAMILY_ID,
  castEntrySchema,
  dialogueScriptSchema,
  fieldTaskRecordSchema,
  flagDeclarationSchema,
  interactionSchema,
  journalDiscoverySchema,
  objectVisibleWithFlags,
  replaceSaveBody,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
  type SaveSnapshot,
} from '@pokeworld/core';
import { cleanupTempDirs } from './support/content-fixtures';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import { buildSaveFixture } from './support/save-fixture';
import { zeroRandom } from './support/save-facts';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import {
  faceAndInteractDismissingTriggers as faceAndInteractAt,
  startAtMap,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const REQUEST = 'side.wayfarer-fair-copy';
const MYSTERY = 'side.wayfarer-crooked-star';
const DIG_CAMP: LocationState = {
  zoneId: 'wayfarer',
  subAreaId: 'dig-camp',
  anchorId: 'dig-camp-entry',
};
const WRITTEN_STAIR: LocationState = {
  zoneId: 'wayfarer',
  subAreaId: 'written-stair',
  anchorId: 'written-stair-from-dig-camp',
};
const TOMBS: LocationState = {
  zoneId: 'wayfarer',
  subAreaId: 'tombs',
  anchorId: 'tombs-from-dig-camp',
};
const OBSERVATORY: LocationState = {
  zoneId: 'wayfarer',
  subAreaId: 'lunar-solar-observatory',
  anchorId: 'lunar-solar-observatory-from-dig-camp',
};

const RUBBING_FLAGS = [
  'world.wayfarer.rubbing.stair',
  'world.wayfarer.rubbing.tombs',
  'world.wayfarer.rubbing.observatory',
] as const;

let content: ProductionSaveContent;
let world: WorldCatalog;
let dialogue: DialogueCatalog;
let services: ServiceCatalog;
let quests: QuestCatalog;
let gyms: GymCatalog;
let rivals: RivalCatalog;
let trainers: TrainerCatalog;
let game: GameContent;
let battleContent: BattleContent;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  const session = content.session;
  [
    world,
    dialogue,
    services,
    quests,
    gyms,
    rivals,
    trainers,
    game,
    battleContent,
  ] = await Promise.all([
    loadWorldCatalog(session),
    loadDialogueCatalog(session),
    loadServiceCatalog(session),
    loadQuestCatalog(session),
    loadGymCatalog(session),
    loadRivalCatalog(session),
    loadTrainerCatalog(session),
    loadGameplayContent(session),
    loadBattleContent(session),
  ]);
}, 180000);

afterAll(cleanupTempDirs);

const until = (predicate: () => boolean): Promise<void> =>
  waitUntil(predicate, 'The expected Wayfarer state was not reached.');

const faceAndInteract = (
  controller: AppController,
  objectId: string,
): Promise<void> => faceAndInteractAt(controller, objectId, until);
const startAt = (
  controller: AppController,
  mapId: string,
): Promise<void> => startAtMap(controller, mapId, until);

function createController(memory: MemorySaveServiceHandle): AppController {
  let counter = 0;
  return createAppController({
    save: memory.service,
    catalog: content.catalog,
    facts: content.facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    services,
    quests,
    gyms,
    rivals,
    trainers,
    game,
    battleContent: async () => battleContent,
  });
}

function storySnapshot(location: LocationState): SaveSnapshot {
  const base = buildSaveFixture(content);
  const handedOff = replaceSaveBody(base, {
    flags: [...base.flags, 'world.handoff-complete'],
  });
  return replaceSaveBody(handedOff, {
    location,
    lastHealingPoint: location,
  });
}

function seededMemory(snapshot: SaveSnapshot): MemorySaveServiceHandle {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  return memory;
}

function newestStored(memory: MemorySaveServiceHandle): SaveSnapshot {
  const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
  if (stored === undefined) throw new Error('No stored snapshot.');
  return stored;
}

function relocate(
  memory: MemorySaveServiceHandle,
  snapshot: SaveSnapshot,
  location: LocationState,
): void {
  memory.stored.set('slot-1', [
    {
      id: 'seed',
      snapshot: replaceSaveBody(snapshot, {
        location,
        lastHealingPoint: location,
      }),
    },
  ]);
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

function itemCount(snapshot: SaveSnapshot, itemId: string): number {
  return (
    snapshot.bag.items.find((stack) => stack.itemId === itemId)?.quantity ?? 0
  );
}

async function interaction(id: string) {
  return content.session.getRecord(
    QUEST_FAMILY_IDS.interactions,
    id,
    interactionSchema,
  );
}

async function flag(id: string) {
  return content.session.getRecord(QUEST_FAMILY_IDS.flags, id, flagDeclarationSchema);
}

describe('Wayfarer Ruins stories content', () => {
  it('authors the Request and Mystery under the #42 side-quest contract', async () => {
    const request = quests.quests[REQUEST]!;
    const mystery = quests.quests[MYSTERY]!;
    if (request.kind !== 'side' || mystery.kind !== 'side') {
      throw new Error('Expected two Wayfarer side quests.');
    }

    expect(request).toMatchObject({
      shape: 'request',
      zoneId: 'wayfarer',
      title: 'The Fair Copy',
      leads: [
        {
          id: 'quill-fair-copy',
          kind: 'social',
          source: { interactionId: 'quill-talk' },
        },
      ],
      rewards: [
        { grantMoney: 1000 },
        { grantItem: { itemId: 'hard-stone', quantity: 1 } },
      ],
    });
    expect(request.beats.map((beat) => beat.id)).toEqual([
      'take-rubbings',
      'fit-fair-copy',
    ]);
    expect(request.journal.lead).toContain('fair copy');
    expect(request.beats[0]!.objectives[0]!.progress).toEqual({
      flags: [...RUBBING_FLAGS],
      target: 3,
    });
    expect(request.beats[1]!.objectives[0]!.doneWhen).toEqual({
      all: [
        { flag: 'side.wayfarer-fair-copy.rubbings-taken' },
        { flag: 'world.wayfarer.fair-copy-fitted' },
      ],
    });
    expect(request.beats[1]!.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'side.wayfarer-fair-copy.fair-copy-restored' },
      ]),
    );

    expect(mystery).toMatchObject({
      shape: 'mystery',
      zoneId: 'wayfarer',
      title: 'The Crooked Star',
      leads: [
        {
          id: 'crooked-star-environmental',
          kind: 'environmental',
          source: { interactionId: 'written-stair-crooked-star' },
        },
      ],
      rewards: [
        { recordDiscovery: 'wayfarer-guest-star' },
        { grantItem: { itemId: 'twisted-spoon', quantity: 1 } },
      ],
    });
    expect(mystery.beats.map((beat) => beat.id)).toEqual([
      'read-crooked-star',
      'compare-terrace',
      'open-star-niche',
    ]);
    expect(mystery.journal.lead).toContain('crooked star');
    expect(mystery.beats[2]!.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'side.wayfarer-crooked-star.niche-opened' },
      ]),
    );

    // No story reads another quest, a badge, a completion mark, or a unique
    // slot for progression; every story stands on its own world facts.
    for (const quest of [request, mystery]) {
      const serialized = JSON.stringify(quest.beats);
      expect(serialized).not.toContain('questStatus');
      expect(serialized).not.toContain('badgeAtLeast');
      expect(serialized).not.toContain('completionMark');
      expect(serialized).not.toContain('uniqueSlot');
    }

    const quillTalk = await interaction('quill-talk');
    expect(quillTalk.effects).toEqual(
      expect.arrayContaining([{ discoverQuest: REQUEST }]),
    );
    const returning = await interaction('quill-fair-copy-return');
    expect(returning).toMatchObject({
      target: { kind: 'npc', castId: 'quill' },
      event: 'interact',
      condition: {
        all: [
          {
            questStatus: REQUEST,
            status: 'active',
            beatId: 'fit-fair-copy',
          },
          { flag: 'side.wayfarer-fair-copy.rubbings-taken' },
          { not: { flag: 'world.wayfarer.fair-copy-fitted' } },
        ],
      },
      scriptId: 'quill-fair-copy-return-script',
      effects: [{ setFlag: 'world.wayfarer.fair-copy-fitted' }],
    });

    for (const [interactionId, objectId, subAreaId, flagId] of [
      [
        'written-stair-script-rubbing',
        'written-stair-script-rubbing',
        'written-stair',
        'world.wayfarer.rubbing.stair',
      ],
      [
        'tombs-lintel',
        'tombs-lintel',
        'tombs',
        'world.wayfarer.rubbing.tombs',
      ],
      [
        'lunar-solar-observatory-ring-rubbing',
        'lunar-solar-observatory-ring-rubbing',
        'lunar-solar-observatory',
        'world.wayfarer.rubbing.observatory',
      ],
    ] as const) {
      expect(await interaction(interactionId)).toMatchObject({
        target: {
          kind: 'object',
          objectId,
          site: { zoneId: 'wayfarer', subAreaId },
        },
        event: 'interact',
        scriptId: 'wayfarer-rubbing-script',
        effects: [{ setFlag: flagId }],
      });
    }

    const lead = await interaction('written-stair-crooked-star');
    expect(lead.condition).toBeUndefined();
    expect(lead.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: MYSTERY },
        { setFlag: 'world.wayfarer.star-mark-read' },
      ]),
    );
    expect(await interaction('lunar-solar-observatory-terrace-chart')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'lunar-solar-observatory-terrace-chart',
        site: { zoneId: 'wayfarer', subAreaId: 'lunar-solar-observatory' },
      },
      condition: {
        all: [
          {
            questStatus: MYSTERY,
            status: 'active',
            beatId: 'compare-terrace',
          },
          { not: { flag: 'world.wayfarer.terrace-chart-compared' } },
        ],
      },
      scriptId: 'lunar-solar-observatory-terrace-chart-script',
      effects: [{ setFlag: 'world.wayfarer.terrace-chart-compared' }],
    });
    expect(await interaction('tombs-star-niche')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'tombs-star-niche',
        site: { zoneId: 'wayfarer', subAreaId: 'tombs' },
      },
      condition: {
        all: [
          {
            questStatus: MYSTERY,
            status: 'active',
            beatId: 'open-star-niche',
          },
          { flag: 'world.wayfarer.terrace-chart-compared' },
          { not: { flag: 'world.wayfarer.star-niche-opened' } },
        ],
      },
      scriptId: 'tombs-star-niche-script',
      effects: [{ setFlag: 'world.wayfarer.star-niche-opened' }],
    });

    for (const [flagId, owner] of [
      ['world.wayfarer.rubbing.stair', 'world'],
      ['world.wayfarer.rubbing.tombs', 'world'],
      ['world.wayfarer.rubbing.observatory', 'world'],
      ['world.wayfarer.fair-copy-fitted', 'world'],
      ['world.wayfarer.star-mark-read', 'world'],
      ['world.wayfarer.terrace-chart-compared', 'world'],
      ['world.wayfarer.star-niche-opened', 'world'],
      ['side.wayfarer-fair-copy.rubbings-taken', REQUEST],
      ['side.wayfarer-fair-copy.fair-copy-restored', REQUEST],
      ['side.wayfarer-crooked-star.mark-read', MYSTERY],
      ['side.wayfarer-crooked-star.ring-matched', MYSTERY],
      ['side.wayfarer-crooked-star.niche-opened', MYSTERY],
    ] as const) {
      expect(await flag(flagId), flagId).toMatchObject({
        id: flagId,
        owner,
        initial: false,
      });
    }

    const discovery = await content.session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      'wayfarer-guest-star',
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: 'wayfarer-guest-star',
      title: 'The Guest Star Tablets',
      site: { zoneId: 'wayfarer', subAreaId: 'tombs' },
    });
    expect(discovery.prose.length).toBeGreaterThan(80);
  });

  it('keys Quill and Osric to the accepted four and two story-flag states', async () => {
    const quill = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'quill',
      castEntrySchema,
    );
    const osric = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'osric',
      castEntrySchema,
    );
    expect(quill.scriptId).toBe('quill-talk-script');
    expect(osric.scriptId).toBe('osric-talk-script');
    const quillScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'quill-talk-script',
      dialogueScriptSchema,
    );
    const osricScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'osric-talk-script',
      dialogueScriptSchema,
    );
    expect(quillScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(osricScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [quillScript, osricScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('badgeAtLeast');
      }
    }
    const quillConditions = Object.fromEntries(
      quillScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(quillConditions).toEqual({
      request: { questStatus: REQUEST, status: 'active' },
      mystery: { questStatus: MYSTERY, status: 'active' },
      world: {
        any: [
          { questStatus: REQUEST, status: 'complete' },
          { questStatus: MYSTERY, status: 'complete' },
        ],
      },
    });
    expect(
      osricScript.variants.find((variant) => variant.id === 'changed')?.condition,
    ).toEqual({
      any: [
        { questStatus: MYSTERY, status: 'active' },
        { questStatus: MYSTERY, status: 'complete' },
      ],
    });
  });
});

describe('The Fair Copy (Request)', () => {
  it('is led by Quill, gathers three rubbings, fits the fair copy, pays once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(DIG_CAMP));
    const controller = createController(memory);
    await startAt(controller, 'dig-camp');
    let state = controller.store.getState();
    expect(selectJournalView(state, quests).entries).toEqual([]);
    const moneyBefore = state.save!.player.money;
    const hardStoneBefore = itemCount(state.save!, 'hard-stone');

    await faceAndInteract(controller, 'quill');
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('quill-talk-script');
    expect(state.dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'active', beatId: 'take-rubbings' },
      'legendary.dialga': { status: 'active', beatId: 'same-noon' },
      'legendary.giratina': { status: 'active', beatId: 'wrong-shadow' },
      'legendary.necrozma': { status: 'active', beatId: 'dimming-ledger' },
      'legendary.palkia': { status: 'active', beatId: 'wrong-street' },
      'legendary.regigigas': { status: 'active', beatId: 'makers-stanza' },
      'legendary.reshiram': { status: 'active', beatId: 'court-forgot-verdict' },
      'legendary.terapagos': { status: 'active', beatId: 'crystal-choir' },
      'legendary.wo-chien': { status: 'active', beatId: 'withering-rings' },
      'mythical.arceus': { status: 'active', beatId: 'unwritten-stanza' },
    });
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(state.save?.flags).not.toContain('world.wayfarer.fair-copy-fitted');
    expect(selectJournalView(state, quests).entries).toEqual([
      expect.objectContaining({
        kind: 'quest',
        id: REQUEST,
        category: 'side',
        title: 'The Fair Copy',
        status: 'active',
        beatId: 'take-rubbings',
        objectives: [
          expect.objectContaining({
            id: 'take-rubbings',
            done: false,
            current: 0,
            target: 3,
          }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.dialga',
        category: 'legendary-mythical',
        title: 'The Repeating Noon',
        status: 'active',
        beatId: 'same-noon',
        objectives: [
          expect.objectContaining({ id: 'hear-epigrapher', done: true }),
          expect.objectContaining({ id: 'read-the-stair', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.giratina',
        category: 'legendary-mythical',
        title: 'The Mirror Step',
        status: 'active',
        beatId: 'wrong-shadow',
        objectives: [
          expect.objectContaining({ id: 'hear-epigrapher', done: true }),
          expect.objectContaining({ id: 'read-stair-foot', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.necrozma',
        category: 'legendary-mythical',
        title: 'The Prism Wound',
        status: 'active',
        beatId: 'dimming-ledger',
        objectives: [
          expect.objectContaining({ id: 'hear-epigrapher', done: true }),
          expect.objectContaining({ id: 'read-lamps-and-tablet', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.palkia',
        category: 'legendary-mythical',
        title: 'The Folded Districts',
        status: 'active',
        beatId: 'wrong-street',
        objectives: [
          expect.objectContaining({ id: 'hear-epigrapher', done: true }),
          expect.objectContaining({ id: 'read-threshold', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.regigigas',
        category: 'legendary-mythical',
        title: 'The Seven-Eyed Pattern',
        status: 'active',
        beatId: 'makers-stanza',
        objectives: [
          expect.objectContaining({ id: 'hear-epigrapher', done: true }),
          expect.objectContaining({ id: 'read-maker-stanza', done: false }),
          expect.objectContaining({ id: 'read-seven-eye-seal', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.reshiram',
        category: 'legendary-mythical',
        title: 'The Ringing Testimony',
        status: 'active',
        beatId: 'court-forgot-verdict',
        objectives: [
          expect.objectContaining({ id: 'hear-epigrapher', done: true }),
          expect.objectContaining({ id: 'read-court', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.terapagos',
        category: 'legendary-mythical',
        title: 'The Crystal Choir',
        status: 'active',
        beatId: 'crystal-choir',
        objectives: [
          expect.objectContaining({
            id: 'hear-the-researcher-and-epigrapher',
            done: false,
          }),
          expect.objectContaining({ id: 'read-the-gallery', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.wo-chien',
        category: 'legendary-mythical',
        title: "The Scribe's Last Line",
        status: 'active',
        beatId: 'withering-rings',
        objectives: [
          expect.objectContaining({ id: 'hear-orchard-keeper', done: false }),
          expect.objectContaining({ id: 'read-dead-leaf-rings', done: false }),
          expect.objectContaining({ id: 'recover-wither-tablet', done: false }),
          expect.objectContaining({
            id: 'read-deeds-with-epigrapher',
            done: true,
          }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'mythical.arceus',
        category: 'legendary-mythical',
        title: 'The Seventeen Judgments',
        status: 'active',
        beatId: 'unwritten-stanza',
        objectives: [
          expect.objectContaining({ id: 'hear-epigrapher', done: true }),
          expect.objectContaining({
            id: 'examine-stanza-and-reliefs',
            done: false,
          }),
        ],
      }),
    ]);
    let save = state.save!;
    controller.dispose();

    for (const [location, mapId, objectId, flagId] of [
      [WRITTEN_STAIR, 'written-stair', 'written-stair-script-rubbing', RUBBING_FLAGS[0]],
      [TOMBS, 'tombs', 'tombs-lintel', RUBBING_FLAGS[1]],
      [
        OBSERVATORY,
        'lunar-solar-observatory',
        'lunar-solar-observatory-ring-rubbing',
        RUBBING_FLAGS[2],
      ],
    ] as const) {
      relocate(memory, save, location);
      const rubbing = createController(memory);
      await startAt(rubbing, mapId);
      await faceAndInteract(rubbing, objectId);
      expect(rubbing.store.getState().dialogue?.scriptId).toBe(
        'wayfarer-rubbing-script',
      );
      await advanceDialogue(rubbing);
      await until(
        () => rubbing.store.getState().save?.flags.includes(flagId) === true,
      );
      if (flagId === RUBBING_FLAGS[2]) {
        await until(
          () =>
            rubbing.store.getState().save?.quests[REQUEST]?.beatId ===
            'fit-fair-copy',
        );
      }
      save = rubbing.store.getState().save!;
      rubbing.dispose();
    }

    relocate(memory, save, DIG_CAMP);
    const fitting = createController(memory);
    await startAt(fitting, 'dig-camp');
    await until(
      () =>
        fitting.store.getState().save?.quests[REQUEST]?.beatId ===
        'fit-fair-copy',
    );
    state = fitting.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'fit-fair-copy',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        ...RUBBING_FLAGS,
        'side.wayfarer-fair-copy.rubbings-taken',
      ]),
    );
    expect(state.save?.flags).not.toContain('world.wayfarer.fair-copy-fitted');
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(itemCount(state.save!, 'hard-stone')).toBe(hardStoneBefore);
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: REQUEST,
      status: 'active',
      beatId: 'fit-fair-copy',
      objectives: [
        expect.objectContaining({ id: 'fit-fair-copy', done: false }),
      ],
    });
    await until(
      () =>
        newestStored(memory).quests[REQUEST]?.beatId === 'fit-fair-copy',
    );
    fitting.dispose();

    const returning = createController(memory);
    await startAt(returning, 'dig-camp');
    await faceAndInteract(returning, 'quill');
    state = returning.store.getState();
    expect(state.dialogue?.scriptId).toBe('quill-fair-copy-return-script');
    await advanceDialogue(returning);
    await until(
      () =>
        returning.store.getState().save?.quests[REQUEST]?.status === 'complete',
    );
    state = returning.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'complete',
      beatId: 'fit-fair-copy',
    });
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.wayfarer.fair-copy-fitted',
        'side.wayfarer-fair-copy.fair-copy-restored',
      ]),
    );
    expect(state.save?.flags).not.toContain(
      'world.wayfarer.written-stair-script-read',
    );
    expect(state.save?.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(state.save!, 'hard-stone')).toBe(hardStoneBefore + 1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: REQUEST,
      status: 'complete',
      beatId: 'fit-fair-copy',
      objectives: [
        expect.objectContaining({ id: 'fit-fair-copy', done: true }),
      ],
    });
    await until(
      () =>
        newestStored(memory).quests[REQUEST]?.status === 'complete',
    );
    const stored = newestStored(memory);
    expect(stored.flags).toContain('world.wayfarer.fair-copy-fitted');
    expect(stored.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(stored, 'hard-stone')).toBe(hardStoneBefore + 1);
    returning.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'dig-camp');
    state = reloaded.store.getState();
    expect(state.save?.quests[REQUEST]?.status).toBe('complete');
    expect(state.save?.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(state.save!, 'hard-stone')).toBe(hardStoneBefore + 1);
    await faceAndInteract(reloaded, 'quill');
    expect(reloaded.store.getState().dialogue?.variantId).toBe('world');
    reloaded.dispose();

    const digCamp = await world.loadMap('dig-camp');
    const fairCopy = digCamp.objects.find(
      (object) => object.id === 'dig-camp-fair-copy',
    );
    expect(fairCopy).toBeDefined();
    expect(objectVisibleWithFlags(fairCopy!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        fairCopy!,
        new Set(['world.wayfarer.fair-copy-fitted']),
      ),
    ).toBe(true);
  });
});

describe('The Crooked Star (Mystery)', () => {
  it('is discovered from the stair mark without Quill, compared at the terrace, opened at the tombs, journals the lore, pays once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(WRITTEN_STAIR));
    const controller = createController(memory);
    await startAt(controller, 'written-stair');
    let state = controller.store.getState();
    expect(selectJournalView(state, quests).entries).toEqual([]);
    const moneyBefore = state.save!.player.money;
    const spoonBefore = itemCount(state.save!, 'twisted-spoon');

    await faceAndInteract(controller, 'written-stair-crooked-star');
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('written-stair-crooked-star-script');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'active', beatId: 'compare-terrace' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.wayfarer.star-mark-read',
        'side.wayfarer-crooked-star.mark-read',
      ]),
    );
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(selectJournalView(state, quests).entries).toEqual([
      expect.objectContaining({
        kind: 'quest',
        id: MYSTERY,
        category: 'side',
        title: 'The Crooked Star',
        status: 'active',
        beatId: 'compare-terrace',
        objectives: [
          expect.objectContaining({ id: 'compare-terrace', done: false }),
        ],
      }),
    ]);
    let save = state.save!;
    controller.dispose();

    relocate(memory, save, OBSERVATORY);
    const observatory = createController(memory);
    await startAt(observatory, 'lunar-solar-observatory');
    await faceAndInteract(
      observatory,
      'lunar-solar-observatory-terrace-chart',
    );
    expect(observatory.store.getState().dialogue?.scriptId).toBe(
      'lunar-solar-observatory-terrace-chart-script',
    );
    await advanceDialogue(observatory);
    await until(
      () =>
        observatory.store.getState().save?.quests[MYSTERY]?.beatId ===
        'open-star-niche',
    );
    state = observatory.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'active',
      beatId: 'open-star-niche',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.wayfarer.star-mark-read',
        'world.wayfarer.terrace-chart-compared',
        'side.wayfarer-crooked-star.mark-read',
        'side.wayfarer-crooked-star.ring-matched',
      ]),
    );
    expect(state.save?.flags).not.toContain('world.wayfarer.star-niche-opened');
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: MYSTERY,
      status: 'active',
      beatId: 'open-star-niche',
      objectives: [
        expect.objectContaining({ id: 'open-star-niche', done: false }),
      ],
    });
    await until(
      () =>
        newestStored(memory).quests[MYSTERY]?.beatId === 'open-star-niche',
    );
    observatory.dispose();

    relocate(memory, newestStored(memory), TOMBS);
    const tombs = createController(memory);
    await startAt(tombs, 'tombs');
    await faceAndInteract(tombs, 'tombs-star-niche');
    state = tombs.store.getState();
    expect(state.dialogue?.scriptId).toBe('tombs-star-niche-script');
    await advanceDialogue(tombs);
    await until(
      () =>
        tombs.store.getState().save?.quests[MYSTERY]?.status === 'complete',
    );
    state = tombs.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'complete', beatId: 'open-star-niche' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.wayfarer.star-niche-opened',
        'side.wayfarer-crooked-star.niche-opened',
        'discovery.wayfarer-guest-star',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(itemCount(state.save!, 'twisted-spoon')).toBe(spoonBefore + 1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const journal = selectJournalView(state, quests);
    expect(journal.entries.find((entry) => entry.id === MYSTERY)).toMatchObject({
      kind: 'quest',
      status: 'complete',
      objectives: [
        expect.objectContaining({ id: 'open-star-niche', done: true }),
      ],
    });
    expect(
      journal.entries.find((entry) => entry.id === 'wayfarer-guest-star'),
    ).toMatchObject({
      kind: 'discovery',
      category: 'discoveries',
      title: 'The Guest Star Tablets',
    });
    await until(
      () => newestStored(memory).quests[MYSTERY]?.status === 'complete',
    );
    const stored = newestStored(memory);
    expect(stored.flags).toContain('discovery.wayfarer-guest-star');
    expect(itemCount(stored, 'twisted-spoon')).toBe(spoonBefore + 1);
    tombs.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'tombs');
    expect(reloaded.store.getState().save?.quests[MYSTERY]?.status).toBe(
      'complete',
    );
    expect(itemCount(reloaded.store.getState().save!, 'twisted-spoon')).toBe(
      spoonBefore + 1,
    );
    reloaded.dispose();

    const tombsMap = await world.loadMap('tombs');
    const niche = tombsMap.objects.find(
      (object) => object.id === 'tombs-star-niche',
    );
    const opened = tombsMap.objects.find(
      (object) => object.id === 'tombs-star-niche-open',
    );
    expect(niche).toBeDefined();
    expect(opened).toBeDefined();
    expect(objectVisibleWithFlags(niche!, new Set())).toBe(true);
    expect(objectVisibleWithFlags(opened!, new Set())).toBe(false);
    const openedFlags = new Set(['world.wayfarer.star-niche-opened']);
    expect(objectVisibleWithFlags(niche!, openedFlags)).toBe(false);
    expect(objectVisibleWithFlags(opened!, openedFlags)).toBe(true);

    const digCamp = await world.loadMap('dig-camp');
    const quillObject = digCamp.objects.find(
      (object) => object.id === 'quill',
    );
    if (quillObject?.kind !== 'npc') {
      throw new Error('Expected the Quill NPC object.');
    }
    expect(quillObject.interactionId).toBeUndefined();

    relocate(memory, stored, DIG_CAMP);
    const hub = createController(memory);
    await startAt(hub, 'dig-camp');
    await faceAndInteract(hub, 'osric');
    expect(hub.store.getState().dialogue?.scriptId).toBe('osric-talk-script');
    expect(hub.store.getState().dialogue?.variantId).toBe('changed');
    await advanceDialogue(hub);
    await faceAndInteract(hub, 'quill');
    expect(hub.store.getState().dialogue?.scriptId).toBe('quill-talk-script');
    expect(hub.store.getState().dialogue?.variantId).toBe('request');
    await advanceDialogue(hub);
    await until(
      () =>
        hub.store.getState().save?.quests[REQUEST]?.status === 'active',
    );
    hub.dispose();
  });
});

describe('Wayfarer ticket boundaries', () => {
  it('adds no Site trial, gym, Legendary/Mythical, League, zone-local rival, or field-task content', async () => {
    const wayfarerQuests = Object.values(quests.quests).filter(
      (quest) => 'zoneId' in quest && quest.zoneId === 'wayfarer',
    );
    expect(wayfarerQuests.map((quest) => quest.id).sort()).toEqual([
      MYSTERY,
      REQUEST,
    ]);
    for (const quest of wayfarerQuests) {
      expect(quest.kind).toBe('side');
      if (quest.kind !== 'side') continue;
      expect(quest.shape).not.toBe('site-trial');
      expect(quest.miniBoss).toBeUndefined();
    }
    expect(
      Object.values(quests.quests)
        .filter((quest) => quest.kind === 'legendary-mythical')
        .map((quest) => quest.id),
    ).toEqual([
      'legendary.articuno',
      'legendary.azelf',
      'legendary.calyrex',
      'legendary.chi-yu',
      'legendary.chien-pao',
      'legendary.cobalion',
      'legendary.cosmoem',
      'legendary.cosmog',
      'legendary.cresselia',
      'legendary.dialga',
      'legendary.enamorus',
      'legendary.entei',
      'legendary.eternatus',
      'legendary.fezandipiti',
      'legendary.giratina',
      'legendary.glastrier',
      'legendary.groudon',
      'legendary.heatran',
      'legendary.ho-oh',
      'legendary.koraidon',
      'legendary.kubfu',
      'legendary.kyogre',
      'legendary.kyurem',
      'legendary.landorus',
      'legendary.latias',
      'legendary.latios',
      'legendary.lugia',
      'legendary.lunala',
      'legendary.mesprit',
      'legendary.mewtwo',
      'legendary.miraidon',
      'legendary.moltres',
      'legendary.munkidori',
      'legendary.necrozma',
      'legendary.ogerpon',
      'legendary.okidogi',
      'legendary.palkia',
      'legendary.raikou',
      'legendary.rayquaza',
      'legendary.regice',
      'legendary.regidrago',
      'legendary.regieleki',
      'legendary.regigigas',
      'legendary.regirock',
      'legendary.registeel',
      'legendary.reshiram',
      'legendary.silvally',
      'legendary.solgaleo',
      'legendary.spectrier',
      'legendary.suicune',
      'legendary.tapu-bulu',
      'legendary.tapu-fini',
      'legendary.tapu-koko',
      'legendary.tapu-lele',
      'legendary.terapagos',
      'legendary.terrakion',
      'legendary.thundurus',
      'legendary.ting-lu',
      'legendary.tornadus',
      'legendary.type-null',
      'legendary.urshifu',
      'legendary.uxie',
      'legendary.virizion',
      'legendary.wo-chien',
      'legendary.xerneas',
      'legendary.yveltal',
      'legendary.zacian',
      'legendary.zamazenta',
      'legendary.zapdos',
      'legendary.zekrom',
      'legendary.zygarde',
      'mythical.arceus',
      'mythical.celebi',
      'mythical.darkrai',
      'mythical.deoxys',
      'mythical.diancie',
      'mythical.genesect',
      'mythical.hoopa',
      'mythical.jirachi',
      'mythical.keldeo',
      'mythical.magearna',
      'mythical.manaphy',
      'mythical.marshadow',
      'mythical.melmetal',
      'mythical.meloetta',
      'mythical.meltan',
      'mythical.mew',
      'mythical.pecharunt',
      'mythical.phione',
      'mythical.shaymin',
      'mythical.victini',
      'mythical.volcanion',
      'mythical.zarude',
      'mythical.zeraora',
]);
    expect(
      Object.values(quests.quests)
        .filter((quest) => quest.kind === 'main')
        .map((quest) => quest.id),
    ).toEqual(['main.unfinished-bargain']);
    expect(
      (await content.session.listGyms()).every((gym) => gym.zoneId !== 'wayfarer'),
    ).toBe(true);
    expect(await content.session.listRivalBattles()).toHaveLength(5);
    expect(
      (await content.session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'wayfarer',
      ),
    ).toEqual([]);
    expect(
      await content.session.listRecordIds('trainer-classes'),
    ).toHaveLength(12);
    const taskIds = [...content.session.listRecordIds(FIELD_TASKS_FAMILY_ID)];
    for (const id of taskIds) {
      const task = await content.session.getRecord(
        FIELD_TASKS_FAMILY_ID,
        id,
        fieldTaskRecordSchema,
      );
      expect(task.zoneId, id).not.toBe('wayfarer');
    }
  });
});

describe('Wayfarer cross-zone links', () => {
  it('links the Tombs to Cinder Caldera Ash Shrine as R14 and the Written Stair to Spireward South Foot as R20', async () => {
    const tombs = await content.session.getMap('tombs');
    const ashShrine = await content.session.getMap('ash-shrine');
    expect(tombs.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'tombs-to-ash-shrine',
        target: {
          zoneId: 'cinder-caldera',
          subAreaId: 'ash-shrine',
          anchorId: 'ash-shrine-from-tombs',
        },
      }),
    );
    expect(ashShrine.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'ash-shrine-to-tombs',
        target: {
          zoneId: 'wayfarer',
          subAreaId: 'tombs',
          anchorId: 'tombs-from-ash-shrine',
        },
      }),
    );
    expect(tombs.spawns.map((spawn) => spawn.anchorId)).toContain(
      'tombs-from-ash-shrine',
    );
    expect(ashShrine.spawns.map((spawn) => spawn.anchorId)).toContain(
      'ash-shrine-from-tombs',
    );

    const writtenStair = await content.session.getMap('written-stair');
    const southFoot = await content.session.getMap('south-foot');
    expect(writtenStair.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'written-stair-to-south-foot',
        target: {
          zoneId: 'spireward',
          subAreaId: 'south-foot',
          anchorId: 'south-foot-from-written-stair',
        },
      }),
    );
    expect(southFoot.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'south-foot-to-written-stair',
        target: {
          zoneId: 'wayfarer',
          subAreaId: 'written-stair',
          anchorId: 'written-stair-from-south-foot',
        },
      }),
    );
    expect(writtenStair.spawns.map((spawn) => spawn.anchorId)).toContain(
      'written-stair-from-south-foot',
    );
    expect(southFoot.spawns.map((spawn) => spawn.anchorId)).toContain(
      'south-foot-from-written-stair',
    );
  });
});
