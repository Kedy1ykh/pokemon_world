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
  questSchema,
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
  faceAndInteractDismissingTriggers,
  pathToAdjacent,
  startAtMap,
  tileBounds,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-04T03:04:05.000Z';
const MARKET_PORT: LocationState = {
  zoneId: 'harborline',
  subAreaId: 'market-port',
  anchorId: 'market-port-entry',
};
const ACADEMY_LIBRARY: LocationState = {
  zoneId: 'harborline',
  subAreaId: 'academy-library',
  anchorId: 'academy-library-start',
};
const HARBORLIGHT: LocationState = {
  zoneId: 'harborline',
  subAreaId: 'harborlight',
  anchorId: 'harborlight-start',
};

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
  waitUntil(predicate, 'The expected Harborline state was not reached.');

/**
 * Face and interact with an object without walking over enter-event sites
 * (Harborline's waypoint sits directly beside the market player start).
 */
async function faceAndInteract(
  controller: AppController,
  objectId: string,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined) throw new Error(`Unknown map object ${objectId}.`);
  if (target.kind === 'light') {
    throw new Error(`Map object ${objectId} has no interactable footprint.`);
  }
  const bounds = tileBounds(map, target);
  const blocked = new Set(
    state.world.spawns.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`),
  );
  for (const spawn of state.world.spawns.uniqueSpawns ?? []) {
    blocked.add(`${spawn.tileX},${spawn.tileY}`);
  }
  for (const object of map.objects) {
    if (object.kind === 'light' || object.kind === 'transition') continue;
    if (object.interactionId === undefined) continue;
    const objectBounds = tileBounds(map, object);
    for (let x = objectBounds.minX; x <= objectBounds.maxX; x += 1) {
      for (let y = objectBounds.minY; y <= objectBounds.maxY; y += 1) {
        blocked.add(`${x},${y}`);
      }
    }
  }
  const path = pathToAdjacent(map, state.world.player, bounds, blocked);
  for (const direction of path) {
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
  }
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
}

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

/** Travel between maps through a saved snapshot, keeping all progress. */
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

describe('The Vow-Post\'s Ribbons (Harborline Request)', () => {
  it('is discovered from Tilda, gathers three ribbons, rehangs them, and pays once', async () => {
    const memory = seededMemory(storySnapshot(MARKET_PORT));
    const controller = createController(memory);
    await startAt(controller, 'market-port');

    await faceAndInteract(controller, 'tilda');
    let state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('tilda-talk-script');
    expect(state.dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests['side.harborline-vow-post']
          ?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      'side.harborline-vow-post': {
        status: 'active',
        beatId: 'gather-ribbons',
      },
      'mythical.meloetta': {
        status: 'active',
        beatId: 'forgotten-verse',
      },
      'legendary.okidogi': { status: 'active', beatId: 'hero-statue' },
    });
    expect(
      state.save?.quests['side.harborline-low-water-ledger'],
    ).toBeUndefined();

    await faceAndInteract(controller, 'market-vow-ribbon-1');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'market-vow-ribbon-script',
    );
    await advanceDialogue(controller);
    state = controller.store.getState();
    expect(state.save?.flags).toContain('world.harborline.vow-ribbon.1');
    expect(
      state.save?.quests['side.harborline-vow-post']?.beatId,
    ).toBe('gather-ribbons');
    const afterMarket = state.save!;
    controller.dispose();

    relocate(memory, afterMarket, ACADEMY_LIBRARY);
    const academy = createController(memory);
    await startAt(academy, 'academy-library');
    await faceAndInteract(academy, 'academy-vow-ribbon-2');
    expect(academy.store.getState().dialogue?.scriptId).toBe(
      'market-vow-ribbon-script',
    );
    await advanceDialogue(academy);
    expect(academy.store.getState().save?.flags).toContain(
      'world.harborline.vow-ribbon.2',
    );
    expect(
      academy.store.getState().save?.quests['side.harborline-vow-post']
        ?.beatId,
    ).toBe('gather-ribbons');
    const afterAcademy = academy.store.getState().save!;
    academy.dispose();

    relocate(memory, afterAcademy, HARBORLIGHT);
    const harborlight = createController(memory);
    await startAt(harborlight, 'harborlight');
    await faceAndInteract(harborlight, 'harborlight-vow-ribbon-3');
    await advanceDialogue(harborlight);
    await until(
      () =>
        harborlight.store.getState().save?.quests['side.harborline-vow-post']
          ?.beatId === 'return-ribbons',
    );
    state = harborlight.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.harborline.vow-ribbon.1',
        'world.harborline.vow-ribbon.2',
        'world.harborline.vow-ribbon.3',
        'side.harborline-vow-post.ribbons-found',
      ]),
    );
    const afterHarborlight = state.save!;
    harborlight.dispose();

    relocate(memory, afterHarborlight, MARKET_PORT);
    const market = createController(memory);
    await startAt(market, 'market-port');
    await faceAndInteract(market, 'tilda');
    state = market.store.getState();
    expect(state.dialogue?.scriptId).toBe('tilda-return-script');
    expect(state.dialogue?.variantId).toBe('return');
    market.dispatch({ type: 'dialogue.advance' });
    market.dispatch({ type: 'dialogue.choose', optionIndex: 0 });
    await until(
      () =>
        market.store.getState().save?.quests['side.harborline-vow-post']
          ?.beatId === 'rehang-ribbons',
    );
    state = market.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.harborline.vow-ribbons-returned',
        'side.harborline-vow-post.ribbons-returned',
      ]),
    );
    await advanceDialogue(market);
    const moneyBefore = state.save!.player.money;

    await faceAndInteract(market, 'market-vow-post');
    expect(market.store.getState().dialogue?.scriptId).toBe(
      'market-vow-post-script',
    );
    await advanceDialogue(market);
    await until(
      () =>
        market.store.getState().save?.quests['side.harborline-vow-post']
          ?.status === 'complete',
    );
    state = market.store.getState();
    expect(state.save?.quests).toEqual({
      'side.harborline-vow-post': {
        status: 'complete',
        beatId: 'rehang-ribbons',
      },
      'mythical.meloetta': {
        status: 'active',
        beatId: 'forgotten-verse',
      },
      'legendary.okidogi': { status: 'active', beatId: 'hero-statue' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.harborline.vow-post-restored',
        'side.harborline-vow-post.vow-post-restored',
      ]),
    );
    expect(state.save!.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(state.save!, 'silk-scarf')).toBe(1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    expect(state.save?.progress.badges).toEqual([]);

    await until(
      () =>
        newestStored(memory).quests['side.harborline-vow-post']?.status ===
        'complete',
    );
    expect(newestStored(memory).player.money).toBe(moneyBefore + 1000);
    expect(itemCount(newestStored(memory), 'silk-scarf')).toBe(1);
    market.dispose();

    const reloaded = createController(memory);
    await startAt(reloaded, 'market-port');
    state = reloaded.store.getState();
    expect(state.save?.quests['side.harborline-vow-post']).toEqual({
      status: 'complete',
      beatId: 'rehang-ribbons',
    });
    expect(itemCount(state.save!, 'silk-scarf')).toBe(1);
    reloaded.dispose();

    const marketMap = await world.loadMap('market-port');
    const barePost = marketMap.objects.find(
      (object) => object.id === 'market-vow-post',
    );
    const dressedPost = marketMap.objects.find(
      (object) => object.id === 'market-vow-post-dressed',
    );
    expect(barePost).toBeDefined();
    expect(dressedPost).toBeDefined();
    expect(objectVisibleWithFlags(barePost!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        barePost!,
        new Set(['world.harborline.vow-post-restored']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(dressedPost!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        dressedPost!,
        new Set(['world.harborline.vow-post-restored']),
      ),
    ).toBe(true);
  });
});

describe('The Low-Water Ledger (Harborline Mystery)', () => {
  it('is found at the library ledger, recovers the page at the tidepools, and restores the tide table without another quest', async () => {
    const memory = seededMemory(storySnapshot(ACADEMY_LIBRARY));
    const controller = createController(memory);
    await startAt(controller, 'academy-library');

    await faceAndInteract(controller, 'academy-tide-ledger');
    let state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('academy-tide-ledger-script');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[
          'side.harborline-low-water-ledger'
        ]?.beatId === 'find-page',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      'side.harborline-low-water-ledger': {
        status: 'active',
        beatId: 'find-page',
      },
    });
    expect(state.save?.quests['side.harborline-vow-post']).toBeUndefined();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.harborline.tide-ledger-read',
        'side.harborline-low-water-ledger.page-missing',
      ]),
    );
    const afterLedger = state.save!;
    controller.dispose();

    relocate(memory, afterLedger, HARBORLIGHT);
    const harborlight = createController(memory);
    await startAt(harborlight, 'harborlight');
    // The accepted M3-68 echo-hole prop shares the only approach tile, so the
    // shared walker (which may step over non-blocking interactables and
    // dismisses enter-event dialogue) models the real approach.
    await faceAndInteractDismissingTriggers(
      harborlight,
      'harborlight-tidepage',
    );
    expect(harborlight.store.getState().dialogue?.scriptId).toBe(
      'harborlight-tidepage-script',
    );
    await advanceDialogue(harborlight);
    await until(
      () =>
        harborlight.store.getState().save?.quests[
          'side.harborline-low-water-ledger'
        ]?.beatId === 'return-page',
    );
    state = harborlight.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.harborline.low-water-page-found',
        'side.harborline-low-water-ledger.page-found',
      ]),
    );
    expect(state.save?.quests['side.harborline-vow-post']).toBeUndefined();
    const afterPage = state.save!;
    harborlight.dispose();

    relocate(memory, afterPage, ACADEMY_LIBRARY);
    const academy = createController(memory);
    await startAt(academy, 'academy-library');
    await faceAndInteract(academy, 'cora');
    state = academy.store.getState();
    expect(state.dialogue?.scriptId).toBe('cora-return-script');
    expect(state.dialogue?.variantId).toBe('return');
    const moneyBefore = state.save!.player.money;
    academy.dispatch({ type: 'dialogue.advance' });
    academy.dispatch({ type: 'dialogue.choose', optionIndex: 0 });
    await until(
      () =>
        academy.store.getState().save?.quests[
          'side.harborline-low-water-ledger'
        ]?.status === 'complete',
    );
    state = academy.store.getState();
    expect(state.save?.quests).toEqual({
      'side.harborline-low-water-ledger': {
        status: 'complete',
        beatId: 'return-page',
      },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.harborline.tide-table-restored',
        'side.harborline-low-water-ledger.tide-table-restored',
        'discovery.harborline-low-water-table',
      ]),
    );
    expect(state.save!.player.money).toBe(moneyBefore);
    expect(itemCount(state.save!, 'mystic-water')).toBe(1);
    expect(state.save?.progress.badges).toEqual([]);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    await advanceDialogue(academy);
    await until(
      () =>
        newestStored(memory).quests['side.harborline-low-water-ledger']
          ?.status === 'complete',
    );
    expect(itemCount(newestStored(memory), 'mystic-water')).toBe(1);

    await faceAndInteract(academy, 'cora');
    state = academy.store.getState();
    expect(state.dialogue?.scriptId).toBe('cora-talk-script');
    expect(state.dialogue?.variantId).toBe('changed');
    await advanceDialogue(academy);
    academy.dispose();

    const reloaded = createController(memory);
    await startAt(reloaded, 'academy-library');
    state = reloaded.store.getState();
    expect(state.save?.quests['side.harborline-low-water-ledger']).toEqual({
      status: 'complete',
      beatId: 'return-page',
    });
    expect(itemCount(state.save!, 'mystic-water')).toBe(1);
    expect(state.save?.flags).toContain(
      'discovery.harborline-low-water-table',
    );
    reloaded.dispose();

    const harborlightMap = await world.loadMap('harborlight');
    const page = harborlightMap.objects.find(
      (object) => object.id === 'harborlight-tidepage',
    );
    const mark = harborlightMap.objects.find(
      (object) => object.id === 'harborlight-low-water-mark',
    );
    expect(page).toBeDefined();
    expect(mark).toBeDefined();
    expect(objectVisibleWithFlags(page!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        page!,
        new Set(['world.harborline.low-water-page-found']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(mark!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        mark!,
        new Set(['world.harborline.tide-table-restored']),
      ),
    ).toBe(true);
  });
});

describe('Harborline story content', () => {
  it('authors the Request and Mystery under the side-quest contract', async () => {
    const session = content.session;
    const request = await session.getRecord(
      QUEST_FAMILY_IDS.quests,
      'side.harborline-vow-post',
      questSchema,
    );
    const mystery = await session.getRecord(
      QUEST_FAMILY_IDS.quests,
      'side.harborline-low-water-ledger',
      questSchema,
    );
    expect(request).toMatchObject({
      id: 'side.harborline-vow-post',
      kind: 'side',
      shape: 'request',
      zoneId: 'harborline',
      title: "The Vow-Post's Ribbons",
      leads: [
        {
          id: 'tilda-vow-post',
          kind: 'social',
          source: { interactionId: 'tilda-talk' },
        },
      ],
      rewards: [
        { grantMoney: 1000 },
        { grantItem: { itemId: 'silk-scarf', quantity: 1 } },
      ],
    });
    expect(mystery).toMatchObject({
      id: 'side.harborline-low-water-ledger',
      kind: 'side',
      shape: 'mystery',
      zoneId: 'harborline',
      title: 'The Low-Water Ledger',
      leads: [
        {
          id: 'academy-tide-ledger',
          kind: 'environmental',
          source: { interactionId: 'academy-tide-ledger' },
        },
      ],
      rewards: [
        { recordDiscovery: 'harborline-low-water-table' },
        { grantItem: { itemId: 'mystic-water', quantity: 1 } },
      ],
    });
    for (const quest of [request, mystery]) {
      if (quest === undefined) throw new Error('Missing Harborline quest.');
      expect(quest.journal.lead.length).toBeGreaterThan(20);
      if (quest.kind !== 'side') throw new Error('Expected a side quest.');
      expect(quest.beats).toHaveLength(3);
      for (const beat of quest.beats) {
        expect(beat.objectives).toHaveLength(1);
      }
    }

    const tildaTalk = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'tilda-talk',
      interactionSchema,
    );
    expect(tildaTalk.condition).toBeUndefined();
    expect(tildaTalk.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: 'side.harborline-vow-post' },
      ]),
    );
    const ledger = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'academy-tide-ledger',
      interactionSchema,
    );
    expect(ledger.condition).toBeUndefined();
    expect(ledger.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: 'side.harborline-low-water-ledger' },
        { setFlag: 'world.harborline.tide-ledger-read' },
      ]),
    );
    const discovery = await session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      'harborline-low-water-table',
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: 'harborline-low-water-table',
      title: 'The Low-Water Table',
      site: { zoneId: 'harborline', subAreaId: 'academy-library' },
    });
    const maren = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'maren',
      castEntrySchema,
    );
    expect(maren).toMatchObject({
      id: 'maren',
      name: 'Maren',
      kind: 'battle',
      scriptId: 'maren-talk-script',
    });
    const tilda = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'tilda',
      castEntrySchema,
    );
    expect(tilda).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'tilda-talk-script',
    });
    const tildaScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'tilda-talk-script',
      dialogueScriptSchema,
    );
    expect(tildaScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(tildaScript.variants.at(-1)?.id).toBe('base');
    expect(tildaScript.variants.at(-1)?.condition).toBeUndefined();
    const tildaConditions = Object.fromEntries(
      tildaScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(tildaConditions).toEqual({
      request: {
        questStatus: 'side.harborline-vow-post',
        status: 'active',
      },
      mystery: {
        questStatus: 'side.harborline-low-water-ledger',
        status: 'active',
      },
      world: {
        any: [
          { questStatus: 'side.harborline-vow-post', status: 'complete' },
          { questStatus: 'side.harborline-low-water-ledger', status: 'complete' },
        ],
      },
    });
  });
});

describe('Maren gym content', () => {
  it('authors the Water gym with the accepted four Pokémon, level 18 moves, badge, venue and pre/post lines', async () => {
    const session = content.session;
    const gym = await session.getGym('gym-harborline');
    expect(gym).toMatchObject({
      id: 'gym-harborline',
      name: "Maren's Gym",
      zoneId: 'harborline',
      subAreaId: 'maren-gym',
      objectId: 'maren',
      leader: { trainerName: 'Maren', castId: 'maren' },
      badgeId: 'harborline-badge',
      ai: {
        tier: 'boss',
        plan: {
          lookahead: true,
          openingMoveId: 'water-pulse',
          preferredMoveIds: [
            'water-pulse',
            'aqua-ring',
            'wide-guard',
            'minimize',
            'fell-stinger',
            'aqua-jet',
            'bind',
            'bite',
            'rapid-spin',
            'tackle',
            'water-gun',
            'harden',
            'growl',
            'pound',
            'play-nice',
          ],
        },
      },
    });
    expect(gym.roster).toEqual([
      {
        speciesId: 'drizzile',
        formKey: 'drizzile',
        level: 18,
        abilityId: 'torrent',
        natureId: 'modest',
        heldItemId: 'mystic-water',
        moves: ['water-pulse', 'bind', 'growl', 'pound'],
      },
      {
        speciesId: 'qwilfish',
        formKey: 'qwilfish',
        level: 18,
        abilityId: 'intimidate',
        natureId: 'adamant',
        heldItemId: 'black-sludge',
        moves: ['water-gun', 'minimize', 'fell-stinger', 'harden'],
      },
      {
        speciesId: 'alomomola',
        formKey: 'alomomola',
        level: 18,
        abilityId: 'regenerator',
        natureId: 'bold',
        heldItemId: 'leftovers',
        moves: ['wide-guard', 'aqua-jet', 'aqua-ring', 'play-nice'],
      },
      {
        speciesId: 'wartortle',
        formKey: 'wartortle',
        level: 18,
        abilityId: 'torrent',
        natureId: 'modest',
        heldItemId: 'mystic-water',
        moves: ['water-pulse', 'bite', 'rapid-spin', 'tackle'],
      },
    ]);
    expect(gym.roster).toHaveLength(4);
    const highestLevel = Math.max(...gym.roster.map((member) => member.level));
    expect(highestLevel).toBe(18);
    // 50 x highest level (18) x 2 for a gym.
    expect(50 * highestLevel * 2).toBe(1800);

    const market = await session.getMap('market-port');
    expect(market.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'market-gym-building',
      }),
    );
    expect(market.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'market-gym',
        siteKind: 'gym',
      }),
    );
    expect(market.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'market-port-to-gym',
        trigger: 'enter',
        target: {
          zoneId: 'harborline',
          subAreaId: 'maren-gym',
          anchorId: 'gym-entry',
        },
      }),
    );
    expect(market.spawns.map((spawn) => spawn.anchorId)).toContain(
      'market-port-gym-door',
    );
    const gymMap = await session.getMap('maren-gym');
    expect(gymMap.environment).toBe('interior');
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'maren',
        interactionId: 'maren-talk',
      }),
    );
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'maren-gym-arena',
        siteKind: 'gym',
      }),
    );
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'gym-exit',
        trigger: 'enter',
        target: {
          zoneId: 'harborline',
          subAreaId: 'market-port',
          anchorId: 'market-port-gym-door',
        },
      }),
    );
    expect(gymMap.spawns.map((spawn) => spawn.anchorId)).toEqual(
      expect.arrayContaining(['gym-start', 'gym-entry']),
    );

    const marenBinding = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'maren-talk',
      interactionSchema,
    );
    expect(marenBinding).toMatchObject({
      target: { kind: 'npc', castId: 'maren' },
      event: 'interact',
      handlerId: 'world.gym',
      scriptId: 'maren-talk-script',
    });
    expect(marenBinding.condition).toBeUndefined();
    const marenScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'maren-talk-script',
      dialogueScriptSchema,
    );
    expect(marenScript.variants[0]).toMatchObject({
      id: 'after-badge',
      condition: { badge: 'harborline-badge' },
    });
    const lines = marenScript.variants.map((variant) =>
      variant.statements.flatMap((statement) =>
        statement.kind === 'line' ? [statement.text] : [],
      ),
    );
    expect(lines[0]).toContain("Steady as a buoy. Harborline's badge is yours.");
    expect(lines[1]).toContain(
      "Tide's turning. Show me you can hold your course.",
    );
    expect(marenScript.variants.at(-1)?.condition).toBeUndefined();
  });
});
