import {
  BATTLE_BACKDROP_ARCHETYPES,
  BATTLE_STATUS_IDS,
  TYPE_IDS,
  type BattleBackdropArchetype,
  type ItemRecord,
} from '@pokeworld/core';
import type { ContentSession } from '../index';
import { battleBackdropAssetId } from './backdrops';

/**
 * Display assets the battle stage and HUD need: the clean T0 battle panel,
 * the eight #29 backdrops, the battle sprite per form, all 23 ball sprites,
 * and the type/status badges. Every URL comes from the #70 manifest fallback
 * chain; a missing slot falls back to the documented placeholder, never a
 * hardcoded path.
 */
export interface BattleCatalog {
  readonly contentVersion: string;
  /** `battle:<formKey>` with the documented dex/placeholder fallback. */
  readonly sprites: Readonly<Record<string, string>>;
  /** `battle-back:<formKey>` with the static-front/placeholder fallback. */
  readonly backSprites: Readonly<Record<string, string>>;
  /** `battle-animated:<formKey>` only where an animated front exists. */
  readonly animatedSprites: Readonly<Record<string, string>>;
  /** Ball item id to its `ui:ball-*` sprite URL. */
  readonly ballSprites: Readonly<Record<string, string>>;
  /** The T0 backdrop URL for each accepted #29 environment archetype. */
  readonly backdrops?: Readonly<
    Partial<Record<BattleBackdropArchetype, string | null>>
  >;
  /** Shared M1 backdrop (the grassland archetype), kept as the default. */
  readonly backdropUrl: string | null;
  /** Clean T0 battle HUD/message frame URL. */
  readonly battlePanelUrl: string | null;
  readonly typeBadges: Readonly<Record<string, string>>;
  readonly statusBadges: Readonly<Record<string, string>>;
}

export interface LoadBattleCatalogOptions {
  resolveAssetUrl(file: string): string;
}

export async function loadBattleCatalog(
  session: ContentSession,
  options: LoadBattleCatalogOptions,
): Promise<BattleCatalog> {
  const [forms, items, assets] = await Promise.all([
    session.listForms(),
    session.listItems(),
    session.listAssets(),
  ]);
  const resolve = async (ids: readonly string[]): Promise<string | null> => {
    for (const id of ids) {
      try {
        const entry = await session.getAsset(id);
        return options.resolveAssetUrl(entry.file);
      } catch {
        // Try the documented fallback slot.
      }
    }
    return null;
  };
  const sprites: Record<string, string> = {};
  const backSprites: Record<string, string> = {};
  for (const form of forms) {
    const url = await resolve([
      form.assetKeys.battle,
      `battle:${form.key}`,
      form.assetKeys.dex,
      `dex:${form.key}`,
      'placeholder:art',
    ]);
    if (url !== null) sprites[form.key] = url;
    const backUrl = await resolve([
      `battle-back:${form.key}`,
      form.assetKeys.battle,
      `battle:${form.key}`,
      form.assetKeys.dex,
      `dex:${form.key}`,
      'placeholder:art',
    ]);
    if (backUrl !== null) backSprites[form.key] = backUrl;
  }
  const animatedSprites: Record<string, string> = {};
  for (const asset of assets) {
    if (asset.placeholder || !asset.id.startsWith('battle-animated:')) continue;
    const formKey = asset.id.slice('battle-animated:'.length);
    if (formKey.length === 0) continue;
    animatedSprites[formKey] = options.resolveAssetUrl(asset.file);
  }
  const ballSprites: Record<string, string> = {};
  const balls: readonly ItemRecord[] = items.filter(
    (item) => item.ball !== undefined,
  );
  for (const ball of balls) {
    const url = await resolve([`ui:ball-${ball.id}`, 'placeholder:art']);
    if (url !== null) ballSprites[ball.id] = url;
  }
  const typeBadges: Record<string, string> = {};
  for (const type of TYPE_IDS) {
    const url = await resolve([`ui:type-badge-${type}`, 'placeholder:art']);
    if (url !== null) typeBadges[type] = url;
  }
  const statusBadges: Record<string, string> = {};
  for (const status of BATTLE_STATUS_IDS) {
    const url = await resolve([`ui:status-badge-${status}`, 'placeholder:art']);
    if (url !== null) statusBadges[status] = url;
  }
  const backdrops: Partial<Record<BattleBackdropArchetype, string | null>> = {};
  for (const archetype of BATTLE_BACKDROP_ARCHETYPES) {
    backdrops[archetype] = await resolve([
      battleBackdropAssetId(archetype),
      'env:backdrop-battle',
      'placeholder:art',
    ]);
  }
  const backdropUrl = backdrops.grassland ?? null;
  const battlePanelUrl = await resolve(['ui:battle-panel', 'placeholder:art']);
  return {
    contentVersion: session.contentVersion,
    sprites,
    backSprites,
    animatedSprites,
    ballSprites,
    backdrops,
    backdropUrl,
    battlePanelUrl,
    typeBadges,
    statusBadges,
  };
}
