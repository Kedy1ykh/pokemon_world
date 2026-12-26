import { describe, expect, it } from 'vitest';
import {
  ABILITY_HANDLER_IMPLEMENTATIONS,
  BATTLE_HANDLER_REGISTRY,
  createBattle,
  resolveTurn,
  transcriptMessages,
  type BattleChoice,
  type BattleCombatantInit,
  type BattleContent,
  type BattleEvent,
  type BattleHandlerImplementation,
  type BattleInit,
  type BattleRng,
  type BattleSideId,
  type BattleState,
  type BattleStatusId,
  type FormBaseStats,
  type ItemRecord,
  type MoveRecord,
  type TypeId,
  type VolatileCondition,
} from '@pokeworld/core';
import {
  REAL_BALLS,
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
  'sand-veil',
  'screen-cleaner',
  'shadow-shield',
  'shadow-tag',
  'sharpness',
  'shell-armor',
  'shield-dust',
  'slow-start',
  'slush-rush',
  'sniper',
  'snow-cloak',
  'snow-warning',
  'solar-power',
  'solid-rock',
  'soul-heart',
  'soundproof',
  'speed-boost',
  'stakeout',
  'stall',
  'stalwart',
  'stamina',
  'steam-engine',
  'steelworker',
  'steely-spirit',
  'stench',
  'sticky-hold',
  'storm-drain',
  'strong-jaw',
  'sturdy',
  'suction-cups',
  'super-luck',
  'supersweet-syrup',
  'supreme-overlord',
  'surge-surfer',
] as const;

const SLICING_MOVE = makeMove({
  id: 'test-slicing',
  basePower: 40,
  flags: ['slicing'],
});
const BITE_MOVE = makeMove({
  id: 'test-bite',
  basePower: 40,
  flags: ['bite'],
});
const SOUND_MOVE = makeMove({
  id: 'test-sound',
  basePower: 40,
  flags: ['sound'],
});
const STEEL_MOVE = makeMove({
  id: 'test-steel',
  type: 'steel',
  basePower: 40,
});
const STRONG_MOVE = makeMove({ id: 'test-strong', basePower: 200 });
const HIGH_CRIT_MOVE = makeMove({
  id: 'test-high-crit',
  basePower: 40,
  critStage: 2,
});
const SELF_BOOST_MOVE = makeMove({
  id: 'test-self-boost',
  basePower: 40,
  effect: {
    kind: 'secondary',
    secondary: { chance: 100, selfBoosts: { atk: 1 } },
  },
});
const ROAR_MOVE = makeMove({
  id: 'test-roar',
  category: 'status',
  basePower: null,
  effect: { kind: 'forced-switch', direction: 'target' },
});
const KNOCK_OFF_MOVE = makeMove({
  id: 'knock-off',
  basePower: 65,
  effect: { kind: 'bespoke', handlerId: 'knock-off' },
});
const COVET_MOVE = makeMove({
  id: 'covet',
  basePower: 60,
  effect: { kind: 'bespoke', handlerId: 'covet' },
});
const FISSURE_MOVE = makeMove({
  id: 'fissure',
  category: 'physical',
  basePower: null,
  accuracy: 30,
  effect: { kind: 'bespoke', handlerId: 'fissure' },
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
  moves?: readonly MoveRecord[];
  items?: readonly ItemRecord[];
  handlers?: readonly BattleHandlerImplementation[];
}

function abilityRecord(id: string): ReturnType<typeof makeAbility> {
  return id === 'battery' ? makeAbility(id) : makeAbility(id, undefined, id);
}

function setup(args: SetupArgs): { content: BattleContent; init: BattleInit } {
  const playerAbilityId = args.playerAbility;
  const opponentAbilityId = args.opponentAbility ?? 'battery';
  const player = makeMon({
    id: 'test-player',
    types: args.playerTypes ?? ['normal'],
    abilityId: playerAbilityId,
    ...(args.playerBaseStats === undefined
      ? {}
      : { baseStats: args.playerBaseStats }),
  });
  const opponent = makeMon({
    id: 'test-opponent',
    types: args.opponentTypes ?? ['normal'],
    abilityId: opponentAbilityId,
    ...(args.opponentBaseStats === undefined
      ? {}
      : { baseStats: args.opponentBaseStats }),
  });
  const abilityIds = new Set<string>([playerAbilityId, opponentAbilityId]);
  const content = buildBattleContent({
    moves: [...STANDARD_MOVES, ...(args.moves ?? [])],
    abilities: [
      ...STANDARD_ABILITIES,
      ...[...abilityIds].map((id) => abilityRecord(id)),
    ],
    items: [...REAL_BALLS, ...(args.items ?? [])],
    species: [...STANDARD_SPECIES, player.species, opponent.species],
    forms: [...STANDARD_FORMS, ...player.forms, ...opponent.forms],
    ...(args.handlers === undefined ? {} : { handlers: args.handlers }),
  });
  const init = singleBattle({
    playerSpecies: player.species.id,
    opponentSpecies: opponent.species.id,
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
): {
  content: BattleContent;
  state: BattleState;
  events: readonly BattleEvent[];
} {
  const { content, init } = setup(args);
  const created = createBattle(init, content, rng);
  return { content, state: created.state, events: created.events };
}

interface PartyMonSpec {
  speciesId: string;
  types: readonly TypeId[];
  abilityId: string;
  baseStats?: Partial<FormBaseStats>;
  moves?: readonly string[];
  currentHp?: number;
  status?: BattleStatusId | null;
  volatiles?: readonly VolatileCondition[];
  heldItemId?: string;
}

function startPartyBattle(args: {
  player: readonly PartyMonSpec[];
  playerActiveIndex?: number;
  opponent: readonly PartyMonSpec[];
  opponentActiveIndex?: number;
  moves?: readonly MoveRecord[];
  items?: readonly ItemRecord[];
}): {
  content: BattleContent;
  state: BattleState;
  events: readonly BattleEvent[];
} {
  const abilityIds = new Set<string>();
  const species = [];
  const forms = [];
  for (const spec of [...args.player, ...args.opponent]) {
    abilityIds.add(spec.abilityId);
    const mon = makeMon({
      id: spec.speciesId,
      types: spec.types,
      abilityId: spec.abilityId,
      ...(spec.baseStats === undefined ? {} : { baseStats: spec.baseStats }),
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
      ...(spec.currentHp === undefined ? {} : { currentHp: spec.currentHp }),
      ...(spec.status === undefined ? {} : { status: spec.status }),
      ...(spec.volatiles === undefined ? {} : { volatiles: spec.volatiles }),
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
  rng: BattleRng = sequenceRng([1, 15]),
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

function opponentAttack(
  args: SetupArgs,
  moveId: string,
  rng: BattleRng = sequenceRng([1, 15]),
): { result: ReturnType<typeof resolveTurn>; damage: number | undefined } {
  const opponentMoves = args.opponentMoves ?? ['test-tackle'];
  const battle = createTestBattle(
    {
      ...args,
      opponentMoves: opponentMoves.includes(moveId)
        ? opponentMoves
        : [...opponentMoves, moveId],
    },
    constantRng(1),
  );
  const result = resolveTurn(
    battle.state,
    { player: pass, opponent: move(moveId) },
    battle.content,
    rng,
  );
  return { result, damage: damageTo(result.events, 'player') };
}

function firstMoveSide(events: readonly BattleEvent[]): BattleSideId {
  const used = eventsOf(events, 'move-used');
  if (used.length === 0) throw new Error('No move was used.');
  return used[0]!.side;
}

describe('ability-c1 handler registration', () => {
  it('registers every assigned handler id with a runtime hook', () => {
    const unique = new Set(ASSIGNED_ABILITY_IDS);
    expect(unique.size).toBe(34);
    for (const handlerId of unique) {
      expect(
        BATTLE_HANDLER_REGISTRY.has('ability', handlerId),
        handlerId,
      ).toBe(true);
      expect(ABILITY_HANDLER_IMPLEMENTATIONS, handlerId).toContain(handlerId);
      const implementation = BATTLE_HANDLER_REGISTRY.get('ability', handlerId);
      expect(implementation?.kind, handlerId).toBe('ability');
      expect(
        Object.keys(implementation?.hooks ?? {}).length,
        handlerId,
      ).toBeGreaterThan(0);
    }
  });
});

describe('accuracy and weather abilities', () => {
  it('Sand Veil blocks sandstorm damage and lowers incoming accuracy', () => {
    const veil = createTestBattle({
      playerAbility: 'sand-veil',
      playerMoves: ['test-sandstorm'],
    });
    const before = active(veil.state, 'player').hp;
    const sandTurn = resolveTurn(
      veil.state,
      { player: move('test-sandstorm'), opponent: pass },
      veil.content,
      constantRng(1),
    );
    expect(active(sandTurn.state, 'player').hp).toBe(before);
    expect(active(sandTurn.state, 'opponent').hp).toBeLessThan(
      active(veil.state, 'opponent').hp,
    );

    const miss = resolveTurn(
      sandTurn.state,
      { player: pass, opponent: move('test-tackle') },
      veil.content,
      constantRng(85),
    );
    expect(eventOf(miss.events, 'move-missed')).toBeDefined();

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-sandstorm'],
    });
    const baselineSand = resolveTurn(
      baseline.state,
      { player: move('test-sandstorm'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    expect(active(baselineSand.state, 'player').hp).toBeLessThan(
      active(baseline.state, 'player').hp,
    );
    const hit = resolveTurn(
      baselineSand.state,
      { player: pass, opponent: move('test-tackle') },
      baseline.content,
      constantRng(85),
    );
    expect(eventOf(hit.events, 'move-missed')).toBeUndefined();
  });

  it('Snow Cloak lowers incoming accuracy in snow', () => {
    const cloak = createTestBattle({
      playerAbility: 'snow-cloak',
      playerMoves: ['test-snowscape'],
    });
    const snowTurn = resolveTurn(
      cloak.state,
      { player: move('test-snowscape'), opponent: pass },
      cloak.content,
      constantRng(1),
    );
    expect(snowTurn.state.field.weather?.kind).toBe('snow');
    const miss = resolveTurn(
      snowTurn.state,
      { player: pass, opponent: move('test-tackle') },
      cloak.content,
      constantRng(85),
    );
    expect(eventOf(miss.events, 'move-missed')).toBeDefined();

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-snowscape'],
    });
    const baselineSnow = resolveTurn(
      baseline.state,
      { player: move('test-snowscape'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    const hit = resolveTurn(
      baselineSnow.state,
      { player: pass, opponent: move('test-tackle') },
      baseline.content,
      constantRng(85),
    );
    expect(eventOf(hit.events, 'move-missed')).toBeUndefined();
  });

  it('Snow Warning sets snow on entry and announces', () => {
    const battle = createTestBattle({ playerAbility: 'snow-warning' });
    expect(battle.state.field.weather?.kind).toBe('snow');
    expect(abilityActivated(battle.events, 'snow-warning')).toBe(true);
  });

  it('Slush Rush doubles Speed only in snow', () => {
    const snowBattle = createTestBattle({
      playerAbility: 'slush-rush',
      playerBaseStats: { spe: 100 },
      opponentBaseStats: { spe: 150 },
      playerMoves: ['test-snowscape', 'test-tackle'],
      opponentMoves: ['test-tackle'],
    });
    const snowSet = resolveTurn(
      snowBattle.state,
      { player: move('test-snowscape'), opponent: pass },
      snowBattle.content,
      constantRng(1),
    );
    const snowAttack = resolveTurn(
      snowSet.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      snowBattle.content,
      constantRng(1),
    );
    expect(firstMoveSide(snowAttack.events)).toBe('player');

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerBaseStats: { spe: 100 },
      opponentBaseStats: { spe: 150 },
      playerMoves: ['test-snowscape', 'test-tackle'],
      opponentMoves: ['test-tackle'],
    });
    const baselineSet = resolveTurn(
      baseline.state,
      { player: move('test-snowscape'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    const baselineAttack = resolveTurn(
      baselineSet.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      baseline.content,
      constantRng(1),
    );
    expect(firstMoveSide(baselineAttack.events)).toBe('opponent');

    const dry = createTestBattle({
      playerAbility: 'slush-rush',
      playerBaseStats: { spe: 100 },
      opponentBaseStats: { spe: 150 },
    });
    const dryAttack = resolveTurn(
      dry.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      dry.content,
      constantRng(1),
    );
    expect(firstMoveSide(dryAttack.events)).toBe('opponent');
  });

  it('Surge Surfer doubles Speed in Electric Terrain', () => {
    const terrainBattle = createTestBattle({
      playerAbility: 'surge-surfer',
      playerBaseStats: { spe: 100 },
      opponentBaseStats: { spe: 150 },
      playerMoves: ['test-electric-terrain', 'test-tackle'],
      opponentMoves: ['test-tackle'],
    });
    const terrainSet = resolveTurn(
      terrainBattle.state,
      { player: move('test-electric-terrain'), opponent: pass },
      terrainBattle.content,
      constantRng(1),
    );
    const attack = resolveTurn(
      terrainSet.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      terrainBattle.content,
      constantRng(1),
    );
    expect(firstMoveSide(attack.events)).toBe('player');

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerBaseStats: { spe: 100 },
      opponentBaseStats: { spe: 150 },
      playerMoves: ['test-electric-terrain', 'test-tackle'],
      opponentMoves: ['test-tackle'],
    });
    const baselineSet = resolveTurn(
      baseline.state,
      { player: move('test-electric-terrain'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    const baselineAttack = resolveTurn(
      baselineSet.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      baseline.content,
      constantRng(1),
    );
    expect(firstMoveSide(baselineAttack.events)).toBe('opponent');
  });
});

describe('switch-in and residual abilities', () => {
  it('Screen Cleaner removes every screen on both sides once', () => {
    const battle = startPartyBattle({
      player: [
        { speciesId: 'test-cleaner-a', types: ['normal'], abilityId: 'battery' },
        {
          speciesId: 'test-cleaner-b',
          types: ['normal'],
          abilityId: 'screen-cleaner',
        },
      ],
      opponent: [
        { speciesId: 'test-cleaner-c', types: ['normal'], abilityId: 'battery' },
      ],
    });
    battle.state.player.screens.reflect = 4;
    battle.state.player.screens['light-screen'] = 3;
    battle.state.player.screens['aurora-veil'] = 2;
    battle.state.opponent.screens.reflect = 4;
    battle.state.opponent.screens['light-screen'] = 3;
    battle.state.opponent.screens['aurora-veil'] = 2;
    const result = resolveTurn(
      battle.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      battle.content,
      constantRng(1),
    );
    for (const side of ['player', 'opponent'] as const) {
      expect(result.state[side].screens).toEqual({
        reflect: 0,
        'light-screen': 0,
        'aurora-veil': 0,
      });
    }
    expect(abilityActivated(result.events, 'screen-cleaner')).toBe(true);

    const empty = startPartyBattle({
      player: [
        {
          speciesId: 'test-cleaner-d',
          types: ['normal'],
          abilityId: 'screen-cleaner',
        },
      ],
      opponent: [
        { speciesId: 'test-cleaner-e', types: ['normal'], abilityId: 'battery' },
      ],
    });
    expect(abilityActivated(empty.events, 'screen-cleaner')).toBe(false);
  });

  it('Supersweet Syrup lowers evasion once per battle and respects Substitute', () => {
    const battle = startPartyBattle({
      player: [
        {
          speciesId: 'test-syrup-a',
          types: ['normal'],
          abilityId: 'supersweet-syrup',
        },
        { speciesId: 'test-syrup-b', types: ['normal'], abilityId: 'battery' },
      ],
      opponent: [
        { speciesId: 'test-syrup-c', types: ['normal'], abilityId: 'battery' },
      ],
    });
    expect(active(battle.state, 'opponent').statStages.evasion).toBe(-1);
    expect(abilityActivated(battle.events, 'supersweet-syrup')).toBe(true);
    const away = resolveTurn(
      battle.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      battle.content,
      constantRng(1),
    );
    const back = resolveTurn(
      away.state,
      { player: { type: 'switch', partyIndex: 0 }, opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(back.state, 'opponent').statStages.evasion).toBe(-1);
    expect(abilityActivated(back.events, 'supersweet-syrup')).toBe(false);

    const shielded = startPartyBattle({
      player: [
        {
          speciesId: 'test-syrup-d',
          types: ['normal'],
          abilityId: 'supersweet-syrup',
        },
      ],
      opponent: [
        {
          speciesId: 'test-syrup-e',
          types: ['normal'],
          abilityId: 'battery',
          volatiles: [{ id: 'substitute', data: 10 }],
        },
      ],
    });
    expect(active(shielded.state, 'opponent').statStages.evasion).toBe(0);
  });

  it('Supreme Overlord boosts by the fainted party count at entry', () => {
    const fallen = startPartyBattle({
      player: [
        {
          speciesId: 'test-overlord-a',
          types: ['normal'],
          abilityId: 'supreme-overlord',
        },
        {
          speciesId: 'test-overlord-b',
          types: ['normal'],
          abilityId: 'battery',
          currentHp: 0,
        },
        {
          speciesId: 'test-overlord-c',
          types: ['normal'],
          abilityId: 'battery',
          currentHp: 0,
        },
      ],
      opponent: [
        {
          speciesId: 'test-overlord-d',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
    });
    const boostedHit = resolveTurn(
      fallen.state,
      { player: move('test-tackle'), opponent: pass },
      fallen.content,
      sequenceRng([1, 15]),
    );
    expect(abilityActivated(fallen.events, 'supreme-overlord')).toBe(true);

    const baseline = startPartyBattle({
      player: [
        {
          speciesId: 'test-overlord-e',
          types: ['normal'],
          abilityId: 'battery',
        },
        {
          speciesId: 'test-overlord-f',
          types: ['normal'],
          abilityId: 'battery',
          currentHp: 0,
        },
        {
          speciesId: 'test-overlord-g',
          types: ['normal'],
          abilityId: 'battery',
          currentHp: 0,
        },
      ],
      opponent: [
        {
          speciesId: 'test-overlord-h',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
    });
    const baselineHit = resolveTurn(
      baseline.state,
      { player: move('test-tackle'), opponent: pass },
      baseline.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(boostedHit.events, 'opponent')).toBeGreaterThan(
      damageTo(baselineHit.events, 'opponent')!,
    );

    const fresh = startPartyBattle({
      player: [
        {
          speciesId: 'test-overlord-i',
          types: ['normal'],
          abilityId: 'supreme-overlord',
        },
      ],
      opponent: [
        {
          speciesId: 'test-overlord-j',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
    });
    expect(abilityActivated(fresh.events, 'supreme-overlord')).toBe(false);
  });

  it('Speed Boost and Slow Start respect the switch-in turn', () => {
    const boost = createTestBattle({ playerAbility: 'speed-boost' });
    const first = resolveTurn(
      boost.state,
      { player: pass, opponent: pass },
      boost.content,
      constantRng(1),
    );
    expect(active(first.state, 'player').statStages.spe).toBe(0);
    const second = resolveTurn(
      first.state,
      { player: pass, opponent: pass },
      boost.content,
      constantRng(1),
    );
    expect(active(second.state, 'player').statStages.spe).toBe(1);
    expect(abilityActivated(second.events, 'speed-boost')).toBe(true);

    const switched = startPartyBattle({
      player: [
        {
          speciesId: 'test-boost-a',
          types: ['normal'],
          abilityId: 'battery',
        },
        {
          speciesId: 'test-boost-b',
          types: ['normal'],
          abilityId: 'speed-boost',
        },
      ],
      opponent: [
        {
          speciesId: 'test-boost-c',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
    });
    const swapTurn = resolveTurn(
      switched.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      switched.content,
      constantRng(1),
    );
    expect(active(swapTurn.state, 'player').statStages.spe).toBe(0);
    const afterSwitch = resolveTurn(
      swapTurn.state,
      { player: pass, opponent: pass },
      switched.content,
      constantRng(1),
    );
    expect(active(afterSwitch.state, 'player').statStages.spe).toBe(1);

    const slow = createTestBattle({
      playerAbility: 'slow-start',
      playerBaseStats: { spe: 200 },
      opponentBaseStats: { spe: 150 },
    });
    expect(abilityActivated(slow.events, 'slow-start')).toBe(true);
    const slowAttack = resolveTurn(
      slow.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      slow.content,
      constantRng(1),
    );
    expect(firstMoveSide(slowAttack.events)).toBe('opponent');
  });

  it('Slow Start halves physical attack for five turns, then wears off', () => {
    const baseline = attackOnce({ playerAbility: 'battery' }, 'test-tackle')
      .damage!;
    const halved = attackOnce({ playerAbility: 'slow-start' }, 'test-tackle')
      .damage!;
    expect(halved).toBeLessThan(baseline);
    expect(
      attackOnce(
        {
          playerAbility: 'slow-start',
          playerMoves: ['test-water-gun'],
        },
        'test-water-gun',
      ).damage,
    ).toBe(
      attackOnce(
        { playerAbility: 'battery', playerMoves: ['test-water-gun'] },
        'test-water-gun',
      ).damage,
    );

    const battle = createTestBattle({
      playerAbility: 'slow-start',
      playerMoves: ['test-tackle'],
    });
    let state = battle.state;
    for (let turn = 1; turn <= 6; turn += 1) {
      state = resolveTurn(
        state,
        { player: pass, opponent: pass },
        battle.content,
        constantRng(1),
      ).state;
    }
    const recovered = resolveTurn(
      state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(recovered.events, 'opponent')).toBe(baseline);
  });

  it('Solar Power boosts special moves in sun and costs 1/8 HP per turn', () => {
    function solarDamage(abilityId: string): number | undefined {
      const battle = createTestBattle({
        playerAbility: abilityId,
        playerMoves: ['test-sunny-day', 'test-fire-blast'],
      });
      const sunny = resolveTurn(
        battle.state,
        { player: move('test-sunny-day'), opponent: pass },
        battle.content,
        constantRng(1),
      );
      const hit = resolveTurn(
        sunny.state,
        { player: move('test-fire-blast'), opponent: pass },
        battle.content,
        sequenceRng([1, 15]),
      );
      return damageTo(hit.events, 'opponent');
    }
    expect(solarDamage('solar-power')).toBeGreaterThan(solarDamage('battery')!);

    const battle = createTestBattle({
      playerAbility: 'solar-power',
      playerMoves: ['test-sunny-day'],
    });
    const maxHp = active(battle.state, 'player').maxHp;
    const sunny = resolveTurn(
      battle.state,
      { player: move('test-sunny-day'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(sunny.state, 'player').hp).toBe(
      maxHp - Math.max(1, Math.floor(maxHp / 8)),
    );

    function solarPhysicalDamage(abilityId: string): number | undefined {
      const physical = createTestBattle({
        playerAbility: abilityId,
        playerMoves: ['test-sunny-day', 'test-tackle'],
      });
      const sun = resolveTurn(
        physical.state,
        { player: move('test-sunny-day'), opponent: pass },
        physical.content,
        constantRng(1),
      );
      const hit = resolveTurn(
        sun.state,
        { player: move('test-tackle'), opponent: pass },
        physical.content,
        sequenceRng([1, 15]),
      );
      return damageTo(hit.events, 'opponent');
    }
    expect(solarPhysicalDamage('solar-power')).toBe(
      solarPhysicalDamage('battery'),
    );
  });
});

describe('damage-modifying abilities', () => {
  it('Sharpness boosts slicing moves only', () => {
    const baseline = attackOnce(
      { playerAbility: 'battery', moves: [SLICING_MOVE] },
      'test-slicing',
    ).damage;
    const boosted = attackOnce(
      { playerAbility: 'sharpness', moves: [SLICING_MOVE] },
      'test-slicing',
    ).damage;
    expect(boosted).toBeGreaterThan(baseline!);
    const plain = attackOnce(
      { playerAbility: 'sharpness', moves: [SLICING_MOVE] },
      'test-tackle',
    ).damage;
    expect(plain).toBe(
      attackOnce(
        { playerAbility: 'battery', moves: [SLICING_MOVE] },
        'test-tackle',
      ).damage,
    );
  });

  it('Strong Jaw boosts bite moves only', () => {
    const baseline = attackOnce(
      { playerAbility: 'battery', moves: [BITE_MOVE] },
      'test-bite',
    ).damage;
    const boosted = attackOnce(
      { playerAbility: 'strong-jaw', moves: [BITE_MOVE] },
      'test-bite',
    ).damage;
    expect(boosted).toBeGreaterThan(baseline!);
  });

  it('Steelworker and Steely Spirit boost Steel moves from the correct side', () => {
    const baseline = attackOnce(
      { playerAbility: 'battery', moves: [STEEL_MOVE] },
      'test-steel',
    ).damage;
    const worker = attackOnce(
      { playerAbility: 'steelworker', moves: [STEEL_MOVE] },
      'test-steel',
    ).damage;
    const spirit = attackOnce(
      { playerAbility: 'steely-spirit', moves: [STEEL_MOVE] },
      'test-steel',
    ).damage;
    expect(worker).toBeGreaterThan(baseline!);
    expect(spirit).toBeGreaterThan(baseline!);

    const foeSpirit = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'steely-spirit',
        moves: [STEEL_MOVE],
      },
      'test-steel',
    ).damage;
    expect(foeSpirit).toBe(baseline);
  });

  it('Sniper boosts critical-hit damage only', () => {
    const critBaseline = attackOnce(
      { playerAbility: 'battery' },
      'test-tackle',
      constantRng(0),
    ).damage;
    const critSniper = attackOnce(
      { playerAbility: 'sniper' },
      'test-tackle',
      constantRng(0),
    ).damage;
    expect(critSniper).toBeGreaterThan(critBaseline!);
    expect(
      attackOnce({ playerAbility: 'sniper' }, 'test-tackle', constantRng(1))
        .damage,
    ).toBe(
      attackOnce({ playerAbility: 'battery' }, 'test-tackle', constantRng(1))
        .damage,
    );
  });

  it('Sniper and Shell Armor interact with critical hits', () => {
    const crit = opponentAttack(
      { playerAbility: 'battery' },
      'test-tackle',
      constantRng(0),
    );
    expect(eventOf(crit.result.events, 'critical-hit')).toBeDefined();
    const armored = opponentAttack(
      { playerAbility: 'shell-armor' },
      'test-tackle',
      constantRng(0),
    );
    expect(eventOf(armored.result.events, 'critical-hit')).toBeUndefined();
    expect(armored.damage).toBeLessThan(crit.damage!);
  });

  it('Super Luck adds a critical-hit stage', () => {
    const without = attackOnce(
      { playerAbility: 'battery', moves: [HIGH_CRIT_MOVE] },
      'test-high-crit',
      constantRng(1),
    );
    expect(eventOf(without.result.events, 'critical-hit')).toBeUndefined();
    const withLuck = attackOnce(
      { playerAbility: 'super-luck', moves: [HIGH_CRIT_MOVE] },
      'test-high-crit',
      constantRng(1),
    );
    expect(eventOf(withLuck.result.events, 'critical-hit')).toBeDefined();
  });

  it('Shadow Shield halves damage at full HP only', () => {
    const fullBaseline = opponentAttack(
      { playerAbility: 'battery' },
      'test-tackle',
    );
    const fullShield = opponentAttack(
      { playerAbility: 'shadow-shield' },
      'test-tackle',
    );
    expect(fullShield.damage).toBeLessThan(fullBaseline.damage!);

    const hurtBaseline = opponentAttack(
      { playerAbility: 'battery', playerHp: 40 },
      'test-tackle',
    );
    const hurtShield = opponentAttack(
      { playerAbility: 'shadow-shield', playerHp: 40 },
      'test-tackle',
    );
    expect(hurtShield.damage).toBe(hurtBaseline.damage);
  });

  it('Solid Rock reduces super-effective damage but not neutral damage', () => {
    const superBaseline = attackOnce(
      {
        playerAbility: 'battery',
        opponentTypes: ['fire'],
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage;
    const superReduced = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'solid-rock',
        opponentTypes: ['fire'],
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage;
    expect(superReduced).toBeLessThan(superBaseline!);

    const neutralBaseline = attackOnce(
      {
        playerAbility: 'battery',
        opponentTypes: ['fire'],
      },
      'test-tackle',
    ).damage;
    const neutralReduced = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'solid-rock',
        opponentTypes: ['fire'],
      },
      'test-tackle',
    ).damage;
    expect(neutralReduced).toBe(neutralBaseline);
  });

  it('Soundproof blocks sound moves only', () => {
    const blocked = opponentAttack(
      {
        playerAbility: 'soundproof',
        opponentMoves: ['test-sound'],
        moves: [SOUND_MOVE],
      },
      'test-sound',
    );
    expect(blocked.damage).toBeUndefined();
    expect(eventOf(blocked.result.events, 'move-immune')).toBeDefined();

    const baseline = opponentAttack(
      {
        playerAbility: 'battery',
        opponentMoves: ['test-sound'],
        moves: [SOUND_MOVE],
      },
      'test-sound',
    );
    expect(baseline.damage).toBeGreaterThan(0);
  });
});

describe('entry, trap, and forced-switch abilities', () => {
  it('Shadow Tag traps the foe but not Ghosts or another Shadow Tag', () => {
    function shadowBattle(
      playerActive: { types: readonly TypeId[]; abilityId: string },
      opponentAbility: string,
    ) {
      return startPartyBattle({
        player: [
          {
            speciesId: 'test-stag-a',
            types: playerActive.types,
            abilityId: playerActive.abilityId,
          },
          {
            speciesId: 'test-stag-b',
            types: ['normal'],
            abilityId: 'battery',
          },
        ],
        opponent: [
          {
            speciesId: 'test-stag-c',
            types: ['normal'],
            abilityId: opponentAbility,
          },
        ],
      });
    }
    const trapped = shadowBattle(
      { types: ['normal'], abilityId: 'battery' },
      'shadow-tag',
    );
    const blocked = resolveTurn(
      trapped.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      trapped.content,
      constantRng(1),
    );
    expect(eventOf(blocked.events, 'action-rejected')?.reason).toBe('trapped');
    expect(blocked.state.player.activeIndex).toBe(0);

    const noTag = shadowBattle(
      { types: ['normal'], abilityId: 'battery' },
      'battery',
    );
    const allowed = resolveTurn(
      noTag.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      noTag.content,
      constantRng(1),
    );
    expect(eventOf(allowed.events, 'action-rejected')).toBeUndefined();
    expect(allowed.state.player.activeIndex).toBe(1);

    const ghost = shadowBattle(
      { types: ['ghost'], abilityId: 'battery' },
      'shadow-tag',
    );
    const ghostAllowed = resolveTurn(
      ghost.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      ghost.content,
      constantRng(1),
    );
    expect(eventOf(ghostAllowed.events, 'action-rejected')).toBeUndefined();

    const mirror = shadowBattle(
      { types: ['normal'], abilityId: 'shadow-tag' },
      'shadow-tag',
    );
    const mirrorAllowed = resolveTurn(
      mirror.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      mirror.content,
      constantRng(1),
    );
    expect(eventOf(mirrorAllowed.events, 'action-rejected')).toBeUndefined();
  });

  it('Suction Cups blocks forced switches', () => {
    const blocked = startPartyBattle({
      player: [
        {
          speciesId: 'test-cups-a',
          types: ['normal'],
          abilityId: 'battery',
          moves: ['test-roar'],
        },
      ],
      opponent: [
        {
          speciesId: 'test-cups-c',
          types: ['normal'],
          abilityId: 'suction-cups',
        },
        { speciesId: 'test-cups-b', types: ['normal'], abilityId: 'battery' },
      ],
      moves: [ROAR_MOVE],
    });
    const result = resolveTurn(
      blocked.state,
      { player: move('test-roar'), opponent: pass },
      blocked.content,
      constantRng(1),
    );
    expect(result.state.opponent.activeIndex).toBe(0);
    expect(abilityActivated(result.events, 'suction-cups')).toBe(true);

    const baseline = startPartyBattle({
      player: [
        {
          speciesId: 'test-cups-d',
          types: ['normal'],
          abilityId: 'battery',
          moves: ['test-roar'],
        },
      ],
      opponent: [
        { speciesId: 'test-cups-e', types: ['normal'], abilityId: 'battery' },
        { speciesId: 'test-cups-f', types: ['normal'], abilityId: 'battery' },
      ],
      moves: [ROAR_MOVE],
    });
    const switched = resolveTurn(
      baseline.state,
      { player: move('test-roar'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    expect(switched.state.opponent.activeIndex).toBe(1);
  });

  it('Sturdy survives a lethal hit at full HP and blocks OHKO moves', () => {
    const lethal = opponentAttack(
      {
        playerAbility: 'battery',
        playerBaseStats: { hp: 20 },
        opponentBaseStats: { atk: 200 },
        opponentMoves: ['test-strong'],
        moves: [STRONG_MOVE],
      },
      'test-strong',
    );
    expect(active(lethal.result.state, 'player').fainted).toBe(true);

    const sturdy = opponentAttack(
      {
        playerAbility: 'sturdy',
        playerBaseStats: { hp: 20 },
        opponentBaseStats: { atk: 200 },
        opponentMoves: ['test-strong'],
        moves: [STRONG_MOVE],
      },
      'test-strong',
    );
    expect(active(sturdy.result.state, 'player').hp).toBe(1);
    expect(abilityActivated(sturdy.result.events, 'sturdy')).toBe(true);

    const ohkoBaseline = opponentAttack(
      {
        playerAbility: 'battery',
        playerHp: 50,
        opponentMoves: ['fissure'],
        moves: [FISSURE_MOVE],
      },
      'fissure',
    );
    expect(active(ohkoBaseline.result.state, 'player').fainted).toBe(true);

    const ohkoSturdy = opponentAttack(
      {
        playerAbility: 'sturdy',
        playerHp: 50,
        opponentMoves: ['fissure'],
        moves: [FISSURE_MOVE],
      },
      'fissure',
    );
    expect(active(ohkoSturdy.result.state, 'player').fainted).toBe(false);
    expect(eventOf(ohkoSturdy.result.events, 'move-immune')).toBeDefined();
  });
});

describe('reaction and trigger abilities', () => {
  it('Stamina raises Defense after each damaging hit', () => {
    const hit = opponentAttack(
      { playerAbility: 'stamina' },
      'test-tackle',
    );
    expect(active(hit.result.state, 'player').statStages.def).toBe(1);
    expect(abilityActivated(hit.result.events, 'stamina')).toBe(true);

    const multi = opponentAttack(
      {
        playerAbility: 'stamina',
        opponentMoves: ['test-multi-2'],
      },
      'test-multi-2',
      constantRng(1),
    );
    expect(active(multi.result.state, 'player').statStages.def).toBe(2);

    const status = opponentAttack(
      {
        playerAbility: 'stamina',
        opponentMoves: ['test-growl'],
      },
      'test-growl',
    );
    expect(active(status.result.state, 'player').statStages.def).toBe(0);
  });

  it('Steam Engine raises Speed after a Water or Fire hit only', () => {
    for (const moveId of ['test-water-gun', 'test-fire-blast'] as const) {
      const hit = opponentAttack(
        {
          playerAbility: 'steam-engine',
          opponentMoves: [moveId],
        },
        moveId,
      );
      expect(
        active(hit.result.state, 'player').statStages.spe,
        moveId,
      ).toBe(6);
      expect(abilityActivated(hit.result.events, 'steam-engine')).toBe(true);
    }
    const other = opponentAttack(
      {
        playerAbility: 'steam-engine',
        opponentMoves: ['test-electric-blast'],
      },
      'test-electric-blast',
    );
    expect(active(other.result.state, 'player').statStages.spe).toBe(0);
  });

  it('Storm Drain absorbs Water moves and raises Sp. Atk', () => {
    const absorbed = opponentAttack(
      {
        playerAbility: 'storm-drain',
        opponentMoves: ['test-water-gun'],
      },
      'test-water-gun',
    );
    expect(absorbed.damage).toBeUndefined();
    expect(active(absorbed.result.state, 'player').statStages.spa).toBe(1);
    expect(abilityActivated(absorbed.result.events, 'storm-drain')).toBe(
      true,
    );

    const baseline = opponentAttack(
      {
        playerAbility: 'battery',
        opponentMoves: ['test-water-gun'],
      },
      'test-water-gun',
    );
    expect(baseline.damage).toBeGreaterThan(0);

    const other = opponentAttack(
      {
        playerAbility: 'storm-drain',
        opponentMoves: ['test-electric-blast'],
      },
      'test-electric-blast',
    );
    expect(other.damage).toBeGreaterThan(0);
    expect(active(other.result.state, 'player').statStages.spa).toBe(0);
  });

  it('Soul-Heart raises Sp. Atk when a foe faints from any cause', () => {
    const koBattle = createTestBattle({
      playerAbility: 'soul-heart',
      opponentHp: 1,
    });
    const moveKo = resolveTurn(
      koBattle.state,
      { player: move('test-tackle'), opponent: pass },
      koBattle.content,
      sequenceRng([1, 15]),
    );
    expect(active(moveKo.state, 'player').statStages.spa).toBe(1);

    const burnBattle = createTestBattle({
      playerAbility: 'soul-heart',
      opponentHp: 1,
      opponentExtra: { status: 'brn' },
    });
    const residual = resolveTurn(
      burnBattle.state,
      { player: pass, opponent: pass },
      burnBattle.content,
      constantRng(1),
    );
    expect(active(residual.state, 'player').statStages.spa).toBe(1);
  });

  it('Stench adds a 10% flinch roll that Shield Dust can block', () => {
    const stenchBattle = createTestBattle({
      playerAbility: 'stench',
      opponentAbility: 'battery',
      playerMoves: ['test-tackle'],
      opponentMoves: ['test-tackle'],
    });
    const stenchTurn = resolveTurn(
      stenchBattle.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      stenchBattle.content,
      constantRng(1),
    );
    expect(eventOf(stenchTurn.events, 'move-blocked')?.reason).toBe('flinch');
    const fullHp = active(stenchBattle.state, 'player').hp;
    expect(active(stenchTurn.state, 'player').hp).toBe(fullHp);

    const shielded = createTestBattle({
      playerAbility: 'stench',
      opponentAbility: 'shield-dust',
      playerMoves: ['test-tackle'],
      opponentMoves: ['test-tackle'],
    });
    const shieldedTurn = resolveTurn(
      shielded.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      shielded.content,
      constantRng(1),
    );
    expect(eventOf(shieldedTurn.events, 'move-blocked')?.reason).not.toBe(
      'flinch',
    );
    expect(active(shieldedTurn.state, 'player').hp).toBeLessThan(
      active(shielded.state, 'player').hp,
    );
  });

  it('Stench does not add flinch to status moves', () => {
    const battle = createTestBattle({
      playerAbility: 'stench',
      playerMoves: ['test-swords-dance'],
      opponentMoves: ['test-tackle'],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-swords-dance'), opponent: move('test-tackle') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').hp).toBeLessThan(
      active(battle.state, 'player').hp,
    );
  });
});

describe('item and secondary abilities', () => {
  it('Sticky Hold blocks Knock Off and Covet but allows Sticky Barb', () => {
    const trinket = makeItem({ id: 'test-trinket', holdable: true });
    const stickyBarb = makeItem({ id: 'sticky-barb', holdable: true });
    const knockOff = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'sticky-hold',
        opponentExtra: { heldItemId: 'test-trinket' },
        playerMoves: ['knock-off'],
        moves: [KNOCK_OFF_MOVE],
        items: [trinket],
      },
      'knock-off',
    );
    expect(active(knockOff.result.state, 'opponent').heldItemId).toBe(
      'test-trinket',
    );

    const knockOffBaseline = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'battery',
        opponentExtra: { heldItemId: 'test-trinket' },
        playerMoves: ['knock-off'],
        moves: [KNOCK_OFF_MOVE],
        items: [trinket],
      },
      'knock-off',
    );
    expect(active(knockOffBaseline.result.state, 'opponent').heldItemId).toBe(
      null,
    );

    const covet = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'sticky-hold',
        opponentExtra: { heldItemId: 'test-trinket' },
        playerMoves: ['covet'],
        moves: [COVET_MOVE],
        items: [trinket],
      },
      'covet',
    );
    expect(active(covet.result.state, 'opponent').heldItemId).toBe(
      'test-trinket',
    );
    expect(active(covet.result.state, 'player').heldItemId).toBeNull();

    const barb = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'sticky-hold',
        opponentExtra: { heldItemId: 'sticky-barb' },
        playerMoves: ['covet'],
        moves: [COVET_MOVE],
        items: [stickyBarb],
      },
      'covet',
    );
    expect(active(barb.result.state, 'player').heldItemId).toBe('sticky-barb');
  });

  it('Shield Dust blocks status and flinch secondaries but not self-boosts', () => {
    const burned = opponentAttack(
      {
        playerAbility: 'shield-dust',
        opponentMoves: ['test-burn-hit'],
      },
      'test-burn-hit',
    );
    expect(active(burned.result.state, 'player').status).toBeNull();

    const baseline = opponentAttack(
      {
        playerAbility: 'battery',
        opponentMoves: ['test-burn-hit'],
      },
      'test-burn-hit',
      constantRng(1),
    );
    expect(active(baseline.result.state, 'player').status).toBe('brn');

    const selfBoost = opponentAttack(
      {
        playerAbility: 'shield-dust',
        opponentMoves: ['test-self-boost'],
        moves: [SELF_BOOST_MOVE],
      },
      'test-self-boost',
      constantRng(1),
    );
    expect(active(selfBoost.result.state, 'opponent').statStages.atk).toBe(1);
  });
});

describe('Stakeout and Stall', () => {
  it('Stakeout doubles damage on turn one and after a switch-in, not later', () => {
    const turnOneBoosted = attackOnce(
      { playerAbility: 'stakeout' },
      'test-tackle',
    ).damage;
    const turnOneBaseline = attackOnce(
      { playerAbility: 'battery' },
      'test-tackle',
    ).damage;
    expect(turnOneBoosted).toBeGreaterThan(turnOneBaseline!);

    function laterTurnDamage(abilityId: string): number | undefined {
      const battle = createTestBattle({ playerAbility: abilityId });
      const advance = resolveTurn(
        battle.state,
        { player: pass, opponent: pass },
        battle.content,
        constantRng(1),
      );
      const hit = resolveTurn(
        advance.state,
        { player: move('test-tackle'), opponent: pass },
        battle.content,
        sequenceRng([1, 15]),
      );
      return damageTo(hit.events, 'opponent');
    }
    expect(laterTurnDamage('stakeout')).toBe(laterTurnDamage('battery'));

    function switchedInDamage(abilityId: string): number | undefined {
      const battle = startPartyBattle({
        player: [
          {
            speciesId: 'test-stakeout-a',
            types: ['normal'],
            abilityId,
          },
        ],
        opponent: [
          {
            speciesId: 'test-stakeout-b',
            types: ['normal'],
            abilityId: 'battery',
          },
          {
            speciesId: 'test-stakeout-c',
            types: ['normal'],
            abilityId: 'battery',
          },
        ],
      });
      const advance = resolveTurn(
        battle.state,
        { player: pass, opponent: pass },
        battle.content,
        constantRng(1),
      );
      const hit = resolveTurn(
        advance.state,
        {
          player: move('test-tackle'),
          opponent: { type: 'switch', partyIndex: 1 },
        },
        battle.content,
        sequenceRng([1, 15]),
      );
      return damageTo(hit.events, 'opponent');
    }
    expect(switchedInDamage('stakeout')).toBeGreaterThan(
      switchedInDamage('battery')!,
    );
  });

  it('Stall moves last within its priority bracket', () => {
    function firstMover(abilityId: string): BattleSideId {
      const battle = createTestBattle({
        playerAbility: abilityId,
        playerBaseStats: { spe: 200 },
        opponentBaseStats: { spe: 100 },
      });
      const result = resolveTurn(
        battle.state,
        { player: move('test-tackle'), opponent: move('test-tackle') },
        battle.content,
        constantRng(1),
      );
      return firstMoveSide(result.events);
    }
    expect(firstMover('battery')).toBe('player');
    expect(firstMover('stall')).toBe('opponent');
  });
});

describe('Stalwart', () => {
  it('marks its moves as target-tracking', () => {
    const observer: BattleHandlerImplementation = {
      kind: 'move',
      handlerId: 'test-tracking-observer',
      hooks: {
        'move-start': (context, event) => {
          context.message(`tracks=${event.modifiers.tracksTarget}`);
        },
        'move-effect': (context) => {
          context.dealMoveDamage();
        },
      },
    };
    const trackingMove = makeMove({
      id: 'test-tracking',
      basePower: 40,
      effect: { kind: 'bespoke', handlerId: 'test-tracking-observer' },
    });

    function tracks(abilityId: string): boolean {
      const battle = createTestBattle(
        {
          playerAbility: abilityId,
          playerMoves: ['test-tracking'],
          moves: [trackingMove],
          handlers: [...BATTLE_HANDLER_REGISTRY.list(), observer],
        },
        constantRng(1),
      );
      const result = resolveTurn(
        battle.state,
        { player: move('test-tracking'), opponent: pass },
        battle.content,
        sequenceRng([1, 15]),
      );
      return transcriptMessages(result.events).includes('tracks=true');
    }
    expect(tracks('stalwart')).toBe(true);
    expect(tracks('battery')).toBe(false);
  });
});
