import type { BattleStatusId } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { CheckItemUseHookEvent, UseItemHookEvent } from '../hooks';
import type { BattleHandlerImplementation } from '../registry';

/**
 * M2-07c Battle Bag use-item handlers for batch item-battle-use (issue #112).
 *
 * These items are used from the bag rather than held. The engine keys the
 * action by the canonical item id and gates it with `check-item-use` before a
 * turn starts; `use-item` then applies the effect. No held item is consumed.
 */

type BagItemHookEvent = CheckItemUseHookEvent | UseItemHookEvent;

function bagItemTarget(
  context: BattleHandlerContext,
  event: BagItemHookEvent,
) {
  return context.combatant(context.side, event.targetPartyIndex);
}

function healMessage(name: string, healed: number): string {
  return `${name}'s HP was restored by ${healed} point${healed === 1 ? '' : 's'}.`;
}

/**
 * Gen IX medicine amounts. Potion and Super Potion live in the slice module;
 * the M2 medicine set adds Hyper Potion (120), Max Potion (full HP), Full
 * Restore (full HP plus any status) and Full Heal (any status).
 */
function healingItemHandler(
  handlerId: string,
  amount: number | 'max',
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'check-item-use': (context, event) => {
        const target = bagItemTarget(context, event);
        event.usable = target.hp > 0 && target.hp < target.maxHp;
      },
      'use-item': (context, event) => {
        const target = bagItemTarget(context, event);
        const healed = context.applyHeal(
          context.side,
          amount === 'max' ? target.maxHp : amount,
          {
            partyIndex: event.targetPartyIndex,
            source: 'item',
          },
        );
        context.message(healMessage(context.name(target), healed));
      },
    },
  };
}

function statusCureMessage(name: string, status: BattleStatusId): string {
  if (status === 'slp') return `${name} woke up!`;
  if (status === 'frz') return `${name} thawed out!`;
  if (status === 'par') return `${name} was cured of paralysis!`;
  if (status === 'psn' || status === 'tox') {
    return `${name} was cured of its poisoning!`;
  }
  return `${name}'s burn was cured!`;
}

function cureStatusFor(
  context: BattleHandlerContext,
  event: BagItemHookEvent,
): void {
  const target = bagItemTarget(context, event);
  if (target.status === null) return;
  context.cureStatus(context.side, {
    partyIndex: event.targetPartyIndex,
    message: statusCureMessage(context.name(target), target.status),
  });
}

const FULL_RESTORE: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'full-restore',
  hooks: {
    'check-item-use': (context, event) => {
      const target = bagItemTarget(context, event);
      event.usable =
        target.hp > 0 &&
        (target.hp < target.maxHp || target.status !== null);
    },
    'use-item': (context, event) => {
      const target = bagItemTarget(context, event);
      const healed = context.applyHeal(context.side, target.maxHp, {
        partyIndex: event.targetPartyIndex,
        source: 'item',
      });
      if (healed > 0) {
        context.message(healMessage(context.name(target), healed));
      }
      cureStatusFor(context, event);
    },
  },
};

const FULL_HEAL: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'full-heal',
  hooks: {
    'check-item-use': (context, event) => {
      const target = bagItemTarget(context, event);
      event.usable = target.hp > 0 && target.status !== null;
    },
    'use-item': (context, event) => {
      cureStatusFor(context, event);
    },
  },
};

/**
 * Revive restores half the target's maximum HP to a fainted party member;
 * Max Revive restores it to full HP. A conscious target already has HP and
 * cannot be revived, and the battle status was cleared when it fainted.
 */
function reviveItemHandler(
  handlerId: string,
  fraction: number | 'max',
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'check-item-use': (context, event) => {
        const target = bagItemTarget(context, event);
        event.usable = target.fainted || target.hp <= 0;
      },
      'use-item': (context, event) => {
        const target = bagItemTarget(context, event);
        const amount =
          fraction === 'max'
            ? target.maxHp
            : Math.max(1, Math.floor(target.maxHp * fraction));
        const healed = context.applyHeal(context.side, amount, {
          partyIndex: event.targetPartyIndex,
          source: 'item',
        });
        if (healed > 0) {
          context.message(`${context.name(target)} was revived!`);
        }
      },
    },
  };
}

interface PpRestoreItem {
  readonly handlerId: string;
  readonly amount: number | 'max';
  readonly scope: 'one' | 'all';
}

/**
 * Ether and Max Ether restore PP to one move; Elixir and Max Elixir restore
 * every move. `BattleChoice` targets a party member but not a move slot, so
 * the one-move items restore the first move below maximum PP, matching the
 * Leppa Berry's first-eligible-slot rule.
 */
const PP_RESTORE_ITEMS: readonly PpRestoreItem[] = [
  { handlerId: 'elixir', amount: 10, scope: 'all' },
  { handlerId: 'ether', amount: 10, scope: 'one' },
  { handlerId: 'max-elixir', amount: 'max', scope: 'all' },
  { handlerId: 'max-ether', amount: 'max', scope: 'one' },
];

function ppRestoreItemHandler(item: PpRestoreItem): BattleHandlerImplementation {
  const restoreSlot = (
    context: BattleHandlerContext,
    target: ReturnType<typeof bagItemTarget>,
    slot: ReturnType<typeof bagItemTarget>['moves'][number],
  ): boolean => {
    if (slot.pp >= slot.maxPp) return false;
    slot.pp =
      item.amount === 'max'
        ? slot.maxPp
        : Math.min(slot.maxPp, slot.pp + item.amount);
    if (item.scope === 'one') {
      const moveName =
        context.content.moves[slot.moveId]?.name ?? slot.moveId;
      context.message(
        `${context.name(target)}'s ${moveName} PP was restored!`,
      );
    }
    return true;
  };
  return {
    kind: 'item',
    handlerId: item.handlerId,
    hooks: {
      'check-item-use': (context, event) => {
        const target = bagItemTarget(context, event);
        event.usable =
          target.hp > 0 &&
          target.moves.some((slot) => slot.pp < slot.maxPp);
      },
      'use-item': (context, event) => {
        const target = bagItemTarget(context, event);
        if (item.scope === 'one') {
          const slot = target.moves.find((entry) => entry.pp < entry.maxPp);
          if (slot !== undefined) restoreSlot(context, target, slot);
          return;
        }
        let restored = false;
        for (const slot of target.moves) {
          if (restoreSlot(context, target, slot)) restored = true;
        }
        if (restored) {
          context.message(`${context.name(target)}'s PP was restored!`);
        }
      },
    },
  };
}

const ITEM_HANDLERS: readonly BattleHandlerImplementation[] = [
  FULL_HEAL,
  FULL_RESTORE,
  ...PP_RESTORE_ITEMS.map(ppRestoreItemHandler),
  healingItemHandler('hyper-potion', 120),
  healingItemHandler('max-potion', 'max'),
  reviveItemHandler('max-revive', 'max'),
  reviveItemHandler('revive', 0.5),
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

export const BATTLE_ITEM_HANDLERS_M2_BATTLE_USE: readonly BattleHandlerImplementation[] =
  [...ITEM_HANDLERS].sort(byHandlerId);
