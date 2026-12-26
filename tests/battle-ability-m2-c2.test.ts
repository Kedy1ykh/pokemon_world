import { describe, expect, it } from 'vitest';
import {
  ABILITY_HANDLER_IMPLEMENTATIONS,
  BATTLE_HANDLER_REGISTRY,
  createBattle,
  resolveTurn,
  type BattleChoice,
  type BattleCombatantInit,
  type BattleContent,
  type BattleEvent,
  type BattleInit,
  type BattleRng,
  type BattleSideId,
  type BattleState,
  type BattleStatusId,
  type FormBaseStats,
  type ItemRecord,
  type MoveRecord,
  type TypeId,
} from '@pokeworld/core';
import {
  REAL_BALLS,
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
  makeItem,
  makeMon,
  makeMove,
  makeSide,
  sequenceRng,
  singleBattle,
} from './support/battle-fixtures';

const ASSIGNED_ABILITY_IDS = [
  'swarm',
  'swift-swim',
  'sword-of-ruin',
  'tablets-of-ruin',
  'tangling-hair',
  'tera-shift',
  'teravolt',
  'thermal-exchange',
  'tinted-lens',
  'torrent',
  'tough-claws',
  'toxic-boost',
  'toxic-chain',
  'toxic-debris',
  'trace',
  'transistor',
  'truant',
  'turboblaze',
  'unseen-fist',
  'vessel-of-ruin',
  'victory-star',
  'volt-absorb',
  'wandering-spirit',
  'water-absorb',
  'water-bubble',
  'water-compaction',
  'water-veil',
  'weak-armor',
  'white-smoke',
  'wimp-out',
  'wind-power',
  'wind-rider',
  'wonder-guard',
] as const;

const ABILITY_SHIELD = REAL_ITEMS.find((item) => item.id === 'ability-shield')!;
const COVERT_CLOAK = makeItem({
  id: 'covert-cloak',
  holdable: true,
  behavior: { kind: 'inert' },
});

const CONTACT_MOVE = makeMove({
  id: 'test-contact',
  basePower: 40,
  flags: ['contact', 'protect'],
});
const STRONG_CONTACT_MOVE = makeMove({
  id: 'test-strong-contact',
  basePower: 250,
  flags: ['contact'],
});
const BUG_MOVE = makeMove({
  id: 'test-bug-bite',
  type: 'bug',
  basePower: 60,
});
const WATER_PHYSICAL = makeMove({
  id: 'test-water-jab',
  type: 'water',
  basePower: 60,
});
const ELECTRIC_PHYSICAL = makeMove({
  id: 'test-electric-jab',
  type: 'electric',
  basePower: 60,
});
const FIRE_PHYSICAL = makeMove({
  id: 'test-fire-punch',
  type: 'fire',
  basePower: 60,
});
const WIND_MOVE = makeMove({
  id: 'test-wind-gust',
  type: 'flying',
  basePower: 50,
  flags: ['wind'],
});
const LOW_ACCURACY_MOVE = makeMove({
  id: 'test-aimed-shot',
  basePower: 40,
  accuracy: 50,
});
const SELF_DROP_MOVE = makeMove({
  id: 'test-self-drop',
  category: 'status',
  target: 'self',
  basePower: null,
  effect: { kind: 'stat-stage', boosts: { def: -1 } },
});
const PROTECT_MOVE = makeMove({
  id: 'test-protect',
  category: 'status',
  target: 'self',
  basePower: null,
  priority: 4,
  flags: ['protect'],
  effect: { kind: 'bespoke', handlerId: 'protect' },
});
const TAILWIND_MOVE = makeMove({
  id: 'tailwind',
  category: 'status',
  target: 'ally-side',
  basePower: null,
  effect: { kind: 'bespoke', handlerId: 'tailwind' },
});

interface SetupArgs {
  playerAbility: string;
  opponentAbility?: string;
  playerTypes?: readonly TypeId[];
  opponentTypes?: readonly TypeId[];
  playerBaseStats?: Partial<FormBaseStats>;
  opponentBaseStats?: Partial<FormBaseStats>;
  playerMoves?: readonly string[];
  opponentMoves?: readonly string[];
  playerHp?: number;
  opponentHp?: number;
  playerExtra?: Partial<BattleCombatantInit>;
  opponentExtra?: Partial<BattleCombatantInit>;
  playerSpeciesId?: string;
  opponentSpeciesId?: string;
  playerBattleForms?: readonly {
    key: string;
    types: readonly TypeId[];
    baseStats?: Partial<FormBaseStats>;
    abilityId?: string;
  }[];
  opponentBattleForms?: readonly {
    key: string;
    types: readonly TypeId[];
    baseStats?: Partial<FormBaseStats>;
    abilityId?: string;
  }[];
  moves?: readonly MoveRecord[];
  items?: readonly ItemRecord[];
  extraAbilities?: readonly string[];
}

function abilityRecord(id: string) {
  if (id === 'battery') return makeAbility(id);
  return BATTLE_HANDLER_REGISTRY.has('ability', id)
    ? makeAbility(id, undefined, id)
    : makeAbility(id);
}

function setup(args: SetupArgs): { content: BattleContent; init: BattleInit } {
  const playerAbilityId = args.playerAbility;
  const opponentAbilityId = args.opponentAbility ?? 'battery';
  const playerSpeciesId = args.playerSpeciesId ?? 'test-player';
  const opponentSpeciesId = args.opponentSpeciesId ?? 'test-opponent';
  const standardSpeciesIds = new Set(STANDARD_SPECIES.map((entry) => entry.id));
  const playerCustom =
    !standardSpeciesIds.has(playerSpeciesId) ||
    args.playerTypes !== undefined ||
    args.playerBaseStats !== undefined ||
    args.playerBattleForms !== undefined;
  const opponentCustom =
    !standardSpeciesIds.has(opponentSpeciesId) ||
    args.opponentTypes !== undefined ||
    args.opponentBaseStats !== undefined ||
    args.opponentBattleForms !== undefined;
  const player = playerCustom
    ? makeMon({
        id: playerSpeciesId,
        types: args.playerTypes ?? ['normal'],
        abilityId: playerAbilityId,
        ...(args.playerBaseStats === undefined
          ? {}
          : { baseStats: args.playerBaseStats }),
        ...(args.playerBattleForms === undefined
          ? {}
          : { battleForms: args.playerBattleForms }),
      })
    : null;
  const opponent = opponentCustom
    ? makeMon({
        id: opponentSpeciesId,
        types: args.opponentTypes ?? ['normal'],
        abilityId: opponentAbilityId,
        ...(args.opponentBaseStats === undefined
          ? {}
          : { baseStats: args.opponentBaseStats }),
        ...(args.opponentBattleForms === undefined
          ? {}
          : { battleForms: args.opponentBattleForms }),
      })
    : null;
  const abilityIds = new Set<string>([
    playerAbilityId,
    opponentAbilityId,
    ...(args.extraAbilities ?? []),
  ]);
  const content = buildBattleContent({
    moves: [...STANDARD_MOVES, ...(args.moves ?? [])],
    abilities: [
      ...STANDARD_ABILITIES,
      ...[...abilityIds].map((id) => abilityRecord(id)),
    ],
    items: [...REAL_BALLS, ...(args.items ?? [])],
    species: [
      ...STANDARD_SPECIES,
      ...(player === null ? [] : [player.species]),
      ...(opponent === null ? [] : [opponent.species]),
    ],
    forms: [
      ...STANDARD_FORMS,
      ...(player === null ? [] : player.forms),
      ...(opponent === null ? [] : opponent.forms),
    ],
  });
  const init = singleBattle({
    playerSpecies: playerSpeciesId,
    opponentSpecies: opponentSpeciesId,
    playerMoves: args.playerMoves ?? ['test-tackle'],
    opponentMoves: args.opponentMoves ?? ['test-tackle'],
    ...(args.playerHp === undefined ? {} : { playerHp: args.playerHp }),
    ...(args.opponentHp === undefined ? {} : { opponentHp: args.opponentHp }),
    playerExtra: { ...args.playerExtra, abilityId: playerAbilityId },
    opponentExtra: { ...args.opponentExtra, abilityId: opponentAbilityId },
  });
  return { content, init };
}

function createTestBattle(
  args: SetupArgs,
  rng: BattleRng = constantRng(1),
): { content: BattleContent; state: BattleState; events: readonly BattleEvent[] } {
  const { content, init } = setup(args);
  const created = createBattle(init, content, rng);
  return { content, state: created.state, events: created.events };
}

interface PartyMonSpec {
  speciesId: string;
  types: readonly TypeId[];
  abilityId: string;
  currentHp?: number;
  status?: BattleStatusId | null;
  moves?: readonly string[];
  heldItemId?: string;
}

function startPartyBattle(args: {
  player: readonly PartyMonSpec[];
  playerActiveIndex?: number;
  opponent: readonly PartyMonSpec[];
  opponentActiveIndex?: number;
  moves?: readonly MoveRecord[];
  items?: readonly ItemRecord[];
}): { content: BattleContent; state: BattleState; events: readonly BattleEvent[] } {
  const abilityIds = new Set<string>();
  const species = [];
  const forms = [];
  for (const spec of [...args.player, ...args.opponent]) {
    abilityIds.add(spec.abilityId);
    const mon = makeMon({
      id: spec.speciesId,
      types: spec.types,
      abilityId: spec.abilityId,
    });
    species.push(mon.species);
    forms.push(...mon.forms);
  }
  const content = buildBattleContent({
    moves: [...STANDARD_MOVES, ...(args.moves ?? [])],
    abilities: [
      ...STANDARD_ABILITIES,
      ...[...abilityIds]
        .filter((id) => id !== 'battery')
        .map((id) => abilityRecord(id)),
    ],
    items: [...REAL_BALLS, ...(args.items ?? [])],
    species: [...STANDARD_SPECIES, ...species],
    forms: [...STANDARD_FORMS, ...forms],
  });
  const toCombatant = (
    side: BattleSideId,
    spec: PartyMonSpec,
    index: number,
  ): BattleCombatantInit =>
    makeCombatant({
      instanceId: `${side}-${index}`,
      speciesId: spec.speciesId,
      level: 50,
      abilityId: spec.abilityId,
      moves: (spec.moves ?? ['test-tackle']).map((moveId) => ({ moveId })),
      ...(spec.currentHp === undefined
        ? {}
        : { currentHp: spec.currentHp }),
      ...(spec.status === undefined ? {} : { status: spec.status }),
      ...(spec.heldItemId === undefined
        ? {}
        : { heldItemId: spec.heldItemId }),
    });
  const init = makeBattleInit({
    player: makeSide(
      args.player.map((spec, index) => toCombatant('player', spec, index)),
      args.playerActiveIndex === undefined
        ? {}
        : { activeIndex: args.playerActiveIndex },
    ),
    opponent: makeSide(
      args.opponent.map((spec, index) => toCombatant('opponent', spec, index)),
      args.opponentActiveIndex === undefined
        ? {}
        : { activeIndex: args.opponentActiveIndex },
    ),
  });
  const created = createBattle(init, content, constantRng(1));
  return { content, state: created.state, events: created.events };
}

const pass: BattleChoice = { type: 'none' };

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

function active(state: BattleState, side: BattleSideId) {
  const sideState = side === 'player' ? state.player : state.opponent;
  return sideState.party[sideState.activeIndex]!;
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

function damageTo(
  events: readonly BattleEvent[],
  side: BattleSideId,
): number | undefined {
  return eventsOf(events, 'damage').find((event) => event.side === side)?.amount;
}

function abilityActivated(
  events: readonly BattleEvent[],
  abilityId: string,
): boolean {
  return events.some(
    (event) =>
      event.kind === 'ability-activated' && event.abilityId === abilityId,
  );
}

function attackOnce(
  args: SetupArgs,
  moveId: string,
  rng: BattleRng = constantRng(1),
): { result: ReturnType<typeof resolveTurn>; damage: number | undefined } {
  const playerMoves = args.playerMoves ?? ['test-tackle'];
  const battle = createTestBattle(
    {
      ...args,
      playerMoves: playerMoves.includes(moveId)
        ? playerMoves
        : [...playerMoves, moveId],
    },
    constantRng(1),
  );
  const result = resolveTurn(
    battle.state,
    { player: move(moveId), opponent: pass },
    battle.content,
    rng,
  );
  return { result, damage: damageTo(result.events, 'opponent') };
}

describe('ability-c2 handler registration', () => {
  it('registers every assigned handler id in the runtime and content lists', () => {
    const unique = new Set(ASSIGNED_ABILITY_IDS);
    expect(unique.size).toBe(33);
    for (const handlerId of unique) {
      expect(
        BATTLE_HANDLER_REGISTRY.has('ability', handlerId),
        handlerId,
      ).toBe(true);
      expect(ABILITY_HANDLER_IMPLEMENTATIONS, handlerId).toContain(handlerId);
    }
  });
});

describe('damage boost abilities', () => {
  it('Swarm boosts Bug moves at one third HP or below', () => {
    const base = attackOnce(
      {
        playerAbility: 'battery',
        playerHp: 50,
        playerMoves: ['test-bug-bite'],
        moves: [BUG_MOVE],
      },
      'test-bug-bite',
    ).damage!;
    const boosted = attackOnce(
      {
        playerAbility: 'swarm',
        playerHp: 50,
        playerMoves: ['test-bug-bite'],
        moves: [BUG_MOVE],
      },
      'test-bug-bite',
    ).damage!;
    expect(boosted).toBeGreaterThan(base);

    const fullBase = attackOnce(
      {
        playerAbility: 'battery',
        playerMoves: ['test-bug-bite'],
        moves: [BUG_MOVE],
      },
      'test-bug-bite',
    ).damage!;
    const fullBoosted = attackOnce(
      {
        playerAbility: 'swarm',
        playerMoves: ['test-bug-bite'],
        moves: [BUG_MOVE],
      },
      'test-bug-bite',
    ).damage!;
    expect(fullBoosted).toBe(fullBase);
  });

  it('Torrent boosts Water moves at one third HP or below', () => {
    const base = attackOnce(
      {
        playerAbility: 'battery',
        playerHp: 50,
        playerMoves: ['test-water-jab'],
        moves: [WATER_PHYSICAL],
      },
      'test-water-jab',
    ).damage!;
    const boosted = attackOnce(
      {
        playerAbility: 'torrent',
        playerHp: 50,
        playerMoves: ['test-water-jab'],
        moves: [WATER_PHYSICAL],
      },
      'test-water-jab',
    ).damage!;
    expect(boosted).toBeGreaterThan(base);
  });

  it('Transistor boosts Electric attacks', () => {
    const base = attackOnce(
      {
        playerAbility: 'battery',
        playerMoves: ['test-electric-jab'],
        moves: [ELECTRIC_PHYSICAL],
      },
      'test-electric-jab',
    ).damage!;
    const boosted = attackOnce(
      {
        playerAbility: 'transistor',
        playerMoves: ['test-electric-jab'],
        moves: [ELECTRIC_PHYSICAL],
      },
      'test-electric-jab',
    ).damage!;
    expect(boosted).toBeGreaterThan(base);
  });

  it('Tough Claws boosts contact moves only', () => {
    const contactBase = attackOnce(
      {
        playerAbility: 'battery',
        playerMoves: ['test-contact'],
        moves: [CONTACT_MOVE],
      },
      'test-contact',
    ).damage!;
    const contactBoosted = attackOnce(
      {
        playerAbility: 'tough-claws',
        playerMoves: ['test-contact'],
        moves: [CONTACT_MOVE],
      },
      'test-contact',
    ).damage!;
    expect(contactBoosted).toBeGreaterThan(contactBase);

    const nonContactBase = attackOnce(
      { playerAbility: 'battery' },
      'test-tackle',
    ).damage!;
    const nonContactBoosted = attackOnce(
      { playerAbility: 'tough-claws' },
      'test-tackle',
    ).damage!;
    expect(nonContactBoosted).toBe(nonContactBase);
  });

  it('Toxic Boost boosts physical attacks while poisoned', () => {
    const base = attackOnce(
      {
        playerAbility: 'battery',
        playerExtra: { status: 'psn' },
      },
      'test-tackle',
    ).damage!;
    const boosted = attackOnce(
      {
        playerAbility: 'toxic-boost',
        playerExtra: { status: 'psn' },
      },
      'test-tackle',
    ).damage!;
    expect(boosted).toBeGreaterThan(base);

    const specialBase = attackOnce(
      {
        playerAbility: 'battery',
        playerExtra: { status: 'psn' },
        playerMoves: ['test-fire-blast'],
      },
      'test-fire-blast',
    ).damage!;
    const specialBoosted = attackOnce(
      {
        playerAbility: 'toxic-boost',
        playerExtra: { status: 'psn' },
        playerMoves: ['test-fire-blast'],
      },
      'test-fire-blast',
    ).damage!;
    expect(specialBoosted).toBe(specialBase);
  });

  it('Tinted Lens doubles damage against resistant targets only', () => {
    const base = attackOnce(
      { playerAbility: 'battery', opponentTypes: ['rock'] },
      'test-tackle',
    ).damage!;
    const boosted = attackOnce(
      { playerAbility: 'tinted-lens', opponentTypes: ['rock'] },
      'test-tackle',
    ).damage!;
    expect(boosted).toBeGreaterThan(base);

    const neutralBase = attackOnce(
      { playerAbility: 'battery' },
      'test-tackle',
    ).damage!;
    const neutralBoosted = attackOnce(
      { playerAbility: 'tinted-lens' },
      'test-tackle',
    ).damage!;
    expect(neutralBoosted).toBe(neutralBase);
  });
});

describe('ruin abilities and Victory Star', () => {
  it('Sword of Ruin lowers opposing Defense but not its own holder Defense', () => {
    const base = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'battery' },
      'test-tackle',
    ).damage!;
    const boosted = attackOnce(
      { playerAbility: 'sword-of-ruin', opponentAbility: 'battery' },
      'test-tackle',
    ).damage!;
    expect(boosted).toBeGreaterThan(base);

    const heldByDefender = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'sword-of-ruin' },
      'test-tackle',
    ).damage!;
    expect(heldByDefender).toBe(base);
  });

  it('Tablets of Ruin lowers opposing Attack but not its own holder Attack', () => {
    const base = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'battery' },
      'test-tackle',
    ).damage!;
    const reduced = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'tablets-of-ruin' },
      'test-tackle',
    ).damage!;
    expect(reduced).toBeLessThan(base);

    const heldByAttacker = attackOnce(
      { playerAbility: 'tablets-of-ruin', opponentAbility: 'battery' },
      'test-tackle',
    ).damage!;
    expect(heldByAttacker).toBe(base);

    const specialBase = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'battery' },
      'test-fire-blast',
    ).damage!;
    const specialReduced = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'tablets-of-ruin' },
      'test-fire-blast',
    ).damage!;
    expect(specialReduced).toBe(specialBase);
  });

  it('Vessel of Ruin lowers opposing Sp. Atk but not its own holder Sp. Atk', () => {
    const base = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'battery' },
      'test-fire-blast',
    ).damage!;
    const reduced = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'vessel-of-ruin' },
      'test-fire-blast',
    ).damage!;
    expect(reduced).toBeLessThan(base);

    const heldByAttacker = attackOnce(
      { playerAbility: 'vessel-of-ruin', opponentAbility: 'battery' },
      'test-fire-blast',
    ).damage!;
    expect(heldByAttacker).toBe(base);

    const physicalBase = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'battery' },
      'test-tackle',
    ).damage!;
    const physicalReduced = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'vessel-of-ruin' },
      'test-tackle',
    ).damage!;
    expect(physicalReduced).toBe(physicalBase);
  });

  it('Victory Star raises the accuracy of its side moves', () => {
    const without = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-aimed-shot'],
      moves: [LOW_ACCURACY_MOVE],
    });
    const missed = resolveTurn(
      without.state,
      { player: move('test-aimed-shot'), opponent: pass },
      without.content,
      sequenceRng([52, 0, 0]),
    );
    expect(eventsOf(missed.events, 'move-missed')).toHaveLength(1);

    const withVictoryStar = createTestBattle({
      playerAbility: 'victory-star',
      playerMoves: ['test-aimed-shot'],
      moves: [LOW_ACCURACY_MOVE],
    });
    const hit = resolveTurn(
      withVictoryStar.state,
      { player: move('test-aimed-shot'), opponent: pass },
      withVictoryStar.content,
      sequenceRng([52, 0, 0]),
    );
    expect(eventsOf(hit.events, 'move-missed')).toHaveLength(0);
    expect(damageTo(hit.events, 'opponent')).toBeGreaterThan(0);
  });
});

describe('speed and entry abilities', () => {
  it('Swift Swim doubles Speed in rain', () => {
    const rainy = createTestBattle({
      playerAbility: 'swift-swim',
      playerMoves: ['test-rain-dance', 'test-tackle'],
      opponentSpeciesId: 'test-fast',
      opponentMoves: ['test-tackle'],
    });
    const rainTurn = resolveTurn(
      rainy.state,
      { player: move('test-rain-dance'), opponent: pass },
      rainy.content,
      constantRng(1),
    );
    const rainyResult = resolveTurn(
      rainTurn.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      rainy.content,
      constantRng(1),
    );
    expect(eventsOf(rainyResult.events, 'move-used')[0]?.side).toBe('player');

    const ordinary = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-rain-dance', 'test-tackle'],
      opponentSpeciesId: 'test-fast',
      opponentMoves: ['test-tackle'],
    });
    const ordinaryRain = resolveTurn(
      ordinary.state,
      { player: move('test-rain-dance'), opponent: pass },
      ordinary.content,
      constantRng(1),
    );
    const ordinaryResult = resolveTurn(
      ordinaryRain.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      ordinary.content,
      constantRng(1),
    );
    expect(eventsOf(ordinaryResult.events, 'move-used')[0]?.side).toBe(
      'opponent',
    );
  });

  it('Tera Shift changes Terapagos into its Terastal battle form', () => {
    const battle = createTestBattle({
      playerAbility: 'tera-shift',
      playerSpeciesId: 'terapagos',
      playerBattleForms: [
        { key: 'terapagos-terastal', types: ['normal'] },
      ],
    });
    expect(active(battle.state, 'player').formKey).toBe(
      'terapagos-terastal',
    );
    expect(abilityActivated(battle.events, 'tera-shift')).toBe(true);

    const other = createTestBattle({ playerAbility: 'tera-shift' });
    expect(active(other.state, 'player').formKey).toBe('test-player');
    expect(abilityActivated(other.events, 'tera-shift')).toBe(false);
  });

  it('Teravolt and Turboblaze suppress the target ability for their moves', () => {
    for (const abilityId of ['teravolt', 'turboblaze'] as const) {
      const baseline = createTestBattle({
        playerAbility: 'battery',
        opponentAbility: 'levitate',
        playerMoves: ['test-earthquake'],
      });
      const baselineResult = resolveTurn(
        baseline.state,
        { player: move('test-earthquake'), opponent: pass },
        baseline.content,
        constantRng(1),
      );
      expect(damageTo(baselineResult.events, 'opponent')).toBeUndefined();

      const battle = createTestBattle({
        playerAbility: abilityId,
        opponentAbility: 'levitate',
        playerMoves: ['test-earthquake'],
      });
      const result = resolveTurn(
        battle.state,
        { player: move('test-earthquake'), opponent: pass },
        battle.content,
        constantRng(1),
      );
      expect(damageTo(result.events, 'opponent')).toBeGreaterThan(0);
      expect(abilityActivated(battle.events, abilityId)).toBe(true);
    }
  });

  it('Trace copies the opposing ability and starts the copied ability', () => {
    const battle = createTestBattle({
      playerAbility: 'trace',
      opponentAbility: 'intimidate',
      extraAbilities: ['intimidate'],
    });
    expect(active(battle.state, 'player').abilityId).toBe('intimidate');
    expect(active(battle.state, 'opponent').statStages.atk).toBe(-1);
    expect(abilityActivated(battle.events, 'trace')).toBe(true);
  });

  it('Trace ignores untraceable abilities and Ability Shield', () => {
    const untraceable = createTestBattle({
      playerAbility: 'trace',
      opponentAbility: 'multitype',
      extraAbilities: ['multitype'],
    });
    expect(active(untraceable.state, 'player').abilityId).toBe('trace');

    const shielded = createTestBattle({
      playerAbility: 'trace',
      opponentAbility: 'intimidate',
      playerExtra: { heldItemId: 'ability-shield' },
      items: [ABILITY_SHIELD],
      extraAbilities: ['intimidate'],
    });
    expect(active(shielded.state, 'player').abilityId).toBe('trace');
  });
});

describe('contact, reaction and hazard abilities', () => {
  it('Tangling Hair lowers a contact attacker Speed', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'tangling-hair',
      playerMoves: ['test-contact'],
      moves: [CONTACT_MOVE],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-contact'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').statStages.spe).toBe(-1);
    expect(abilityActivated(result.events, 'tangling-hair')).toBe(true);

    const nonContact = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'tangling-hair',
    });
    const nonContactResult = resolveTurn(
      nonContact.state,
      { player: move('test-tackle'), opponent: pass },
      nonContact.content,
      constantRng(1),
    );
    expect(active(nonContactResult.state, 'player').statStages.spe).toBe(0);
  });

  it('Weak Armor lowers Defense and raises Speed after physical damage', () => {
    const physical = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'weak-armor',
    });
    const physicalResult = resolveTurn(
      physical.state,
      { player: move('test-tackle'), opponent: pass },
      physical.content,
      constantRng(1),
    );
    expect(active(physicalResult.state, 'opponent').statStages.def).toBe(-1);
    expect(active(physicalResult.state, 'opponent').statStages.spe).toBe(2);
    expect(abilityActivated(physicalResult.events, 'weak-armor')).toBe(true);

    const special = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'weak-armor',
      playerMoves: ['test-fire-blast'],
    });
    const specialResult = resolveTurn(
      special.state,
      { player: move('test-fire-blast'), opponent: pass },
      special.content,
      constantRng(1),
    );
    expect(active(specialResult.state, 'opponent').statStages.def).toBe(0);
    expect(active(specialResult.state, 'opponent').statStages.spe).toBe(0);
  });

  it('Water Compaction raises Defense by two when hit by a Water move', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'water-compaction',
      playerMoves: ['test-water-jab'],
      moves: [WATER_PHYSICAL],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-water-jab'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').statStages.def).toBe(2);
    expect(abilityActivated(result.events, 'water-compaction')).toBe(true);

    const nonWater = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'water-compaction',
    });
    const nonWaterResult = resolveTurn(
      nonWater.state,
      { player: move('test-tackle'), opponent: pass },
      nonWater.content,
      constantRng(1),
    );
    expect(active(nonWaterResult.state, 'opponent').statStages.def).toBe(0);
  });

  it('Thermal Exchange cures and blocks burns and raises Attack when hit by Fire', () => {
    const burned = createTestBattle({
      playerAbility: 'thermal-exchange',
      playerHp: 50,
      playerExtra: { status: 'brn' },
    });
    expect(active(burned.state, 'player').status).toBeNull();
    expect(abilityActivated(burned.events, 'thermal-exchange')).toBe(true);

    const burnMove = createTestBattle({
      playerAbility: 'thermal-exchange',
      opponentMoves: ['test-will-o-wisp'],
    });
    const burnResult = resolveTurn(
      burnMove.state,
      { player: pass, opponent: move('test-will-o-wisp') },
      burnMove.content,
      constantRng(1),
    );
    expect(active(burnResult.state, 'player').status).toBeNull();

    const fireHit = createTestBattle({
      playerAbility: 'thermal-exchange',
      opponentMoves: ['test-fire-punch'],
      moves: [FIRE_PHYSICAL],
    });
    const fireResult = resolveTurn(
      fireHit.state,
      { player: pass, opponent: move('test-fire-punch') },
      fireHit.content,
      constantRng(1),
    );
    expect(active(fireResult.state, 'player').statStages.atk).toBe(1);
  });

  it('Toxic Debris sets Toxic Spikes on the attacker side after physical damage', () => {
    const physical = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'toxic-debris',
    });
    const physicalResult = resolveTurn(
      physical.state,
      { player: move('test-tackle'), opponent: pass },
      physical.content,
      constantRng(1),
    );
    expect(physicalResult.state.player.hazards['toxic-spikes']).toBe(1);
    expect(abilityActivated(physicalResult.events, 'toxic-debris')).toBe(true);

    const special = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'toxic-debris',
      playerMoves: ['test-fire-blast'],
    });
    const specialResult = resolveTurn(
      special.state,
      { player: move('test-fire-blast'), opponent: pass },
      special.content,
      constantRng(1),
    );
    expect(specialResult.state.player.hazards['toxic-spikes']).toBe(0);
  });

  it('Toxic Chain poisons a damaged target unless Shield Dust or Covert Cloak blocks it', () => {
    const poisoned = createTestBattle({
      playerAbility: 'toxic-chain',
      opponentAbility: 'battery',
    });
    const poisonedResult = resolveTurn(
      poisoned.state,
      { player: move('test-tackle'), opponent: pass },
      poisoned.content,
      constantRng(1),
    );
    expect(active(poisonedResult.state, 'opponent').status).toBe('tox');
    expect(abilityActivated(poisonedResult.events, 'toxic-chain')).toBe(true);

    const shieldDust = createTestBattle({
      playerAbility: 'toxic-chain',
      opponentAbility: 'shield-dust',
      extraAbilities: ['shield-dust'],
    });
    const shieldDustResult = resolveTurn(
      shieldDust.state,
      { player: move('test-tackle'), opponent: pass },
      shieldDust.content,
      constantRng(1),
    );
    expect(active(shieldDustResult.state, 'opponent').status).toBeNull();

    const cloak = createTestBattle({
      playerAbility: 'toxic-chain',
      opponentExtra: { heldItemId: 'covert-cloak' },
      items: [COVERT_CLOAK],
    });
    const cloakResult = resolveTurn(
      cloak.state,
      { player: move('test-tackle'), opponent: pass },
      cloak.content,
      constantRng(1),
    );
    expect(active(cloakResult.state, 'opponent').status).toBeNull();
  });

  it('White Smoke blocks opponent stat drops but allows self-inflicted drops', () => {
    const blocked = createTestBattle({
      playerAbility: 'white-smoke',
      opponentMoves: ['test-growl'],
    });
    const blockedResult = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-growl') },
      blocked.content,
      constantRng(1),
    );
    expect(active(blockedResult.state, 'player').statStages.atk).toBe(0);
    expect(abilityActivated(blockedResult.events, 'white-smoke')).toBe(true);

    const selfDrop = createTestBattle({
      playerAbility: 'white-smoke',
      playerMoves: ['test-self-drop'],
      moves: [SELF_DROP_MOVE],
    });
    const selfDropResult = resolveTurn(
      selfDrop.state,
      { player: move('test-self-drop'), opponent: pass },
      selfDrop.content,
      constantRng(1),
    );
    expect(active(selfDropResult.state, 'player').statStages.def).toBe(-1);
  });

  it('Wimp Out switches out when a hit crosses half HP', () => {
    const battle = startPartyBattle({
      player: [
        {
          speciesId: 'test-wimp-player',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
      opponent: [
        {
          speciesId: 'test-wimp-active',
          types: ['normal'],
          abilityId: 'wimp-out',
          currentHp: 100,
        },
        {
          speciesId: 'test-wimp-bench',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').speciesId).toBe('test-wimp-bench');
    expect(abilityActivated(result.events, 'wimp-out')).toBe(true);
  });

  it('Wandering Spirit swaps abilities on contact, respecting Ability Shield and failskillswap', () => {
    const swapped = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'wandering-spirit',
      playerMoves: ['test-contact'],
      moves: [CONTACT_MOVE],
    });
    const swappedResult = resolveTurn(
      swapped.state,
      { player: move('test-contact'), opponent: pass },
      swapped.content,
      constantRng(1),
    );
    expect(active(swappedResult.state, 'player').abilityId).toBe(
      'wandering-spirit',
    );
    expect(active(swappedResult.state, 'opponent').abilityId).toBe('battery');

    const shielded = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'wandering-spirit',
      opponentExtra: { heldItemId: 'ability-shield' },
      items: [ABILITY_SHIELD],
      playerMoves: ['test-contact'],
      moves: [CONTACT_MOVE],
    });
    const shieldedResult = resolveTurn(
      shielded.state,
      { player: move('test-contact'), opponent: pass },
      shielded.content,
      constantRng(1),
    );
    expect(active(shieldedResult.state, 'player').abilityId).toBe('battery');
    expect(active(shieldedResult.state, 'opponent').abilityId).toBe(
      'wandering-spirit',
    );

    const guarded = createTestBattle({
      playerAbility: 'wonder-guard',
      opponentAbility: 'wandering-spirit',
      playerMoves: ['test-contact'],
      moves: [CONTACT_MOVE],
      extraAbilities: ['wonder-guard'],
    });
    const guardedResult = resolveTurn(
      guarded.state,
      { player: move('test-contact'), opponent: pass },
      guarded.content,
      constantRng(1),
    );
    expect(active(guardedResult.state, 'player').abilityId).toBe(
      'wonder-guard',
    );
    expect(active(guardedResult.state, 'opponent').abilityId).toBe(
      'wandering-spirit',
    );
  });

  it('Wandering Spirit still swaps when the contact hit knocks it out', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'wandering-spirit',
      opponentHp: 10,
      playerMoves: ['test-strong-contact'],
      moves: [STRONG_CONTACT_MOVE],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-strong-contact'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').fainted).toBe(true);
    expect(active(result.state, 'player').abilityId).toBe('wandering-spirit');
  });

  it('Wind Power gains Charge when hit by a wind move', () => {
    const wind = createTestBattle({
      playerAbility: 'wind-power',
      opponentMoves: ['test-wind-gust'],
      moves: [WIND_MOVE],
    });
    const windResult = resolveTurn(
      wind.state,
      { player: pass, opponent: move('test-wind-gust') },
      wind.content,
      constantRng(1),
    );
    expect(
      active(windResult.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'charge',
      ),
    ).toBe(true);
    expect(abilityActivated(windResult.events, 'wind-power')).toBe(true);

    const ordinary = createTestBattle({
      playerAbility: 'wind-power',
      opponentMoves: ['test-tackle'],
    });
    const ordinaryResult = resolveTurn(
      ordinary.state,
      { player: pass, opponent: move('test-tackle') },
      ordinary.content,
      constantRng(1),
    );
    expect(
      active(ordinaryResult.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'charge',
      ),
    ).toBe(false);
  });

  it('Wind Power and Wind Rider react when Tailwind starts', () => {
    const power = createTestBattle({
      playerAbility: 'wind-power',
      playerMoves: ['tailwind'],
      moves: [TAILWIND_MOVE],
    });
    const powerResult = resolveTurn(
      power.state,
      { player: move('tailwind'), opponent: pass },
      power.content,
      constantRng(1),
    );
    expect(
      active(powerResult.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'charge',
      ),
    ).toBe(true);

    const rider = createTestBattle({
      playerAbility: 'wind-rider',
      playerMoves: ['tailwind'],
      moves: [TAILWIND_MOVE],
    });
    const riderResult = resolveTurn(
      rider.state,
      { player: move('tailwind'), opponent: pass },
      rider.content,
      constantRng(1),
    );
    expect(active(riderResult.state, 'player').statStages.atk).toBe(1);
    expect(abilityActivated(riderResult.events, 'wind-rider')).toBe(true);
  });

  it('Wind Rider is immune to wind moves and raises Attack', () => {
    const battle = createTestBattle({
      playerAbility: 'wind-rider',
      opponentMoves: ['test-wind-gust'],
      moves: [WIND_MOVE],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-wind-gust') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').hp).toBe(
      active(result.state, 'player').maxHp,
    );
    expect(active(result.state, 'player').statStages.atk).toBe(1);
    expect(abilityActivated(result.events, 'wind-rider')).toBe(true);
  });

  it('Wind Rider raises Attack when switching in under an active Tailwind', () => {
    const battle = startPartyBattle({
      player: [
        {
          speciesId: 'test-tw-setter',
          types: ['normal'],
          abilityId: 'battery',
          moves: ['tailwind'],
        },
        {
          speciesId: 'test-tw-rider',
          types: ['normal'],
          abilityId: 'wind-rider',
        },
      ],
      opponent: [
        {
          speciesId: 'test-tw-opponent',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
      moves: [TAILWIND_MOVE],
    });
    const setTurn = resolveTurn(
      battle.state,
      { player: move('tailwind'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    const switchTurn = resolveTurn(
      setTurn.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(switchTurn.state, 'player').speciesId).toBe('test-tw-rider');
    expect(active(switchTurn.state, 'player').statStages.atk).toBe(1);
  });

  it('Truant alternates between moving and loafing around', () => {
    const battle = createTestBattle({
      playerAbility: 'truant',
      playerMoves: ['test-tackle'],
    });
    const first = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(damageTo(first.events, 'opponent')).toBeGreaterThan(0);

    const second = resolveTurn(
      first.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(damageTo(second.events, 'opponent')).toBeUndefined();
    expect(
      eventsOf(second.events, 'move-blocked').some(
        (event) => event.reason === 'truant',
      ),
    ).toBe(true);

    const third = resolveTurn(
      second.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(damageTo(third.events, 'opponent')).toBeGreaterThan(0);
  });

  it('Unseen Fist bypasses Protect with contact moves', () => {
    const blocked = createTestBattle({
      playerAbility: 'battery',
      opponentMoves: ['test-protect'],
      playerMoves: ['test-contact'],
      moves: [CONTACT_MOVE, PROTECT_MOVE],
    });
    const blockedResult = resolveTurn(
      blocked.state,
      { player: move('test-contact'), opponent: move('test-protect') },
      blocked.content,
      constantRng(1),
    );
    expect(damageTo(blockedResult.events, 'opponent')).toBeUndefined();

    const bypass = createTestBattle({
      playerAbility: 'unseen-fist',
      opponentMoves: ['test-protect'],
      playerMoves: ['test-contact'],
      moves: [CONTACT_MOVE, PROTECT_MOVE],
    });
    const bypassResult = resolveTurn(
      bypass.state,
      { player: move('test-contact'), opponent: move('test-protect') },
      bypass.content,
      constantRng(1),
    );
    expect(damageTo(bypassResult.events, 'opponent')).toBeGreaterThan(0);
  });
});

describe('absorption and status abilities', () => {
  it('Water Absorb and Volt Absorb absorb matching moves and heal a quarter HP', () => {
    for (const [abilityId, moveId, moveRecord] of [
      ['water-absorb', 'test-water-gun', undefined],
      ['volt-absorb', 'test-electric-blast', undefined],
    ] as const) {
      const battle = createTestBattle({
        playerAbility: abilityId,
        playerHp: 50,
        opponentMoves: [moveId],
        ...(moveRecord === undefined ? {} : { moves: [moveRecord] }),
      });
      const maxHp = active(battle.state, 'player').maxHp;
      const result = resolveTurn(
        battle.state,
        { player: pass, opponent: move(moveId) },
        battle.content,
        constantRng(1),
      );
      expect(damageTo(result.events, 'player')).toBeUndefined();
      expect(active(result.state, 'player').hp).toBe(
        50 + Math.floor(maxHp / 4),
      );
      expect(abilityActivated(result.events, abilityId)).toBe(true);
    }
  });

  it('Water Bubble halves Fire damage, doubles Water damage, and blocks burns', () => {
    const fireBase = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'battery',
        playerMoves: ['test-fire-blast'],
      },
      'test-fire-blast',
    ).damage!;
    const fireHalved = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'water-bubble',
        playerMoves: ['test-fire-blast'],
      },
      'test-fire-blast',
    ).damage!;
    expect(fireHalved).toBeLessThan(fireBase);

    const waterBase = attackOnce(
      {
        playerAbility: 'battery',
        playerMoves: ['test-water-jab'],
        moves: [WATER_PHYSICAL],
      },
      'test-water-jab',
    ).damage!;
    const waterBoosted = attackOnce(
      {
        playerAbility: 'water-bubble',
        playerMoves: ['test-water-jab'],
        moves: [WATER_PHYSICAL],
      },
      'test-water-jab',
    ).damage!;
    expect(waterBoosted).toBeGreaterThan(waterBase);

    const burned = createTestBattle({
      playerAbility: 'water-bubble',
      playerHp: 50,
      playerExtra: { status: 'brn' },
    });
    expect(active(burned.state, 'player').status).toBeNull();
  });

  it('Water Veil cures and blocks burns', () => {
    const burned = createTestBattle({
      playerAbility: 'water-veil',
      playerHp: 50,
      playerExtra: { status: 'brn' },
    });
    expect(active(burned.state, 'player').status).toBeNull();

    const burnMove = createTestBattle({
      playerAbility: 'water-veil',
      opponentMoves: ['test-will-o-wisp'],
    });
    const burnResult = resolveTurn(
      burnMove.state,
      { player: pass, opponent: move('test-will-o-wisp') },
      burnMove.content,
      constantRng(1),
    );
    expect(active(burnResult.state, 'player').status).toBeNull();
  });

  it('Wonder Guard blocks non-super-effective damaging moves but not status moves', () => {
    const neutral = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'wonder-guard',
    });
    const neutralResult = resolveTurn(
      neutral.state,
      { player: move('test-tackle'), opponent: pass },
      neutral.content,
      constantRng(1),
    );
    expect(damageTo(neutralResult.events, 'opponent')).toBeUndefined();

    const superEffective = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'wonder-guard',
      opponentTypes: ['grass'],
      playerMoves: ['test-fire-blast'],
    });
    const superResult = resolveTurn(
      superEffective.state,
      { player: move('test-fire-blast'), opponent: pass },
      superEffective.content,
      constantRng(1),
    );
    expect(damageTo(superResult.events, 'opponent')).toBeGreaterThan(0);

    const status = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'wonder-guard',
      opponentMoves: ['test-growl'],
    });
    const statusResult = resolveTurn(
      status.state,
      { player: pass, opponent: move('test-growl') },
      status.content,
      constantRng(1),
    );
    expect(active(statusResult.state, 'player').statStages.atk).toBe(-1);
  });
});
