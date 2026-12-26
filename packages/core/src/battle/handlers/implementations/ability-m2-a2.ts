import type { MoveRecord } from '../../../content';
import { STRUGGLE_MOVE_ID, moveTargetsOpponentActive } from '../../move-utils';
import { BATTLE_STAT_KEYS } from '../../stages';
import { usableBenchIndexes } from '../../state';
import type { BattleSideId, Combatant } from '../../types';
import type { BattleHandlerContext } from '../context';
import type {
  FaintHookEvent,
  ModifyDamageHookEvent,
} from '../hooks';
import type { BattleHandlerImplementation } from '../registry';

/** M2-05/06/07 remaining ability handlers for batch ability-a2 (issue #107). */

/** Showdown's Galvanize does not convert these Normal-type moves. */
const GALVANIZE_DOES_NOT_CHANGE: ReadonlySet<string> = new Set([
  'judgment',
  'multi-attack',
  'natural-gift',
  'revelation-dance',
  'techno-blast',
  'terrain-pulse',
  'weather-ball',
]);

/** Attack-stage/volatile snapshots copied by Transform. */
const TRANSFORM_CRIT_VOLATILES: readonly string[] = [
  'focus-energy',
  'dragon-cheer',
  'laser-focus',
];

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
  const active = context.active(side);
  context.activateAbility(
    side,
    `${context.name(active)}'s ${abilityTitle(context, side)}!`,
  );
}

function moveMakesContact(
  source: Combatant,
  move: MoveRecord | undefined,
): boolean {
  if (move === undefined) return false;
  if (!move.flags.includes('contact')) return false;
  if (source.heldItemId === 'protective-pads') return false;
  return true;
}

/** Half-trigger predicate: was above half before this damage, at/below after. */
function crossesHalf(
  amount: number,
  remainingHp: number,
  maxHp: number,
): boolean {
  if (remainingHp <= 0) return false;
  if (remainingHp * 2 > maxHp) return false;
  return (remainingHp + amount) * 2 > maxHp;
}

/** Applies an aura's power modifier once per damage calculation. */
function applyAuraBoost(
  event: ModifyDamageHookEvent,
  normalMultiplier: number,
  brokenMultiplier: number,
): void {
  if (event.damage.auraApplied) return;
  event.damage.auraApplied = true;
  const multiplier = event.flags.auraBroken
    ? brokenMultiplier
    : normalMultiplier;
  event.damage.power = Math.floor(event.damage.power * multiplier);
}

function blocksStatDrops(
  context: BattleHandlerContext,
  event: {
    readonly sourceSide?: BattleSideId;
    boosts: Partial<Record<(typeof BATTLE_STAT_KEYS)[number], number>>;
  },
  stats: readonly (typeof BATTLE_STAT_KEYS)[number][],
): void {
  if (event.sourceSide === context.side) return;
  let blocked = false;
  for (const stat of stats) {
    const delta = event.boosts[stat];
    if (delta === undefined || delta >= 0) continue;
    delete event.boosts[stat];
    blocked = true;
  }
  if (blocked) announce(context);
}

export const BATTLE_ABILITY_HANDLERS_M2_A2: readonly BattleHandlerImplementation[] = [
  {
    kind: 'ability',
    handlerId: 'earth-eater',
    hooks: {
      'move-immunity': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.side === context.side) return;
        if (event.current.modifiers.type !== 'ground') return;
        event.immune = true;
        event.silent = true;
        announce(context);
        const active = context.active(context.side);
        context.applyHeal(
          context.side,
          Math.max(1, Math.floor(active.maxHp / 4)),
          { source: 'ability' },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'electric-surge',
    hooks: {
      'switch-in': (context) => {
        announce(context);
        context.setTerrain('electric');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'electromorphosis',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        if (!isUsable(context.active(context.side))) return;
        context.setVolatile(context.side, {
          id: 'charge',
          handlerId: 'charge',
          sourceSide: context.side,
          sourceMoveId: 'charge',
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'emergency-exit',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source === 'hazard' || event.source === 'confusion') return;
        if (!crossesHalf(event.amount, event.remainingHp, event.maxHp)) {
          return;
        }
        const holder = context.active(context.side);
        if (!isUsable(holder)) return;
        if (usableBenchIndexes(context.state, context.side).length === 0) {
          return;
        }
        announce(context);
        context.requestSwitchOut(context.side);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'fairy-aura',
    hooks: {
      'switch-in': (context) => announce(context),
      'modify-damage': (_context, event) => {
        if (event.current.modifiers.category === 'status') return;
        if (event.current.modifiers.type !== 'fairy') return;
        if (event.attacker === event.defender) return;
        applyAuraBoost(event, 5448 / 4096, 3072 / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'filter',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.modifiers.category === 'status') return;
        if (event.damage.typeEffectiveness <= 1) return;
        event.damage.finalMultiplier *= 0.75;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'flare-boost',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.attacker.status !== 'brn') return;
        if (event.current.modifiers.category !== 'special') return;
        event.damage.power = Math.floor(event.damage.power * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'flash-fire',
    hooks: {
      'move-immunity': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.side === context.side) return;
        if (event.current.modifiers.type !== 'fire') return;
        event.immune = true;
        event.silent = true;
        announce(context);
        context.setVolatile(context.side, { id: 'flash-fire' });
      },
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.type !== 'fire') return;
        const attacker = context.active(context.side);
        if (
          !attacker.volatiles.some((volatile) => volatile.id === 'flash-fire')
        ) {
          return;
        }
        event.damage.attack = Math.floor(event.damage.attack * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'frisk',
    hooks: {
      'switch-in': (context) => {
        const target = context.active(context.opponent(context.side));
        if (!isUsable(target)) return;
        if (target.heldItemId === null) return;
        const item = context.content.items[target.heldItemId];
        if (item === undefined) return;
        context.message(`${context.name(target)} is holding ${item.name}!`);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'full-metal-body',
    hooks: {
      'stat-stage': (context, event) => {
        blocksStatDrops(context, event, BATTLE_STAT_KEYS);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'fur-coat',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        const modifiers = event.current.modifiers;
        const defenseStat =
          modifiers.defensiveStat ??
          (modifiers.category === 'physical' ? 'def' : 'spd');
        if (defenseStat !== 'def') return;
        event.damage.defense = Math.floor(event.damage.defense * 2);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'galvanize',
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.type !== 'normal') return;
        if (GALVANIZE_DOES_NOT_CHANGE.has(event.move.id)) return;
        event.modifiers.type = 'electric';
      },
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.move.type !== 'normal') return;
        if (event.current.modifiers.type !== 'electric') return;
        if (GALVANIZE_DOES_NOT_CHANGE.has(event.move.id)) return;
        event.damage.power = Math.floor((event.damage.power * 4915) / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'good-as-gold',
    hooks: {
      'move-immunity': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.side === context.side) return;
        if (event.current.modifiers.category !== 'status') return;
        event.immune = true;
        event.silent = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'gooey',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const source = context.active(event.sourceSide);
        if (!isUsable(source)) return;
        const move = event.move ?? event.current?.move;
        if (!moveMakesContact(source, move)) return;
        announce(context);
        context.changeStages(event.sourceSide, { spe: -1 }, {
          sourceSide: context.side,
        });
      },
      'faint': (context, event) => {
        if (event.source !== 'move') return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const source = context.active(event.sourceSide);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, event.move)) return;
        announce(context);
        context.changeStages(event.sourceSide, { spe: -1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'gorilla-tactics',
    hooks: {
      'check-move-choice': (context, event) => {
        if (event.moveId === STRUGGLE_MOVE_ID) return;
        const active = context.active(context.side);
        if (active.lastMoveId === null) return;
        if (active.lastMoveId === STRUGGLE_MOVE_ID) return;
        if (active.lastMoveId === event.moveId) return;
        event.blocked = true;
      },
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.category !== 'physical') return;
        event.damage.attack = Math.floor(event.damage.attack * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'grass-pelt',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        const modifiers = event.current.modifiers;
        const defenseStat =
          modifiers.defensiveStat ??
          (modifiers.category === 'physical' ? 'def' : 'spd');
        if (defenseStat !== 'def') return;
        if (context.state.field.terrain?.kind !== 'grassy') return;
        event.damage.defense = Math.floor(event.damage.defense * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'grassy-surge',
    hooks: {
      'switch-in': (context) => {
        announce(context);
        context.setTerrain('grassy');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'grim-neigh',
    hooks: {
      'after-faint': (context, event) => {
        if (event.source !== 'move') return;
        if (!isUsable(context.active(context.side))) return;
        context.changeStages(context.side, { spa: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'guard-dog',
    hooks: {
      'stat-stage': (context, event) => {
        if (event.effectId !== 'intimidate') return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const attack = event.boosts.atk;
        if (attack === undefined || attack >= 0) return;
        event.boosts.atk = 1;
      },
      'check-drag-out': (context, event) => {
        if (!isUsable(context.active(context.side))) return;
        event.blocked = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'hadron-engine',
    hooks: {
      'switch-in': (context) => {
        announce(context);
        context.setTerrain('electric');
      },
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.category !== 'special') return;
        if (context.state.field.terrain?.kind !== 'electric') return;
        event.damage.attack = Math.floor(
          (event.damage.attack * 5461) / 4096,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'heatproof',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.modifiers.type !== 'fire') return;
        event.damage.attack = Math.floor(event.damage.attack * 0.5);
      },
      'before-damage': (_context, event) => {
        if (event.source !== 'status') return;
        if (event.target.status !== 'brn') return;
        event.amount = Math.max(1, Math.floor(event.amount / 2));
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'heavy-metal',
    hooks: {
      'modify-weight': (_context, event) => {
        event.weightKg *= 2;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'honey-gather',
    hooks: {
      'after-battle': (context, event) => {
        if (event.side !== 'player') return;
        if (event.combatant.heldItemId !== null) return;
        if (context.rng.nextInt(100) >= 5) return;
        const itemName = context.content.items['honey']?.name ?? 'Honey';
        context.message(`${context.name(event.combatant)} found some ${itemName}!`);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'hydration',
    hooks: {
      'turn-end': (context) => {
        const holder = context.active(context.side);
        if (!isUsable(holder) || holder.status === null) return;
        if (context.effectiveWeather() !== 'rain') return;
        announce(context);
        context.cureStatus(context.side);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'hyper-cutter',
    hooks: {
      'stat-stage': (context, event) => {
        blocksStatDrops(context, event, ['atk']);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'ice-body',
    hooks: {
      'turn-end': (context) => {
        const holder = context.active(context.side);
        if (!isUsable(holder)) return;
        if (context.effectiveWeather() !== 'snow') return;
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
    handlerId: 'ice-scales',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.modifiers.category !== 'special') return;
        event.damage.finalMultiplier *= 0.5;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'illusion',
    hooks: {
      'switch-in': (context) => {
        const holder = context.active(context.side);
        const sideState = context.state[context.side];
        for (let index = sideState.party.length - 1; index >= 0; index -= 1) {
          if (index === sideState.activeIndex) continue;
          const candidate = sideState.party[index];
          if (candidate === undefined || !isUsable(candidate)) continue;
          holder.display = {
            speciesId: candidate.speciesId,
            formKey: candidate.formKey,
            ...(candidate.nickname === undefined
              ? {}
              : { nickname: candidate.nickname }),
          };
          return;
        }
      },
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const holder = context.active(context.side);
        if (holder.display === null) return;
        holder.display = null;
        context.message(`${context.name(holder)}'s Illusion was broken!`);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'immunity',
    hooks: {
      'switch-in': (context) => {
        const holder = context.active(context.side);
        if (holder.status !== 'psn' && holder.status !== 'tox') return;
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
    handlerId: 'imposter',
    hooks: {
      'switch-in': (context) => {
        const holder = context.active(context.side);
        const target = context.active(context.opponent(context.side));
        if (!isUsable(holder) || !isUsable(target)) return;
        if (holder.transform !== undefined) return;
        if (target.transform !== undefined) return;
        if (target.volatiles.some((volatile) => volatile.id === 'substitute')) {
          return;
        }
        const targetAbility = context.content.abilities[target.abilityId];
        if (
          targetAbility?.handlerId === 'illusion' &&
          target.display !== null
        ) {
          return;
        }
        holder.transform = {
          abilityId: holder.abilityId,
          types: [...holder.types],
          stats: { ...holder.stats },
          statStages: { ...holder.statStages },
          moves: holder.moves.map((slot) => ({ ...slot })),
          weightKg: holder.weightKg,
        };
        holder.abilityId = target.abilityId;
        holder.types = [...target.types];
        holder.stats = { ...target.stats };
        holder.statStages = { ...target.statStages };
        holder.moves = target.moves.map((slot) => {
          const basePp =
            context.content.moves[slot.moveId]?.pp ?? slot.maxPp;
          const pp = Math.min(5, basePp);
          return { moveId: slot.moveId, pp, maxPp: pp };
        });
        holder.weightKg = target.weightKg;
        holder.critStage = target.critStage;
        holder.volatiles = holder.volatiles.filter(
          (volatile) => !TRANSFORM_CRIT_VOLATILES.includes(volatile.id),
        );
        for (const volatile of target.volatiles) {
          if (!TRANSFORM_CRIT_VOLATILES.includes(volatile.id)) continue;
          holder.volatiles.push({ ...volatile });
        }
        holder.display = {
          speciesId: target.speciesId,
          formKey: target.formKey,
          ...(target.nickname === undefined
            ? {}
            : { nickname: target.nickname }),
        };
        context.message(
          `${context.name(holder)} transformed into ${context.name(target)}!`,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'infiltrator',
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (!moveTargetsOpponentActive(event.move)) return;
        event.flags.infiltrates = true;
        event.modifiers.ignoreScreens = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'innards-out',
    hooks: {
      'faint': (context, event: FaintHookEvent) => {
        if (event.source !== 'move') return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const attacker = context.active(event.sourceSide);
        if (!isUsable(attacker)) return;
        const current = context.currentMove;
        const direct =
          current !== null &&
          current.side === event.sourceSide &&
          current.targetSide === context.side &&
          current.hit &&
          !current.hitSubstitute;
        const amount = event.amount + (direct ? current.damageDealt : 0);
        if (amount <= 0) return;
        context.applyDamage(event.sourceSide, amount, {
          source: 'ability',
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'intrepid-sword',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.oncePerBattleAbilityIds.includes('intrepid-sword')) {
          return;
        }
        active.oncePerBattleAbilityIds.push('intrepid-sword');
        announce(context);
        context.changeStages(context.side, { atk: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
];
