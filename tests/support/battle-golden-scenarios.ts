import {
  applyAction,
  createBattle,
  resolveTurn,
  seededPrng,
  type AbilityRecord,
  type BattleChoice,
  type BattleEvent,
  type BattleHandlerImplementation,
  type BattleRng,
  type BattleState,
} from '@pokeworld/core';
import {
  REAL_BALLS,
  STANDARD_ABILITIES,
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  buildBattleContent,
  makeAbility,
  makeCombatant,
  makeItem,
  makeMon,
  makeMove,
  makeSide,
  makeBattleInit,
  singleBattle,
} from './battle-fixtures';

export interface GoldenRun {
  readonly events: readonly BattleEvent[];
  readonly finalState: BattleState;
}

export interface GoldenScenario {
  readonly id: string;
  readonly run: () => GoldenRun;
}

const pass: BattleChoice = { type: 'none' };
const move = (moveId: string): BattleChoice => ({ type: 'move', moveId });

function runTurn(
  state: BattleState,
  player: BattleChoice,
  opponent: BattleChoice,
  content: Parameters<typeof resolveTurn>[2],
  rng: BattleRng,
): { state: BattleState; events: readonly BattleEvent[] } {
  const result = resolveTurn(state, { player, opponent }, content, rng);
  return { state: result.state, events: result.events };
}

const trickRoomHandler: BattleHandlerImplementation = {
  kind: 'move',
  handlerId: 'trick-room',
  hooks: {
    'move-effect': (context) => {
      context.setTrickRoom(5);
      context.message('The dimensions were twisted!');
    },
  },
};

const battleAbility: BattleHandlerImplementation = {
  kind: 'ability',
  handlerId: 'test-ability',
  hooks: {
    'switch-in': (context) => {
      context.activateAbility(context.side, 'Test Ability activated!');
    },
    'modify-damage': (context, event) => {
      if (event.side === context.side) {
        event.damage.finalMultiplier *= 2;
      }
    },
  },
};

const leftoversHandler: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'leftovers',
  hooks: {
    'turn-end': (context) => {
      const target = context.active(context.side);
      context.activateItem(
        context.side,
        `${context.name(target)} restored a little HP!`,
      );
      context.applyHeal(
        context.side,
        Math.max(1, Math.floor(target.maxHp / 16)),
        { source: 'item' },
      );
    },
  },
};

function damageAndCrit(): GoldenRun {
  const content = buildBattleContent({
    moves: [...STANDARD_MOVES, makeMove({ id: 'test-crit', critStage: 3 })],
  });
  const rng = seededPrng(7);
  const battle = createBattle(
    singleBattle({
      playerSpecies: 'test-strong',
      opponentSpecies: 'test-bulky',
      playerMoves: ['test-crit'],
    }),
    content,
    rng,
  );
  const all: BattleEvent[] = [...battle.events];
  const turn = runTurn(
    battle.state,
    move('test-crit'),
    pass,
    content,
    rng,
  );
  all.push(...turn.events);
  return { events: all, finalState: turn.state };
}

function priorityAndTrickRoom(): GoldenRun {
  const content = buildBattleContent({
    moves: [
      ...STANDARD_MOVES,
      makeMove({
        id: 'test-trick-room',
        category: 'status',
        target: 'self',
        basePower: null,
        accuracy: null,
        effect: { kind: 'bespoke', handlerId: 'trick-room' },
      }),
    ],
    handlers: [trickRoomHandler],
  });
  const rng = seededPrng(11);
  const battle = createBattle(
    singleBattle({
      playerSpecies: 'test-slow',
      opponentSpecies: 'test-fast',
      playerMoves: ['test-trick-room', 'test-tackle', 'test-quick'],
      opponentMoves: ['test-tackle', 'test-quick'],
    }),
    content,
    rng,
  );
  const all: BattleEvent[] = [...battle.events];
  let state = battle.state;
  let turn = runTurn(state, move('test-trick-room'), pass, content, rng);
  all.push(...turn.events);
  state = turn.state;
  turn = runTurn(
    state,
    move('test-tackle'),
    move('test-tackle'),
    content,
    rng,
  );
  all.push(...turn.events);
  state = turn.state;
  turn = runTurn(
    state,
    move('test-tackle'),
    move('test-quick'),
    content,
    rng,
  );
  all.push(...turn.events);
  return { events: all, finalState: turn.state };
}

function statusAndWeather(): GoldenRun {
  const content = buildBattleContent();
  const rng = seededPrng(21);
  const battle = createBattle(
    singleBattle({
      playerMoves: ['test-toxic'],
      opponentMoves: ['test-sandstorm'],
    }),
    content,
    rng,
  );
  const all: BattleEvent[] = [...battle.events];
  let state = battle.state;
  let turn = runTurn(
    state,
    move('test-toxic'),
    move('test-sandstorm'),
    content,
    rng,
  );
  all.push(...turn.events);
  state = turn.state;
  turn = runTurn(state, pass, pass, content, rng);
  all.push(...turn.events);
  return { events: all, finalState: turn.state };
}

function hazardsAndScreens(): GoldenRun {
  const content = buildBattleContent();
  const rng = seededPrng(31);
  const init = makeBattleInit({
    kind: 'trainer',
    player: makeSide([
      makeCombatant({
        instanceId: 'player-1',
        speciesId: 'test-normal',
        moves: [{ moveId: 'test-reflect' }, { moveId: 'test-stealth-rock' }],
      }),
    ]),
    opponent: makeSide(
      [
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
        makeCombatant({
          instanceId: 'opponent-2',
          speciesId: 'test-fire',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ],
      { trainerName: 'Trainer Test' },
    ),
  });
  const battle = createBattle(init, content, rng);
  const all: BattleEvent[] = [...battle.events];
  let state = battle.state;
  let turn = runTurn(
    state,
    move('test-reflect'),
    pass,
    content,
    rng,
  );
  all.push(...turn.events);
  state = turn.state;
  turn = runTurn(
    state,
    move('test-stealth-rock'),
    move('test-tackle'),
    content,
    rng,
  );
  all.push(...turn.events);
  state = turn.state;
  turn = runTurn(
    state,
    pass,
    { type: 'switch', partyIndex: 1 },
    content,
    rng,
  );
  all.push(...turn.events);
  return { events: all, finalState: turn.state };
}

function abilitiesAndItems(): GoldenRun {
  const mon = makeMon({
    id: 'test-ability-mon',
    types: ['normal'],
    abilityId: 'test-ability',
  });
  const abilities: readonly AbilityRecord[] = [
    ...STANDARD_ABILITIES,
    makeAbility('test-ability', 'Test Ability', 'test-ability'),
  ];
  const content = buildBattleContent({
    abilities,
    items: [
      ...REAL_BALLS,
      makeItem({
        id: 'leftovers',
        name: 'Leftovers',
        holdable: true,
        consumable: false,
        behavior: { kind: 'handler', handlerId: 'leftovers' },
      }),
    ],
    species: [...STANDARD_SPECIES, mon.species],
    forms: [...STANDARD_FORMS, ...mon.forms],
    handlers: [battleAbility, leftoversHandler],
  });
  const rng = seededPrng(41);
  const battle = createBattle(
    singleBattle({
      playerSpecies: 'test-ability-mon',
      playerHp: 100,
      playerMoves: ['test-tackle'],
      playerExtra: {
        abilityId: 'test-ability',
        heldItemId: 'leftovers',
      },
    }),
    content,
    rng,
  );
  const all: BattleEvent[] = [...battle.events];
  const turn = runTurn(
    battle.state,
    move('test-tackle'),
    pass,
    content,
    rng,
  );
  all.push(...turn.events);
  return { events: all, finalState: turn.state };
}

function aiChoice(): GoldenRun {
  const content = buildBattleContent();
  const rng = seededPrng(51);
  const battle = createBattle(
    singleBattle({
      playerMoves: ['test-tackle'],
      opponentMoves: ['test-tackle', 'test-quick'],
    }),
    content,
    rng,
  );
  const all: BattleEvent[] = [...battle.events];
  let state = battle.state;
  let result = applyAction(
    state,
    { type: 'move', moveId: 'test-tackle' },
    content,
    rng,
  );
  all.push(...result.events);
  state = result.state;
  result = applyAction(
    state,
    { type: 'move', moveId: 'test-tackle' },
    content,
    rng,
  );
  all.push(...result.events);
  return { events: all, finalState: result.state };
}

function catchShakes(): GoldenRun {
  const content = buildBattleContent();
  const rng = seededPrng(6);
  const battle = createBattle(
    singleBattle({ opponentSpecies: 'test-normal' }),
    content,
    rng,
  );
  const all: BattleEvent[] = [...battle.events];
  const turn = runTurn(
    battle.state,
    { type: 'catch', ballId: 'poke-ball' },
    pass,
    content,
    rng,
  );
  all.push(...turn.events);
  return { events: all, finalState: turn.state };
}

function catchCriticalCapture(): GoldenRun {
  const easy = makeMon({
    id: 'test-easy-catch',
    types: ['normal'],
    catchRate: 255,
  });
  const content = buildBattleContent({
    species: [...STANDARD_SPECIES, easy.species],
    forms: [...STANDARD_FORMS, ...easy.forms],
    handlers: [],
  });
  const rng = seededPrng(7);
  const battle = createBattle(
    singleBattle({ opponentSpecies: 'test-easy-catch' }),
    content,
    rng,
  );
  const all: BattleEvent[] = [...battle.events];
  const turn = resolveTurn(
    battle.state,
    {
      player: { type: 'catch', ballId: 'poke-ball' },
      opponent: pass,
    },
    content,
    rng,
    {
      capture: {
        pokedexCaughtSpeciesIds: Array.from(
          { length: 601 },
          (_, index) => `sp-${index}`,
        ),
        catchingCharm: true,
      },
    },
  );
  all.push(...turn.events);
  return { events: all, finalState: turn.state };
}

function uniqueRetreat(): GoldenRun {
  const content = buildBattleContent();
  const rng = seededPrng(81);
  const battle = createBattle(
    singleBattle({
      kind: 'unique',
      playerSpecies: 'test-strong',
      opponentSpecies: 'test-frail',
      opponentHp: 1,
    }),
    content,
    rng,
  );
  const all: BattleEvent[] = [...battle.events];
  const turn = runTurn(
    battle.state,
    move('test-tackle'),
    pass,
    content,
    rng,
  );
  all.push(...turn.events);
  return { events: all, finalState: turn.state };
}

function uniqueCapture(): GoldenRun {
  const content = buildBattleContent();
  const rng = seededPrng(91);
  const battle = createBattle(
    singleBattle({
      kind: 'unique',
      opponentSpecies: 'test-normal',
    }),
    content,
    rng,
  );
  const all: BattleEvent[] = [...battle.events];
  const turn = resolveTurn(
    battle.state,
    {
      player: { type: 'catch', ballId: 'master-ball' },
      opponent: pass,
    },
    content,
    rng,
    { capture: { isNewSpecies: true } },
  );
  all.push(...turn.events);
  return { events: all, finalState: turn.state };
}

export const GOLDEN_SCENARIOS: readonly GoldenScenario[] = [
  { id: 'damage-and-crit', run: damageAndCrit },
  { id: 'priority-and-trick-room', run: priorityAndTrickRoom },
  { id: 'status-and-weather', run: statusAndWeather },
  { id: 'hazards-and-screens', run: hazardsAndScreens },
  { id: 'abilities-and-items', run: abilitiesAndItems },
  { id: 'ai-choice', run: aiChoice },
  { id: 'catch-shakes', run: catchShakes },
  { id: 'catch-critical-capture', run: catchCriticalCapture },
  { id: 'unique-retreat', run: uniqueRetreat },
  { id: 'unique-capture', run: uniqueCapture },
];
