import type { TypeId } from '../../../content';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import type { BattleStatKey } from '../../types';
import { confuseTarget } from './move-helpers';

/**
 * M2-05/06/07 remaining item handlers for batch item-b2 (issue #111).
 *
 * Behavior follows the pinned Gen IX/Showdown oracle. The batch covers the
 * remaining type-boosting items and plates, Palkia/Arceus/Silvally signature
 * items, pinch and reaction Berries, and the generic held-item utility effects.
 */

/** Showdown `chainModify([4915, 4096])`: ~1.2x type-boosting items. */
const TYPE_BOOST_MULTIPLIER = 4915 / 4096;
/** Showdown `chainModify([4505, 4096])`: Muscle Band's ~1.1x physical boost. */
const MUSCLE_BAND_MULTIPLIER = 4505 / 4096;
/** Showdown `chainModify([5325, 4096])`: a Gem's ~1.3x one-shot power boost. */
const NORMAL_GEM_MULTIPLIER = 5325 / 4096;
/** Showdown `chainModify([4915, 4096])`: Micle Berry's accuracy boost. */
const MICLE_ACCURACY_MULTIPLIER = 4915 / 4096;

/** Showdown Metronome `dmgMod` table, indexed by consecutive move count. */
const METRONOME_MULTIPLIERS = [
  4096, 4915, 5734, 6553, 7372, 8192,
] as const;

const OHKO_MOVE_IDS: ReadonlySet<string> = new Set([
  'fissure',
  'guillotine',
  'horn-drill',
  'sheer-cold',
]);

const MIRROR_HERB_SNAPSHOT = 'mirror-herb-snapshot';
const MIRROR_STAT_KEYS: readonly BattleStatKey[] = [
  'atk',
  'def',
  'spa',
  'spd',
  'spe',
  'accuracy',
  'evasion',
];

const MENTAL_HERB_VOLATILES: readonly string[] = [
  'attract',
  'taunt',
  'encore',
  'torment',
  'disable',
  'healblock',
  'heal-block',
];

const MICLE_VOLATILE = 'micle-berry';
const METRONOME_VOLATILE = 'metronome';
const METRONOME_TURN_VOLATILE = 'metronome-turn';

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
  combatant: { speciesId: string },
  speciesId: string,
  dexNumber: number,
): boolean {
  return (
    combatant.speciesId === speciesId ||
    context.content.species[combatant.speciesId]?.dexNumber === dexNumber
  );
}

/**
 * Showdown's `onTakeItem` protection: an item cannot be taken when either the
 * holder or the taking Pokémon is the protected species.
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
 * Lustrous Globe and Lustrous Orb boost only a Palkia's Water- and Dragon-type
 * moves (Showdown checks `user.baseSpecies.num === 484`).
 */
function palkiaBoostItem(handlerId: string): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-damage': (context, event) => {
        if (event.side !== event.current.side) return;
        if (!matchesSpecies(context, event.attacker, 'palkia', 484)) return;
        const type = event.current.modifiers.type;
        if (type !== 'water' && type !== 'dragon') return;
        event.damage.finalMultiplier *= TYPE_BOOST_MULTIPLIER;
        context.activateItem(
          context.side,
          `The ${itemName(context, handlerId)} boosted Palkia's ${typeLabel(type)}-type moves!`,
        );
      },
    },
  };
}

/**
 * Lucky Punch (Chansey) and Old Stick (Farfetch'd) add two critical-hit stages,
 * matching Showdown's `onModifyCritRatio`.
 */
function critStageItem(
  handlerId: string,
  speciesId: string,
  dexNumber: number,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-crit': (context, event) => {
        if (event.side !== event.current.side) return;
        if (!matchesSpecies(context, event.attacker, speciesId, dexNumber)) {
          return;
        }
        event.critStage += 2;
      },
    },
  };
}

/**
 * Light Clay lengthens Reflect, Light Screen and Aurora Veil from five turns
 * to eight (Showdown's screen `durationCallback`).
 */
const LIGHT_CLAY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'light-clay',
  hooks: {
    'modify-field-duration': (_context, event) => {
      if (event.field !== 'screen') return;
      event.turns = 8;
    },
  },
};

/**
 * Loaded Dice turns 2-5 hit moves into 4 or 5 hits and shortens ten-hit moves
 * to 4-10 hits (Showdown's hit loop). Skill Link's fixed five hits pass
 * through unchanged because its `modify-multi-hit` runs first.
 */
const LOADED_DICE: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'loaded-dice',
  hooks: {
    'modify-multi-hit': (context, event) => {
      if (event.side !== event.current.side) return;
      if (event.move.effect.kind !== 'multi-hit') return;
      const { min, max } = event.move.effect;
      if (min === 2 && max === 5) {
        if (event.hits < 4) {
          event.hits = 5 - context.rng.nextInt(2);
        }
        return;
      }
      if (event.hits === 10) {
        event.hits -= context.rng.nextInt(7);
      }
    },
  },
};

/**
 * Normal Gem consumes itself on the first damaging Normal-type hit and applies
 * its one-shot 5325/4096 power boost to that hit.
 */
const NORMAL_GEM: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'normal-gem',
  hooks: {
    'modify-damage': (context, event) => {
      if (event.side !== event.current.side) return;
      if (event.current.modifiers.category === 'status') return;
      if (event.current.modifiers.type !== 'normal') return;
      if (event.move.flags.includes('pledgecombo')) return;
      if (event.current.side === event.current.targetSide) return;
      if (event.damage.typeEffectiveness <= 0) return;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'normal-gem')} strengthened the move's power!`,
      );
      event.damage.finalMultiplier *= NORMAL_GEM_MULTIPLIER;
      context.consumeHeldItem(context.side);
    },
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
        event.damage.finalMultiplier *= 0.5;
        context.consumeHeldItem(context.side);
      },
    },
  };
}

/**
 * Luminous Moss raises Sp. Def by one stage when a damaging Water-type move
 * hits the holder, consuming itself.
 */
const LUMINOUS_MOSS: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'luminous-moss',
  hooks: {
    'after-damage': (context, event) => {
      if (event.side !== context.side) return;
      if (event.source !== 'move' || event.current === undefined) return;
      if (event.amount <= 0) return;
      if (event.current.hitSubstitute) return;
      if (event.current.modifiers.type !== 'water') return;
      const active = context.active(context.side);
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemName(context, 'luminous-moss')} raised its Sp. Def!`,
      );
      context.consumeHeldItem(context.side);
      context.changeStages(
        context.side,
        { spd: 1 },
        { sourceSide: context.side, effectId: 'luminous-moss' },
      );
    },
  },
};

/**
 * Maranga Berry raises Sp. Def by one stage when the holder is hit by a
 * special move, consuming itself.
 */
const MARANGA_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'maranga-berry',
  hooks: {
    'after-damage': (context, event) => {
      if (event.side !== context.side) return;
      if (event.source !== 'move' || event.current === undefined) return;
      if (event.amount <= 0) return;
      if (event.current.hitSubstitute) return;
      if (event.current.modifiers.category !== 'special') return;
      if (
        event.sourceSide === undefined ||
        event.sourceSide === context.side
      ) {
        return;
      }
      const active = context.active(context.side);
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemName(context, 'maranga-berry')} raised its Sp. Def!`,
      );
      context.consumeHeldItem(context.side);
      context.changeStages(
        context.side,
        { spd: 1 },
        { sourceSide: context.side, effectId: 'maranga-berry' },
      );
    },
  },
};

function pinchThreshold(context: BattleHandlerContext): boolean {
  const active = context.active(context.side);
  if (active.heldItemId === null || active.fainted || active.hp <= 0) {
    return false;
  }
  if (active.hp * 4 <= active.maxHp) return true;
  if (active.hp * 2 > active.maxHp) return false;
  return (
    active.abilityId === 'gluttony' ||
    active.volatiles.some((volatile) => volatile.id === 'gluttony')
  );
}

function pinchBerryHandler(
  handlerId: string,
  eat: (context: BattleHandlerContext) => void,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'after-damage': (context, event) => {
        if (event.side !== context.side) return;
        if (!pinchThreshold(context)) return;
        eat(context);
      },
      'switch-in': (context) => {
        if (!pinchThreshold(context)) return;
        eat(context);
      },
      'turn-end': (context) => {
        if (!pinchThreshold(context)) return;
        eat(context);
      },
    },
  };
}

/**
 * Mago Berry heals a third of the holder's maximum HP at 25% HP (50% with
 * Gluttony) and confuses a holder whose nature lowers Speed.
 */
function eatMagoBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'mago-berry')} restored its health!`,
  );
  context.consumeHeldItem(context.side);
  context.applyHeal(
    context.side,
    Math.max(1, Math.floor(active.maxHp / 3)),
    { source: 'item' },
  );
  if (context.content.natures[active.natureId]?.decreasedStat === 'spe') {
    confuseTarget(context, context.side, {
      sourceSide: context.side,
      sourceMoveId: 'mago-berry',
    });
  }
}

const MAGO_BERRY = pinchBerryHandler('mago-berry', eatMagoBerry);

/**
 * Petaya Berry raises Sp. Atk by one stage at 25% HP (50% with Gluttony).
 */
function eatPetayaBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'petaya-berry')} raised its Sp. Atk!`,
  );
  context.consumeHeldItem(context.side);
  context.changeStages(
    context.side,
    { spa: 1 },
    { sourceSide: context.side, effectId: 'petaya-berry' },
  );
}

const PETAYA_BERRY = pinchBerryHandler('petaya-berry', eatPetayaBerry);

/** Pecha Berry cures poison and toxic the moment it is applied. */
function tryPechaBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.heldItemId !== 'pecha-berry') return;
  if (active.status !== 'psn' && active.status !== 'tox') return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'pecha-berry')} cured its poisoning!`,
  );
  context.consumeHeldItem(context.side);
  context.cureStatus(context.side);
}

const PECHA_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'pecha-berry',
  hooks: {
    'after-status': (context) => {
      tryPechaBerry(context);
    },
    'switch-in': (context) => {
      tryPechaBerry(context);
    },
    'turn-end': (context) => {
      tryPechaBerry(context);
    },
  },
};

/**
 * Persim Berry cures confusion. Confusion is applied during a move and then
 * cured once that move has resolved; a self-inflicted confusion is cured on
 * the holder's own move-end.
 */
function tryPersimBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.heldItemId !== 'persim-berry') return;
  if (context.getVolatile(context.side, 'confusion') === undefined) return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'persim-berry')} cured its confusion!`,
  );
  context.consumeHeldItem(context.side);
  context.removeVolatile(context.side, 'confusion');
}

const PERSIM_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'persim-berry',
  hooks: {
    'move-observed': (context) => {
      tryPersimBerry(context);
    },
    'move-end': (context) => {
      tryPersimBerry(context);
    },
    'switch-in': (context) => {
      tryPersimBerry(context);
    },
    'turn-end': (context) => {
      tryPersimBerry(context);
    },
  },
};

/** Lum Berry cures any status and confusion in one consumption. */
function tryLumBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.heldItemId !== 'lum-berry') return;
  const confused =
    context.getVolatile(context.side, 'confusion') !== undefined;
  if (active.status === null && !confused) return;
  const message =
    active.status !== null && confused
      ? 'cured its status and confusion'
      : active.status !== null
        ? 'cured its status'
        : 'cured its confusion';
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'lum-berry')} ${message}!`,
  );
  context.consumeHeldItem(context.side);
  if (active.status !== null) context.cureStatus(context.side);
  if (confused) context.removeVolatile(context.side, 'confusion');
}

const LUM_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'lum-berry',
  hooks: {
    'after-status': (context) => {
      tryLumBerry(context);
    },
    'move-observed': (context) => {
      tryLumBerry(context);
    },
    'move-end': (context) => {
      tryLumBerry(context);
    },
    'switch-in': (context) => {
      tryLumBerry(context);
    },
    'turn-end': (context) => {
      tryLumBerry(context);
    },
  },
};

/**
 * Mental Herb removes Attract, Taunt, Encore, Torment, Disable and Heal Block
 * (also accepted under the Showdown `healblock` spelling). The volatile is
 * cleared once the move that applied it has resolved.
 */
function tryMentalHerb(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.heldItemId !== 'mental-herb') return;
  const present = MENTAL_HERB_VOLATILES.filter(
    (id) => context.getVolatile(context.side, id) !== undefined,
  );
  if (present.length === 0) return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'mental-herb')} restored its composure!`,
  );
  context.consumeHeldItem(context.side);
  for (const id of present) {
    context.removeVolatile(context.side, id);
  }
}

const MENTAL_HERB: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'mental-herb',
  hooks: {
    'move-observed': (context) => {
      tryMentalHerb(context);
    },
    'move-end': (context) => {
      tryMentalHerb(context);
    },
    'switch-in': (context) => {
      tryMentalHerb(context);
    },
    'turn-end': (context) => {
      tryMentalHerb(context);
    },
  },
};

function packMirrorStages(combatant: {
  statStages: Record<BattleStatKey, number>;
}): number {
  let data = 0;
  MIRROR_STAT_KEYS.forEach((stat, index) => {
    const stage = Math.max(-6, Math.min(6, combatant.statStages[stat]));
    data |= (stage + 6) << (index * 4);
  });
  return data;
}

function unpackMirrorStage(data: number, index: number): number {
  return ((data >> (index * 4)) & 0xf) - 6;
}

/**
 * Mirror Herb records the positive foe stat boosts gained since the holder
 * last checked, then copies them on the holder's first opportunity after any
 * move (or at the end of the turn) and consumes itself. A snapshot volatile
 * resets when the holder switches in, so boosts the foe already had on entry
 * are not copied.
 */
function tryMirrorHerb(context: BattleHandlerContext): void {
  const holder = context.active(context.side);
  if (holder.fainted || holder.hp <= 0) return;
  if (holder.heldItemId !== 'mirror-herb') return;
  const foe = context.active(context.opponent(context.side));
  const current = packMirrorStages(foe);
  const snapshot = context.getVolatile(context.side, MIRROR_HERB_SNAPSHOT);
  if (snapshot?.data === undefined) {
    context.setVolatile(context.side, {
      id: MIRROR_HERB_SNAPSHOT,
      data: current,
    });
    return;
  }
  const snapshotData = snapshot.data;
  const boosts: Partial<Record<BattleStatKey, number>> = {};
  let any = false;
  MIRROR_STAT_KEYS.forEach((stat, index) => {
    const delta =
      foe.statStages[stat] - unpackMirrorStage(snapshotData, index);
    if (delta > 0) {
      boosts[stat] = delta;
      any = true;
    }
  });
  if (!any) {
    context.setVolatile(context.side, {
      id: MIRROR_HERB_SNAPSHOT,
      data: current,
    });
    return;
  }
  context.activateItem(
    context.side,
    `${context.name(holder)}'s ${itemName(context, 'mirror-herb')} copied its foe's stat boosts!`,
  );
  context.consumeHeldItem(context.side);
  context.removeVolatile(context.side, MIRROR_HERB_SNAPSHOT);
  context.changeStages(context.side, boosts, {
    sourceSide: context.side,
    effectId: 'mirror-herb',
  });
}

const MIRROR_HERB: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'mirror-herb',
  hooks: {
    'switch-in': (context) => {
      const holder = context.active(context.side);
      if (holder.heldItemId !== 'mirror-herb') return;
      const foe = context.active(context.opponent(context.side));
      context.setVolatile(context.side, {
        id: MIRROR_HERB_SNAPSHOT,
        data: packMirrorStages(foe),
      });
    },
    'move-observed': (context) => {
      tryMirrorHerb(context);
    },
    'move-end': (context) => {
      tryMirrorHerb(context);
    },
    'turn-end': (context) => {
      tryMirrorHerb(context);
    },
  },
};

/**
 * Metronome boosts consecutive uses of the same move, from 1x on the first
 * use up to 2x on the sixth and later uses. The streak resets when a different
 * move is used, on a failed previous move, or after a turn in which the holder
 * did not move.
 */
const METRONOME: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'metronome',
  hooks: {
    'move-start': (context, event) => {
      if (event.side !== context.side) return;
      const active = context.active(context.side);
      if (active.heldItemId !== 'metronome') return;
      const previous = context.getVolatile(context.side, METRONOME_VOLATILE);
      const lastTurn = context.getVolatile(
        context.side,
        METRONOME_TURN_VOLATILE,
      );
      let count = 0;
      if (
        previous?.sourceMoveId === event.move.id &&
        lastTurn?.data === context.state.turn - 1 &&
        !active.lastMoveFailed
      ) {
        count = (previous.data ?? 0) + 1;
      }
      context.setVolatile(context.side, {
        id: METRONOME_VOLATILE,
        data: count,
        sourceMoveId: event.move.id,
      });
      context.setVolatile(context.side, {
        id: METRONOME_TURN_VOLATILE,
        data: context.state.turn,
      });
    },
    'modify-damage': (context, event) => {
      if (event.side !== event.current.side) return;
      const active = context.active(context.side);
      if (active.heldItemId !== 'metronome') return;
      const volatile = context.getVolatile(context.side, METRONOME_VOLATILE);
      const index = Math.min(Math.max(volatile?.data ?? 0, 0), 5);
      event.damage.finalMultiplier *=
        METRONOME_MULTIPLIERS[index]! / 4096;
    },
  },
};

/**
 * Micle Berry activates at the end of a turn at 25% HP (50% with Gluttony) and
 * grants the next move a 4915/4096 accuracy modifier. The lingering effect is
 * an item-owned volatile so it survives the Berry being consumed.
 */
const MICLE_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'micle-berry',
  hooks: {
    'turn-end': (context) => {
      const active = context.active(context.side);
      if (active.heldItemId !== 'micle-berry') return;
      if (context.getVolatile(context.side, MICLE_VOLATILE) !== undefined) {
        return;
      }
      if (!pinchThreshold(context)) return;
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemName(context, 'micle-berry')} boosted its accuracy!`,
      );
      context.consumeHeldItem(context.side);
      context.setVolatile(context.side, {
        id: MICLE_VOLATILE,
        handlerId: 'micle-berry',
        handlerKind: 'item',
        turnsRemaining: 2,
        sourceSide: context.side,
      });
    },
    'modify-accuracy': (context, event) => {
      if (context.side !== event.current.side) return;
      if (context.getVolatile(context.side, MICLE_VOLATILE) === undefined) {
        return;
      }
      if (OHKO_MOVE_IDS.has(event.move.id)) return;
      event.accuracy *= MICLE_ACCURACY_MULTIPLIER;
      context.removeVolatile(context.side, MICLE_VOLATILE);
      context.message(
        `${context.name(context.active(context.side))}'s ${itemName(context, 'micle-berry')} boosted its accuracy!`,
      );
    },
  },
};

function mistySeedActivation(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.fainted || active.hp <= 0) return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'misty-seed')} raised its Sp. Def!`,
  );
  context.consumeHeldItem(context.side);
  context.changeStages(
    context.side,
    { spd: 1 },
    { sourceSide: context.side, effectId: 'misty-seed' },
  );
}

/**
 * Misty Seed raises Sp. Def by one stage and is consumed when the holder is on
 * the field in Misty Terrain: on switch-in and whenever Misty Terrain is set.
 */
const MISTY_SEED: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'misty-seed',
  hooks: {
    'switch-in': (context) => {
      if (context.state.field.terrain?.kind !== 'misty') return;
      mistySeedActivation(context);
    },
    'field-set': (context, event) => {
      if (event.field !== 'terrain' || event.id !== 'misty') return;
      mistySeedActivation(context);
    },
  },
};

/**
 * Metal Powder doubles an untransformed Ditto's Defense. A transformed Ditto
 * has copied another species, so the holder must still be Ditto and not carry
 * the `transformed` marker.
 */
const METAL_POWDER: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'metal-powder',
  hooks: {
    'modify-damage': (context, event) => {
      if (event.side !== event.current.targetSide) return;
      const defenseStat =
        event.current.modifiers.defensiveStat ??
        (event.current.modifiers.category === 'physical' ? 'def' : 'spd');
      if (defenseStat !== 'def') return;
      if (!matchesSpecies(context, event.defender, 'ditto', 132)) return;
      if (
        event.defender.volatiles.some(
          (volatile) => volatile.id === 'transformed',
        )
      ) {
        return;
      }
      event.damage.defense = Math.floor(event.damage.defense * 2);
      context.activateItem(
        context.side,
        `The ${itemName(context, 'metal-powder')} boosted Ditto's Defense!`,
      );
    },
  },
};

/**
 * Muscle Band boosts physical moves by the Showdown 4505/4096 modifier.
 */
const MUSCLE_BAND: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'muscle-band',
  hooks: {
    'modify-damage': (context, event) => {
      if (event.side !== event.current.side) return;
      if (event.current.modifiers.category !== 'physical') return;
      event.damage.finalMultiplier *= MUSCLE_BAND_MULTIPLIER;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'muscle-band')} boosted the power of physical moves!`,
      );
    },
  },
};

/**
 * The Memories change Multi-Attack's type. The engine exposes the same point as
 * the move-start type modifier.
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
  LIGHT_CLAY,
  LOADED_DICE,
  critStageItem('lucky-punch', 'chansey', 113),
  LUM_BERRY,
  LUMINOUS_MOSS,
  withTakeProtection(palkiaBoostItem('lustrous-globe'), 'palkia', 484),
  palkiaBoostItem('lustrous-orb'),
  typeBoostItem('magnet', 'electric'),
  MAGO_BERRY,
  MARANGA_BERRY,
  withTakeProtection(typeBoostItem('meadow-plate', 'grass'), 'arceus', 493),
  MENTAL_HERB,
  typeBoostItem('metal-coat', 'steel'),
  METAL_POWDER,
  METRONOME,
  MICLE_BERRY,
  withTakeProtection(typeBoostItem('mind-plate', 'psychic'), 'arceus', 493),
  MIRROR_HERB,
  MISTY_SEED,
  MUSCLE_BAND,
  typeBoostItem('mystic-water', 'water'),
  typeBoostItem('never-melt-ice', 'ice'),
  NORMAL_GEM,
  resistanceBerry('occa-berry', 'fire'),
  critStageItem('old-stick', 'farfetchd', 83),
  resistanceBerry('passho-berry', 'water'),
  resistanceBerry('payapa-berry', 'psychic'),
  PECHA_BERRY,
  PERSIM_BERRY,
  PETAYA_BERRY,
  withTakeProtection(typeBoostItem('pixie-plate', 'fairy'), 'arceus', 493),
  typeBoostItem('poison-barb', 'poison'),
  withTakeProtection(
    memoryItem('poison-memory', 'poison'),
    'silvally',
    773,
  ),
].sort(byHandlerId);

export const BATTLE_ITEM_HANDLERS_M2_B2: readonly BattleHandlerImplementation[] =
  ITEM_HANDLERS;
