import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_IMPLEMENTATIONS,
  applyAction,
  createBattle,
  moveRecordSchema,
  resolveTurn,
  type BattleChoice,
  type BattleCombatantInit,
  type BattleContent,
  type BattleEvent,
  type BattleState,
  type Combatant,
  type MoveRecord,
} from '@pokeworld/core';
import {
  REAL_BALLS,
  STANDARD_ABILITIES,
  STANDARD_FORMS,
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
} from './support/battle-fixtures';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const canonicalMoveFile = JSON.parse(
  readFileSync(
    path.join(repoRoot, 'content/pokemon/canonical/moves.json'),
    'utf8',
  ),
) as { records: Record<string, unknown> };
const CANONICAL_MOVES = Object.values(canonicalMoveFile.records).map((raw) =>
  moveRecordSchema.parse(raw),
);

const CUSTOM_MOVES: readonly MoveRecord[] = [
  makeMove({
    id: 'test-fighting-100',
    type: 'fighting',
    category: 'physical',
    basePower: 100,
  }),
  makeMove({
    id: 'test-dark-100',
    type: 'dark',
    category: 'physical',
    basePower: 100,
  }),
  makeMove({
    id: 'test-normal-120',
    basePower: 120,
  }),
];

const ABILITY_RECORDS = [
  makeAbility('sheer-force', 'Sheer Force', 'sheer-force'),
  makeAbility('magic-bounce', 'Magic Bounce', 'magic-bounce'),
  makeAbility('sticky-hold', 'Sticky Hold'),
  makeAbility('multitype', 'Multitype'),
  makeAbility('insomnia', 'Insomnia'),
  makeAbility('infiltrator', 'Infiltrator'),
  makeAbility('comatose', 'Comatose'),
];

const DARKRAI = makeMon({ id: 'darkrai', types: ['dark'] });

const ABILITY_MONS = {
  'test-sheer': makeMon({
    id: 'test-sheer',
    types: ['normal'],
    abilityId: 'sheer-force',
  }),
  'test-magic-bounce': makeMon({
    id: 'test-magic-bounce',
    types: ['psychic'],
    abilityId: 'magic-bounce',
  }),
  'test-sticky-hold': makeMon({
    id: 'test-sticky-hold',
    types: ['normal'],
    abilityId: 'sticky-hold',
  }),
  'test-multitype': makeMon({
    id: 'test-multitype',
    types: ['normal'],
    abilityId: 'multitype',
  }),
  'test-infiltrator': makeMon({
    id: 'test-infiltrator',
    types: ['normal'],
    abilityId: 'infiltrator',
  }),
  'test-insomnia': makeMon({
    id: 'test-insomnia',
    types: ['normal'],
    abilityId: 'insomnia',
  }),
};

const ABILITY_MON_RECORDS = Object.values(ABILITY_MONS);

const TEST_ITEMS = [
  makeItem({ id: 'test-orb', name: 'Test Orb', holdable: true }),
  makeItem({ id: 'ability-shield', name: 'Ability Shield', holdable: true }),
];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...CANONICAL_MOVES, ...CUSTOM_MOVES],
  abilities: [...STANDARD_ABILITIES, ...ABILITY_RECORDS],
  items: [...REAL_BALLS, ...TEST_ITEMS],
  species: [
    ...STANDARD_SPECIES,
    DARKRAI.species,
    ...ABILITY_MON_RECORDS.map((mon) => mon.species),
  ],
  forms: [
    ...STANDARD_FORMS,
    ...DARKRAI.forms,
    ...ABILITY_MON_RECORDS.flatMap((mon) => mon.forms),
  ],
  handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
});

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

function combatant(
  instanceId: string,
  speciesId: string,
  moves: readonly string[],
  extra: Partial<BattleCombatantInit> = {},
): BattleCombatantInit {
  return makeCombatant({
    instanceId,
    speciesId,
    moves: moves.map((moveId) => ({ moveId })),
    ...extra,
  });
}

function startBattle(
  playerParty: readonly BattleCombatantInit[],
  opponentParty: readonly BattleCombatantInit[],
): BattleState {
  return createBattle(
    makeBattleInit({
      player: makeSide(playerParty),
      opponent: makeSide(opponentParty),
    }),
    CONTENT,
    constantRng(1),
  ).state;
}

type TurnResult = ReturnType<typeof resolveTurn>;

function takeTurn(
  state: BattleState,
  player: BattleChoice | string,
  opponent: BattleChoice | string = pass,
  rng = constantRng(1),
): TurnResult {
  return resolveTurn(
    state,
    {
      player: typeof player === 'string' ? move(player) : player,
      opponent: typeof opponent === 'string' ? move(opponent) : opponent,
    },
    CONTENT,
    rng,
  );
}

function activeOf(
  state: BattleState,
  side: 'player' | 'opponent',
): Combatant {
  const sideState = state[side];
  return sideState.party[sideState.activeIndex]!;
}

function eventsOf<K extends BattleEvent['kind']>(
  result: TurnResult,
  kind: K,
): Extract<BattleEvent, { kind: K }>[] {
  return result.events.filter(
    (event): event is Extract<BattleEvent, { kind: K }> => event.kind === kind,
  );
}

function damageEvents(
  result: TurnResult,
  side: 'player' | 'opponent',
  options: { moveId?: string; source?: string } = {},
): Extract<BattleEvent, { kind: 'damage' }>[] {
  return result.events.filter(
    (event): event is Extract<BattleEvent, { kind: 'damage' }> =>
      event.kind === 'damage' &&
      event.side === side &&
      (options.moveId === undefined || event.moveId === options.moveId) &&
      (options.source === undefined || event.source === options.source),
  );
}

function messages(result: TurnResult): string[] {
  return result.events.flatMap((event) =>
    'message' in event && typeof event.message === 'string'
      ? [event.message]
      : [],
  );
}

describe('batch move-a2 — damaging moves with riders', () => {
  it('ceaseless edge damages, lays Spikes, and honours Sheer Force', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['ceaseless-edge'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const hit = takeTurn(state, 'ceaseless-edge', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'ceaseless-edge' }),
    ).toHaveLength(1);
    expect(hit.state.opponent.hazards.spikes).toBe(1);

    const stacked = startBattle(
      [combatant('player-1', 'test-normal', ['ceaseless-edge'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    stacked.opponent.hazards.spikes = 3;
    const capped = takeTurn(stacked, 'ceaseless-edge', pass, constantRng(1));
    expect(capped.state.opponent.hazards.spikes).toBe(3);

    const substituted = startBattle(
      [combatant('player-1', 'test-normal', ['ceaseless-edge'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    substituted.opponent.party[0]!.volatiles.push({
      id: 'substitute',
      data: 400,
    });
    const throughSub = takeTurn(
      substituted,
      'ceaseless-edge',
      pass,
      constantRng(1),
    );
    expect(throughSub.state.opponent.hazards.spikes).toBe(1);

    const sheer = startBattle(
      [
        combatant('player-1', 'test-sheer', ['ceaseless-edge'], {
          abilityId: 'sheer-force',
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const suppressed = takeTurn(
      sheer,
      'ceaseless-edge',
      pass,
      constantRng(1),
    );
    expect(suppressed.state.opponent.hazards.spikes).toBe(0);
    expect(
      damageEvents(suppressed, 'opponent', { moveId: 'ceaseless-edge' }),
    ).toHaveLength(1);
  });

  it('chloroblast recoils for half the user max HP only when it damages', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['chloroblast'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const user = activeOf(state, 'player');
    const hit = takeTurn(state, 'chloroblast', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'chloroblast' }),
    ).toHaveLength(1);
    expect(activeOf(hit.state, 'player').hp).toBe(
      user.maxHp - Math.round(user.maxHp / 2),
    );
    expect(
      eventsOf(hit, 'recoil').some((event) => event.side === 'player'),
    ).toBe(true);

    const missState = startBattle(
      [combatant('player-1', 'test-normal', ['chloroblast'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const missed = takeTurn(missState, 'chloroblast', pass, constantRng(99));
    expect(eventsOf(missed, 'move-missed')).toHaveLength(1);
    expect(activeOf(missed.state, 'player').hp).toBe(user.maxHp);
  });

  it('clanging scales drops the user Defense only after the move hits', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['clanging-scales'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const hit = takeTurn(state, 'clanging-scales', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'clanging-scales' }),
    ).toHaveLength(1);
    expect(activeOf(hit.state, 'player').statStages.def).toBe(-1);

    const evasive = startBattle(
      [combatant('player-1', 'test-normal', ['clanging-scales'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: {
            atk: 0,
            def: 0,
            spa: 0,
            spd: 0,
            spe: 0,
            accuracy: 0,
            evasion: 6,
          },
        }),
      ],
    );
    const missed = takeTurn(evasive, 'clanging-scales', pass, constantRng(99));
    expect(eventsOf(missed, 'move-missed')).toHaveLength(1);
    expect(activeOf(missed.state, 'player').statStages.def).toBe(0);
  });

  it('close combat lowers the user Defense and Sp. Def only after it hits', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['close-combat'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const hit = takeTurn(state, 'close-combat', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'close-combat' }),
    ).toHaveLength(1);
    expect(activeOf(hit.state, 'player').statStages.def).toBe(-1);
    expect(activeOf(hit.state, 'player').statStages.spd).toBe(-1);

    const evasive = startBattle(
      [combatant('player-1', 'test-normal', ['close-combat'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: {
            atk: 0,
            def: 0,
            spa: 0,
            spd: 0,
            spe: 0,
            accuracy: 0,
            evasion: 6,
          },
        }),
      ],
    );
    const missed = takeTurn(evasive, 'close-combat', pass, constantRng(99));
    expect(eventsOf(missed, 'move-missed')).toHaveLength(1);
    expect(activeOf(missed.state, 'player').statStages.def).toBe(0);
    expect(activeOf(missed.state, 'player').statStages.spd).toBe(0);
  });
});

describe('batch move-a2 — conditional power and stat handling', () => {
  it('collision course boosts power only when the move is super effective', () => {
    const darkState = startBattle(
      [combatant('player-1', 'test-normal', ['collision-course'])],
      [combatant('opponent-1', 'test-dark', ['tackle'])],
    );
    const darkBoosted = takeTurn(
      darkState,
      'collision-course',
      pass,
      constantRng(1),
    );
    const darkBase = takeTurn(
      startBattle(
        [combatant('player-1', 'test-normal', ['test-fighting-100'])],
        [combatant('opponent-1', 'test-dark', ['tackle'])],
      ),
      'test-fighting-100',
      pass,
      constantRng(1),
    );
    expect(
      damageEvents(darkBoosted, 'opponent', { moveId: 'collision-course' })[0]!
        .amount,
    ).toBeGreaterThan(
      damageEvents(darkBase, 'opponent', { moveId: 'test-fighting-100' })[0]!
        .amount,
    );

    const neutral = takeTurn(
      startBattle(
        [combatant('player-1', 'test-normal', ['collision-course'])],
        [combatant('opponent-1', 'test-water', ['tackle'])],
      ),
      'collision-course',
      pass,
      constantRng(1),
    );
    const neutralBase = takeTurn(
      startBattle(
        [combatant('player-1', 'test-normal', ['test-fighting-100'])],
        [combatant('opponent-1', 'test-water', ['tackle'])],
      ),
      'test-fighting-100',
      pass,
      constantRng(1),
    );
    expect(
      damageEvents(neutral, 'opponent', { moveId: 'collision-course' })[0]!
        .amount,
    ).toBe(
      damageEvents(neutralBase, 'opponent', { moveId: 'test-fighting-100' })[0]!
        .amount,
    );
  });

  it('crush grip uses the target remaining HP for its base power', () => {
    const full = takeTurn(
      startBattle(
        [combatant('player-1', 'test-normal', ['crush-grip'])],
        [combatant('opponent-1', 'test-normal', ['tackle'])],
      ),
      'crush-grip',
      pass,
      constantRng(1),
    );
    const fullBaseline = takeTurn(
      startBattle(
        [combatant('player-1', 'test-normal', ['test-normal-120'])],
        [combatant('opponent-1', 'test-normal', ['tackle'])],
      ),
      'test-normal-120',
      pass,
      constantRng(1),
    );
    expect(
      damageEvents(full, 'opponent', { moveId: 'crush-grip' })[0]!.amount,
    ).toBe(
      damageEvents(fullBaseline, 'opponent', { moveId: 'test-normal-120' })[0]!
        .amount,
    );

    const damaged = (hp: number) =>
      damageEvents(
        takeTurn(
          startBattle(
            [combatant('player-1', 'test-normal', ['crush-grip'])],
            [
              combatant('opponent-1', 'test-normal', ['tackle'], {
                currentHp: hp,
              }),
            ],
          ),
          'crush-grip',
          pass,
          constantRng(1),
        ),
        'opponent',
        { moveId: 'crush-grip' },
      )[0]!.amount;
    const half = damaged(
      Math.floor(activeOf(startBattle(
        [combatant('player-1', 'test-normal', ['crush-grip'])],
        [combatant('opponent-1', 'test-normal', ['tackle'])],
      ), 'opponent').maxHp / 2),
    );
    const almostGone = damaged(1);
    expect(almostGone).toBeLessThan(half);
    expect(half).toBeLessThan(
      damageEvents(full, 'opponent', { moveId: 'crush-grip' })[0]!.amount,
    );
    expect(almostGone).toBeGreaterThan(0);
  });

  it('darkest lariat ignores the target Defense and evasion stages', () => {
    const boosted = takeTurn(
      startBattle(
        [combatant('player-1', 'test-normal', ['darkest-lariat'])],
        [
          combatant('opponent-1', 'test-normal', ['tackle'], {
            statStages: {
              atk: 0,
              def: 6,
              spa: 0,
              spd: 0,
              spe: 0,
              accuracy: 0,
              evasion: 6,
            },
          }),
        ],
      ),
      'darkest-lariat',
      pass,
      constantRng(99),
    );
    const plain = takeTurn(
      startBattle(
        [combatant('player-1', 'test-normal', ['darkest-lariat'])],
        [combatant('opponent-1', 'test-normal', ['tackle'])],
      ),
      'darkest-lariat',
      pass,
      constantRng(99),
    );
    expect(eventsOf(boosted, 'move-missed')).toHaveLength(0);
    expect(
      damageEvents(boosted, 'opponent', { moveId: 'darkest-lariat' })[0]!
        .amount,
    ).toBe(
      damageEvents(plain, 'opponent', { moveId: 'darkest-lariat' })[0]!.amount,
    );
  });

  it('clear smog removes the target stat changes unless a Substitute absorbs it', () => {
    const stages = {
      atk: 2,
      def: 2,
      spa: 2,
      spd: 2,
      spe: 2,
      accuracy: 2,
      evasion: 2,
    };
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['clear-smog'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: stages,
        }),
      ],
    );
    const hit = takeTurn(state, 'clear-smog', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'clear-smog' }),
    ).toHaveLength(1);
    expect(activeOf(hit.state, 'opponent').statStages).toEqual({
      atk: 0,
      def: 0,
      spa: 0,
      spd: 0,
      spe: 0,
      accuracy: 0,
      evasion: 0,
    });

    const subbed = startBattle(
      [combatant('player-1', 'test-normal', ['clear-smog'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: stages,
        }),
      ],
    );
    subbed.opponent.party[0]!.volatiles.push({
      id: 'substitute',
      data: 400,
    });
    const absorbed = takeTurn(subbed, 'clear-smog', pass, constantRng(1));
    expect(activeOf(absorbed.state, 'opponent').statStages.atk).toBe(2);
  });
});

describe('batch move-a2 — self, weather, and type-changing moves', () => {
  it('clangorous soul boosts every stat and pays a third of max HP', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['clangorous-soul'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const maxHp = activeOf(state, 'player').maxHp;
    const used = takeTurn(state, 'clangorous-soul', pass, constantRng(1));
    const user = activeOf(used.state, 'player');
    expect(user.statStages).toMatchObject({
      atk: 1,
      def: 1,
      spa: 1,
      spd: 1,
      spe: 1,
    });
    expect(user.hp).toBe(maxHp - Math.floor((maxHp * 33) / 100));

    const lowState = startBattle(
      [combatant('player-1', 'test-normal', ['clangorous-soul'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const lowMaxHp = activeOf(lowState, 'player').maxHp;
    const lowHp = Math.floor((lowMaxHp * 33) / 100);
    lowState.player.party[0]!.hp = lowHp;
    const low = takeTurn(lowState, 'clangorous-soul', pass, constantRng(1));
    expect(eventsOf(low, 'move-failed')).toHaveLength(1);
    expect(activeOf(low.state, 'player').statStages.atk).toBe(0);
    expect(activeOf(low.state, 'player').hp).toBe(lowHp);

    const maxedState = startBattle(
      [
        combatant('player-1', 'test-normal', ['clangorous-soul'], {
          statStages: {
            atk: 6,
            def: 6,
            spa: 6,
            spd: 6,
            spe: 6,
            accuracy: 0,
            evasion: 0,
          },
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const maxedHp = activeOf(maxedState, 'player').maxHp;
    const maxed = takeTurn(maxedState, 'clangorous-soul', pass, constantRng(1));
    expect(eventsOf(maxed, 'move-failed')).toHaveLength(1);
    expect(activeOf(maxed.state, 'player').hp).toBe(maxedHp);
  });

  it('chilly reception sets snow and switches the user out', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['chilly-reception']), combatant('player-2', 'test-normal', ['tackle'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const turn = takeTurn(state, 'chilly-reception', pass, constantRng(1));
    expect(turn.state.field.weather?.kind).toBe('snow');
    expect(eventsOf(turn, 'weather-set')).toHaveLength(1);
    expect(turn.state.phase).toBe('replacement');
    const replaced = applyAction(
      turn.state,
      { type: 'switch', partyIndex: 1 },
      CONTENT,
      constantRng(1),
    );
    expect(activeOf(replaced.state, 'player').instanceId).toBe('player-2');

    const snowy = startBattle(
      [combatant('player-1', 'test-normal', ['chilly-reception'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    snowy.field.weather = { kind: 'snow', turnsRemaining: 5 };
    const failed = takeTurn(snowy, 'chilly-reception', pass, constantRng(1));
    expect(eventsOf(failed, 'move-failed')).toHaveLength(1);
    expect(failed.state.field.weather?.kind).toBe('snow');
  });

  it('conversion changes the user type to its first move type', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['ember', 'conversion'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const used = takeTurn(state, 'conversion', pass, constantRng(1));
    expect(activeOf(used.state, 'player').types).toEqual(['fire']);
    expect(messages(used)).toContain(
      'Test Normal transformed into the Fire type!',
    );

    const already = startBattle(
      [combatant('player-1', 'test-fire', ['ember', 'conversion'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const failed = takeTurn(already, 'conversion', pass, constantRng(1));
    expect(eventsOf(failed, 'move-failed')).toHaveLength(1);
    expect(activeOf(failed.state, 'player').types).toEqual(['fire']);
  });

  it('conversion 2 chooses a type that resists the target last move', () => {
    const state = startBattle(
      [combatant('player-1', 'test-slow', ['conversion-2'])],
      [combatant('opponent-1', 'test-fast', ['ember'])],
    );
    const used = takeTurn(state, 'conversion-2', 'ember', constantRng(0));
    expect(activeOf(used.state, 'player').types).toEqual(['rock']);

    const first = startBattle(
      [combatant('player-1', 'test-fast', ['conversion-2'])],
      [combatant('opponent-1', 'test-slow', ['ember'])],
    );
    const failed = takeTurn(first, 'conversion-2', 'ember', constantRng(0));
    expect(eventsOf(failed, 'move-failed')).toHaveLength(1);
    expect(activeOf(failed.state, 'player').types).toEqual(['normal']);
  });
});

describe('batch move-a2 — status and ability interactions', () => {
  it('corrosive gas removes a held item unless Sticky Hold protects it', () => {
    const holding = startBattle(
      [combatant('player-1', 'test-normal', ['corrosive-gas'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          heldItemId: 'test-orb',
        }),
      ],
    );
    const removed = takeTurn(holding, 'corrosive-gas', pass, constantRng(1));
    expect(activeOf(removed.state, 'opponent').heldItemId).toBeNull();
    expect(
      eventsOf(removed, 'item-consumed').some(
        (event) => event.side === 'opponent' && event.itemId === 'test-orb',
      ),
    ).toBe(true);

    const sticky = startBattle(
      [combatant('player-1', 'test-normal', ['corrosive-gas'])],
      [
        combatant('opponent-1', 'test-sticky-hold', ['tackle'], {
          abilityId: 'sticky-hold',
          heldItemId: 'test-orb',
        }),
      ],
    );
    const blocked = takeTurn(sticky, 'corrosive-gas', pass, constantRng(1));
    expect(activeOf(blocked.state, 'opponent').heldItemId).toBe('test-orb');
    expect(eventsOf(blocked, 'move-failed')).toHaveLength(1);

    const bare = startBattle(
      [combatant('player-1', 'test-normal', ['corrosive-gas'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const failed = takeTurn(bare, 'corrosive-gas', pass, constantRng(1));
    expect(eventsOf(failed, 'move-failed')).toHaveLength(1);
  });

  it('doodle copies the target ability and fails on illegal or duplicate abilities', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['doodle'])],
      [
        combatant('opponent-1', 'test-insomnia', ['tackle'], {
          abilityId: 'insomnia',
        }),
      ],
    );
    const copied = takeTurn(state, 'doodle', pass, constantRng(1));
    expect(activeOf(copied.state, 'player').abilityId).toBe('insomnia');
    expect(messages(copied)).toContain(
      "Test Normal's Ability became Insomnia!",
    );

    const duplicate = startBattle(
      [
        combatant('player-1', 'test-insomnia', ['doodle'], {
          abilityId: 'insomnia',
        }),
      ],
      [
        combatant('opponent-1', 'test-insomnia', ['tackle'], {
          abilityId: 'insomnia',
        }),
      ],
    );
    const same = takeTurn(duplicate, 'doodle', pass, constantRng(1));
    expect(eventsOf(same, 'move-failed')).toHaveLength(1);

    const forbidden = startBattle(
      [combatant('player-1', 'test-normal', ['doodle'])],
      [
        combatant('opponent-1', 'test-multitype', ['tackle'], {
          abilityId: 'multitype',
        }),
      ],
    );
    const refused = takeTurn(forbidden, 'doodle', pass, constantRng(1));
    expect(eventsOf(refused, 'move-failed')).toHaveLength(1);
    expect(activeOf(refused.state, 'player').abilityId).toBe('battery');
  });

  it('dark void sleeps the target only when used by Darkrai', () => {
    const state = startBattle(
      [combatant('player-1', 'darkrai', ['dark-void'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const used = takeTurn(state, 'dark-void', pass, constantRng(1));
    expect(activeOf(used.state, 'opponent').status).toBe('slp');

    const impostor = startBattle(
      [combatant('player-1', 'test-normal', ['dark-void'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const failed = takeTurn(impostor, 'dark-void', pass, constantRng(99));
    expect(eventsOf(failed, 'move-failed')).toHaveLength(1);
    expect(eventsOf(failed, 'move-missed')).toHaveLength(0);
    expect(activeOf(failed.state, 'opponent').status).toBeNull();

    const bounced = takeTurn(
      startBattle(
        [combatant('player-1', 'darkrai', ['dark-void'])],
        [
          combatant('opponent-1', 'test-magic-bounce', ['tackle'], {
            abilityId: 'magic-bounce',
          }),
        ],
      ),
      'dark-void',
      pass,
      constantRng(1),
    );
    expect(activeOf(bounced.state, 'player').status).toBe('slp');
    expect(activeOf(bounced.state, 'opponent').status).toBeNull();
  });

  it('dire claw rolls its 50% status secondary and samples the status', () => {
    const statusAt = (value: number) =>
      activeOf(
        takeTurn(
          startBattle(
            [combatant('player-1', 'test-normal', ['dire-claw'])],
            [combatant('opponent-1', 'test-normal', ['tackle'])],
          ),
          'dire-claw',
          pass,
          constantRng(value),
        ).state,
        'opponent',
      ).status;
    expect(statusAt(1)).toBe('par');
    expect(statusAt(50)).toBeNull();
  });

  it('dizzy punch confuses the target only on its 20% secondary', () => {
    const confusedAt = (value: number) =>
      activeOf(
        takeTurn(
          startBattle(
            [combatant('player-1', 'test-normal', ['dizzy-punch'])],
            [combatant('opponent-1', 'test-normal', ['tackle'])],
          ),
          'dizzy-punch',
          pass,
          constantRng(value),
        ).state,
        'opponent',
      ).volatiles.some((volatile) => volatile.id === 'confusion');
    expect(confusedAt(1)).toBe(true);
    expect(confusedAt(50)).toBe(false);
  });
});

describe('batch move-a2 — reactionary and ability-suppressing moves', () => {
  it('comeuppance returns 1.5x the damage taken this turn and fails otherwise', () => {
    const state = startBattle(
      [combatant('player-1', 'test-slow', ['comeuppance'])],
      [combatant('opponent-1', 'test-fast', ['tackle'])],
    );
    const hit = takeTurn(state, 'comeuppance', 'tackle', constantRng(1));
    const taken = damageEvents(hit, 'player', { moveId: 'tackle' })[0]!.amount;
    expect(
      damageEvents(hit, 'opponent', { moveId: 'comeuppance' })[0]!.amount,
    ).toBe(Math.max(1, Math.floor(taken * 1.5)));

    const untouched = startBattle(
      [combatant('player-1', 'test-fast', ['comeuppance'])],
      [combatant('opponent-1', 'test-slow', ['tackle'])],
    );
    const failed = takeTurn(untouched, 'comeuppance', 'tackle', constantRng(1));
    expect(eventsOf(failed, 'move-failed')).toHaveLength(1);
    expect(
      damageEvents(failed, 'opponent', { moveId: 'comeuppance' }),
    ).toHaveLength(0);
  });

  it('core enforcer suppresses the target ability after it has moved', () => {
    const state = startBattle(
      [
        combatant('player-1', 'test-slow', ['core-enforcer', 'thunder-wave']),
      ],
      [
        combatant('opponent-1', 'test-magic-bounce', ['tackle'], {
          abilityId: 'magic-bounce',
        }),
      ],
    );
    const suppressed = takeTurn(state, 'core-enforcer', 'tackle', constantRng(1));
    expect(
      activeOf(suppressed.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'gastro-acid',
      ),
    ).toBe(true);

    const second = takeTurn(suppressed.state, 'thunder-wave', pass, constantRng(1));
    expect(activeOf(second.state, 'opponent').status).toBe('par');
    expect(activeOf(second.state, 'player').status).toBeNull();

    const control = startBattle(
      [
        combatant('player-1', 'test-fast', ['core-enforcer', 'thunder-wave']),
      ],
      [
        combatant('opponent-1', 'test-magic-bounce', ['tackle'], {
          abilityId: 'magic-bounce',
        }),
      ],
    );
    const bounced = takeTurn(control, 'core-enforcer', 'tackle', constantRng(1));
    expect(
      activeOf(bounced.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'gastro-acid',
      ),
    ).toBe(false);
    const reflected = takeTurn(bounced.state, 'thunder-wave', pass, constantRng(1));
    expect(activeOf(reflected.state, 'player').status).toBe('par');
    expect(activeOf(reflected.state, 'opponent').status).toBeNull();
  });

  it('core enforcer respects cantsuppress abilities and Ability Shield', () => {
    const cantsuppress = takeTurn(
      startBattle(
        [combatant('player-1', 'test-slow', ['core-enforcer'])],
        [
          combatant('opponent-1', 'test-multitype', ['tackle'], {
            abilityId: 'multitype',
          }),
        ],
      ),
      'core-enforcer',
      'tackle',
      constantRng(1),
    );
    expect(
      activeOf(cantsuppress.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'gastro-acid',
      ),
    ).toBe(false);

    const shielded = takeTurn(
      startBattle(
        [combatant('player-1', 'test-slow', ['core-enforcer'])],
        [
          combatant('opponent-1', 'test-fast', ['tackle'], {
            heldItemId: 'ability-shield',
          }),
        ],
      ),
      'core-enforcer',
      'tackle',
      constantRng(1),
    );
    expect(
      activeOf(shielded.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'gastro-acid',
      ),
    ).toBe(false);
  });

  it('core enforcer suppression ends when the target switches out and back in', () => {
    const state = startBattle(
      [combatant('player-1', 'test-slow', ['core-enforcer', 'thunder-wave'])],
      [
        combatant('opponent-1', 'test-magic-bounce', ['tackle'], {
          abilityId: 'magic-bounce',
        }),
        combatant('opponent-2', 'test-normal', ['tackle']),
      ],
    );
    const suppressed = takeTurn(
      state,
      'core-enforcer',
      'tackle',
      constantRng(1),
    );
    expect(
      activeOf(suppressed.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'gastro-acid',
      ),
    ).toBe(true);
    const out = takeTurn(suppressed.state, pass, {
      type: 'switch',
      partyIndex: 1,
    });
    const back = takeTurn(out.state, pass, {
      type: 'switch',
      partyIndex: 0,
    });
    expect(
      activeOf(back.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'gastro-acid',
      ),
    ).toBe(false);
    const reflected = takeTurn(
      back.state,
      'thunder-wave',
      pass,
      constantRng(1),
    );
    expect(activeOf(reflected.state, 'player').status).toBe('par');
    expect(activeOf(reflected.state, 'opponent').status).toBeNull();
  });

  it('destiny bond drags a fainting attacker down, toggles, and expires', () => {
    const doomed = startBattle(
      [combatant('player-1', 'test-fast', ['destiny-bond'], { currentHp: 1 })],
      [combatant('opponent-1', 'test-slow', ['tackle'])],
    );
    const traded = takeTurn(doomed, 'destiny-bond', 'tackle', constantRng(1));
    expect(activeOf(traded.state, 'player').fainted).toBe(true);
    expect(activeOf(traded.state, 'opponent').fainted).toBe(true);
    expect(eventsOf(traded, 'faint').length).toBeGreaterThanOrEqual(2);

    const surviving = startBattle(
      [combatant('player-1', 'test-fast', ['destiny-bond'])],
      [combatant('opponent-1', 'test-slow', ['tackle'])],
    );
    const healthy = takeTurn(surviving, 'destiny-bond', 'tackle', constantRng(1));
    expect(activeOf(healthy.state, 'player').fainted).toBe(false);
    expect(activeOf(healthy.state, 'opponent').fainted).toBe(false);

    const toggled = takeTurn(healthy.state, 'destiny-bond', pass, constantRng(1));
    expect(eventsOf(toggled, 'move-failed')).toHaveLength(1);
    expect(
      activeOf(toggled.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'destiny-bond',
      ),
    ).toBe(false);

    const otherMove = startBattle(
      [combatant('player-1', 'test-fast', ['destiny-bond', 'splash'])],
      [combatant('opponent-1', 'test-slow', ['tackle'])],
    );
    const armed = takeTurn(otherMove, 'destiny-bond', pass, constantRng(1));
    expect(
      activeOf(armed.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'destiny-bond',
      ),
    ).toBe(true);
    const disarmed = takeTurn(armed.state, 'splash', pass, constantRng(1));
    expect(
      activeOf(disarmed.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'destiny-bond',
      ),
    ).toBe(false);
  });
});

describe('batch move-a2 — trapping, two-turn, and delayed moves', () => {
  it('clamp traps the target, damages it each turn, and blocks switching', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['clamp'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle']),
        combatant('opponent-2', 'test-normal', ['tackle']),
      ],
    );
    const clamped = takeTurn(state, 'clamp', pass, constantRng(1));
    const target = activeOf(clamped.state, 'opponent');
    const trapped = target.volatiles.find(
      (volatile) => volatile.id === 'partially-trapped',
    );
    expect(trapped?.handlerId).toBe('clamp');
    expect(trapped?.traps).toBe(true);
    expect(trapped?.turnsRemaining).toBeGreaterThanOrEqual(5);
    expect(
      damageEvents(clamped, 'opponent', { source: 'other' })[0]!.amount,
    ).toBe(Math.max(1, Math.floor(target.maxHp / 8)));

    const switchAttempt = takeTurn(clamped.state, pass, {
      type: 'switch',
      partyIndex: 1,
    });
    expect(
      eventsOf(switchAttempt, 'action-rejected').some(
        (event) => event.reason === 'trapped',
      ),
    ).toBe(true);
  });

  it('dive is semi-invulnerable, then strikes on the following turn', () => {
    const state = startBattle(
      [combatant('player-1', 'test-fast', ['dive'])],
      [combatant('opponent-1', 'test-slow', ['tackle'])],
    );
    const charge = takeTurn(state, 'dive', 'tackle', constantRng(1));
    expect(
      activeOf(charge.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'semi-invulnerable',
      ),
    ).toBe(true);
    expect(
      eventsOf(charge, 'move-missed').some((event) =>
        event.message.includes('avoided the attack!'),
      ),
    ).toBe(true);
    expect(damageEvents(charge, 'player', { moveId: 'tackle' })).toHaveLength(0);

    const surf = takeTurn(charge.state, pass, pass, constantRng(1));
    expect(damageEvents(surf, 'opponent', { moveId: 'dive' })).toHaveLength(1);
    expect(
      activeOf(surf.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'semi-invulnerable',
      ),
    ).toBe(false);
    expect(activeOf(surf.state, 'player').lockedMove).toBeNull();
  });

  it('dive doubles Surf damage and ignores sandstorm while underwater', () => {
    const diveState = startBattle(
      [combatant('player-1', 'test-fast', ['dive'])],
      [combatant('opponent-1', 'test-slow', ['surf'])],
    );
    const dove = takeTurn(diveState, 'dive', 'surf', constantRng(1));
    expect(damageEvents(dove, 'player', { moveId: 'surf' })).toHaveLength(1);
    const control = takeTurn(
      startBattle(
        [combatant('player-1', 'test-fast', ['splash'])],
        [combatant('opponent-1', 'test-slow', ['surf'])],
      ),
      'splash',
      'surf',
      constantRng(1),
    );
    expect(
      damageEvents(dove, 'player', { moveId: 'surf' })[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(control, 'player', { moveId: 'surf' })[0]!.amount,
    );

    const sandState = startBattle(
      [combatant('player-1', 'test-fast', ['dive'])],
      [combatant('opponent-1', 'test-slow', ['sandstorm'])],
    );
    const sand = takeTurn(sandState, 'dive', 'sandstorm', constantRng(1));
    expect(
      damageEvents(sand, 'player', { source: 'weather' }),
    ).toHaveLength(0);

    const exposed = takeTurn(
      startBattle(
        [combatant('player-1', 'test-fast', ['splash'])],
        [combatant('opponent-1', 'test-slow', ['sandstorm'])],
      ),
      'splash',
      'sandstorm',
      constantRng(1),
    );
    expect(
      damageEvents(exposed, 'player', { source: 'weather' }),
    ).toHaveLength(1);
  });

  it('doom desire resolves on the next turn and cannot stack with a pending future move', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['doom-desire'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const scheduled = takeTurn(state, 'doom-desire', pass, constantRng(1));
    expect(
      damageEvents(scheduled, 'opponent', { moveId: 'doom-desire' }),
    ).toHaveLength(0);
    expect(
      scheduled.state.opponent.effects.some(
        (effect) => effect.id === 'doom-desire',
      ),
    ).toBe(true);
    const resolved = takeTurn(scheduled.state, pass, pass, constantRng(1));
    expect(
      damageEvents(resolved, 'opponent', { moveId: 'doom-desire' }),
    ).toHaveLength(1);
    expect(
      resolved.state.opponent.effects.some(
        (effect) => effect.id === 'doom-desire',
      ),
    ).toBe(false);

    const blocked = startBattle(
      [combatant('player-1', 'test-normal', ['doom-desire'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    blocked.opponent.effects.push({
      id: 'future-sight',
      handlerId: 'future-sight',
      turnsRemaining: 5,
      sourceSide: 'player',
      sourceInstanceId: 'player-1',
    });
    const refused = takeTurn(blocked, 'doom-desire', pass, constantRng(1));
    expect(eventsOf(refused, 'move-failed')).toHaveLength(1);
    expect(
      refused.state.opponent.effects.some(
        (effect) => effect.id === 'doom-desire',
      ),
    ).toBe(false);

    const later = takeTurn(
      startBattle(
        [combatant('player-1', 'test-normal', ['doom-desire', 'future-sight'])],
        [combatant('opponent-1', 'test-normal', ['tackle'])],
      ),
      'doom-desire',
      pass,
      constantRng(1),
    );
    const future = takeTurn(later.state, 'future-sight', pass, constantRng(1));
    expect(eventsOf(future, 'move-failed')).toHaveLength(1);
    expect(
      future.state.opponent.effects.some(
        (effect) => effect.id === 'future-sight',
      ),
    ).toBe(false);
  });
});

describe('batch move-a2 — side conditions and field moves', () => {
  it('court change swaps screens, hazards, and swappable side effects', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['court-change'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    state.player.hazards.spikes = 2;
    state.player.screens.reflect = 3;
    state.player.effects.push(
      {
        id: 'safeguard',
        handlerId: 'safeguard',
        turnsRemaining: 4,
        sourceSide: 'player',
      },
      {
        id: 'future-sight',
        handlerId: 'future-sight',
        turnsRemaining: 5,
        sourceSide: 'opponent',
        sourceInstanceId: 'opponent-1',
      },
    );
    state.opponent.hazards['stealth-rock'] = 1;
    state.opponent.screens['aurora-veil'] = 2;
    state.opponent.effects.push({
      id: 'tailwind',
      handlerId: 'tailwind',
      turnsRemaining: 4,
      sourceSide: 'opponent',
    });
    const swapped = takeTurn(state, 'court-change', pass, constantRng(1));
    expect(swapped.state.player.hazards['stealth-rock']).toBe(1);
    expect(swapped.state.player.hazards.spikes).toBe(0);
    expect(swapped.state.opponent.hazards.spikes).toBe(2);
    expect(swapped.state.opponent.hazards['stealth-rock']).toBe(0);
    expect(swapped.state.player.screens['aurora-veil']).toBe(1);
    expect(swapped.state.player.screens.reflect).toBe(0);
    expect(swapped.state.opponent.screens.reflect).toBe(2);
    expect(swapped.state.opponent.screens['aurora-veil']).toBe(0);
    expect(
      swapped.state.player.effects.some((effect) => effect.id === 'tailwind'),
    ).toBe(true);
    expect(
      swapped.state.player.effects.some((effect) => effect.id === 'safeguard'),
    ).toBe(false);
    expect(
      swapped.state.opponent.effects.some((effect) => effect.id === 'safeguard'),
    ).toBe(true);
    expect(
      swapped.state.opponent.effects.some((effect) => effect.id === 'tailwind'),
    ).toBe(false);
    expect(
      swapped.state.player.effects.some(
        (effect) => effect.id === 'future-sight',
      ),
    ).toBe(true);
    expect(
      swapped.state.opponent.effects.some(
        (effect) => effect.id === 'future-sight',
      ),
    ).toBe(false);
    expect(messages(swapped)).toContain('The side conditions were swapped!');

    const empty = startBattle(
      [combatant('player-1', 'test-normal', ['court-change'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const failed = takeTurn(empty, 'court-change', pass, constantRng(1));
    expect(eventsOf(failed, 'move-failed')).toHaveLength(1);
  });

  it('crafty shield blocks status moves for one turn only', () => {
    const state = startBattle(
      [combatant('player-1', 'test-fast', ['crafty-shield', 'splash'])],
      [combatant('opponent-1', 'test-slow', ['thunder-wave'])],
    );
    const shielded = takeTurn(state, 'crafty-shield', 'thunder-wave', constantRng(1));
    expect(activeOf(shielded.state, 'player').status).toBeNull();
    expect(
      shielded.events.some(
        (event) =>
          'message' in event &&
          typeof event.message === 'string' &&
          event.message.includes('Crafty Shield'),
      ),
    ).toBe(true);

    const expired = takeTurn(
      shielded.state,
      'splash',
      'thunder-wave',
      constantRng(1),
    );
    expect(activeOf(expired.state, 'player').status).toBe('par');

    const attacking = startBattle(
      [combatant('player-1', 'test-fast', ['crafty-shield'])],
      [combatant('opponent-1', 'test-slow', ['tackle'])],
    );
    const hit = takeTurn(attacking, 'crafty-shield', 'tackle', constantRng(1));
    expect(damageEvents(hit, 'player', { moveId: 'tackle' })).toHaveLength(1);
  });

  it('defog clears hazards, screens, terrain, and lowers evasion', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['defog'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: {
            atk: 0,
            def: 0,
            spa: 0,
            spd: 0,
            spe: 0,
            accuracy: 0,
            evasion: 1,
          },
        }),
      ],
    );
    state.opponent.hazards.spikes = 2;
    state.opponent.screens.reflect = 2;
    state.opponent.effects.push({
      id: 'safeguard',
      handlerId: 'safeguard',
      turnsRemaining: 4,
      sourceSide: 'opponent',
    });
    state.player.hazards['stealth-rock'] = 1;
    state.field.terrain = { kind: 'grassy', turnsRemaining: 5 };
    const cleared = takeTurn(state, 'defog', pass, constantRng(1));
    expect(activeOf(cleared.state, 'opponent').statStages.evasion).toBe(0);
    expect(cleared.state.opponent.hazards.spikes).toBe(0);
    expect(cleared.state.opponent.screens.reflect).toBe(0);
    expect(
      cleared.state.opponent.effects.some((effect) => effect.id === 'safeguard'),
    ).toBe(false);
    expect(cleared.state.player.hazards['stealth-rock']).toBe(0);
    expect(cleared.state.field.terrain).toBeNull();
    expect(eventsOf(cleared, 'terrain-end')).toHaveLength(1);

    const nothing = startBattle(
      [combatant('player-1', 'test-normal', ['defog'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: {
            atk: 0,
            def: 0,
            spa: 0,
            spd: 0,
            spe: 0,
            accuracy: 0,
            evasion: -6,
          },
        }),
      ],
    );
    const failed = takeTurn(nothing, 'defog', pass, constantRng(1));
    expect(eventsOf(failed, 'move-failed')).toHaveLength(1);
  });

  it('defog skips the evasion drop behind a Substitute unless the user infiltrates', () => {
    const stages = {
      atk: 0,
      def: 0,
      spa: 0,
      spd: 0,
      spe: 0,
      accuracy: 0,
      evasion: 2,
    };
    const subbed = startBattle(
      [combatant('player-1', 'test-normal', ['defog'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: stages,
        }),
      ],
    );
    subbed.opponent.party[0]!.volatiles.push({ id: 'substitute', data: 400 });
    subbed.opponent.hazards.spikes = 1;
    const blocked = takeTurn(subbed, 'defog', pass, constantRng(1));
    expect(activeOf(blocked.state, 'opponent').statStages.evasion).toBe(2);
    expect(blocked.state.opponent.hazards.spikes).toBe(0);

    const infiltrated = startBattle(
      [
        combatant('player-1', 'test-infiltrator', ['defog'], {
          abilityId: 'infiltrator',
        }),
      ],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: stages,
        }),
      ],
    );
    infiltrated.opponent.party[0]!.volatiles.push({
      id: 'substitute',
      data: 400,
    });
    const through = takeTurn(infiltrated, 'defog', pass, constantRng(1));
    expect(activeOf(through.state, 'opponent').statStages.evasion).toBe(1);
  });
});
