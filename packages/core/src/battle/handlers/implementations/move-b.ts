import { weatherDefenseMultiplier } from '../../damage';
import { formFactsForGender } from '../../forms';
import { statStageMultiplier } from '../../stages';
import type { BattleSideId, BattleStatKey } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';

/**
 * Slice move handler implementations, part B (ticket #91).
 *
 * Behavior follows the frozen Gen IX/Showdown oracle (Showdown commit
 * 71f3f3178ae50583272f9686a29c6c3a877f3e6f). Handlers are code-owned; no
 * Showdown callback bodies or move data are stored in content.
 */

const FAIL_MESSAGE = 'But it failed!';

function failMove(
  ctx: BattleHandlerContext,
  message: string = FAIL_MESSAGE,
): void {
  const moveId = ctx.currentMove?.move.id;
  ctx.emit({
    kind: 'move-failed',
    side: ctx.side,
    ...(moveId === undefined ? {} : { moveId }),
    message,
  });
}

function immuneMove(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  message: string,
): void {
  const moveId = ctx.currentMove?.move.id;
  if (moveId === undefined) return;
  ctx.emit({
    kind: 'move-immune',
    side: ctx.side,
    targetSide,
    moveId,
    message,
  });
}

function sideStateFor(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): BattleHandlerContext['state']['player'] {
  return side === 'player' ? ctx.state.player : ctx.state.opponent;
}

function moveIdOf(ctx: BattleHandlerContext): string | undefined {
  return ctx.currentMove?.move.id;
}

function markSecondary(ctx: BattleHandlerContext): void {
  if (ctx.flags !== null) ctx.flags.hasSecondary = true;
}

function rollSecondary(ctx: BattleHandlerContext, chance: number): boolean {
  return ctx.trySecondary(chance);
}

function confuseTarget(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  sourceSide: BattleSideId,
  sourceMoveId?: string,
): boolean {
  const target = ctx.active(targetSide);
  if (target.fainted || target.hp <= 0) return false;
  if (ctx.getVolatile(targetSide, 'confusion') !== undefined) return false;
  const applied = ctx.setVolatile(targetSide, {
    id: 'confusion',
    sourceSide,
    ...(sourceMoveId === undefined ? {} : { sourceMoveId }),
  });
  if (!applied) return false;
  const volatile = ctx.getVolatile(targetSide, 'confusion');
  if (volatile !== undefined) {
    volatile.turnsRemaining = 2 + ctx.rng.nextInt(4);
  }
  ctx.message(`${ctx.name(target)} became confused!`);
  return true;
}

function applyMoveStatus(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  status: 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz',
  extra: { sourceMoveId?: string } = {},
): boolean {
  return ctx.applyStatus(targetSide, status, {
    sourceSide: ctx.side,
    ...extra,
  });
}

function healWeatherMove(ctx: BattleHandlerContext): void {
  const user = ctx.active(ctx.side);
  const weather = ctx.state.field.weather?.kind ?? null;
  let numerator = 1;
  let denominator = 2;
  if (weather === 'sun') {
    numerator = 2;
    denominator = 3;
  } else if (
    weather === 'rain' ||
    weather === 'sandstorm' ||
    weather === 'snow'
  ) {
    numerator = 1;
    denominator = 4;
  }
  const amount = Math.max(
    1,
    Math.floor((user.maxHp * numerator) / denominator),
  );
  if (ctx.applyHeal(ctx.side, amount, { source: 'move' }) === 0) {
    failMove(ctx);
  }
}

function requireStatPointIncrease(
  before: number,
  after: number,
): boolean {
  return after !== before;
}

function swapBoostValue(
  combatant: { statStages: Record<BattleStatKey, number> },
  stat: BattleStatKey,
  value: number,
): void {
  combatant.statStages[stat] = value;
}

const BERRY_FLAVOR_STAT: Readonly<Record<string, BattleStatKey>> = {
  'figy-berry': 'atk',
  'wiki-berry': 'def',
  'mago-berry': 'spa',
  'aguav-berry': 'spd',
  'iapapa-berry': 'spe',
};

const HEAL_BERRY_FRACTION: Readonly<Record<string, readonly [number, number]>> =
  {
    'oran-berry': [10, 1],
  };

const STAT_BOOST_BERRIES: Readonly<Record<string, BattleStatKey>> = {
  'liechi-berry': 'atk',
  'ganlon-berry': 'def',
  'salac-berry': 'spe',
  'petaya-berry': 'spa',
  'apicot-berry': 'spd',
  'kee-berry': 'def',
  'maranga-berry': 'spd',
};

const STATUS_CURE_BERRIES: Readonly<
  Record<string, readonly ('brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz')[]>
> = {
  'cheri-berry': ['par'],
  'chesto-berry': ['slp'],
  'pecha-berry': ['psn', 'tox'],
  'rawst-berry': ['brn'],
  'aspear-berry': ['frz'],
};

function isBerry(itemId: string | null): itemId is string {
  return itemId !== null && itemId.endsWith('-berry');
}

/**
 * Applies a Berry's `onEat` effect to the consumer. Pluck/Stuff Cheeks eat
 * berries through the oracle's Eat event; the item handler milestone does not
 * cover berries, so the accepted onEat semantics live with the eating moves.
 */
function applyBerryEatEffect(
  ctx: BattleHandlerContext,
  consumerSide: BattleSideId,
  itemId: string,
): void {
  const consumer = ctx.active(consumerSide);
  if (consumer.fainted || consumer.hp <= 0) return;
  const fraction = HEAL_BERRY_FRACTION[itemId];
  if (fraction !== undefined) {
    ctx.applyHeal(consumerSide, fraction[0], { source: 'item' });
    return;
  }
  if (itemId === 'sitrus-berry') {
    ctx.applyHeal(consumerSide, Math.max(1, Math.floor(consumer.maxHp / 4)), {
      source: 'item',
    });
    return;
  }
  const flavorStat = BERRY_FLAVOR_STAT[itemId];
  if (flavorStat !== undefined) {
    ctx.applyHeal(consumerSide, Math.max(1, Math.floor(consumer.maxHp / 3)), {
      source: 'item',
    });
    const nature = ctx.content.natures[consumer.natureId];
    if (nature !== undefined && nature.decreasedStat === flavorStat) {
      confuseTarget(ctx, consumerSide, consumerSide, itemId);
    }
    return;
  }
  if (itemId === 'lum-berry') {
    ctx.cureStatus(consumerSide);
    ctx.removeVolatile(consumerSide, 'confusion');
    return;
  }
  const cures = STATUS_CURE_BERRIES[itemId];
  if (cures !== undefined) {
    if (consumer.status !== null && cures.includes(consumer.status)) {
      ctx.cureStatus(consumerSide);
    }
    return;
  }
  if (itemId === 'persim-berry') {
    ctx.removeVolatile(consumerSide, 'confusion');
    return;
  }
  if (itemId === 'leppa-berry') {
    const slot =
      consumer.moves.find((move) => move.pp === 0) ??
      consumer.moves.find((move) => move.pp < move.maxPp);
    if (slot !== undefined) {
      slot.pp = Math.min(slot.maxPp, slot.pp + 10);
      ctx.message(
        `${ctx.name(consumer)} restored PP to its ${ctx.content.moves[slot.moveId]?.name ?? slot.moveId}!`,
      );
    }
    return;
  }
  const stat = STAT_BOOST_BERRIES[itemId];
  if (stat !== undefined) {
    ctx.changeStages(consumerSide, { [stat]: 1 }, { sourceSide: consumerSide });
    return;
  }
  if (itemId === 'lansat-berry') {
    consumer.critStage += 2;
    ctx.message(`${ctx.name(consumer)} is getting pumped!`);
    return;
  }
  if (itemId === 'starf-berry') {
    const candidates: BattleStatKey[] = (
      ['atk', 'def', 'spa', 'spd', 'spe'] as const
    ).filter((key) => consumer.statStages[key] < 6);
    if (candidates.length > 0) {
      const chosen = candidates[ctx.rng.nextInt(candidates.length)]!;
      ctx.changeStages(consumerSide, { [chosen]: 2 }, {
        sourceSide: consumerSide,
      });
    }
  }
}

function takeAndEatBerry(
  ctx: BattleHandlerContext,
  holderSide: BattleSideId,
  consumerSide: BattleSideId,
): boolean {
  const holder = ctx.active(holderSide);
  const itemId = holder.heldItemId;
  if (!isBerry(itemId)) return false;
  const item = ctx.content.items[itemId];
  const consumer = ctx.active(consumerSide);
  const itemName = item?.name ?? itemId;
  if (consumer.fainted || consumer.hp <= 0) return false;
  if (
    holderSide !== consumerSide &&
    holder.abilityId === 'sticky-hold'
  ) {
    return false;
  }
  if (holderSide === consumerSide) {
    if (!ctx.consumeHeldItem(holderSide)) return false;
  } else {
    holder.heldItemId = null;
  }
  ctx.message(`${ctx.name(consumer)} ate the ${itemName}!`);
  applyBerryEatEffect(ctx, consumerSide, itemId);
  return true;
}

function stockpileLayers(ctx: BattleHandlerContext, side: BattleSideId): number {
  const volatile = ctx.getVolatile(side, 'stockpile');
  if (volatile?.data === undefined) return 0;
  return volatile.data & 3;
}

function stockpileApplied(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): { def: number; spd: number } {
  const volatile = ctx.getVolatile(side, 'stockpile');
  const data = volatile?.data ?? 0;
  return { def: (data >> 2) & 3, spd: (data >> 4) & 3 };
}

function stockpileData(
  layers: number,
  appliedDef: number,
  appliedSpd: number,
): number {
  return layers | (appliedDef << 2) | (appliedSpd << 4);
}

function releaseStockpile(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): void {
  const volatile = ctx.getVolatile(side, 'stockpile');
  if (volatile === undefined) return;
  const applied = stockpileApplied(ctx, side);
  const boosts: Partial<Record<BattleStatKey, number>> = {};
  if (applied.def > 0) boosts.def = -applied.def;
  if (applied.spd > 0) boosts.spd = -applied.spd;
  ctx.removeVolatile(side, 'stockpile');
  ctx.message(`${ctx.name(ctx.active(side))}'s stockpile was used up!`);
  if (Object.keys(boosts).length > 0) {
    ctx.changeStages(side, boosts, { sourceSide: side });
  }
}

function applyStockpileLayer(ctx: BattleHandlerContext): void {
  const user = ctx.active(ctx.side);
  const existing = stockpileLayers(ctx, ctx.side);
  if (existing >= 3) {
    failMove(ctx);
    return;
  }
  const beforeDef = user.statStages.def;
  const beforeSpd = user.statStages.spd;
  ctx.changeStages(ctx.side, { def: 1, spd: 1 }, { sourceSide: ctx.side });
  const prior = stockpileApplied(ctx, ctx.side);
  const appliedDef =
    prior.def + (requireStatPointIncrease(beforeDef, user.statStages.def) ? 1 : 0);
  const appliedSpd =
    prior.spd + (requireStatPointIncrease(beforeSpd, user.statStages.spd) ? 1 : 0);
  const layers = existing + 1;
  ctx.setVolatile(ctx.side, {
    id: 'stockpile',
    handlerId: 'stockpile',
    sourceSide: ctx.side,
    sourceMoveId: 'stockpile',
    data: stockpileData(layers, appliedDef, appliedSpd),
  });
  ctx.message(`${ctx.name(user)} stockpiled ${layers}!`);
}

function setMoveLockSafely(
  ctx: BattleHandlerContext,
  moveId: string,
  turnsRemaining: number,
): void {
  const active = ctx.active(ctx.side);
  if (active.lockedMove === null) {
    ctx.setMoveLock(moveId, turnsRemaining);
  }
}

function handleLockedMoveConfusion(
  ctx: BattleHandlerContext,
  moveId: string,
): void {
  const active = ctx.active(ctx.side);
  const volatile = ctx.getVolatile(ctx.side, moveId);
  if (volatile === undefined) return;
  if (active.status === 'slp') {
    ctx.removeVolatile(ctx.side, moveId);
    ctx.clearMoveLock();
    return;
  }
  if (volatile.turnsRemaining !== undefined && volatile.turnsRemaining <= 1) {
    if (active.hp > 0) {
      confuseTarget(ctx, ctx.side, ctx.side, moveId);
    }
    ctx.clearMoveLock();
  }
}

function dealFixedDamage(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  amount: number,
): void {
  const moveId = moveIdOf(ctx);
  ctx.applyDamage(targetSide, amount, {
    source: 'move',
    sourceSide: ctx.side,
    ...(moveId === undefined ? {} : { moveId }),
  });
}

function targetSharesType(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
): boolean {
  const userTypes = ctx.active(ctx.side).types;
  const targetTypes = ctx.active(targetSide).types;
  return userTypes.some((type) => targetTypes.includes(type));
}

function canSwitchOut(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const sideState = sideStateFor(ctx, side);
  if (sideState.party.length < 2) return false;
  return sideState.party.some(
    (member, index) =>
      index !== sideState.activeIndex && !member.fainted && member.hp > 0,
  );
}

function targetIsUsingDamagingMove(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  const actions = ctx.state.pendingTurn?.actions;
  if (actions === undefined) return false;
  const target = ctx.active(side);
  if (
    target.volatiles.some(
      (volatile) =>
        volatile.id === 'mustrecharge' || volatile.id === 'recharge',
    )
  ) {
    return false;
  }
  const action = actions.find((entry) => entry.side === side);
  if (action === undefined || action.choice.type !== 'move') return false;
  if (action.choice.moveId === 'struggle') return true;
  const move = ctx.content.moves[action.choice.moveId];
  if (move === undefined) return false;
  return move.category !== 'status' || move.id === 'me-first';
}

function changeAbility(
  ctx: BattleHandlerContext,
  side: BattleSideId,
  abilityId: string,
): boolean {
  const target = ctx.active(side);
  if (target.abilityId === abilityId) return false;
  target.abilityId = abilityId;
  return true;
}

function hasVolatile(
  ctx: BattleHandlerContext,
  side: BattleSideId,
  id: string,
): boolean {
  return ctx.active(side).volatiles.some((volatile) => volatile.id === id);
}

function hasTrappingVolatile(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  return ctx.active(side).volatiles.some((volatile) => volatile.traps === true);
}

function swapHeldItems(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
): boolean {
  const user = ctx.active(ctx.side);
  const target = ctx.active(targetSide);
  if (user.abilityId === 'sticky-hold' || target.abilityId === 'sticky-hold') {
    return false;
  }
  const userItem = user.heldItemId;
  const targetItem = target.heldItemId;
  if (userItem === null && targetItem === null) return false;
  user.heldItemId = targetItem;
  target.heldItemId = userItem;
  return true;
}

function swapAbility(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
): boolean {
  const user = ctx.active(ctx.side);
  const target = ctx.active(targetSide);
  const userAbility = user.abilityId;
  const targetAbility = target.abilityId;
  user.abilityId = targetAbility;
  target.abilityId = userAbility;
  return true;
}

function criticalVolatileIds(): string[] {
  return [
    'focus-energy',
    'focusenergy',
    'laser-focus',
    'laserfocus',
    'dragon-cheer',
    'dragoncheer',
  ];
}

const MOVE_HANDLERS_B: readonly BattleHandlerImplementation[] = [
  {
    kind: 'move',
    handlerId: 'leech-seed',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        if (target.types.includes('grass')) {
          immuneMove(
            ctx,
            event.targetSide,
            `It doesn't affect ${ctx.name(target)}...`,
          );
          return;
        }
        if (hasVolatile(ctx, event.targetSide, 'leech-seed')) {
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'leech-seed',
          handlerId: 'leech-seed',
          sourceSide: ctx.side,
          sourceMoveId: 'leech-seed',
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)} was seeded!`);
      },
      'volatile-turn-end': (ctx, event) => {
        const sourceSide = event.volatile.sourceSide;
        if (sourceSide === undefined) return;
        const source = ctx.active(sourceSide);
        if (source.fainted || source.hp <= 0) return;
        const target = ctx.active(event.side);
        if (target.fainted || target.hp <= 0) return;
        const amount = Math.max(1, Math.floor(target.maxHp / 8));
        ctx.message(`${ctx.name(target)} had its energy drained!`);
        const dealt = ctx.applyDamage(event.side, amount, {
          source: 'move',
          sourceSide,
          moveId: 'leech-seed',
        });
        if (dealt > 0 && source.hp > 0) {
          ctx.applyHeal(sourceSide, dealt, { source: 'drain' });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'low-kick',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        const weight = target.weightKg;
        const power =
          weight >= 200
            ? 120
            : weight >= 100
              ? 100
              : weight >= 50
                ? 80
                : weight >= 25
                  ? 60
                  : weight >= 10
                    ? 40
                    : 20;
        event.modifiers.power = power;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'magnetic-flux',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (user.abilityId !== 'plus' && user.abilityId !== 'minus') {
          failMove(ctx);
          return;
        }
        const beforeDef = user.statStages.def;
        const beforeSpd = user.statStages.spd;
        ctx.changeStages(ctx.side, { def: 1, spd: 1 }, {
          sourceSide: ctx.side,
        });
        if (
          beforeDef === user.statStages.def &&
          beforeSpd === user.statStages.spd
        ) {
          failMove(ctx);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'mean-look',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        if (target.types.includes('ghost')) {
          immuneMove(
            ctx,
            event.targetSide,
            `It doesn't affect ${ctx.name(target)}...`,
          );
          return;
        }
        if (hasTrappingVolatile(ctx, event.targetSide)) {
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'mean-look',
          sourceSide: ctx.side,
          sourceMoveId: 'mean-look',
          traps: true,
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)} can no longer escape!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'mimic',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const target = ctx.active(event.targetSide);
        const lastMoveId = target.lastMoveId;
        const copied =
          lastMoveId === null ? undefined : ctx.content.moves[lastMoveId];
        if (
          copied === undefined ||
          copied.flags.includes('failmimic') ||
          user.moves.some((slot) => slot.moveId === copied.id)
        ) {
          failMove(ctx);
          return;
        }
        const mimicIndex = user.moves.findIndex(
          (slot) => slot.moveId === 'mimic',
        );
        if (mimicIndex < 0) {
          failMove(ctx);
          return;
        }
        user.moves[mimicIndex] = {
          moveId: copied.id,
          pp: copied.pp,
          maxPp: copied.pp,
        };
        ctx.message(`${ctx.name(user)} learned ${copied.name}!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'mirror-coat',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const taken = user.damageTakenThisTurn;
        if (taken === null || taken.category !== 'special' || taken.amount <= 0) {
          failMove(ctx);
          return;
        }
        dealFixedDamage(ctx, event.targetSide, taken.amount * 2);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'mirror-move',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        const lastMoveId = target.lastMoveId;
        const copied =
          lastMoveId === null ? undefined : ctx.content.moves[lastMoveId];
        if (copied === undefined || !copied.flags.includes('mirror')) {
          failMove(ctx);
          return;
        }
        ctx.useMove(copied.id);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'moonlight',
    hooks: {
      'move-effect': (ctx) => healWeatherMove(ctx),
    },
  },
  {
    kind: 'move',
    handlerId: 'morning-sun',
    hooks: {
      'move-effect': (ctx) => healWeatherMove(ctx),
    },
  },
  {
    kind: 'move',
    handlerId: 'petal-dance',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const continued = ctx.flags?.continued === true;
        if (!continued && !hasVolatile(ctx, ctx.side, 'petal-dance')) {
          const total = 2 + ctx.rng.nextInt(2);
          ctx.setVolatile(ctx.side, {
            id: 'petal-dance',
            handlerId: 'petal-dance',
            sourceSide: ctx.side,
            sourceMoveId: 'petal-dance',
            turnsRemaining: total,
          });
          setMoveLockSafely(ctx, 'petal-dance', total - 1);
        }
        ctx.dealMoveDamage();
        if (continued && user.hp <= 0) return;
      },
      'volatile-turn-end': (ctx) => {
        handleLockedMoveConfusion(ctx, 'petal-dance');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'pluck',
    hooks: {
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        takeAndEatBerry(ctx, event.targetSide, ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'power-swap',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const target = ctx.active(event.targetSide);
        const userAtk = user.statStages.atk;
        const userSpa = user.statStages.spa;
        const targetAtk = target.statStages.atk;
        const targetSpa = target.statStages.spa;
        swapBoostValue(user, 'atk', targetAtk);
        swapBoostValue(user, 'spa', targetSpa);
        swapBoostValue(target, 'atk', userAtk);
        swapBoostValue(target, 'spa', userSpa);
        ctx.message(
          `${ctx.name(user)} swapped Attack and Sp. Atk stat changes with ${ctx.name(target)}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'power-trip',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        let boosts = 0;
        for (const stat of [
          'atk',
          'def',
          'spa',
          'spd',
          'spe',
          'accuracy',
          'evasion',
        ] as const) {
          if (user.statStages[stat] > 0) boosts += user.statStages[stat];
        }
        event.modifiers.power = 20 + 20 * boosts;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'psybeam',
    hooks: {
      'move-effect': (ctx, event) => {
        markSecondary(ctx);
        ctx.dealMoveDamage();
        const target = ctx.active(event.targetSide);
        if (target.fainted || target.hp <= 0) return;
        if (rollSecondary(ctx, 10)) {
          confuseTarget(ctx, event.targetSide, ctx.side, 'psybeam');
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'psych-up',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const target = ctx.active(event.targetSide);
        for (const stat of [
          'atk',
          'def',
          'spa',
          'spd',
          'spe',
          'accuracy',
          'evasion',
        ] as const) {
          swapBoostValue(user, stat, target.statStages[stat]);
        }
        user.critStage = target.critStage;
        for (const id of criticalVolatileIds()) {
          const source = target.volatiles.find((volatile) => volatile.id === id);
          user.volatiles = user.volatiles.filter(
            (volatile) => volatile.id !== id,
          );
          if (source !== undefined) {
            user.volatiles.push({ ...source });
          }
        }
        ctx.message(`${ctx.name(user)} copied ${ctx.name(target)}'s stat changes!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'psyshock',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
      'modify-damage': (ctx, event) => {
        const attacker = event.attacker;
        const defender = event.defender;
        const attackStage =
          event.critical && attacker.statStages.spa < 0
            ? 0
            : attacker.statStages.spa;
        const defenseStage =
          event.critical && defender.statStages.def > 0
            ? 0
            : defender.statStages.def;
        const weather = ctx.state.field.weather?.kind ?? null;
        event.damage.attack = Math.floor(
          attacker.stats.spa * statStageMultiplier(attackStage),
        );
        event.damage.defense = Math.floor(
          defender.stats.def *
            statStageMultiplier(defenseStage) *
            weatherDefenseMultiplier(weather, 'physical', defender.types),
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'rapid-spin',
    hooks: {
      'move-effect': (ctx) => {
        markSecondary(ctx);
        ctx.dealMoveDamage();
        if (ctx.flags?.suppressSecondary === true) return;
        const user = ctx.active(ctx.side);
        if (ctx.removeVolatile(ctx.side, 'leech-seed')) {
          ctx.message(`${ctx.name(user)} shed the Leech Seed!`);
        }
        if (
          ctx.removeVolatile(ctx.side, 'partially-trapped') ||
          ctx.removeVolatile(ctx.side, 'partiallytrapped')
        ) {
          ctx.message(`${ctx.name(user)} was freed from the bind!`);
        }
        ctx.clearHazards(ctx.side);
        if (rollSecondary(ctx, 100)) {
          ctx.changeStages(ctx.side, { spe: 1 }, { sourceSide: ctx.side });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'rest',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (user.status === 'slp') {
          failMove(ctx);
          return;
        }
        if (user.hp === user.maxHp) {
          failMove(ctx);
          return;
        }
        const oldStatus = user.status;
        const oldSleepTurns = user.sleepTurns;
        const oldToxic = user.toxicCounter;
        ctx.cureStatus(ctx.side, { silent: true });
        const applied = ctx.applyStatus(ctx.side, 'slp', {
          sourceSide: ctx.side,
          sleepTurns: 2,
        });
        if (!applied) {
          user.status = oldStatus;
          user.sleepTurns = oldSleepTurns;
          user.toxicCounter = oldToxic;
          failMove(ctx);
          return;
        }
        user.sleepTurns = 2;
        ctx.removeVolatile(ctx.side, 'confusion');
        ctx.applyHeal(ctx.side, user.maxHp, { source: 'move' });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'retaliate',
    hooks: {
      'move-effect': (ctx, event) => {
        if (sideStateFor(ctx, ctx.side).faintedLastTurn) {
          event.modifiers.power = 140;
        }
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'revelation-dance',
    hooks: {
      'move-start': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const primary = user.types[0];
        if (primary !== undefined) event.modifiers.type = primary;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'reversal',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const ratio = Math.max(
          Math.floor((user.hp * 48) / user.maxHp),
          1,
        );
        const power =
          ratio < 2
            ? 200
            : ratio < 5
              ? 150
              : ratio < 10
                ? 100
                : ratio < 17
                  ? 80
                  : ratio < 33
                    ? 40
                    : 20;
        event.modifiers.power = power;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'rollout',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const existing = ctx.getVolatile(ctx.side, 'rollout');
        const previousHits =
          existing?.data !== undefined ? existing.data : 0;
        const defenseCurl = user.volatiles.some(
          (volatile) =>
            volatile.id === 'defense-curl' || volatile.id === 'defensecurl',
        );
        let power = 30 * 2 ** previousHits;
        if (defenseCurl) power *= 2;
        event.modifiers.power = power;
        const nextHits = previousHits + 1;
        ctx.setVolatile(ctx.side, {
          id: 'rollout',
          handlerId: 'rollout',
          sourceSide: ctx.side,
          sourceMoveId: 'rollout',
          data: nextHits,
        });
        if (existing === undefined) {
          setMoveLockSafely(ctx, 'rollout', 4);
        }
        ctx.dealMoveDamage();
      },
      'move-end': (ctx, event) => {
        if (event.move.id !== 'rollout') return;
        if (event.current.hit) return;
        if (ctx.getVolatile(ctx.side, 'rollout') !== undefined) {
          ctx.removeVolatile(ctx.side, 'rollout');
          ctx.clearMoveLock();
        }
      },
      'volatile-turn-end': (ctx) => {
        const volatile = ctx.getVolatile(ctx.side, 'rollout');
        if (
          volatile?.data !== undefined &&
          volatile.data >= 5
        ) {
          ctx.removeVolatile(ctx.side, 'rollout');
          ctx.clearMoveLock();
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'roost',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const healed = ctx.applyHeal(
          ctx.side,
          Math.max(1, Math.floor(user.maxHp / 2)),
          { source: 'move' },
        );
        if (healed === 0) {
          failMove(ctx);
          return;
        }
        user.types = user.types.filter((type) => type !== 'flying');
        ctx.setVolatile(ctx.side, {
          id: 'roost',
          handlerId: 'roost',
          sourceSide: ctx.side,
          sourceMoveId: 'roost',
          turnsRemaining: 1,
        });
      },
      'volatile-turn-end': (ctx) => {
        const user = ctx.active(ctx.side);
        const form = ctx.content.forms[user.formKey];
        if (form === undefined) return;
        user.types = formFactsForGender(form, user.gender).types;
      },
      'switch-out': (ctx) => {
        const user = ctx.active(ctx.side);
        const form = ctx.content.forms[user.formKey];
        if (form === undefined) return;
        user.types = formFactsForGender(form, user.gender).types;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'rototiller',
    hooks: {
      'move-effect': (ctx) => {
        const targets: BattleSideId[] = [];
        let anyAirborne = false;
        for (const side of ['player', 'opponent'] as const) {
          const active = ctx.active(side);
          if (!ctx.grounded(side)) {
            anyAirborne = true;
            immuneMove(
              ctx,
              side,
              `It doesn't affect ${ctx.name(active)}...`,
            );
            continue;
          }
          if (active.types.includes('grass')) targets.push(side);
        }
        if (targets.length === 0 && !anyAirborne) {
          failMove(ctx);
          return;
        }
        for (const side of targets) {
          ctx.changeStages(side, { atk: 1, spa: 1 }, {
            sourceSide: ctx.side,
          });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'round',
    hooks: {
      'move-effect': (ctx, event) => {
        event.modifiers.power = 60;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'safeguard',
    hooks: {
      'move-effect': (ctx) => {
        const sideState = sideStateFor(ctx, ctx.side);
        if (sideState.effects.some((effect) => effect.id === 'safeguard')) {
          failMove(ctx);
          return;
        }
        ctx.addSideEffect(ctx.side, {
          id: 'safeguard',
          handlerId: 'safeguard',
          turnsRemaining: 5,
          sourceSide: ctx.side,
        });
        ctx.message(
          `${ctx.side === 'player' ? 'Your team' : 'The opposing team'} became cloaked in a mystical veil!`,
        );
      },
      'check-status': (_ctx, event) => {
        if (event.status === undefined) return;
        if (event.sourceMoveId === 'yawn') return;
        if (event.sourceSide === undefined) return;
        if (event.sourceSide === event.side) return;
        event.blocked = true;
      },
      'check-volatile': (_ctx, event) => {
        if (event.volatile.id !== 'confusion' && event.volatile.id !== 'yawn') {
          return;
        }
        const sourceSide = event.volatile.sourceSide;
        if (sourceSide === undefined) return;
        if (sourceSide === event.side) return;
        event.blocked = true;
      },
      'side-effect-end': (ctx) => {
        ctx.message(
          `${ctx.side === 'player' ? 'Your team' : 'The opposing team'}'s Safeguard wore off!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'shed-tail',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (!canSwitchOut(ctx, ctx.side)) {
          failMove(ctx);
          return;
        }
        if (hasVolatile(ctx, ctx.side, 'substitute')) {
          failMove(ctx);
          return;
        }
        const cost = Math.ceil(user.maxHp / 2);
        if (user.hp <= cost) {
          failMove(ctx);
          return;
        }
        ctx.applyDamage(ctx.side, cost, { source: 'other' });
        ctx.removeVolatile(ctx.side, 'partially-trapped');
        ctx.removeVolatile(ctx.side, 'partiallytrapped');
        ctx.setVolatile(ctx.side, {
          id: 'substitute',
          sourceSide: ctx.side,
          sourceMoveId: 'shed-tail',
          data: Math.floor(user.maxHp / 4),
        });
        ctx.message(
          `${ctx.name(user)} shed its tail to create a decoy!`,
        );
        ctx.requestSelfSwitch(ctx.side, {
          transfer: true,
          transferVolatileIds: ['substitute'],
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'simple-beam',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        if (
          target.abilityId === 'simple' ||
          target.abilityId === 'truant'
        ) {
          failMove(ctx);
          return;
        }
        if (!changeAbility(ctx, event.targetSide, 'simple')) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)}'s Ability became Simple!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'skill-swap',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const target = ctx.active(event.targetSide);
        swapAbility(ctx, event.targetSide);
        ctx.message(
          `${ctx.name(user)} swapped Abilities with ${ctx.name(target)}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'solar-beam',
    hooks: {
      'move-start': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const alreadyCharged =
          user.lockedMove?.moveId === 'solar-beam' ||
          ctx.flags?.continued === true;
        const sun = ctx.state.field.weather?.kind === 'sun';
        if (!alreadyCharged && !sun) {
          event.flags.skipImmunity = true;
        }
      },
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const continued = ctx.flags?.continued === true;
        const sun = ctx.state.field.weather?.kind === 'sun';
        if (!continued && !sun) {
          ctx.setMoveLock('solar-beam', 1);
          ctx.message(`${ctx.name(user)} absorbed light!`);
          return;
        }
        const weather = ctx.state.field.weather?.kind ?? null;
        if (
          weather === 'rain' ||
          weather === 'sandstorm' ||
          weather === 'snow'
        ) {
          event.modifiers.power = Math.floor((event.modifiers.power ?? 120) / 2);
        }
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'spit-up',
    hooks: {
      'move-effect': (ctx, event) => {
        const layers = stockpileLayers(ctx, ctx.side);
        if (layers === 0) {
          failMove(ctx);
          return;
        }
        event.modifiers.power = layers * 100;
        ctx.dealMoveDamage();
      },
      'move-end': (ctx, event) => {
        if (event.move.id !== 'spit-up') return;
        releaseStockpile(ctx, ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'splash',
    hooks: {
      'move-effect': (ctx) => {
        ctx.message('But nothing happened!');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'stockpile',
    hooks: {
      'move-effect': (ctx) => {
        applyStockpileLayer(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'stuff-cheeks',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const itemId = user.heldItemId;
        if (!isBerry(itemId)) {
          failMove(ctx);
          return;
        }
        const beforeDef = user.statStages.def;
        ctx.changeStages(ctx.side, { def: 2 }, { sourceSide: ctx.side });
        if (beforeDef === user.statStages.def) {
          failMove(ctx);
          return;
        }
        takeAndEatBerry(ctx, ctx.side, ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'super-fang',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        dealFixedDamage(
          ctx,
          event.targetSide,
          Math.max(1, Math.floor(target.hp / 2)),
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'superpower',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        if (ctx.active(ctx.side).hp > 0) {
          ctx.changeStages(ctx.side, { atk: -1, def: -1 }, {
            sourceSide: ctx.side,
          });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'supersonic',
    hooks: {
      'move-effect': (ctx, event) => {
        if (!confuseTarget(ctx, event.targetSide, ctx.side, 'supersonic')) {
          failMove(ctx);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'swagger',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        const beforeAtk = target.statStages.atk;
        ctx.changeStages(event.targetSide, { atk: 2 }, {
          sourceSide: ctx.side,
        });
        const boostedAtk = beforeAtk !== target.statStages.atk;
        const confused = confuseTarget(
          ctx,
          event.targetSide,
          ctx.side,
          'swagger',
        );
        if (!boostedAtk && !confused) failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'swallow',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const layers = stockpileLayers(ctx, ctx.side);
        if (layers === 0) {
          failMove(ctx);
          return;
        }
        const numerator = layers === 3 ? 1 : 1;
        const denominator = layers === 1 ? 4 : layers === 2 ? 2 : 1;
        const amount = Math.max(
          1,
          Math.floor((user.maxHp * numerator) / denominator),
        );
        if (ctx.applyHeal(ctx.side, amount, { source: 'move' }) === 0) {
          failMove(ctx);
        }
      },
      'move-end': (ctx, event) => {
        if (event.move.id !== 'swallow') return;
        releaseStockpile(ctx, ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'sweet-kiss',
    hooks: {
      'move-effect': (ctx, event) => {
        if (!confuseTarget(ctx, event.targetSide, ctx.side, 'sweet-kiss')) {
          failMove(ctx);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'switcheroo',
    hooks: {
      'move-effect': (ctx, event) => {
        if (!swapHeldItems(ctx, event.targetSide)) {
          failMove(ctx);
          return;
        }
        const user = ctx.active(ctx.side);
        const target = ctx.active(event.targetSide);
        ctx.message(
          `${ctx.name(user)} switched items with ${ctx.name(target)}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'synchronoise',
    hooks: {
      'move-effect': (ctx, event) => {
        if (!targetSharesType(ctx, event.targetSide)) {
          immuneMove(
            ctx,
            event.targetSide,
            `It doesn't affect ${ctx.name(ctx.active(event.targetSide))}...`,
          );
          return;
        }
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'synthesis',
    hooks: {
      'move-effect': (ctx) => healWeatherMove(ctx),
    },
  },
  {
    kind: 'move',
    handlerId: 'tailwind',
    hooks: {
      'move-effect': (ctx) => {
        const sideState = sideStateFor(ctx, ctx.side);
        if (sideState.effects.some((effect) => effect.id === 'tailwind')) {
          failMove(ctx);
          return;
        }
        ctx.addSideEffect(ctx.side, {
          id: 'tailwind',
          handlerId: 'tailwind',
          turnsRemaining: 4,
          sourceSide: ctx.side,
        });
        ctx.message(
          `${ctx.side === 'player' ? 'Your team' : 'The opposing team'} got a tailwind behind it!`,
        );
      },
      'modify-speed': (ctx, event) => {
        if (event.side !== ctx.side) return;
        event.speed *= 2;
      },
      'side-effect-end': (ctx) => {
        ctx.message(
          `${ctx.side === 'player' ? 'Your team' : 'The opposing team'}'s tailwind puffed out!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'taunt',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        if (target.fainted || target.hp <= 0) return;
        const targetSide = sideStateFor(ctx, event.targetSide);
        const turns = targetSide.actedThisTurn ? 4 : 3;
        if (hasVolatile(ctx, event.targetSide, 'taunt')) {
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'taunt',
          handlerId: 'taunt',
          sourceSide: ctx.side,
          sourceMoveId: 'taunt',
          turnsRemaining: turns,
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)} fell for the taunt!`);
      },
      'move-start': (ctx, event) => {
        const active = ctx.active(event.side);
        if (!hasVolatile(ctx, event.side, 'taunt')) return;
        if (event.move.category !== 'status') return;
        if (event.move.id === 'me-first') return;
        event.flags.preventMove = true;
        ctx.emit({
          kind: 'move-blocked',
          side: event.side,
          reason: 'taunt',
          moveId: event.move.id,
          message: `${ctx.name(active)} can't use ${event.move.name} after the taunt!`,
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'teeter-dance',
    hooks: {
      'move-effect': (ctx, event) => {
        if (!confuseTarget(ctx, event.targetSide, ctx.side, 'teeter-dance')) {
          failMove(ctx);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'terrain-pulse',
    hooks: {
      'move-start': (ctx, event) => {
        const terrain = ctx.state.field.terrain?.kind ?? null;
        if (terrain === null || !ctx.grounded(ctx.side)) return;
        if (terrain === 'electric') event.modifiers.type = 'electric';
        else if (terrain === 'grassy') event.modifiers.type = 'grass';
        else if (terrain === 'misty') event.modifiers.type = 'fairy';
        else if (terrain === 'psychic') event.modifiers.type = 'psychic';
        event.modifiers.power = Math.floor((event.modifiers.power ?? 50) * 2);
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'thrash',
    hooks: {
      'move-effect': (ctx) => {
        const continued = ctx.flags?.continued === true;
        if (!continued && !hasVolatile(ctx, ctx.side, 'thrash')) {
          const total = 2 + ctx.rng.nextInt(2);
          ctx.setVolatile(ctx.side, {
            id: 'thrash',
            handlerId: 'thrash',
            sourceSide: ctx.side,
            sourceMoveId: 'thrash',
            turnsRemaining: total,
          });
          setMoveLockSafely(ctx, 'thrash', total - 1);
        }
        ctx.dealMoveDamage();
      },
      'volatile-turn-end': (ctx) => {
        handleLockedMoveConfusion(ctx, 'thrash');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'thunder',
    hooks: {
      'move-start': (ctx, event) => {
        const weather = ctx.state.field.weather?.kind ?? null;
        if (weather === 'rain') event.modifiers.accuracy = null;
        else if (weather === 'sun') event.modifiers.accuracy = 50;
      },
      'move-effect': (ctx, event) => {
        markSecondary(ctx);
        ctx.dealMoveDamage();
        const target = ctx.active(event.targetSide);
        if (target.fainted || target.hp <= 0) return;
        if (rollSecondary(ctx, 30)) {
          applyMoveStatus(ctx, event.targetSide, 'par');
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'thunder-fang',
    hooks: {
      'move-effect': (ctx, event) => {
        markSecondary(ctx);
        ctx.dealMoveDamage();
        const target = ctx.active(event.targetSide);
        if (target.fainted || target.hp <= 0) return;
        if (rollSecondary(ctx, 10)) {
          applyMoveStatus(ctx, event.targetSide, 'par');
        }
        if (target.fainted || target.hp <= 0) return;
        if (rollSecondary(ctx, 10)) {
          ctx.setVolatile(event.targetSide, {
            id: 'flinch',
            sourceSide: ctx.side,
            sourceMoveId: 'thunder-fang',
            turnsRemaining: 1,
          });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'thunder-wave',
    hooks: {
      'move-start': (_ctx, event) => {
        event.modifiers.respectTypeImmunity = true;
      },
      'move-effect': (ctx, event) => {
        if (!applyMoveStatus(ctx, event.targetSide, 'par')) {
          failMove(ctx);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'tri-attack',
    hooks: {
      'move-effect': (ctx, event) => {
        markSecondary(ctx);
        ctx.dealMoveDamage();
        const target = ctx.active(event.targetSide);
        if (target.fainted || target.hp <= 0) return;
        if (!rollSecondary(ctx, 20)) return;
        const statuses = ['brn', 'par', 'frz'] as const;
        const status = statuses[ctx.rng.nextInt(3)]!;
        applyMoveStatus(ctx, event.targetSide, status);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'trick',
    hooks: {
      'move-effect': (ctx, event) => {
        if (!swapHeldItems(ctx, event.targetSide)) {
          failMove(ctx);
          return;
        }
        const user = ctx.active(ctx.side);
        const target = ctx.active(event.targetSide);
        ctx.message(
          `${ctx.name(user)} switched items with ${ctx.name(target)}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'uproar',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (!hasVolatile(ctx, ctx.side, 'uproar')) {
          const uproarId = `uproar-${user.instanceId}`;
          ctx.setVolatile(ctx.side, {
            id: 'uproar',
            handlerId: 'uproar',
            sourceSide: ctx.side,
            sourceInstanceId: user.instanceId,
            sourceMoveId: 'uproar',
            turnsRemaining: 3,
          });
          ctx.addSideEffect(ctx.side, {
            id: uproarId,
            handlerId: 'uproar',
            turnsRemaining: 3,
            sourceSide: ctx.side,
          });
          ctx.addSideEffect(ctx.opponent(ctx.side), {
            id: uproarId,
            handlerId: 'uproar',
            turnsRemaining: 3,
            sourceSide: ctx.side,
          });
          setMoveLockSafely(ctx, 'uproar', 2);
          ctx.message(`${ctx.name(user)} is making an uproar!`);
          for (const side of ['player', 'opponent'] as const) {
            const active = ctx.active(side);
            if (active.status === 'slp') ctx.cureStatus(side);
          }
        }
        ctx.dealMoveDamage();
      },
      'volatile-turn-end': (ctx, event) => {
        const sourceInstanceId = event.volatile.sourceInstanceId;
        const uproarId =
          sourceInstanceId === undefined
            ? 'uproar'
            : `uproar-${sourceInstanceId}`;
        if (
          event.volatile.turnsRemaining !== undefined &&
          event.volatile.turnsRemaining <= 1
        ) {
          ctx.removeSideEffect(ctx.side, uproarId);
          ctx.removeSideEffect(ctx.opponent(ctx.side), uproarId);
          ctx.message('The uproar ended!');
        }
      },
      'switch-out': (ctx) => {
        const user = ctx.active(ctx.side);
        const uproarId = `uproar-${user.instanceId}`;
        ctx.removeSideEffect(ctx.side, uproarId);
        ctx.removeSideEffect(ctx.opponent(ctx.side), uproarId);
      },
      'check-status': (_ctx, event) => {
        if (event.status === 'slp') event.blocked = true;
      },
      'faint': (ctx) => {
        const user = ctx.active(ctx.side);
        const uproarId = `uproar-${user.instanceId}`;
        ctx.removeSideEffect(ctx.side, uproarId);
        ctx.removeSideEffect(ctx.opponent(ctx.side), uproarId);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'wake-up-slap',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        event.modifiers.power = target.status === 'slp' ? 140 : 70;
        ctx.dealMoveDamage();
        const after = ctx.active(event.targetSide);
        if (!after.fainted && after.status === 'slp') {
          ctx.cureStatus(event.targetSide);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'wish',
    hooks: {
      'move-effect': (ctx) => {
        const sideState = sideStateFor(ctx, ctx.side);
        if (sideState.effects.some((effect) => effect.id === 'wish')) {
          failMove(ctx);
          return;
        }
        const user = ctx.active(ctx.side);
        ctx.addSideEffect(ctx.side, {
          id: 'wish',
          handlerId: 'wish',
          turnsRemaining: 2,
          data: Math.floor(user.maxHp / 2),
          sourceSide: ctx.side,
        });
        ctx.message(`${ctx.name(user)} made a wish!`);
      },
      'side-effect-end': (ctx, event) => {
        if (event.effectId !== 'wish') return;
        const active = ctx.active(event.side);
        if (active.fainted || active.hp <= 0) return;
        const amount = event.data ?? Math.max(1, Math.floor(active.maxHp / 2));
        ctx.message('The wish came true!');
        ctx.applyHeal(event.side, amount, { source: 'move' });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'worry-seed',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        if (
          target.abilityId === 'truant' ||
          target.abilityId === 'insomnia'
        ) {
          immuneMove(
            ctx,
            event.targetSide,
            `It doesn't affect ${ctx.name(target)}...`,
          );
          return;
        }
        if (!changeAbility(ctx, event.targetSide, 'insomnia')) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)}'s Ability became Insomnia!`);
        if (target.status === 'slp') ctx.cureStatus(event.targetSide);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'wrap',
    hooks: {
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        const target = ctx.active(event.targetSide);
        if (target.fainted || target.hp <= 0) return;
        if (hasVolatile(ctx, event.targetSide, 'partially-trapped')) return;
        const turns = 5 + ctx.rng.nextInt(2);
        ctx.setVolatile(event.targetSide, {
          id: 'partially-trapped',
          handlerId: 'wrap',
          sourceSide: ctx.side,
          sourceInstanceId: ctx.active(ctx.side).instanceId,
          sourceMoveId: 'wrap',
          traps: !target.types.includes('ghost'),
          turnsRemaining: turns,
        });
        ctx.message(
          `${ctx.name(target)} was wrapped by ${ctx.name(ctx.active(ctx.side))}!`,
        );
      },
      'volatile-turn-end': (ctx, event) => {
        const volatile = event.volatile;
        if (volatile.sourceSide === undefined) return;
        const source = ctx.active(volatile.sourceSide);
        if (
          volatile.sourceInstanceId !== undefined &&
          source.instanceId !== volatile.sourceInstanceId
        ) {
          ctx.removeVolatile(event.side, 'partially-trapped');
          return;
        }
        if (source.fainted || source.hp <= 0) {
          ctx.removeVolatile(event.side, 'partially-trapped');
          return;
        }
        const target = ctx.active(event.side);
        if (target.fainted || target.hp <= 0) return;
        ctx.applyDamage(
          event.side,
          Math.max(1, Math.floor(target.maxHp / 8)),
          {
            source: 'move',
            sourceSide: volatile.sourceSide,
            moveId: 'wrap',
          },
        );
        ctx.message(
          `${ctx.name(target)} is hurt by ${ctx.content.moves['wrap']?.name ?? 'Wrap'}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'yawn',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        if (target.status !== null) {
          failMove(ctx);
          return;
        }
        if (
          target.abilityId === 'insomnia' ||
          target.abilityId === 'vital-spirit'
        ) {
          failMove(ctx);
          return;
        }
        if (hasVolatile(ctx, event.targetSide, 'yawn')) {
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'yawn',
          handlerId: 'yawn',
          sourceSide: ctx.side,
          sourceMoveId: 'yawn',
          turnsRemaining: 2,
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)} grew drowsy!`);
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.turnsRemaining !== 1) return;
        const sourceSide = event.volatile.sourceSide;
        ctx.applyStatus(event.side, 'slp', {
          ...(sourceSide === undefined ? {} : { sourceSide }),
          sourceMoveId: 'yawn',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'pursuit',
    hooks: {
      'turn-start': (ctx) => {
        if (hasVolatile(ctx, ctx.side, 'pursuit')) return;
        ctx.setVolatile(ctx.side, {
          id: 'pursuit',
          handlerId: 'pursuit',
          sourceSide: ctx.side,
          sourceMoveId: 'pursuit',
          turnsRemaining: 1,
          interceptSwitchMoveId: 'pursuit',
        });
      },
      'move-start': (ctx, event) => {
        if (ctx.currentMove?.interceptSwitch === true) {
          event.modifiers.ignoreAccuracy = true;
        }
      },
      'move-effect': (ctx, event) => {
        event.modifiers.power =
          ctx.currentMove?.interceptSwitch === true ? 80 : 40;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'sucker-punch',
    hooks: {
      'move-start': (ctx, event) => {
        if (!targetIsUsingDamagingMove(ctx, event.targetSide)) {
          event.modifiers.fail = true;
          event.modifiers.failMessage = FAIL_MESSAGE;
        }
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
];

function byHandlerId(
  left: BattleHandlerImplementation,
  right: BattleHandlerImplementation,
): number {
  return left.handlerId < right.handlerId
    ? -1
    : left.handlerId > right.handlerId
      ? 1
      : 0;
}

export const BATTLE_MOVE_HANDLERS_B: readonly BattleHandlerImplementation[] =
  [...MOVE_HANDLERS_B].sort(byHandlerId);
