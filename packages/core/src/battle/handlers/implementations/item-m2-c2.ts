import type { TypeId } from '../../../content';
import { BATTLE_STAT_KEYS, statLabel } from '../../stages';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import { confuseTarget, moveMakesContact } from './move-helpers';

/**
 * M2-05/06/07 remaining item handlers for batch item-c2 (issue #112).
 *
 * Behavior follows the pinned Gen IX/Showdown oracle in `.scratch`. The batch
 * covers the remaining type-boosting items and Plates, accuracy items, weather
 * and terrain duration items, the remaining pinch/resistance Berries, Thick
 * Club/Stick signature items, reaction items, and the remaining utility items.
 */

/** Showdown `chainModify([4915, 4096])`: ~1.2x type-boosting items. */
const TYPE_BOOST_MULTIPLIER = 4915 / 4096;
/** Showdown `chainModify([4505, 4096])`: Wide Lens and Wise Glasses. */
const FINE_MULTIPLIER = 4505 / 4096;
/** Showdown Zoom Lens `chainModify([4915, 4096])`. */
const ZOOM_LENS_MULTIPLIER = 4915 / 4096;
/** Type-resist Berries halve the matching super-effective hit. */
const RESIST_BERRY_MULTIPLIER = 0.5;

/**
 * Showdown moves with a fixed `damage` value or `damageCallback`. Their hits
 * still have a type, but Weakness Policy ignores them ("!move.damage &&
 * !move.damageCallback").
 */
const FIXED_DAMAGE_MOVE_IDS: ReadonlySet<string> = new Set([
  'comeuppance',
  'counter',
  'dragon-rage',
  'endeavor',
  'final-gambit',
  'guardian-of-alola',
  'metal-burst',
  'mirror-coat',
  'natures-madness',
  'night-shade',
  'psywave',
  'ruination',
  'seismic-toss',
  'sonic-boom',
  'super-fang',
]);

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

function matchesSpecies(
  context: BattleHandlerContext,
  combatant: { readonly speciesId: string },
  speciesId: string,
  dexNumber: number,
): boolean {
  return (
    combatant.speciesId === speciesId ||
    context.content.species[combatant.speciesId]?.dexNumber === dexNumber
  );
}

/**
 * Showdown's `onTakeItem` protection: the item cannot be taken when either the
 * holder or the taking Pokémon is the protected species (Arceus Plates,
 * Silvally Memories).
 */
function withTakeProtection(
  handler: BattleHandlerImplementation,
  speciesId: string,
  dexNumber: number,
): BattleHandlerImplementation {
  return {
    ...handler,
    hooks: {
      ...handler.hooks,
      'check-take-item': (context, event) => {
        const holder = context.active(event.holderSide);
        const source = context.active(event.sourceSide);
        if (
          matchesSpecies(context, holder, speciesId, dexNumber) ||
          matchesSpecies(context, source, speciesId, dexNumber)
        ) {
          event.blocked = true;
        }
      },
    },
  };
}

/**
 * Ogerpon's Masks only protect themselves while held by Ogerpon (Showdown's
 * `onTakeItem(item, source)` reads the holder, not the taker).
 */
function withHolderTakeProtection(
  handler: BattleHandlerImplementation,
  speciesId: string,
  dexNumber: number,
): BattleHandlerImplementation {
  return {
    ...handler,
    hooks: {
      ...handler.hooks,
      'check-take-item': (context, event) => {
        const holder = context.active(event.holderSide);
        if (matchesSpecies(context, holder, speciesId, dexNumber)) {
          event.blocked = true;
        }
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
        if (event.side !== event.current.side) return;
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
 * Soul Dew boosts only a Latias's or Latios's Psychic- and Dragon-type moves
 * (Showdown checks `user.baseSpecies.num === 380 || 381`).
 */
const SOUL_DEW: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'soul-dew',
  hooks: {
    'modify-damage': (context, event) => {
      if (event.side !== event.current.side) return;
      if (
        !matchesSpecies(context, event.attacker, 'latias', 380) &&
        !matchesSpecies(context, event.attacker, 'latios', 381)
      ) {
        return;
      }
      const type = event.current.modifiers.type;
      if (type !== 'psychic' && type !== 'dragon') return;
      event.damage.finalMultiplier *= TYPE_BOOST_MULTIPLIER;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'soul-dew')} boosted ${context.name(event.attacker)}'s Psychic- and Dragon-type moves!`,
      );
    },
  },
};

/**
 * The Wellspring Mask boosts every move of an Ogerpon in its Wellspring form
 * (Showdown checks `user.baseSpecies.name.startsWith('Ogerpon-Wellspring')`).
 */
const WELLSPRING_MASK = withHolderTakeProtection(
  {
    kind: 'item',
    handlerId: 'wellspring-mask',
    hooks: {
      'modify-damage': (context, event) => {
        if (event.side !== event.current.side) return;
        if (event.attacker.formKey !== 'ogerpon-wellspring-mask') return;
        event.damage.finalMultiplier *= TYPE_BOOST_MULTIPLIER;
        context.activateItem(
          context.side,
          `The ${itemName(context, 'wellspring-mask')} boosted Ogerpon's moves!`,
        );
      },
    },
  },
  'ogerpon',
  1017,
);

/**
 * Wise Glasses boost special moves by the Showdown 4505/4096 modifier.
 */
const WISE_GLASSES: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'wise-glasses',
  hooks: {
    'modify-damage': (context, event) => {
      if (event.side !== event.current.side) return;
      if (event.current.modifiers.category !== 'special') return;
      event.damage.finalMultiplier *= FINE_MULTIPLIER;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'wise-glasses')} boosted the power of special moves!`,
      );
    },
  },
};

/**
 * Wide Lens raises the holder's move accuracy by the Showdown 4505/4096
 * modifier.
 */
const WIDE_LENS: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'wide-lens',
  hooks: {
    'modify-accuracy': (context, event) => {
      if (context.side !== event.current.side) return;
      event.accuracy *= FINE_MULTIPLIER;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'wide-lens')} improved the move's accuracy!`,
      );
    },
  },
};

/**
 * Zoom Lens raises accuracy by 4915/4096 only when the target will not move
 * again this turn (Showdown's `!this.queue.willMove(target)`): it already
 * acted, is fainted, or has no move queued.
 */
function targetWillMove(
  context: BattleHandlerContext,
  targetSide: 'player' | 'opponent',
): boolean {
  const target = context.active(targetSide);
  if (target.fainted) return false;
  const pending = context.state.pendingTurn;
  if (pending === null) return false;
  return pending.actions.some(
    (action) =>
      action.side === targetSide &&
      action.choice.type === 'move' &&
      (action.actorInstanceId === null ||
        action.actorInstanceId === target.instanceId),
  );
}

const ZOOM_LENS: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'zoom-lens',
  hooks: {
    'modify-accuracy': (context, event) => {
      if (context.side !== event.current.side) return;
      if (targetWillMove(context, event.current.targetSide)) return;
      event.accuracy *= ZOOM_LENS_MULTIPLIER;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'zoom-lens')} improved the move's accuracy!`,
      );
    },
  },
};

/**
 * Smooth Rock extends Sandstorm set by its holder from five turns to eight
 * (Showdown's sandstorm `durationCallback`).
 */
const SMOOTH_ROCK: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'smooth-rock',
  hooks: {
    'modify-field-duration': (_context, event) => {
      if (event.field !== 'weather' || event.id !== 'sandstorm') return;
      event.turns = 8;
    },
  },
};

/**
 * Terrain Extender extends any terrain set by its holder from five turns to
 * eight (Showdown's terrain `durationCallback`).
 */
const TERRAIN_EXTENDER: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'terrain-extender',
  hooks: {
    'modify-field-duration': (_context, event) => {
      if (event.field !== 'terrain') return;
      event.turns = 8;
    },
  },
};

/**
 * Gluttony is a held-item-visible ability. The ability handler records a
 * `gluttony` volatile; accepting the ability id too keeps the Berry threshold
 * correct when a content fixture carries the ability without its handler.
 */
function hasGluttony(context: BattleHandlerContext): boolean {
  const active = context.active(context.side);
  return (
    context.hasAbility(context.side, 'gluttony') ||
    active.volatiles.some((volatile) => volatile.id === 'gluttony')
  );
}

/** At 25% HP, or 50% HP with Gluttony. */
function pinchThresholdReady(context: BattleHandlerContext): boolean {
  const active = context.active(context.side);
  if (active.fainted || active.hp <= 0) return false;
  if (active.hp * 4 <= active.maxHp) return true;
  return hasGluttony(context) && active.hp * 2 <= active.maxHp;
}

/**
 * Sitrus Berry restores a quarter of the holder's maximum HP at half HP and
 * is consumed. The Gen IX trigger is checked after damage, on switch-in, and
 * at the end of the turn.
 */
function trySitrusBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.heldItemId !== 'sitrus-berry') return;
  if (active.fainted || active.hp <= 0) return;
  if (active.hp * 2 > active.maxHp) return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'sitrus-berry')} restored its health!`,
  );
  context.applyHeal(context.side, Math.max(1, Math.floor(active.maxHp / 4)), {
    source: 'item',
  });
  context.consumeHeldItem(context.side);
}

const SITRUS_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'sitrus-berry',
  hooks: {
    'after-damage': (context) => trySitrusBerry(context),
    'switch-in': (context) => trySitrusBerry(context),
    'turn-end': (context) => trySitrusBerry(context),
  },
};

/**
 * Wiki Berry restores a third of the holder's maximum HP at 25% HP (50% with
 * Gluttony), confuses a holder whose nature lowers Sp. Atk, and is consumed.
 */
function tryWikiBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.heldItemId !== 'wiki-berry') return;
  if (!pinchThresholdReady(context)) return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'wiki-berry')} restored its health!`,
  );
  context.applyHeal(context.side, Math.max(1, Math.floor(active.maxHp / 3)), {
    source: 'item',
  });
  if (context.content.natures[active.natureId]?.decreasedStat === 'spa') {
    confuseTarget(context, context.side, {
      sourceSide: context.side,
      sourceMoveId: 'wiki-berry',
    });
  }
  context.consumeHeldItem(context.side);
}

const WIKI_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'wiki-berry',
  hooks: {
    'after-damage': (context) => tryWikiBerry(context),
    'switch-in': (context) => tryWikiBerry(context),
    'turn-end': (context) => tryWikiBerry(context),
  },
};

/**
 * Starf Berry sharply raises one random stat (Attack, Defense, Sp. Atk,
 * Sp. Def or Speed that is not already +6) at 25% HP (50% with Gluttony),
 * then is consumed. Accuracy and evasion are not in Showdown's roll.
 */
function tryStarfBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.heldItemId !== 'starf-berry') return;
  if (!pinchThresholdReady(context)) return;
  const candidates = BATTLE_STAT_KEYS.filter(
    (stat) =>
      stat !== 'accuracy' &&
      stat !== 'evasion' &&
      active.statStages[stat] < 6,
  );
  const chosen =
    candidates.length > 0
      ? candidates[context.rng.nextInt(candidates.length)]
      : undefined;
  context.activateItem(
    context.side,
    chosen === undefined
      ? `${context.name(active)}'s ${itemName(context, 'starf-berry')} was eaten!`
      : `${context.name(active)}'s ${itemName(context, 'starf-berry')} sharply raised its ${statLabel(chosen)}!`,
  );
  context.consumeHeldItem(context.side);
  if (chosen === undefined) return;
  context.changeStages(
    context.side,
    { [chosen]: 2 },
    { sourceSide: context.side, effectId: 'starf-berry' },
  );
}

const STARF_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'starf-berry',
  hooks: {
    'after-damage': (context) => tryStarfBerry(context),
    'switch-in': (context) => tryStarfBerry(context),
    'turn-end': (context) => tryStarfBerry(context),
  },
};

/**
 * Type-resist Berries halve a matching super-effective hit and are consumed.
 * A substitute absorbing the hit or a non-super-effective hit leaves the
 * Berry untouched.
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
        if (event.side === event.current.side) return;
        if (event.current.hitSubstitute) return;
        if (event.current.modifiers.type !== moveType) return;
        if (event.damage.typeEffectiveness <= 1) return;
        const active = context.active(context.side);
        context.activateItem(
          context.side,
          `${context.name(active)}'s ${itemName(context, handlerId)} weakened the damage!`,
        );
        event.damage.finalMultiplier *= RESIST_BERRY_MULTIPLIER;
        context.consumeHeldItem(context.side);
      },
    },
  };
}

/**
 * Snowball raises Attack by one stage and is consumed when a damaging Ice
 * move hits the holder (Showdown's `onDamagingHit` with `boosts: {atk: 1}`).
 */
const SNOWBALL: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'snowball',
  hooks: {
    'after-damage': (context, event) => {
      if (event.side !== context.side) return;
      if (event.source !== 'move' || event.current === undefined) return;
      if (event.amount <= 0) return;
      if (event.current.hitSubstitute) return;
      if (event.current.modifiers.type !== 'ice') return;
      const active = context.active(context.side);
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemName(context, 'snowball')} raised its Attack!`,
      );
      context.consumeHeldItem(context.side);
      context.changeStages(
        context.side,
        { atk: 1 },
        { sourceSide: context.side, effectId: 'snowball' },
      );
    },
  },
};

/**
 * Weakness Policy raises Attack and Sp. Atk by two stages and is consumed
 * when a super-effective damaging move hits the holder. Fixed-damage moves
 * never trigger it.
 */
const WEAKNESS_POLICY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'weakness-policy',
  hooks: {
    'after-damage': (context, event) => {
      if (event.side !== context.side) return;
      if (event.source !== 'move' || event.current === undefined) return;
      if (event.move === undefined) return;
      if (event.amount <= 0) return;
      if (event.current.hitSubstitute) return;
      if (FIXED_DAMAGE_MOVE_IDS.has(event.move.id)) return;
      if ((event.current.effectiveness ?? 0) <= 1) return;
      const active = context.active(context.side);
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemName(context, 'weakness-policy')} raised its Attack and Sp. Atk!`,
      );
      context.consumeHeldItem(context.side);
      context.changeStages(
        context.side,
        { atk: 2, spa: 2 },
        { sourceSide: context.side, effectId: 'weakness-policy' },
      );
    },
  },
};

/**
 * Throat Spray raises Sp. Atk by one stage and is consumed after the holder
 * successfully uses a sound move (Showdown's `onAfterMoveSecondarySelf`).
 */
const THROAT_SPRAY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'throat-spray',
  hooks: {
    'move-end': (context, event) => {
      if (event.side !== context.side) return;
      if (!event.current.hit) return;
      if (!event.move.flags.includes('sound')) return;
      // Sheer Force suppresses the whole after-move-secondary-self step for
      // moves that actually have secondaries.
      if (event.flags.suppressSecondary && event.flags.hasSecondary) return;
      const active = context.active(context.side);
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemName(context, 'throat-spray')} raised its Sp. Atk!`,
      );
      context.consumeHeldItem(context.side);
      context.changeStages(
        context.side,
        { spa: 1 },
        { sourceSide: context.side, effectId: 'throat-spray' },
      );
    },
  },
};

/**
 * Sticky Barb damages its holder by 1/8 of maximum HP at the end of each
 * turn, and sticks to a contact attacker that is holding nothing else.
 */
const STICKY_BARB: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'sticky-barb',
  hooks: {
    'after-damage': (context, event) => {
      if (event.side !== context.side) return;
      if (event.source !== 'move' || event.current === undefined) return;
      if (event.amount <= 0) return;
      if (event.current.hitSubstitute) return;
      if (
        event.sourceSide === undefined ||
        event.sourceSide === context.side
      ) {
        return;
      }
      const holder = context.active(context.side);
      if (holder.heldItemId !== 'sticky-barb') return;
      const attacker = context.active(event.sourceSide);
      if (attacker.fainted || attacker.hp <= 0) return;
      if (attacker.heldItemId !== null) return;
      if (!moveMakesContact(attacker, event.move, event.current.modifiers)) {
        return;
      }
      if (!context.canTakeItem(context.side, event.sourceSide)) return;
      holder.heldItemId = null;
      attacker.heldItemId = 'sticky-barb';
    },
    // Showdown's Sticky Barb transfer is an item `onHit` effect, so it still
    // happens when the contact hit knocks its holder out.
    faint: (context, event) => {
      if (event.source !== 'move' || event.move === undefined) return;
      if (
        event.sourceSide === undefined ||
        event.sourceSide === context.side
      ) {
        return;
      }
      const holder = context.active(context.side);
      if (holder.heldItemId !== 'sticky-barb') return;
      const attacker = context.active(event.sourceSide);
      if (attacker.fainted || attacker.hp <= 0) return;
      if (attacker.heldItemId !== null) return;
      if (
        !moveMakesContact(
          attacker,
          event.move,
          context.currentMove?.modifiers,
        )
      ) {
        return;
      }
      if (!context.canTakeItem(context.side, event.sourceSide)) return;
      holder.heldItemId = null;
      attacker.heldItemId = 'sticky-barb';
    },
    'turn-end': (context) => {
      const active = context.active(context.side);
      if (active.heldItemId !== 'sticky-barb') return;
      if (active.fainted || active.hp <= 0) return;
      const dealt = context.applyDamage(
        context.side,
        Math.max(1, Math.floor(active.maxHp / 8)),
        { source: 'item' },
      );
      if (dealt > 0) {
        context.message(
          `${context.name(active)} is hurt by its ${itemName(context, 'sticky-barb')}!`,
        );
      }
    },
  },
};

/**
 * Toxic Orb badly poisons its holder at the end of each turn, unless the
 * holder already has a status or is immune to poison. It is not consumed.
 */
const TOXIC_ORB: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'toxic-orb',
  hooks: {
    'turn-end': (context) => {
      const active = context.active(context.side);
      if (active.heldItemId !== 'toxic-orb') return;
      if (active.fainted || active.hp <= 0) return;
      if (active.status !== null) return;
      context.applyStatus(context.side, 'tox', { sourceSide: context.side });
    },
  },
};

/**
 * White Herb restores every lowered stat stage to zero and is consumed. Like
 * Showdown, it resolves after a move (including a move that dropped its own
 * user's stats), on switch-in, at the end of the turn, and immediately after
 * non-move drops such as Intimidate.
 */
function whiteHerbRestore(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.heldItemId !== 'white-herb') return;
  let lowered = false;
  for (const stat of BATTLE_STAT_KEYS) {
    if (active.statStages[stat] < 0) {
      lowered = true;
      break;
    }
  }
  if (!lowered) return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'white-herb')} restored its stats!`,
  );
  context.consumeHeldItem(context.side);
  // Showdown's `onUse` calls setBoost (not boost), so the restore does not
  // trigger stat-boost reactions such as Mirror Herb.
  for (const stat of BATTLE_STAT_KEYS) {
    if (active.statStages[stat] < 0) {
      active.statStages[stat] = 0;
    }
  }
}

const WHITE_HERB: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'white-herb',
  hooks: {
    'after-stat-stage': (context, event) => {
      if (event.delta >= 0) return;
      if (context.currentMove !== null) return;
      whiteHerbRestore(context);
    },
    'move-end': (context) => whiteHerbRestore(context),
    'move-observed': (context) => whiteHerbRestore(context),
    'switch-in': (context) => whiteHerbRestore(context),
    'turn-end': (context) => whiteHerbRestore(context),
  },
};

/**
 * Utility Umbrella makes its holder ignore sun and rain (Showdown's
 * `Pokemon.effectiveWeather`). The engine asks the holder's side through the
 * `check-weather` hook for every weather-reading damage, status, and move
 * handler.
 */
const UTILITY_UMBRELLA: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'utility-umbrella',
  hooks: {
    'check-weather': (_context, event) => {
      if (event.weather === 'sun' || event.weather === 'rain') {
        event.ignored = true;
      }
    },
  },
};

/**
 * Thick Club doubles the holder's Attack for Cubone and Marowak (all forms).
 */
const THICK_CLUB: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'thick-club',
  hooks: {
    'modify-damage': (context, event) => {
      if (context.side !== event.current.side) return;
      if (event.current.modifiers.category !== 'physical') return;
      if (
        !matchesSpecies(context, event.attacker, 'cubone', 104) &&
        !matchesSpecies(context, event.attacker, 'marowak', 105)
      ) {
        return;
      }
      event.damage.attack *= 2;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'thick-club')} boosted ${context.name(event.attacker)}'s Attack!`,
      );
    },
  },
};

/**
 * Leek (handler id `stick`, the Gen VIII replacement for Stick) adds two
 * critical-hit stages for Farfetch'd, Galarian Farfetch'd and Sirfetch'd.
 */
const STICK: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'stick',
  hooks: {
    'modify-crit': (context, event) => {
      if (context.side !== event.current.side) return;
      if (
        !matchesSpecies(context, event.attacker, 'farfetchd', 83) &&
        !matchesSpecies(context, event.attacker, 'sirfetchd', 865)
      ) {
        return;
      }
      event.critStage += 2;
    },
  },
};

/**
 * The Memories change Multi-Attack's type (and would key Silvally's form).
 */
function memoryItem(
  handlerId: string,
  moveType: TypeId,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.move.id !== 'multi-attack') return;
        event.modifiers.type = moveType;
      },
    },
  };
}

const ITEM_HANDLERS: readonly BattleHandlerImplementation[] = [
  SITRUS_BERRY,
  withTakeProtection(typeBoostItem('sky-plate', 'flying'), 'arceus', 493),
  SMOOTH_ROCK,
  SNOWBALL,
  typeBoostItem('soft-sand', 'ground'),
  SOUL_DEW,
  typeBoostItem('spell-tag', 'ghost'),
  withTakeProtection(typeBoostItem('splash-plate', 'water'), 'arceus', 493),
  withTakeProtection(typeBoostItem('spooky-plate', 'ghost'), 'arceus', 493),
  STARF_BERRY,
  withTakeProtection(
    memoryItem('steel-memory', 'steel'),
    'silvally',
    773,
  ),
  STICK,
  STICKY_BARB,
  withTakeProtection(typeBoostItem('stone-plate', 'rock'), 'arceus', 493),
  resistanceBerry('tanga-berry', 'bug'),
  TERRAIN_EXTENDER,
  THICK_CLUB,
  THROAT_SPRAY,
  TOXIC_ORB,
  withTakeProtection(typeBoostItem('toxic-plate', 'poison'), 'arceus', 493),
  typeBoostItem('twisted-spoon', 'psychic'),
  UTILITY_UMBRELLA,
  resistanceBerry('wacan-berry', 'electric'),
  withTakeProtection(
    memoryItem('water-memory', 'water'),
    'silvally',
    773,
  ),
  WEAKNESS_POLICY,
  WELLSPRING_MASK,
  WHITE_HERB,
  WIDE_LENS,
  WIKI_BERRY,
  WISE_GLASSES,
  resistanceBerry('yache-berry', 'ice'),
  withTakeProtection(typeBoostItem('zap-plate', 'electric'), 'arceus', 493),
  ZOOM_LENS,
].sort(byHandlerId);

export const BATTLE_ITEM_HANDLERS_M2_C2: readonly BattleHandlerImplementation[] =
  ITEM_HANDLERS;
