import { TYPE_IDS } from '../../../content';
import { BATTLE_STAT_KEYS } from '../../stages';
import { TERRAIN_END_MESSAGES } from '../../terrain';
import type { BattleSideId, Combatant } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import { confuseTarget, failMove } from './move-helpers';

/** M2-05/06/07 remaining move handlers for batch move-a2 (issue #103). */

const MAGIC_BOUNCE_MARKER = 'magic-bounce-reflecting';

const CANNOT_SUPPRESS = new Set([
  'as-one-glastrier',
  'as-one-spectrier',
  'battle-bond',
  'comatose',
  'disguise',
  'gulp-missile',
  'ice-face',
  'multitype',
  'power-construct',
  'rks-system',
  'schooling',
  'shields-down',
  'stance-change',
  'tera-shift',
  'zen-mode',
  'zero-to-hero',
]);

const CANNOT_ROLEPLAY = new Set([
  ...CANNOT_SUPPRESS,
  'commander',
  'embody-aspect-cornerstone',
  'embody-aspect-hearthflame',
  'embody-aspect-teal',
  'embody-aspect-wellspring',
  'flower-gift',
  'forecast',
  'hunger-switch',
  'illusion',
  'imposter',
  'neutralizing-gas',
  'poison-puppeteer',
  'power-of-alchemy',
  'protosynthesis',
  'quark-drive',
  'receiver',
  'teraform-zero',
  'tera-shell',
  'trace',
  'wonder-guard',
]);

function isUsable(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const combatant = ctx.active(side);
  return !combatant.fainted && combatant.hp > 0;
}

function hasVolatile(
  ctx: BattleHandlerContext,
  side: BattleSideId,
  id: string,
): boolean {
  return ctx
    .active(side)
    .volatiles.some((volatile) => volatile.id === id);
}

function typeDisplay(type: string): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function clearStatStages(combatant: Combatant): void {
  for (const stat of BATTLE_STAT_KEYS) {
    combatant.statStages[stat] = 0;
  }
}

function isBounced(ctx: BattleHandlerContext): boolean {
  for (const side of ['player', 'opponent'] as const) {
    if (hasVolatile(ctx, side, MAGIC_BOUNCE_MARKER)) return true;
  }
  return false;
}

function semiInvulnerableCharge(
  ctx: BattleHandlerContext,
  moveId: string,
  prepareMessage: string,
): void {
  if (ctx.flags?.continued === true) {
    ctx.removeVolatile(ctx.side, 'semi-invulnerable');
    return;
  }
  ctx.setVolatile(ctx.side, {
    id: 'semi-invulnerable',
    handlerId: moveId,
    sourceSide: ctx.side,
    sourceMoveId: moveId,
  });
  ctx.setMoveLock(moveId, 1);
  ctx.message(`${ctx.name(ctx.active(ctx.side))} ${prepareMessage}`);
}

function semiInvulnerableImmunity(
  ctx: BattleHandlerContext,
  event: {
    side: BattleSideId;
    miss?: boolean;
    immune: boolean;
    message?: string;
  },
  allowedMoves: ReadonlySet<string>,
): void {
  if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
    return;
  }
  if (!hasVolatile(ctx, ctx.side, 'semi-invulnerable')) return;
  if (event.miss === true || event.immune) return;
  const move = ctx.currentMove.move;
  if (allowedMoves.has(move.id)) return;
  event.miss = true;
  event.message = `${ctx.name(ctx.active(ctx.side))} avoided the attack!`;
}

function semiInvulnerableDoubleDamage(
  ctx: BattleHandlerContext,
  event: { damage: { power: number } },
  moves: ReadonlySet<string>,
): void {
  if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
    return;
  }
  if (!hasVolatile(ctx, ctx.side, 'semi-invulnerable')) return;
  if (!moves.has(ctx.currentMove.move.id)) return;
  event.damage.power *= 2;
}

function swapSideConditions(ctx: BattleHandlerContext): boolean {
  const player = ctx.state.player;
  const opponent = ctx.state.opponent;
  let success = false;
  for (const screen of ['reflect', 'light-screen', 'aurora-veil'] as const) {
    const playerValue = player.screens[screen];
    const opponentValue = opponent.screens[screen];
    if (playerValue > 0 || opponentValue > 0) success = true;
    player.screens[screen] = opponentValue;
    opponent.screens[screen] = playerValue;
  }
  for (const hazard of [
    'spikes',
    'toxic-spikes',
    'stealth-rock',
    'sticky-web',
  ] as const) {
    const playerValue = player.hazards[hazard];
    const opponentValue = opponent.hazards[hazard];
    if (playerValue > 0 || opponentValue > 0) success = true;
    player.hazards[hazard] = opponentValue;
    opponent.hazards[hazard] = playerValue;
  }
  const swappable = new Set([
    'mist',
    'safeguard',
    'tailwind',
    'water-pledge',
    'fire-pledge',
    'grass-pledge',
    'lucky-chant',
  ]);
  const playerEffects = player.effects.filter((effect) =>
    swappable.has(effect.id),
  );
  const opponentEffects = opponent.effects.filter((effect) =>
    swappable.has(effect.id),
  );
  if (playerEffects.length > 0 || opponentEffects.length > 0) success = true;
  player.effects = [
    ...player.effects.filter((effect) => !swappable.has(effect.id)),
    ...opponentEffects,
  ];
  opponent.effects = [
    ...opponent.effects.filter((effect) => !swappable.has(effect.id)),
    ...playerEffects,
  ];
  return success;
}

function hasUsableBench(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  const sideState = ctx.state[side];
  return sideState.party.some(
    (member, index) =>
      index !== sideState.activeIndex && !member.fainted && member.hp > 0,
  );
}

export const BATTLE_MOVE_HANDLERS_M2_A2: readonly BattleHandlerImplementation[] =
  [
    {
      kind: 'move',
      handlerId: 'ceaseless-edge',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          if (ctx.flags?.suppressSecondary === true) return;
          ctx.addHazard(ctx.opponent(ctx.side), 'spikes');
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'chloroblast',
      hooks: {
        'move-effect': (ctx) => {
          const result = ctx.dealMoveDamage();
          if (result.damage <= 0) return;
          const user = ctx.active(ctx.side);
          if (user.fainted || user.hp <= 0) return;
          ctx.emit({
            kind: 'recoil',
            side: ctx.side,
            message: `${ctx.name(user)} was hurt by recoil!`,
          });
          ctx.applyDamage(ctx.side, Math.round(user.maxHp / 2), {
            source: 'recoil',
            sourceSide: ctx.opponent(ctx.side),
            moveId: 'chloroblast',
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'clanging-scales',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          if (!isUsable(ctx, ctx.side)) return;
          ctx.changeStages(ctx.side, { def: -1 }, { sourceSide: ctx.side });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'close-combat',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          if (!isUsable(ctx, ctx.side)) return;
          ctx.changeStages(ctx.side, { def: -1, spd: -1 }, {
            sourceSide: ctx.side,
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'collision-course',
      hooks: {
        'move-effect': (ctx, event) => {
          const targetSide = ctx.opponent(ctx.side);
          if (ctx.typeEffectiveness('fighting', targetSide) > 1) {
            event.modifiers.power = Math.floor(
              ((event.modifiers.power ?? 100) * 5461) / 4096,
            );
          }
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'crush-grip',
      hooks: {
        'move-effect': (ctx, event) => {
          const target = ctx.active(ctx.opponent(ctx.side));
          const scaled = Math.floor((target.hp * 4096) / target.maxHp);
          event.modifiers.power =
            Math.floor((120 * (100 * scaled) + 2047) / (4096 * 100)) || 1;
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'darkest-lariat',
      hooks: {
        'move-start': (_ctx, event) => {
          event.modifiers.ignoreDefenderStages = true;
          event.modifiers.ignoreDefenderEvasion = true;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'clear-smog',
      hooks: {
        'move-effect': (ctx) => {
          const targetSide = ctx.opponent(ctx.side);
          const target = ctx.active(targetSide);
          ctx.dealMoveDamage();
          if (ctx.currentMove?.hitSubstitute === true) return;
          clearStatStages(target);
          ctx.message(
            `${ctx.name(target)}'s stat changes were removed!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'clangorous-soul',
      hooks: {
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          if (
            user.maxHp === 1 ||
            user.hp <= Math.floor((user.maxHp * 33) / 100)
          ) {
            failMove(ctx);
            return;
          }
          const before = {
            atk: user.statStages.atk,
            def: user.statStages.def,
            spa: user.statStages.spa,
            spd: user.statStages.spd,
            spe: user.statStages.spe,
          };
          ctx.changeStages(
            ctx.side,
            { atk: 1, def: 1, spa: 1, spd: 1, spe: 1 },
            { sourceSide: ctx.side },
          );
          const boosted =
            user.statStages.atk !== before.atk ||
            user.statStages.def !== before.def ||
            user.statStages.spa !== before.spa ||
            user.statStages.spd !== before.spd ||
            user.statStages.spe !== before.spe;
          if (!boosted) {
            failMove(ctx);
            return;
          }
          const cost = Math.floor((user.maxHp * 33) / 100);
          if (cost > 0) {
            ctx.applyDamage(ctx.side, cost, { source: 'other' });
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'chilly-reception',
      hooks: {
        'move-effect': (ctx) => {
          const weather = ctx.state.field.weather?.kind ?? null;
          const canSwitch = hasUsableBench(ctx, ctx.side);
          const weatherChanged = weather !== 'snow';
          if (weatherChanged) ctx.setWeather('snow');
          if (canSwitch) ctx.requestSelfSwitch(ctx.side);
          if (!weatherChanged && !canSwitch) failMove(ctx);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'conversion',
      hooks: {
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          const firstSlot = user.moves[0];
          const type =
            firstSlot === undefined
              ? undefined
              : ctx.content.moves[firstSlot.moveId]?.type;
          if (type === undefined || user.types.includes(type)) {
            failMove(ctx);
            return;
          }
          user.types = [type];
          ctx.message(
            `${ctx.name(user)} transformed into the ${typeDisplay(type)} type!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'conversion-2',
      hooks: {
        'move-effect': (ctx) => {
          const target = ctx.active(ctx.opponent(ctx.side));
          const lastMove =
            target.lastMoveId === null
              ? undefined
              : ctx.content.moves[target.lastMoveId];
          if (lastMove === undefined) {
            failMove(ctx);
            return;
          }
          const user = ctx.active(ctx.side);
          const candidates = TYPE_IDS.filter((type) => {
            if (user.types.includes(type)) return false;
            const row = ctx.content.typeChart[lastMove.type];
            const multiplier = row?.multipliers[type] ?? 1;
            return multiplier <= 0.5;
          });
          if (candidates.length === 0) {
            failMove(ctx);
            return;
          }
          const chosen =
            candidates[ctx.rng.nextInt(candidates.length)] ?? candidates[0]!;
          user.types = [chosen];
          ctx.message(
            `${ctx.name(user)} transformed into the ${typeDisplay(chosen)} type!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'corrosive-gas',
      hooks: {
        'move-effect': (ctx) => {
          const targetSide = ctx.opponent(ctx.side);
          const target = ctx.active(targetSide);
          const itemId = target.heldItemId;
          const stickyHold =
            target.abilityId === 'sticky-hold' &&
            !hasVolatile(ctx, targetSide, 'gastro-acid');
          if (itemId === null || stickyHold) {
            failMove(ctx);
            return;
          }
          target.heldItemId = null;
          const itemName = ctx.content.items[itemId]?.name ?? itemId;
          ctx.emit({ kind: 'item-consumed', side: targetSide, itemId });
          ctx.message(
            `${ctx.name(target)}'s ${itemName} was corroded away!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'doodle',
      hooks: {
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          const target = ctx.active(ctx.opponent(ctx.side));
          const targetAbility = target.abilityId;
          if (
            CANNOT_ROLEPLAY.has(targetAbility) ||
            user.abilityId === targetAbility ||
            CANNOT_SUPPRESS.has(user.abilityId)
          ) {
            failMove(ctx);
            return;
          }
          user.abilityId = targetAbility;
          const abilityName =
            ctx.content.abilities[targetAbility]?.name ?? targetAbility;
          ctx.message(
            `${ctx.name(user)}'s Ability became ${abilityName}!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'dark-void',
      hooks: {
        'move-start': (ctx, event) => {
          const user = ctx.active(ctx.side);
          const species = ctx.content.species[user.speciesId];
          const isDarkrai = species?.name === 'Darkrai';
          if (!isDarkrai && !isBounced(ctx)) {
            event.modifiers.fail = true;
          }
        },
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          const species = ctx.content.species[user.speciesId];
          const isDarkrai = species?.name === 'Darkrai';
          if (!isDarkrai && !isBounced(ctx)) {
            failMove(ctx);
            return;
          }
          const targetSide = ctx.opponent(ctx.side);
          if (
            !ctx.applyStatus(targetSide, 'slp', {
              sourceSide: ctx.side,
              sourceMoveId: 'dark-void',
            })
          ) {
            failMove(ctx);
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'dire-claw',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (!isUsable(ctx, targetSide)) return;
          if (!ctx.trySecondary(50)) return;
          const statuses = ['psn', 'par', 'slp'] as const;
          const status =
            statuses[ctx.rng.nextInt(statuses.length)] ?? statuses[0]!;
          ctx.applyStatus(targetSide, status, {
            sourceSide: ctx.side,
            sourceMoveId: 'dire-claw',
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'dizzy-punch',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (!isUsable(ctx, targetSide)) return;
          if (ctx.trySecondary(20)) {
            confuseTarget(ctx, targetSide, { sourceMoveId: 'dizzy-punch' });
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'comeuppance',
      hooks: {
        'move-start': (ctx, event) => {
          if (ctx.active(ctx.side).damageTakenThisTurn === null) {
            event.modifiers.fail = true;
          }
        },
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          const taken = user.damageTakenThisTurn;
          if (taken === null) {
            failMove(ctx);
            return;
          }
          ctx.applyDamage(
            ctx.opponent(ctx.side),
            Math.max(1, Math.floor(taken.amount * 1.5)),
            {
              source: 'move',
              sourceSide: ctx.side,
              moveId: 'comeuppance',
            },
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'core-enforcer',
      hooks: {
        'move-effect': (ctx) => {
          const targetSide = ctx.opponent(ctx.side);
          const target = ctx.active(targetSide);
          ctx.dealMoveDamage();
          if (!isUsable(ctx, targetSide)) return;
          if (CANNOT_SUPPRESS.has(target.abilityId)) return;
          if (target.heldItemId === 'ability-shield') return;
          const pending = ctx.state.pendingTurn?.actions;
          if (
            pending?.some(
              (action) =>
                action.side === targetSide && action.choice.type === 'move',
            ) === true
          ) {
            return;
          }
          if (
            target.moveActions === 0 &&
            target.usedMoveIds.length === 0 &&
            target.lastMoveId === null
          ) {
            return;
          }
          if (hasVolatile(ctx, targetSide, 'gastro-acid')) return;
          const gastroAcid = {
            id: 'gastro-acid',
            handlerId: 'core-enforcer',
            sourceSide: ctx.side,
            sourceMoveId: 'core-enforcer',
          };
          if (ctx.currentMove?.hitSubstitute === true) {
            target.volatiles.push({ ...gastroAcid });
          } else if (!ctx.setVolatile(targetSide, gastroAcid)) {
            return;
          }
          ctx.message(`${ctx.name(target)}'s Ability was suppressed!`);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'destiny-bond',
      hooks: {
        'move-start': (ctx, event) => {
          if (event.move.id === 'destiny-bond') return;
          ctx.removeVolatile(ctx.side, 'destiny-bond');
        },
        'move-effect': (ctx) => {
          if (ctx.getVolatile(ctx.side, 'destiny-bond') !== undefined) {
            ctx.removeVolatile(ctx.side, 'destiny-bond');
            failMove(ctx);
            return;
          }
          ctx.setVolatile(ctx.side, {
            id: 'destiny-bond',
            handlerId: 'destiny-bond',
            sourceSide: ctx.side,
            sourceMoveId: 'destiny-bond',
          });
          ctx.message(
            `${ctx.name(ctx.active(ctx.side))} is trying to take its foe down with it!`,
          );
        },
        'faint': (ctx) => {
          const current = ctx.currentMove;
          if (current === null) return;
          if (current.side === ctx.side) return;
          if (current.targetSide !== ctx.side) return;
          if (current.move.flags.includes('futuremove')) return;
          const source = ctx.active(current.side);
          if (source.fainted || source.hp <= 0) return;
          const target = ctx.active(ctx.side);
          ctx.message(
            `${ctx.name(target)} took ${ctx.name(source)} down with it!`,
          );
          ctx.applyDamage(current.side, source.hp, { source: 'other' });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'clamp',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (!isUsable(ctx, targetSide)) return;
          if (hasVolatile(ctx, targetSide, 'partially-trapped')) return;
          const user = ctx.active(ctx.side);
          const target = ctx.active(targetSide);
          ctx.setVolatile(targetSide, {
            id: 'partially-trapped',
            handlerId: 'clamp',
            turnsRemaining: 5 + ctx.rng.nextInt(2),
            sourceSide: ctx.side,
            sourceInstanceId: user.instanceId,
            sourceMoveId: 'clamp',
            traps: true,
          });
          ctx.message(`${ctx.name(target)} was clamped by ${ctx.name(user)}!`);
        },
        'volatile-turn-end': (ctx, event) => {
          if (event.volatile.id !== 'partially-trapped') return;
          if (event.volatile.sourceSide === undefined) return;
          const source = ctx.active(event.volatile.sourceSide);
          if (
            event.volatile.sourceInstanceId !== undefined &&
            source.instanceId !== event.volatile.sourceInstanceId
          ) {
            ctx.removeVolatile(event.side, 'partially-trapped');
            return;
          }
          if (source.fainted || source.hp <= 0) {
            ctx.removeVolatile(event.side, 'partially-trapped');
            return;
          }
          const target = ctx.active(event.side);
          if (target.fainted || target.hp <= 0) return;
          ctx.applyDamage(
            event.side,
            Math.max(1, Math.floor(target.maxHp / 8)),
            {
              source: 'other',
              sourceSide: event.volatile.sourceSide,
            },
          );
          ctx.message(`${ctx.name(target)} is hurt by Clamp!`);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'dive',
      hooks: {
        'move-start': (_ctx, event) => {
          if (event.flags.continued !== true) {
            event.flags.skipImmunity = true;
          }
        },
        'move-effect': (ctx) => {
          if (ctx.flags?.continued === true) {
            ctx.removeVolatile(ctx.side, 'semi-invulnerable');
            ctx.dealMoveDamage();
            return;
          }
          semiInvulnerableCharge(ctx, 'dive', 'hid underwater!');
        },
        'move-immunity': (ctx, event) => {
          semiInvulnerableImmunity(
            ctx,
            event,
            new Set(['surf', 'whirlpool']),
          );
        },
        'modify-damage': (ctx, event) => {
          semiInvulnerableDoubleDamage(
            ctx,
            event,
            new Set(['surf', 'whirlpool']),
          );
        },
        'before-damage': (ctx, event) => {
          if (event.source !== 'weather') return;
          if (!hasVolatile(ctx, ctx.side, 'semi-invulnerable')) return;
          const weather = ctx.state.field.weather?.kind;
          if (weather === 'sandstorm' || weather === 'snow') {
            event.amount = 0;
          }
        },
        'move-end': (ctx, event) => {
          if (event.move.id !== 'dive') return;
          if (event.current.flags.continued) {
            ctx.removeVolatile(ctx.side, 'semi-invulnerable');
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'doom-desire',
      hooks: {
        'move-start': (_ctx, event) => {
          // The scheduling attack ignores type immunity; the delayed hit does not.
          event.modifiers.ignoreTypeImmunity = true;
        },
        'move-effect': (ctx) => {
          const targetSide = ctx.opponent(ctx.side);
          if (
            ctx.state[targetSide].effects.some(
              (effect) =>
                effect.id === 'future-sight' || effect.id === 'doom-desire',
            )
          ) {
            failMove(ctx);
            return;
          }
          const user = ctx.active(ctx.side);
          ctx.addSideEffect(targetSide, {
            id: 'doom-desire',
            handlerId: 'doom-desire',
            turnsRemaining: 2,
            sourceSide: ctx.side,
            sourceInstanceId: user.instanceId,
          });
          ctx.message(`${ctx.name(user)} foresaw an attack!`);
        },
        'side-effect-end': (ctx, event) => {
          if (event.effectId !== 'doom-desire') return;
          if (
            event.sourceSide === undefined ||
            event.sourceInstanceId === undefined
          ) {
            return;
          }
          const result = ctx.resolveDelayedMoveDamage(
            event.sourceSide,
            event.sourceInstanceId,
            ctx.side,
            'doom-desire',
          );
          if (result === null) return;
          if (result.effectiveness === 0) {
            ctx.emit({
              kind: 'move-immune',
              side: event.sourceSide,
              targetSide: ctx.side,
              moveId: 'doom-desire',
              message: `It doesn't affect ${ctx.name(ctx.active(ctx.side))}...`,
            });
            return;
          }
          if (result.damage > 0) {
            ctx.message(
              `${ctx.name(ctx.active(ctx.side))} took the Doom Desire attack!`,
            );
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'court-change',
      hooks: {
        'move-effect': (ctx) => {
          if (!swapSideConditions(ctx)) {
            failMove(ctx);
            return;
          }
          ctx.message('The side conditions were swapped!');
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'crafty-shield',
      hooks: {
        'move-effect': (ctx) => {
          if (
            ctx.state[ctx.side].effects.some(
              (effect) => effect.id === 'crafty-shield',
            )
          ) {
            failMove(ctx);
            return;
          }
          ctx.addSideEffect(ctx.side, {
            id: 'crafty-shield',
            handlerId: 'crafty-shield',
            turnsRemaining: 1,
            sourceSide: ctx.side,
          });
          ctx.message(
            `${ctx.side === 'player' ? 'Your team' : 'The opposing team'} is protected by Crafty Shield!`,
          );
        },
        'move-immunity': (ctx, event) => {
          if (event.move.category !== 'status') return;
          if (event.move.target === 'self' || event.move.target === 'all') {
            return;
          }
          if (event.miss === true || event.immune) return;
          event.immune = true;
          event.silent = true;
          ctx.message(
            `${ctx.name(ctx.active(ctx.side))} is protected by Crafty Shield!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'defog',
      hooks: {
        'move-effect': (ctx) => {
          const targetSide = ctx.opponent(ctx.side);
          const target = ctx.active(targetSide);
          const user = ctx.active(ctx.side);
          const infiltrates =
            user.abilityId === 'infiltrator' &&
            !hasVolatile(ctx, ctx.side, 'gastro-acid');
          let success = false;
          if (
            !hasVolatile(ctx, targetSide, 'substitute') ||
            infiltrates
          ) {
            const before = target.statStages.evasion;
            ctx.changeStages(targetSide, { evasion: -1 }, {
              sourceSide: ctx.side,
            });
            if (target.statStages.evasion !== before) success = true;
          }
          for (const screen of [
            'reflect',
            'light-screen',
            'aurora-veil',
          ] as const) {
            ctx.removeScreen(targetSide, screen);
          }
          for (const effectId of ['safeguard', 'mist']) {
            ctx.removeSideEffect(targetSide, effectId);
          }
          for (const hazard of [
            'spikes',
            'toxic-spikes',
            'stealth-rock',
            'sticky-web',
          ] as const) {
            if (ctx.removeHazard(targetSide, hazard)) success = true;
          }
          for (const hazard of [
            'spikes',
            'toxic-spikes',
            'stealth-rock',
            'sticky-web',
          ] as const) {
            if (ctx.removeHazard(ctx.side, hazard)) success = true;
          }
          const terrain = ctx.state.field.terrain;
          if (terrain !== null) {
            ctx.state.field.terrain = null;
            ctx.emit({
              kind: 'terrain-end',
              terrain: terrain.kind,
              message: TERRAIN_END_MESSAGES[terrain.kind],
            });
          }
          if (!success) failMove(ctx);
        },
      },
    },
  ];
