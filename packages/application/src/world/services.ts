import {
  FIELD_TASKS_FAMILY_ID,
  QUEST_FAMILY_IDS,
  SHOPS_FAMILY_ID,
  fieldTaskRecordSchema,
  flagDeclarationSchema,
  shopRecordSchema,
  type FieldTaskRecord,
  type FieldTaskStep,
  type RuntimeMapObject,
  type ShopRecord,
} from '@pokeworld/core';
import type { ContentSession } from '../index';

/**
 * Authored service content: the T1 shop and the field tasks. Both families
 * are ordinary content records; this catalog resolves them by the world
 * object a `world.*` handler interaction targets, so no slice id is written
 * into the application rules.
 */
export interface ServiceCatalog {
  readonly shops: Readonly<Record<string, ShopRecord>>;
  readonly fieldTasks: Readonly<Record<string, FieldTaskRecord>>;
  /** The item economy's sell price per item (50% of the buy price). */
  readonly sellPrices: Readonly<Record<string, number>>;
  /** Content-declared world flags that a rest at a healing point clears. */
  readonly restResetFlags: readonly string[];
}

export interface ServiceTarget {
  readonly zoneId: string;
  readonly subAreaId: string;
  readonly objectId: string;
}

/** The object/cast a handler interaction targets. */
export function serviceTargetFor(
  object: Pick<RuntimeMapObject, 'id' | 'kind'>,
  zoneId: string,
  subAreaId: string,
): ServiceTarget {
  return { zoneId, subAreaId, objectId: object.id };
}

export function findShopAt(
  services: ServiceCatalog,
  target: ServiceTarget,
): ShopRecord | null {
  return (
    Object.values(services.shops).find(
      (shop) =>
        shop.site.zoneId === target.zoneId &&
        shop.site.subAreaId === target.subAreaId &&
        shop.site.objectId === target.objectId,
    ) ?? null
  );
}

export function findFieldTaskStepAt(
  services: ServiceCatalog,
  target: ServiceTarget,
): { readonly task: FieldTaskRecord; readonly step: FieldTaskStep } | null {
  for (const task of Object.values(services.fieldTasks)) {
    for (const step of task.steps) {
      if (
        step.zoneId === target.zoneId &&
        step.subAreaId === target.subAreaId &&
        step.objectId === target.objectId
      ) {
        return { task, step };
      }
    }
  }
  return null;
}

export async function loadServiceCatalog(
  session: ContentSession,
): Promise<ServiceCatalog> {
  const [shopIds, taskIds] = [
    [...session.listRecordIds(SHOPS_FAMILY_ID)].sort(),
    [...session.listRecordIds(FIELD_TASKS_FAMILY_ID)].sort(),
  ];
  const flagIds = [...session.listRecordIds(QUEST_FAMILY_IDS.flags)].sort();
  const [shops, fieldTasks, economy, flags] = await Promise.all([
    Promise.all(
      shopIds.map((id) => session.getRecord(SHOPS_FAMILY_ID, id, shopRecordSchema)),
    ),
    Promise.all(
      taskIds.map((id) =>
        session.getRecord(FIELD_TASKS_FAMILY_ID, id, fieldTaskRecordSchema),
      ),
    ),
    session.listItemEconomy(),
    Promise.all(
      flagIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.flags, id, flagDeclarationSchema),
      ),
    ),
  ]);
  return {
    shops: Object.fromEntries(shops.map((shop) => [shop.id, shop] as const)),
    fieldTasks: Object.fromEntries(
      fieldTasks.map((task) => [task.id, task] as const),
    ),
    sellPrices: Object.fromEntries(
      economy
        .filter((row) => row.sold && row.sellPrice !== null)
        .map((row) => [row.itemId, row.sellPrice as number]),
    ),
    restResetFlags: flags
      .filter((flag) => flag.refreshOnRest === true)
      .map((flag) => flag.id)
      .sort(),
  };
}
