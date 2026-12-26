import type { TypeId } from '../../../content';
import { BATTLE_STAT_KEYS } from '../../stages';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import type { BattleStatKey, BattleStatusId } from '../../types';
import { confuseTarget } from './move-helpers';

/**
 * M2-07 held-item handlers for batch item-a1 (issue #110).
 *
 * Behavior follows the frozen Gen IX Showdown oracle in `.scratch`. The
 * handlers only subscribe to the engine's trigger points and mutate the
 * battle through the handler context.
 */

/** Showdown `chainModify([4915, 4096])`: ~1.2x type-boosting items. */
const TYPE_BOOST_MULTIPLIER = 4915 / 4096;
/** Showdown `chainModify([5324, 4096])`: Big Root's ~1.3x healing boost. */
const BIG_ROOT_MULTIPLIER = 5324 / 4096;
/** Showdown `chainModify([3686, 4096])`: Bright Powder's accuracy modifier. */
const BRIGHT_POWDER_MULTIPLIER = 3686 / 4096;

const DIALGA_DEX_NUMBER = 483;
const OHKO_MOVE_IDS: ReadonlySet<string> = new Set([
  'fissure',
  'guillotine',
  'horn-drill',
  'sheer-cold',
]);

function typeLabel(type: TypeId): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function itemDisplayName(
  context: BattleHandlerContext,
  handlerId: string,
): string {
  const heldItemId = context.active(context.side).heldItemId;
  const name =
    heldItemId === null
      ? undefined
      : context.content.items[heldItemId]?.name;
  return name ?? handlerId;
}

/**
 * Showdown's `onTakeItem` protection: an item with a species restriction
 * cannot be taken when either the holder or the taking Pokémon is that
 * species (Adamant Crystal / Dialga; Memories / Silvally; Drives / Genesect).
 */
function withTakeProtection(
  handler: BattleHandlerImplementation,
  dexNumber: number,
): BattleHandlerImplementation {
  return {
    ...handler,
    hooks: {
      ...handler.hooks,
      'check-take-item': (context, event) => {
        const holder = context.active(event.holderSide);
        const source = context.active(event.sourceSide);
        const holderDex =
          context.content.species[holder.speciesId]?.dexNumber;
        const sourceDex =
          context.content.species[source.speciesId]?.dexNumber;
        if (holderDex === dexNumber || sourceDex === dexNumber) {
          event.blocked = true;
        }
      },
    },
  };
}

function typeBoostHandler(
  handlerId: string,
  moveType: TypeId,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.type !== moveType) return;
        event.damage.finalMultiplier *= TYPE_BOOST_MULTIPLIER;
        context.activateItem(
          context.side,
          `The ${itemDisplayName(context, handlerId)} boosted the power of ${typeLabel(moveType)}-type moves!`,
        );
      },
    },
  };
}

/**
 * Adamant Orb and Adamant Crystal boost only a Dialga's Steel- and Dragon-type
 * moves (Showdown checks `user.baseSpecies.num === 483`).
 */
function dialgaBoostHandler(
  handlerId: string,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        const attacker = context.active(context.side);
        if (
          context.content.species[attacker.speciesId]?.dexNumber !==
          DIALGA_DEX_NUMBER
        ) {
          return;
        }
        const type = event.current.modifiers.type;
        if (type !== 'steel' && type !== 'dragon') return;
        event.damage.finalMultiplier *= TYPE_BOOST_MULTIPLIER;
        context.activateItem(
          context.side,
          `The ${itemDisplayName(context, handlerId)} boosted the power of ${typeLabel(type)}-type moves!`,
        );
      },
    },
  };
}

/**
 * Type-resist Berries halve damage from a matching super-effective move and
 * are consumed. Chilan Berry is special: it halves any Normal-type hit instead
 * of requiring a super-effective one.
 */
function damageReductionBerryHandler(
  handlerId: string,
  moveType: TypeId,
  requiresSuperEffective: boolean,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        // A substitute absorbs the hit without exposing the holder.
        if (event.current.hitSubstitute) return;
        if (event.current.modifiers.type !== moveType) return;
        if (requiresSuperEffective && event.damage.typeEffectiveness <= 1) {
          return;
        }
        const active = context.active(context.side);
        context.activateItem(
          context.side,
          `${context.name(active)}'s ${itemDisplayName(context, handlerId)} weakened the damage!`,
        );
        event.damage.finalMultiplier *= 0.5;
        context.consumeHeldItem(context.side);
      },
    },
  };
}

function statusCureMessage(status: BattleStatusId): string {
  switch (status) {
    case 'par':
      return 'cured its paralysis!';
    case 'slp':
      return 'woke it up!';
    case 'frz':
      return 'thawed it out!';
    default:
      return 'cured its status!';
  }
}

/**
 * Cheri, Chesto and Aspear Berries cure their status as soon as it is applied,
 * and also on switch-in when the holder already carries it.
 */
function statusCureBerryHandler(
  handlerId: string,
  status: BattleStatusId,
): BattleHandlerImplementation {
  const tryCure = (context: BattleHandlerContext): void => {
    const active = context.active(context.side);
    if (active.status !== status) return;
    context.activateItem(
      context.side,
      `${context.name(active)}'s ${itemDisplayName(context, handlerId)} ${statusCureMessage(status)}`,
    );
    context.cureStatus(context.side);
    context.consumeHeldItem(context.side);
  };
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'after-status': (context, event) => {
        if (event.status === status) tryCure(context);
      },
      'switch-in': (context) => {
        tryCure(context);
      },
      'turn-end': (context) => {
        tryCure(context);
      },
    },
  };
}

function thresholdBerryReady(context: BattleHandlerContext): boolean {
  const active = context.active(context.side);
  if (active.heldItemId === null || active.hp <= 0) return false;
  if (active.hp * 4 <= active.maxHp) return true;
  if (active.hp * 2 > active.maxHp) return false;
  return active.volatiles.some((volatile) => volatile.id === 'gluttony');
}

/**
 * Aguav Berry restores a third of the holder's maximum HP at 25% HP (50% with
 * Gluttony) and confuses a holder whose nature lowers Sp. Def.
 */
const AGUAV_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'aguav-berry',
  hooks: {
    'after-damage': (context) => {
      if (!thresholdBerryReady(context)) return;
      eatAguavBerry(context);
    },
    'switch-in': (context) => {
      if (!thresholdBerryReady(context)) return;
      eatAguavBerry(context);
    },
    'turn-end': (context) => {
      if (!thresholdBerryReady(context)) return;
      eatAguavBerry(context);
    },
  },
};

function eatAguavBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemDisplayName(context, 'aguav-berry')} restored its health!`,
  );
  context.applyHeal(context.side, Math.max(1, Math.floor(active.maxHp / 3)), {
    source: 'item',
  });
  if (context.content.natures[active.natureId]?.decreasedStat === 'spd') {
    confuseTarget(context, context.side, {
      sourceSide: context.side,
      sourceMoveId: 'aguav-berry',
    });
  }
  context.consumeHeldItem(context.side);
}

/**
 * Apicot Berry raises Sp. Def by one stage at 25% HP (50% with Gluttony).
 */
const APICOT_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'apicot-berry',
  hooks: {
    'after-damage': (context) => {
      if (!thresholdBerryReady(context)) return;
      eatApicotBerry(context);
    },
    'switch-in': (context) => {
      if (!thresholdBerryReady(context)) return;
      eatApicotBerry(context);
    },
    'turn-end': (context) => {
      if (!thresholdBerryReady(context)) return;
      eatApicotBerry(context);
    },
  },
};

function eatApicotBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemDisplayName(context, 'apicot-berry')} raised its Sp. Def!`,
  );
  context.changeStages(
    context.side,
    { spd: 1 },
    { sourceSide: context.side, effectId: 'apicot-berry' },
  );
  context.consumeHeldItem(context.side);
}

/**
 * Absorb Bulb and Cell Battery consume themselves to raise Sp. Atk or Attack
 * by one stage after a matching special attack damages the holder.
 */
function hitTypeBoostHandler(
  handlerId: string,
  moveType: TypeId,
  stat: BattleStatKey,
  statLabel: string,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'after-damage': (context, event) => {
        if (event.side !== context.side) return;
        if (event.source !== 'move' || event.current === undefined) return;
        if (event.current.hitSubstitute) return;
        if (event.current.modifiers.type !== moveType) return;
        const active = context.active(context.side);
        context.activateItem(
          context.side,
          `${context.name(active)}'s ${itemDisplayName(context, handlerId)} raised its ${statLabel}!`,
        );
        context.consumeHeldItem(context.side);
        context.changeStages(
          context.side,
          { [stat]: 1 },
          { sourceSide: context.side, effectId: handlerId },
        );
      },
    },
  };
}

/**
 * Air Balloon lifts its holder off the ground, making it immune to Ground
 * moves and to grounded entry hazards, until a damaging move pops it.
 */
const AIR_BALLOON: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'air-balloon',
  hooks: {
    'check-grounded': (_context, event) => {
      event.grounded = false;
    },
    'move-immunity': (context, event) => {
      if (context.side !== event.current.targetSide) return;
      if (event.current.modifiers.type !== 'ground') return;
      event.immune = true;
    },
    'after-damage': (context, event) => {
      if (event.side !== context.side) return;
      if (event.source !== 'move') return;
      context.activateItem(
        context.side,
        `${context.name(context.active(context.side))}'s ${itemDisplayName(context, 'air-balloon')} popped!`,
      );
      context.consumeHeldItem(context.side);
    },
  },
};

/**
 * Adrenaline Orb consumes itself to raise Speed by one stage when an opposing
 * Intimidate lowers (or would lower) the holder's Attack, unless Speed is
 * already +6 or Attack is already -6 (Showdown's onAfterBoost conditions).
 */
const ADRENALINE_ORB: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'adrenaline-orb',
  hooks: {
    'stat-stage': (context, event) => {
      if (event.effectId !== 'intimidate') return;
      if (event.sourceSide === undefined || event.sourceSide === context.side) {
        return;
      }
      const active = context.active(context.side);
      if (active.statStages.spe >= 6) return;
      if (active.statStages.atk <= -6) return;
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemDisplayName(context, 'adrenaline-orb')} raised its Speed!`,
      );
      context.consumeHeldItem(context.side);
      context.changeStages(
        context.side,
        { spe: 1 },
        { sourceSide: context.side, effectId: 'adrenaline-orb' },
      );
    },
  },
};

/**
 * Blunder Policy rewards an accuracy miss (never an OHKO move's miss) with +2
 * Speed, consuming itself.
 */
const BLUNDER_POLICY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'blunder-policy',
  hooks: {
    'move-end': (context, event) => {
      if (event.side !== context.side) return;
      if (!event.flags.missed) return;
      if (OHKO_MOVE_IDS.has(event.move.id)) return;
      const active = context.active(context.side);
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemDisplayName(context, 'blunder-policy')} raised its Speed!`,
      );
      context.consumeHeldItem(context.side);
      context.changeStages(
        context.side,
        { spe: 2 },
        { sourceSide: context.side, effectId: 'blunder-policy' },
      );
    },
  },
};

/**
 * Booster Energy activates Protosynthesis or Quark Drive on switch-in when
 * their usual field condition is absent, then is consumed.
 */
const BOOSTER_ENERGY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'booster-energy',
  hooks: {
    'switch-in': (context) => {
      const active = context.active(context.side);
      const itemName = itemDisplayName(context, 'booster-energy');
      if (
        active.abilityId === 'protosynthesis' &&
        context.state.field.weather?.kind !== 'sun'
      ) {
        context.activateItem(
          context.side,
          `${context.name(active)}'s ${itemName} activated Protosynthesis!`,
        );
        context.consumeHeldItem(context.side);
        context.setVolatile(context.side, {
          id: 'protosynthesis',
          sourceSide: context.side,
          sourceMoveId: 'booster-energy',
        });
        return;
      }
      if (
        active.abilityId === 'quark-drive' &&
        context.state.field.terrain?.kind !== 'electric'
      ) {
        context.activateItem(
          context.side,
          `${context.name(active)}'s ${itemName} activated Quark Drive!`,
        );
        context.consumeHeldItem(context.side);
        context.setVolatile(context.side, {
          id: 'quarkdrive',
          sourceSide: context.side,
          sourceMoveId: 'booster-energy',
        });
      }
    },
  },
};

/**
 * Bright Powder lowers the accuracy of opposing moves by the Showdown
 * 3686/4096 modifier.
 */
const BRIGHT_POWDER: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'bright-powder',
  hooks: {
    'modify-accuracy': (context, event) => {
      if (context.side !== event.current.targetSide) return;
      event.accuracy *= BRIGHT_POWDER_MULTIPLIER;
      context.activateItem(
        context.side,
        `The ${itemDisplayName(context, 'bright-powder')} reduced the attack's accuracy!`,
      );
    },
  },
};

/**
 * Memory and Drive items only change the type of the matching signature move
 * (Multi-Attack / Techno Blast) in the battle engine.
 */
function moveTypeOverrideHandler(
  handlerId: string,
  moveId: string,
  type: TypeId,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.move.id !== moveId) return;
        event.modifiers.type = type;
      },
    },
  };
}

/**
 * Black Sludge heals Poison-type holders by 1/16 of their maximum HP each
 * turn and damages every other type by 1/8.
 */
const BLACK_SLUDGE: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'black-sludge',
  hooks: {
    'turn-end': (context) => {
      const active = context.active(context.side);
      const itemName = itemDisplayName(context, 'black-sludge');
      if (active.types.includes('poison')) {
        const healed = context.applyHeal(
          context.side,
          Math.max(1, Math.floor(active.maxHp / 16)),
          { source: 'item', effectId: 'black-sludge' },
        );
        if (healed > 0) {
          context.message(
            `${context.name(active)}'s ${itemName} restored its HP!`,
          );
        }
        return;
      }
      const dealt = context.applyDamage(
        context.side,
        Math.max(1, Math.floor(active.maxHp / 8)),
        { source: 'item' },
      );
      if (dealt > 0) {
        context.message(
          `${context.name(active)} is hurt by its ${itemName}!`,
        );
      }
    },
  },
};

const BIG_ROOT_EFFECT_IDS: ReadonlySet<string> = new Set([
  'drain',
  'leechseed',
  'ingrain',
  'aquaring',
  'strengthsap',
]);

/**
 * Big Root boosts the holder's healing from draining moves, Leech Seed,
 * Ingrain, Aqua Ring and Strength Sap by the Showdown 5324/4096 modifier.
 */
const BIG_ROOT: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'big-root',
  hooks: {
    'modify-heal': (_context, event) => {
      if (!BIG_ROOT_EFFECT_IDS.has(event.effectId)) return;
      event.amount = Math.floor(event.amount * BIG_ROOT_MULTIPLIER);
    },
  },
};

/**
 * Binding Band raises the residual damage of partially-trapping moves from
 * 1/8 to 1/6 of the trapped combatant's maximum HP.
 */
const BINDING_BAND: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'binding-band',
  hooks: {
    'modify-trap-damage': (_context, event) => {
      event.amount = Math.max(1, Math.floor(event.target.maxHp / 6));
    },
  },
};

/**
 * Assault Vest raises Sp. Def by 1.5x and forbids choosing status moves
 * (Showdown still allows Me First).
 */
const ASSAULT_VEST: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'assault-vest',
  hooks: {
    'check-move-choice': (_context, event) => {
      if (event.move.category !== 'status') return;
      if (event.move.id === 'me-first') return;
      event.blocked = true;
    },
    'modify-damage': (context, event) => {
      if (context.side !== event.current.targetSide) return;
      if (event.current.modifiers.category !== 'special') return;
      event.damage.defense = Math.floor(event.damage.defense * 1.5);
      context.activateItem(
        context.side,
        `The ${itemDisplayName(context, 'assault-vest')} boosted the holder's Sp. Def!`,
      );
    },
  },
};

/**
 * Choice items raise Attack, Sp. Atk or Speed by 1.5x and lock the holder
 * into the last move it selected until it switches out.
 */
function choiceLock(context: BattleHandlerContext, event: { moveId: string; blocked: boolean }): void {
  const active = context.active(context.side);
  if (active.lastMoveId === null) return;
  if (active.lastMoveId === event.moveId) return;
  event.blocked = true;
}

const CHOICE_BAND: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'choice-band',
  hooks: {
    'check-move-choice': (context, event) => choiceLock(context, event),
    'modify-damage': (context, event) => {
      if (context.side !== event.current.side) return;
      if (event.current.modifiers.category !== 'physical') return;
      event.damage.attack = Math.floor(event.damage.attack * 1.5);
      context.activateItem(
        context.side,
        `The ${itemDisplayName(context, 'choice-band')} boosted the holder's Attack!`,
      );
    },
  },
};

const CHOICE_SPECS: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'choice-specs',
  hooks: {
    'check-move-choice': (context, event) => choiceLock(context, event),
    'modify-damage': (context, event) => {
      if (context.side !== event.current.side) return;
      if (event.current.modifiers.category !== 'special') return;
      event.damage.attack = Math.floor(event.damage.attack * 1.5);
      context.activateItem(
        context.side,
        `The ${itemDisplayName(context, 'choice-specs')} boosted the holder's Sp. Atk!`,
      );
    },
  },
};

const CHOICE_SCARF: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'choice-scarf',
  hooks: {
    'check-move-choice': (context, event) => choiceLock(context, event),
    'modify-speed': (context, event) => {
      event.speed = Math.floor(event.speed * 1.5);
      context.activateItem(
        context.side,
        `The ${itemDisplayName(context, 'choice-scarf')} boosted the holder's Speed!`,
      );
    },
  },
};

/**
 * Clear Amulet blocks stat reductions caused by opposing Pokémon; self-inflicted
 * drops (Close Combat, Overheat, ...) still apply.
 */
const CLEAR_AMULET: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'clear-amulet',
  hooks: {
    'stat-stage': (context, event) => {
      if (event.sourceSide === context.side) return;
      let blocked = false;
      for (const stat of BATTLE_STAT_KEYS) {
        const delta = event.boosts[stat];
        if (delta === undefined || delta >= 0) continue;
        delete event.boosts[stat];
        blocked = true;
      }
      if (!blocked) return;
      context.activateItem(
        context.side,
        `${context.name(event.target)}'s ${itemDisplayName(context, 'clear-amulet')} prevented its stats from being lowered!`,
      );
    },
  },
};

/**
 * Ability Shield blocks attempts to change or suppress the holder's Ability.
 * It is not suppressed by Klutz (Showdown `ignoreKlutz: true`).
 */
const ABILITY_SHIELD: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'ability-shield',
  ignoreKlutz: true,
  hooks: {
    'check-ability-change': (context, event) => {
      if (event.side !== context.side) return;
      event.blocked = true;
      if (event.mode !== 'change') return;
      context.activateItem(
        context.side,
        `${context.name(context.active(context.side))}'s ${itemDisplayName(context, 'ability-shield')} prevented the ability change!`,
      );
    },
  },
};

const ITEM_HANDLERS: readonly BattleHandlerImplementation[] = [
  ABILITY_SHIELD,
  ADRENALINE_ORB,
  AIR_BALLOON,
  APICOT_BERRY,
  AGUAV_BERRY,
  ASSAULT_VEST,
  BIG_ROOT,
  BINDING_BAND,
  BLACK_SLUDGE,
  BLUNDER_POLICY,
  BOOSTER_ENERGY,
  BRIGHT_POWDER,
  CHOICE_BAND,
  CHOICE_SCARF,
  CHOICE_SPECS,
  CLEAR_AMULET,
  damageReductionBerryHandler('babiri-berry', 'steel', true),
  damageReductionBerryHandler('charti-berry', 'rock', true),
  damageReductionBerryHandler('chilan-berry', 'normal', false),
  damageReductionBerryHandler('chople-berry', 'fighting', true),
  damageReductionBerryHandler('coba-berry', 'flying', true),
  statusCureBerryHandler('aspear-berry', 'frz'),
  statusCureBerryHandler('cheri-berry', 'par'),
  statusCureBerryHandler('chesto-berry', 'slp'),
  typeBoostHandler('black-belt', 'fighting'),
  typeBoostHandler('black-glasses', 'dark'),
  typeBoostHandler('charcoal', 'fire'),
  withTakeProtection(dialgaBoostHandler('adamant-crystal'), DIALGA_DEX_NUMBER),
  dialgaBoostHandler('adamant-orb'),
  withTakeProtection(
    moveTypeOverrideHandler('bug-memory', 'multi-attack', 'bug'),
    773,
  ),
  withTakeProtection(
    moveTypeOverrideHandler('burn-drive', 'techno-blast', 'fire'),
    649,
  ),
  withTakeProtection(
    moveTypeOverrideHandler('chill-drive', 'techno-blast', 'ice'),
    649,
  ),
  hitTypeBoostHandler('absorb-bulb', 'water', 'spa', 'Sp. Atk'),
  hitTypeBoostHandler('cell-battery', 'electric', 'atk', 'Attack'),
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

export const BATTLE_ITEM_HANDLERS_M2_A1: readonly BattleHandlerImplementation[] =
  [...ITEM_HANDLERS].sort(byHandlerId);
