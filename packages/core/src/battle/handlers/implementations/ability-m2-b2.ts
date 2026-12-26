import type { TypeId } from '../../../content';
import type { BattleSideId, Combatant } from '../../types';
import { moveTargetsOpponentActive } from '../../move-utils';
import { statStageMultiplier } from '../../stages';
import type { BattleHandlerContext } from '../context';
import type { MoveStartHookEvent } from '../hooks';
import type { BattleHandlerImplementation } from '../registry';
import { confuseTarget, moveMakesContact } from './move-helpers';

/** M2-05/06/07 remaining ability handlers for batch ability-b2 (issue #108). */

/** Gen IX `onModifyType` exceptions shared by Refrigerate. */
const MOVES_REFRIGERATE_DOES_NOT_CHANGE: ReadonlySet<string> = new Set([
  'judgment',
  'multi-attack',
  'natural-gift',
  'revelation-dance',
  'techno-blast',
  'terrain-pulse',
  'weather-ball',
]);

/** Moves whose Showdown data sets `hasCrashDamage` (Reckless boost). */
const CRASH_DAMAGE_MOVE_IDS: ReadonlySet<string> = new Set([
  'axe-kick',
  'high-jump-kick',
  'jump-kick',
  'supercell-slam',
]);

/** Gen IX `onFoeTryMove` exceptions for moves whose target is `all`. */
const PRIORITY_BLOCK_ALL_TARGET_EXCEPTIONS: ReadonlySet<string> = new Set([
  'flower-shield',
  'perish-song',
  'rototiller',
]);

/** The three Paradox "best stat" boosts use this fixed tie-break order. */
const PARADOX_BEST_STAT_ORDER = ['atk', 'def', 'spa', 'spd', 'spe'] as const;
type ParadoxBestStat = (typeof PARADOX_BEST_STAT_ORDER)[number];

/** Memory items that RKS System maps to a type. */
const MEMORY_TYPES: Readonly<Record<string, TypeId>> = {
  'bug-memory': 'bug',
  'dark-memory': 'dark',
  'dragon-memory': 'dragon',
  'electric-memory': 'electric',
  'fairy-memory': 'fairy',
  'fighting-memory': 'fighting',
  'fire-memory': 'fire',
  'flying-memory': 'flying',
  'ghost-memory': 'ghost',
  'grass-memory': 'grass',
  'ground-memory': 'ground',
  'ice-memory': 'ice',
  'normal-memory': 'normal',
  'poison-memory': 'poison',
  'psychic-memory': 'psychic',
  'rock-memory': 'rock',
  'steel-memory': 'steel',
  'water-memory': 'water',
};

/** Type-resist Berries that Ripen weakens a second time. */
const RESIST_BERRY_TYPES: Readonly<Record<string, TypeId>> = {
  'babiri-berry': 'steel',
  'charti-berry': 'rock',
  'chilan-berry': 'normal',
  'chople-berry': 'fighting',
  'coba-berry': 'flying',
  'colbur-berry': 'dark',
  'haban-berry': 'dragon',
  'kasib-berry': 'ghost',
  'kebia-berry': 'poison',
  'occa-berry': 'fire',
  'passho-berry': 'water',
  'payapa-berry': 'psychic',
  'rindo-berry': 'grass',
  'roseli-berry': 'fairy',
  'shuca-berry': 'ground',
  'tanga-berry': 'bug',
  'wacan-berry': 'electric',
  'yache-berry': 'ice',
};

/** Moves that eat a held Berry as part of their own effect. */
const BERRY_EATING_MOVE_IDS: ReadonlySet<string> = new Set([
  'bug-bite',
  'pluck',
  'stuff-cheeks',
  'teatime',
]);

function isUsable(combatant: Combatant): boolean {
  return !combatant.fainted && combatant.hp > 0;
}

function abilityTitle(
  context: BattleHandlerContext,
  side: BattleSideId,
): string {
  const active = context.active(side);
  return context.content.abilities[active.abilityId]?.name ?? active.abilityId;
}

function announce(
  context: BattleHandlerContext,
  side: BattleSideId = context.side,
): void {
  context.activateAbility(
    side,
    `${context.name(context.active(side))}'s ${abilityTitle(context, side)}!`,
  );
}

/** Weather residual damage immunity shared by Overcoat and Sand Force. */
function blocksWeatherDamage(
  context: BattleHandlerContext,
  event: { readonly source: string; amount: number },
): void {
  if (event.source !== 'weather') return;
  if (!isUsable(context.active(context.side))) return;
  event.amount = 0;
}

const WEATHER_IMMUNITY_HOOKS = {
  'before-damage': (
    context: BattleHandlerContext,
    event: { readonly source: string; amount: number },
  ) => blocksWeatherDamage(context, event),
} as const;

/** Queenly Majesty's `onFoeTryMove`: block positive-priority target moves. */
function blocksPriorityMove(
  context: BattleHandlerContext,
  event: MoveStartHookEvent,
): boolean {
  if (context.side !== event.current.targetSide) return false;
  if (event.current.side === context.side) return false;
  const move = event.move;
  if (move.target === 'foe-side') return false;
  if (
    move.target === 'all' &&
    !PRIORITY_BLOCK_ALL_TARGET_EXCEPTIONS.has(move.id)
  ) {
    return false;
  }
  if (move.target !== 'all' && !moveTargetsOpponentActive(move)) return false;
  return Math.floor(event.modifiers.priority) > 0;
}

function isBerryId(itemId: string | null): itemId is string {
  return itemId !== null && itemId.endsWith('-berry');
}

function paradoxBestStatIndex(combatant: Combatant): number {
  let bestIndex = 0;
  let bestValue = 0;
  for (let index = 0; index < PARADOX_BEST_STAT_ORDER.length; index += 1) {
    const stat = PARADOX_BEST_STAT_ORDER[index]!;
    const value = Math.floor(
      combatant.stats[stat] * statStageMultiplier(combatant.statStages[stat]),
    );
    if (value > bestValue) {
      bestIndex = index;
      bestValue = value;
    }
  }
  return bestIndex;
}

function paradoxBestStat(
  context: BattleHandlerContext,
  volatileId: string,
): ParadoxBestStat | undefined {
  const volatile = context.getVolatile(context.side, volatileId);
  if (volatile === undefined) return undefined;
  let index = volatile.data;
  if (
    index === undefined ||
    index < 0 ||
    index >= PARADOX_BEST_STAT_ORDER.length
  ) {
    index = paradoxBestStatIndex(context.active(context.side));
    context.setVolatile(context.side, { ...volatile, data: index });
  }
  return PARADOX_BEST_STAT_ORDER[index];
}

/** Protosynthesis and Quark Drive share the same "best stat" boost. */
function paradoxAbility(args: {
  handlerId: 'protosynthesis' | 'quark-drive';
  volatileId: string;
  field: 'weather' | 'terrain';
  isActive: (context: BattleHandlerContext) => boolean;
}): BattleHandlerImplementation {
  const { handlerId, volatileId, field, isActive } = args;
  const fromBooster = (sourceMoveId: string | undefined): boolean =>
    sourceMoveId === 'booster-energy';
  const activate = (context: BattleHandlerContext): void => {
    const active = context.active(context.side);
    if (!isUsable(active)) return;
    const existing = context.getVolatile(context.side, volatileId);
    if (existing !== undefined) {
      if (existing.data === undefined) {
        context.setVolatile(context.side, {
          ...existing,
          data: paradoxBestStatIndex(active),
        });
      }
      return;
    }
    context.setVolatile(context.side, {
      id: volatileId,
      data: paradoxBestStatIndex(active),
      sourceSide: context.side,
      sourceMoveId: handlerId,
    });
    announce(context);
  };
  const deactivate = (context: BattleHandlerContext): void => {
    const existing = context.getVolatile(context.side, volatileId);
    if (existing === undefined) return;
    if (fromBooster(existing.sourceMoveId)) return;
    context.removeVolatile(context.side, volatileId);
  };
  const sync = (context: BattleHandlerContext): void => {
    if (isActive(context)) activate(context);
    else deactivate(context);
  };
  return {
    kind: 'ability',
    handlerId,
    switchInPriority: -2,
    hooks: {
      'switch-in': (context) => sync(context),
      'field-set': (context, event) => {
        if (event.field !== field) return;
        sync(context);
      },
      'turn-start': (context) => {
        sync(context);
        const volatile = context.getVolatile(context.side, volatileId);
        if (volatile !== undefined && volatile.data === undefined) {
          context.setVolatile(context.side, {
            ...volatile,
            data: paradoxBestStatIndex(context.active(context.side)),
          });
        }
      },
      'turn-end': (context) => {
        if (!isActive(context)) deactivate(context);
      },
      'modify-damage': (context, event) => {
        const best = paradoxBestStat(context, volatileId);
        if (best === undefined) return;
        const category = event.current.modifiers.category;
        if (context.side === event.current.side) {
          if (
            (best === 'atk' && category === 'physical') ||
            (best === 'spa' && category === 'special')
          ) {
            event.damage.attack = Math.floor(
              (event.damage.attack * 5325) / 4096,
            );
          }
          return;
        }
        if (context.side === event.current.targetSide) {
          if (
            (best === 'def' && category === 'physical') ||
            (best === 'spd' && category === 'special')
          ) {
            event.damage.defense = Math.floor(
              (event.damage.defense * 5325) / 4096,
            );
          }
        }
      },
      'modify-speed': (context, event) => {
        if (paradoxBestStat(context, volatileId) !== 'spe') return;
        event.speed = Math.floor(event.speed * 1.5);
      },
    },
  };
}

function syncRksSystem(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (!isUsable(active)) return;
  const type =
    active.heldItemId === null
      ? 'normal'
      : (MEMORY_TYPES[active.heldItemId] ?? 'normal');
  if (active.types.length === 1 && active.types[0] === type) return;
  active.types = [type];
}

function ripenHealApplies(context: BattleHandlerContext): boolean {
  const active = context.active(context.side);
  if (isBerryId(active.heldItemId)) return true;
  const current = context.currentMove;
  return current !== null && BERRY_EATING_MOVE_IDS.has(current.move.id);
}

function ripenBoostApplies(
  context: BattleHandlerContext,
  effectId: string | undefined,
): boolean {
  if (effectId !== undefined) return isBerryId(effectId);
  const current = context.currentMove;
  return current !== null && BERRY_EATING_MOVE_IDS.has(current.move.id);
}

export const BATTLE_ABILITY_HANDLERS_M2_B2: readonly BattleHandlerImplementation[] = [
  {
    kind: 'ability',
    handlerId: 'overcoat',
    hooks: {
      ...WEATHER_IMMUNITY_HOOKS,
      'move-immunity': (context, event) => {
        if (event.current.targetSide !== context.side) return;
        if (event.current.side === context.side) return;
        if (!event.move.flags.includes('powder')) return;
        if (event.immune) return;
        event.immune = true;
        event.silent = false;
        event.message = `${context.name(context.active(context.side))}'s ${abilityTitle(context, context.side)}!`;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'pastel-veil',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.status !== 'psn' && active.status !== 'tox') return;
        announce(context);
        context.cureStatus(context.side);
      },
      'check-status': (context, event) => {
        if (event.status !== 'psn' && event.status !== 'tox') return;
        event.blocked = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sand-spit',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        if (event.current?.targetSide !== context.side) return;
        if (!isUsable(context.active(context.side))) return;
        context.setWeather('sandstorm');
      },
      faint: (context) => {
        const current = context.currentMove;
        if (current === null) return;
        if (current.targetSide !== context.side) return;
        if (current.side === context.side) return;
        if (!current.hit) return;
        context.setWeather('sandstorm');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sand-force',
    hooks: {
      ...WEATHER_IMMUNITY_HOOKS,
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (context.effectiveWeather() !== 'sandstorm') return;
        const type = event.current.modifiers.type;
        if (type !== 'rock' && type !== 'ground' && type !== 'steel') return;
        event.damage.power = Math.floor((event.damage.power * 5325) / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sand-stream',
    hooks: {
      'switch-in': (context) => {
        announce(context);
        context.setWeather('sandstorm');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'rain-dish',
    hooks: {
      'turn-end': (context) => {
        const holder = context.active(context.side);
        if (!isUsable(holder)) return;
        if (context.effectiveWeather() !== 'rain') return;
        context.applyHeal(
          context.side,
          Math.max(1, Math.floor(holder.maxHp / 16)),
          { source: 'ability' },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'psychic-surge',
    hooks: {
      'switch-in': (context) => {
        announce(context);
        context.setTerrain('psychic');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'poison-heal',
    hooks: {
      'before-damage': (context, event) => {
        if (event.source !== 'status') return;
        const holder = context.active(context.side);
        if (!isUsable(holder)) return;
        if (holder.status !== 'psn' && holder.status !== 'tox') return;
        context.applyHeal(
          context.side,
          Math.max(1, Math.floor(holder.maxHp / 8)),
          { source: 'ability' },
        );
        event.amount = 0;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'rough-skin',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const sourceSide = event.sourceSide;
        if (sourceSide === undefined || sourceSide === context.side) return;
        if (event.current?.targetSide !== context.side) return;
        const source = context.active(sourceSide);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, event.move, event.current?.modifiers)) {
          return;
        }
        context.applyDamage(
          sourceSide,
          Math.max(1, Math.floor(source.maxHp / 8)),
          { source: 'ability', sourceSide: context.side },
        );
      },
      faint: (context) => {
        const current = context.currentMove;
        if (current === null) return;
        if (current.targetSide !== context.side) return;
        if (current.side === context.side) return;
        if (!current.hit) return;
        const source = context.active(current.side);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, current.move, current.modifiers)) return;
        context.applyDamage(
          current.side,
          Math.max(1, Math.floor(source.maxHp / 8)),
          { source: 'ability', sourceSide: context.side },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'perish-body',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const sourceSide = event.sourceSide;
        if (sourceSide === undefined || sourceSide === context.side) return;
        if (event.current?.targetSide !== context.side) return;
        const source = context.active(sourceSide);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, event.move, event.current?.modifiers)) {
          return;
        }
        if (source.volatiles.some((volatile) => volatile.id === 'perish-song')) {
          return;
        }
        announce(context);
        for (const side of [sourceSide, context.side] as const) {
          context.setVolatile(side, {
            id: 'perish-song',
            handlerId: 'perish-song',
            sourceSide: context.side,
            sourceMoveId: 'perish-body',
            turnsRemaining: 4,
          });
        }
      },
      faint: (context) => {
        const current = context.currentMove;
        if (current === null) return;
        if (current.targetSide !== context.side) return;
        if (current.side === context.side) return;
        if (!current.hit) return;
        const source = context.active(current.side);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, current.move, current.modifiers)) return;
        if (source.volatiles.some((volatile) => volatile.id === 'perish-song')) {
          return;
        }
        announce(context);
        for (const side of [current.side, context.side] as const) {
          context.setVolatile(side, {
            id: 'perish-song',
            handlerId: 'perish-song',
            sourceSide: context.side,
            sourceMoveId: 'perish-body',
            turnsRemaining: 4,
          });
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'pickpocket',
    hooks: {
      'move-observed': (context, event) => {
        if (event.side !== context.side) return;
        if (event.flags.suppressSecondary && event.flags.hasSecondary) return;
        const current = event.current;
        if (!current.hit || current.damageDealt <= 0) return;
        const attackerSide = current.side;
        if (attackerSide === context.side) return;
        const holder = context.active(context.side);
        const attacker = context.active(attackerSide);
        if (!isUsable(holder) || !isUsable(attacker)) return;
        if (!moveMakesContact(attacker, event.move, current.modifiers)) return;
        if (event.flags.selfSwitchRequested || event.flags.forceTargetSwitch) {
          return;
        }
        if (holder.heldItemId !== null) return;
        if (attacker.heldItemId === null) return;
        if (context.hasAbility(attackerSide, 'sticky-hold')) return;
        if (!context.canTakeItem(attackerSide, context.side)) return;
        const itemId = attacker.heldItemId;
        attacker.heldItemId = null;
        holder.heldItemId = itemId;
        const itemName = context.content.items[itemId]?.name ?? itemId;
        context.message(
          `${context.name(holder)} stole ${context.name(attacker)}'s ${itemName}!`,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'poison-point',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const sourceSide = event.sourceSide;
        if (sourceSide === undefined || sourceSide === context.side) return;
        if (event.current?.targetSide !== context.side) return;
        const source = context.active(sourceSide);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, event.move, event.current?.modifiers)) {
          return;
        }
        if (context.rng.nextInt(100) >= 30) return;
        announce(context);
        context.applyStatus(sourceSide, 'psn', {
          sourceSide: context.side,
        });
      },
      faint: (context) => {
        const current = context.currentMove;
        if (current === null) return;
        if (current.targetSide !== context.side) return;
        if (current.side === context.side) return;
        if (!current.hit) return;
        const source = context.active(current.side);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, current.move, current.modifiers)) return;
        if (context.rng.nextInt(100) >= 30) return;
        announce(context);
        context.applyStatus(current.side, 'psn', {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'poison-touch',
    hooks: {
      'move-end': (context, event) => {
        const current = event.current;
        if (context.side !== current.side) return;
        if (!current.hit || current.damageDealt <= 0) return;
        const targetSide = current.targetSide;
        if (targetSide === context.side) return;
        const attacker = context.active(context.side);
        const target = context.active(targetSide);
        if (!isUsable(attacker) || !isUsable(target)) return;
        if (!moveMakesContact(attacker, event.move, current.modifiers)) return;
        if (target.status !== null) return;
        if (context.hasAbility(targetSide, 'shield-dust')) return;
        if (target.heldItemId === 'covert-cloak') return;
        if (context.rng.nextInt(100) >= 30) return;
        announce(context);
        context.applyStatus(targetSide, 'psn', {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'rattled',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const sourceSide = event.sourceSide;
        if (sourceSide === undefined || sourceSide === context.side) return;
        if (event.current?.targetSide !== context.side) return;
        const type = event.current?.modifiers.type ?? event.move?.type;
        if (type !== 'bug' && type !== 'dark' && type !== 'ghost') return;
        announce(context);
        context.changeStages(context.side, { spe: 1 }, {
          sourceSide: context.side,
        });
      },
      'stat-stage': (context, event) => {
        if (event.effectId !== 'intimidate') return;
        if (event.sourceSide === context.side) return;
        const attack = event.boosts.atk;
        if (attack === undefined || attack >= 0) return;
        context.setVolatile(context.side, { id: 'rattled-pending' });
      },
      'after-stat-stage': (context, event) => {
        if (event.stat !== 'atk' || event.delta >= 0) return;
        if (
          context.getVolatile(context.side, 'rattled-pending') === undefined
        ) {
          return;
        }
        context.removeVolatile(context.side, 'rattled-pending');
        announce(context);
        context.changeStages(context.side, { spe: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'prism-armor',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.damage.typeEffectiveness <= 1) return;
        event.damage.finalMultiplier *= 0.75;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'pure-power',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.category !== 'physical') return;
        event.damage.attack = Math.floor(event.damage.attack * 2);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'punk-rock',
    hooks: {
      'modify-damage': (context, event) => {
        if (!event.move.flags.includes('sound')) return;
        if (context.side === event.current.side) {
          event.damage.power = Math.floor(
            (event.damage.power * 5325) / 4096,
          );
        } else if (context.side === event.current.targetSide) {
          event.damage.finalMultiplier *= 0.5;
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'reckless',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (
          event.move.effect.kind !== 'recoil' &&
          !CRASH_DAMAGE_MOVE_IDS.has(event.move.id)
        ) {
          return;
        }
        event.damage.power = Math.floor((event.damage.power * 4915) / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'refrigerate',
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.type !== 'normal') return;
        if (MOVES_REFRIGERATE_DOES_NOT_CHANGE.has(event.move.id)) return;
        event.modifiers.type = 'ice';
      },
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.move.type !== 'normal') return;
        if (event.current.modifiers.type !== 'ice') return;
        if (MOVES_REFRIGERATE_DOES_NOT_CHANGE.has(event.move.id)) return;
        event.damage.power = Math.floor((event.damage.power * 4915) / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'rivalry',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (
          event.attacker.gender === 'genderless' ||
          event.defender.gender === 'genderless'
        ) {
          return;
        }
        const multiplier = event.attacker.gender === event.defender.gender
          ? 1.25
          : 0.75;
        event.damage.power = Math.floor(event.damage.power * multiplier);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'rocky-payload',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.type !== 'rock') return;
        event.damage.power = Math.floor(event.damage.power * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'purifying-salt',
    hooks: {
      'check-status': (context, event) => {
        event.blocked = true;
        announce(context);
      },
      'check-volatile': (context, event) => {
        if (event.volatile.id !== 'yawn') return;
        event.blocked = true;
        announce(context);
      },
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.modifiers.type !== 'ghost') return;
        event.damage.finalMultiplier *= 0.5;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'prankster',
    hooks: {
      'modify-priority': (context, event) => {
        if (context.side !== event.side) return;
        if (event.move.category !== 'status') return;
        event.priority += 1;
      },
      'move-immunity': (context, event) => {
        if (event.current.side !== context.side) return;
        if (event.move.category !== 'status') return;
        if (event.current.targetSide === context.side) return;
        if (event.immune) return;
        const target = context.active(event.current.targetSide);
        if (!target.types.includes('dark')) return;
        event.immune = true;
        event.silent = false;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'queenly-majesty',
    hooks: {
      'move-start': (context, event) => {
        if (event.flags.preventMove) return;
        if (!blocksPriorityMove(context, event)) return;
        event.modifiers.fail = true;
        event.modifiers.failMessage = `${context.name(context.active(context.side))}'s ${abilityTitle(context, context.side)}!`;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'quick-draw',
    hooks: {
      'modify-priority': (context, event) => {
        if (context.side !== event.side) return;
        const cached = context.getVolatile(context.side, 'quick-draw');
        if (cached !== undefined) {
          if (cached.data === 1) event.priority += 0.1;
          return;
        }
        if (event.move.category === 'status') return;
        const triggered = context.rng.nextInt(100) < 30;
        context.setVolatile(context.side, {
          id: 'quick-draw',
          data: triggered ? 1 : 0,
        });
        if (!triggered) return;
        announce(context);
        event.priority += 0.1;
      },
      'turn-end': (context) => {
        context.removeVolatile(context.side, 'quick-draw');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'quick-feet',
    hooks: {
      'modify-speed': (_context, event) => {
        if (event.combatant.status === null) return;
        const base = Math.floor(
          event.combatant.stats.spe *
            statStageMultiplier(event.combatant.statStages.spe),
        );
        event.speed = Math.floor(base * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'propeller-tail',
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.move.target === 'scripted') return;
        event.modifiers.tracksTarget = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'poison-puppeteer',
    hooks: {
      'after-status-observed': (context, event) => {
        if (event.side !== context.side) return;
        if (event.status !== 'psn' && event.status !== 'tox') return;
        if (event.sourceMoveId === undefined) return;
        if (!isUsable(context.active(context.side))) return;
        confuseTarget(context, event.targetSide, {
          sourceMoveId: event.sourceMoveId,
        });
      },
    },
  },
  paradoxAbility({
    handlerId: 'protosynthesis',
    volatileId: 'protosynthesis',
    field: 'weather',
    isActive: (context) => context.effectiveWeather() === 'sun',
  }),
  paradoxAbility({
    handlerId: 'quark-drive',
    volatileId: 'quarkdrive',
    field: 'terrain',
    isActive: (context) => context.state.field.terrain?.kind === 'electric',
  }),
  {
    kind: 'ability',
    handlerId: 'ripen',
    hooks: {
      'after-item-consumed': (context, event) => {
        if (event.side !== context.side) return;
        if (!isBerryId(event.itemId)) return;
        announce(context);
      },
      'modify-heal': (context, event) => {
        if (event.side !== context.side) return;
        if (event.source !== 'item') return;
        if (!ripenHealApplies(context)) return;
        event.amount = Math.floor(event.amount * 2);
      },
      'stat-stage': (context, event) => {
        if (event.side !== context.side) return;
        if (!ripenBoostApplies(context, event.effectId)) return;
        for (const stat of [
          'atk',
          'def',
          'spa',
          'spd',
          'spe',
          'accuracy',
          'evasion',
        ] as const) {
          const value = event.boosts[stat];
          if (value !== undefined) event.boosts[stat] = value * 2;
        }
      },
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.hitSubstitute) return;
        const itemId = context.active(context.side).heldItemId;
        if (!isBerryId(itemId)) return;
        const resistType = RESIST_BERRY_TYPES[itemId];
        if (resistType === undefined) return;
        if (event.current.modifiers.type !== resistType) return;
        if (
          itemId !== 'chilan-berry' &&
          event.damage.typeEffectiveness <= 1
        ) {
          return;
        }
        event.damage.finalMultiplier *= 0.5;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'rks-system',
    hooks: {
      'switch-in': (context) => syncRksSystem(context),
      'turn-start': (context) => syncRksSystem(context),
      'move-end': (context) => syncRksSystem(context),
      'move-observed': (context) => syncRksSystem(context),
      'check-ability-change': (context, event) => {
        if (event.side !== context.side) return;
        event.blocked = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'rock-head',
    hooks: {
      'before-damage': (_context, event) => {
        if (event.source !== 'recoil') return;
        if (event.current?.move.id === 'struggle') return;
        event.amount = 0;
      },
    },
  },
];
