import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_IMPLEMENTATIONS,
  BATTLE_HANDLER_REGISTRY,
  ITEM_HANDLER_IMPLEMENTATIONS,
  createBattle,
  resolveTurn,
  type BattleCombatantInit,
  type BattleContent,
  type BattleEvent,
  type BattleHandlerImplementation,
  type BattleRng,
  type BattleState,
  type Combatant,
  type MoveRecord,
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
  makeMon,
  makeMove,
  makeSide,
  makeSpecies,
  singleBattle,
} from './support/battle-fixtures';

const ASSIGNED_ITEM_IDS = [
  'power-anklet',
  'power-band',
  'power-belt',
  'power-bracer',
  'power-herb',
  'power-lens',
  'power-weight',
  'protective-pads',
  'psychic-memory',
  'psychic-seed',
  'punching-glove',
  'quick-claw',
  'quick-powder',
  'rawst-berry',
  'razor-claw',
  'razor-fang',
  'red-card',
  'rindo-berry',
  'ring-target',
  'rock-memory',
  'rocky-helmet',
  'room-service',
  'roseli-berry',
  'rowap-berry',
  'safety-goggles',
  'salac-berry',
  'scope-lens',
  'sharp-beak',
  'shed-shell',
  'shell-bell',
  'shock-drive',
  'shuca-berry',
  'silver-powder',
] as const;

const ASSIGNED_ITEM_SET: ReadonlySet<string> = new Set(ASSIGNED_ITEM_IDS);
const ASSIGNED_ITEMS = REAL_ITEMS.filter((item) =>
  ASSIGNED_ITEM_SET.has(item.id),
);

const EXTRA_MOVES: readonly MoveRecord[] = [
  makeMove({ id: 'test-flying-hit', type: 'flying', basePower: 60 }),
  makeMove({ id: 'test-bug-hit', type: 'bug', basePower: 60 }),
  makeMove({ id: 'test-grass-hit', type: 'grass', basePower: 60 }),
  makeMove({ id: 'test-ground-hit', type: 'ground', basePower: 60 }),
  makeMove({ id: 'test-fairy-hit', type: 'fairy', basePower: 60 }),
  makeMove({
    id: 'test-contact-hit',
    basePower: 60,
    flags: ['contact'],
  }),
  makeMove({
    id: 'test-punch-hit',
    basePower: 60,
    flags: ['contact', 'punch'],
  }),
  makeMove({
    id: 'test-powder',
    category: 'status',
    basePower: null,
    flags: ['powder'],
    effect: { kind: 'status', condition: 'slp' },
  }),
  makeMove({
    id: 'test-nuke',
    basePower: 250,
    flags: ['contact'],
  }),
  makeMove({
    id: 'test-flinch-1',
    basePower: 40,
    effect: { kind: 'secondary', secondary: { chance: 1, flinch: true } },
  }),
  makeMove({
    id: 'test-speed-up',
    category: 'status',
    target: 'self',
    basePower: null,
    effect: { kind: 'stat-stage', boosts: { spe: 1 } },
  }),
  makeMove({
    id: 'solar-beam',
    type: 'grass',
    category: 'special',
    basePower: 120,
    flags: ['charge'],
    effect: { kind: 'bespoke', handlerId: 'solar-beam' },
  }),
  makeMove({ id: 'multi-attack', basePower: 120 }),
  makeMove({
    id: 'techno-blast',
    type: 'normal',
    category: 'special',
    basePower: 120,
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
    basePower: null,
    effect: { kind: 'bespoke', handlerId: 'trick' },
  }),
  makeMove({
    id: 'mean-look',
    category: 'status',
    basePower: null,
    effect: { kind: 'bespoke', handlerId: 'mean-look' },
  }),
  makeMove({
    id: 'test-trick-room',
    category: 'status',
    target: 'all',
    basePower: null,
    effect: { kind: 'bespoke', handlerId: 'test-trick-room' },
  }),
  makeMove({
    id: 'trick-room',
    category: 'status',
    target: 'all',
    basePower: null,
    effect: { kind: 'bespoke', handlerId: 'trick-room' },
  }),
  makeMove({
    id: 'fairy-lock',
    category: 'status',
    target: 'all',
    basePower: null,
    effect: { kind: 'bespoke', handlerId: 'fairy-lock' },
  }),
];

const CUSTOM_MONS = [
  makeMon({ id: 'ditto', types: ['normal'] }),
  makeMon({ id: 'silvally', types: ['normal'] }),
  makeMon({ id: 'genesect', types: ['bug', 'steel'] }),
  makeMon({ id: 'test-mid', types: ['normal'], baseStats: { spe: 150 } }),
  makeMon({ id: 'test-bird-fire', types: ['flying', 'fire'] }),
  makeMon({
    id: 'test-klutz',
    types: ['normal'],
    baseStats: { spe: 150 },
    abilityId: 'klutz',
  }),
  makeMon({ id: 'test-glutton', types: ['normal'], abilityId: 'gluttony' }),
  makeMon({
    id: 'test-magic-guard',
    types: ['normal'],
    abilityId: 'magic-guard',
  }),
  makeMon({
    id: 'test-arena-trap',
    types: ['normal'],
    abilityId: 'arena-trap',
  }),
  makeMon({ id: 'test-levitate', types: ['normal'], abilityId: 'levitate' }),
  makeMon({
    id: 'test-mycelium',
    types: ['normal'],
    baseStats: { spe: 50 },
    abilityId: 'mycelium-might',
  }),
  makeMon({ id: 'test-ripen', types: ['normal'], abilityId: 'ripen' }),
  makeMon({
    id: 'test-levitate-flying',
    types: ['flying'],
    abilityId: 'levitate',
  }),
] as const;

const IMPOSTER_DITTO_SPECIES = makeSpecies({
  id: 'test-imposter-ditto',
  name: 'Ditto',
});
const IMPOSTER_DITTO_FORM = makeForm({
  key: 'test-imposter-ditto',
  types: ['normal'],
  abilityId: 'imposter',
});

const CUSTOM_SPECIES = [
  CUSTOM_MONS[0].species,
  { ...CUSTOM_MONS[1].species, dexNumber: 773 },
  { ...CUSTOM_MONS[2].species, dexNumber: 649 },
  CUSTOM_MONS[3].species,
  CUSTOM_MONS[4].species,
  CUSTOM_MONS[5].species,
  CUSTOM_MONS[6].species,
  CUSTOM_MONS[7].species,
  CUSTOM_MONS[8].species,
  CUSTOM_MONS[9].species,
  CUSTOM_MONS[10].species,
  CUSTOM_MONS[11].species,
  CUSTOM_MONS[12].species,
  IMPOSTER_DITTO_SPECIES,
];

const CUSTOM_FORMS = [
  ...CUSTOM_MONS.flatMap((mon) => mon.forms),
  IMPOSTER_DITTO_FORM,
];

const ABILITIES = [
  ...STANDARD_ABILITIES,
  makeAbility('gluttony', 'Gluttony', 'gluttony'),
  makeAbility('magic-guard', 'Magic Guard', 'magic-guard'),
  makeAbility('arena-trap', 'Arena Trap', 'arena-trap'),
  makeAbility('magnet-pull', 'Magnet Pull', 'magnet-pull'),
  makeAbility('levitate', 'Levitate', 'levitate'),
  makeAbility('imposter', 'Imposter', 'imposter'),
  makeAbility('mycelium-might', 'Mycelium Might', 'mycelium-might'),
  makeAbility('klutz', 'Klutz', 'klutz'),
  makeAbility('ripen', 'Ripen'),
];

const TEST_TRICK_ROOM_HANDLER: BattleHandlerImplementation = {
  kind: 'move',
  handlerId: 'test-trick-room',
  hooks: {
    'move-effect': (context) => {
      context.setTrickRoom();
    },
  },
};

function contentWith(
  options: { handlers?: readonly BattleHandlerImplementation[] } = {},
): BattleContent {
  return buildBattleContent({
    moves: [...STANDARD_MOVES, ...EXTRA_MOVES],
    abilities: ABILITIES,
    items: [...ASSIGNED_ITEMS],
    species: [...STANDARD_SPECIES, ...CUSTOM_SPECIES],
    forms: [...STANDARD_FORMS, ...CUSTOM_FORMS],
    ...(options.handlers === undefined
      ? {}
      : { handlers: options.handlers }),
  });
}

const CONTENT = contentWith();
const TRICK_ROOM_CONTENT = contentWith({
  handlers: [...BATTLE_HANDLER_IMPLEMENTATIONS, TEST_TRICK_ROOM_HANDLER],
});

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

function itemActivated(
  events: readonly BattleEvent[],
  itemId: string,
): boolean {
  return eventsOf(events, 'item-activated').some(
    (event) => event.itemId === itemId,
  );
}

/**
 * A deterministic RNG that reports the bounds of its crit rolls. The engine
 * only considers a critical hit when `nextInt(threshold)` rolls zero, so a
 * stage-0 roll has bound 24 and a +1 stage roll has bound 8.
 */
function critBoundRng(): { rng: BattleRng; bounds: number[] } {
  const bounds: number[] = [];
  return {
    bounds,
    rng: {
      nextInt: (maxExclusive: number): number => {
        bounds.push(maxExclusive);
        if (maxExclusive === 8) return 0;
        return 1;
      },
    },
  };
}

describe('batch item-c1 registration', () => {
  it('registers every assigned id with a runtime hook and no hollow handler', () => {
    expect(ASSIGNED_ITEM_IDS).toHaveLength(33);
    expect(ASSIGNED_ITEMS).toHaveLength(33);
    for (const handlerId of ASSIGNED_ITEM_IDS) {
      expect(ITEM_HANDLER_IMPLEMENTATIONS, handlerId).toContain(handlerId);
      const implementation = BATTLE_HANDLER_REGISTRY.get('item', handlerId);
      expect(implementation, handlerId).toBeDefined();
      expect(implementation?.kind, handlerId).toBe('item');
      expect(
        Object.keys(implementation?.hooks ?? {}).length,
        handlerId,
      ).toBeGreaterThan(0);
    }
  });
});

describe('power items', () => {
  const POWER_ITEMS = [
    'power-anklet',
    'power-band',
    'power-belt',
    'power-bracer',
    'power-lens',
    'power-weight',
  ] as const;

  it.each(POWER_ITEMS)('%s halves the holder Speed', (itemId) => {
    const baseline = playTurn({
      player: { species: 'test-mid', move: 'test-tackle' },
      opponent: { species: 'test-normal', move: 'test-tackle' },
    });
    expect(moveUsedSides(baseline.events)).toEqual(['player', 'opponent']);

    const withItem = playTurn({
      player: { species: 'test-mid', move: 'test-tackle', item: itemId },
      opponent: { species: 'test-normal', move: 'test-tackle' },
    });
    expect(moveUsedSides(withItem.events)).toEqual(['opponent', 'player']);
    expect(activeOf(withItem.state, 'player').heldItemId).toBe(itemId);
    expect(activeOf(withItem.state, 'player').statStages.spe).toBe(0);
  });

  it('power items keep working while the holder has Klutz', () => {
    const result = playTurn({
      player: {
        species: 'test-klutz',
        move: 'test-tackle',
        item: 'power-anklet',
        extra: { abilityId: 'klutz' },
      },
      opponent: { species: 'test-normal', move: 'test-tackle' },
    });
    expect(moveUsedSides(result.events)).toEqual(['opponent', 'player']);
    expect(activeOf(result.state, 'player').heldItemId).toBe('power-anklet');
  });
});

describe('type-boosting items', () => {
  const CASES: readonly (readonly [string, string])[] = [
    ['sharp-beak', 'test-flying-hit'],
    ['silver-powder', 'test-bug-hit'],
  ];

  it.each(CASES)('%s boosts only its matching move type', (itemId, moveId) => {
    const baseline = playTurn({
      player: { move: moveId },
      opponent: { move: null },
    });
    const boosted = playTurn({
      player: { move: moveId, item: itemId },
      opponent: { move: null },
    });
    const baseDamage = damageOn(baseline.events, 'opponent');
    expect(baseDamage).toBeGreaterThan(0);
    expect(damageOn(boosted.events, 'opponent')).toBe(
      Math.floor(baseDamage * (4915 / 4096)),
    );
    expect(itemActivated(boosted.events, itemId)).toBe(true);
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
    expect(itemActivated(wrongType.events, itemId)).toBe(false);

    const defenderHeld = playTurn({
      player: { move: moveId },
      opponent: { move: null, item: itemId },
    });
    expect(damageOn(defenderHeld.events, 'opponent')).toBe(baseDamage);
  });
});

describe('critical-hit stage items', () => {
  it.each(['razor-claw', 'scope-lens'] as const)(
    '%s raises the holder critical-hit stage by one',
    (itemId) => {
      const baseline = critBoundRng();
      const base = playTurn({
        player: { move: 'test-tackle' },
        opponent: { move: null },
        rng: baseline.rng,
      });
      expect(baseline.bounds[0]).toBe(24);
      expect(eventOf(base.events, 'critical-hit')).toBeUndefined();

      const withItem = critBoundRng();
      const boosted = playTurn({
        player: { move: 'test-tackle', item: itemId },
        opponent: { move: null },
        rng: withItem.rng,
      });
      expect(withItem.bounds[0]).toBe(8);
      expect(eventOf(boosted.events, 'critical-hit')).toBeDefined();
      expect(activeOf(boosted.state, 'player').heldItemId).toBe(itemId);
    },
  );
});

describe('Memory and Drive type overrides', () => {
  it('Psychic Memory changes Multi-Attack to Psychic', () => {
    const withoutMemory = playTurn({
      player: { move: 'multi-attack' },
      opponent: { species: 'test-fighting', move: null },
    });
    const withMemory = playTurn({
      player: { move: 'multi-attack', item: 'psychic-memory' },
      opponent: { species: 'test-fighting', move: null },
    });
    expect(eventOf(withoutMemory.events, 'effectiveness')).toBeUndefined();
    expect(eventOf(withMemory.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );
    expect(activeOf(withMemory.state, 'player').heldItemId).toBe(
      'psychic-memory',
    );

    const unrelated = playTurn({
      player: { move: 'test-tackle', item: 'psychic-memory' },
      opponent: { move: null },
    });
    expect(eventOf(unrelated.events, 'effectiveness')).toBeUndefined();
  });

  it('Rock Memory changes Multi-Attack to Rock', () => {
    const withoutMemory = playTurn({
      player: { move: 'multi-attack' },
      opponent: { species: 'test-ghost', move: null },
    });
    const withMemory = playTurn({
      player: { move: 'multi-attack', item: 'rock-memory' },
      opponent: { species: 'test-ghost', move: null },
    });
    expect(eventOf(withoutMemory.events, 'move-immune')).toBeDefined();
    expect(eventOf(withMemory.events, 'move-immune')).toBeUndefined();
    expect(damageOn(withMemory.events, 'opponent')).toBeGreaterThan(0);
    expect(activeOf(withMemory.state, 'player').heldItemId).toBe(
      'rock-memory',
    );
  });

  it('Shock Drive changes Techno Blast to Electric', () => {
    const withoutDrive = playTurn({
      player: { move: 'techno-blast' },
      opponent: { species: 'test-flying', move: null },
    });
    const withDrive = playTurn({
      player: { move: 'techno-blast', item: 'shock-drive' },
      opponent: { species: 'test-flying', move: null },
    });
    expect(eventOf(withoutDrive.events, 'effectiveness')).toBeUndefined();
    expect(eventOf(withDrive.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );
    expect(activeOf(withDrive.state, 'player').heldItemId).toBe('shock-drive');

    const unrelated = playTurn({
      player: { move: 'test-tackle', item: 'shock-drive' },
      opponent: { species: 'test-flying', move: null },
    });
    expect(eventOf(unrelated.events, 'effectiveness')).toBeUndefined();
  });

  it('protects Memories and Drives from Knock Off when species match', () => {
    const silvally = playTurn({
      player: { move: 'knock-off' },
      opponent: { species: 'silvally', item: 'psychic-memory', move: null },
    });
    expect(activeOf(silvally.state, 'opponent').heldItemId).toBe(
      'psychic-memory',
    );

    const genesect = playTurn({
      player: { move: 'knock-off' },
      opponent: { species: 'genesect', item: 'shock-drive', move: null },
    });
    expect(activeOf(genesect.state, 'opponent').heldItemId).toBe(
      'shock-drive',
    );

    const normal = playTurn({
      player: { move: 'knock-off' },
      opponent: { species: 'test-normal', item: 'psychic-memory', move: null },
    });
    expect(activeOf(normal.state, 'opponent').heldItemId).toBeNull();

    // Knock Off passes the holder as both sides, so only the holder's
    // species protects the item. Trick passes the real source side.
    const tricked = playTurn({
      player: {
        species: 'silvally',
        move: 'trick',
        item: 'power-band',
      },
      opponent: { species: 'test-normal', item: 'rock-memory', move: null },
    });
    expect(activeOf(tricked.state, 'opponent').heldItemId).toBe(
      'rock-memory',
    );
    expect(activeOf(tricked.state, 'player').heldItemId).toBe('power-band');
  });
});

describe('Quick Powder', () => {
  it('doubles a Ditto Speed but not another species', () => {
    const baseline = playTurn({
      player: { species: 'ditto', move: 'test-tackle' },
      opponent: { species: 'test-mid', move: 'test-tackle' },
    });
    expect(moveUsedSides(baseline.events)).toEqual(['opponent', 'player']);

    const boosted = playTurn({
      player: { species: 'ditto', move: 'test-tackle', item: 'quick-powder' },
      opponent: { species: 'test-mid', move: 'test-tackle' },
    });
    expect(moveUsedSides(boosted.events)).toEqual(['player', 'opponent']);
    expect(activeOf(boosted.state, 'player').heldItemId).toBe('quick-powder');

    const otherSpecies = playTurn({
      player: {
        species: 'test-normal',
        move: 'test-tackle',
        item: 'quick-powder',
      },
      opponent: { species: 'test-mid', move: 'test-tackle' },
    });
    expect(moveUsedSides(otherSpecies.events)).toEqual([
      'opponent',
      'player',
    ]);
  });

  it('does not double the Speed of a transformed Ditto', () => {
    const started = createBattle(
      singleBattle({
        playerSpecies: 'test-imposter-ditto',
        playerMoves: ['test-tackle'],
        playerExtra: {
          abilityId: 'imposter',
          heldItemId: 'quick-powder',
        },
        opponentSpecies: 'test-fast',
        opponentMoves: ['test-tackle', 'test-speed-up'],
      }),
      CONTENT,
      constantRng(1),
    );
    const turn1 = resolveTurn(
      started.state,
      {
        player: { type: 'move', moveId: 'test-tackle' },
        opponent: { type: 'move', moveId: 'test-speed-up' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(activeOf(turn1.state, 'player').transform).toBeDefined();
    expect(activeOf(turn1.state, 'opponent').statStages.spe).toBe(1);

    const turn2 = resolveTurn(
      turn1.state,
      {
        player: { type: 'move', moveId: 'test-tackle' },
        opponent: { type: 'move', moveId: 'test-tackle' },
      },
      CONTENT,
      constantRng(1),
    );
    // The transformed Ditto has the target's 200 Speed and must not double to
    // 400; the opponent's +1 Speed stage (300) therefore moves first.
    expect(moveUsedSides(turn2.events)).toEqual(['opponent', 'player']);
  });
});

describe('Quick Claw', () => {
  it('adds fractional priority on a 1-in-5 roll without being consumed', () => {
    const baseline = playTurn({
      player: { species: 'test-slow', move: 'test-tackle' },
      opponent: { species: 'test-fast', move: 'test-tackle' },
    });
    expect(moveUsedSides(baseline.events)).toEqual(['opponent', 'player']);

    const success = playTurn({
      player: {
        species: 'test-slow',
        move: 'test-tackle',
        item: 'quick-claw',
      },
      opponent: { species: 'test-fast', move: 'test-tackle' },
      rng: constantRng(0),
    });
    expect(moveUsedSides(success.events)).toEqual(['player', 'opponent']);
    expect(
      eventsOf(success.events, 'item-activated').filter(
        (event) => event.itemId === 'quick-claw',
      ),
    ).toHaveLength(1);
    expect(activeOf(success.state, 'player').heldItemId).toBe('quick-claw');

    const failure = playTurn({
      player: {
        species: 'test-slow',
        move: 'test-tackle',
        item: 'quick-claw',
      },
      opponent: { species: 'test-fast', move: 'test-tackle' },
      rng: constantRng(1),
    });
    expect(moveUsedSides(failure.events)).toEqual(['opponent', 'player']);
    expect(itemActivated(failure.events, 'quick-claw')).toBe(false);
  });

  it('does not roll for Mycelium Might status moves', () => {
    const result = playTurn({
      player: {
        species: 'test-mycelium',
        move: 'test-swords-dance',
        item: 'quick-claw',
        extra: { abilityId: 'mycelium-might' },
      },
      opponent: { species: 'test-fast', move: 'test-tackle' },
      rng: constantRng(0),
    });
    expect(itemActivated(result.events, 'quick-claw')).toBe(false);
    expect(activeOf(result.state, 'player').heldItemId).toBe('quick-claw');
  });
});

describe('status and pinch Berries', () => {
  it('Rawst Berry cures a burn and is consumed', () => {
    const control = playTurn({
      player: { move: null },
      opponent: { move: 'test-will-o-wisp' },
    });
    expect(activeOf(control.state, 'player').status).toBe('brn');

    const cured = playTurn({
      player: { item: 'rawst-berry', move: null },
      opponent: { move: 'test-will-o-wisp' },
    });
    expect(activeOf(cured.state, 'player').status).toBeNull();
    expect(activeOf(cured.state, 'player').heldItemId).toBeNull();
    expect(itemActivated(cured.events, 'rawst-berry')).toBe(true);
  });

  it('Rawst Berry does not cure another status', () => {
    const result = playTurn({
      player: { item: 'rawst-berry', move: null },
      opponent: { move: 'test-poison' },
    });
    expect(activeOf(result.state, 'player').status).toBe('psn');
    expect(activeOf(result.state, 'player').heldItemId).toBe('rawst-berry');
    expect(itemActivated(result.events, 'rawst-berry')).toBe(false);
  });

  it('Rawst Berry cures a pre-existing burn on switch-in', () => {
    const started = createBattle(
      singleBattle({
        playerSpecies: 'test-normal',
        playerMoves: ['test-tackle'],
        playerExtra: { heldItemId: 'rawst-berry', status: 'brn' },
        opponentSpecies: 'test-normal',
        opponentMoves: ['test-tackle'],
      }),
      CONTENT,
      constantRng(1),
    );
    expect(started.state.player.party[0]!.status).toBeNull();
    expect(started.state.player.party[0]!.heldItemId).toBeNull();
  });

  it('Salac Berry raises Speed at one quarter HP and is consumed', () => {
    const result = playTurn({
      player: {
        species: 'test-normal',
        move: null,
        item: 'salac-berry',
        hp: 67,
      },
      opponent: { species: 'test-fast', move: 'test-tackle' },
    });
    expect(activeOf(result.state, 'player').hp).toBeLessThanOrEqual(
      Math.floor(activeOf(result.state, 'player').maxHp / 4),
    );
    expect(activeOf(result.state, 'player').statStages.spe).toBe(1);
    expect(activeOf(result.state, 'player').heldItemId).toBeNull();
    expect(itemActivated(result.events, 'salac-berry')).toBe(true);
  });

  it('Salac Berry has a half-HP threshold under Gluttony only', () => {
    const gluttony = playTurn({
      player: {
        species: 'test-glutton',
        move: null,
        item: 'salac-berry',
        hp: 100,
        extra: { abilityId: 'gluttony' },
      },
      opponent: { species: 'test-fast', move: 'test-tackle' },
    });
    expect(activeOf(gluttony.state, 'player').hp).toBeGreaterThan(
      Math.floor(activeOf(gluttony.state, 'player').maxHp / 4),
    );
    expect(activeOf(gluttony.state, 'player').statStages.spe).toBe(1);
    expect(activeOf(gluttony.state, 'player').heldItemId).toBeNull();

    const withoutGluttony = playTurn({
      player: {
        species: 'test-normal',
        move: null,
        item: 'salac-berry',
        hp: 100,
      },
      opponent: { species: 'test-fast', move: 'test-tackle' },
    });
    expect(activeOf(withoutGluttony.state, 'player').statStages.spe).toBe(0);
    expect(activeOf(withoutGluttony.state, 'player').heldItemId).toBe(
      'salac-berry',
    );
    expect(itemActivated(withoutGluttony.events, 'salac-berry')).toBe(false);

    const aboveHalf = playTurn({
      player: {
        species: 'test-glutton',
        move: null,
        item: 'salac-berry',
        hp: 120,
        extra: { abilityId: 'gluttony' },
      },
      opponent: { species: 'test-fast', move: 'test-tackle' },
    });
    expect(activeOf(aboveHalf.state, 'player').heldItemId).toBe('salac-berry');
    expect(activeOf(aboveHalf.state, 'player').statStages.spe).toBe(0);
  });
});

describe('type-resist Berries', () => {
  const CASES = [
    {
      itemId: 'rindo-berry',
      moveId: 'test-grass-hit',
      target: 'test-ground',
      resistedTarget: 'test-fire',
    },
    {
      itemId: 'shuca-berry',
      moveId: 'test-ground-hit',
      target: 'test-electric',
      resistedTarget: 'test-grass',
    },
    {
      itemId: 'roseli-berry',
      moveId: 'test-fairy-hit',
      target: 'test-fighting',
      resistedTarget: 'test-fire',
    },
  ] as const;

  it.each(CASES)(
    '$itemId halves super-effective damage and is consumed',
    ({ itemId, moveId, target, resistedTarget }) => {
      const baseline = playTurn({
        player: { move: moveId },
        opponent: { species: target, move: null },
      });
      const baseDamage = damageOn(baseline.events, 'opponent');
      expect(baseDamage).toBeGreaterThan(0);

      const reduced = playTurn({
        player: { move: moveId },
        opponent: { species: target, item: itemId, move: null },
      });
      expect(damageOn(reduced.events, 'opponent')).toBe(
        Math.floor(baseDamage * 0.5),
      );
      expect(itemActivated(reduced.events, itemId)).toBe(true);
      expect(activeOf(reduced.state, 'opponent').heldItemId).toBeNull();

      const resisted = playTurn({
        player: { move: moveId },
        opponent: { species: resistedTarget, item: itemId, move: null },
      });
      expect(activeOf(resisted.state, 'opponent').heldItemId).toBe(itemId);
      expect(itemActivated(resisted.events, itemId)).toBe(false);

      const unboosted = playTurn({
        player: { move: 'test-tackle' },
        opponent: { species: target, item: itemId, move: null },
      });
      expect(activeOf(unboosted.state, 'opponent').heldItemId).toBe(itemId);
      expect(itemActivated(unboosted.events, itemId)).toBe(false);
    },
  );
});

describe('Psychic Seed', () => {
  it('raises Sp. Def when Psychic Terrain is set and on switch-in', () => {
    const setTerrain = playTurn({
      player: { item: 'psychic-seed', move: null },
      opponent: { move: 'test-psychic-terrain' },
    });
    expect(activeOf(setTerrain.state, 'player').statStages.spd).toBe(1);
    expect(activeOf(setTerrain.state, 'player').heldItemId).toBeNull();
    expect(itemActivated(setTerrain.events, 'psychic-seed')).toBe(true);

    const otherTerrain = playTurn({
      player: { item: 'psychic-seed', move: null },
      opponent: { move: 'test-electric-terrain' },
    });
    expect(activeOf(otherTerrain.state, 'player').statStages.spd).toBe(0);
    expect(activeOf(otherTerrain.state, 'player').heldItemId).toBe(
      'psychic-seed',
    );

    const weather = playTurn({
      player: { item: 'psychic-seed', move: null },
      opponent: { move: 'test-rain-dance' },
    });
    expect(activeOf(weather.state, 'player').statStages.spd).toBe(0);
    expect(activeOf(weather.state, 'player').heldItemId).toBe('psychic-seed');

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
            heldItemId: 'psychic-seed',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-psychic-terrain' }],
        }),
      ]),
    });
    let state = createBattle(init, CONTENT, constantRng(1)).state;
    state = resolveTurn(
      state,
      {
        player: { type: 'none' },
        opponent: { type: 'move', moveId: 'test-psychic-terrain' },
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
    expect(incoming.statStages.spd).toBe(1);
    expect(incoming.heldItemId).toBeNull();
  });
});

describe('Safety Goggles', () => {
  it('blocks powder moves and stays held', () => {
    const blocked = playTurn({
      player: { item: 'safety-goggles', move: null },
      opponent: { move: 'test-powder' },
    });
    expect(activeOf(blocked.state, 'player').status).toBeNull();
    expect(itemActivated(blocked.events, 'safety-goggles')).toBe(true);
    expect(activeOf(blocked.state, 'player').heldItemId).toBe(
      'safety-goggles',
    );

    const control = playTurn({
      player: { move: null },
      opponent: { move: 'test-powder' },
    });
    expect(activeOf(control.state, 'player').status).toBe('slp');

    const nonPowder = playTurn({
      player: { item: 'safety-goggles', move: null },
      opponent: { move: 'test-spore' },
    });
    expect(activeOf(nonPowder.state, 'player').status).toBe('slp');
  });

  it('prevents sandstorm residual damage', () => {
    const damaged = playTurn({
      player: { move: null },
      opponent: { move: 'test-sandstorm' },
    });
    expect(
      eventsOf(damaged.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'weather',
      ),
    ).toBe(true);

    const protectedFromSand = playTurn({
      player: { item: 'safety-goggles', move: null },
      opponent: { move: 'test-sandstorm' },
    });
    expect(
      eventsOf(protectedFromSand.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'weather',
      ),
    ).toBe(false);
    expect(activeOf(protectedFromSand.state, 'player').heldItemId).toBe(
      'safety-goggles',
    );
  });
});

describe('contact-held items', () => {
  it('Protective Pads prevents Rocky Helmet contact damage', () => {
    const baseline = playTurn({
      player: { move: 'test-contact-hit' },
      opponent: { move: null, item: 'rocky-helmet' },
    });
    const helmetDamage = eventsOf(baseline.events, 'damage').filter(
      (event) => event.side === 'player' && event.source === 'item',
    );
    expect(helmetDamage).toHaveLength(1);
    expect(helmetDamage[0]!.amount).toBe(
      Math.max(1, Math.floor(activeOf(baseline.state, 'player').maxHp / 6)),
    );

    const padded = playTurn({
      player: { move: 'test-contact-hit', item: 'protective-pads' },
      opponent: { move: null, item: 'rocky-helmet' },
    });
    expect(
      eventsOf(padded.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'item',
      ),
    ).toBe(false);
    expect(activeOf(padded.state, 'player').heldItemId).toBe(
      'protective-pads',
    );
    expect(activeOf(padded.state, 'opponent').heldItemId).toBe('rocky-helmet');
  });

  it('Punching Glove boosts punch moves by 4506/4096', () => {
    const baseline = playTurn({
      player: { move: 'test-punch-hit' },
      opponent: { move: null },
    });
    const boosted = playTurn({
      player: { move: 'test-punch-hit', item: 'punching-glove' },
      opponent: { move: null },
    });
    const baseDamage = damageOn(baseline.events, 'opponent');
    expect(baseDamage).toBeGreaterThan(0);
    expect(damageOn(boosted.events, 'opponent')).toBe(
      Math.floor(baseDamage * (4506 / 4096)),
    );
    expect(itemActivated(boosted.events, 'punching-glove')).toBe(true);

    const nonPunchBase = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null },
    });
    const nonPunch = playTurn({
      player: { move: 'test-tackle', item: 'punching-glove' },
      opponent: { move: null },
    });
    expect(damageOn(nonPunch.events, 'opponent')).toBe(
      damageOn(nonPunchBase.events, 'opponent'),
    );
  });

  it('Punching Glove removes contact only from punch moves', () => {
    const punch = playTurn({
      player: { move: 'test-punch-hit', item: 'punching-glove' },
      opponent: { move: null, item: 'rocky-helmet' },
    });
    expect(
      eventsOf(punch.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'item',
      ),
    ).toBe(false);

    const nonPunch = playTurn({
      player: { move: 'test-contact-hit', item: 'punching-glove' },
      opponent: { move: null, item: 'rocky-helmet' },
    });
    expect(
      eventsOf(nonPunch.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'item',
      ),
    ).toBe(true);
  });

  it('Rocky Helmet damages contact attackers without being consumed', () => {
    const result = playTurn({
      player: { move: 'test-contact-hit' },
      opponent: { move: null, item: 'rocky-helmet' },
    });
    const helmetDamage = eventsOf(result.events, 'damage').filter(
      (event) => event.side === 'player' && event.source === 'item',
    );
    expect(helmetDamage).toHaveLength(1);
    expect(helmetDamage[0]!.amount).toBe(
      Math.max(1, Math.floor(activeOf(result.state, 'player').maxHp / 6)),
    );
    expect(activeOf(result.state, 'opponent').heldItemId).toBe('rocky-helmet');

    const nonContact = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null, item: 'rocky-helmet' },
    });
    expect(
      eventsOf(nonContact.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'item',
      ),
    ).toBe(false);
  });

  it('Rocky Helmet reacts when its holder faints to the contact move', () => {
    const result = playTurn({
      player: { species: 'test-strong', move: 'test-nuke' },
      opponent: { species: 'test-frail', move: null, item: 'rocky-helmet' },
    });
    expect(activeOf(result.state, 'opponent').fainted).toBe(true);
    const helmetDamage = eventsOf(result.events, 'damage').filter(
      (event) => event.side === 'player' && event.source === 'item',
    );
    expect(helmetDamage).toHaveLength(1);
    expect(helmetDamage[0]!.amount).toBe(
      Math.max(1, Math.floor(activeOf(result.state, 'player').maxHp / 6)),
    );
  });

  it('Magic Guard prevents Rocky Helmet damage', () => {
    const result = playTurn({
      player: {
        species: 'test-magic-guard',
        move: 'test-contact-hit',
        extra: { abilityId: 'magic-guard' },
      },
      opponent: { move: null, item: 'rocky-helmet' },
    });
    expect(
      eventsOf(result.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'item',
      ),
    ).toBe(false);
  });
});

describe('Razor Fang', () => {
  it('adds a 10% flinch roll to damaging moves', () => {
    const flinched = playTurn({
      player: {
        species: 'test-fast',
        move: 'test-tackle',
        item: 'razor-fang',
      },
      opponent: { species: 'test-slow', move: 'test-tackle' },
      rng: constantRng(5),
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
        item: 'razor-fang',
      },
      opponent: { species: 'test-slow', move: 'test-tackle' },
      rng: constantRng(50),
    });
    expect(
      eventsOf(notFlinched.events, 'move-blocked').some(
        (event) => event.reason === 'flinch',
      ),
    ).toBe(false);
    expect(activeOf(notFlinched.state, 'player').heldItemId).toBe(
      'razor-fang',
    );
  });

  it('does not add a second roll when the move already has a flinch secondary', () => {
    const result = playTurn({
      player: {
        species: 'test-fast',
        move: 'test-flinch-1',
        item: 'razor-fang',
      },
      opponent: { species: 'test-slow', move: 'test-tackle' },
      rng: constantRng(5),
    });
    expect(
      eventsOf(result.events, 'move-blocked').some(
        (event) => event.reason === 'flinch',
      ),
    ).toBe(false);
  });
});

describe('Shell Bell', () => {
  it('heals one eighth of the damage dealt without being consumed', () => {
    const result = playTurn({
      player: {
        species: 'test-fast',
        move: 'test-tackle',
        item: 'shell-bell',
        hp: 60,
      },
      opponent: { species: 'test-slow', move: null },
    });
    const damage = damageOn(result.events, 'opponent');
    expect(damage).toBeGreaterThan(0);
    const heals = eventsOf(result.events, 'heal').filter(
      (event) => event.side === 'player' && event.source === 'item',
    );
    expect(heals).toHaveLength(1);
    expect(heals[0]!.amount).toBe(Math.max(1, Math.floor(damage / 8)));
    expect(activeOf(result.state, 'player').hp).toBe(
      60 + Math.max(1, Math.floor(damage / 8)),
    );
    expect(activeOf(result.state, 'player').heldItemId).toBe('shell-bell');
  });

  it('does not heal after a move that deals no damage', () => {
    const result = playTurn({
      player: {
        species: 'test-fast',
        move: 'test-swords-dance',
        item: 'shell-bell',
        hp: 60,
      },
      opponent: { species: 'test-slow', move: null },
    });
    expect(
      eventsOf(result.events, 'heal').some(
        (event) => event.side === 'player' && event.source === 'item',
      ),
    ).toBe(false);
  });
});

describe('Rowap Berry', () => {
  it('damages a special attacker for one eighth of its maximum HP', () => {
    const result = playTurn({
      player: { move: 'test-fire-blast' },
      opponent: { move: null, item: 'rowap-berry' },
    });
    const rowapDamage = eventsOf(result.events, 'damage').filter(
      (event) => event.side === 'player' && event.source === 'item',
    );
    expect(rowapDamage).toHaveLength(1);
    expect(rowapDamage[0]!.amount).toBe(
      Math.max(1, Math.floor(activeOf(result.state, 'player').maxHp / 8)),
    );
    expect(activeOf(result.state, 'opponent').heldItemId).toBeNull();
    expect(itemActivated(result.events, 'rowap-berry')).toBe(true);
  });

  it('does not react to physical moves', () => {
    const result = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null, item: 'rowap-berry' },
    });
    expect(activeOf(result.state, 'opponent').heldItemId).toBe('rowap-berry');
    expect(itemActivated(result.events, 'rowap-berry')).toBe(false);
  });

  it('does not activate against a Magic Guard attacker', () => {
    const result = playTurn({
      player: {
        species: 'test-magic-guard',
        move: 'test-fire-blast',
        extra: { abilityId: 'magic-guard' },
      },
      opponent: { move: null, item: 'rowap-berry' },
    });
    expect(activeOf(result.state, 'opponent').heldItemId).toBe('rowap-berry');
    expect(itemActivated(result.events, 'rowap-berry')).toBe(false);
    expect(
      eventsOf(result.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'item',
      ),
    ).toBe(false);
  });

  it('deals one quarter of the attacker maximum HP under Ripen', () => {
    const result = playTurn({
      player: { move: 'test-fire-blast' },
      opponent: {
        species: 'test-ripen',
        move: null,
        item: 'rowap-berry',
        extra: { abilityId: 'ripen' },
      },
    });
    const rowapDamage = eventsOf(result.events, 'damage').filter(
      (event) => event.side === 'player' && event.source === 'item',
    );
    expect(rowapDamage).toHaveLength(1);
    expect(rowapDamage[0]!.amount).toBe(
      Math.max(1, Math.floor(activeOf(result.state, 'player').maxHp / 4)),
    );
  });
});

describe('Red Card', () => {
  function twoVsOne(playerItem?: string) {
    const init = makeBattleInit({
      player: makeSide(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            ...(playerItem === undefined ? {} : { heldItemId: playerItem }),
            moves: [{ moveId: 'test-tackle' }, { moveId: 'test-growl' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          heldItemId: 'red-card',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    return createBattle(init, CONTENT, constantRng(1)).state;
  }

  it('forces a switch-in attacker out and is consumed', () => {
    const result = resolveTurn(
      twoVsOne(),
      {
        player: { type: 'move', moveId: 'test-tackle' },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(result.state.phase).toBe('replacement');
    expect(result.state.pendingReplacement).toEqual({
      side: 'player',
      reason: 'forced-switch',
    });
    expect(activeOf(result.state, 'opponent').heldItemId).toBeNull();
    expect(itemActivated(result.events, 'red-card')).toBe(true);
  });

  it('is not consumed when the attacker has no bench Pokemon', () => {
    const result = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null, item: 'red-card' },
    });
    expect(activeOf(result.state, 'opponent').heldItemId).toBe('red-card');
    expect(result.state.pendingReplacement).toBeNull();
  });

  it('does not trigger on a status move', () => {
    const result = resolveTurn(
      twoVsOne(),
      {
        player: { type: 'move', moveId: 'test-growl' },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(activeOf(result.state, 'opponent').heldItemId).toBe('red-card');
    expect(result.state.pendingReplacement).toBeNull();
    expect(itemActivated(result.events, 'red-card')).toBe(false);
  });

  it('is not consumed when its holder faints', () => {
    const init = makeBattleInit({
      player: makeSide(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-strong',
            moves: [{ moveId: 'test-nuke' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-frail',
          heldItemId: 'red-card',
          moves: [{ moveId: 'test-tackle' }],
        }),
        makeCombatant({
          instanceId: 'opponent-2',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const result = resolveTurn(
      createBattle(init, CONTENT, constantRng(1)).state,
      {
        player: { type: 'move', moveId: 'test-nuke' },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(result.state.opponent.party[0]!.fainted).toBe(true);
    expect(result.state.opponent.party[0]!.heldItemId).toBe('red-card');
    expect(itemActivated(result.events, 'red-card')).toBe(false);
  });
});

describe('Power Herb', () => {
  it('skips a charge turn and is consumed', () => {
    const charged = playTurn({
      player: { move: 'solar-beam' },
      opponent: { move: null },
    });
    expect(activeOf(charged.state, 'player').lockedMove?.moveId).toBe(
      'solar-beam',
    );
    expect(damageOn(charged.events, 'opponent')).toBe(0);

    const herb = playTurn({
      player: { move: 'solar-beam', item: 'power-herb' },
      opponent: { move: null },
    });
    expect(damageOn(herb.events, 'opponent')).toBeGreaterThan(0);
    expect(activeOf(herb.state, 'player').heldItemId).toBeNull();
    expect(activeOf(herb.state, 'player').lockedMove).toBeNull();
    expect(itemActivated(herb.events, 'power-herb')).toBe(true);
  });

  it('stays held when sunlight already skips the charge turn', () => {
    const started = createBattle(
      singleBattle({
        playerSpecies: 'test-normal',
        playerMoves: ['test-sunny-day', 'solar-beam'],
        playerExtra: { heldItemId: 'power-herb' },
        opponentSpecies: 'test-normal',
        opponentMoves: ['test-tackle'],
      }),
      CONTENT,
      constantRng(1),
    );
    const sun = resolveTurn(
      started.state,
      {
        player: { type: 'move', moveId: 'test-sunny-day' },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(activeOf(sun.state, 'player').heldItemId).toBe('power-herb');

    const beam = resolveTurn(
      sun.state,
      {
        player: { type: 'move', moveId: 'solar-beam' },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(damageOn(beam.events, 'opponent')).toBeGreaterThan(0);
    expect(activeOf(beam.state, 'player').heldItemId).toBe('power-herb');
    expect(itemActivated(beam.events, 'power-herb')).toBe(false);
  });

  it('stays held for moves that do not charge', () => {
    const result = playTurn({
      player: { move: 'test-tackle', item: 'power-herb' },
      opponent: { move: null },
    });
    expect(activeOf(result.state, 'player').heldItemId).toBe('power-herb');
    expect(itemActivated(result.events, 'power-herb')).toBe(false);
  });

  it('is not consumed when the holder cannot act', () => {
    const result = playTurn({
      player: {
        species: 'test-normal',
        move: 'solar-beam',
        item: 'power-herb',
      },
      opponent: { species: 'test-fast', move: 'test-flinch' },
      rng: constantRng(1),
    });
    expect(
      eventsOf(result.events, 'move-blocked').some(
        (event) => event.reason === 'flinch' && event.side === 'player',
      ),
    ).toBe(true);
    expect(activeOf(result.state, 'player').heldItemId).toBe('power-herb');
    expect(itemActivated(result.events, 'power-herb')).toBe(false);
    expect(damageOn(result.events, 'opponent')).toBe(0);
  });
});

describe('Ring Target', () => {
  it('lets Normal moves hit a Ghost-type holder', () => {
    const immune = playTurn({
      player: { move: 'test-tackle' },
      opponent: { species: 'test-ghost', move: null },
    });
    expect(eventOf(immune.events, 'move-immune')).toBeDefined();

    const exposed = playTurn({
      player: { move: 'test-tackle' },
      opponent: { species: 'test-ghost', item: 'ring-target', move: null },
    });
    expect(eventOf(exposed.events, 'move-immune')).toBeUndefined();
    expect(damageOn(exposed.events, 'opponent')).toBeGreaterThan(0);
    expect(activeOf(exposed.state, 'opponent').heldItemId).toBe('ring-target');
  });

  it('preserves other type factors on a dual-type holder', () => {
    const birdFire = playTurn({
      player: { move: 'test-ground-hit' },
      opponent: {
        species: 'test-bird-fire',
        item: 'ring-target',
        move: null,
      },
    });
    const fire = playTurn({
      player: { move: 'test-ground-hit' },
      opponent: { species: 'test-fire', move: null },
    });
    expect(eventOf(birdFire.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );
    expect(damageOn(birdFire.events, 'opponent')).toBe(
      damageOn(fire.events, 'opponent'),
    );
  });

  it('does not negate an ability-granted immunity', () => {
    const result = playTurn({
      player: { move: 'test-ground-hit' },
      opponent: {
        species: 'test-levitate-flying',
        item: 'ring-target',
        move: null,
        extra: { abilityId: 'levitate' },
      },
    });
    expect(eventOf(result.events, 'move-immune')).toBeDefined();
    expect(damageOn(result.events, 'opponent')).toBe(0);
  });
});

describe('Room Service', () => {
  it('lowers Speed and is consumed when Trick Room is set', () => {
    const result = playTurn({
      content: TRICK_ROOM_CONTENT,
      player: { item: 'room-service', move: null },
      opponent: { move: 'test-trick-room' },
    });
    expect(activeOf(result.state, 'player').statStages.spe).toBe(-1);
    expect(activeOf(result.state, 'player').heldItemId).toBeNull();
    expect(itemActivated(result.events, 'room-service')).toBe(true);
  });

  it('does not activate without Trick Room', () => {
    const result = playTurn({
      content: TRICK_ROOM_CONTENT,
      player: { item: 'room-service', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(result.state, 'player').statStages.spe).toBe(0);
    expect(activeOf(result.state, 'player').heldItemId).toBe('room-service');
  });

  it('activates when the holder itself sets Trick Room', () => {
    const result = playTurn({
      player: { item: 'room-service', move: 'trick-room' },
      opponent: { move: null },
    });
    expect(result.state.field.trickRoomTurns).toBeGreaterThan(0);
    expect(activeOf(result.state, 'player').statStages.spe).toBe(-1);
    expect(activeOf(result.state, 'player').heldItemId).toBeNull();
  });

  it('activates on switch-in while Trick Room is active', () => {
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
            heldItemId: 'room-service',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-trick-room' }],
        }),
      ]),
    });
    let state = createBattle(init, TRICK_ROOM_CONTENT, constantRng(1)).state;
    state = resolveTurn(
      state,
      {
        player: { type: 'none' },
        opponent: { type: 'move', moveId: 'test-trick-room' },
      },
      TRICK_ROOM_CONTENT,
      constantRng(1),
    ).state;
    expect(state.field.trickRoomTurns).toBeGreaterThan(0);
    const switched = resolveTurn(
      state,
      {
        player: { type: 'switch', partyIndex: 1 },
        opponent: { type: 'none' },
      },
      TRICK_ROOM_CONTENT,
      constantRng(1),
    );
    const incoming = switched.state.player.party[1]!;
    expect(switched.state.player.activeIndex).toBe(1);
    expect(incoming.statStages.spe).toBe(-1);
    expect(incoming.heldItemId).toBeNull();
  });
});

describe('Shed Shell', () => {
  function trapBattle(heldItem?: string) {
    const init = makeBattleInit({
      player: makeSide(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            ...(heldItem === undefined ? {} : { heldItemId: heldItem }),
            moves: [{ moveId: 'test-tackle' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-arena-trap',
          abilityId: 'arena-trap',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    return createBattle(init, CONTENT, constantRng(1)).state;
  }

  it('lets its holder switch out of Arena Trap', () => {
    const trapped = resolveTurn(
      trapBattle(),
      {
        player: { type: 'switch', partyIndex: 1 },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(trapped.state.player.activeIndex).toBe(0);
    expect(
      eventsOf(trapped.events, 'action-rejected').some(
        (event) => event.reason === 'trapped',
      ),
    ).toBe(true);

    const escaped = resolveTurn(
      trapBattle('shed-shell'),
      {
        player: { type: 'switch', partyIndex: 1 },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(escaped.state.player.activeIndex).toBe(1);
    expect(escaped.state.player.party[0]!.heldItemId).toBe('shed-shell');
  });

  it('lets its holder switch out of Mean Look', () => {
    const init = makeBattleInit({
      player: makeSide(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            heldItemId: 'shed-shell',
            moves: [{ moveId: 'test-tackle' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'mean-look' }],
        }),
      ]),
    });
    let state = createBattle(init, CONTENT, constantRng(1)).state;
    state = resolveTurn(
      state,
      {
        player: { type: 'none' },
        opponent: { type: 'move', moveId: 'mean-look' },
      },
      CONTENT,
      constantRng(1),
    ).state;
    expect(
      activeOf(state, 'player').volatiles.some(
        (volatile) => volatile.id === 'mean-look',
      ),
    ).toBe(true);

    const escaped = resolveTurn(
      state,
      {
        player: { type: 'switch', partyIndex: 1 },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(escaped.state.player.activeIndex).toBe(1);
  });

  it('lets its holder switch out of Fairy Lock', () => {
    const init = makeBattleInit({
      player: makeSide(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            heldItemId: 'shed-shell',
            moves: [{ moveId: 'test-tackle' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'fairy-lock' }],
        }),
      ]),
    });
    let state = createBattle(init, CONTENT, constantRng(1)).state;
    state = resolveTurn(
      state,
      {
        player: { type: 'none' },
        opponent: { type: 'move', moveId: 'fairy-lock' },
      },
      CONTENT,
      constantRng(1),
    ).state;
    expect(
      state.field.fieldEffects.some((effect) => effect.id === 'fairy-lock'),
    ).toBe(true);

    const escaped = resolveTurn(
      state,
      {
        player: { type: 'switch', partyIndex: 1 },
        opponent: { type: 'none' },
      },
      CONTENT,
      constantRng(1),
    );
    expect(escaped.state.player.activeIndex).toBe(1);
  });
});
