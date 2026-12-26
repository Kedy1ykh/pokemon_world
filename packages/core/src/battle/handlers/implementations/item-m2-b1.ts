import type { TypeId } from '../../../content';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import { confuseTarget } from './move-helpers';

/**
 * M2-05/06/07 remaining item handlers for batch item-b1 (issue #111).
 *
 * Behavior follows the pinned Gen IX/Showdown oracle. The batch covers
 * type-boosting items, the Giratina/Ogerpon signature items, pinch and
 * reaction Berries, and the generic held-item utility effects.
 */

const MIRACLE_SEED_MULTIPLIER = 4915 / 4096;
const LIFE_ORB_MULTIPLIER = 5324 / 4096;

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

function itemName(
  context: BattleHandlerContext,
  handlerId: string,
): string {
  return context.content.items[handlerId]?.name ?? handlerId;
}

function typeLabel(type: TypeId): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function typesLabel(types: readonly TypeId[]): string {
  if (types.length === 1) return `${typeLabel(types[0]!)}-type`;
  const labels = types.map(typeLabel);
  return `${labels.slice(0, -1).join(', ')}- and ${labels[labels.length - 1]!}-type`;
}

function typeBoostItem(
  handlerId: string,
  types: readonly TypeId[],
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-damage': (context, event) => {
        if (event.side !== event.current.side) return;
        if (!types.includes(event.current.modifiers.type)) return;
        event.damage.finalMultiplier *= MIRACLE_SEED_MULTIPLIER;
        context.activateItem(
          context.side,
          `The ${itemName(context, handlerId)} boosted the power of ${typesLabel(types)} moves!`,
        );
      },
    },
  };
}

function giratinaBoostItem(handlerId: string): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-damage': (context, event) => {
        if (event.side !== event.current.side) return;
        if (event.attacker.speciesId !== 'giratina') return;
        const type = event.current.modifiers.type;
        if (type !== 'ghost' && type !== 'dragon') return;
        event.damage.finalMultiplier *= MIRACLE_SEED_MULTIPLIER;
        context.activateItem(
          context.side,
          `The ${itemName(context, handlerId)} boosted Giratina's Ghost- and Dragon-type moves!`,
        );
      },
    },
  };
}

/**
 * Focus Sash lets a full-HP holder survive one otherwise fatal move hit at
 * 1 HP, consuming the sash. Only move damage counts; residual damage and a
 * holder that is already damaged do not activate it.
 */
const FOCUS_SASH: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'focus-sash',
  hooks: {
    'before-damage': (context, event) => {
      if (event.source !== 'move') return;
      if (event.remainingHp !== event.maxHp) return;
      if (event.amount < event.remainingHp) return;
      if (event.target.fainted) return;
      context.activateItem(
        context.side,
        `${context.name(event.target)} hung on using its Focus Sash!`,
      );
      context.consumeHeldItem(context.side);
      event.preventFaint = true;
    },
  },
};

/**
 * Leftovers restores 1/16 of the holder's maximum HP at the end of each turn.
 * It is not consumed and does nothing at full HP.
 */
const LEFTOVERS: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'leftovers',
  hooks: {
    'turn-end': (context) => {
      const active = context.active(context.side);
      if (active.fainted || active.hp <= 0) return;
      if (active.hp >= active.maxHp) return;
      const healed = context.applyHeal(
        context.side,
        Math.max(1, Math.floor(active.maxHp / 16)),
        { source: 'item' },
      );
      if (healed > 0) {
        context.activateItem(
          context.side,
          `${context.name(active)} restored a little HP using its Leftovers!`,
        );
      }
    },
  },
};

/**
 * Heavy-Duty Boots make the holder immune to every entry hazard. It is the
 * item-side half of the engine's `check-entry-hazard` hook.
 */
const HEAVY_DUTY_BOOTS: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'heavy-duty-boots',
  hooks: {
    'check-entry-hazard': (_context, event) => {
      event.immune = true;
    },
  },
};

/**
 * Iron Ball grounds the holder (negating Flying's Ground immunity and
 * enabling terrain and entry hazards) and halves its Speed.
 */
const IRON_BALL: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'iron-ball',
  hooks: {
    'check-grounded': (_context, event) => {
      event.grounded = true;
    },
    'modify-speed': (_context, event) => {
      event.speed *= 0.5;
    },
  },
};

/**
 * Lagging Tail applies Showdown's fractional priority of -0.1, putting the
 * holder last within its priority bracket without moving it to a lower one.
 */
const LAGGING_TAIL: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'lagging-tail',
  hooks: {
    'modify-priority': (_context, event) => {
      event.priority -= 0.1;
    },
  },
};

/**
 * Grip Claw extends a binding move's `partially-trapped` volatile to 8 turns
 * (Showdown's duration with Grip Claw) instead of the usual 5-6.
 */
const GRIP_CLAW: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'grip-claw',
  hooks: {
    'move-end': (context, event) => {
      if (event.current.hitSubstitute) return;
      const target = context.active(event.targetSide);
      if (target.fainted || target.hp <= 0) return;
      const volatile = context.getVolatile(
        event.targetSide,
        'partially-trapped',
      );
      if (volatile === undefined) return;
      if (volatile.sourceSide !== context.side) return;
      const holder = context.active(context.side);
      if (
        volatile.sourceInstanceId !== undefined &&
        volatile.sourceInstanceId !== holder.instanceId
      ) {
        return;
      }
      volatile.turnsRemaining = 8;
    },
  },
};

function pinchBerryHandler(
  handlerId: string,
  activate: (context: BattleHandlerContext) => void,
): BattleHandlerImplementation {
  function atThreshold(context: BattleHandlerContext): boolean {
    const active = context.active(context.side);
    if (active.fainted || active.hp <= 0) return false;
    if (active.hp <= Math.floor(active.maxHp / 4)) return true;
    return (
      active.abilityId === 'gluttony' &&
      active.hp <= Math.floor(active.maxHp / 2)
    );
  }
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'after-damage': (context, event) => {
        if (event.side !== context.side) return;
        if (!atThreshold(context)) return;
        activate(context);
      },
      'switch-in': (context) => {
        if (!atThreshold(context)) return;
        activate(context);
      },
    },
  };
}


const GANLON_BERRY = pinchBerryHandler('ganlon-berry', (context) => {
  const active = context.active(context.side);
  context.activateItem(
    context.side,
    `${context.name(active)}'s Ganlon Berry raised its Defense!`,
  );
  context.changeStages(
    context.side,
    { def: 1 },
    { sourceSide: context.side, effectId: 'ganlon-berry' },
  );
  context.consumeHeldItem(context.side);
});

const LIECHI_BERRY = pinchBerryHandler('liechi-berry', (context) => {
  const active = context.active(context.side);
  context.activateItem(
    context.side,
    `${context.name(active)}'s Liechi Berry raised its Attack!`,
  );
  context.changeStages(
    context.side,
    { atk: 1 },
    { sourceSide: context.side, effectId: 'liechi-berry' },
  );
  context.consumeHeldItem(context.side);
});

const LANSAT_BERRY = pinchBerryHandler('lansat-berry', (context) => {
  const active = context.active(context.side);
  context.activateItem(
    context.side,
    `${context.name(active)}'s Lansat Berry pumped it up!`,
  );
  if (context.getVolatile(context.side, 'focus-energy') === undefined) {
    const applied = context.setVolatile(context.side, {
      id: 'focus-energy',
      handlerId: 'focus-energy',
      sourceSide: context.side,
      sourceMoveId: 'lansat-berry',
    });
    if (applied) active.critStage += 2;
  }
  context.consumeHeldItem(context.side);
});

const IAPAPA_BERRY = pinchBerryHandler('iapapa-berry', (context) => {
  const active = context.active(context.side);
  context.activateItem(
    context.side,
    `${context.name(active)}'s Iapapa Berry restored its health!`,
  );
  context.applyHeal(
    context.side,
    Math.max(1, Math.floor(active.maxHp / 3)),
    { source: 'item' },
  );
  const nature = context.content.natures[active.natureId];
  if (nature?.decreasedStat === 'def') {
    confuseTarget(context, context.side, {
      sourceSide: context.side,
      sourceMoveId: 'iapapa-berry',
    });
  }
  context.consumeHeldItem(context.side);
});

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

const HABAN_BERRY = resistanceBerry('haban-berry', 'dragon');
const KASIB_BERRY = resistanceBerry('kasib-berry', 'ghost');
const KEBIA_BERRY = resistanceBerry('kebia-berry', 'poison');

const JABOCA_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'jaboca-berry',
  hooks: {
    'after-damage': (context, event) => {
      if (event.source !== 'move' || event.move === undefined) return;
      if (event.move.category !== 'physical') return;
      if (
        event.sourceSide === undefined ||
        event.sourceSide === context.side
      ) {
        return;
      }
      const holder = context.active(context.side);
      if (holder.fainted || holder.hp <= 0) return;
      const attacker = context.active(event.sourceSide);
      if (attacker.fainted || attacker.hp <= 0) return;
      if (attacker.abilityId === 'magic-guard') return;
      const amount = Math.max(1, Math.floor(attacker.maxHp / 8));
      context.activateItem(
        context.side,
        `${context.name(holder)}'s Jaboca Berry hurt ${context.name(attacker)}!`,
      );
      context.consumeHeldItem(context.side);
      context.applyDamage(event.sourceSide, amount, {
        source: 'item',
        sourceSide: context.side,
      });
    },
  },
};

const KEE_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'kee-berry',
  hooks: {
    'after-damage': (context, event) => {
      if (event.source !== 'move' || event.move === undefined) return;
      if (event.move.category !== 'physical') return;
      if (event.move.id === 'present') return;
      if (
        event.sourceSide === undefined ||
        event.sourceSide === context.side
      ) {
        return;
      }
      const active = context.active(context.side);
      if (active.fainted || active.hp <= 0) return;
      context.activateItem(
        context.side,
        `${context.name(active)}'s Kee Berry raised its Defense!`,
      );
      context.changeStages(
        context.side,
        { def: 1 },
        { sourceSide: context.side, effectId: 'kee-berry' },
      );
      context.consumeHeldItem(context.side);
    },
  },
};

function grassySeedActivation(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.fainted || active.hp <= 0) return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s Grassy Seed raised its Defense!`,
  );
  context.changeStages(
    context.side,
    { def: 1 },
    { sourceSide: context.side, effectId: 'grassy-seed' },
  );
  context.consumeHeldItem(context.side);
}

/**
 * Grassy Seed raises Defense by one stage and is consumed when the holder is
 * on the field in Grassy Terrain: on switch-in and whenever Grassy Terrain is
 * set.
 */
const GRASSY_SEED: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'grassy-seed',
  hooks: {
    'switch-in': (context) => {
      if (context.state.field.terrain?.kind !== 'grassy') return;
      grassySeedActivation(context);
    },
    'field-set': (context, event) => {
      if (event.field !== 'terrain' || event.id !== 'grassy') return;
      grassySeedActivation(context);
    },
  },
};

function weatherDurationItem(
  handlerId: string,
  weather: 'sun' | 'snow',
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-field-duration': (_context, event) => {
        if (event.field !== 'weather' || event.id !== weather) return;
        event.turns = 8;
      },
    },
  };
}

const HEAT_ROCK = weatherDurationItem('heat-rock', 'sun');
const ICY_ROCK = weatherDurationItem('icy-rock', 'snow');

const LIFE_ORB: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'life-orb',
  hooks: {
    'modify-damage': (context, event) => {
      if (event.side !== event.current.side) return;
      event.damage.finalMultiplier *= LIFE_ORB_MULTIPLIER;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'life-orb')} boosted the power of moves!`,
      );
    },
    'move-end': (context, event) => {
      if (event.current.damageDealt <= 0) return;
      if (event.move.category === 'status') return;
      if (event.flags.selfSwitchRequested) return;
      const active = context.active(context.side);
      if (active.fainted || active.hp <= 0) return;
      if (active.abilityId === 'magic-guard') return;
      const recoil = Math.max(1, Math.floor(active.maxHp / 10));
      const dealt = context.applyDamage(context.side, recoil, {
        source: 'item',
      });
      if (dealt > 0) {
        context.message(`${context.name(active)} was hurt by its Life Orb!`);
      }
    },
  },
};

const LIGHT_BALL: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'light-ball',
  hooks: {
    'modify-damage': (context, event) => {
      if (event.side !== event.current.side) return;
      if (event.attacker.speciesId !== 'pikachu') return;
      event.damage.attack *= 2;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'light-ball')} boosted Pikachu's Attack and Sp. Atk!`,
      );
    },
  },
};

const HEARTHFLAME_MASK: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'hearthflame-mask',
  hooks: {
    'modify-damage': (context, event) => {
      if (event.side !== event.current.side) return;
      if (event.attacker.formKey !== 'ogerpon-hearthflame-mask') return;
      event.damage.finalMultiplier *= MIRACLE_SEED_MULTIPLIER;
      context.activateItem(
        context.side,
        `The ${itemName(context, 'hearthflame-mask')} boosted Ogerpon's moves!`,
      );
    },
  },
};

/**
 * The Memories change Multi-Attack's type (and would key Silvally's form).
 * Multi-Attack's Showdown onModifyType reads the held Memory; the engine
 * exposes the same point as the move-start modifiers.
 */
function memoryItem(
  handlerId: string,
  moveType: TypeId,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'move-start': (_context, event) => {
        if (event.side !== event.current.side) return;
        if (event.move.id !== 'multi-attack') return;
        event.modifiers.type = moveType;
      },
    },
  };
}

const GHOST_MEMORY = memoryItem('ghost-memory', 'ghost');
const GRASS_MEMORY = memoryItem('grass-memory', 'grass');
const GROUND_MEMORY = memoryItem('ground-memory', 'ground');
const ICE_MEMORY = memoryItem('ice-memory', 'ice');

/**
 * Leppa Berry restores 10 PP to a move that has reached 0 PP (the first empty
 * slot, Showdown's moveSlots order) and is consumed.
 */
function tryLeppaBerry(context: BattleHandlerContext): void {
  const active = context.active(context.side);
  if (active.fainted || active.hp <= 0) return;
  if (!active.moves.some((slot) => slot.pp === 0)) return;
  const slot = active.moves.find((entry) => entry.pp === 0);
  if (slot === undefined) return;
  context.activateItem(
    context.side,
    `${context.name(active)}'s Leppa Berry restored its PP!`,
  );
  slot.pp = Math.min(slot.maxPp, slot.pp + 10);
  context.message(
    `${context.name(active)} restored PP to its ${context.content.moves[slot.moveId]?.name ?? slot.moveId}!`,
  );
  context.consumeHeldItem(context.side);
}

const LEPPA_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'leppa-berry',
  hooks: {
    'move-end': (context) => {
      tryLeppaBerry(context);
    },
    'switch-in': (context) => {
      tryLeppaBerry(context);
    },
    'turn-end': (context) => {
      tryLeppaBerry(context);
    },
  },
};

/**
 * King's Rock adds a 10% flinch secondary to damaging moves that do not
 * already have a flinch secondary. The roll uses the normal secondary gates,
 * so Serene Grace can raise it and Shield Dust / Covert Cloak can block it.
 * It runs per hit, matching Showdown's secondary application on multi-hit
 * moves.
 */
const KINGS_ROCK: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'kings-rock',
  hooks: {
    'modify-damage': (context, event) => {
      if (event.side !== event.current.side) return;
      if (event.current.hitSubstitute) return;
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

export const BATTLE_ITEM_HANDLERS_M2_B1: readonly BattleHandlerImplementation[] =
  [
    typeBoostItem('hard-stone', ['rock']),
    typeBoostItem('icicle-plate', ['ice']),
    typeBoostItem('insect-plate', ['bug']),
    typeBoostItem('iron-plate', ['steel']),
    giratinaBoostItem('griseous-core'),
    giratinaBoostItem('griseous-orb'),
    FOCUS_SASH,
    LEFTOVERS,
    HEAVY_DUTY_BOOTS,
    IRON_BALL,
    LAGGING_TAIL,
    GRIP_CLAW,
    GANLON_BERRY,
    LIECHI_BERRY,
    LANSAT_BERRY,
    IAPAPA_BERRY,
    HABAN_BERRY,
    KASIB_BERRY,
    KEBIA_BERRY,
    JABOCA_BERRY,
    KEE_BERRY,
    GRASSY_SEED,
    HEAT_ROCK,
    ICY_ROCK,
    LIFE_ORB,
    LIGHT_BALL,
    HEARTHFLAME_MASK,
    GHOST_MEMORY,
    GRASS_MEMORY,
    GROUND_MEMORY,
    ICE_MEMORY,
    LEPPA_BERRY,
    KINGS_ROCK,
  ].sort(byHandlerId);
