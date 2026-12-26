import type { TypeId } from '../../../content';
import { BATTLE_STAT_KEYS, statStageMultiplier } from '../../stages';
import type { BattleSideId, BattleStatKey, Combatant } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import { confuseTarget, failMove } from './move-helpers';

/**
 * M2-05/06/07 remaining move handlers for batch move-c1 (issue #105).
 * Behavior follows the frozen Gen IX/Showdown oracle.
 */

function isUsable(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const combatant = ctx.active(side);
  return !combatant.fainted && combatant.hp > 0;
}

/** Gen IX Natural Gift berry powers and types (Showdown item data). */
const BERRY_NATURAL_GIFT: Readonly<
  Record<string, { readonly power: number; readonly type: TypeId }>
> = {
  'aguav-berry': { power: 80, type: 'dragon' },
  'apicot-berry': { power: 100, type: 'ground' },
  'aspear-berry': { power: 80, type: 'ice' },
  'babiri-berry': { power: 80, type: 'steel' },
  'charti-berry': { power: 80, type: 'rock' },
  'cheri-berry': { power: 80, type: 'fire' },
  'chesto-berry': { power: 80, type: 'water' },
  'chilan-berry': { power: 80, type: 'normal' },
  'chople-berry': { power: 80, type: 'fighting' },
  'coba-berry': { power: 80, type: 'flying' },
  'colbur-berry': { power: 80, type: 'dark' },
  'custap-berry': { power: 100, type: 'ghost' },
  'enigma-berry': { power: 100, type: 'bug' },
  'figy-berry': { power: 80, type: 'bug' },
  'ganlon-berry': { power: 100, type: 'ice' },
  'haban-berry': { power: 80, type: 'dragon' },
  'iapapa-berry': { power: 80, type: 'dark' },
  'jaboca-berry': { power: 100, type: 'dragon' },
  'kasib-berry': { power: 80, type: 'ghost' },
  'kebia-berry': { power: 80, type: 'poison' },
  'kee-berry': { power: 100, type: 'fairy' },
  'lansat-berry': { power: 100, type: 'flying' },
  'leppa-berry': { power: 80, type: 'fighting' },
  'liechi-berry': { power: 100, type: 'grass' },
  'lum-berry': { power: 80, type: 'flying' },
  'mago-berry': { power: 80, type: 'ghost' },
  'maranga-berry': { power: 100, type: 'dark' },
  'micle-berry': { power: 100, type: 'rock' },
  'occa-berry': { power: 80, type: 'fire' },
  'oran-berry': { power: 80, type: 'poison' },
  'passho-berry': { power: 80, type: 'water' },
  'payapa-berry': { power: 80, type: 'psychic' },
  'pecha-berry': { power: 80, type: 'electric' },
  'persim-berry': { power: 80, type: 'ground' },
  'petaya-berry': { power: 100, type: 'poison' },
  'rawst-berry': { power: 80, type: 'grass' },
  'rindo-berry': { power: 80, type: 'grass' },
  'roseli-berry': { power: 80, type: 'fairy' },
  'rowap-berry': { power: 100, type: 'dark' },
  'salac-berry': { power: 100, type: 'fighting' },
  'shuca-berry': { power: 80, type: 'ground' },
  'sitrus-berry': { power: 80, type: 'psychic' },
  'starf-berry': { power: 100, type: 'psychic' },
  'tanga-berry': { power: 80, type: 'bug' },
  'wacan-berry': { power: 80, type: 'electric' },
  'wiki-berry': { power: 80, type: 'rock' },
  'yache-berry': { power: 80, type: 'ice' },
};

/** Held memories and the type they give Multi-Attack. */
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
  'poison-memory': 'poison',
  'psychic-memory': 'psychic',
  'rock-memory': 'rock',
  'steel-memory': 'steel',
  'water-memory': 'water',
};

function itemIgnoredByAbility(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  const combatant = ctx.active(side);
  return (
    ctx.content.abilities[combatant.abilityId]?.handlerId === 'klutz'
  );
}

function findCombatantById(
  ctx: BattleHandlerContext,
  instanceId: string,
): Combatant | undefined {
  for (const side of ['player', 'opponent'] as const) {
    const found = ctx.state[side].party.find(
      (combatant) => combatant.instanceId === instanceId,
    );
    if (found !== undefined) return found;
  }
  return undefined;
}

function immuneMove(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  message: string,
): void {
  const moveId = ctx.currentMove?.move.id;
  if (moveId === undefined) return;
  ctx.emit({
    kind: 'move-immune',
    side: ctx.side,
    targetSide,
    moveId,
    message,
  });
}

function setMoveLockIfFree(
  ctx: BattleHandlerContext,
  moveId: string,
  turnsRemaining: number,
): void {
  if (ctx.active(ctx.side).lockedMove === null) {
    ctx.setMoveLock(moveId, turnsRemaining);
  }
}

function endLockedMove(
  ctx: BattleHandlerContext,
  moveId: string,
): void {
  const active = ctx.active(ctx.side);
  const volatile = ctx.getVolatile(ctx.side, moveId);
  if (volatile === undefined) return;
  if (active.status === 'slp') {
    ctx.removeVolatile(ctx.side, moveId);
    ctx.clearMoveLock();
    return;
  }
  if (volatile.turnsRemaining !== undefined && volatile.turnsRemaining <= 1) {
    if (active.hp > 0) {
      confuseTarget(ctx, ctx.side, {
        sourceSide: ctx.side,
        sourceMoveId: moveId,
      });
    }
    ctx.clearMoveLock();
  }
}

/** Showdown's protect-like volatiles that a protect-breaking move removes. */
const PROTECT_VOLATILE_IDS = [
  'baneful-bunker',
  'burning-bulwark',
  'kings-shield',
  'obstruct',
  'protect',
  'silktrap',
  'spikyshield',
] as const;

function dealFixedDamage(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  amount: number,
): void {
  const moveId = ctx.currentMove?.move.id;
  ctx.applyDamage(targetSide, amount, {
    source: 'move',
    sourceSide: ctx.side,
    ...(moveId === undefined ? {} : { moveId }),
  });
}

const MOVE_HANDLERS_M2_C1: readonly BattleHandlerImplementation[] = [
  {
    kind: 'move',
    handlerId: 'minimize',
    hooks: {
      'move-effect': (ctx) => {
        ctx.setVolatile(ctx.side, {
          id: 'minimize',
          handlerId: 'minimize',
          sourceSide: ctx.side,
          sourceMoveId: 'minimize',
        });
        ctx.changeStages(ctx.side, { evasion: 2 }, { sourceSide: ctx.side });
      },
      'modify-damage': (ctx, event) => {
        if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
          return;
        }
        if (!event.move.flags.includes('minimize')) return;
        event.damage.finalMultiplier *= 2;
      },
      'modify-accuracy': (ctx, event) => {
        if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
          return;
        }
        if (!event.move.flags.includes('minimize')) return;
        event.accuracy = 100;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'mist',
    hooks: {
      'move-effect': (ctx) => {
        if (
          ctx.state[ctx.side].effects.some((effect) => effect.id === 'mist')
        ) {
          failMove(ctx);
          return;
        }
        ctx.addSideEffect(ctx.side, {
          id: 'mist',
          handlerId: 'mist',
          turnsRemaining: 5,
          sourceSide: ctx.side,
        });
        ctx.message(
          `${ctx.side === 'player' ? 'Your team' : 'The opposing team'} became shrouded in mist!`,
        );
      },
      'stat-stage': (ctx, event) => {
        if (event.sourceSide === ctx.side) return;
        let blocked = false;
        for (const stat of BATTLE_STAT_KEYS) {
          const value = event.boosts[stat];
          if (value !== undefined && value < 0) {
            delete event.boosts[stat];
            blocked = true;
          }
        }
        if (blocked) {
          ctx.message(`${ctx.name(event.target)} is protected by Mist!`);
        }
      },
      'side-effect-end': (ctx) => {
        ctx.message(
          `${ctx.side === 'player' ? 'Your team' : 'The opposing team'}'s Mist wore off!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'misty-explosion',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.selfDestruct = true;
      },
      'move-effect': (ctx, event) => {
        if (
          ctx.state.field.terrain?.kind === 'misty' &&
          ctx.grounded(ctx.side)
        ) {
          event.modifiers.power = Math.floor(
            (event.modifiers.power ?? 0) * 1.5,
          );
        }
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'moongeist-beam',
    hooks: {
      'move-start': (ctx) => {
        ctx.suppressTargetAbility();
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'mortal-spin',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const suppressed = ctx.flags?.suppressSecondary === true;
        const targetSide = ctx.opponent(ctx.side);
        if (
          !suppressed &&
          ctx.currentMove?.hitSubstitute !== true &&
          isUsable(ctx, targetSide) &&
          ctx.trySecondary(100)
        ) {
          ctx.applyStatus(targetSide, 'psn', {
            sourceSide: ctx.side,
            sourceMoveId: 'mortal-spin',
          });
        }
        if (suppressed) return;
        const user = ctx.active(ctx.side);
        if (user.fainted || user.hp <= 0) return;
        if (ctx.removeVolatile(ctx.side, 'leech-seed')) {
          ctx.message(`${ctx.name(user)} shed the Leech Seed!`);
        }
        if (
          ctx.removeVolatile(ctx.side, 'partially-trapped') ||
          ctx.removeVolatile(ctx.side, 'partiallytrapped')
        ) {
          ctx.message(`${ctx.name(user)} was freed from the bind!`);
        }
        ctx.clearHazards(ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'mud-sport',
    hooks: {
      'move-effect': (ctx) => {
        if (
          ctx.state.field.fieldEffects.some(
            (effect) => effect.id === 'mud-sport',
          )
        ) {
          failMove(ctx);
          return;
        }
        const user = ctx.active(ctx.side);
        ctx.state.field.fieldEffects.push({
          id: 'mud-sport',
          handlerId: 'mud-sport',
          turnsRemaining: 5,
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
        });
        ctx.message('The ground became muddy!');
      },
      'modify-damage': (_ctx, event) => {
        if (event.current.modifiers.type !== 'electric') return;
        event.damage.power = Math.max(
          1,
          Math.floor((event.damage.power * 1352) / 4096),
        );
      },
      'side-effect-end': (ctx, event) => {
        if (event.effectId !== 'mud-sport') return;
        ctx.message('The mud sport wore off!');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'multi-attack',
    hooks: {
      'move-start': (ctx, event) => {
        if (itemIgnoredByAbility(ctx, ctx.side)) return;
        const itemId = ctx.active(ctx.side).heldItemId;
        if (itemId === null) return;
        const type = MEMORY_TYPES[itemId];
        if (type !== undefined) event.modifiers.type = type;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'natural-gift',
    hooks: {
      'move-start': (ctx, event) => {
        const itemId = ctx.active(ctx.side).heldItemId;
        const gift =
          itemId === null ? undefined : BERRY_NATURAL_GIFT[itemId];
        if (gift === undefined || itemIgnoredByAbility(ctx, ctx.side)) {
          event.modifiers.fail = true;
          return;
        }
        event.modifiers.type = gift.type;
        event.modifiers.power = gift.power;
        ctx.consumeHeldItem(ctx.side);
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'nature-power',
    hooks: {
      'move-effect': (ctx) => {
        const terrain = ctx.state.field.terrain?.kind ?? null;
        const called =
          terrain === 'electric'
            ? 'thunderbolt'
            : terrain === 'grassy'
              ? 'energy-ball'
              : terrain === 'misty'
                ? 'moonblast'
                : terrain === 'psychic'
                  ? 'psychic'
                  : 'tri-attack';
        if (ctx.content.moves[called] === undefined) {
          failMove(ctx);
          return;
        }
        ctx.useMove(called);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'natures-madness',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        if (!isUsable(ctx, targetSide)) return;
        const target = ctx.active(targetSide);
        dealFixedDamage(ctx, targetSide, Math.max(1, Math.floor(target.hp / 2)));
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'night-shade',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const targetSide = ctx.opponent(ctx.side);
        if (!isUsable(ctx, targetSide)) return;
        dealFixedDamage(ctx, targetSide, Math.max(1, user.level));
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'no-retreat',
    hooks: {
      'move-effect': (ctx) => {
        if (ctx.getVolatile(ctx.side, 'no-retreat') !== undefined) {
          failMove(ctx);
          return;
        }
        ctx.changeStages(
          ctx.side,
          { atk: 1, def: 1, spa: 1, spd: 1, spe: 1 },
          { sourceSide: ctx.side },
        );
        ctx.setVolatile(ctx.side, {
          id: 'no-retreat',
          handlerId: 'no-retreat',
          traps: true,
          sourceSide: ctx.side,
          sourceMoveId: 'no-retreat',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'obstruct',
    hooks: {
      'move-effect': (ctx) => {
        const existing = ctx.getVolatile(ctx.side, 'stall');
        let counter = 3;
        if (existing !== undefined) {
          counter = existing.data ?? 3;
          if (ctx.rng.nextInt(counter) !== 0) {
            ctx.removeVolatile(ctx.side, 'stall');
            failMove(ctx);
            return;
          }
          counter = Math.min(729, counter * 3);
        }
        ctx.setVolatile(ctx.side, {
          id: 'protect',
          handlerId: 'obstruct',
          turnsRemaining: 1,
          sourceSide: ctx.side,
          sourceMoveId: 'obstruct',
        });
        ctx.setVolatile(ctx.side, {
          id: 'stall',
          handlerId: 'obstruct',
          turnsRemaining: 2,
          data: counter,
          sourceSide: ctx.side,
          sourceMoveId: 'obstruct',
        });
      },
      'move-immunity': (ctx, event) => {
        if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
          return;
        }
        if (event.miss === true || event.immune) return;
        if (ctx.getVolatile(ctx.side, 'protect') === undefined) return;
        if (event.move.flags.includes('protect') === false) return;
        event.miss = true;
        event.message = `${ctx.name(ctx.active(ctx.side))} protected itself!`;
        if (event.current?.modifiers.contact === true) {
          ctx.changeStages(
            ctx.currentMove.side,
            { def: -2 },
            { sourceSide: ctx.side, effectId: 'obstruct' },
          );
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'octolock',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        if (target.types.includes('ghost')) {
          immuneMove(
            ctx,
            targetSide,
            `It doesn't affect ${ctx.name(target)}...`,
          );
          return;
        }
        if (ctx.getVolatile(targetSide, 'octolock') !== undefined) {
          failMove(ctx);
          return;
        }
        const user = ctx.active(ctx.side);
        const applied = ctx.setVolatile(targetSide, {
          id: 'octolock',
          handlerId: 'octolock',
          traps: true,
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
          sourceMoveId: 'octolock',
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)} is trapped by Octolock!`);
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.id !== 'octolock') return;
        const sourceSide = event.volatile.sourceSide;
        const source =
          sourceSide === undefined ? undefined : ctx.active(sourceSide);
        if (
          source === undefined ||
          source.fainted ||
          source.hp <= 0 ||
          source.instanceId !== event.volatile.sourceInstanceId
        ) {
          ctx.removeVolatile(event.side, 'octolock');
          return;
        }
        ctx.changeStages(
          event.side,
          { def: -1, spd: -1 },
          { sourceSide },
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'odor-sleuth',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        if (ctx.getVolatile(targetSide, 'foresight') !== undefined) {
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(targetSide, {
          id: 'foresight',
          handlerId: 'foresight',
          sourceSide: ctx.side,
          sourceMoveId: 'odor-sleuth',
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)} was identified!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'order-up',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        // Order Up's after-move self boost is a Sheer Force boost, not a
        // secondary: Sheer Force raises its power but does not negate it.
        const commanded = ctx.getVolatile(ctx.side, 'commanded');
        if (commanded === undefined) return;
        const source =
          commanded.sourceInstanceId === undefined
            ? commanded.sourceSide === undefined
              ? undefined
              : ctx.active(commanded.sourceSide)
            : findCombatantById(ctx, commanded.sourceInstanceId);
        if (source === undefined) return;
        let stat: BattleStatKey | undefined;
        if (source.formKey.startsWith('tatsugiri-droopy')) stat = 'def';
        else if (source.formKey.startsWith('tatsugiri-stretchy')) stat = 'spe';
        else if (source.formKey.startsWith('tatsugiri')) stat = 'atk';
        if (stat === undefined) return;
        const boosts: Partial<Record<BattleStatKey, number>> = {};
        boosts[stat] = 1;
        ctx.changeStages(ctx.side, boosts, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'outrage',
    hooks: {
      'move-effect': (ctx) => {
        const continued = ctx.flags?.continued === true;
        if (!continued && ctx.getVolatile(ctx.side, 'outrage') === undefined) {
          const total = 2 + ctx.rng.nextInt(2);
          ctx.setVolatile(ctx.side, {
            id: 'outrage',
            handlerId: 'outrage',
            sourceSide: ctx.side,
            sourceMoveId: 'outrage',
            turnsRemaining: total,
          });
          setMoveLockIfFree(ctx, 'outrage', total - 1);
        }
        ctx.dealMoveDamage();
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.id !== 'outrage') return;
        endLockedMove(ctx, 'outrage');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'overheat',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.changeStages(ctx.side, { spa: -2 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'pain-split',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const user = ctx.active(ctx.side);
        const target = ctx.active(targetSide);
        const average = Math.max(1, Math.floor((target.hp + user.hp) / 2));
        const targetHp = Math.min(target.maxHp, average);
        const userHp = Math.min(user.maxHp, average);
        if (targetHp < target.hp) {
          dealFixedDamage(ctx, targetSide, target.hp - targetHp);
        } else if (targetHp > target.hp) {
          ctx.applyHeal(targetSide, targetHp - target.hp, {
            source: 'other',
          });
        }
        if (userHp < user.hp) {
          ctx.applyDamage(ctx.side, user.hp - userHp, { source: 'other' });
        } else if (userHp > user.hp) {
          ctx.applyHeal(ctx.side, userHp - user.hp, { source: 'other' });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'parting-shot',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        const beforeAtk = target.statStages.atk;
        const beforeSpa = target.statStages.spa;
        ctx.changeStages(
          targetSide,
          { atk: -1, spa: -1 },
          { sourceSide: ctx.side },
        );
        if (
          target.statStages.atk === beforeAtk &&
          target.statStages.spa === beforeSpa
        ) {
          // Mirror Armor reflects the drops back to the user, but Showdown
          // keeps Parting Shot's self-switch in that case.
          const mirrorArmor =
            ctx.content.abilities[target.abilityId]?.handlerId ===
            'mirror-armor';
          if (!mirrorArmor) {
            failMove(ctx);
            return;
          }
        }
        ctx.requestSelfSwitch(ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'payback',
    hooks: {
      'move-effect': (ctx, event) => {
        const targetSide = event.targetSide;
        const target = ctx.active(targetSide);
        const alreadyMoved =
          ctx.state[targetSide].actedThisTurn && target.moveActions > 0;
        event.modifiers.power = alreadyMoved ? 100 : 50;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'perish-song',
    hooks: {
      'move-effect': (ctx) => {
        let changed = false;
        let handled = false;
        for (const side of ['player', 'opponent'] as const) {
          const active = ctx.active(side);
          if (active.fainted || active.hp <= 0) continue;
          if (
            active.volatiles.some(
              (volatile) => volatile.id === 'semi-invulnerable',
            )
          ) {
            handled = true;
            continue;
          }
          if (active.abilityId === 'soundproof') {
            handled = true;
            continue;
          }
          if (ctx.getVolatile(side, 'perish-song') !== undefined) continue;
          const applied = ctx.setVolatile(side, {
            id: 'perish-song',
            handlerId: 'perish-song',
            sourceSide: ctx.side,
            sourceMoveId: 'perish-song',
            turnsRemaining: 4,
          });
          if (applied) {
            changed = true;
            handled = true;
          }
        }
        if (!changed && !handled) {
          failMove(ctx);
          return;
        }
        if (changed) {
          ctx.message(
            'All Pokémon that heard the song will faint in three turns!',
          );
        }
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.id !== 'perish-song') return;
        const active = ctx.active(ctx.side);
        if (active.fainted || active.hp <= 0) return;
        const remaining = event.volatile.turnsRemaining ?? 4;
        if (remaining <= 1) {
          ctx.message(`${ctx.name(active)}'s perish count fell to 0!`);
          ctx.faint(ctx.side);
          return;
        }
        ctx.message(
          `${ctx.name(active)}'s perish count fell to ${remaining - 1}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'phantom-force',
    hooks: {
      'move-start': (_ctx, event) => {
        if (event.flags.continued !== true) {
          event.flags.skipImmunity = true;
        }
      },
      'move-effect': (ctx) => {
        if (ctx.flags?.continued === true) {
          ctx.removeVolatile(ctx.side, 'semi-invulnerable');
          const targetSide = ctx.opponent(ctx.side);
          let broke = false;
          for (const id of PROTECT_VOLATILE_IDS) {
            if (ctx.removeVolatile(targetSide, id)) broke = true;
          }
          if (broke) ctx.message('It broke through the protection!');
          ctx.dealMoveDamage();
          return;
        }
        const user = ctx.active(ctx.side);
        const applied = ctx.setVolatile(ctx.side, {
          id: 'semi-invulnerable',
          handlerId: 'phantom-force',
          sourceSide: ctx.side,
          sourceMoveId: 'phantom-force',
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        setMoveLockIfFree(ctx, 'phantom-force', 1);
        ctx.message(`${ctx.name(user)} vanished instantly!`);
      },
      'move-immunity': (ctx, event) => {
        if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
          return;
        }
        if (ctx.getVolatile(ctx.side, 'semi-invulnerable') === undefined) {
          return;
        }
        if (event.miss === true || event.immune) return;
        event.miss = true;
        event.message = `${ctx.name(ctx.active(ctx.side))} avoided the attack!`;
      },
      'move-end': (ctx, event) => {
        if (event.flags.continued !== true) return;
        if (ctx.getVolatile(ctx.side, 'semi-invulnerable') === undefined) {
          return;
        }
        ctx.removeVolatile(ctx.side, 'semi-invulnerable');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'photon-geyser',
    hooks: {
      'move-start': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const attack = Math.floor(
          user.stats.atk * statStageMultiplier(user.statStages.atk),
        );
        const specialAttack = Math.floor(
          user.stats.spa * statStageMultiplier(user.statStages.spa),
        );
        if (attack > specialAttack) event.modifiers.category = 'physical';
        ctx.suppressTargetAbility();
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'plasma-fists',
    hooks: {
      'move-start': (_ctx, event) => {
        if (event.modifiers.type === 'normal') {
          event.modifiers.type = 'electric';
        }
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        if (
          ctx.state.field.fieldEffects.some(
            (effect) => effect.id === 'ion-deluge',
          )
        ) {
          return;
        }
        const user = ctx.active(ctx.side);
        ctx.state.field.fieldEffects.push({
          id: 'ion-deluge',
          handlerId: 'plasma-fists',
          turnsRemaining: 1,
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'pollen-puff',
    hooks: {
      'move-effect': (ctx, event) => {
        if (event.targetSide === ctx.side) {
          const target = ctx.active(event.targetSide);
          ctx.applyHeal(event.targetSide, Math.floor(target.maxHp * 0.5), {
            source: 'move',
          });
          return;
        }
        ctx.dealMoveDamage();
      },
    },
  },
];

export const BATTLE_MOVE_HANDLERS_M2_C1 = MOVE_HANDLERS_M2_C1;
