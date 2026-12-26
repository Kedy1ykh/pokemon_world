import type { BattleSideId } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';

/** M2-08 battle-form trigger handlers: disguise, flower-gift, forecast, gulp-missile, hunger-switch, ice-face, power-construct, schooling, shields-down, stance-change, zen-mode, zero-to-hero, relic-song, rusted-shield, rusted-sword. */

function isUsable(combatant: { fainted: boolean; hp: number }): boolean {
  return !combatant.fainted && combatant.hp > 0;
}

function abilityTitle(
  context: BattleHandlerContext,
  side: BattleSideId,
): string {
  const active = context.active(side);
  return context.content.abilities[active.abilityId]?.name ?? active.abilityId;
}

function announceAbility(
  context: BattleHandlerContext,
  side: BattleSideId = context.side,
): void {
  const active = context.active(side);
  context.activateAbility(
    side,
    `${context.name(active)}'s ${abilityTitle(context, side)}!`,
  );
}

/** Changes the active combatant back to its ordinary form when needed. */
function revertForm(
  context: BattleHandlerContext,
  side: BattleSideId,
  baseFormKey: string,
): void {
  const active = context.active(side);
  if (active.formKey === baseFormKey) return;
  context.changeForm(side, baseFormKey);
}

/** The ordinary form the active combatant returns to outside its battle form. */
function battleBaseFormKey(
  context: BattleHandlerContext,
  side: BattleSideId,
): string | null {
  const form = context.content.forms[context.active(side).formKey];
  if (form === undefined) return null;
  if (form.design.kind === 'battle' && form.design.battleForm !== undefined) {
    return form.design.battleForm.baseFormKey;
  }
  return form.key;
}

function syncCastform(
  context: BattleHandlerContext,
  side: BattleSideId,
): void {
  const active = context.active(side);
  if (active.speciesId !== 'castform') return;
  const weather = context.effectiveWeather();
  const target =
    weather === 'sun'
      ? 'castform-sunny'
      : weather === 'rain'
        ? 'castform-rainy'
        : weather === 'snow'
          ? 'castform-snowy'
          : 'castform';
  if (active.formKey !== target) context.changeForm(side, target);
}

function syncCherrim(
  context: BattleHandlerContext,
  side: BattleSideId,
): void {
  const active = context.active(side);
  if (active.speciesId !== 'cherrim') return;
  const target =
    context.effectiveWeather() === 'sun' ? 'cherrim-sunshine' : 'cherrim';
  if (active.formKey !== target) context.changeForm(side, target);
}

function syncSchooling(
  context: BattleHandlerContext,
  side: BattleSideId,
): void {
  const active = context.active(side);
  if (active.speciesId !== 'wishiwashi') return;
  if (active.level < 20) return;
  if (!isUsable(active)) return;
  const target =
    active.hp > active.maxHp / 4
      ? active.formKey === 'wishiwashi'
        ? 'wishiwashi-school'
        : null
      : active.formKey === 'wishiwashi-school'
        ? 'wishiwashi'
        : null;
  if (target !== null) context.changeForm(side, target);
}

function syncShieldsDown(
  context: BattleHandlerContext,
  side: BattleSideId,
): void {
  const active = context.active(side);
  if (active.speciesId !== 'minior') return;
  if (!isUsable(active)) return;
  const target =
    active.hp > active.maxHp / 2
      ? active.formKey === 'minior'
        ? null
        : 'minior'
      : active.formKey === 'minior-core'
        ? null
        : 'minior-core';
  if (target !== null) context.changeForm(side, target);
}

function syncZenMode(
  context: BattleHandlerContext,
  side: BattleSideId,
): void {
  const active = context.active(side);
  if (!isUsable(active)) return;
  const base = battleBaseFormKey(context, side);
  if (base !== 'darmanitan' && base !== 'darmanitan-galar') return;
  const zen =
    base === 'darmanitan' ? 'darmanitan-zen' : 'darmanitan-galar-zen';
  if (active.hp <= active.maxHp / 2) {
    if (active.formKey !== zen) context.changeForm(side, zen);
  } else if (active.formKey === zen) {
    context.changeForm(side, base);
  }
}

function rustedItemHandler(
  handlerId: string,
  speciesId: string,
  formKey: string,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.speciesId !== speciesId) return;
        if (active.heldItemId !== handlerId) return;
        if (active.formKey === formKey) return;
        context.changeForm(context.side, formKey);
      },
      'check-take-item': (context, event) => {
        if (event.itemId !== handlerId) return;
        const holder = context.active(event.holderSide);
        const source = context.active(event.sourceSide);
        if (holder.speciesId === speciesId || source.speciesId === speciesId) {
          event.blocked = true;
        }
      },
    },
  };
}

export const BATTLE_FORM_TRIGGER_HANDLERS: readonly BattleHandlerImplementation[] = [
  {
    kind: 'ability',
    handlerId: 'disguise',
    hooks: {
      'before-damage': (context, event) => {
        if (event.source !== 'move') return;
        if (event.move === undefined) return;
        if (event.amount <= 0) return;
        if (event.sourceSide === context.side) return;
        const active = context.active(context.side);
        if (active.speciesId !== 'mimikyu') return;
        if (active.formKey !== 'mimikyu') return;
        event.amount = 0;
        announceAbility(context);
        if (!context.changeForm(context.side, 'mimikyu-busted')) return;
        context.applyDamage(
          context.side,
          Math.max(1, Math.floor(active.maxHp / 8)),
          { source: 'ability' },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'flower-gift',
    hooks: {
      'switch-in': (context) => syncCherrim(context, context.side),
      'field-set': (context, event) => {
        if (event.field !== 'weather') return;
        syncCherrim(context, context.side);
      },
      'turn-end': (context) => syncCherrim(context, context.side),
      'switch-out': (context) => revertForm(context, context.side, 'cherrim'),
      'modify-damage': (context, event) => {
        if (context.effectiveWeather() !== 'sun') return;
        if (context.active(context.side).speciesId !== 'cherrim') return;
        if (event.current.side === context.side) {
          if (event.current.modifiers.category !== 'physical') return;
          event.damage.attack = Math.floor(event.damage.attack * 1.5);
        } else if (event.current.targetSide === context.side) {
          if (event.current.modifiers.category !== 'special') return;
          event.damage.defense = Math.floor(event.damage.defense * 1.5);
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'forecast',
    hooks: {
      'switch-in': (context) => syncCastform(context, context.side),
      'field-set': (context, event) => {
        if (event.field !== 'weather') return;
        syncCastform(context, context.side);
      },
      'turn-end': (context) => syncCastform(context, context.side),
      'switch-out': (context) => revertForm(context, context.side, 'castform'),
    },
  },
  {
    kind: 'ability',
    handlerId: 'gulp-missile',
    hooks: {
      'move-end': (context, event) => {
        if (context.side !== event.side) return;
        if (!event.current.hit) return;
        if (event.move.id !== 'surf' && event.move.id !== 'dive') return;
        if (event.move.id === 'dive' && !event.flags.continued) return;
        const active = context.active(context.side);
        if (active.speciesId !== 'cramorant') return;
        if (active.formKey !== 'cramorant') return;
        if (!isUsable(active)) return;
        context.changeForm(
          context.side,
          active.hp <= active.maxHp / 2
            ? 'cramorant-gorging'
            : 'cramorant-gulping',
        );
      },
      'after-damage': (context, event) => {
        if (event.source !== 'move') return;
        if (
          event.sourceSide === undefined ||
          event.sourceSide === context.side
        ) {
          return;
        }
        const active = context.active(context.side);
        if (active.speciesId !== 'cramorant') return;
        if (
          active.formKey !== 'cramorant-gulping' &&
          active.formKey !== 'cramorant-gorging'
        ) {
          return;
        }
        if (!isUsable(active)) return;
        if (context.getVolatile(context.side, 'semi-invulnerable') !== undefined) {
          return;
        }
        const source = context.active(event.sourceSide);
        if (!isUsable(source)) return;
        const gulping = active.formKey === 'cramorant-gulping';
        context.applyDamage(
          event.sourceSide,
          Math.max(1, Math.floor(source.maxHp / 4)),
          { source: 'ability', sourceSide: context.side },
        );
        if (isUsable(context.active(event.sourceSide))) {
          if (gulping) {
            context.changeStages(
              event.sourceSide,
              { def: -1 },
              { sourceSide: context.side, effectId: 'gulp-missile' },
            );
          } else {
            context.applyStatus(event.sourceSide, 'par', {
              sourceSide: context.side,
              ...(event.move === undefined
                ? {}
                : { sourceMoveId: event.move.id }),
            });
          }
        }
        context.changeForm(context.side, 'cramorant');
      },
      'switch-out': (context) => {
        const active = context.active(context.side);
        if (active.speciesId !== 'cramorant') return;
        if (active.formKey === 'cramorant') return;
        context.changeForm(context.side, 'cramorant');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'hunger-switch',
    hooks: {
      'turn-end': (context) => {
        const active = context.active(context.side);
        if (!isUsable(active)) return;
        if (active.speciesId !== 'morpeko') return;
        const target =
          active.formKey === 'morpeko' ? 'morpeko-hangry' : 'morpeko';
        if (active.formKey !== target) {
          context.changeForm(context.side, target);
        }
      },
      'switch-out': (context) => {
        const active = context.active(context.side);
        if (active.speciesId !== 'morpeko') return;
        if (active.formKey === 'morpeko') return;
        context.changeForm(context.side, 'morpeko');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'ice-face',
    hooks: {
      'before-damage': (context, event) => {
        if (event.source !== 'move') return;
        if (event.move?.category !== 'physical') return;
        if (event.amount <= 0) return;
        if (event.sourceSide === context.side) return;
        const active = context.active(context.side);
        if (active.speciesId !== 'eiscue') return;
        if (active.formKey !== 'eiscue') return;
        event.amount = 0;
        announceAbility(context);
        context.changeForm(context.side, 'eiscue-noice');
      },
      'switch-in': (context) => {
        if (context.state.field.weather?.kind !== 'snow') return;
        const active = context.active(context.side);
        if (active.speciesId !== 'eiscue') return;
        if (active.formKey !== 'eiscue-noice') return;
        announceAbility(context);
        context.changeForm(context.side, 'eiscue');
      },
      'field-set': (context, event) => {
        if (event.field !== 'weather') return;
        if (context.state.field.weather?.kind !== 'snow') return;
        const active = context.active(context.side);
        if (active.speciesId !== 'eiscue') return;
        if (active.formKey !== 'eiscue-noice') return;
        announceAbility(context);
        context.changeForm(context.side, 'eiscue');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'power-construct',
    hooks: {
      'turn-end': (context) => {
        const active = context.active(context.side);
        if (!isUsable(active)) return;
        if (active.speciesId !== 'zygarde') return;
        if (active.formKey === 'zygarde-complete') return;
        if (active.hp > active.maxHp / 2) return;
        context.changeForm(context.side, 'zygarde-complete');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'schooling',
    hooks: {
      'switch-in': (context) => syncSchooling(context, context.side),
      'turn-end': (context) => syncSchooling(context, context.side),
      'switch-out': (context) => {
        const active = context.active(context.side);
        if (active.speciesId !== 'wishiwashi') return;
        if (active.formKey === 'wishiwashi') return;
        context.changeForm(context.side, 'wishiwashi');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'shields-down',
    hooks: {
      'switch-in': (context) => syncShieldsDown(context, context.side),
      'turn-end': (context) => syncShieldsDown(context, context.side),
      'switch-out': (context) => {
        const active = context.active(context.side);
        if (active.speciesId !== 'minior') return;
        if (active.formKey === 'minior') return;
        context.changeForm(context.side, 'minior');
      },
      'check-status': (context, event) => {
        const active = context.active(context.side);
        if (active.speciesId !== 'minior') return;
        if (active.formKey !== 'minior') return;
        event.blocked = true;
        announceAbility(context);
      },
      'check-volatile': (context, event) => {
        if (event.volatile.id !== 'yawn') return;
        const active = context.active(context.side);
        if (active.speciesId !== 'minior') return;
        if (active.formKey !== 'minior') return;
        announceAbility(context);
        event.blocked = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'stance-change',
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.side) return;
        const active = context.active(context.side);
        if (active.speciesId !== 'aegislash') return;
        if (event.move.id === 'kings-shield') {
          if (active.formKey !== 'aegislash') {
            context.changeForm(context.side, 'aegislash');
          }
          return;
        }
        if (event.move.category === 'status') return;
        if (active.formKey !== 'aegislash-blade') {
          context.changeForm(context.side, 'aegislash-blade');
        }
      },
      'switch-out': (context) => {
        if (battleBaseFormKey(context, context.side) !== 'aegislash') return;
        revertForm(context, context.side, 'aegislash');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'zen-mode',
    hooks: {
      'turn-end': (context) => syncZenMode(context, context.side),
      'switch-out': (context) => {
        const base = battleBaseFormKey(context, context.side);
        if (base !== 'darmanitan' && base !== 'darmanitan-galar') return;
        revertForm(context, context.side, base);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'zero-to-hero',
    hooks: {
      'switch-out': (context) => {
        const active = context.active(context.side);
        if (active.speciesId !== 'palafin') return;
        if (active.formKey === 'palafin-hero') return;
        context.changeForm(context.side, 'palafin-hero');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'relic-song',
    hooks: {
      'move-start': (_context, event) => {
        if (event.move.id !== 'relic-song') return;
        event.flags.hasSecondary = true;
      },
      'move-effect': (context, event) => {
        if (event.move.id !== 'relic-song') return;
        context.dealMoveDamage();
        const target = context.active(event.targetSide);
        if (
          isUsable(target) &&
          context.currentMove?.hitSubstitute !== true &&
          context.trySecondary(10)
        ) {
          context.applyStatus(event.targetSide, 'slp', {
            sourceSide: context.side,
            sourceMoveId: 'relic-song',
          });
        }
        const active = context.active(context.side);
        if (active.speciesId !== 'meloetta') return;
        if (active.formKey === 'meloetta-pirouette') {
          if (context.changeForm(context.side, 'meloetta')) {
            context.removeVolatile(context.side, 'relic-song-pirouette');
          }
          return;
        }
        if (active.formKey !== 'meloetta') return;
        if (!context.changeForm(context.side, 'meloetta-pirouette')) return;
        context.setVolatile(context.side, {
          id: 'relic-song-pirouette',
          handlerId: 'relic-song',
        });
      },
      'switch-out': (context) => {
        const active = context.active(context.side);
        if (active.speciesId !== 'meloetta') return;
        if (active.formKey !== 'meloetta-pirouette') return;
        if (context.changeForm(context.side, 'meloetta')) {
          context.removeVolatile(context.side, 'relic-song-pirouette');
        }
      },
    },
  },
  rustedItemHandler('rusted-shield', 'zamazenta', 'zamazenta-crowned'),
  rustedItemHandler('rusted-sword', 'zacian', 'zacian-crowned'),
];
