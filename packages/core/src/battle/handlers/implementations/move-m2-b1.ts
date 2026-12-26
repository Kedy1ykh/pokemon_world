import type { BattleHandlerImplementation } from '../registry';
import type { BattleHandlerContext } from '../context';
import { statStageMultiplier } from '../../stages';
import type { BattleSideId, BattleStatKey } from '../../types';
import { confuseTarget, failMove } from './move-helpers';

function isUsable(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const combatant = ctx.active(side);
  return !combatant.fainted && combatant.hp > 0;
}

/**
 * Fling base power per canonical item id. Showdown's Dex fills defaults for
 * berries (10), plates (90), drives (70), memories (50) and Mega Stones (80);
 * explicit item.Fling values come from the pinned data/items.ts oracle. Mega
 * Stones are outside the admitted item set.
 */
const FLING_POWERS: Readonly<Record<string, number>> = {
  'ability-shield': 30,
  'absorb-bulb': 30,
  'adamant-orb': 60,
  'adrenaline-orb': 30,
  'aguav-berry': 10,
  'air-balloon': 10,
  'apicot-berry': 10,
  'aspear-berry': 10,
  'assault-vest': 80,
  'auspicious-armor': 30,
  'babiri-berry': 10,
  'big-root': 10,
  'binding-band': 30,
  'black-belt': 30,
  'black-glasses': 30,
  'black-sludge': 30,
  'blunder-policy': 80,
  'booster-energy': 30,
  'bright-powder': 10,
  'bug-memory': 50,
  'burn-drive': 70,
  'cell-battery': 30,
  'charcoal': 30,
  'charti-berry': 10,
  'cheri-berry': 10,
  'chesto-berry': 10,
  'chilan-berry': 10,
  'chill-drive': 70,
  'choice-band': 10,
  'choice-scarf': 10,
  'choice-specs': 10,
  'chople-berry': 10,
  'clear-amulet': 30,
  'coba-berry': 10,
  'colbur-berry': 10,
  'cornerstone-mask': 60,
  'covert-cloak': 30,
  'cracked-pot': 80,
  'custap-berry': 10,
  'damp-rock': 60,
  'dark-memory': 50,
  'dawn-stone': 80,
  'deep-sea-scale': 30,
  'deep-sea-tooth': 90,
  'destiny-knot': 10,
  'douse-drive': 70,
  'draco-plate': 90,
  'dragon-fang': 70,
  'dragon-memory': 50,
  'dragon-scale': 30,
  'dread-plate': 90,
  'dubious-disc': 50,
  'dusk-stone': 80,
  'earth-plate': 90,
  'eject-button': 30,
  'eject-pack': 50,
  'electirizer': 80,
  'electric-memory': 50,
  'electric-seed': 10,
  'enigma-berry': 10,
  'eviolite': 40,
  'expert-belt': 10,
  'fairy-feather': 10,
  'fairy-memory': 50,
  'fighting-memory': 50,
  'figy-berry': 10,
  'fire-memory': 50,
  'fire-stone': 30,
  'fist-plate': 90,
  'flame-orb': 30,
  'flame-plate': 90,
  'float-stone': 30,
  'flying-memory': 50,
  'focus-band': 10,
  'focus-sash': 10,
  'galarica-cuff': 30,
  'galarica-wreath': 30,
  'ganlon-berry': 10,
  'ghost-memory': 50,
  'grass-memory': 50,
  'grassy-seed': 10,
  'grip-claw': 90,
  'griseous-orb': 60,
  'ground-memory': 50,
  'haban-berry': 10,
  'hard-stone': 100,
  'hearthflame-mask': 60,
  'heat-rock': 60,
  'heavy-duty-boots': 80,
  'iapapa-berry': 10,
  'ice-memory': 50,
  'ice-stone': 30,
  'icicle-plate': 90,
  'icy-rock': 40,
  'insect-plate': 90,
  'iron-ball': 130,
  'iron-plate': 90,
  'jaboca-berry': 10,
  'kasib-berry': 10,
  'kebia-berry': 10,
  'kee-berry': 10,
  'kings-rock': 30,
  'lagging-tail': 10,
  'lansat-berry': 10,
  'leaf-stone': 30,
  'leftovers': 10,
  'leppa-berry': 10,
  'liechi-berry': 10,
  'life-orb': 30,
  'light-ball': 30,
  'light-clay': 30,
  'loaded-dice': 30,
  'lucky-punch': 40,
  'lum-berry': 10,
  'luminous-moss': 30,
  'lustrous-orb': 60,
  'magmarizer': 80,
  'magnet': 30,
  'mago-berry': 10,
  'malicious-armor': 30,
  'maranga-berry': 10,
  'meadow-plate': 90,
  'mental-herb': 10,
  'metal-coat': 30,
  'metal-powder': 10,
  'metronome': 30,
  'micle-berry': 10,
  'mind-plate': 90,
  'miracle-seed': 30,
  'mirror-herb': 30,
  'misty-seed': 10,
  'moon-stone': 30,
  'muscle-band': 10,
  'mystic-water': 30,
  'never-melt-ice': 30,
  'occa-berry': 10,
  'old-stick': 60,
  'oran-berry': 10,
  'oval-stone': 80,
  'passho-berry': 10,
  'payapa-berry': 10,
  'pecha-berry': 10,
  'persim-berry': 10,
  'petaya-berry': 10,
  'pixie-plate': 90,
  'poison-barb': 70,
  'poison-memory': 50,
  'power-anklet': 70,
  'power-band': 70,
  'power-belt': 70,
  'power-bracer': 70,
  'power-herb': 10,
  'power-lens': 70,
  'power-weight': 70,
  'prism-scale': 30,
  'protective-pads': 30,
  'protector': 80,
  'psychic-memory': 50,
  'psychic-seed': 10,
  'punching-glove': 30,
  'quick-claw': 80,
  'quick-powder': 10,
  'rawst-berry': 10,
  'razor-claw': 80,
  'razor-fang': 30,
  'reaper-cloth': 10,
  'red-card': 10,
  'rindo-berry': 10,
  'ring-target': 10,
  'rock-memory': 50,
  'rocky-helmet': 60,
  'room-service': 100,
  'roseli-berry': 10,
  'rowap-berry': 10,
  'sachet': 80,
  'safety-goggles': 80,
  'salac-berry': 10,
  'scope-lens': 30,
  'sharp-beak': 50,
  'shed-shell': 10,
  'shell-bell': 30,
  'shiny-stone': 80,
  'shock-drive': 70,
  'shuca-berry': 10,
  'silk-scarf': 10,
  'silver-powder': 10,
  'sitrus-berry': 10,
  'sky-plate': 90,
  'smooth-rock': 10,
  'snowball': 30,
  'soft-sand': 10,
  'soul-dew': 30,
  'spell-tag': 30,
  'splash-plate': 90,
  'spooky-plate': 90,
  'starf-berry': 10,
  'steel-memory': 50,
  'stick': 60,
  'sticky-barb': 80,
  'stone-plate': 90,
  'strawberry-sweet': 10,
  'sun-stone': 30,
  'sweet-apple': 30,
  'syrupy-apple': 30,
  'tanga-berry': 10,
  'tart-apple': 30,
  'terrain-extender': 60,
  'thick-club': 90,
  'throat-spray': 30,
  'thunder-stone': 30,
  'toxic-orb': 30,
  'toxic-plate': 90,
  'twisted-spoon': 30,
  'unremarkable-teacup': 80,
  'up-grade': 30,
  'utility-umbrella': 60,
  'wacan-berry': 10,
  'water-memory': 50,
  'water-stone': 30,
  'weakness-policy': 80,
  'wellspring-mask': 60,
  'whipped-dream': 80,
  'white-herb': 10,
  'wide-lens': 10,
  'wiki-berry': 10,
  'wise-glasses': 10,
  'yache-berry': 10,
  'zap-plate': 90,
  'zoom-lens': 10,
};

const FLING_ITEM_EFFECTS: Readonly<
  Record<string, { status?: 'brn' | 'par' | 'psn' | 'tox'; flinch?: true }>
> = {
  'flame-orb': { status: 'brn' },
  'kings-rock': { flinch: true },
  'light-ball': { status: 'par' },
  'poison-barb': { status: 'psn' },
  'razor-fang': { flinch: true },
  'toxic-orb': { status: 'tox' },
};

const CANNOT_SUPPRESS_ABILITIES: ReadonlySet<string> = new Set([
  'comatose',
  'disguise',
  'gulp-missile',
  'ice-face',
  'lingering-aroma',
  'multitype',
  'mummy',
  'neutralizing-gas',
  'power-construct',
  'rks-system',
  'schooling',
  'shields-down',
  'stance-change',
  'zen-mode',
  'zero-to-hero',
]);

const BERRY_FLAVOR_STAT: Readonly<Record<string, BattleStatKey>> = {
  'figy-berry': 'atk',
  'wiki-berry': 'spa',
  'mago-berry': 'spe',
  'aguav-berry': 'spd',
  'iapapa-berry': 'def',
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
 * Fling lets the target eat a thrown Berry through the item's Eat event, which
 * the item milestone does not expose as a battle hook, so the accepted onEat
 * semantics live here for the thrown item.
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
      confuseTarget(ctx, consumerSide, {
        sourceSide: consumerSide,
        sourceMoveId: itemId,
      });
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

/** M2-05/06/07 remaining move handlers for batch move-b1 (issue #104). */
export const BATTLE_MOVE_HANDLERS_M2_B1: readonly BattleHandlerImplementation[] = [
  {
    kind: 'move',
    handlerId: 'first-impression',
    hooks: {
      'move-start': (ctx, event) => {
        // Showdown checks activeMoveActions, which the engine increments
        // before the move-start hook fires.
        if (ctx.active(ctx.side).moveActions > 1) {
          event.modifiers.fail = true;
        }
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'fishious-rend',
    hooks: {
      'move-effect': (ctx, event) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        // Showdown doubles when the target newly switched or will still
        // take a move action this turn.
        const pendingTargetAction = ctx.state.pendingTurn?.actions.find(
          (entry) => entry.side === targetSide,
        );
        const willMove = pendingTargetAction?.choice.type === 'move';
        const newlySwitched =
          target.moveActions === 0 && ctx.state[targetSide].actedThisTurn;
        event.modifiers.power = willMove || newlySwitched ? 170 : 85;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'fissure',
    hooks: {
      'move-start': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const target = ctx.active(ctx.opponent(ctx.side));
        if (target.level > user.level) {
          event.modifiers.fail = true;
          event.modifiers.failMessage = `It doesn't affect ${ctx.name(target)}...`;
          return;
        }
        // OHKO accuracy: 30% plus the user's level lead, ignoring accuracy
        // and evasion stages.
        const baseAccuracy = 30 + (user.level - target.level);
        // Gravity is applied by the engine after move hooks. OHKO moves use
        // the Accuracy event, not ModifyAccuracy, so compensate here to keep
        // their unmodified accuracy while Gravity is active.
        event.modifiers.accuracy =
          ctx.state.field.gravityTurns > 0
            ? Math.ceil((baseAccuracy * 4096 - 2047) / 6840)
            : baseAccuracy;
        event.modifiers.ignoreAttackerStages = true;
        event.modifiers.ignoreDefenderEvasion = true;
      },
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        ctx.applyDamage(targetSide, target.hp, {
          source: 'move',
          sourceSide: ctx.side,
          moveId: 'fissure',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'flame-burst',
    hooks: {
      'move-effect': (ctx) => {
        // In a single battle the target has no adjacent ally, so the splash
        // damage branch has no other active combatant to reach.
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'fleur-cannon',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.changeStages(ctx.side, { spa: -2 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'focus-punch',
    hooks: {
      'move-start': (ctx, event) => {
        const user = ctx.active(ctx.side);
        if (user.damageTakenThisTurn === null) return;
        event.modifiers.fail = true;
        event.modifiers.failMessage = `${ctx.name(user)} lost its focus and couldn't move!`;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'follow-me',
    hooks: {
      'move-effect': (ctx) => {
        // Showdown's onTry requires more than one active Pokémon per half;
        // the headless engine is a single battle, so Follow Me always fails.
        failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'forests-curse',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        if (target.types.includes('grass')) {
          failMove(ctx);
          return;
        }
        target.types.push('grass');
        ctx.setVolatile(targetSide, {
          id: 'forests-curse',
          handlerId: 'forests-curse',
          sourceSide: ctx.side,
          sourceMoveId: 'forests-curse',
        });
        ctx.message(`${ctx.name(target)} became Grass-type!`);
      },
      'switch-out': (ctx) => {
        if (!ctx.removeVolatile(ctx.side, 'forests-curse')) return;
        const active = ctx.active(ctx.side);
        active.types = active.types.filter((type) => type !== 'grass');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'flower-shield',
    hooks: {
      'move-effect': (ctx) => {
        let boosted = false;
        for (const side of ['player', 'opponent'] as const) {
          const active = ctx.active(side);
          if (!active.types.includes('grass')) continue;
          const before = active.statStages.def;
          ctx.changeStages(side, { def: 1 }, { sourceSide: ctx.side });
          if (active.statStages.def !== before) boosted = true;
        }
        if (!boosted) failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'foul-play',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
      'modify-damage': (ctx, event) => {
        if (ctx.currentMove === null || event.side !== ctx.currentMove.side) {
          return;
        }
        const defender = event.defender;
        const attacker = event.attacker;
        const defenderStage = event.critical
          ? Math.max(0, defender.statStages.atk)
          : defender.statStages.atk;
        const defenderAttack = Math.max(
          1,
          Math.floor(defender.stats.atk * statStageMultiplier(defenderStage)),
        );
        // Preserve ability/item modifiers applied to the user's Attack, such
        // as Huge Power, because Showdown runs ModifyAtk on the move user.
        const attackerStage = event.critical
          ? Math.max(0, attacker.statStages.atk)
          : attacker.statStages.atk;
        const baseAttack = Math.max(
          1,
          Math.floor(attacker.stats.atk * statStageMultiplier(attackerStage)),
        );
        const ratio = event.damage.attack / baseAttack;
        event.damage.attack = Math.max(1, Math.floor(defenderAttack * ratio));
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'flying-press',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
      'modify-damage': (ctx, event) => {
        if (ctx.currentMove === null || event.side !== ctx.currentMove.side) {
          return;
        }
        // Flying Press deals Flying effectiveness on top of its Fighting type.
        event.damage.typeEffectiveness *=
          ctx.typeEffectiveness('flying', ctx.opponent(ctx.side));
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'freeze-dry',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        if (isUsable(ctx, targetSide) && ctx.trySecondary(10)) {
          ctx.applyStatus(targetSide, 'frz', {
            sourceSide: ctx.side,
            sourceMoveId: 'freeze-dry',
          });
        }
      },
      'modify-damage': (ctx, event) => {
        if (ctx.currentMove === null || event.side !== ctx.currentMove.side) {
          return;
        }
        const target = ctx.active(ctx.opponent(ctx.side));
        if (!target.types.includes('water')) return;
        // Ice normally resists Water (0.5x); Freeze-Dry replaces that with
        // 2x effectiveness, a 4x multiplier on the engine's chart result.
        event.damage.typeEffectiveness *= 4;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'frenzy-plant',
    hooks: {
      'move-start': (ctx, event) => {
        if (ctx.getVolatile(ctx.side, 'mustrecharge') === undefined) return;
        ctx.removeVolatile(ctx.side, 'mustrecharge');
        ctx.emit({
          kind: 'move-blocked',
          side: ctx.side,
          reason: 'recharge',
          moveId: event.move.id,
          message: `${ctx.name(ctx.active(ctx.side))} must recharge!`,
        });
        event.flags.preventMove = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.setVolatile(ctx.side, {
          id: 'mustrecharge',
          handlerId: 'frenzy-plant',
          turnsRemaining: 2,
          sourceSide: ctx.side,
          sourceMoveId: 'frenzy-plant',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'frost-breath',
    hooks: {
      'move-start': (_ctx, event) => {
        event.modifiers.critStage = Math.max(event.modifiers.critStage, 3);
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'fury-cutter',
    hooks: {
      'move-effect': (ctx, event) => {
        const existing = ctx.getVolatile(ctx.side, 'fury-cutter');
        const multiplier =
          existing?.data === undefined
            ? 1
            : Math.min(4, existing.data * 2);
        ctx.setVolatile(ctx.side, {
          id: 'fury-cutter',
          handlerId: 'fury-cutter',
          sourceSide: ctx.side,
          sourceMoveId: 'fury-cutter',
          turnsRemaining: 2,
          data: multiplier,
        });
        event.modifiers.power = 40 * multiplier;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'fling',
    hooks: {
      'move-start': (ctx, event) => {
        const itemId = ctx.active(ctx.side).heldItemId;
        const power =
          itemId === null ? undefined : FLING_POWERS[itemId];
        if (power === undefined) {
          event.modifiers.fail = true;
          return;
        }
        event.modifiers.power = power;
        if (FLING_ITEM_EFFECTS[itemId!] !== undefined) {
          event.flags.hasSecondary = true;
        }
      },
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const itemId = user.heldItemId;
        if (itemId === null) {
          failMove(ctx);
          return;
        }
        const itemName = ctx.content.items[itemId]?.name ?? itemId;
        ctx.dealMoveDamage();
        ctx.consumeHeldItem(ctx.side);
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        ctx.message(`${ctx.name(user)} flung its ${itemName}!`);

        const effect = FLING_ITEM_EFFECTS[itemId];
        if (
          effect !== undefined &&
          isUsable(ctx, targetSide) &&
          ctx.trySecondary(100)
        ) {
          if (effect.status !== undefined) {
            ctx.applyStatus(targetSide, effect.status, {
              sourceSide: ctx.side,
              sourceMoveId: 'fling',
            });
          } else if (effect.flinch === true) {
            ctx.setVolatile(targetSide, {
              id: 'flinch',
              turnsRemaining: 1,
              sourceSide: ctx.side,
              sourceMoveId: 'fling',
            });
          }
        }
        if (isBerry(itemId) && isUsable(ctx, targetSide)) {
          ctx.message(`${ctx.name(target)} ate the ${itemName}!`);
          applyBerryEatEffect(ctx, targetSide, itemId);
        }
      },
      'move-end': (ctx, event) => {
        if (event.move.id !== 'fling') return;
        const itemId = ctx.active(ctx.side).heldItemId;
        // Showdown's Fling PrepareHit runs before accuracy and the queued
        // Update removes the item even when the throw misses or is blocked.
        if (itemId === null || FLING_POWERS[itemId] === undefined) return;
        ctx.consumeHeldItem(ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'fusion-bolt',
    hooks: {
      'move-effect': (ctx, event) => {
        if (ctx.state.lastSuccessfulMoveId === 'fusion-flare') {
          event.modifiers.power = (event.modifiers.power ?? 100) * 2;
        }
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'fusion-flare',
    hooks: {
      'move-effect': (ctx, event) => {
        if (ctx.state.lastSuccessfulMoveId === 'fusion-bolt') {
          event.modifiers.power = (event.modifiers.power ?? 100) * 2;
        }
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'gastro-acid',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        if (
          CANNOT_SUPPRESS_ABILITIES.has(target.abilityId) ||
          ctx.getVolatile(targetSide, 'gastro-acid') !== undefined
        ) {
          failMove(ctx);
          return;
        }
        if (target.heldItemId === 'ability-shield') {
          ctx.message(`${ctx.name(target)}'s Ability Shield blocked the effect!`);
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(targetSide, {
          id: 'gastro-acid',
          handlerId: 'gastro-acid',
          sourceSide: ctx.side,
          sourceMoveId: 'gastro-acid',
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)}'s Ability was suppressed!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'gear-up',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (user.abilityId !== 'plus' && user.abilityId !== 'minus') {
          failMove(ctx);
          return;
        }
        const beforeAtk = user.statStages.atk;
        const beforeSpa = user.statStages.spa;
        ctx.changeStages(ctx.side, { atk: 1, spa: 1 }, {
          sourceSide: ctx.side,
        });
        if (
          user.statStages.atk === beforeAtk &&
          user.statStages.spa === beforeSpa
        ) {
          failMove(ctx);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'geomancy',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (ctx.flags?.continued !== true) {
          ctx.setMoveLock('geomancy', 1);
          ctx.message(`${ctx.name(user)} is charging power!`);
          return;
        }
        ctx.changeStages(ctx.side, { spa: 2, spd: 2, spe: 2 }, {
          sourceSide: ctx.side,
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'glaive-rush',
    hooks: {
      'move-start': (ctx) => {
        // The drawback applies only until the user's next move; switching
        // out also drops it with the volatile.
        ctx.removeVolatile(ctx.side, 'glaive-rush');
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.setVolatile(ctx.side, {
          id: 'glaive-rush',
          handlerId: 'glaive-rush',
          sourceSide: ctx.side,
          sourceMoveId: 'glaive-rush',
        });
      },
      'modify-accuracy': (ctx, event) => {
        if (ctx.currentMove === null) return;
        if (ctx.currentMove.targetSide !== ctx.side) return;
        if (ctx.getVolatile(ctx.side, 'glaive-rush') === undefined) return;
        event.accuracy = Math.max(event.accuracy, 100);
      },
      'modify-damage': (ctx, event) => {
        if (ctx.currentMove === null) return;
        if (ctx.currentMove.targetSide !== ctx.side) return;
        if (ctx.getVolatile(ctx.side, 'glaive-rush') === undefined) return;
        event.damage.finalMultiplier *= 2;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'grass-pledge',
    hooks: {
      'move-start': (_ctx, event) => {
        // The combined 150-power form and its side condition only exist with
        // an ally using Fire or Water Pledge in the same turn; singles has no
        // ally, so the standalone 80 power is the only reachable behavior.
        event.modifiers.power = 80;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'grassy-glide',
    hooks: {
      'modify-priority': (ctx, event) => {
        if (ctx.state.field.terrain?.kind !== 'grassy') return;
        if (!ctx.grounded(ctx.side)) return;
        event.priority += 1;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'grav-apple',
    hooks: {
      'move-start': (ctx, event) => {
        event.flags.hasSecondary = true;
        event.modifiers.power =
          ctx.state.field.gravityTurns > 0 ? 120 : 80;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        if (isUsable(ctx, targetSide) && ctx.trySecondary(100)) {
          ctx.changeStages(targetSide, { def: -1 }, { sourceSide: ctx.side });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'gravity',
    hooks: {
      'move-effect': (ctx) => {
        if (ctx.state.field.gravityTurns > 0) {
          failMove(ctx);
          return;
        }
        ctx.state.field.gravityTurns = 5;
        ctx.message('Gravity intensified!');
        for (const side of ['player', 'opponent'] as const) {
          const active = ctx.active(side);
          if (ctx.removeVolatile(side, 'semi-invulnerable')) {
            active.lockedMove = null;
          }
          ctx.removeVolatile(side, 'magnet-rise');
          ctx.removeVolatile(side, 'telekinesis');
        }
      },
    },
  },
];
