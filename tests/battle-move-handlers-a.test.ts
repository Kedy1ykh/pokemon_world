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
  type AbilityRecord,
  type BattleChoice,
  type BattleCombatantInit,
  type BattleContent,
  type BattleEvent,
  type BattleState,
  type Combatant,
  type FormRuntimeRecord,
  type ItemRecord,
  type MoveRecord,
  type SpeciesRecord,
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
  makeForm,
  makeItem,
  makeMove,
  makeSide,
  makeSpecies,
  sequenceRng,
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

const TEST_ITEMS: readonly ItemRecord[] = [
  makeItem({
    id: 'test-orb',
    name: 'Test Orb',
    holdable: true,
    consumable: false,
  }),
  makeItem({
    id: 'test-berry',
    name: 'Test Berry',
    holdable: true,
    consumable: true,
  }),
];

interface ExtraContent {
  moves?: readonly MoveRecord[];
  abilities?: readonly AbilityRecord[];
  items?: readonly ItemRecord[];
  species?: readonly SpeciesRecord[];
  forms?: readonly FormRuntimeRecord[];
}

function buildContent(options: ExtraContent = {}): BattleContent {
  return buildBattleContent({
    moves: [...CANONICAL_MOVES, ...(options.moves ?? [])],
    abilities: [...STANDARD_ABILITIES, ...(options.abilities ?? [])],
    items: [...REAL_BALLS, ...TEST_ITEMS, ...(options.items ?? [])],
    species: [...STANDARD_SPECIES, ...(options.species ?? [])],
    forms: [...STANDARD_FORMS, ...(options.forms ?? [])],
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

function weightedMon(id: string, weightKg: number) {
  return {
    species: makeSpecies({ id }),
    form: makeForm({ key: id, types: ['normal'], weightKg }),
  };
}

describe('M1-08a conditional power and fixed damage moves', () => {
  it('acrobatics doubles its power when the user holds no item', () => {
    const content = buildContent();
    const noItemState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['acrobatics'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const itemState = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['acrobatics'], {
          heldItemId: 'test-orb',
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );

    const noItem = takeTurn(noItemState, content, 'acrobatics', pass);
    const withItem = takeTurn(itemState, content, 'acrobatics', pass);

    expect(damageEvents(noItem, 'opponent', { moveId: 'acrobatics' })[0]!.amount)
      .toBeGreaterThan(
        damageEvents(withItem, 'opponent', { moveId: 'acrobatics' })[0]!.amount,
      );
  });

  it('assurance doubles when the target was already hurt this turn', () => {
    const content = buildContent();
    const hurtState = startBattle(
      content,
      [combatant('player-1', 'test-slow', ['assurance'])],
      [combatant('opponent-1', 'test-fast', ['take-down'])],
    );
    const freshState = startBattle(
      content,
      [combatant('player-1', 'test-slow', ['assurance'])],
      [combatant('opponent-1', 'test-fast', ['tackle'])],
    );

    const hurt = takeTurn(hurtState, content, 'assurance', 'take-down');
    const fresh = takeTurn(freshState, content, 'assurance', 'tackle');

    expect(damageEvents(hurt, 'opponent', { moveId: 'assurance' })[0]!.amount)
      .toBeGreaterThan(
        damageEvents(fresh, 'opponent', { moveId: 'assurance' })[0]!.amount,
      );
  });

  it('echoed voice grows on consecutive uses and resets after a gap', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['echoed-voice'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );

    const first = takeTurn(state, content, 'echoed-voice', pass);
    const second = takeTurn(first.state, content, 'echoed-voice', pass);
    const gap = takeTurn(second.state, content, pass, pass);
    const third = takeTurn(gap.state, content, 'echoed-voice', pass);

    const firstDamage = damageEvents(first, 'opponent', {
      moveId: 'echoed-voice',
    })[0]!.amount;
    const secondDamage = damageEvents(second, 'opponent', {
      moveId: 'echoed-voice',
    })[0]!.amount;
    const thirdDamage = damageEvents(third, 'opponent', {
      moveId: 'echoed-voice',
    })[0]!.amount;

    expect(secondDamage).toBeGreaterThan(firstDamage);
    expect(thirdDamage).toBe(firstDamage);
  });

  it('electro ball scales with the user speed relative to the target', () => {
    const content = buildContent();
    const fastState = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['electro-ball'])],
      [combatant('opponent-1', 'test-slow', ['tackle'])],
    );
    const slowState = startBattle(
      content,
      [combatant('player-1', 'test-slow', ['electro-ball'])],
      [combatant('opponent-1', 'test-fast', ['tackle'])],
    );

    const fast = takeTurn(fastState, content, 'electro-ball', pass);
    const slow = takeTurn(slowState, content, 'electro-ball', pass);

    expect(
      damageEvents(fast, 'opponent', { moveId: 'electro-ball' })[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(slow, 'opponent', { moveId: 'electro-ball' })[0]!.amount,
    );
  });

  it('gyro ball scales with the target speed relative to the user', () => {
    const content = buildContent();
    const slowState = startBattle(
      content,
      [combatant('player-1', 'test-slow', ['gyro-ball'])],
      [combatant('opponent-1', 'test-fast', ['tackle'])],
    );
    const fastState = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['gyro-ball'])],
      [combatant('opponent-1', 'test-slow', ['tackle'])],
    );

    const slow = takeTurn(slowState, content, 'gyro-ball', pass);
    const fast = takeTurn(fastState, content, 'gyro-ball', pass);

    expect(
      damageEvents(slow, 'opponent', { moveId: 'gyro-ball' })[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(fast, 'opponent', { moveId: 'gyro-ball' })[0]!.amount,
    );
  });

  it('flail scales with the user remaining health', () => {
    const content = buildContent();
    const lowState = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['flail'], {
          currentHp: 10,
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const fullState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['flail'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );

    const low = takeTurn(lowState, content, 'flail', pass);
    const full = takeTurn(fullState, content, 'flail', pass);

    expect(
      damageEvents(low, 'opponent', { moveId: 'flail' })[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(full, 'opponent', { moveId: 'flail' })[0]!.amount,
    );
  });

  it('grass knot scales with the target weight', () => {
    const light = weightedMon('test-light-mon', 5);
    const heavy = weightedMon('test-heavy-mon', 250);
    const content = buildContent({
      species: [light.species, heavy.species],
      forms: [light.form, heavy.form],
    });
    const lightState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['grass-knot'])],
      [combatant('opponent-1', 'test-light-mon', ['tackle'])],
    );
    const heavyState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['grass-knot'])],
      [combatant('opponent-1', 'test-heavy-mon', ['tackle'])],
    );

    const lightResult = takeTurn(lightState, content, 'grass-knot', pass);
    const heavyResult = takeTurn(heavyState, content, 'grass-knot', pass);

    expect(
      damageEvents(heavyResult, 'opponent', { moveId: 'grass-knot' })[0]!
        .amount,
    ).toBeGreaterThan(
      damageEvents(lightResult, 'opponent', { moveId: 'grass-knot' })[0]!
        .amount,
    );
  });

  it('counter returns twice the physical damage taken and fails without it', () => {
    const content = buildContent();
    const physicalState = startBattle(
      content,
      [combatant('player-1', 'test-slow', ['counter'])],
      [combatant('opponent-1', 'test-fast', ['tackle'])],
    );
    const specialState = startBattle(
      content,
      [combatant('player-1', 'test-slow', ['counter'])],
      [combatant('opponent-1', 'test-fast', ['ember'])],
    );

    const physical = takeTurn(physicalState, content, 'counter', 'tackle');
    const incoming = damageEvents(physical, 'player', {
      moveId: 'tackle',
    })[0]!.amount;
    expect(
      damageEvents(physical, 'opponent', { moveId: 'counter' })[0]!.amount,
    ).toBe(incoming * 2);

    const special = takeTurn(specialState, content, 'counter', 'ember');
    expect(
      special.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
    expect(
      damageEvents(special, 'opponent', { moveId: 'counter' }),
    ).toHaveLength(0);
  });

  it('endeavor lowers the target to the user health and fails otherwise', () => {
    const content = buildContent();
    const lowerState = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['endeavor'], {
          currentHp: 100,
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const equalState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['endeavor'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );

    const lower = takeTurn(lowerState, content, 'endeavor', pass);
    const targetMaxHp = activeOf(lower.state, 'opponent').maxHp;
    expect(
      damageEvents(lower, 'opponent', { moveId: 'endeavor' })[0]!.amount,
    ).toBe(targetMaxHp - 100);

    const equal = takeTurn(equalState, content, 'endeavor', pass);
    expect(equal.events.some((event) => event.kind === 'move-failed')).toBe(
      true,
    );
    expect(damageEvents(equal, 'opponent', { moveId: 'endeavor' })).toHaveLength(
      0,
    );
  });
});

describe('M1-08a status, utility, and self-switch moves', () => {
  it('acupressure raises a random stat and fails when every stat is capped', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['acupressure'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const raised = takeTurn(state, content, 'acupressure', pass, constantRng(0));
    expect(activeOf(raised.state, 'player').statStages.atk).toBe(2);

    const cappedState = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['acupressure'], {
          statStages: {
            atk: 6,
            def: 6,
            spa: 6,
            spd: 6,
            spe: 6,
            accuracy: 6,
            evasion: 6,
          },
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const capped = takeTurn(cappedState, content, 'acupressure', pass);
    expect(capped.events.some((event) => event.kind === 'move-failed')).toBe(
      true,
    );
  });

  it('after you fails in a singles battle', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['after-you'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'after-you', pass);
    expect(result.events.some((event) => event.kind === 'move-failed')).toBe(
      true,
    );
  });

  it('aqua ring heals the user at the end of each turn', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['aqua-ring'], {
          currentHp: 100,
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const maxHp = activeOf(state, 'player').maxHp;
    const result = takeTurn(state, content, 'aqua-ring', pass);
    expect(
      activeOf(result.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'aqua-ring',
      ),
    ).toBe(true);
    expect(activeOf(result.state, 'player').hp).toBe(
      100 + Math.max(1, Math.floor(maxHp / 16)),
    );
  });

  it('aromatherapy cures the whole party and fails when nobody is afflicted', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['aromatherapy'], {
          status: 'brn',
          currentHp: 100,
        }),
        combatant('player-2', 'test-normal', ['tackle'], { status: 'psn' }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'aromatherapy', pass);
    expect(result.state.player.party.map((member) => member.status)).toEqual([
      null,
      null,
    ]);
    expect(activeOf(result.state, 'player').hp).toBe(100);
    expect(allMessages(result)).toContain(
      'A soothing aroma wafted through the area!',
    );

    const healthyState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['aromatherapy'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const failed = takeTurn(healthyState, content, 'aromatherapy', pass);
    expect(
      failed.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
  });

  it('heal bell cures the whole party and announces itself', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['heal-bell'], { status: 'par' }),
        combatant('player-2', 'test-normal', ['tackle'], { status: 'tox' }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'heal-bell', pass);
    expect(result.state.player.party.map((member) => member.status)).toEqual([
      null,
      null,
    ]);
    expect(allMessages(result)).toContain('A bell chimed!');
  });

  it('attract immobilizes an opposite-gender target and fails on a mismatch', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['attract'], { gender: 'male' })],
      [combatant('opponent-1', 'test-normal', ['tackle'], { gender: 'female' })],
    );
    const result = takeTurn(
      state,
      content,
      'attract',
      'tackle',
      constantRng(0),
    );
    expect(
      activeOf(result.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'attract',
      ),
    ).toBe(true);
    expect(
      result.events.some(
        (event) => event.kind === 'move-blocked' && event.reason === 'attract',
      ),
    ).toBe(true);
    expect(damageEvents(result, 'player')).toHaveLength(0);

    const mismatchState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['attract'], { gender: 'male' })],
      [combatant('opponent-1', 'test-normal', ['tackle'], { gender: 'male' })],
    );
    const mismatch = takeTurn(mismatchState, content, 'attract', pass);
    expect(
      mismatch.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
    expect(
      activeOf(mismatch.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'attract',
      ),
    ).toBe(false);
  });

  it('baton pass transfers stat stages and copyable volatiles through a self-switch', () => {
    const content = buildContent();
    const active = combatant('player-1', 'test-normal', ['baton-pass'], {
      statStages: { atk: 2 },
      volatiles: [
        {
          id: 'aqua-ring',
          handlerId: 'aqua-ring',
          sourceSide: 'player',
          sourceMoveId: 'aqua-ring',
        },
        {
          id: 'disable',
          handlerId: 'disable',
          turnsRemaining: 5,
          sourceSide: 'opponent',
          sourceMoveId: 'tackle',
        },
      ],
    });
    const state = startBattle(
      content,
      [active, combatant('player-2', 'test-normal', ['tackle'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'baton-pass', pass);
    expect(result.state.phase).toBe('replacement');

    const switched = applyAction(
      result.state,
      { type: 'switch', partyIndex: 1 },
      content,
      constantRng(50),
    );
    const incoming = activeOf(switched.state, 'player');
    expect(incoming.instanceId).toBe('player-2');
    expect(incoming.statStages.atk).toBe(2);
    expect(
      incoming.volatiles.some((volatile) => volatile.id === 'aqua-ring'),
    ).toBe(true);
    expect(
      incoming.volatiles.some((volatile) => volatile.id === 'disable'),
    ).toBe(false);

    const soloState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['baton-pass'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const solo = takeTurn(soloState, content, 'baton-pass', pass);
    expect(
      solo.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
  });

  it('belch requires the user to have eaten a berry', () => {
    const content = buildContent();
    const allowedState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['belch'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    allowedState.player.party[0]!.consumedItemIds.push('test-berry');
    const allowed = takeTurn(allowedState, content, 'belch', pass);
    expect(
      damageEvents(allowed, 'opponent', { moveId: 'belch' }),
    ).toHaveLength(1);

    const deniedState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['belch'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    deniedState.player.party[0]!.consumedItemIds.push('test-orb');
    const denied = takeTurn(deniedState, content, 'belch', pass);
    expect(
      denied.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
    expect(damageEvents(denied, 'opponent', { moveId: 'belch' })).toHaveLength(
      0,
    );
  });

  it('captivate lowers Sp. Atk only for an opposite-gender target', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['captivate'], { gender: 'male' })],
      [combatant('opponent-1', 'test-normal', ['tackle'], { gender: 'female' })],
    );
    const result = takeTurn(state, content, 'captivate', pass);
    expect(activeOf(result.state, 'opponent').statStages.spa).toBe(-2);

    const mismatchState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['captivate'], { gender: 'male' })],
      [combatant('opponent-1', 'test-normal', ['tackle'], { gender: 'male' })],
    );
    const mismatch = takeTurn(mismatchState, content, 'captivate', pass);
    expect(
      mismatch.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
    expect(activeOf(mismatch.state, 'opponent').statStages.spa).toBe(0);
  });

  it('charge doubles the next Electric move and is consumed', () => {
    const electricBlast = makeMove({
      id: 'test-electric-blast',
      type: 'electric',
      category: 'special',
      basePower: 90,
    });
    const content = buildContent({ moves: [electricBlast] });
    const chargedState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['charge', 'test-electric-blast'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const chargedTurn = takeTurn(chargedState, content, 'charge', pass);
    const charged = activeOf(chargedTurn.state, 'player');
    expect(charged.statStages.spd).toBe(1);
    expect(
      charged.volatiles.some((volatile) => volatile.id === 'charge'),
    ).toBe(true);
    const boosted = takeTurn(
      chargedTurn.state,
      content,
      'test-electric-blast',
      pass,
    );
    expect(
      activeOf(boosted.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'charge',
      ),
    ).toBe(false);

    const controlState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['test-electric-blast'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const control = takeTurn(
      controlState,
      content,
      'test-electric-blast',
      pass,
    );
    expect(
      damageEvents(boosted, 'opponent', { moveId: 'test-electric-blast' })[0]!
        .amount,
    ).toBeGreaterThan(
      damageEvents(control, 'opponent', { moveId: 'test-electric-blast' })[0]!
        .amount,
    );
  });

  it('chatter damages and confuses the target', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['chatter'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'chatter', pass, constantRng(50));
    expect(
      activeOf(result.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);
    expect(
      activeOf(result.state, 'opponent').volatiles.find(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toMatchObject({ sourceSide: 'player', sourceMoveId: 'chatter' });
    expect(
      damageEvents(result, 'opponent', { moveId: 'chatter' }),
    ).toHaveLength(1);
  });

  it('confuse ray confuses once and the confusion move can confuse as a secondary', () => {
    const content = buildContent();
    const rayState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['confuse-ray', 'confusion'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const ray = takeTurn(rayState, content, 'confuse-ray', pass, constantRng(50));
    expect(
      activeOf(ray.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);
    expect(allMessages(ray)).toContain('Test Normal became confused!');

    const alreadyConfusedState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['confuse-ray'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          volatiles: [{ id: 'confusion', turnsRemaining: 3 }],
        }),
      ],
    );
    const already = takeTurn(alreadyConfusedState, content, 'confuse-ray', pass);
    expect(
      already.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);

    const secondaryState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['confusion'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const secondary = takeTurn(
      secondaryState,
      content,
      'confusion',
      pass,
      constantRng(1),
    );
    expect(
      activeOf(secondary.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);
  });

  it('copycat repeats the last move and fails when no move has been used', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['tackle', 'copycat'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(state, content, 'tackle', pass);
    const second = takeTurn(first.state, content, 'copycat', pass);
    expect(
      damageEvents(second, 'opponent', { moveId: 'tackle' }),
    ).toHaveLength(1);
    const third = takeTurn(second.state, content, 'copycat', pass);
    expect(
      damageEvents(third, 'opponent', { moveId: 'tackle' }),
    ).toHaveLength(1);

    const freshState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['copycat'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const fresh = takeTurn(freshState, content, 'copycat', pass);
    expect(
      fresh.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
  });

  it('curse boosts a non-Ghost user and curses the target for a Ghost user', () => {
    const content = buildContent();
    const normalState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['curse'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const normal = takeTurn(normalState, content, 'curse', pass);
    const normalUser = activeOf(normal.state, 'player');
    expect(normalUser.statStages).toMatchObject({
      atk: 1,
      def: 1,
      spe: -1,
    });

    const ghostState = startBattle(
      content,
      [combatant('player-1', 'test-ghost', ['curse'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const ghost = takeTurn(ghostState, content, 'curse', pass);
    const ghostUser = activeOf(ghost.state, 'player');
    const ghostTarget = activeOf(ghost.state, 'opponent');
    expect(ghostUser.hp).toBe(ghostUser.maxHp - Math.floor(ghostUser.maxHp / 2));
    expect(
      ghostTarget.volatiles.some((volatile) => volatile.id === 'curse'),
    ).toBe(true);
    expect(ghostTarget.hp).toBe(
      ghostTarget.maxHp - Math.max(1, Math.floor(ghostTarget.maxHp / 4)),
    );
  });

  it('defense curl raises Defense and records its volatile', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['defense-curl'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'defense-curl', pass);
    const user = activeOf(result.state, 'player');
    expect(user.statStages.def).toBe(1);
    expect(
      user.volatiles.some((volatile) => volatile.id === 'defense-curl'),
    ).toBe(true);
  });

  it('detect blocks a protectable move and consecutive use can fail', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['detect'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const blocked = takeTurn(state, content, 'detect', 'tackle');
    expect(
      blocked.events.some(
        (event) =>
          event.kind === 'move-missed' &&
          event.message === 'Test Normal protected itself!',
      ),
    ).toBe(true);
    expect(damageEvents(blocked, 'player')).toHaveLength(0);

    const second = takeTurn(
      blocked.state,
      content,
      'detect',
      'tackle',
      constantRng(1),
    );
    expect(
      second.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
    expect(
      damageEvents(second, 'player', { moveId: 'tackle' }),
    ).toHaveLength(1);
  });

  it('feint breaks detect and still hits', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['detect'])],
      [combatant('opponent-1', 'test-normal', ['feint'])],
    );
    const result = takeTurn(state, content, 'detect', 'feint');
    expect(allMessages(result)).toContain('It broke through the protection!');
    expect(
      damageEvents(result, 'player', { moveId: 'feint' }),
    ).toHaveLength(1);
    expect(
      activeOf(result.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'protect',
      ),
    ).toBe(false);
  });

  it('disable blocks the last move without spending its PP', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['defense-curl', 'disable'])],
      [combatant('opponent-1', 'test-normal', ['tackle', 'growl'])],
    );
    const first = takeTurn(state, content, 'defense-curl', 'tackle');
    const second = takeTurn(first.state, content, 'disable', pass);
    expect(
      activeOf(second.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'disable',
      ),
    ).toBe(true);

    const third = takeTurn(second.state, content, pass, 'tackle');
    expect(
      third.events.some(
        (event) => event.kind === 'move-blocked' && event.reason === 'disable',
      ),
    ).toBe(true);
    expect(damageEvents(third, 'player')).toHaveLength(0);
    expect(
      activeOf(third.state, 'opponent').moves.find(
        (slot) => slot.moveId === 'tackle',
      )!.pp,
    ).toBe(34);

    const earlyState = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['disable'])],
      [combatant('opponent-1', 'test-slow', ['tackle'])],
    );
    const early = takeTurn(earlyState, content, 'disable', 'tackle');
    expect(
      early.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
  });

  it('encore refuses other moves and fails before the target has moved', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['defense-curl', 'encore'])],
      [combatant('opponent-1', 'test-normal', ['tackle', 'growl'])],
    );
    const first = takeTurn(state, content, 'defense-curl', 'tackle');
    const second = takeTurn(first.state, content, 'encore', 'tackle');
    expect(
      activeOf(second.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'encore',
      ),
    ).toBe(true);
    const third = takeTurn(second.state, content, pass, 'growl');
    expect(
      third.events.some(
        (event) => event.kind === 'move-blocked' && event.reason === 'encore',
      ),
    ).toBe(true);
    expect(activeOf(third.state, 'player').statStages.atk).toBe(0);

    const freshState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['encore'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const fresh = takeTurn(freshState, content, 'encore', pass);
    expect(
      fresh.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
  });

  it('entrainment copies the user ability and fails when it already matches', () => {
    const abilityB = makeAbility('test-ability-b', 'Test Ability B');
    const userMon = {
      species: makeSpecies({ id: 'test-entrain-user' }),
      form: makeForm({
        key: 'test-entrain-user',
        types: ['normal'],
        abilityId: 'battery',
      }),
    };
    const targetMon = {
      species: makeSpecies({ id: 'test-entrain-target' }),
      form: makeForm({
        key: 'test-entrain-target',
        types: ['normal'],
        abilityId: 'test-ability-b',
      }),
    };
    const content = buildContent({
      abilities: [abilityB],
      species: [userMon.species, targetMon.species],
      forms: [userMon.form, targetMon.form],
    });
    const state = startBattle(
      content,
      [combatant('player-1', 'test-entrain-user', ['entrainment'])],
      [
        combatant('opponent-1', 'test-entrain-target', ['tackle'], {
          abilityId: 'test-ability-b',
        }),
      ],
    );
    const result = takeTurn(state, content, 'entrainment', pass);
    expect(activeOf(result.state, 'opponent').abilityId).toBe('battery');

    const sameState = startBattle(
      content,
      [combatant('player-1', 'test-entrain-user', ['entrainment'])],
      [combatant('opponent-1', 'test-entrain-user', ['tackle'])],
    );
    const same = takeTurn(sameState, content, 'entrainment', pass);
    expect(
      same.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
  });

  it('fake out works on the first turn out and fails on a later turn', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['fake-out'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(state, content, 'fake-out', 'tackle');
    expect(
      first.events.some(
        (event) => event.kind === 'move-blocked' && event.reason === 'flinch',
      ),
    ).toBe(true);
    expect(damageEvents(first, 'player')).toHaveLength(0);

    const second = takeTurn(first.state, content, 'fake-out', 'tackle');
    expect(
      second.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
    expect(
      damageEvents(second, 'opponent', { moveId: 'fake-out' }),
    ).toHaveLength(0);
  });

  it('flatter raises Sp. Atk and confuses', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['flatter'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'flatter', pass, constantRng(50));
    const target = activeOf(result.state, 'opponent');
    expect(target.statStages.spa).toBe(1);
    expect(
      target.volatiles.some((volatile) => volatile.id === 'confusion'),
    ).toBe(true);
  });

  it('floral healing heals half, or two thirds in Grassy Terrain', () => {
    const content = buildContent();
    const outsideState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['floral-healing'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          currentHp: 30,
        }),
      ],
    );
    const outside = takeTurn(outsideState, content, 'floral-healing', pass);
    expect(activeOf(outside.state, 'opponent').hp).toBe(
      30 + Math.ceil(175 * 0.5),
    );

    const terrainState = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', [
          'grassy-terrain',
          'floral-healing',
        ]),
      ],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          currentHp: 30,
        }),
      ],
    );
    const terrain = takeTurn(terrainState, content, 'grassy-terrain', pass);
    const grassy = takeTurn(
      terrain.state,
      content,
      'floral-healing',
      pass,
    );
    expect(activeOf(grassy.state, 'opponent').hp).toBe(
      30 +
        2 * Math.max(1, Math.floor(175 / 16)) +
        Math.floor((Math.floor(175 * 2732) + 2047) / 4096),
    );
  });

  it('heal pulse heals the target by half and fails at full health', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['heal-pulse'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          currentHp: 100,
        }),
      ],
    );
    const result = takeTurn(state, content, 'heal-pulse', pass);
    expect(activeOf(result.state, 'opponent').hp).toBe(175);

    const fullState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['heal-pulse'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const full = takeTurn(fullState, content, 'heal-pulse', pass);
    expect(full.events.some((event) => event.kind === 'move-failed')).toBe(
      true,
    );
  });
});

describe('M1-08a multi-turn, delayed, and edge-case moves', () => {
  it('assist calls a party member move and fails without a legal candidate', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['assist']),
        combatant('player-2', 'test-normal', ['tackle']),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'assist', pass);
    expect(
      damageEvents(result, 'opponent', { moveId: 'tackle' }),
    ).toHaveLength(1);
    expect(allMessages(result)).toContain('Test Normal used Tackle!');

    const noBench = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['assist'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    expect(
      takeTurn(noBench, content, 'assist', pass).events.some(
        (event) => event.kind === 'move-failed',
      ),
    ).toBe(true);

    const noLegal = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['assist']),
        combatant('player-2', 'test-normal', ['assist']),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    expect(
      takeTurn(noLegal, content, 'assist', pass).events.some(
        (event) => event.kind === 'move-failed',
      ),
    ).toBe(true);
  });

  it('beak blast burns a contact attacker before its attack lands', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['beak-blast'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'beak-blast', 'tackle');
    expect(activeOf(result.state, 'opponent').status).toBe('brn');
    expect(
      damageEvents(result, 'opponent', { moveId: 'beak-blast' }),
    ).toHaveLength(1);
  });

  it('bide stores energy for two turns and returns double the damage taken', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['bide'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const turn1 = takeTurn(state, content, 'bide', pass);
    expect(activeOf(turn1.state, 'player').lockedMove).toEqual({
      moveId: 'bide',
      turnsRemaining: 2,
    });
    const turn2 = takeTurn(turn1.state, content, pass, 'tackle');
    const incoming = damageEvents(turn2, 'player', {
      moveId: 'tackle',
    })[0]!.amount;
    const turn3 = takeTurn(turn2.state, content, pass, pass);
    expect(
      damageEvents(turn3, 'opponent', { moveId: 'bide' })[0]!.amount,
    ).toBe(incoming * 2);
    expect(activeOf(turn3.state, 'player').lockedMove).toBeNull();
  });

  it('bind traps and damages the target while its user stays in', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['bind'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'bind', pass);
    const target = activeOf(result.state, 'opponent');
    expect(
      target.volatiles.some(
        (volatile) => volatile.id === 'partially-trapped' && volatile.traps,
      ),
    ).toBe(true);
    expect(damageEvents(result, 'opponent', { moveId: 'bind' })).toHaveLength(
      1,
    );
    expect(
      damageEvents(result, 'opponent', { source: 'other' })[0]!.amount,
    ).toBe(Math.max(1, Math.floor(target.maxHp / 8)));

    const partyState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['bind'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle']),
        combatant('opponent-2', 'test-normal', ['tackle']),
      ],
    );
    const bound = takeTurn(partyState, content, 'bind', pass);
    const switchAttempt = resolveTurn(
      bound.state,
      { player: pass, opponent: { type: 'switch', partyIndex: 1 } },
      content,
      constantRng(50),
    );
    expect(
      switchAttempt.events.some(
        (event) =>
          event.kind === 'action-rejected' && event.reason === 'trapped',
      ),
    ).toBe(true);
  });

  it('bounce is semi-invulnerable while charging and attacks on the next turn', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['bounce'])],
      [combatant('opponent-1', 'test-slow', ['tackle'])],
    );
    const turn1 = takeTurn(state, content, 'bounce', 'tackle');
    expect(
      activeOf(turn1.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'semi-invulnerable',
      ),
    ).toBe(true);
    expect(
      turn1.events.some(
        (event) =>
          event.kind === 'move-missed' &&
          event.message.includes('avoided the attack!'),
      ),
    ).toBe(true);
    expect(damageEvents(turn1, 'player')).toHaveLength(0);

    const turn2 = takeTurn(turn1.state, content, pass, pass);
    expect(
      damageEvents(turn2, 'opponent', { moveId: 'bounce' }),
    ).toHaveLength(1);
    expect(
      activeOf(turn2.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'semi-invulnerable',
      ),
    ).toBe(false);
    expect(activeOf(turn2.state, 'player').lockedMove).toBeNull();
  });

  it('dig can be hit by earthquake while underground and attacks next turn', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['dig'])],
      [combatant('opponent-1', 'test-slow', ['earthquake'])],
    );
    const turn1 = takeTurn(state, content, 'dig', 'earthquake');
    expect(
      damageEvents(turn1, 'player', { moveId: 'earthquake' }),
    ).toHaveLength(1);
    expect(turn1.events.some((event) => event.kind === 'move-missed')).toBe(
      false,
    );
    const turn2 = takeTurn(turn1.state, content, pass, pass);
    expect(
      damageEvents(turn2, 'opponent', { moveId: 'dig' }),
    ).toHaveLength(1);
  });

  it('fly dodges ordinary moves but not hurricane, and attacks next turn', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['fly'])],
      [combatant('opponent-1', 'test-slow', ['tackle'])],
    );
    const turn1 = takeTurn(state, content, 'fly', 'tackle');
    expect(
      turn1.events.some(
        (event) =>
          event.kind === 'move-missed' &&
          event.message.includes('avoided the attack!'),
      ),
    ).toBe(true);
    const turn2 = takeTurn(turn1.state, content, pass, pass);
    expect(damageEvents(turn2, 'opponent', { moveId: 'fly' })).toHaveLength(1);

    const hurricaneState = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['fly'])],
      [combatant('opponent-1', 'test-slow', ['hurricane'])],
    );
    const hurricane = takeTurn(
      hurricaneState,
      content,
      'fly',
      'hurricane',
    );
    expect(
      damageEvents(hurricane, 'player', { moveId: 'hurricane' }),
    ).toHaveLength(1);
    expect(
      hurricane.events.some((event) => event.kind === 'move-missed'),
    ).toBe(false);
  });

  it('focus energy raises the crit stage and cannot stack with itself', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['focus-energy'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(state, content, 'focus-energy', pass);
    expect(activeOf(first.state, 'player').critStage).toBe(2);
    expect(
      activeOf(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'focus-energy',
      ),
    ).toBe(true);
    const second = takeTurn(first.state, content, 'focus-energy', pass);
    expect(
      second.events.some((event) => event.kind === 'move-failed'),
    ).toBe(true);
    expect(activeOf(second.state, 'player').critStage).toBe(2);
  });

  it('foresight lets Normal moves hit Ghosts and ignores evasion boosts', () => {
    const content = buildContent();
    const ghostState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['foresight', 'tackle'])],
      [
        combatant('opponent-1', 'test-ghost', ['tackle'], {
          statStages: { evasion: 6 },
        }),
      ],
    );
    const foresight = takeTurn(ghostState, content, 'foresight', pass);
    expect(
      activeOf(foresight.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'foresight',
      ),
    ).toBe(true);
    const hit = takeTurn(foresight.state, content, 'tackle', pass);
    expect(
      damageEvents(hit, 'opponent', { moveId: 'tackle' }),
    ).toHaveLength(1);

    const missState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['foresight', 'tackle'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: { evasion: 6 },
        }),
      ],
    );
    const missed = takeTurn(missState, content, 'tackle', pass);
    expect(damageEvents(missed, 'opponent', { moveId: 'tackle' })).toHaveLength(
      0,
    );
    const evasionState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['foresight', 'tackle'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: { evasion: 6 },
        }),
      ],
    );
    const ignored = takeTurn(evasionState, content, 'foresight', pass);
    const ignoredHit = takeTurn(ignored.state, content, 'tackle', pass);
    expect(
      damageEvents(ignoredHit, 'opponent', { moveId: 'tackle' }),
    ).toHaveLength(1);
  });

  it('future sight resolves two turns later and respects type immunity then', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['future-sight'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const turn1 = takeTurn(state, content, 'future-sight', pass);
    expect(
      damageEvents(turn1, 'opponent', { moveId: 'future-sight' }),
    ).toHaveLength(0);
    expect(
      turn1.state.opponent.effects.some(
        (effect) => effect.id === 'future-sight',
      ),
    ).toBe(true);
    const turn2 = takeTurn(turn1.state, content, pass, pass);
    expect(
      damageEvents(turn2, 'opponent', { moveId: 'future-sight' }),
    ).toHaveLength(1);

    const darkState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['future-sight'])],
      [combatant('opponent-1', 'test-dark', ['tackle'])],
    );
    const darkTurn1 = takeTurn(darkState, content, 'future-sight', pass);
    const darkTurn2 = takeTurn(darkTurn1.state, content, pass, pass);
    expect(
      damageEvents(darkTurn2, 'opponent', { moveId: 'future-sight' }),
    ).toHaveLength(0);
    expect(
      darkTurn2.events.some(
        (event) =>
          event.kind === 'move-immune' &&
          event.message.includes("doesn't affect"),
      ),
    ).toBe(true);
  });

  it('giga impact forces a recharge turn without spending another move PP', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['giga-impact', 'tackle'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(state, content, 'giga-impact', pass);
    expect(
      damageEvents(first, 'opponent', { moveId: 'giga-impact' }),
    ).toHaveLength(1);
    expect(
      activeOf(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'mustrecharge',
      ),
    ).toBe(true);
    const tacklePpBefore = activeOf(first.state, 'player').moves.find(
      (slot) => slot.moveId === 'tackle',
    )!.pp;
    const second = takeTurn(first.state, content, 'tackle', pass);
    expect(
      second.events.some(
        (event) => event.kind === 'move-blocked' && event.reason === 'recharge',
      ),
    ).toBe(true);
    expect(
      activeOf(second.state, 'player').moves.find(
        (slot) => slot.moveId === 'tackle',
      )!.pp,
    ).toBe(tacklePpBefore);
  });

  it('growth raises Attack and Sp. Atk by two in sunshine', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['growth', 'sunny-day'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(state, content, 'growth', pass);
    expect(activeOf(first.state, 'player').statStages).toMatchObject({
      atk: 1,
      spa: 1,
    });
    const sun = takeTurn(first.state, content, 'sunny-day', pass);
    const sunnyGrowth = takeTurn(sun.state, content, 'growth', pass);
    expect(activeOf(sunnyGrowth.state, 'player').statStages).toMatchObject({
      atk: 3,
      spa: 3,
    });
  });

  it('guard split averages defenses and guard swap exchanges defense stages', () => {
    const content = buildContent();
    const splitState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['guard-split'])],
      [combatant('opponent-1', 'test-bulky', ['tackle'])],
    );
    const beforeUser = activeOf(splitState, 'player');
    const beforeTarget = activeOf(splitState, 'opponent');
    const split = takeTurn(splitState, content, 'guard-split', pass);
    const player = activeOf(split.state, 'player');
    const target = activeOf(split.state, 'opponent');
    expect(player.stats.def).toBe(
      Math.floor((beforeUser.stats.def + beforeTarget.stats.def) / 2),
    );
    expect(target.stats.def).toBe(player.stats.def);
    expect(player.stats.spd).toBe(target.stats.spd);

    const swapState = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['guard-swap'], {
          statStages: { def: 2, spd: -1 },
        }),
      ],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: { def: -3, spd: 1 },
        }),
      ],
    );
    const swap = takeTurn(swapState, content, 'guard-swap', pass);
    const swapPlayer = activeOf(swap.state, 'player');
    const swapTarget = activeOf(swap.state, 'opponent');
    expect(swapPlayer.statStages).toMatchObject({ def: -3, spd: 1 });
    expect(swapTarget.statStages).toMatchObject({ def: 2, spd: -1 });
  });

  it('hammer arm drops Speed only when it hits', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['hammer-arm'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const hit = takeTurn(state, content, 'hammer-arm', pass);
    expect(
      damageEvents(hit, 'opponent', { moveId: 'hammer-arm' }),
    ).toHaveLength(1);
    expect(activeOf(hit.state, 'player').statStages.spe).toBe(-1);
    const miss = takeTurn(
      state,
      content,
      'hammer-arm',
      pass,
      sequenceRng([95]),
    );
    expect(damageEvents(miss, 'opponent', { moveId: 'hammer-arm' })).toHaveLength(
      0,
    );
    expect(activeOf(miss.state, 'player').statStages.spe).toBe(0);
  });

  it('hurricane never misses in rain and can confuse', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['rain-dance', 'hurricane'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: { evasion: 6 },
        }),
      ],
    );
    const rain = takeTurn(state, content, 'rain-dance', pass);
    const hit = takeTurn(rain.state, content, 'hurricane', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'hurricane' }),
    ).toHaveLength(1);
    expect(
      activeOf(hit.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);
  });

  it('knock off removes a held item and gets stronger when it does', () => {
    const content = buildContent();
    const holdingState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['knock-off'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          heldItemId: 'test-orb',
        }),
      ],
    );
    const holding = takeTurn(holdingState, content, 'knock-off', pass);
    expect(activeOf(holding.state, 'opponent').heldItemId).toBeNull();
    expect(allMessages(holding)).toContain(
      "Test Normal's Test Orb was knocked off!",
    );
    const bareState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['knock-off'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const bare = takeTurn(bareState, content, 'knock-off', pass);
    expect(
      damageEvents(holding, 'opponent', { moveId: 'knock-off' })[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(bare, 'opponent', { moveId: 'knock-off' })[0]!.amount,
    );
  });

  it('covet steals a held item when the user is not holding one', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['covet'])],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          heldItemId: 'test-orb',
        }),
      ],
    );
    const result = takeTurn(state, content, 'covet', pass);
    expect(activeOf(result.state, 'player').heldItemId).toBe('test-orb');
    expect(activeOf(result.state, 'opponent').heldItemId).toBeNull();
  });

  it('laser focus guarantees a critical hit and then expires', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['laser-focus', 'tackle'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(state, content, 'laser-focus', pass);
    expect(activeOf(first.state, 'player').critStage).toBe(5);
    const second = takeTurn(first.state, content, 'tackle', pass);
    expect(
      second.events.some((event) => event.kind === 'critical-hit'),
    ).toBe(true);
    expect(activeOf(second.state, 'player').critStage).toBe(0);
    expect(
      activeOf(second.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'laser-focus',
      ),
    ).toBe(false);
  });

  it('last resort fails until every other move has been used', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['tackle', 'last-resort'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const early = takeTurn(state, content, 'last-resort', pass);
    expect(early.events.some((event) => event.kind === 'move-failed')).toBe(
      true,
    );
    const first = takeTurn(state, content, 'tackle', pass);
    const allowed = takeTurn(first.state, content, 'last-resort', pass);
    expect(
      damageEvents(allowed, 'opponent', { moveId: 'last-resort' }),
    ).toHaveLength(1);

    const soloState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['last-resort'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    expect(
      takeTurn(soloState, content, 'last-resort', pass).events.some(
        (event) => event.kind === 'move-failed',
      ),
    ).toBe(true);
  });

  it('leaf storm drops Sp. Atk only when it hits', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['leaf-storm'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const hit = takeTurn(state, content, 'leaf-storm', pass);
    expect(
      damageEvents(hit, 'opponent', { moveId: 'leaf-storm' }),
    ).toHaveLength(1);
    expect(activeOf(hit.state, 'player').statStages.spa).toBe(-2);
    const miss = takeTurn(
      state,
      content,
      'leaf-storm',
      pass,
      sequenceRng([95]),
    );
    expect(
      damageEvents(miss, 'opponent', { moveId: 'leaf-storm' }),
    ).toHaveLength(0);
    expect(activeOf(miss.state, 'player').statStages.spa).toBe(0);
  });

  it('fire fang and ice fang apply their status secondaries and flinch', () => {
    const content = buildContent();
    const fireState = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['fire-fang'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const fire = takeTurn(
      fireState,
      content,
      'fire-fang',
      'tackle',
      constantRng(1),
    );
    expect(activeOf(fire.state, 'opponent').status).toBe('brn');
    expect(
      fire.events.some(
        (event) => event.kind === 'move-blocked' && event.reason === 'flinch',
      ),
    ).toBe(true);

    const iceState = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['ice-fang'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const ice = takeTurn(
      iceState,
      content,
      'ice-fang',
      'tackle',
      constantRng(1),
    );
    expect(activeOf(ice.state, 'opponent').status).toBe('frz');
  });

  it('flare blitz deals recoil and thaws the user', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['flare-blitz'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'flare-blitz', pass);
    const dealt = damageEvents(result, 'opponent', {
      moveId: 'flare-blitz',
    })[0]!.amount;
    expect(
      damageEvents(result, 'player', { source: 'recoil' })[0]!.amount,
    ).toBe(Math.max(1, Math.round((dealt * 33) / 100)));
    expect(result.events.some((event) => event.kind === 'recoil')).toBe(true);

    const frozenState = startBattle(
      content,
      [
        combatant('player-1', 'test-normal', ['flare-blitz'], {
          status: 'frz',
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const thawed = takeTurn(frozenState, content, 'flare-blitz', pass);
    expect(activeOf(thawed.state, 'player').status).toBeNull();
    expect(
      damageEvents(thawed, 'opponent', { moveId: 'flare-blitz' }),
    ).toHaveLength(1);
  });

  it('flower trick always scores a critical hit', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['flower-trick'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, content, 'flower-trick', pass);
    expect(
      result.events.some((event) => event.kind === 'critical-hit'),
    ).toBe(true);
    expect(
      damageEvents(result, 'opponent', { moveId: 'flower-trick' }),
    ).toHaveLength(1);
  });

  it('bespoke secondary moves honor the Sheer Force boost and suppression', () => {
    const ability = makeAbility('test-sheer-force', 'Test Sheer Force', 'sheer-force');
    const userMon = {
      species: makeSpecies({ id: 'test-sheer-user' }),
      form: makeForm({
        key: 'test-sheer-user',
        types: ['normal'],
        abilityId: 'test-sheer-force',
      }),
    };
    const content = buildContent({
      abilities: [ability],
      species: [userMon.species],
      forms: [userMon.form],
    });
    const sheerState = startBattle(
      content,
      [
        combatant('player-1', 'test-sheer-user', ['fire-fang'], {
          abilityId: 'test-sheer-force',
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const suppressed = takeTurn(
      sheerState,
      content,
      'fire-fang',
      'tackle',
      constantRng(1),
    );
    expect(activeOf(suppressed.state, 'opponent').status).toBeNull();
    expect(
      suppressed.events.some(
        (event) => event.kind === 'move-blocked' && event.reason === 'flinch',
      ),
    ).toBe(false);

    const sheer = takeTurn(sheerState, content, 'fire-fang', 'tackle');
    const plainState = startBattle(
      content,
      [combatant('player-1', 'test-normal', ['fire-fang'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const plain = takeTurn(plainState, content, 'fire-fang', 'tackle');
    expect(
      damageEvents(sheer, 'opponent', { moveId: 'fire-fang' })[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(plain, 'opponent', { moveId: 'fire-fang' })[0]!.amount,
    );
  });

  it('diamond storm raises the user Defense by two on its 50% self secondary', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['diamond-storm'])],
      [combatant('opponent-1', 'test-normal', ['tackle'], { level: 100 })],
    );
    const boosted = takeTurn(
      state,
      content,
      'diamond-storm',
      pass,
      constantRng(1),
    );
    expect(
      damageEvents(boosted, 'opponent', { moveId: 'diamond-storm' }),
    ).toHaveLength(1);
    expect(activeOf(boosted.state, 'player').statStages.def).toBe(2);

    const noBoost = takeTurn(
      state,
      content,
      'diamond-storm',
      pass,
      constantRng(50),
    );
    expect(activeOf(noBoost.state, 'player').statStages.def).toBe(0);
  });

  it('smack down grounds a Flying target so Ground moves can hit it', () => {
    const flying = {
      species: makeSpecies({ id: 'test-flying', formKeys: ['test-flying'] }),
      form: makeForm({
        key: 'test-flying',
        types: ['flying'],
        baseStats: { hp: 200, atk: 50, def: 100, spa: 50, spd: 100, spe: 50 },
      }),
    };
    const content = buildContent({
      species: [flying.species],
      forms: [flying.form],
    });
    const state = startBattle(
      content,
      [combatant('player-1', 'test-fast', ['smack-down', 'earthquake'])],
      [combatant('opponent-1', 'test-flying', ['tackle'])],
    );
    const grounded = takeTurn(state, content, 'smack-down', pass);
    expect(
      damageEvents(grounded, 'opponent', { moveId: 'smack-down' }),
    ).toHaveLength(1);
    expect(
      grounded.events.some(
        (event) =>
          event.kind === 'move-immune' &&
          event.moveId === 'earthquake',
      ),
    ).toBe(false);

    const hit = takeTurn(grounded.state, content, 'earthquake', pass);
    expect(
      damageEvents(hit, 'opponent', { moveId: 'earthquake' }),
    ).toHaveLength(1);
  });
});
