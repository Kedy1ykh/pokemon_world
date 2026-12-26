import type { MoveRecord, TypeId } from '../../../content';
import { CANNOT_BE_SUPPRESSED_ABILITY_IDS } from '../../ability-suppression';
import { formBaseKey, formFactsForGender } from '../../forms';
import type { BattleSideId, BattleStatKey, Combatant } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { MoveModifiers } from '../hooks';
import type { BattleHandlerImplementation } from '../registry';
import { moveMakesContact } from './move-helpers';

/** M2-05/06/07 remaining ability handlers for batch ability-b1 (issue #108). */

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

function typeDisplay(type: string): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function typesDisplay(types: readonly string[]): string {
  return types.map(typeDisplay).join('/');
}

function sameTypes(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((type, index) => type === right[index]);
}

/** The species/form types a combatant reverts to outside terrain (Mimicry). */
function baseTypes(
  context: BattleHandlerContext,
  combatant: Combatant,
): TypeId[] {
  const baseKey =
    formBaseKey(context.content.forms, combatant.formKey) ?? combatant.formKey;
  const form = context.content.forms[baseKey];
  if (form === undefined) return [...combatant.types];
  return formFactsForGender(form, combatant.gender).types;
}

/**
 * Writes a persistent Ability change (Mummy, Lingering Aroma). Respects
 * `cantsuppress` abilities and Ability Shield through `canChangeAbility`.
 */
function changeAbility(
  context: BattleHandlerContext,
  side: BattleSideId,
  abilityId: string,
): boolean {
  const target = context.active(side);
  if (!isUsable(target)) return false;
  if (target.abilityId === abilityId) return false;
  if (CANNOT_BE_SUPPRESSED_ABILITY_IDS.has(target.abilityId)) return false;
  if (!context.canChangeAbility(side, abilityId)) return false;
  target.abilityId = abilityId;
  return true;
}

function changeContactAbility(
  context: BattleHandlerContext,
  sourceSide: BattleSideId,
  move: MoveRecord | undefined,
  modifiers: MoveModifiers | undefined,
  abilityId: string,
): void {
  const source = context.active(sourceSide);
  if (!isUsable(source)) return;
  if (!moveMakesContact(source, move, modifiers)) return;
  if (!changeAbility(context, sourceSide, abilityId)) return;
  const abilityName = context.content.abilities[abilityId]?.name ?? abilityId;
  context.message(
    `${context.name(source)}'s ability was changed to ${abilityName}!`,
  );
}

function contactAbilityAfterDamage(
  context: BattleHandlerContext,
  event: {
    readonly source: string;
    readonly amount: number;
    readonly sourceSide?: BattleSideId;
    readonly current?:
      | {
          readonly targetSide: BattleSideId;
          readonly side: BattleSideId;
          readonly move: MoveRecord;
          readonly modifiers: MoveModifiers;
        }
      | undefined;
  },
  abilityId: string,
): void {
  if (event.source !== 'move' || event.amount <= 0) return;
  const current = event.current;
  if (current === undefined) return;
  if (event.sourceSide === undefined || event.sourceSide === context.side) {
    return;
  }
  if (current.targetSide !== context.side) return;
  if (!isUsable(context.active(event.sourceSide))) return;
  changeContactAbility(
    context,
    event.sourceSide,
    current.move,
    current.modifiers,
    abilityId,
  );
}

function contactAbilityOnFaint(
  context: BattleHandlerContext,
  abilityId: string,
): void {
  const current = context.currentMove;
  if (current === null) return;
  if (current.targetSide !== context.side) return;
  if (current.side === context.side) return;
  if (!current.hit) return;
  changeContactAbility(
    context,
    current.side,
    current.move,
    current.modifiers,
    abilityId,
  );
}

/** Iron Barbs' contact damage, applied without letting Magic Guard stop it. */
function ironBarbsDamage(
  context: BattleHandlerContext,
  sourceSide: BattleSideId,
): void {
  const source = context.active(sourceSide);
  if (!isUsable(source)) return;
  context.applyDamage(
    sourceSide,
    Math.max(1, Math.floor(source.maxHp / 8)),
    { source: 'ability', sourceSide: context.side },
  );
}

function activeTerrainTypes(
  context: BattleHandlerContext,
  combatant: Combatant,
): TypeId[] {
  switch (context.state.field.terrain?.kind) {
    case 'electric':
      return ['electric'];
    case 'grassy':
      return ['grass'];
    case 'misty':
      return ['fairy'];
    case 'psychic':
      return ['psychic'];
    default:
      return baseTypes(context, combatant);
  }
}

function applyMimicry(
  context: BattleHandlerContext,
  onSwitchIn: boolean,
): void {
  const active = context.active(context.side);
  if (!isUsable(active)) return;
  const hasTerrain = context.state.field.terrain !== null;
  const marked = context.getVolatile(context.side, 'mimicry') !== undefined;
  const nextTypes = activeTerrainTypes(context, active);
  if (!hasTerrain) {
    // Terrain ended (or never existed): restore the species' base types once.
    if (!onSwitchIn && !marked) return;
    context.removeVolatile(context.side, 'mimicry');
    if (sameTypes(active.types, nextTypes)) return;
    active.types = nextTypes;
    announce(context);
    return;
  }
  context.setVolatile(context.side, { id: 'mimicry' });
  if (sameTypes(active.types, nextTypes)) return;
  active.types = nextTypes;
  context.message(
    `${context.name(active)}'s type changed to ${typesDisplay(nextTypes)}!`,
  );
}

/** Both Mummy and Lingering Aroma react to a contact hit on their holder. */
function contactAbility(
  handlerId: 'mummy' | 'lingering-aroma',
): BattleHandlerImplementation {
  return {
    kind: 'ability',
    handlerId,
    hooks: {
      'after-damage': (context, event) => {
        contactAbilityAfterDamage(context, event, handlerId);
      },
      faint: (context) => {
        contactAbilityOnFaint(context, handlerId);
      },
    },
  };
}

export const BATTLE_ABILITY_HANDLERS_M2_B1: readonly BattleHandlerImplementation[] = [
  contactAbility('lingering-aroma'),
  contactAbility('mummy'),
  {
    kind: 'ability',
    handlerId: 'iron-barbs',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const current = event.current;
        if (current === undefined) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        if (current.targetSide !== context.side) return;
        const source = context.active(event.sourceSide);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, current.move, current.modifiers)) return;
        ironBarbsDamage(context, event.sourceSide);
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
        ironBarbsDamage(context, current.side);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'iron-fist',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (!event.move.flags.includes('punch')) return;
        event.damage.power = Math.floor((event.damage.power * 4915) / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'justified',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const current = event.current;
        if (current === undefined) return;
        if (current.targetSide !== context.side) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        if (current.modifiers.type !== 'dark') return;
        if (!isUsable(context.active(context.side))) return;
        announce(context);
        context.changeStages(context.side, { atk: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'leaf-guard',
    hooks: {
      'check-status': (context, event) => {
        if (context.effectiveWeather() !== 'sun') return;
        event.blocked = true;
        announce(context);
      },
      'check-volatile': (context, event) => {
        if (event.volatile.id !== 'yawn') return;
        if (context.effectiveWeather() !== 'sun') return;
        event.blocked = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'levitate',
    hooks: {
      'check-grounded': (_context, event) => {
        event.grounded = false;
      },
      'move-immunity': (context, event) => {
        if (event.current.targetSide !== context.side) return;
        if (event.current.side === context.side) return;
        if (event.current.modifiers.type !== 'ground') return;
        if (event.immune) return;
        if (context.grounded(context.side)) return;
        event.immune = true;
        event.silent = false;
        event.message = `${context.name(context.active(context.side))}'s ${abilityTitle(context, context.side)}!`;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'libero',
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.move.flags.includes('futuremove')) return;
        const active = context.active(context.side);
        if (
          active.volatiles.some((volatile) => volatile.id === 'libero-used')
        ) {
          return;
        }
        const type = event.current.modifiers.type;
        if (active.types.length === 1 && active.types[0] === type) return;
        active.types = [type];
        context.setVolatile(context.side, { id: 'libero-used' });
        announce(context);
        context.message(
          `${context.name(active)}'s type changed to ${typeDisplay(type)}!`,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'light-metal',
    hooks: {
      'modify-weight': (_context, event) => {
        event.weightKg = Math.trunc(event.weightKg / 2);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'limber',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.status !== 'par') return;
        announce(context);
        context.cureStatus(context.side);
      },
      'check-status': (context, event) => {
        if (event.status !== 'par') return;
        event.blocked = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'liquid-ooze',
    hooks: {
      'modify-heal': (context, event) => {
        if (event.side === context.side) return;
        if (!isUsable(context.active(context.side))) return;
        if (
          event.effectId !== 'drain' &&
          event.effectId !== 'leechseed' &&
          event.effectId !== 'strengthsap'
        ) {
          return;
        }
        if (event.amount <= 0) return;
        const damage = event.amount;
        event.amount = 0;
        if (!isUsable(context.active(event.side))) return;
        context.applyDamage(event.side, damage, {
          source: 'ability',
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'liquid-voice',
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (!event.move.flags.includes('sound')) return;
        event.modifiers.type = 'water';
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'long-reach',
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        event.modifiers.contact = false;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'magic-guard',
    hooks: {
      'before-damage': (context, event) => {
        if (context.side !== event.side) return;
        // Move recoil is Move-effect damage in Showdown and is not prevented.
        if (event.source === 'recoil') return;
        // Direct move damage, and move-effect HP costs (Belly Drum, Substitute)
        // happen while a move is resolving. Everything else is indirect.
        if (
          event.current !== undefined &&
          (event.source === 'move' || event.source === 'other')
        ) {
          return;
        }
        event.amount = 0;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'magician',
    hooks: {
      'move-end': (context, event) => {
        if (context.side !== event.side) return;
        if (event.move.category === 'status') return;
        if (event.move.id === 'fling') return;
        if (event.flags.selfSwitchRequested) return;
        const current = event.current;
        if (current.damageDealt <= 0 || current.hitSubstitute) return;
        const targetSide = current.targetSide;
        if (targetSide === context.side) return;
        const user = context.active(context.side);
        if (!isUsable(user) || user.heldItemId !== null) return;
        const target = context.active(targetSide);
        if (!isUsable(target) || target.heldItemId === null) return;
        if (context.hasAbility(targetSide, 'sticky-hold')) return;
        if (!context.canTakeItem(targetSide, context.side)) return;
        const itemId = target.heldItemId;
        target.heldItemId = null;
        user.heldItemId = itemId;
        const itemName = context.content.items[itemId]?.name ?? itemId;
        context.message(
          `${context.name(user)} stole ${context.name(target)}'s ${itemName}!`,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'magma-armor',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.status !== 'frz') return;
        announce(context);
        context.cureStatus(context.side);
      },
      'check-status': (context, event) => {
        if (event.status !== 'frz') return;
        event.blocked = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'magnet-pull',
    hooks: {
      'check-trap': (context, event) => {
        if (context.side === event.side) return;
        if (!isUsable(context.active(context.side))) return;
        if (!event.combatant.types.includes('steel')) return;
        event.trapped = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'marvel-scale',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.defender.status === null) return;
        const usesDefense =
          (event.current.modifiers.defensiveStat ??
            (event.current.modifiers.category === 'physical' ? 'def' : 'spd')) ===
          'def';
        if (!usesDefense) return;
        event.damage.defense = Math.floor(event.damage.defense * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'mega-launcher',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (!event.move.flags.includes('pulse')) return;
        event.damage.power = Math.floor(event.damage.power * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'merciless',
    hooks: {
      'modify-crit': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.defender.status !== 'psn' && event.defender.status !== 'tox') {
          return;
        }
        event.critStage = Math.max(event.critStage, 3);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'mimicry',
    switchInPriority: -1,
    hooks: {
      'switch-in': (context) => applyMimicry(context, true),
      'field-set': (context, event) => {
        if (event.field !== 'terrain') return;
        applyMimicry(context, false);
      },
      'turn-end': (context) => {
        if (context.state.field.terrain !== null) return;
        applyMimicry(context, false);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'minds-eye',
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        event.modifiers.ignoreDefenderEvasion = true;
        const type = event.current.modifiers.type;
        if (type === 'normal' || type === 'fighting') {
          event.modifiers.ignoreTypeImmunity = true;
        }
      },
      'stat-stage': (context, event) => {
        if (event.sourceSide === context.side) return;
        const accuracy = event.boosts.accuracy;
        if (accuracy === undefined || accuracy >= 0) return;
        delete event.boosts.accuracy;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'misty-surge',
    hooks: {
      'switch-in': (context) => {
        announce(context);
        context.setTerrain('misty');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'mold-breaker',
    hooks: {
      'switch-in': (context) => announce(context),
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        context.suppressTargetAbility();
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'motor-drive',
    hooks: {
      'move-immunity': (context, event) => {
        if (event.current.targetSide !== context.side) return;
        if (event.current.side === context.side) return;
        if (event.current.modifiers.type !== 'electric') return;
        event.immune = true;
        event.silent = true;
        announce(context);
        context.changeStages(context.side, { spe: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'moxie',
    hooks: {
      'after-faint': (context, event) => {
        if (event.source !== 'move') return;
        if (!isUsable(context.active(context.side))) return;
        announce(context);
        context.changeStages(context.side, { atk: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'multiscale',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.defender.hp < event.defender.maxHp) return;
        event.damage.finalMultiplier *= 0.5;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'multitype',
    hooks: {
      'check-ability-change': (context, event) => {
        if (event.side !== context.side) return;
        event.blocked = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'mycelium-might',
    hooks: {
      'modify-priority': (_context, event) => {
        if (event.move.category !== 'status') return;
        event.priority -= 0.1;
      },
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.move.category !== 'status') return;
        context.suppressTargetAbility();
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'neutralizing-gas',
    suppressesAbilities: true,
    switchInPriority: 2,
    hooks: {
      'switch-in': (context) => announce(context),
    },
  },
  {
    kind: 'ability',
    handlerId: 'no-guard',
    hooks: {
      'move-start': (context, event) => {
        if (
          event.current.side !== context.side &&
          event.current.targetSide !== context.side
        ) {
          return;
        }
        event.modifiers.ignoreAccuracy = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'oblivious',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        const hasAttract = active.volatiles.some(
          (volatile) => volatile.id === 'attract',
        );
        const hasTaunt = active.volatiles.some(
          (volatile) => volatile.id === 'taunt',
        );
        if (!hasAttract && !hasTaunt) return;
        announce(context);
        context.removeVolatile(context.side, 'attract');
        context.removeVolatile(context.side, 'taunt');
      },
      'check-volatile': (context, event) => {
        if (event.volatile.id !== 'attract' && event.volatile.id !== 'taunt') {
          return;
        }
        event.blocked = true;
        announce(context);
      },
      'move-immunity': (context, event) => {
        if (event.current.targetSide !== context.side) return;
        if (event.current.side === context.side) return;
        if (
          event.move.id !== 'attract' &&
          event.move.id !== 'captivate' &&
          event.move.id !== 'taunt'
        ) {
          return;
        }
        if (event.immune) return;
        event.immune = true;
        event.silent = false;
        event.message = `${context.name(context.active(context.side))}'s ${abilityTitle(context, context.side)}!`;
      },
      'stat-stage': (context, event) => {
        if (event.effectId !== 'intimidate') return;
        const attack = event.boosts.atk;
        if (attack === undefined || attack >= 0) return;
        delete event.boosts.atk;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'opportunist',
    hooks: {
      'after-stat-stage-observed': (context, event) => {
        if (event.side !== context.side) return;
        if (event.targetSide === context.side) return;
        if (event.delta <= 0) return;
        if (event.effectId === 'opportunist') return;
        if (!isUsable(context.active(context.side))) return;
        const boosts: Partial<Record<BattleStatKey, number>> = {};
        boosts[event.stat] = event.delta;
        announce(context);
        context.changeStages(context.side, boosts, {
          sourceSide: context.side,
          effectId: 'opportunist',
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'orichalcum-pulse',
    hooks: {
      'switch-in': (context) => {
        announce(context);
        context.setWeather('sun');
      },
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (context.effectiveWeather() !== 'sun') return;
        if (event.current.modifiers.category !== 'physical') return;
        event.damage.attack = Math.floor((event.damage.attack * 5461) / 4096);
      },
    },
  },
];
