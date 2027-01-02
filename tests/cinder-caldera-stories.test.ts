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
const REQUEST = 'side.bathhouse-spring';
const MYSTERY = 'side.unclaimed-token';
const DISCOVERY = 'cinder-caldera-bathhouse-token';
const BADGE = 'cinder-caldera-badge';
const RESTORED_FLAG = 'world.cinder-caldera.bathhouse-spring-restored';
const TOKEN_READ_FLAG = 'world.cinder-caldera.tale-token-read';
const TOKEN_FOUND_FLAG = 'world.cinder-caldera.matching-token-found';
const TOWN: LocationState = {
  zoneId: 'cinder-caldera',
  subAreaId: 'hot-springs-town',
  anchorId: 'hot-springs-town-healing-door',
};
const BOILING_CROWN: LocationState = {
  zoneId: 'cinder-caldera',
  subAreaId: 'boiling-crown',
  anchorId: 'boiling-crown-start',
};
const LAVA_TUBES: LocationState = {
  zoneId: 'cinder-caldera',
  subAreaId: 'lava-tubes',
  anchorId: 'lava-tubes-start',
};
const ASH_SHRINE: LocationState = {
  zoneId: 'cinder-caldera',
  subAreaId: 'ash-shrine',
  anchorId: 'ash-shrine-start',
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
  waitUntil(predicate, 'The expected Cinder Caldera state was not reached.');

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

function withLocation(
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

describe('Cinder Caldera stories content', () => {
  it('authors the Request and Mystery under the #42 side-quest contract', async () => {
    const request = quests.quests[REQUEST]!;
    const mystery = quests.quests[MYSTERY]!;
    if (request.kind !== 'side' || mystery.kind !== 'side') {
      throw new Error('Expected both Cinder Caldera stories to be side quests.');
    }

    expect(request).toMatchObject({
      shape: 'request',
      zoneId: 'cinder-caldera',
      title: 'The Bathhouse Spring',
      leads: [
        {
          id: 'yarrow-bathhouse-spring',
          kind: 'social',
          source: { interactionId: 'yarrow-talk' },
        },
      ],
      rewards: [
        { grantMoney: 1000 },
        { grantItem: { itemId: 'charcoal', quantity: 1 } },
      ],
    });
    expect(request.beats.map((beat) => beat.id)).toEqual([
      'seat-spring-stones',
      'warm-the-pool',
    ]);
    expect(request.journal.lead).toContain('spring-stones');
    expect(request.beats[0]!.objectives[0]!.progress).toEqual({
      flags: [
        'world.cinder-caldera.spring-stone.1',
        'world.cinder-caldera.spring-stone.2',
        'world.cinder-caldera.spring-stone.3',
      ],
      target: 3,
    });
    expect(request.beats[0]!.objectives[0]!.doneWhen).toEqual({
      countAtLeast: {
        flags: [
          'world.cinder-caldera.spring-stone.1',
          'world.cinder-caldera.spring-stone.2',
          'world.cinder-caldera.spring-stone.3',
        ],
        n: 3,
      },
    });
    expect(request.beats[0]!.effects).toEqual([
      { setFlag: 'side.bathhouse-spring.stones-seated' },
    ]);
    expect(request.beats[1]!.objectives[0]!.doneWhen).toEqual({
      flag: RESTORED_FLAG,
    });
    expect(request.beats[1]!.effects).toEqual([
      { setFlag: 'side.bathhouse-spring.pool-warm' },
    ]);

    expect(mystery).toMatchObject({
      shape: 'mystery',
      zoneId: 'cinder-caldera',
      title: 'The Unclaimed Token',
      leads: [
        {
          id: 'bathhouse-token-board-environmental',
          kind: 'environmental',
          source: { interactionId: 'bathhouse-token-board' },
        },
      ],
      rewards: [
        { recordDiscovery: DISCOVERY },
        { grantItem: { itemId: 'heat-rock', quantity: 1 } },
      ],
    });
    expect(mystery.beats.map((beat) => beat.id)).toEqual([
      'read-token',
      'find-match',
    ]);
    expect(mystery.journal.lead).toContain('token');
    expect(mystery.beats[0]!.objectives[0]!.doneWhen).toEqual({
      flag: TOKEN_READ_FLAG,
    });
    expect(mystery.beats[1]!.objectives[0]!.doneWhen).toEqual({
      all: [{ flag: TOKEN_READ_FLAG }, { flag: TOKEN_FOUND_FLAG }],
    });
    expect(mystery.beats[1]!.effects).toEqual([
      { setFlag: 'side.unclaimed-token.tokens-paired' },
    ]);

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
      DISCOVERY,
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: DISCOVERY,
      title: 'The Twin Bathhouse Tokens',
      site: { zoneId: 'cinder-caldera', subAreaId: 'ash-shrine' },
    });
    expect(discovery.prose.length).toBeGreaterThan(80);

    for (const questId of [REQUEST, MYSTERY]) {
      const quest = quests.quests[questId]!;
      if (quest.kind !== 'side') throw new Error('Expected a side quest.');
      expect(quest.leads).toHaveLength(1);
      expect(quest.leads[0]!.condition).toBeUndefined();
      expect(quest.miniBoss).toBeUndefined();
    }
  });

  it('keys Yarrow and Nell to the accepted four and two story states', async () => {
    const yarrow = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'yarrow',
      castEntrySchema,
    );
    const nell = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'nell',
      castEntrySchema,
    );
    expect(yarrow).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'yarrow-talk-script',
    });
    expect(nell).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'nell-talk-script',
    });
    const yarrowScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'yarrow-talk-script',
      dialogueScriptSchema,
    );
    const nellScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'nell-talk-script',
      dialogueScriptSchema,
    );
    expect(yarrowScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(nellScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [yarrowScript, nellScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('badgeAtLeast');
        expect(text).not.toContain('completionMark');
        expect(text).not.toContain('uniqueSlot');
      }
    }
    const yarrowConditions = Object.fromEntries(
      yarrowScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(yarrowConditions).toEqual({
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
      nellScript.variants.find((variant) => variant.id === 'changed')?.condition,
    ).toEqual({
      any: [
        { questStatus: MYSTERY, status: 'active' },
        { questStatus: MYSTERY, status: 'complete' },
      ],
    });
  });

  it('wires the leads, world changes, and undiscovered-quest boundaries', async () => {
    expect(await interaction('yarrow-talk')).toMatchObject({
      target: { kind: 'npc', castId: 'yarrow' },
      event: 'interact',
      scriptId: 'yarrow-talk-script',
      effects: [
        { discoverQuest: REQUEST },
        { discoverQuest: 'legendary.azelf' },
        { setFlag: 'world.azelf.hot-springs-keeper-heard' },
      ],
    });
    expect(await interaction('bathhouse-token-board')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'bathhouse-token-board',
        site: { zoneId: 'cinder-caldera', subAreaId: 'hot-springs-town' },
      },
      event: 'interact',
      scriptId: 'bathhouse-token-board-script',
      effects: [
        { discoverQuest: MYSTERY },
        { setFlag: TOKEN_READ_FLAG },
      ],
    });
    expect(await interaction('ash-shrine-pilgrim-token')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'ash-shrine-pilgrim-token',
        site: { zoneId: 'cinder-caldera', subAreaId: 'ash-shrine' },
      },
      condition: {
        all: [
          { flag: TOKEN_READ_FLAG },
          { not: { flag: TOKEN_FOUND_FLAG } },
        ],
      },
      effects: [{ setFlag: TOKEN_FOUND_FLAG }],
    });
    expect(await interaction('yarrow-open-spring')).toMatchObject({
      target: { kind: 'npc', castId: 'yarrow' },
      condition: {
        all: [
          { flag: 'side.bathhouse-spring.stones-seated' },
          { not: { flag: RESTORED_FLAG } },
        ],
      },
      scriptId: 'yarrow-open-spring-script',
      effects: [{ setFlag: RESTORED_FLAG }],
    });
    for (const [id, subAreaId, flagId] of [
      ['spring-stone-1', 'hot-springs-town', 'world.cinder-caldera.spring-stone.1'],
      ['spring-stone-2', 'boiling-crown', 'world.cinder-caldera.spring-stone.2'],
      ['spring-stone-3', 'lava-tubes', 'world.cinder-caldera.spring-stone.3'],
    ] as const) {
      expect(await interaction(id), id).toMatchObject({
        target: {
          kind: 'object',
          objectId: id,
          site: { zoneId: 'cinder-caldera', subAreaId },
        },
        scriptId: 'spring-stone-script',
        effects: [{ setFlag: flagId }],
      });
    }

    // Neither story is a Site trial, and Cinder Caldera adds no gym besides
    // Rhea's, no legendary quest, and no field task.
    const cinderQuests = Object.values(quests.quests)
      .filter(
        (quest) =>
          'zoneId' in quest && quest.zoneId === 'cinder-caldera',
      )
      .map((quest) => quest.id)
      .sort();
    expect(cinderQuests).toEqual([REQUEST, MYSTERY].sort());
    for (const questId of cinderQuests) {
      const quest = quests.quests[questId]!;
      if (quest.kind !== 'side') throw new Error('Expected a side quest.');
      expect(quest.shape).not.toBe('site-trial');
    }
    const cinderGyms = (await content.session.listGyms())
      .filter((gym) => gym.zoneId === 'cinder-caldera')
      .map((gym) => gym.id);
    expect(cinderGyms).toEqual(['gym-cinder-caldera']);
    expect(
      Object.values(services.fieldTasks).every(
        (task) => task.zoneId !== 'cinder-caldera',
      ),
    ).toBe(true);
    expect(await content.session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await content.session.listRivalBattles()).toHaveLength(5);
    expect(
      (await content.session.listRivalBattles())
        .filter((battle) => battle.zoneId === 'cinder-caldera')
        .map((battle) => battle.id),
    ).toEqual(['rival-wren-6']);
  });
});

describe("Rhea's Fire gym content", () => {
  it('uses the accepted four-Pokémon level-28 team, Boss plan, badge, and venue', async () => {
    const gym = await content.session.getGym('gym-cinder-caldera');
    expect(gym).toMatchObject({
      id: 'gym-cinder-caldera',
      name: "Rhea's Gym",
      zoneId: 'cinder-caldera',
      subAreaId: 'rhea-gym',
      objectId: 'rhea',
      badgeId: BADGE,
      leader: { castId: 'rhea', trainerName: 'Rhea' },
      ai: {
        tier: 'boss',
        plan: {
          lookahead: true,
          openingMoveId: 'fire-punch',
        },
      },
    });
    expect(gym.roster).toEqual([
      {
        speciesId: 'magby',
        formKey: 'magby',
        level: 28,
        abilityId: 'flame-body',
        natureId: 'adamant',
        heldItemId: 'eviolite',
        moves: ['fire-punch', 'flame-wheel', 'confuse-ray', 'scary-face'],
      },
      {
        speciesId: 'torkoal',
        formKey: 'torkoal',
        level: 28,
        abilityId: 'drought',
        natureId: 'bold',
        heldItemId: 'heat-rock',
        moves: ['lava-plume', 'flame-wheel', 'protect', 'clear-smog'],
      },
      {
        speciesId: 'growlithe',
        formKey: 'growlithe-hisui',
        level: 28,
        abilityId: 'intimidate',
        natureId: 'adamant',
        heldItemId: 'eviolite',
        moves: ['fire-fang', 'flame-wheel', 'bite', 'retaliate'],
      },
      {
        speciesId: 'ceruledge',
        formKey: 'ceruledge',
        level: 28,
        abilityId: 'flash-fire',
        natureId: 'adamant',
        heldItemId: 'charcoal',
        moves: ['incinerate', 'flame-charge', 'night-shade', 'will-o-wisp'],
      },
    ]);

    const rhea = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'rhea',
      castEntrySchema,
    );
    expect(rhea).toMatchObject({
      kind: 'battle',
      scriptId: 'rhea-talk-script',
    });
    expect(await interaction('rhea-talk')).toMatchObject({
      target: { kind: 'npc', castId: 'rhea' },
      event: 'interact',
      handlerId: 'world.gym',
      scriptId: 'rhea-talk-script',
    });

    const script = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'rhea-talk-script',
      dialogueScriptSchema,
    );
    const post = script.variants.find(
      (variant) => variant.condition !== undefined,
    );
    const pre = script.variants.find(
      (variant) => variant.condition === undefined,
    );
    expect(post).toMatchObject({
      id: 'after-badge',
      condition: { badge: BADGE },
    });
    expect(JSON.stringify(post)).toContain(
      'A slow burn, well tended. The Cinder Caldera badge is yours.',
    );
    expect(pre).toBeDefined();
    expect(JSON.stringify(pre)).toContain(
      "Come warm up. My team doesn't rush — it smolders.",
    );
    expect(script.variants.at(-1)?.condition).toBeUndefined();
    // The pre/post choice keys on Rhea's own badge, never a badge count.
    expect(JSON.stringify(post?.condition)).not.toContain('badgeAtLeast');

    const town = await content.session.getMap('hot-springs-town');
    const townSites = town.objects.filter(
      (object) => object.kind === 'site',
    );
    expect(
      townSites.some(
        (site) => site.id === 'hot-springs-town-gym' && site.siteKind === 'gym',
      ),
    ).toBe(true);
    expect(
      town.objects.some(
        (object) => object.id === 'hot-springs-town-gym-building',
      ),
    ).toBe(true);
    expect(town.objects.find((object) => object.id === 'hot-springs-town-gym-door'))
      .toMatchObject({
        kind: 'transition',
        target: {
          zoneId: 'cinder-caldera',
          subAreaId: 'rhea-gym',
          anchorId: 'gym-entry',
        },
      });
    expect(
      town.spawns.some(
        (spawn) => spawn.anchorId === 'hot-springs-town-gym-door',
      ),
    ).toBe(true);

    const gymMap = await content.session.getMap('rhea-gym');
    expect(gymMap).toMatchObject({
      id: 'rhea-gym',
      zoneId: 'cinder-caldera',
      subAreaId: 'rhea-gym',
      environment: 'interior',
    });
    expect(
      gymMap.objects.some(
        (object) => object.kind === 'site' && object.siteKind === 'gym',
      ),
    ).toBe(true);
    const rheaNpc = gymMap.objects.find(
      (object) => object.kind === 'npc' && object.id === 'rhea',
    );
    expect(rheaNpc).toMatchObject({ interactionId: 'rhea-talk' });
    expect(
      gymMap.objects.find((object) => object.id === 'rhea-gym-exit'),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'cinder-caldera',
        subAreaId: 'hot-springs-town',
        anchorId: 'hot-springs-town-gym-door',
      },
    });
    expect(
      gymMap.spawns.some(
        (spawn) => spawn.role === 'entry' && spawn.anchorId === 'gym-entry',
      ),
    ).toBe(true);
    expect(gymMap.spawns.some((spawn) => spawn.role === 'player-start')).toBe(
      true,
    );
  });
});

describe('The Bathhouse Spring (Request)', () => {
  it('is led by Yarrow, seats three stones across the zone, restores the bathhouse spring, and pays once', async () => {
    const memory = seededMemory(storySnapshot(TOWN));
    const controller = createController(memory);
    await startAt(controller, 'hot-springs-town');
    const moneyBefore = controller.store.getState().save!.player.money;

    await faceAndInteract(controller, 'yarrow');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'yarrow-talk-script',
    );
    expect(controller.store.getState().dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.beatId ===
        'seat-spring-stones',
    );
    let state = controller.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'seat-spring-stones',
    });
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(state.save?.flags).not.toContain(RESTORED_FLAG);

    await faceAndInteract(controller, 'spring-stone-1');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'spring-stone-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.flags.includes(
          'world.cinder-caldera.spring-stone.1',
        ) === true,
    );
    state = controller.store.getState();
    expect(state.save?.flags).not.toContain(
      'world.cinder-caldera.spring-stone.2',
    );
    controller.dispose();

    const afterStoneOne = state.save!;
    const boiling = createController(
      seededMemory(withLocation(afterStoneOne, BOILING_CROWN)),
    );
    await startAt(boiling, 'boiling-crown');
    await faceAndInteract(boiling, 'spring-stone-2');
    await advanceDialogue(boiling);
    await until(
      () =>
        boiling.store.getState().save?.flags.includes(
          'world.cinder-caldera.spring-stone.2',
        ) === true,
    );
    const afterStoneTwo = boiling.store.getState().save!;
    expect(afterStoneTwo.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'seat-spring-stones',
    });
    boiling.dispose();

    const lava = createController(
      seededMemory(withLocation(afterStoneTwo, LAVA_TUBES)),
    );
    await startAt(lava, 'lava-tubes');
    await faceAndInteract(lava, 'spring-stone-3');
    await advanceDialogue(lava);
    await until(
      () =>
        lava.store.getState().save?.quests[REQUEST]?.beatId ===
        'warm-the-pool',
    );
    state = lava.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.cinder-caldera.spring-stone.3',
        'side.bathhouse-spring.stones-seated',
      ]),
    );
    expect(state.save?.flags).not.toContain(RESTORED_FLAG);
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'warm-the-pool',
    });
    const afterStones = state.save!;
    lava.dispose();

    const townMemory = seededMemory(withLocation(afterStones, TOWN));
    const town = createController(townMemory);
    await startAt(town, 'hot-springs-town');
    await faceAndInteract(town, 'yarrow');
    expect(town.store.getState().dialogue?.scriptId).toBe(
      'yarrow-open-spring-script',
    );
    await advanceDialogue(town);
    await until(
      () => town.store.getState().save?.quests[REQUEST]?.status === 'complete',
    );
    state = town.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'complete',
      beatId: 'warm-the-pool',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        RESTORED_FLAG,
        'side.bathhouse-spring.pool-warm',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(state.save!, 'charcoal')).toBe(1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    // The other story was never discovered by this path.
    expect(state.save?.quests[MYSTERY]).toBeUndefined();

    await until(
      () => newestStored(townMemory).quests[REQUEST]?.status === 'complete',
    );
    const stored = newestStored(townMemory);
    expect(stored.flags).toContain(RESTORED_FLAG);
    expect(itemCount(stored, 'charcoal')).toBe(1);
    town.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'hot-springs-town');
    expect(reloaded.store.getState().save?.quests[REQUEST]?.status).toBe(
      'complete',
    );
    expect(reloaded.store.getState().save?.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(reloaded.store.getState().save!, 'charcoal')).toBe(1);
    reloaded.dispose();

    const map = await world.loadMap('hot-springs-town');
    const cold = map.objects.find(
      (object) => object.id === 'bathhouse-spring-pool-cold',
    );
    const warm = map.objects.find(
      (object) => object.id === 'bathhouse-spring-pool-warm',
    );
    const restoredFlags = new Set([RESTORED_FLAG]);
    expect(cold).toBeDefined();
    expect(warm).toBeDefined();
    expect(objectVisibleWithFlags(cold!, new Set())).toBe(true);
    expect(objectVisibleWithFlags(cold!, restoredFlags)).toBe(false);
    expect(objectVisibleWithFlags(warm!, new Set())).toBe(false);
    expect(objectVisibleWithFlags(warm!, restoredFlags)).toBe(true);
    const stone = map.objects.find(
      (object) => object.id === 'spring-stone-1',
    );
    const seated = map.objects.find(
      (object) => object.id === 'spring-stone-1-seated',
    );
    expect(stone).toBeDefined();
    expect(seated).toBeDefined();
    expect(objectVisibleWithFlags(stone!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        stone!,
        new Set(['world.cinder-caldera.spring-stone.1']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(seated!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        seated!,
        new Set(['world.cinder-caldera.spring-stone.1']),
      ),
    ).toBe(true);
  });
});

describe('The Unclaimed Token (Mystery)', () => {
  it('is discovered from the bathhouse tale-board without Yarrow and pairs the token at the Ash Shrine', async () => {
    const memory = seededMemory(storySnapshot(TOWN));
    const controller = createController(memory);
    await startAt(controller, 'hot-springs-town');
    const moneyBefore = controller.store.getState().save!.player.money;

    await faceAndInteract(controller, 'bathhouse-token-board');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'bathhouse-token-board-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.beatId ===
        'find-match',
    );
    let state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'active', beatId: 'find-match' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        TOKEN_READ_FLAG,
        'side.unclaimed-token.token-read',
      ]),
    );
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    const afterRead = state.save!;
    controller.dispose();

    const ashMemory = seededMemory(withLocation(afterRead, ASH_SHRINE));
    const ash = createController(ashMemory);
    await startAt(ash, 'ash-shrine');
    await faceAndInteract(ash, 'ash-shrine-pilgrim-token');
    expect(ash.store.getState().dialogue?.scriptId).toBe(
      'ash-shrine-pilgrim-token-script',
    );
    await advanceDialogue(ash);
    await until(
      () => ash.store.getState().save?.quests[MYSTERY]?.status === 'complete',
    );
    state = ash.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'complete',
      beatId: 'find-match',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        TOKEN_READ_FLAG,
        TOKEN_FOUND_FLAG,
        'side.unclaimed-token.tokens-paired',
        `discovery.${DISCOVERY}`,
      ]),
    );
    expect(itemCount(state.save!, 'heat-rock')).toBe(1);
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    // The mystery needs neither Yarrow's hub nor the Request.
    expect(state.save?.quests[REQUEST]).toBeUndefined();

    await until(
      () => newestStored(ashMemory).quests[MYSTERY]?.status === 'complete',
    );
    const stored = newestStored(ashMemory);
    expect(stored.flags).toContain(`discovery.${DISCOVERY}`);
    expect(itemCount(stored, 'heat-rock')).toBe(1);
    ash.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'ash-shrine');
    expect(reloaded.store.getState().save?.quests[MYSTERY]?.status).toBe(
      'complete',
    );
    expect(itemCount(reloaded.store.getState().save!, 'heat-rock')).toBe(1);
    reloaded.dispose();

    const map = await world.loadMap('hot-springs-town');
    const tokenPair = map.objects.find(
      (object) => object.id === 'bathhouse-token-pair',
    );
    expect(tokenPair).toBeDefined();
    expect(objectVisibleWithFlags(tokenPair!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(tokenPair!, new Set([TOKEN_FOUND_FLAG])),
    ).toBe(true);
  });
});
