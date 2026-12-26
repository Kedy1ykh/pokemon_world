import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_IMPLEMENTATIONS,
  createBattle,
  moveRecordSchema,
  resolveTurn,
  type BattleChoice,
  type BattleCombatantInit,
  type BattleContent,
  type BattleEvent,
  type BattleState,
  type Combatant,
  type FormRuntimeRecord,
  type MoveRecord,
  type SpeciesRecord,
} from '@pokeworld/core';
import {
  STANDARD_ABILITIES,
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  buildBattleContent,
  constantRng,
  makeBattleInit,
  makeCombatant,
  makeItem,
  makeMon,
  makeMove,
  makeSide,
  singleBattle,
} from './support/battle-fixtures';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const CANONICAL_MOVES: readonly MoveRecord[] = Object.values(
  (
    JSON.parse(
      readFileSync(
        path.join(repoRoot, 'content/pokemon/canonical/moves.json'),
        'utf8',
      ),
    ) as { records: Record<string, unknown> }
  ).records,
).map((raw) => moveRecordSchema.parse(raw));

function weightMon(id: string, weightKg: number): {
  species: SpeciesRecord;
  forms: FormRuntimeRecord[];
} {
  const mon = makeMon({ id, types: ['normal'] });
  mon.forms[0]!.weightKg = weightKg;
  return mon;
}

const CUSTOM_MONS = [
  makeMon({
    id: 'morpeko',
    types: ['electric'],
    battleForms: [
      { key: 'morpeko-hangry', types: ['dark'], baseStats: { atk: 110 } },
    ],
  }),
  makeMon({ id: 'test-firebird', types: ['fire', 'flying'] }),
  makeMon({
    id: 'test-tank',
    types: ['normal'],
    baseStats: { hp: 400, atk: 50, spa: 50 },
  }),
  makeMon({
    id: 'test-beat-user',
    types: ['normal'],
    baseStats: { atk: 100 },
  }),
  makeMon({
    id: 'test-beat-strong',
    types: ['normal'],
    baseStats: { atk: 200 },
  }),
  makeMon({ id: 'test-beat-weak', types: ['normal'], baseStats: { atk: 20 } }),
  makeMon({
    id: 'test-defuser',
    types: ['normal'],
    baseStats: { atk: 20, def: 200 },
  }),
  weightMon('test-weight-500', 500),
];

const CUSTOM_MOVES = [
  makeMove({
    id: 'test-fighting-80',
    type: 'fighting',
    category: 'physical',
    basePower: 80,
  }),
];

const TEST_ITEMS = [
  makeItem({
    id: 'oran-berry',
    name: 'Oran Berry',
    holdable: true,
    consumable: true,
  }),
];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...CANONICAL_MOVES, ...CUSTOM_MOVES],
  abilities: [...STANDARD_ABILITIES],
  items: TEST_ITEMS,
  species: [
    ...STANDARD_SPECIES,
    ...CUSTOM_MONS.map((mon) => mon.species),
  ],
  forms: [
    ...STANDARD_FORMS,
    ...CUSTOM_MONS.flatMap((mon) => mon.forms),
  ],
  handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
});

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

function eventOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }> | undefined {
  return events.find(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

function activeOf(
  state: BattleState,
  side: 'player' | 'opponent',
): Combatant {
  const sideState = side === 'player' ? state.player : state.opponent;
  return sideState.party[sideState.activeIndex]!;
}

function start(init: ReturnType<typeof singleBattle>): BattleState {
  return createBattle(init, CONTENT, constantRng(1)).state;
}

function startParties(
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

function takeTurn(
  state: BattleState,
  player: BattleChoice | string,
  opponent: BattleChoice | string = pass,
  rng = constantRng(1),
) {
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

function damageEvents(
  events: readonly BattleEvent[],
  side: 'player' | 'opponent',
  moveId?: string,
) {
  return events.filter(
    (event): event is Extract<BattleEvent, { kind: 'damage' }> =>
      event.kind === 'damage' &&
      event.side === side &&
      (moveId === undefined || event.moveId === moveId),
  );
}

function totalDamage(events: readonly BattleEvent[]): number {
  return damageEvents(events, 'opponent').reduce(
    (sum, event) => sum + event.amount,
    0,
  );
}

function opponentWith(moves?: readonly string[]): BattleCombatantInit {
  return makeCombatant({
    instanceId: 'opponent-1',
    speciesId: 'test-tank',
    ...(moves === undefined
      ? {}
      : { moves: moves.map((moveId) => ({ moveId })) }),
  });
}

describe('M2 move handlers batch A1', () => {
  it('confuses a target whose stats rose this turn with Alluring Voice', () => {
    const raised = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['alluring-voice'],
        opponentSpecies: 'test-fast',
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const hit = takeTurn(raised, 'alluring-voice', 'test-swords-dance');
    expect(
      activeOf(hit.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);

    const calm = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['alluring-voice'],
        opponentSpecies: 'test-fast',
      }),
    );
    const unboosted = takeTurn(calm, 'alluring-voice', pass);
    expect(
      activeOf(unboosted.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(false);
  });

  it('fails Ally Switch in singles', () => {
    const state = start(singleBattle({ playerMoves: ['ally-switch'] }));
    const result = takeTurn(state, 'ally-switch', pass);
    expect(eventOf(result.events, 'move-failed')?.moveId).toBe('ally-switch');
    expect(result.state.player.activeIndex).toBe(0);
  });

  it('traps with Anchor Shot unless the target is a Ghost', () => {
    const normal = start(
      singleBattle({
        playerMoves: ['anchor-shot'],
        opponentSpecies: 'test-tank',
      }),
    );
    const hit = takeTurn(normal, 'anchor-shot', pass);
    expect(
      activeOf(hit.state, 'opponent').volatiles.some(
        (volatile) => volatile.traps === true,
      ),
    ).toBe(true);
    expect(damageEvents(hit.events, 'opponent', 'anchor-shot')).toHaveLength(
      1,
    );

    const ghost = start(
      singleBattle({
        playerMoves: ['anchor-shot'],
        opponentSpecies: 'test-ghost',
      }),
    );
    const ghostHit = takeTurn(ghost, 'anchor-shot', pass);
    expect(damageEvents(ghostHit.events, 'opponent', 'anchor-shot')).toHaveLength(
      1,
    );
    expect(
      activeOf(ghostHit.state, 'opponent').volatiles.some(
        (volatile) => volatile.traps === true,
      ),
    ).toBe(false);
  });

  it('lowers the user defenses with Armor Cannon after damage', () => {
    const state = start(
      singleBattle({
        playerMoves: ['armor-cannon'],
        opponentSpecies: 'test-tank',
      }),
    );
    const result = takeTurn(state, 'armor-cannon', pass);
    const user = activeOf(result.state, 'player');
    expect(user.statStages.def).toBe(-1);
    expect(user.statStages.spd).toBe(-1);
    expect(damageEvents(result.events, 'opponent', 'armor-cannon')).toHaveLength(
      1,
    );
  });

  it('gates Aura Wheel on Morpeko and changes type by form', () => {
    const base = start(
      singleBattle({
        playerSpecies: 'morpeko',
        playerMoves: ['aura-wheel'],
        opponentSpecies: 'test-ground',
      }),
    );
    const immune = takeTurn(base, 'aura-wheel', pass);
    expect(damageEvents(immune.events, 'opponent', 'aura-wheel')).toHaveLength(0);
    expect(eventOf(immune.events, 'move-immune')?.moveId).toBe('aura-wheel');

    const hangry = start(
      singleBattle({
        playerSpecies: 'morpeko',
        playerExtra: { formKey: 'morpeko-hangry' },
        playerMoves: ['aura-wheel'],
        opponentSpecies: 'test-ground',
      }),
    );
    const hit = takeTurn(hangry, 'aura-wheel', pass);
    expect(damageEvents(hit.events, 'opponent', 'aura-wheel')).toHaveLength(1);
    expect(activeOf(hit.state, 'player').statStages.spe).toBe(1);

    const other = start(
      singleBattle({
        playerMoves: ['aura-wheel'],
        opponentSpecies: 'test-tank',
      }),
    );
    const failed = takeTurn(other, 'aura-wheel', pass);
    expect(eventOf(failed.events, 'move-failed')?.moveId).toBe('aura-wheel');
  });

  it('sets Aurora Veil only while snow is active', () => {
    const snow = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['aurora-veil'],
        opponentSpecies: 'test-fast',
        opponentMoves: ['test-snowscape'],
      }),
    );
    const veiled = takeTurn(snow, 'aurora-veil', 'test-snowscape');
    expect(veiled.state.player.screens['aurora-veil']).toBeGreaterThan(0);

    const clear = start(singleBattle({ playerMoves: ['aurora-veil'] }));
    const failed = takeTurn(clear, 'aurora-veil', pass);
    expect(failed.state.player.screens['aurora-veil']).toBe(0);
    expect(eventOf(failed.events, 'move-failed')?.moveId).toBe('aurora-veil');
  });

  it('raises Speed and lowers weight with Autotomize, failing at the cap', () => {
    const light = start(
      singleBattle({
        playerSpecies: 'test-weight-500',
        playerMoves: ['autotomize'],
      }),
    );
    const reduced = takeTurn(light, 'autotomize', pass);
    expect(activeOf(reduced.state, 'player').statStages.spe).toBe(2);
    expect(activeOf(reduced.state, 'player').weightKg).toBe(400);

    const capped = start(
      singleBattle({
        playerSpecies: 'test-weight-500',
        playerMoves: ['autotomize'],
        playerExtra: { statStages: { spe: 6 } },
      }),
    );
    const failed = takeTurn(capped, 'autotomize', pass);
    expect(activeOf(failed.state, 'player').statStages.spe).toBe(6);
    expect(activeOf(failed.state, 'player').weightKg).toBe(500);
    expect(eventOf(failed.events, 'move-failed')?.moveId).toBe('autotomize');
  });

  it('doubles Avalanche after being damaged by the target this turn', () => {
    const hurt = start(
      singleBattle({
        playerMoves: ['avalanche'],
        opponentMoves: ['test-tackle'],
      }),
    );
    const boosted = takeTurn(hurt, 'avalanche', 'test-tackle');
    const fresh = start(singleBattle({ playerMoves: ['avalanche'] }));
    const normal = takeTurn(fresh, 'avalanche', pass);
    expect(
      damageEvents(boosted.events, 'opponent', 'avalanche')[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(normal.events, 'opponent', 'avalanche')[0]!.amount,
    );
  });

  it('crashes on a missed Axe Kick and confuses on a hit', () => {
    const missState = start(
      singleBattle({
        playerMoves: ['axe-kick'],
        opponentSpecies: 'test-tank',
      }),
    );
    const before = activeOf(missState, 'player');
    const missed = takeTurn(missState, 'axe-kick', pass, constantRng(99));
    expect(activeOf(missed.state, 'player').hp).toBe(
      before.hp - Math.floor(before.maxHp / 2),
    );
    expect(damageEvents(missed.events, 'opponent', 'axe-kick')).toHaveLength(0);

    const hitState = start(
      singleBattle({
        playerMoves: ['axe-kick'],
        opponentSpecies: 'test-tank',
      }),
    );
    const hit = takeTurn(hitState, 'axe-kick', pass, constantRng(1));
    expect(damageEvents(hit.events, 'opponent', 'axe-kick')).toHaveLength(1);
    expect(
      activeOf(hit.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);
    expect(activeOf(hit.state, 'player').hp).toBe(
      activeOf(hitState, 'player').hp,
    );
  });

  it('blocks and poisons contact with Baneful Bunker', () => {
    const state = start(
      singleBattle({
        playerMoves: ['baneful-bunker'],
        opponentMoves: ['tackle'],
      }),
    );
    const result = takeTurn(state, 'baneful-bunker', 'tackle');
    expect(activeOf(result.state, 'opponent').status).toBe('psn');
    expect(activeOf(result.state, 'player').hp).toBe(
      activeOf(state, 'player').hp,
    );
    expect(damageEvents(result.events, 'player')).toHaveLength(0);
  });

  it('doubles Barb Barrage on poisoned targets and can poison', () => {
    const poisoned = start(
      singleBattle({
        playerMoves: ['barb-barrage'],
        opponentSpecies: 'test-tank',
        opponentExtra: { status: 'psn' },
      }),
    );
    const boosted = takeTurn(poisoned, 'barb-barrage', pass);
    const fresh = start(
      singleBattle({
        playerMoves: ['barb-barrage'],
        opponentSpecies: 'test-tank',
      }),
    );
    const normal = takeTurn(fresh, 'barb-barrage', pass);
    expect(
      damageEvents(boosted.events, 'opponent', 'barb-barrage')[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(normal.events, 'opponent', 'barb-barrage')[0]!.amount,
    );
    expect(activeOf(normal.state, 'opponent').status).toBe('psn');
  });

  it('hits Beat Up once per eligible party member using their base Attack', () => {
    const party = (allySpecies: string): BattleCombatantInit[] => [
      makeCombatant({
        instanceId: 'player-1',
        speciesId: 'test-beat-user',
        moves: [{ moveId: 'beat-up' }],
      }),
      makeCombatant({ instanceId: 'player-2', speciesId: allySpecies }),
    ];
    const strong = takeTurn(
      startParties(party('test-beat-strong'), [opponentWith()]),
      'beat-up',
      pass,
    );
    const weak = takeTurn(
      startParties(party('test-beat-weak'), [opponentWith()]),
      'beat-up',
      pass,
    );
    const strongHits = damageEvents(strong.events, 'opponent', 'beat-up');
    const weakHits = damageEvents(weak.events, 'opponent', 'beat-up');
    expect(strongHits).toHaveLength(2);
    expect(weakHits).toHaveLength(2);
    expect(totalDamage(strong.events)).toBeGreaterThan(
      totalDamage(weak.events),
    );

    const mixed = takeTurn(
      startParties(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-beat-user',
            moves: [{ moveId: 'beat-up' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-beat-strong',
            currentHp: 0,
          }),
          makeCombatant({
            instanceId: 'player-3',
            speciesId: 'test-beat-strong',
            status: 'brn',
          }),
          makeCombatant({
            instanceId: 'player-4',
            speciesId: 'test-beat-weak',
          }),
        ],
        [opponentWith()],
      ),
      'beat-up',
      pass,
    );
    expect(damageEvents(mixed.events, 'opponent', 'beat-up')).toHaveLength(2);
  });

  it('cuts half its HP for +6 Attack with Belly Drum, failing when too weak', () => {
    const state = start(singleBattle({ playerMoves: ['belly-drum'] }));
    const result = takeTurn(state, 'belly-drum', pass);
    const user = activeOf(result.state, 'player');
    expect(user.hp).toBe(user.maxHp - Math.floor(user.maxHp / 2));
    expect(user.statStages.atk).toBe(6);

    const half = start(
      singleBattle({ playerMoves: ['belly-drum'], playerHp: 60 }),
    );
    const failedHalf = takeTurn(half, 'belly-drum', pass);
    expect(activeOf(failedHalf.state, 'player').hp).toBe(60);
    expect(activeOf(failedHalf.state, 'player').statStages.atk).toBe(0);
    expect(eventOf(failedHalf.events, 'move-failed')?.moveId).toBe(
      'belly-drum',
    );

    const capped = start(
      singleBattle({
        playerMoves: ['belly-drum'],
        playerExtra: { statStages: { atk: 6 } },
      }),
    );
    const before = activeOf(capped, 'player').hp;
    const failedCapped = takeTurn(capped, 'belly-drum', pass);
    expect(activeOf(failedCapped.state, 'player').hp).toBe(before);
    expect(activeOf(failedCapped.state, 'player').statStages.atk).toBe(6);
  });

  it('forces Blast Burn to recharge on the following turn', () => {
    const state = start(
      singleBattle({
        playerMoves: ['blast-burn', 'test-tackle'],
        opponentSpecies: 'test-tank',
      }),
    );
    const first = takeTurn(state, 'blast-burn', pass);
    expect(
      activeOf(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'mustrecharge',
      ),
    ).toBe(true);
    const second = takeTurn(first.state, 'test-tackle', pass);
    expect(eventOf(second.events, 'move-blocked')?.reason).toBe('recharge');
    expect(
      damageEvents(second.events, 'opponent', 'test-tackle'),
    ).toHaveLength(0);
  });

  it('never misses Bleakwind Storm in rain and lowers Speed', () => {
    const rain = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['bleakwind-storm'],
        opponentSpecies: 'test-fast',
        opponentMoves: ['test-rain-dance'],
      }),
    );
    const hit = takeTurn(rain, 'bleakwind-storm', 'test-rain-dance', constantRng(99));
    expect(
      damageEvents(hit.events, 'opponent', 'bleakwind-storm'),
    ).toHaveLength(1);

    const clear = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['bleakwind-storm'],
        opponentSpecies: 'test-fast',
      }),
    );
    const missed = takeTurn(clear, 'bleakwind-storm', pass, constantRng(99));
    expect(
      damageEvents(missed.events, 'opponent', 'bleakwind-storm'),
    ).toHaveLength(0);

    const secondary = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['bleakwind-storm'],
        opponentSpecies: 'test-fast',
        opponentMoves: ['test-rain-dance'],
      }),
    );
    const lowered = takeTurn(
      secondary,
      'bleakwind-storm',
      'test-rain-dance',
      constantRng(1),
    );
    expect(activeOf(lowered.state, 'opponent').statStages.spe).toBe(-1);
  });

  it('never misses Blizzard in snow and can freeze', () => {
    const snow = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['blizzard'],
        opponentSpecies: 'test-fast',
        opponentMoves: ['test-snowscape'],
      }),
    );
    const hit = takeTurn(snow, 'blizzard', 'test-snowscape', constantRng(99));
    expect(damageEvents(hit.events, 'opponent', 'blizzard')).toHaveLength(1);

    const clear = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['blizzard'],
        opponentSpecies: 'test-fast',
      }),
    );
    const missed = takeTurn(clear, 'blizzard', pass, constantRng(99));
    expect(damageEvents(missed.events, 'opponent', 'blizzard')).toHaveLength(0);

    const frozen = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['blizzard'],
        opponentSpecies: 'test-fast',
        opponentMoves: ['test-snowscape'],
      }),
    );
    const chilled = takeTurn(
      frozen,
      'blizzard',
      'test-snowscape',
      constantRng(1),
    );
    expect(activeOf(chilled.state, 'opponent').status).toBe('frz');
  });

  it('traps with Block and refuses Ghost targets', () => {
    const state = startParties(
      [
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'block' }],
        }),
      ],
      [
        makeCombatant({ instanceId: 'opponent-1', speciesId: 'test-normal' }),
        makeCombatant({ instanceId: 'opponent-2', speciesId: 'test-normal' }),
      ],
    );
    const first = takeTurn(state, 'block', pass);
    expect(
      activeOf(first.state, 'opponent').volatiles.some(
        (volatile) => volatile.traps === true,
      ),
    ).toBe(true);
    const switchAttempt = resolveTurn(
      first.state,
      { player: pass, opponent: { type: 'switch', partyIndex: 1 } },
      CONTENT,
      constantRng(1),
    );
    expect(eventOf(switchAttempt.events, 'action-rejected')?.reason).toBe(
      'trapped',
    );

    const ghost = start(
      singleBattle({ playerMoves: ['block'], opponentSpecies: 'test-ghost' }),
    );
    const immune = takeTurn(ghost, 'block', pass);
    expect(eventOf(immune.events, 'move-immune')?.moveId).toBe('block');
    expect(
      activeOf(immune.state, 'opponent').volatiles.some(
        (volatile) => volatile.traps === true,
      ),
    ).toBe(false);
  });

  it('uses the user Defense stat for Body Press', () => {
    const body = start(
      singleBattle({
        playerSpecies: 'test-defuser',
        playerMoves: ['body-press'],
        opponentSpecies: 'test-tank',
      }),
    );
    const bodyResult = takeTurn(body, 'body-press', pass);
    const control = start(
      singleBattle({
        playerSpecies: 'test-defuser',
        playerMoves: ['test-fighting-80'],
        opponentSpecies: 'test-tank',
      }),
    );
    const controlResult = takeTurn(control, 'test-fighting-80', pass);
    expect(
      damageEvents(bodyResult.events, 'opponent', 'body-press')[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(controlResult.events, 'opponent', 'test-fighting-80')[0]!
        .amount,
    );
  });

  it('doubles Bolt Beak when the target has not moved or just switched in', () => {
    const actedFirst = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['bolt-beak'],
        opponentSpecies: 'test-fast',
        opponentMoves: ['test-tackle'],
      }),
    );
    const base = damageEvents(
      takeTurn(actedFirst, 'bolt-beak', 'test-tackle').events,
      'opponent',
      'bolt-beak',
    )[0]!.amount;

    const willMove = start(
      singleBattle({
        playerSpecies: 'test-fast',
        playerMoves: ['bolt-beak'],
        opponentSpecies: 'test-slow',
        opponentMoves: ['test-tackle'],
      }),
    );
    const boosted = damageEvents(
      takeTurn(willMove, 'bolt-beak', 'test-tackle').events,
      'opponent',
      'bolt-beak',
    )[0]!.amount;
    expect(boosted).toBeGreaterThan(base);

    const switching = startParties(
      [
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-slow',
          moves: [{ moveId: 'bolt-beak' }],
        }),
      ],
      [
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-fast',
          moves: [{ moveId: 'test-tackle' }],
        }),
        makeCombatant({
          instanceId: 'opponent-2',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ],
    );
    const switched = damageEvents(
      resolveTurn(
        switching,
        { player: move('bolt-beak'), opponent: { type: 'switch', partyIndex: 1 } },
        CONTENT,
        constantRng(1),
      ).events,
      'opponent',
      'bolt-beak',
    )[0]!.amount;
    expect(switched).toBeGreaterThan(base);
  });

  it('removes screens before dealing Brick Break damage', () => {
    const screened = start(
      singleBattle({
        playerMoves: ['brick-break'],
        opponentMoves: ['test-reflect'],
      }),
    );
    const turnOne = takeTurn(screened, pass, 'test-reflect');
    expect(turnOne.state.opponent.screens.reflect).toBeGreaterThan(0);
    const turnTwo = takeTurn(turnOne.state, 'brick-break', pass);
    expect(turnTwo.state.opponent.screens.reflect).toBe(0);

    const control = start(singleBattle({ playerMoves: ['brick-break'] }));
    const controlOne = takeTurn(control, pass, pass);
    const controlTwo = takeTurn(controlOne.state, 'brick-break', pass);
    expect(
      damageEvents(turnTwo.events, 'opponent', 'brick-break')[0]!.amount,
    ).toBe(damageEvents(controlTwo.events, 'opponent', 'brick-break')[0]!.amount);
  });

  it('doubles Brine on a target at half HP or less', () => {
    const low = start(
      singleBattle({
        playerMoves: ['brine'],
        opponentSpecies: 'test-tank',
        opponentHp: 200,
      }),
    );
    const lowResult = takeTurn(low, 'brine', pass);
    const full = start(
      singleBattle({
        playerMoves: ['brine'],
        opponentSpecies: 'test-tank',
      }),
    );
    const fullResult = takeTurn(full, 'brine', pass);
    expect(
      damageEvents(lowResult.events, 'opponent', 'brine')[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(fullResult.events, 'opponent', 'brine')[0]!.amount,
    );
  });

  it('eats a held berry and applies it with Bug Bite', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-normal',
        playerMoves: ['bug-bite'],
        opponentSpecies: 'test-tank',
        opponentExtra: { heldItemId: 'oran-berry' },
        playerHp: 40,
      }),
    );
    const result = takeTurn(state, 'bug-bite', pass);
    expect(activeOf(result.state, 'opponent').heldItemId).toBeNull();
    expect(activeOf(result.state, 'player').hp).toBe(50);
  });

  it('removes Fire with Burn Up, fails for non-Fire users, and restores on switch', () => {
    const state = startParties(
      [
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-firebird',
          moves: [{ moveId: 'burn-up' }],
        }),
        makeCombatant({ instanceId: 'player-2', speciesId: 'test-normal' }),
      ],
      [opponentWith()],
    );
    const burned = takeTurn(state, 'burn-up', pass);
    expect(activeOf(burned.state, 'player').types).toEqual(['flying']);
    const switched = resolveTurn(
      burned.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      CONTENT,
      constantRng(1),
    );
    expect(switched.state.player.party[0]!.types).toEqual(['fire', 'flying']);

    const nonFire = start(singleBattle({ playerMoves: ['burn-up'] }));
    const failed = takeTurn(nonFire, 'burn-up', pass);
    expect(eventOf(failed.events, 'move-failed')?.moveId).toBe('burn-up');
    expect(activeOf(failed.state, 'player').types).toEqual(['normal']);

    const mono = start(
      singleBattle({
        playerSpecies: 'test-fire',
        playerMoves: ['burn-up'],
        opponentSpecies: 'test-tank',
      }),
    );
    const monoResult = takeTurn(mono, 'burn-up', pass);
    expect(activeOf(monoResult.state, 'player').types).toEqual([]);
  });

  it('blocks and burns contact with Burning Bulwark', () => {
    const state = start(
      singleBattle({
        playerMoves: ['burning-bulwark'],
        opponentMoves: ['tackle'],
      }),
    );
    const result = takeTurn(state, 'burning-bulwark', 'tackle');
    expect(activeOf(result.state, 'opponent').status).toBe('brn');
    expect(activeOf(result.state, 'player').hp).toBe(
      activeOf(state, 'player').hp,
    );
  });

  it('burns a target whose stats rose this turn with Burning Jealousy', () => {
    const raised = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['burning-jealousy'],
        opponentSpecies: 'test-fast',
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const hit = takeTurn(raised, 'burning-jealousy', 'test-swords-dance');
    expect(activeOf(hit.state, 'opponent').status).toBe('brn');

    const calm = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['burning-jealousy'],
        opponentSpecies: 'test-fast',
      }),
    );
    const unboosted = takeTurn(calm, 'burning-jealousy', pass);
    expect(activeOf(unboosted.state, 'opponent').status).toBeNull();
  });

  it('changes type from the terrain with Camouflage and restores on switch', () => {
    const terrain = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['camouflage'],
        opponentSpecies: 'test-fast',
        opponentMoves: ['test-electric-terrain'],
      }),
    );
    const changed = takeTurn(terrain, 'camouflage', 'test-electric-terrain');
    expect(activeOf(changed.state, 'player').types).toEqual(['electric']);

    const noTerrain = start(singleBattle({ playerMoves: ['camouflage'] }));
    const failed = takeTurn(noTerrain, 'camouflage', pass);
    expect(eventOf(failed.events, 'move-failed')?.moveId).toBe('camouflage');
    expect(activeOf(failed.state, 'player').types).toEqual(['normal']);

    const state = startParties(
      [
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-slow',
          moves: [{ moveId: 'camouflage' }],
        }),
        makeCombatant({ instanceId: 'player-2', speciesId: 'test-normal' }),
      ],
      [
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-fast',
          moves: [{ moveId: 'test-electric-terrain' }],
        }),
      ],
    );
    const changedParty = takeTurn(
      state,
      'camouflage',
      'test-electric-terrain',
    );
    expect(activeOf(changedParty.state, 'player').types).toEqual(['electric']);
    const switched = resolveTurn(
      changedParty.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      CONTENT,
      constantRng(1),
    );
    expect(switched.state.player.party[0]!.types).toEqual(['normal']);
  });
});
