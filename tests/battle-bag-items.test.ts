import { describe, expect, it } from 'vitest';
import {
  BATTLE_ITEM_HANDLERS,
  createBattle,
  resolveTurn,
  serializeTranscript,
  transcriptMessages,
  type BattleContent,
  type BattleEvent,
  type BattleState,
  type ItemRecord,
  type MoveRecord,
} from '@pokeworld/core';
import {
  REAL_BALLS,
  STANDARD_MOVES,
  buildBattleContent,
  constantRng,
  makeBattleInit,
  makeCombatant,
  makeItem,
  makeSide,
  singleBattle,
} from './support/battle-fixtures';

const BAG_ITEM_NAMES: Readonly<Record<string, string>> = {
  antidote: 'Antidote',
  awakening: 'Awakening',
  'burn-heal': 'Burn Heal',
  'dire-hit': 'Dire Hit',
  'guard-spec': 'Guard Spec.',
  'ice-heal': 'Ice Heal',
  'paralyze-heal': 'Paralyze Heal',
  potion: 'Potion',
  'super-potion': 'Super Potion',
  'x-accuracy': 'X Accuracy',
  'x-attack': 'X Attack',
  'x-defense': 'X Defense',
  'x-sp-atk': 'X Sp. Atk',
  'x-sp-def': 'X Sp. Def',
  'x-speed': 'X Speed',
};

const BAG_ITEMS: readonly ItemRecord[] = Object.entries(BAG_ITEM_NAMES).map(
  ([id, name]) => makeItem({ id, name, consumable: true }),
);

function bagContent(moves: readonly MoveRecord[] = STANDARD_MOVES): BattleContent {
  return buildBattleContent({
    moves,
    items: [...REAL_BALLS, ...BAG_ITEMS],
    handlers: [...BATTLE_ITEM_HANDLERS],
  });
}

const CONTENT = bagContent();

function activeOf(state: BattleState, side: 'player' | 'opponent') {
  return state[side].party[state[side].activeIndex]!;
}

function useBagItem(
  state: BattleState,
  itemId: string,
  targetPartyIndex?: number,
  content: BattleContent = CONTENT,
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
    content,
    constantRng(1),
  );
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

function battleState(
  options: {
    playerHp?: number;
    playerStatus?: 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz';
    playerExtra?: Parameters<typeof singleBattle>[0]['playerExtra'];
    opponentMoves?: readonly string[];
    moves?: readonly MoveRecord[];
  } = {},
): BattleState {
  const content = options.moves === undefined ? CONTENT : bagContent(options.moves);
  return createBattle(
    singleBattle({
      playerHp: options.playerHp,
      playerExtra: {
        ...(options.playerStatus === undefined
          ? {}
          : { status: options.playerStatus }),
        ...(options.playerExtra ?? {}),
      },
      opponentMoves: options.opponentMoves,
    }),
    content,
    constantRng(1),
  ).state;
}

describe('battle bag healing items', () => {
  it('Potion restores 20 HP and narrates the use and effect lines', () => {
    const state = battleState({ playerHp: 50 });
    const result = useBagItem(state, 'potion', 0);
    expect(activeOf(result.state, 'player').hp).toBe(70);
    expect(result.state.turn).toBe(1);
    expect(eventOf(result.events, 'bag-item-used')).toMatchObject({
      itemId: 'potion',
      itemName: 'Potion',
      targetPartyIndex: 0,
      consumed: true,
      message: 'Test Normal used the Potion!',
    });
    expect(transcriptMessages(result.events)).toContain(
      "Test Normal's HP was restored by 20 points.",
    );
  });

  it('Super Potion restores 60 HP and caps the reported heal at missing HP', () => {
    const full = battleState();
    const maxHp = activeOf(full, 'player').maxHp;
    const state = battleState({ playerHp: maxHp - 10 });
    const result = useBagItem(state, 'super-potion', 0);
    expect(activeOf(result.state, 'player').hp).toBe(maxHp);
    expect(transcriptMessages(result.events)).toContain(
      "Test Normal's HP was restored by 10 points.",
    );
  });

  it('Potion with full HP has no effect before a turn starts', () => {
    const state = battleState();
    const result = useBagItem(state, 'potion', 0);
    expect(result.state.turn).toBe(0);
    expect(activeOf(result.state, 'player').hp).toBe(
      activeOf(state, 'player').maxHp,
    );
    expect(eventOf(result.events, 'bag-item-used')).toBeUndefined();
    expect(transcriptMessages(result.events)).toEqual([
      "It won't have any effect.",
    ]);
  });

  it('heals a targeted party member rather than the active one', () => {
    const content = CONTENT;
    const init = makeBattleInit({
      player: makeSide(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            currentHp: 50,
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            currentHp: 30,
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({ instanceId: 'opponent-1', speciesId: 'test-normal' }),
      ]),
    });
    const state = createBattle(init, content, constantRng(1)).state;
    const result = useBagItem(state, 'potion', 1);
    expect(result.state.player.party[0]!.hp).toBe(50);
    expect(result.state.player.party[1]!.hp).toBe(50);
    expect(eventOf(result.events, 'bag-item-used')?.targetPartyIndex).toBe(1);
  });

  it('does not use a healing item on a fainted party member', () => {
    const init = makeBattleInit({
      player: makeSide(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            currentHp: 0,
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({ instanceId: 'opponent-1', speciesId: 'test-normal' }),
      ]),
    });
    const state = createBattle(init, CONTENT, constantRng(1)).state;
    const result = useBagItem(state, 'potion', 1);
    expect(result.state.turn).toBe(0);
    expect(result.state.player.party[1]!.hp).toBe(0);
    expect(eventOf(result.events, 'bag-item-used')).toBeUndefined();
    expect(transcriptMessages(result.events)).toEqual([
      "It won't have any effect.",
    ]);
  });
});

describe('battle bag status heals', () => {
  const cases: readonly {
    itemId: string;
    status: 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz';
    message: string;
  }[] = [
    { itemId: 'antidote', status: 'psn', message: 'Test Normal was cured of its poisoning!' },
    { itemId: 'antidote', status: 'tox', message: 'Test Normal was cured of its poisoning!' },
    { itemId: 'awakening', status: 'slp', message: 'Test Normal woke up!' },
    { itemId: 'burn-heal', status: 'brn', message: "Test Normal's burn was cured!" },
    { itemId: 'ice-heal', status: 'frz', message: 'Test Normal thawed out!' },
    { itemId: 'paralyze-heal', status: 'par', message: 'Test Normal was cured of paralysis!' },
  ];

  it.each(cases)('$itemId cures $status', ({ itemId, status, message }) => {
    const state = battleState({ playerStatus: status });
    const result = useBagItem(state, itemId, 0);
    expect(activeOf(result.state, 'player').status).toBeNull();
    expect(result.state.turn).toBe(1);
    expect(eventOf(result.events, 'bag-item-used')?.message).toBe(
      `Test Normal used the ${BAG_ITEM_NAMES[itemId]}!`,
    );
    expect(eventOf(result.events, 'bag-item-used')?.consumed).toBe(true);
    expect(transcriptMessages(result.events)).toContain(message);
  });

  it('does not consume a status heal that does not match the target status', () => {
    const state = battleState({ playerStatus: 'par' });
    const result = useBagItem(state, 'burn-heal', 0);
    expect(result.state.turn).toBe(0);
    expect(activeOf(result.state, 'player').status).toBe('par');
    expect(eventOf(result.events, 'bag-item-used')).toBeUndefined();
    expect(transcriptMessages(result.events)).toEqual([
      "It won't have any effect.",
    ]);
  });

  it('cures a benched party member selected by targetPartyIndex', () => {
    const init = makeBattleInit({
      player: makeSide(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            status: 'brn',
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            status: 'psn',
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({ instanceId: 'opponent-1', speciesId: 'test-normal' }),
      ]),
    });
    const state = createBattle(init, CONTENT, constantRng(1)).state;
    const result = useBagItem(state, 'antidote', 1);
    expect(result.state.player.party[0]!.status).toBe('brn');
    expect(result.state.player.party[1]!.status).toBeNull();
  });
});

describe('battle bag stat boost items', () => {
  const cases: readonly {
    itemId: string;
    stat: 'atk' | 'def' | 'spa' | 'spd' | 'spe' | 'accuracy';
    label: string;
  }[] = [
    { itemId: 'x-attack', stat: 'atk', label: 'Attack' },
    { itemId: 'x-defense', stat: 'def', label: 'Defense' },
    { itemId: 'x-sp-atk', stat: 'spa', label: 'Sp. Atk' },
    { itemId: 'x-sp-def', stat: 'spd', label: 'Sp. Def' },
    { itemId: 'x-speed', stat: 'spe', label: 'Speed' },
    { itemId: 'x-accuracy', stat: 'accuracy', label: 'accuracy' },
  ];

  it.each(cases)('$itemId raises $stat by one stage', ({ itemId, stat, label }) => {
    const state = battleState();
    const result = useBagItem(state, itemId, 0);
    expect(activeOf(result.state, 'player').statStages[stat]).toBe(1);
    expect(result.state.turn).toBe(1);
    expect(eventOf(result.events, 'bag-item-used')?.message).toBe(
      `Test Normal used the ${BAG_ITEM_NAMES[itemId]}!`,
    );
    expect(eventOf(result.events, 'bag-item-used')?.consumed).toBe(true);
    expect(transcriptMessages(result.events)).toContain(
      `Test Normal's ${label} rose!`,
    );
  });

  it.each(cases)('$itemId has no effect at the +6 stage cap', ({ itemId, stat }) => {
    const state = battleState({ playerExtra: { statStages: { [stat]: 6 } } });
    const result = useBagItem(state, itemId, 0);
    expect(result.state.turn).toBe(0);
    expect(activeOf(result.state, 'player').statStages[stat]).toBe(6);
    expect(eventOf(result.events, 'bag-item-used')).toBeUndefined();
    expect(transcriptMessages(result.events)).toEqual([
      "It won't have any effect.",
    ]);
  });

  it('raises the selected bench target, not the active Pokémon', () => {
    const init = makeBattleInit({
      player: makeSide(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({ instanceId: 'opponent-1', speciesId: 'test-normal' }),
      ]),
    });
    const state = createBattle(init, CONTENT, constantRng(1)).state;
    const result = useBagItem(state, 'x-attack', 1);
    expect(result.state.player.party[0]!.statStages.atk).toBe(0);
    expect(result.state.player.party[1]!.statStages.atk).toBe(1);
  });
});

describe('battle bag Dire Hit and Guard Spec', () => {
  it('Dire Hit raises the crit stage by two and shares the Focus Energy marker', () => {
    const state = battleState();
    const first = useBagItem(state, 'dire-hit', 0);
    expect(activeOf(first.state, 'player').critStage).toBe(2);
    expect(
      activeOf(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'focus-energy',
      ),
    ).toBe(true);
    expect(eventOf(first.events, 'bag-item-used')?.message).toBe(
      'Test Normal used the Dire Hit!',
    );
    expect(transcriptMessages(first.events)).toContain(
      'Test Normal is getting pumped!',
    );

    const second = useBagItem(first.state, 'dire-hit', 0);
    expect(second.state.turn).toBe(1);
    expect(activeOf(second.state, 'player').critStage).toBe(2);
    expect(eventOf(second.events, 'bag-item-used')).toBeUndefined();
    expect(transcriptMessages(second.events)).toEqual([
      "It won't have any effect.",
    ]);
  });

  it('Guard Spec protects the side from an opponent stat drop for five turns', () => {
    const state = battleState({ opponentMoves: ['test-growl'] });
    const first = resolveTurn(
      state,
      {
        player: { type: 'item', itemId: 'guard-spec', targetPartyIndex: 0 },
        opponent: { type: 'move', moveId: 'test-growl' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(activeOf(first.state, 'player').statStages.atk).toBe(0);
    expect(first.state.turn).toBe(1);
    const effect = first.state.player.effects.find(
      (entry) => entry.id === 'guard-spec',
    );
    expect(effect).toMatchObject({
      handlerId: 'guard-spec',
      handlerKind: 'item',
      turnsRemaining: 4,
    });
    expect(eventOf(first.events, 'bag-item-used')?.message).toBe(
      'Test Normal used the Guard Spec.!',
    );
    expect(transcriptMessages(first.events)).toEqual(
      expect.arrayContaining([
        'Test Normal used the Guard Spec.!',
        'The Guard Spec. protected the team from stat changes!',
        "Test Normal's stats were not lowered!",
      ]),
    );

    const repeated = useBagItem(first.state, 'guard-spec', 0);
    expect(repeated.state.turn).toBe(1);
    expect(eventOf(repeated.events, 'bag-item-used')).toBeUndefined();
    expect(transcriptMessages(repeated.events)).toEqual([
      "It won't have any effect.",
    ]);

    let current = first.state;
    const laterEvents: BattleEvent[] = [];
    for (let turn = 0; turn < 4; turn += 1) {
      const next = resolveTurn(
        current,
        { player: { type: 'none' }, opponent: { type: 'none' } },
        CONTENT,
        constantRng(1),
      );
      current = next.state;
      laterEvents.push(...next.events);
    }
    expect(
      current.player.effects.some((entry) => entry.id === 'guard-spec'),
    ).toBe(false);
    expect(transcriptMessages(laterEvents)).toContain(
      'The Guard Spec. wore off!',
    );
  });
});

describe('battle bag item determinism', () => {
  it('produces an identical seeded transcript for a sequence of bag uses', () => {
    const run = () => {
      let current = battleState({
        playerHp: 40,
        opponentMoves: ['test-growl'],
      });
      const events: BattleEvent[] = [];
      const actions: readonly { itemId: string; targetPartyIndex?: number }[] = [
        { itemId: 'potion', targetPartyIndex: 0 },
        { itemId: 'x-attack', targetPartyIndex: 0 },
        { itemId: 'dire-hit', targetPartyIndex: 0 },
        { itemId: 'guard-spec', targetPartyIndex: 0 },
      ];
      for (const action of actions) {
        const result = useBagItem(
          current,
          action.itemId,
          action.targetPartyIndex,
        );
        events.push(...result.events);
        current = result.state;
      }
      return { state: current, transcript: serializeTranscript(events), events };
    };
    const first = run();
    const second = run();
    expect(second.transcript).toBe(first.transcript);
    expect(second.state).toEqual(first.state);
    expect(transcriptMessages(first.events)).toEqual(
      expect.arrayContaining([
        'Test Normal used the Potion!',
        "Test Normal's HP was restored by 20 points.",
        'Test Normal used the X Attack!',
        "Test Normal's Attack rose!",
        'Test Normal used the Dire Hit!',
        'Test Normal is getting pumped!',
        'Test Normal used the Guard Spec.!',
        'The Guard Spec. protected the team from stat changes!',
      ]),
    );
  });
});
