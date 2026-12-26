import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  HANDLER_IMPLEMENTATION_REGISTRY,
  HANDLER_REGISTRY,
  abilityRecordSchema,
  createBattle,
  moveRecordSchema,
  moveTargetsSelf,
  resolveTurn,
  type AbilityRecord,
  type BattleContent,
  type BattleEvent,
  type BattleState,
  type Combatant,
  type MoveEffect,
  type MoveRecord,
} from '@pokeworld/core';
import {
  STANDARD_MOVES,
  buildBattleContent,
  constantRng,
  makeBattleInit,
  makeCombatant,
  makeMon,
  makeMove,
  makeSide,
  singleBattle,
} from './support/battle-fixtures';
import {
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';

const PLAYER_SPECIES = 'roster-player';
const PLAYER_BENCH = 'roster-player-bench';
const TARGET_NORMAL = 'roster-target-normal';
const TARGET_DARK = 'roster-target-dark';
const OPPONENT_BENCH = 'roster-opponent-bench';
const NEUTRAL_ABILITY = 'battery';

interface BehaviorRow {
  id: string;
  effectKind: Exclude<MoveEffect['kind'], 'bespoke'>;
}

const moveRecords: Record<string, MoveRecord> = Object.fromEntries(
  Object.entries(
    readJson(
      path.join(productionContentPath, 'canonical/moves.json'),
    ).records as Record<string, unknown>,
  ).map(([id, raw]) => [id, moveRecordSchema.parse(raw)]),
);

// Derive the declarative effect kinds from the loaded move records so the
// table cannot drift from core's moveEffectSchema kind union.
const DECLARATIVE_EFFECT_KINDS = [
  ...new Set(
    Object.values(moveRecords)
      .map((move) => move.effect.kind)
      .filter(
        (kind): kind is Exclude<MoveEffect['kind'], 'bespoke'> =>
          kind !== 'bespoke',
      ),
  ),
].sort();

let declarativeMoves: readonly BehaviorRow[];
let inertAbilityIds: readonly string[];
let abilityRecords: Record<string, AbilityRecord>;
let content: BattleContent;

function active(state: BattleState, side: 'player' | 'opponent'): Combatant {
  const sideState = side === 'player' ? state.player : state.opponent;
  return sideState.party[sideState.activeIndex]!;
}

function damageEvents(
  events: readonly BattleEvent[],
): Extract<BattleEvent, { kind: 'damage' }>[] {
  return events.filter(
    (event): event is Extract<BattleEvent, { kind: 'damage' }> =>
      event.kind === 'damage',
  );
}

function targetSpeciesFor(move: MoveRecord): string {
  // Normal is immune to Ghost; every other declarative move type is not immune
  // against a Normal target. Dark is weak to Ghost but immune to nothing else
  // the table exercises.
  return move.type === 'ghost' ? TARGET_DARK : TARGET_NORMAL;
}

function initialBattle(move: MoveRecord, playerAbility = NEUTRAL_ABILITY) {
  const damagedKind = move.effect.kind === 'heal' || move.effect.kind === 'drain';
  return makeBattleInit({
    player: makeSide([
      makeCombatant({
        instanceId: 'player-1',
        speciesId: PLAYER_SPECIES,
        abilityId: playerAbility,
        currentHp: damagedKind ? 100 : 400,
        moves: [{ moveId: move.id }],
      }),
      makeCombatant({
        instanceId: 'player-2',
        speciesId: PLAYER_BENCH,
        abilityId: NEUTRAL_ABILITY,
        moves: [{ moveId: 'tackle' }],
      }),
    ]),
    opponent: makeSide([
      makeCombatant({
        instanceId: 'opponent-1',
        speciesId: targetSpeciesFor(move),
        abilityId: NEUTRAL_ABILITY,
        moves: [{ moveId: 'tackle' }],
      }),
      makeCombatant({
        instanceId: 'opponent-2',
        speciesId: OPPONENT_BENCH,
        abilityId: NEUTRAL_ABILITY,
        moves: [{ moveId: 'tackle' }],
      }),
    ]),
  });
}

function playMove(
  move: MoveRecord,
  playerAbility = NEUTRAL_ABILITY,
  opponentActs = false,
) {
  const created = createBattle(
    initialBattle(move, playerAbility),
    content,
    constantRng(0),
  );
  const result = resolveTurn(
    created.state,
    {
      player: { type: 'move', moveId: move.id },
      opponent: opponentActs
        ? { type: 'move', moveId: 'tackle' }
        : { type: 'none' },
    },
    content,
    constantRng(0),
  );
  return { created, result };
}

function expectStatChanges(
  move: MoveRecord,
  combatant: Combatant,
  boosts: Readonly<Record<string, number | undefined>>,
): void {
  for (const [stat, delta] of Object.entries(boosts)) {
    if (delta === undefined) continue;
    expect(
      combatant.statStages[stat as keyof Combatant['statStages']],
      `${move.id}:${stat}`,
    ).toBe(delta);
  }
}

function expectDeclarativeBehavior(
  move: MoveRecord,
  created: ReturnType<typeof playMove>['created'],
  result: ReturnType<typeof playMove>['result'],
  opponentActs = false,
): void {
  const effect = move.effect;
  const beforePlayer = active(created.state, 'player');
  const beforeOpponent = active(created.state, 'opponent');
  const afterPlayer = active(result.state, 'player');
  const afterOpponent = active(result.state, 'opponent');
  const damages = damageEvents(result.events);

  switch (effect.kind) {
    case 'damage': {
      expect(afterOpponent.hp, `${move.id}: target took damage`).toBeLessThan(
        beforeOpponent.hp,
      );
      expect(damages.length, `${move.id}: damage event`).toBeGreaterThan(0);
      return;
    }
    case 'secondary': {
      expect(afterOpponent.hp, `${move.id}: target took damage`).toBeLessThan(
        beforeOpponent.hp,
      );
      expect(damages.length, `${move.id}: damage event`).toBeGreaterThan(0);
      const secondary = effect.secondary;
      if (secondary.status !== undefined) {
        const side = moveTargetsSelf(move) ? afterPlayer : afterOpponent;
        expect(side.status, `${move.id}: secondary status`).toBe(
          secondary.status,
        );
      } else if (secondary.boosts !== undefined) {
        expectStatChanges(
          move,
          moveTargetsSelf(move) ? afterPlayer : afterOpponent,
          secondary.boosts,
        );
      } else if (secondary.selfBoosts !== undefined) {
        expectStatChanges(move, afterPlayer, secondary.selfBoosts);
      } else if (secondary.flinch === true) {
        expect(
          opponentActs,
          `${move.id}: flinch needs an opposing action`,
        ).toBe(true);
        expect(
          result.events.some(
            (event) =>
              event.kind === 'move-blocked' && event.reason === 'flinch',
          ),
          `${move.id}: opponent flinched`,
        ).toBe(true);
      }
      return;
    }
    case 'stat-stage': {
      const affected = moveTargetsSelf(move) ? afterPlayer : afterOpponent;
      expectStatChanges(move, affected, effect.boosts);
      return;
    }
    case 'heal': {
      expect(afterPlayer.hp, `${move.id}: user healed`).toBeGreaterThan(
        beforePlayer.hp,
      );
      return;
    }
    case 'drain': {
      expect(damages.length, `${move.id}: damage event`).toBeGreaterThan(0);
      expect(afterPlayer.hp, `${move.id}: user healed`).toBeGreaterThan(
        beforePlayer.hp,
      );
      return;
    }
    case 'recoil': {
      expect(damages.length, `${move.id}: damage event`).toBeGreaterThan(0);
      expect(afterPlayer.hp, `${move.id}: user recoil`).toBeLessThan(
        beforePlayer.hp,
      );
      return;
    }
    case 'multi-hit': {
      expect(damages.length, `${move.id}: hit count`).toBeGreaterThanOrEqual(
        effect.min,
      );
      expect(damages.length, `${move.id}: hit count`).toBeLessThanOrEqual(
        effect.max,
      );
      return;
    }
    case 'weather': {
      expect(result.state.field.weather?.kind, `${move.id}: weather`).toBe(
        effect.weather,
      );
      return;
    }
    case 'terrain': {
      expect(result.state.field.terrain?.kind, `${move.id}: terrain`).toBe(
        effect.terrain,
      );
      return;
    }
    case 'hazard': {
      expect(
        result.state.opponent.hazards[effect.hazard],
        `${move.id}: opponent hazard`,
      ).toBeGreaterThan(0);
      return;
    }
    case 'screen': {
      expect(
        result.state.player.screens[effect.screen],
        `${move.id}: player screen`,
      ).toBeGreaterThan(0);
      return;
    }
    case 'forced-switch': {
      expect(
        result.state.opponent.activeIndex,
        `${move.id}: forced target switch`,
      ).not.toBe(0);
      return;
    }
    case 'self-switch': {
      expect(result.state.phase, `${move.id}: replacement phase`).toBe(
        'replacement',
      );
      expect(
        result.state.pendingReplacement?.reason,
        `${move.id}: self-switch reason`,
      ).toBe('self-switch');
      return;
    }
    case 'status': {
      const affected = moveTargetsSelf(move) ? afterPlayer : afterOpponent;
      expect(affected.status, `${move.id}: status`).toBe(effect.condition);
      return;
    }
    case 'bespoke':
      throw new Error(`${move.id} is not a declarative move.`);
  }
}

beforeAll(() => {
  const coverageResult = runCli('coverage-handlers', [
    '--content-dir',
    productionContentPath,
  ]);
  expect(coverageResult.status).toBe(0);
  const report = JSON.parse(coverageResult.stdout);
  declarativeMoves = report.coverage.declarativeMoves;
  inertAbilityIds = report.coverage.inertAbilities;

  const rawAbilities = readJson(
    path.join(productionContentPath, 'canonical/abilities.json'),
  ).records as Record<string, unknown>;
  abilityRecords = Object.fromEntries(
    Object.entries(rawAbilities).map(([id, raw]) => [
      id,
      abilityRecordSchema.parse(raw),
    ]),
  );

  const fixtureMons = [
    makeMon({
      id: PLAYER_SPECIES,
      types: ['normal'],
      baseStats: { hp: 600, atk: 100, def: 100, spa: 100, spd: 100, spe: 200 },
      abilitySlots: inertAbilityIds.map((abilityId, index) => ({
        slot: index + 1,
        abilityId,
        hidden: false,
      })),
    }),
    makeMon({
      id: TARGET_NORMAL,
      types: ['normal'],
      baseStats: { hp: 2000, atk: 100, def: 150, spa: 100, spd: 150, spe: 50 },
    }),
    makeMon({
      id: TARGET_DARK,
      types: ['dark'],
      baseStats: { hp: 2000, atk: 100, def: 150, spa: 100, spd: 150, spe: 50 },
    }),
    makeMon({ id: PLAYER_BENCH, types: ['normal'] }),
    makeMon({ id: OPPONENT_BENCH, types: ['normal'] }),
  ];
  content = buildBattleContent({
    moves: Object.values(moveRecords),
    abilities: inertAbilityIds.map((abilityId) => abilityRecords[abilityId]!),
    species: fixtureMons.map((fixture) => fixture.species),
    forms: fixtureMons.flatMap((fixture) => fixture.forms),
  });
});

describe('full-roster declarative behavior table', () => {
  it('is derived from content and covers exactly the non-bespoke moves and inert abilities', () => {
    expect(declarativeMoves).toHaveLength(350);
    expect(inertAbilityIds).toHaveLength(14);

    const declarativeIds = declarativeMoves.map((row) => row.id);
    expect(new Set(declarativeIds).size).toBe(350);
    const bespokeIds = Object.values(moveRecords)
      .filter((move) => move.effect.kind === 'bespoke')
      .map((move) => move.id);
    expect(bespokeIds).toHaveLength(428);
    expect(declarativeIds.filter((id) => bespokeIds.includes(id))).toEqual([]);
    expect(new Set([...declarativeIds, ...bespokeIds]).size).toBe(778);
    expect(
      new Set(declarativeMoves.map((row) => row.effectKind)),
    ).toEqual(new Set(DECLARATIVE_EFFECT_KINDS));

    for (const row of declarativeMoves) {
      expect(moveRecords[row.id]?.effect.kind, row.id).toBe(row.effectKind);
    }
    for (const abilityId of inertAbilityIds) {
      const ability = abilityRecords[abilityId]!;
      expect(ability.inertInSingles, abilityId).toBe(true);
      expect(ability.handlerId, abilityId).toBeUndefined();
      expect(HANDLER_REGISTRY.has('ability', abilityId), abilityId).toBe(false);
      expect(
        HANDLER_IMPLEMENTATION_REGISTRY.has('ability', abilityId),
        abilityId,
      ).toBe(false);
    }
  });

  for (const effectKind of DECLARATIVE_EFFECT_KINDS) {
    it(`behaviorally covers every ${effectKind} declarative move deterministically`, () => {
      const rows = declarativeMoves.filter(
        (row) => row.effectKind === effectKind,
      );
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        const move = moveRecords[row.id]!;
        expect(move.effect.kind, row.id).toBe(effectKind);
        const opponentActs =
          move.effect.kind === 'secondary' &&
          move.effect.secondary.flinch === true;
        const first = playMove(move, NEUTRAL_ABILITY, opponentActs);
        expect(first.created.diagnostics, `${row.id}: creation diagnostics`).toEqual(
          [],
        );
        expect(first.result.diagnostics, `${row.id}: turn diagnostics`).toEqual(
          [],
        );
        expectDeclarativeBehavior(
          move,
          first.created,
          first.result,
          opponentActs,
        );

        const second = playMove(move, NEUTRAL_ABILITY, opponentActs);
        expect(
          JSON.stringify(second.result.events),
          `${row.id}: deterministic events`,
        ).toBe(JSON.stringify(first.result.events));
        expect(
          JSON.stringify(second.result.state),
          `${row.id}: deterministic state`,
        ).toBe(JSON.stringify(first.result.state));
      }
    });
  }

  it('treats every inert-in-singles ability as behaviorally inert', () => {
    const tackle = moveRecords['tackle']!;
    const baseline = playMove(tackle, NEUTRAL_ABILITY);
    expect(baseline.created.diagnostics).toEqual([]);
    expect(baseline.result.diagnostics).toEqual([]);

    for (const abilityId of inertAbilityIds) {
      const result = playMove(tackle, abilityId);
      expect(
        result.created.state.player.party[0]!.abilityId,
        abilityId,
      ).toBe(abilityId);
      expect(result.created.diagnostics, abilityId).toEqual([]);
      expect(result.result.diagnostics, abilityId).toEqual([]);
      expect(
        JSON.stringify(result.result.events),
        `${abilityId}: inert transcript`,
      ).toBe(JSON.stringify(baseline.result.events));
      expect(
        JSON.stringify(result.result.state),
        `${abilityId}: inert state minus ability`,
      ).toBe(
        JSON.stringify({
          ...baseline.result.state,
          player: {
            ...baseline.result.state.player,
            party: baseline.result.state.player.party.map((combatant, index) =>
              index === baseline.result.state.player.activeIndex
                ? { ...combatant, abilityId }
                : combatant,
            ),
          },
        }),
      );
    }
  });
});

describe('negative handler behavior for the declarative table', () => {
  it('reports an undeclared handler as missing and a declared handler as unimplemented', () => {
    const declaredHandlerId = HANDLER_REGISTRY.handlerIds('move')[0];
    if (declaredHandlerId === undefined) {
      throw new Error('Expected at least one declared move handler.');
    }
    expect(
      HANDLER_IMPLEMENTATION_REGISTRY.has('move', declaredHandlerId),
    ).toBe(true);
    const missing = makeMove({
      id: 'roster-missing-handler',
      effect: { kind: 'bespoke', handlerId: 'roster-undeclared-handler' },
    });
    const unimplemented = makeMove({
      id: 'roster-unimplemented-handler',
      effect: { kind: 'bespoke', handlerId: declaredHandlerId },
    });
    const negativeContent = buildBattleContent({
      moves: [...STANDARD_MOVES, missing, unimplemented],
      // An empty runtime registry makes a globally declared and implemented
      // handler unimplemented for this fixture, without depending on a
      // globally unimplemented production handler.
      handlers: [],
    });

    const missingCreated = createBattle(
      singleBattle({
        playerMoves: ['roster-missing-handler'],
        opponentMoves: ['test-tackle'],
      }),
      negativeContent,
      constantRng(0),
    );
    const missingTurn = resolveTurn(
      missingCreated.state,
      {
        player: { type: 'move', moveId: 'roster-missing-handler' },
        opponent: { type: 'none' },
      },
      negativeContent,
      constantRng(0),
    );
    expect(missingTurn.diagnostics).toContainEqual(
      expect.objectContaining({
        code: 'BATTLE-HANDLER-MISSING',
        handlerKind: 'move',
        handlerId: 'roster-undeclared-handler',
      }),
    );
    expect(
      missingTurn.diagnostics.filter(
        (diagnostic) => diagnostic.code === 'BATTLE-HANDLER-UNIMPLEMENTED',
      ),
    ).toEqual([]);
    expect(
      missingTurn.events.some((event) => event.kind === 'move-failed'),
      'undeclared handler fails the move',
    ).toBe(true);

    const unimplementedCreated = createBattle(
      singleBattle({
        playerMoves: ['roster-unimplemented-handler'],
        opponentMoves: ['test-tackle'],
      }),
      negativeContent,
      constantRng(0),
    );
    const unimplementedTurn = resolveTurn(
      unimplementedCreated.state,
      {
        player: { type: 'move', moveId: 'roster-unimplemented-handler' },
        opponent: { type: 'none' },
      },
      negativeContent,
      constantRng(0),
    );
    expect(unimplementedTurn.diagnostics).toContainEqual(
      expect.objectContaining({
        code: 'BATTLE-HANDLER-UNIMPLEMENTED',
        handlerKind: 'move',
        handlerId: declaredHandlerId,
      }),
    );
    expect(
      unimplementedTurn.diagnostics.filter(
        (diagnostic) => diagnostic.code === 'BATTLE-HANDLER-MISSING',
      ),
    ).toEqual([]);
  });
});
