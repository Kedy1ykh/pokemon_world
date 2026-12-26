import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_REGISTRY,
  ITEM_HANDLER_IMPLEMENTATIONS,
  createBattle,
  resolveTurn,
  type BattleCombatantInit,
  type BattleContent,
  type BattleEvent,
  type BattleRng,
  type BattleState,
  type Combatant,
  type FormRuntimeRecord,
  type MoveRecord,
  type SpeciesRecord,
} from '@pokeworld/core';
import {
  REAL_ITEMS,
  STANDARD_ABILITIES,
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  buildBattleContent,
  constantRng,
  makeAbility,
  makeBattleInit,
  makeCombatant,
  makeForm,
  makeMove,
  makeSide,
  makeSpecies,
  sequenceRng,
  singleBattle,
} from './support/battle-fixtures';

const ASSIGNED_ITEM_IDS = [
  'focus-sash',
  'ganlon-berry',
  'ghost-memory',
  'grass-memory',
  'grassy-seed',
  'grip-claw',
  'griseous-core',
  'griseous-orb',
  'ground-memory',
  'haban-berry',
  'hard-stone',
  'hearthflame-mask',
  'heat-rock',
  'heavy-duty-boots',
  'iapapa-berry',
  'ice-memory',
  'icicle-plate',
  'icy-rock',
  'insect-plate',
  'iron-ball',
  'iron-plate',
  'jaboca-berry',
  'kasib-berry',
  'kebia-berry',
  'kee-berry',
  'kings-rock',
  'lagging-tail',
  'lansat-berry',
  'leftovers',
  'leppa-berry',
  'liechi-berry',
  'life-orb',
  'light-ball',
] as const;

const ASSIGNED_ITEM_SET: ReadonlySet<string> = new Set(ASSIGNED_ITEM_IDS);
const ASSIGNED_ITEMS = REAL_ITEMS.filter((item) =>
  ASSIGNED_ITEM_SET.has(item.id),
);

const EXTRA_MOVES: readonly MoveRecord[] = [
  makeMove({ id: 'test-rock-hit', type: 'rock', basePower: 60 }),
  makeMove({ id: 'test-ice-hit', type: 'ice', basePower: 60 }),
  makeMove({ id: 'test-bug-hit', type: 'bug', basePower: 60 }),
  makeMove({ id: 'test-steel-hit', type: 'steel', basePower: 60 }),
  makeMove({ id: 'test-ghost-hit', type: 'ghost', basePower: 60 }),
  makeMove({ id: 'test-dragon-hit', type: 'dragon', basePower: 60 }),
  makeMove({ id: 'test-poison-hit', type: 'poison', basePower: 60 }),
  makeMove({
    id: 'test-normal-special',
    type: 'normal',
    category: 'special',
    basePower: 60,
  }),
  makeMove({ id: 'test-nuke', basePower: 250 }),
  makeMove({ id: 'multi-attack', basePower: 120 }),
  makeMove({
    id: 'bind',
    type: 'normal',
    basePower: 15,
    effect: { kind: 'bespoke', handlerId: 'bind' },
  }),
  makeMove({
    id: 'test-flinch-1',
    basePower: 40,
    effect: { kind: 'secondary', secondary: { chance: 1, flinch: true } },
  }),
];

const CUSTOM_SPECIES: readonly SpeciesRecord[] = [
  makeSpecies({ id: 'giratina', formKeys: ['giratina'] }),
  makeSpecies({ id: 'pikachu', formKeys: ['pikachu'] }),
  makeSpecies({ id: 'silvally', formKeys: ['silvally'] }),
  makeSpecies({ id: 'ogerpon', formKeys: ['ogerpon', 'ogerpon-hearthflame-mask'] }),
  makeSpecies({ id: 'test-mid', formKeys: ['test-mid'] }),
  makeSpecies({ id: 'test-glutton', formKeys: ['test-glutton'] }),
  makeSpecies({ id: 'test-magic-guard', formKeys: ['test-magic-guard'] }),
];

const CUSTOM_FORMS: readonly FormRuntimeRecord[] = [
  makeForm({ key: 'giratina', speciesId: 'giratina', types: ['ghost', 'dragon'] }),
  makeForm({ key: 'pikachu', speciesId: 'pikachu', types: ['electric'] }),
  makeForm({ key: 'silvally', speciesId: 'silvally', types: ['normal'] }),
  makeForm({ key: 'ogerpon', speciesId: 'ogerpon', types: ['grass'] }),
  makeForm({
    key: 'ogerpon-hearthflame-mask',
    speciesId: 'ogerpon',
    types: ['grass', 'fire'],
  }),
  makeForm({ key: 'test-mid', types: ['normal'], baseStats: { spe: 150 } }),
  makeForm({ key: 'test-glutton', types: ['normal'], abilityId: 'gluttony' }),
  makeForm({
    key: 'test-magic-guard',
    types: ['normal'],
    abilityId: 'magic-guard',
  }),
];

const ABILITIES = [
  ...STANDARD_ABILITIES,
  makeAbility('gluttony', 'Gluttony'),
  makeAbility('magic-guard', 'Magic Guard'),
];

function contentWith(options: { moves?: readonly MoveRecord[] } = {}): BattleContent {
  return buildBattleContent({
    moves: [...STANDARD_MOVES, ...EXTRA_MOVES, ...(options.moves ?? [])],
    abilities: ABILITIES,
    items: [...ASSIGNED_ITEMS],
    species: [...STANDARD_SPECIES, ...CUSTOM_SPECIES],
    forms: [...STANDARD_FORMS, ...CUSTOM_FORMS],
  });
}

const CONTENT = contentWith();

interface SideTurn {
  species?: string;
  move?: string | null;
  item?: string;
  hp?: number;
  extra?: Partial<BattleCombatantInit>;
}

function playTurn(
  options: {
    content?: BattleContent;
    player?: SideTurn;
    opponent?: SideTurn;
    rng?: BattleRng;
  } = {},
) {
  const content = options.content ?? CONTENT;
  const player = options.player ?? {};
  const opponent = options.opponent ?? {};
  const playerMove = player.move === undefined ? 'test-tackle' : player.move;
  const opponentMove =
    opponent.move === undefined ? 'test-tackle' : opponent.move;
  const state = createBattle(
    singleBattle({
      playerSpecies: player.species ?? 'test-normal',
      opponentSpecies: opponent.species ?? 'test-normal',
      playerMoves: [playerMove ?? 'test-tackle'],
      opponentMoves: [opponentMove ?? 'test-tackle'],
      ...(player.hp === undefined ? {} : { playerHp: player.hp }),
      ...(opponent.hp === undefined ? {} : { opponentHp: opponent.hp }),
      playerExtra: {
        ...(player.item === undefined ? {} : { heldItemId: player.item }),
        ...(player.extra ?? {}),
      },
      opponentExtra: {
        ...(opponent.item === undefined ? {} : { heldItemId: opponent.item }),
        ...(opponent.extra ?? {}),
      },
    }),
    content,
    constantRng(1),
  ).state;
  return resolveTurn(
    state,
    {
      player:
        playerMove === null
          ? { type: 'none' }
          : { type: 'move', moveId: playerMove },
      opponent:
        opponentMove === null
          ? { type: 'none' }
          : { type: 'move', moveId: opponentMove },
    },
    content,
    options.rng ?? constantRng(1),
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

function eventsOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }>[] {
  return events.filter(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

function activeOf(
  state: BattleState,
  side: 'player' | 'opponent',
): Combatant {
  return state[side].party[state[side].activeIndex]!;
}

function damageOn(
  events: readonly BattleEvent[],
  side: 'player' | 'opponent',
): number {
  return eventsOf(events, 'damage')
    .filter((event) => event.side === side)
    .reduce((total, event) => total + event.amount, 0);
}

function moveUsedSides(events: readonly BattleEvent[]): string[] {
  return eventsOf(events, 'move-used').map((event) => event.side);
}

describe('item-b1 handler registration', () => {
  it('registers every assigned id with a runtime hook and no hollow handler', () => {
    expect(ASSIGNED_ITEM_IDS).toHaveLength(33);
    expect(ASSIGNED_ITEMS).toHaveLength(33);
    for (const handlerId of ASSIGNED_ITEM_IDS) {
      expect(ITEM_HANDLER_IMPLEMENTATIONS, handlerId).toContain(handlerId);
      const implementation = BATTLE_HANDLER_REGISTRY.get('item', handlerId);
      expect(implementation, handlerId).toBeDefined();
      expect(implementation?.kind, handlerId).toBe('item');
      expect(Object.keys(implementation?.hooks ?? {}).length).toBeGreaterThan(0);
    }
  });
});

describe('item-b1 type-boosting items', () => {
  const TYPE_BOOST_CASES: readonly (readonly [string, string])[] = [
    ['hard-stone', 'test-rock-hit'],
    ['icicle-plate', 'test-ice-hit'],
    ['insect-plate', 'test-bug-hit'],
    ['iron-plate', 'test-steel-hit'],
  ];

  it.each(TYPE_BOOST_CASES)(
    '%s boosts only its matching move type',
    (itemId, moveId) => {
      const baseline = playTurn({
        player: { move: moveId },
        opponent: { move: null },
      });
      const boosted = playTurn({
        player: { move: moveId, item: itemId },
        opponent: { move: null },
      });
      expect(damageOn(boosted.events, 'opponent')).toBeGreaterThan(
        damageOn(baseline.events, 'opponent'),
      );
      expect(eventOf(boosted.events, 'item-activated')).toMatchObject({
        side: 'player',
        itemId,
      });
      const wrongType = playTurn({
        player: { move: 'test-tackle', item: itemId },
        opponent: { move: null },
      });
      const wrongBaseline = playTurn({
        player: { move: 'test-tackle' },
        opponent: { move: null },
      });
      expect(damageOn(wrongType.events, 'opponent')).toBe(
        damageOn(wrongBaseline.events, 'opponent'),
      );
      const defenderHeld = playTurn({
        player: { move: moveId },
        opponent: { move: null, item: itemId },
      });
      expect(damageOn(defenderHeld.events, 'opponent')).toBe(
        damageOn(baseline.events, 'opponent'),
      );
    },
  );

  it('Griseous Core and Orb boost only Giratina Ghost and Dragon moves', () => {
    for (const itemId of ['griseous-core', 'griseous-orb']) {
      for (const moveId of ['test-ghost-hit', 'test-dragon-hit']) {
        const baseline = playTurn({
          player: { species: 'giratina', move: moveId },
          opponent: { species: 'test-ghost', move: null },
        });
        const boosted = playTurn({
          player: { species: 'giratina', move: moveId, item: itemId },
          opponent: { species: 'test-ghost', move: null },
        });
        expect(damageOn(boosted.events, 'opponent'), `${itemId} ${moveId}`).toBeGreaterThan(
          damageOn(baseline.events, 'opponent'),
        );
        expect(eventOf(boosted.events, 'item-activated')?.itemId).toBe(itemId);
      }
      const nonGiratina = playTurn({
        player: { species: 'test-normal', move: 'test-ghost-hit', item: itemId },
        opponent: { species: 'test-ghost', move: null },
      });
      const nonGiratinaBase = playTurn({
        player: { species: 'test-normal', move: 'test-ghost-hit' },
        opponent: { species: 'test-ghost', move: null },
      });
      expect(damageOn(nonGiratina.events, 'opponent')).toBe(
        damageOn(nonGiratinaBase.events, 'opponent'),
      );
      const wrongType = playTurn({
        player: { species: 'giratina', move: 'test-tackle', item: itemId },
        opponent: { move: null },
      });
      const wrongBase = playTurn({
        player: { species: 'giratina', move: 'test-tackle' },
        opponent: { move: null },
      });
      expect(damageOn(wrongType.events, 'opponent')).toBe(
        damageOn(wrongBase.events, 'opponent'),
      );
    }
  });

  it('Hearthflame Mask boosts only Ogerpon-Hearthflame', () => {
    const hearthflame = playTurn({
      player: {
        species: 'ogerpon',
        extra: { formKey: 'ogerpon-hearthflame-mask' },
        move: 'test-tackle',
      },
      opponent: { move: null },
    });
    const hearthflameWithMask = playTurn({
      player: {
        species: 'ogerpon',
        extra: { formKey: 'ogerpon-hearthflame-mask' },
        move: 'test-tackle',
        item: 'hearthflame-mask',
      },
      opponent: { move: null },
    });
    expect(damageOn(hearthflameWithMask.events, 'opponent')).toBeGreaterThan(
      damageOn(hearthflame.events, 'opponent'),
    );
    expect(eventOf(hearthflameWithMask.events, 'item-activated')?.itemId).toBe(
      'hearthflame-mask',
    );
    const base = playTurn({
      player: { species: 'ogerpon', move: 'test-tackle' },
      opponent: { move: null },
    });
    const baseWithMask = playTurn({
      player: {
        species: 'ogerpon',
        move: 'test-tackle',
        item: 'hearthflame-mask',
      },
      opponent: { move: null },
    });
    expect(damageOn(baseWithMask.events, 'opponent')).toBe(
      damageOn(base.events, 'opponent'),
    );
  });
});

describe('item-b1 damage and recoil items', () => {
  it('Life Orb boosts damage and costs one tenth of maximum HP', () => {
    const baseline = playTurn({
      player: { species: 'test-fast', move: 'test-tackle' },
      opponent: { move: null },
    });
    const boosted = playTurn({
      player: { species: 'test-fast', move: 'test-tackle', item: 'life-orb' },
      opponent: { move: null },
    });
    expect(damageOn(boosted.events, 'opponent')).toBeGreaterThan(
      damageOn(baseline.events, 'opponent'),
    );
    const player = activeOf(boosted.state, 'player');
    expect(player.hp).toBe(player.maxHp - Math.floor(player.maxHp / 10));
    expect(
      eventsOf(boosted.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'item',
      ),
    ).toBe(true);
    const statusMove = playTurn({
      player: {
        species: 'test-fast',
        move: 'test-swords-dance',
        item: 'life-orb',
      },
      opponent: { move: null },
    });
    expect(activeOf(statusMove.state, 'player').hp).toBe(
      activeOf(statusMove.state, 'player').maxHp,
    );
  });

  it('Life Orb recoil is prevented by Magic Guard', () => {
    const result = playTurn({
      player: {
        species: 'test-magic-guard',
        extra: { abilityId: 'magic-guard' },
        move: 'test-tackle',
        item: 'life-orb',
      },
      opponent: { move: null },
    });
    const player = activeOf(result.state, 'player');
    expect(player.hp).toBe(player.maxHp);
    expect(
      eventsOf(result.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'item',
      ),
    ).toBe(false);
  });

  it('Light Ball doubles Pikachu physical and special damage only', () => {
    for (const moveId of ['test-tackle', 'test-electric-blast']) {
      const baseline = playTurn({
        player: { species: 'pikachu', move: moveId },
        opponent: { move: null },
      });
      const boosted = playTurn({
        player: { species: 'pikachu', move: moveId, item: 'light-ball' },
        opponent: { move: null },
      });
      expect(damageOn(boosted.events, 'opponent'), moveId).toBeGreaterThan(
        damageOn(baseline.events, 'opponent'),
      );
      expect(eventOf(boosted.events, 'item-activated')?.itemId).toBe('light-ball');
    }
    const nonPikachu = playTurn({
      player: { species: 'test-normal', move: 'test-tackle', item: 'light-ball' },
      opponent: { move: null },
    });
    const nonPikachuBase = playTurn({
      player: { species: 'test-normal', move: 'test-tackle' },
      opponent: { move: null },
    });
    expect(damageOn(nonPikachu.events, 'opponent')).toBe(
      damageOn(nonPikachuBase.events, 'opponent'),
    );
  });

  it('Focus Sash holds a full-HP holder at 1 HP and consumes itself', () => {
    const withoutSash = playTurn({
      player: { species: 'test-slow', move: null },
      opponent: { species: 'test-strong', move: 'test-nuke' },
    });
    expect(eventOf(withoutSash.events, 'faint')).toMatchObject({ side: 'player' });

    const withSash = playTurn({
      player: { species: 'test-slow', item: 'focus-sash', move: null },
      opponent: { species: 'test-strong', move: 'test-nuke' },
    });
    expect(activeOf(withSash.state, 'player').hp).toBe(1);
    expect(activeOf(withSash.state, 'player').heldItemId).toBeNull();
    expect(eventOf(withSash.events, 'item-consumed')).toMatchObject({
      side: 'player',
      itemId: 'focus-sash',
    });
  });

  it('Focus Sash does not activate for a damaged holder or a non-lethal hit', () => {
    const damaged = playTurn({
      player: { species: 'test-slow', hp: 150, item: 'focus-sash', move: null },
      opponent: { species: 'test-strong', move: 'test-nuke' },
    });
    expect(eventOf(damaged.events, 'faint')).toMatchObject({ side: 'player' });
    expect(activeOf(damaged.state, 'player').heldItemId).toBe('focus-sash');

    const nonLethal = playTurn({
      player: { species: 'test-slow', item: 'focus-sash', move: null },
      opponent: { species: 'test-normal', move: 'test-tackle' },
    });
    expect(activeOf(nonLethal.state, 'player').heldItemId).toBe('focus-sash');
    expect(eventOf(nonLethal.events, 'item-activated')).toBeUndefined();
  });
});

describe('item-b1 held-item utility effects', () => {
  it('Leftovers restores one sixteenth of maximum HP at end of turn', () => {
    const result = playTurn({
      player: { hp: 100, item: 'leftovers', move: null },
      opponent: { move: null },
    });
    const player = activeOf(result.state, 'player');
    expect(player.hp).toBe(100 + Math.max(1, Math.floor(player.maxHp / 16)));
    expect(player.heldItemId).toBe('leftovers');
    expect(eventOf(result.events, 'item-activated')).toMatchObject({
      side: 'player',
      itemId: 'leftovers',
    });
    const full = playTurn({
      player: { item: 'leftovers', move: null },
      opponent: { move: null },
    });
    expect(eventOf(full.events, 'item-activated')).toBeUndefined();
  });

  it('Iron Ball grounds a Flying holder and halves its Speed', () => {
    const immune = playTurn({
      player: { species: 'test-flying', move: null },
      opponent: { move: 'test-earthquake' },
    });
    const grounded = playTurn({
      player: { species: 'test-flying', item: 'iron-ball', move: null },
      opponent: { move: 'test-earthquake' },
    });
    expect(damageOn(immune.events, 'player')).toBe(0);
    expect(damageOn(grounded.events, 'player')).toBeGreaterThan(0);

    const fastFirst = playTurn({
      player: { species: 'test-fast', move: 'test-tackle' },
      opponent: { species: 'test-mid', move: 'test-tackle' },
    });
    expect(moveUsedSides(fastFirst.events)).toEqual(['player', 'opponent']);
    const slowed = playTurn({
      player: { species: 'test-fast', item: 'iron-ball', move: 'test-tackle' },
      opponent: { species: 'test-mid', move: 'test-tackle' },
    });
    expect(moveUsedSides(slowed.events)).toEqual(['opponent', 'player']);
  });

  it('Lagging Tail moves last within its bracket but keeps priority above other brackets', () => {
    const baseline = playTurn({
      player: { species: 'test-fast', move: 'test-tackle' },
      opponent: { species: 'test-mid', move: 'test-tackle' },
    });
    expect(moveUsedSides(baseline.events)).toEqual(['player', 'opponent']);
    const lagging = playTurn({
      player: { species: 'test-fast', item: 'lagging-tail', move: 'test-tackle' },
      opponent: { species: 'test-mid', move: 'test-tackle' },
    });
    expect(moveUsedSides(lagging.events)).toEqual(['opponent', 'player']);

    const priority = playTurn({
      player: {
        species: 'test-normal',
        item: 'lagging-tail',
        move: 'test-quick',
      },
      opponent: { species: 'test-mid', move: 'test-tackle' },
    });
    expect(moveUsedSides(priority.events)).toEqual(['player', 'opponent']);
  });

  it('Grip Claw extends binding moves to 8 turns', () => {
    const baseline = playTurn({
      player: { move: 'bind' },
      opponent: { move: null },
    });
    const gripped = playTurn({
      player: { move: 'bind', item: 'grip-claw' },
      opponent: { move: null },
    });
    const baseVolatile = activeOf(baseline.state, 'opponent').volatiles.find(
      (volatile) => volatile.id === 'partially-trapped',
    );
    const gripVolatile = activeOf(gripped.state, 'opponent').volatiles.find(
      (volatile) => volatile.id === 'partially-trapped',
    );
    expect(baseVolatile?.turnsRemaining).toBe(5);
    expect(gripVolatile?.turnsRemaining).toBe(7);
    expect(activeOf(gripped.state, 'player').heldItemId).toBe('grip-claw');
  });

  it('Leppa Berry restores 10 PP when a move reaches 0 PP', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          heldItemId: 'leppa-berry',
          moves: [{ moveId: 'test-tackle', pp: 1, maxPp: 20 }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({ instanceId: 'opponent-1', speciesId: 'test-normal' }),
      ]),
    });
    const state = createBattle(init, CONTENT, constantRng(1)).state;
    const result = resolveTurn(
      state,
      {
        player: { type: 'move', moveId: 'test-tackle' },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    const player = result.state.player.party[0]!;
    expect(player.moves[0]?.pp).toBe(10);
    expect(player.heldItemId).toBeNull();
    expect(eventOf(result.events, 'item-consumed')).toMatchObject({
      side: 'player',
      itemId: 'leppa-berry',
    });

    const stillHasPp = resolveTurn(
      createBattle(
        makeBattleInit({
          player: makeSide([
            makeCombatant({
              instanceId: 'player-1',
              speciesId: 'test-normal',
              heldItemId: 'leppa-berry',
              moves: [{ moveId: 'test-tackle', pp: 2, maxPp: 20 }],
            }),
          ]),
          opponent: makeSide([
            makeCombatant({ instanceId: 'opponent-1', speciesId: 'test-normal' }),
          ]),
        }),
        CONTENT,
        constantRng(1),
      ).state,
      {
        player: { type: 'move', moveId: 'test-tackle' },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(stillHasPp.state.player.party[0]?.moves[0]?.pp).toBe(1);
    expect(stillHasPp.state.player.party[0]?.heldItemId).toBe('leppa-berry');
  });

  it("King's Rock adds a 10% flinch roll to damaging moves", () => {
    const flinched = playTurn({
      player: {
        species: 'test-fast',
        move: 'test-tackle',
        item: 'kings-rock',
      },
      opponent: { species: 'test-slow', move: 'test-tackle' },
      rng: constantRng(1),
    });
    expect(
      eventsOf(flinched.events, 'move-blocked').some(
        (event) => event.reason === 'flinch' && event.side === 'opponent',
      ),
    ).toBe(true);
    const notFlinched = playTurn({
      player: {
        species: 'test-fast',
        move: 'test-tackle',
        item: 'kings-rock',
      },
      opponent: { species: 'test-slow', move: 'test-tackle' },
      rng: constantRng(50),
    });
    expect(
      eventsOf(notFlinched.events, 'move-blocked').some(
        (event) => event.reason === 'flinch',
      ),
    ).toBe(false);
    expect(moveUsedSides(notFlinched.events)).toEqual(['player', 'opponent']);
  });

  it("King's Rock does not roll when the move already has a flinch secondary", () => {
    const result = playTurn({
      player: {
        species: 'test-fast',
        move: 'test-flinch-1',
        item: 'kings-rock',
      },
      opponent: { move: null },
      rng: sequenceRng([1, 15, 50]),
    });
    expect(moveUsedSides(result.events)).toEqual(['player']);
    expect(eventOf(result.events, 'item-activated')).toBeUndefined();
  });

  it("King's Rock rolls independently for each hit of a multi-hit move", () => {
    const result = playTurn({
      player: {
        species: 'test-fast',
        move: 'test-multi-2',
        item: 'kings-rock',
      },
      opponent: { species: 'test-slow', move: 'test-tackle' },
      // Hit 1: crit, failed flinch, damage; hit 2: crit, successful flinch.
      rng: sequenceRng([1, 50, 15, 1, 1, 15]),
    });
    expect(
      eventsOf(result.events, 'move-blocked').some(
        (event) => event.reason === 'flinch' && event.side === 'opponent',
      ),
    ).toBe(true);
  });

  it('Heavy-Duty Boots prevents every entry hazard but does not remove them', () => {
    const hazardMoves = [
      'test-stealth-rock',
      'test-spikes',
      'test-toxic-spikes',
      'test-sticky-web',
    ];
    function run(item: string | undefined) {
      const init = makeBattleInit({
        player: makeSide(
          [
            makeCombatant({
              instanceId: 'player-1',
              speciesId: 'test-normal',
              moves: [{ moveId: 'test-tackle' }],
            }),
            makeCombatant({
              instanceId: 'player-2',
              speciesId: 'test-normal',
              moves: [{ moveId: 'test-tackle' }],
              ...(item === undefined ? {} : { heldItemId: item }),
            }),
          ],
          { activeIndex: 0 },
        ),
        opponent: makeSide([
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            moves: hazardMoves.map((moveId) => ({ moveId })),
          }),
        ]),
      });
      let state = createBattle(init, CONTENT, constantRng(1)).state;
      for (const moveId of hazardMoves) {
        state = resolveTurn(
          state,
          {
            player: { type: 'none' },
            opponent: { type: 'move', moveId },
          },
          CONTENT,
          constantRng(1),
        ).state;
      }
      return resolveTurn(
        state,
        {
          player: { type: 'switch', partyIndex: 1 },
          opponent: { type: 'none' },
        },
        CONTENT,
        constantRng(1),
      );
    }

    const boots = run('heavy-duty-boots');
    const booted = boots.state.player.party[1]!;
    expect(boots.state.player.activeIndex).toBe(1);
    expect(booted.hp).toBe(booted.maxHp);
    expect(booted.status).toBeNull();
    expect(booted.statStages.spe).toBe(0);
    expect(booted.heldItemId).toBe('heavy-duty-boots');
    expect(boots.state.player.hazards['stealth-rock']).toBeGreaterThan(0);
    expect(boots.state.player.hazards['sticky-web']).toBeGreaterThan(0);

    const exposed = run(undefined);
    const bare = exposed.state.player.party[1]!;
    expect(bare.hp).toBeLessThan(bare.maxHp);
    expect(bare.status).toBe('psn');
    expect(bare.statStages.spe).toBe(-1);
  });

  it('grassy seed raises Defense when terrain is set and on switch-in', () => {
    const setTerrain = playTurn({
      player: { item: 'grassy-seed', move: null },
      opponent: { move: 'test-grassy-terrain' },
    });
    expect(activeOf(setTerrain.state, 'player').statStages.def).toBe(1);
    expect(activeOf(setTerrain.state, 'player').heldItemId).toBeNull();

    const otherTerrain = playTurn({
      player: { item: 'grassy-seed', move: null },
      opponent: { move: 'test-electric-terrain' },
    });
    expect(activeOf(otherTerrain.state, 'player').statStages.def).toBe(0);
    expect(activeOf(otherTerrain.state, 'player').heldItemId).toBe(
      'grassy-seed',
    );

    const weather = playTurn({
      player: { item: 'grassy-seed', move: null },
      opponent: { move: 'test-rain-dance' },
    });
    expect(activeOf(weather.state, 'player').heldItemId).toBe('grassy-seed');

    const init = makeBattleInit({
      player: makeSide(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            heldItemId: 'grassy-seed',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-grassy-terrain' }],
        }),
      ]),
    });
    let state = createBattle(init, CONTENT, constantRng(1)).state;
    state = resolveTurn(
      state,
      {
        player: { type: 'none' },
        opponent: { type: 'move', moveId: 'test-grassy-terrain' },
      },
      CONTENT,
      constantRng(1),
    ).state;
    const switched = resolveTurn(
      state,
      {
        player: { type: 'switch', partyIndex: 1 },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    const incoming = switched.state.player.party[1]!;
    expect(switched.state.player.activeIndex).toBe(1);
    expect(incoming.statStages.def).toBe(1);
    expect(incoming.heldItemId).toBeNull();
  });

  it('Heat Rock and Icy Rock extend only the setter-held matching weather', () => {
    const cases = [
      { itemId: 'heat-rock', moveId: 'test-sunny-day' },
      { itemId: 'icy-rock', moveId: 'test-snowscape' },
    ] as const;
    for (const { itemId, moveId } of cases) {
      const baseline = playTurn({
        player: { move: moveId },
        opponent: { move: null },
      });
      expect(eventOf(baseline.events, 'weather-set')?.turnsRemaining).toBe(5);
      const extended = playTurn({
        player: { move: moveId, item: itemId },
        opponent: { move: null },
      });
      expect(eventOf(extended.events, 'weather-set')?.turnsRemaining).toBe(8);
      const nonSetter = playTurn({
        player: { item: itemId, move: null },
        opponent: { move: moveId },
      });
      expect(eventOf(nonSetter.events, 'weather-set')?.turnsRemaining).toBe(5);
      const wrongWeather = playTurn({
        player: {
          item: itemId,
          move: moveId === 'test-sunny-day' ? 'test-rain-dance' : 'test-sunny-day',
        },
        opponent: { move: null },
      });
      expect(eventOf(wrongWeather.events, 'weather-set')?.turnsRemaining).toBe(5);
    }
  });
});

describe('item-b1 pinch and reaction berries', () => {
  it('Ganlon Berry raises Defense at one quarter HP and only then', () => {
    const activated = playTurn({
      player: { hp: 48, item: 'ganlon-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    const player = activeOf(activated.state, 'player');
    expect(player.statStages.def).toBe(1);
    expect(player.heldItemId).toBeNull();
    expect(eventOf(activated.events, 'item-activated')?.itemId).toBe(
      'ganlon-berry',
    );
    const healthy = playTurn({
      player: { hp: 70, item: 'ganlon-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(healthy.state, 'player').statStages.def).toBe(0);
    expect(activeOf(healthy.state, 'player').heldItemId).toBe('ganlon-berry');
  });

  it('Gluttony lets pinch berries activate at half HP', () => {
    const glutton = playTurn({
      player: {
        species: 'test-glutton',
        extra: { abilityId: 'gluttony' },
        hp: 80,
        item: 'ganlon-berry',
        move: null,
      },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(glutton.state, 'player').statStages.def).toBe(1);
    expect(activeOf(glutton.state, 'player').heldItemId).toBeNull();
    const normal = playTurn({
      player: { hp: 80, item: 'ganlon-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(normal.state, 'player').heldItemId).toBe('ganlon-berry');
  });

  it('Liechi Berry raises Attack', () => {
    const result = playTurn({
      player: { hp: 48, item: 'liechi-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(result.state, 'player').statStages.atk).toBe(1);
    expect(activeOf(result.state, 'player').heldItemId).toBeNull();
  });

  it('Lansat Berry pumps the critical-hit stage', () => {
    const result = playTurn({
      player: { hp: 48, item: 'lansat-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    const player = activeOf(result.state, 'player');
    expect(player.critStage).toBe(2);
    expect(player.volatiles.some((volatile) => volatile.id === 'focus-energy')).toBe(
      true,
    );
    expect(player.heldItemId).toBeNull();
  });

  it('Iapapa Berry heals a third and confuses a Defense-lowering nature', () => {
    const hardy = playTurn({
      player: { hp: 48, item: 'iapapa-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    const healed = eventOf(hardy.events, 'heal');
    expect(healed).toMatchObject({ side: 'player', source: 'item' });
    expect(activeOf(hardy.state, 'player').volatiles.some((v) => v.id === 'confusion')).toBe(
      false,
    );
    expect(activeOf(hardy.state, 'player').heldItemId).toBeNull();

    const gentle = playTurn({
      player: {
        hp: 48,
        item: 'iapapa-berry',
        move: null,
        extra: { natureId: 'gentle' },
      },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(gentle.state, 'player').volatiles.some((v) => v.id === 'confusion')).toBe(
      true,
    );
  });

  it('resistance Berries halve only super-effective matching hits', () => {
    const cases = [
      { itemId: 'haban-berry', moveId: 'test-dragon-hit', species: 'test-dragon' },
      { itemId: 'kasib-berry', moveId: 'test-ghost-hit', species: 'test-ghost' },
      { itemId: 'kebia-berry', moveId: 'test-poison-hit', species: 'test-grass' },
    ] as const;
    for (const { itemId, moveId, species } of cases) {
      const baseline = playTurn({
        player: { species, move: null },
        opponent: { move: moveId },
      });
      const resisted = playTurn({
        player: { species, item: itemId, move: null },
        opponent: { move: moveId },
      });
      expect(damageOn(resisted.events, 'player'), itemId).toBeLessThan(
        damageOn(baseline.events, 'player'),
      );
      expect(activeOf(resisted.state, 'player').heldItemId).toBeNull();
      expect(eventOf(resisted.events, 'item-activated')?.itemId).toBe(itemId);
    }
    const notVeryEffective = playTurn({
      player: { item: 'haban-berry', move: null },
      opponent: { move: 'test-dragon-hit' },
    });
    expect(activeOf(notVeryEffective.state, 'player').heldItemId).toBe(
      'haban-berry',
    );
  });

  it('Jaboca Berry damages a physical attacker by one eighth of its maximum HP', () => {
    const result = playTurn({
      player: { item: 'jaboca-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    const opponent = activeOf(result.state, 'opponent');
    expect(opponent.hp).toBe(opponent.maxHp - Math.max(1, Math.floor(opponent.maxHp / 8)));
    expect(activeOf(result.state, 'player').heldItemId).toBeNull();
    expect(
      eventsOf(result.events, 'damage').some(
        (event) => event.side === 'opponent' && event.source === 'item',
      ),
    ).toBe(true);

    const special = playTurn({
      player: { item: 'jaboca-berry', move: null },
      opponent: { move: 'test-normal-special' },
    });
    expect(activeOf(special.state, 'player').heldItemId).toBe('jaboca-berry');
    expect(activeOf(special.state, 'opponent').hp).toBe(
      activeOf(special.state, 'opponent').maxHp,
    );
  });

  it('Jaboca Berry does not hurt a Magic Guard attacker', () => {
    const result = playTurn({
      player: { item: 'jaboca-berry', move: null },
      opponent: {
        species: 'test-magic-guard',
        extra: { abilityId: 'magic-guard' },
        move: 'test-tackle',
      },
    });
    expect(activeOf(result.state, 'player').heldItemId).toBe('jaboca-berry');
    expect(activeOf(result.state, 'opponent').hp).toBe(
      activeOf(result.state, 'opponent').maxHp,
    );
  });

  it('Kee Berry raises Defense after a physical hit only', () => {
    const physical = playTurn({
      player: { item: 'kee-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(physical.state, 'player').statStages.def).toBe(1);
    expect(activeOf(physical.state, 'player').heldItemId).toBeNull();
    const special = playTurn({
      player: { item: 'kee-berry', move: null },
      opponent: { move: 'test-normal-special' },
    });
    expect(activeOf(special.state, 'player').statStages.def).toBe(0);
    expect(activeOf(special.state, 'player').heldItemId).toBe('kee-berry');
  });
});

describe('item-b1 Memory items', () => {
  const MEMORY_CASES = [
    { itemId: 'ghost-memory', target: 'test-ghost' },
    { itemId: 'grass-memory', target: 'test-water' },
    { itemId: 'ground-memory', target: 'test-electric' },
    { itemId: 'ice-memory', target: 'test-dragon' },
  ] as const;

  it.each(MEMORY_CASES)(
    '%s changes Multi-Attack to a type that hits the target harder',
    ({ itemId, target }) => {
      const baseline = playTurn({
        player: { species: 'silvally', move: 'multi-attack' },
        opponent: { species: target, move: null },
      });
      const memory = playTurn({
        player: { species: 'silvally', move: 'multi-attack', item: itemId },
        opponent: { species: target, move: null },
      });
      expect(damageOn(memory.events, 'opponent')).toBeGreaterThan(
        damageOn(baseline.events, 'opponent'),
      );
    },
  );

  it('Memories do not change other moves', () => {
    const without = playTurn({
      player: { species: 'silvally', move: 'test-tackle' },
      opponent: { species: 'test-ghost', move: null },
    });
    const withMemory = playTurn({
      player: { species: 'silvally', move: 'test-tackle', item: 'ghost-memory' },
      opponent: { species: 'test-ghost', move: null },
    });
    expect(damageOn(without.events, 'opponent')).toBe(0);
    expect(damageOn(withMemory.events, 'opponent')).toBe(0);
  });
});
