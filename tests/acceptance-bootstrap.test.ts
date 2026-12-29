import { describe, expect, it } from 'vitest';
import {
  FIELD_ABILITY_IDS,
  defaultMoveSlotsForLevel,
  experienceForLevel,
  maxHpForInstance,
  replaceSaveBody,
  validateSaveSnapshot,
  type WorldIndexRecord,
} from '@pokeworld/core';
import {
  applyBootstrapLoadout,
  bootstrapAccessFromWorld,
} from '@pokeworld/application/acceptance';
import { testCommittedSnapshot, testPendingSnapshot } from './support/snapshots';
import { testGameContent, gameInstance } from './support/game-content';

const ACCESS = {
  waypointIds: ['waypoint-b', 'waypoint-a'],
  fieldAbilityIds: [...FIELD_ABILITY_IDS],
};

function committed() {
  const game = testGameContent();
  const snapshot = testCommittedSnapshot();
  return { game, snapshot };
}

describe('acceptance bootstrap loadout', () => {
  it('prepares the starter loadout and access state without touching caught/form/unique/quest state', () => {
    const { game, snapshot } = committed();
    const result = applyBootstrapLoadout(
      snapshot,
      {
        level: 100,
        money: 123456,
        items: [
          { itemId: 'poke-ball', quantity: 20 },
          { itemId: 'potion', quantity: 5 },
        ],
      },
      game,
      ACCESS,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bootstrapped = result.snapshot;

    expect(Object.keys(bootstrapped).sort()).toEqual(
      Object.keys(snapshot).sort(),
    );
    expect(bootstrapped.dexRecords).toEqual(snapshot.dexRecords);
    expect(bootstrapped.uniqueSlots).toEqual(snapshot.uniqueSlots);
    expect(bootstrapped.quests).toEqual(snapshot.quests);
    expect(bootstrapped.flags).toEqual(snapshot.flags);
    expect(bootstrapped.completion).toEqual(snapshot.completion);
    expect(bootstrapped.starterRoll).toEqual(snapshot.starterRoll);
    expect(bootstrapped.chosenStarter).toEqual(snapshot.chosenStarter);
    expect(bootstrapped.rivalStarter).toEqual(snapshot.rivalStarter);
    expect(bootstrapped.pins).toEqual(snapshot.pins);
    expect(bootstrapped.location).toEqual(snapshot.location);
    expect(bootstrapped.boxes).toEqual(snapshot.boxes);

    const before = snapshot.party.instances[0]!;
    const starter = bootstrapped.party.instances[0]!;
    expect(bootstrapped.party.instances).toHaveLength(1);
    expect(starter.id).toBe(before.id);
    expect(starter.speciesId).toBe(before.speciesId);
    expect(starter.formKey).toBe(before.formKey);
    expect(starter.abilityId).toBe(before.abilityId);
    expect(starter.nature).toBe(before.nature);
    expect(starter.gender).toBe(before.gender);
    expect(starter.friendship).toBe(before.friendship);
    expect(starter.level).toBe(100);
    expect(starter.experience).toBe(
      experienceForLevel(
        game.progression.species[starter.speciesId]!.growthRate,
        100,
      ),
    );
    const form = game.progression.forms[starter.formKey]!;
    expect(starter.moves).toEqual(
      defaultMoveSlotsForLevel(game.progression, form, starter.gender, 100),
    );
    expect(starter.currentHp).toBe(maxHpForInstance(starter, game.progression));

    expect(bootstrapped.player.money).toBe(123456);
    expect(bootstrapped.bag.items).toEqual(
      expect.arrayContaining([
        { itemId: 'poke-ball', quantity: 20 },
        { itemId: 'potion', quantity: 5 },
      ]),
    );
    expect(bootstrapped.world.fieldAbilities).toEqual(
      [...FIELD_ABILITY_IDS].sort(),
    );
    expect(bootstrapped.world.discoveredWaypoints).toEqual([
      'waypoint-a',
      'waypoint-b',
    ]);
    expect(validateSaveSnapshot(bootstrapped, game.save)).toEqual([]);
    // The original snapshot is not mutated.
    expect(snapshot.party.instances[0]!.level).toBe(5);
    expect(snapshot.player.money).toBe(3000);
  });

  it('keeps ordinary stock and the wallet unchanged when omitted and merges access', () => {
    const { game, snapshot } = committed();
    const withAccess = replaceSaveBody(snapshot, {
      world: {
        ...snapshot.world,
        discoveredWaypoints: ['waypoint-z'],
        fieldAbilities: ['bike-dash'],
      },
    });
    const result = applyBootstrapLoadout(
      withAccess,
      { level: 50 },
      game,
      ACCESS,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.player).toEqual(withAccess.player);
    expect(result.snapshot.bag).toEqual(withAccess.bag);
    expect(result.snapshot.party.instances[0]!.level).toBe(50);
    expect(result.snapshot.world.discoveredWaypoints).toEqual([
      'waypoint-a',
      'waypoint-b',
      'waypoint-z',
    ]);
    expect(result.snapshot.world.fieldAbilities).toEqual(
      [...FIELD_ABILITY_IDS].sort(),
    );
  });

  it('refuses starter-pending saves and saves owning more than the one starter', () => {
    const { game, snapshot } = committed();
    const pending = testPendingSnapshot();
    expect(
      applyBootstrapLoadout(pending, {}, game, ACCESS),
    ).toMatchObject({ ok: false, code: 'starter-required' });

    const extra = gameInstance(game, { id: 'pokemon-2', speciesId: 'species-b' });
    const withExtra = replaceSaveBody(snapshot, {
      party: { instances: [...snapshot.party.instances, extra] },
    });
    expect(
      applyBootstrapLoadout(withExtra, {}, game, ACCESS),
    ).toMatchObject({ ok: false, code: 'unexpected-ownership' });

    const withBox = replaceSaveBody(snapshot, {
      boxes: {
        boxes: [{ id: 'box-1', name: 'Box 1', instances: [extra] }],
      },
    });
    expect(
      applyBootstrapLoadout(withBox, {}, game, ACCESS),
    ).toMatchObject({ ok: false, code: 'unexpected-ownership' });
  });

  it('refuses the loadout outright once the bridge is in the completion phase', () => {
    const { game, snapshot } = committed();
    expect(
      applyBootstrapLoadout(snapshot, {}, game, ACCESS, {
        phase: 'completion',
      }),
    ).toMatchObject({ ok: false, code: 'completion-phase' });
  });

  it('refuses invalid levels, wallets, quantities, unknown items, and limited items', () => {
    const { game, snapshot } = committed();
    const cases: {
      request: Parameters<typeof applyBootstrapLoadout>[1];
      code: string;
    }[] = [
      { request: { level: 0 }, code: 'invalid-level' },
      { request: { level: 101 }, code: 'invalid-level' },
      { request: { level: 5.5 }, code: 'invalid-level' },
      { request: { money: -1 }, code: 'invalid-money' },
      { request: { money: 1.5 }, code: 'invalid-money' },
      {
        request: { items: [{ itemId: 'poke-ball', quantity: 0 }] },
        code: 'invalid-quantity',
      },
      {
        request: { items: [{ itemId: 'not-an-item', quantity: 1 }] },
        code: 'unknown-item',
      },
      {
        request: { items: [{ itemId: 'master-ball', quantity: 1 }] },
        code: 'limited-item',
      },
    ];
    for (const entry of cases) {
      expect(applyBootstrapLoadout(snapshot, entry.request, game, ACCESS)).toMatchObject(
        { ok: false, code: entry.code },
      );
    }
    // A refused loadout never grants the limited item or changes the save.
    expect(snapshot.bag.items.some((stack) => stack.itemId === 'master-ball')).toBe(
      false,
    );
  });

  it('derives waypoints and the four field abilities from the world index', () => {
    const access = bootstrapAccessFromWorld({
      worldIndexByMapId: {
        'map-a': {
          sites: [
            { id: 'wp-b', category: 'waypoint' },
            { id: 'poi-a', category: 'poi' },
            { id: 'wp-a', category: 'waypoint' },
          ],
        },
        'map-b': {
          sites: [
            { id: 'wp-a', category: 'waypoint' },
            { id: 'heal-a', category: 'healing' },
          ],
        },
      } as unknown as Record<string, WorldIndexRecord>,
    });
    expect(access.waypointIds).toEqual(['wp-a', 'wp-b']);
    expect(access.fieldAbilityIds).toEqual([...FIELD_ABILITY_IDS]);
  });
});
