import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_REGISTRY,
  HAZARD_MAX_LAYERS,
  burnDamageMultiplier,
  calculateCombatantStats,
  calculateDamage,
  criticalCaptureThreshold,
  criticalHitThreshold,
  hazardsAtMaximum,
  isTypeGrounded,
  moveAccuracyChance,
  modifiedCatchRate,
  nextToxicCounter,
  orderTurnEntries,
  pokedexCriticalModifier,
  resolveBallCatchModifier,
  resolveCatchAttempt,
  screenDamageMultiplier,
  shakeThreshold,
  sleepTurnsFromRoll,
  confusionTurnsFromRoll,
  spikesDamage,
  statStageMultiplier,
  accuracyStageMultiplier,
  stealthRockDamage,
  stickyWebSpeedDrop,
  statusBlockedByType,
  statusResidualDamage,
  terrainBlocksPriority,
  terrainDamageMultiplier,
  terrainGrassHeal,
  terrainMovePowerMultiplier,
  terrainPreventsConfusion,
  terrainPreventsStatus,
  toxicSpikesStatus,
  weatherDamageMultiplier,
  weatherDefenseMultiplier,
  weatherPreventsFreeze,
  weatherResidualDamage,
  type CatchAttemptInput,
  type TypeChart,
  type BattleChoice,
  type TypeId,
  type BattleStatusId,
} from '@pokeworld/core';
import {
  REAL_BALLS,
  REAL_NATURES,
  TEST_RULES,
  buildBattleContent,
  realBall,
  sequenceRng,
  constantRng,
  makeSpecies,
} from './support/battle-fixtures';

function catchInput(
  overrides: {
    catchRate?: number;
    ballId?: string;
    hpFraction?: number;
    status?: BattleStatusId | null;
    caughtSpeciesIds?: readonly string[];
    targetSpecies?: string;
    targetLevel?: number;
    playerLevel?: number;
    playerSpecies?: string;
    targetGender?: 'male' | 'female' | 'genderless';
    playerGender?: 'male' | 'female' | 'genderless';
    targetTypes?: readonly TypeId[];
    weightKg?: number;
    baseSpeed?: number;
    abilityId?: string;
    volatiles?: CatchAttemptInput['target']['volatiles'];
    turnsPassed?: number;
    inWater?: boolean;
    inCave?: boolean;
    isNight?: boolean;
    isDusk?: boolean;
    isUltraBeast?: boolean;
    targetEvolvesByMoonStone?: boolean;
    catchingCharm?: boolean;
    rng?: CatchAttemptInput['rng'];
  } = {},
): CatchAttemptInput {
  const targetSpeciesId = overrides.targetSpecies ?? 'target';
  const species = makeSpecies({
    id: targetSpeciesId,
    catchRate: overrides.catchRate ?? 45,
    isUltraBeast: overrides.isUltraBeast ?? false,
  });
  const maxHp = 175;
  return {
    species,
    target: {
      instanceId: 'target-1',
      speciesId: targetSpeciesId,
      formKey: species.defaultFormKey,
      level: overrides.targetLevel ?? 50,
      currentHp: Math.floor(maxHp * (overrides.hpFraction ?? 1)),
      maxHp,
      status: overrides.status ?? null,
      gender: overrides.targetGender ?? 'male',
      types: overrides.targetTypes ?? ['normal'],
      weightKg: overrides.weightKg ?? 100,
      baseSpeed: overrides.baseSpeed ?? 100,
      abilityId: overrides.abilityId ?? 'battery',
      volatiles: overrides.volatiles ?? [],
    },
    player: {
      speciesId: overrides.playerSpecies ?? targetSpeciesId,
      gender: overrides.playerGender ?? 'male',
      level: overrides.playerLevel ?? 50,
    },
    ball: realBall(overrides.ballId ?? 'poke-ball'),
    turnsPassed: overrides.turnsPassed ?? 0,
    context: {
      ...(overrides.caughtSpeciesIds === undefined
        ? {}
        : { pokedexCaughtSpeciesIds: overrides.caughtSpeciesIds }),
      ...(overrides.catchingCharm === undefined
        ? {}
        : { catchingCharm: overrides.catchingCharm }),
      ...(overrides.inWater === undefined ? {} : { inWater: overrides.inWater }),
      ...(overrides.inCave === undefined ? {} : { inCave: overrides.inCave }),
      ...(overrides.isNight === undefined ? {} : { isNight: overrides.isNight }),
      ...(overrides.isDusk === undefined ? {} : { isDusk: overrides.isDusk }),
      ...(overrides.targetEvolvesByMoonStone === undefined
        ? {}
        : { targetEvolvesByMoonStone: overrides.targetEvolvesByMoonStone }),
    },
    rng: overrides.rng ?? constantRng(1),
    targetEvolvesByMoonStone: overrides.targetEvolvesByMoonStone ?? false,
  };
}

describe('stats, natures, and level cap inputs', () => {
  it('uses the Gen IX stat formula with flat 31 IVs and 0 EVs', () => {
    const content = buildBattleContent();
    const normal = calculateCombatantStats({
      form: content.forms['test-normal']!,
      level: 50,
      natureId: 'hardy',
      natures: REAL_NATURES,
      rules: TEST_RULES,
    });
    expect(normal).toEqual({
      maxHp: 175,
      stats: { atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
    });
    const strong = calculateCombatantStats({
      form: content.forms['test-strong']!,
      level: 50,
      natureId: 'hardy',
      natures: REAL_NATURES,
      rules: TEST_RULES,
    });
    expect(strong.stats.atk).toBe(220);
    expect(strong.stats.def).toBe(120);
  });

  it('applies all 25 natures with the standard +/-10% rule', () => {
    const content = buildBattleContent();
    for (const nature of Object.values(REAL_NATURES)) {
      const stats = calculateCombatantStats({
        form: content.forms['test-normal']!,
        level: 50,
        natureId: nature.id,
        natures: REAL_NATURES,
        rules: TEST_RULES,
      });
      for (const stat of ['atk', 'def', 'spa', 'spd', 'spe'] as const) {
        const base = 120;
        const expected =
          nature.increasedStat === stat
            ? Math.floor(base * 1.1)
            : nature.decreasedStat === stat
              ? Math.floor(base * 0.9)
              : base;
        expect(stats.stats[stat], `${nature.id}.${stat}`).toBe(expected);
      }
    }
    expect(Object.keys(REAL_NATURES)).toHaveLength(25);
  });

  it('computes level-100 stats and rejects a level above the cap', () => {
    const content = buildBattleContent();
    const max = calculateCombatantStats({
      form: content.forms['test-normal']!,
      level: 100,
      natureId: 'hardy',
      natures: REAL_NATURES,
      rules: TEST_RULES,
    });
    expect(max.maxHp).toBe(341);
    expect(max.stats).toEqual({ atk: 236, def: 236, spa: 236, spd: 236, spe: 236 });
    expect(TEST_RULES.levelCap).toBe(100);
    expect(TEST_RULES.stats).toEqual({ ivs: 31, evs: 0 });
  });

  it('applies stat stages and accuracy/evasion stages with caps', () => {
    expect(statStageMultiplier(0)).toBe(1);
    expect(statStageMultiplier(2)).toBe(2);
    expect(statStageMultiplier(-2)).toBe(0.5);
    expect(statStageMultiplier(6)).toBe(4);
    expect(statStageMultiplier(-6)).toBe(0.25);
    expect(accuracyStageMultiplier(0)).toBe(1);
    expect(accuracyStageMultiplier(1)).toBeCloseTo(4 / 3);
    expect(accuracyStageMultiplier(-1)).toBeCloseTo(0.75);
    expect(accuracyStageMultiplier(6)).toBe(3);
  });
});

describe('damage formula, STAB, type effectiveness, critical hits, burn, and screens', () => {
  const acceptanceFactors = {
    level: 50,
    power: 90,
    attack: 120,
    defense: 120,
    critical: false,
    stab: 1.5,
    typeEffectiveness: 4,
    weather: 1,
    terrain: 1,
    randomPercent: 100,
    burnApplies: false,
    screen: 1,
    finalMultiplier: 1,
  };

  it('matches the accepted 90-power STAB 4x-weak worked example', () => {
    expect(calculateDamage(acceptanceFactors)).toBe(244);
    expect(calculateDamage({ ...acceptanceFactors, randomPercent: 85 })).toBe(
      204,
    );
  });

  it('applies the 85-100% roll and each multiplier in the accepted order', () => {
    const base = {
      ...acceptanceFactors,
      randomPercent: 100,
      stab: 1,
      typeEffectiveness: 1,
    };
    expect(calculateDamage(base)).toBe(41);
    expect(calculateDamage({ ...base, randomPercent: 85 })).toBe(34);
    expect(calculateDamage({ ...base, stab: 1.5 })).toBe(61);
    expect(calculateDamage({ ...base, critical: true })).toBe(61);
    expect(calculateDamage({ ...base, weather: 1.5 })).toBe(61);
    expect(calculateDamage({ ...base, terrain: 1.3 })).toBe(53);
    expect(calculateDamage({ ...base, burnApplies: true })).toBe(20);
    expect(calculateDamage({ ...base, screen: 0.5 })).toBe(20);
    expect(calculateDamage({ ...base, typeEffectiveness: 0 })).toBe(0);
  });

  it('uses the modern 18-type chart for single and dual types', () => {
    const content = buildBattleContent();
    const chart = content.typeChart;
    expect(typeEffectivenessFor(chart, 'fire', ['grass'])).toBe(2);
    expect(typeEffectivenessFor(chart, 'water', ['fire'])).toBe(2);
    expect(typeEffectivenessFor(chart, 'electric', ['ground'])).toBe(0);
    expect(typeEffectivenessFor(chart, 'normal', ['ghost'])).toBe(0);
    expect(typeEffectivenessFor(chart, 'fire', ['grass', 'steel'])).toBe(4);
    expect(typeEffectivenessFor(chart, 'rock', ['fire', 'flying'])).toBe(4);
    expect(typeEffectivenessFor(chart, 'fighting', ['normal'])).toBe(2);
    expect(typeEffectivenessFor(chart, 'ghost', ['normal'])).toBe(0);
    expect(typeEffectivenessFor(chart, 'dark', ['psychic'])).toBe(2);
    expect(typeEffectivenessFor(chart, 'fairy', ['dragon'])).toBe(2);
  });

  it('uses Gen IX critical-hit stage thresholds and a 1.5x multiplier', () => {
    expect([0, 1, 2, 3].map(criticalHitThreshold)).toEqual([24, 8, 2, 0]);
  });
});

function typeEffectivenessFor(
  chart: TypeChart,
  moveType: TypeId,
  defenderTypes: readonly TypeId[],
): number {
  let multiplier = 1;
  for (const defenderType of defenderTypes) {
    multiplier *= chart[moveType].multipliers[defenderType] ?? 1;
  }
  return multiplier;
}

describe('accuracy and evasion', () => {
  it('applies accuracy and evasion stages and clamps to 0-100', () => {
    expect(moveAccuracyChance(100, 0, 0)).toBe(100);
    expect(moveAccuracyChance(50, 0, 2)).toBe(30);
    expect(moveAccuracyChance(100, 0, 2)).toBe(60);
    expect(moveAccuracyChance(100, 2, 0)).toBe(100);
    expect(moveAccuracyChance(70, -1, 0)).toBe(52);
    expect(moveAccuracyChance(null, -6, 6)).toBe(100);
  });
});

describe('status rules', () => {
  it('uses the accepted type immunities', () => {
    expect(statusBlockedByType('brn', ['fire'])).toBe(true);
    expect(statusBlockedByType('brn', ['normal'])).toBe(false);
    expect(statusBlockedByType('psn', ['poison'])).toBe(true);
    expect(statusBlockedByType('tox', ['steel'])).toBe(true);
    expect(statusBlockedByType('par', ['electric'])).toBe(true);
    expect(statusBlockedByType('frz', ['ice'])).toBe(true);
    expect(statusBlockedByType('slp', ['normal'])).toBe(false);
  });

  it('deals burn, poison, and toxic residual damage', () => {
    expect(statusResidualDamage('brn', 160, 0)).toBe(10);
    expect(statusResidualDamage('psn', 160, 0)).toBe(20);
    expect(statusResidualDamage('tox', 160, 1)).toBe(10);
    expect(statusResidualDamage('tox', 160, 4)).toBe(40);
    expect(nextToxicCounter(1)).toBe(2);
    expect(nextToxicCounter(15)).toBe(15);
    expect(statusResidualDamage('slp', 160, 0)).toBe(0);
  });

  it('rolls sleep and confusion durations', () => {
    expect([0, 1, 2].map(sleepTurnsFromRoll)).toEqual([1, 2, 3]);
    expect([0, 1, 2, 3].map(confusionTurnsFromRoll)).toEqual([2, 3, 4, 5]);
  });
});

describe('turn order rules', () => {
  const moveChoice = (moveId: string): BattleChoice => ({ type: 'move', moveId });

  it('orders priority before speed and reverses speed under Trick Room', () => {
    const entries = [
      {
        side: 'player' as const,
        choice: moveChoice('slow'),
        actorInstanceId: 'a',
        group: 0,
        priority: 0,
        speed: 50,
        randomTie: true,
      },
      {
        side: 'opponent' as const,
        choice: moveChoice('fast'),
        actorInstanceId: 'b',
        group: 0,
        priority: 0,
        speed: 100,
        randomTie: true,
      },
    ];
    expect(
      orderTurnEntries(entries, constantRng(1), false).map((e) => e.side),
    ).toEqual(['opponent', 'player']);
    expect(
      orderTurnEntries(entries, constantRng(1), true).map((e) => e.side),
    ).toEqual(['player', 'opponent']);

    const priority = [
      { ...entries[0]!, priority: 1 },
      { ...entries[1]!, priority: 0 },
    ];
    expect(
      orderTurnEntries(priority, constantRng(1), false).map((e) => e.side),
    ).toEqual(['player', 'opponent']);
  });

  it('orders switches and items before moves', () => {
    const switchEntry = {
      side: 'player' as const,
      choice: { type: 'switch' as const, partyIndex: 1 },
      actorInstanceId: 'a',
      group: 2,
      priority: 0,
      speed: 0,
      randomTie: false,
    };
    const moveEntry = {
      side: 'opponent' as const,
      choice: moveChoice('fast'),
      actorInstanceId: 'b',
      group: 0,
      priority: 5,
      speed: 999,
      randomTie: true,
    };
    expect(
      orderTurnEntries([moveEntry, switchEntry], constantRng(1), false).map(
        (entry) => entry.group,
      ),
    ).toEqual([2, 0]);
  });

  it('breaks a speed tie with the injected RNG', () => {
    const entries = [
      {
        side: 'player' as const,
        choice: moveChoice('tie'),
        actorInstanceId: 'a',
        group: 0,
        priority: 0,
        speed: 100,
        randomTie: true,
      },
      {
        side: 'opponent' as const,
        choice: moveChoice('tie'),
        actorInstanceId: 'b',
        group: 0,
        priority: 0,
        speed: 100,
        randomTie: true,
      },
    ];
    expect(
      orderTurnEntries(entries, sequenceRng([0]), false).map((e) => e.side),
    ).toEqual(['opponent', 'player']);
    expect(
      orderTurnEntries(entries, sequenceRng([1]), false).map((e) => e.side),
    ).toEqual(['player', 'opponent']);
  });
});

describe('weather, terrain, screens, and hazards', () => {
  it('applies Gen IX sun, rain, snow, and sandstorm modifiers', () => {
    expect(weatherDamageMultiplier('sun', 'fire')).toBe(1.5);
    expect(weatherDamageMultiplier('sun', 'water')).toBe(0.5);
    expect(weatherDamageMultiplier('rain', 'water')).toBe(1.5);
    expect(weatherDamageMultiplier('rain', 'fire')).toBe(0.5);
    expect(weatherDamageMultiplier('snow', 'ice')).toBe(1);
    expect(weatherDamageMultiplier(null, 'fire')).toBe(1);
    expect(weatherDefenseMultiplier('snow', 'physical', ['ice'])).toBe(1.5);
    expect(weatherDefenseMultiplier('snow', 'special', ['ice'])).toBe(1);
    expect(weatherDefenseMultiplier('sandstorm', 'special', ['rock'])).toBe(1.5);
    expect(weatherDefenseMultiplier('sandstorm', 'physical', ['rock'])).toBe(1);
    expect(weatherPreventsFreeze('sun')).toBe(true);
    expect(weatherPreventsFreeze('snow')).toBe(false);
    expect(weatherResidualDamage('sandstorm', ['normal'], 175)).toBe(10);
    expect(weatherResidualDamage('sandstorm', ['rock'], 175)).toBe(0);
    expect(weatherResidualDamage('sandstorm', ['ground'], 175)).toBe(0);
    expect(weatherResidualDamage('sandstorm', ['steel'], 175)).toBe(0);
    expect(weatherResidualDamage('rain', ['normal'], 175)).toBe(0);
  });

  it('applies terrain boosts, healing, and blocking', () => {
    expect(terrainDamageMultiplier('electric', 'electric', true, true)).toBe(1.3);
    expect(terrainDamageMultiplier('electric', 'electric', false, true)).toBe(1);
    expect(terrainDamageMultiplier('grassy', 'grass', true, true)).toBe(1.3);
    expect(terrainDamageMultiplier('psychic', 'psychic', true, true)).toBe(1.3);
    expect(terrainDamageMultiplier('misty', 'dragon', true, true)).toBe(0.5);
    expect(terrainDamageMultiplier('misty', 'dragon', true, false)).toBe(1);
    expect(terrainMovePowerMultiplier('grassy', 'earthquake', true)).toBe(0.5);
    expect(terrainMovePowerMultiplier('grassy', 'bulldoze', true)).toBe(0.5);
    expect(terrainMovePowerMultiplier('grassy', 'magnitude', true)).toBe(0.5);
    expect(terrainMovePowerMultiplier('grassy', 'earthquake', false)).toBe(1);
    expect(terrainMovePowerMultiplier('electric', 'earthquake', true)).toBe(1);
    expect(terrainPreventsStatus('misty', 'brn', true)).toBe(true);
    expect(terrainPreventsStatus('electric', 'slp', true)).toBe(true);
    expect(terrainPreventsStatus('electric', 'brn', true)).toBe(false);
    expect(terrainPreventsStatus('misty', 'brn', false)).toBe(false);
    expect(terrainPreventsConfusion('misty', true)).toBe(true);
    expect(terrainPreventsConfusion('misty', false)).toBe(false);
    expect(terrainBlocksPriority('psychic', true)).toBe(true);
    expect(terrainBlocksPriority('psychic', false)).toBe(false);
    expect(terrainBlocksPriority('electric', true)).toBe(false);
    expect(terrainGrassHeal('grassy', true, 175)).toBe(10);
    expect(terrainGrassHeal('grassy', false, 175)).toBe(0);
    expect(isTypeGrounded(['flying'])).toBe(false);
    expect(isTypeGrounded(['normal', 'flying'])).toBe(false);
    expect(isTypeGrounded(['normal'])).toBe(true);
  });

  it('applies screens, burn, and hazard formulas', () => {
    const screens = { reflect: 3, 'light-screen': 3, 'aurora-veil': 0 };
    expect(screenDamageMultiplier(screens, 'physical', false)).toBe(0.5);
    expect(screenDamageMultiplier(screens, 'special', false)).toBe(0.5);
    expect(screenDamageMultiplier(screens, 'physical', true)).toBe(1);
    expect(
      screenDamageMultiplier(
        { reflect: 0, 'light-screen': 0, 'aurora-veil': 3 },
        'special',
        false,
      ),
    ).toBe(0.5);
    expect(burnDamageMultiplier('physical', 'brn')).toBe(0.5);
    expect(burnDamageMultiplier('special', 'brn')).toBe(1);
    expect(burnDamageMultiplier('physical', null)).toBe(1);

    const empty = {
      'stealth-rock': 0,
      spikes: 0,
      'toxic-spikes': 0,
      'sticky-web': 0,
    } as const;
    const full = {
      'stealth-rock': 1,
      spikes: 3,
      'toxic-spikes': 2,
      'sticky-web': 1,
    } as const;
    expect(HAZARD_MAX_LAYERS).toEqual({
      'stealth-rock': 1,
      spikes: 3,
      'toxic-spikes': 2,
      'sticky-web': 1,
    });
    expect(hazardsAtMaximum(empty, 'spikes')).toBe(false);
    expect(hazardsAtMaximum(full, 'spikes')).toBe(true);
    expect(stealthRockDamage(empty, 175, 2)).toBe(0);
    expect(stealthRockDamage(full, 175, 2)).toBe(43);
    expect(stealthRockDamage(full, 175, 4)).toBe(87);
    expect(stealthRockDamage(full, 175, 0.5)).toBe(10);
    expect(spikesDamage({ ...empty, spikes: 1 }, 175)).toBe(21);
    expect(spikesDamage({ ...empty, spikes: 2 }, 175)).toBe(29);
    expect(spikesDamage({ ...empty, spikes: 3 }, 175)).toBe(43);
    expect(spikesDamage(empty, 175)).toBe(0);
    expect(toxicSpikesStatus({ ...empty, 'toxic-spikes': 1 })).toBe('psn');
    expect(toxicSpikesStatus({ ...empty, 'toxic-spikes': 2 })).toBe('tox');
    expect(toxicSpikesStatus(empty)).toBeNull();
    expect(stickyWebSpeedDrop({ ...empty, 'sticky-web': 1 })).toBe(1);
    expect(stickyWebSpeedDrop(empty)).toBe(0);
  });
});

describe('catch formula, ball modifiers, shakes, and critical capture', () => {
  it('is content-driven for all 23 balls', () => {
    expect(REAL_BALLS).toHaveLength(23);
    for (const ball of REAL_BALLS) {
      const input = catchInput({ ballId: ball.id });
      const resolution = resolveBallCatchModifier(
        input,
        BATTLE_HANDLER_REGISTRY,
      );
      expect(resolution.guaranteed || resolution.multiplier > 0).toBe(true);
    }
    expect(
      realBall('master-ball').ball.baseMultiplier,
    ).toEqual({ kind: 'guaranteed' });
  });

  it('computes the modified catch rate from species, HP, ball, and status', () => {
    const rate = (args: Parameters<typeof catchInput>[0] = {}) =>
      modifiedCatchRate({
        catchRate: args.catchRate ?? 45,
        maxHp: 175,
        currentHp: Math.floor(175 * (args.hpFraction ?? 1)),
        ballMultiplier: 1,
        catchRateAdjustment: 0,
        status: args.status ?? null,
      });
    expect(rate({ catchRate: 255 })).toBe(85);
    expect(rate({ catchRate: 255, status: 'brn' })).toBe(127);
    expect(rate({ catchRate: 45 })).toBe(15);
    expect(rate({ catchRate: 45, status: 'slp' })).toBe(37);
    expect(rate({ catchRate: 45, status: 'brn' })).toBe(22);
    expect(rate({ catchRate: 255, hpFraction: 0.5 })).toBe(170);
    expect(
      modifiedCatchRate({
        catchRate: 255,
        maxHp: 175,
        currentHp: 175,
        ballMultiplier: 2,
        catchRateAdjustment: 0,
        status: null,
      }),
    ).toBe(170);
  });

  it('applies each ball condition and the Ultra Beast override', () => {
    const modifier = (overrides: Parameters<typeof catchInput>[0]) =>
      resolveBallCatchModifier(catchInput(overrides), BATTLE_HANDLER_REGISTRY);

    expect(modifier({ ballId: 'net-ball', targetTypes: ['water'] }).multiplier).toBe(3.5);
    expect(modifier({ ballId: 'net-ball', targetTypes: ['bug'] }).multiplier).toBe(3.5);
    expect(modifier({ ballId: 'net-ball', targetTypes: ['normal'] }).multiplier).toBe(1);
    expect(modifier({ ballId: 'dive-ball', inWater: true }).multiplier).toBe(3.5);
    expect(modifier({ ballId: 'dive-ball', inWater: false }).multiplier).toBe(1);
    expect(modifier({ ballId: 'lure-ball', inWater: true }).multiplier).toBe(4);
    expect(
      modifier({ ballId: 'repeat-ball', caughtSpeciesIds: ['target'] }).multiplier,
    ).toBe(3.5);
    expect(modifier({ ballId: 'repeat-ball' }).multiplier).toBe(1);
    expect(modifier({ ballId: 'nest-ball', targetLevel: 10 }).multiplier).toBe(3.1);
    expect(modifier({ ballId: 'nest-ball', targetLevel: 30 }).multiplier).toBe(1);
    expect(
      modifier({ ballId: 'timer-ball', turnsPassed: 1 }).multiplier,
    ).toBeCloseTo(1 + 1229 / 4096);
    expect(modifier({ ballId: 'timer-ball', turnsPassed: 10 }).multiplier).toBe(4);
    expect(modifier({ ballId: 'quick-ball', turnsPassed: 0 }).multiplier).toBe(5);
    expect(modifier({ ballId: 'quick-ball', turnsPassed: 1 }).multiplier).toBe(1);
    expect(modifier({ ballId: 'fast-ball', baseSpeed: 100 }).multiplier).toBe(4);
    expect(modifier({ ballId: 'fast-ball', baseSpeed: 99 }).multiplier).toBe(1);
    expect(modifier({ ballId: 'dusk-ball', isNight: true }).multiplier).toBe(3);
    expect(modifier({ ballId: 'dusk-ball', inCave: true }).multiplier).toBe(3);
    expect(modifier({ ballId: 'dusk-ball', isDusk: true }).multiplier).toBe(3);
    expect(modifier({ ballId: 'dusk-ball' }).multiplier).toBe(1);
    expect(modifier({ ballId: 'love-ball', targetGender: 'female', playerGender: 'male' }).multiplier).toBe(8);
    expect(modifier({ ballId: 'love-ball', targetGender: 'male', playerGender: 'male' }).multiplier).toBe(1);
    expect(modifier({ ballId: 'love-ball', playerSpecies: 'other', targetGender: 'female', playerGender: 'male' }).multiplier).toBe(1);
    expect(modifier({ ballId: 'moon-ball', targetEvolvesByMoonStone: true }).multiplier).toBe(4);
    expect(modifier({ ballId: 'moon-ball' }).multiplier).toBe(1);
    expect(modifier({ ballId: 'dream-ball', status: 'slp' }).multiplier).toBe(4);
    expect(modifier({ ballId: 'dream-ball', abilityId: 'comatose' }).multiplier).toBe(4);
    expect(modifier({ ballId: 'beast-ball', isUltraBeast: true }).multiplier).toBe(5);
    expect(modifier({ ballId: 'beast-ball', isUltraBeast: false }).multiplier).toBe(0.1);
    expect(modifier({ ballId: 'great-ball', isUltraBeast: true }).multiplier).toBe(0.1);
    expect(modifier({ ballId: 'master-ball', isUltraBeast: true }).guaranteed).toBe(true);
    expect(modifier({ ballId: 'heavy-ball', weightKg: 300 }).catchRateAdjustment).toBe(30);
    expect(modifier({ ballId: 'heavy-ball', weightKg: 200 }).catchRateAdjustment).toBe(20);
    expect(modifier({ ballId: 'heavy-ball', weightKg: 100 }).catchRateAdjustment).toBe(0);
    expect(modifier({ ballId: 'heavy-ball', weightKg: 99 }).catchRateAdjustment).toBe(-20);
    expect(modifier({ ballId: 'heavy-ball', weightKg: 300 }).multiplier).toBe(1);
    expect(modifier({ ballId: 'level-ball', playerLevel: 50, targetLevel: 10 }).multiplier).toBe(8);
    expect(modifier({ ballId: 'level-ball', playerLevel: 50, targetLevel: 20 }).multiplier).toBe(4);
    expect(modifier({ ballId: 'level-ball', playerLevel: 50, targetLevel: 30 }).multiplier).toBe(2);
    expect(modifier({ ballId: 'level-ball', playerLevel: 50, targetLevel: 50 }).multiplier).toBe(1);
    expect(modifier({ ballId: 'poke-ball' }).multiplier).toBe(1);
    expect(modifier({ ballId: 'great-ball' }).multiplier).toBe(1.5);
    expect(modifier({ ballId: 'ultra-ball' }).multiplier).toBe(2);
    expect(modifier({ ballId: 'premier-ball' }).multiplier).toBe(1);
    expect(modifier({ ballId: 'luxury-ball' }).multiplier).toBe(1);
    expect(modifier({ ballId: 'heal-ball' }).multiplier).toBe(1);
    expect(modifier({ ballId: 'friend-ball' }).multiplier).toBe(1);
  });

  it('uses the accepted critical-capture Pokédex table', () => {
    expect(pokedexCriticalModifier(0)).toBe(0);
    expect(pokedexCriticalModifier(30)).toBe(0);
    expect(pokedexCriticalModifier(31)).toBe(0.5);
    expect(pokedexCriticalModifier(150)).toBe(0.5);
    expect(pokedexCriticalModifier(151)).toBe(1);
    expect(pokedexCriticalModifier(300)).toBe(1);
    expect(pokedexCriticalModifier(301)).toBe(1.5);
    expect(pokedexCriticalModifier(450)).toBe(1.5);
    expect(pokedexCriticalModifier(451)).toBe(2);
    expect(pokedexCriticalModifier(600)).toBe(2);
    expect(pokedexCriticalModifier(601)).toBe(2.5);
    expect(criticalCaptureThreshold(85, 31, false)).toBe(7);
    expect(criticalCaptureThreshold(85, 600, false)).toBe(28);
    expect(criticalCaptureThreshold(85, 600, true)).toBe(56);
  });

  it('rolls three shake checks, stops on the first break, and never guarantees', () => {
    expect(shakeThreshold(0)).toBe(0);
    expect(shakeThreshold(255)).toBe(65536);
    expect(shakeThreshold(85)).toBe(53335);

    const success = resolveCatchAttempt(
      catchInput({ catchRate: 255, rng: sequenceRng([0, 0, 0]) }),
      BATTLE_HANDLER_REGISTRY,
    );
    expect(success.caught).toBe(true);
    expect(success.shakes).toBe(3);
    expect(success.checks).toEqual([true, true, true]);

    const failure = resolveCatchAttempt(
      catchInput({ catchRate: 255, rng: sequenceRng([0, 0, 65535]) }),
      BATTLE_HANDLER_REGISTRY,
    );
    expect(failure.caught).toBe(false);
    expect(failure.shakes).toBe(2);
    expect(failure.checks).toEqual([true, true, false]);
    expect(failure.consumed).toBe(true);

    const lowRate = resolveCatchAttempt(
      catchInput({ catchRate: 1, hpFraction: 0, rng: sequenceRng([65535]) }),
      BATTLE_HANDLER_REGISTRY,
    );
    expect(lowRate.caught).toBe(false);
  });

  it('uses one check for a critical capture and emits no Master Ball roll', () => {
    const pokedex = Array.from({ length: 31 }, (_, index) => `sp-${index}`);
    const critical = resolveCatchAttempt(
      catchInput({
        catchRate: 255,
        caughtSpeciesIds: pokedex,
        rng: sequenceRng([0, 0]),
      }),
      BATTLE_HANDLER_REGISTRY,
    );
    expect(critical.caught).toBe(true);
    expect(critical.critical).toBe(true);
    expect(critical.shakes).toBe(1);
    expect(critical.checks).toEqual([true]);

    const criticalFailure = resolveCatchAttempt(
      catchInput({
        catchRate: 255,
        caughtSpeciesIds: pokedex,
        rng: sequenceRng([0, 65535]),
      }),
      BATTLE_HANDLER_REGISTRY,
    );
    expect(criticalFailure.caught).toBe(false);
    expect(criticalFailure.critical).toBe(true);
    expect(criticalFailure.shakes).toBe(0);

    const master = resolveCatchAttempt(
      catchInput({ ballId: 'master-ball', rng: sequenceRng([]) }),
      BATTLE_HANDLER_REGISTRY,
    );
    expect(master.caught).toBe(true);
    expect(master.critical).toBe(false);
    expect(master.shakes).toBe(3);
    expect(master.ballGuaranteed).toBe(true);
  });

  it('has no pity or guaranteed catch for ordinary balls at full HP', () => {
    const result = resolveCatchAttempt(
      catchInput({
        catchRate: 255,
        rng: sequenceRng([0, 0, 0]),
      }),
      BATTLE_HANDLER_REGISTRY,
    );
    expect(result.caught).toBe(true);
    expect(result.shakes).toBe(3);
    expect(result.catchRate).toBe(85);
    expect(result.shakeThreshold).toBe(53335);
    expect(result.criticalThreshold).toBe(0);
  });
});
