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
  castEntrySchema,
  dialogueScriptSchema,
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
const REQUEST = 'side.pass-way-cairn';
const MYSTERY = 'side.warden-bell';
const DISCOVERY = 'spireward-warden-bell';

const PASS: LocationState = {
  zoneId: 'spireward',
  subAreaId: 'pass',
  anchorId: 'pass-start',
};
const SOUTH_FOOT: LocationState = {
  zoneId: 'spireward',
  subAreaId: 'south-foot',
  anchorId: 'south-foot-start',
};

const WAYSTONES = [
  [
    'south-foot-waystone',
    'world.spireward.waystone.south-foot',
    'south-foot',
  ],
  ['pass-waystone-heal', 'world.spireward.waystone.heal-spring', 'pass'],
  ['pass-waystone-gate', 'world.spireward.waystone.old-gate', 'pass'],
] as const;

const STORY_FLAGS = [
  'world.spireward.waystone.south-foot',
  'world.spireward.waystone.heal-spring',
  'world.spireward.waystone.old-gate',
  'world.spireward.way-cairn-reset',
  'world.spireward.warden-bell-examined',
  'world.spireward.bell-clapper-found',
  'world.spireward.warden-bell-rung',
  'side.pass-way-cairn.stones-recovered',
  'side.pass-way-cairn.waystones-restored',
  'side.warden-bell.bell-read',
  'side.warden-bell.bell-rung',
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
  waitUntil(predicate, 'The expected Spireward state was not reached.');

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

function relocate(
  snapshot: SaveSnapshot,
  location: LocationState,
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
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

function itemCount(snapshot: SaveSnapshot, itemId: string): number {
  return (
    snapshot.bag.items.find((stack) => stack.itemId === itemId)?.quantity ?? 0
  );
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

async function interaction(id: string) {
  return content.session.getRecord(
    QUEST_FAMILY_IDS.interactions,
    id,
    interactionSchema,
  );
}

async function flag(id: string) {
  return content.session.getRecord(
    QUEST_FAMILY_IDS.flags,
    id,
    flagDeclarationSchema,
  );
}

function objectVisible(map: Awaited<ReturnType<WorldCatalog['loadMap']>>, id: string, flags: string[]): boolean {
  const object = map.objects.find((candidate) => candidate.id === id);
  if (object === undefined) throw new Error(`Unknown map object ${id}.`);
  return objectVisibleWithFlags(object, new Set(flags));
}

describe('Spireward stories content', () => {
  it('authors the Request and Mystery under the #42 side-quest contract', async () => {
    const request = quests.quests[REQUEST]!;
    const mystery = quests.quests[MYSTERY]!;
    if (request.kind !== 'side' || mystery.kind !== 'side') {
      throw new Error('Expected two Spireward side quests.');
    }

    expect(request).toMatchObject({
      shape: 'request',
      zoneId: 'spireward',
      title: 'The Pass Way-Cairn',
      leads: [
        {
          id: 'kestrel-pass-way-cairn',
          kind: 'social',
          source: { interactionId: 'kestrel-talk' },
        },
      ],
      rewards: [
        { grantMoney: 2000 },
        { grantItem: { itemId: 'focus-band', quantity: 1 } },
      ],
    });
    expect(request.beats.map((beat) => beat.id)).toEqual([
      'recover-waystones',
      'reset-way-cairn',
    ]);
    expect(request.journal.lead).toContain('way-cairn');
    expect(request.beats[0]!.objectives[0]!.progress).toEqual({
      flags: [
        'world.spireward.waystone.south-foot',
        'world.spireward.waystone.heal-spring',
        'world.spireward.waystone.old-gate',
      ],
      target: 3,
    });
    expect(request.beats[1]!.objectives[0]!.doneWhen).toEqual({
      all: [
        { flag: 'side.pass-way-cairn.stones-recovered' },
        { flag: 'world.spireward.way-cairn-reset' },
      ],
    });

    expect(mystery).toMatchObject({
      shape: 'mystery',
      zoneId: 'spireward',
      title: "The Warden's Bell",
      leads: [
        {
          id: 'pass-warden-bell-clue',
          kind: 'environmental',
          source: { interactionId: 'pass-warden-bell' },
        },
      ],
      rewards: [
        { recordDiscovery: DISCOVERY },
        { grantItem: { itemId: 'magnet', quantity: 1 } },
      ],
    });
    expect(mystery.beats.map((beat) => beat.id)).toEqual([
      'read-bell',
      'rehang-clapper',
    ]);
    expect(mystery.journal.lead).toContain('clapper');
    expect(mystery.beats[0]!.objectives[0]!.doneWhen).toEqual({
      all: [
        { flag: 'world.spireward.warden-bell-examined' },
        { flag: 'world.spireward.bell-clapper-found' },
      ],
    });
    expect(mystery.beats[1]!.objectives[0]!.doneWhen).toEqual({
      all: [
        { flag: 'side.warden-bell.bell-read' },
        { flag: 'world.spireward.warden-bell-rung' },
      ],
    });

    // Spireward authors exactly these two standard stories: no Site trial
    // and no mini-boss in this zone.
    const zoneQuests = Object.values(quests.quests)
      .filter((quest) => 'zoneId' in quest && quest.zoneId === 'spireward')
      .map((quest) => quest.id)
      .sort();
    expect(zoneQuests).toEqual([REQUEST, MYSTERY].sort());
    for (const quest of [request, mystery]) {
      expect(quest.miniBoss).toBeUndefined();
    }

    // No story reads another quest, a badge, a completion mark, a unique
    // slot, or a field ability for progression; every story stands on its own
    // world facts.
    for (const quest of [request, mystery]) {
      const serialized = JSON.stringify(quest.beats);
      expect(serialized).not.toContain('questStatus');
      expect(serialized).not.toContain('badgeAtLeast');
      expect(serialized).not.toContain('completionMark');
      expect(serialized).not.toContain('uniqueSlot');
      expect(serialized).not.toContain('fieldAbility');
      expect(serialized).not.toContain('world.climb');
    }
    expect(JSON.stringify(request)).not.toContain('badge');
    expect(JSON.stringify(mystery)).not.toContain('badge');

    const discovery = await content.session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      DISCOVERY,
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: DISCOVERY,
      title: "The Warden's Bell at the Pass",
      site: { zoneId: 'spireward', subAreaId: 'pass' },
    });
    expect(discovery.prose.length).toBeGreaterThan(80);

    // The Request is led by Kestrel's social talk and the Mystery by the
    // Pass bell's environmental clue; neither needs the other.
    expect(await interaction('kestrel-talk')).toMatchObject({
      target: { kind: 'npc', castId: 'kestrel' },
      event: 'interact',
      scriptId: 'kestrel-talk-script',
      effects: [
        { discoverQuest: REQUEST },
        { discoverQuest: 'legendary.urshifu' },
        { setFlag: 'world.urshifu.dojo-master-heard' },
        { discoverQuest: 'legendary.zamazenta' },
        { setFlag: 'world.zamazenta.gate-warden-heard' },
        { discoverQuest: 'legendary.kubfu' },
        { setFlag: 'world.kubfu.dojo-master-heard' },
      ],
    });
    expect(await interaction('pass-warden-bell')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'pass-warden-bell',
        site: { zoneId: 'spireward', subAreaId: 'pass' },
      },
      event: 'interact',
      scriptId: 'pass-warden-bell-script',
      effects: [
        { discoverQuest: MYSTERY },
        { setFlag: 'world.spireward.warden-bell-examined' },
      ],
    });
    // The hang interaction sorts before the examine interaction so it wins
    // whenever the clapper is ready.
    expect('pass-bell-hang' < 'pass-warden-bell').toBe(true);
    expect(await interaction('pass-bell-hang')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'pass-warden-bell',
        site: { zoneId: 'spireward', subAreaId: 'pass' },
      },
      event: 'interact',
      condition: {
        all: [
          { flag: 'side.warden-bell.bell-read' },
          { not: { flag: 'world.spireward.warden-bell-rung' } },
        ],
      },
      scriptId: 'pass-bell-hang-script',
      effects: [{ setFlag: 'world.spireward.warden-bell-rung' }],
    });
    expect(await interaction('pass-way-cairn')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'pass-way-cairn',
        site: { zoneId: 'spireward', subAreaId: 'pass' },
      },
      event: 'interact',
      condition: {
        all: [
          { flag: 'side.pass-way-cairn.stones-recovered' },
          { not: { flag: 'world.spireward.way-cairn-reset' } },
        ],
      },
      scriptId: 'pass-way-cairn-script',
      effects: [{ setFlag: 'world.spireward.way-cairn-reset' }],
    });
    for (const [objectId, flagId, subAreaId] of WAYSTONES) {
      expect(await interaction(objectId)).toMatchObject({
        target: {
          kind: 'object',
          objectId,
          site: { zoneId: 'spireward', subAreaId },
        },
        event: 'interact',
        scriptId: 'spireward-waystone-script',
        effects: [{ setFlag: flagId }],
      });
      expect((await interaction(objectId)).condition, objectId).toBeUndefined();
    }
    expect(await interaction('south-foot-bell-clapper')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'south-foot-bell-clapper',
        site: { zoneId: 'spireward', subAreaId: 'south-foot' },
      },
      event: 'interact',
      scriptId: 'spireward-bell-clapper-script',
      effects: [{ setFlag: 'world.spireward.bell-clapper-found' }],
    });
    expect(
      (await interaction('south-foot-bell-clapper')).condition,
    ).toBeUndefined();

    // Both lead interactions are always available; neither route is gated by
    // a quest, badge, or one-time flag.
    expect((await interaction('kestrel-talk')).condition).toBeUndefined();
    expect((await interaction('pass-warden-bell')).condition).toBeUndefined();
    for (const quest of [request, mystery]) {
      expect(JSON.stringify(quest)).not.toContain('discoverQuest');
    }

    for (const id of STORY_FLAGS) {
      expect(await flag(id), id).toMatchObject({
        id,
        owner: id.startsWith('world.') ? 'world' : expect.any(String),
        initial: false,
      });
    }
    for (const id of STORY_FLAGS.filter((id) => !id.startsWith('world.'))) {
      expect(await flag(id), id).toMatchObject({
        id,
        owner: id.replace(/\.[^.]+$/, ''),
        initial: false,
      });
    }
  });

  it("re-keys Kestrel's four states to the two story lifecycles", async () => {
    const kestrel = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'kestrel',
      castEntrySchema,
    );
    expect(kestrel).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'kestrel-talk-script',
    });
    const script = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'kestrel-talk-script',
      dialogueScriptSchema,
    );
    expect(script.variants.map((variant) => variant.id)).toEqual([
      'request',
      'mystery',
      'world',
      'base',
    ]);
    expect(script.variants.at(-1)?.condition).toBeUndefined();
    for (const variant of script.variants) {
      if (variant.id === 'base') continue;
      expect(variant.condition).toBeDefined();
      const text = JSON.stringify(variant.condition);
      expect(text).not.toContain('badgeAtLeast');
      expect(text).toContain('questStatus');
    }
    const conditions = Object.fromEntries(
      script.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(conditions).toEqual({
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
      script.variants.find((variant) => variant.id === 'request')?.budgetFor,
    ).toEqual([{ questId: REQUEST }]);
    expect(
      script.variants.find((variant) => variant.id === 'mystery')?.budgetFor,
    ).toEqual([{ questId: MYSTERY }]);
    expect(
      script.variants.find((variant) => variant.id === 'world')?.budgetFor,
    ).toEqual([{ questId: REQUEST }, { questId: MYSTERY }]);

    const storyScripts = [
      ['spireward-waystone-script', REQUEST],
      ['pass-way-cairn-script', REQUEST],
      ['pass-warden-bell-script', MYSTERY],
      ['pass-bell-hang-script', MYSTERY],
      ['spireward-bell-clapper-script', MYSTERY],
    ] as const;
    for (const [scriptId, questId] of storyScripts) {
      const record = await content.session.getRecord(
        QUEST_FAMILY_IDS.dialogue,
        scriptId,
        dialogueScriptSchema,
      );
      expect(record.variants.at(-1)?.condition, scriptId).toBeUndefined();
      expect(record.variants.at(-1)?.budgetFor, scriptId).toEqual([
        { questId },
      ]);
    }
  });

  it('places the story props with their world-change visibility and interaction bindings', async () => {
    const pass = await world.loadMap('pass');
    const southFoot = await world.loadMap('south-foot');

    const kestrel = pass.objects.find(
      (object) => object.kind === 'npc' && object.id === 'kestrel',
    );
    expect(kestrel).toMatchObject({
      kind: 'npc',
      id: 'kestrel',
      interactionId: 'kestrel-talk',
    });

    for (const [objectId, flagId, subAreaId] of WAYSTONES) {
      const map = subAreaId === 'pass' ? pass : southFoot;
      const stone = map.objects.find((object) => object.id === objectId);
      expect(stone, objectId).toMatchObject({
        kind: 'prop',
        id: objectId,
        interactionId: objectId,
      });
      expect(objectVisible(map, objectId, []), objectId).toBe(true);
      expect(objectVisible(map, objectId, [flagId]), objectId).toBe(false);
    }

    expect(
      pass.objects.find((object) => object.id === 'pass-way-cairn'),
    ).toMatchObject({
      kind: 'prop',
      id: 'pass-way-cairn',
      interactionId: 'pass-way-cairn',
    });
    expect(
      pass.objects.find((object) => object.id === 'pass-way-cairn-restored'),
    ).toMatchObject({
      kind: 'prop',
      id: 'pass-way-cairn-restored',
    });
    expect(objectVisible(pass, 'pass-way-cairn', [])).toBe(true);
    expect(
      objectVisible(pass, 'pass-way-cairn', [
        'side.pass-way-cairn.waystones-restored',
      ]),
    ).toBe(false);
    expect(objectVisible(pass, 'pass-way-cairn-restored', [])).toBe(false);
    expect(
      objectVisible(pass, 'pass-way-cairn-restored', [
        'side.pass-way-cairn.waystones-restored',
      ]),
    ).toBe(true);

    const bell = pass.objects.find(
      (object) => object.id === 'pass-warden-bell',
    );
    expect(bell).toMatchObject({ kind: 'prop', id: 'pass-warden-bell' });
    if (bell?.kind !== 'prop') throw new Error('Expected the warden bell.');
    expect(bell.interactionId).toBeUndefined();
    expect(objectVisible(pass, 'pass-warden-bell', [])).toBe(true);
    expect(
      objectVisible(pass, 'pass-warden-bell', ['side.warden-bell.bell-rung']),
    ).toBe(false);
    expect(
      pass.objects.find((object) => object.id === 'pass-warden-bell-rung'),
    ).toMatchObject({ kind: 'prop', id: 'pass-warden-bell-rung' });
    expect(objectVisible(pass, 'pass-warden-bell-rung', [])).toBe(false);
    expect(
      objectVisible(pass, 'pass-warden-bell-rung', [
        'side.warden-bell.bell-rung',
      ]),
    ).toBe(true);

    const clapper = southFoot.objects.find(
      (object) => object.id === 'south-foot-bell-clapper',
    );
    expect(clapper).toMatchObject({
      kind: 'prop',
      id: 'south-foot-bell-clapper',
      interactionId: 'south-foot-bell-clapper',
    });
    expect(objectVisible(southFoot, 'south-foot-bell-clapper', [])).toBe(true);
    expect(
      objectVisible(southFoot, 'south-foot-bell-clapper', [
        'world.spireward.bell-clapper-found',
      ]),
    ).toBe(false);
  });

  it('authors no Site trial, gym, Legendary/Mythical, main quest, or side-story rival content in Spireward', async () => {
    for (const quest of Object.values(quests.quests)) {
      if (!('zoneId' in quest) || quest.zoneId !== 'spireward') continue;
      expect(quest.kind).toBe('side');
      if (quest.kind === 'side') {
        expect(quest.shape).not.toBe('site-trial');
        expect(quest.miniBoss).toBeUndefined();
      }
    }
    for (const quest of [quests.quests[REQUEST]!, quests.quests[MYSTERY]!]) {
      expect(JSON.stringify(quest)).not.toContain('badge');
      expect(JSON.stringify(quest)).not.toContain('site-trial');
    }
    expect(gyms.gyms['gym-spireward']).toBeUndefined();
    // Wren's 8-badge battle at the League gate is the only accepted Spireward
    // rival; neither Spireward side story authors a zone-local rival.
    expect(
      Object.values(rivals.rivals)
        .filter((battle) => battle.zoneId === 'spireward')
        .map((battle) => battle.id),
    ).toEqual(['rival-wren-8']);
    expect(rivals.rivals['rival-wren-8']).toMatchObject({
      castId: 'wren',
      zoneId: 'spireward',
      subAreaId: 'crown',
      badgeCount: 8,
    });
    expect(
      Object.values(services.fieldTasks).every(
        (task) => task.zoneId !== 'spireward',
      ),
    ).toBe(true);
  });
});

describe('The Pass Way-Cairn (Request)', () => {
  it('is led by Kestrel, recovers three stones, resets the cairn, journals, pays once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(PASS));
    let controller = createController(memory);
    await startAt(controller, 'pass');
    const moneyBefore = controller.store.getState().save!.player.money;

    await faceAndInteract(controller, 'kestrel');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'kestrel-talk-script',
    );
    expect(controller.store.getState().dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.beatId ===
        'recover-waystones',
    );
    let state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'active', beatId: 'recover-waystones' },
      'legendary.urshifu': { status: 'active', beatId: 'rival-schools-claim' },
      'legendary.kubfu': {
        status: 'active',
        beatId: 'dojos-trial-bell',
      },
      'legendary.zamazenta': {
        status: 'active',
        beatId: 'gate-that-would-not-yield',
      },
    });
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(state.save?.progress.badges).toEqual([]);
    let journal = selectJournalView(state, quests);
    expect(journal.entries.find((entry) => entry.id === REQUEST)).toMatchObject(
      {
        kind: 'quest',
        category: 'side',
        title: 'The Pass Way-Cairn',
        status: 'active',
        beatId: 'recover-waystones',
        objectives: [
          expect.objectContaining({ id: 'recover-waystones', done: false }),
        ],
      },
    );

    // The heal-spring stone and the old-gate stone lie in the Pass; recover
    // both and confirm the beat does not advance until all three are found.
    await faceAndInteract(controller, 'pass-waystone-heal');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'spireward-waystone-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.flags.includes(
          'world.spireward.waystone.heal-spring',
        ) === true,
    );
    state = controller.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'recover-waystones',
    });

    await faceAndInteract(controller, 'pass-waystone-gate');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'spireward-waystone-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.flags.includes(
          'world.spireward.waystone.old-gate',
        ) === true,
    );
    state = controller.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'recover-waystones',
    });

    // The third stone lies in the South Foot; arriving and taking it advances
    // the Request to the cairn beat.
    const afterGate = state.save!;
    controller.dispose();
    const memory2 = seededMemory(relocate(afterGate, SOUTH_FOOT));
    controller = createController(memory2);
    await startAt(controller, 'south-foot');
    await faceAndInteract(controller, 'south-foot-waystone');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'spireward-waystone-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.beatId ===
        'reset-way-cairn',
    );
    state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        ...WAYSTONES.map(([, flagId]) => flagId),
        'side.pass-way-cairn.stones-recovered',
      ]),
    );
    expect(state.save?.flags).not.toContain(
      'world.spireward.way-cairn-reset',
    );
    journal = selectJournalView(state, quests);
    expect(journal.entries.find((entry) => entry.id === REQUEST)).toMatchObject(
      {
        objectives: [
          expect.objectContaining({ id: 'reset-way-cairn', done: false }),
        ],
      },
    );

    // Reset the cairn in the Pass.
    const afterStones = state.save!;
    controller.dispose();
    const cairnMemory = seededMemory(relocate(afterStones, PASS));
    controller = createController(cairnMemory);
    await startAt(controller, 'pass');
    await faceAndInteract(controller, 'pass-way-cairn');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'pass-way-cairn-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.status ===
        'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'complete',
      beatId: 'reset-way-cairn',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.spireward.way-cairn-reset',
        'side.pass-way-cairn.waystones-restored',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore + 2000);
    expect(itemCount(state.save!, 'focus-band')).toBe(1);
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    journal = selectJournalView(state, quests);
    expect(journal.entries.find((entry) => entry.id === REQUEST)).toMatchObject(
      {
        kind: 'quest',
        status: 'complete',
        objectives: [
          expect.objectContaining({ id: 'reset-way-cairn', done: true }),
        ],
      },
    );

    await until(
      () => newestStored(cairnMemory).quests[REQUEST]?.status === 'complete',
    );
    const stored = newestStored(cairnMemory);
    expect(stored.flags).toEqual(
      expect.arrayContaining([
        'world.spireward.way-cairn-reset',
        'side.pass-way-cairn.waystones-restored',
      ]),
    );
    expect(itemCount(stored, 'focus-band')).toBe(1);
    controller.dispose();

    const reloadedMemory = seededMemory(stored);
    const reloaded = createController(reloadedMemory);
    await startAt(reloaded, 'pass');
    expect(reloaded.store.getState().save?.quests[REQUEST]?.status).toBe(
      'complete',
    );
    expect(reloaded.store.getState().save?.player.money).toBe(
      moneyBefore + 2000,
    );
    expect(itemCount(reloaded.store.getState().save!, 'focus-band')).toBe(1);
    // Kestrel's post-story line is available once the Request is complete.
    await faceAndInteract(reloaded, 'kestrel');
    expect(reloaded.store.getState().dialogue?.variantId).toBe('world');
    reloaded.dispose();
  });
});

describe("The Warden's Bell (Mystery)", () => {
  it('is discovered from the bell without Kestrel, rehangs the clapper once, journals the lore, pays an item, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(PASS));
    let controller = createController(memory);
    await startAt(controller, 'pass');
    const moneyBefore = controller.store.getState().save!.player.money;

    await faceAndInteract(controller, 'pass-warden-bell');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'pass-warden-bell-script',
    );
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[MYSTERY]?.status === 'active',
    );
    let state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'active', beatId: 'read-bell' },
    });
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.spireward.warden-bell-examined',
      ]),
    );
    expect(state.save?.flags).not.toContain(
      'world.spireward.bell-clapper-found',
    );
    let journal = selectJournalView(state, quests);
    expect(journal.entries.find((entry) => entry.id === MYSTERY)).toMatchObject(
      {
        kind: 'quest',
        category: 'side',
        title: "The Warden's Bell",
        status: 'active',
        beatId: 'read-bell',
        objectives: [expect.objectContaining({ id: 'read-bell', done: false })],
      },
    );
    expect(
      journal.entries.some((entry) => entry.id === DISCOVERY),
    ).toBe(false);

    // The clapper lies in the South Foot; finding it completes the reading
    // beat and starts the rehang beat.
    const afterClue = state.save!;
    controller.dispose();
    const clapperMemory = seededMemory(relocate(afterClue, SOUTH_FOOT));
    controller = createController(clapperMemory);
    await startAt(controller, 'south-foot');
    await faceAndInteract(controller, 'south-foot-bell-clapper');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'spireward-bell-clapper-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.beatId ===
        'rehang-clapper',
    );
    state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.spireward.warden-bell-examined',
        'world.spireward.bell-clapper-found',
        'side.warden-bell.bell-read',
      ]),
    );
    expect(state.save?.flags).not.toContain(
      'world.spireward.warden-bell-rung',
    );

    // Hang the clapper back on the bell in the Pass.
    const afterClapper = state.save!;
    controller.dispose();
    const bellMemory = seededMemory(relocate(afterClapper, PASS));
    controller = createController(bellMemory);
    await startAt(controller, 'pass');
    await faceAndInteract(controller, 'pass-warden-bell');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'pass-bell-hang-script',
    );
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[MYSTERY]?.status === 'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'complete',
      beatId: 'rehang-clapper',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.spireward.warden-bell-rung',
        'side.warden-bell.bell-rung',
        'discovery.spireward-warden-bell',
      ]),
    );
    expect(itemCount(state.save!, 'magnet')).toBe(1);
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    journal = selectJournalView(state, quests);
    expect(journal.entries.find((entry) => entry.id === MYSTERY)).toMatchObject(
      {
        kind: 'quest',
        status: 'complete',
        objectives: [
          expect.objectContaining({ id: 'rehang-clapper', done: true }),
        ],
      },
    );
    expect(
      journal.entries.find((entry) => entry.id === DISCOVERY),
    ).toMatchObject({
      kind: 'discovery',
      category: 'discoveries',
      title: "The Warden's Bell at the Pass",
    });

    await until(
      () => newestStored(bellMemory).quests[MYSTERY]?.status === 'complete',
    );
    const stored = newestStored(bellMemory);
    expect(stored.flags).toContain('discovery.spireward-warden-bell');
    expect(itemCount(stored, 'magnet')).toBe(1);
    controller.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'pass');
    expect(reloaded.store.getState().save?.quests[MYSTERY]?.status).toBe(
      'complete',
    );
    expect(itemCount(reloaded.store.getState().save!, 'magnet')).toBe(1);
    reloaded.dispose();
  });
});

describe('Spireward story fail-safe discovery', () => {
  it('advances a story whose pickups were already in hand before its lead was found', async () => {
    const pass = storySnapshot(PASS);
    const waystones = replaceSaveBody(pass, {
      flags: [
        ...pass.flags,
        'world.spireward.waystone.south-foot',
        'world.spireward.waystone.heal-spring',
        'world.spireward.waystone.old-gate',
      ],
    });
    let controller = createController(seededMemory(waystones));
    await startAt(controller, 'pass');
    await faceAndInteract(controller, 'kestrel');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.beatId ===
        'reset-way-cairn',
    );
    let state = controller.store.getState();
    expect(state.save?.flags).toContain(
      'side.pass-way-cairn.stones-recovered',
    );
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'reset-way-cairn',
    });
    controller.dispose();

    const clapper = replaceSaveBody(pass, {
      flags: [...pass.flags, 'world.spireward.bell-clapper-found'],
    });
    controller = createController(seededMemory(clapper));
    await startAt(controller, 'pass');
    await faceAndInteract(controller, 'pass-warden-bell');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.beatId ===
        'rehang-clapper',
    );
    state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.spireward.warden-bell-examined',
        'world.spireward.bell-clapper-found',
        'side.warden-bell.bell-read',
      ]),
    );
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'active',
      beatId: 'rehang-clapper',
    });
    controller.dispose();
  });
});
