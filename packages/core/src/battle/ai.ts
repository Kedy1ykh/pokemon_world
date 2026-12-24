import type { MoveRecord } from '../content';
import type { BattleContent } from './content';
import type { BattleRng } from './rng';
import type {
  BattleChoice,
  BattleState,
  BattleStatKey,
  BossBattlePlan,
  Combatant,
} from './types';
import { moveAccuracyChance } from './accuracy';
import {
  calculateDamage,
  screenDamageMultiplier,
  stabMultiplier,
  terrainDamageMultiplier,
  typeEffectiveness,
  weatherDamageMultiplier,
  weatherDefenseMultiplier,
} from './damage';
import { HAZARD_MAX_LAYERS } from './hazards';
import {
  STRUGGLE_MOVE_ID,
  isSelfKoMove,
  moveIsDamaging,
  moveTargetsSelf,
} from './move-utils';
import { getActiveCombatant, getSideState, otherSide, usableBenchIndexes } from './state';
import { clampStage, statStageMultiplier } from './stages';
import { statusBlockedByType } from './status';
import {
  isTypeGrounded,
  terrainPreventsStatus,
} from './terrain';
import { weatherPreventsFreeze } from './weather';

interface MoveCandidate {
  readonly moveId: string;
  readonly move: MoveRecord;
  readonly slotIndex: number;
  readonly isDamage: boolean;
  /** Expected damage after the accuracy roll. */
  readonly expectedDamage: number;
  /** Raw expected damage before accuracy (used for KO lookahead). */
  readonly averageDamage: number;
  readonly accuracy: number;
  readonly utility: number;
  readonly score: number;
}

interface DamageEstimate {
  damage: number;
  accuracy: number;
  effectiveness: number;
}

interface StageOverrides {
  atk?: number;
  spa?: number;
}

function stageStat(
  combatant: Combatant,
  stat: 'atk' | 'def' | 'spa' | 'spd' | 'spe',
  override?: number,
): number {
  const stage = override ?? combatant.statStages[stat];
  return Math.floor(combatant.stats[stat] * statStageMultiplier(stage));
}

/**
 * Type-aware expected damage against the public state of the opposing active
 * Pokémon. It never reads the opponent's moves, ability, held item, or bench.
 */
function estimateMoveDamage(
  attacker: Combatant,
  defender: Combatant,
  move: MoveRecord,
  state: BattleState,
  content: BattleContent,
  attackerSide: 'player' | 'opponent',
  stages: StageOverrides = {},
): DamageEstimate {
  const accuracy = moveAccuracyChance(
    move.accuracy,
    attacker.statStages.accuracy,
    defender.statStages.evasion,
  );
  if (!moveIsDamaging(move)) {
    return { damage: 0, accuracy, effectiveness: 0 };
  }
  if (move.basePower === null) {
    return { damage: 0, accuracy, effectiveness: 0 };
  }
  const isStruggle = move.id === STRUGGLE_MOVE_ID;
  const effectiveness = isStruggle
    ? 1
    : typeEffectiveness(content.typeChart, move.type, defender.types);
  if (effectiveness === 0) {
    return { damage: 0, accuracy, effectiveness: 0 };
  }
  const category = move.category;
  const attackStat = category === 'physical' ? 'atk' : 'spa';
  const defenseStat = category === 'physical' ? 'def' : 'spd';
  const attack = stageStat(
    attacker,
    attackStat,
    attackStat === 'atk' ? stages.atk : stages.spa,
  );
  const weather = state.field.weather?.kind ?? null;
  const terrain = state.field.terrain?.kind ?? null;
  let defense = stageStat(defender, defenseStat);
  defense = Math.floor(
    defense * weatherDefenseMultiplier(weather, category, defender.types),
  );
  const stab = isStruggle ? 1 : stabMultiplier(move.type, attacker.types);
  const weatherMultiplier = isStruggle
    ? 1
    : weatherDamageMultiplier(weather, move.type);
  const terrainMultiplier = isStruggle
    ? 1
    : terrainDamageMultiplier(
        terrain,
        move.type,
        isTypeGrounded(attacker.types),
        isTypeGrounded(defender.types),
      );
  const burnApplies = attacker.status === 'brn' && category === 'physical';
  const screen = screenDamageMultiplier(
    getSideState(state, otherSide(attackerSide)).screens,
    category,
    false,
  );
  let damage = calculateDamage({
    level: attacker.level,
    power: move.basePower,
    attack,
    defense,
    critical: false,
    stab,
    typeEffectiveness: effectiveness,
    weather: weatherMultiplier,
    terrain: terrainMultiplier,
    randomPercent: 92,
    burnApplies,
    screen,
    finalMultiplier: 1,
  });
  if (move.effect.kind === 'multi-hit') {
    // Gen V+ distribution: 2/3/4/5 hits at 35/35/15/15 percent.
    damage = Math.floor(damage * 3.1);
  }
  return { damage, accuracy, effectiveness };
}

function statusUtility(
  attacker: Combatant,
  defender: Combatant,
  move: MoveRecord,
  state: BattleState,
  attackerSide: 'player' | 'opponent',
): number {
  const effect = move.effect;
  if (effect.kind === 'status') {
    if (defender.status !== null) return 0;
    if (statusBlockedByType(effect.condition, defender.types)) return 0;
    if (
      effect.condition === 'frz' &&
      weatherPreventsFreeze(state.field.weather?.kind ?? null)
    ) {
      return 0;
    }
    if (
      terrainPreventsStatus(
        state.field.terrain?.kind ?? null,
        effect.condition,
        isTypeGrounded(defender.types),
      )
    ) {
      return 0;
    }
    return 0.3 * defender.maxHp;
  }
  if (effect.kind === 'stat-stage') {
    const selfTargeted = moveTargetsSelf(move);
    const affected = selfTargeted ? attacker : defender;
    let useful = false;
    for (const [stat, delta] of Object.entries(effect.boosts)) {
      const current = affected.statStages[stat as BattleStatKey];
      if (delta > 0 && current < 6) useful = true;
      if (delta < 0 && current > -6) useful = true;
    }
    if (!useful) return 0;
    if (selfTargeted && attacker.hp <= attacker.maxHp / 2) {
      return 0.05 * attacker.maxHp;
    }
    return 0.2 * defender.maxHp;
  }
  if (effect.kind === 'heal') {
    const missing = attacker.maxHp - attacker.hp;
    if (missing <= 0) return 0;
    const healed = (attacker.maxHp * effect.fraction[0]) / effect.fraction[1];
    return Math.min(healed, missing);
  }
  if (effect.kind === 'weather') {
    if (state.field.weather?.kind === effect.weather) return 0;
    return 0.15 * attacker.maxHp;
  }
  if (effect.kind === 'terrain') {
    if (state.field.terrain?.kind === effect.terrain) return 0;
    return 0.12 * attacker.maxHp;
  }
  if (effect.kind === 'hazard') {
    const targetSide = getSideState(state, otherSide(attackerSide));
    if (targetSide.hazards[effect.hazard] >= HAZARD_MAX_LAYERS[effect.hazard]) {
      return 0;
    }
    return 0.15 * defender.maxHp;
  }
  if (effect.kind === 'screen') {
    const ownSide = getSideState(state, attackerSide);
    if (ownSide.screens[effect.screen] > 0) return 0;
    return 0.15 * attacker.maxHp;
  }
  if (effect.kind === 'self-switch' || effect.kind === 'forced-switch') {
    return 0.05 * attacker.maxHp;
  }
  return 0;
}

function evaluateCandidates(
  attacker: Combatant,
  defender: Combatant,
  state: BattleState,
  content: BattleContent,
  side: 'player' | 'opponent',
): MoveCandidate[] {
  const candidates: MoveCandidate[] = [];
  attacker.moves.forEach((slot, slotIndex) => {
    if (slot.pp <= 0) return;
    const move = content.moves[slot.moveId];
    if (move === undefined) return;
    const estimate = estimateMoveDamage(
      attacker,
      defender,
      move,
      state,
      content,
      side,
    );
    const isDamage = moveIsDamaging(move);
    const expectedDamage = Math.floor((estimate.damage * estimate.accuracy) / 100);
    const averageDamage = estimate.damage;
    let utility = 0;
    if (!isDamage) {
      utility = Math.floor(
        (statusUtility(attacker, defender, move, state, side) * estimate.accuracy) /
          100,
      );
    }
    let score = 0;
    if (isDamage) {
      score = Math.min(expectedDamage, defender.hp);
      if (averageDamage * (estimate.accuracy / 100) >= defender.hp) {
        score += 0.25 * defender.maxHp;
      }
    } else {
      score = utility;
    }
    candidates.push({
      moveId: slot.moveId,
      move,
      slotIndex,
      isDamage,
      expectedDamage,
      averageDamage,
      accuracy: estimate.accuracy,
      utility,
      score,
    });
  });
  return candidates;
}

function chooseBestCandidate(candidates: readonly MoveCandidate[]): MoveCandidate {
  let best = candidates[0]!;
  for (const candidate of candidates) {
    if (candidate.score > best.score) {
      best = candidate;
    } else if (
      candidate.score === best.score &&
      candidate.expectedDamage > best.expectedDamage
    ) {
      best = candidate;
    } else if (
      candidate.score === best.score &&
      candidate.expectedDamage === best.expectedDamage &&
      candidate.slotIndex < best.slotIndex
    ) {
      best = candidate;
    }
  }
  return best;
}

function bestDamageFraction(
  attacker: Combatant,
  defender: Combatant,
  state: BattleState,
  content: BattleContent,
  side: 'player' | 'opponent',
): number {
  let best = 0;
  for (const slot of attacker.moves) {
    if (slot.pp <= 0) continue;
    const move = content.moves[slot.moveId];
    if (move === undefined || !moveIsDamaging(move)) continue;
    const estimate = estimateMoveDamage(
      attacker,
      defender,
      move,
      state,
      content,
      side,
    );
    const expected = (estimate.damage * estimate.accuracy) / 100;
    best = Math.max(best, expected / defender.maxHp);
  }
  return best;
}

function bestBenchForDamage(
  state: BattleState,
  content: BattleContent,
  side: 'player' | 'opponent',
  defender: Combatant,
  minimumFraction: number,
  currentFraction: number,
): number | null {
  const sideState = getSideState(state, side);
  let bestIndex: number | null = null;
  let bestFraction = -1;
  for (const index of usableBenchIndexes(state, side)) {
    const candidate = sideState.party[index]!;
    const fraction = bestDamageFraction(
      candidate,
      defender,
      state,
      content,
      side,
    );
    if (fraction > bestFraction) {
      bestFraction = fraction;
      bestIndex = index;
    }
  }
  if (
    bestIndex !== null &&
    (bestFraction < minimumFraction || bestFraction <= currentFraction)
  ) {
    return null;
  }
  return bestIndex;
}

function trainerSwitchIndex(
  state: BattleState,
  content: BattleContent,
  side: 'player' | 'opponent',
): number | null {
  const active = getActiveCombatant(state, side);
  const defender = getActiveCombatant(state, otherSide(side));
  const activeFraction = bestDamageFraction(
    active,
    defender,
    state,
    content,
    side,
  );
  if (activeFraction >= 0.25) return null;
  return bestBenchForDamage(
    state,
    content,
    side,
    defender,
    0.4,
    activeFraction,
  );
}

function chooseWildMove(
  state: BattleState,
  content: BattleContent,
  rng: BattleRng,
): BattleChoice {
  const active = getActiveCombatant(state, 'opponent');
  const usable = active.moves.filter(
    (slot) => slot.pp > 0 && content.moves[slot.moveId] !== undefined,
  );
  if (usable.length === 0) return { type: 'move', moveId: STRUGGLE_MOVE_ID };
  const safe = usable.filter((slot) => !isSelfKoMove(slot.moveId));
  const pool = safe.length > 0 ? safe : usable;
  const chosen = pool[rng.nextInt(pool.length)]!;
  return { type: 'move', moveId: chosen.moveId };
}

function setupEnablesKo(
  setup: MoveCandidate,
  attacker: Combatant,
  defender: Combatant,
  state: BattleState,
  content: BattleContent,
  attackerSide: 'player' | 'opponent',
): boolean {
  if (setup.move.effect.kind !== 'stat-stage') return false;
  if (!moveTargetsSelf(setup.move)) return false;
  const boosts = setup.move.effect.boosts;
  const atk = clampStage(attacker.statStages.atk + (boosts.atk ?? 0));
  const spa = clampStage(attacker.statStages.spa + (boosts.spa ?? 0));
  if (atk === attacker.statStages.atk && spa === attacker.statStages.spa) {
    return false;
  }
  for (const slot of attacker.moves) {
    if (slot.pp <= 0) continue;
    const move = content.moves[slot.moveId];
    if (move === undefined || !moveIsDamaging(move)) continue;
    const estimate = estimateMoveDamage(
      attacker,
      defender,
      move,
      state,
      content,
      attackerSide,
      { atk, spa },
    );
    if (estimate.accuracy > 0 && estimate.damage >= defender.hp) return true;
  }
  return false;
}

function chooseMove(
  state: BattleState,
  content: BattleContent,
  side: 'player' | 'opponent',
  lookahead: boolean,
): BattleChoice {
  const attacker = getActiveCombatant(state, side);
  const defender = getActiveCombatant(state, otherSide(side));
  const candidates = evaluateCandidates(attacker, defender, state, content, side);
  if (candidates.length === 0) {
    return { type: 'move', moveId: STRUGGLE_MOVE_ID };
  }
  if (lookahead) {
    const knockouts = candidates.filter(
      (candidate) =>
        candidate.isDamage &&
        candidate.accuracy > 0 &&
        candidate.averageDamage * (candidate.accuracy / 100) >= defender.hp,
    );
    if (knockouts.length > 0) {
      return {
        type: 'move',
        moveId: chooseBestCandidate(knockouts).moveId,
      };
    }
    const setup = candidates.find(
      (candidate) =>
        !candidate.isDamage &&
        candidate.utility > 0 &&
        setupEnablesKo(candidate, attacker, defender, state, content, side),
    );
    if (setup !== undefined) {
      return { type: 'move', moveId: setup.moveId };
    }
  }
  return { type: 'move', moveId: chooseBestCandidate(candidates).moveId };
}

function plannedMove(
  plan: BossBattlePlan,
  state: BattleState,
  attacker: Combatant,
  defender: Combatant,
  content: BattleContent,
): BattleChoice | null {
  const candidates = evaluateCandidates(
    attacker,
    defender,
    state,
    content,
    'opponent',
  );
  const order: string[] = [];
  if (state.turn === 0 && plan.openingMoveId !== undefined) {
    order.push(plan.openingMoveId);
  }
  if (plan.preferredMoveIds !== undefined) order.push(...plan.preferredMoveIds);
  for (const moveId of order) {
    const candidate = candidates.find((entry) => entry.moveId === moveId);
    if (candidate === undefined) continue;
    if (candidate.isDamage) {
      if (candidate.expectedDamage > 0 && candidate.accuracy > 0) {
        return { type: 'move', moveId };
      }
      continue;
    }
    if (candidate.utility > 0 && candidate.accuracy > 0) {
      return { type: 'move', moveId };
    }
  }
  return null;
}

function chooseBossChoice(
  state: BattleState,
  content: BattleContent,
  plan: BossBattlePlan,
): BattleChoice {
  const side = 'opponent' as const;
  const active = getActiveCombatant(state, side);
  const defender = getActiveCombatant(state, 'player');
  const sideState = getSideState(state, side);
  const hpFraction = active.maxHp === 0 ? 0 : active.hp / active.maxHp;

  if (
    plan.healingItemIds !== undefined &&
    plan.healingItemIds.length > 0 &&
    plan.healBelowHpFraction !== undefined &&
    hpFraction <= plan.healBelowHpFraction
  ) {
    return {
      type: 'item',
      itemId: plan.healingItemIds[0]!,
      targetPartyIndex: sideState.activeIndex,
    };
  }

  if (
    plan.switchWhenHpBelowFraction !== undefined &&
    hpFraction <= plan.switchWhenHpBelowFraction
  ) {
    const bench = usableBenchIndexes(state, side);
    if (plan.switchToPartyIndex !== undefined && bench.includes(plan.switchToPartyIndex)) {
      return { type: 'switch', partyIndex: plan.switchToPartyIndex };
    }
    const fallback = bestBenchForDamage(
      state,
      content,
      side,
      defender,
      0,
      -1,
    );
    if (fallback !== null) return { type: 'switch', partyIndex: fallback };
  }

  const planned = plannedMove(plan, state, active, defender, content);
  if (planned !== null) return planned;

  return chooseTrainerOrBossFallback(state, content, side, plan.lookahead !== false);
}

function chooseTrainerOrBossFallback(
  state: BattleState,
  content: BattleContent,
  side: 'player' | 'opponent',
  lookahead: boolean,
): BattleChoice {
  const switchIndex = trainerSwitchIndex(state, content, side);
  if (switchIndex !== null) return { type: 'switch', partyIndex: switchIndex };
  return chooseMove(state, content, side, lookahead);
}

/**
 * Selects the opponent's action. Wild uses a uniform move roll, trainer uses
 * type-aware greedy expected damage and sensible status/setup use with
 * bad-matchup switching, and boss adds its authored plan and one-step KO
 * lookahead. No tier reads unrevealed player moves, items, abilities, or
 * bench, and none manipulates the RNG beyond wild's uniform choice.
 */
export function chooseOpponentChoice(
  state: BattleState,
  content: BattleContent,
  rng: BattleRng,
): BattleChoice {
  const active = getActiveCombatant(state, 'opponent');
  if (active.fainted || active.hp <= 0) {
    const bench = usableBenchIndexes(state, 'opponent');
    return bench.length > 0
      ? { type: 'switch', partyIndex: bench[0]! }
      : { type: 'none' };
  }
  if (state.ai.tier === 'wild') {
    return chooseWildMove(state, content, rng);
  }
  if (state.ai.tier === 'boss' && state.ai.plan !== null) {
    return chooseBossChoice(state, content, state.ai.plan);
  }
  if (state.ai.tier === 'boss') {
    return chooseTrainerOrBossFallback(
      state,
      content,
      'opponent',
      state.ai.plan?.lookahead !== false,
    );
  }
  return chooseTrainerOrBossFallback(state, content, 'opponent', false);
}
