import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_IMPLEMENTATIONS,
  createBattle,
  moveRecordSchema,
  resolveTurn,
  type AbilityRecord,
  type BattleChoice,
  type BattleContent,
  type BattleEvent,
  type BattleState,
  type FormRuntimeRecord,
  type MoveRecord,
  type SpeciesRecord,
} from '@pokeworld/core';
import {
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
  makeMon,
  makeMove,
  makeSide,
  singleBattle,
} from './support/battle-fixtures';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const canonicalMoves = JSON.parse(
  readFileSync(
    path.join(repoRoot, 'content/pokemon/canonical/moves.json'),
    'utf8',
  ),
) as { records: Record<string, unknown> };
const CANONICAL_MOVES: readonly MoveRecord[] = Object.values(
  canonicalMoves.records,
).map((raw) => moveRecordSchema.parse(raw));

const ABILITY_RECORDS: readonly AbilityRecord[] = [
  makeAbility('fluffy', 'Fluffy', 'fluffy'),
];

const CUSTOM_MONS: readonly {
  species: SpeciesRecord;
  forms: FormRuntimeRecord[];
}[] = [
  makeMon({ id: 'test-bird-fire', types: ['flying', 'fire'] }),
  makeMon({ id: 'test-fluffy', types: ['normal'], abilityId: 'fluffy' }),
];

const CUSTOM_MOVES: readonly MoveRecord[] = [
  makeMove({ id: 'test-fire-75', type: 'fire', basePower: 75 }),
  makeMove({ id: 'test-fire-150', type: 'fire', basePower: 150 }),
  makeMove({ id: 'test-contact', basePower: 40, flags: ['contact'] }),
  makeMove({ id: 'test-half-accuracy', basePower: 40, accuracy: 50 }),
  makeMove({
    id: 'test-normal-120-special',
    type: 'normal',
    category: 'special',
    basePower: 120,
  }),
];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...CANONICAL_MOVES, ...CUSTOM_MOVES],
  abilities: [...STANDARD_ABILITIES, ...ABILITY_RECORDS],
  items: REAL_ITEMS,
  species: [...STANDARD_SPECIES, ...CUSTOM_MONS.map((mon) => mon.species)],
  forms: [...STANDARD_FORMS, ...CUSTOM_MONS.flatMap((mon) => mon.forms)],
  handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
});

type Side = 'player' | 'opponent';

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

function start(init: ReturnType<typeof singleBattle>): BattleState {
  return createBattle(init, CONTENT, constantRng(1)).state;
}

type TurnResult = ReturnType<typeof resolveTurn>;

function attack(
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

function active(state: BattleState, side: Side) {
  const sideState = state[side];
  return sideState.party[sideState.activeIndex]!;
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

function damageEvents(
  result: TurnResult,
  options: { side?: Side; moveId?: string; source?: string } = {},
) {
  return eventsOf(result.events, 'damage').filter(
    (event) =>
      (options.side === undefined || event.side === options.side) &&
      (options.moveId === undefined || event.moveId === options.moveId) &&
      (options.source === undefined || event.source === options.source),
  );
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

describe('M2 move batch d2 — status, utility, and damage handlers', () => {
  it('always lands Storm Throw as a critical hit', () => {
    const result = attack(
      start(
        singleBattle({
          playerMoves: ['storm-throw'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'storm-throw',
    );
    expect(
      eventsOf(result.events, 'critical-hit').some(
        (event) => event.moveId === 'storm-throw',
      ),
    ).toBe(true);
    expect(damageEvents(result, { moveId: 'storm-throw' })).toHaveLength(1);
  });

  it('confuses with Strange Steam only when the secondary roll succeeds', () => {
    const state = start(
      singleBattle({
        playerMoves: ['strange-steam'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const confused = attack(state, 'strange-steam', pass, constantRng(1));
    expect(
      active(confused.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);

    const notConfused = attack(state, 'strange-steam', pass, constantRng(50));
    expect(
      active(notConfused.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(false);
    expect(
      damageEvents(notConfused, { moveId: 'strange-steam' }),
    ).toHaveLength(1);
  });

  it('Strength Sap lowers Attack and heals by the target Attack stat', () => {
    const state = start(
      singleBattle({
        playerMoves: ['strength-sap'],
        opponentMoves: ['test-swords-dance'],
        playerHp: 50,
      }),
    );
    const targetAttack = active(state, 'opponent').stats.atk;
    const playerMaxHp = active(state, 'player').maxHp;
    const result = attack(state, 'strength-sap');
    expect(active(result.state, 'opponent').statStages.atk).toBe(-1);
    expect(active(result.state, 'player').hp).toBe(
      Math.min(playerMaxHp, 50 + targetAttack),
    );
    expect(eventOf(result.events, 'move-failed')).toBeUndefined();

    const capped = attack(
      start(
        singleBattle({
          playerMoves: ['strength-sap'],
          opponentMoves: ['test-swords-dance'],
          opponentExtra: { statStages: { atk: -6 } },
        }),
      ),
      'strength-sap',
    );
    expect(eventOf(capped.events, 'move-failed')).toBeDefined();
    expect(active(capped.state, 'opponent').statStages.atk).toBe(-6);

    const full = attack(
      start(
        singleBattle({
          playerMoves: ['strength-sap'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'strength-sap',
    );
    expect(eventOf(full.events, 'move-failed')).toBeUndefined();
    expect(active(full.state, 'opponent').statStages.atk).toBe(-1);
  });

  it('Substitute pays a quarter max HP, blocks damage, and fails when too weak', () => {
    const state = start(
      singleBattle({
        playerMoves: ['substitute'],
        opponentMoves: ['test-tackle'],
      }),
    );
    const maxHp = active(state, 'player').maxHp;
    const result = attack(state, 'substitute');
    const player = active(result.state, 'player');
    expect(player.hp).toBe(maxHp - Math.floor(maxHp / 4));
    expect(
      player.volatiles.find((volatile) => volatile.id === 'substitute')?.data,
    ).toBe(Math.floor(maxHp / 4));

    const blocked = attack(result.state, pass, 'test-tackle');
    expect(active(blocked.state, 'player').hp).toBe(player.hp);
    expect(
      active(blocked.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'substitute',
      ),
    ).toBe(true);

    const again = attack(result.state, 'substitute');
    expect(eventOf(again.events, 'move-failed')).toBeDefined();
    expect(active(again.state, 'player').hp).toBe(player.hp);

    const weak = attack(
      start(
        singleBattle({
          playerMoves: ['substitute'],
          opponentMoves: ['test-tackle'],
          playerHp: 40,
        }),
      ),
      'substitute',
    );
    expect(eventOf(weak.events, 'move-failed')).toBeDefined();
    expect(active(weak.state, 'player').hp).toBe(40);
    expect(
      active(weak.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'substitute',
      ),
    ).toBe(false);
  });

  it('Sunsteel Strike ignores the target Ability', () => {
    const withAbility = (abilityId: string, moveId: string) =>
      attack(
        start(
          singleBattle({
            playerMoves: [moveId],
            opponentSpecies:
              abilityId === 'fluffy' ? 'test-fluffy' : 'test-normal',
            opponentMoves: ['test-swords-dance'],
            opponentExtra: { abilityId },
          }),
        ),
        moveId,
      );

    const inertHit = withAbility('battery', 'sunsteel-strike');
    const fluffyHit = withAbility('fluffy', 'sunsteel-strike');
    expect(
      damageEvents(fluffyHit, { moveId: 'sunsteel-strike' })[0]?.amount,
    ).toBe(damageEvents(inertHit, { moveId: 'sunsteel-strike' })[0]?.amount);

    // Control: Fluffy does halve a contact move that does not ignore it.
    const contactInert = withAbility('battery', 'test-contact');
    const contactFluffy = withAbility('fluffy', 'test-contact');
    expect(
      damageEvents(contactFluffy, { moveId: 'test-contact' })[0]?.amount,
    ).toBeLessThan(
      damageEvents(contactInert, { moveId: 'test-contact' })[0]?.amount ?? 0,
    );
  });

  it('Supercell Slam crashes on a miss and on Protect, but not on a hit', () => {
    const state = start(
      singleBattle({
        playerMoves: ['supercell-slam'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const hit = attack(state, 'supercell-slam');
    expect(damageEvents(hit, { moveId: 'supercell-slam' })).toHaveLength(1);
    expect(active(hit.state, 'player').hp).toBe(
      active(hit.state, 'player').maxHp,
    );

    const missState = start(
      singleBattle({
        playerMoves: ['supercell-slam'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const missed = attack(
      missState,
      'supercell-slam',
      pass,
      constantRng(99),
    );
    expect(
      damageEvents(missed, { side: 'opponent', moveId: 'supercell-slam' }),
    ).toHaveLength(0);
    expect(active(missed.state, 'player').hp).toBe(
      active(missed.state, 'player').maxHp -
        Math.floor(active(missed.state, 'player').maxHp / 2),
    );

    const protectedState = start(
      singleBattle({
        playerMoves: ['supercell-slam'],
        opponentMoves: ['detect'],
      }),
    );
    const guarded = attack(protectedState, 'supercell-slam', 'detect');
    expect(eventOf(guarded.events, 'move-missed')).toBeDefined();
    expect(active(guarded.state, 'player').hp).toBe(
      active(guarded.state, 'player').maxHp -
        Math.floor(active(guarded.state, 'player').maxHp / 2),
    );
  });

  it('Surging Strikes hits three times, each critically', () => {
    const result = attack(
      start(
        singleBattle({
          playerMoves: ['surging-strikes'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'surging-strikes',
    );
    const hits = damageEvents(result, { moveId: 'surging-strikes' });
    expect(hits).toHaveLength(3);
    expect(hits.every((event) => event.amount > 0)).toBe(true);
    expect(
      eventsOf(result.events, 'critical-hit').filter(
        (event) => event.moveId === 'surging-strikes',
      ),
    ).toHaveLength(3);
    expect(eventOf(result.events, 'multi-hit')?.hits).toBe(3);
  });

  it('Syrup Bomb lowers Speed each turn and ends when its source leaves', () => {
    const state = start(
      singleBattle({
        playerMoves: ['syrup-bomb'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const first = attack(state, 'syrup-bomb');
    const target = active(first.state, 'opponent');
    expect(
      target.volatiles.some((volatile) => volatile.id === 'syrup-bomb'),
    ).toBe(true);
    expect(target.statStages.spe).toBe(-1);

    let current = first.state;
    for (let turn = 2; turn <= 4; turn += 1) {
      current = attack(current, pass, pass).state;
    }
    expect(active(current, 'opponent').statStages.spe).toBe(-4);
    expect(
      active(current, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'syrup-bomb',
      ),
    ).toBe(false);

    const switchState = start(
      makeBattleInit({
        player: makeSide([
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'syrup-bomb' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ]),
        opponent: makeSide([
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ]),
      }),
    );
    const bombed = attack(switchState, 'syrup-bomb');
    expect(active(bombed.state, 'opponent').statStages.spe).toBe(-1);
    const switched = attack(bombed.state, {
      type: 'switch',
      partyIndex: 1,
    });
    expect(
      active(switched.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'syrup-bomb',
      ),
    ).toBe(false);
    expect(active(switched.state, 'opponent').statStages.spe).toBe(-1);
  });

  it('Take Heart cures status and raises Sp. Atk and Sp. Def; fails at caps', () => {
    const cured = attack(
      start(
        singleBattle({
          playerMoves: ['take-heart'],
          opponentMoves: ['test-swords-dance'],
          playerExtra: { status: 'brn' },
        }),
      ),
      'take-heart',
    );
    expect(active(cured.state, 'player').status).toBeNull();
    expect(active(cured.state, 'player').statStages.spa).toBe(1);
    expect(active(cured.state, 'player').statStages.spd).toBe(1);
    expect(eventOf(cured.events, 'move-failed')).toBeUndefined();

    const capped = attack(
      start(
        singleBattle({
          playerMoves: ['take-heart'],
          opponentMoves: ['test-swords-dance'],
          playerExtra: { statStages: { spa: 6, spd: 6 } },
        }),
      ),
      'take-heart',
    );
    expect(eventOf(capped.events, 'move-failed')).toBeDefined();

    const statusOnly = attack(
      start(
        singleBattle({
          playerMoves: ['take-heart'],
          opponentMoves: ['test-swords-dance'],
          playerExtra: {
            status: 'brn',
            statStages: { spa: 6, spd: 6 },
          },
        }),
      ),
      'take-heart',
    );
    expect(eventOf(statusOnly.events, 'move-failed')).toBeUndefined();
    expect(active(statusOnly.state, 'player').status).toBeNull();
  });

  it('Tar Shot lowers Speed and doubles Fire effectiveness', () => {
    const state = start(
      singleBattle({
        playerMoves: ['tar-shot', 'test-fire-blast'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const tarred = attack(state, 'tar-shot');
    expect(active(tarred.state, 'opponent').statStages.spe).toBe(-1);
    expect(
      active(tarred.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'tar-shot',
      ),
    ).toBe(true);

    const hit = attack(tarred.state, 'test-fire-blast');
    expect(
      eventsOf(hit.events, 'effectiveness').some(
        (event) =>
          event.moveId === 'test-fire-blast' &&
          event.effectiveness === 'super-effective',
      ),
    ).toBe(true);
    expect(
      damageEvents(hit, { moveId: 'test-fire-blast' }),
    ).toHaveLength(1);
  });

  it('Teatime makes both actives eat their Berries and fails when none hold one', () => {
    const state = start(
      singleBattle({
        playerMoves: ['teatime'],
        opponentMoves: ['test-swords-dance'],
        playerHp: 50,
        opponentHp: 50,
        playerExtra: { heldItemId: 'sitrus-berry' },
        opponentExtra: { heldItemId: 'sitrus-berry' },
      }),
    );
    const maxHp = active(state, 'player').maxHp;
    const result = attack(state, 'teatime');
    const player = active(result.state, 'player');
    const opponent = active(result.state, 'opponent');
    expect(player.heldItemId).toBeNull();
    expect(opponent.heldItemId).toBeNull();
    expect(player.hp).toBe(Math.min(maxHp, 50 + Math.floor(maxHp / 4)));
    expect(opponent.hp).toBe(Math.min(maxHp, 50 + Math.floor(maxHp / 4)));

    const empty = attack(
      start(
        singleBattle({
          playerMoves: ['teatime'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'teatime',
    );
    expect(eventOf(empty.events, 'move-failed')).toBeDefined();
  });

  it('Techno Blast deals Normal damage unless a Drive changes its type', () => {
    const basic = attack(
      start(
        singleBattle({
          playerMoves: ['techno-blast'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'techno-blast',
    );
    expect(damageEvents(basic, { moveId: 'techno-blast' })).toHaveLength(1);

    const ghost = start(
      singleBattle({
        playerMoves: ['techno-blast'],
        opponentSpecies: 'test-ghost',
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const immune = attack(ghost, 'techno-blast');
    expect(eventOf(immune.events, 'move-immune')).toBeDefined();

    const driven = attack(
      start(
        singleBattle({
          playerMoves: ['techno-blast'],
          opponentSpecies: 'test-ghost',
          opponentMoves: ['test-swords-dance'],
          playerExtra: { heldItemId: 'burn-drive' },
        }),
      ),
      'techno-blast',
    );
    expect(eventOf(driven.events, 'move-immune')).toBeUndefined();
    expect(damageEvents(driven, { moveId: 'techno-blast' })).toHaveLength(1);
  });

  it('Telekinesis grants Ground immunity and perfect accuracy, then expires', () => {
    const state = start(
      singleBattle({
        playerMoves: ['telekinesis', 'test-earthquake'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const lifted = attack(state, 'telekinesis');
    expect(
      active(lifted.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'telekinesis',
      ),
    ).toBe(true);

    const targetHp = active(lifted.state, 'opponent').hp;
    const quake = attack(lifted.state, 'test-earthquake');
    expect(eventOf(quake.events, 'move-immune')?.moveId).toBe(
      'test-earthquake',
    );
    expect(active(quake.state, 'opponent').hp).toBe(targetHp);

    const expired = attack(quake.state, pass, pass).state;
    expect(
      active(expired, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'telekinesis',
      ),
    ).toBe(false);

    const evasive = start(
      singleBattle({
        playerMoves: ['telekinesis', 'test-half-accuracy'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { statStages: { evasion: 6 } },
      }),
    );
    const liftedEvasive = attack(evasive, 'telekinesis');
    const accurate = attack(
      liftedEvasive.state,
      'test-half-accuracy',
      pass,
      constantRng(50),
    );
    expect(
      damageEvents(accurate, { moveId: 'test-half-accuracy' }),
    ).toHaveLength(1);

    const noLift = start(
      singleBattle({
        playerMoves: ['test-half-accuracy'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { statStages: { evasion: 6 } },
      }),
    );
    const missed = attack(noLift, 'test-half-accuracy', pass, constantRng(50));
    expect(eventOf(missed.events, 'move-missed')?.moveId).toBe(
      'test-half-accuracy',
    );

    const smacked = attack(
      start(
        singleBattle({
          playerMoves: ['telekinesis'],
          opponentMoves: ['test-swords-dance'],
          opponentExtra: {
            volatiles: [
              {
                id: 'smack-down',
                handlerId: 'smack-down',
                sourceSide: 'opponent',
                sourceMoveId: 'smack-down',
              },
            ],
          },
        }),
      ),
      'telekinesis',
    );
    expect(eventOf(smacked.events, 'move-failed')).toBeDefined();
    expect(
      active(smacked.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'telekinesis',
      ),
    ).toBe(false);
  });

  it('Teleport self-switches only when a benched Pokémon is available', () => {
    const withBench = start(
      makeBattleInit({
        player: makeSide([
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'teleport' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ]),
        opponent: makeSide([
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ]),
      }),
    );
    const switched = attack(withBench, 'teleport');
    expect(switched.state.phase).toBe('replacement');
    expect(switched.state.pendingReplacement).toEqual({
      side: 'player',
      reason: 'self-switch',
    });

    const solo = attack(
      start(
        singleBattle({
          playerMoves: ['teleport'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'teleport',
    );
    expect(eventOf(solo.events, 'move-failed')).toBeDefined();
    expect(solo.state.phase).toBe('active');
  });

  it('Temper Flare doubles after a failed move last turn', () => {
    const failedFirst = attack(
      start(
        singleBattle({
          playerMoves: ['sucker-punch', 'temper-flare'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'sucker-punch',
      'test-swords-dance',
    );
    expect(eventOf(failedFirst.events, 'move-failed')).toBeDefined();
    const afterFailure = attack(
      failedFirst.state,
      'temper-flare',
      'test-swords-dance',
    );

    const succeededFirst = attack(
      start(
        singleBattle({
          playerMoves: ['test-tackle', 'temper-flare'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-tackle',
      'test-swords-dance',
    );
    expect(eventOf(succeededFirst.events, 'move-failed')).toBeUndefined();
    const afterSuccess = attack(
      succeededFirst.state,
      'temper-flare',
      'test-swords-dance',
    );

    const baseline150 = attack(
      start(
        singleBattle({
          playerMoves: ['test-fire-150'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-fire-150',
    );
    const baseline75 = attack(
      start(
        singleBattle({
          playerMoves: ['test-fire-75'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-fire-75',
    );
    expect(
      damageEvents(afterFailure, { moveId: 'temper-flare' })[0]?.amount,
    ).toBe(damageEvents(baseline150, { moveId: 'test-fire-150' })[0]?.amount);
    expect(
      damageEvents(afterSuccess, { moveId: 'temper-flare' })[0]?.amount,
    ).toBe(damageEvents(baseline75, { moveId: 'test-fire-75' })[0]?.amount);
  });

  it('Tera Starstorm uses its base 120 BP Normal attack', () => {
    const result = attack(
      start(
        singleBattle({
          playerMoves: ['tera-starstorm'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'tera-starstorm',
    );
    const baseline = attack(
      start(
        singleBattle({
          playerMoves: ['test-normal-120-special'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-normal-120-special',
    );
    expect(
      damageEvents(result, { moveId: 'tera-starstorm' })[0]?.amount,
    ).toBe(
      damageEvents(baseline, { moveId: 'test-normal-120-special' })[0]?.amount,
    );
  });

  it('Thief steals only when the user is empty-handed and the hit is not blocked', () => {
    const stolen = attack(
      start(
        singleBattle({
          playerMoves: ['thief'],
          opponentMoves: ['test-swords-dance'],
          opponentExtra: { heldItemId: 'charcoal' },
        }),
      ),
      'thief',
    );
    expect(active(stolen.state, 'player').heldItemId).toBe('charcoal');
    expect(active(stolen.state, 'opponent').heldItemId).toBeNull();

    const alreadyHolding = attack(
      start(
        singleBattle({
          playerMoves: ['thief'],
          opponentMoves: ['test-swords-dance'],
          playerExtra: { heldItemId: 'leftovers' },
          opponentExtra: { heldItemId: 'charcoal' },
        }),
      ),
      'thief',
    );
    expect(active(alreadyHolding.state, 'player').heldItemId).toBe(
      'leftovers',
    );
    expect(active(alreadyHolding.state, 'opponent').heldItemId).toBe(
      'charcoal',
    );

    const behindSubstitute = attack(
      start(
        singleBattle({
          playerMoves: ['thief'],
          opponentMoves: ['test-swords-dance'],
          opponentExtra: {
            heldItemId: 'charcoal',
            volatiles: [
              {
                id: 'substitute',
                data: 100,
                sourceSide: 'opponent',
                sourceMoveId: 'substitute',
              },
            ],
          },
        }),
      ),
      'thief',
    );
    expect(active(behindSubstitute.state, 'player').heldItemId).toBeNull();
    expect(active(behindSubstitute.state, 'opponent').heldItemId).toBe(
      'charcoal',
    );
  });

  it('Thousand Arrows hits Flying neutrally, keeps other type factors, and knocks down', () => {
    const flying = attack(
      start(
        singleBattle({
          playerMoves: ['thousand-arrows'],
          opponentSpecies: 'test-flying',
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'thousand-arrows',
    );
    expect(eventOf(flying.events, 'move-immune')).toBeUndefined();
    expect(
      active(flying.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'smack-down',
      ),
    ).toBe(true);

    const neutral = attack(
      start(
        singleBattle({
          playerMoves: ['thousand-arrows'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'thousand-arrows',
    );
    expect(
      damageEvents(flying, { moveId: 'thousand-arrows' })[0]?.amount,
    ).toBe(
      damageEvents(neutral, { moveId: 'thousand-arrows' })[0]?.amount,
    );

    const birdFire = attack(
      start(
        singleBattle({
          playerMoves: ['thousand-arrows'],
          opponentSpecies: 'test-bird-fire',
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'thousand-arrows',
    );
    const fire = attack(
      start(
        singleBattle({
          playerMoves: ['thousand-arrows'],
          opponentSpecies: 'test-fire',
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'thousand-arrows',
    );
    expect(
      damageEvents(birdFire, { moveId: 'thousand-arrows' })[0]?.amount,
    ).toBe(damageEvents(fire, { moveId: 'thousand-arrows' })[0]?.amount);

    const balloon = attack(
      start(
        singleBattle({
          playerMoves: ['thousand-arrows'],
          opponentMoves: ['test-swords-dance'],
          opponentExtra: { heldItemId: 'air-balloon' },
        }),
      ),
      'thousand-arrows',
    );
    expect(eventOf(balloon.events, 'move-immune')).toBeUndefined();
    expect(
      damageEvents(balloon, { moveId: 'thousand-arrows' }),
    ).toHaveLength(1);
    expect(active(balloon.state, 'opponent').heldItemId).toBeNull();
  });

  it('Thousand Waves traps the target unless a Substitute absorbs it', () => {
    const state = start(
      makeBattleInit({
        player: makeSide([
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'thousand-waves' }],
          }),
        ]),
        opponent: makeSide([
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
          makeCombatant({
            instanceId: 'opponent-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ]),
      }),
    );
    const first = attack(state, 'thousand-waves');
    expect(
      active(first.state, 'opponent').volatiles.some(
        (volatile) => volatile.traps === true,
      ),
    ).toBe(true);
    const attempted = attack(first.state, pass, {
      type: 'switch',
      partyIndex: 1,
    });
    expect(eventOf(attempted.events, 'action-rejected')?.reason).toBe(
      'trapped',
    );
    expect(attempted.state.opponent.activeIndex).toBe(0);

    const sub = attack(
      start(
        singleBattle({
          playerMoves: ['thousand-waves'],
          opponentMoves: ['test-swords-dance'],
          opponentExtra: {
            volatiles: [
              {
                id: 'substitute',
                data: 100,
                sourceSide: 'opponent',
                sourceMoveId: 'substitute',
              },
            ],
          },
        }),
      ),
      'thousand-waves',
    );
    expect(
      active(sub.state, 'opponent').volatiles.some(
        (volatile) => volatile.traps === true,
      ),
    ).toBe(false);
  });

  it('Throat Chop blocks sound moves for two turns', () => {
    const state = start(
      singleBattle({
        playerMoves: ['throat-chop'],
        opponentMoves: ['hyper-voice', 'test-tackle'],
      }),
    );
    const first = attack(state, 'throat-chop');
    expect(
      active(first.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'throat-chop',
      ),
    ).toBe(true);

    const blocked = attack(first.state, pass, 'hyper-voice');
    expect(eventOf(blocked.events, 'move-blocked')?.reason).toBe('throat-chop');
    expect(damageEvents(blocked, { moveId: 'hyper-voice' })).toHaveLength(0);

    const after = attack(blocked.state, pass, 'hyper-voice');
    expect(
      damageEvents(after, { moveId: 'hyper-voice' }).length,
    ).toBeGreaterThan(0);
  });

  it('Thunder Cage traps and deals residual damage, boosted by Binding Band', () => {
    const state = start(
      singleBattle({
        playerMoves: ['thunder-cage'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const maxHp = active(state, 'opponent').maxHp;
    const result = attack(state, 'thunder-cage');
    const trap = active(result.state, 'opponent').volatiles.find(
      (volatile) => volatile.id === 'partially-trapped',
    );
    expect(trap?.handlerId).toBe('thunder-cage');
    expect(trap?.traps).toBe(true);
    const residual = damageEvents(result, {
      side: 'opponent',
      source: 'other',
    });
    expect(residual).toHaveLength(1);
    expect(residual[0]?.amount).toBe(Math.floor(maxHp / 8));

    const banded = attack(
      start(
        singleBattle({
          playerMoves: ['thunder-cage'],
          opponentMoves: ['test-swords-dance'],
          playerExtra: { heldItemId: 'binding-band' },
        }),
      ),
      'thunder-cage',
    );
    const bandedResidual = damageEvents(banded, {
      side: 'opponent',
      source: 'other',
    });
    expect(bandedResidual[0]?.amount).toBe(Math.floor(maxHp / 6));
  });

  it('Thunderclap fails when the target is not using a damaging move or already moved', () => {
    const success = attack(
      start(
        singleBattle({
          playerMoves: ['thunderclap'],
          opponentMoves: ['test-tackle'],
        }),
      ),
      'thunderclap',
      'test-tackle',
    );
    expect(
      damageEvents(success, { moveId: 'thunderclap' }),
    ).toHaveLength(1);
    expect(eventOf(success.events, 'move-failed')).toBeUndefined();

    const status = attack(
      start(
        singleBattle({
          playerMoves: ['thunderclap'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'thunderclap',
      'test-swords-dance',
    );
    expect(eventOf(status.events, 'move-failed')).toBeDefined();
    expect(damageEvents(status, { moveId: 'thunderclap' })).toHaveLength(0);

    const faster = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['thunderclap'],
          opponentMoves: ['test-quick'],
        }),
      ),
      'thunderclap',
      'test-quick',
    );
    expect(eventOf(faster.events, 'move-failed')).toBeDefined();
    expect(damageEvents(faster, { moveId: 'thunderclap' })).toHaveLength(0);
  });

  it('Tidy Up clears hazards and substitutes on both sides and raises Attack/Speed', () => {
    const state = start(
      singleBattle({
        playerMoves: ['stealth-rock', 'substitute', 'tidy-up'],
        opponentMoves: ['stealth-rock', 'substitute', 'test-swords-dance'],
      }),
    );
    const hazards = attack(state, 'stealth-rock', 'stealth-rock');
    const substituted = attack(
      hazards.state,
      'substitute',
      'substitute',
    );
    expect(
      active(substituted.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'substitute',
      ),
    ).toBe(true);
    expect(
      active(substituted.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'substitute',
      ),
    ).toBe(true);

    const tidied = attack(substituted.state, 'tidy-up');
    for (const side of ['player', 'opponent'] as const) {
      expect(tidied.state[side].hazards).toEqual({
        'stealth-rock': 0,
        spikes: 0,
        'toxic-spikes': 0,
        'sticky-web': 0,
      });
      expect(
        active(tidied.state, side).volatiles.some(
          (volatile) => volatile.id === 'substitute',
        ),
      ).toBe(false);
    }
    expect(active(tidied.state, 'player').statStages.atk).toBe(1);
    expect(active(tidied.state, 'player').statStages.spe).toBe(1);
    expect(eventOf(tidied.events, 'move-failed')).toBeUndefined();

    const capped = attack(
      start(
        singleBattle({
          playerMoves: ['tidy-up'],
          opponentMoves: ['test-swords-dance'],
          playerExtra: { statStages: { atk: 6, spe: 6 } },
        }),
      ),
      'tidy-up',
    );
    expect(eventOf(capped.events, 'move-failed')).toBeDefined();

    const cappedCleanup = start(
      singleBattle({
        playerMoves: ['substitute', 'tidy-up'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { statStages: { atk: 6, spe: 6 } },
      }),
    );
    const subbed = attack(cappedCleanup, 'substitute');
    const cleaned = attack(subbed.state, 'tidy-up');
    expect(eventOf(cleaned.events, 'move-failed')).toBeUndefined();
    expect(
      active(cleaned.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'substitute',
      ),
    ).toBe(false);
  });

  it('Topsy-Turvy inverts all nonzero stat stages and fails at zero', () => {
    const result = attack(
      start(
        singleBattle({
          playerMoves: ['topsy-turvy'],
          opponentMoves: ['test-swords-dance'],
          opponentExtra: {
            statStages: { atk: 2, def: -1, accuracy: 1, evasion: -2 },
          },
        }),
      ),
      'topsy-turvy',
    );
    const target = active(result.state, 'opponent');
    expect(target.statStages.atk).toBe(-2);
    expect(target.statStages.def).toBe(1);
    expect(target.statStages.accuracy).toBe(-1);
    expect(target.statStages.evasion).toBe(2);
    expect(target.statStages.spa).toBe(0);

    const none = attack(
      start(
        singleBattle({
          playerMoves: ['topsy-turvy'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'topsy-turvy',
    );
    expect(eventOf(none.events, 'move-failed')).toBeDefined();
  });

  it('Baton Pass drops the noCopy volatiles from this batch', () => {
    const state = start(
      makeBattleInit({
        player: makeSide([
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'baton-pass' }],
            volatiles: [
              {
                id: 'torment',
                handlerId: 'torment',
                sourceSide: 'opponent',
                sourceMoveId: 'torment',
              },
              {
                id: 'syrup-bomb',
                handlerId: 'syrup-bomb',
                turnsRemaining: 4,
                sourceSide: 'opponent',
                sourceMoveId: 'syrup-bomb',
              },
              {
                id: 'smack-down',
                handlerId: 'smack-down',
                sourceSide: 'opponent',
                sourceMoveId: 'thousand-arrows',
              },
              {
                id: 'aqua-ring',
                handlerId: 'aqua-ring',
                sourceSide: 'player',
                sourceMoveId: 'aqua-ring',
              },
            ],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ]),
        opponent: makeSide([
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ]),
      }),
    );
    const result = attack(state, 'baton-pass');
    expect(result.state.phase).toBe('replacement');
    const transferred = result.state.switchTransfer?.volatiles.map(
      (volatile) => volatile.id,
    );
    expect(transferred).toContain('aqua-ring');
    for (const volatileId of ['torment', 'syrup-bomb', 'smack-down']) {
      expect(transferred).not.toContain(volatileId);
    }
  });

  it('Torment blocks using the same move twice in a row', () => {
    const state = start(
      singleBattle({
        playerMoves: ['torment'],
        opponentMoves: ['test-tackle', 'test-quick'],
      }),
    );
    const first = attack(state, 'torment', 'test-tackle');
    expect(
      active(first.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'torment',
      ),
    ).toBe(true);
    const hpAfterFirst = active(first.state, 'player').hp;

    const blocked = attack(first.state, pass, 'test-tackle');
    expect(eventOf(blocked.events, 'move-blocked')?.reason).toBe('torment');
    expect(active(blocked.state, 'player').hp).toBe(hpAfterFirst);

    const otherMove = attack(blocked.state, pass, 'test-quick');
    expect(
      damageEvents(otherMove, { side: 'player', moveId: 'test-quick' }).length,
    ).toBeGreaterThan(0);

    const allowedAgain = attack(otherMove.state, pass, 'test-tackle');
    expect(
      damageEvents(allowedAgain, { side: 'player', moveId: 'test-tackle' })
        .length,
    ).toBeGreaterThan(0);

    const repeated = attack(
      start(
        singleBattle({
          playerMoves: ['torment'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'torment',
      'test-swords-dance',
    );
    const secondTorment = attack(
      repeated.state,
      'torment',
      'test-swords-dance',
    );
    expect(eventOf(secondTorment.events, 'move-failed')).toBeDefined();
  });
});
