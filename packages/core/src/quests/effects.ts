import type { Effect } from '../content/records/quests';
import { computeSaveChecksum } from '../save/checksum';
import type { SaveContentFacts } from '../save/records';
import {
  saveSnapshotBodyV1Schema,
  type SaveSnapshotV1,
} from '../save/snapshot';

/**
 * Effect application is a reusable seam. Dialogue prompt options, interaction
 * records, quest beats, and handlers all pass their typed effects through
 * this path, so later quest runtime work (#82) adds semantics once instead
 * of forking a second interpreter.
 */
export interface QuestEffectContext {
  readonly facts?: SaveContentFacts;
  /** flagId -> exclusive group id, used by `choose`. */
  readonly flagGroups?: Readonly<Record<string, string>>;
  /** Domain operations that need quest or unique-slot machinery (#78/#82). */
  readonly acquireUnique?: (
    snapshot: SaveSnapshotV1,
    speciesId: string,
  ) => SaveSnapshotV1;
  readonly discoverQuest?: (
    snapshot: SaveSnapshotV1,
    questId: string,
  ) => SaveSnapshotV1;
}

export type QuestEffectFailureReason =
  | 'unsupported-effect'
  | 'unknown-item';

export type QuestEffectApplyResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshotV1 }
  | {
      readonly ok: false;
      readonly reason: QuestEffectFailureReason;
      readonly effectIndex: number;
    };

function replaceBody(
  snapshot: SaveSnapshotV1,
  changes: Partial<Omit<SaveSnapshotV1, 'checksum'>>,
): SaveSnapshotV1 {
  const { checksum: _checksum, ...body } = snapshot;
  const parsed = saveSnapshotBodyV1Schema.parse({ ...body, ...changes });
  return { ...parsed, checksum: computeSaveChecksum(parsed) };
}

function addFlag<T extends string>(flags: readonly T[], flagId: T): T[] {
  return flags.includes(flagId) ? [...flags] : [...flags, flagId];
}

function addUnique<T extends string>(
  values: readonly T[],
  value: T,
): T[] {
  return values.includes(value) ? [...values] : [...values, value];
}

/**
 * Apply typed effects in order. Everything is computed on local copies; if
 * an effect cannot be applied, the original snapshot is returned untouched.
 */
export function applyQuestEffects(
  snapshot: SaveSnapshotV1,
  effects: readonly Effect[],
  context: QuestEffectContext = {},
): QuestEffectApplyResult {
  let current = snapshot;
  for (let effectIndex = 0; effectIndex < effects.length; effectIndex += 1) {
    const effect = effects[effectIndex]!;
    if ('grantItem' in effect) {
      const itemId = effect.grantItem.itemId;
      if (context.facts !== undefined && !context.facts.itemIds.includes(itemId)) {
        return { ok: false, reason: 'unknown-item', effectIndex };
      }
      const quantity = effect.grantItem.quantity ?? 1;
      const existing = current.bag.items.find((stack) => stack.itemId === itemId);
      const items =
        existing === undefined
          ? [...current.bag.items, { itemId, quantity }]
          : current.bag.items.map((stack) =>
              stack.itemId === itemId
                ? { ...stack, quantity: stack.quantity + quantity }
                : stack,
            );
      current = replaceBody(current, { bag: { ...current.bag, items } });
      continue;
    }
    if ('grantMoney' in effect) {
      current = replaceBody(current, {
        player: { ...current.player, money: current.player.money + effect.grantMoney },
      });
      continue;
    }
    if ('setFlag' in effect) {
      current = replaceBody(current, {
        flags: addFlag(current.flags, effect.setFlag),
      });
      continue;
    }
    if ('choose' in effect) {
      const flagId = effect.choose;
      const groupId = context.flagGroups?.[flagId];
      let flags = [...current.flags];
      if (groupId !== undefined) {
        const members = new Set(
          Object.entries(context.flagGroups ?? {})
            .filter(([, group]) => group === groupId)
            .map(([member]) => member),
        );
        flags = flags.filter((member) => !members.has(member) || member === flagId);
      }
      current = replaceBody(current, { flags: addFlag(flags, flagId) });
      continue;
    }
    if ('discoverWaypoint' in effect) {
      current = replaceBody(current, {
        world: {
          ...current.world,
          discoveredWaypoints: addUnique(
            current.world.discoveredWaypoints,
            effect.discoverWaypoint,
          ),
        },
      });
      continue;
    }
    if ('grantFieldAbility' in effect) {
      current = replaceBody(current, {
        world: {
          ...current.world,
          fieldAbilities: addUnique(
            current.world.fieldAbilities,
            effect.grantFieldAbility,
          ),
        },
      });
      continue;
    }
    if ('recordDiscovery' in effect) {
      current = replaceBody(current, {
        flags: addFlag(current.flags, `discovery.${effect.recordDiscovery}`),
      });
      continue;
    }
    if ('setCompletionMark' in effect) {
      current = replaceBody(current, {
        completion: {
          ...current.completion,
          marks: addUnique(current.completion.marks, effect.setCompletionMark),
        },
      });
      continue;
    }
    if ('acquireUnique' in effect) {
      if (context.acquireUnique === undefined) {
        return { ok: false, reason: 'unsupported-effect', effectIndex };
      }
      current = context.acquireUnique(current, effect.acquireUnique.speciesId);
      continue;
    }
    if ('discoverQuest' in effect) {
      if (context.discoverQuest === undefined) {
        return { ok: false, reason: 'unsupported-effect', effectIndex };
      }
      current = context.discoverQuest(current, effect.discoverQuest);
      continue;
    }
    return { ok: false, reason: 'unsupported-effect', effectIndex };
  }
  return { ok: true, snapshot: current };
}
