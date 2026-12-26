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
  type FormBaseStats,
  type ItemRecord,
  type MoveRecord,
  type TypeId,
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
  'aftermath',
  'air-lock',
  'anger-point',
  'anger-shell',
  'arena-trap',
  'armor-tail',
  'aura-break',
  'bad-dreams',
  'ball-fetch',
  'battle-armor',
  'beads-of-ruin',
  'beast-boost',
  'berserk',
  'blaze',
  'chilling-neigh',
  'cloud-nine',
  'color-change',
  'comatose',
  'compound-eyes',
  'contrary',
  'corrosion',
  'cud-chew',
  'cursed-body',
  'damp',
  'dark-aura',
  'dauntless-shield',
  'dazzling',
  'defeatist',
  'defiant',
  'download',
  'dragons-maw',
  'drizzle',
  'drought',
  'dry-skin',
] as const;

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

function abilityRecord(id: string) {
  return id === 'battery'
    ? makeAbility(id)
    : makeAbility(id, undefined, id);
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
      ...[...abilityIds].map(abilityRecord),
    ],
    items: [...REAL_BALLS, ...(args.items ?? [])],
    species: [
      ...STANDARD_SPECIES,
      player.species,
      opponent.species,
    ],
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

function playerAttack(
  args: SetupArgs,
  moveId: string,
  rng: BattleRng = sequenceRng([1, 15]),
): {
  result: ReturnType<typeof resolveTurn>;
  damage: number | undefined;
} {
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
): ReturnType<typeof resolveTurn> {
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
  return resolveTurn(
    battle.state,
    { player: pass, opponent: move(moveId) },
    battle.content,
    rng,
  );
}

describe('ability-a1 handler registration', () => {
  it('registers every assigned handler id in the runtime and content lists', () => {
    const unique = new Set(ASSIGNED_ABILITY_IDS);
    expect(unique.size).toBe(34);
    for (const handlerId of unique) {
      expect(
        BATTLE_HANDLER_REGISTRY.has('ability', handlerId),
        handlerId,
      ).toBe(true);
      expect(ABILITY_HANDLER_IMPLEMENTATIONS, handlerId).toContain(handlerId);
    }
  });
});

describe('switch-in abilities', () => {
  it('Drizzle sets rain and Drought sets sun on entry', () => {
    for (const [abilityId, weather] of [
      ['drizzle', 'rain'],
      ['drought', 'sun'],
    ] as const) {
      const battle = createTestBattle({ playerAbility: abilityId });
      expect(battle.state.field.weather?.kind).toBe(weather);
      expect(abilityActivated(battle.events, abilityId)).toBe(true);
    }
  });

  it('Dauntless Shield raises Defense once on entry', () => {
    const { state, events } = createTestBattle({
      playerAbility: 'dauntless-shield',
    });
    expect(active(state, 'player').statStages.def).toBe(1);
    expect(abilityActivated(events, 'dauntless-shield')).toBe(true);
  });

  it('Dauntless Shield activates only once per battle', () => {
    const shieldMon = makeMon({
      id: 'test-shield',
      types: ['normal'],
      abilityId: 'dauntless-shield',
    });
    const content = buildBattleContent({
      moves: [...STANDARD_MOVES],
      abilities: [
        makeAbility('battery'),
        makeAbility('dauntless-shield', undefined, 'dauntless-shield'),
      ],
      items: [...REAL_BALLS],
      species: [...STANDARD_SPECIES, shieldMon.species],
      forms: [...STANDARD_FORMS, ...shieldMon.forms],
    });
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-shield',
          level: 50,
          abilityId: 'dauntless-shield',
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-normal',
          level: 50,
          abilityId: 'battery',
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          level: 50,
          abilityId: 'battery',
        }),
      ]),
    });
    const created = createBattle(init, content, constantRng(1));
    expect(active(created.state, 'player').statStages.def).toBe(1);
    const away = resolveTurn(
      created.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      content,
      constantRng(1),
    );
    expect(active(away.state, 'player').statStages.def).toBe(0);
    const back = resolveTurn(
      away.state,
      { player: { type: 'switch', partyIndex: 0 }, opponent: pass },
      content,
      constantRng(1),
    );
    expect(active(back.state, 'player').statStages.def).toBe(0);
    expect(abilityActivated(back.events, 'dauntless-shield')).toBe(false);
  });

  it('Download raises Sp. Atk when the opponent has more Defense', () => {
    const { state, events } = createTestBattle({
      playerAbility: 'download',
      opponentBaseStats: { def: 200, spd: 50 },
    });
    expect(active(state, 'player').statStages.spa).toBe(1);
    expect(active(state, 'player').statStages.atk).toBe(0);
    expect(abilityActivated(events, 'download')).toBe(true);
  });

  it('Download raises Attack when the opponent has more Sp. Def', () => {
    const { state } = createTestBattle({
      playerAbility: 'download',
      opponentBaseStats: { def: 50, spd: 200 },
    });
    expect(active(state, 'player').statStages.atk).toBe(1);
    expect(active(state, 'player').statStages.spa).toBe(0);
  });

  it('Air Lock and Cloud Nine announce and suppress sunlight damage boosts', () => {
    const sunlightDamage = (abilityId: string): number | undefined => {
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
      expect(sunny.state.field.weather?.kind).toBe('sun');
      const hit = resolveTurn(
        sunny.state,
        { player: move('test-fire-blast'), opponent: pass },
        battle.content,
        sequenceRng([1, 15]),
      );
      return damageTo(hit.events, 'opponent');
    };

    const sunBoosted = sunlightDamage('battery');
    const plainBattle = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-fire-blast'],
    });
    const plainHit = resolveTurn(
      plainBattle.state,
      { player: move('test-fire-blast'), opponent: pass },
      plainBattle.content,
      sequenceRng([1, 15]),
    );
    const unboosted = damageTo(plainHit.events, 'opponent');
    expect(sunBoosted).toBeGreaterThan(unboosted!);
    for (const abilityId of ['air-lock', 'cloud-nine']) {
      const battle = createTestBattle({ playerAbility: abilityId });
      expect(
        transcriptMessages(battle.events),
        abilityId,
      ).toContain(`Test Player's ${abilityId === 'air-lock' ? 'Air Lock' : 'Cloud Nine'}!`);
      expect(sunlightDamage(abilityId)).toBe(unboosted);
    }
  });

  it('Comatose announces on entry and can still attack while asleep-like', () => {
    const battle = createTestBattle({
      playerAbility: 'comatose',
      playerMoves: ['test-tackle'],
    });
    expect(abilityActivated(battle.events, 'comatose')).toBe(true);
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(result.events, 'opponent')).toBeGreaterThan(0);
  });

  it('Comatose blocks all major status conditions', () => {
    for (const statusMove of ['test-will-o-wisp', 'test-spore', 'test-thunder-wave']) {
      const result = opponentAttack(
        { playerAbility: 'comatose', opponentMoves: [statusMove] },
        statusMove,
      );
      expect(active(result.state, 'player').status, statusMove).toBeNull();
      expect(abilityActivated(result.events, 'comatose')).toBe(true);
    }
  });

  it('Aura Break and Dark Aura announce on entry', () => {
    for (const abilityId of ['aura-break', 'dark-aura']) {
      const battle = createTestBattle({ playerAbility: abilityId });
      expect(abilityActivated(battle.events, abilityId)).toBe(true);
    }
  });
});

describe('aura abilities', () => {
  it('Dark Aura boosts Dark moves for both sides', () => {
    const darkMove = makeMove({
      id: 'test-dark',
      type: 'dark',
      basePower: 40,
    });
    const baseline = playerAttack(
      { playerAbility: 'battery', playerMoves: ['test-dark'], moves: [darkMove] },
      'test-dark',
    ).damage;
    const attackerAura = playerAttack(
      {
        playerAbility: 'dark-aura',
        playerMoves: ['test-dark'],
        moves: [darkMove],
      },
      'test-dark',
    ).damage;
    const defenderAura = playerAttack(
      {
        playerAbility: 'battery',
        opponentAbility: 'dark-aura',
        playerMoves: ['test-dark'],
        moves: [darkMove],
      },
      'test-dark',
    ).damage;

    expect(attackerAura).toBeGreaterThan(baseline!);
    expect(defenderAura).toBe(attackerAura);
  });

  it('Dark Aura does not stack when both sides have it', () => {
    const darkMove = makeMove({
      id: 'test-dark',
      type: 'dark',
      basePower: 40,
    });
    const single = playerAttack(
      {
        playerAbility: 'dark-aura',
        playerMoves: ['test-dark'],
        moves: [darkMove],
      },
      'test-dark',
    ).damage;
    const both = playerAttack(
      {
        playerAbility: 'dark-aura',
        opponentAbility: 'dark-aura',
        playerMoves: ['test-dark'],
        moves: [darkMove],
      },
      'test-dark',
    ).damage;
    expect(both).toBe(single);
  });

  it('Aura Break reverses Dark Aura into a 0.75x power modifier', () => {
    const darkMove = makeMove({
      id: 'test-dark',
      type: 'dark',
      basePower: 40,
    });
    const baseline = playerAttack(
      { playerAbility: 'battery', playerMoves: ['test-dark'], moves: [darkMove] },
      'test-dark',
    ).damage!;
    const broken = playerAttack(
      {
        playerAbility: 'dark-aura',
        opponentAbility: 'aura-break',
        playerMoves: ['test-dark'],
        moves: [darkMove],
      },
      'test-dark',
    ).damage!;
    expect(broken).toBeLessThan(baseline);
  });

  it('Beads of Ruin lowers the opposing Sp. Def for its holder attacks', () => {
    const baseline = playerAttack(
      { playerAbility: 'battery', playerMoves: ['test-water-gun'] },
      'test-water-gun',
    ).damage!;
    const lowered = playerAttack(
      { playerAbility: 'beads-of-ruin', playerMoves: ['test-water-gun'] },
      'test-water-gun',
    ).damage!;
    expect(lowered).toBeGreaterThan(baseline);
  });

  it('Beads of Ruin does not lower its own holder Sp. Def', () => {
    const baseline = playerAttack(
      { playerAbility: 'battery', playerMoves: ['test-water-gun'] },
      'test-water-gun',
    ).damage!;
    const holderDefends = playerAttack(
      {
        playerAbility: 'battery',
        opponentAbility: 'beads-of-ruin',
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    expect(holderDefends).toBe(baseline);
  });
});

describe('after-faint abilities', () => {
  it('Aftermath damages a contact attacker for one quarter of its max HP', () => {
    const contact = makeMove({
      id: 'test-contact',
      basePower: 40,
      flags: ['contact'],
    });
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'aftermath',
      opponentHp: 1,
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-contact'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').hp).toBe(0);
    const damage = eventsOf(result.events, 'damage').find(
      (event) => event.side === 'player',
    );
    expect(damage?.amount).toBe(43);
    expect(damage?.source).toBe('ability');
  });

  it('Aftermath skips non-contact moves and Protective Pads', () => {
    const contact = makeMove({
      id: 'test-contact',
      basePower: 40,
      flags: ['contact'],
    });
    for (const [moveId, heldItemId] of [
      ['test-tackle', null],
      ['test-contact', 'protective-pads'],
    ] as const) {
      const battle = createTestBattle({
        playerAbility: 'battery',
        opponentAbility: 'aftermath',
        opponentHp: 1,
        playerMoves: [moveId],
        moves: [contact],
        ...(heldItemId === null
          ? {}
          : { playerExtra: { heldItemId } }),
      });
      const result = resolveTurn(
        battle.state,
        { player: move(moveId), opponent: pass },
        battle.content,
        sequenceRng([1, 15]),
      );
      expect(
        eventsOf(result.events, 'damage').some(
          (event) => event.side === 'player',
        ),
      ).toBe(false);
    }
  });

  it('Damp prevents Aftermath damage', () => {
    const contact = makeMove({
      id: 'test-contact',
      basePower: 40,
      flags: ['contact'],
    });
    const battle = createTestBattle({
      playerAbility: 'damp',
      opponentAbility: 'aftermath',
      opponentHp: 1,
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-contact'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').hp).toBe(0);
    expect(
      eventsOf(result.events, 'damage').some(
        (event) => event.side === 'player',
      ),
    ).toBe(false);
  });

  it('Beast Boost raises the highest unboosted stat after a move KO', () => {
    const battle = createTestBattle({
      playerAbility: 'beast-boost',
      playerBaseStats: { spa: 120 },
      opponentHp: 1,
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'player').statStages.spa).toBe(1);
    expect(active(result.state, 'player').statStages.atk).toBe(0);
  });

  it('Beast Boost does not trigger without a KO', () => {
    const battle = createTestBattle({
      playerAbility: 'beast-boost',
      playerBaseStats: { spa: 120 },
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'player').statStages.spa).toBe(0);
  });

  it('Chilling Neigh raises Attack after a move KO', () => {
    const battle = createTestBattle({
      playerAbility: 'chilling-neigh',
      opponentHp: 1,
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'player').statStages.atk).toBe(1);
  });
});

describe('reactive damage abilities', () => {
  it('Anger Point maximizes Attack after a critical hit', () => {
    const crit = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'anger-point',
    });
    const critResult = resolveTurn(
      crit.state,
      { player: move('test-tackle'), opponent: pass },
      crit.content,
      sequenceRng([0, 15]),
    );
    expect(active(critResult.state, 'opponent').statStages.atk).toBe(6);
    expect(abilityActivated(critResult.events, 'anger-point')).toBe(true);

    const normal = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'anger-point',
    });
    const normalResult = resolveTurn(
      normal.state,
      { player: move('test-tackle'), opponent: pass },
      normal.content,
      sequenceRng([1, 15]),
    );
    expect(active(normalResult.state, 'opponent').statStages.atk).toBe(0);
  });

  it('Anger Shell triggers when a hit crosses half HP', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'anger-shell',
      opponentHp: 100,
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    const stages = active(result.state, 'opponent').statStages;
    expect(stages.atk).toBe(1);
    expect(stages.spa).toBe(1);
    expect(stages.spe).toBe(1);
    expect(stages.def).toBe(-1);
    expect(stages.spd).toBe(-1);
    expect(abilityActivated(result.events, 'anger-shell')).toBe(true);
  });

  it('Anger Shell does not trigger when already below half HP', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'anger-shell',
      opponentHp: 80,
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').statStages.atk).toBe(0);
  });

  it('Berserk raises Sp. Atk when a move crosses half HP', () => {
    const result = opponentAttack(
      { playerAbility: 'berserk', playerHp: 100 },
      'test-tackle',
    );
    expect(active(result.state, 'player').statStages.spa).toBe(1);
    expect(abilityActivated(result.events, 'berserk')).toBe(true);

    const alreadyBelow = opponentAttack(
      { playerAbility: 'berserk', playerHp: 80 },
      'test-tackle',
    );
    expect(active(alreadyBelow.state, 'player').statStages.spa).toBe(0);
  });

  it('Color Change takes the move type after a damaging hit', () => {
    const result = opponentAttack(
      { playerAbility: 'color-change' },
      'test-water-gun',
    );
    expect(active(result.state, 'player').types).toEqual(['water']);
    expect(abilityActivated(result.events, 'color-change')).toBe(true);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's type changed to Water!",
    );
  });

  it('Cursed Body disables the attacker move, which then fails', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'cursed-body',
    });
    const first = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15, 0]),
    );
    expect(
      active(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'disable',
      ),
    ).toBe(true);
    expect(transcriptMessages(first.events)).toContain(
      "Test Player's Test Tackle was disabled!",
    );
    const second = resolveTurn(
      first.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(eventOf(second.events, 'move-blocked')?.reason).toBe('disable');
  });

  it('Cursed Body skips its roll above 30 percent', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'cursed-body',
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15, 30]),
    );
    expect(active(result.state, 'player').volatiles).toEqual([]);
  });

  it('Battle Armor blocks critical hits', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'battle-armor',
    });
    const blocked = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([0, 15]),
    );
    expect(eventsOf(blocked.events, 'critical-hit')).toEqual([]);

    const control = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'battery',
    });
    const crit = resolveTurn(
      control.state,
      { player: move('test-tackle'), opponent: pass },
      control.content,
      sequenceRng([0, 15]),
    );
    expect(eventsOf(crit.events, 'critical-hit').length).toBe(1);
  });

  it('Dry Skin absorbs Water moves and heals a quarter of max HP', () => {
    const battle = createTestBattle({
      playerAbility: 'dry-skin',
      playerHp: 100,
      opponentMoves: ['test-water-gun'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-water-gun') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').hp).toBe(143);
    expect(damageTo(result.events, 'player')).toBeUndefined();
    expect(abilityActivated(result.events, 'dry-skin')).toBe(true);
  });

  it('Dry Skin takes 25 percent more Fire damage', () => {
    const baseline = opponentAttack(
      { playerAbility: 'battery' },
      'test-fire-blast',
    );
    const dry = opponentAttack(
      { playerAbility: 'dry-skin' },
      'test-fire-blast',
    );
    expect(damageTo(dry.events, 'player')).toBeGreaterThan(
      damageTo(baseline.events, 'player')!,
    );
  });

  it('Dry Skin loses HP in sun and heals in rain', () => {
    const sunnyBattle = createTestBattle({
      playerAbility: 'dry-skin',
      playerHp: 100,
      playerMoves: ['test-sunny-day'],
    });
    const sunny = resolveTurn(
      sunnyBattle.state,
      { player: move('test-sunny-day'), opponent: pass },
      sunnyBattle.content,
      constantRng(1),
    );
    expect(active(sunny.state, 'player').hp).toBe(79);

    const rainyBattle = createTestBattle({
      playerAbility: 'dry-skin',
      playerHp: 100,
      playerMoves: ['test-rain-dance'],
    });
    const rainy = resolveTurn(
      rainyBattle.state,
      { player: move('test-rain-dance'), opponent: pass },
      rainyBattle.content,
      constantRng(1),
    );
    expect(active(rainy.state, 'player').hp).toBe(121);
  });

  it('Cloud Nine suppresses Dry Skin sun residual damage', () => {
    const battle = createTestBattle({
      playerAbility: 'dry-skin',
      opponentAbility: 'cloud-nine',
      playerHp: 100,
      playerMoves: ['test-sunny-day'],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-sunny-day'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(result.state.field.weather?.kind).toBe('sun');
    expect(active(result.state, 'player').hp).toBe(100);
  });
});

describe('damage modifier abilities', () => {
  it('Blaze boosts Fire moves at one third HP or less', () => {
    const low = playerAttack(
      {
        playerAbility: 'blaze',
        playerTypes: ['fire'],
        playerHp: 50,
        playerMoves: ['test-fire-blast'],
      },
      'test-fire-blast',
    ).damage!;
    const high = playerAttack(
      {
        playerAbility: 'blaze',
        playerTypes: ['fire'],
        playerHp: 100,
        playerMoves: ['test-fire-blast'],
      },
      'test-fire-blast',
    ).damage!;
    expect(low).toBeGreaterThan(high);
  });

  it('Defeatist halves attacking stats at half HP or less', () => {
    const low = playerAttack(
      {
        playerAbility: 'defeatist',
        playerHp: 80,
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    const high = playerAttack(
      {
        playerAbility: 'defeatist',
        playerHp: 100,
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    expect(low).toBeLessThan(high);
  });

  it('Compound Eyes boosts accuracy of its own moves', () => {
    const aim = makeMove({ id: 'test-aim', basePower: 40, accuracy: 70 });
    const hit = playerAttack(
      { playerAbility: 'compound-eyes', playerMoves: ['test-aim'], moves: [aim] },
      'test-aim',
      sequenceRng([89, 1, 15]),
    );
    expect(hit.damage).toBeGreaterThan(0);

    const miss = playerAttack(
      { playerAbility: 'battery', playerMoves: ['test-aim'], moves: [aim] },
      'test-aim',
      sequenceRng([89]),
    );
    expect(miss.damage).toBeUndefined();
  });

  it("Dragon's Maw boosts Dragon moves", () => {
    const dragon = makeMove({
      id: 'test-dragon',
      type: 'dragon',
      basePower: 40,
    });
    const baseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-dragon'],
        moves: [dragon],
      },
      'test-dragon',
    ).damage!;
    const boosted = playerAttack(
      {
        playerAbility: 'dragons-maw',
        playerMoves: ['test-dragon'],
        moves: [dragon],
      },
      'test-dragon',
    ).damage!;
    expect(boosted).toBeGreaterThan(baseline);
  });

  it('Corrosion poisons Steel and Poison types', () => {
    for (const types of [['steel'], ['poison']] as const) {
      const battle = createTestBattle({
        playerAbility: 'corrosion',
        playerMoves: ['test-toxic'],
        opponentTypes: types,
      });
      const result = resolveTurn(
        battle.state,
        { player: move('test-toxic'), opponent: pass },
        battle.content,
        constantRng(1),
      );
      expect(active(result.state, 'opponent').status, types.join()).toBe('tox');
    }

    const control = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-toxic'],
      opponentTypes: ['steel'],
    });
    const blocked = resolveTurn(
      control.state,
      { player: move('test-toxic'), opponent: pass },
      control.content,
      constantRng(1),
    );
    expect(active(blocked.state, 'opponent').status).toBeNull();
  });
});

describe('stat-stage abilities', () => {
  it('Contrary reverses self-inflicted and opponent-inflicted stage changes', () => {
    const selfDrop = createTestBattle({
      playerAbility: 'contrary',
      playerMoves: ['test-swords-dance'],
    });
    const selfResult = resolveTurn(
      selfDrop.state,
      { player: move('test-swords-dance'), opponent: pass },
      selfDrop.content,
      constantRng(1),
    );
    expect(active(selfResult.state, 'player').statStages.atk).toBe(-2);

    const opponentDrop = createTestBattle({
      playerAbility: 'contrary',
      opponentMoves: ['test-growl'],
    });
    const opponentResult = resolveTurn(
      opponentDrop.state,
      { player: pass, opponent: move('test-growl') },
      opponentDrop.content,
      constantRng(1),
    );
    expect(active(opponentResult.state, 'player').statStages.atk).toBe(1);
  });

  it('Defiant raises Attack after an opponent lowers a stat', () => {
    const battle = createTestBattle({
      playerAbility: 'defiant',
      opponentMoves: ['test-growl'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-growl') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').statStages.atk).toBe(1);
    expect(abilityActivated(result.events, 'defiant')).toBe(true);
  });

  it('Defiant triggers once for a multi-stat drop', () => {
    const dropTwo = makeMove({
      id: 'test-drop-two',
      category: 'status',
      target: 'all-adjacent-foes',
      basePower: null,
      effect: { kind: 'stat-stage', boosts: { atk: -1, def: -1 } },
    });
    const battle = createTestBattle({
      playerAbility: 'defiant',
      opponentMoves: ['test-drop-two'],
      moves: [dropTwo],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-drop-two') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').statStages.atk).toBe(1);
    expect(active(result.state, 'player').statStages.def).toBe(-1);
    expect(
      eventsOf(result.events, 'ability-activated').filter(
        (event) => event.abilityId === 'defiant',
      ).length,
    ).toBe(1);
  });

  it('Defiant ignores self-inflicted stat drops', () => {
    const selfDrop = makeMove({
      id: 'test-self-drop',
      category: 'status',
      target: 'self',
      basePower: null,
      effect: { kind: 'stat-stage', boosts: { atk: -1 } },
    });
    const battle = createTestBattle({
      playerAbility: 'defiant',
      playerMoves: ['test-self-drop'],
      moves: [selfDrop],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-self-drop'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').statStages.atk).toBe(-1);
    expect(abilityActivated(result.events, 'defiant')).toBe(false);
  });
});

describe('trapping, priority, and item abilities', () => {
  function trappingBattle(playerSpecies: string): {
    content: BattleContent;
    init: BattleInit;
  } {
    const arenaMon = makeMon({
      id: 'test-arena',
      types: ['normal'],
      abilityId: 'arena-trap',
    });
    const content = buildBattleContent({
      moves: [...STANDARD_MOVES],
      abilities: [
        makeAbility('battery'),
        makeAbility('arena-trap', undefined, 'arena-trap'),
      ],
      items: [...REAL_BALLS],
      species: [...STANDARD_SPECIES, arenaMon.species],
      forms: [...STANDARD_FORMS, ...arenaMon.forms],
    });
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: playerSpecies,
          level: 50,
          abilityId: 'battery',
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-normal',
          level: 50,
          abilityId: 'battery',
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-arena',
          level: 50,
          abilityId: 'arena-trap',
        }),
      ]),
    });
    return { content, init };
  }

  it('Arena Trap traps grounded foes but lets Flying types switch', () => {
    const trapped = trappingBattle('test-normal');
    const trappedState = createBattle(
      trapped.init,
      trapped.content,
      constantRng(1),
    ).state;
    const blocked = resolveTurn(
      trappedState,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      trapped.content,
      constantRng(1),
    );
    expect(eventOf(blocked.events, 'action-rejected')?.reason).toBe('trapped');
    expect(blocked.state.player.activeIndex).toBe(0);

    const flying = trappingBattle('test-flying');
    const flyingState = createBattle(
      flying.init,
      flying.content,
      constantRng(1),
    ).state;
    const switched = resolveTurn(
      flyingState,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      flying.content,
      constantRng(1),
    );
    expect(eventOf(switched.events, 'action-rejected')).toBeUndefined();
    expect(switched.state.player.activeIndex).toBe(1);
  });

  it('Arena Trap prevents fleeing', () => {
    const battle = trappingBattle('test-normal');
    const state = createBattle(battle.init, battle.content, constantRng(1)).state;
    const result = resolveTurn(
      state,
      { player: { type: 'run' }, opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(eventOf(result.events, 'run-failed')).toBeDefined();
    expect(result.state.phase).not.toBe('ended');
  });

  it('Armor Tail and Dazzling block positive-priority moves', () => {
    for (const abilityId of ['armor-tail', 'dazzling']) {
      const blocked = playerAttack(
        {
          playerAbility: 'battery',
          opponentAbility: abilityId,
          playerMoves: ['test-quick'],
        },
        'test-quick',
        constantRng(1),
      );
      expect(
        eventOf(blocked.result.events, 'move-failed')?.message,
        abilityId,
      ).toContain(
        `Test Opponent's ${abilityId === 'armor-tail' ? 'Armor Tail' : 'Dazzling'}!`,
      );
      expect(blocked.damage).toBeUndefined();

      const allowed = playerAttack(
        {
          playerAbility: 'battery',
          opponentAbility: abilityId,
          playerMoves: ['test-tackle'],
        },
        'test-tackle',
      );
      expect(allowed.damage, abilityId).toBeGreaterThan(0);
    }
  });

  it('Damp blocks Explosion for its holder and for the opponent', () => {
    const explosion = makeMove({
      id: 'explosion',
      basePower: 200,
      effect: { kind: 'damage' },
    });
    const holderAttacks = playerAttack(
      {
        playerAbility: 'damp',
        playerMoves: ['explosion'],
        moves: [explosion],
      },
      'explosion',
      constantRng(1),
    );
    expect(
      eventOf(holderAttacks.result.events, 'move-failed')?.message,
    ).toContain("Test Player's Damp!");
    expect(holderAttacks.damage).toBeUndefined();

    const opponentDamp = playerAttack(
      {
        playerAbility: 'battery',
        opponentAbility: 'damp',
        playerMoves: ['explosion'],
        moves: [explosion],
      },
      'explosion',
      constantRng(1),
    );
    expect(
      eventOf(opponentDamp.result.events, 'move-failed')?.message,
    ).toContain("Test Opponent's Damp!");
    expect(opponentDamp.damage).toBeUndefined();
  });

  it('Ball Fetch retrieves a failed ball when the holder has no item', () => {
    const battle = createTestBattle({
      playerAbility: 'ball-fetch',
      opponentMoves: ['test-tackle'],
    });
    const result = resolveTurn(
      battle.state,
      { player: { type: 'catch', ballId: 'poke-ball' }, opponent: pass },
      battle.content,
      constantRng(65535),
    );
    expect(eventOf(result.events, 'catch-failed')).toBeDefined();
    expect(active(result.state, 'player').heldItemId).toBe('poke-ball');
    expect(abilityActivated(result.events, 'ball-fetch')).toBe(true);
  });

  it('Ball Fetch leaves a held item alone', () => {
    const battle = createTestBattle({
      playerAbility: 'ball-fetch',
      playerExtra: { heldItemId: 'leftovers' },
    });
    const result = resolveTurn(
      battle.state,
      { player: { type: 'catch', ballId: 'poke-ball' }, opponent: pass },
      battle.content,
      constantRng(65535),
    );
    expect(eventOf(result.events, 'catch-failed')).toBeDefined();
    expect(active(result.state, 'player').heldItemId).toBe('leftovers');
  });

  it('Cud Chew repeats a consumed berry effect one turn later', () => {
    const oran = makeItem({
      id: 'oran-berry',
      holdable: true,
      consumable: true,
      behavior: { kind: 'handler', handlerId: 'oran-berry' },
    });
    const battle = createTestBattle({
      playerAbility: 'cud-chew',
      playerHp: 100,
      playerExtra: { heldItemId: 'oran-berry' },
      items: [oran],
    });
    const first = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-tackle') },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(first.state, 'player').hp).toBe(82);
    expect(active(first.state, 'player').heldItemId).toBeNull();

    const second = resolveTurn(
      first.state,
      { player: pass, opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(second.state, 'player').hp).toBe(92);
    expect(abilityActivated(second.events, 'cud-chew')).toBe(true);
  });

  it('Bad Dreams damages sleeping and Comatose opponents at turn end', () => {
    const sleeping = createTestBattle({
      playerAbility: 'bad-dreams',
      opponentExtra: { status: 'slp', sleepTurns: 5 },
    });
    const sleepResult = resolveTurn(
      sleeping.state,
      { player: pass, opponent: pass },
      sleeping.content,
      constantRng(1),
    );
    expect(active(sleepResult.state, 'opponent').hp).toBe(154);

    const comatose = createTestBattle({
      playerAbility: 'bad-dreams',
      opponentAbility: 'comatose',
    });
    const comatoseResult = resolveTurn(
      comatose.state,
      { player: pass, opponent: pass },
      comatose.content,
      constantRng(1),
    );
    expect(active(comatoseResult.state, 'opponent').hp).toBe(154);

    const awake = createTestBattle({ playerAbility: 'bad-dreams' });
    const awakeResult = resolveTurn(
      awake.state,
      { player: pass, opponent: pass },
      awake.content,
      constantRng(1),
    );
    expect(active(awakeResult.state, 'opponent').hp).toBe(175);
  });
});
