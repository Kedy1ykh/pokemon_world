import { SHOPS_FAMILY_ID, shopRecordSchema } from '@pokeworld/core';
import type { ContentSession } from '../index';
import {
  UI_SCREEN_ART_KEYS,
  uiScreenArtAssetId,
  type UiScreenArtKey,
} from './screen-art';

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

export interface MenuShopStockView {
  readonly itemId: string;
  readonly buyPrice: number;
  readonly sellPrice: number;
}

/** One authored shop for the Shop overlay, with content prices. */
export interface MenuShopView {
  readonly id: string;
  readonly name: string;
  readonly tier: string;
  readonly stock: readonly MenuShopStockView[];
}

/** Clean T0 runtime skin URLs resolved for the non-battle interface. */
export interface MenuSkin {
  readonly panelUrl: string | null;
  readonly buttonUrl: string | null;
  readonly buttonPrimaryUrl: string | null;
  readonly buttonDangerUrl: string | null;
}

export interface MenuCatalog {
  readonly contentVersion: string;
  readonly items: Readonly<Record<string, MenuItemInfo>>;
  readonly abilities: Readonly<Record<string, MenuAbilityInfo>>;
  /** Resolved sprite URL per form key (dex/battle fallback chain). */
  readonly sprites: Readonly<Record<string, string>>;
  /**
   * Resolved per-item T1/T0 icon URL (`ui:item-icon-<itemId>`), keyed by item
   * id. This is the primary item-icon source for the 600-item corpus.
   */
  readonly itemIconUrls: Readonly<Record<string, string>>;
  /**
   * Compatibility fallback: the resolved T0 item-icon sheet, or null when the
   * pack slot is absent. Used only for an item with no per-item icon.
   */
  readonly itemIconUrl: string | null;
  /**
   * Compatibility fallback: row-major cell index in the T0 8x4 item-icon
   * sheet, by item id.
   */
  readonly itemIconCells: Readonly<Record<string, number>>;
  /** Resolved OFL body font URL, or null when the pack slot is absent. */
  readonly fontUrl: string | null;
  /** Clean T0 frame and button skin URLs for the non-battle interface. */
  readonly skin: MenuSkin;
  /** Resolved T0 art URL per screen (`ui:screen-<key>`), keyed by screen art key. */
  readonly screenArt?: Readonly<Partial<Record<UiScreenArtKey, string>>>;
  readonly shops: Readonly<Record<string, MenuShopView>>;
  /** The item economy's 50% sell price for every sellable item. */
  readonly sellPrices: Readonly<Record<string, number>>;
}

export interface LoadMenuCatalogOptions {
  resolveAssetUrl(file: string): string;
}

const ITEM_ICON_IDS = [
  'potion',
  'super-potion',
  'hyper-potion',
  'max-potion',
  'antidote',
  'awakening',
  'burn-heal',
  'ice-heal',
  'paralyze-heal',
  'full-heal',
  'revive',
  'max-revive',
  'ether',
  'max-ether',
  'elixir',
  'full-restore',
  'poke-ball',
  'great-ball',
  'ultra-ball',
  'master-ball',
  'x-attack',
  'x-defense',
  'x-speed',
  'dire-hit',
  'tm-toxic',
  'archive-key',
  'sitrus-berry',
  'miracle-seed',
  'map-scroll',
  'x-accuracy',
  'sweet-apple',
  'rare-candy',
] as const;

const ITEM_ICON_CELLS: Readonly<Record<string, number>> = Object.fromEntries(
  ITEM_ICON_IDS.map((id, index) => [id, index]),
);

/** The per-item icon asset id shape; the manifest owns which items exist. */
export const ITEM_ICON_ASSET_PREFIX = 'ui:item-icon-' as const;

export function itemIconAssetId(itemId: string): string {
  return `${ITEM_ICON_ASSET_PREFIX}${itemId}`;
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
  const [
    items,
    abilities,
    forms,
    economy,
    shopIds,
    itemIconEntry,
    fontEntry,
    panelEntry,
    buttonEntry,
    buttonPrimaryEntry,
    buttonDangerEntry,
    screenArtEntries,
    assets,
  ] = await Promise.all([
    session.listItems(),
    session.listAbilities(),
    session.listForms(),
    session.listItemEconomy(),
    Promise.resolve([...session.listRecordIds(SHOPS_FAMILY_ID)].sort()),
    session.getAsset('ui:item-icons').catch(() => null),
    session.getAsset('font:body').catch(() => null),
    session.getAsset('ui:panel').catch(() => null),
    session.getAsset('ui:button').catch(() => null),
    session.getAsset('ui:button-primary').catch(() => null),
    session.getAsset('ui:button-danger').catch(() => null),
    Promise.all(
      UI_SCREEN_ART_KEYS.map((key) =>
        session.getAsset(uiScreenArtAssetId(key)).catch(() => null),
      ),
    ),
    session.listAssets(),
  ]);
  const shops = await Promise.all(
    shopIds.map((id) =>
      session.getRecord(SHOPS_FAMILY_ID, id, shopRecordSchema),
    ),
  );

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

  const itemIconUrls: Record<string, string> = {};
  for (const asset of assets) {
    if (!asset.id.startsWith(ITEM_ICON_ASSET_PREFIX)) continue;
    itemIconUrls[asset.id.slice(ITEM_ICON_ASSET_PREFIX.length)] =
      options.resolveAssetUrl(asset.file);
  }

  return {
    contentVersion: session.contentVersion,
    items: itemById,
    abilities: abilityById,
    sprites,
    itemIconUrls,
    itemIconUrl:
      itemIconEntry === null
        ? null
        : options.resolveAssetUrl(itemIconEntry.file),
    itemIconCells: ITEM_ICON_CELLS,
    fontUrl:
      fontEntry === null ? null : options.resolveAssetUrl(fontEntry.file),
    skin: {
      panelUrl:
        panelEntry === null ? null : options.resolveAssetUrl(panelEntry.file),
      buttonUrl:
        buttonEntry === null ? null : options.resolveAssetUrl(buttonEntry.file),
      buttonPrimaryUrl:
        buttonPrimaryEntry === null
          ? null
          : options.resolveAssetUrl(buttonPrimaryEntry.file),
      buttonDangerUrl:
        buttonDangerEntry === null
          ? null
          : options.resolveAssetUrl(buttonDangerEntry.file),
    },
    screenArt: Object.fromEntries(
      UI_SCREEN_ART_KEYS.flatMap((key, index) => {
        const entry = screenArtEntries[index];
        return entry === null || entry === undefined
          ? []
          : [[key, options.resolveAssetUrl(entry.file)] as const];
      }),
    ),
    shops: Object.fromEntries(
      shops.map((shop) => [
        shop.id,
        {
          id: shop.id,
          name: shop.name,
          tier: shop.tier,
          stock: shop.stock.map((entry) => ({
            itemId: entry.itemId,
            buyPrice: entry.buyPrice,
            sellPrice: entry.sellPrice,
          })),
        },
      ]),
    ),
    sellPrices: Object.fromEntries(
      economy
        .filter((row) => row.sold && row.sellPrice !== null)
        .map((row) => [row.itemId, row.sellPrice as number]),
    ),
  };
}
