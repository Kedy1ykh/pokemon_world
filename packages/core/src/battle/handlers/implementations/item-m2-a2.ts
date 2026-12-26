import type { TypeId } from '../../../content';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import type { BattleSideId } from '../../types';
import { confuseTarget } from './move-helpers';

/**
 * M2-05/06/07 remaining item handlers for batch item-a2 (issue #110).
 *
 * Behavior follows the pinned Gen IX/Showdown oracle in `.scratch`. The
 * handlers only subscribe to the engine's trigger points and use the handler
 * context to mutate the battle.
 */

/** Showdown `chainModify([4915, 4096])`: ~1.2x item modifiers. */
const TYPE_BOOST_MULTIPLIER = 4915 / 4096;

const ARCEUS_DEX_NUMBER = 493;
const SILVALLY_DEX_NUMBER = 773;
const GENESECT_DEX_NUMBER = 649;
const OGERPON_DEX_NUMBER = 1017;
const CLAMPERL_DEX_NUMBER = 366;

interface SignatureSpecies {
  readonly dexNumber: number;
  readonly ids: readonly string[];
}

const ARCEUS: SignatureSpecies = {
  dexNumber: ARCEUS_DEX_NUMBER,
  ids: ['arceus'],
};
const SILVALLY: SignatureSpecies = {
  dexNumber: SILVALLY_DEX_NUMBER,
  ids: ['silvally'],
};
const GENESECT: SignatureSpecies = {
  dexNumber: GENESECT_DEX_NUMBER,
  ids: ['genesect'],
};
const OGERPON: SignatureSpecies = {
  dexNumber: OGERPON_DEX_NUMBER,
  ids: ['ogerpon'],
};
const CLAMPERL: SignatureSpecies = {
  dexNumber: CLAMPERL_DEX_NUMBER,
  ids: ['clamperl'],
};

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

function speciesMatches(
  context: BattleHandlerContext,
  side: BattleSideId,
  signature: SignatureSpecies,
): boolean {
  const combatant = context.active(side);
  const species = context.content.species[combatant.speciesId];
  if (species?.dexNumber === signature.dexNumber) return true;
  return signature.ids.includes(combatant.speciesId);
}

/**
 * Showdown's `onTakeItem` protection: an item carrying a species restriction
 * cannot be taken when the holder (or, for the Memories/Drives/Plates, the
 * taking Pokémon) is that species.
 */
function withTakeProtection(
  handler: BattleHandlerImplementation,
  signature: SignatureSpecies,
  options: { holderOnly?: boolean } = {},
): BattleHandlerImplementation {
  return {
    ...handler,
    hooks: {
      ...handler.hooks,
      'check-take-item': (context, event) => {
        if (speciesMatches(context, event.holderSide, signature)) {
          event.blocked = true;
          return;
        }
        if (options.holderOnly === true) return;
        if (speciesMatches(context, event.sourceSide, signature)) {
          event.blocked = true;
        }
      },
    },
  };
}

/**
 * Type-boosting items multiply damage from their type by Showdown's
 * `chainModify([4915, 4096])`. Plates and type-boost items are passive and
 * stay held.
 */
function typeBoostItem(
  handlerId: string,
  types: readonly TypeId[],
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        const type = event.current.modifiers.type;
        if (!types.includes(type)) return;
        event.damage.finalMultiplier *= TYPE_BOOST_MULTIPLIER;
        context.activateItem(
          context.side,
          `The ${itemName(context, handlerId)} boosted the power of ${typeLabel(type)}-type moves!`,
        );
      },
    },
  };
}

/**
 * Ogerpon's Cornerstone Mask boosts only attacks made while the holder is in
 * Ogerpon-Cornerstone form (Showdown checks the base species name).
 */
function ogerponFormBoostItem(handlerId: string): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.attacker.formKey !== 'ogerpon-cornerstone-mask') return;
        event.damage.finalMultiplier *= TYPE_BOOST_MULTIPLIER;
        context.activateItem(
          context.side,
          `The ${itemName(context, handlerId)} boosted Ogerpon's moves!`,
        );
      },
    },
  };
}

/**
 * Memories change Multi-Attack's type and Drives change Techno Blast's type.
 * The engine exposes the Showdown `onModifyType` point as move-start
 * modifiers.
 */
function moveTypeOverrideItem(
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
 * Type-resist Berries halve damage from a matching super-effective move and
 * are consumed. A substitute absorbing the hit does not expose the holder.
 */
function resistanceBerryItem(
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
        context.activateItem(
          context.side,
          `${context.name(context.active(context.side))}'s ${itemName(context, handlerId)} weakened the damage!`,
        );
        event.damage.finalMultiplier *= 0.5;
        context.consumeHeldItem(context.side);
      },
    },
  };
}

const COLBUR_BERRY = resistanceBerryItem('colbur-berry', 'dark');

/**
 * Expert Belt boosts super-effective moves by Showdown's 4915/4096 modifier.
 */
const EXPERT_BELT: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'expert-belt',
  hooks: {
    'modify-damage': (context, event) => {
      if (context.side !== event.current.side) return;
      if (event.damage.typeEffectiveness <= 1) return;
      event.damage.finalMultiplier *= TYPE_BOOST_MULTIPLIER;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'expert-belt')} boosted the power of super-effective moves!`,
      );
    },
  },
};

/**
 * Eviolite multiplies the Defense and Sp. Def of a Pokémon that can still
 * evolve by 1.5 (Showdown checks `baseSpecies.nfe`).
 */
const EVIOLITE: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'eviolite',
  hooks: {
    'modify-damage': (context, event) => {
      if (context.side !== event.current.targetSide) return;
      const defender = context.active(context.side);
      if (context.content.species[defender.speciesId]?.isNfe !== true) return;
      event.damage.defense = Math.floor(event.damage.defense * 1.5);
      context.activateItem(
        context.side,
        `${context.name(defender)}'s ${itemName(context, 'eviolite')} boosted its Defense and Sp. Def!`,
      );
    },
  },
};

const DEEP_SEA_SCALE: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'deep-sea-scale',
  hooks: {
    'modify-damage': (context, event) => {
      if (context.side !== event.current.targetSide) return;
      if (event.current.modifiers.category !== 'special') return;
      if (!speciesMatches(context, context.side, CLAMPERL)) return;
      event.damage.defense = Math.floor(event.damage.defense * 2);
      context.activateItem(
        context.side,
        `The ${itemName(context, 'deep-sea-scale')} boosted Clamperl's Sp. Def!`,
      );
    },
  },
};

const DEEP_SEA_TOOTH: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'deep-sea-tooth',
  hooks: {
    'modify-damage': (context, event) => {
      if (context.side !== event.current.side) return;
      if (event.current.modifiers.category !== 'special') return;
      if (!speciesMatches(context, context.side, CLAMPERL)) return;
      event.damage.attack = Math.floor(event.damage.attack * 2);
      context.activateItem(
        context.side,
        `The ${itemName(context, 'deep-sea-tooth')} boosted Clamperl's Sp. Atk!`,
      );
    },
  },
};

/**
 * Covert Cloak filters out every opposing secondary effect while preserving
 * secondary effects that target the move's user (Showdown's `effect.self`).
 */
const COVERT_CLOAK: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'covert-cloak',
  hooks: {
    'block-secondary': (context, event) => {
      if (context.side !== event.side) return;
      if (event.selfTargeted) return;
      event.blocked = true;
      context.activateItem(
        context.side,
        `${context.name(context.active(context.side))}'s ${itemName(context, 'covert-cloak')} protected it from the secondary effect!`,
      );
    },
  },
};

/**
 * Focus Band has a 1-in-10 chance to leave its holder at 1 HP after a fatal
 * move hit. It is reusable, so it is never consumed.
 */
const FOCUS_BAND: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'focus-band',
  hooks: {
    'before-damage': (context, event) => {
      if (event.side !== context.side) return;
      if (event.source !== 'move') return;
      if (event.target.fainted) return;
      if (event.amount < event.remainingHp) return;
      if (context.rng.nextInt(10) !== 0) return;
      context.activateItem(
        context.side,
        `${context.name(event.target)} hung on using its ${itemName(context, 'focus-band')}!`,
      );
      event.preventFaint = true;
    },
  },
};

function pinchThresholdReached(context: BattleHandlerContext): boolean {
  const active = context.active(context.side);
  if (active.fainted || active.hp <= 0) return false;
  if (active.hp * 4 <= active.maxHp) return true;
  return active.abilityId === 'gluttony' && active.hp * 2 <= active.maxHp;
}

function pinchBerryItem(
  handlerId: string,
  activate: (context: BattleHandlerContext) => void,
): BattleHandlerImplementation {
  function tryActivate(context: BattleHandlerContext): void {
    if (!pinchThresholdReached(context)) return;
    activate(context);
  }
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'after-damage': (context, event) => {
        if (event.side !== context.side) return;
        tryActivate(context);
      },
      'switch-in': (context) => tryActivate(context),
      'turn-end': (context) => tryActivate(context),
    },
  };
}

const FIGY_BERRY = pinchBerryItem('figy-berry', (context) => {
  const active = context.active(context.side);
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'figy-berry')} restored its health!`,
  );
  context.applyHeal(context.side, Math.max(1, Math.floor(active.maxHp / 3)), {
    source: 'item',
  });
  const nature = context.content.natures[active.natureId];
  if (nature?.decreasedStat === 'atk') {
    confuseTarget(context, context.side, {
      sourceSide: context.side,
      sourceMoveId: 'figy-berry',
    });
  }
  context.consumeHeldItem(context.side);
});

/**
 * Enigma Berry restores a quarter of maximum HP after a super-effective move
 * hits its holder, then is consumed.
 */
const ENIGMA_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'enigma-berry',
  hooks: {
    'after-damage': (context, event) => {
      if (event.side !== context.side) return;
      if (event.source !== 'move') return;
      if (event.current === undefined) return;
      if (event.current.hitSubstitute) return;
      const active = context.active(context.side);
      if (active.fainted || active.hp <= 0) return;
      if (
        context.typeEffectiveness(
          event.current.modifiers.type,
          context.side,
        ) <= 1
      ) {
        return;
      }
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemName(context, 'enigma-berry')} restored its health!`,
      );
      context.applyHeal(
        context.side,
        Math.max(1, Math.floor(active.maxHp / 4)),
        { source: 'item' },
      );
      context.consumeHeldItem(context.side);
    },
  },
};

/**
 * Flame Orb tries to burn its holder at the end of each turn. Type immunity,
 * an existing status, or a blocking Ability all leave the Orb held.
 */
const FLAME_ORB: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'flame-orb',
  hooks: {
    'turn-end': (context) => {
      const active = context.active(context.side);
      if (active.fainted || active.hp <= 0) return;
      if (active.status !== null) return;
      context.applyStatus(context.side, 'brn', { sourceSide: context.side });
    },
  },
};

/**
 * Custap Berry adds Showdown's fractional priority of +0.1 for a holder at a
 * quarter HP (or half with Gluttony), but only when the move's priority is
 * not already positive.
 */
const CUSTAP_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'custap-berry',
  hooks: {
    'modify-priority': (context, event) => {
      if (event.priority > 0) return;
      const active = context.active(context.side);
      if (
        event.move.category === 'status' &&
        active.abilityId === 'mycelium-might'
      ) {
        return;
      }
      if (!pinchThresholdReached(context)) return;
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemName(context, 'custap-berry')} let it move first!`,
      );
      context.consumeHeldItem(context.side);
      event.priority += 0.1;
    },
  },
};

function activateElectricSeed(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.fainted || active.hp <= 0) return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s ${itemName(context, 'electric-seed')} raised its Defense!`,
  );
  context.changeStages(
    context.side,
    { def: 1 },
    { sourceSide: context.side, effectId: 'electric-seed' },
  );
  context.consumeHeldItem(context.side);
}

/**
 * Electric Seed raises Defense by one stage and is consumed in Electric
 * Terrain: on switch-in and whenever Electric Terrain is set.
 */
const ELECTRIC_SEED: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'electric-seed',
  hooks: {
    'switch-in': (context) => {
      if (context.state.field.terrain?.kind !== 'electric') return;
      activateElectricSeed(context);
    },
    'field-set': (context, event) => {
      if (event.field !== 'terrain' || event.id !== 'electric') return;
      activateElectricSeed(context);
    },
  },
};

const DAMP_ROCK: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'damp-rock',
  hooks: {
    'modify-field-duration': (_context, event) => {
      if (event.field !== 'weather' || event.id !== 'rain') return;
      event.turns = 8;
    },
  },
};

function hasUsableBench(
  context: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  const sideState = context.state[side];
  return sideState.party.some(
    (combatant, index) =>
      index !== sideState.activeIndex &&
      !combatant.fainted &&
      combatant.hp > 0,
  );
}

/**
 * Destiny Knot infatuates the source when its holder becomes infatuated by a
 * move or Ability (Showdown's `onAttract`). The `destiny-knot` source marker
 * stops two holders from attracting each other in an endless loop.
 */
const DESTINY_KNOT: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'destiny-knot',
  hooks: {
    'check-volatile': (context, event) => {
      if (event.volatile.id !== 'attract') return;
      if (event.volatile.sourceMoveId === 'destiny-knot') return;
      const sourceSide = event.volatile.sourceSide;
      if (sourceSide === undefined || sourceSide === context.side) return;
      if (context.getVolatile(sourceSide, 'attract') !== undefined) return;
      const holder = context.active(context.side);
      const source = context.active(sourceSide);
      if (holder.fainted || holder.hp <= 0) return;
      if (source.fainted || source.hp <= 0) return;
      const oppositeGenders =
        (holder.gender === 'male' && source.gender === 'female') ||
        (holder.gender === 'female' && source.gender === 'male');
      if (!oppositeGenders) return;
      context.setVolatile(sourceSide, {
        id: 'attract',
        handlerId: 'attract',
        sourceSide: context.side,
        sourceInstanceId: holder.instanceId,
        sourceMoveId: 'destiny-knot',
      });
    },
  },
};

/**
 * Eject Button switches its holder out after an opposing damaging move hits
 * it, consuming the item. It never activates for status moves, future
 * attacks, a Substitute hit, a fainted holder, or when no bench is usable.
 */
const EJECT_BUTTON: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'eject-button',
  hooks: {
    'move-observed': (context, event) => {
      if (event.side !== context.side) return;
      if (event.current.targetSide !== context.side) return;
      if (event.current.side === context.side) return;
      if (!event.current.hit || event.current.hitSubstitute) return;
      if (event.move.category === 'status') return;
      if (event.move.flags.includes('futuremove')) return;
      const active = context.active(context.side);
      if (active.fainted || active.hp <= 0) return;
      if (
        event.flags.forceTargetSwitch ||
        event.flags.targetSelfSwitchRequested
      ) {
        return;
      }
      if (!hasUsableBench(context, context.side)) return;
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemName(context, 'eject-button')} activated!`,
      );
      context.consumeHeldItem(context.side);
      // Showdown's Eject Button sets the attacker's switchFlag to false, so a
      // U-turn-style self-switch is canceled in favor of the holder leaving.
      if (event.flags.selfSwitchRequested) {
        event.flags.selfSwitchRequested = false;
        event.flags.selfSwitchTransfer = false;
        event.flags.selfSwitchVolatileIds = null;
      }
      context.requestSelfSwitch(context.side);
    },
  },
};

/**
 * Eject Pack switches its holder out after any stat drop, including
 * self-inflicted ones and Intimidate. Parting Shot is the explicit Showdown
 * exception.
 */
const EJECT_PACK: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'eject-pack',
  hooks: {
    'after-stat-stage': (context, event) => {
      if (event.side !== context.side) return;
      if (event.delta >= 0) return;
      if (context.currentMove?.move.id === 'parting-shot') return;
      const active = context.active(context.side);
      if (active.fainted || active.hp <= 0) return;
      if (context.currentMove !== null) {
        const flags = context.currentMove.flags;
        if (
          flags.selfSwitchRequested ||
          flags.forceTargetSwitch ||
          flags.targetSelfSwitchRequested
        ) {
          return;
        }
      }
      if (!hasUsableBench(context, context.side)) return;
      context.activateItem(
        context.side,
        `${context.name(active)}'s ${itemName(context, 'eject-pack')} activated!`,
      );
      context.consumeHeldItem(context.side);
      context.requestSelfSwitch(context.side);
    },
  },
};

const FLOAT_STONE: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'float-stone',
  hooks: {
    'modify-weight': (_context, event) => {
      event.weightKg = Math.trunc(event.weightKg / 2);
    },
  },
};

const ITEM_HANDLERS: readonly BattleHandlerImplementation[] = [
  COLBUR_BERRY,
  COVERT_CLOAK,
  DEEP_SEA_SCALE,
  DEEP_SEA_TOOTH,
  EVIOLITE,
  ENIGMA_BERRY,
  FIGY_BERRY,
  EXPERT_BELT,
  FLAME_ORB,
  FOCUS_BAND,
  CUSTAP_BERRY,
  DAMP_ROCK,
  ELECTRIC_SEED,
  DESTINY_KNOT,
  EJECT_BUTTON,
  EJECT_PACK,
  FLOAT_STONE,
  typeBoostItem('dragon-fang', ['dragon']),
  typeBoostItem('fairy-feather', ['fairy']),
  withTakeProtection(typeBoostItem('draco-plate', ['dragon']), ARCEUS),
  withTakeProtection(typeBoostItem('dread-plate', ['dark']), ARCEUS),
  withTakeProtection(typeBoostItem('earth-plate', ['ground']), ARCEUS),
  withTakeProtection(typeBoostItem('fist-plate', ['fighting']), ARCEUS),
  withTakeProtection(typeBoostItem('flame-plate', ['fire']), ARCEUS),
  withTakeProtection(
    ogerponFormBoostItem('cornerstone-mask'),
    OGERPON,
    { holderOnly: true },
  ),
  withTakeProtection(
    moveTypeOverrideItem('dark-memory', 'multi-attack', 'dark'),
    SILVALLY,
  ),
  withTakeProtection(
    moveTypeOverrideItem('dragon-memory', 'multi-attack', 'dragon'),
    SILVALLY,
  ),
  withTakeProtection(
    moveTypeOverrideItem('electric-memory', 'multi-attack', 'electric'),
    SILVALLY,
  ),
  withTakeProtection(
    moveTypeOverrideItem('fairy-memory', 'multi-attack', 'fairy'),
    SILVALLY,
  ),
  withTakeProtection(
    moveTypeOverrideItem('fighting-memory', 'multi-attack', 'fighting'),
    SILVALLY,
  ),
  withTakeProtection(
    moveTypeOverrideItem('fire-memory', 'multi-attack', 'fire'),
    SILVALLY,
  ),
  withTakeProtection(
    moveTypeOverrideItem('flying-memory', 'multi-attack', 'flying'),
    SILVALLY,
  ),
  withTakeProtection(
    moveTypeOverrideItem('douse-drive', 'techno-blast', 'water'),
    GENESECT,
  ),
];

export const BATTLE_ITEM_HANDLERS_M2_A2: readonly BattleHandlerImplementation[] =
  [...ITEM_HANDLERS].sort(byHandlerId);
