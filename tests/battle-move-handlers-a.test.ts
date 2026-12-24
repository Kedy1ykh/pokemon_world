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
  makeBattleInit,
  makeCombatant,
  makeForm,
  makeItem,
  makeSide,
  makeSpecies,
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
