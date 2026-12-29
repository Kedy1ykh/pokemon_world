import {
  FIELD_ABILITY_IDS,
  addBagItem,
  defaultMoveSlotsForLevel,
  experienceForLevel,
  maxHpForInstance,
  replaceSaveBody,
  validateSaveSnapshot,
  type FieldAbilityId,
  type GameContent,
  type SaveSnapshot,
  type ValidationIssue,
  type WorldIndexRecord,
} from '@pokeworld/core';

/** Access facts the bootstrap checkpoint may grant, derived from content. */
export interface BootstrapAccess {
  readonly waypointIds: readonly string[];
  readonly fieldAbilityIds: readonly FieldAbilityId[];
}

/**
 * Derive the bootstrap access state from the compiled world index. Waypoints
 * and field abilities are content/domain facts, never a slice id list.
 */
export function bootstrapAccessFromWorld(world: {
  readonly worldIndexByMapId: Readonly<Record<string, WorldIndexRecord>>;
}): BootstrapAccess {
  const waypointIds = new Set<string>();
  for (const index of Object.values(world.worldIndexByMapId)) {
    for (const site of index.sites) {
      if (site.category === 'waypoint') waypointIds.add(site.id);
    }
  }
  return {
    waypointIds: [...waypointIds].sort(),
    fieldAbilityIds: [...FIELD_ABILITY_IDS],
  };
}

export interface BootstrapItemStack {
  readonly itemId: string;
  readonly quantity: number;
}

export interface BootstrapLoadoutRequest {
  /** The chosen starter's level (default 100). */
  readonly level?: number;
  /** The player's wallet (unchanged when omitted). */
  readonly money?: number;
  /** Ordinary stock; per-save-limited items are refused. */
  readonly items?: readonly BootstrapItemStack[];
}

export type BootstrapLoadoutPhase = 'bootstrap' | 'completion';

export interface BootstrapLoadoutOptions {
  /** The bridge phase; the loadout is unavailable during completion. */
  readonly phase?: BootstrapLoadoutPhase;
}

export type BootstrapLoadoutFailureCode =
  | 'starter-required'
  | 'unexpected-ownership'
  | 'completion-phase'
  | 'invalid-level'
  | 'invalid-money'
  | 'invalid-quantity'
  | 'unknown-item'
  | 'limited-item'
  | 'save-invalid';

export type BootstrapLoadoutResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshot }
  | {
      readonly ok: false;
      readonly code: BootstrapLoadoutFailureCode;
      readonly message: string;
      readonly issues?: readonly ValidationIssue[];
    };

function isLimitedItem(game: GameContent, itemId: string): boolean {
  return (
    game.save.itemLimits?.some((limit) => limit.itemIds.includes(itemId)) ??
    false
  );
}

/**
 * The bootstrap loadout is the sole explicit state-preparation path. It sets
 * only the chosen starter's level/experience/moves/HP, ordinary Bag stock, the
 * wallet, and the bootstrap access state (field abilities + discovered
 * waypoints). It never touches a caught/form/unique/quest/flag record, and it
 * refuses a save that owns anything besides the one chosen starter.
 */
export function applyBootstrapLoadout(
  snapshot: SaveSnapshot,
  request: BootstrapLoadoutRequest,
  game: GameContent,
  access: BootstrapAccess,
  options: BootstrapLoadoutOptions = {},
): BootstrapLoadoutResult {
  if (options.phase === 'completion') {
    return {
      ok: false,
      code: 'completion-phase',
      message:
        'The bootstrap loadout is unavailable during the completion phase.',
    };
  }
  if (snapshot.chosenStarter === null) {
    return {
      ok: false,
      code: 'starter-required',
      message: 'The bootstrap loadout needs a committed starter.',
    };
  }
  const starter = snapshot.party.instances.find(
    (instance) => instance.id === snapshot.chosenStarter?.instanceId,
  );
  if (
    starter === undefined ||
    snapshot.party.instances.length !== 1 ||
    snapshot.boxes.boxes.some((box) => box.instances.length > 0)
  ) {
    return {
      ok: false,
      code: 'unexpected-ownership',
      message:
        'The bootstrap loadout only accepts a save whose sole owned Pokémon is the chosen starter.',
    };
  }

  const level = request.level ?? 100;
  if (!Number.isInteger(level) || level < 1 || level > 100) {
    return {
      ok: false,
      code: 'invalid-level',
      message: 'The bootstrap starter level must be an integer from 1 to 100.',
    };
  }
  if (
    request.money !== undefined &&
    (!Number.isInteger(request.money) || request.money < 0)
  ) {
    return {
      ok: false,
      code: 'invalid-money',
      message: 'The bootstrap wallet must be a non-negative integer.',
    };
  }
  for (const stack of request.items ?? []) {
    if (!Number.isInteger(stack.quantity) || stack.quantity <= 0) {
      return {
        ok: false,
        code: 'invalid-quantity',
        message: 'Bootstrap stock quantities must be positive integers.',
      };
    }
    if (!game.save.itemIds.includes(stack.itemId)) {
      return {
        ok: false,
        code: 'unknown-item',
        message: `Bootstrap stock item "${stack.itemId}" is not admitted content.`,
      };
    }
    if (isLimitedItem(game, stack.itemId)) {
      return {
        ok: false,
        code: 'limited-item',
        message: `Bootstrap stock cannot grant the per-save-limited item "${stack.itemId}".`,
      };
    }
  }

  const species = game.progression.species[starter.speciesId];
  const form = game.progression.forms[starter.formKey];
  if (species === undefined || form === undefined) {
    return {
      ok: false,
      code: 'save-invalid',
      message: 'The chosen starter has no admitted progression facts.',
    };
  }

  let snapshotAfter: SaveSnapshot = replaceSaveBody(snapshot, {
    player:
      request.money === undefined
        ? snapshot.player
        : { ...snapshot.player, money: request.money },
    party: {
      instances: snapshot.party.instances.map((instance) => {
        if (instance.id !== starter.id) return instance;
        const leveled = {
          ...instance,
          level,
          experience: experienceForLevel(species.growthRate, level),
          moves: defaultMoveSlotsForLevel(
            game.progression,
            form,
            instance.gender,
            level,
          ),
        };
        return {
          ...leveled,
          currentHp: maxHpForInstance(leveled, game.progression),
        };
      }),
    },
    world: {
      ...snapshot.world,
      discoveredWaypoints: [
        ...new Set([
          ...snapshot.world.discoveredWaypoints,
          ...access.waypointIds,
        ]),
      ].sort(),
      fieldAbilities: [
        ...new Set([
          ...snapshot.world.fieldAbilities,
          ...access.fieldAbilityIds,
        ]),
      ].sort(),
    },
  });
  for (const stack of request.items ?? []) {
    snapshotAfter = addBagItem(
      snapshotAfter,
      'items',
      stack.itemId,
      stack.quantity,
    );
  }

  const issues = validateSaveSnapshot(snapshotAfter, game.save);
  if (issues.length > 0) {
    return {
      ok: false,
      code: 'save-invalid',
      message: 'The bootstrap loadout did not produce a valid save.',
      issues,
    };
  }
  return { ok: true, snapshot: snapshotAfter };
}
