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
  faceAndInteractDismissingTriggers as faceAndInteractAt,
  startAtMap,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const REQUEST = 'side.naming-the-winter';
const MYSTERY = 'side.the-first-lantern';
const ICE_FISHING_TOWN: LocationState = {
  zoneId: 'frostveil',
  subAreaId: 'ice-fishing-town',
  anchorId: 'ice-fishing-town-entry',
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
  waitUntil(predicate, 'The expected Frostveil state was not reached.');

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

describe('Naming the Winter (Request)', () => {
  it('is led by Hedda, read from the cold signs, named at the memory-rack, journals, pays once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(ICE_FISHING_TOWN));
    const controller = createController(memory);
    await startAt(controller, 'ice-fishing-town');
    let state = controller.store.getState();
    expect(selectJournalView(state, quests).entries).toEqual([]);
    const moneyBefore = state.save!.player.money;
    const icyRockBefore = itemCount(state.save!, 'icy-rock');

    await faceAndInteract(controller, 'hedda');
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('hedda-talk-script');
    expect(state.dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'active', beatId: 'read-cold-signs' },
      'legendary.uxie': { status: 'active', beatId: 'borrowed-memories' },
    });
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(state.save?.flags).not.toContain('world.frostveil.winter-named');
    expect(selectJournalView(state, quests).entries).toEqual([
      expect.objectContaining({
        kind: 'quest',
        id: REQUEST,
        category: 'side',
        title: 'Naming the Winter',
        status: 'active',
        beatId: 'read-cold-signs',
        objectives: [
          expect.objectContaining({
            id: 'read-cold-signs',
            done: false,
            current: 0,
            target: 3,
          }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.uxie',
        category: 'legendary-mythical',
        title: 'The Forbidden Index',
        status: 'active',
        beatId: 'borrowed-memories',
        objectives: [
          expect.objectContaining({ id: 'hear-memory-keeper', done: true }),
          expect.objectContaining({
            id: 'examine-the-rack',
            done: false,
            current: 0,
            target: 5,
          }),
        ],
      }),
    ]);

    const signs = [
      [
        'ice-fishing-town-cold-sign-lake',
        'world.frostveil.cold-sign.frozen-lake',
      ],
      [
        'ice-fishing-town-cold-sign-spring',
        'world.frostveil.cold-sign.hot-springs',
      ],
      ['ice-fishing-town-cold-sign-docks', 'world.frostveil.cold-sign.docks'],
    ] as const;
    for (const [objectId, flag] of signs) {
      await faceAndInteract(controller, objectId);
      expect(controller.store.getState().dialogue?.scriptId).toBe(
        'ice-fishing-town-cold-sign-script',
      );
      await advanceDialogue(controller);
      await until(
        () => controller.store.getState().save?.flags.includes(flag) === true,
      );
    }
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.beatId ===
        'name-the-winter',
    );
    state = controller.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'name-the-winter',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.frostveil.cold-sign.frozen-lake',
        'world.frostveil.cold-sign.hot-springs',
        'world.frostveil.cold-sign.docks',
        'side.naming-the-winter.signs-read',
      ]),
    );
    expect(state.save?.flags).not.toContain('world.frostveil.winter-named');
    expect(state.save?.flags).not.toContain(
      'side.naming-the-winter.winter-named',
    );
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(itemCount(state.save!, 'icy-rock')).toBe(icyRockBefore);
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: REQUEST,
      status: 'active',
      beatId: 'name-the-winter',
      objectives: [
        expect.objectContaining({ id: 'name-the-winter', done: false }),
      ],
    });
    await until(
      () =>
        newestStored(memory).quests[REQUEST]?.beatId === 'name-the-winter',
    );
    const storedMidway = newestStored(memory);
    expect(storedMidway.flags).toEqual(
      expect.arrayContaining([
        'world.frostveil.cold-sign.frozen-lake',
        'world.frostveil.cold-sign.hot-springs',
        'world.frostveil.cold-sign.docks',
        'side.naming-the-winter.signs-read',
      ]),
    );
    controller.dispose();

    const reloadedMemory = seededMemory(storedMidway);
    const reloaded = createController(reloadedMemory);
    await startAt(reloaded, 'ice-fishing-town');
    state = reloaded.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'name-the-winter',
    });
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: REQUEST,
      status: 'active',
      beatId: 'name-the-winter',
    });

    await faceAndInteract(reloaded, 'ice-fishing-town-memory-rack');
    expect(reloaded.store.getState().dialogue?.scriptId).toBe(
      'ice-fishing-town-memory-rack-script',
    );
    await advanceDialogue(reloaded);
    await until(
      () =>
        reloaded.store.getState().save?.quests[REQUEST]?.status === 'complete',
    );
    state = reloaded.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'complete',
      beatId: 'name-the-winter',
    });
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.frostveil.winter-named',
        'side.naming-the-winter.winter-named',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(state.save!, 'icy-rock')).toBe(icyRockBefore + 1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: REQUEST,
      status: 'complete',
      beatId: 'name-the-winter',
      objectives: [
        expect.objectContaining({ id: 'name-the-winter', done: true }),
      ],
    });
    await until(
      () => newestStored(reloadedMemory).quests[REQUEST]?.status === 'complete',
    );
    expect(newestStored(reloadedMemory).player.money).toBe(moneyBefore + 1000);
    expect(itemCount(newestStored(reloadedMemory), 'icy-rock')).toBe(
      icyRockBefore + 1,
    );
    reloaded.dispose();

    const town = await world.loadMap('ice-fishing-town');
    const rack = town.objects.find(
      (object) => object.id === 'ice-fishing-town-memory-rack',
    );
    const named = town.objects.find(
      (object) => object.id === 'ice-fishing-town-memory-rack-named',
    );
    expect(rack).toBeDefined();
    expect(named).toBeDefined();
    expect(objectVisibleWithFlags(rack!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        rack!,
        new Set(['world.frostveil.winter-named']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(named!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        named!,
        new Set(['world.frostveil.winter-named']),
      ),
    ).toBe(true);
  });
});

describe('Frostveil Request content', () => {
  it('authors the Request lead and beats on its own world facts', async () => {
    const quest = await content.session.getRecord(
      QUEST_FAMILY_IDS.quests,
      REQUEST,
      questSchema,
    );
    expect(quest).toMatchObject({
      id: REQUEST,
      kind: 'side',
      shape: 'request',
      zoneId: 'frostveil',
      title: 'Naming the Winter',
      leads: [
        {
          id: 'hedda-memory-rack',
          kind: 'social',
          source: { interactionId: 'hedda-talk' },
        },
      ],
      rewards: [
        { grantMoney: 1000 },
        { grantItem: { itemId: 'icy-rock', quantity: 1 } },
      ],
    });
    if (quest.kind !== 'side') throw new Error('Expected a side quest.');
    expect(quest.beats.map((beat) => beat.id)).toEqual([
      'read-cold-signs',
      'name-the-winter',
    ]);
    expect(quest.journal.lead.length).toBeGreaterThan(20);
    expect(quest.beats[0]!.objectives[0]!.progress).toEqual({
      flags: [
        'world.frostveil.cold-sign.frozen-lake',
        'world.frostveil.cold-sign.hot-springs',
        'world.frostveil.cold-sign.docks',
      ],
      target: 3,
    });
    expect(JSON.stringify(quest.beats)).not.toContain('questStatus');
    expect(JSON.stringify(quest.beats)).not.toContain('badgeAtLeast');
    expect(JSON.stringify(quest.beats)).not.toContain('completionMark');
    expect(JSON.stringify(quest.beats)).not.toContain('uniqueSlot');

    const heddaTalk = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'hedda-talk',
      interactionSchema,
    );
    expect(heddaTalk.condition).toBeUndefined();
    expect(heddaTalk.effects).toEqual(
      expect.arrayContaining([{ discoverQuest: REQUEST }]),
    );
  });
});

describe('Niv gym content', () => {
  it('authors the Frostveil gym with the accepted Ice team, badge, prize, and Boss plan', async () => {
    const gym = await content.session.getGym('gym-frostveil');
    expect(gym).toMatchObject({
      id: 'gym-frostveil',
      name: "Niv's Gym",
      zoneId: 'frostveil',
      subAreaId: 'niv-gym',
      objectId: 'niv',
      leader: { trainerName: 'Niv', castId: 'niv' },
      badgeId: 'frostveil-badge',
      ai: {
        tier: 'boss',
        plan: {
          lookahead: true,
          openingMoveId: 'aurora-veil',
          preferredMoveIds: [
            'aurora-veil',
            'blizzard',
            'icicle-crash',
            'ice-punch',
            'confuse-ray',
            'ice-shard',
            'ancient-power',
          ],
        },
      },
    });
    // Source conflict: research/17-gym-teams.csv lists Lapras's Ice Beam
    // (level 45) and Surf (not a level-up move) and Mamoswine's Earthquake
    // (level 51) at top level 36. The production gym validator requires every
    // gym move to be a level-up move at or below the member's level, so those
    // three entries are omitted rather than changing the level or relaxing
    // the rule; all five accepted species, abilities, natures, held items,
    // and top level 36 are kept. See docs/m3-niv-team-deviation.md.
    expect(gym.roster).toEqual([
      {
        speciesId: 'ninetales',
        formKey: 'ninetales-alola',
        level: 36,
        abilityId: 'snow-warning',
        natureId: 'timid',
        heldItemId: 'light-clay',
        moves: ['blizzard', 'aurora-beam', 'aurora-veil', 'confuse-ray'],
      },
      {
        speciesId: 'sandslash',
        formKey: 'sandslash-alola',
        level: 36,
        abilityId: 'slush-rush',
        natureId: 'adamant',
        heldItemId: 'never-melt-ice',
        moves: ['blizzard', 'icicle-crash', 'iron-head', 'slash'],
      },
      {
        speciesId: 'darmanitan',
        formKey: 'darmanitan-galar',
        level: 36,
        abilityId: 'gorilla-tactics',
        natureId: 'jolly',
        heldItemId: 'choice-scarf',
        moves: ['ice-punch', 'ice-fang', 'headbutt', 'uproar'],
      },
      {
        speciesId: 'lapras',
        formKey: 'lapras',
        level: 36,
        abilityId: 'water-absorb',
        natureId: 'modest',
        heldItemId: 'leftovers',
        moves: ['confuse-ray', 'ice-shard'],
      },
      {
        speciesId: 'mamoswine',
        formKey: 'mamoswine',
        level: 36,
        abilityId: 'thick-fat',
        natureId: 'adamant',
        heldItemId: 'life-orb',
        moves: ['ice-shard', 'ancient-power', 'mist'],
      },
    ]);
    const highestLevel = Math.max(...gym.roster.map((member) => member.level));
    expect(highestLevel).toBe(36);
    // 50 x highest level (36) x 2 for a gym.
    expect(50 * highestLevel * 2).toBe(3600);

    const town = await content.session.getMap('ice-fishing-town');
    expect(town.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'niv-gym-building',
      }),
    );
    expect(town.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'ice-fishing-town-gym',
        siteKind: 'gym',
      }),
    );
    expect(town.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'ice-fishing-town-gym-door',
        trigger: 'enter',
        target: {
          zoneId: 'frostveil',
          subAreaId: 'niv-gym',
          anchorId: 'gym-entry',
        },
      }),
    );
    expect(town.spawns.map((spawn) => spawn.anchorId)).toContain(
      'ice-fishing-town-gym-door',
    );
    const gymMap = await content.session.getMap('niv-gym');
    expect(gymMap.environment).toBe('interior');
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'niv',
        interactionId: 'niv-talk',
      }),
    );
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'gym-exit',
        target: {
          zoneId: 'frostveil',
          subAreaId: 'ice-fishing-town',
          anchorId: 'ice-fishing-town-gym-door',
        },
      }),
    );
  });

  it('binds Niv as the battle-cast gym leader with the accepted pre/post lines and no badge-count gate', async () => {
    const niv = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'niv',
      castEntrySchema,
    );
    expect(niv).toMatchObject({
      id: 'niv',
      name: 'Niv',
      kind: 'battle',
      scriptId: 'niv-talk-script',
    });
    const binding = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'niv-talk',
      interactionSchema,
    );
    expect(binding).toMatchObject({
      target: { kind: 'npc', castId: 'niv' },
      event: 'interact',
      handlerId: 'world.gym',
      scriptId: 'niv-talk-script',
    });
    const script = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'niv-talk-script',
      dialogueScriptSchema,
    );
    expect(script.variants.at(-1)?.id).toBeUndefined();
    expect(script.variants.at(-1)?.condition).toBeUndefined();
    expect(script.variants.at(-1)?.statements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'line',
          speakerId: 'niv',
          text: "The lake's frozen quiet. Let's make some noise.",
        }),
      ]),
    );
    const after = script.variants.find(
      (variant) => variant.id === 'after-badge',
    );
    expect(after?.condition).toEqual({ badge: 'frostveil-badge' });
    expect(after?.statements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'line',
          speakerId: 'niv',
          text: "You read the freeze. Frostveil's badge is yours.",
        }),
      ]),
    );
    expect(JSON.stringify(script.variants)).not.toContain('badgeAtLeast');
  });
});

describe('The First Lantern (Mystery)', () => {
  it('is discovered from the festival ledger without Hedda, restores the festival lantern, journals the lore, pays an item once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(ICE_FISHING_TOWN));
    const controller = createController(memory);
    await startAt(controller, 'ice-fishing-town');
    let state = controller.store.getState();
    expect(selectJournalView(state, quests).entries).toEqual([]);
    const moneyBefore = state.save!.player.money;
    const iceBefore = itemCount(state.save!, 'never-melt-ice');

    await faceAndInteract(controller, 'ice-fishing-town-festival-ledger');
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe(
      'ice-fishing-town-festival-ledger-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'active', beatId: 'follow-ledger' },
    });
    expect(state.save?.flags).toContain(
      'world.frostveil.festival-ledger-read',
    );
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(selectJournalView(state, quests).entries).toEqual([
      expect.objectContaining({
        kind: 'quest',
        id: MYSTERY,
        category: 'side',
        title: 'The First Lantern',
        status: 'active',
        beatId: 'follow-ledger',
        objectives: [
          expect.objectContaining({ id: 'follow-ledger', done: false }),
        ],
      }),
    ]);

    await faceAndInteract(controller, 'ice-fishing-town-ice-lantern');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'ice-fishing-town-ice-lantern-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.beatId ===
        'light-lantern',
    );
    state = controller.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'active',
      beatId: 'light-lantern',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.frostveil.ice-lantern-found',
        'side.the-first-lantern.lantern-found',
      ]),
    );
    expect(state.save?.flags).not.toContain(
      'world.frostveil.festival-lantern-lit',
    );
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: MYSTERY,
      status: 'active',
      beatId: 'light-lantern',
      objectives: [
        expect.objectContaining({ id: 'light-lantern', done: false }),
      ],
    });
    await until(
      () => newestStored(memory).quests[MYSTERY]?.beatId === 'light-lantern',
    );
    expect(newestStored(memory).flags).toEqual(
      expect.arrayContaining([
        'world.frostveil.festival-ledger-read',
        'world.frostveil.ice-lantern-found',
        'side.the-first-lantern.lantern-found',
      ]),
    );
    controller.dispose();

    const reloadedMemory = seededMemory(newestStored(memory));
    const reloaded = createController(reloadedMemory);
    await startAt(reloaded, 'ice-fishing-town');
    state = reloaded.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'active',
      beatId: 'light-lantern',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.frostveil.festival-ledger-read',
        'world.frostveil.ice-lantern-found',
        'side.the-first-lantern.lantern-found',
      ]),
    );

    await faceAndInteract(reloaded, 'pell');
    state = reloaded.store.getState();
    expect(state.dialogue?.scriptId).toBe('pell-festival-lantern-script');
    await advanceDialogue(reloaded);
    await until(
      () =>
        reloaded.store.getState().save?.quests[MYSTERY]?.status === 'complete',
    );
    state = reloaded.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'complete', beatId: 'light-lantern' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.frostveil.festival-lantern-lit',
        'side.the-first-lantern.lantern-lit',
        'discovery.frostveil-first-lantern',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(itemCount(state.save!, 'never-melt-ice')).toBe(iceBefore + 1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const journal = selectJournalView(state, quests);
    expect(journal.entries.find((entry) => entry.id === MYSTERY)).toMatchObject(
      {
        kind: 'quest',
        status: 'complete',
        objectives: [
          expect.objectContaining({ id: 'light-lantern', done: true }),
        ],
      },
    );
    expect(
      journal.entries.find((entry) => entry.id === 'frostveil-first-lantern'),
    ).toMatchObject({
      kind: 'discovery',
      category: 'discoveries',
      title: "Frostveil's First Lantern",
    });
    await until(
      () => newestStored(reloadedMemory).quests[MYSTERY]?.status === 'complete',
    );
    expect(newestStored(reloadedMemory).flags).toContain(
      'discovery.frostveil-first-lantern',
    );
    expect(itemCount(newestStored(reloadedMemory), 'never-melt-ice')).toBe(
      iceBefore + 1,
    );
    reloaded.dispose();

    const town = await world.loadMap('ice-fishing-town');
    const lantern = town.objects.find(
      (object) => object.id === 'ice-fishing-town-festival-lantern',
    );
    const lit = town.objects.find(
      (object) => object.id === 'ice-fishing-town-festival-lantern-lit',
    );
    expect(lantern).toBeDefined();
    expect(lit).toBeDefined();
    expect(objectVisibleWithFlags(lantern!, new Set())).toBe(true);
    expect(objectVisibleWithFlags(lit!, new Set())).toBe(false);
    const litFlags = new Set(['world.frostveil.festival-lantern-lit']);
    expect(objectVisibleWithFlags(lantern!, litFlags)).toBe(false);
    expect(objectVisibleWithFlags(lit!, litFlags)).toBe(true);
  });
});

describe('Frostveil Mystery content', () => {
  it('authors the Mystery lead, beats, and lore discovery on its own world facts', async () => {
    const quest = await content.session.getRecord(
      QUEST_FAMILY_IDS.quests,
      MYSTERY,
      questSchema,
    );
    expect(quest).toMatchObject({
      id: MYSTERY,
      kind: 'side',
      shape: 'mystery',
      zoneId: 'frostveil',
      title: 'The First Lantern',
      leads: [
        {
          id: 'festival-ledger-note',
          kind: 'environmental',
          source: { interactionId: 'ice-fishing-town-festival-ledger' },
        },
      ],
      rewards: [
        { recordDiscovery: 'frostveil-first-lantern' },
        { grantItem: { itemId: 'never-melt-ice', quantity: 1 } },
      ],
    });
    if (quest.kind !== 'side') throw new Error('Expected a side quest.');
    expect(quest.beats.map((beat) => beat.id)).toEqual([
      'follow-ledger',
      'light-lantern',
    ]);
    expect(quest.journal.lead.length).toBeGreaterThan(20);
    expect(quest.journal.lead).toContain('first lantern');
    expect(JSON.stringify(quest.beats)).not.toContain('questStatus');
    expect(JSON.stringify(quest.beats)).not.toContain('badgeAtLeast');
    expect(JSON.stringify(quest.beats)).not.toContain('completionMark');
    expect(JSON.stringify(quest.beats)).not.toContain('uniqueSlot');

    const lead = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'ice-fishing-town-festival-ledger',
      interactionSchema,
    );
    expect(lead.condition).toBeUndefined();
    expect(lead.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: MYSTERY },
        { setFlag: 'world.frostveil.festival-ledger-read' },
      ]),
    );
    const discovery = await content.session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      'frostveil-first-lantern',
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: 'frostveil-first-lantern',
      title: "Frostveil's First Lantern",
      site: { zoneId: 'frostveil', subAreaId: 'ice-fishing-town' },
    });
    expect(discovery.prose.length).toBeGreaterThan(80);
  });
});

describe('Frostveil ticket boundaries', () => {
  it('adds no Site trial, Legendary/Mythical, League, or zone-local rival content', async () => {
    const frostveilQuests = Object.values(quests.quests).filter(
      (quest) => 'zoneId' in quest && quest.zoneId === 'frostveil',
    );
    expect(frostveilQuests.map((quest) => quest.id).sort()).toEqual([
      REQUEST,
      MYSTERY,
    ]);
    for (const quest of frostveilQuests) {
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
      (await content.session.listGyms())
        .filter((gym) => gym.zoneId === 'frostveil')
        .map((gym) => gym.id),
    ).toEqual(['gym-frostveil']);
    expect(await content.session.listRivalBattles()).toHaveLength(5);
    expect(
      (await content.session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'frostveil',
      ),
    ).toEqual([]);
    expect(
      await content.session.listRecordIds('trainer-classes'),
    ).toHaveLength(12);
  });

  it('links Snowbound Ruins to the existing Spireward Pass and Wayfarer Written Stair as R18 and R17 and to the Skyreach Cloudspire Observatory as R19', async () => {
    const snowbound = await content.session.getMap('snowbound-ruins');
    const pass = await content.session.getMap('pass');
    expect(snowbound.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'snowbound-ruins-to-pass',
        trigger: 'enter',
        target: {
          zoneId: 'spireward',
          subAreaId: 'pass',
          anchorId: 'pass-from-snowbound-ruins',
        },
      }),
    );
    expect(pass.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'pass-to-snowbound-ruins',
        trigger: 'enter',
        target: {
          zoneId: 'frostveil',
          subAreaId: 'snowbound-ruins',
          anchorId: 'snowbound-ruins-from-pass',
        },
      }),
    );
    expect(snowbound.spawns.map((spawn) => spawn.anchorId)).toContain(
      'snowbound-ruins-from-pass',
    );
    expect(pass.spawns.map((spawn) => spawn.anchorId)).toContain(
      'pass-from-snowbound-ruins',
    );
    const writtenStair = await content.session.getMap('written-stair');
    expect(snowbound.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'snowbound-ruins-to-written-stair',
        trigger: 'enter',
        target: {
          zoneId: 'wayfarer',
          subAreaId: 'written-stair',
          anchorId: 'written-stair-from-snowbound-ruins',
        },
      }),
    );
    expect(writtenStair.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'written-stair-to-snowbound-ruins',
        trigger: 'enter',
        target: {
          zoneId: 'frostveil',
          subAreaId: 'snowbound-ruins',
          anchorId: 'snowbound-ruins-from-written-stair',
        },
      }),
    );
    expect(snowbound.spawns.map((spawn) => spawn.anchorId)).toContain(
      'snowbound-ruins-from-written-stair',
    );
    expect(writtenStair.spawns.map((spawn) => spawn.anchorId)).toContain(
      'written-stair-from-snowbound-ruins',
    );
    // R19 (Skyreach Cloudspire Observatory) landed with the M3-36 field
    // content, so the high trail now closes its link in both directions.
    const observatory = await content.session.getMap('cloudspire-observatory');
    expect(snowbound.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'snowbound-ruins-to-cloudspire-observatory',
        trigger: 'enter',
        target: {
          zoneId: 'skyreach',
          subAreaId: 'cloudspire-observatory',
          anchorId: 'cloudspire-observatory-from-snowbound-ruins',
        },
      }),
    );
    expect(observatory.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'cloudspire-observatory-to-snowbound-ruins',
        trigger: 'enter',
        target: {
          zoneId: 'frostveil',
          subAreaId: 'snowbound-ruins',
          anchorId: 'snowbound-ruins-from-cloudspire-observatory',
        },
      }),
    );
    expect(snowbound.spawns.map((spawn) => spawn.anchorId)).toContain(
      'snowbound-ruins-from-cloudspire-observatory',
    );
    expect(observatory.spawns.map((spawn) => spawn.anchorId)).toContain(
      'cloudspire-observatory-from-snowbound-ruins',
    );
  });
});
