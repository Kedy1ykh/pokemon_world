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
  type BattleInit,
  type BattleRng,
  type BattleSideId,
  type BattleState,
  type BattleStatStages,
  type BattleStatusId,
  type FormBaseStats,
  type ItemRecord,
  type MoveRecord,
  type TypeId,
  type VolatileCondition,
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
  singleBattle,
} from './support/battle-fixtures';

const ASSIGNED_ABILITY_IDS = [
  'earth-eater',
  'electric-surge',
  'electromorphosis',
  'emergency-exit',
  'fairy-aura',
  'filter',
  'flare-boost',
  'flash-fire',
  'frisk',
  'full-metal-body',
  'fur-coat',
  'galvanize',
  'good-as-gold',
  'gooey',
  'gorilla-tactics',
  'grass-pelt',
  'grassy-surge',
  'grim-neigh',
  'guard-dog',
  'hadron-engine',
  'heatproof',
  'heavy-metal',
  'honey-gather',
  'hydration',
  'hyper-cutter',
  'ice-body',
  'ice-scales',
  'illusion',
  'immunity',
  'imposter',
  'infiltrator',
  'innards-out',
  'intrepid-sword',
] as const;

const CONTACT_MOVE = makeMove({
  id: 'test-contact',
  basePower: 40,
  flags: ['contact'],
});
const PUNCH_MOVE = makeMove({
  id: 'test-punch',
  basePower: 40,
  flags: ['contact', 'punch'],
});
const ROAR_MOVE = makeMove({
  id: 'test-roar',
  category: 'status',
  basePower: null,
  effect: { kind: 'forced-switch', direction: 'target' },
});
const SELF_DROP_MOVE = makeMove({
  id: 'test-self-drop',
  category: 'status',
  target: 'self',
  basePower: null,
  effect: { kind: 'stat-stage', boosts: { def: -1 } },
});
const DEF_DROP_MOVE = makeMove({
  id: 'test-def-drop',
  category: 'status',
  basePower: null,
  effect: { kind: 'stat-stage', boosts: { def: -1 } },
});
const FAIRY_MOVE = makeMove({
  id: 'test-fairy',
  type: 'fairy',
  basePower: 40,
});
const LOW_KICK_MOVE = makeMove({
  id: 'test-low-kick',
  basePower: 1,
  effect: { kind: 'bespoke', handlerId: 'low-kick' },
});
const PSYSHOCK_MOVE = makeMove({
  id: 'psyshock',
  type: 'psychic',
  category: 'special',
  basePower: 80,
  effect: { kind: 'bespoke', handlerId: 'psyshock' },
});
const HEAVY_SLAM_MOVE = makeMove({
  id: 'heavy-slam',
  basePower: 1,
  effect: { kind: 'bespoke', handlerId: 'heavy-slam' },
});
const HEAT_CRASH_MOVE = makeMove({
  id: 'heat-crash',
  type: 'fire',
  basePower: 1,
  effect: { kind: 'bespoke', handlerId: 'heat-crash' },
});
const SAFEGUARD_MOVE = makeMove({
  id: 'safeguard',
  category: 'status',
  target: 'ally-side',
  basePower: null,
  effect: { kind: 'bespoke', handlerId: 'safeguard' },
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
): { content: BattleContent; state: BattleState; events: readonly BattleEvent[] } {
  const { content, init } = setup(args);
  const created = createBattle(init, content, rng);
  return { content, state: created.state, events: created.events };
}

interface PartyMonSpec {
  speciesId: string;
  types: readonly TypeId[];
  abilityId: string;
  baseStats?: Partial<FormBaseStats>;
  nickname?: string;
  moves?: readonly string[];
  currentHp?: number;
  status?: BattleStatusId | null;
  statStages?: Partial<BattleStatStages>;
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
  playerRng?: BattleRng;
  resolveRng?: BattleRng;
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
      ...(spec.nickname === undefined ? {} : { nickname: spec.nickname }),
      ...(spec.currentHp === undefined ? {} : { currentHp: spec.currentHp }),
      ...(spec.status === undefined ? {} : { status: spec.status }),
      ...(spec.statStages === undefined
        ? {}
        : { statStages: spec.statStages }),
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
  const created = createBattle(init, content, args.playerRng ?? constantRng(1));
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

describe('ability-a2 handler registration', () => {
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

describe('entry and terrain abilities', () => {
  it('Electric Surge sets Electric Terrain on entry', () => {
    const { state, events } = createTestBattle({
      playerAbility: 'electric-surge',
    });
    expect(state.field.terrain?.kind).toBe('electric');
    expect(abilityActivated(events, 'electric-surge')).toBe(true);
  });

  it('Grassy Surge sets Grassy Terrain on entry', () => {
    const { state, events } = createTestBattle({
      playerAbility: 'grassy-surge',
    });
    expect(state.field.terrain?.kind).toBe('grassy');
    expect(abilityActivated(events, 'grassy-surge')).toBe(true);
  });

  it('Hadron Engine sets Electric Terrain and boosts special moves', () => {
    const base = attackOnce(
      { playerAbility: 'electric-surge', playerMoves: ['test-water-gun'] },
      'test-water-gun',
    ).damage!;
    const boosted = attackOnce(
      { playerAbility: 'hadron-engine', playerMoves: ['test-water-gun'] },
      'test-water-gun',
    );
    expect(boosted.result.state.field.terrain?.kind).toBe('electric');
    expect(boosted.damage!).toBeGreaterThan(base);
  });

  it('Intrepid Sword raises Attack once per battle', () => {
    const started = startPartyBattle({
      player: [
        {
          speciesId: 'test-intrepid',
          types: ['normal'],
          abilityId: 'intrepid-sword',
        },
        {
          speciesId: 'test-intrepid-bench',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
      opponent: [
        { speciesId: 'test-intrepid-foe', types: ['normal'], abilityId: 'battery' },
      ],
    });
    expect(active(started.state, 'player').statStages.atk).toBe(1);
    expect(abilityActivated(started.events, 'intrepid-sword')).toBe(true);

    const away = resolveTurn(
      started.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      started.content,
      constantRng(1),
    );
    expect(active(away.state, 'player').statStages.atk).toBe(0);
    const back = resolveTurn(
      away.state,
      { player: { type: 'switch', partyIndex: 0 }, opponent: pass },
      started.content,
      constantRng(1),
    );
    expect(active(back.state, 'player').statStages.atk).toBe(0);
    expect(abilityActivated(back.events, 'intrepid-sword')).toBe(false);
  });

  it('Frisk reveals the opposing held item', () => {
    const item = makeItem({ id: 'test-orb', holdable: true });
    const { events } = createTestBattle({
      playerAbility: 'frisk',
      opponentExtra: { heldItemId: 'test-orb' },
      items: [item],
    });
    expect(
      transcriptMessages(events).some((message) =>
        message.includes('Test Orb'),
      ),
    ).toBe(true);
  });

  it('Frisk stays quiet when the opponent has no item', () => {
    const { events } = createTestBattle({ playerAbility: 'frisk' });
    expect(
      transcriptMessages(events).some((message) => message.includes('holding')),
    ).toBe(false);
  });
});

describe('absorbing and immunity abilities', () => {
  it('Earth Eater blocks Ground moves and heals a quarter of max HP', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'earth-eater',
      playerMoves: ['test-earthquake'],
      opponentHp: 50,
    });
    const before = active(battle.state, 'opponent');
    const expected = Math.min(
      before.maxHp,
      before.hp + Math.max(1, Math.floor(before.maxHp / 4)),
    );
    const result = resolveTurn(
      battle.state,
      { player: move('test-earthquake'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').hp).toBe(expected);
    expect(damageTo(result.events, 'opponent')).toBeUndefined();
    expect(abilityActivated(result.events, 'earth-eater')).toBe(true);
  });

  it('Earth Eater does not block non-Ground moves', () => {
    const result = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'earth-eater',
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    );
    expect(result.damage).toBeGreaterThan(0);
  });

  it('Flash Fire absorbs Fire moves and powers up the holder Fire moves', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'flash-fire',
      playerMoves: ['test-fire-blast'],
      opponentMoves: ['test-fire-blast'],
    });
    const absorbed = resolveTurn(
      battle.state,
      { player: move('test-fire-blast'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(absorbed.state, 'opponent').hp).toBe(
      active(battle.state, 'opponent').hp,
    );
    expect(
      active(absorbed.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'flash-fire',
      ),
    ).toBe(true);

    const boosted = resolveTurn(
      absorbed.state,
      { player: pass, opponent: move('test-fire-blast') },
      battle.content,
      constantRng(1),
    );

    const baseline = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'battery',
      playerMoves: ['test-fire-blast'],
      opponentMoves: ['test-fire-blast'],
    });
    const baselineTurn = resolveTurn(
      baseline.state,
      { player: pass, opponent: move('test-fire-blast') },
      baseline.content,
      constantRng(1),
    );
    expect(damageTo(boosted.events, 'player')!).toBeGreaterThan(
      damageTo(baselineTurn.events, 'player')!,
    );
  });

  it('Good as Gold blocks opposing status moves but not self-targeting status moves', () => {
    const blocked = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'good-as-gold',
      playerMoves: ['test-poison'],
    });
    const blockedResult = resolveTurn(
      blocked.state,
      { player: move('test-poison'), opponent: pass },
      blocked.content,
      constantRng(1),
    );
    expect(active(blockedResult.state, 'opponent').status).toBeNull();
    expect(abilityActivated(blockedResult.events, 'good-as-gold')).toBe(true);

    const self = createTestBattle({
      playerAbility: 'good-as-gold',
      playerMoves: ['test-swords-dance'],
    });
    const selfResult = resolveTurn(
      self.state,
      { player: move('test-swords-dance'), opponent: pass },
      self.content,
      constantRng(1),
    );
    expect(active(selfResult.state, 'player').statStages.atk).toBe(2);
  });

  it('Immunity blocks poison and cures an existing poison on entry', () => {
    const battle = createTestBattle({
      playerAbility: 'immunity',
      playerExtra: { status: 'psn' },
    });
    expect(active(battle.state, 'player').status).toBeNull();

    const poisoned = createTestBattle({
      playerAbility: 'immunity',
      playerMoves: ['test-poison'],
    });
    const result = resolveTurn(
      poisoned.state,
      { player: pass, opponent: move('test-poison') },
      poisoned.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').status).toBeNull();
  });

  it('Heatproof halves Fire damage and burn residual damage', () => {
    const base = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'battery', playerMoves: ['test-fire-blast'] },
      'test-fire-blast',
    ).damage!;
    const halved = attackOnce(
      { playerAbility: 'battery', opponentAbility: 'heatproof', playerMoves: ['test-fire-blast'] },
      'test-fire-blast',
    ).damage!;
    expect(halved).toBeLessThan(base);

    const battle = createTestBattle({
      playerAbility: 'heatproof',
      playerHp: 150,
      playerExtra: { status: 'brn' },
    });
    const maxHp = active(battle.state, 'player').maxHp;
    const burn = Math.max(1, Math.floor(maxHp / 16));
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').hp).toBe(150 - Math.floor(burn / 2));
  });
});

describe('stat protection abilities', () => {
  it('Full Metal Body blocks opponent stat drops but allows self-inflicted drops', () => {
    const blocked = createTestBattle({
      playerAbility: 'full-metal-body',
      opponentMoves: ['test-growl'],
    });
    const blockedResult = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-growl') },
      blocked.content,
      constantRng(1),
    );
    expect(active(blockedResult.state, 'player').statStages.atk).toBe(0);

    const blockedDef = createTestBattle({
      playerAbility: 'full-metal-body',
      opponentMoves: ['test-def-drop'],
      moves: [DEF_DROP_MOVE],
    });
    const defResult = resolveTurn(
      blockedDef.state,
      { player: pass, opponent: move('test-def-drop') },
      blockedDef.content,
      constantRng(1),
    );
    expect(active(defResult.state, 'player').statStages.def).toBe(0);

    const self = createTestBattle({
      playerAbility: 'full-metal-body',
      playerMoves: ['test-self-drop'],
      moves: [SELF_DROP_MOVE],
    });
    const selfResult = resolveTurn(
      self.state,
      { player: move('test-self-drop'), opponent: pass },
      self.content,
      constantRng(1),
    );
    expect(active(selfResult.state, 'player').statStages.def).toBe(-1);
  });

  it('Hyper Cutter blocks Attack drops but leaves other drops alone', () => {
    const blocked = createTestBattle({
      playerAbility: 'hyper-cutter',
      opponentMoves: ['test-growl'],
    });
    const blockedResult = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-growl') },
      blocked.content,
      constantRng(1),
    );
    expect(active(blockedResult.state, 'player').statStages.atk).toBe(0);

    const other = createTestBattle({
      playerAbility: 'hyper-cutter',
      opponentMoves: ['test-def-drop'],
      moves: [DEF_DROP_MOVE],
    });
    const otherResult = resolveTurn(
      other.state,
      { player: pass, opponent: move('test-def-drop') },
      other.content,
      constantRng(1),
    );
    expect(active(otherResult.state, 'player').statStages.def).toBe(-1);
  });
});

describe('damage modifier abilities', () => {
  it('Filter softens super-effective damage only', () => {
    const base = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'battery',
        opponentTypes: ['fire'],
        playerMoves: ['test-rock-slide'],
      },
      'test-rock-slide',
    ).damage!;
    const filtered = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'filter',
        opponentTypes: ['fire'],
        playerMoves: ['test-rock-slide'],
      },
      'test-rock-slide',
    ).damage!;
    expect(filtered).toBeLessThan(base);
  });

  it('Flare Boost boosts special moves while burned but not physical ones', () => {
    const specialBase = attackOnce(
      {
        playerAbility: 'battery',
        playerExtra: { status: 'brn' },
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    const specialBoosted = attackOnce(
      {
        playerAbility: 'flare-boost',
        playerExtra: { status: 'brn' },
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    expect(specialBoosted).toBeGreaterThan(specialBase);

    const physicalBase = attackOnce(
      {
        playerAbility: 'battery',
        playerExtra: { status: 'brn' },
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    ).damage!;
    const physicalBoosted = attackOnce(
      {
        playerAbility: 'flare-boost',
        playerExtra: { status: 'brn' },
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    ).damage!;
    expect(physicalBoosted).toBe(physicalBase);
  });

  it('Fur Coat doubles Defense against physical moves only', () => {
    const physicalBase = attackOnce(
      { playerAbility: 'battery', playerMoves: ['test-tackle'] },
      'test-tackle',
    ).damage!;
    const physicalReduced = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'fur-coat',
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    ).damage!;
    expect(physicalReduced).toBeLessThan(physicalBase);

    const specialBase = attackOnce(
      { playerAbility: 'battery', playerMoves: ['test-water-gun'] },
      'test-water-gun',
    ).damage!;
    const specialReduced = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'fur-coat',
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    expect(specialReduced).toBe(specialBase);
  });

  it('Ice Scales halves special damage only', () => {
    const specialBase = attackOnce(
      { playerAbility: 'battery', playerMoves: ['test-water-gun'] },
      'test-water-gun',
    ).damage!;
    const specialReduced = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'ice-scales',
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    expect(specialReduced).toBeLessThan(specialBase);

    const physicalBase = attackOnce(
      { playerAbility: 'battery', playerMoves: ['test-tackle'] },
      'test-tackle',
    ).damage!;
    const physicalReduced = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'ice-scales',
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    ).damage!;
    expect(physicalReduced).toBe(physicalBase);
  });

  it('Grass Pelt boosts Defense in Grassy Terrain', () => {
    const base = attackOnce(
      {
        playerAbility: 'grassy-surge',
        opponentAbility: 'battery',
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    ).damage!;
    const pelt = attackOnce(
      {
        playerAbility: 'grassy-surge',
        opponentAbility: 'grass-pelt',
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    ).damage!;
    expect(pelt).toBeLessThan(base);
  });

  it('Fur Coat applies when Psyshock uses the holder Defense', () => {
    const base = attackOnce(
      {
        playerAbility: 'battery',
        playerMoves: ['psyshock'],
        moves: [PSYSHOCK_MOVE],
      },
      'psyshock',
    ).damage!;
    const reduced = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'fur-coat',
        playerMoves: ['psyshock'],
        moves: [PSYSHOCK_MOVE],
      },
      'psyshock',
    ).damage!;
    expect(reduced).toBeLessThan(base);
  });

  it('Galvanize turns Normal moves into Electric moves with a power boost', () => {
    const base = attackOnce(
      {
        playerAbility: 'battery',
        opponentTypes: ['water'],
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    ).damage!;
    const galvanized = attackOnce(
      {
        playerAbility: 'galvanize',
        opponentTypes: ['water'],
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    );
    expect(galvanized.damage!).toBeGreaterThan(base);
    expect(
      eventsOf(galvanized.result.events, 'effectiveness').some(
        (event) => event.effectiveness === 'super-effective',
      ),
    ).toBe(true);
  });

  it('Fairy Aura boosts Fairy moves and does not stack with itself', () => {
    const base = attackOnce(
      {
        playerAbility: 'battery',
        playerMoves: ['test-fairy'],
        moves: [FAIRY_MOVE],
      },
      'test-fairy',
    ).damage!;
    const aura = attackOnce(
      {
        playerAbility: 'fairy-aura',
        playerMoves: ['test-fairy'],
        moves: [FAIRY_MOVE],
      },
      'test-fairy',
    ).damage!;
    expect(aura).toBeGreaterThan(base);

    const both = attackOnce(
      {
        playerAbility: 'fairy-aura',
        opponentAbility: 'fairy-aura',
        playerMoves: ['test-fairy'],
        moves: [FAIRY_MOVE],
      },
      'test-fairy',
    ).damage!;
    expect(both).toBe(aura);
  });
});

describe('contact and reactive abilities', () => {
  it('Gooey lowers the attacker Speed after a contact hit', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'gooey',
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
    expect(abilityActivated(result.events, 'gooey')).toBe(true);
  });

  it('Gooey skips non-contact moves and Protective Pads', () => {
    for (const [moveId, heldItemId] of [
      ['test-tackle', null],
      ['test-contact', 'protective-pads'],
    ] as const) {
      const battle = createTestBattle({
        playerAbility: 'battery',
        opponentAbility: 'gooey',
        playerMoves: [moveId],
        moves: [CONTACT_MOVE],
        ...(heldItemId === null ? {} : { playerExtra: { heldItemId } }),
      });
      const result = resolveTurn(
        battle.state,
        { player: move(moveId), opponent: pass },
        battle.content,
        constantRng(1),
      );
      expect(active(result.state, 'player').statStages.spe).toBe(0);
    }
  });

  it('Gooey skips contact negated by Long Reach or Punching Glove', () => {
    const longReach = createTestBattle({
      playerAbility: 'long-reach',
      opponentAbility: 'gooey',
      playerMoves: ['test-contact'],
      moves: [CONTACT_MOVE],
    });
    const longReachResult = resolveTurn(
      longReach.state,
      { player: move('test-contact'), opponent: pass },
      longReach.content,
      constantRng(1),
    );
    expect(active(longReachResult.state, 'player').statStages.spe).toBe(0);
    expect(abilityActivated(longReachResult.events, 'gooey')).toBe(false);

    const glove = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'gooey',
      playerMoves: ['test-punch'],
      moves: [PUNCH_MOVE],
      playerExtra: { heldItemId: 'punching-glove' },
      items: [REAL_ITEMS.find((item) => item.id === 'punching-glove')!],
    });
    const gloveResult = resolveTurn(
      glove.state,
      { player: move('test-punch'), opponent: pass },
      glove.content,
      constantRng(1),
    );
    expect(active(gloveResult.state, 'player').statStages.spe).toBe(0);
    expect(abilityActivated(gloveResult.events, 'gooey')).toBe(false);
  });

  it('Gooey still lowers Speed when the contact hit KOs its holder', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'gooey',
      opponentHp: 1,
      playerMoves: ['test-contact'],
      moves: [CONTACT_MOVE],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-contact'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').hp).toBe(0);
    expect(active(result.state, 'player').statStages.spe).toBe(-1);
    expect(abilityActivated(result.events, 'gooey')).toBe(true);
  });

  it('Electromorphosis charges the holder and powers its next Electric move', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'electromorphosis',
      playerMoves: ['test-tackle'],
      opponentMoves: ['test-electric-blast'],
    });
    const charged = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(
      active(charged.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'charge',
      ),
    ).toBe(true);

    const boosted = resolveTurn(
      charged.state,
      { player: pass, opponent: move('test-electric-blast') },
      battle.content,
      constantRng(1),
    );
    expect(
      active(boosted.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'charge',
      ),
    ).toBe(false);

    const baseline = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'battery',
      playerMoves: ['test-tackle'],
      opponentMoves: ['test-electric-blast'],
    });
    const baselineTurn = resolveTurn(
      baseline.state,
      { player: pass, opponent: move('test-electric-blast') },
      baseline.content,
      constantRng(1),
    );
    expect(damageTo(boosted.events, 'player')!).toBeGreaterThan(
      damageTo(baselineTurn.events, 'player')!,
    );
  });

  it('Emergency Exit switches out when a hit crosses half HP', () => {
    const battle = startPartyBattle({
      player: [
        {
          speciesId: 'test-exit-player',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
      opponent: [
        {
          speciesId: 'test-exit-active',
          types: ['normal'],
          abilityId: 'emergency-exit',
          currentHp: 100,
        },
        {
          speciesId: 'test-exit-bench',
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
    expect(active(result.state, 'opponent').speciesId).toBe('test-exit-bench');
    expect(abilityActivated(result.events, 'emergency-exit')).toBe(true);
  });

  it('Emergency Exit does not trigger when HP was already at half or below', () => {
    const battle = startPartyBattle({
      player: [
        {
          speciesId: 'test-exit-player-2',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
      opponent: [
        {
          speciesId: 'test-exit-active-2',
          types: ['normal'],
          abilityId: 'emergency-exit',
          currentHp: 50,
        },
        {
          speciesId: 'test-exit-bench-2',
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
    expect(active(result.state, 'opponent').speciesId).toBe(
      'test-exit-active-2',
    );
    expect(abilityActivated(result.events, 'emergency-exit')).toBe(false);
  });

  it('Emergency Exit switches after residual damage crosses half HP', () => {
    const battle = startPartyBattle({
      player: [
        {
          speciesId: 'test-exit-burn',
          types: ['normal'],
          abilityId: 'emergency-exit',
          currentHp: 95,
          status: 'brn',
        },
        {
          speciesId: 'test-exit-burn-bench',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
      opponent: [
        {
          speciesId: 'test-exit-burn-foe',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(result.state.phase).toBe('replacement');
    expect(result.state.pendingReplacement?.side).toBe('player');
    expect(result.state.pendingReplacement?.reason).toBe('forced-switch');
  });

  it('Innards Out damages the attacker for the HP lost to the fatal move', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'innards-out',
      opponentHp: 20,
      playerMoves: ['test-multi-2'],
    });
    const playerHpBefore = active(battle.state, 'player').hp;
    const result = resolveTurn(
      battle.state,
      { player: move('test-multi-2'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').hp).toBe(0);
    expect(active(result.state, 'player').hp).toBe(playerHpBefore - 20);
  });

  it('Innards Out checks the last hit of a multi-hit move', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'innards-out',
      opponentHp: 1,
      playerMoves: ['test-multi-2'],
    });
    const playerHpBefore = active(battle.state, 'player').hp;
    const result = resolveTurn(
      battle.state,
      { player: move('test-multi-2'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').hp).toBe(0);
    expect(active(result.state, 'player').hp).toBe(playerHpBefore - 1);
  });

  it('Grim Neigh raises Sp. Atk after a move KO', () => {
    const battle = createTestBattle({
      playerAbility: 'grim-neigh',
      opponentHp: 1,
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').statStages.spa).toBe(1);
    expect(active(result.state, 'player').statStages.atk).toBe(0);
  });

  it('Gorilla Tactics boosts physical damage and locks the holder into its last move', () => {
    const base = attackOnce(
      { playerAbility: 'battery', playerMoves: ['test-tackle'] },
      'test-tackle',
    ).damage!;
    const boosted = attackOnce(
      { playerAbility: 'gorilla-tactics', playerMoves: ['test-tackle'] },
      'test-tackle',
    ).damage!;
    expect(boosted).toBeGreaterThan(base);

    const started = createTestBattle({
      playerAbility: 'gorilla-tactics',
      playerMoves: ['test-tackle', 'test-fire-blast'],
    });
    const first = resolveTurn(
      started.state,
      { player: move('test-tackle'), opponent: pass },
      started.content,
      constantRng(1),
    );
    expect(active(first.state, 'player').lastMoveId).toBe('test-tackle');
    const blocked = resolveTurn(
      first.state,
      { player: move('test-fire-blast'), opponent: pass },
      started.content,
      constantRng(1),
    );
    expect(eventOf(blocked.events, 'action-rejected')?.reason).toBe(
      'move-not-allowed',
    );
    expect(blocked.state.turn).toBe(first.state.turn);
    const ppBefore = active(first.state, 'player').moves.find(
      (slot) => slot.moveId === 'test-fire-blast',
    )?.pp;
    expect(
      active(blocked.state, 'player').moves.find(
        (slot) => slot.moveId === 'test-fire-blast',
      )?.pp,
    ).toBe(ppBefore);
  });

  it('Guard Dog turns Intimidate into an Attack boost', () => {
    const battle = createTestBattle({
      playerAbility: 'guard-dog',
      opponentAbility: 'intimidate',
    });
    expect(active(battle.state, 'player').statStages.atk).toBe(1);
  });

  it('Guard Dog blocks forced switches from opposing moves', () => {
    const blocked = startPartyBattle({
      player: [
        {
          speciesId: 'test-guard-player',
          types: ['normal'],
          abilityId: 'battery',
          moves: ['test-roar'],
        },
      ],
      opponent: [
        {
          speciesId: 'test-guard-active',
          types: ['normal'],
          abilityId: 'guard-dog',
        },
        {
          speciesId: 'test-guard-bench',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
      moves: [ROAR_MOVE],
    });
    const result = resolveTurn(
      blocked.state,
      { player: move('test-roar'), opponent: pass },
      blocked.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').speciesId).toBe(
      'test-guard-active',
    );
    expect(abilityActivated(result.events, 'guard-dog')).toBe(true);

    const baseline = startPartyBattle({
      player: [
        {
          speciesId: 'test-guard-player-2',
          types: ['normal'],
          abilityId: 'battery',
          moves: ['test-roar'],
        },
      ],
      opponent: [
        {
          speciesId: 'test-guard-active-2',
          types: ['normal'],
          abilityId: 'battery',
        },
        {
          speciesId: 'test-guard-bench-2',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
      moves: [ROAR_MOVE],
    });
    const baselineResult = resolveTurn(
      baseline.state,
      { player: move('test-roar'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    expect(active(baselineResult.state, 'opponent').speciesId).toBe(
      'test-guard-bench-2',
    );
  });
});

describe('weather and turn-end abilities', () => {
  it('Hydration cures status at turn end in rain', () => {
    const battle = createTestBattle({
      playerAbility: 'hydration',
      playerHp: 150,
      playerExtra: { status: 'brn' },
      playerMoves: ['test-rain-dance'],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-rain-dance'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').status).toBeNull();
    expect(abilityActivated(result.events, 'hydration')).toBe(true);

    const sunny = createTestBattle({
      playerAbility: 'hydration',
      playerHp: 150,
      playerExtra: { status: 'brn' },
      playerMoves: ['test-sunny-day'],
    });
    const sunnyResult = resolveTurn(
      sunny.state,
      { player: move('test-sunny-day'), opponent: pass },
      sunny.content,
      constantRng(1),
    );
    expect(active(sunnyResult.state, 'player').status).toBe('brn');
  });

  it('Ice Body heals at turn end in snow', () => {
    const battle = createTestBattle({
      playerAbility: 'ice-body',
      playerHp: 50,
      playerMoves: ['test-snowscape'],
    });
    const maxHp = active(battle.state, 'player').maxHp;
    const heal = Math.max(1, Math.floor(maxHp / 16));
    const result = resolveTurn(
      battle.state,
      { player: move('test-snowscape'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').hp).toBe(50 + heal);

    const rainy = createTestBattle({
      playerAbility: 'ice-body',
      playerHp: 50,
      playerMoves: ['test-rain-dance'],
    });
    const rainyResult = resolveTurn(
      rainy.state,
      { player: move('test-rain-dance'), opponent: pass },
      rainy.content,
      constantRng(1),
    );
    expect(active(rainyResult.state, 'player').hp).toBe(50);
  });
});

describe('weight, out-of-battle, transformation, and infiltration abilities', () => {
  it('Heavy Metal doubles the holder weight for weight-based moves', () => {
    const base = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'battery',
        playerMoves: ['test-low-kick'],
        moves: [LOW_KICK_MOVE],
      },
      'test-low-kick',
    ).damage!;
    const heavy = attackOnce(
      {
        playerAbility: 'battery',
        opponentAbility: 'heavy-metal',
        playerMoves: ['test-low-kick'],
        moves: [LOW_KICK_MOVE],
      },
      'test-low-kick',
    ).damage!;
    expect(heavy).toBeGreaterThan(base);
  });

  it('Heavy Metal feeds the Heavy Slam and Heat Crash weight handlers', () => {
    for (const [moveId, record] of [
      ['heavy-slam', HEAVY_SLAM_MOVE],
      ['heat-crash', HEAT_CRASH_MOVE],
    ] as const) {
      const base = attackOnce(
        {
          playerAbility: 'battery',
          playerMoves: [moveId],
          moves: [record],
        },
        moveId,
      ).damage!;
      const heavy = attackOnce(
        {
          playerAbility: 'heavy-metal',
          playerMoves: [moveId],
          moves: [record],
        },
        moveId,
      ).damage!;
      expect(heavy, moveId).toBeGreaterThan(base);
    }
  });

  it('Honey Gather may find Honey after the battle when the holder has no item', () => {
    const battle = createTestBattle(
      {
        playerAbility: 'honey-gather',
        opponentHp: 1,
        playerMoves: ['test-tackle'],
      },
      constantRng(0),
    );
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      constantRng(0),
    );
    expect(active(result.state, 'opponent').hp).toBe(0);
    expect(
      transcriptMessages(result.events).some((message) =>
        message.includes('Honey'),
      ),
    ).toBe(true);

    const unlucky = createTestBattle(
      {
        playerAbility: 'honey-gather',
        opponentHp: 1,
        playerMoves: ['test-tackle'],
      },
      constantRng(5),
    );
    const unluckyResult = resolveTurn(
      unlucky.state,
      { player: move('test-tackle'), opponent: pass },
      unlucky.content,
      constantRng(5),
    );
    expect(
      transcriptMessages(unluckyResult.events).some((message) =>
        message.includes('Honey'),
      ),
    ).toBe(false);

    const item = makeItem({ id: 'test-berry', holdable: true, consumable: true });
    const holding = createTestBattle(
      {
        playerAbility: 'honey-gather',
        opponentHp: 1,
        playerMoves: ['test-tackle'],
        playerExtra: { heldItemId: 'test-berry' },
        items: [item],
      },
      constantRng(0),
    );
    const holdingResult = resolveTurn(
      holding.state,
      { player: move('test-tackle'), opponent: pass },
      holding.content,
      constantRng(0),
    );
    expect(
      transcriptMessages(holdingResult.events).some((message) =>
        message.includes('Honey'),
      ),
    ).toBe(false);
  });

  it('Honey Gather can trigger from the bench at battle end', () => {
    const battle = startPartyBattle({
      player: [
        {
          speciesId: 'test-honey-active',
          types: ['normal'],
          abilityId: 'battery',
        },
        {
          speciesId: 'test-honey-bench',
          types: ['normal'],
          abilityId: 'honey-gather',
        },
      ],
      opponent: [
        {
          speciesId: 'test-honey-foe',
          types: ['normal'],
          abilityId: 'battery',
          currentHp: 1,
        },
      ],
      playerRng: constantRng(0),
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      constantRng(0),
    );
    expect(active(result.state, 'opponent').hp).toBe(0);
    expect(
      transcriptMessages(result.events).some((message) =>
        message.includes('Honey'),
      ),
    ).toBe(true);
  });

  it('Illusion disguises the holder as the last usable party member', () => {
    const battle = startPartyBattle({
      player: [
        {
          speciesId: 'test-illusion',
          types: ['normal'],
          abilityId: 'illusion',
        },
        {
          speciesId: 'test-illusion-decoy',
          types: ['water'],
          abilityId: 'battery',
          nickname: 'Decoy',
        },
      ],
      opponent: [
        {
          speciesId: 'test-illusion-foe',
          types: ['normal'],
          abilityId: 'battery',
          moves: ['test-tackle'],
        },
      ],
    });
    expect(active(battle.state, 'player').display).toEqual({
      speciesId: 'test-illusion-decoy',
      formKey: 'test-illusion-decoy',
      nickname: 'Decoy',
    });

    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-tackle') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').display).toBeNull();
    expect(
      transcriptMessages(result.events).some((message) =>
        message.includes('Illusion was broken'),
      ),
    ).toBe(true);
  });

  it('Imposter transforms into the opposing active and restores on switch-out', () => {
    const playerMon = (speciesId: string, abilityId: string): PartyMonSpec => ({
      speciesId,
      types: ['normal'],
      abilityId,
      moves: ['test-tackle'],
    });
    const battle = startPartyBattle({
      player: [
        playerMon('test-imposter', 'imposter'),
        {
          speciesId: 'test-imposter-bench',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
      opponent: [
        {
          speciesId: 'test-imposter-target',
          types: ['water'],
          abilityId: 'filter',
          baseStats: {
            hp: 200,
            atk: 200,
            def: 80,
            spa: 150,
            spd: 70,
            spe: 120,
          },
          nickname: 'Target',
          moves: ['test-water-gun'],
          statStages: { atk: 1 },
        },
      ],
    });
    const holder = active(battle.state, 'player');
    const target = active(battle.state, 'opponent');
    expect(holder.speciesId).toBe('test-imposter');
    expect(holder.abilityId).toBe('filter');
    expect(holder.types).toEqual(['water']);
    expect(holder.stats).toEqual(target.stats);
    expect(holder.statStages.atk).toBe(1);
    expect(holder.moves).toEqual([
      { moveId: 'test-water-gun', pp: 5, maxPp: 5 },
    ]);
    expect(holder.weightKg).toBe(target.weightKg);
    expect(holder.display).toEqual({
      speciesId: 'test-imposter-target',
      formKey: 'test-imposter-target',
      nickname: 'Target',
    });
    expect(holder.maxHp).toBeLessThan(target.maxHp);
    expect(
      transcriptMessages(battle.events).some((message) =>
        message.includes('transformed into Target'),
      ),
    ).toBe(true);

    const baseline = startPartyBattle({
      player: [
        playerMon('test-imposter-baseline', 'imposter'),
        {
          speciesId: 'test-imposter-baseline-bench',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
      opponent: [
        {
          speciesId: 'test-imposter-baseline-foe',
          types: ['normal'],
          abilityId: 'battery',
        },
      ],
    });
    const originalStats = active(baseline.state, 'player').stats;

    const switched = resolveTurn(
      battle.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      battle.content,
      constantRng(1),
    );
    const benched = switched.state.player.party[0]!;
    expect(benched.abilityId).toBe('imposter');
    expect(benched.types).toEqual(['normal']);
    expect(benched.stats).toEqual(originalStats);
    expect(benched.moves.map((slot) => slot.moveId)).toEqual(['test-tackle']);
    expect(benched.display).toBeNull();
    expect(benched.transform).toBeUndefined();
  });

  it('Imposter does not transform into a target behind a Substitute', () => {
    const battle = startPartyBattle({
      player: [
        {
          speciesId: 'test-imposter-sub',
          types: ['normal'],
          abilityId: 'imposter',
        },
      ],
      opponent: [
        {
          speciesId: 'test-imposter-sub-target',
          types: ['water'],
          abilityId: 'battery',
          volatiles: [{ id: 'substitute', data: 50 }],
        },
      ],
    });
    expect(active(battle.state, 'player').abilityId).toBe('imposter');
    expect(active(battle.state, 'player').types).toEqual(['normal']);
    expect(active(battle.state, 'player').display).toBeNull();
  });

  it('Infiltrator ignores opposing screens', () => {
    const reflectThenAttack = (abilityId: string): number => {
      const battle = createTestBattle({
        playerAbility: abilityId,
        opponentAbility: 'battery',
        playerMoves: ['test-tackle'],
        opponentMoves: ['test-reflect'],
      });
      const reflected = resolveTurn(
        battle.state,
        { player: pass, opponent: move('test-reflect') },
        battle.content,
        constantRng(1),
      );
      const attacked = resolveTurn(
        reflected.state,
        { player: move('test-tackle'), opponent: pass },
        battle.content,
        constantRng(1),
      );
      return damageTo(attacked.events, 'opponent')!;
    };
    expect(reflectThenAttack('infiltrator')).toBeGreaterThan(
      reflectThenAttack('battery'),
    );
  });

  it('Infiltrator bypasses an opposing Substitute', () => {
    const attackThroughSubstitute = (abilityId: string) => {
      const battle = createTestBattle({
        playerAbility: abilityId,
        opponentAbility: 'battery',
        playerMoves: ['test-tackle'],
        opponentExtra: {
          volatiles: [{ id: 'substitute', data: 100 }],
        },
      });
      const hpBefore = active(battle.state, 'opponent').hp;
      const result = resolveTurn(
        battle.state,
        { player: move('test-tackle'), opponent: pass },
        battle.content,
        constantRng(1),
      );
      return {
        hpBefore,
        hpAfter: active(result.state, 'opponent').hp,
      };
    };
    const blocked = attackThroughSubstitute('battery');
    const infiltrated = attackThroughSubstitute('infiltrator');
    expect(blocked.hpAfter).toBe(blocked.hpBefore);
    expect(infiltrated.hpAfter).toBeLessThan(infiltrated.hpBefore);
  });

  it('Infiltrator bypasses an opposing Safeguard', () => {
    const attemptPoison = (abilityId: string) => {
      const battle = createTestBattle({
        playerAbility: abilityId,
        opponentAbility: 'battery',
        playerMoves: ['test-poison'],
        opponentMoves: ['safeguard'],
        moves: [SAFEGUARD_MOVE],
      });
      const protectedTurn = resolveTurn(
        battle.state,
        { player: pass, opponent: move('safeguard') },
        battle.content,
        constantRng(1),
      );
      const poisoned = resolveTurn(
        protectedTurn.state,
        { player: move('test-poison'), opponent: pass },
        battle.content,
        constantRng(1),
      );
      return active(poisoned.state, 'opponent').status;
    };
    expect(attemptPoison('battery')).toBeNull();
    expect(attemptPoison('infiltrator')).toBe('psn');
  });
});
