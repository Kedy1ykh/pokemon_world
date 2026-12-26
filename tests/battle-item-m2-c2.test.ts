import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_REGISTRY,
  ITEM_HANDLER_IMPLEMENTATIONS,
  createBattle,
  resolveTurn,
  type BattleChoice,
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
  makeForm,
  makeMove,
  makeSpecies,
  sequenceRng,
  singleBattle,
} from './support/battle-fixtures';

const ASSIGNED_ITEM_IDS = [
  'sitrus-berry',
  'sky-plate',
  'smooth-rock',
  'snowball',
  'soft-sand',
  'soul-dew',
  'spell-tag',
  'splash-plate',
  'spooky-plate',
  'starf-berry',
  'steel-memory',
  'stick',
  'sticky-barb',
  'stone-plate',
  'tanga-berry',
  'terrain-extender',
  'thick-club',
  'throat-spray',
  'toxic-orb',
  'toxic-plate',
  'twisted-spoon',
  'utility-umbrella',
  'wacan-berry',
  'water-memory',
  'weakness-policy',
  'wellspring-mask',
  'white-herb',
  'wide-lens',
  'wiki-berry',
  'wise-glasses',
  'yache-berry',
  'zap-plate',
  'zoom-lens',
] as const;

const ASSIGNED_ITEM_SET: ReadonlySet<string> = new Set(ASSIGNED_ITEM_IDS);
const ASSIGNED_ITEMS = REAL_ITEMS.filter((item) =>
  ASSIGNED_ITEM_SET.has(item.id),
);

const TYPE_MOVES: readonly MoveRecord[] = [
  makeMove({ id: 'test-flying-hit', type: 'flying', basePower: 80 }),
  makeMove({ id: 'test-ground-hit', type: 'ground', basePower: 80 }),
  makeMove({ id: 'test-ghost-hit', type: 'ghost', basePower: 80 }),
  makeMove({ id: 'test-water-hit', type: 'water', basePower: 80 }),
  makeMove({ id: 'test-rock-hit', type: 'rock', basePower: 80 }),
  makeMove({ id: 'test-poison-hit', type: 'poison', basePower: 80 }),
  makeMove({ id: 'test-electric-hit', type: 'electric', basePower: 80 }),
  makeMove({ id: 'test-psychic-hit', type: 'psychic', basePower: 80 }),
  makeMove({ id: 'test-dragon-hit', type: 'dragon', basePower: 80 }),
  makeMove({ id: 'test-ice-hit', type: 'ice', basePower: 80 }),
  makeMove({ id: 'test-bug-hit', type: 'bug', basePower: 80 }),
  makeMove({ id: 'test-dark-hit', type: 'dark', basePower: 80 }),
  makeMove({ id: 'test-fighting-hit', type: 'fighting', basePower: 80 }),
  makeMove({ id: 'test-fire-hit', type: 'fire', basePower: 80 }),
];

const EXTRA_MOVES: readonly MoveRecord[] = [
  ...TYPE_MOVES,
  makeMove({
    id: 'test-contact-hit',
    basePower: 50,
    flags: ['contact'],
  }),
  makeMove({
    id: 'test-sound-hit',
    basePower: 50,
    flags: ['sound', 'protect'],
  }),
  makeMove({ id: 'test-high-crit', basePower: 50, critStage: 1 }),
  makeMove({ id: 'test-inaccurate', basePower: 40, accuracy: 50 }),
  makeMove({
    id: 'test-two-drop',
    category: 'status',
    target: 'normal',
    effect: { kind: 'stat-stage', boosts: { atk: -1, def: -1 } },
  }),
  makeMove({
    id: 'test-self-drop',
    category: 'status',
    target: 'self',
    effect: { kind: 'stat-stage', boosts: { atk: -1 } },
  }),
  makeMove({ id: 'multi-attack', basePower: 120 }),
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
    effect: { kind: 'bespoke', handlerId: 'trick' },
  }),
  makeMove({
    id: 'growth',
    category: 'status',
    target: 'self',
    effect: { kind: 'bespoke', handlerId: 'growth' },
  }),
  makeMove({
    id: 'weather-ball',
    type: 'normal',
    category: 'special',
    basePower: 50,
    effect: { kind: 'bespoke', handlerId: 'weather-ball' },
  }),
  {
    ...makeMove({
      id: 'seismic-toss',
      type: 'fighting',
      category: 'physical',
      effect: { kind: 'bespoke', handlerId: 'seismic-toss' },
    }),
    basePower: null,
  },
];

const CUSTOM_SPECIES: readonly SpeciesRecord[] = [
  makeSpecies({ id: 'cubone', formKeys: ['cubone'] }),
  makeSpecies({ id: 'marowak', formKeys: ['marowak', 'marowak-alola'] }),
  makeSpecies({ id: 'farfetchd', formKeys: ['farfetchd', 'farfetchd-galar'] }),
  makeSpecies({ id: 'sirfetchd', formKeys: ['sirfetchd'] }),
  makeSpecies({ id: 'latias', formKeys: ['latias'] }),
  makeSpecies({ id: 'latios', formKeys: ['latios'] }),
  makeSpecies({ id: 'arceus', formKeys: ['arceus'] }),
  makeSpecies({ id: 'silvally', formKeys: ['silvally'] }),
  makeSpecies({
    id: 'ogerpon',
    formKeys: ['ogerpon', 'ogerpon-wellspring-mask'],
  }),
  makeSpecies({ id: 'test-glutton', formKeys: ['test-glutton'] }),
  makeSpecies({ id: 'test-intimidate', formKeys: ['test-intimidate'] }),
];

const CUSTOM_FORMS: readonly FormRuntimeRecord[] = [
  makeForm({ key: 'cubone', speciesId: 'cubone', types: ['ground'] }),
  makeForm({ key: 'marowak', speciesId: 'marowak', types: ['ground'] }),
  makeForm({
    key: 'marowak-alola',
    speciesId: 'marowak',
    types: ['fire', 'ghost'],
  }),
  makeForm({
    key: 'farfetchd',
    speciesId: 'farfetchd',
    types: ['normal', 'flying'],
  }),
  makeForm({
    key: 'farfetchd-galar',
    speciesId: 'farfetchd',
    types: ['fighting'],
  }),
  makeForm({ key: 'sirfetchd', speciesId: 'sirfetchd', types: ['fighting'] }),
  makeForm({
    key: 'latias',
    speciesId: 'latias',
    types: ['dragon', 'psychic'],
  }),
  makeForm({
    key: 'latios',
    speciesId: 'latios',
    types: ['dragon', 'psychic'],
  }),
  makeForm({ key: 'arceus', speciesId: 'arceus', types: ['normal'] }),
  makeForm({ key: 'silvally', speciesId: 'silvally', types: ['normal'] }),
  makeForm({ key: 'ogerpon', speciesId: 'ogerpon', types: ['grass'] }),
  makeForm({
    key: 'ogerpon-wellspring-mask',
    speciesId: 'ogerpon',
    types: ['grass', 'water'],
  }),
  makeForm({
    key: 'test-glutton',
    speciesId: 'test-glutton',
    types: ['normal'],
    abilityId: 'gluttony',
  }),
  makeForm({
    key: 'test-intimidate',
    speciesId: 'test-intimidate',
    types: ['normal'],
    abilityId: 'intimidate',
  }),
];

const ABILITIES = [
  ...STANDARD_ABILITIES,
  makeAbility('gluttony', 'Gluttony', 'gluttony'),
  makeAbility('intimidate', 'Intimidate', 'intimidate'),
];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...EXTRA_MOVES],
  abilities: ABILITIES,
  items: [...ASSIGNED_ITEMS],
  species: [...STANDARD_SPECIES, ...CUSTOM_SPECIES],
  forms: [...STANDARD_FORMS, ...CUSTOM_FORMS],
});

interface SideSetup {
  species?: string;
  move?: string | null;
  moves?: readonly string[];
  item?: string;
  hp?: number;
  extra?: Partial<BattleCombatantInit>;
}

interface TurnOptions {
  content?: BattleContent;
  player?: SideSetup;
  opponent?: SideSetup;
  rng?: BattleRng;
}

function choiceFor(moveId: string | null): BattleChoice {
  return moveId === null ? { type: 'none' } : { type: 'move', moveId };
}

function playTurn(options: TurnOptions = {}) {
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
      playerMoves: player.moves ?? [playerMove ?? 'test-tackle'],
      opponentMoves: opponent.moves ?? [opponentMove ?? 'test-tackle'],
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
  return continueTurn(state, playerMove, opponentMove, {
    content,
    rng: options.rng ?? constantRng(1),
  });
}

function continueTurn(
  state: BattleState,
  playerMove: string | null,
  opponentMove: string | null,
  options: { content?: BattleContent; rng?: BattleRng } = {},
) {
  const content = options.content ?? CONTENT;
  return {
    content,
    ...resolveTurn(
      state,
      { player: choiceFor(playerMove), opponent: choiceFor(opponentMove) },
      content,
      options.rng ?? constantRng(1),
    ),
  };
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

function itemActivated(
  events: readonly BattleEvent[],
  itemId: string,
): boolean {
  return eventsOf(events, 'item-activated').some(
    (event) => event.itemId === itemId,
  );
}

describe('item-c2 handler registration', () => {
  it('registers every assigned id with at least one real hook', () => {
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

describe('item-c2 type-boosting items and Plates', () => {
  const TYPE_BOOST_CASES: readonly {
    handlerId: string;
    moveId: string;
    defender: string;
  }[] = [
    {
      handlerId: 'sky-plate',
      moveId: 'test-flying-hit',
      defender: 'test-normal',
    },
    {
      handlerId: 'soft-sand',
      moveId: 'test-ground-hit',
      defender: 'test-normal',
    },
    {
      handlerId: 'spell-tag',
      moveId: 'test-ghost-hit',
      defender: 'test-psychic',
    },
    {
      handlerId: 'splash-plate',
      moveId: 'test-water-hit',
      defender: 'test-normal',
    },
    {
      handlerId: 'spooky-plate',
      moveId: 'test-ghost-hit',
      defender: 'test-psychic',
    },
    {
      handlerId: 'stone-plate',
      moveId: 'test-rock-hit',
      defender: 'test-normal',
    },
    {
      handlerId: 'toxic-plate',
      moveId: 'test-poison-hit',
      defender: 'test-normal',
    },
    {
      handlerId: 'twisted-spoon',
      moveId: 'test-psychic-hit',
      defender: 'test-normal',
    },
    {
      handlerId: 'zap-plate',
      moveId: 'test-electric-hit',
      defender: 'test-normal',
    },
  ];

  for (const { handlerId, moveId, defender } of TYPE_BOOST_CASES) {
    it(`${handlerId} boosts its type by 4915/4096 and stays held`, () => {
      const baseline = playTurn({
        player: { move: moveId },
        opponent: { species: defender, move: null },
      });
      const boosted = playTurn({
        player: { move: moveId, item: handlerId },
        opponent: { species: defender, move: null },
      });
      const baseDamage = damageOn(baseline.events, 'opponent');
      expect(baseDamage).toBeGreaterThan(0);
      expect(damageOn(boosted.events, 'opponent')).toBe(
        Math.floor(baseDamage * (4915 / 4096)),
      );
      expect(itemActivated(boosted.events, handlerId)).toBe(true);
      expect(activeOf(boosted.state, 'player').heldItemId).toBe(handlerId);

      const wrongType = playTurn({
        player: { move: 'test-tackle', item: handlerId },
        opponent: { species: defender, move: null },
      });
      expect(itemActivated(wrongType.events, handlerId)).toBe(false);
    });
  }

  it('Wise Glasses boost special moves only', () => {
    const physicalBase = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null },
    });
    const physical = playTurn({
      player: { move: 'test-tackle', item: 'wise-glasses' },
      opponent: { move: null },
    });
    expect(damageOn(physical.events, 'opponent')).toBe(
      damageOn(physicalBase.events, 'opponent'),
    );
    expect(itemActivated(physical.events, 'wise-glasses')).toBe(false);

    const specialBase = playTurn({
      player: { move: 'test-fire-blast' },
      opponent: { move: null },
    });
    const special = playTurn({
      player: { move: 'test-fire-blast', item: 'wise-glasses' },
      opponent: { move: null },
    });
    expect(damageOn(special.events, 'opponent')).toBe(
      Math.floor(
        damageOn(specialBase.events, 'opponent') * (4505 / 4096),
      ),
    );
    expect(itemActivated(special.events, 'wise-glasses')).toBe(true);
  });

  it('Soul Dew boosts only Latias and Latios Psychic and Dragon moves', () => {
    for (const species of ['latias', 'latios'] as const) {
      for (const moveId of ['test-psychic-hit', 'test-dragon-hit'] as const) {
        const baseline = playTurn({
          player: { species, move: moveId },
          opponent: { move: null },
        });
        const boosted = playTurn({
          player: { species, move: moveId, item: 'soul-dew' },
          opponent: { move: null },
        });
        const baseDamage = damageOn(baseline.events, 'opponent');
        expect(
          damageOn(boosted.events, 'opponent'),
          `${species} ${moveId}`,
        ).toBe(Math.floor(baseDamage * (4915 / 4096)));
        expect(itemActivated(boosted.events, 'soul-dew')).toBe(true);
      }
    }
    const nonHolder = playTurn({
      player: { move: 'test-psychic-hit', item: 'soul-dew' },
      opponent: { move: null },
    });
    expect(itemActivated(nonHolder.events, 'soul-dew')).toBe(false);
    const wrongType = playTurn({
      player: { species: 'latias', move: 'test-flying-hit', item: 'soul-dew' },
      opponent: { move: null },
    });
    expect(itemActivated(wrongType.events, 'soul-dew')).toBe(false);
  });

  it('Wellspring Mask boosts Ogerpon-Wellspring and protects only on Ogerpon', () => {
    const base = playTurn({
      player: {
        species: 'ogerpon',
        extra: { formKey: 'ogerpon-wellspring-mask' },
        move: 'test-tackle',
      },
      opponent: { move: null },
    });
    const masked = playTurn({
      player: {
        species: 'ogerpon',
        extra: { formKey: 'ogerpon-wellspring-mask' },
        item: 'wellspring-mask',
        move: 'test-tackle',
      },
      opponent: { move: null },
    });
    expect(damageOn(masked.events, 'opponent')).toBe(
      Math.floor(damageOn(base.events, 'opponent') * (4915 / 4096)),
    );
    expect(itemActivated(masked.events, 'wellspring-mask')).toBe(true);

    const tealBase = playTurn({
      player: { species: 'ogerpon', move: 'test-tackle' },
      opponent: { move: null },
    });
    const tealWithMask = playTurn({
      player: {
        species: 'ogerpon',
        item: 'wellspring-mask',
        move: 'test-tackle',
      },
      opponent: { move: null },
    });
    expect(damageOn(tealWithMask.events, 'opponent')).toBe(
      damageOn(tealBase.events, 'opponent'),
    );
    expect(itemActivated(tealWithMask.events, 'wellspring-mask')).toBe(false);

    const heldByOgerpon = playTurn({
      player: { move: 'knock-off' },
      opponent: { species: 'ogerpon', item: 'wellspring-mask' },
    });
    expect(activeOf(heldByOgerpon.state, 'opponent').heldItemId).toBe(
      'wellspring-mask',
    );
    const heldByOther = playTurn({
      player: { move: 'knock-off' },
      opponent: { species: 'test-normal', item: 'wellspring-mask' },
    });
    expect(activeOf(heldByOther.state, 'opponent').heldItemId).toBeNull();
  });

  it('Arceus Plates cannot be taken by or from Arceus', () => {
    const plates = [
      'sky-plate',
      'splash-plate',
      'spooky-plate',
      'stone-plate',
      'toxic-plate',
      'zap-plate',
    ] as const;
    for (const plate of plates) {
      const heldByArceus = playTurn({
        player: { move: 'knock-off' },
        opponent: { species: 'arceus', item: plate },
      });
      expect(activeOf(heldByArceus.state, 'opponent').heldItemId, plate).toBe(
        plate,
      );
      const heldByOther = playTurn({
        player: { move: 'knock-off' },
        opponent: { species: 'test-normal', item: plate },
      });
      expect(activeOf(heldByOther.state, 'opponent').heldItemId, plate).toBeNull();
    }

    const arceusSource = playTurn({
      player: { species: 'arceus', item: 'sitrus-berry', move: 'trick' },
      opponent: { species: 'test-normal', item: 'sky-plate', move: null },
    });
    expect(activeOf(arceusSource.state, 'player').heldItemId).toBe(
      'sitrus-berry',
    );
    expect(activeOf(arceusSource.state, 'opponent').heldItemId).toBe(
      'sky-plate',
    );
    const normalSource = playTurn({
      player: { species: 'test-normal', item: 'sitrus-berry', move: 'trick' },
      opponent: { species: 'test-normal', item: 'sky-plate', move: null },
    });
    expect(activeOf(normalSource.state, 'player').heldItemId).toBe('sky-plate');
    expect(activeOf(normalSource.state, 'opponent').heldItemId).toBe(
      'sitrus-berry',
    );
  });
});

describe('item-c2 accuracy items', () => {
  it('Wide Lens raises accuracy by 4505/4096', () => {
    const withoutLens = playTurn({
      player: { move: 'test-inaccurate' },
      opponent: { move: null },
      rng: sequenceRng([52, 1, 15]),
    });
    expect(eventOf(withoutLens.events, 'move-missed')).toBeDefined();

    const withLens = playTurn({
      player: { move: 'test-inaccurate', item: 'wide-lens' },
      opponent: { move: null },
      rng: sequenceRng([52, 1, 15]),
    });
    expect(damageOn(withLens.events, 'opponent')).toBeGreaterThan(0);
    expect(itemActivated(withLens.events, 'wide-lens')).toBe(true);
  });

  it('Zoom Lens boosts accuracy only when the target will not move', () => {
    const targetMoved = continueTurn(
      createBattle(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['test-inaccurate'],
          opponentMoves: ['test-tackle'],
          playerExtra: { heldItemId: 'zoom-lens' },
        }),
        CONTENT,
        constantRng(1),
      ).state,
      'test-inaccurate',
      'test-tackle',
      { rng: sequenceRng([1, 15, 52, 1, 15]) },
    );
    expect(damageOn(targetMoved.events, 'opponent')).toBeGreaterThan(0);
    expect(itemActivated(targetMoved.events, 'zoom-lens')).toBe(true);

    const targetHasNoMove = playTurn({
      player: { move: 'test-inaccurate', item: 'zoom-lens' },
      opponent: { move: null },
      rng: sequenceRng([52, 1, 15]),
    });
    expect(damageOn(targetHasNoMove.events, 'opponent')).toBeGreaterThan(0);

    const targetStillToMove = playTurn({
      player: { move: 'test-inaccurate', item: 'zoom-lens' },
      opponent: { species: 'test-slow', move: 'test-tackle' },
      rng: sequenceRng([52, 1, 15]),
    });
    // Player is faster (test-normal vs test-slow). Without the boost the
    // 50% accurate move misses on 52; Zoom Lens must not activate.
    expect(
      eventsOf(targetStillToMove.events, 'move-missed').some(
        (event) => event.side === 'player',
      ),
    ).toBe(true);
    expect(itemActivated(targetStillToMove.events, 'zoom-lens')).toBe(false);
  });
});

describe('item-c2 field duration items', () => {
  it('Smooth Rock extends Sandstorm set by its holder to eight turns', () => {
    const baseline = playTurn({
      player: { move: 'test-sandstorm' },
      opponent: { move: null },
    });
    expect(eventOf(baseline.events, 'weather-set')?.turnsRemaining).toBe(5);

    const extended = playTurn({
      player: { move: 'test-sandstorm', item: 'smooth-rock' },
      opponent: { move: null },
    });
    expect(eventOf(extended.events, 'weather-set')?.turnsRemaining).toBe(8);

    const nonSetter = playTurn({
      player: { item: 'smooth-rock', move: null },
      opponent: { move: 'test-sandstorm' },
    });
    expect(eventOf(nonSetter.events, 'weather-set')?.turnsRemaining).toBe(5);

    const wrongWeather = playTurn({
      player: { move: 'test-sunny-day', item: 'smooth-rock' },
      opponent: { move: null },
    });
    expect(eventOf(wrongWeather.events, 'weather-set')?.turnsRemaining).toBe(5);
  });

  it('Terrain Extender extends any terrain set by its holder to eight turns', () => {
    const baseline = playTurn({
      player: { move: 'test-electric-terrain' },
      opponent: { move: null },
    });
    expect(eventOf(baseline.events, 'terrain-set')?.turnsRemaining).toBe(5);

    const extended = playTurn({
      player: { move: 'test-electric-terrain', item: 'terrain-extender' },
      opponent: { move: null },
    });
    expect(eventOf(extended.events, 'terrain-set')?.turnsRemaining).toBe(8);

    const nonSetter = playTurn({
      player: { item: 'terrain-extender', move: null },
      opponent: { move: 'test-electric-terrain' },
    });
    expect(eventOf(nonSetter.events, 'terrain-set')?.turnsRemaining).toBe(5);

    const wrongField = playTurn({
      player: { move: 'test-sunny-day', item: 'terrain-extender' },
      opponent: { move: null },
    });
    expect(eventOf(wrongField.events, 'weather-set')?.turnsRemaining).toBe(5);
  });
});

describe('item-c2 Berries', () => {
  it('Sitrus Berry heals a quarter at half HP and is consumed', () => {
    const damaged = playTurn({
      player: { hp: 100, item: 'sitrus-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    const player = activeOf(damaged.state, 'player');
    expect(player.heldItemId).toBeNull();
    expect(itemActivated(damaged.events, 'sitrus-berry')).toBe(true);
    const heal = eventsOf(damaged.events, 'heal').find(
      (event) => event.side === 'player' && event.source === 'item',
    );
    expect(heal?.amount).toBe(Math.max(1, Math.floor(player.maxHp / 4)));

    const healthy = playTurn({
      player: { hp: 150, item: 'sitrus-berry', move: null },
      opponent: { move: null },
    });
    expect(activeOf(healthy.state, 'player').heldItemId).toBe('sitrus-berry');

    const switchedIn = playTurn({
      player: { hp: 80, item: 'sitrus-berry', move: null },
      opponent: { move: null },
    });
    const restored = activeOf(switchedIn.state, 'player');
    expect(restored.heldItemId).toBeNull();
    expect(restored.hp).toBeGreaterThan(80);
  });

  it('Wiki Berry heals a third at one quarter HP, or half with Gluttony', () => {
    const normal = playTurn({
      player: { hp: 48, item: 'wiki-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    const normalPlayer = activeOf(normal.state, 'player');
    expect(normalPlayer.heldItemId).toBeNull();
    expect(itemActivated(normal.events, 'wiki-berry')).toBe(true);
    const heal = eventsOf(normal.events, 'heal').find(
      (event) => event.side === 'player' && event.source === 'item',
    );
    expect(heal?.amount).toBe(
      Math.max(1, Math.floor(normalPlayer.maxHp / 3)),
    );
    expect(
      normalPlayer.volatiles.some((volatile) => volatile.id === 'confusion'),
    ).toBe(false);

    const glutton = playTurn({
      player: {
        species: 'test-glutton',
        hp: 100,
        item: 'wiki-berry',
        move: null,
        extra: { abilityId: 'gluttony' },
      },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(glutton.state, 'player').heldItemId).toBeNull();

    const notGlutton = playTurn({
      player: { hp: 100, item: 'wiki-berry', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(notGlutton.state, 'player').heldItemId).toBe('wiki-berry');

    const adamant = playTurn({
      player: {
        hp: 48,
        item: 'wiki-berry',
        move: null,
        extra: { natureId: 'adamant' },
      },
      opponent: { move: 'test-tackle' },
    });
    expect(
      activeOf(adamant.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);
  });

  it('Starf Berry sharply raises a random stat and is consumed', () => {
    const result = playTurn({
      player: { hp: 48, item: 'starf-berry', move: null },
      opponent: { move: 'test-tackle' },
      rng: sequenceRng([1, 15, 0]),
    });
    const player = activeOf(result.state, 'player');
    expect(player.heldItemId).toBeNull();
    expect(itemActivated(result.events, 'starf-berry')).toBe(true);
    // Candidate order is Attack, Defense, Sp. Atk, Sp. Def, Speed; roll 0.
    expect(player.statStages.atk).toBe(2);

    const glutton = playTurn({
      player: {
        species: 'test-glutton',
        hp: 100,
        item: 'starf-berry',
        move: null,
        extra: { abilityId: 'gluttony' },
      },
      opponent: { move: 'test-tackle' },
      rng: sequenceRng([1, 15, 0]),
    });
    expect(activeOf(glutton.state, 'player').heldItemId).toBeNull();

    const notGlutton = playTurn({
      player: { hp: 100, item: 'starf-berry', move: null },
      opponent: { move: 'test-tackle' },
      rng: sequenceRng([1, 15]),
    });
    expect(activeOf(notGlutton.state, 'player').heldItemId).toBe('starf-berry');

    const capped = playTurn({
      player: {
        hp: 48,
        item: 'starf-berry',
        move: null,
        extra: {
          statStages: { atk: 6, def: 6, spa: 6, spd: 6, spe: 6 },
        },
      },
      opponent: { move: 'test-tackle' },
      rng: sequenceRng([1, 15]),
    });
    const cappedPlayer = activeOf(capped.state, 'player');
    expect(cappedPlayer.heldItemId).toBeNull();
    expect(cappedPlayer.statStages.atk).toBe(6);
  });

  it('Tanga, Wacan and Yache Berries halve matching super-effective hits', () => {
    const cases = [
      {
        itemId: 'tanga-berry',
        moveId: 'test-bug-hit',
        species: 'test-grass',
      },
      {
        itemId: 'wacan-berry',
        moveId: 'test-electric-hit',
        species: 'test-water',
      },
      {
        itemId: 'yache-berry',
        moveId: 'test-ice-hit',
        species: 'test-dragon',
      },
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
      expect(itemActivated(resisted.events, itemId)).toBe(true);
    }

    const notSuperEffective = playTurn({
      player: { species: 'test-water', item: 'yache-berry', move: null },
      opponent: { move: 'test-ice-hit' },
    });
    expect(activeOf(notSuperEffective.state, 'player').heldItemId).toBe(
      'yache-berry',
    );
    expect(itemActivated(notSuperEffective.events, 'yache-berry')).toBe(false);
  });
});

describe('item-c2 reaction and signature items', () => {
  it('Snowball raises Attack when hit by an Ice move and is consumed', () => {
    const activated = playTurn({
      player: { item: 'snowball', move: null },
      opponent: { move: 'test-ice-hit' },
    });
    expect(activeOf(activated.state, 'player').statStages.atk).toBe(1);
    expect(activeOf(activated.state, 'player').heldItemId).toBeNull();
    expect(itemActivated(activated.events, 'snowball')).toBe(true);

    const otherType = playTurn({
      player: { item: 'snowball', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(otherType.state, 'player').statStages.atk).toBe(0);
    expect(activeOf(otherType.state, 'player').heldItemId).toBe('snowball');
  });

  it('Throat Spray raises Sp. Atk after a sound move only', () => {
    const sound = playTurn({
      player: { item: 'throat-spray', move: 'test-sound-hit' },
      opponent: { move: null },
    });
    expect(activeOf(sound.state, 'player').statStages.spa).toBe(1);
    expect(activeOf(sound.state, 'player').heldItemId).toBeNull();
    expect(itemActivated(sound.events, 'throat-spray')).toBe(true);

    const notSound = playTurn({
      player: { item: 'throat-spray', move: 'test-tackle' },
      opponent: { move: null },
    });
    expect(activeOf(notSound.state, 'player').statStages.spa).toBe(0);
    expect(activeOf(notSound.state, 'player').heldItemId).toBe('throat-spray');
  });

  it('Weakness Policy raises Attack and Sp. Atk on super-effective hits only', () => {
    const activated = playTurn({
      player: { item: 'weakness-policy', move: null },
      opponent: { move: 'test-fighting-hit' },
    });
    const player = activeOf(activated.state, 'player');
    expect(player.statStages.atk).toBe(2);
    expect(player.statStages.spa).toBe(2);
    expect(player.heldItemId).toBeNull();
    expect(itemActivated(activated.events, 'weakness-policy')).toBe(true);

    const neutral = playTurn({
      player: { item: 'weakness-policy', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(neutral.state, 'player').statStages.atk).toBe(0);
    expect(activeOf(neutral.state, 'player').heldItemId).toBe(
      'weakness-policy',
    );

    const fixedDamage = playTurn({
      player: { item: 'weakness-policy', move: null },
      opponent: { move: 'seismic-toss' },
    });
    expect(activeOf(fixedDamage.state, 'player').statStages.atk).toBe(0);
    expect(activeOf(fixedDamage.state, 'player').heldItemId).toBe(
      'weakness-policy',
    );
  });

  it('Sticky Barb hurts its holder and sticks to a contact attacker with no item', () => {
    const residual = playTurn({
      player: { item: 'sticky-barb', move: null },
      opponent: { move: null },
    });
    const player = activeOf(residual.state, 'player');
    expect(player.heldItemId).toBe('sticky-barb');
    const itemDamage = eventsOf(residual.events, 'damage').find(
      (event) => event.side === 'player' && event.source === 'item',
    );
    expect(itemDamage?.amount).toBe(Math.max(1, Math.floor(player.maxHp / 8)));

    const transferred = playTurn({
      player: { item: 'sticky-barb', move: null },
      opponent: { move: 'test-contact-hit' },
    });
    expect(activeOf(transferred.state, 'player').heldItemId).toBeNull();
    expect(activeOf(transferred.state, 'opponent').heldItemId).toBe(
      'sticky-barb',
    );

    const attackerHasItem = playTurn({
      player: { item: 'sticky-barb', move: null },
      opponent: { item: 'sky-plate', move: 'test-contact-hit' },
    });
    expect(activeOf(attackerHasItem.state, 'player').heldItemId).toBe(
      'sticky-barb',
    );
    expect(activeOf(attackerHasItem.state, 'opponent').heldItemId).toBe(
      'sky-plate',
    );

    const notContact = playTurn({
      player: { item: 'sticky-barb', move: null },
      opponent: { move: 'test-tackle' },
    });
    expect(activeOf(notContact.state, 'player').heldItemId).toBe('sticky-barb');

    const knockedOut = playTurn({
      player: { hp: 10, item: 'sticky-barb', move: null },
      opponent: { move: 'test-contact-hit' },
    });
    expect(activeOf(knockedOut.state, 'player').fainted).toBe(true);
    expect(activeOf(knockedOut.state, 'opponent').heldItemId).toBe(
      'sticky-barb',
    );
  });

  it('Thick Club doubles Attack for Cubone and Marowak only', () => {
    const cuboneBase = playTurn({
      player: { species: 'cubone', move: 'test-tackle' },
      opponent: { move: null },
    });
    const cubone = playTurn({
      player: { species: 'cubone', move: 'test-tackle', item: 'thick-club' },
      opponent: { move: null },
    });
    expect(damageOn(cubone.events, 'opponent')).toBeGreaterThan(
      damageOn(cuboneBase.events, 'opponent'),
    );

    const alolanBase = playTurn({
      player: {
        species: 'marowak',
        extra: { formKey: 'marowak-alola' },
        move: 'test-tackle',
      },
      opponent: { move: null },
    });
    const alolan = playTurn({
      player: {
        species: 'marowak',
        extra: { formKey: 'marowak-alola' },
        item: 'thick-club',
        move: 'test-tackle',
      },
      opponent: { move: null },
    });
    expect(damageOn(alolan.events, 'opponent')).toBeGreaterThan(
      damageOn(alolanBase.events, 'opponent'),
    );

    const foreignBase = playTurn({
      player: { move: 'test-tackle' },
      opponent: { move: null },
    });
    const foreign = playTurn({
      player: { move: 'test-tackle', item: 'thick-club' },
      opponent: { move: null },
    });
    expect(damageOn(foreign.events, 'opponent')).toBe(
      damageOn(foreignBase.events, 'opponent'),
    );

    const cuboneSpecialBase = playTurn({
      player: { species: 'cubone', move: 'test-fire-blast' },
      opponent: { move: null },
    });
    const cuboneSpecial = playTurn({
      player: {
        species: 'cubone',
        item: 'thick-club',
        move: 'test-fire-blast',
      },
      opponent: { move: null },
    });
    expect(damageOn(cuboneSpecial.events, 'opponent')).toBe(
      damageOn(cuboneSpecialBase.events, 'opponent'),
    );
  });

  it('Leek (stick) adds two critical-hit stages for Farfetchd and Sirfetchd', () => {
    const farfetchdCrit = playTurn({
      player: {
        species: 'farfetchd',
        move: 'test-high-crit',
        item: 'stick',
      },
      opponent: { move: null },
      rng: constantRng(1),
    });
    expect(eventOf(farfetchdCrit.events, 'critical-hit')).toBeDefined();

    const farfetchdNoLeek = playTurn({
      player: { species: 'farfetchd', move: 'test-high-crit' },
      opponent: { move: null },
      rng: sequenceRng([1, 15]),
    });
    expect(eventOf(farfetchdNoLeek.events, 'critical-hit')).toBeUndefined();

    const foreignWithLeek = playTurn({
      player: { move: 'test-high-crit', item: 'stick' },
      opponent: { move: null },
      rng: sequenceRng([1, 15]),
    });
    expect(eventOf(foreignWithLeek.events, 'critical-hit')).toBeUndefined();

    const sirfetchdCrit = playTurn({
      player: {
        species: 'sirfetchd',
        move: 'test-high-crit',
        item: 'stick',
      },
      opponent: { move: null },
      rng: constantRng(1),
    });
    expect(eventOf(sirfetchdCrit.events, 'critical-hit')).toBeDefined();
  });
});

describe('item-c2 Memory items', () => {
  it('Steel and Water Memories change Multi-Attack type and stay held', () => {
    const steel = playTurn({
      player: { move: 'multi-attack', item: 'steel-memory' },
      opponent: { species: 'test-fairy', move: null },
    });
    expect(eventOf(steel.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );
    expect(activeOf(steel.state, 'player').heldItemId).toBe('steel-memory');
    const noSteel = playTurn({
      player: { move: 'multi-attack' },
      opponent: { species: 'test-fairy', move: null },
    });
    expect(eventOf(noSteel.events, 'effectiveness')).toBeUndefined();

    const water = playTurn({
      player: { move: 'multi-attack', item: 'water-memory' },
      opponent: { species: 'test-fire', move: null },
    });
    expect(eventOf(water.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );
    const noWater = playTurn({
      player: { move: 'multi-attack' },
      opponent: { species: 'test-fire', move: null },
    });
    expect(eventOf(noWater.events, 'effectiveness')).toBeUndefined();
  });

  it('Silvally protects its Memories from being taken', () => {
    const heldBySilvally = playTurn({
      player: { move: 'knock-off' },
      opponent: { species: 'silvally', item: 'steel-memory' },
    });
    expect(activeOf(heldBySilvally.state, 'opponent').heldItemId).toBe(
      'steel-memory',
    );
    const heldByOther = playTurn({
      player: { move: 'knock-off' },
      opponent: { species: 'test-normal', item: 'steel-memory' },
    });
    expect(activeOf(heldByOther.state, 'opponent').heldItemId).toBeNull();

    const silvallySource = playTurn({
      player: { species: 'silvally', item: 'sitrus-berry', move: 'trick' },
      opponent: { species: 'test-normal', item: 'water-memory', move: null },
    });
    expect(activeOf(silvallySource.state, 'player').heldItemId).toBe(
      'sitrus-berry',
    );
    expect(activeOf(silvallySource.state, 'opponent').heldItemId).toBe(
      'water-memory',
    );
  });
});

describe('item-c2 utility items', () => {
  it('Toxic Orb badly poisons its holder at the end of the turn', () => {
    const poisoned = playTurn({
      player: { item: 'toxic-orb', move: null },
      opponent: { move: null },
    });
    const player = activeOf(poisoned.state, 'player');
    expect(player.status).toBe('tox');
    expect(player.heldItemId).toBe('toxic-orb');

    const immune = playTurn({
      player: { species: 'test-poison', item: 'toxic-orb', move: null },
      opponent: { move: null },
    });
    expect(activeOf(immune.state, 'player').status).toBeNull();
    expect(activeOf(immune.state, 'player').heldItemId).toBe('toxic-orb');

    const alreadyStatused = playTurn({
      player: {
        item: 'toxic-orb',
        move: null,
        extra: { status: 'brn' },
      },
      opponent: { move: null },
    });
    expect(activeOf(alreadyStatused.state, 'player').status).toBe('brn');
  });

  it('White Herb restores non-move stat drops immediately', () => {
    const result = playTurn({
      player: { item: 'white-herb', move: null },
      opponent: {
        species: 'test-intimidate',
        extra: { abilityId: 'intimidate' },
        move: null,
      },
    });
    const player = activeOf(result.state, 'player');
    expect(player.statStages.atk).toBe(0);
    expect(player.heldItemId).toBeNull();
  });

  it('White Herb waits for the move to end to restore self, multi-stat, and target drops', () => {
    const selfDrop = playTurn({
      player: { item: 'white-herb', move: 'test-self-drop' },
      opponent: { move: null },
    });
    expect(activeOf(selfDrop.state, 'player').statStages.atk).toBe(0);
    expect(activeOf(selfDrop.state, 'player').heldItemId).toBeNull();
    expect(itemActivated(selfDrop.events, 'white-herb')).toBe(true);

    const twoDrop = playTurn({
      player: { move: 'test-two-drop' },
      opponent: { item: 'white-herb', move: null },
    });
    const target = activeOf(twoDrop.state, 'opponent');
    expect(target.statStages.atk).toBe(0);
    expect(target.statStages.def).toBe(0);
    expect(target.heldItemId).toBeNull();
    expect(itemActivated(twoDrop.events, 'white-herb')).toBe(true);

    const noDrop = playTurn({
      player: { item: 'white-herb', move: 'test-swords-dance' },
      opponent: { move: null },
    });
    expect(activeOf(noDrop.state, 'player').heldItemId).toBe('white-herb');
    expect(activeOf(noDrop.state, 'player').statStages.atk).toBe(2);
  });

  it('Utility Umbrella makes its holder ignore sun and rain', () => {
    const noWeatherFire = playTurn({
      player: { move: null },
      opponent: { move: 'test-fire-hit' },
    });
    const noWeatherWater = playTurn({
      player: { move: null },
      opponent: { move: 'test-water-gun' },
    });
    const fireBaseline = damageOn(noWeatherFire.events, 'player');
    const waterBaseline = damageOn(noWeatherWater.events, 'player');

    const sunState = playTurn({
      player: { moves: ['test-sunny-day'], move: 'test-sunny-day' },
      opponent: { moves: ['test-fire-hit'], move: null },
    }).state;
    const sunUmbrellaState = playTurn({
      player: {
        moves: ['test-sunny-day'],
        move: 'test-sunny-day',
        item: 'utility-umbrella',
      },
      opponent: { moves: ['test-fire-hit'], move: null },
    }).state;

    const sunFire = continueTurn(sunState, null, 'test-fire-hit');
    const sunUmbrellaFire = continueTurn(
      sunUmbrellaState,
      null,
      'test-fire-hit',
    );
    expect(damageOn(sunFire.events, 'player')).toBeGreaterThan(fireBaseline);
    expect(damageOn(sunUmbrellaFire.events, 'player')).toBe(fireBaseline);
    expect(sunUmbrellaFire.state.field.weather?.kind).toBe('sun');

    const rainState = playTurn({
      player: { moves: ['test-rain-dance'], move: 'test-rain-dance' },
      opponent: { moves: ['test-water-gun'], move: null },
    }).state;
    const rainUmbrellaState = playTurn({
      player: {
        moves: ['test-rain-dance'],
        move: 'test-rain-dance',
        item: 'utility-umbrella',
      },
      opponent: { moves: ['test-water-gun'], move: null },
    }).state;
    const rainWater = continueTurn(rainState, null, 'test-water-gun');
    const rainUmbrellaWater = continueTurn(
      rainUmbrellaState,
      null,
      'test-water-gun',
    );
    expect(damageOn(rainWater.events, 'player')).toBeGreaterThan(
      waterBaseline,
    );
    expect(damageOn(rainUmbrellaWater.events, 'player')).toBe(waterBaseline);
    expect(rainUmbrellaWater.state.field.weather?.kind).toBe('rain');
  });

  it('Utility Umbrella holder reads no sun for weather-reading moves and freeze', () => {
    const growthSunState = playTurn({
      player: { moves: ['test-sunny-day', 'growth'], move: 'test-sunny-day' },
      opponent: { moves: ['test-tackle'], move: null },
    }).state;
    const growthUmbrellaState = playTurn({
      player: {
        moves: ['test-sunny-day', 'growth'],
        move: 'test-sunny-day',
        item: 'utility-umbrella',
      },
      opponent: { moves: ['test-tackle'], move: null },
    }).state;

    const growthSun = continueTurn(growthSunState, 'growth', null);
    const growthUmbrella = continueTurn(growthUmbrellaState, 'growth', null);
    expect(activeOf(growthSun.state, 'player').statStages.atk).toBe(2);
    expect(activeOf(growthUmbrella.state, 'player').statStages.atk).toBe(1);
    expect(activeOf(growthUmbrella.state, 'player').statStages.spa).toBe(1);

    const sunGrassState = playTurn({
      player: {
        moves: ['test-sunny-day', 'weather-ball'],
        move: 'test-sunny-day',
      },
      opponent: { species: 'test-grass', moves: ['test-tackle'], move: null },
    }).state;
    const sunGrassUmbrellaState = playTurn({
      player: {
        moves: ['test-sunny-day', 'weather-ball'],
        move: 'test-sunny-day',
        item: 'utility-umbrella',
      },
      opponent: { species: 'test-grass', moves: ['test-tackle'], move: null },
    }).state;
    const weatherBallSun = continueTurn(sunGrassState, 'weather-ball', null);
    const weatherBallUmbrella = continueTurn(
      sunGrassUmbrellaState,
      'weather-ball',
      null,
    );
    expect(eventOf(weatherBallSun.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );
    expect(eventOf(weatherBallUmbrella.events, 'effectiveness')).toBeUndefined();

    const freezeSunState = playTurn({
      player: { moves: ['test-sunny-day'], move: 'test-sunny-day' },
      opponent: { moves: ['test-freeze'], move: null },
    }).state;
    const freezeSunUmbrellaState = playTurn({
      player: {
        moves: ['test-sunny-day'],
        move: 'test-sunny-day',
        item: 'utility-umbrella',
      },
      opponent: { moves: ['test-freeze'], move: null },
    }).state;
    const freezePlain = continueTurn(freezeSunState, null, 'test-freeze');
    const freezeUmbrella = continueTurn(
      freezeSunUmbrellaState,
      null,
      'test-freeze',
    );
    expect(activeOf(freezePlain.state, 'player').status).toBeNull();
    expect(activeOf(freezeUmbrella.state, 'player').status).toBe('frz');
  });
});
