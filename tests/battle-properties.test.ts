import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_REGISTRY,
  BATTLE_STATUS_IDS,
  HAZARD_MAX_LAYERS,
  TYPE_IDS,
  calculateDamage,
  chooseOpponentChoice,
  createBattle,
  resolveCatchAttempt,
  resolveTurn,
  seededPrng,
  serializeTranscript,
  statusBlockedByType,
  type BattleChoice,
  type BattleEvent,
  type BattleStatusId,
} from '@pokeworld/core';
import {
  REAL_BALLS,
  REAL_ITEMS,
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  buildBattleContent,
  constantRng,
  makeAbility,
  makeMove,
  makeMon,
  makeSpecies,
  singleBattle,
} from './support/battle-fixtures';
import { assertBattleStateInvariants } from './support/battle-invariants';

const PROPERTY_OPTIONS = { seed: 20261227, numRuns: 40 } as const;

function choiceOf(id: string): BattleChoice {
  return id === 'none' ? { type: 'none' } : { type: 'move', moveId: id };
}

function firstMoveSide(
  events: readonly BattleEvent[],
): 'player' | 'opponent' | undefined {
  return events.find(
    (
      event,
    ): event is Extract<BattleEvent, { kind: 'move-used' }> =>
      event.kind === 'move-used',
  )?.side;
}

describe('damage formula properties', () => {
  it('keeps every generated damage roll integral, positive, and monotonic', () => {
    fc.assert(
      fc.property(
        fc.record({
          level: fc.integer({ min: 1, max: 100 }),
          power: fc.integer({ min: 1, max: 250 }),
          attack: fc.integer({ min: 1, max: 400 }),
          defense: fc.integer({ min: 1, max: 400 }),
          critical: fc.boolean(),
          stab: fc.constantFrom(1, 1.5, 2),
          typeEffectiveness: fc.constantFrom(0, 0.25, 0.5, 1, 2, 4),
          weather: fc.constantFrom(0.5, 1, 1.5),
          terrain: fc.constantFrom(0.5, 1, 1.3),
          randomPercent: fc.integer({ min: 85, max: 100 }),
          burnApplies: fc.boolean(),
          screen: fc.constantFrom(0.5, 1),
          finalMultiplier: fc.constantFrom(1, 1.5),
        }),
        (factors) => {
          const damage = calculateDamage(factors);
          expect(Number.isInteger(damage)).toBe(true);
          expect(damage).toBeGreaterThanOrEqual(0);
          if (factors.typeEffectiveness === 0) {
            expect(damage).toBe(0);
          } else {
            expect(damage).toBeGreaterThanOrEqual(1);
          }

          const higherRoll = calculateDamage({
            ...factors,
            randomPercent: 100,
          });
          expect(higherRoll).toBeGreaterThanOrEqual(damage);

          const critical = calculateDamage({ ...factors, critical: true });
          expect(critical).toBeGreaterThanOrEqual(damage);

          const stronger = calculateDamage({
            ...factors,
            attack: factors.attack + 1,
          });
          expect(stronger).toBeGreaterThanOrEqual(damage);

          const tougher = calculateDamage({
            ...factors,
            defense: factors.defense + 1,
          });
          expect(tougher).toBeLessThanOrEqual(damage);
        },
      ),
      { seed: PROPERTY_OPTIONS.seed, numRuns: 200 },
    );
  });
});

const ACTION_MOVE_IDS = [
  'test-tackle',
  'test-quick',
  'test-fire-blast',
  'test-spore',
] as const;

const ACTION_CHOICES = [...ACTION_MOVE_IDS, 'none'] as const;
const ACTION_ARB = fc.array(
  fc.tuple(
    fc.constantFrom(...ACTION_CHOICES),
    fc.constantFrom(...ACTION_CHOICES),
  ),
  { minLength: 1, maxLength: 4 },
);

function runGeneratedTurns(
  seed: number,
  actions: readonly (readonly [string, string])[],
) {
  const content = buildBattleContent();
  const init = singleBattle({
    playerMoves: ACTION_MOVE_IDS,
    opponentMoves: ACTION_MOVE_IDS,
  });
  const rng = seededPrng(seed);
  const created = createBattle(init, content, rng);
  const events = [...created.events];
  const turns: ReturnType<typeof resolveTurn>[] = [];
  let state = created.state;
  for (const [player, opponent] of actions) {
    if (state.phase === 'ended') break;
    const result = resolveTurn(
      state,
      { player: choiceOf(player), opponent: choiceOf(opponent) },
      content,
      rng,
    );
    events.push(...result.events);
    turns.push(result);
    state = result.state;
  }
  return { created, turns, events, state };
}

describe('battle state properties', () => {
  it('preserves serializable state bounds through generated seeded turns', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0x7fffffff }),
        ACTION_ARB,
        (seed, actions) => {
          const run = runGeneratedTurns(seed, actions);
          expect(run.created.diagnostics).toEqual([]);
          assertBattleStateInvariants(run.created.state);
          for (const turn of run.turns) {
            expect(turn.diagnostics).toEqual([]);
            assertBattleStateInvariants(turn.state);
          }
        },
      ),
      PROPERTY_OPTIONS,
    );
  });

  it('replays generated seeded battles byte-identically', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0x7fffffff }),
        ACTION_ARB,
        (seed, actions) => {
          const first = runGeneratedTurns(seed, actions);
          const second = runGeneratedTurns(seed, actions);
          expect(serializeTranscript(second.events)).toBe(
            serializeTranscript(first.events),
          );
          expect(JSON.stringify(second.state)).toBe(JSON.stringify(first.state));
        },
      ),
      { ...PROPERTY_OPTIONS, numRuns: 25 },
    );
  });
});

const STATUS_MOVE_IDS: Readonly<Record<BattleStatusId, string>> = {
  brn: 'property-status-brn',
  par: 'property-status-par',
  psn: 'property-status-psn',
  tox: 'property-status-tox',
  slp: 'property-status-slp',
  frz: 'property-status-frz',
};

const STATUS_CONTENT = buildBattleContent({
  moves: [
    ...STANDARD_MOVES,
    ...BATTLE_STATUS_IDS.map((condition) =>
      makeMove({
        id: STATUS_MOVE_IDS[condition],
        type: 'water',
        category: 'status',
        target: 'normal',
        basePower: null,
        accuracy: 100,
        effect: { kind: 'status', condition },
      }),
    ),
  ],
});

describe('status properties', () => {
  it('applies status exactly by type immunity and never overwrites another status', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...TYPE_IDS),
        fc.constantFrom(...BATTLE_STATUS_IDS),
        fc.constantFrom(...BATTLE_STATUS_IDS, null),
        (targetType, condition, existing) => {
          const moveId = STATUS_MOVE_IDS[condition];
          const init = singleBattle({
            playerMoves: [moveId],
            opponentSpecies: `test-${targetType}`,
            opponentMoves: ['test-tackle'],
            ...(existing === null ? {} : { opponentExtra: { status: existing } }),
          });
          const created = createBattle(init, STATUS_CONTENT, constantRng(1));
          const result = resolveTurn(
            created.state,
            { player: { type: 'move', moveId }, opponent: { type: 'none' } },
            STATUS_CONTENT,
            constantRng(1),
          );
          expect(created.diagnostics).toEqual([]);
          expect(result.diagnostics).toEqual([]);

          const target = result.state.opponent.party[result.state.opponent.activeIndex]!;
          const expected =
            existing ??
            (statusBlockedByType(condition, [targetType]) ? null : condition);
          expect(
            target.status,
            `${condition} vs ${targetType} with existing ${existing}`,
          ).toBe(expected);
        },
      ),
      { ...PROPERTY_OPTIONS, numRuns: 100 },
    );
  });
});

describe('priority properties', () => {
  it('orders the higher-priority move first regardless of Speed', () => {
    fc.assert(
      fc.property(
        fc
          .tuple(
            fc.integer({ min: -3, max: 3 }),
            fc.integer({ min: -3, max: 3 }),
          )
          .filter(([playerPriority, opponentPriority]) => playerPriority !== opponentPriority),
        ([playerPriority, opponentPriority]) => {
          const playerMove = makeMove({
            id: 'property-priority-player',
            type: 'water',
            priority: playerPriority,
            basePower: 40,
          });
          const opponentMove = makeMove({
            id: 'property-priority-opponent',
            type: 'water',
            priority: opponentPriority,
            basePower: 40,
          });
          const content = buildBattleContent({
            moves: [...STANDARD_MOVES, playerMove, opponentMove],
          });
          const init = singleBattle({
            playerSpecies: 'test-bulky',
            opponentSpecies: 'test-bulky',
            playerMoves: [playerMove.id],
            opponentMoves: [opponentMove.id],
          });
          const result = resolveTurn(
            createBattle(init, content, constantRng(1)).state,
            {
              player: { type: 'move', moveId: playerMove.id },
              opponent: { type: 'move', moveId: opponentMove.id },
            },
            content,
            constantRng(1),
          );
          expect(result.diagnostics).toEqual([]);
          expect(firstMoveSide(result.events)).toBe(
            playerPriority > opponentPriority ? 'player' : 'opponent',
          );
        },
      ),
      PROPERTY_OPTIONS,
    );
  });

  it('breaks equal priority by Speed outside Trick Room', () => {
    const content = buildBattleContent();
    const run = (playerSpecies: string, opponentSpecies: string) => {
      const result = resolveTurn(
        createBattle(
          singleBattle({
            playerSpecies,
            opponentSpecies,
            playerMoves: ['test-tackle'],
            opponentMoves: ['test-tackle'],
          }),
          content,
          constantRng(1),
        ).state,
        {
          player: { type: 'move', moveId: 'test-tackle' },
          opponent: { type: 'move', moveId: 'test-tackle' },
        },
        content,
        constantRng(1),
      );
      return firstMoveSide(result.events);
    };
    expect(run('test-fast', 'test-slow')).toBe('player');
    expect(run('test-slow', 'test-fast')).toBe('opponent');
  });
});

const HAZARD_MOVE_IDS: Readonly<Record<string, string>> = {
  'stealth-rock': 'test-stealth-rock',
  spikes: 'test-spikes',
  'toxic-spikes': 'test-toxic-spikes',
  'sticky-web': 'test-sticky-web',
};
const HAZARD_IDS = Object.keys(HAZARD_MAX_LAYERS) as (keyof typeof HAZARD_MAX_LAYERS)[];

describe('hazard properties', () => {
  it('never exceeds the accepted layer maximum and advances one layer per use', () => {
    const content = buildBattleContent();
    fc.assert(
      fc.property(
        fc.constantFrom(...HAZARD_IDS),
        fc.integer({ min: 0, max: 5 }),
        (hazard, uses) => {
          const moveId = HAZARD_MOVE_IDS[hazard]!;
          const init = singleBattle({
            playerMoves: [moveId],
            opponentMoves: ['test-tackle'],
          });
          let state = createBattle(init, content, constantRng(1)).state;
          const maximum = HAZARD_MAX_LAYERS[hazard];
          expect(state.opponent.hazards[hazard]).toBe(0);
          for (let use = 1; use <= uses; use += 1) {
            const result = resolveTurn(
              state,
              { player: { type: 'move', moveId }, opponent: { type: 'none' } },
              content,
              constantRng(1),
            );
            expect(result.diagnostics).toEqual([]);
            state = result.state;
            expect(state.opponent.hazards[hazard]).toBe(
              Math.min(use, maximum),
            );
            for (const other of HAZARD_IDS) {
              if (other === hazard) continue;
              expect(state.opponent.hazards[other]).toBe(0);
            }
          }
          if (uses === 0) expect(state.opponent.hazards[hazard]).toBe(0);
        },
      ),
      PROPERTY_OPTIONS,
    );
  });
});

const IMMUNITY_ABILITIES = [
  {
    abilityId: 'levitate',
    name: 'Levitate',
    moveId: 'test-earthquake',
  },
  {
    abilityId: 'flash-fire',
    name: 'Flash Fire',
    moveId: 'test-fire-blast',
  },
  {
    abilityId: 'water-absorb',
    name: 'Water Absorb',
    moveId: 'test-water-gun',
  },
  {
    abilityId: 'volt-absorb',
    name: 'Volt Absorb',
    moveId: 'test-electric-blast',
  },
  {
    abilityId: 'motor-drive',
    name: 'Motor Drive',
    moveId: 'test-electric-blast',
  },
  {
    abilityId: 'storm-drain',
    name: 'Storm Drain',
    moveId: 'test-water-gun',
  },
  {
    abilityId: 'lightning-rod',
    name: 'Lightning Rod',
    moveId: 'test-electric-blast',
  },
  {
    abilityId: 'sap-sipper',
    name: 'Sap Sipper',
    moveId: 'test-drain',
  },
] as const;

const IMMUNITY_MONS = IMMUNITY_ABILITIES.map(({ abilityId }) =>
  makeMon({
    id: `property-${abilityId}`,
    types: ['normal'],
    abilityId,
  }),
);

const ABILITY_CONTENT = buildBattleContent({
  abilities: [
    makeAbility('battery', 'Battery'),
    ...IMMUNITY_ABILITIES.map(({ abilityId, name }) =>
      makeAbility(abilityId, name, abilityId),
    ),
  ],
  species: [
    ...STANDARD_SPECIES,
    ...IMMUNITY_MONS.map((fixture) => fixture.species),
  ],
  forms: [
    ...STANDARD_FORMS,
    ...IMMUNITY_MONS.flatMap((fixture) => fixture.forms),
  ],
});
const ITEM_CONTENT = buildBattleContent({ items: REAL_ITEMS });

describe('ability and item properties', () => {
  it('absorbs the matching type with every generated immunity ability', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 175 }),
        fc.constantFrom(...IMMUNITY_ABILITIES.map((entry) => entry.abilityId)),
        (hp, abilityId) => {
          const entry = IMMUNITY_ABILITIES.find(
            (candidate) => candidate.abilityId === abilityId,
          )!;
          const init = singleBattle({
            playerMoves: [entry.moveId],
            opponentMoves: ['test-tackle'],
            opponentSpecies: `property-${abilityId}`,
            opponentExtra: { abilityId, currentHp: hp },
          });
          const created = createBattle(init, ABILITY_CONTENT, constantRng(1));
          const before = created.state.opponent.party[0]!;
          const result = resolveTurn(
            created.state,
            {
              player: { type: 'move', moveId: entry.moveId },
              opponent: { type: 'none' },
            },
            ABILITY_CONTENT,
            constantRng(1),
          );
          expect(created.diagnostics).toEqual([]);
          expect(result.diagnostics).toEqual([]);
          const after = result.state.opponent.party[0]!;
          expect(
            result.events.filter(
              (event) => event.kind === 'damage' && event.side === 'opponent',
            ),
            abilityId,
          ).toEqual([]);
          expect(after.hp, abilityId).toBeGreaterThanOrEqual(before.hp);
        },
      ),
      PROPERTY_OPTIONS,
    );
  });

  it('heals with Leftovers and recoils with Life Orb by the accepted fractions', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 175 }), (hp) => {
        const created = createBattle(
          singleBattle({
            playerExtra: { currentHp: hp, heldItemId: 'leftovers' },
          }),
          ITEM_CONTENT,
          constantRng(1),
        );
        const before = created.state.player.party[0]!;
        const result = resolveTurn(
          created.state,
          { player: { type: 'none' }, opponent: { type: 'none' } },
          ITEM_CONTENT,
          constantRng(1),
        );
        expect(result.diagnostics).toEqual([]);
        const after = result.state.player.party[0]!;
        expect(after.hp).toBe(
          Math.min(
            before.maxHp,
            before.hp + Math.max(1, Math.floor(before.maxHp / 16)),
          ),
        );
      }),
      PROPERTY_OPTIONS,
    );

    fc.assert(
      fc.property(fc.integer({ min: 1, max: 175 }), (hp) => {
        const created = createBattle(
          singleBattle({
            playerMoves: ['test-tackle'],
            playerExtra: { currentHp: hp, heldItemId: 'life-orb' },
            opponentSpecies: 'test-bulky',
            opponentMoves: ['test-tackle'],
          }),
          ITEM_CONTENT,
          constantRng(1),
        );
        const before = created.state.player.party[0]!;
        const result = resolveTurn(
          created.state,
          {
            player: { type: 'move', moveId: 'test-tackle' },
            opponent: { type: 'none' },
          },
          ITEM_CONTENT,
          constantRng(1),
        );
        expect(result.diagnostics).toEqual([]);
        const after = result.state.player.party[0]!;
        expect(
          result.events.some(
            (event) => event.kind === 'damage' && event.side === 'opponent',
          ),
        ).toBe(true);
        expect(after.hp).toBe(
          Math.max(
            0,
            before.hp - Math.max(1, Math.floor(before.maxHp / 10)),
          ),
        );
      }),
      PROPERTY_OPTIONS,
    );
  });
});

const AI_MOVE_IDS = [
  'test-tackle',
  'test-quick',
  'test-fire-blast',
  'test-water-gun',
  'test-spore',
  'test-swords-dance',
  'self-destruct',
] as const;
const AI_CONTENT = buildBattleContent({
  moves: [
    ...STANDARD_MOVES,
    makeMove({ id: 'self-destruct', basePower: 250 }),
  ],
});

describe('AI choice properties', () => {
  it('chooses a legal deterministic move for every tier and avoids self-KO when an alternative exists', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('wild' as const, 'trainer' as const, 'boss' as const),
        fc.integer({ min: 0, max: 0x7fffffff }),
        fc.subarray(AI_MOVE_IDS, { minLength: 2, maxLength: 4 }),
        (tier, seed, moves) => {
          const init = singleBattle({
            kind: tier === 'wild' ? 'wild' : 'trainer',
            playerMoves: ['test-tackle'],
            opponentMoves: moves,
            ai: {
              tier,
              ...(tier === 'boss' ? { plan: {} } : {}),
            },
          });
          const created = createBattle(init, AI_CONTENT, seededPrng(seed));
          expect(created.diagnostics).toEqual([]);
          const first = chooseOpponentChoice(
            created.state,
            AI_CONTENT,
            seededPrng(seed),
          );
          const second = chooseOpponentChoice(
            created.state,
            AI_CONTENT,
            seededPrng(seed),
          );
          expect(second).toEqual(first);
          expect(first.type).toBe('move');
          if (first.type !== 'move') return;
          expect(moves).toContain(first.moveId);
          if (
            tier === 'wild' &&
            moves.includes('self-destruct') &&
            moves.length > 1
          ) {
            expect(first.moveId).not.toBe('self-destruct');
          }
        },
      ),
      PROPERTY_OPTIONS,
    );
  });
});

const CATCH_ARB = fc.record({
  ballIndex: fc.integer({ min: 0, max: REAL_BALLS.length - 1 }),
  seed: fc.integer({ min: 0, max: 0x7fffffff }),
  catchRate: fc.integer({ min: 1, max: 255 }),
  hp: fc.tuple(
    fc.integer({ min: 1, max: 100 }),
    fc.integer({ min: 1, max: 100 }),
  ),
  status: fc.constantFrom(...BATTLE_STATUS_IDS, null),
  isUltraBeast: fc.boolean(),
  targetLevel: fc.integer({ min: 1, max: 100 }),
  playerLevel: fc.integer({ min: 1, max: 100 }),
  weightKg: fc.integer({ min: 0, max: 500 }),
  baseSpeed: fc.integer({ min: 0, max: 200 }),
  targetType: fc.constantFrom(...TYPE_IDS),
  targetGender: fc.constantFrom('male', 'female', 'genderless'),
  playerGender: fc.constantFrom('male', 'female', 'genderless'),
  playerSpeciesMatchesTarget: fc.boolean(),
  turnsPassed: fc.integer({ min: 0, max: 10 }),
  inWater: fc.boolean(),
  inCave: fc.boolean(),
  isNight: fc.boolean(),
  isDusk: fc.boolean(),
  catchingCharm: fc.boolean(),
  targetEvolvesByMoonStone: fc.boolean(),
  caughtBefore: fc.boolean(),
  targetAbilityId: fc.constantFrom('battery', 'comatose'),
});

describe('catch shake properties', () => {
  it('produces only legal shake sequences for every ball and generated attempt', () => {
    fc.assert(
      fc.property(CATCH_ARB, (input) => {
        const species = makeSpecies({
          id: 'property-catch-target',
          catchRate: input.catchRate,
          isUltraBeast: input.isUltraBeast,
        });
        const maxHp = Math.max(input.hp[0], input.hp[1]);
        const currentHp = Math.min(input.hp[0], input.hp[1]);
        const ball = REAL_BALLS[input.ballIndex]!;
        const attempt = {
          species,
          target: {
            instanceId: 'property-catch-target',
            speciesId: species.id,
            formKey: species.id,
            level: input.targetLevel,
            currentHp,
            maxHp,
            status: input.status,
            gender: input.targetGender,
            types: [input.targetType] as const,
            weightKg: input.weightKg,
            baseSpeed: input.baseSpeed,
            abilityId: input.targetAbilityId,
            volatiles: [],
          },
          player: {
            speciesId: input.playerSpeciesMatchesTarget
              ? species.id
              : 'property-catch-player',
            gender: input.playerGender,
            level: input.playerLevel,
          },
          ball,
          turnsPassed: input.turnsPassed,
          context: {
            pokedexCaughtSpeciesIds: input.caughtBefore ? [species.id] : [],
            inWater: input.inWater,
            inCave: input.inCave,
            isNight: input.isNight,
            isDusk: input.isDusk,
            catchingCharm: input.catchingCharm,
          },
          rng: seededPrng(input.seed),
          targetEvolvesByMoonStone: input.targetEvolvesByMoonStone,
        };

        const result = resolveCatchAttempt(attempt, BATTLE_HANDLER_REGISTRY);
        const replay = resolveCatchAttempt(
          { ...attempt, rng: seededPrng(input.seed) },
          BATTLE_HANDLER_REGISTRY,
        );
        expect(replay).toEqual(result);

        const requiredChecks = result.critical ? 1 : 3;
        expect(result.catchRate).toBeGreaterThanOrEqual(0);
        expect(result.catchRate).toBeLessThanOrEqual(255);
        expect(result.checks.length).toBeLessThanOrEqual(requiredChecks);
        const expectedShakes = result.checks.every(Boolean)
          ? result.checks.length
          : result.checks.indexOf(false);
        expect(result.shakes).toBe(expectedShakes);
        expect(result.shakes).toBeLessThanOrEqual(requiredChecks);
        expect(result.caught).toBe(
          result.checks.length === requiredChecks &&
            result.checks.every(Boolean),
        );
        if (result.critical) expect(result.shakes).toBeLessThanOrEqual(1);
        if (result.ballGuaranteed) {
          expect(result.caught).toBe(true);
          expect(result.shakes).toBe(3);
          expect(result.checks).toEqual([true, true, true]);
        }
        expect(result.consumed).toBe(true);
      }),
      { ...PROPERTY_OPTIONS, numRuns: 120 },
    );
  });
});

type UniqueAction = 'attack' | 'flee' | 'defeat' | 'master-ball' | 'poke-ball';

describe('unique retreat and capture properties', () => {
  it('only reports a retreat instead of a capture for unique encounters', () => {
    const content = buildBattleContent();
    fc.assert(
      fc.property(
        fc.constantFrom('wild' as const, 'unique' as const),
        fc.constantFrom(
          'attack' as const,
          'flee' as const,
          'defeat' as const,
          'master-ball' as const,
          'poke-ball' as const,
        ),
        fc.integer({ min: 0, max: 0x7fffffff }),
        (kind, action: UniqueAction, seed) => {
          const init =
            action === 'attack'
              ? singleBattle({
                  kind,
                  playerSpecies: 'test-strong',
                  opponentSpecies: 'test-frail',
                  opponentHp: 1,
                  playerMoves: ['test-tackle'],
                  opponentMoves: ['test-tackle'],
                })
              : action === 'flee'
                ? singleBattle({ kind })
                : action === 'defeat'
                  ? singleBattle({
                      kind,
                      playerSpecies: 'test-frail',
                      playerHp: 1,
                      opponentSpecies: 'test-strong',
                      playerMoves: ['test-tackle'],
                      opponentMoves: ['test-tackle'],
                    })
                  : singleBattle({
                      kind,
                      playerMoves: ['test-tackle'],
                      opponentMoves: ['test-tackle'],
                    });
          const choice: BattleChoice =
            action === 'attack'
              ? { type: 'move', moveId: 'test-tackle' }
              : action === 'flee'
                ? { type: 'run' }
                : action === 'defeat'
                  ? { type: 'none' }
                  : {
                      type: 'catch',
                      ballId: action === 'master-ball' ? 'master-ball' : 'poke-ball',
                    };
          const opponentChoice: BattleChoice =
            action === 'defeat'
              ? { type: 'move', moveId: 'test-tackle' }
              : { type: 'none' };
          const rng = seededPrng(seed);
          const created = createBattle(init, content, rng);
          const result = resolveTurn(
            created.state,
            { player: choice, opponent: opponentChoice },
            content,
            rng,
          );
          expect(created.diagnostics).toEqual([]);
          expect(result.diagnostics).toEqual([]);

          const retreats = result.events.filter(
            (event) => event.kind === 'unique-retreat',
          );
          const outcome = result.outcome;

          if (kind === 'wild') {
            expect(retreats).toEqual([]);
            if (outcome !== null) expect(outcome.uniqueRetreat).toBe(false);
            if (action === 'attack') expect(outcome?.kind).toBe('victory');
            if (action === 'flee') expect(outcome?.kind).toBe('fled');
            if (action === 'defeat') expect(outcome?.kind).toBe('defeat');
            if (action === 'master-ball') {
              expect(outcome?.kind).toBe('captured');
              expect(outcome?.capture?.caught).toBe(true);
            }
            if (action === 'poke-ball' && outcome !== null) {
              expect(outcome.kind).toBe('captured');
              expect(outcome.capture?.caught).toBe(true);
            }
            return;
          }

          if (action === 'master-ball') {
            expect(outcome?.kind).toBe('captured');
            expect(outcome?.uniqueRetreat).toBe(false);
            expect(outcome?.capture?.caught).toBe(true);
            expect(retreats).toEqual([]);
            return;
          }
          if (action === 'poke-ball') {
            expect(retreats).toEqual([]);
            if (outcome !== null) {
              expect(outcome.kind).toBe('captured');
              expect(outcome.uniqueRetreat).toBe(false);
              expect(outcome.capture?.caught).toBe(true);
            }
            return;
          }

          expect(outcome).not.toBeNull();
          expect(outcome!.uniqueRetreat).toBe(true);
          expect(outcome!.capture).toBeNull();
          expect(retreats).toHaveLength(1);
          expect(outcome!.kind).toBe(
            action === 'attack'
              ? 'victory'
              : action === 'flee'
                ? 'fled'
                : 'defeat',
          );
        },
      ),
      PROPERTY_OPTIONS,
    );
  });
});
