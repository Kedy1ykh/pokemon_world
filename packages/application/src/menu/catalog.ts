import type { ContentSession } from '../index';

/** Display facts the non-battle menus need beyond GameContent's rules. */
export interface MenuItemInfo {
  readonly id: string;
  readonly name: string;
  readonly holdable: boolean;
  readonly consumable: boolean;
  readonly ball: boolean;
  readonly tm: boolean;
}

export interface MenuAbilityInfo {
  readonly id: string;
  readonly name: string;
}

export interface MenuCatalog {
  readonly contentVersion: string;
  readonly items: Readonly<Record<string, MenuItemInfo>>;
  readonly abilities: Readonly<Record<string, MenuAbilityInfo>>;
  /** Resolved sprite URL per form key (dex/battle fallback chain). */
  readonly sprites: Readonly<Record<string, string>>;
}

export interface LoadMenuCatalogOptions {
  resolveAssetUrl(file: string): string;
}

/**
 * Build the menu display catalog from the content session. Item names and
 * flags, ability names, and species/form sprite URLs come from content; the
 * menu never hardcodes an item id, species id, or asset path.
 */
export async function loadMenuCatalog(
  session: ContentSession,
  options: LoadMenuCatalogOptions,
): Promise<MenuCatalog> {
  const [items, abilities, forms] = await Promise.all([
    session.listItems(),
    session.listAbilities(),
    session.listForms(),
  ]);

  const itemById: Record<string, MenuItemInfo> = {};
  for (const item of items) {
    itemById[item.id] = {
      id: item.id,
      name: item.name,
      holdable: item.holdable,
      consumable: item.consumable,
      ball: item.ball !== undefined,
      tm: item.tm !== undefined,
    };
  }

  const abilityById: Record<string, MenuAbilityInfo> = {};
  for (const ability of abilities) {
    abilityById[ability.id] = { id: ability.id, name: ability.name };
  }

  const sprites: Record<string, string> = {};
  for (const form of forms) {
    for (const assetId of [
      `dex:${form.key}`,
      `battle:${form.key}`,
      'placeholder:art',
    ]) {
      try {
        const entry = await session.getAsset(assetId);
        sprites[form.key] = options.resolveAssetUrl(entry.file);
        break;
      } catch {
        // Try the next documented fallback slot.
      }
    }
  }

  return {
    contentVersion: session.contentVersion,
    items: itemById,
    abilities: abilityById,
    sprites,
  };
}
