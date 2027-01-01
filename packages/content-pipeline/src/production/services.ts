import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  FIELD_TASKS_FAMILY_ID,
  FIELD_TASK_SCHEMA_VERSION,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_ECONOMY_SHOP_TIERS,
  ITEM_FAMILY_ID,
  QUEST_FAMILY_IDS,
  SHOPS_FAMILY_ID,
  SHOP_SCHEMA_VERSION,
  fieldTaskRecordSchema,
  shopRecordSchema,
  validationIssue,
  type FieldTaskRecord,
  type ItemEconomyShopTier,
  type ShopRecord,
  type ShopTier,
  type ValidationIssue,
} from '@pokeworld/core';
import {
  recordsOf,
  type FamilyRecords,
  type RawRecord,
} from './familyRecords';

const SHOPS_DESIGN_FILE = 'design/shops.json';
const FIELD_TASKS_DESIGN_FILE = 'design/field-tasks.json';

const shopDesignFileSchema = z.strictObject({
  family: z.literal(SHOPS_FAMILY_ID),
  schemaVersion: z.literal(SHOP_SCHEMA_VERSION),
  records: z.array(shopRecordSchema),
});
const fieldTaskDesignFileSchema = z.strictObject({
  family: z.literal(FIELD_TASKS_FAMILY_ID),
  schemaVersion: z.literal(FIELD_TASK_SCHEMA_VERSION),
  records: z.array(fieldTaskRecordSchema),
});

function readDesignFile<T>(
  contentDir: string,
  relative: string,
  schema: z.ZodType<T>,
  issues: ValidationIssue[],
): T | null {
  const filePath = path.join(contentDir, relative);
  if (!existsSync(filePath)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    issues.push(
      validationIssue('SERVICE-SCHEMA', relative, 'The file is not valid JSON.'),
    );
    return null;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push(
        validationIssue(
          'SERVICE-SCHEMA',
          [relative, ...issue.path.map(String)].join('.'),
          issue.message,
        ),
      );
    }
    return null;
  }
  return parsed.data;
}

function interactionRecords(
  families: ReadonlyMap<string, FamilyRecords>,
): readonly RawRecord[] {
  return Object.values(recordsOf(families, QUEST_FAMILY_IDS.interactions));
}

interface InteractionRef {
  readonly id: string;
  readonly handlerId?: string;
  readonly effects: readonly RawRecord[];
  readonly target: RawRecord;
}

function asInteraction(value: RawRecord): InteractionRef {
  return {
    id: String(value['id']),
    ...(typeof value['handlerId'] === 'string'
      ? { handlerId: value['handlerId'] }
      : {}),
    effects: Array.isArray(value['effects'])
      ? (value['effects'] as RawRecord[])
      : [],
    target: (value['target'] ?? {}) as RawRecord,
  };
}

function targetMatchesSite(
  target: RawRecord,
  zoneId: string,
  subAreaId: string,
  objectId: string,
): boolean {
  if (target['kind'] === 'object') {
    const site = target['site'] as RawRecord | undefined;
    return (
      target['objectId'] === objectId &&
      site?.['zoneId'] === zoneId &&
      site?.['subAreaId'] === subAreaId
    );
  }
  if (target['kind'] === 'npc') {
    return target['castId'] === objectId;
  }
  return false;
}

function hasFlagEffect(effects: readonly RawRecord[], flagId: string): boolean {
  return effects.some((effect) => effect['setFlag'] === flagId);
}

function hasFieldAbilityEffect(
  effects: readonly RawRecord[],
  fieldAbility: string,
): boolean {
  return effects.some((effect) => effect['grantFieldAbility'] === fieldAbility);
}

export interface ServiceCounts {
  readonly shops: number;
  readonly fieldTasks: number;
}

/**
 * Load and validate the slice's service content: the Starter Town shop record
 * and the bike/dash field task. Both are ordinary content families, so the
 * slice-root lookup, the generic validator, and the runtime session all see
 * them without a slice-only registry.
 */
export function loadServicesContent(
  contentDir: string,
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): { readonly families: Map<string, FamilyRecords>; readonly counts: ServiceCounts } {
  const shops = readDesignFile(
    contentDir,
    SHOPS_DESIGN_FILE,
    shopDesignFileSchema,
    issues,
  );
  const fieldTasks = readDesignFile(
    contentDir,
    FIELD_TASKS_DESIGN_FILE,
    fieldTaskDesignFileSchema,
    issues,
  );
  const items = recordsOf(families, ITEM_FAMILY_ID);
  const economy = recordsOf(families, ITEM_ECONOMY_FAMILY_ID);
  const flags = recordsOf(families, QUEST_FAMILY_IDS.flags);
  const scripts = recordsOf(families, QUEST_FAMILY_IDS.dialogue);
  const interactions = interactionRecords(families).map((record) =>
    asInteraction(record as RawRecord),
  );

  if (shops !== null) {
    for (const shop of shops.records) {
      validateShop(shop, items, economy, interactions, issues);
    }
  }
  if (fieldTasks !== null) {
    for (const task of fieldTasks.records) {
      validateFieldTask(task, flags, scripts, interactions, issues);
    }
    for (const interaction of interactions) {
      if (interaction.handlerId === 'world.shop') {
        const bound = (shops?.records ?? []).some((shop) =>
          targetMatchesSite(
            interaction.target,
            shop.site.zoneId,
            shop.site.subAreaId,
            shop.site.objectId,
          ),
        );
        if (!bound) {
          issues.push(
            validationIssue(
              'SERVICE-HANDLER',
              `${interaction.id}.handlerId`,
              `Shop interaction "${interaction.id}" is not bound to a shop record.`,
              'a shop record whose site matches the interaction target',
              interaction.handlerId,
            ),
          );
        }
      }
      if (interaction.handlerId === 'world.field-task') {
        const bound = (fieldTasks?.records ?? []).some((task) =>
          task.steps.some((step) =>
            targetMatchesSite(
              interaction.target,
              step.zoneId,
              step.subAreaId,
              step.objectId,
            ),
          ),
        );
        if (!bound) {
          issues.push(
            validationIssue(
              'SERVICE-HANDLER',
              `${interaction.id}.handlerId`,
              `Field-task interaction "${interaction.id}" is not bound to a field-task step.`,
              'a field-task step whose object matches the interaction target',
              interaction.handlerId,
            ),
          );
        }
      }
    }
  }

  // A shop or field-task record whose id is not referenced by its own family
  // still resolves as a slice root; the handler bindings above keep it honest.
  const out = new Map<string, FamilyRecords>();
  if (shops !== null) {
    out.set(SHOPS_FAMILY_ID, {
      schemaVersion: SHOP_SCHEMA_VERSION,
      records: Object.fromEntries(
        shops.records.map((shop) => [
          shop.id,
          shop as unknown as RawRecord,
        ]),
      ),
    });
  }
  if (fieldTasks !== null) {
    out.set(FIELD_TASKS_FAMILY_ID, {
      schemaVersion: FIELD_TASK_SCHEMA_VERSION,
      records: Object.fromEntries(
        fieldTasks.records.map((task) => [
          task.id,
          task as unknown as RawRecord,
        ]),
      ),
    });
  }
  return {
    families: out,
    counts: {
      shops: shops?.records.length ?? 0,
      fieldTasks: fieldTasks?.records.length ?? 0,
    },
  };
}

function validateShop(
  shop: ShopRecord,
  items: Readonly<Record<string, RawRecord>>,
  economy: Readonly<Record<string, RawRecord>>,
  interactions: readonly InteractionRef[],
  issues: ValidationIssue[],
): void {
  for (const [index, entry] of shop.stock.entries()) {
    const location = `${SHOPS_DESIGN_FILE}.records.${shop.id}.stock[${index}]`;
    if (items[entry.itemId] === undefined) {
      issues.push(
        validationIssue(
          'SERVICE-STOCK-UNKNOWN',
          `${location}.itemId`,
          `Shop "${shop.id}" stocks unknown item "${entry.itemId}".`,
          'an admitted item id',
          entry.itemId,
        ),
      );
      continue;
    }
    const row = economy[entry.itemId];
    if (
      row === undefined ||
      row['sold'] !== true ||
      !shopTierAllows(shop.tier, row['shopTier'])
    ) {
      issues.push(
        validationIssue(
          'SERVICE-STOCK-TIER',
          `${location}.itemId`,
          `Shop "${shop.id}" (tier ${shop.tier}) may not stock item "${entry.itemId}".`,
          `an item sold at tier ${shop.tier} or below`,
          row?.['shopTier'] ?? null,
        ),
      );
      continue;
    }
    if (row['buyPrice'] !== entry.buyPrice) {
      issues.push(
        validationIssue(
          'SERVICE-STOCK-PRICE',
          `${location}.buyPrice`,
          `Item "${entry.itemId}" is authored at ${String(entry.buyPrice)} but the item economy sells it for ${String(row['buyPrice'])}.`,
          row['buyPrice'],
          entry.buyPrice,
        ),
      );
    }
    if (row['sellPrice'] !== entry.sellPrice) {
      issues.push(
        validationIssue(
          'SERVICE-STOCK-PRICE',
          `${location}.sellPrice`,
          `Item "${entry.itemId}" is authored at sell price ${String(entry.sellPrice)} but the item economy pays ${String(row['sellPrice'])}.`,
          row['sellPrice'],
          entry.sellPrice,
        ),
      );
    }
  }
  const bound = interactions.filter(
    (interaction) =>
      interaction.handlerId === 'world.shop' &&
      targetMatchesSite(
        interaction.target,
        shop.site.zoneId,
        shop.site.subAreaId,
        shop.site.objectId,
      ),
  );
  if (bound.length !== 1) {
    issues.push(
      validationIssue(
        'SERVICE-SITE',
        `${SHOPS_DESIGN_FILE}.records.${shop.id}.site`,
        `Shop "${shop.id}" needs exactly one world.shop interaction at its site, found ${bound.length}.`,
        1,
        bound.length,
      ),
    );
  }
}

/**
 * Shops are cumulative: a T2 shop sells T1 and T2 stock, and a T2+ item (TMs
 * and similar) is first available at T2. The economy stores both the plain
 * add-at tier and the minimum-tier floor (`T2+`), so compare the floor.
 */
const ITEM_ECONOMY_TIER_SET = new Set<string>(ITEM_ECONOMY_SHOP_TIERS);
const SHOP_TIER_RANK: Readonly<Record<ShopTier, number>> = {
  T1: 1,
  T2: 2,
  T3: 3,
  T4: 4,
};
const ITEM_TIER_RANK: Readonly<Record<ItemEconomyShopTier, number>> = {
  T1: 1,
  T2: 2,
  T3: 3,
  T4: 4,
  'T2+': 2,
};

function shopTierAllows(shopTier: ShopTier, economyTier: unknown): boolean {
  if (typeof economyTier !== 'string' || !ITEM_ECONOMY_TIER_SET.has(economyTier)) {
    return false;
  }
  return (
    ITEM_TIER_RANK[economyTier as ItemEconomyShopTier] <=
    SHOP_TIER_RANK[shopTier]
  );
}

function validateFieldTask(
  task: FieldTaskRecord,
  flags: Readonly<Record<string, RawRecord>>,
  scripts: Readonly<Record<string, RawRecord>>,
  interactions: readonly InteractionRef[],
  issues: ValidationIssue[],
): void {
  for (const [index, step] of task.steps.entries()) {
    const location = `${FIELD_TASKS_DESIGN_FILE}.records.${task.id}.steps[${index}]`;
    const flag = flags[step.flag];
    if (flag === undefined) {
      issues.push(
        validationIssue(
          'SERVICE-FLAG',
          `${location}.flag`,
          `Field task "${task.id}" step "${step.id}" uses undeclared flag "${step.flag}".`,
          'a declared world flag',
          step.flag,
        ),
      );
    } else if (flag['owner'] !== 'world') {
      issues.push(
        validationIssue(
          'SERVICE-FLAG',
          `${location}.flag`,
          `Field task flag "${step.flag}" must be owned by world.`,
          'world',
          flag['owner'],
        ),
      );
    }
    if (step.scriptId !== undefined && scripts[step.scriptId] === undefined) {
      issues.push(
        validationIssue(
          'SERVICE-SCRIPT',
          `${location}.scriptId`,
          `Field task step "${step.id}" references unknown dialogue script "${step.scriptId}".`,
          'a dialogue script id',
          step.scriptId,
        ),
      );
    }
    const bound = interactions.filter(
      (interaction) =>
        interaction.handlerId === 'world.field-task' &&
        targetMatchesSite(
          interaction.target,
          step.zoneId,
          step.subAreaId,
          step.objectId,
        ),
    );
    if (bound.length !== 1) {
      issues.push(
        validationIssue(
          'SERVICE-OBJECT',
          `${location}.objectId`,
          `Field task step "${step.id}" needs exactly one world.field-task interaction at "${step.objectId}", found ${bound.length}.`,
          1,
          bound.length,
        ),
      );
      continue;
    }
    const interaction = bound[0]!;
    if (!hasFlagEffect(interaction.effects, step.flag)) {
      issues.push(
        validationIssue(
          'SERVICE-EFFECT',
          `${location}.flag`,
          `Interaction "${interaction.id}" must set the step flag "${step.flag}".`,
          'a setFlag effect',
          step.flag,
        ),
      );
    }
    if (
      step.grantsFieldAbility !== undefined &&
      !hasFieldAbilityEffect(interaction.effects, step.grantsFieldAbility)
    ) {
      issues.push(
        validationIssue(
          'SERVICE-EFFECT',
          `${location}.grantsFieldAbility`,
          `Interaction "${interaction.id}" must grant field ability "${step.grantsFieldAbility}".`,
          'a grantFieldAbility effect',
          step.grantsFieldAbility,
        ),
      );
    }
  }
}

/**
 * Cross-check service bindings against the compiled maps. A shop keeper or
 * field-task object must exist in the authored map at the bound site, and
 * every world handler interaction must target an existing object/site.
 */
export function validateServiceBindings(
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): void {
  const maps = recordsOf(families, 'maps');
  const byLocation = new Map<string, RawRecord>();
  for (const map of Object.values(maps)) {
    byLocation.set(`${String(map['zoneId'])}/${String(map['subAreaId'])}`, map);
  }
  const hasObject = (
    zoneId: string,
    subAreaId: string,
    objectId: string,
  ): boolean => {
    const map = byLocation.get(`${zoneId}/${subAreaId}`);
    if (map === undefined) return false;
    const objects = Array.isArray(map['objects']) ? (map['objects'] as RawRecord[]) : [];
    return objects.some((object) => object['id'] === objectId);
  };
  const hasSite = (zoneId: string, subAreaId: string): boolean => {
    const map = byLocation.get(`${zoneId}/${subAreaId}`);
    if (map === undefined) return false;
    const objects = Array.isArray(map['objects']) ? (map['objects'] as RawRecord[]) : [];
    return objects.some((object) => object['kind'] === 'site');
  };

  const shops = recordsOf(families, SHOPS_FAMILY_ID);
  for (const shop of Object.values(shops)) {
    const record = shop as unknown as ShopRecord;
    if (
      !hasObject(
        record.site.zoneId,
        record.site.subAreaId,
        record.site.objectId,
      )
    ) {
      issues.push(
        validationIssue(
          'SERVICE-SITE',
          `maps.${record.site.zoneId}/${record.site.subAreaId}.${record.site.objectId}`,
          `Shop "${record.id}" is bound to object "${record.site.objectId}", which is not authored in its map.`,
          'an authored map object',
          record.site.objectId,
        ),
      );
    }
  }
  const tasks = recordsOf(families, FIELD_TASKS_FAMILY_ID);
  for (const task of Object.values(tasks)) {
    const record = task as unknown as FieldTaskRecord;
    for (const step of record.steps) {
      if (!hasObject(step.zoneId, step.subAreaId, step.objectId)) {
        issues.push(
          validationIssue(
            'SERVICE-OBJECT',
            `field-tasks.${record.id}.steps.${step.id}.objectId`,
            `Field task "${record.id}" step "${step.id}" targets object "${step.objectId}", which is not authored in its map.`,
            'an authored map object',
            step.objectId,
          ),
        );
      }
    }
  }
  for (const [id, value] of Object.entries(
    recordsOf(families, QUEST_FAMILY_IDS.interactions),
  )) {
    const interaction = asInteraction(value);
    if (
      interaction.handlerId !== 'world.shop' &&
      interaction.handlerId !== 'world.heal' &&
      interaction.handlerId !== 'world.field-heal' &&
      interaction.handlerId !== 'world.field-task'
    ) {
      continue;
    }
    const target = interaction.target;
    if (target['kind'] === 'object') {
      const site = target['site'] as RawRecord | undefined;
      if (
        typeof target['objectId'] !== 'string' ||
        typeof site?.['zoneId'] !== 'string' ||
        typeof site?.['subAreaId'] !== 'string' ||
        !hasObject(site['zoneId'], site['subAreaId'], target['objectId'])
      ) {
        issues.push(
          validationIssue(
            'SERVICE-OBJECT',
            `interactions.${id}.target`,
            `World handler interaction "${id}" targets an object that is not authored in its map.`,
            'an authored map object',
            target['objectId'],
          ),
        );
      }
    } else if (target['kind'] === 'npc') {
      const found = [...byLocation.values()].some((map) => {
        const objects = Array.isArray(map['objects'])
          ? (map['objects'] as RawRecord[])
          : [];
        return objects.some(
          (object) =>
            object['kind'] === 'npc' && object['id'] === target['castId'],
        );
      });
      if (!found) {
        issues.push(
          validationIssue(
            'SERVICE-OBJECT',
            `interactions.${id}.target`,
            `World handler interaction "${id}" targets NPC "${String(target['castId'])}, which is not present in any authored map.`,
            'an authored NPC',
            target['castId'],
          ),
        );
      }
    } else if (target['kind'] === 'site') {
      const site = target['site'] as RawRecord | undefined;
      if (
        typeof site?.['zoneId'] !== 'string' ||
        typeof site?.['subAreaId'] !== 'string' ||
        !hasSite(site['zoneId'], site['subAreaId'])
      ) {
        issues.push(
          validationIssue(
            'SERVICE-OBJECT',
            `interactions.${id}.target`,
            `World handler interaction "${id}" targets a sub-area with no authored site.`,
            'an authored site',
            null,
          ),
        );
      }
    }
  }
}
