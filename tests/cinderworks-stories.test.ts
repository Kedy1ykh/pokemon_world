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
  interactionSchema,
  journalDiscoverySchema,
  objectVisibleWithFlags,
  projectJournal,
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
  faceAndInteract as faceAndInteractAt,
  startAtMap,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const REQUEST = 'side.cold-joint';
const MYSTERY = 'side.steamheart-second-gauge';
const GYM = 'gym-cinderworks';
const BADGE = 'cinderworks-badge';

const INDUSTRIAL_TOWN: LocationState = {
  zoneId: 'cinderworks',
  subAreaId: 'industrial-town',
  anchorId: 'industrial-town-start',
};
const DEAD_LINE: LocationState = {
  zoneId: 'cinderworks',
  subAreaId: 'dead-line',
  anchorId: 'dead-line-start',
};
const STEAMHEART: LocationState = {
  zoneId: 'cinderworks',
  subAreaId: 'steamheart',
  anchorId: 'steamheart-start',
};

const CLIPS = [
  ['dead-line-rail-clip-1', 'world.cinderworks.rail-clip.1'],
  ['dead-line-rail-clip-2', 'world.cinderworks.rail-clip.2'],
  ['dead-line-rail-clip-3', 'world.cinderworks.rail-clip.3'],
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
  waitUntil(predicate, 'The expected Cinderworks state was not reached.');

const faceAndInteract = (
  controller: AppController,
  objectId: string,
): Promise<void> => faceAndInteractAt(controller, objectId, until);

/**
 * Walk to an object and interact. An enter-triggered waypoint or route stone
 * may open on the way; close that scene and try again so the story object's
 * own interaction wins.
 */
async function interact(
  controller: AppController,
  objectId: string,
  expectedScriptId: string,
): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await faceAndInteract(controller, objectId);
    const dialogue = controller.store.getState().dialogue;
    if (dialogue?.scriptId === expectedScriptId) return;
    await advanceDialogue(controller);
    await until(() => controller.store.getState().dialogue === null);
  }
  throw new Error(`The ${objectId} interaction did not win the scene.`);
}
const startAt = (controller: AppController, mapId: string): Promise<void> =>
  startAtMap(controller, mapId, until);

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

describe('Cinderworks stories content', () => {
  it('authors the Request and Mystery under the #42 side-quest contract', async () => {
    const request = quests.quests[REQUEST]!;
    const mystery = quests.quests[MYSTERY]!;
    if (request.kind !== 'side' || mystery.kind !== 'side') {
      throw new Error('Expected two Cinderworks side quests.');
    }

    expect(request).toMatchObject({
      shape: 'request',
      zoneId: 'cinderworks',
      leads: [
        {
          id: 'hollis-cold-joint',
          kind: 'social',
          source: { interactionId: 'hollis-talk' },
        },
      ],
      rewards: [
        { grantMoney: 1500 },
        { grantItem: { itemId: 'metal-coat', quantity: 1 } },
      ],
    });
    expect(request.beats.map((beat) => beat.id)).toEqual([
      'recover-clips',
      'forge-joint',
    ]);
    expect(request.journal.lead).toContain('cold joint');
    expect(request.beats[0]!.objectives[0]!.progress).toEqual({
      flags: [
        'world.cinderworks.rail-clip.1',
        'world.cinderworks.rail-clip.2',
        'world.cinderworks.rail-clip.3',
      ],
      target: 3,
    });
    expect(request.beats[1]!.objectives[0]!.doneWhen).toEqual({
      flag: 'world.cinderworks.dead-line-joint-seated',
    });

    expect(mystery).toMatchObject({
      shape: 'mystery',
      zoneId: 'cinderworks',
      leads: [
        {
          id: 'dead-line-lab-car-ledger',
          kind: 'environmental',
          source: { interactionId: 'dead-line-lab-car-ledger' },
        },
      ],
      rewards: [
        { recordDiscovery: 'cinderworks-second-gauge' },
        { grantItem: { itemId: 'ultra-ball', quantity: 1 } },
      ],
    });
    expect(mystery.beats.map((beat) => beat.id)).toEqual([
      'read-lab-car-log',
      'true-the-gauge',
    ]);
    expect(mystery.journal.lead).toContain('second reading');
    expect(mystery.beats[1]!.objectives[0]!.doneWhen).toEqual({
      flag: 'world.cinderworks.steamheart-gauge-trued',
    });

    // Cinderworks authors exactly these two stories, both standard shapes:
    // no Site trial and no mini-boss in this zone.
    const zoneQuests = Object.values(quests.quests)
      .filter((quest) => 'zoneId' in quest && quest.zoneId === 'cinderworks')
      .map((quest) => quest.id)
      .sort();
    expect(zoneQuests).toEqual([REQUEST, MYSTERY].sort());
    for (const quest of [request, mystery]) {
      expect(quest.miniBoss).toBeUndefined();
    }

    // No story reads another quest, a badge, a completion mark, or a unique
    // slot for progression; every story stands on its own world facts.
    for (const quest of [request, mystery]) {
      const serialized = JSON.stringify(quest.beats);
      expect(serialized).not.toContain('questStatus');
      expect(serialized).not.toContain('badgeAtLeast');
      expect(serialized).not.toContain('completionMark');
      expect(serialized).not.toContain('uniqueSlot');
    }

    const discovery = await content.session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      'cinderworks-second-gauge',
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: 'cinderworks-second-gauge',
      title: 'The Second Gauge at the Steamheart',
      site: { zoneId: 'cinderworks', subAreaId: 'steamheart' },
    });
    expect(discovery.prose.length).toBeGreaterThan(80);

    // The Request lead is the social Hollis talk; the Mystery lead is the
    // environmental lab-car logbook, so neither needs the other's giver.
    expect(await interaction('hollis-talk')).toMatchObject({
      target: { kind: 'npc', castId: 'hollis' },
      event: 'interact',
      effects: expect.arrayContaining([
        { discoverQuest: REQUEST },
        { setFlag: 'world.cinderworks.cold-joint-heard' },
      ]),
    });
    expect(await interaction('dead-line-lab-car-ledger')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'dead-line-lab-car-ledger',
        site: { zoneId: 'cinderworks', subAreaId: 'dead-line' },
      },
      effects: expect.arrayContaining([{ discoverQuest: MYSTERY }]),
    });
    expect(await interaction('gorse-fit-joint')).toMatchObject({
      target: { kind: 'npc', castId: 'gorse' },
      condition: {
        all: [
          { flag: 'side.cold-joint.clips-recovered' },
          { not: { flag: 'world.cinderworks.dead-line-joint-seated' } },
        ],
      },
      scriptId: 'gorse-fit-joint-script',
    });
    expect(await interaction('steamheart-old-gauge')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'steamheart-old-gauge',
        site: { zoneId: 'cinderworks', subAreaId: 'steamheart' },
      },
      condition: {
        all: [
          { flag: 'world.cinderworks.lab-car-log-read' },
          { not: { flag: 'world.cinderworks.steamheart-gauge-trued' } },
        ],
      },
      scriptId: 'steamheart-old-gauge-script',
    });
  });

  it('keys Hollis and Gorse to the accepted four and two story-flag states', async () => {
    const hollis = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'hollis',
      castEntrySchema,
    );
    const gorse = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'gorse',
      castEntrySchema,
    );
    expect(hollis).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'hollis-talk-script',
    });
    expect(gorse).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'gorse-talk-script',
    });
    const hollisScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'hollis-talk-script',
      dialogueScriptSchema,
    );
    const gorseScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'gorse-talk-script',
      dialogueScriptSchema,
    );
    expect(hollisScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(gorseScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [hollisScript, gorseScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('questStatus');
        expect(text).not.toContain('badgeAtLeast');
      }
    }
    expect(JSON.stringify(hollisScript.variants)).toContain(
      'side.cold-joint.joint-forged',
    );
    expect(JSON.stringify(hollisScript.variants)).toContain(
      'world.cinderworks.lab-car-log-read',
    );
    expect(
      gorseScript.variants.find((variant) => variant.id === 'changed')
        ?.condition,
    ).toEqual({ flag: 'side.cold-joint.joint-forged' });
  });

  it('authors no Site trial, Legendary/Mythical, main quest, or badge-gated quest in Cinderworks', async () => {
    // Every zone-scoped Cinderworks quest is one of the two standard stories.
    for (const quest of Object.values(quests.quests)) {
      if (!('zoneId' in quest) || quest.zoneId !== 'cinderworks') continue;
      expect(quest.kind).toBe('side');
      if (quest.kind === 'side') {
        expect(quest.shape).not.toBe('site-trial');
        expect(quest.miniBoss).toBeUndefined();
      }
    }
    // No quest anywhere reads the zone gym's badge for progression.
    for (const quest of Object.values(quests.quests)) {
      expect(JSON.stringify(quest)).not.toContain(BADGE);
    }
  });
});

describe('The Cold Joint (Request)', () => {
  it('is led by Hollis, recovers three clips, is forged by Gorse, pays once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(INDUSTRIAL_TOWN));
    let controller = createController(memory);
    await startAt(controller, 'industrial-town');
    const moneyBefore = controller.store.getState().save!.player.money;

    await interact(controller, 'hollis', 'hollis-talk-script');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'hollis-talk-script',
    );
    expect(controller.store.getState().dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[REQUEST]?.beatId === 'recover-clips',
    );
    let state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'active', beatId: 'recover-clips' },
      'legendary.ting-lu': { status: 'active', beatId: 'splitting-ground' },
      'legendary.zekrom': { status: 'active', beatId: 'dark-district' },
      'legendary.type-null': { status: 'active', beatId: 'sealed-lab-car' },
      'legendary.regieleki': { status: 'active', beatId: 'draining-grid' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining(['world.cinderworks.cold-joint-heard']),
    );
    expect(state.save?.flags).not.toContain(
      'world.cinderworks.dead-line-joint-seated',
    );
    expect(state.save?.quests[MYSTERY]).toBeUndefined();

    // The journal is a derived projection: the discovered Request appears
    // with its lead prose and its first counted objective, and no Mystery.
    const journal = projectJournal(state.save!, {
      questDefinitions: quests.quests,
      discoveries: Object.values(quests.discoveries),
    });
    expect(journal.entries.find((entry) => entry.id === REQUEST)).toMatchObject(
      {
        kind: 'quest',
        category: 'side',
        title: 'The Cold Joint on the Dead Line',
        status: 'active',
        beatId: 'recover-clips',
        prose: expect.stringContaining('cold joint'),
        objectives: [
          expect.objectContaining({
            id: 'recover-clips',
            text: 'Recover the rail clips',
            done: false,
          }),
        ],
      },
    );
    expect(journal.entries.some((entry) => entry.id === MYSTERY)).toBe(false);

    // The rail clips lie along the Dead Line. Travel there with the same save
    // (location is save state) and recover them.
    const afterHollis = state.save!;
    controller.dispose();
    const deadLineMemory = seededMemory(relocate(afterHollis, DEAD_LINE));
    controller = createController(deadLineMemory);
    await startAt(controller, 'dead-line');
    for (const [objectId, flag] of CLIPS) {
      await interact(controller, objectId, 'dead-line-rail-clip-script');
      expect(controller.store.getState().dialogue?.scriptId).toBe(
        'dead-line-rail-clip-script',
      );
      await advanceDialogue(controller);
      await until(
        () => controller.store.getState().save?.flags.includes(flag) === true,
      );
    }
    await until(
      () => controller.store.getState().save?.quests[REQUEST]?.beatId === 'forge-joint',
    );
    state = controller.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'forge-joint',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining(['side.cold-joint.clips-recovered']),
    );
    expect(state.save?.flags).not.toContain(
      'world.cinderworks.dead-line-joint-seated',
    );

    // Return the clips to Gorse at the Industrial Town forge.
    const afterClips = state.save!;
    controller.dispose();
    const forgeMemory = seededMemory(relocate(afterClips, INDUSTRIAL_TOWN));
    controller = createController(forgeMemory);
    await startAt(controller, 'industrial-town');
    await interact(controller, 'gorse', 'gorse-fit-joint-script');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'gorse-fit-joint-script',
    );
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[REQUEST]?.status === 'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'complete',
      beatId: 'forge-joint',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.cinderworks.dead-line-joint-seated',
        'side.cold-joint.joint-forged',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore + 1500);
    expect(itemCount(state.save!, 'metal-coat')).toBe(1);
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);

    await until(
      () =>
        newestStored(forgeMemory).quests[REQUEST]?.status === 'complete',
    );
    const stored = newestStored(forgeMemory);
    expect(stored.flags).toEqual(
      expect.arrayContaining([
        'world.cinderworks.dead-line-joint-seated',
        'side.cold-joint.joint-forged',
      ]),
    );
    expect(itemCount(stored, 'metal-coat')).toBe(1);
    controller.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'industrial-town');
    expect(reloaded.store.getState().save?.quests[REQUEST]?.status).toBe(
      'complete',
    );
    expect(reloaded.store.getState().save?.player.money).toBe(
      moneyBefore + 1500,
    );
    expect(itemCount(reloaded.store.getState().save!, 'metal-coat')).toBe(1);
    reloaded.dispose();
  });
});

describe("The Steamheart's Second Gauge (Mystery)", () => {
  it('is discovered from the lab-car ledger without Hollis and trues the gauge once', async () => {
    const memory = seededMemory(storySnapshot(DEAD_LINE));
    let controller = createController(memory);
    await startAt(controller, 'dead-line');
    const moneyBefore = controller.store.getState().save!.player.money;

    await interact(
      controller,
      'dead-line-lab-car-ledger',
      'dead-line-lab-car-ledger-script',
    );
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'dead-line-lab-car-ledger-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.beatId ===
        'true-the-gauge',
    );
    let state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'active', beatId: 'true-the-gauge' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.cinderworks.lab-car-log-read',
        'side.steamheart-second-gauge.log-found',
      ]),
    );
    // The Mystery needs neither Hollis's hub line nor the Request.
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    const discoveredJournal = projectJournal(state.save!, {
      questDefinitions: quests.quests,
      discoveries: Object.values(quests.discoveries),
    });
    expect(
      discoveredJournal.entries.find((entry) => entry.id === MYSTERY),
    ).toMatchObject({
      kind: 'quest',
      category: 'side',
      status: 'active',
      beatId: 'true-the-gauge',
    });
    expect(
      discoveredJournal.entries.some((entry) => entry.id === REQUEST),
    ).toBe(false);

    // The old second gauge waits at the Steamheart's base.
    const afterLedger = state.save!;
    controller.dispose();
    const steamheartMemory = seededMemory(relocate(afterLedger, STEAMHEART));
    controller = createController(steamheartMemory);
    await startAt(controller, 'steamheart');
    await interact(
      controller,
      'steamheart-old-gauge',
      'steamheart-old-gauge-script',
    );
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'steamheart-old-gauge-script',
    );
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[MYSTERY]?.status === 'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'complete',
      beatId: 'true-the-gauge',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.cinderworks.steamheart-gauge-trued',
        'side.steamheart-second-gauge.gauge-trued',
        'discovery.cinderworks-second-gauge',
      ]),
    );
    expect(itemCount(state.save!, 'ultra-ball')).toBe(1);
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const finishedJournal = projectJournal(state.save!, {
      questDefinitions: quests.quests,
      discoveries: Object.values(quests.discoveries),
    });
    expect(
      finishedJournal.entries.find((entry) => entry.id === MYSTERY),
    ).toMatchObject({ kind: 'quest', status: 'complete' });
    expect(
      finishedJournal.entries.find(
        (entry) =>
          entry.kind === 'discovery' && entry.id === 'cinderworks-second-gauge',
      ),
    ).toMatchObject({
      category: 'discoveries',
      title: 'The Second Gauge at the Steamheart',
    });

    await until(
      () =>
        newestStored(steamheartMemory).quests[MYSTERY]?.status === 'complete',
    );
    const stored = newestStored(steamheartMemory);
    expect(stored.flags).toContain('discovery.cinderworks-second-gauge');
    expect(itemCount(stored, 'ultra-ball')).toBe(1);
    controller.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'steamheart');
    expect(reloaded.store.getState().save?.quests[MYSTERY]?.status).toBe(
      'complete',
    );
    expect(itemCount(reloaded.store.getState().save!, 'ultra-ball')).toBe(1);
    reloaded.dispose();
  });
});

describe('Cinderworks story world changes', () => {
  it('shows the repaired joint and the trued gauge only after their stories', async () => {
    const deadLine = await world.loadMap('dead-line');
    const clip = deadLine.objects.find(
      (object) => object.id === 'dead-line-rail-clip-1',
    );
    const repaired = deadLine.objects.find(
      (object) => object.id === 'dead-line-repaired-joint',
    );
    expect(clip).toBeDefined();
    expect(repaired).toBeDefined();
    expect(objectVisibleWithFlags(clip!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        clip!,
        new Set(['world.cinderworks.rail-clip.1']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(repaired!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        repaired!,
        new Set(['side.cold-joint.joint-forged']),
      ),
    ).toBe(true);
    const ledger = deadLine.objects.find(
      (object) => object.id === 'dead-line-lab-car-ledger',
    );
    expect(ledger).toBeDefined();
    expect(objectVisibleWithFlags(ledger!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        ledger!,
        new Set(['world.cinderworks.lab-car-log-read']),
      ),
    ).toBe(false);

    const steamheart = await world.loadMap('steamheart');
    const oldGauge = steamheart.objects.find(
      (object) => object.id === 'steamheart-old-gauge',
    );
    const truedGauge = steamheart.objects.find(
      (object) => object.id === 'steamheart-gauge-trued',
    );
    expect(oldGauge).toBeDefined();
    expect(truedGauge).toBeDefined();
    expect(objectVisibleWithFlags(oldGauge!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        oldGauge!,
        new Set(['world.cinderworks.steamheart-gauge-trued']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(truedGauge!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        truedGauge!,
        new Set(['side.steamheart-second-gauge.gauge-trued']),
      ),
    ).toBe(true);
  });
});

describe('Kett gym content', () => {
  it('authors the Cinderworks Electric gym with the accepted team, items, abilities, natures, and level-22 legal moves', async () => {
    const gym = await content.session.getGym(GYM);
    expect(gym).toMatchObject({
      id: GYM,
      name: "Kett's Gym",
      zoneId: 'cinderworks',
      subAreaId: 'kett-gym',
      objectId: 'kett',
      leader: { trainerName: 'Kett', castId: 'kett' },
      badgeId: BADGE,
      ai: {
        tier: 'boss',
        plan: {
          lookahead: true,
          openingMoveId: 'spark',
          preferredMoveIds: [
            'spark',
            'bite',
            'thunder-wave',
            'gyro-ball',
            'electro-ball',
            'thunder-shock',
            'fell-stinger',
            'thunderbolt',
            'discharge',
          ],
        },
      },
    });
    expect(gym.roster).toEqual([
      {
        speciesId: 'luxio',
        formKey: 'luxio',
        level: 22,
        abilityId: 'intimidate',
        natureId: 'adamant',
        heldItemId: 'magnet',
        moves: ['spark', 'bite', 'charge', 'leer'],
      },
      {
        speciesId: 'magnemite',
        formKey: 'magnemite',
        level: 22,
        abilityId: 'sturdy',
        natureId: 'modest',
        heldItemId: 'eviolite',
        moves: ['spark', 'gyro-ball', 'electro-ball', 'thunder-wave'],
      },
      {
        speciesId: 'togedemaru',
        formKey: 'togedemaru',
        level: 22,
        abilityId: 'iron-barbs',
        natureId: 'adamant',
        heldItemId: 'rocky-helmet',
        moves: ['thunder-shock', 'fell-stinger', 'charge', 'defense-curl'],
      },
      {
        speciesId: 'raichu',
        formKey: 'raichu',
        level: 22,
        abilityId: 'static',
        natureId: 'timid',
        heldItemId: 'life-orb',
        moves: ['thunderbolt', 'agility', 'charm', 'discharge'],
      },
    ]);
    const highestLevel = Math.max(...gym.roster.map((member) => member.level));
    expect(highestLevel).toBe(22);
    // 50 x highest level (22) x 2 for a gym.
    expect(50 * highestLevel * 2).toBe(2200);

    const kett = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'kett',
      castEntrySchema,
    );
    expect(kett).toMatchObject({
      kind: 'battle',
      scriptId: 'kett-talk-script',
    });
    expect(await interaction('kett-talk')).toMatchObject({
      target: { kind: 'npc', castId: 'kett' },
      event: 'interact',
      handlerId: 'world.gym',
      scriptId: 'kett-talk-script',
    });

    const industrial = await world.loadMap('industrial-town');
    expect(industrial.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'industrial-town-gym-building',
      }),
    );
    expect(industrial.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'industrial-town-gym',
        siteKind: 'gym',
      }),
    );
    expect(industrial.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'industrial-town-gym-door',
        trigger: 'enter',
        target: {
          zoneId: 'cinderworks',
          subAreaId: 'kett-gym',
          anchorId: 'gym-entry',
        },
      }),
    );
    expect(industrial.spawns.map((spawn) => spawn.anchorId)).toContain(
      'industrial-town-gym-door',
    );

    const gymMap = await world.loadMap('kett-gym');
    expect(gymMap.environment).toBe('interior');
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'kett',
        interactionId: 'kett-talk',
      }),
    );
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'kett-gym-arena',
        siteKind: 'gym',
      }),
    );
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'gym-exit',
        target: {
          zoneId: 'cinderworks',
          subAreaId: 'industrial-town',
          anchorId: 'industrial-town-gym-door',
        },
      }),
    );
  });

  it('keys the gym pre/post lines to its own badge, not a badge count', async () => {
    const script = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'kett-talk-script',
      dialogueScriptSchema,
    );
    expect(script.variants[0]?.id).toBe('after-badge');
    expect(script.variants.at(-1)?.id).toBeUndefined();
    expect(script.variants.at(-1)?.condition).toBeUndefined();
    const afterBadge = script.variants.find(
      (variant) => variant.id === 'after-badge',
    );
    expect(afterBadge?.condition).toEqual({ badge: BADGE });
    const text = JSON.stringify(script);
    expect(text).not.toContain('badgeAtLeast');
    expect(text).toContain("Right on schedule. Cinderworks badge, earned.");
    expect(text).toContain(
      "All aboard? Then let's see if your team can keep the line running.",
    );
    // The gym stays optional: no quest or side story requires the badge.
    for (const quest of [quests.quests[REQUEST]!, quests.quests[MYSTERY]!]) {
      expect(JSON.stringify(quest)).not.toContain('badge');
    }
  });
});
