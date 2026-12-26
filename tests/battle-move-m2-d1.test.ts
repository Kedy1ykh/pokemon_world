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
  type MoveRecord,
} from '@pokeworld/core';
import {
  buildBattleContent,
  constantRng,
  makeBattleInit,
  makeCombatant,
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
const CANONICAL_MOVES: readonly MoveRecord[] = Object.values(
  canonicalMoveFile.records,
).map((raw) => moveRecordSchema.parse(raw));

function buildContent(): BattleContent {
  return buildBattleContent({
    moves: CANONICAL_MOVES,
    handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
  });
}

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
  content: BattleContent,
  playerParty: readonly BattleCombatantInit[],
  opponentParty: readonly BattleCombatantInit[],
): BattleState {
  return createBattle(
    makeBattleInit({
      player: makeSide(playerParty),
      opponent: makeSide(opponentParty),
    }),
    content,
    constantRng(1),
  ).state;
}

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

type TurnResult = ReturnType<typeof resolveTurn>;

function takeTurn(
  state: BattleState,
  content: BattleContent,
  player: BattleChoice | string,
  opponent: BattleChoice | string = pass,
  rng = constantRng(50),
): TurnResult {
  return resolveTurn(
    state,
    {
      player: typeof player === 'string' ? move(player) : player,
      opponent: typeof opponent === 'string' ? move(opponent) : opponent,
    },
    content,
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

function allMessages(result: TurnResult): string[] {
  return result.events.flatMap((event) =>
    'message' in event && typeof event.message === 'string'
      ? [event.message]
      : [],
  );
}

function hasMoveFailed(result: TurnResult, moveId: string): boolean {
  return result.events.some(
    (event) => event.kind === 'move-failed' && event.moveId === moveId,
  );
}

describe('M2 move handlers batch D1 — protection and utility', () => {
  it('silk-trap blocks a contact move and lowers the attacker speed', () => {
    const content = buildContent();
    const contactState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['silk-trap'])],
      [combatant('opponent-1', 'test-normal', ['tackle', 'ember'])],
    );
    const contact = takeTurn(contactState, content, 'silk-trap', 'tackle');
    expect(damageEvents(contact, 'player')).toEqual([]);
    expect(activeOf(contact.state, 'opponent').statStages.spe).toBe(-1);
    expect(allMessages(contact)).toContain('Test Normal protected itself!');

    const nonContactState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['silk-trap'])],
      [combatant('opponent-1', 'test-normal', ['ember'])],
    );
    const nonContact = takeTurn(
      nonContactState,
      content,
      'silk-trap',
      'ember',
    );
    expect(damageEvents(nonContact, 'player')).toEqual([]);
    expect(activeOf(nonContact.state, 'opponent').statStages.spe).toBe(0);
  });

  it('spiky-shield hurts a contact attacker for an eighth of its max HP', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['spiky-shield'])],
      [combatant('opponent-1', 'test-normal', ['tackle', 'ember'])],
    );
    const maxHp = activeOf(state, 'opponent').maxHp;
    const contact = takeTurn(state, content, 'spiky-shield', 'tackle');
    expect(damageEvents(contact, 'player')).toEqual([]);
    const recoil = damageEvents(contact, 'opponent', {
      moveId: 'spiky-shield',
      source: 'move',
    });
    expect(recoil).toHaveLength(1);
    expect(recoil[0]!.amount).toBe(Math.floor(maxHp / 8));

    const nonContactState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['spiky-shield'])],
      [combatant('opponent-1', 'test-normal', ['ember'])],
    );
    const nonContact = takeTurn(
      nonContactState,
      content,
      'spiky-shield',
      'ember',
    );
    expect(
      damageEvents(nonContact, 'opponent', { moveId: 'spiky-shield' }),
    ).toEqual([]);
  });

  it('silk-trap lets status moves through while spiky-shield blocks them', () => {
    const content = buildContent();
    const silkState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['silk-trap'])],
      [combatant('opponent-1', 'test-normal', ['toxic'])],
    );
    const silk = takeTurn(silkState, content, 'silk-trap', 'toxic');
    expect(activeOf(silk.state, 'player').status).toBe('tox');

    const spikyState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['spiky-shield'])],
      [combatant('opponent-1', 'test-normal', ['toxic'])],
    );
    const spiky = takeTurn(spikyState, content, 'spiky-shield', 'toxic');
    expect(activeOf(spiky.state, 'player').status).toBeNull();
    expect(allMessages(spiky)).toContain('Test Normal protected itself!');
  });

  it('sketch copies the target last move into the Sketch slot', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-slow', ['sketch'])],
      [combatant('opponent-1', 'test-fast', ['tackle'])],
    );
    const result = takeTurn(state, content, 'sketch', 'tackle');
    const sketched = activeOf(result.state, 'player').moves[0]!;
    const tackle = CANONICAL_MOVES.find((entry) => entry.id === 'tackle');
    expect(sketched.moveId).toBe('tackle');
    expect(sketched.pp).toBe(tackle!.pp);
    expect(sketched.maxPp).toBe(tackle!.pp);

    const untouched = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['sketch'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const failed = takeTurn(untouched, content, 'sketch', pass);
    expect(hasMoveFailed(failed, 'sketch')).toBe(true);
    expect(activeOf(failed.state, 'player').moves[0]!.moveId).toBe('sketch');
  });

  it('soak changes the target type, fails on Water types, and switching restores it', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['soak'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle']),
        combatant('opponent-2', 'test-normal', ['tackle']),
      ],
    );
    const soaked = takeTurn(state, content, 'soak', pass);
    expect(activeOf(soaked.state, 'opponent').types).toEqual(['water']);

    const switched = takeTurn(soaked.state, content, pass, {
      type: 'switch',
      partyIndex: 1,
    });
    expect(switched.state.opponent.party[0]!.types).toEqual(['normal']);

    const waterState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['soak'])],
      [combatant('opponent-1', 'test-water', ['tackle'])],
    );
    const alreadyWater = takeTurn(waterState, content, 'soak', pass);
    expect(hasMoveFailed(alreadyWater, 'soak')).toBe(true);
    expect(activeOf(alreadyWater.state, 'opponent').types).toEqual(['water']);
  });

  it('snatch steals a snatchable move but not a plain attack', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['snatch'])],
      [combatant('opponent-1', 'test-normal', ['swords-dance', 'tackle'])],
    );
    const stolen = takeTurn(state, content, 'snatch', 'swords-dance');
    expect(activeOf(stolen.state, 'player').statStages.atk).toBe(2);
    expect(activeOf(stolen.state, 'opponent').statStages.atk).toBe(0);
    expect(
      activeOf(stolen.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'snatch',
      ),
    ).toBe(false);

    const plainState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['snatch'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const plain = takeTurn(plainState, content, 'snatch', 'tackle');
    expect(activeOf(plain.state, 'player').statStages.atk).toBe(0);
    expect(damageEvents(plain, 'player', { moveId: 'tackle' })).toHaveLength(1);
  });

  it('spite removes four PP from the target last used move', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-slow', ['spite'])],
      [combatant('opponent-1', 'test-fast', ['tackle'])],
    );
    const result = takeTurn(state, content, 'spite', 'tackle');
    const tackle = activeOf(result.state, 'opponent').moves.find(
      (entry) => entry.moveId === 'tackle',
    );
    expect(tackle!.pp).toBe(35 - 1 - 4);
    expect(
      result.events.some(
        (event) =>
          event.kind === 'pp-spent' &&
          event.side === 'opponent' &&
          event.moveId === 'tackle' &&
          event.pp === 30,
      ),
    ).toBe(true);

    const untouched = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['spite'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const failed = takeTurn(untouched, content, 'spite', pass);
    expect(hasMoveFailed(failed, 'spite')).toBe(true);
    expect(activeOf(failed.state, 'opponent').moves[0]!.pp).toBe(35);
  });

  it('spotlight fails in a singles battle', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['spotlight'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'spotlight', pass);
    expect(hasMoveFailed(result, 'spotlight')).toBe(true);
    expect(damageEvents(result, 'opponent')).toEqual([]);
  });
});

describe('M2 move handlers batch D1 — multi-turn and called moves', () => {
  it('skull-bash charges, raises Defense, and strikes on the next turn', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['skull-bash'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(state, content, 'skull-bash', pass);
    expect(damageEvents(first, 'opponent', { moveId: 'skull-bash' })).toEqual(
      [],
    );
    expect(activeOf(first.state, 'player').statStages.def).toBe(1);
    expect(activeOf(first.state, 'player').lockedMove?.moveId).toBe(
      'skull-bash',
    );

    const second = takeTurn(first.state, content, 'skull-bash', pass);
    expect(
      damageEvents(second, 'opponent', { moveId: 'skull-bash' }),
    ).toHaveLength(1);
    expect(activeOf(second.state, 'player').lockedMove).toBeNull();
  });

  it('sky-attack charges, then hits and can flinch on the next turn', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['sky-attack'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(
      state,
      content,
      'sky-attack',
      'tackle',
      constantRng(1),
    );
    expect(damageEvents(first, 'opponent', { moveId: 'sky-attack' })).toEqual(
      [],
    );
    const hpAfterCharge = activeOf(first.state, 'player').hp;

    const second = takeTurn(
      first.state,
      content,
      'sky-attack',
      'tackle',
      constantRng(1),
    );
    expect(
      damageEvents(second, 'opponent', { moveId: 'sky-attack' }),
    ).toHaveLength(1);
    expect(activeOf(second.state, 'player').hp).toBe(hpAfterCharge);
    expect(allMessages(second)).toContain('Test Normal flinched!');
  });

  it('solar-blade charges without sun and attacks immediately in sun', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['solar-blade'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(state, content, 'solar-blade', pass);
    expect(damageEvents(first, 'opponent', { moveId: 'solar-blade' })).toEqual(
      [],
    );
    expect(activeOf(first.state, 'player').lockedMove?.moveId).toBe(
      'solar-blade',
    );
    const second = takeTurn(first.state, content, 'solar-blade', pass);
    expect(
      damageEvents(second, 'opponent', { moveId: 'solar-blade' }),
    ).toHaveLength(1);

    const sunny = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['solar-blade'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    sunny.field.weather = { kind: 'sun', turnsRemaining: 5 };
    const immediate = takeTurn(sunny, content, 'solar-blade', pass);
    expect(
      damageEvents(immediate, 'opponent', { moveId: 'solar-blade' }),
    ).toHaveLength(1);
    expect(activeOf(immediate.state, 'player').lockedMove).toBeNull();
  });

  it('sleep-talk calls an eligible move while asleep and fails awake', () => {
    const content = buildContent();
    const asleep = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['sleep-talk', 'tackle'], {
          status: 'slp',
          sleepTurns: 3,
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const called = takeTurn(asleep, content, 'sleep-talk', pass);
    expect(damageEvents(called, 'opponent', { moveId: 'tackle' })).toHaveLength(
      1,
    );
    expect(activeOf(called.state, 'player').status).toBe('slp');

    const awake = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['sleep-talk', 'tackle'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const failed = takeTurn(awake, content, 'sleep-talk', pass);
    expect(damageEvents(failed, 'opponent', { moveId: 'tackle' })).toEqual([]);
    expect(hasMoveFailed(failed, 'sleep-talk')).toBe(true);
  });

  it('snore works while asleep and fails awake', () => {
    const content = buildContent();
    const asleep = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['snore'], {
          status: 'slp',
          sleepTurns: 3,
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const slept = takeTurn(asleep, content, 'snore', pass);
    expect(damageEvents(slept, 'opponent', { moveId: 'snore' })).toHaveLength(
      1,
    );

    const awake = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['snore'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const failed = takeTurn(awake, content, 'snore', pass);
    expect(damageEvents(failed, 'opponent', { moveId: 'snore' })).toEqual([]);
    expect(hasMoveFailed(failed, 'snore')).toBe(true);
  });
});

describe('M2 move handlers batch D1 — damage riders', () => {
  it('smelling-salts doubles on a paralyzed target and cures it', () => {
    const content = buildContent();
    const paralyzed = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['smelling-salts'])],
      [combatant('opponent-1', 'test-normal', ['tackle'], { status: 'par' })],
    );
    const healthy = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['smelling-salts'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const onParalyzed = takeTurn(paralyzed, content, 'smelling-salts', pass);
    const onHealthy = takeTurn(healthy, content, 'smelling-salts', pass);
    expect(
      damageEvents(onParalyzed, 'opponent', { moveId: 'smelling-salts' })[0]!
        .amount,
    ).toBeGreaterThan(
      damageEvents(onHealthy, 'opponent', { moveId: 'smelling-salts' })[0]!
        .amount,
    );
    expect(activeOf(onParalyzed.state, 'opponent').status).toBeNull();
  });

  it('snap-trap traps the target and chips it at end of turn', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['snap-trap'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(state, content, 'snap-trap', pass);
    const trapped = activeOf(first.state, 'opponent').volatiles.find(
      (volatile) => volatile.id === 'partially-trapped',
    );
    expect(trapped?.handlerId).toBe('snap-trap');
    expect(trapped?.traps).toBe(true);
    expect(
      damageEvents(first, 'opponent', {
        moveId: 'snap-trap',
        source: 'other',
      }),
    ).toHaveLength(1);
    const hpAfterFirst = activeOf(first.state, 'opponent').hp;
    const second = takeTurn(first.state, content, pass, pass);
    expect(activeOf(second.state, 'opponent').hp).toBeLessThan(hpAfterFirst);
  });

  it('sparkling-aria cures the target burn', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['sparkling-aria'])],
      [combatant('opponent-1', 'test-normal', ['tackle'], { status: 'brn' })],
    );
    const result = takeTurn(state, content, 'sparkling-aria', pass);
    expect(
      damageEvents(result, 'opponent', { moveId: 'sparkling-aria' }),
    ).toHaveLength(1);
    expect(activeOf(result.state, 'opponent').status).toBeNull();
  });

  it('spectral-thief steals the target positive stat boosts', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['spectral-thief'])],
      [
        combatant('opponent-1', 'test-psychic', ['tackle'], {
          statStages: { atk: 2, def: 1, spe: -1 },
        }),
      ],
    );
    const result = takeTurn(state, content, 'spectral-thief', pass);
    expect(activeOf(result.state, 'player').statStages).toMatchObject({
      atk: 2,
      def: 1,
      spe: 0,
    });
    expect(activeOf(result.state, 'opponent').statStages).toMatchObject({
      atk: 0,
      def: 0,
      spe: -1,
    });
    expect(
      damageEvents(result, 'opponent', { moveId: 'spectral-thief' }),
    ).toHaveLength(1);
  });

  it('steam-eruption thaws a frozen target and its user, and can burn', () => {
    const content = buildContent();
    const thawed = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['steam-eruption'])],
      [combatant('opponent-1', 'test-normal', ['tackle'], { status: 'frz' })],
    );
    const thawResult = takeTurn(thawed, content, 'steam-eruption', pass);
    expect(activeOf(thawResult.state, 'opponent').status).toBeNull();

    const burned = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['steam-eruption'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const burnResult = takeTurn(
      burned,
      content,
      'steam-eruption',
      pass,
      constantRng(1),
    );
    expect(activeOf(burnResult.state, 'opponent').status).toBe('brn');

    const frozenUser = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['steam-eruption'], {
          status: 'frz',
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const userResult = takeTurn(frozenUser, content, 'steam-eruption', pass);
    expect(activeOf(userResult.state, 'player').status).toBeNull();
    expect(
      damageEvents(userResult, 'opponent', { moveId: 'steam-eruption' }),
    ).toHaveLength(1);
  });

  it('spin-out lowers the user speed by two after hitting', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['spin-out'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'spin-out', pass);
    expect(activeOf(result.state, 'player').statStages.spe).toBe(-2);
    expect(
      damageEvents(result, 'opponent', { moveId: 'spin-out' }),
    ).toHaveLength(1);
  });

  it('spirit-shackle traps a non-Ghost target but not a Ghost target', () => {
    const content = buildContent();
    const trappedState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['spirit-shackle'])],
      [combatant('opponent-1', 'test-psychic', ['tackle'])],
    );
    const trapped = takeTurn(trappedState, content, 'spirit-shackle', pass);
    const volatile = activeOf(trapped.state, 'opponent').volatiles.find(
      (entry) => entry.id === 'spirit-shackle',
    );
    expect(volatile?.traps).toBe(true);

    const ghostState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['spirit-shackle'])],
      [combatant('opponent-1', 'test-ghost', ['tackle'])],
    );
    const ghost = takeTurn(ghostState, content, 'spirit-shackle', pass);
    expect(
      damageEvents(ghost, 'opponent', { moveId: 'spirit-shackle' }),
    ).toHaveLength(1);
    expect(
      activeOf(ghost.state, 'opponent').volatiles.some(
        (entry) => entry.traps === true,
      ),
    ).toBe(false);
  });

  it('stone-axe sets Stealth Rock once and still damages on later uses', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['stone-axe'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(state, content, 'stone-axe', pass);
    expect(first.state.opponent.hazards['stealth-rock']).toBe(1);
    expect(
      damageEvents(first, 'opponent', { moveId: 'stone-axe' }),
    ).toHaveLength(1);
    const second = takeTurn(first.state, content, 'stone-axe', pass);
    expect(second.state.opponent.hazards['stealth-rock']).toBe(1);
    expect(hasMoveFailed(second, 'stone-axe')).toBe(false);
    expect(
      damageEvents(second, 'opponent', { moveId: 'stone-axe' }),
    ).toHaveLength(1);
  });

  it('stomping-tantrum doubles after the user previous move failed', () => {
    const content = buildContent();
    const failedState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['tackle', 'stomping-tantrum'])],
      [combatant('opponent-1', 'test-ghost', ['tackle'])],
    );
    const failedTurn = takeTurn(failedState, content, 'tackle', pass);
    expect(
      failedTurn.events.some((event) => event.kind === 'move-immune'),
    ).toBe(true);
    const afterFailure = takeTurn(
      failedTurn.state,
      content,
      'stomping-tantrum',
      pass,
    );

    const successState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['ember', 'stomping-tantrum'])],
      [combatant('opponent-1', 'test-ghost', ['tackle'])],
    );
    const successTurn = takeTurn(successState, content, 'ember', pass);
    const afterSuccess = takeTurn(
      successTurn.state,
      content,
      'stomping-tantrum',
      pass,
    );
    expect(
      damageEvents(afterFailure, 'opponent', { moveId: 'stomping-tantrum' })[0]!
        .amount,
    ).toBeGreaterThan(
      damageEvents(afterSuccess, 'opponent', { moveId: 'stomping-tantrum' })[0]!
        .amount,
    );
  });

  it('stored-power grows with each positive stat boost', () => {
    const content = buildContent();
    const plain = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['stored-power'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const boosted = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['stored-power'], {
          statStages: { atk: 2, def: 2, spe: 2 },
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const plainResult = takeTurn(plain, content, 'stored-power', pass);
    const boostedResult = takeTurn(boosted, content, 'stored-power', pass);
    expect(
      damageEvents(boostedResult, 'opponent', { moveId: 'stored-power' })[0]!
        .amount,
    ).toBeGreaterThan(
      damageEvents(plainResult, 'opponent', { moveId: 'stored-power' })[0]!
        .amount,
    );
  });

  it('snipe-shot resolves as a damaging handler', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['snipe-shot'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'snipe-shot', pass);
    expect(
      damageEvents(result, 'opponent', { moveId: 'snipe-shot' }),
    ).toHaveLength(1);
  });
});

describe('M2 move handlers batch D1 — Speed Swap, Steel Beam, Steel Roller', () => {
  it('speed-swap exchanges raw Speed and switching restores it', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-slow', ['speed-swap'])],
      [
        combatant('opponent-1', 'test-fast', ['tackle']),
        combatant('opponent-2', 'test-normal', ['tackle']),
      ],
    );
    const playerSpeed = activeOf(state, 'player').stats.spe;
    const opponentSpeed = activeOf(state, 'opponent').stats.spe;
    expect(opponentSpeed).not.toBe(playerSpeed);
    const result = takeTurn(state, content, 'speed-swap', pass);
    expect(activeOf(result.state, 'player').stats.spe).toBe(opponentSpeed);
    expect(activeOf(result.state, 'opponent').stats.spe).toBe(playerSpeed);

    const switched = takeTurn(result.state, content, pass, {
      type: 'switch',
      partyIndex: 1,
    });
    expect(switched.state.opponent.party[0]!.stats.spe).toBe(opponentSpeed);
    expect(activeOf(switched.state, 'player').stats.spe).toBe(opponentSpeed);
  });

  it('steel-beam recoils half the user max HP even when the move is blocked', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['steel-beam'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const maxHp = activeOf(state, 'player').maxHp;
    const expectedRecoil = Math.max(1, Math.round(maxHp / 2));
    const hit = takeTurn(state, content, 'steel-beam', pass);
    expect(activeOf(hit.state, 'player').hp).toBe(maxHp - expectedRecoil);
    expect(
      damageEvents(hit, 'opponent', { moveId: 'steel-beam' }),
    ).toHaveLength(1);

    const blockedState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['steel-beam'])],
      [combatant('opponent-1', 'test-normal', ['detect'])],
    );
    const blocked = takeTurn(blockedState, content, 'steel-beam', 'detect');
    expect(damageEvents(blocked, 'opponent', { moveId: 'steel-beam' })).toEqual(
      [],
    );
    expect(activeOf(blocked.state, 'player').hp).toBe(
      maxHp - expectedRecoil,
    );
    expect(activeOf(blocked.state, 'opponent').hp).toBe(maxHp);
  });

  it('steel-roller fails without terrain and clears terrain after hitting', () => {
    const content = buildContent();
    const noTerrain = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['steel-roller'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const failed = takeTurn(noTerrain, content, 'steel-roller', pass);
    expect(hasMoveFailed(failed, 'steel-roller')).toBe(true);
    expect(
      damageEvents(failed, 'opponent', { moveId: 'steel-roller' }),
    ).toEqual([]);

    const terrainState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['electric-terrain', 'steel-roller'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const terrainTurn = takeTurn(
      terrainState,
      content,
      'electric-terrain',
      pass,
    );
    expect(terrainTurn.state.field.terrain?.kind).toBe('electric');
    const cleared = takeTurn(
      terrainTurn.state,
      content,
      'steel-roller',
      pass,
    );
    expect(
      damageEvents(cleared, 'opponent', { moveId: 'steel-roller' }),
    ).toHaveLength(1);
    expect(cleared.state.field.terrain).toBeNull();
    expect(
      cleared.events.some(
        (event) =>
          event.kind === 'terrain-end' && event.terrain === 'electric',
      ),
    ).toBe(true);
  });
});
