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
  makeItem,
  makeMon,
  makeMove,
  sequenceRng,
  singleBattle,
} from './support/battle-fixtures';

const ASSIGNED_ABILITY_IDS = [
  'overcoat',
  'pastel-veil',
  'perish-body',
  'pickpocket',
  'poison-heal',
  'poison-point',
  'poison-puppeteer',
  'poison-touch',
  'prankster',
  'prism-armor',
  'propeller-tail',
  'protosynthesis',
  'psychic-surge',
  'punk-rock',
  'pure-power',
  'purifying-salt',
  'quark-drive',
  'queenly-majesty',
  'quick-draw',
  'quick-feet',
  'rain-dish',
  'rattled',
  'reckless',
  'refrigerate',
  'ripen',
  'rivalry',
  'rks-system',
  'rock-head',
  'rocky-payload',
  'rough-skin',
  'sand-force',
  'sand-spit',
  'sand-stream',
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
  itemIds?: readonly string[];
  extraAbilities?: readonly string[];
}

function abilityRecord(id: string) {
  return id === 'battery'
    ? makeAbility(id)
    : makeAbility(id, undefined, id);
}

function realItem(id: string): ItemRecord {
  const item = REAL_ITEMS.find((entry) => entry.id === id);
  if (item === undefined) throw new Error(`No real item "${id}".`);
  return item;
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
  const abilityIds = new Set<string>([
    playerAbilityId,
    opponentAbilityId,
    ...(args.extraAbilities ?? []),
  ]);
  abilityIds.delete('battery');
  const content = buildBattleContent({
    moves: [...STANDARD_MOVES, ...(args.moves ?? [])],
    abilities: [
      ...STANDARD_ABILITIES,
      ...[...abilityIds].map(abilityRecord),
    ],
    items: [
      ...REAL_BALLS,
      ...(args.itemIds ?? []).map(realItem),
      ...(args.items ?? []),
    ],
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
): {
  content: BattleContent;
  state: BattleState;
  events: readonly BattleEvent[];
} {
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

function hasVolatile(
  state: BattleState,
  side: BattleSideId,
  id: string,
): boolean {
  return active(state, side).volatiles.some((volatile) => volatile.id === id);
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

describe('ability-b2 handler registration', () => {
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

describe('weather, terrain, and immunity abilities', () => {
  it('Overcoat blocks sandstorm damage and powder moves', () => {
    const weather = createTestBattle({
      playerAbility: 'overcoat',
      playerMoves: ['test-sandstorm'],
    });
    const weathered = resolveTurn(
      weather.state,
      { player: move('test-sandstorm'), opponent: pass },
      weather.content,
      constantRng(1),
    );
    expect(active(weathered.state, 'player').hp).toBe(
      active(weathered.state, 'player').maxHp,
    );
    expect(active(weathered.state, 'opponent').hp).toBeLessThan(
      active(weathered.state, 'opponent').maxHp,
    );

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-sandstorm'],
    });
    const weatheredBaseline = resolveTurn(
      baseline.state,
      { player: move('test-sandstorm'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    expect(active(weatheredBaseline.state, 'player').hp).toBeLessThan(
      active(weatheredBaseline.state, 'player').maxHp,
    );

    const powder = makeMove({
      id: 'test-powder',
      type: 'grass',
      category: 'status',
      basePower: null,
      accuracy: null,
      flags: ['powder'],
      effect: { kind: 'status', condition: 'par' },
    });
    const immune = opponentAttack(
      {
        playerAbility: 'overcoat',
        opponentMoves: ['test-powder'],
        moves: [powder],
      },
      'test-powder',
      constantRng(1),
    );
    expect(active(immune.state, 'player').status).toBeNull();
    expect(eventOf(immune.events, 'move-immune')?.message).toBe(
      "Test Player's Overcoat!",
    );

    const nonPowder = makeMove({
      id: 'test-sleep-powder',
      type: 'grass',
      category: 'status',
      basePower: null,
      accuracy: null,
      effect: { kind: 'status', condition: 'slp' },
    });
    const affected = opponentAttack(
      {
        playerAbility: 'battery',
        opponentMoves: ['test-sleep-powder'],
        moves: [nonPowder],
      },
      'test-sleep-powder',
      constantRng(1),
    );
    expect(active(affected.state, 'player').status).toBe('slp');
  });

  it('Pastel Veil blocks poison and cures it on entry', () => {
    const blocked = opponentAttack(
      { playerAbility: 'pastel-veil', opponentMoves: ['test-poison'] },
      'test-poison',
      constantRng(1),
    );
    expect(active(blocked.state, 'player').status).toBeNull();
    expect(abilityActivated(blocked.events, 'pastel-veil')).toBe(true);

    const control = opponentAttack(
      { playerAbility: 'battery', opponentMoves: ['test-poison'] },
      'test-poison',
      constantRng(1),
    );
    expect(active(control.state, 'player').status).toBe('psn');

    const cured = createTestBattle({
      playerAbility: 'pastel-veil',
      playerExtra: { status: 'psn' },
    });
    expect(active(cured.state, 'player').status).toBeNull();
    expect(abilityActivated(cured.events, 'pastel-veil')).toBe(true);
  });

  it('Sand Stream sets a sandstorm on entry', () => {
    const battle = createTestBattle({ playerAbility: 'sand-stream' });
    expect(battle.state.field.weather?.kind).toBe('sandstorm');
    expect(abilityActivated(battle.events, 'sand-stream')).toBe(true);
  });

  it('Sand Spit sets a sandstorm when the holder is hit', () => {
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'sand-spit',
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(result.state.field.weather?.kind).toBe('sandstorm');

    const statusBattle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'sand-spit',
      playerMoves: ['test-swords-dance'],
    });
    const statusResult = resolveTurn(
      statusBattle.state,
      { player: move('test-swords-dance'), opponent: pass },
      statusBattle.content,
      constantRng(1),
    );
    expect(statusResult.state.field.weather).toBeNull();

    const koBattle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'sand-spit',
      opponentHp: 1,
    });
    const koResult = resolveTurn(
      koBattle.state,
      { player: move('test-tackle'), opponent: pass },
      koBattle.content,
      sequenceRng([1, 15]),
    );
    expect(koResult.state.field.weather?.kind).toBe('sandstorm');
  });

  it('Sand Force boosts Rock, Ground, and Steel moves in a sandstorm and blocks its damage', () => {
    const boosted = createTestBattle({
      playerAbility: 'sand-force',
      playerMoves: ['test-sandstorm', 'test-rock-slide', 'test-fire-blast'],
    });
    const turnOne = resolveTurn(
      boosted.state,
      { player: move('test-sandstorm'), opponent: pass },
      boosted.content,
      constantRng(1),
    );
    expect(active(turnOne.state, 'player').hp).toBe(
      active(turnOne.state, 'player').maxHp,
    );
    const rock = resolveTurn(
      turnOne.state,
      { player: move('test-rock-slide'), opponent: pass },
      boosted.content,
      sequenceRng([1, 15]),
    );
    const rockDamage = damageTo(rock.events, 'opponent')!;

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-sandstorm', 'test-rock-slide', 'test-fire-blast'],
    });
    const baselineOne = resolveTurn(
      baseline.state,
      { player: move('test-sandstorm'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    const baselineRock = resolveTurn(
      baselineOne.state,
      { player: move('test-rock-slide'), opponent: pass },
      baseline.content,
      sequenceRng([1, 15]),
    );
    const baselineDamage = damageTo(baselineRock.events, 'opponent')!;
    expect(rockDamage).toBeGreaterThan(baselineDamage);

    const fire = resolveTurn(
      rock.state,
      { player: move('test-fire-blast'), opponent: pass },
      boosted.content,
      sequenceRng([1, 15]),
    );
    const fireDamage = damageTo(fire.events, 'opponent')!;
    const baselineFire = resolveTurn(
      baselineRock.state,
      { player: move('test-fire-blast'), opponent: pass },
      baseline.content,
      sequenceRng([1, 15]),
    );
    expect(fireDamage).toBe(damageTo(baselineFire.events, 'opponent'));

    const sunny = createTestBattle({
      playerAbility: 'sand-force',
      playerMoves: ['test-rock-slide'],
    });
    const outsideSand = resolveTurn(
      sunny.state,
      { player: move('test-rock-slide'), opponent: pass },
      sunny.content,
      sequenceRng([1, 15]),
    );
    const sunnyBaseline = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-rock-slide'],
    });
    const outsideBaseline = resolveTurn(
      sunnyBaseline.state,
      { player: move('test-rock-slide'), opponent: pass },
      sunnyBaseline.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(outsideSand.events, 'opponent')).toBe(
      damageTo(outsideBaseline.events, 'opponent'),
    );
  });

  it('Rain Dish restores 1/16 max HP in rain', () => {
    const battle = createTestBattle({
      playerAbility: 'rain-dish',
      playerHp: 100,
      playerMoves: ['test-rain-dance'],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-rain-dance'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').hp).toBe(110);

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerHp: 100,
      playerMoves: ['test-rain-dance'],
    });
    const baselineResult = resolveTurn(
      baseline.state,
      { player: move('test-rain-dance'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    expect(active(baselineResult.state, 'player').hp).toBe(100);
  });

  it('Psychic Surge sets Psychic Terrain on entry', () => {
    const battle = createTestBattle({ playerAbility: 'psychic-surge' });
    expect(battle.state.field.terrain?.kind).toBe('psychic');
    expect(abilityActivated(battle.events, 'psychic-surge')).toBe(true);
  });

  it('Poison Heal converts poison damage into healing', () => {
    const battle = createTestBattle({
      playerAbility: 'poison-heal',
      playerExtra: { status: 'psn' },
      playerHp: 100,
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').hp).toBe(121);

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerExtra: { status: 'psn' },
      playerHp: 100,
    });
    const baselineResult = resolveTurn(
      baseline.state,
      { player: pass, opponent: pass },
      baseline.content,
      constantRng(1),
    );
    expect(active(baselineResult.state, 'player').hp).toBe(79);
  });

  it('Poison Heal does not prevent poisoning', () => {
    const result = opponentAttack(
      { playerAbility: 'poison-heal', opponentMoves: ['test-poison'] },
      'test-poison',
      constantRng(1),
    );
    expect(active(result.state, 'player').status).toBe('psn');
  });
});

describe('contact and reactive abilities', () => {
  it('Rough Skin hurts a contact attacker for one eighth max HP', () => {
    const contact = contactMove();
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'rough-skin',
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

    const nonContact = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'rough-skin',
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
  });

  it('Perish Body puts a perish count on both combatants after contact', () => {
    const contact = contactMove();
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'perish-body',
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-contact'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(hasVolatile(result.state, 'player', 'perish-song')).toBe(true);
    expect(hasVolatile(result.state, 'opponent', 'perish-song')).toBe(true);
    expect(abilityActivated(result.events, 'perish-body')).toBe(true);

    const nonContact = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'perish-body',
      playerMoves: ['test-tackle'],
    });
    const skipped = resolveTurn(
      nonContact.state,
      { player: move('test-tackle'), opponent: pass },
      nonContact.content,
      sequenceRng([1, 15]),
    );
    expect(hasVolatile(skipped.state, 'opponent', 'perish-song')).toBe(false);

    const alreadyCounted = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'perish-body',
      playerMoves: ['test-contact'],
      playerExtra: {
        volatiles: [
          { id: 'perish-song', handlerId: 'perish-song', turnsRemaining: 4 },
        ],
      },
      moves: [contact],
    });
    const noRefresh = resolveTurn(
      alreadyCounted.state,
      { player: move('test-contact'), opponent: pass },
      alreadyCounted.content,
      sequenceRng([1, 15]),
    );
    expect(hasVolatile(noRefresh.state, 'opponent', 'perish-song')).toBe(
      false,
    );
  });

  it('Pickpocket steals the attacker item after a contact hit', () => {
    const contact = contactMove();
    const orb = makeItem({ id: 'test-orb', holdable: true, consumable: false });
    const battle = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'pickpocket',
      playerMoves: ['test-contact'],
      playerExtra: { heldItemId: 'test-orb' },
      moves: [contact],
      items: [orb],
    });
    expect(active(battle.state, 'opponent').heldItemId).toBeNull();
    const result = resolveTurn(
      battle.state,
      { player: move('test-contact'), opponent: pass },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').heldItemId).toBe('test-orb');
    expect(active(result.state, 'player').heldItemId).toBeNull();

    const occupied = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'pickpocket',
      playerMoves: ['test-contact'],
      playerExtra: { heldItemId: 'test-orb' },
      opponentExtra: { heldItemId: 'test-orb' },
      moves: [contact],
      items: [orb],
    });
    const occupiedResult = resolveTurn(
      occupied.state,
      { player: move('test-contact'), opponent: pass },
      occupied.content,
      sequenceRng([1, 15]),
    );
    expect(active(occupiedResult.state, 'opponent').heldItemId).toBe(
      'test-orb',
    );
    expect(active(occupiedResult.state, 'player').heldItemId).toBe('test-orb');

    const nonContact = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'pickpocket',
      playerMoves: ['test-tackle'],
      playerExtra: { heldItemId: 'test-orb' },
      items: [orb],
    });
    const nonContactResult = resolveTurn(
      nonContact.state,
      { player: move('test-tackle'), opponent: pass },
      nonContact.content,
      sequenceRng([1, 15]),
    );
    expect(active(nonContactResult.state, 'opponent').heldItemId).toBeNull();
  });

  it('Poison Point poisons a contact attacker 30% of the time', () => {
    const contact = contactMove();
    const hit = createTestBattle({
      playerAbility: 'poison-point',
      opponentAbility: 'battery',
      opponentMoves: ['test-contact'],
      moves: [contact],
    });
    const poisoned = resolveTurn(
      hit.state,
      { player: pass, opponent: move('test-contact') },
      hit.content,
      sequenceRng([1, 15, 0]),
    );
    expect(active(poisoned.state, 'opponent').status).toBe('psn');

    const miss = createTestBattle({
      playerAbility: 'poison-point',
      opponentAbility: 'battery',
      opponentMoves: ['test-contact'],
      moves: [contact],
    });
    const notPoisoned = resolveTurn(
      miss.state,
      { player: pass, opponent: move('test-contact') },
      miss.content,
      sequenceRng([1, 15, 99]),
    );
    expect(active(notPoisoned.state, 'opponent').status).toBeNull();

    const nonContact = createTestBattle({
      playerAbility: 'poison-point',
      opponentAbility: 'battery',
      opponentMoves: ['test-tackle'],
    });
    const untouched = resolveTurn(
      nonContact.state,
      { player: pass, opponent: move('test-tackle') },
      nonContact.content,
      sequenceRng([1, 15]),
    );
    expect(active(untouched.state, 'opponent').status).toBeNull();
  });

  it('Poison Touch poisons a contact target 30% of the time', () => {
    const contact = contactMove();
    const hit = createTestBattle({
      playerAbility: 'poison-touch',
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const poisoned = resolveTurn(
      hit.state,
      { player: move('test-contact'), opponent: pass },
      hit.content,
      sequenceRng([1, 15, 0]),
    );
    expect(active(poisoned.state, 'opponent').status).toBe('psn');

    const miss = createTestBattle({
      playerAbility: 'poison-touch',
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const notPoisoned = resolveTurn(
      miss.state,
      { player: move('test-contact'), opponent: pass },
      miss.content,
      sequenceRng([1, 15, 99]),
    );
    expect(active(notPoisoned.state, 'opponent').status).toBeNull();

    const shieldDust = createTestBattle({
      playerAbility: 'poison-touch',
      opponentAbility: 'shield-dust',
      playerMoves: ['test-contact'],
      moves: [contact],
    });
    const shielded = resolveTurn(
      shieldDust.state,
      { player: move('test-contact'), opponent: pass },
      shieldDust.content,
      sequenceRng([1, 15, 0]),
    );
    expect(active(shielded.state, 'opponent').status).toBeNull();

    const cloak = makeItem({
      id: 'covert-cloak',
      holdable: true,
      consumable: false,
    });
    const cloaked = createTestBattle({
      playerAbility: 'poison-touch',
      opponentExtra: { heldItemId: 'covert-cloak' },
      playerMoves: ['test-contact'],
      moves: [contact],
      items: [cloak],
    });
    const blocked = resolveTurn(
      cloaked.state,
      { player: move('test-contact'), opponent: pass },
      cloaked.content,
      sequenceRng([1, 15, 0]),
    );
    expect(active(blocked.state, 'opponent').status).toBeNull();
  });

  it('Rattled raises Speed when hit by Bug, Dark, or Ghost moves and when Intimidated', () => {
    const dark = makeMove({
      id: 'test-dark',
      type: 'dark',
      basePower: 40,
    });
    const hit = opponentAttack(
      {
        playerAbility: 'rattled',
        opponentMoves: ['test-dark'],
        moves: [dark],
      },
      'test-dark',
    );
    expect(active(hit.state, 'player').statStages.spe).toBe(1);
    expect(abilityActivated(hit.events, 'rattled')).toBe(true);

    const normal = opponentAttack(
      { playerAbility: 'rattled' },
      'test-tackle',
    );
    expect(active(normal.state, 'player').statStages.spe).toBe(0);

    const intimidated = createTestBattle({
      playerAbility: 'rattled',
      opponentAbility: 'intimidate',
    });
    expect(active(intimidated.state, 'player').statStages.atk).toBe(-1);
    expect(active(intimidated.state, 'player').statStages.spe).toBe(1);
    expect(abilityActivated(intimidated.events, 'rattled')).toBe(true);
  });

  it('Prism Armor reduces super-effective damage by 25%', () => {
    const superEffective = opponentAttack(
      {
        playerAbility: 'prism-armor',
        playerTypes: ['fire'],
        opponentMoves: ['test-water-gun'],
      },
      'test-water-gun',
    );
    const baseline = opponentAttack(
      {
        playerAbility: 'battery',
        playerTypes: ['fire'],
        opponentMoves: ['test-water-gun'],
      },
      'test-water-gun',
    );
    expect(damageTo(superEffective.events, 'player')).toBeLessThan(
      damageTo(baseline.events, 'player')!,
    );

    const neutral = opponentAttack(
      {
        playerAbility: 'prism-armor',
        playerTypes: ['fire'],
        opponentMoves: ['test-tackle'],
      },
      'test-tackle',
    );
    const neutralBaseline = opponentAttack(
      {
        playerAbility: 'battery',
        playerTypes: ['fire'],
        opponentMoves: ['test-tackle'],
      },
      'test-tackle',
    );
    expect(damageTo(neutral.events, 'player')).toBe(
      damageTo(neutralBaseline.events, 'player'),
    );
  });
});

describe('damage and stat abilities', () => {
  it('Pure Power doubles physical Attack but not Special Attack', () => {
    const physical = playerAttack(
      { playerAbility: 'pure-power' },
      'test-tackle',
    ).damage!;
    const physicalBaseline = playerAttack(
      { playerAbility: 'battery' },
      'test-tackle',
    ).damage!;
    expect(physical).toBeGreaterThan(physicalBaseline);

    const special = playerAttack(
      { playerAbility: 'pure-power', playerMoves: ['test-water-gun'] },
      'test-water-gun',
    ).damage!;
    const specialBaseline = playerAttack(
      { playerAbility: 'battery', playerMoves: ['test-water-gun'] },
      'test-water-gun',
    ).damage!;
    expect(special).toBe(specialBaseline);
  });

  it('Punk Rock boosts and reduces sound moves but leaves other moves alone', () => {
    const sound = makeMove({
      id: 'test-sound',
      type: 'normal',
      category: 'special',
      basePower: 40,
      flags: ['sound'],
    });
    const boosted = playerAttack(
      {
        playerAbility: 'punk-rock',
        playerMoves: ['test-sound'],
        moves: [sound],
      },
      'test-sound',
    ).damage!;
    const boostedBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-sound'],
        moves: [sound],
      },
      'test-sound',
    ).damage!;
    expect(boosted).toBeGreaterThan(boostedBaseline);

    const reduced = opponentAttack(
      {
        playerAbility: 'punk-rock',
        opponentMoves: ['test-sound'],
        moves: [sound],
      },
      'test-sound',
    );
    const reducedBaseline = opponentAttack(
      {
        playerAbility: 'battery',
        opponentMoves: ['test-sound'],
        moves: [sound],
      },
      'test-sound',
    );
    expect(damageTo(reduced.events, 'player')).toBeLessThan(
      damageTo(reducedBaseline.events, 'player')!,
    );

    const plain = playerAttack(
      {
        playerAbility: 'punk-rock',
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    const plainBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    expect(plain).toBe(plainBaseline);
  });

  it('Reckless boosts recoil and crash moves but not other moves', () => {
    const recoil = playerAttack(
      {
        playerAbility: 'reckless',
        playerMoves: ['test-recoil'],
      },
      'test-recoil',
    ).damage!;
    const recoilBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-recoil'],
      },
      'test-recoil',
    ).damage!;
    expect(recoil).toBeGreaterThan(recoilBaseline);

    const crash = makeMove({
      id: 'high-jump-kick',
      type: 'fighting',
      basePower: 100,
    });
    const crashBoosted = playerAttack(
      {
        playerAbility: 'reckless',
        playerMoves: ['high-jump-kick'],
        moves: [crash],
      },
      'high-jump-kick',
    ).damage!;
    const crashBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['high-jump-kick'],
        moves: [crash],
      },
      'high-jump-kick',
    ).damage!;
    expect(crashBoosted).toBeGreaterThan(crashBaseline);

    const plain = playerAttack(
      { playerAbility: 'reckless' },
      'test-tackle',
    ).damage!;
    const plainBaseline = playerAttack(
      { playerAbility: 'battery' },
      'test-tackle',
    ).damage!;
    expect(plain).toBe(plainBaseline);
  });

  it('Refrigerate turns Normal moves Ice and boosts them', () => {
    const ghostHit = playerAttack(
      {
        playerAbility: 'refrigerate',
        playerTypes: ['water'],
        opponentTypes: ['ghost'],
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    );
    expect(ghostHit.damage).toBeGreaterThan(0);
    const ghostBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerTypes: ['water'],
        opponentTypes: ['ghost'],
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    );
    expect(ghostBaseline.damage).toBeUndefined();

    const boosted = playerAttack(
      {
        playerAbility: 'refrigerate',
        playerTypes: ['water'],
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    ).damage!;
    const boostedBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerTypes: ['water'],
        playerMoves: ['test-tackle'],
      },
      'test-tackle',
    ).damage!;
    expect(boosted).toBeGreaterThan(boostedBaseline);

    const judgment = makeMove({
      id: 'judgment',
      type: 'normal',
      category: 'special',
      basePower: 40,
    });
    const excluded = playerAttack(
      {
        playerAbility: 'refrigerate',
        playerTypes: ['water'],
        opponentTypes: ['ghost'],
        playerMoves: ['judgment'],
        moves: [judgment],
      },
      'judgment',
    );
    expect(excluded.damage).toBeUndefined();
  });

  it('Rivalry boosts same-gender damage and weakens opposite-gender damage', () => {
    const same = playerAttack(
      {
        playerAbility: 'rivalry',
        playerExtra: { gender: 'male' },
        opponentExtra: { gender: 'male' },
      },
      'test-tackle',
    ).damage!;
    const sameBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerExtra: { gender: 'male' },
        opponentExtra: { gender: 'male' },
      },
      'test-tackle',
    ).damage!;
    expect(same).toBeGreaterThan(sameBaseline);

    const opposite = playerAttack(
      {
        playerAbility: 'rivalry',
        playerExtra: { gender: 'male' },
        opponentExtra: { gender: 'female' },
      },
      'test-tackle',
    ).damage!;
    const oppositeBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerExtra: { gender: 'male' },
        opponentExtra: { gender: 'female' },
      },
      'test-tackle',
    ).damage!;
    expect(opposite).toBeLessThan(oppositeBaseline);

    const unknown = playerAttack(
      {
        playerAbility: 'rivalry',
        playerExtra: { gender: 'genderless' },
        opponentExtra: { gender: 'male' },
      },
      'test-tackle',
    ).damage!;
    const unknownBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerExtra: { gender: 'genderless' },
        opponentExtra: { gender: 'male' },
      },
      'test-tackle',
    ).damage!;
    expect(unknown).toBe(unknownBaseline);
  });

  it('Rocky Payload boosts Rock moves only', () => {
    const rock = playerAttack(
      {
        playerAbility: 'rocky-payload',
        playerMoves: ['test-rock-slide'],
      },
      'test-rock-slide',
    ).damage!;
    const rockBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-rock-slide'],
      },
      'test-rock-slide',
    ).damage!;
    expect(rock).toBeGreaterThan(rockBaseline);

    const plain = playerAttack(
      {
        playerAbility: 'rocky-payload',
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    const plainBaseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-water-gun'],
      },
      'test-water-gun',
    ).damage!;
    expect(plain).toBe(plainBaseline);
  });

  it('Purifying Salt halves Ghost damage and blocks status conditions', () => {
    const ghost = makeMove({
      id: 'test-shadow',
      type: 'ghost',
      basePower: 40,
    });
    const halved = opponentAttack(
      {
        playerAbility: 'purifying-salt',
        playerTypes: ['water'],
        opponentMoves: ['test-shadow'],
        moves: [ghost],
      },
      'test-shadow',
    );
    const baseline = opponentAttack(
      {
        playerAbility: 'battery',
        playerTypes: ['water'],
        opponentMoves: ['test-shadow'],
        moves: [ghost],
      },
      'test-shadow',
    );
    expect(damageTo(halved.events, 'player')).toBeLessThan(
      damageTo(baseline.events, 'player')!,
    );

    for (const attackMove of ['test-poison', 'test-will-o-wisp'] as const) {
      const blocked = opponentAttack(
        {
          playerAbility: 'purifying-salt',
          opponentMoves: [attackMove],
        },
        attackMove,
        constantRng(1),
      );
      expect(active(blocked.state, 'player').status, attackMove).toBeNull();
    }
  });
});

describe('priority, speed, and targeting abilities', () => {
  it('Prankster raises status move priority but fails against Dark types', () => {
    const fast = createTestBattle({
      playerAbility: 'prankster',
      playerBaseStats: { spe: 50 },
      opponentBaseStats: { spe: 200 },
      playerMoves: ['test-swords-dance'],
      opponentMoves: ['test-tackle'],
    });
    const result = resolveTurn(
      fast.state,
      { player: move('test-swords-dance'), opponent: move('test-tackle') },
      fast.content,
      constantRng(1),
    );
    expect(
      eventsOf(result.events, 'move-used').map((event) => event.side),
    ).toEqual(['player', 'opponent']);

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerBaseStats: { spe: 50 },
      opponentBaseStats: { spe: 200 },
      playerMoves: ['test-swords-dance'],
      opponentMoves: ['test-tackle'],
    });
    const baselineResult = resolveTurn(
      baseline.state,
      { player: move('test-swords-dance'), opponent: move('test-tackle') },
      baseline.content,
      constantRng(1),
    );
    expect(
      eventsOf(baselineResult.events, 'move-used').map((event) => event.side),
    ).toEqual(['opponent', 'player']);

    const damaging = createTestBattle({
      playerAbility: 'prankster',
      playerBaseStats: { spe: 50 },
      opponentBaseStats: { spe: 200 },
      opponentMoves: ['test-tackle'],
    });
    const damagingResult = resolveTurn(
      damaging.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      damaging.content,
      constantRng(1),
    );
    expect(
      eventsOf(damagingResult.events, 'move-used').map((event) => event.side),
    ).toEqual(['opponent', 'player']);

    const dark = createTestBattle({
      playerAbility: 'prankster',
      opponentTypes: ['dark'],
      playerMoves: ['test-poison'],
    });
    const darkResult = resolveTurn(
      dark.state,
      { player: move('test-poison'), opponent: pass },
      dark.content,
      constantRng(1),
    );
    expect(active(darkResult.state, 'opponent').status).toBeNull();
    expect(eventOf(darkResult.events, 'move-immune')).toBeDefined();

    const normal = createTestBattle({
      playerAbility: 'prankster',
      playerMoves: ['test-poison'],
    });
    const normalResult = resolveTurn(
      normal.state,
      { player: move('test-poison'), opponent: pass },
      normal.content,
      constantRng(1),
    );
    expect(active(normalResult.state, 'opponent').status).toBe('psn');
  });

  it('Queenly Majesty blocks positive-priority moves aimed at the holder', () => {
    const blocked = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'queenly-majesty',
      playerMoves: ['test-quick'],
    });
    const result = resolveTurn(
      blocked.state,
      { player: move('test-quick'), opponent: pass },
      blocked.content,
      constantRng(1),
    );
    expect(eventOf(result.events, 'move-failed')?.message).toBe(
      "Test Opponent's Queenly Majesty!",
    );
    expect(active(result.state, 'opponent').hp).toBe(
      active(result.state, 'opponent').maxHp,
    );

    const control = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-quick'],
    });
    const controlResult = resolveTurn(
      control.state,
      { player: move('test-quick'), opponent: pass },
      control.content,
      constantRng(1),
    );
    expect(active(controlResult.state, 'opponent').hp).toBeLessThan(
      active(controlResult.state, 'opponent').maxHp,
    );

    const normalPriority = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'queenly-majesty',
    });
    const normalResult = resolveTurn(
      normalPriority.state,
      { player: move('test-tackle'), opponent: pass },
      normalPriority.content,
      sequenceRng([1, 15]),
    );
    expect(active(normalResult.state, 'opponent').hp).toBeLessThan(
      active(normalResult.state, 'opponent').maxHp,
    );
  });

  it('Quick Draw moves first in the priority bracket 30% of the time', () => {
    const quick = createTestBattle({
      playerAbility: 'quick-draw',
      playerBaseStats: { spe: 50 },
      opponentBaseStats: { spe: 200 },
    });
    const result = resolveTurn(
      quick.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      quick.content,
      constantRng(0),
    );
    expect(
      eventsOf(result.events, 'move-used').map((event) => event.side),
    ).toEqual(['player', 'opponent']);
    expect(abilityActivated(result.events, 'quick-draw')).toBe(true);

    const failed = createTestBattle({
      playerAbility: 'quick-draw',
      playerBaseStats: { spe: 50 },
      opponentBaseStats: { spe: 200 },
    });
    const failedResult = resolveTurn(
      failed.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      failed.content,
      constantRng(99),
    );
    expect(
      eventsOf(failedResult.events, 'move-used').map((event) => event.side),
    ).toEqual(['opponent', 'player']);

    const status = createTestBattle({
      playerAbility: 'quick-draw',
      playerBaseStats: { spe: 50 },
      opponentBaseStats: { spe: 200 },
      playerMoves: ['test-swords-dance'],
    });
    const statusResult = resolveTurn(
      status.state,
      { player: move('test-swords-dance'), opponent: move('test-tackle') },
      status.content,
      constantRng(0),
    );
    expect(
      eventsOf(statusResult.events, 'move-used').map((event) => event.side),
    ).toEqual(['opponent', 'player']);
  });

  it('Quick Feet raises Speed while statused and ignores paralysis', () => {
    const burned = createTestBattle({
      playerAbility: 'quick-feet',
      playerBaseStats: { spe: 100 },
      opponentBaseStats: { spe: 120 },
      playerExtra: { status: 'brn' },
    });
    const burnedResult = resolveTurn(
      burned.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      burned.content,
      constantRng(1),
    );
    expect(
      eventsOf(burnedResult.events, 'move-used').map((event) => event.side),
    ).toEqual(['player', 'opponent']);

    const burnedBaseline = createTestBattle({
      playerAbility: 'battery',
      playerBaseStats: { spe: 100 },
      opponentBaseStats: { spe: 120 },
      playerExtra: { status: 'brn' },
    });
    const burnedBaselineResult = resolveTurn(
      burnedBaseline.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      burnedBaseline.content,
      constantRng(1),
    );
    expect(
      eventsOf(burnedBaselineResult.events, 'move-used').map(
        (event) => event.side,
      ),
    ).toEqual(['opponent', 'player']);

    const paralyzed = createTestBattle({
      playerAbility: 'quick-feet',
      playerBaseStats: { spe: 100 },
      opponentBaseStats: { spe: 120 },
      playerExtra: { status: 'par' },
    });
    const paralyzedResult = resolveTurn(
      paralyzed.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      paralyzed.content,
      constantRng(99),
    );
    expect(
      eventsOf(paralyzedResult.events, 'move-used').map((event) => event.side),
    ).toEqual(['player', 'opponent']);

    const healthy = createTestBattle({
      playerAbility: 'quick-feet',
      playerBaseStats: { spe: 100 },
      opponentBaseStats: { spe: 120 },
    });
    const healthyResult = resolveTurn(
      healthy.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      healthy.content,
      constantRng(1),
    );
    expect(
      eventsOf(healthyResult.events, 'move-used').map((event) => event.side),
    ).toEqual(['opponent', 'player']);
  });

  it('Propeller Tail moves still resolve and do not bypass absorption', () => {
    const hit = playerAttack(
      { playerAbility: 'propeller-tail' },
      'test-tackle',
    );
    expect(hit.damage).toBeGreaterThan(0);

    const absorbed = playerAttack(
      {
        playerAbility: 'propeller-tail',
        opponentAbility: 'lightning-rod',
        playerMoves: ['test-electric-blast'],
      },
      'test-electric-blast',
    );
    expect(absorbed.damage).toBeUndefined();
    expect(active(absorbed.result.state, 'opponent').hp).toBe(
      active(absorbed.result.state, 'opponent').maxHp,
    );
  });
});

describe('status, paradox, berry, and type abilities', () => {
  it('Poison Puppeteer confuses a target poisoned by its move', () => {
    const battle = createTestBattle({
      playerAbility: 'poison-puppeteer',
      playerMoves: ['test-poison'],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-poison'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'opponent').status).toBe('psn');
    expect(hasVolatile(result.state, 'opponent', 'confusion')).toBe(true);

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerMoves: ['test-poison'],
    });
    const baselineResult = resolveTurn(
      baseline.state,
      { player: move('test-poison'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    expect(active(baselineResult.state, 'opponent').status).toBe('psn');
    expect(hasVolatile(baselineResult.state, 'opponent', 'confusion')).toBe(
      false,
    );

    const alreadyPoisoned = createTestBattle({
      playerAbility: 'poison-puppeteer',
      playerMoves: ['test-poison'],
      opponentExtra: { status: 'psn' },
    });
    const alreadyResult = resolveTurn(
      alreadyPoisoned.state,
      { player: move('test-poison'), opponent: pass },
      alreadyPoisoned.content,
      constantRng(1),
    );
    expect(
      hasVolatile(alreadyResult.state, 'opponent', 'confusion'),
    ).toBe(false);
  });

  it('Protosynthesis activates in sun and boosts the highest stat', () => {
    const sunny = createTestBattle({
      playerAbility: 'protosynthesis',
      playerBaseStats: { atk: 200 },
      playerMoves: ['test-sunny-day', 'test-tackle'],
    });
    const turnOne = resolveTurn(
      sunny.state,
      { player: move('test-sunny-day'), opponent: pass },
      sunny.content,
      constantRng(1),
    );
    expect(hasVolatile(turnOne.state, 'player', 'protosynthesis')).toBe(true);
    expect(abilityActivated(turnOne.events, 'protosynthesis')).toBe(true);
    const boosted = resolveTurn(
      turnOne.state,
      { player: move('test-tackle'), opponent: pass },
      sunny.content,
      sequenceRng([1, 15]),
    );

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerBaseStats: { atk: 200 },
      playerMoves: ['test-sunny-day', 'test-tackle'],
    });
    const baselineOne = resolveTurn(
      baseline.state,
      { player: move('test-sunny-day'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    const baselineAttack = resolveTurn(
      baselineOne.state,
      { player: move('test-tackle'), opponent: pass },
      baseline.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(boosted.events, 'opponent')).toBeGreaterThan(
      damageTo(baselineAttack.events, 'opponent')!,
    );

    const booster = createTestBattle({
      playerAbility: 'protosynthesis',
      playerBaseStats: { spd: 200 },
      playerExtra: { heldItemId: 'booster-energy' },
      itemIds: ['booster-energy'],
      opponentMoves: ['test-water-gun'],
    });
    expect(hasVolatile(booster.state, 'player', 'protosynthesis')).toBe(true);
    expect(active(booster.state, 'player').heldItemId).toBeNull();
    const boostedSpd = resolveTurn(
      booster.state,
      { player: pass, opponent: move('test-water-gun') },
      booster.content,
      sequenceRng([1, 15]),
    );
    const baselineBooster = createTestBattle({
      playerAbility: 'battery',
      playerBaseStats: { spd: 200 },
      playerExtra: { heldItemId: 'booster-energy' },
      itemIds: ['booster-energy'],
      opponentMoves: ['test-water-gun'],
    });
    const baselineSpd = resolveTurn(
      baselineBooster.state,
      { player: pass, opponent: move('test-water-gun') },
      baselineBooster.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(boostedSpd.events, 'player')).toBeLessThan(
      damageTo(baselineSpd.events, 'player')!,
    );
  });

  it('Protosynthesis boosts Speed when Speed is the highest stat and ends with the sun', () => {
    const speed = createTestBattle({
      playerAbility: 'protosynthesis',
      playerBaseStats: { spe: 200 },
      opponentBaseStats: { spe: 250 },
      playerMoves: ['test-sunny-day', 'test-tackle'],
      opponentMoves: ['test-tackle'],
    });
    const turnOne = resolveTurn(
      speed.state,
      { player: move('test-sunny-day'), opponent: pass },
      speed.content,
      constantRng(1),
    );
    const fast = resolveTurn(
      turnOne.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      speed.content,
      constantRng(1),
    );
    expect(eventsOf(fast.events, 'move-used').map((event) => event.side)).toEqual(
      ['player', 'opponent'],
    );

    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerBaseStats: { spe: 200 },
      opponentBaseStats: { spe: 250 },
      playerMoves: ['test-sunny-day', 'test-tackle'],
      opponentMoves: ['test-tackle'],
    });
    const baselineOne = resolveTurn(
      baseline.state,
      { player: move('test-sunny-day'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    const slow = resolveTurn(
      baselineOne.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      baseline.content,
      constantRng(1),
    );
    expect(
      eventsOf(slow.events, 'move-used').map((event) => event.side),
    ).toEqual(['opponent', 'player']);

    const ending = resolveTurn(
      turnOne.state,
      { player: pass, opponent: pass },
      speed.content,
      constantRng(1),
    );
    ending.state.field.weather!.turnsRemaining = 1;
    const ended = resolveTurn(
      ending.state,
      { player: pass, opponent: pass },
      speed.content,
      constantRng(1),
    );
    expect(ended.state.field.weather).toBeNull();
    expect(hasVolatile(ended.state, 'player', 'protosynthesis')).toBe(false);

    const booster = createTestBattle({
      playerAbility: 'protosynthesis',
      playerBaseStats: { spe: 200 },
      playerExtra: { heldItemId: 'booster-energy' },
      itemIds: ['booster-energy'],
      playerMoves: ['test-sunny-day'],
    });
    const boosterSun = resolveTurn(
      booster.state,
      { player: move('test-sunny-day'), opponent: pass },
      booster.content,
      constantRng(1),
    );
    boosterSun.state.field.weather!.turnsRemaining = 1;
    const boosterEnded = resolveTurn(
      boosterSun.state,
      { player: pass, opponent: pass },
      booster.content,
      constantRng(1),
    );
    expect(boosterEnded.state.field.weather).toBeNull();
    expect(
      hasVolatile(boosterEnded.state, 'player', 'protosynthesis'),
    ).toBe(true);
  });

  it('Quark Drive activates in Electric Terrain and from Booster Energy', () => {
    const terrain = createTestBattle({
      playerAbility: 'quark-drive',
      playerBaseStats: { atk: 200 },
      playerMoves: ['test-electric-terrain', 'test-tackle'],
    });
    const turnOne = resolveTurn(
      terrain.state,
      { player: move('test-electric-terrain'), opponent: pass },
      terrain.content,
      constantRng(1),
    );
    expect(hasVolatile(turnOne.state, 'player', 'quarkdrive')).toBe(true);
    expect(abilityActivated(turnOne.events, 'quark-drive')).toBe(true);
    const boosted = resolveTurn(
      turnOne.state,
      { player: move('test-tackle'), opponent: pass },
      terrain.content,
      sequenceRng([1, 15]),
    );
    const baseline = createTestBattle({
      playerAbility: 'battery',
      playerBaseStats: { atk: 200 },
      playerMoves: ['test-electric-terrain', 'test-tackle'],
    });
    const baselineOne = resolveTurn(
      baseline.state,
      { player: move('test-electric-terrain'), opponent: pass },
      baseline.content,
      constantRng(1),
    );
    const baselineAttack = resolveTurn(
      baselineOne.state,
      { player: move('test-tackle'), opponent: pass },
      baseline.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(boosted.events, 'opponent')).toBeGreaterThan(
      damageTo(baselineAttack.events, 'opponent')!,
    );

    const booster = createTestBattle({
      playerAbility: 'quark-drive',
      playerExtra: { heldItemId: 'booster-energy' },
      itemIds: ['booster-energy'],
    });
    expect(hasVolatile(booster.state, 'player', 'quarkdrive')).toBe(true);
    expect(active(booster.state, 'player').heldItemId).toBeNull();

    const ending = resolveTurn(
      turnOne.state,
      { player: pass, opponent: pass },
      terrain.content,
      constantRng(1),
    );
    ending.state.field.terrain!.turnsRemaining = 1;
    const ended = resolveTurn(
      ending.state,
      { player: pass, opponent: pass },
      terrain.content,
      constantRng(1),
    );
    expect(ended.state.field.terrain).toBeNull();
    expect(hasVolatile(ended.state, 'player', 'quarkdrive')).toBe(false);
  });

  it('Ripen doubles Berry healing, stat boosts, and resistance', () => {
    const healed = opponentAttack(
      {
        playerAbility: 'ripen',
        playerExtra: { heldItemId: 'oran-berry' },
        itemIds: ['oran-berry'],
        playerHp: 100,
      },
      'test-tackle',
    );
    const healedBaseline = opponentAttack(
      {
        playerAbility: 'battery',
        playerExtra: { heldItemId: 'oran-berry' },
        itemIds: ['oran-berry'],
        playerHp: 100,
      },
      'test-tackle',
    );
    expect(active(healed.state, 'player').hp).toBe(
      active(healedBaseline.state, 'player').hp + 10,
    );
    expect(active(healed.state, 'player').heldItemId).toBeNull();

    const stat = createTestBattle({
      playerAbility: 'ripen',
      playerExtra: { heldItemId: 'apicot-berry' },
      itemIds: ['apicot-berry'],
      playerHp: 30,
    });
    const statBaseline = createTestBattle({
      playerAbility: 'battery',
      playerExtra: { heldItemId: 'apicot-berry' },
      itemIds: ['apicot-berry'],
      playerHp: 30,
    });
    expect(active(stat.state, 'player').statStages.spd).toBe(2);
    expect(active(statBaseline.state, 'player').statStages.spd).toBe(1);

    const resisted = opponentAttack(
      {
        playerAbility: 'ripen',
        playerTypes: ['normal'],
        playerExtra: { heldItemId: 'chilan-berry' },
        itemIds: ['chilan-berry'],
      },
      'test-tackle',
    );
    const resistedBaseline = opponentAttack(
      {
        playerAbility: 'battery',
        playerTypes: ['normal'],
        playerExtra: { heldItemId: 'chilan-berry' },
        itemIds: ['chilan-berry'],
      },
      'test-tackle',
    );
    expect(damageTo(resisted.events, 'player')).toBeLessThan(
      damageTo(resistedBaseline.events, 'player')!,
    );

    const leftovers = createTestBattle({
      playerAbility: 'ripen',
      playerExtra: { heldItemId: 'leftovers' },
      itemIds: ['leftovers'],
      playerHp: 100,
    });
    const leftoversResult = resolveTurn(
      leftovers.state,
      { player: pass, opponent: pass },
      leftovers.content,
      constantRng(1),
    );
    expect(active(leftoversResult.state, 'player').hp).toBe(110);
  });

  it('RKS System takes its type from the held Memory', () => {
    const memory = createTestBattle({
      playerAbility: 'rks-system',
      playerTypes: ['normal'],
      playerExtra: { heldItemId: 'bug-memory' },
      itemIds: ['bug-memory', 'fire-memory'],
    });
    expect(active(memory.state, 'player').types).toEqual(['bug']);

    const noMemory = createTestBattle({
      playerAbility: 'rks-system',
      playerTypes: ['fire'],
    });
    expect(active(noMemory.state, 'player').types).toEqual(['normal']);

    active(memory.state, 'player').heldItemId = 'fire-memory';
    const changed = resolveTurn(
      memory.state,
      { player: pass, opponent: pass },
      memory.content,
      constantRng(1),
    );
    expect(active(changed.state, 'player').types).toEqual(['fire']);

    active(changed.state, 'player').heldItemId = null;
    const lost = resolveTurn(
      changed.state,
      { player: pass, opponent: pass },
      memory.content,
      constantRng(1),
    );
    expect(active(lost.state, 'player').types).toEqual(['normal']);
  });
});

describe('Rock Head', () => {
  it('prevents move recoil but not Struggle recoil', () => {
    const recoil = playerAttack(
      {
        playerAbility: 'rock-head',
        playerMoves: ['test-recoil'],
      },
      'test-recoil',
    );
    expect(
      eventsOf(recoil.result.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'recoil',
      ),
    ).toBe(false);

    const baseline = playerAttack(
      {
        playerAbility: 'battery',
        playerMoves: ['test-recoil'],
      },
      'test-recoil',
    );
    expect(
      eventsOf(baseline.result.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'recoil',
      ),
    ).toBe(true);

    const onePp = makeMove({ id: 'test-one-pp', basePower: 40, pp: 1 });
    const struggle = createTestBattle({
      playerAbility: 'rock-head',
      playerMoves: ['test-one-pp'],
      moves: [onePp],
    });
    const spent = resolveTurn(
      struggle.state,
      { player: move('test-one-pp'), opponent: pass },
      struggle.content,
      sequenceRng([1, 15]),
    );
    const result = resolveTurn(
      spent.state,
      { player: move('struggle'), opponent: pass },
      struggle.content,
      sequenceRng([1, 15]),
    );
    expect(
      eventsOf(result.events, 'damage').some(
        (event) => event.side === 'player' && event.source === 'recoil',
      ),
    ).toBe(true);
  });
});

describe('ability-b2 Showdown edge cases', () => {
  it('Pickpocket is suppressed by Sheer Force when a secondary exists', () => {
    const contactSecondary = makeMove({
      id: 'test-contact-burn',
      basePower: 40,
      flags: ['contact'],
      effect: { kind: 'secondary', secondary: { chance: 100, status: 'brn' } },
    });
    const orb = makeItem({ id: 'test-orb', holdable: true, consumable: false });
    const sheer = createTestBattle({
      playerAbility: 'sheer-force',
      opponentAbility: 'pickpocket',
      playerMoves: ['test-contact-burn'],
      playerExtra: { heldItemId: 'test-orb' },
      moves: [contactSecondary],
      items: [orb],
    });
    const sheerResult = resolveTurn(
      sheer.state,
      { player: move('test-contact-burn'), opponent: pass },
      sheer.content,
      sequenceRng([1, 15]),
    );
    expect(active(sheerResult.state, 'opponent').heldItemId).toBeNull();
    expect(active(sheerResult.state, 'player').heldItemId).toBe('test-orb');

    const plain = createTestBattle({
      playerAbility: 'battery',
      opponentAbility: 'pickpocket',
      playerMoves: ['test-contact-burn'],
      playerExtra: { heldItemId: 'test-orb' },
      moves: [contactSecondary],
      items: [orb],
    });
    const plainResult = resolveTurn(
      plain.state,
      { player: move('test-contact-burn'), opponent: pass },
      plain.content,
      sequenceRng([1, 15, 0]),
    );
    expect(active(plainResult.state, 'opponent').heldItemId).toBe('test-orb');
  });
});
