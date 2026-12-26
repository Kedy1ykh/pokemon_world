import { describe, expect, it } from 'vitest';
import {
  ABILITY_HANDLER_IMPLEMENTATIONS,
  BATTLE_ABILITY_HANDLERS,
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
  makeItem,
  makeMon,
  makeMove,
  sequenceRng,
  singleBattle,
  throwingRng,
} from './support/battle-fixtures';

const RUNTIME_ABILITY_HANDLERS = BATTLE_HANDLER_REGISTRY.list().filter(
  (handler) => handler.kind === 'ability',
);
const ABILITY_HANDLER_IDS: ReadonlySet<string> = new Set(
  ABILITY_HANDLER_IMPLEMENTATIONS,
);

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
  extraAbilities?: readonly string[];
  kind?: BattleInit['kind'];
}

function abilityRecord(id: string) {
  return ABILITY_HANDLER_IDS.has(id)
    ? makeAbility(id, undefined, id)
    : makeAbility(id);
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
  const content = buildBattleContent({
    moves: [...STANDARD_MOVES, ...(args.moves ?? [])],
    abilities: [
      ...STANDARD_ABILITIES,
      ...[...abilityIds].map((id) => abilityRecord(id)),
    ],
    items: [...REAL_BALLS, ...(args.items ?? [])],
    species: [
      ...STANDARD_SPECIES,
      player.species,
      opponent.species,
    ],
    forms: [...STANDARD_FORMS, ...player.forms, ...opponent.forms],
    handlers: [
      ...RUNTIME_ABILITY_HANDLERS,
      ...(args.handlers ?? []),
    ],
  });
  const init = singleBattle({
    ...(args.kind === undefined ? {} : { kind: args.kind }),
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

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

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

function hasStatus(
  state: BattleState,
  side: BattleSideId,
  status: BattleStatusId,
): boolean {
  return active(state, side).status === status;
}

describe('ability handler registration', () => {
  it('registers the completed 281 ability handler ids in both registries', () => {
    expect(ABILITY_HANDLER_IDS.size).toBe(281);
    expect(
      new Set(RUNTIME_ABILITY_HANDLERS.map((handler) => handler.handlerId)),
    ).toEqual(ABILITY_HANDLER_IDS);
    for (const handlerId of ABILITY_HANDLER_IDS) {
      expect(handlerId).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(
        BATTLE_HANDLER_REGISTRY.has('ability', handlerId),
        handlerId,
      ).toBe(true);
    }
    for (const handler of BATTLE_ABILITY_HANDLERS) {
      expect(ABILITY_HANDLER_IDS.has(handler.handlerId), handler.handlerId).toBe(
        true,
      );
    }
    expect(ABILITY_HANDLER_IDS.has('attract')).toBe(false);
  });
});

describe('switch-in and switch-out abilities', () => {
  it('Anticipation announces only against a super-effective damaging move', () => {
    const fighting = makeMove({ id: 'test-fighting', type: 'fighting', basePower: 60 });
    const effective = createTestBattle({
      playerAbility: 'anticipation',
      opponentMoves: ['test-fighting'],
      moves: [fighting],
    });
    expect(abilityActivated(effective.events, 'anticipation')).toBe(true);
    expect(transcriptMessages(effective.events)).toContain(
      "Test Player's Anticipation!",
    );

    const harmless = createTestBattle({
      playerAbility: 'anticipation',
      opponentMoves: ['test-tackle'],
    });
    expect(abilityActivated(harmless.events, 'anticipation')).toBe(false);

    const statusOnly = createTestBattle({
      playerAbility: 'anticipation',
      opponentMoves: ['test-spore'],
    });
    expect(abilityActivated(statusOnly.events, 'anticipation')).toBe(false);
  });

  it('Forewarn announces the strongest opposing move', () => {
    const created = createTestBattle(
      {
        playerAbility: 'forewarn',
        opponentMoves: ['test-tackle', 'test-fire-blast', 'test-water-gun'],
      },
      sequenceRng([0]),
    );
    expect(abilityActivated(created.events, 'forewarn')).toBe(true);
    const messages = transcriptMessages(created.events);
    expect(
      messages.some(
        (line) => line.includes('Forewarn') && line.includes('Test Fire Blast'),
      ),
    ).toBe(true);
  });

  it('Forewarn says nothing when the opponent has only status moves', () => {
    const created = createTestBattle(
      {
        playerAbility: 'forewarn',
        opponentMoves: ['test-spore'],
      },
      throwingRng(),
    );
    expect(abilityActivated(created.events, 'forewarn')).toBe(false);
  });

  it('Intimidate lowers the opposing active Pokémon Attack', () => {
    const { state, events } = createTestBattle({ playerAbility: 'intimidate' });
    expect(active(state, 'opponent').statStages.atk).toBe(-1);
    expect(transcriptMessages(events)).toContain("Test Player's Intimidate!");
  });

  it('Pressure announces on entry and makes opposing moves cost two PP', () => {
    const created = createTestBattle({ playerAbility: 'pressure' });
    expect(transcriptMessages(created.events)).toContain(
      "Test Player's Pressure!",
    );
    const result = resolveTurn(
      created.state,
      { player: pass, opponent: move('test-tackle') },
      created.content,
      constantRng(1),
    );
    expect(eventOf(result.events, 'pp-spent')?.pp).toBe(18);
  });

  it('Pressure does not raise the PP cost of a self-targeting move', () => {
    const created = createTestBattle({
      playerAbility: 'pressure',
      opponentMoves: ['test-swords-dance'],
    });
    const result = resolveTurn(
      created.state,
      { player: pass, opponent: move('test-swords-dance') },
      created.content,
      constantRng(1),
    );
    expect(eventOf(result.events, 'pp-spent')?.pp).toBe(19);
  });

  it('Unnerve announces on entry', () => {
    const { events } = createTestBattle({ playerAbility: 'unnerve' });
    expect(transcriptMessages(events)).toContain("Test Player's Unnerve!");
  });

  it('Natural Cure silently clears the status when the holder switches out', () => {
    const { content } = setup({
      playerAbility: 'natural-cure',
      opponentAbility: 'battery',
    });
    const init: BattleInit = {
      battleId: 'test-battle',
      kind: 'wild',
      player: {
        party: [
          {
            instanceId: 'player-1',
            speciesId: 'test-player',
            level: 50,
            abilityId: 'natural-cure',
            natureId: 'hardy',
            gender: 'genderless',
            status: 'brn',
            moves: [{ moveId: 'test-tackle' }],
          },
          {
            instanceId: 'player-2',
            speciesId: 'test-normal',
            level: 50,
            abilityId: 'battery',
            natureId: 'hardy',
            gender: 'genderless',
            moves: [{ moveId: 'test-tackle' }],
          },
        ],
      },
      opponent: {
        party: [
          {
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            level: 50,
            abilityId: 'battery',
            natureId: 'hardy',
            gender: 'genderless',
            moves: [{ moveId: 'test-tackle' }],
          },
        ],
      },
    };
    const created = createBattle(init, content, constantRng(1));
    const result = resolveTurn(
      created.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      content,
      throwingRng(),
    );
    expect(result.state.player.party[0]!.status).toBeNull();
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Natural Cure!",
    );
  });

  it('Regenerator heals one third of max HP when the holder switches out', () => {
    const { content } = setup({
      playerAbility: 'regenerator',
      opponentAbility: 'battery',
    });
    const init: BattleInit = {
      battleId: 'test-battle',
      kind: 'wild',
      player: {
        party: [
          {
            instanceId: 'player-1',
            speciesId: 'test-player',
            level: 50,
            abilityId: 'regenerator',
            natureId: 'hardy',
            gender: 'genderless',
            currentHp: 100,
            moves: [{ moveId: 'test-tackle' }],
          },
          {
            instanceId: 'player-2',
            speciesId: 'test-normal',
            level: 50,
            abilityId: 'battery',
            natureId: 'hardy',
            gender: 'genderless',
            moves: [{ moveId: 'test-tackle' }],
          },
        ],
      },
      opponent: {
        party: [
          {
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            level: 50,
            abilityId: 'battery',
            natureId: 'hardy',
            gender: 'genderless',
            moves: [{ moveId: 'test-tackle' }],
          },
        ],
      },
    };
    const created = createBattle(init, content, constantRng(1));
    const maxHp = created.state.player.party[0]!.maxHp;
    const result = resolveTurn(
      created.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      content,
      throwingRng(),
    );
    expect(result.state.player.party[0]!.hp).toBe(
      100 + Math.floor(maxHp / 3),
    );
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Regenerator!",
    );
  });

  it('Insomnia wakes a holder that starts asleep and blocks sleep', () => {
    const sleeping = createTestBattle({
      playerAbility: 'insomnia',
      playerExtra: { status: 'slp', sleepTurns: 1 },
    });
    expect(active(sleeping.state, 'player').status).toBeNull();
    expect(transcriptMessages(sleeping.events)).toContain(
      "Test Player's Insomnia!",
    );

    const blocked = createTestBattle({
      playerAbility: 'insomnia',
      opponentMoves: ['test-spore'],
    });
    const result = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-spore') },
      blocked.content,
      throwingRng(),
    );
    expect(active(result.state, 'player').status).toBeNull();
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Insomnia!",
    );
  });

  it('Vital Spirit blocks sleep and wakes an initially sleeping holder', () => {
    const blocked = createTestBattle({
      playerAbility: 'vital-spirit',
      opponentMoves: ['test-spore'],
    });
    const result = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-spore') },
      blocked.content,
      throwingRng(),
    );
    expect(active(result.state, 'player').status).toBeNull();
    expect(abilityActivated(result.events, 'vital-spirit')).toBe(true);

    const sleeping = createTestBattle({
      playerAbility: 'vital-spirit',
      playerExtra: { status: 'slp', sleepTurns: 1 },
    });
    expect(active(sleeping.state, 'player').status).toBeNull();
  });

  it('Own Tempo clears confusion on entry and blocks Intimidate', () => {
    const confused = createTestBattle({
      playerAbility: 'own-tempo',
      playerExtra: {
        volatiles: [{ id: 'confusion', turnsRemaining: 2 }],
      },
    });
    expect(active(confused.state, 'player').volatiles).toEqual([]);
    expect(transcriptMessages(confused.events)).toContain(
      "Test Player's Own Tempo!",
    );

    const intimidated = createTestBattle({
      playerAbility: 'own-tempo',
      opponentAbility: 'intimidate',
    });
    expect(active(intimidated.state, 'player').statStages.atk).toBe(0);
    expect(transcriptMessages(intimidated.events)).toContain(
      "Test Player's Own Tempo!",
    );
  });

  it('Inner Focus blocks Intimidate and flinch', () => {
    const intimidated = createTestBattle({
      playerAbility: 'inner-focus',
      opponentAbility: 'intimidate',
    });
    expect(active(intimidated.state, 'player').statStages.atk).toBe(0);
    expect(transcriptMessages(intimidated.events)).toContain(
      "Test Player's Inner Focus!",
    );

    const flinched = createTestBattle({
      playerAbility: 'inner-focus',
      opponentMoves: ['test-flinch'],
    });
    const result = resolveTurn(
      flinched.state,
      { player: pass, opponent: move('test-flinch') },
      flinched.content,
      sequenceRng([1, 15, 0]),
    );
    expect(active(result.state, 'player').volatiles).toEqual([]);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Inner Focus!",
    );
  });

  it('Scrappy blocks Intimidate', () => {
    const { state, events } = createTestBattle({
      playerAbility: 'scrappy',
      opponentAbility: 'intimidate',
    });
    expect(active(state, 'player').statStages.atk).toBe(0);
    expect(transcriptMessages(events)).toContain("Test Player's Scrappy!");
  });
});

describe('damage and stat modifiers', () => {
  it('Adaptability raises STAB from 1.5x to 2x', () => {
    const { content, state } = createTestBattle({ playerAbility: 'adaptability' });
    const result = resolveTurn(
      state,
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(result.events, 'opponent')).toBe(38);
  });

  it('Analytic boosts only when the target does not move later in the turn', () => {
    const slow = createTestBattle({
      playerAbility: 'analytic',
      playerBaseStats: { spe: 50 },
      opponentBaseStats: { spe: 200 },
    });
    const slowTurn = resolveTurn(
      slow.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      slow.content,
      sequenceRng([1, 15, 1, 15]),
    );
    expect(slowTurn.events.filter((event) => event.kind === 'damage')).toEqual([
      expect.objectContaining({ side: 'player' }),
      expect.objectContaining({ side: 'opponent', amount: 36 }),
    ]);

    const fast = createTestBattle({
      playerAbility: 'analytic',
      playerBaseStats: { spe: 200 },
      opponentBaseStats: { spe: 50 },
    });
    const fastTurn = resolveTurn(
      fast.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      fast.content,
      sequenceRng([1, 15, 1, 15]),
    );
    expect(damageTo(fastTurn.events, 'opponent')).toBe(28);
  });

  it('Guts boosts physical damage and ignores burn', () => {
    const { content, state } = createTestBattle({
      playerAbility: 'guts',
      playerExtra: { status: 'brn' },
    });
    const result = resolveTurn(
      state,
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(result.events, 'opponent')).toBe(42);
  });

  it('Huge Power doubles Attack for physical moves only', () => {
    const physical = createTestBattle({ playerAbility: 'huge-power' });
    const hit = resolveTurn(
      physical.state,
      { player: move('test-tackle'), opponent: pass },
      physical.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(hit.events, 'opponent')).toBe(55);

    const special = createTestBattle({
      playerAbility: 'huge-power',
      playerMoves: ['test-water-gun'],
    });
    const specialHit = resolveTurn(
      special.state,
      { player: move('test-water-gun'), opponent: pass },
      special.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(specialHit.events, 'opponent')).toBe(41);
  });

  it('Hustle raises Attack and cuts physical accuracy', () => {
    const { content, state } = createTestBattle({ playerAbility: 'hustle' });
    const hit = resolveTurn(
      state,
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 1, 15]),
    );
    expect(damageTo(hit.events, 'opponent')).toBe(42);

    const miss = createTestBattle({ playerAbility: 'hustle' });
    const missed = resolveTurn(
      miss.state,
      { player: move('test-tackle'), opponent: pass },
      miss.content,
      sequenceRng([80]),
    );
    expect(damageTo(missed.events, 'opponent')).toBeUndefined();
    expect(eventOf(missed.events, 'move-missed')).toBeDefined();
  });

  it('Technician boosts moves at 60 base power or less', () => {
    const weak = createTestBattle({ playerAbility: 'technician' });
    const weakHit = resolveTurn(
      weak.state,
      { player: move('test-tackle'), opponent: pass },
      weak.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(weakHit.events, 'opponent')).toBe(42);

    const strong = createTestBattle({
      playerAbility: 'technician',
      playerMoves: ['test-water-gun'],
    });
    const strongHit = resolveTurn(
      strong.state,
      { player: move('test-water-gun'), opponent: pass },
      strong.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(strongHit.events, 'opponent')).toBe(41);
  });

  it('Overgrow boosts Grass moves at one third HP or less', () => {
    const low = createTestBattle({
      playerAbility: 'overgrow',
      playerTypes: ['grass'],
      playerHp: 50,
      playerMoves: ['test-drain'],
    });
    const lowHit = resolveTurn(
      low.state,
      { player: move('test-drain'), opponent: pass },
      low.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(lowHit.events, 'opponent')).toBe(52);

    const high = createTestBattle({
      playerAbility: 'overgrow',
      playerTypes: ['grass'],
      playerHp: 100,
      playerMoves: ['test-drain'],
    });
    const highHit = resolveTurn(
      high.state,
      { player: move('test-drain'), opponent: pass },
      high.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(highHit.events, 'opponent')).toBe(36);
  });

  it('Thick Fat halves Fire and Ice damage', () => {
    const fire = createTestBattle({
      playerAbility: 'thick-fat',
      opponentMoves: ['test-fire-blast'],
    });
    const fireHit = resolveTurn(
      fire.state,
      { player: pass, opponent: move('test-fire-blast') },
      fire.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(fireHit.events, 'player')).toBe(21);

    const ice = createTestBattle({
      playerAbility: 'thick-fat',
      opponentMoves: ['test-ice-beam'],
    });
    const iceHit = resolveTurn(
      ice.state,
      { player: pass, opponent: move('test-ice-beam') },
      ice.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(iceHit.events, 'player')).toBe(21);

    const neutral = createTestBattle({
      playerAbility: 'thick-fat',
      opponentMoves: ['test-water-gun'],
    });
    const neutralHit = resolveTurn(
      neutral.state,
      { player: pass, opponent: move('test-water-gun') },
      neutral.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(neutralHit.events, 'player')).toBe(41);
  });

  it('Fluffy doubles Fire damage and halves contact damage', () => {
    const contact = makeMove({
      id: 'test-contact',
      basePower: 40,
      flags: ['contact'],
    });
    const contactBattle = createTestBattle({
      playerAbility: 'fluffy',
      opponentMoves: ['test-contact'],
      moves: [contact],
    });
    const contactHit = resolveTurn(
      contactBattle.state,
      { player: pass, opponent: move('test-contact') },
      contactBattle.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(contactHit.events, 'player')).toBe(14);

    const fireBattle = createTestBattle({
      playerAbility: 'fluffy',
      opponentMoves: ['test-fire-blast'],
    });
    const fireHit = resolveTurn(
      fireBattle.state,
      { player: pass, opponent: move('test-fire-blast') },
      fireBattle.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(fireHit.events, 'player')).toBe(82);
  });

  it('Wonder Skin halves the accuracy of status moves targeting the holder', () => {
    const targetsStatus = createTestBattle({
      playerAbility: 'wonder-skin',
      opponentMoves: ['test-growl'],
    });
    const statusResult = resolveTurn(
      targetsStatus.state,
      { player: pass, opponent: move('test-growl') },
      targetsStatus.content,
      sequenceRng([50]),
    );
    // Growl's accuracy is cut to 50; a roll of 50 misses.
    expect(active(statusResult.state, 'player').statStages.atk).toBe(0);
    expect(eventOf(statusResult.events, 'move-missed')).toBeDefined();

    const control = createTestBattle({
      playerAbility: 'battery',
      opponentMoves: ['test-growl'],
    });
    const controlResult = resolveTurn(
      control.state,
      { player: pass, opponent: move('test-growl') },
      control.content,
      throwingRng(),
    );
    expect(active(controlResult.state, 'player').statStages.atk).toBe(-1);
  });

  it('Normalize changes move type to Normal and boosts power', () => {
    const { content, state } = createTestBattle({
      playerAbility: 'normalize',
      playerMoves: ['test-water-gun'],
    });
    const result = resolveTurn(
      state,
      { player: move('test-water-gun'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(result.events, 'opponent')).toBe(73);
  });

  it('Normalize turns a would-be neutral move into a Ghost immunity', () => {
    const { content, state } = createTestBattle({
      playerAbility: 'normalize',
      opponentTypes: ['ghost'],
      playerMoves: ['test-water-gun'],
    });
    const result = resolveTurn(
      state,
      { player: move('test-water-gun'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(damageTo(result.events, 'opponent')).toBeUndefined();
    expect(eventOf(result.events, 'move-immune')).toBeDefined();
  });

  it('Pixilate changes Normal moves to Fairy and boosts power', () => {
    const { content, state } = createTestBattle({
      playerAbility: 'pixilate',
      playerTypes: ['fairy'],
      opponentTypes: ['ghost'],
    });
    const result = resolveTurn(
      state,
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(result.events, 'opponent')).toBe(33);
  });

  it('Sheer Force boosts moves with a secondary effect and removes it', () => {
    const secondary = makeMove({
      id: 'test-secondary',
      basePower: 40,
      effect: {
        kind: 'secondary',
        secondary: { chance: 100, status: 'brn' },
      },
    });
    const sheer = createTestBattle({
      playerAbility: 'sheer-force',
      moves: [secondary],
      playerMoves: ['test-secondary'],
    });
    const sheerHit = resolveTurn(
      sheer.state,
      { player: move('test-secondary'), opponent: pass },
      sheer.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(sheerHit.events, 'opponent')).toBe(36);
    expect(active(sheerHit.state, 'opponent').status).toBeNull();

    const plain = createTestBattle({
      playerAbility: 'battery',
      moves: [secondary],
      playerMoves: ['test-secondary'],
    });
    const plainHit = resolveTurn(
      plain.state,
      { player: move('test-secondary'), opponent: pass },
      plain.content,
      sequenceRng([1, 15, 0]),
    );
    expect(damageTo(plainHit.events, 'opponent')).toBe(28);
    expect(active(plainHit.state, 'opponent').status).toBe('brn');
  });

  it('Serene Grace doubles secondary-effect chances', () => {
    const secondary = makeMove({
      id: 'test-secondary',
      basePower: 40,
      effect: {
        kind: 'secondary',
        secondary: { chance: 10, status: 'brn' },
      },
    });
    const serene = createTestBattle({
      playerAbility: 'serene-grace',
      moves: [secondary],
      playerMoves: ['test-secondary'],
    });
    const sereneHit = resolveTurn(
      serene.state,
      { player: move('test-secondary'), opponent: pass },
      serene.content,
      sequenceRng([1, 15, 15]),
    );
    expect(active(sereneHit.state, 'opponent').status).toBe('brn');

    const plain = createTestBattle({
      playerAbility: 'battery',
      moves: [secondary],
      playerMoves: ['test-secondary'],
    });
    const plainHit = resolveTurn(
      plain.state,
      { player: move('test-secondary'), opponent: pass },
      plain.content,
      sequenceRng([1, 15, 15]),
    );
    expect(active(plainHit.state, 'opponent').status).toBeNull();
  });

  it('Simple doubles stat-stage changes in both directions', () => {
    const { content, state } = createTestBattle({
      playerAbility: 'simple',
      playerMoves: ['test-swords-dance'],
      opponentMoves: ['test-growl'],
    });
    const boosted = resolveTurn(
      state,
      { player: move('test-swords-dance'), opponent: pass },
      content,
      constantRng(1),
    );
    expect(active(boosted.state, 'player').statStages.atk).toBe(4);

    const lowered = resolveTurn(
      boosted.state,
      { player: pass, opponent: move('test-growl') },
      content,
      constantRng(1),
    );
    expect(active(lowered.state, 'player').statStages.atk).toBe(2);
  });

  it('Skill Link makes multi-hit moves use their maximum hit count', () => {
    const { content, state } = createTestBattle({
      playerAbility: 'skill-link',
      playerMoves: ['test-multi-25'],
    });
    const result = resolveTurn(
      state,
      { player: move('test-multi-25'), opponent: pass },
      content,
      constantRng(1),
    );
    expect(eventOf(result.events, 'multi-hit')?.hits).toBe(5);
    expect(eventsOf(result.events, 'damage').length).toBe(5);
  });

  it('Unaware ignores the opponent stat stages when attacking', () => {
    const { content, state } = createTestBattle({
      playerAbility: 'unaware',
      opponentExtra: { statStages: { def: 6 } },
    });
    const result = resolveTurn(
      state,
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(result.events, 'opponent')).toBe(28);
  });

  it('Unaware ignores the attacker stat stages when defending', () => {
    const { content, state } = createTestBattle({
      playerAbility: 'unaware',
      opponentExtra: { statStages: { atk: 6 } },
    });
    const result = resolveTurn(
      state,
      { player: pass, opponent: move('test-tackle') },
      content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(result.events, 'player')).toBe(28);
  });
});

function volatileMove(
  moveId: string,
  volatileId: string,
): { move: MoveRecord; handler: BattleHandlerImplementation } {
  const move = makeMove({
    id: moveId,
    category: 'status',
    target: 'normal',
    basePower: null,
    effect: { kind: 'bespoke', handlerId: moveId },
  });
  const handler: BattleHandlerImplementation = {
    kind: 'move',
    handlerId: moveId,
    hooks: {
      'move-effect': (context, event) => {
        const applied = context.setVolatile(event.targetSide, {
          id: volatileId,
        });
        context.message(`${volatileId} ${applied ? 'applied' : 'blocked'}`);
      },
    },
  };
  return { move, handler };
}

function turnEndConsumeItem(
  handlerId: string,
  onlyTurn?: number,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'turn-end': (context) => {
        if (onlyTurn !== undefined && context.state.turn !== onlyTurn) return;
        context.consumeHeldItem(context.side);
      },
    },
  };
}

function moveStartConsumeItem(
  handlerId: string,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'move-start': (context) => {
        context.consumeHeldItem(context.side);
      },
    },
  };
}

function consumableBerry(
  id: string,
  handlerId: string,
): ItemRecord {
  return makeItem({
    id,
    holdable: true,
    consumable: true,
    behavior: { kind: 'handler', handlerId },
  });
}

describe('switch, contact, and volatile abilities', () => {
  it('Aroma Veil blocks its volatile list but not other volatiles', () => {
    const taunt = volatileMove('test-taunt', 'taunt');
    const blocked = createTestBattle({
      playerAbility: 'aroma-veil',
      opponentMoves: ['test-taunt'],
      moves: [taunt.move],
      handlers: [taunt.handler],
    });
    const blockedResult = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-taunt') },
      blocked.content,
      constantRng(1),
    );
    expect(
      active(blockedResult.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'taunt',
      ),
    ).toBe(false);
    expect(transcriptMessages(blockedResult.events)).toContain(
      "Test Player's Aroma Veil!",
    );

    const confuse = volatileMove('test-confuse', 'confusion');
    const allowed = createTestBattle({
      playerAbility: 'aroma-veil',
      opponentMoves: ['test-confuse'],
      moves: [confuse.move],
      handlers: [confuse.handler],
    });
    const allowedResult = resolveTurn(
      allowed.state,
      { player: pass, opponent: move('test-confuse') },
      allowed.content,
      constantRng(1),
    );
    expect(
      active(allowedResult.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);
  });

  it('Big Pecks blocks Defense drops from others but allows self drops', () => {
    const tailWhip = makeMove({
      id: 'test-tail-whip',
      category: 'status',
      target: 'all-adjacent-foes',
      basePower: null,
      effect: { kind: 'stat-stage', boosts: { def: -1 } },
    });
    const blocked = createTestBattle({
      playerAbility: 'big-pecks',
      opponentMoves: ['test-tail-whip'],
      moves: [tailWhip],
    });
    const blockedResult = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-tail-whip') },
      blocked.content,
      constantRng(1),
    );
    expect(active(blockedResult.state, 'player').statStages.def).toBe(0);
    expect(transcriptMessages(blockedResult.events)).toContain(
      "Test Player's Big Pecks!",
    );

    const selfDrop = makeMove({
      id: 'test-self-def-drop',
      category: 'status',
      target: 'self',
      basePower: null,
      effect: { kind: 'stat-stage', boosts: { def: -1 } },
    });
    const allowed = createTestBattle({
      playerAbility: 'big-pecks',
      playerMoves: ['test-self-def-drop'],
      moves: [selfDrop],
    });
    const allowedResult = resolveTurn(
      allowed.state,
      { player: move('test-self-def-drop'), opponent: pass },
      allowed.content,
      constantRng(1),
    );
    expect(active(allowedResult.state, 'player').statStages.def).toBe(-1);
  });

  it('Clear Body blocks all stat drops from others but allows self drops', () => {
    const clearDrop = makeMove({
      id: 'test-clear-drop',
      category: 'status',
      target: 'all-adjacent-foes',
      basePower: null,
      effect: { kind: 'stat-stage', boosts: { atk: -1, def: -1 } },
    });
    const blocked = createTestBattle({
      playerAbility: 'clear-body',
      opponentMoves: ['test-clear-drop'],
      moves: [clearDrop],
    });
    const blockedResult = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-clear-drop') },
      blocked.content,
      constantRng(1),
    );
    expect(active(blockedResult.state, 'player').statStages.atk).toBe(0);
    expect(active(blockedResult.state, 'player').statStages.def).toBe(0);
    expect(transcriptMessages(blockedResult.events)).toContain(
      "Test Player's Clear Body!",
    );

    const selfDrop = makeMove({
      id: 'test-clear-self-drop',
      category: 'status',
      target: 'self',
      basePower: null,
      effect: { kind: 'stat-stage', boosts: { atk: -1 } },
    });
    const allowed = createTestBattle({
      playerAbility: 'clear-body',
      playerMoves: ['test-clear-self-drop'],
      moves: [selfDrop],
    });
    const allowedResult = resolveTurn(
      allowed.state,
      { player: move('test-clear-self-drop'), opponent: pass },
      allowed.content,
      constantRng(1),
    );
    expect(active(allowedResult.state, 'player').statStages.atk).toBe(-1);
  });

  it('Bulletproof blocks bullet moves and not other moves', () => {
    const bullet = makeMove({
      id: 'test-bullet',
      basePower: 60,
      flags: ['bullet'],
    });
    const blocked = createTestBattle({
      playerAbility: 'bulletproof',
      opponentMoves: ['test-bullet'],
      moves: [bullet],
    });
    const blockedResult = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-bullet') },
      blocked.content,
      constantRng(1),
    );
    expect(damageTo(blockedResult.events, 'player')).toBeUndefined();
    expect(eventOf(blockedResult.events, 'move-immune')?.message).toBe(
      "Test Player's Bulletproof!",
    );

    const normal = createTestBattle({
      playerAbility: 'bulletproof',
      opponentMoves: ['test-tackle'],
    });
    const normalResult = resolveTurn(
      normal.state,
      { player: pass, opponent: move('test-tackle') },
      normal.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(normalResult.events, 'player')).toBeGreaterThan(0);
  });

  it('Cheek Pouch heals when a held item is consumed', () => {
    const berry = consumableBerry('test-berry', 'test-berry-consumer');
    const battle = createTestBattle({
      playerAbility: 'cheek-pouch',
      playerHp: 100,
      playerExtra: { heldItemId: 'test-berry' },
      items: [berry],
      handlers: [turnEndConsumeItem('test-berry-consumer')],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: pass },
      battle.content,
      constantRng(1),
    );
    const maxHp = active(result.state, 'player').maxHp;
    expect(active(result.state, 'player').hp).toBe(
      100 + Math.floor(maxHp / 3),
    );
    expect(active(result.state, 'player').heldItemId).toBeNull();
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Cheek Pouch!",
    );
  });

  it('Cotton Down lowers the attacker Speed when struck by a move', () => {
    const contact = makeMove({
      id: 'test-contact',
      basePower: 40,
      flags: ['contact'],
    });
    const battle = createTestBattle({
      playerAbility: 'cotton-down',
      opponentMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-contact') },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').statStages.spe).toBe(-1);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Cotton Down!",
    );
  });

  it('Cute Charm infatuates a compatible contact attacker', () => {
    const contact = makeMove({
      id: 'test-contact',
      basePower: 40,
      flags: ['contact'],
    });
    const attractStub: BattleHandlerImplementation = {
      kind: 'move',
      handlerId: 'attract',
      hooks: {},
    };
    const battle = createTestBattle({
      playerAbility: 'cute-charm',
      opponentMoves: ['test-contact'],
      moves: [contact],
      handlers: [attractStub],
      playerExtra: { gender: 'female' },
      opponentExtra: { gender: 'male' },
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-contact') },
      battle.content,
      sequenceRng([1, 15, 0, 0]),
    );
    expect(
      active(result.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'attract',
      ),
    ).toBe(true);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Cute Charm!",
    );
    expect(transcriptMessages(result.events)).toContain(
      'Test Opponent fell in love!',
    );
  });

  it('Cute Charm skips same-gender attackers', () => {
    const contact = makeMove({
      id: 'test-contact',
      basePower: 40,
      flags: ['contact'],
    });
    const battle = createTestBattle({
      playerAbility: 'cute-charm',
      opponentMoves: ['test-contact'],
      moves: [contact],
      handlers: [{ kind: 'move', handlerId: 'attract', hooks: {} }],
      playerExtra: { gender: 'male' },
      opponentExtra: { gender: 'male' },
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-contact') },
      battle.content,
      sequenceRng([1, 15, 0]),
    );
    expect(
      active(result.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'attract',
      ),
    ).toBe(false);
  });

  it('Dancer copies an observed dance move without spending PP', () => {
    const dance = makeMove({
      id: 'test-dance',
      basePower: 40,
      flags: ['dance'],
    });
    const battle = createTestBattle({
      playerAbility: 'dancer',
      opponentMoves: ['test-dance'],
      moves: [dance],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-dance') },
      battle.content,
      constantRng(1),
    );
    expect(
      eventsOf(result.events, 'move-used').map((event) => event.side),
    ).toEqual(['opponent', 'player']);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Dancer!",
    );
    expect(active(result.state, 'player').moves[0]!.pp).toBe(20);
  });

  it('Early Bird halves the duration of newly applied sleep', () => {
    const battle = createTestBattle({
      playerAbility: 'early-bird',
      opponentMoves: ['test-spore'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-spore') },
      battle.content,
      sequenceRng([2]),
    );
    expect(active(result.state, 'player').status).toBe('slp');
    expect(active(result.state, 'player').sleepTurns).toBe(1);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Early Bird!",
    );
  });

  it('Effect Spore applies a random status to a contact attacker', () => {
    const contact = makeMove({
      id: 'test-contact',
      basePower: 40,
      flags: ['contact'],
    });
    const battle = createTestBattle({
      playerAbility: 'effect-spore',
      opponentMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-contact') },
      battle.content,
      sequenceRng([1, 15, 0, 0]),
    );
    expect(active(result.state, 'opponent').status).toBe('slp');
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Effect Spore!",
    );
  });

  it('Effect Spore does not affect Grass-type attackers', () => {
    const contact = makeMove({
      id: 'test-contact',
      basePower: 40,
      flags: ['contact'],
    });
    const battle = createTestBattle({
      playerAbility: 'effect-spore',
      opponentTypes: ['grass'],
      opponentMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-contact') },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').status).toBeNull();
  });

  it('Flame Body burns a contact attacker', () => {
    const contact = makeMove({
      id: 'test-contact',
      basePower: 40,
      flags: ['contact'],
    });
    const battle = createTestBattle({
      playerAbility: 'flame-body',
      opponentMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-contact') },
      battle.content,
      sequenceRng([1, 15, 0]),
    );
    expect(active(result.state, 'opponent').status).toBe('brn');
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Flame Body!",
    );
  });

  it('Flower Veil blocks opponent stat drops and statuses on Grass holders', () => {
    const blocked = createTestBattle({
      playerAbility: 'flower-veil',
      playerTypes: ['grass'],
      opponentMoves: ['test-growl'],
    });
    const growl = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-growl') },
      blocked.content,
      constantRng(1),
    );
    expect(active(growl.state, 'player').statStages.atk).toBe(0);
    expect(transcriptMessages(growl.events)).toContain(
      "Test Player's Flower Veil!",
    );

    const statusBattle = createTestBattle({
      playerAbility: 'flower-veil',
      playerTypes: ['grass'],
      opponentMoves: ['test-will-o-wisp'],
    });
    const status = resolveTurn(
      statusBattle.state,
      { player: pass, opponent: move('test-will-o-wisp') },
      statusBattle.content,
      constantRng(1),
    );
    expect(active(status.state, 'player').status).toBeNull();
    expect(transcriptMessages(status.events)).toContain(
      "Test Player's Flower Veil!",
    );
  });

  it('Flower Veil allows self-inflicted stat drops', () => {
    const selfDrop = makeMove({
      id: 'test-self-def-drop',
      category: 'status',
      target: 'self',
      basePower: null,
      effect: { kind: 'stat-stage', boosts: { def: -1 } },
    });
    const battle = createTestBattle({
      playerAbility: 'flower-veil',
      playerTypes: ['grass'],
      playerMoves: ['test-self-def-drop'],
      moves: [selfDrop],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-self-def-drop'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').statStages.def).toBe(-1);
  });

  it('Gale Wings raises Flying move priority only at full HP', () => {
    const wing = makeMove({
      id: 'test-flying-wing',
      type: 'flying',
      basePower: 60,
    });
    const full = createTestBattle({
      playerAbility: 'gale-wings',
      playerBaseStats: { spe: 50 },
      opponentBaseStats: { spe: 200 },
      playerMoves: ['test-flying-wing'],
      moves: [wing],
    });
    const fullResult = resolveTurn(
      full.state,
      { player: move('test-flying-wing'), opponent: move('test-tackle') },
      full.content,
      constantRng(1),
    );
    expect(eventsOf(fullResult.events, 'move-used')[0]!.side).toBe('player');

    const hurt = createTestBattle({
      playerAbility: 'gale-wings',
      playerBaseStats: { spe: 50 },
      opponentBaseStats: { spe: 200 },
      playerHp: 100,
      playerMoves: ['test-flying-wing'],
      moves: [wing],
    });
    const hurtResult = resolveTurn(
      hurt.state,
      { player: move('test-flying-wing'), opponent: move('test-tackle') },
      hurt.content,
      constantRng(1),
    );
    expect(eventsOf(hurtResult.events, 'move-used')[0]!.side).toBe('opponent');
  });

  it('Chlorophyll doubles Speed in harsh sunlight', () => {
    const boosted = createTestBattle({
      playerAbility: 'chlorophyll',
      playerBaseStats: { spe: 120 },
      opponentBaseStats: { spe: 200 },
      playerMoves: ['test-sunny-day', 'test-tackle'],
    });
    const first = resolveTurn(
      boosted.state,
      { player: move('test-sunny-day'), opponent: pass },
      boosted.content,
      constantRng(1),
    );
    const second = resolveTurn(
      first.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      boosted.content,
      constantRng(1),
    );
    expect(eventsOf(second.events, 'move-used')[0]!.side).toBe('player');

    const control = createTestBattle({
      playerAbility: 'battery',
      playerBaseStats: { spe: 120 },
      opponentBaseStats: { spe: 200 },
      playerMoves: ['test-sunny-day', 'test-tackle'],
    });
    const controlFirst = resolveTurn(
      control.state,
      { player: move('test-sunny-day'), opponent: pass },
      control.content,
      constantRng(1),
    );
    const controlSecond = resolveTurn(
      controlFirst.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      control.content,
      constantRng(1),
    );
    expect(eventsOf(controlSecond.events, 'move-used')[0]!.side).toBe(
      'opponent',
    );
  });

  it('Competitive raises Sp. Atk after an opponent lowers a stat', () => {
    const battle = createTestBattle({
      playerAbility: 'competitive',
      opponentMoves: ['test-growl'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-growl') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').statStages.atk).toBe(-1);
    expect(active(result.state, 'player').statStages.spa).toBe(2);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Competitive!",
    );
  });

  it('Gluttony marks its active state on entry and after damage', () => {
    const battle = createTestBattle({ playerAbility: 'gluttony' });
    expect(
      active(battle.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'gluttony',
      ),
    ).toBe(true);
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-tackle') },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(
      active(result.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'gluttony',
      ),
    ).toBe(true);
  });

  it('Harvest restores a consumed berry in harsh sunlight', () => {
    const berry = consumableBerry('test-berry', 'test-berry-harvest');
    const battle = createTestBattle({
      playerAbility: 'harvest',
      playerExtra: { heldItemId: 'test-berry' },
      playerMoves: ['test-sunny-day'],
      items: [berry],
      handlers: [turnEndConsumeItem('test-berry-harvest', 1)],
    });
    const first = resolveTurn(
      battle.state,
      { player: pass, opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(first.state, 'player').heldItemId).toBeNull();
    expect(active(first.state, 'player').lastConsumedItemId).toBe('test-berry');

    const second = resolveTurn(
      first.state,
      { player: move('test-sunny-day'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(second.state, 'player').heldItemId).toBe('test-berry');
    expect(
      transcriptMessages(second.events).some(
        (line) => line.includes('Harvest') && line.includes('Test Berry'),
      ),
    ).toBe(true);
  });

  it('Harvest has a 50% chance outside harsh sunlight', () => {
    const berry = consumableBerry('test-berry', 'test-berry-harvest');
    const battle = createTestBattle({
      playerAbility: 'harvest',
      playerExtra: { heldItemId: 'test-berry' },
      items: [berry],
      handlers: [turnEndConsumeItem('test-berry-harvest', 1)],
    });
    const first = resolveTurn(
      battle.state,
      { player: pass, opponent: pass },
      battle.content,
      constantRng(1),
    );
    const second = resolveTurn(
      first.state,
      { player: pass, opponent: pass },
      battle.content,
      sequenceRng([1]),
    );
    expect(active(second.state, 'player').heldItemId).toBeNull();
  });

  it('Illuminate blocks accuracy drops and ignores evasion', () => {
    const smokescreen = makeMove({
      id: 'test-smokescreen',
      category: 'status',
      target: 'normal',
      basePower: null,
      effect: { kind: 'stat-stage', boosts: { accuracy: -1 } },
    });
    const blocked = createTestBattle({
      playerAbility: 'illuminate',
      opponentMoves: ['test-smokescreen'],
      moves: [smokescreen],
    });
    const blockedResult = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-smokescreen') },
      blocked.content,
      constantRng(1),
    );
    expect(
      active(blockedResult.state, 'player').statStages.accuracy,
    ).toBe(0);
    expect(transcriptMessages(blockedResult.events)).toContain(
      "Test Player's Illuminate!",
    );

    const ignoresEvasion = createTestBattle({
      playerAbility: 'illuminate',
      playerMoves: ['test-growl'],
      opponentExtra: { statStages: { evasion: 2 } },
    });
    const hit = resolveTurn(
      ignoresEvasion.state,
      { player: move('test-growl'), opponent: pass },
      ignoresEvasion.content,
      throwingRng(),
    );
    expect(active(hit.state, 'opponent').statStages.atk).toBe(-1);
  });

  it('Keen Eye blocks accuracy drops and ignores evasion', () => {
    const smokescreen = makeMove({
      id: 'test-smokescreen',
      category: 'status',
      target: 'normal',
      basePower: null,
      effect: { kind: 'stat-stage', boosts: { accuracy: -1 } },
    });
    const blocked = createTestBattle({
      playerAbility: 'keen-eye',
      opponentMoves: ['test-smokescreen'],
      moves: [smokescreen],
    });
    const blockedResult = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-smokescreen') },
      blocked.content,
      constantRng(1),
    );
    expect(active(blockedResult.state, 'player').statStages.accuracy).toBe(0);
    expect(transcriptMessages(blockedResult.events)).toContain(
      "Test Player's Keen Eye!",
    );

    const ignoresEvasion = createTestBattle({
      playerAbility: 'keen-eye',
      playerMoves: ['test-growl'],
      opponentExtra: { statStages: { evasion: 2 } },
    });
    const hit = resolveTurn(
      ignoresEvasion.state,
      { player: move('test-growl'), opponent: pass },
      ignoresEvasion.content,
      throwingRng(),
    );
    expect(active(hit.state, 'opponent').statStages.atk).toBe(-1);
  });

  it('Klutz suppresses the holder held-item effects', () => {
    const damageItem: BattleHandlerImplementation = {
      kind: 'item',
      handlerId: 'test-damage-item',
      hooks: {
        'modify-damage': (context, event) => {
          if (event.current.side !== context.side) return;
          event.damage.finalMultiplier *= 2;
        },
      },
    };
    const item = makeItem({
      id: 'test-damage-item',
      holdable: true,
      consumable: false,
      behavior: { kind: 'handler', handlerId: 'test-damage-item' },
    });
    const withItem = (abilityId: string) =>
      createTestBattle({
        playerAbility: abilityId,
        playerExtra: { heldItemId: 'test-damage-item' },
        items: [item],
        handlers: [damageItem],
      });

    const klutz = withItem('klutz');
    const klutzHit = resolveTurn(
      klutz.state,
      { player: move('test-tackle'), opponent: pass },
      klutz.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(klutzHit.events, 'opponent')).toBe(28);
    expect(active(klutzHit.state, 'player').heldItemId).toBe('test-damage-item');

    const activeItem = withItem('battery');
    const activeHit = resolveTurn(
      activeItem.state,
      { player: move('test-tackle'), opponent: pass },
      activeItem.content,
      sequenceRng([1, 15]),
    );
    expect(damageTo(activeHit.events, 'opponent')).toBe(56);
  });

  it('Lightning Rod absorbs Electric moves and raises Sp. Atk', () => {
    const battle = createTestBattle({
      playerAbility: 'lightning-rod',
      opponentMoves: ['test-electric-blast'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-electric-blast') },
      battle.content,
      constantRng(1),
    );
    expect(damageTo(result.events, 'player')).toBeUndefined();
    expect(active(result.state, 'player').statStages.spa).toBe(1);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Lightning Rod!",
    );
  });

  it('Magic Bounce reflects a reflectable status move', () => {
    const burn = makeMove({
      id: 'test-bounce-burn',
      category: 'status',
      target: 'normal',
      basePower: null,
      effect: { kind: 'status', condition: 'brn' },
      flags: ['reflectable'],
    });
    const battle = createTestBattle({
      playerAbility: 'magic-bounce',
      opponentMoves: ['test-bounce-burn'],
      moves: [burn],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-bounce-burn') },
      battle.content,
      throwingRng(),
    );
    expect(active(result.state, 'player').status).toBeNull();
    expect(active(result.state, 'opponent').status).toBe('brn');
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Magic Bounce!",
    );
  });

  it('Magic Bounce does not bounce a move back more than once', () => {
    const burn = makeMove({
      id: 'test-bounce-burn',
      category: 'status',
      target: 'normal',
      basePower: null,
      effect: { kind: 'status', condition: 'brn' },
      flags: ['reflectable'],
    });
    const battle = createTestBattle({
      playerAbility: 'magic-bounce',
      opponentAbility: 'magic-bounce',
      opponentMoves: ['test-bounce-burn'],
      moves: [burn],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-bounce-burn') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').status).toBeNull();
    expect(active(result.state, 'opponent').status).toBe('brn');
  });

  it('Mirror Armor reflects stat drops back to the opponent', () => {
    const battle = createTestBattle({
      playerAbility: 'mirror-armor',
      opponentMoves: ['test-growl'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-growl') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').statStages.atk).toBe(0);
    expect(active(result.state, 'opponent').statStages.atk).toBe(-1);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Mirror Armor!",
    );
  });

  it('Moody raises one stat and lowers another at the end of the turn', () => {
    const battle = createTestBattle({ playerAbility: 'moody' });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: pass },
      battle.content,
      sequenceRng([0, 0]),
    );
    expect(active(result.state, 'player').statStages.atk).toBe(2);
    expect(active(result.state, 'player').statStages.def).toBe(-1);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Moody!",
    );
  });

  it('Pickup takes an item consumed by the opponent this turn', () => {
    const berry = consumableBerry('test-berry', 'test-berry-pickup');
    const battle = createTestBattle({
      playerAbility: 'pickup',
      opponentMoves: ['test-tackle'],
      opponentExtra: { heldItemId: 'test-berry' },
      items: [berry],
      handlers: [moveStartConsumeItem('test-berry-pickup')],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-tackle') },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'player').heldItemId).toBe('test-berry');
    expect(active(result.state, 'opponent').lastConsumedItemId).toBeNull();
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Pickup found the Test Berry!",
    );
  });

  it('Protean changes type once per switch-in', () => {
    const battle = createTestBattle({
      playerAbility: 'protean',
      playerMoves: ['test-water-gun', 'test-tackle'],
    });
    const first = resolveTurn(
      battle.state,
      { player: move('test-water-gun'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(first.state, 'player').types).toEqual(['water']);
    const second = resolveTurn(
      first.state,
      { player: move('test-tackle'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(active(second.state, 'player').types).toEqual(['water']);
    expect(transcriptMessages(first.events)).toContain(
      "Test Player's Protean!",
    );
  });

  it('Run Away guarantees escape from a wild battle', () => {
    const battle = createTestBattle({
      playerAbility: 'run-away',
      playerBaseStats: { spe: 50 },
      opponentBaseStats: { spe: 200 },
    });
    const result = resolveTurn(
      battle.state,
      { player: { type: 'run' }, opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(result.outcome?.kind).toBe('fled');
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Run Away!",
    );
  });

  it('Sand Rush doubles Speed and negates sandstorm damage', () => {
    const battle = createTestBattle({
      playerAbility: 'sand-rush',
      playerBaseStats: { spe: 120 },
      opponentBaseStats: { spe: 200 },
      playerMoves: ['test-sandstorm', 'test-tackle'],
    });
    const first = resolveTurn(
      battle.state,
      { player: move('test-sandstorm'), opponent: pass },
      battle.content,
      constantRng(1),
    );
    expect(first.state.field.weather?.kind).toBe('sandstorm');
    expect(active(first.state, 'player').hp).toBe(
      active(first.state, 'player').maxHp,
    );
    expect(active(first.state, 'opponent').hp).toBeLessThan(
      active(first.state, 'opponent').maxHp,
    );
    const second = resolveTurn(
      first.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      battle.content,
      constantRng(1),
    );
    expect(eventsOf(second.events, 'move-used')[0]!.side).toBe('player');
  });

  it('Sap Sipper absorbs Grass moves and raises Attack', () => {
    const grassHit = makeMove({
      id: 'test-grass-hit',
      type: 'grass',
      basePower: 50,
    });
    const battle = createTestBattle({
      playerAbility: 'sap-sipper',
      opponentMoves: ['test-grass-hit'],
      moves: [grassHit],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-grass-hit') },
      battle.content,
      constantRng(1),
    );
    expect(damageTo(result.events, 'player')).toBeUndefined();
    expect(active(result.state, 'player').statStages.atk).toBe(1);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Sap Sipper!",
    );
  });

  it('Seed Sower sets Grassy Terrain when hit by a move', () => {
    const battle = createTestBattle({
      playerAbility: 'seed-sower',
      opponentMoves: ['test-tackle'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-tackle') },
      battle.content,
      sequenceRng([1, 15]),
    );
    expect(result.state.field.terrain?.kind).toBe('grassy');
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Seed Sower!",
    );
  });

  it('Shed Skin has a chance to cure status at the end of the turn', () => {
    const battle = createTestBattle({
      playerAbility: 'shed-skin',
      playerExtra: { status: 'brn' },
    });
    const cured = resolveTurn(
      battle.state,
      { player: pass, opponent: pass },
      battle.content,
      sequenceRng([0]),
    );
    expect(active(cured.state, 'player').status).toBeNull();
    expect(transcriptMessages(cured.events)).toContain(
      "Test Player's Shed Skin!",
    );

    const failed = resolveTurn(
      battle.state,
      { player: pass, opponent: pass },
      battle.content,
      sequenceRng([33]),
    );
    expect(active(failed.state, 'player').status).toBe('brn');
  });

  it('Static paralyzes a contact attacker', () => {
    const contact = makeMove({
      id: 'test-contact',
      basePower: 40,
      flags: ['contact'],
    });
    const battle = createTestBattle({
      playerAbility: 'static',
      opponentMoves: ['test-contact'],
      moves: [contact],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-contact') },
      battle.content,
      sequenceRng([1, 15, 0]),
    );
    expect(active(result.state, 'opponent').status).toBe('par');
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Static!",
    );
  });

  it('Steadfast raises Speed when flinched', () => {
    const battle = createTestBattle({
      playerAbility: 'steadfast',
      playerBaseStats: { spe: 100 },
      opponentBaseStats: { spe: 200 },
      opponentMoves: ['test-flinch'],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: move('test-flinch') },
      battle.content,
      sequenceRng([1, 15, 0]),
    );
    expect(active(result.state, 'player').statStages.spe).toBe(1);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Steadfast!",
    );
  });

  it('Sweet Veil blocks sleep', () => {
    const battle = createTestBattle({
      playerAbility: 'sweet-veil',
      opponentMoves: ['test-spore'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-spore') },
      battle.content,
      constantRng(1),
    );
    expect(hasStatus(result.state, 'player', 'slp')).toBe(false);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Sweet Veil!",
    );
  });

  it('Synchronize passes major statuses back to the source', () => {
    const battle = createTestBattle({
      playerAbility: 'synchronize',
      opponentMoves: ['test-will-o-wisp'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-will-o-wisp') },
      battle.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').status).toBe('brn');
    expect(active(result.state, 'opponent').status).toBe('brn');
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Synchronize!",
    );
  });

  it('Synchronize does not pass sleep', () => {
    const battle = createTestBattle({
      playerAbility: 'synchronize',
      opponentMoves: ['test-spore'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-spore') },
      battle.content,
      sequenceRng([0]),
    );
    expect(active(result.state, 'player').status).toBe('slp');
    expect(active(result.state, 'opponent').status).toBeNull();
  });

  it('Tangled Feet halves accuracy while confused', () => {
    const confused = createTestBattle({
      playerAbility: 'tangled-feet',
      playerExtra: {
        volatiles: [{ id: 'confusion', turnsRemaining: 2 }],
      },
      opponentMoves: ['test-tackle'],
    });
    const missed = resolveTurn(
      confused.state,
      { player: pass, opponent: move('test-tackle') },
      confused.content,
      sequenceRng([50]),
    );
    expect(damageTo(missed.events, 'player')).toBeUndefined();
    expect(eventOf(missed.events, 'move-missed')).toBeDefined();

    const control = createTestBattle({
      playerAbility: 'battery',
      playerExtra: {
        volatiles: [{ id: 'confusion', turnsRemaining: 2 }],
      },
      opponentMoves: ['test-tackle'],
    });
    const hit = resolveTurn(
      control.state,
      { player: pass, opponent: move('test-tackle') },
      control.content,
      constantRng(1),
    );
    expect(damageTo(hit.events, 'player')).toBeGreaterThan(0);
  });

  it('Triage gives healing moves priority', () => {
    const heal = makeMove({
      id: 'test-heal',
      category: 'status',
      target: 'self',
      basePower: null,
      flags: ['heal'],
      effect: { kind: 'heal', fraction: [1, 2] },
    });
    const battle = createTestBattle({
      playerAbility: 'triage',
      playerBaseStats: { spe: 50 },
      opponentBaseStats: { spe: 200 },
      playerHp: 100,
      playerMoves: ['test-heal'],
      moves: [heal],
    });
    const result = resolveTurn(
      battle.state,
      { player: move('test-heal'), opponent: move('test-tackle') },
      battle.content,
      constantRng(1),
    );
    expect(eventsOf(result.events, 'move-used')[0]!.side).toBe('player');
  });

  it('Unburden doubles Speed after its held item is consumed', () => {
    const berry = consumableBerry('test-berry', 'test-berry-unburden');
    const battle = createTestBattle({
      playerAbility: 'unburden',
      playerBaseStats: { spe: 120 },
      opponentBaseStats: { spe: 200 },
      playerExtra: { heldItemId: 'test-berry' },
      items: [berry],
      handlers: [moveStartConsumeItem('test-berry-unburden')],
    });
    const first = resolveTurn(
      battle.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      battle.content,
      constantRng(1),
    );
    expect(active(first.state, 'player').heldItemId).toBeNull();
    expect(
      active(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'unburden',
      ),
    ).toBe(true);
    expect(transcriptMessages(first.events)).toContain(
      "Test Player's Unburden!",
    );
    const second = resolveTurn(
      first.state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      battle.content,
      constantRng(1),
    );
    expect(eventsOf(second.events, 'move-used')[0]!.side).toBe('player');
  });

  it('Well-Baked Body absorbs Fire moves and raises Defense', () => {
    const battle = createTestBattle({
      playerAbility: 'well-baked-body',
      opponentMoves: ['test-fire-blast'],
    });
    const result = resolveTurn(
      battle.state,
      { player: pass, opponent: move('test-fire-blast') },
      battle.content,
      constantRng(1),
    );
    expect(damageTo(result.events, 'player')).toBeUndefined();
    expect(active(result.state, 'player').statStages.def).toBe(2);
    expect(transcriptMessages(result.events)).toContain(
      "Test Player's Well Baked Body!",
    );
  });
});
