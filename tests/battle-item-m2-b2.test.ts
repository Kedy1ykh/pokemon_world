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
  makeMon,
  makeMove,
  makeSide,
  singleBattle,
} from './support/battle-fixtures';

const ASSIGNED_ITEM_IDS = [
  'light-clay',
  'loaded-dice',
  'lucky-punch',
  'lum-berry',
  'luminous-moss',
  'lustrous-globe',
  'lustrous-orb',
  'magnet',
  'mago-berry',
  'maranga-berry',
  'meadow-plate',
  'mental-herb',
  'metal-coat',
  'metal-powder',
  'metronome',
  'micle-berry',
  'mind-plate',
  'mirror-herb',
  'misty-seed',
  'muscle-band',
  'mystic-water',
  'never-melt-ice',
  'normal-gem',
  'occa-berry',
  'old-stick',
  'passho-berry',
  'payapa-berry',
  'pecha-berry',
  'persim-berry',
  'petaya-berry',
  'pixie-plate',
  'poison-barb',
  'poison-memory',
] as const;

const ASSIGNED_ITEM_SET: ReadonlySet<string> = new Set(ASSIGNED_ITEM_IDS);
const ASSIGNED_ITEMS = REAL_ITEMS.filter((item) =>
  ASSIGNED_ITEM_SET.has(item.id),
);

const DEX_MONS = [
  { mon: makeMon({ id: 'chansey', types: ['normal'] }), dexNumber: 113 },
  {
    mon: makeMon({ id: 'farfetchd', types: ['normal', 'flying'] }),
    dexNumber: 83,
  },
  {
    mon: makeMon({ id: 'palkia', types: ['water', 'dragon'] }),
    dexNumber: 484,
  },
  { mon: makeMon({ id: 'ditto', types: ['normal'] }), dexNumber: 132 },
  { mon: makeMon({ id: 'arceus', types: ['normal'] }), dexNumber: 493 },
  { mon: makeMon({ id: 'silvally', types: ['normal'] }), dexNumber: 773 },
] as const;

const CUSTOM_SPECIES: readonly SpeciesRecord[] = DEX_MONS.map(
  ({ mon, dexNumber }) => ({ ...mon.species, dexNumber }),
);

const CUSTOM_FORMS: readonly FormRuntimeRecord[] = DEX_MONS.flatMap(
  ({ mon }) => mon.forms,
);

const GLUTTON_MON = makeMon({
  id: 'test-glutton',
  types: ['normal'],
  abilityId: 'gluttony',
});

const BATCH_MOVES: readonly MoveRecord[] = [
  makeMove({
    id: 'test-grass-hit',
    type: 'grass',
    category: 'special',
    basePower: 80,
  }),
  makeMove({
    id: 'test-steel-hit',
    type: 'steel',
    category: 'special',
    basePower: 80,
  }),
  makeMove({
    id: 'test-psychic-hit',
    type: 'psychic',
    category: 'special',
    basePower: 80,
  }),
  makeMove({
    id: 'test-fairy-hit',
    type: 'fairy',
    category: 'special',
    basePower: 80,
  }),
  makeMove({
    id: 'test-poison-hit',
    type: 'poison',
    category: 'special',
    basePower: 80,
  }),
  makeMove({
    id: 'test-dragon-hit',
    type: 'dragon',
    category: 'special',
    basePower: 80,
  }),
  makeMove({ id: 'multi-attack', type: 'normal', basePower: 120 }),
  makeMove({
    id: 'test-multi-10',
    basePower: 10,
    effect: { kind: 'multi-hit', min: 10, max: 10 },
  }),
  makeMove({ id: 'test-low-accuracy', basePower: 40, accuracy: 50 }),
  makeMove({
    id: 'test-aurora-veil',
    category: 'status',
    target: 'ally-side',
    effect: { kind: 'screen', screen: 'aurora-veil' },
  }),
  makeMove({
    id: 'confuse-ray',
    type: 'ghost',
    category: 'status',
    target: 'normal',
    effect: { kind: 'bespoke', handlerId: 'confuse-ray' },
  }),
  makeMove({
    id: 'taunt',
    type: 'dark',
    category: 'status',
    target: 'normal',
    effect: { kind: 'bespoke', handlerId: 'taunt' },
  }),
  makeMove({
    id: 'torment',
    type: 'dark',
    category: 'status',
    target: 'normal',
    effect: { kind: 'bespoke', handlerId: 'torment' },
  }),
  makeMove({
    id: 'swagger',
    type: 'normal',
    category: 'status',
    target: 'normal',
    effect: { kind: 'bespoke', handlerId: 'swagger' },
  }),
  makeMove({
    id: 'knock-off',
    type: 'dark',
    basePower: 65,
    effect: { kind: 'bespoke', handlerId: 'knock-off' },
  }),
  makeMove({
    id: 'trick',
    type: 'psychic',
    category: 'status',
    target: 'normal',
    effect: { kind: 'bespoke', handlerId: 'trick' },
  }),
];

const ABILITIES = [...STANDARD_ABILITIES, makeAbility('gluttony', 'Gluttony')];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...BATCH_MOVES],
  abilities: ABILITIES,
  items: [...ASSIGNED_ITEMS],
  species: [...STANDARD_SPECIES, ...CUSTOM_SPECIES, GLUTTON_MON.species],
  forms: [...STANDARD_FORMS, ...CUSTOM_FORMS, ...GLUTTON_MON.forms],
});

interface SideTurn {
  species?: string;
  move?: string | null;
  item?: string;
  hp?: number;
  moves?: readonly string[];
  extra?: Partial<BattleCombatantInit>;
}

interface PlayTurn {
  content?: BattleContent;
  player?: SideTurn;
  opponent?: SideTurn;
  rng?: BattleRng;
}

interface StartOptions {
  content?: BattleContent;
  playerSpecies?: string;
  opponentSpecies?: string;
  playerMoves?: readonly string[];
  opponentMoves?: readonly string[];
  playerHp?: number;
  opponentHp?: number;
  playerItem?: string;
  opponentItem?: string;
  playerExtra?: Partial<BattleCombatantInit>;
  opponentExtra?: Partial<BattleCombatantInit>;
  playerMove?: string | null;
  opponentMove?: string | null;
}

function startBattle(options: StartOptions = {}): BattleState {
  const content = options.content ?? CONTENT;
  return createBattle(
    singleBattle({
      playerSpecies: options.playerSpecies ?? 'test-normal',
      opponentSpecies: options.opponentSpecies ?? 'test-normal',
      playerMoves:
        options.playerMoves ?? [options.playerMove ?? 'test-tackle'],
      opponentMoves:
        options.opponentMoves ?? [options.opponentMove ?? 'test-tackle'],
      ...(options.playerHp === undefined ? {} : { playerHp: options.playerHp }),
      ...(options.opponentHp === undefined
        ? {}
        : { opponentHp: options.opponentHp }),
      playerExtra: {
        ...(options.playerItem === undefined
          ? {}
          : { heldItemId: options.playerItem }),
        ...(options.playerExtra ?? {}),
      },
      opponentExtra: {
        ...(options.opponentItem === undefined
          ? {}
          : { heldItemId: options.opponentItem }),
        ...(options.opponentExtra ?? {}),
      },
    }),
    content,
    constantRng(1),
  ).state;
}

function runTurn(
  state: BattleState,
  playerMove: string | null,
  opponentMove: string | null,
  rng: BattleRng = constantRng(1),
  content: BattleContent = CONTENT,
) {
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
    rng,
  );
}

function playTurn(options: PlayTurn = {}) {
  const player = options.player ?? {};
  const opponent = options.opponent ?? {};
  const playerMove = player.move === undefined ? 'test-tackle' : player.move;
  const opponentMove =
    opponent.move === undefined ? 'test-tackle' : opponent.move;
  const state = startBattle({
    ...(options.content === undefined ? {} : { content: options.content }),
    ...(player.species === undefined ? {} : { playerSpecies: player.species }),
    ...(opponent.species === undefined
      ? {}
      : { opponentSpecies: opponent.species }),
    playerMoves: player.moves ?? [playerMove ?? 'test-tackle'],
    opponentMoves: opponent.moves ?? [opponentMove ?? 'test-tackle'],
    ...(player.hp === undefined ? {} : { playerHp: player.hp }),
    ...(opponent.hp === undefined ? {} : { opponentHp: opponent.hp }),
    ...(player.item === undefined ? {} : { playerItem: player.item }),
    ...(opponent.item === undefined ? {} : { opponentItem: opponent.item }),
    ...(player.extra === undefined ? {} : { playerExtra: player.extra }),
    ...(opponent.extra === undefined
      ? {}
      : { opponentExtra: opponent.extra }),
  });
  return runTurn(
    state,
    playerMove,
    opponentMove,
    options.rng ?? constantRng(1),
    options.content ?? CONTENT,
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
): BattleState['player']['party'][number] {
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

/** Returns 0 for crit rolls (+2 crit stage) and 1 for every other draw. */
function critRng(): BattleRng {
  return {
    nextInt: (maxExclusive) => (maxExclusive <= 2 ? 0 : 1),
  };
}

describe('item-b2 handler registration', () => {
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

describe('item-b2 type-boosting items', () => {
  const TYPE_BOOST_CASES: readonly (readonly [string, string])[] = [
    ['magnet', 'test-electric-blast'],
    ['meadow-plate', 'test-grass-hit'],
    ['metal-coat', 'test-steel-hit'],
    ['mind-plate', 'test-psychic-hit'],
    ['mystic-water', 'test-water-gun'],
    ['never-melt-ice', 'test-ice-beam'],
    ['pixie-plate', 'test-fairy-hit'],
    ['poison-barb', 'test-poison-hit'],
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
      expect(activeOf(boosted.state, 'player').heldItemId).toBe(itemId);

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
});

describe('item-b2 Palkia signature items', () => {
  it('Lustrous Globe and Orb boost only Palkia Water and Dragon moves', () => {
    for (const itemId of ['lustrous-globe', 'lustrous-orb']) {
      for (const moveId of ['test-water-gun', 'test-dragon-hit']) {
        const baseline = playTurn({
          player: { species: 'palkia', move: moveId },
          opponent: { move: null },
        });
        const boosted = playTurn({
          player: { species: 'palkia', move: moveId, item: itemId },
          opponent: { move: null },
        });
        expect(
          damageOn(boosted.events, 'opponent'),
          `${itemId} ${moveId}`,
        ).toBeGreaterThan(damageOn(baseline.events, 'opponent'));
        expect(eventOf(boosted.events, 'item-activated')?.itemId).toBe(itemId);
      }
      const nonPalkia = playTurn({
        player: { species: 'test-normal', move: 'test-water-gun', item: itemId },
        opponent: { move: null },
      });
      const nonPalkiaBase = playTurn({
        player: { species: 'test-normal', move: 'test-water-gun' },
        opponent: { move: null },
      });
      expect(damageOn(nonPalkia.events, 'opponent')).toBe(
        damageOn(nonPalkiaBase.events, 'opponent'),
      );
      const wrongType = playTurn({
        player: { species: 'palkia', move: 'test-tackle', item: itemId },
        opponent: { move: null },
      });
      const wrongBase = playTurn({
        player: { species: 'palkia', move: 'test-tackle' },
        opponent: { move: null },
      });
      expect(damageOn(wrongType.events, 'opponent')).toBe(
        damageOn(wrongBase.events, 'opponent'),
      );
    }
  });

  it('Lustrous Globe resists being taken from or by Palkia while Lustrous Orb does not', () => {
    const held = playTurn({
      player: { moves: ['knock-off'], move: 'knock-off' },
      opponent: { species: 'palkia', item: 'lustrous-globe', move: null },
    });
    expect(activeOf(held.state, 'opponent').heldItemId).toBe('lustrous-globe');

    const source = playTurn({
      player: {
        species: 'palkia',
        moves: ['trick'],
        move: 'trick',
        item: 'magnet',
      },
      opponent: { item: 'lustrous-globe', move: null },
    });
    expect(activeOf(source.state, 'opponent').heldItemId).toBe(
      'lustrous-globe',
    );
    expect(activeOf(source.state, 'player').heldItemId).toBe('magnet');

    const orb = playTurn({
      player: { moves: ['knock-off'], move: 'knock-off' },
      opponent: { species: 'palkia', item: 'lustrous-orb', move: null },
    });
    expect(activeOf(orb.state, 'opponent').heldItemId).toBeNull();
  });
});

describe('item-b2 critical-hit items', () => {
  it('Lucky Punch gives Chansey +2 crit stages only', () => {
    const without = playTurn({
      player: { species: 'chansey', move: 'test-tackle' },
      opponent: { move: null },
      rng: critRng(),
    });
    expect(eventOf(without.events, 'critical-hit')).toBeUndefined();

    const withItem = playTurn({
      player: {
        species: 'chansey',
        move: 'test-tackle',
        item: 'lucky-punch',
      },
      opponent: { move: null },
      rng: critRng(),
    });
    expect(eventOf(withItem.events, 'critical-hit')).toBeDefined();
    expect(activeOf(withItem.state, 'player').heldItemId).toBe('lucky-punch');

    const otherSpecies = playTurn({
      player: {
        species: 'test-normal',
        move: 'test-tackle',
        item: 'lucky-punch',
      },
      opponent: { move: null },
      rng: critRng(),
    });
    expect(eventOf(otherSpecies.events, 'critical-hit')).toBeUndefined();
  });

  it("Old Stick gives Farfetch'd +2 crit stages only", () => {
    const without = playTurn({
      player: { species: 'farfetchd', move: 'test-tackle' },
      opponent: { move: null },
      rng: critRng(),
    });
    expect(eventOf(without.events, 'critical-hit')).toBeUndefined();

    const withItem = playTurn({
      player: {
        species: 'farfetchd',
        move: 'test-tackle',
        item: 'old-stick',
      },
      opponent: { move: null },
      rng: critRng(),
    });
    expect(eventOf(withItem.events, 'critical-hit')).toBeDefined();
    expect(activeOf(withItem.state, 'player').heldItemId).toBe('old-stick');

    const otherSpecies = playTurn({
      player: {
        species: 'test-normal',
        move: 'test-tackle',
        item: 'old-stick',
      },
      opponent: { move: null },
      rng: critRng(),
    });
    expect(eventOf(otherSpecies.events, 'critical-hit')).toBeUndefined();
  });
});

describe('item-b2 screen and multi-hit items', () => {
  it('Light Clay extends every screen to eight turns for the setter only', () => {
    for (const move of [
      'test-reflect',
      'test-light-screen',
      'test-aurora-veil',
    ]) {
      const baseline = playTurn({
        player: { moves: [move], move },
        opponent: { move: null },
      });
      expect(eventOf(baseline.events, 'screen-set')?.turnsRemaining).toBe(5);

      const extended = playTurn({
        player: { moves: [move], move, item: 'light-clay' },
        opponent: { move: null },
      });
      expect(eventOf(extended.events, 'screen-set')).toMatchObject({
        side: 'player',
        turnsRemaining: 8,
      });

      const nonSetter = playTurn({
        player: { moves: [move], move },
        opponent: { move: null, item: 'light-clay' },
      });
      expect(eventOf(nonSetter.events, 'screen-set')?.turnsRemaining).toBe(5);
    }

    const weather = playTurn({
      player: {
        moves: ['test-sunny-day'],
        move: 'test-sunny-day',
        item: 'light-clay',
      },
      opponent: { move: null },
    });
    expect(eventOf(weather.events, 'weather-set')?.turnsRemaining).toBe(5);
  });

  it('Loaded Dice rerolls 2-5 hit moves into four or five hits', () => {
    const baseThree = playTurn({
      player: { moves: ['test-multi-25'], move: 'test-multi-25' },
      opponent: { move: null },
      rng: constantRng(60),
    });
    expect(eventOf(baseThree.events, 'multi-hit')?.hits).toBe(3);

    const fourHits = playTurn({
      player: {
        moves: ['test-multi-25'],
        move: 'test-multi-25',
        item: 'loaded-dice',
      },
      opponent: { move: null },
      rng: constantRng(60),
    });
    expect(eventOf(fourHits.events, 'multi-hit')?.hits).toBe(4);

    const baseTwo = playTurn({
      player: { moves: ['test-multi-25'], move: 'test-multi-25' },
      opponent: { move: null },
      rng: constantRng(0),
    });
    expect(eventOf(baseTwo.events, 'multi-hit')?.hits).toBe(2);

    const fiveHits = playTurn({
      player: {
        moves: ['test-multi-25'],
        move: 'test-multi-25',
        item: 'loaded-dice',
      },
      opponent: { move: null },
      rng: constantRng(0),
    });
    expect(eventOf(fiveHits.events, 'multi-hit')?.hits).toBe(5);

    const alreadyFour = playTurn({
      player: {
        moves: ['test-multi-25'],
        move: 'test-multi-25',
        item: 'loaded-dice',
      },
      opponent: { move: null },
      rng: constantRng(80),
    });
    expect(eventOf(alreadyFour.events, 'multi-hit')?.hits).toBe(4);

    const fixedTwo = playTurn({
      player: {
        moves: ['test-multi-2'],
        move: 'test-multi-2',
        item: 'loaded-dice',
      },
      opponent: { move: null },
      rng: constantRng(0),
    });
    expect(eventOf(fixedTwo.events, 'multi-hit')?.hits).toBe(2);
  });

  it('Loaded Dice shortens ten-hit moves by zero to six hits', () => {
    const base = playTurn({
      player: { moves: ['test-multi-10'], move: 'test-multi-10' },
      opponent: { move: null },
      rng: constantRng(3),
    });
    expect(eventOf(base.events, 'multi-hit')?.hits).toBe(10);

    const dice = playTurn({
      player: {
        moves: ['test-multi-10'],
        move: 'test-multi-10',
        item: 'loaded-dice',
      },
      opponent: { move: null },
      rng: constantRng(3),
    });
    expect(eventOf(dice.events, 'multi-hit')?.hits).toBe(7);
  });

  it('Normal Gem boosts one Normal damaging move and is consumed', () => {
    const baseline = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null },
    });
    const gem = playTurn({
      player: { move: 'test-tackle', item: 'normal-gem' },
      opponent: { move: null },
    });
    expect(damageOn(gem.events, 'opponent')).toBeGreaterThan(
      damageOn(baseline.events, 'opponent'),
    );
    expect(activeOf(gem.state, 'player').heldItemId).toBeNull();
    expect(eventOf(gem.events, 'item-consumed')).toMatchObject({
      side: 'player',
      itemId: 'normal-gem',
    });
  });

  it('Normal Gem is not used by other types or an immune target', () => {
    const rockBase = playTurn({
      player: { moves: ['test-rock-slide'], move: 'test-rock-slide' },
      opponent: { move: null },
    });
    const rock = playTurn({
      player: {
        moves: ['test-rock-slide'],
        move: 'test-rock-slide',
        item: 'normal-gem',
      },
      opponent: { move: null },
    });
    expect(damageOn(rock.events, 'opponent')).toBe(
      damageOn(rockBase.events, 'opponent'),
    );
    expect(activeOf(rock.state, 'player').heldItemId).toBe('normal-gem');

    const defenderHeld = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null, item: 'normal-gem' },
    });
    const defenderBase = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null },
    });
    expect(damageOn(defenderHeld.events, 'opponent')).toBe(
      damageOn(defenderBase.events, 'opponent'),
    );
    expect(activeOf(defenderHeld.state, 'opponent').heldItemId).toBe(
      'normal-gem',
    );

    const immune = playTurn({
      player: { move: 'test-tackle', item: 'normal-gem' },
      opponent: { species: 'test-ghost', move: null },
    });
    expect(damageOn(immune.events, 'opponent')).toBe(0);
    expect(activeOf(immune.state, 'player').heldItemId).toBe('normal-gem');
  });
});

describe('item-b2 hit reactions and stat boosts', () => {
  it('Luminous Moss raises Sp. Def after a Water hit and is consumed', () => {
    const water = playTurn({
      player: { item: 'luminous-moss', move: null },
      opponent: { move: 'test-water-gun' },
    });
    expect(activeOf(water.state, 'player').statStages.spd).toBe(1);
    expect(activeOf(water.state, 'player').heldItemId).toBeNull();
    expect(eventOf(water.events, 'item-activated')?.itemId).toBe(
      'luminous-moss',
    );

    const other = playTurn({
      player: { item: 'luminous-moss', move: null },
      opponent: { move: 'test-fire-blast' },
    });
    expect(activeOf(other.state, 'player').statStages.spd).toBe(0);
    expect(activeOf(other.state, 'player').heldItemId).toBe('luminous-moss');
  });

  it('Maranga Berry raises Sp. Def after a special hit only', () => {
    const special = playTurn({
      player: { item: 'maranga-berry', move: null },
      opponent: { move: 'test-water-gun' },
    });
    expect(activeOf(special.state, 'player').statStages.spd).toBe(1);
    expect(activeOf(special.state, 'player').heldItemId).toBeNull();

    const physical = playTurn({
      player: { item: 'maranga-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(physical.state, 'player').statStages.spd).toBe(0);
    expect(activeOf(physical.state, 'player').heldItemId).toBe(
      'maranga-berry',
    );
  });

  it('Mago Berry heals a third at the pinch threshold and confuses a Speed-lowering nature', () => {
    const hardy = playTurn({
      player: { hp: 48, item: 'mago-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    const healed = activeOf(hardy.state, 'player');
    expect(healed.heldItemId).toBeNull();
    expect(eventOf(hardy.events, 'item-activated')?.itemId).toBe('mago-berry');
    const itemHeals = eventsOf(hardy.events, 'heal').filter(
      (event) => event.side === 'player' && event.source === 'item',
    );
    expect(itemHeals).toHaveLength(1);
    expect(itemHeals[0]?.amount).toBe(Math.max(1, Math.floor(healed.maxHp / 3)));
    expect(
      healed.volatiles.some((volatile) => volatile.id === 'confusion'),
    ).toBe(false);

    const brave = playTurn({
      player: {
        hp: 48,
        item: 'mago-berry',
        move: null,
        extra: { natureId: 'brave' },
      },
      opponent: { move: 'test-tackle' },
    });
    expect(
      activeOf(brave.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);

    const healthy = playTurn({
      player: { hp: 70, item: 'mago-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(healthy.state, 'player').heldItemId).toBe('mago-berry');
  });

  it('Gluttony lets Mago Berry activate at half HP', () => {
    const glutton = playTurn({
      player: {
        species: 'test-glutton',
        hp: 80,
        item: 'mago-berry',
        move: null,
        extra: { abilityId: 'gluttony' },
      },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(glutton.state, 'player').heldItemId).toBeNull();

    const normal = playTurn({
      player: { hp: 80, item: 'mago-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(normal.state, 'player').heldItemId).toBe('mago-berry');
  });

  it('Petaya Berry raises Sp. Atk at the pinch threshold', () => {
    const result = playTurn({
      player: { hp: 48, item: 'petaya-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(result.state, 'player').statStages.spa).toBe(1);
    expect(activeOf(result.state, 'player').heldItemId).toBeNull();
  });
});

describe('item-b2 status and confusion Berries', () => {
  it('Pecha Berry cures poison and toxic but not burns', () => {
    const poison = playTurn({
      player: { item: 'pecha-berry', move: null },
      opponent: { move: 'test-toxic' },
    });
    expect(activeOf(poison.state, 'player').status).toBeNull();
    expect(activeOf(poison.state, 'player').heldItemId).toBeNull();

    const burn = playTurn({
      player: { item: 'pecha-berry', move: null },
      opponent: { move: 'test-will-o-wisp' },
    });
    expect(activeOf(burn.state, 'player').status).toBe('brn');
    expect(activeOf(burn.state, 'player').heldItemId).toBe('pecha-berry');
  });

  it('Pecha Berry cures a status the holder already has on switch-in', () => {
    const state = startBattle({
      playerItem: 'pecha-berry',
      playerExtra: { status: 'psn' },
      opponentMove: null,
    });
    expect(activeOf(state, 'player').status).toBeNull();
    expect(activeOf(state, 'player').heldItemId).toBeNull();
  });

  it('Persim Berry cures confusion only', () => {
    const confused = playTurn({
      player: { item: 'persim-berry', move: null },
      opponent: { move: 'confuse-ray' },
    });
    expect(
      activeOf(confused.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(false);
    expect(activeOf(confused.state, 'player').heldItemId).toBeNull();

    const untouched = playTurn({
      player: { item: 'persim-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(untouched.state, 'player').heldItemId).toBe(
      'persim-berry',
    );
  });

  it('Lum Berry cures any status and confusion', () => {
    const poisoned = playTurn({
      player: { item: 'lum-berry', move: null },
      opponent: { move: 'test-toxic' },
    });
    expect(activeOf(poisoned.state, 'player').status).toBeNull();
    expect(activeOf(poisoned.state, 'player').heldItemId).toBeNull();

    const confused = playTurn({
      player: { item: 'lum-berry', move: null },
      opponent: { move: 'confuse-ray' },
    });
    expect(
      activeOf(confused.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(false);
    expect(activeOf(confused.state, 'player').heldItemId).toBeNull();

    const untouched = playTurn({
      player: { item: 'lum-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(untouched.state, 'player').heldItemId).toBe('lum-berry');
  });
});

describe('item-b2 mental and mirror items', () => {
  it('Mental Herb cures Taunt before the holder acts', () => {
    const withHerb = playTurn({
      player: {
        species: 'test-slow',
        moves: ['test-swords-dance'],
        move: 'test-swords-dance',
        item: 'mental-herb',
      },
      opponent: { species: 'test-fast', move: 'taunt' },
    });
    expect(activeOf(withHerb.state, 'player').statStages.atk).toBe(2);
    expect(activeOf(withHerb.state, 'player').heldItemId).toBeNull();
    expect(
      activeOf(withHerb.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'taunt',
      ),
    ).toBe(false);

    const without = playTurn({
      player: {
        species: 'test-slow',
        moves: ['test-swords-dance'],
        move: 'test-swords-dance',
      },
      opponent: { species: 'test-fast', move: 'taunt' },
    });
    expect(activeOf(without.state, 'player').statStages.atk).toBe(0);
    expect(
      activeOf(without.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'taunt',
      ),
    ).toBe(true);
    expect(
      eventsOf(without.events, 'move-blocked').some(
        (event) => event.reason === 'taunt' && event.side === 'player',
      ),
    ).toBe(true);
  });

  it('Mental Herb cures other blocked volatiles such as Torment', () => {
    const result = playTurn({
      player: { item: 'mental-herb', move: null },
      opponent: { move: 'torment' },
    });
    expect(
      activeOf(result.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'torment',
      ),
    ).toBe(false);
    expect(activeOf(result.state, 'player').heldItemId).toBeNull();
  });

  it('Mental Herb is not used when there is nothing to cure', () => {
    const result = playTurn({
      player: { item: 'mental-herb', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(result.state, 'player').heldItemId).toBe('mental-herb');
  });

  it('Mirror Herb copies an opposing boost after the move that caused it', () => {
    const result = playTurn({
      player: { item: 'mirror-herb', move: null },
      opponent: { move: 'test-swords-dance' },
    });
    expect(activeOf(result.state, 'player').statStages.atk).toBe(2);
    expect(activeOf(result.state, 'player').heldItemId).toBeNull();
    expect(eventOf(result.events, 'item-activated')?.itemId).toBe(
      'mirror-herb',
    );
  });

  it('Mirror Herb ignores boosts the foe already had when the holder entered', () => {
    const result = playTurn({
      player: { item: 'mirror-herb', move: null },
      opponent: {
        move: 'test-tackle',
        extra: { statStages: { atk: 2 } },
      },
    });
    expect(activeOf(result.state, 'player').statStages.atk).toBe(0);
    expect(activeOf(result.state, 'player').heldItemId).toBe('mirror-herb');
  });

  it('Mirror Herb is not used when the opponent does not boost', () => {
    const result = playTurn({
      player: { item: 'mirror-herb', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(result.state, 'player').heldItemId).toBe('mirror-herb');
  });

  it("Mirror Herb copies a boost the holder itself caused on the foe", () => {
    const result = playTurn({
      player: {
        moves: ['swagger'],
        move: 'swagger',
        item: 'mirror-herb',
      },
      opponent: { move: null },
    });
    expect(activeOf(result.state, 'player').statStages.atk).toBe(2);
    expect(activeOf(result.state, 'player').heldItemId).toBeNull();
  });
});

describe('item-b2 Metronome item', () => {
  it('boosts consecutive uses of the same move and resets on a different move', () => {
    let state = startBattle({
      playerMoves: ['test-tackle', 'test-water-gun'],
      playerItem: 'metronome',
      opponentMove: null,
    });
    const first = runTurn(state, 'test-tackle', null);
    const firstDamage = damageOn(first.events, 'opponent');
    state = first.state;
    const second = runTurn(state, 'test-tackle', null);
    const secondDamage = damageOn(second.events, 'opponent');
    state = second.state;
    const third = runTurn(state, 'test-water-gun', null);
    state = third.state;
    const fourth = runTurn(state, 'test-tackle', null);
    const fourthDamage = damageOn(fourth.events, 'opponent');

    expect(secondDamage).toBeGreaterThan(firstDamage);
    expect(fourthDamage).toBe(firstDamage);
    expect(activeOf(fourth.state, 'player').heldItemId).toBe('metronome');
  });
});

describe('item-b2 Micle Berry', () => {
  it('activates at end of turn and boosts the next move accuracy once', () => {
    let state = startBattle({
      playerHp: 20,
      playerItem: 'micle-berry',
      playerMoves: ['test-low-accuracy'],
      opponentMove: null,
    });
    const first = runTurn(state, null, null);
    expect(activeOf(first.state, 'player').heldItemId).toBeNull();
    expect(
      activeOf(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'micle-berry',
      ),
    ).toBe(true);
    state = first.state;

    const second = runTurn(state, 'test-low-accuracy', null, constantRng(58));
    expect(damageOn(second.events, 'opponent')).toBeGreaterThan(0);
    expect(
      activeOf(second.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'micle-berry',
      ),
    ).toBe(false);

    let bare = startBattle({
      playerHp: 20,
      playerMoves: ['test-low-accuracy'],
      opponentMove: null,
    });
    bare = runTurn(bare, null, null).state;
    const missed = runTurn(bare, 'test-low-accuracy', null, constantRng(58));
    expect(damageOn(missed.events, 'opponent')).toBe(0);
    expect(
      eventsOf(missed.events, 'move-missed').some(
        (event) => event.side === 'player',
      ),
    ).toBe(true);
  });

  it('Gluttony lets Micle Berry activate at half HP', () => {
    let glutton = startBattle({
      playerSpecies: 'test-glutton',
      playerHp: 80,
      playerItem: 'micle-berry',
      playerExtra: { abilityId: 'gluttony' },
      opponentMove: null,
    });
    glutton = runTurn(glutton, null, null).state;
    expect(activeOf(glutton, 'player').heldItemId).toBeNull();

    let normal = startBattle({
      playerHp: 80,
      playerItem: 'micle-berry',
      opponentMove: null,
    });
    normal = runTurn(normal, null, null).state;
    expect(activeOf(normal, 'player').heldItemId).toBe('micle-berry');
  });
});

describe('item-b2 Misty Seed', () => {
  it('raises Sp. Def on Misty Terrain and only on that terrain or weather', () => {
    const set = playTurn({
      player: { item: 'misty-seed', move: null },
      opponent: { move: 'test-misty-terrain' },
    });
    expect(activeOf(set.state, 'player').statStages.spd).toBe(1);
    expect(activeOf(set.state, 'player').heldItemId).toBeNull();

    const other = playTurn({
      player: { item: 'misty-seed', move: null },
      opponent: { move: 'test-grassy-terrain' },
    });
    expect(activeOf(other.state, 'player').statStages.spd).toBe(0);
    expect(activeOf(other.state, 'player').heldItemId).toBe('misty-seed');

    const weather = playTurn({
      player: { item: 'misty-seed', move: null },
      opponent: { move: 'test-rain-dance' },
    });
    expect(activeOf(weather.state, 'player').heldItemId).toBe('misty-seed');
  });

  it('raises Sp. Def when switched in under Misty Terrain', () => {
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
            heldItemId: 'misty-seed',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-misty-terrain' }],
        }),
      ]),
    });
    let state = createBattle(init, CONTENT, constantRng(1)).state;
    state = runTurn(state, null, 'test-misty-terrain').state;
    state = resolveTurn(
      state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: { type: 'none' } },
      CONTENT,
      constantRng(1),
    ).state;
    const incoming = state.player.party[1]!;
    expect(state.player.activeIndex).toBe(1);
    expect(incoming.statStages.spd).toBe(1);
    expect(incoming.heldItemId).toBeNull();
  });
});

describe('item-b2 resistance Berries', () => {
  const CASES = [
    {
      itemId: 'occa-berry',
      moveId: 'test-fire-blast',
      species: 'test-grass',
    },
    {
      itemId: 'passho-berry',
      moveId: 'test-water-gun',
      species: 'test-fire',
    },
    {
      itemId: 'payapa-berry',
      moveId: 'test-psychic-hit',
      species: 'test-fighting',
    },
  ] as const;

  it.each(CASES)(
    '$itemId halves only a super-effective $moveId hit',
    ({ itemId, moveId, species }) => {
      const baseline = playTurn({
        player: { species, move: null },
        opponent: { move: moveId },
      });
      const resisted = playTurn({
        player: { species, item: itemId, move: null },
        opponent: { move: moveId },
      });
      expect(damageOn(resisted.events, 'player')).toBeLessThan(
        damageOn(baseline.events, 'player'),
      );
      expect(activeOf(resisted.state, 'player').heldItemId).toBeNull();
      expect(eventOf(resisted.events, 'item-activated')?.itemId).toBe(itemId);
    },
  );

  it('resistance Berries do not activate on non-super-effective hits', () => {
    const notVeryEffective = playTurn({
      player: { species: 'test-water', item: 'occa-berry', move: null },
      opponent: { move: 'test-fire-blast' },
    });
    expect(activeOf(notVeryEffective.state, 'player').heldItemId).toBe(
      'occa-berry',
    );

    const neutral = playTurn({
      player: { species: 'test-normal', item: 'passho-berry', move: null },
      opponent: { move: 'test-water-gun' },
    });
    expect(activeOf(neutral.state, 'player').heldItemId).toBe('passho-berry');
  });
});

describe('item-b2 Metal Powder', () => {
  it("doubles only an untransformed Ditto defender's Defense", () => {
    const base = playTurn({
      player: { move: 'test-tackle' },
      opponent: { species: 'ditto', move: null },
    });
    const powder = playTurn({
      player: { move: 'test-tackle' },
      opponent: { species: 'ditto', item: 'metal-powder', move: null },
    });
    expect(damageOn(powder.events, 'opponent')).toBeLessThan(
      damageOn(base.events, 'opponent'),
    );

    const nonDitto = playTurn({
      player: { move: 'test-tackle' },
      opponent: { species: 'test-normal', item: 'metal-powder', move: null },
    });
    const nonDittoBase = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null },
    });
    expect(damageOn(nonDitto.events, 'opponent')).toBe(
      damageOn(nonDittoBase.events, 'opponent'),
    );

    const special = playTurn({
      player: { move: 'test-water-gun' },
      opponent: { species: 'ditto', item: 'metal-powder', move: null },
    });
    const specialBase = playTurn({
      player: { move: 'test-water-gun' },
      opponent: { species: 'ditto', move: null },
    });
    expect(damageOn(special.events, 'opponent')).toBe(
      damageOn(specialBase.events, 'opponent'),
    );

    const transformed = playTurn({
      player: { move: 'test-tackle' },
      opponent: {
        species: 'ditto',
        item: 'metal-powder',
        move: null,
        extra: { volatiles: [{ id: 'transformed' }] },
      },
    });
    expect(damageOn(transformed.events, 'opponent')).toBe(
      damageOn(base.events, 'opponent'),
    );
  });
});

describe('item-b2 Arceus plates and Poison Memory', () => {
  it('Arceus plates cannot be knocked off from an Arceus holder', () => {
    for (const plate of ['meadow-plate', 'mind-plate', 'pixie-plate']) {
      const protectedHolder = playTurn({
        player: { moves: ['knock-off'], move: 'knock-off' },
        opponent: { species: 'arceus', item: plate, move: null },
      });
      expect(activeOf(protectedHolder.state, 'opponent').heldItemId).toBe(
        plate,
      );

      const bare = playTurn({
        player: { moves: ['knock-off'], move: 'knock-off' },
        opponent: { item: plate, move: null },
      });
      expect(activeOf(bare.state, 'opponent').heldItemId).toBeNull();
    }

    const sourceArceus = playTurn({
      player: {
        species: 'arceus',
        moves: ['trick'],
        move: 'trick',
        item: 'magnet',
      },
      opponent: { item: 'meadow-plate', move: null },
    });
    expect(activeOf(sourceArceus.state, 'opponent').heldItemId).toBe(
      'meadow-plate',
    );
    expect(activeOf(sourceArceus.state, 'player').heldItemId).toBe('magnet');
  });

  it('Poison Memory changes only Multi-Attack to Poison', () => {
    const baseline = playTurn({
      player: { species: 'silvally', moves: ['multi-attack'], move: 'multi-attack' },
      opponent: { species: 'test-fairy', move: null },
    });
    const memory = playTurn({
      player: {
        species: 'silvally',
        moves: ['multi-attack'],
        move: 'multi-attack',
        item: 'poison-memory',
      },
      opponent: { species: 'test-fairy', move: null },
    });
    expect(damageOn(memory.events, 'opponent')).toBeGreaterThan(
      damageOn(baseline.events, 'opponent'),
    );

    const otherMove = playTurn({
      player: { species: 'silvally', move: 'test-tackle', item: 'poison-memory' },
      opponent: { species: 'test-fairy', move: null },
    });
    const otherBase = playTurn({
      player: { species: 'silvally', move: 'test-tackle' },
      opponent: { species: 'test-fairy', move: null },
    });
    expect(damageOn(otherMove.events, 'opponent')).toBe(
      damageOn(otherBase.events, 'opponent'),
    );
  });

  it('Poison Memory cannot be taken from or by Silvally', () => {
    const held = playTurn({
      player: { moves: ['knock-off'], move: 'knock-off' },
      opponent: { species: 'silvally', item: 'poison-memory', move: null },
    });
    expect(activeOf(held.state, 'opponent').heldItemId).toBe('poison-memory');

    const bare = playTurn({
      player: { moves: ['knock-off'], move: 'knock-off' },
      opponent: { item: 'poison-memory', move: null },
    });
    expect(activeOf(bare.state, 'opponent').heldItemId).toBeNull();

    const source = playTurn({
      player: {
        species: 'silvally',
        moves: ['trick'],
        move: 'trick',
        item: 'magnet',
      },
      opponent: { item: 'poison-memory', move: null },
    });
    expect(activeOf(source.state, 'opponent').heldItemId).toBe(
      'poison-memory',
    );
  });
});

describe('item-b2 Muscle Band', () => {
  it('boosts physical moves for the attacker only', () => {
    const physicalBase = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null },
    });
    const physical = playTurn({
      player: { move: 'test-tackle', item: 'muscle-band' },
      opponent: { move: null },
    });
    expect(damageOn(physical.events, 'opponent')).toBeGreaterThan(
      damageOn(physicalBase.events, 'opponent'),
    );
    expect(activeOf(physical.state, 'player').heldItemId).toBe('muscle-band');

    const specialBase = playTurn({
      player: { move: 'test-water-gun' },
      opponent: { move: null },
    });
    const special = playTurn({
      player: { move: 'test-water-gun', item: 'muscle-band' },
      opponent: { move: null },
    });
    expect(damageOn(special.events, 'opponent')).toBe(
      damageOn(specialBase.events, 'opponent'),
    );

    const defenderHeld = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null, item: 'muscle-band' },
    });
    expect(damageOn(defenderHeld.events, 'opponent')).toBe(
      damageOn(physicalBase.events, 'opponent'),
    );
  });
});
