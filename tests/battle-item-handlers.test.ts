import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_REGISTRY,
  BATTLE_ITEM_HANDLERS,
  ITEM_HANDLER_IMPLEMENTATIONS,
  createBattle,
  resolveTurn,
  serializeTranscript,
  transcriptMessages,
  type BattleCombatantInit,
  type BattleContent,
  type BattleCatchContext,
  type BattleEvent,
  type BattleRng,
  type FormBaseStats,
  type FormRuntimeRecord,
  type ItemRecord,
  type MoveRecord,
  type SpeciesRecord,
  type TypeId,
} from '@pokeworld/core';
import {
  REAL_BALLS,
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  buildBattleContent,
  constantRng,
  makeForm,
  makeItem,
  makeMove,
  makeSpecies,
  sequenceRng,
  singleBattle,
  throwingRng,
} from './support/battle-fixtures';

const EXPECTED_ITEM_HANDLER_IDS = [
  'antidote',
  'awakening',
  'beast-ball',
  'burn-heal',
  'dire-hit',
  'dive-ball',
  'dream-ball',
  'dusk-ball',
  'fast-ball',
  'friend-ball',
  'great-ball',
  'guard-spec',
  'heal-ball',
  'heavy-ball',
  'ice-heal',
  'level-ball',
  'love-ball',
  'lure-ball',
  'luxury-ball',
  'master-ball',
  'miracle-seed',
  'moon-ball',
  'nest-ball',
  'net-ball',
  'oran-berry',
  'paralyze-heal',
  'poke-ball',
  'potion',
  'premier-ball',
  'quick-ball',
  'repeat-ball',
  'silk-scarf',
  'super-potion',
  'timer-ball',
  'ultra-ball',
  'x-accuracy',
  'x-attack',
  'x-defense',
  'x-sp-atk',
  'x-sp-def',
  'x-speed',
] as const;

const BALL_IDS = EXPECTED_ITEM_HANDLER_IDS.filter(
  (handlerId) => handlerId.endsWith('-ball'),
);

const COMPLETED_ITEM_HANDLER_IDS = BATTLE_HANDLER_REGISTRY.list()
  .filter((handler) => handler.kind === 'item')
  .map((handler) => handler.handlerId);

interface Mon {
  species: SpeciesRecord;
  form: FormRuntimeRecord;
}

function customMon(args: {
  id: string;
  types?: readonly TypeId[];
  baseStats?: Partial<FormBaseStats>;
  weightKg?: number;
  catchRate?: number;
  isUltraBeast?: boolean;
}): Mon {
  return {
    species: makeSpecies({
      id: args.id,
      catchRate: args.catchRate,
      isUltraBeast: args.isUltraBeast,
    }),
    form: makeForm({
      key: args.id,
      types: args.types ?? ['normal'],
      baseStats: args.baseStats,
      weightKg: args.weightKg,
    }),
  };
}

function contentWith(
  options: {
    mons?: readonly Mon[];
    moves?: readonly MoveRecord[];
    items?: readonly ItemRecord[];
  } = {},
): BattleContent {
  const mons = options.mons ?? [];
  return buildBattleContent({
    moves: [...STANDARD_MOVES, ...(options.moves ?? [])],
    items: [...REAL_BALLS, ...(options.items ?? [])],
    species: [...STANDARD_SPECIES, ...mons.map((mon) => mon.species)],
    forms: [...STANDARD_FORMS, ...mons.map((mon) => mon.form)],
    handlers: [...BATTLE_ITEM_HANDLERS],
  });
}

// Base speed 99 so the baseline Fast Ball condition is false.
const BALL_TARGET = customMon({
  id: 'test-ball-target',
  baseStats: { spe: 99 },
});
const BALL_CONTENT = contentWith({ mons: [BALL_TARGET] });

interface ThrowBallArgs {
  ballId: string;
  content?: BattleContent;
  rng?: BattleRng;
  opponentSpecies?: string;
  opponentLevel?: number;
  opponentExtra?: Partial<BattleCombatantInit>;
  playerSpecies?: string;
  playerLevel?: number;
  playerExtra?: Partial<BattleCombatantInit>;
  capture?: BattleCatchContext;
  turnsToAdvance?: number;
}

function throwBall(args: ThrowBallArgs) {
  const content = args.content ?? BALL_CONTENT;
  const init = singleBattle({
    opponentSpecies: args.opponentSpecies ?? 'test-ball-target',
    ...(args.opponentLevel === undefined
      ? {}
      : { opponentLevel: args.opponentLevel }),
    ...(args.opponentExtra === undefined
      ? {}
      : { opponentExtra: args.opponentExtra }),
    ...(args.playerSpecies === undefined
      ? {}
      : { playerSpecies: args.playerSpecies }),
    ...(args.playerLevel === undefined
      ? {}
      : { playerLevel: args.playerLevel }),
    ...(args.playerExtra === undefined
      ? {}
      : { playerExtra: args.playerExtra }),
  });
  let state = createBattle(init, content, constantRng(1)).state;
  for (let turn = 0; turn < (args.turnsToAdvance ?? 0); turn += 1) {
    state = resolveTurn(
      state,
      { player: { type: 'none' }, opponent: { type: 'none' } },
      content,
      constantRng(1),
    ).state;
  }
  return resolveTurn(
    state,
    {
      player: { type: 'catch', ballId: args.ballId },
      opponent: { type: 'none' },
    },
    content,
    args.rng ?? sequenceRng([0, 0, 0]),
    args.capture === undefined ? {} : { capture: args.capture },
  );
}

function captureOf(args: ThrowBallArgs) {
  const result = throwBall(args);
  if (result.outcome?.kind !== 'captured' || result.outcome.capture === null) {
    throw new Error(`Expected a capture for ${args.ballId}.`);
  }
  return { result, capture: result.outcome.capture };
}

function ballMultiplier(args: ThrowBallArgs): number {
  return captureOf({
    ...args,
    rng: args.rng ?? sequenceRng([0, 0, 0]),
  }).capture.ballMultiplier;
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

describe('item handler registration', () => {
  it('registers the completed 252 item handlers in both registries and includes the 41 slice ids', () => {
    expect(COMPLETED_ITEM_HANDLER_IDS).toHaveLength(252);
    expect(new Set(COMPLETED_ITEM_HANDLER_IDS).size).toBe(252);
    expect([...COMPLETED_ITEM_HANDLER_IDS].sort()).toEqual([
      ...ITEM_HANDLER_IMPLEMENTATIONS,
    ]);
    expect(
      BATTLE_ITEM_HANDLERS.every((handler) => handler.kind === 'item'),
    ).toBe(true);
    for (const handler of BATTLE_ITEM_HANDLERS) {
      expect(COMPLETED_ITEM_HANDLER_IDS, handler.handlerId).toContain(
        handler.handlerId,
      );
    }
    for (const handlerId of EXPECTED_ITEM_HANDLER_IDS) {
      expect(COMPLETED_ITEM_HANDLER_IDS, handlerId).toContain(handlerId);
      expect(
        BATTLE_HANDLER_REGISTRY.has('item', handlerId),
        handlerId,
      ).toBe(true);
    }
  });
});

describe('ball handler engine coverage', () => {
  it('supplies every ball catch modifier through the handler contract', () => {
    for (const ballId of BALL_IDS) {
      const implementation = BATTLE_HANDLER_REGISTRY.get('item', ballId);
      expect(implementation, ballId).toBeDefined();
      expect(
        implementation?.ballModifier,
        `${ballId} must declare its ballModifier hook`,
      ).toBeTypeOf('function');
    }
  });

  it('resolves every ball through its handler with the expected baseline modifier', () => {
    const baseline: readonly [string, number | 'guaranteed'][] = [
      ['beast-ball', 0.1],
      ['dive-ball', 1],
      ['dream-ball', 1],
      ['dusk-ball', 1],
      ['fast-ball', 1],
      ['friend-ball', 1],
      ['great-ball', 1.5],
      ['heal-ball', 1],
      ['heavy-ball', 1],
      ['level-ball', 1],
      ['love-ball', 1],
      ['lure-ball', 1],
      ['luxury-ball', 1],
      ['master-ball', 'guaranteed'],
      ['moon-ball', 1],
      ['nest-ball', 1],
      ['net-ball', 1],
      ['poke-ball', 1],
      ['premier-ball', 1],
      ['quick-ball', 5],
      ['repeat-ball', 1],
      ['timer-ball', 1],
      ['ultra-ball', 2],
    ];

    for (const [ballId, expected] of baseline) {
      const result = throwBall({
        ballId,
        rng:
          ballId === 'master-ball'
            ? throwingRng()
            : sequenceRng([0, 0, 0]),
      });
      expect(result.outcome?.kind, ballId).toBe('captured');
      const capture = result.outcome?.capture;
      expect(capture, ballId).not.toBeNull();
      expect(capture?.ballId, ballId).toBe(ballId);
      expect(capture?.consumed, ballId).toBe(true);
      expect(capture?.shakes, ballId).toBe(3);
      expect(result.diagnostics, ballId).toEqual([]);
      if (expected === 'guaranteed') {
        expect(capture?.ballGuaranteed, ballId).toBe(true);
        expect(capture?.ballMultiplier, ballId).toBe(1);
      } else {
        expect(capture?.ballGuaranteed, ballId).toBe(false);
        expect(capture?.ballMultiplier, ballId).toBeCloseTo(expected);
      }
      expect(transcriptMessages(result.events), ballId).toContain(
        'Gotcha! Test Ball Target was caught!',
      );
      if (ballId === 'beast-ball') {
        expect(transcriptMessages(result.events)).toContain(
          'The Beast Ball seems to have little effect on Test Ball Target...',
        );
      }
    }
  });

  it('produces identical seeded catch transcripts for every ball', () => {
    for (const ballId of BALL_IDS) {
      const run = () => throwBall({ ballId, rng: sequenceRng([0, 0, 0]) });
      const first = run();
      const second = run();
      expect(serializeTranscript(first.events), ballId).toBe(
        serializeTranscript(second.events),
      );
    }
  });

  it('applies the Ultra Beast rule to every ball', () => {
    for (const ballId of BALL_IDS) {
      const result = throwBall({
        ballId,
        opponentSpecies: 'test-ub',
        rng:
          ballId === 'master-ball'
            ? throwingRng()
            : sequenceRng([0, 0, 0]),
      });
      expect(result.outcome?.kind, ballId).toBe('captured');
      const capture = result.outcome?.capture;
      expect(capture, ballId).not.toBeNull();
      expect(result.diagnostics, ballId).toEqual([]);
      if (ballId === 'master-ball') {
        expect(capture?.ballGuaranteed).toBe(true);
        continue;
      }
      expect(capture?.ballGuaranteed, ballId).toBe(false);
      expect(capture?.ballMultiplier, ballId).toBeCloseTo(
        ballId === 'beast-ball' ? 5 : 0.1,
      );
      if (ballId === 'beast-ball') {
        expect(transcriptMessages(result.events)).toContain(
          'The Beast Ball resonates with Test Ub!',
        );
      }
    }
  });

  it('applies type, location, time, speed, and love conditions', () => {
    expect(ballMultiplier({ ballId: 'net-ball', opponentSpecies: 'test-water' })).toBe(3.5);
    expect(ballMultiplier({ ballId: 'net-ball', opponentSpecies: 'test-bug' })).toBe(3.5);
    expect(ballMultiplier({ ballId: 'net-ball' })).toBe(1);

    expect(ballMultiplier({ ballId: 'dive-ball', capture: { inWater: true } })).toBe(3.5);
    expect(ballMultiplier({ ballId: 'dive-ball', capture: { inWater: false } })).toBe(1);
    expect(ballMultiplier({ ballId: 'lure-ball', capture: { inWater: true } })).toBe(4);
    expect(ballMultiplier({ ballId: 'lure-ball', capture: { inWater: false } })).toBe(1);

    expect(ballMultiplier({ ballId: 'dusk-ball', capture: { inCave: true } })).toBe(3);
    expect(ballMultiplier({ ballId: 'dusk-ball', capture: { isNight: true } })).toBe(3);
    expect(ballMultiplier({ ballId: 'dusk-ball', capture: { isDusk: true } })).toBe(3);
    expect(ballMultiplier({ ballId: 'dusk-ball' })).toBe(1);

    expect(ballMultiplier({ ballId: 'fast-ball', opponentSpecies: 'test-normal' })).toBe(4);
    expect(ballMultiplier({ ballId: 'fast-ball' })).toBe(1);

    expect(
      ballMultiplier({
        ballId: 'love-ball',
        playerSpecies: 'test-ball-target',
        playerExtra: { gender: 'male' },
        opponentExtra: { gender: 'female' },
      }),
    ).toBe(8);
    expect(
      ballMultiplier({
        ballId: 'love-ball',
        playerSpecies: 'test-ball-target',
        playerExtra: { gender: 'male' },
        opponentExtra: { gender: 'male' },
      }),
    ).toBe(1);
    expect(
      ballMultiplier({
        ballId: 'love-ball',
        playerExtra: { gender: 'male' },
        opponentExtra: { gender: 'female' },
      }),
    ).toBe(1);
  });

  it('applies level-ratio and nest modifiers', () => {
    expect(ballMultiplier({ ballId: 'level-ball', opponentLevel: 10 })).toBe(8);
    expect(ballMultiplier({ ballId: 'level-ball', opponentLevel: 20 })).toBe(4);
    expect(ballMultiplier({ ballId: 'level-ball', opponentLevel: 30 })).toBe(2);
    expect(ballMultiplier({ ballId: 'level-ball', opponentLevel: 50 })).toBe(1);

    expect(ballMultiplier({ ballId: 'nest-ball', opponentLevel: 1 })).toBeCloseTo(4);
    expect(ballMultiplier({ ballId: 'nest-ball', opponentLevel: 10 })).toBeCloseTo(3.1);
    expect(ballMultiplier({ ballId: 'nest-ball', opponentLevel: 29 })).toBeCloseTo(1.2);
    expect(ballMultiplier({ ballId: 'nest-ball', opponentLevel: 30 })).toBe(1);
  });

  it('tracks battle turn for Quick and Timer Balls', () => {
    expect(ballMultiplier({ ballId: 'quick-ball', turnsToAdvance: 0 })).toBe(5);
    expect(ballMultiplier({ ballId: 'quick-ball', turnsToAdvance: 1 })).toBe(1);
    expect(ballMultiplier({ ballId: 'timer-ball', turnsToAdvance: 0 })).toBe(1);
    expect(
      ballMultiplier({ ballId: 'timer-ball', turnsToAdvance: 1 }),
    ).toBeCloseTo(1 + 1229 / 4096);
    expect(ballMultiplier({ ballId: 'timer-ball', turnsToAdvance: 10 })).toBe(4);
  });

  it('applies repeat, moon, dream, and Heavy Ball conditions', () => {
    expect(
      ballMultiplier({
        ballId: 'repeat-ball',
        capture: { pokedexCaughtSpeciesIds: ['test-ball-target'] },
      }),
    ).toBe(3.5);
    expect(ballMultiplier({ ballId: 'repeat-ball' })).toBe(1);

    expect(
      ballMultiplier({
        ballId: 'moon-ball',
        capture: { targetEvolvesByMoonStone: true },
      }),
    ).toBe(4);
    expect(ballMultiplier({ ballId: 'moon-ball' })).toBe(1);

    expect(
      ballMultiplier({
        ballId: 'dream-ball',
        opponentExtra: { status: 'slp' },
      }),
    ).toBe(4);
    expect(
      ballMultiplier({
        ballId: 'dream-ball',
        opponentExtra: { volatiles: [{ id: 'drowsy' }] },
      }),
    ).toBe(4);
    expect(ballMultiplier({ ballId: 'dream-ball' })).toBe(1);

    const heavy = (weightKg: number) =>
      captureOf({
        ballId: 'heavy-ball',
        content: contentWith({
          mons: [customMon({ id: 'test-heavy-target', weightKg })],
        }),
        opponentSpecies: 'test-heavy-target',
      }).capture;

    const weights: readonly [number, number][] = [
      [99.9, 8],
      [100, 15],
      [200, 21],
      [300, 25],
    ];
    for (const [weightKg, expectedCatchRate] of weights) {
      const capture = heavy(weightKg);
      expect(capture.ballMultiplier, String(weightKg)).toBe(1);
      expect(capture.catchRate, String(weightKg)).toBe(expectedCatchRate);
    }
  });

  it('rolls critical capture with one shake and stops at the first failed shake', () => {
    const pokedex = Array.from({ length: 31 }, (_, index) => `sp-${index}`);
    const critical = captureOf({
      ballId: 'great-ball',
      capture: { pokedexCaughtSpeciesIds: pokedex },
      rng: sequenceRng([0, 0]),
    });
    expect(critical.capture.critical).toBe(true);
    expect(critical.capture.shakes).toBe(1);
    expect(critical.capture.checks).toEqual([true]);
    expect(eventOf(critical.result.events, 'catch-critical')?.message).toBe(
      'A critical capture!',
    );
    expect(transcriptMessages(critical.result.events)).toContain(
      'Gotcha! Test Ball Target was caught!',
    );

    const failed = throwBall({
      ballId: 'ultra-ball',
      rng: sequenceRng([0, 65535]),
    });
    expect(failed.outcome).toBeNull();
    const shakes = eventOf(failed.events, 'catch-shakes');
    expect(shakes?.shakes).toBe(1);
    expect(shakes?.checks).toEqual([true, false]);
    expect(eventOf(failed.events, 'ball-thrown')?.consumed).toBe(true);
    expect(transcriptMessages(failed.events)).toContain(
      'Oh no! Test Ball Target broke free!',
    );

    const brokenImmediately = throwBall({
      ballId: 'poke-ball',
      rng: sequenceRng([65535]),
    });
    expect(brokenImmediately.outcome).toBeNull();
    expect(eventOf(brokenImmediately.events, 'catch-shakes')?.checks).toEqual([
      false,
    ]);
  });

  it('guarantees Master Ball catches without a roll and emits Beast Ball lines', () => {
    const master = captureOf({
      ballId: 'master-ball',
      rng: throwingRng(),
    });
    expect(master.capture.ballGuaranteed).toBe(true);
    expect(master.capture.critical).toBe(false);
    expect(master.capture.shakes).toBe(3);
    expect(eventOf(master.result.events, 'catch-critical')).toBeUndefined();

    const beast = throwBall({
      ballId: 'beast-ball',
      opponentSpecies: 'test-ub',
      rng: sequenceRng([0, 0, 0]),
    });
    expect(transcriptMessages(beast.events)).toContain(
      'The Beast Ball resonates with Test Ub!',
    );
    expect(transcriptMessages(beast.events)).not.toContain(
      'The Beast Ball seems to have little effect on Test Ub...',
    );

    const weak = throwBall({
      ballId: 'beast-ball',
      rng: sequenceRng([0, 0, 0]),
    });
    expect(transcriptMessages(weak.events)).toContain(
      'The Beast Ball seems to have little effect on Test Ball Target...',
    );
  });
});

describe('miracle-seed held item handler', () => {
  const MIRACLE_SEED = makeItem({
    id: 'miracle-seed',
    name: 'Miracle Seed',
    holdable: true,
    consumable: false,
    behavior: { kind: 'handler', handlerId: 'miracle-seed' },
  });
  const GRASS_MOVE = makeMove({
    id: 'test-grass-hit',
    type: 'grass',
    basePower: 80,
  });
  const MIRACLE_CONTENT = contentWith({
    moves: [GRASS_MOVE],
    items: [MIRACLE_SEED],
  });

  function useMove(args: {
    moveId: string;
    playerHeldItemId?: string;
    opponentHeldItemId?: string;
  }) {
    const content = MIRACLE_CONTENT;
    const state = createBattle(
      singleBattle({
        playerSpecies: 'test-normal',
        playerMoves: [args.moveId],
        opponentSpecies: 'test-normal',
        ...(args.playerHeldItemId === undefined
          ? {}
          : { playerExtra: { heldItemId: args.playerHeldItemId } }),
        ...(args.opponentHeldItemId === undefined
          ? {}
          : { opponentExtra: { heldItemId: args.opponentHeldItemId } }),
      }),
      content,
      constantRng(1),
    ).state;
    return resolveTurn(
      state,
      {
        player: { type: 'move', moveId: args.moveId },
        opponent: { type: 'none' },
      },
      content,
      sequenceRng([1, 15]),
    );
  }

  it('boosts Grass-type damage by the Showdown 4915/4096 modifier and names the item', () => {
    const withoutSeed = useMove({ moveId: 'test-grass-hit' });
    expect(eventOf(withoutSeed.events, 'damage')?.amount).toBe(37);
    expect(eventOf(withoutSeed.events, 'item-activated')).toBeUndefined();

    const withSeed = useMove({
      moveId: 'test-grass-hit',
      playerHeldItemId: 'miracle-seed',
    });
    expect(eventOf(withSeed.events, 'damage')?.amount).toBe(44);
    expect(eventOf(withSeed.events, 'item-activated')).toMatchObject({
      side: 'player',
      itemId: 'miracle-seed',
      message: 'The Miracle Seed boosted the power of Grass-type moves!',
    });
    expect(transcriptMessages(withSeed.events)).toContain(
      'The Miracle Seed boosted the power of Grass-type moves!',
    );
    expect(
      withSeed.state.player.party[withSeed.state.player.activeIndex]?.heldItemId,
    ).toBe('miracle-seed');
    expect(eventOf(withSeed.events, 'item-consumed')).toBeUndefined();
  });

  it('leaves non-Grass moves and defender-held seeds unboosted', () => {
    const normalMove = useMove({
      moveId: 'test-tackle',
      playerHeldItemId: 'miracle-seed',
    });
    expect(eventOf(normalMove.events, 'damage')?.amount).toBe(28);
    expect(eventOf(normalMove.events, 'item-activated')).toBeUndefined();

    const defenderSeed = useMove({
      moveId: 'test-grass-hit',
      opponentHeldItemId: 'miracle-seed',
    });
    expect(eventOf(defenderSeed.events, 'damage')?.amount).toBe(37);
    expect(eventOf(defenderSeed.events, 'item-activated')).toBeUndefined();
  });
});

describe('silk-scarf held item handler', () => {
  const SILK_SCARF = makeItem({
    id: 'silk-scarf',
    name: 'Silk Scarf',
    holdable: true,
    consumable: false,
    behavior: { kind: 'handler', handlerId: 'silk-scarf' },
  });
  const NORMAL_MOVE = makeMove({
    id: 'test-normal-hit',
    type: 'normal',
    basePower: 80,
  });
  const WATER_MOVE = makeMove({
    id: 'test-water-hit',
    type: 'water',
    basePower: 80,
  });
  const SILK_CONTENT = contentWith({
    moves: [NORMAL_MOVE, WATER_MOVE],
    items: [SILK_SCARF],
  });

  function useMove(args: {
    moveId: string;
    playerHeldItemId?: string;
    opponentHeldItemId?: string;
  }) {
    const state = createBattle(
      singleBattle({
        // A non-Normal attacker keeps the baseline free of STAB.
        playerSpecies: 'test-grass',
        playerMoves: [args.moveId],
        opponentSpecies: 'test-normal',
        ...(args.playerHeldItemId === undefined
          ? {}
          : { playerExtra: { heldItemId: args.playerHeldItemId } }),
        ...(args.opponentHeldItemId === undefined
          ? {}
          : { opponentExtra: { heldItemId: args.opponentHeldItemId } }),
      }),
      SILK_CONTENT,
      constantRng(1),
    ).state;
    return resolveTurn(
      state,
      {
        player: { type: 'move', moveId: args.moveId },
        opponent: { type: 'none' },
      },
      SILK_CONTENT,
      sequenceRng([1, 15]),
    );
  }

  it('boosts Normal-type damage by the Showdown 4915/4096 modifier and names the item', () => {
    const withoutScarf = useMove({ moveId: 'test-normal-hit' });
    expect(eventOf(withoutScarf.events, 'damage')?.amount).toBe(37);
    expect(eventOf(withoutScarf.events, 'item-activated')).toBeUndefined();

    const withScarf = useMove({
      moveId: 'test-normal-hit',
      playerHeldItemId: 'silk-scarf',
    });
    expect(eventOf(withScarf.events, 'damage')?.amount).toBe(44);
    expect(eventOf(withScarf.events, 'item-activated')).toMatchObject({
      side: 'player',
      itemId: 'silk-scarf',
      message: 'The Silk Scarf boosted the power of Normal-type moves!',
    });
    expect(
      withScarf.state.player.party[withScarf.state.player.activeIndex]
        ?.heldItemId,
    ).toBe('silk-scarf');
    expect(eventOf(withScarf.events, 'item-consumed')).toBeUndefined();
  });

  it('leaves non-Normal moves and defender-held scarves unboosted', () => {
    const nonNormal = useMove({
      moveId: 'test-water-hit',
      playerHeldItemId: 'silk-scarf',
    });
    expect(eventOf(nonNormal.events, 'damage')?.amount).toBe(37);
    expect(eventOf(nonNormal.events, 'item-activated')).toBeUndefined();

    const defenderScarf = useMove({
      moveId: 'test-normal-hit',
      opponentHeldItemId: 'silk-scarf',
    });
    expect(eventOf(defenderScarf.events, 'damage')?.amount).toBe(37);
    expect(eventOf(defenderScarf.events, 'item-activated')).toBeUndefined();
  });
});

describe('oran-berry held item handler', () => {
  const ORAN_BERRY = makeItem({
    id: 'oran-berry',
    name: 'Oran Berry',
    holdable: true,
    consumable: true,
    behavior: { kind: 'handler', handlerId: 'oran-berry' },
  });
  const BERRY_CONTENT = contentWith({ items: [ORAN_BERRY] });

  function turnWithBerry(playerHp: number, heldItemId = 'oran-berry') {
    const state = createBattle(
      singleBattle({
        playerSpecies: 'test-normal',
        playerHp,
        opponentSpecies: 'test-normal',
        playerExtra: { heldItemId },
      }),
      BERRY_CONTENT,
      constantRng(1),
    ).state;
    return resolveTurn(
      state,
      {
        player: { type: 'move', moveId: 'test-tackle' },
        opponent: { type: 'move', moveId: 'test-tackle' },
      },
      BERRY_CONTENT,
      sequenceRng([1, 15, 1, 15, 1, 15, 1, 15]),
    );
  }

  it('restores 10 HP once when the holder falls to half HP and consumes itself', () => {
    const result = turnWithBerry(100);
    expect(eventOf(result.events, 'item-activated')).toMatchObject({
      side: 'player',
      itemId: 'oran-berry',
      message: "Test Normal's Oran Berry restored its health!",
    });
    expect(eventOf(result.events, 'item-consumed')).toMatchObject({
      side: 'player',
      itemId: 'oran-berry',
    });
    const player = result.state.player.party[result.state.player.activeIndex]!;
    expect(player.heldItemId).toBeNull();
    expect(player.lastConsumedItemId).toBe('oran-berry');
    const heals = result.events.filter(
      (event) => event.kind === 'heal' && event.side === 'player',
    );
    expect(heals).toHaveLength(1);
    const playerDamage = result.events.find(
      (event) => event.kind === 'damage' && event.side === 'player',
    );
    expect(playerDamage?.kind === 'damage' ? playerDamage.amount : 0).toBe(24);
    expect(player.hp).toBe(86);
  });

  it('does not activate above half HP or when the holder faints', () => {
    const healthy = turnWithBerry(150);
    expect(eventOf(healthy.events, 'item-activated')).toBeUndefined();
    expect(eventOf(healthy.events, 'item-consumed')).toBeUndefined();
    expect(
      healthy.state.player.party[healthy.state.player.activeIndex]?.heldItemId,
    ).toBe('oran-berry');

    const fainted = turnWithBerry(20);
    expect(eventOf(fainted.events, 'item-activated')).toBeUndefined();
    expect(eventOf(fainted.events, 'item-consumed')).toBeUndefined();
    expect(eventOf(fainted.events, 'faint')).toMatchObject({ side: 'player' });
  });
});
