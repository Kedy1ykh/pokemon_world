import type { HandlerKind } from '../../content';
import type { BattleHandlerContext } from './context';
import type {
  BallModifierHookEvent,
  BattleHookEvent,
  BattleHookName,
  HookEventFor,
} from './hooks';
import { BATTLE_HOOK_NAMES } from './hooks';

export type BattleHandlerHook<K extends BattleHookName = BattleHookName> = (
  context: BattleHandlerContext,
  event: HookEventFor<K>,
) => void;

export type BattleHandlerHooks = {
  [K in BattleHookName]?: BattleHandlerHook<K>;
};

/**
 * A declared ball catch-modifier hook. It receives only attempt facts and
 * writes the resolution, so the modifier is pure and cannot steer the roll.
 */
export type BallModifierHook = (event: BallModifierHookEvent) => void;

/**
 * A code-owned handler implementation, keyed by (kind, handlerId). Move
 * handlers include bespoke move effects and persistent volatile hooks; ability
 * and item handlers receive the matching hooks at the engine's trigger points.
 */
export interface BattleHandlerImplementation {
  readonly kind: HandlerKind;
  readonly handlerId: string;
  readonly hooks: BattleHandlerHooks;
  /** True when the held item keeps working under Klutz (Ability Shield). */
  readonly ignoreKlutz?: boolean;
  /**
   * The ball catch-modifier hook. Every ball handler counted as implemented
   * supplies its multiplier, guarantee, and catch-rate adjustment here; other
   * handlers omit it.
   */
  readonly ballModifier?: BallModifierHook;
  /**
   * Air Lock and Cloud Nine: while active, field weather has no effect on
   * damage, status, or residuals (the weather still counts down).
   */
  readonly suppressesWeather?: boolean;
  /**
   * Neutralizing Gas: while this ability is active it suppresses every other
   * active combatant's Ability.
   */
  readonly suppressesAbilities?: boolean;
  /**
   * Relative ordering for switch-in ability triggers at battle start. Higher
   * values run first (Neutralizing Gas 2, Mimicry -1), with Speed breaking
   * ties just like the engine's entry order.
   */
  readonly switchInPriority?: number;
  /**
   * Magic Room: while the owning field effect is active, held item effects
   * do not run for either side (the items are still held and can be removed).
   */
  readonly suppressesItems?: boolean;
}

export interface BattleHandlerRegistry {
  get(
    kind: HandlerKind,
    handlerId: string,
  ): BattleHandlerImplementation | undefined;
  has(kind: HandlerKind, handlerId: string): boolean;
  list(): readonly BattleHandlerImplementation[];
}

export function createBattleHandlerRegistry(
  implementations: readonly BattleHandlerImplementation[],
): BattleHandlerRegistry {
  const byKey = new Map<string, BattleHandlerImplementation>();
  for (const implementation of implementations) {
    const key = `${implementation.kind}:${implementation.handlerId}`;
    if (byKey.has(key)) {
      throw new Error(`Duplicate battle handler implementation "${key}".`);
    }
    for (const hook of Object.keys(implementation.hooks)) {
      if (!BATTLE_HOOK_NAMES.includes(hook as BattleHookName)) {
        throw new Error(
          `Battle handler "${key}" registers unknown hook "${hook}".`,
        );
      }
    }
    byKey.set(key, implementation);
  }
  return {
    get: (kind, handlerId) => byKey.get(`${kind}:${handlerId}`),
    has: (kind, handlerId) => byKey.has(`${kind}:${handlerId}`),
    list: () =>
      [...byKey.values()].sort((left, right) => {
        const leftKey = `${left.kind}:${left.handlerId}`;
        const rightKey = `${right.kind}:${right.handlerId}`;
        return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
      }),
  };
}

/**
 * Invokes one hook on an implementation. Missing hooks are normal: an
 * implementation only subscribes to the trigger points it cares about.
 */
export function runHandlerHook(
  implementation: BattleHandlerImplementation,
  hook: BattleHookName,
  context: BattleHandlerContext,
  event: BattleHookEvent,
): void {
  const hooks = implementation.hooks as Record<
    string,
    ((innerContext: BattleHandlerContext, innerEvent: BattleHookEvent) => void) | undefined
  >;
  hooks[hook]?.(context, event);
}
