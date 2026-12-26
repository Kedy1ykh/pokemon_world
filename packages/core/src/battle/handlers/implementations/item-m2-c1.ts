import type { TypeId } from '../../../content';
import { isCombatantUsable, usableBenchIndexes } from '../../state';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import { moveMakesContact } from './move-helpers';

/** M2-05/06/07 remaining item handlers for batch item-c1 (issue #112). */

/** Showdown `chainModify([4915, 4096])`: ~1.2x type-boosting items. */
const TYPE_BOOST_MULTIPLIER = 4915 / 4096;
/** Showdown Punching Glove `chainModify([4506, 4096])`: ~1.1x. */
const PUNCHING_GLOVE_MULTIPLIER = 4506 / 4096;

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

function itemName(context: BattleHandlerContext, handlerId: string): string {
  return context.content.items[handlerId]?.name ?? handlerId;
}

function typeLabel(type: TypeId): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

/**
 * Showdown's `onTakeItem` protection: an item with a species restriction
 * cannot be taken when either the holder or the taking Pokémon is that
 * species (Memories / Silvally; Drives / Genesect).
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

/**
 * Power items halve the holder's Speed and keep working while its holder has
 * Klutz (Showdown `ignoreKlutz: true`).
 */
function powerItem(handlerId: string): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    ignoreKlutz: true,
    hooks: {
      'modify-speed': (_context, event) => {
        event.speed *= 0.5;
      },
    },
  };
}

function typeBoostItem(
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
          `The ${itemName(context, handlerId)} boosted the power of ${typeLabel(moveType)}-type moves!`,
        );
      },
    },
  };
}

/**
 * Razor Claw and Scope Lens raise the holder's critical-hit stage by one
 * (`onModifyCritRatio` returns `critRatio + 1`).
 */
function critStageItem(handlerId: string): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-crit': (context, event) => {
        if (context.side !== event.current.side) return;
        event.critStage += 1;
      },
    },
  };
}

/**
 * Memory and Drive items change the type of the matching signature move
 * (Multi-Attack / Techno Blast). Their species restriction is the same
 * `onTakeItem` check as the other signature items.
 */
function moveTypeOverrideItem(
  handlerId: string,
  moveId: string,
  moveType: TypeId,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.move.id !== moveId) return;
        event.modifiers.type = moveType;
      },
    },
  };
}

/**
 * Quick Powder doubles a Ditto's Speed while it has not transformed
 * (`species.name === 'Ditto' && !transformed`).
 */
const QUICK_POWDER: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'quick-powder',
  hooks: {
    'modify-speed': (context, event) => {
      const active = context.active(context.side);
      if (context.content.species[active.speciesId]?.name !== 'Ditto') return;
      if (active.transform !== undefined) return;
      event.speed *= 2;
    },
  },
};

/**
 * Quick Claw adds Showdown's fractional priority +0.1 on a 1-in-5 roll, once
 * per turn while the turn order is built. Mycelium Might's status moves are
 * excluded, and an already-resolved fractional modifier (Quick Draw) is not
 * stacked on top.
 */
const QUICK_CLAW: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'quick-claw',
  hooks: {
    'modify-priority': (context, event) => {
      // The engine evaluates priority while ordering the turn (before the
      // pending action list exists) and again when executing the move; only
      // the ordering roll counts.
      if (context.currentMove !== null) return;
      if (context.state.pendingTurn !== null) return;
      if (
        event.move.category === 'status' &&
        context.hasAbility(context.side, 'mycelium-might')
      ) {
        return;
      }
      if (event.priority % 1 !== 0) return;
      if (context.rng.nextInt(5) !== 0) return;
      context.activateItem(
        context.side,
        `${context.name(context.active(context.side))}'s Quick Claw let it move first!`,
      );
      event.priority += 0.1;
    },
  },
};

/**
 * Rawst Berry cures a burn as soon as the holder has one (status application,
 * switch-in, or turn end) and is consumed.
 */
const RAWST_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'rawst-berry',
  hooks: {
    'after-status': (context, event) => {
      if (event.status === 'brn') cureBurn(context);
    },
    'switch-in': (context) => cureBurn(context),
    'turn-end': (context) => cureBurn(context),
  },
};

function cureBurn(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.status !== 'brn') return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'rawst-berry')} cured its burn!`,
  );
  context.cureStatus(context.side);
  context.consumeHeldItem(context.side);
}

function pinchThresholdReached(context: BattleHandlerContext): boolean {
  const active = context.active(context.side);
  if (active.heldItemId === null || active.hp <= 0) return false;
  if (active.hp * 4 <= active.maxHp) return true;
  if (active.hp * 2 > active.maxHp) return false;
  return context.hasAbility(context.side, 'gluttony');
}

/**
 * Salac Berry raises Speed by one stage at one quarter HP (or half HP with
 * Gluttony), then is consumed.
 */
const SALAC_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'salac-berry',
  hooks: {
    'after-damage': (context) => {
      if (!pinchThresholdReached(context)) return;
      eatSalacBerry(context);
    },
    'switch-in': (context) => {
      if (!pinchThresholdReached(context)) return;
      eatSalacBerry(context);
    },
    'turn-end': (context) => {
      if (!pinchThresholdReached(context)) return;
      eatSalacBerry(context);
    },
  },
};

function eatSalacBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'salac-berry')} raised its Speed!`,
  );
  context.changeStages(
    context.side,
    { spe: 1 },
    { sourceSide: context.side, effectId: 'salac-berry' },
  );
  context.consumeHeldItem(context.side);
}

/**
 * Type-resist Berries halve damage from a matching super-effective move and
 * are consumed. A Substitute absorbs the hit without exposing the holder.
 */
function resistanceBerry(
  handlerId: string,
  moveType: TypeId,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.hitSubstitute) return;
        if (event.current.modifiers.type !== moveType) return;
        if (event.damage.typeEffectiveness <= 1) return;
        const active = context.active(context.side);
        context.activateItem(
          context.side,
          `${context.name(active)}'s ${itemName(context, handlerId)} weakened the damage!`,
        );
        event.damage.finalMultiplier *= 0.5;
        context.consumeHeldItem(context.side);
      },
    },
  };
}

function activatePsychicSeed(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.hp <= 0 || active.fainted) return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'psychic-seed')} raised its Sp. Def!`,
  );
  context.changeStages(
    context.side,
    { spd: 1 },
    { sourceSide: context.side, effectId: 'psychic-seed' },
  );
  context.consumeHeldItem(context.side);
}

/**
 * Psychic Seed raises Sp. Def by one stage and is consumed when the holder is
 * on the field in Psychic Terrain: on switch-in and whenever Psychic Terrain
 * is set.
 */
const PSYCHIC_SEED: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'psychic-seed',
  hooks: {
    'switch-in': (context) => {
      if (context.state.field.terrain?.kind !== 'psychic') return;
      activatePsychicSeed(context);
    },
    'field-set': (context, event) => {
      if (event.field !== 'terrain' || event.id !== 'psychic') return;
      activatePsychicSeed(context);
    },
  },
};

/**
 * Safety Goggles protect the holder from powder moves and from sandstorm
 * residual damage, without being consumed.
 */
const SAFETY_GOGGLES: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'safety-goggles',
  hooks: {
    'move-immunity': (context, event) => {
      if (event.current.side === context.side) return;
      if (context.side !== event.current.targetSide) return;
      if (event.immune) return;
      if (!event.move.flags.includes('powder')) return;
      event.immune = true;
      event.silent = true;
      context.activateItem(
        context.side,
        `${context.name(context.active(context.side))}'s ${itemName(context, 'safety-goggles')} protected it!`,
      );
    },
    'before-damage': (context, event) => {
      if (context.side !== event.side) return;
      if (event.source !== 'weather') return;
      if (context.effectiveWeather() !== 'sandstorm') return;
      event.amount = 0;
    },
  },
};

/**
 * Protective Pads keeps the holder's moves from making contact, so contact
 * reactions (Rocky Helmet, contact abilities) do not trigger.
 */
const PROTECTIVE_PADS: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'protective-pads',
  hooks: {
    'move-start': (context, event) => {
      if (context.side !== event.current.side) return;
      event.modifiers.contact = false;
    },
  },
};

/**
 * Punching Glove boosts punch-flagged moves by 4506/4096 and removes their
 * contact flag, so it never triggers contact reactions.
 */
const PUNCHING_GLOVE: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'punching-glove',
  hooks: {
    'move-start': (context, event) => {
      if (context.side !== event.current.side) return;
      if (!event.move.flags.includes('punch')) return;
      event.modifiers.contact = false;
    },
    'modify-damage': (context, event) => {
      if (context.side !== event.current.side) return;
      if (!event.move.flags.includes('punch')) return;
      event.damage.finalMultiplier *= PUNCHING_GLOVE_MULTIPLIER;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'punching-glove')} boosted the power of punch-based moves!`,
      );
    },
  },
};

function rockyHelmetDamage(
  context: BattleHandlerContext,
  sourceSide: 'player' | 'opponent',
): void {
  const source = context.active(sourceSide);
  if (!isCombatantUsable(source)) return;
  context.applyDamage(
    sourceSide,
    Math.max(1, Math.floor(source.maxHp / 6)),
    { source: 'item', sourceSide: context.side },
  );
}

/**
 * Rocky Helmet damages a contact attacker by one sixth of its maximum HP. It
 * reacts both on the after-damage hook (holder survives) and the faint hook
 * (the holder fainted to the contact move).
 */
const ROCKY_HELMET: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'rocky-helmet',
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
      if (!isCombatantUsable(source)) return;
      if (!moveMakesContact(source, current.move, current.modifiers)) return;
      rockyHelmetDamage(context, event.sourceSide);
    },
    faint: (context) => {
      const current = context.currentMove;
      if (current === null) return;
      if (current.targetSide !== context.side) return;
      if (current.side === context.side) return;
      if (!current.hit) return;
      const source = context.active(current.side);
      if (!isCombatantUsable(source)) return;
      if (!moveMakesContact(source, current.move, current.modifiers)) return;
      rockyHelmetDamage(context, current.side);
    },
  },
};

/**
 * Razor Fang adds a 10% flinch secondary to damaging moves that do not already
 * have a flinch secondary. The roll uses the normal secondary gates (Serene
 * Grace, Shield Dust, Covert Cloak) and runs per hit like Showdown's
 * `onModifyMove` secondary list.
 */
const RAZOR_FANG: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'razor-fang',
  hooks: {
    'modify-damage': (context, event) => {
      if (context.side !== event.current.side) return;
      if (event.current.hitSubstitute) return;
      if (event.move.category === 'status') return;
      if (
        event.move.effect.kind === 'secondary' &&
        event.move.effect.secondary.flinch === true
      ) {
        return;
      }
      if (!context.trySecondary(10)) return;
      context.setVolatile(event.targetSide, {
        id: 'flinch',
        turnsRemaining: 1,
      });
    },
  },
};

/**
 * Shell Bell restores one eighth of the damage the holder's move dealt after
 * the move finishes. It does not heal when no damage was dealt.
 */
const SHELL_BELL: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'shell-bell',
  hooks: {
    'move-end': (context, event) => {
      if (context.side !== event.current.side) return;
      const dealt = event.current.damageDealt;
      if (dealt <= 0) return;
      const active = context.active(context.side);
      if (!isCombatantUsable(active)) return;
      const healed = context.applyHeal(
        context.side,
        Math.max(1, Math.floor(dealt / 8)),
        { source: 'item', effectId: 'shell-bell' },
      );
      if (healed > 0) {
        context.activateItem(
          context.side,
          `${context.name(active)}'s Shell Bell restored a little HP!`,
        );
      }
    },
  },
};

/**
 * Rowap Berry consumes itself to hurt a special attacker by one eighth of its
 * maximum HP (one quarter under the holder's Ripen). A Magic Guard attacker
 * neither takes the damage nor consumes the Berry.
 */
const ROWAP_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'rowap-berry',
  hooks: {
    'after-damage': (context, event) => {
      if (event.source !== 'move' || event.move === undefined) return;
      if (event.move.category !== 'special') return;
      if (event.sourceSide === undefined || event.sourceSide === context.side) {
        return;
      }
      const holder = context.active(context.side);
      if (!isCombatantUsable(holder)) return;
      const attacker = context.active(event.sourceSide);
      if (!isCombatantUsable(attacker)) return;
      if (context.hasAbility(event.sourceSide, 'magic-guard')) return;
      const denominator = context.hasAbility(context.side, 'ripen') ? 4 : 8;
      const amount = Math.max(1, Math.floor(attacker.maxHp / denominator));
      context.activateItem(
        context.side,
        `${context.name(holder)}'s Rowap Berry hurt ${context.name(attacker)}!`,
      );
      context.consumeHeldItem(context.side);
      context.applyDamage(event.sourceSide, amount, {
        source: 'item',
        sourceSide: context.side,
      });
    },
  },
};

/**
 * Red Card forces the attacker that damaged its holder out after the move and
 * is consumed. It does not trigger for status moves, through a Substitute,
 * when either side fainted, when the holder is already being forced out, or
 * when the attacker has no usable bench Pokemon.
 */
const RED_CARD: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'red-card',
  hooks: {
    'move-observed': (context, event) => {
      const current = event.current;
      if (!current.hit || current.hitSubstitute) return;
      if (context.side !== current.targetSide) return;
      if (current.side === context.side) return;
      if (event.move.category === 'status') return;
      if (current.flags.forceTargetSwitch) return;
      const holder = context.active(context.side);
      if (!isCombatantUsable(holder)) return;
      const attacker = context.active(current.side);
      if (!isCombatantUsable(attacker)) return;
      if (usableBenchIndexes(context.state, current.side).length === 0) return;
      context.activateItem(
        context.side,
        `${context.name(holder)}'s ${itemName(context, 'red-card')} made ${context.name(attacker)} switch out!`,
      );
      context.consumeHeldItem(context.side);
      event.flags.forceUserSwitch = true;
    },
  },
};

/**
 * Power Herb skips the charge turn of a charge-flagged move and is consumed.
 * Solar Beam / Solar Blade in sunlight and Electro Shot in rain already skip
 * their charge turn, so the Herb stays held.
 */
const POWER_HERB: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'power-herb',
  hooks: {
    'move-start': (context, event) => {
      if (context.side !== event.current.side) return;
      if (event.flags.continued) return;
      if (!event.move.flags.includes('charge')) return;
      const weather = context.effectiveWeather();
      if (
        weather === 'sun' &&
        (event.move.id === 'solar-beam' || event.move.id === 'solar-blade')
      ) {
        return;
      }
      if (weather === 'rain' && event.move.id === 'electro-shot') return;
      if (!isCombatantUsable(context.active(context.side))) return;
      // Charge move handlers read `continued` to tell their charge turn from
      // the attacking turn; marking it lets them attack immediately. The Herb
      // is consumed at move end so a move that never resolves (the holder
      // flinched, was fully paralyzed, Gravity, ...) does not use it up.
      event.flags.continued = true;
      event.flags.chargeSkipped = true;
    },
    'move-end': (context, event) => {
      if (context.side !== event.current.side) return;
      if (!event.flags.chargeSkipped) return;
      if (!event.move.flags.includes('charge')) return;
      const active = context.active(context.side);
      if (!isCombatantUsable(active)) return;
      if (active.heldItemId === null) return;
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemName(context, 'power-herb')} was used up!`,
      );
      context.consumeHeldItem(context.side);
    },
  },
};

/**
 * Ring Target negates the holder's type-chart immunities. Ability, item, and
 * volatile immunities are checked later through `move-immunity` and remain.
 */
const RING_TARGET: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'ring-target',
  hooks: {
    'check-type-immunity': (context, event) => {
      if (context.side !== event.side) return;
      event.immune = false;
    },
  },
};

function activateRoomService(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (!isCombatantUsable(active)) return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'room-service')} lowered its Speed!`,
  );
  context.changeStages(
    context.side,
    { spe: -1 },
    { sourceSide: context.side, effectId: 'room-service' },
  );
  context.consumeHeldItem(context.side);
}

/**
 * Room Service lowers Speed by one stage and is consumed when the holder is
 * on the field in Trick Room, either on switch-in or when Trick Room starts.
 */
const ROOM_SERVICE: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'room-service',
  hooks: {
    'switch-in': (context) => {
      if (context.state.field.trickRoomTurns <= 0) return;
      activateRoomService(context);
    },
    'field-set': (context, event) => {
      if (event.field !== 'trick-room') return;
      activateRoomService(context);
    },
  },
};

/**
 * Shed Shell lets the holder switch out (or flee) even while trapped by an
 * Ability or a trapping volatile such as Mean Look.
 */
const SHED_SHELL: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'shed-shell',
  hooks: {
    'check-trap': (context, event) => {
      if (context.side !== event.side) return;
      event.trapped = false;
    },
  },
};

const ITEM_HANDLERS: readonly BattleHandlerImplementation[] = [
  powerItem('power-anklet'),
  powerItem('power-band'),
  powerItem('power-belt'),
  powerItem('power-bracer'),
  powerItem('power-lens'),
  powerItem('power-weight'),
  typeBoostItem('sharp-beak', 'flying'),
  typeBoostItem('silver-powder', 'bug'),
  critStageItem('razor-claw'),
  critStageItem('scope-lens'),
  withTakeProtection(
    moveTypeOverrideItem('psychic-memory', 'multi-attack', 'psychic'),
    773,
  ),
  withTakeProtection(
    moveTypeOverrideItem('rock-memory', 'multi-attack', 'rock'),
    773,
  ),
  withTakeProtection(
    moveTypeOverrideItem('shock-drive', 'techno-blast', 'electric'),
    649,
  ),
  RAWST_BERRY,
  SALAC_BERRY,
  resistanceBerry('rindo-berry', 'grass'),
  resistanceBerry('shuca-berry', 'ground'),
  resistanceBerry('roseli-berry', 'fairy'),
  PSYCHIC_SEED,
  SAFETY_GOGGLES,
  PROTECTIVE_PADS,
  PUNCHING_GLOVE,
  ROCKY_HELMET,
  RAZOR_FANG,
  SHELL_BELL,
  ROWAP_BERRY,
  RED_CARD,
  POWER_HERB,
  RING_TARGET,
  ROOM_SERVICE,
  SHED_SHELL,
  QUICK_POWDER,
  QUICK_CLAW,
];

export const BATTLE_ITEM_HANDLERS_M2_C1: readonly BattleHandlerImplementation[] =
  [...ITEM_HANDLERS].sort(byHandlerId);
