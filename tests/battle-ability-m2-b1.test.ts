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
  'iron-barbs',
  'iron-fist',
  'justified',
  'leaf-guard',
  'levitate',
  'libero',
  'light-metal',
  'limber',
  'lingering-aroma',
  'liquid-ooze',
  'liquid-voice',
  'long-reach',
  'magic-guard',
  'magician',
  'magma-armor',
  'magnet-pull',
  'marvel-scale',
  'mega-launcher',
  'merciless',
  'mimicry',
  'minds-eye',
  'misty-surge',
  'mold-breaker',
  'motor-drive',
  'moxie',
  'multiscale',
  'multitype',
  'mummy',
  'mycelium-might',
  'neutralizing-gas',
  'no-guard',
  'oblivious',
  'opportunist',
  'orichalcum-pulse',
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

interface PartyMemberSpec {
  abilityId: string;
  types?: readonly TypeId[];
  moves?: readonly string[];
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

function partyBattle(args: {
  player: readonly PartyMemberSpec[];
  opponent: PartyMemberSpec;
  moves?: readonly MoveRecord[];
  items?: readonly ItemRecord[];
  opponentHp?: number;
}): { content: BattleContent; init: BattleInit } {
  const playerMons = args.player.map((spec, index) =>
    makeMon({
      id: `test-party-p${index}`,
      types: spec.types ?? ['normal'],
      abilityId: spec.abilityId,
    }),
  );
  const opponentMon = makeMon({
    id: 'test-party-o',
    types: args.opponent.types ?? ['normal'],
    abilityId: args.opponent.abilityId,
  });
  const abilityIds = new Set<string>([
    ...args.player.map((spec) => spec.abilityId),
    args.opponent.abilityId,
  ]);
  const content = buildBattleContent({
    moves: [...STANDARD_MOVES, ...(args.moves ?? [])],
    abilities: [
      ...STANDARD_ABILITIES,
      ...[...abilityIds].map(abilityRecord),
    ],
    items: [...REAL_BALLS, ...(args.items ?? [])],
    species: [
      ...STANDARD_SPECIES,
      ...playerMons.map((mon) => mon.species),
      opponentMon.species,
    ],
    forms: [
      ...STANDARD_FORMS,
      ...playerMons.flatMap((mon) => mon.forms),
      ...opponentMon.forms,
    ],
  });
  const init = makeBattleInit({
    player: makeSide(
      args.player.map((spec, index) =>
        makeCombatant({
          instanceId: `player-${index + 1}`,
          speciesId: `test-party-p${index}`,
          level: 50,
          abilityId: spec.abilityId,
          moves: (spec.moves ?? ['test-tackle']).map((moveId) => ({ moveId })),
        }),
      ),
    ),
    opponent: makeSide([
      makeCombatant({
        instanceId: 'opponent-1',
        speciesId: 'test-party-o',
        level: 50,
        abilityId: args.opponent.abilityId,
        moves: (args.opponent.moves ?? ['test-tackle']).map((moveId) => ({
          moveId,
        })),
        ...(args.opponentHp === undefined
          ? {}
          : { currentHp: args.opponentHp }),
      }),
    ]),
  });
  return { content, init };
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

const contactMove = (id = 'test-contact') =>
  makeMove({ id, basePower: 40, flags: ['contact'] });

describe('ability-b1 handler registration', () => {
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

describe('contact and reactive abilities', () => {
  it('Iron Barbs hurts a contact attacker for one eighth max HP', () => {
    const contact = contactMove();
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'iron-barbs',
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-contact'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    const damage = eventsOf(result.events, 'damage').find(
      (event) => event.side === 'player',
    );
    expect(damage?.amount).toBe(21);
    expect(damage?.source).toBe('ability');
  });

  it('Iron Barbs skips non-contact moves and still triggers when the holder faints', () => {
    const contact = contactMove();
    const nonContact = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'iron-barbs',
      playerMoves: ['test-tackle'],
    });
    const skipped = resolveTurn(
      nonContact.state,
      { player: move('test-tackle'), opponent: pass },
      nonContact.content,
      sequenceRng([1, 15]),
    );
    expect(
      eventsOf(skipped.events, 'damage').some(
        (event) => event.side === 'player',
      ),
    ).toBe(false);

    const ko = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'iron-barbs',
      opponentHp: 1,
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const koResult = resolveTurn(
      ko.state,
      { player: move('test-contact'), opponent: pass },
      ko.content,
      sequenceRng([1, 15]),
    );
    expect(active(koResult.state, 'opponent').hp).toBe(0);
    expect(
      eventsOf(koResult.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'ability',
      ),
    ).toBe(true);
  });

  it('Iron Fist boosts punch moves but not other moves', () => {
    const punch = makeMove({ id: 'test-punch', basePower: 40, flags: ['punch'] });
    const moveRecord = makeMove({ id: 'test-kick', basePower: 40 });
    const baseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-punch', 'test-kick'],
        moves: [punch, moveRecord],
      },
      'test-punch',
    ).damage!;
    const boosted = playerAttack(
      {
        playerAbility: 'iron-fist',
        playerMoves: ['test-punch', 'test-kick'],
        moves: [punch, moveRecord],
      },
      'test-punch',
    ).damage!;
    expect(boosted).toBeGreaterThan(baseline);
    const kickBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-punch', 'test-kick'],
        moves: [punch, moveRecord],
      },
      'test-kick',
    ).damage!;
    const kickWithIronFist = playerAttack(
      {
        playerAbility: 'iron-fist',
        playerMoves: ['test-punch', 'test-kick'],
        moves: [punch, moveRecord],
      },
      'test-kick',
    ).damage!;
    expect(kickWithIronFist).toBe(kickBaseline);
  });

  it('Justified raises Attack when hit by a Dark move', () => {
    const dark = makeMove({ id: 'test-dark', type: 'dark', basePower: 40 });
    const result = opponentAttack(
      {
        playerAbility: 'justified',
        opponentMoves: ['test-dark'],
        moves: [dark],
      },
      'test-dark',
    );
    expect(active(result.state, 'player').statStages.atk).toBe(1);
    expect(abilityActivated(result.events, 'justified')).toBe(true);

    const nonDark = opponentAttack(
      { playerAbility: 'justified' },
      'test-tackle',
    );
    expect(active(nonDark.state, 'player').statStages.atk).toBe(0);
  });

  it('Lingering Aroma changes a contact attacker ability', () => {
    const contact = contactMove();
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'lingering-aroma',
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-contact'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'player').abilityId).toBe('lingering-aroma');
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's ability was changed to Lingering Aroma!",
    );

    const nonContact = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'lingering-aroma',
      playerMoves: ['test-tackle'],
    });
    const skipped = resolveTurn(
      nonContact.state,
      { player: move('test-tackle'), opponent: pass },
      nonContact.content,
      sequenceRng([1, 15]),
    );
    expect(active(skipped.state, 'player').abilityId).toBe('battery');
  });

  it('Lingering Aroma and Mummy leave cantsuppress abilities alone', () => {
    const contact = contactMove();
    for (const holderAbility of ['lingering-aroma', 'mummy'] as const) {
      const battle = createTestBattle({
        playerAbility: 'comatose',
        opponentAbility: holderAbility,
        playerMoves: ['test-contact'],
        moves: [contact],
      });
      const result = resolveTurn(
        battle.state,
        { player: move('test-contact'), opponent: pass },
        battle.content,
        sequenceRng([1, 15]),
      );
      expect(active(result.state, 'player').abilityId, holderAbility).toBe(
        'comatose',
      );
    }
  });

  it('Mummy changes a contact attacker ability to Mummy', () => {
    const contact = contactMove();
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'mummy',
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-contact'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'player').abilityId).toBe('mummy');
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's ability was changed to Mummy!",
    );
  });

  it('Long Reach stops contact abilities from triggering', () => {
    const contact = contactMove();
    const battle = createTestBattle({
      playerAbility: 'long-reach',
      opponentAbility: 'iron-barbs',
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-contact'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(
      eventsOf(result.events, 'damage').some(
        (event) => event.side === 'player',
      ),
    ).toBe(false);
    expect(active(result.state, 'opponent').hp).toBeLessThan(
      active(result.state, 'opponent').maxHp,
    );
  });

  it('Liquid Ooze turns drain healing into damage', () => {
    const battle = createTestBattle({
      playerAbility: 'liquid-ooze',
      opponentMoves: ['test-drain'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-drain') },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').hp).toBeLessThan(
      active(result.state, 'opponent').maxHp,
    );
    expect(active(result.state, 'player').hp).toBeLessThan(
      active(result.state, 'player').maxHp,
    );

    const control = createTestBattle({
      playerAbility: 'battery',
      opponentMoves: ['test-drain'],
    });
    const controlResult = resolveTurn(
      control.state,
      { player: pass, opponent: move('test-drain') },
      control.content,
      sequenceRng([1, 15]),
    );
    expect(active(controlResult.state, 'opponent').hp).toBe(
      active(controlResult.state, 'opponent').maxHp,
    );
  });

  it('Liquid Ooze does not affect the attacker self-healing', () => {
    const battle = createTestBattle({
      playerAbility: 'liquid-ooze',
      opponentHp: 100,
      opponentMoves: ['test-recover'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-recover') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').hp).toBeGreaterThan(100);
  });

  it('Moxie raises Attack after a move KO only', () => {
    const ko = createTestBattle({ playerAbility: 'moxie', opponentHp: 1 });
    const result = resolveTurn(
      ko.state,
      { player: move('test-tackle'), opponent: pass },
      ko.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'player').statStages.atk).toBe(1);
    expect(abilityActivated(result.events, 'moxie')).toBe(true);

    const noKo = createTestBattle({ playerAbility: 'moxie' });
    const noKoResult = resolveTurn(
      noKo.state,
      { player: move('test-tackle'), opponent: pass },
      noKo.content,
      sequenceRng([1, 15]),
    );
    expect(active(noKoResult.state, 'player').statStages.atk).toBe(0);
  });
});

describe('immunity and status abilities', () => {
  it('Levitate blocks Ground moves', () => {
    const battle = createTestBattle({
      playerAbility: 'levitate',
      playerTypes: ['normal'],
      opponentMoves: ['test-earthquake'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-earthquake') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').hp).toBe(
      active(result.state, 'player').maxHp,
    );
    expect(eventOf(result.events, 'move-immune')?.message).toBe(
      "Test Player's Levitate!",
    );
  });

  it('Leaf Guard blocks status in harsh sunlight', () => {
    const battle = createTestBattle({
      playerAbility: 'leaf-guard',
      playerMoves: ['test-sunny-day'],
      opponentMoves: ['test-thunder-wave'],
    });
    const sun = resolveTurn(
      battle.state,
      { player: move('test-sunny-day'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    const result = resolveTurn(
      sun.state,
      { player: pass, opponent: move('test-thunder-wave') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').status).toBeNull();
    expect(abilityActivated(result.events, 'leaf-guard')).toBe(true);

    const control = createTestBattle({
      playerAbility: 'leaf-guard',
      opponentMoves: ['test-thunder-wave'],
    });
    const controlResult = resolveTurn(
      control.state,
      { player: pass, opponent: move('test-thunder-wave') },
      control.content,
      constantRng(1),
    );
    expect(active(controlResult.state, 'player').status).toBe('par');
  });

  it('Limber cures and blocks paralysis', () => {
    const cured = createTestBattle({
      playerAbility: 'limber',
      playerExtra: { status: 'par' },
    });
    expect(active(cured.state, 'player').status).toBeNull();
    expect(abilityActivated(cured.events, 'limber')).toBe(true);

    const result = opponentAttack(
      { playerAbility: 'limber', opponentMoves: ['test-thunder-wave'] },
      'test-thunder-wave',
    );
    expect(active(result.state, 'player').status).toBeNull();
    expect(abilityActivated(result.events, 'limber')).toBe(true);
  });

  it('Magma Armor cures and blocks freeze', () => {
    const cured = createTestBattle({
      playerAbility: 'magma-armor',
      playerExtra: { status: 'frz' },
    });
    expect(active(cured.state, 'player').status).toBeNull();
    expect(abilityActivated(cured.events, 'magma-armor')).toBe(true);

    const result = opponentAttack(
      { playerAbility: 'magma-armor', opponentMoves: ['test-freeze'] },
      'test-freeze',
    );
    expect(active(result.state, 'player').status).toBeNull();
    expect(abilityActivated(result.events, 'magma-armor')).toBe(true);
  });

  it('Motor Drive absorbs Electric moves and raises Speed', () => {
    const result = opponentAttack(
      { playerAbility: 'motor-drive', opponentMoves: ['test-electric-blast'] },
      'test-electric-blast',
    );
    expect(active(result.state, 'player').hp).toBe(
      active(result.state, 'player').maxHp,
    );
    expect(active(result.state, 'player').statStages.spe).toBe(1);
    expect(abilityActivated(result.events, 'motor-drive')).toBe(true);
  });

  it('Oblivious blocks Intimidate and Taunt', () => {
    const intimidate = createTestBattle({
      playerAbility: 'oblivious',
      opponentAbility: 'intimidate',
    });
    expect(active(intimidate.state, 'player').statStages.atk).toBe(0);
    expect(abilityActivated(intimidate.events, 'oblivious')).toBe(true);

    const taunt = makeMove({
      id: 'taunt',
      category: 'status',
      target: 'normal',
      effect: { kind: 'bespoke', handlerId: 'taunt' },
    });
    const taunted = createTestBattle({
      playerAbility: 'oblivious',
      opponentMoves: ['taunt'],
      moves: [taunt],
    });
    const result = resolveTurn(
      taunted.state,
      { player: pass, opponent: move('taunt') },
      taunted.content,
      constantRng(1),
    );
    expect(
      active(result.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'taunt',
      ),
    ).toBe(false);
    expect(eventOf(result.events, 'move-immune')?.message).toBe(
      "Test Player's Oblivious!",
    );

    const control = createTestBattle({
      playerAbility: 'battery',
      opponentMoves: ['taunt'],
      moves: [taunt],
    });
    const controlResult = resolveTurn(
      control.state,
      { player: pass, opponent: move('taunt') },
      control.content,
      constantRng(1),
    );
    expect(
      active(controlResult.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'taunt',
      ),
    ).toBe(true);
  });

  it('Oblivious removes Taunt on switch-in', () => {
    const battle = createTestBattle({
      playerAbility: 'oblivious',
      playerExtra: { volatiles: [{ id: 'taunt' }] },
    });
    expect(
      active(battle.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'taunt',
      ),
    ).toBe(false);
    expect(abilityActivated(battle.events, 'oblivious')).toBe(true);
  });
});

describe('stat, type, and damage modifiers', () => {
  it('Liquid Voice turns sound moves Water and bypasses Normal immunity', () => {
    const sound = makeMove({
      id: 'test-sound',
      type: 'normal',
      category: 'special',
      basePower: 40,
      flags: ['sound'],
    });
    const boost = playerAttack(
      {
        playerAbility: 'liquid-voice',
        playerTypes: ['normal'],
        opponentTypes: ['ghost'],
        playerMoves: ['test-sound'],
        moves: [sound],
      },
      'test-sound',
    );
    expect(boost.damage).toBeGreaterThan(0);

    const baseline = playerAttack(
      {
        playerAbility: 'battery',
        playerTypes: ['normal'],
        opponentTypes: ['ghost'],
        playerMoves: ['test-sound'],
        moves: [sound],
      },
      'test-sound',
    );
    expect(baseline.damage).toBeUndefined();
  });

  it('Light Metal halves the holder weight for weight-based moves', () => {
    const grassKnot = makeMove({
      id: 'test-grass-knot',
      type: 'grass',
      category: 'special',
      basePower: 10,
      effect: { kind: 'bespoke', handlerId: 'grass-knot' },
    });
    const fullWeight = playerAttack(
      {
        playerAbility: 'battery',
        opponentAbility: 'battery',
        playerMoves: ['test-grass-knot'],
        moves: [grassKnot],
      },
      'test-grass-knot',
    ).damage!;
    const light = playerAttack(
      {
        playerAbility: 'battery',
        opponentAbility: 'light-metal',
        playerMoves: ['test-grass-knot'],
        moves: [grassKnot],
      },
      'test-grass-knot',
    ).damage!;
    expect(light).toBeLessThan(fullWeight);
  });

  it('Marvel Scale raises Defense while statused for physical damage only', () => {
    const baseline = opponentAttack(
      { playerAbility: 'battery', playerExtra: { status: 'brn' } },
      'test-tackle',
    );
    const scaled = opponentAttack(
      { playerAbility: 'marvel-scale', playerExtra: { status: 'brn' } },
      'test-tackle',
    );
    expect(damageTo(scaled.events, 'player')).toBeLessThan(
      damageTo(baseline.events, 'player')!,
    );

    const specialBaseline = opponentAttack(
      { playerAbility: 'battery', playerExtra: { status: 'brn' } },
      'test-water-gun',
    );
    const specialScaled = opponentAttack(
      { playerAbility: 'marvel-scale', playerExtra: { status: 'brn' } },
      'test-water-gun',
    );
    expect(damageTo(specialScaled.events, 'player')).toBe(
      damageTo(specialBaseline.events, 'player'),
    );
  });

  it('Mega Launcher boosts pulse moves only', () => {
    const pulse = makeMove({
      id: 'test-pulse',
      type: 'water',
      category: 'special',
      basePower: 40,
      flags: ['pulse'],
    });
    const plain = makeMove({
      id: 'test-plain',
      type: 'water',
      category: 'special',
      basePower: 40,
    });
    const pulseBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-pulse', 'test-plain'],
        moves: [pulse, plain],
      },
      'test-pulse',
    ).damage!;
    const pulseBoosted = playerAttack(
      {
        playerAbility: 'mega-launcher',
        playerMoves: ['test-pulse', 'test-plain'],
        moves: [pulse, plain],
      },
      'test-pulse',
    ).damage!;
    expect(pulseBoosted).toBeGreaterThan(pulseBaseline);

    const plainBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-pulse', 'test-plain'],
        moves: [pulse, plain],
      },
      'test-plain',
    ).damage!;
    const plainWithMega = playerAttack(
      {
        playerAbility: 'mega-launcher',
        playerMoves: ['test-pulse', 'test-plain'],
        moves: [pulse, plain],
      },
      'test-plain',
    ).damage!;
    expect(plainWithMega).toBe(plainBaseline);
  });

  it('Multiscale halves damage only at full HP', () => {
    const full = playerAttack(
      {
        playerAbility: 'battery',
        opponentAbility: 'multiscale',
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    const fullBaseline = playerAttack(
      {
        playerAbility: 'battery',
        opponentAbility: 'battery',
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    expect(full).toBeLessThan(fullBaseline);

    const hurt = playerAttack(
      {
        playerAbility: 'battery',
        opponentAbility: 'multiscale',
        opponentHp: 100,
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    const hurtBaseline = playerAttack(
      {
        playerAbility: 'battery',
        opponentAbility: 'battery',
        opponentHp: 100,
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    expect(hurt).toBe(hurtBaseline);
  });

  it('Merciless guarantees critical hits against poisoned targets', () => {
    const poisoned = playerAttack(
      {
        playerAbility: 'merciless',
        opponentExtra: { status: 'tox' },
      },
      'test-tackle',
    );
    expect(eventsOf(poisoned.result.events, 'critical-hit').length).toBe(1);

    const healthy = playerAttack(
      { playerAbility: 'merciless' },
      'test-tackle',
    );
    expect(eventsOf(healthy.result.events, 'critical-hit').length).toBe(0);
  });

  it('Mycelium Might ignores breakable target abilities for status moves', () => {
    const battle = createTestBattle({
      playerAbility: 'mycelium-might',
      opponentAbility: 'insomnia',
      playerMoves: ['test-spore'],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-spore'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').status).toBe('slp');

    const control = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'insomnia',
      playerMoves: ['test-spore'],
    });
    const controlResult = resolveTurn(
      control.state,
      { player: move('test-spore'), opponent: pass },
      control.content,
      constantRng(1),
    );
    expect(active(controlResult.state, 'opponent').status).toBeNull();
  });

  it('Mycelium Might makes status moves act last in their priority bracket', () => {
    const slow = createTestBattle({
      playerAbility: 'mycelium-might',
      playerBaseStats: { spe: 200 },
      playerMoves: ['test-swords-dance'],
      opponentMoves: ['test-tackle'],
    });
    const result = resolveTurn(
      slow.state,
      { player: move('test-swords-dance'), opponent: move('test-tackle') },
      slow.content,
      constantRng(1),
    );
    expect(
      eventsOf(result.events, 'move-used').map((event) => event.side),
    ).toEqual(['opponent', 'player']);

    const fast = createTestBattle({
      playerAbility: 'battery',
      playerBaseStats: { spe: 200 },
      playerMoves: ['test-swords-dance'],
      opponentMoves: ['test-tackle'],
    });
    const fastResult = resolveTurn(
      fast.state,
      { player: move('test-swords-dance'), opponent: move('test-tackle') },
      fast.content,
      constantRng(1),
    );
    expect(
      eventsOf(fastResult.events, 'move-used').map((event) => event.side),
    ).toEqual(['player', 'opponent']);
  });

  it('Mold Breaker suppresses the target ability for its moves', () => {
    const suppressed = createTestBattle({
      playerAbility: 'mold-breaker',
      opponentAbility: 'levitate',
      playerMoves: ['test-earthquake'],
    });
    expect(transcriptMessages(suppressed.events)).toContain(
      "Test Player's Mold Breaker!",
    );
    const result = resolveTurn(
      suppressed.state,
      { player: move('test-earthquake'), opponent: pass },
      suppressed.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').hp).toBeLessThan(
      active(result.state, 'opponent').maxHp,
    );
  });

  it('Orichalcum Pulse sets sun and boosts Attack but not Special Attack', () => {
    const battle = createTestBattle({
      playerAbility: 'orichalcum-pulse',
      playerMoves: ['test-tackle'],
    });
    expect(battle.state.field.weather?.kind).toBe('sun');
    expect(abilityActivated(battle.events, 'orichalcum-pulse')).toBe(true);

    const boosted = playerAttack(
      { playerAbility: 'orichalcum-pulse', playerMoves: ['test-tackle'] },
      'test-tackle',
    ).damage!;
    const baseline = playerAttack(
      { playerAbility: 'battery', playerMoves: ['test-tackle'] },
      'test-tackle',
    ).damage!;
    expect(boosted).toBeGreaterThan(baseline);

    const special = makeMove({
      id: 'test-special-normal',
      type: 'normal',
      category: 'special',
      basePower: 60,
    });
    const specialPulse = playerAttack(
      {
        playerAbility: 'orichalcum-pulse',
        playerMoves: ['test-special-normal'],
        moves: [special],
      },
      'test-special-normal',
    ).damage!;
    const specialBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-special-normal'],
        moves: [special],
      },
      'test-special-normal',
    ).damage!;
    expect(specialPulse).toBe(specialBaseline);
  });
});

describe('mind, crit, and accuracy abilities', () => {
  it("Mind's Eye hits Ghosts with Normal moves and blocks accuracy drops", () => {
    const hit = playerAttack(
      {
        playerAbility: 'minds-eye',
        playerTypes: ['normal'],
        opponentTypes: ['ghost'],
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    );
    expect(hit.damage).toBeGreaterThan(0);

    const immune = playerAttack(
      {
        playerAbility: 'battery',
        playerTypes: ['normal'],
        opponentTypes: ['ghost'],
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    );
    expect(immune.damage).toBeUndefined();

    const smokescreen = makeMove({
      id: 'test-smokescreen',
      category: 'status',
      target: 'all-adjacent-foes',
      effect: { kind: 'stat-stage', boosts: { accuracy: -1 } },
    });
    const dropped = createTestBattle({
      playerAbility: 'minds-eye',
      opponentMoves: ['test-smokescreen'],
      moves: [smokescreen],
    });
    const result = resolveTurn(
      dropped.state,
      { player: pass, opponent: move('test-smokescreen') },
      dropped.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').statStages.accuracy).toBe(0);
    expect(abilityActivated(result.events, 'minds-eye')).toBe(true);
  });

  it("Mind's Eye ignores the target's evasion", () => {
    const inaccurate = makeMove({
      id: 'test-inaccurate',
      basePower: 40,
      accuracy: 75,
    });
    const hit = playerAttack(
      {
        playerAbility: 'minds-eye',
        playerMoves: ['test-inaccurate'],
        opponentExtra: { statStages: { evasion: 6 } },
        moves: [inaccurate],
      },
      'test-inaccurate',
      sequenceRng([50, 1, 15]),
    );
    expect(hit.damage).toBeGreaterThan(0);

    const miss = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-inaccurate'],
        opponentExtra: { statStages: { evasion: 6 } },
        moves: [inaccurate],
      },
      'test-inaccurate',
      sequenceRng([50]),
    );
    expect(miss.damage).toBeUndefined();
  });

  it('No Guard makes moves from and against its holder always hit', () => {
    const inaccurate = makeMove({
      id: 'test-inaccurate',
      basePower: 40,
      accuracy: 30,
    });
    const attacker = playerAttack(
      {
        playerAbility: 'no-guard',
        playerMoves: ['test-inaccurate'],
        moves: [inaccurate],
      },
      'test-inaccurate',
      sequenceRng([1, 15]),
    );
    expect(attacker.damage).toBeGreaterThan(0);

    const defender = playerAttack(
      {
        playerAbility: 'battery',
        opponentAbility: 'no-guard',
        playerMoves: ['test-inaccurate'],
        moves: [inaccurate],
      },
      'test-inaccurate',
      sequenceRng([1, 15]),
    );
    expect(defender.damage).toBeGreaterThan(0);

    const control = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-inaccurate'],
        moves: [inaccurate],
      },
      'test-inaccurate',
      sequenceRng([99]),
    );
    expect(control.damage).toBeUndefined();
  });
});

describe('type and form abilities', () => {
  it('Libero changes type once per switch-in', () => {
    const battle = createTestBattle({
      playerAbility: 'libero',
      playerTypes: ['fire'],
      playerMoves: ['test-tackle', 'test-water-gun'],
      opponentMoves: ['test-tackle'],
    });
    const first = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(first.state, 'player').types).toEqual(['normal']);
    expect(abilityActivated(first.events, 'libero')).toBe(true);
    expect(transcriptMessages(first.events)).toContain(
      "Test Player's type changed to Normal!",
    );

    const second = resolveTurn(
      first.state,
      { player: move('test-water-gun'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(second.state, 'player').types).toEqual(['normal']);
    expect(abilityActivated(second.events, 'libero')).toBe(false);
  });

  it('Libero resets after switching out and back in', () => {
    const { content, init } = partyBattle({
      player: [
        {
          abilityId: 'libero',
          types: ['fire'],
          moves: ['test-tackle', 'test-water-gun'],
        },
        { abilityId: 'battery' },
      ],
      opponent: { abilityId: 'battery' },
    });
    const created = createBattle(init, content, constantRng(1));
    const first = resolveTurn(
      created.state,
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(active(first.state, 'player').types).toEqual(['normal']);
    const away = resolveTurn(
      first.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      content,
      constantRng(1),
    );
    const back = resolveTurn(
      away.state,
      { player: { type: 'switch', partyIndex: 0 }, opponent: pass },
      content,
      constantRng(1),
    );
    const changed = resolveTurn(
      back.state,
      { player: move('test-water-gun'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(active(changed.state, 'player').types).toEqual(['water']);
  });

  it('Mimicry takes the terrain type and restores base types', () => {
    const battle = createTestBattle({
      playerAbility: 'mimicry',
      playerTypes: ['normal'],
      playerMoves: ['test-electric-terrain', 'test-misty-terrain'],
    });
    const electric = resolveTurn(
      battle.state,
      { player: move('test-electric-terrain'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(electric.state, 'player').types).toEqual(['electric']);

    const misty = resolveTurn(
      electric.state,
      { player: move('test-misty-terrain'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(misty.state, 'player').types).toEqual(['fairy']);

    misty.state.field.terrain!.turnsRemaining = 1;
    const ended = resolveTurn(
      misty.state,
      { player: pass, opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(ended.state, 'player').types).toEqual(['normal']);
  });

  it('Misty Surge sets Misty Terrain on entry', () => {
    const battle = createTestBattle({ playerAbility: 'misty-surge' });
    expect(battle.state.field.terrain?.kind).toBe('misty');
    expect(abilityActivated(battle.events, 'misty-surge')).toBe(true);
  });

  it('Multitype blocks ability changes', () => {
    const entrainment = makeMove({
      id: 'test-entrainment',
      category: 'status',
      target: 'normal',
      effect: { kind: 'bespoke', handlerId: 'entrainment' },
    });
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'multitype',
      playerMoves: ['test-entrainment'],
      moves: [entrainment],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-entrainment'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').abilityId).toBe('multitype');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
  });

  it('Magnet Pull traps Steel-type opponents', () => {
    const trapped = partyBattle({
      player: [
        { abilityId: 'battery', types: ['steel'] },
        { abilityId: 'battery', types: ['normal'] },
      ],
      opponent: { abilityId: 'magnet-pull' },
    });
    const trappedState = createBattle(
      trapped.init,
      trapped.content,
      constantRng(1),
    ).state;
    const rejected = resolveTurn(
      trappedState,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      trapped.content,
      constantRng(1),
    );
    expect(eventOf(rejected.events, 'action-rejected')?.reason).toBe('trapped');
    expect(rejected.state.player.activeIndex).toBe(0);

    const free = partyBattle({
      player: [
        { abilityId: 'battery', types: ['normal'] },
        { abilityId: 'battery', types: ['normal'] },
      ],
      opponent: { abilityId: 'magnet-pull' },
    });
    const freeState = createBattle(free.init, free.content, constantRng(1))
      .state;
    const switched = resolveTurn(
      freeState,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      free.content,
      constantRng(1),
    );
    expect(eventOf(switched.events, 'action-rejected')).toBeUndefined();
    expect(switched.state.player.activeIndex).toBe(1);
  });
});

describe('Magic Guard and Magician', () => {
  it('Magic Guard blocks weather, status, and ability damage', () => {
    const sand = createTestBattle({
      playerAbility: 'magic-guard',
      playerMoves: ['test-sandstorm'],
    });
    const sandResult = resolveTurn(
      sand.state,
      { player: move('test-sandstorm'), opponent: pass },
      sand.content,
      constantRng(1),
    );
    expect(active(sandResult.state, 'player').hp).toBe(
      active(sandResult.state, 'player').maxHp,
    );

    const sandControl = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-sandstorm'],
    });
    const sandControlResult = resolveTurn(
      sandControl.state,
      { player: move('test-sandstorm'), opponent: pass },
      sandControl.content,
      constantRng(1),
    );
    expect(active(sandControlResult.state, 'player').hp).toBeLessThan(
      active(sandControlResult.state, 'player').maxHp,
    );

    const burned = createTestBattle({
      playerAbility: 'magic-guard',
      playerExtra: { status: 'brn' },
    });
    const burnedResult = resolveTurn(
      burned.state,
      { player: pass, opponent: pass },
      burned.content,
      constantRng(1),
    );
    expect(active(burnedResult.state, 'player').hp).toBe(
      active(burnedResult.state, 'player').maxHp,
    );

    const contact = contactMove();
    const barbs = createTestBattle({
      playerAbility: 'magic-guard',
      opponentAbility: 'iron-barbs',
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const barbsResult = resolveTurn(
      barbs.state,
      { player: move('test-contact'), opponent: pass },
      barbs.content,
      sequenceRng([1, 15]),
    );
    expect(
      eventsOf(barbsResult.events, 'damage').some(
        (event) => event.side === 'player',
      ),
    ).toBe(false);
  });

  it('Magic Guard does not prevent move recoil', () => {
    const result = playerAttack(
      { playerAbility: 'magic-guard', playerMoves: ['test-recoil'] },
      'test-recoil',
    );
    expect(
      eventsOf(result.result.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'recoil',
      ),
    ).toBe(true);
  });

  it('Magician steals a hit target item when the user has none', () => {
    const orb = makeItem({
      id: 'test-orb',
      holdable: true,
      consumable: false,
    });
    const battle = createTestBattle({
      playerAbility: 'magician',
      opponentExtra: { heldItemId: 'test-orb' },
      items: [orb],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'player').heldItemId).toBe('test-orb');
    expect(active(result.state, 'opponent').heldItemId).toBeNull();
  });

  it('Magician leaves an existing item and status moves alone', () => {
    const orb = makeItem({
      id: 'test-orb',
      holdable: true,
      consumable: false,
    });
    const occupied = createTestBattle({
      playerAbility: 'magician',
      playerExtra: { heldItemId: 'test-orb' },
      opponentExtra: { heldItemId: 'test-orb' },
      items: [orb],
    });
    const occupiedResult = resolveTurn(
      occupied.state,
      { player: move('test-tackle'), opponent: pass },
      occupied.content,
      sequenceRng([1, 15]),
    );
    expect(active(occupiedResult.state, 'player').heldItemId).toBe('test-orb');
    expect(active(occupiedResult.state, 'opponent').heldItemId).toBe(
      'test-orb',
    );

    const statusMove = createTestBattle({
      playerAbility: 'magician',
      opponentExtra: { heldItemId: 'test-orb' },
      playerMoves: ['test-swords-dance'],
      items: [orb],
    });
    const statusResult = resolveTurn(
      statusMove.state,
      { player: move('test-swords-dance'), opponent: pass },
      statusMove.content,
      constantRng(1),
    );
    expect(active(statusResult.state, 'opponent').heldItemId).toBe('test-orb');
  });
});

describe('Neutralizing Gas and suppression', () => {
  it('announces and suppresses the opposing ability', () => {
    const battle = createTestBattle({
      playerAbility: 'neutralizing-gas',
      opponentAbility: 'levitate',
      playerMoves: ['test-earthquake'],
    });
    expect(transcriptMessages(battle.events)).toContain(
      "Test Player's Neutralizing Gas!",
    );
    const result = resolveTurn(
      battle.state,
      { player: move('test-earthquake'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').hp).toBeLessThan(
      active(result.state, 'opponent').maxHp,
    );
  });

  it('suppresses normal abilities but leaves cantsuppress abilities active', () => {
    const suppressed = createTestBattle({
      playerAbility: 'neutralizing-gas',
      opponentAbility: 'insomnia',
      playerMoves: ['test-spore'],
    });
    const suppressedResult = resolveTurn(
      suppressed.state,
      { player: move('test-spore'), opponent: pass },
      suppressed.content,
      constantRng(1),
    );
    expect(active(suppressedResult.state, 'opponent').status).toBe('slp');

    const protectedAbility = createTestBattle({
      playerAbility: 'neutralizing-gas',
      opponentAbility: 'comatose',
      playerMoves: ['test-spore'],
    });
    const protectedResult = resolveTurn(
      protectedAbility.state,
      { player: move('test-spore'), opponent: pass },
      protectedAbility.content,
      constantRng(1),
    );
    expect(active(protectedResult.state, 'opponent').status).toBeNull();
  });

  it('restarts suppressed abilities when the gas holder switches out', () => {
    const { content, init } = partyBattle({
      player: [
        { abilityId: 'neutralizing-gas' },
        { abilityId: 'battery' },
      ],
      opponent: { abilityId: 'intimidate' },
    });
    const created = createBattle(init, content, constantRng(1));
    expect(active(created.state, 'player').statStages.atk).toBe(0);
    const switched = resolveTurn(
      created.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      content,
      constantRng(1),
    );
    expect(active(switched.state, 'player').statStages.atk).toBe(-1);
  });

  it('restarts the opposing ability when the gas holder faints', () => {
    const battle = createTestBattle({
      playerAbility: 'drizzle',
      opponentAbility: 'neutralizing-gas',
      opponentHp: 1,
    });
    expect(battle.state.field.weather).toBeNull();
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').hp).toBe(0);
    expect(result.state.field.weather?.kind).toBe('rain');
  });

  it('does not restart an ability protected by Ability Shield when the gas ends', () => {
    const abilityShield = REAL_ITEMS.find(
      (item) => item.id === 'ability-shield',
    )!;
    const battle = createTestBattle({
      playerAbility: 'intimidate',
      opponentAbility: 'neutralizing-gas',
      opponentHp: 1,
      playerExtra: { heldItemId: 'ability-shield' },
      items: [abilityShield],
    });
    expect(active(battle.state, 'player').statStages.atk).toBe(0);
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').hp).toBe(0);
    expect(active(result.state, 'player').statStages.atk).toBe(0);
    expect(abilityActivated(result.events, 'intimidate')).toBe(false);
  });

  it('Mycelium Might suppresses target abilities only for status moves', () => {
    const contact = contactMove();
    const barbs = createTestBattle({
      playerAbility: 'mycelium-might',
      opponentAbility: 'iron-barbs',
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      barbs.state,
      { player: move('test-contact'), opponent: pass },
      barbs.content,
      sequenceRng([1, 15]),
    );
    expect(
      eventsOf(result.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'ability',
      ),
    ).toBe(true);
  });
});
