import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  QUEST_FAMILY_IDS,
  acquire,
  applyQuestEffects,
  calculateInstanceStats,
  computePostBattleEvolutionOffers,
  createBattle,
  createCapturedInstanceDraft,
  defaultMoveSlotsForLevel,
  defeatVisibleSpawn,
  dialogueScriptSchema,
  encounterNodesFromMap,
  experienceForLevel,
  flagDeclarationSchema,
  interactionSchema,
  isTileBlocked,
  ownedItemCount,
  replaceSaveBody,
  resolveVisibleSpawns,
  validateSaveSnapshot,
  type BattleContent,
  type BattleOutcome,
  type GameContent,
  type PokemonInstance,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  buildWildBattleInit,
  grantGimmighoulChestCoins,
  gimmighoulChestCoinGrant,
  isGimmighoulChest,
  loadBattleContent,
  loadGameplayContent,
  loadTrainerCatalog,
  selectOrdinaryTrainerRoster,
  type ContentSession,
} from '@pokeworld/application';
import { constantRng } from './support/battle-fixtures';
import { buildSaveFixture } from './support/save-fixture';
import {
  cleanupTempDirs,
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';

let production: ProductionSaveContent;
let session: ContentSession;
let game: GameContent;
let battleContent: BattleContent;

beforeAll(async () => {
  production = await loadProductionSaveContent();
  session = production.session;
  [game, battleContent] = await Promise.all([
    loadGameplayContent(session),
    loadBattleContent(session),
  ]);
}, 180000);

afterAll(cleanupTempDirs);

function objectById(
  map: RuntimeMapRecord,
  id: string,
): RuntimeMapObject | undefined {
  return map.objects.find((object) => object.id === id);
}

function reachableTiles(map: RuntimeMapRecord): ReadonlySet<string> {
  const start = map.spawns.find((spawn) => spawn.role === 'player-start');
  if (start === undefined) return new Set();
  const seen = new Set([`${start.tileX},${start.tileY}`]);
  const queue: Array<[number, number]> = [[start.tileX, start.tileY]];
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ] as const) {
      const nextX = x + dx;
      const nextY = y + dy;
      const key = `${nextX},${nextY}`;
      if (nextX < 0 || nextY < 0) continue;
      if (nextX >= map.width || nextY >= map.height) continue;
      if (seen.has(key) || isTileBlocked(map, nextX, nextY)) continue;
      seen.add(key);
      queue.push([nextX, nextY]);
    }
  }
  return seen;
}

function isReachableFromAdjacent(
  map: RuntimeMapRecord,
  object: RuntimeMapObject,
): boolean {
  const reachable = reachableTiles(map);
  const tileX = Math.floor(object.x / 16);
  const tileY = Math.floor(object.y / 16);
  return [
    [tileX, tileY - 1],
    [tileX, tileY + 1],
    [tileX - 1, tileY],
    [tileX + 1, tileY],
  ].some(([x, y]) => reachable.has(`${x},${y}`));
}

function victoryOutcome(overrides: Partial<BattleOutcome> = {}): BattleOutcome {
  return {
    kind: 'victory',
    winner: 'player',
    uniqueRetreat: false,
    turns: 1,
    trainerName: null,
    prizeMoney: 0,
    highestOpponentLevel: 59,
    defeatedOpponents: [],
    playerParticipants: [],
    capture: null,
    ...overrides,
  };
}

function instanceFor(
  content: GameContent,
  id: string,
  speciesId: string,
  level: number,
  overrides: Partial<PokemonInstance> = {},
  formKey: string = speciesId,
): PokemonInstance {
  const species = content.progression.species[speciesId];
  const form = content.progression.forms[formKey];
  if (species === undefined || form === undefined) {
    throw new Error(`Missing production species facts for "${speciesId}".`);
  }
  const abilityId =
    form.abilitySlots.find((slot) => !slot.hidden)?.abilityId ??
    form.abilitySlots[0]?.abilityId;
  if (abilityId === undefined) {
    throw new Error(`No ability for "${speciesId}".`);
  }
  const base: PokemonInstance = {
    id,
    nickname: null,
    speciesId,
    formKey: form.key,
    level,
    experience: experienceForLevel(species.growthRate, level),
    abilityId,
    nature: 'adamant',
    gender: 'male',
    friendship: 70,
    currentHp: 1,
    status: 'none',
    moves: defaultMoveSlotsForLevel(
      content.progression,
      form,
      'male',
      level,
    ),
    heldItemId: null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
    ...overrides,
  };
  return {
    ...base,
    currentHp: calculateInstanceStats(base, content.progression).maxHp,
  };
}

function caught(snapshot: SaveSnapshot, speciesId: string): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    dexRecords: snapshot.dexRecords.map((record) =>
      record.speciesId === speciesId
        ? { ...record, seen: true, caught: true }
        : record,
    ),
  });
}

describe('accepted fixed world item sources', () => {
  it('places the Oricorio Nectar and Rotom Catalog pickups on reachable map tiles', async () => {
    const cases = [
      {
        mapId: 'millrace-run',
        objectId: 'oricorio-nectar-pickup',
        interactionId: 'oricorio-nectar-pickup',
        scriptId: 'oricorio-nectar-pickup-script',
        flag: 'world.oricorio-nectar-taken',
        itemId: 'oricorio-nectar',
        label: 'Oricorio Nectar',
        assetId: 'env:hearthplain-props',
        artFrame: 'flower-clump-rose',
        zoneId: 'hearthplain',
        subAreaId: 'millrace-run',
      },
      {
        mapId: 'steamheart',
        objectId: 'rotom-catalog-pickup',
        interactionId: 'rotom-catalog-pickup',
        scriptId: 'rotom-catalog-pickup-script',
        flag: 'world.rotom-catalog-taken',
        itemId: 'rotom-catalog',
        label: 'Rotom Catalog',
        assetId: 'env:cinderworks-props',
        artFrame: 'crate',
        zoneId: 'cinderworks',
        subAreaId: 'steamheart',
      },
    ] as const;

    for (const entry of cases) {
      const map = await session.getMap(entry.mapId);
      const object = objectById(map, entry.objectId);
      expect(object, entry.objectId).toMatchObject({
        kind: 'prop',
        label: entry.label,
        assetId: entry.assetId,
        blocks: false,
        artFrame: entry.artFrame,
        interactionId: entry.interactionId,
        hiddenWhenFlag: entry.flag,
      });
      if (object === undefined) continue;
      expect(isReachableFromAdjacent(map, object), entry.objectId).toBe(true);

      const interaction = await session.getRecord(
        QUEST_FAMILY_IDS.interactions,
        entry.interactionId,
        interactionSchema,
      );
      expect(interaction).toMatchObject({
        target: {
          kind: 'object',
          objectId: entry.objectId,
          site: { zoneId: entry.zoneId, subAreaId: entry.subAreaId },
        },
        event: 'interact',
        condition: { not: { flag: entry.flag } },
        scriptId: entry.scriptId,
        effects: [
          { grantItem: { itemId: entry.itemId, quantity: 1 } },
          { setFlag: entry.flag },
        ],
      });
      await expect(
        session.getRecord(
          QUEST_FAMILY_IDS.dialogue,
          entry.scriptId,
          dialogueScriptSchema,
        ),
      ).resolves.toMatchObject({ id: entry.scriptId });
      await expect(
        session.getRecord(
          QUEST_FAMILY_IDS.flags,
          entry.flag,
          flagDeclarationSchema,
        ),
      ).resolves.toEqual({ id: entry.flag, owner: 'world', initial: false });
    }
  });

  it('grants each fixed item once through the shared effect path and hides the pickup', async () => {
    for (const [interactionId, itemId] of [
      ['oricorio-nectar-pickup', 'oricorio-nectar'],
      ['rotom-catalog-pickup', 'rotom-catalog'],
    ] as const) {
      const interaction = await session.getRecord(
        QUEST_FAMILY_IDS.interactions,
        interactionId,
        interactionSchema,
      );
      const base = buildSaveFixture(production);
      expect(ownedItemCount(base, itemId)).toBe(0);
      const applied = applyQuestEffects(base, interaction.effects ?? [], {
        facts: production.facts,
      });
      expect(applied.ok, interactionId).toBe(true);
      if (!applied.ok) continue;
      expect(ownedItemCount(applied.snapshot, itemId)).toBe(1);
      expect(applied.snapshot.flags).toEqual(
        expect.arrayContaining([
          interactionId === 'oricorio-nectar-pickup'
            ? 'world.oricorio-nectar-taken'
            : 'world.rotom-catalog-taken',
        ]),
      );
      expect(validateSaveSnapshot(applied.snapshot, production.facts)).toEqual(
        [],
      );
      const economy = await session.getItemEconomyRow(itemId);
      expect(economy).toMatchObject({
        itemId,
        obtainable: true,
        sold: false,
        reusable: true,
      });
    }
    await expect(session.getItemEconomyRow('oricorio-nectar')).resolves.toMatchObject({
      source: expect.stringContaining('Hearthplain flower meadow'),
    });
    await expect(session.getItemEconomyRow('rotom-catalog')).resolves.toMatchObject({
      source: expect.stringContaining('Steamheart/works'),
    });
  });
});

describe('accepted Gimmighoul Chest loop', () => {
  it('keeps the base Chest as the evolving wild form and refreshes it under the accepted respawn rule', async () => {
    const chest = await session.getZoneAppearance(
      'sp-0999-wayfarer-ruins-primary',
    );
    expect(chest).toMatchObject({
      entryId: 'sp-0999',
      zoneId: 'wayfarer',
      habitatId: 'cemetery_haunted_site',
      timeGate: 'night',
      respawnRule: 'sub-area-leave-or-rest',
    });
    await expect(session.getWildEntry('sp-0999')).resolves.toMatchObject({
      kind: 'species',
      speciesId: 'gimmighoul',
      formKey: 'gimmighoul',
    });
    await expect(
      session.getWildEntry('pf-0999-roaming'),
    ).resolves.toMatchObject({
      kind: 'persistent-form',
      speciesId: 'gimmighoul',
      formKey: 'gimmighoul-roaming',
    });

    const tombs = await session.getMap('tombs');
    const nodes = encounterNodesFromMap(tombs).filter(
      (node) => node.appearanceId === chest.id,
    );
    expect(nodes.length).toBeGreaterThan(0);
    const entries = { 'sp-0999': await session.getWildEntry('sp-0999') };
    const input = {
      mapId: tombs.id,
      nodes,
      appearances: { [chest.id]: chest },
      entries,
      timePhase: 'night' as const,
      weather: 'clear',
    };
    const first = resolveVisibleSpawns(input);
    expect(first.spawns.length).toBeGreaterThan(0);
    const defeated = first.spawns[0]!;
    const afterDefeat = defeatVisibleSpawn(first, defeated.spawnId);
    expect(afterDefeat.spawns.some((s) => s.spawnId === defeated.spawnId)).toBe(
      false,
    );
    const refreshed = resolveVisibleSpawns(input);
    expect(
      refreshed.spawns.some((s) => s.spawnId === defeated.spawnId),
    ).toBe(true);

    await expect(session.getItemEconomyRow('gimmighoul-coin')).resolves.toMatchObject({
      obtainable: true,
      perSaveLimit: 999,
      sold: false,
      source: expect.stringContaining('Gimmighoul Chest defeat/capture'),
    });
  });

  it('grants 100 coins per Chest while capping at the per-save 999 limit', () => {
    const base = buildSaveFixture(production);
    expect(isGimmighoulChest('gimmighoul', 'gimmighoul')).toBe(true);
    expect(isGimmighoulChest('gimmighoul', 'gimmighoul-roaming')).toBe(false);
    expect(ownedItemCount(base, 'gimmighoul-coin')).toBe(0);

    let snapshot = base;
    const grants: number[] = [];
    for (let chest = 0; chest < 10; chest += 1) {
      grants.push(gimmighoulChestCoinGrant(snapshot, game));
      snapshot = grantGimmighoulChestCoins(snapshot, game);
    }
    expect(grants).toEqual([100, 100, 100, 100, 100, 100, 100, 100, 100, 99]);
    expect(ownedItemCount(snapshot, 'gimmighoul-coin')).toBe(999);
    expect(validateSaveSnapshot(snapshot, production.facts)).toEqual([]);
    expect(gimmighoulChestCoinGrant(snapshot, game)).toBe(0);
    expect(grantGimmighoulChestCoins(snapshot, game)).toBe(snapshot);
  });
});

describe('accepted Own Tempo Rockruff route', () => {
  it('keeps Rockruff as one form with Own Tempo admitted only as a hidden ability slot', async () => {
    const forms = await session.listForms();
    expect(
      forms.filter((form) => form.speciesId === 'rockruff').map((form) => form.key),
    ).toEqual(['rockruff']);
    expect(game.progression.forms['rockruff']?.abilitySlots).toEqual([
      { slot: 1, abilityId: 'keen-eye', hidden: false },
      { slot: 2, abilityId: 'vital-spirit', hidden: false },
      { slot: 3, abilityId: 'steadfast', hidden: true },
      { slot: 4, abilityId: 'own-tempo', hidden: true },
    ]);
  });

  it('guarantees Own Tempo on the fixed dusk primary appearance and admits the individual in battle and capture', async () => {
    const primary = await session.getZoneAppearance(
      'sp-0744-spireward-range-primary',
    );
    expect(primary).toMatchObject({
      entryId: 'sp-0744',
      zoneId: 'spireward',
      habitatId: 'mountain_highlands_canyon_badlands',
      timeGate: 'dusk',
      abilityGuarantee: 'own-tempo',
      placement: 'primary',
    });
    const secondary = await session.getZoneAppearance(
      'sp-0744-skyreach-spires-secondary',
    );
    expect(secondary.abilityGuarantee).toBeUndefined();

    const crown = await session.getMap('crown');
    expect(
      encounterNodesFromMap(crown).some(
        (node) => node.appearanceId === primary.id,
      ),
    ).toBe(true);
    const cloudspire = await session.getMap('cloudspire');
    expect(
      encounterNodesFromMap(cloudspire).some(
        (node) => node.appearanceId === secondary.id,
      ),
    ).toBe(true);

    const base = buildSaveFixture(production);
    const init = buildWildBattleInit({
      battleId: 'battle-rockruff-own-tempo',
      save: base,
      encounter: {
        spawn: {
          spawnId: 'sp-0744-spireward-range-primary-node-1',
          speciesId: 'rockruff',
          formKey: 'rockruff',
          level: 40,
        },
        abilityGuarantee: primary.abilityGuarantee,
      },
      game,
      content: battleContent,
    });
    expect(init).not.toBeNull();
    const created = createBattle(init!, battleContent, constantRng(1));
    const opponent = created.state.opponent.party[0]!;
    expect(opponent.abilityId).toBe('own-tempo');

    const draft = createCapturedInstanceDraft({
      instanceId: 'rockruff-own-tempo',
      combatant: opponent,
      content: game.progression,
      nickname: null,
    });
    const acquired = acquire(
      base,
      { kind: 'capture', instance: draft },
      game,
    );
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    expect(validateSaveSnapshot(acquired.snapshot, production.facts)).toEqual([]);
    const captured = acquired.snapshot.party.instances.find(
      (instance) => instance.id === 'rockruff-own-tempo',
    );
    expect(captured?.abilityId).toBe('own-tempo');

    const offers = computePostBattleEvolutionOffers({
      snapshot: acquired.snapshot,
      outcome: victoryOutcome({ playerParticipants: ['rockruff-own-tempo'] }),
      content: game,
      context: { timePhase: 'dusk', zoneId: 'spireward' },
    });
    const dusk = offers.find((offer) => offer.instanceId === 'rockruff-own-tempo');
    expect(dusk?.options.map((option) => option.targetFormKey)).toContain(
      'lycanroc-dusk',
    );

    const normalInit = buildWildBattleInit({
      battleId: 'battle-rockruff-normal',
      save: base,
      encounter: {
        spawn: {
          spawnId: 'sp-0744-skyreach-spires-secondary-node-1',
          speciesId: 'rockruff',
          formKey: 'rockruff',
          level: 48,
        },
      },
      game,
      content: battleContent,
    });
    expect(normalInit).not.toBeNull();
    const normal = createBattle(normalInit!, battleContent, constantRng(1));
    expect(normal.state.opponent.party[0]!.abilityId).toBe('keen-eye');
  });
});

describe('accepted Kingambit opponents', () => {
  it('fields three Bisharp on the unconditional Deepreach Duelist and meets the Kingambit condition', async () => {
    const trainers = await loadTrainerCatalog(session);
    expect(
      trainers.rosters['duelist/T4/base']?.rows.map((row) => row.speciesId),
    ).toEqual(['bisharp', 'bisharp', 'bisharp']);
    expect(
      trainers.rosters['duelist/T4/rematch']?.rows.map((row) => row.speciesId),
    ).toEqual(['bisharp', 'bisharp', 'bisharp', 'hawlucha']);
    expect(trainers.placements['deepreach-duelist-1']).toMatchObject({
      zoneId: 'deepreach',
      subAreaId: 'sealed-ruin',
      objectId: 'deepreach-duelist-1',
      trainerClassId: 'duelist',
      tier: 'T4',
    });

    const map = await session.getMap('sealed-ruin');
    expect(map.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'deepreach-duelist-1',
        interactionId: 'deepreach-duelist-1-battle',
      }),
    );
    expect(map.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'sealed-ruin-waypoint',
        siteKind: 'waypoint',
      }),
    );
    const interaction = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'deepreach-duelist-1-battle',
      interactionSchema,
    );
    expect(interaction).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'deepreach-duelist-1',
        site: { zoneId: 'deepreach', subAreaId: 'sealed-ruin' },
      },
      event: 'interact',
      handlerId: 'world.trainer',
    });
    expect(interaction.condition).toBeUndefined();

    const base = buildSaveFixture(production);
    const selection = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: base,
      placementId: 'deepreach-duelist-1',
      classId: 'duelist',
      tier: 'T4',
      zoneBandHigh: 64,
    });
    expect(selection).not.toBeNull();
    if (selection === null) return;
    expect(selection.variant).toBe('base');
    expect(selection.level).toBe(62);
    expect(selection.roster.rows.map((row) => row.speciesId)).toEqual([
      'bisharp',
      'bisharp',
      'bisharp',
    ]);

    const bisharp = instanceFor(game, 'bisharp-lead', 'bisharp', 52);
    const snapshot = caught(
      replaceSaveBody(base, { party: { instances: [bisharp] } }),
      'bisharp',
    );
    const outcome = victoryOutcome({
      highestOpponentLevel: selection.level,
      defeatedOpponents: selection.roster.rows.map((row, index) => ({
        instanceId: `duelist-bisharp-${index}`,
        speciesId: row.speciesId,
        formKey: row.speciesId,
        level: selection.level,
        baseExperience: 0,
      })),
    });
    const offers = computePostBattleEvolutionOffers({
      snapshot,
      outcome,
      content: game,
      context: {
        zoneId: 'deepreach',
        battle: { defeatedSpeciesCounts: { bisharp: 3 } },
      },
    });
    expect(
      offers
        .find((offer) => offer.instanceId === 'bisharp-lead')
        ?.options.map((option) => option.targetFormKey),
    ).toContain('kingambit');
  });
});
