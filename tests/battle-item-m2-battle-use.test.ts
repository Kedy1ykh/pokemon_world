import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_REGISTRY,
  ITEM_HANDLER_DECLARATIONS,
  ITEM_HANDLER_IMPLEMENTATIONS,
  createBattle,
  resolveTurn,
  transcriptMessages,
  type BattleCombatantInit,
  type BattleEvent,
  type BattleState,
  type ItemRecord,
} from '@pokeworld/core';
import {
  REAL_ITEMS,
  buildBattleContent,
  constantRng,
  makeBattleInit,
  makeCombatant,
  makeSide,
  singleBattle,
} from './support/battle-fixtures';

const ASSIGNED_ITEM_IDS = [
  'elixir',
  'ether',
  'full-heal',
  'full-restore',
  'hyper-potion',
  'max-elixir',
  'max-ether',
  'max-potion',
  'max-revive',
  'revive',
] as const;

const ASSIGNED_ITEM_SET: ReadonlySet<string> = new Set(ASSIGNED_ITEM_IDS);
const ASSIGNED_ITEMS: readonly ItemRecord[] = REAL_ITEMS.filter((item) =>
  ASSIGNED_ITEM_SET.has(item.id),
);

const ITEM_NAMES: Readonly<Record<string, string>> = Object.fromEntries(
  ASSIGNED_ITEMS.map((item) => [item.id, item.name]),
);

const CONTENT = buildBattleContent({ items: ASSIGNED_ITEMS });

function activeOf(state: BattleState, side: 'player' | 'opponent' = 'player') {
  const sideState = state[side];
  return sideState.party[sideState.activeIndex]!;
}

function eventOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }> | undefined {
  return events.find(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

function createState(init: Parameters<typeof createBattle>[0]) {
  return createBattle(init, CONTENT, constantRng(1)).state;
}

function singleState(
  options: {
    playerHp?: number;
    playerStatus?: 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz';
    playerLevel?: number;
    playerMoves?: readonly string[];
    playerExtra?: Parameters<typeof singleBattle>[0]['playerExtra'];
  } = {},
) {
  return createState(
    singleBattle({
      ...(options.playerLevel === undefined
        ? {}
        : { playerLevel: options.playerLevel }),
      ...(options.playerHp === undefined ? {} : { playerHp: options.playerHp }),
      ...(options.playerMoves === undefined
        ? {}
        : { playerMoves: options.playerMoves }),
      playerExtra: {
        ...(options.playerStatus === undefined
          ? {}
          : { status: options.playerStatus }),
        ...(options.playerExtra ?? {}),
      },
    }),
  );
}

function partyState(party: readonly BattleCombatantInit[]) {
  return createState(
    makeBattleInit({
      player: makeSide(party, { activeIndex: 0 }),
      opponent: makeSide([
        makeCombatant({ instanceId: 'opponent-1', speciesId: 'test-normal' }),
      ]),
    }),
  );
}

function useBagItem(
  state: BattleState,
  itemId: string,
  targetPartyIndex?: number,
) {
  return resolveTurn(
    state,
    {
      player: {
        type: 'item',
        itemId,
        ...(targetPartyIndex === undefined ? {} : { targetPartyIndex }),
      },
      opponent: { type: 'none' },
    },
    CONTENT,
    constantRng(1),
  );
}

describe('battle-use item registration', () => {
  it('declares and implements every assigned id with Battle Bag hooks', () => {
    for (const handlerId of ASSIGNED_ITEM_IDS) {
      expect(ITEM_HANDLER_IMPLEMENTATIONS, handlerId).toContain(handlerId);
      expect(ITEM_HANDLER_DECLARATIONS, handlerId).toContainEqual({
        kind: 'item',
        handlerId,
        milestone: 'M2',
      });
      const implementation = BATTLE_HANDLER_REGISTRY.get('item', handlerId);
      expect(implementation, handlerId).toBeDefined();
      expect(implementation?.kind, handlerId).toBe('item');
      expect(implementation?.hooks['use-item'], handlerId).toBeDefined();
      expect(
        implementation?.hooks['check-item-use'],
        handlerId,
      ).toBeDefined();
    }
  });
});

describe('battle-use HP healing items', () => {
  it('Hyper Potion restores 120 HP and reports the healed amount', () => {
    const maxHp = activeOf(singleState({ playerHp: 1, playerLevel: 100 }))
      .maxHp;
    const state = singleState({
      playerHp: maxHp - 130,
      playerLevel: 100,
    });
    const result = useBagItem(state, 'hyper-potion', 0);
    expect(activeOf(result.state).hp).toBe(maxHp - 10);
    expect(result.state.turn).toBe(1);
    expect(eventOf(result.events, 'heal')).toMatchObject({
      side: 'player',
      source: 'item',
      amount: 120,
    });
    expect(eventOf(result.events, 'bag-item-used')).toMatchObject({
      itemId: 'hyper-potion',
      itemName: 'Hyper Potion',
      targetPartyIndex: 0,
      consumed: true,
      message: 'Test Normal used the Hyper Potion!',
    });
    expect(transcriptMessages(result.events)).toContain(
      "Test Normal's HP was restored by 120 points.",
    );
  });

  it('Max Potion restores the target to full HP', () => {
    const state = singleState({ playerHp: 1, playerLevel: 100 });
    const maxHp = activeOf(state).maxHp;
    const result = useBagItem(state, 'max-potion', 0);
    expect(activeOf(result.state).hp).toBe(maxHp);
    expect(eventOf(result.events, 'heal')?.amount).toBe(maxHp - 1);
    expect(eventOf(result.events, 'bag-item-used')?.consumed).toBe(true);
    expect(transcriptMessages(result.events)).toContain(
      `Test Normal's HP was restored by ${maxHp - 1} points.`,
    );
  });

  it('does not use an HP healing item at full HP', () => {
    for (const itemId of ['hyper-potion', 'max-potion']) {
      const state = singleState();
      const result = useBagItem(state, itemId, 0);
      expect(result.state.turn, itemId).toBe(0);
      expect(eventOf(result.events, 'bag-item-used'), itemId).toBeUndefined();
      expect(transcriptMessages(result.events)).toEqual([
        "It won't have any effect.",
      ]);
    }
  });

  it('does not heal a fainted party member', () => {
    const state = partyState([
      makeCombatant({ instanceId: 'player-1', speciesId: 'test-normal' }),
      makeCombatant({
        instanceId: 'player-2',
        speciesId: 'test-normal',
        currentHp: 0,
      }),
    ]);
    const result = useBagItem(state, 'max-potion', 1);
    expect(result.state.turn).toBe(0);
    expect(result.state.player.party[1]!.hp).toBe(0);
    expect(eventOf(result.events, 'bag-item-used')).toBeUndefined();
  });

  it('heals the selected bench target instead of the active Pokémon', () => {
    const state = partyState([
      makeCombatant({
        instanceId: 'player-1',
        speciesId: 'test-normal',
        currentHp: 100,
      }),
      makeCombatant({
        instanceId: 'player-2',
        speciesId: 'test-normal',
        currentHp: 10,
      }),
    ]);
    const benchMaxHp = state.player.party[1]!.maxHp;
    const result = useBagItem(state, 'hyper-potion', 1);
    expect(result.state.player.party[0]!.hp).toBe(100);
    expect(result.state.player.party[1]!.hp).toBe(
      Math.min(benchMaxHp, 10 + 120),
    );
    expect(eventOf(result.events, 'bag-item-used')?.targetPartyIndex).toBe(1);
  });
});

describe('battle-use status healing items', () => {
  it('Full Restore heals HP and cures the status', () => {
    const state = singleState({
      playerHp: 1,
      playerStatus: 'brn',
      playerLevel: 100,
    });
    const maxHp = activeOf(state).maxHp;
    const result = useBagItem(state, 'full-restore', 0);
    expect(activeOf(result.state).hp).toBe(maxHp);
    expect(activeOf(result.state).status).toBeNull();
    expect(eventOf(result.events, 'heal')?.source).toBe('item');
    expect(eventOf(result.events, 'status-cured')).toMatchObject({
      side: 'player',
      status: 'brn',
      message: "Test Normal's burn was cured!",
    });
    expect(eventOf(result.events, 'bag-item-used')?.consumed).toBe(true);
    expect(transcriptMessages(result.events)).toEqual(
      expect.arrayContaining([
        "Test Normal's burn was cured!",
        "Test Normal's HP was restored by " +
          `${maxHp - 1} ` +
          'points.',
      ]),
    );
  });

  it('Full Restore cures a status even at full HP', () => {
    const state = singleState({ playerStatus: 'par' });
    const maxHp = activeOf(state).maxHp;
    const result = useBagItem(state, 'full-restore', 0);
    expect(activeOf(result.state).hp).toBe(maxHp);
    expect(activeOf(result.state).status).toBeNull();
    expect(eventOf(result.events, 'heal')).toBeUndefined();
    expect(eventOf(result.events, 'status-cured')?.status).toBe('par');
    expect(eventOf(result.events, 'bag-item-used')?.consumed).toBe(true);
  });

  it('Full Restore has no effect on a healthy, full-HP target', () => {
    const state = singleState();
    const result = useBagItem(state, 'full-restore', 0);
    expect(result.state.turn).toBe(0);
    expect(eventOf(result.events, 'bag-item-used')).toBeUndefined();
    expect(transcriptMessages(result.events)).toEqual([
      "It won't have any effect.",
    ]);
  });

  it('Full Heal cures any status without touching HP', () => {
    for (const status of ['psn', 'tox', 'slp', 'frz'] as const) {
      const state = singleState({ playerHp: 50, playerStatus: status });
      const result = useBagItem(state, 'full-heal', 0);
      expect(activeOf(result.state).hp, status).toBe(50);
      expect(activeOf(result.state).status, status).toBeNull();
      expect(eventOf(result.events, 'status-cured')?.status, status).toBe(
        status,
      );
      expect(eventOf(result.events, 'bag-item-used')?.consumed, status).toBe(
        true,
      );
    }
  });

  it('Full Heal has no effect without a status', () => {
    const state = singleState({ playerHp: 50 });
    const result = useBagItem(state, 'full-heal', 0);
    expect(result.state.turn).toBe(0);
    expect(eventOf(result.events, 'bag-item-used')).toBeUndefined();
    expect(transcriptMessages(result.events)).toEqual([
      "It won't have any effect.",
    ]);
  });

  it('does not use Full Restore or Full Heal on a fainted party member', () => {
    for (const itemId of ['full-restore', 'full-heal'] as const) {
      const state = partyState([
        makeCombatant({ instanceId: 'player-1', speciesId: 'test-normal' }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-normal',
          currentHp: 0,
        }),
      ]);
      const result = useBagItem(state, itemId, 1);
      expect(result.state.turn, itemId).toBe(0);
      expect(result.state.player.party[1]!.hp, itemId).toBe(0);
      expect(result.state.player.party[1]!.fainted, itemId).toBe(true);
      expect(eventOf(result.events, 'bag-item-used'), itemId).toBeUndefined();
    }
  });
});

describe('battle-use revive items', () => {
  it('Revive revives a fainted party member at half HP', () => {
    const state = partyState([
      makeCombatant({ instanceId: 'player-1', speciesId: 'test-normal' }),
      makeCombatant({
        instanceId: 'player-2',
        speciesId: 'test-normal',
        currentHp: 0,
      }),
    ]);
    const revivedMaxHp = state.player.party[1]!.maxHp;
    const expectedHp = Math.max(1, Math.floor(revivedMaxHp / 2));
    const result = useBagItem(state, 'revive', 1);
    const revived = result.state.player.party[1]!;
    expect(revived.fainted).toBe(false);
    expect(revived.hp).toBe(expectedHp);
    expect(result.state.player.party[0]!.hp).toBe(
      result.state.player.party[0]!.maxHp,
    );
    expect(eventOf(result.events, 'heal')).toMatchObject({
      side: 'player',
      source: 'item',
      amount: expectedHp,
    });
    expect(eventOf(result.events, 'bag-item-used')).toMatchObject({
      itemId: 'revive',
      itemName: 'Revive',
      targetPartyIndex: 1,
      consumed: true,
      message: 'Test Normal used the Revive!',
    });
    expect(transcriptMessages(result.events)).toContain(
      'Test Normal was revived!',
    );
  });

  it('Max Revive revives a fainted party member to full HP', () => {
    const state = partyState([
      makeCombatant({ instanceId: 'player-1', speciesId: 'test-normal' }),
      makeCombatant({
        instanceId: 'player-2',
        speciesId: 'test-normal',
        currentHp: 0,
      }),
    ]);
    const revivedMaxHp = state.player.party[1]!.maxHp;
    const result = useBagItem(state, 'max-revive', 1);
    const revived = result.state.player.party[1]!;
    expect(revived.fainted).toBe(false);
    expect(revived.hp).toBe(revivedMaxHp);
    expect(eventOf(result.events, 'bag-item-used')).toMatchObject({
      itemId: 'max-revive',
      itemName: 'Max Revive',
      consumed: true,
    });
    expect(transcriptMessages(result.events)).toContain(
      'Test Normal was revived!',
    );
  });

  it('does not use Revive or Max Revive on a conscious target', () => {
    for (const itemId of ['revive', 'max-revive'] as const) {
      const state = singleState({ playerHp: 1 });
      const result = useBagItem(state, itemId, 0);
      expect(result.state.turn, itemId).toBe(0);
      expect(activeOf(result.state).hp, itemId).toBe(1);
      expect(activeOf(result.state).fainted, itemId).toBe(false);
      expect(eventOf(result.events, 'bag-item-used'), itemId).toBeUndefined();
      expect(transcriptMessages(result.events)).toEqual([
        "It won't have any effect.",
      ]);
    }
  });
});

function ppState(
  moves: readonly { moveId: string; pp: number; maxPp?: number }[],
) {
  return partyState([
    makeCombatant({
      instanceId: 'player-1',
      speciesId: 'test-normal',
      moves,
    }),
  ]);
}

describe('battle-use PP restoring items', () => {
  const missingPp = [
    { moveId: 'test-tackle', pp: 20, maxPp: 20 },
    { moveId: 'test-fire-blast', pp: 5, maxPp: 20 },
    { moveId: 'test-quick', pp: 3, maxPp: 20 },
  ] as const;

  it('Ether restores 10 PP to the first move below maximum PP', () => {
    const result = useBagItem(ppState(missingPp), 'ether', 0);
    expect(result.state.player.party[0]!.moves).toEqual([
      { moveId: 'test-tackle', pp: 20, maxPp: 20 },
      { moveId: 'test-fire-blast', pp: 15, maxPp: 20 },
      { moveId: 'test-quick', pp: 3, maxPp: 20 },
    ]);
    expect(result.state.turn).toBe(1);
    expect(eventOf(result.events, 'bag-item-used')).toMatchObject({
      itemId: 'ether',
      itemName: 'Ether',
      targetPartyIndex: 0,
      consumed: true,
      message: 'Test Normal used the Ether!',
    });
    expect(transcriptMessages(result.events)).toContain(
      "Test Normal's Test Fire Blast PP was restored!",
    );
  });

  it('Max Ether fills the first move below maximum PP', () => {
    const result = useBagItem(ppState(missingPp), 'max-ether', 0);
    expect(result.state.player.party[0]!.moves).toEqual([
      { moveId: 'test-tackle', pp: 20, maxPp: 20 },
      { moveId: 'test-fire-blast', pp: 20, maxPp: 20 },
      { moveId: 'test-quick', pp: 3, maxPp: 20 },
    ]);
    expect(eventOf(result.events, 'bag-item-used')?.consumed).toBe(true);
  });

  it('Elixir restores 10 PP to every move and caps at maximum PP', () => {
    const result = useBagItem(
      ppState([
        { moveId: 'test-tackle', pp: 5, maxPp: 20 },
        { moveId: 'test-quick', pp: 15, maxPp: 20 },
        { moveId: 'test-fire-blast', pp: 20, maxPp: 20 },
      ]),
      'elixir',
      0,
    );
    expect(result.state.player.party[0]!.moves).toEqual([
      { moveId: 'test-tackle', pp: 15, maxPp: 20 },
      { moveId: 'test-quick', pp: 20, maxPp: 20 },
      { moveId: 'test-fire-blast', pp: 20, maxPp: 20 },
    ]);
    expect(result.state.turn).toBe(1);
    expect(eventOf(result.events, 'bag-item-used')?.message).toBe(
      'Test Normal used the Elixir!',
    );
    expect(transcriptMessages(result.events)).toContain(
      "Test Normal's PP was restored!",
    );
  });

  it('Max Elixir restores every move to maximum PP', () => {
    const result = useBagItem(
      ppState([
        { moveId: 'test-tackle', pp: 0, maxPp: 20 },
        { moveId: 'test-quick', pp: 9, maxPp: 20 },
      ]),
      'max-elixir',
      0,
    );
    expect(result.state.player.party[0]!.moves).toEqual([
      { moveId: 'test-tackle', pp: 20, maxPp: 20 },
      { moveId: 'test-quick', pp: 20, maxPp: 20 },
    ]);
  });

  it('has no effect when every move is already at maximum PP', () => {
    for (const itemId of [
      'ether',
      'max-ether',
      'elixir',
      'max-elixir',
    ] as const) {
      const state = ppState([{ moveId: 'test-tackle', pp: 20, maxPp: 20 }]);
      const result = useBagItem(state, itemId, 0);
      expect(result.state.turn, itemId).toBe(0);
      expect(eventOf(result.events, 'bag-item-used'), itemId).toBeUndefined();
      expect(transcriptMessages(result.events)).toEqual([
        "It won't have any effect.",
      ]);
    }
  });

  it('does not restore PP for a fainted party member', () => {
    const state = partyState([
      makeCombatant({ instanceId: 'player-1', speciesId: 'test-normal' }),
      makeCombatant({
        instanceId: 'player-2',
        speciesId: 'test-normal',
        currentHp: 0,
        moves: [{ moveId: 'test-tackle', pp: 0, maxPp: 20 }],
      }),
    ]);
    for (const itemId of [
      'ether',
      'max-ether',
      'elixir',
      'max-elixir',
    ] as const) {
      const result = useBagItem(state, itemId, 1);
      expect(result.state.turn, itemId).toBe(0);
      expect(result.state.player.party[1]!.moves[0]!.pp, itemId).toBe(0);
      expect(eventOf(result.events, 'bag-item-used'), itemId).toBeUndefined();
    }
  });

  it('restores PP for the selected bench party member', () => {
    const state = partyState([
      makeCombatant({
        instanceId: 'player-1',
        speciesId: 'test-normal',
        moves: [{ moveId: 'test-tackle', pp: 0, maxPp: 20 }],
      }),
      makeCombatant({
        instanceId: 'player-2',
        speciesId: 'test-normal',
        moves: [{ moveId: 'test-quick', pp: 2, maxPp: 20 }],
      }),
    ]);
    const result = useBagItem(state, 'max-ether', 1);
    expect(result.state.player.party[0]!.moves[0]!.pp).toBe(0);
    expect(result.state.player.party[1]!.moves[0]!.pp).toBe(20);
    expect(eventOf(result.events, 'bag-item-used')?.targetPartyIndex).toBe(1);
  });
});

describe('battle-use item transcript names', () => {
  it('uses the canonical item names in the bag-use line', () => {
    expect(ITEM_NAMES['full-heal']).toBe('Full Heal');
    expect(ITEM_NAMES['max-revive']).toBe('Max Revive');
  });
});
