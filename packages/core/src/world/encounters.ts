import type {
  TimePhase,
  WildEntryRecord,
  ZoneAppearanceRecord,
} from '../content/records/encounters';
import type { RuntimeMapRecord } from '../content/records/maps';
import type { MapDirection } from './objects';
import type { RuntimeMapSpawn } from './objects';

/**
 * One authored visible spawn node: a map spawn with role `wild` whose
 * `referenceId` names the zone appearance it realises.
 */
export interface EncounterSpawnNode {
  readonly id: string;
  readonly appearanceId: string;
  readonly tileX: number;
  readonly tileY: number;
  readonly facing: MapDirection;
}

export function encounterNodesFromMap(
  map: Pick<RuntimeMapRecord, 'spawns'>,
): readonly EncounterSpawnNode[] {
  return map.spawns
    .filter(
      (spawn): spawn is RuntimeMapSpawn & { readonly referenceId: string } =>
        spawn.role === 'wild' && spawn.referenceId !== undefined,
    )
    .map((spawn) => ({
      id: spawn.id,
      appearanceId: spawn.referenceId,
      tileX: spawn.tileX,
      tileY: spawn.tileY,
      facing: spawn.facing,
    }));
}

/** A visible wild encounter the overworld can render and start a battle with. */
export interface ActiveSpawn {
  readonly spawnId: string;
  readonly appearanceId: string;
  readonly entryId: string;
  /** The authored habitat of the appearance; selects the #29 battle stage. */
  readonly habitatId: string;
  readonly speciesId: string;
  readonly formKey: string;
  readonly level: number;
  readonly rarity: ZoneAppearanceRecord['rarity'];
  readonly tierWeight: number;
  readonly spawnWeight: number;
  readonly activeSpawnRange: ZoneAppearanceRecord['activeSpawnRange'];
  readonly respawnRule: ZoneAppearanceRecord['respawnRule'];
  readonly timeGate?: TimePhase;
  readonly weatherGate?: string;
  readonly tileX: number;
  readonly tileY: number;
  readonly facing: MapDirection;
}

export interface SpawnResolutionInput {
  readonly mapId: string;
  readonly nodes: readonly EncounterSpawnNode[];
  readonly appearances: Readonly<Record<string, ZoneAppearanceRecord>>;
  readonly entries: Readonly<Record<string, WildEntryRecord>>;
  readonly timePhase: TimePhase;
  readonly weather: string;
}

/**
 * The runtime spawn state for one visited sub-area. It is transient: the
 * save never stores it, because the accepted respawn rule refreshes every
 * visible spawn after leaving the sub-area or resting.
 */
export interface SpawnRuntimeState {
  readonly mapId: string;
  readonly timePhase: TimePhase;
  readonly weather: string;
  readonly spawns: readonly ActiveSpawn[];
  readonly defeatedSpawnIds: readonly string[];
  /**
   * Stage-gated unique confrontations on this map. They are not wild entries
   * and never respawn: the application derives them from quest state and the
   * unique slot, so a failed attempt leaves the same node available.
   */
  readonly uniqueSpawns?: readonly ActiveUniqueSpawn[];
}

/** One visible unique confrontation: the quest species at the authored node. */
export interface ActiveUniqueSpawn {
  readonly spawnId: string;
  readonly questId: string;
  readonly speciesId: string;
  readonly formKey: string;
  readonly level: number;
  readonly tileX: number;
  readonly tileY: number;
  readonly facing: MapDirection;
}

/** FNV-1a over UTF-16 code units: deterministic, timestamp-free, seedless. */
export function spawnSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function gatePasses(
  appearance: ZoneAppearanceRecord,
  input: Pick<SpawnResolutionInput, 'timePhase' | 'weather'>,
): boolean {
  if (appearance.timeGate !== undefined && appearance.timeGate !== input.timePhase) {
    return false;
  }
  if (
    appearance.weatherGate !== undefined &&
    appearance.weatherGate !== input.weather
  ) {
    return false;
  }
  return true;
}

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Deterministically resolve the visible spawns of a sub-area.
 *
 * Every eligible appearance keeps its fixed level, rarity, weights and gates.
 * Its active count is the tier apportionment of `spawnWeight` against the
 * tier's active-spawn budget (the sum of the authored ranges' midpoints),
 * clamped to its own `activeSpawnRange` and to the authored node count. All
 * comparisons are content facts and a hash of map/phase/weather: no hidden
 * RNG, no real-time clock. A node whose gate does not hold is simply absent.
 */
export function resolveVisibleSpawns(input: SpawnResolutionInput): SpawnRuntimeState {
  const seed = spawnSeed(`${input.mapId}|${input.timePhase}|${input.weather}`);
  const nodesByAppearance = new Map<string, EncounterSpawnNode[]>();
  for (const node of input.nodes) {
    const list = nodesByAppearance.get(node.appearanceId) ?? [];
    list.push(node);
    nodesByAppearance.set(node.appearanceId, list);
  }
  const tiers = new Map<string, ZoneAppearanceRecord[]>();
  for (const [appearanceId, nodes] of [...nodesByAppearance.entries()].sort(
    ([left], [right]) => compareStrings(left, right),
  )) {
    if (nodes.length === 0) continue;
    const appearance = input.appearances[appearanceId];
    if (appearance === undefined) continue;
    if (input.entries[appearance.entryId] === undefined) continue;
    if (!gatePasses(appearance, input)) continue;
    if (appearance.respawnRule !== 'sub-area-leave-or-rest') continue;
    const tier = tiers.get(appearance.rarity) ?? [];
    tier.push(appearance);
    tiers.set(appearance.rarity, tier);
  }

  const spawns: ActiveSpawn[] = [];
  for (const appearance of [...tiers.values()].flat()) {
    const nodes = nodesByAppearance.get(appearance.id) ?? [];
    const entry = input.entries[appearance.entryId];
    if (entry === undefined) continue;
    const tier = tiers.get(appearance.rarity) ?? [];
    const totalWeight = tier.reduce((sum, item) => sum + item.spawnWeight, 0);
    const tierBudgetTwice = tier.reduce(
      (sum, item) => sum + item.activeSpawnRange.min + item.activeSpawnRange.max,
      0,
    );
    const high = Math.min(
      appearance.activeSpawnRange.max,
      nodes.length,
    );
    const low = Math.min(appearance.activeSpawnRange.min, high);
    const apportioned =
      totalWeight === 0
        ? low
        : Math.round(
            (appearance.spawnWeight * tierBudgetTwice) / (2 * totalWeight),
          );
    const count = Math.max(low, Math.min(high, apportioned));
    const ordered = [...nodes].sort((left, right) => {
      const leftKey = spawnSeed(`${seed}|${appearance.id}|${left.id}`);
      const rightKey = spawnSeed(`${seed}|${appearance.id}|${right.id}`);
      if (leftKey !== rightKey) return leftKey - rightKey;
      return compareStrings(left.id, right.id);
    });
    for (const node of ordered.slice(0, count)) {
      spawns.push({
        spawnId: node.id,
        appearanceId: appearance.id,
        entryId: appearance.entryId,
        habitatId: appearance.habitatId,
        speciesId: entry.speciesId,
        formKey: entry.formKey,
        level: appearance.level,
        rarity: appearance.rarity,
        tierWeight: appearance.tierWeight,
        spawnWeight: appearance.spawnWeight,
        activeSpawnRange: { ...appearance.activeSpawnRange },
        respawnRule: appearance.respawnRule,
        ...(appearance.timeGate === undefined
          ? {}
          : { timeGate: appearance.timeGate }),
        ...(appearance.weatherGate === undefined
          ? {}
          : { weatherGate: appearance.weatherGate }),
        tileX: node.tileX,
        tileY: node.tileY,
        facing: node.facing,
      });
    }
  }
  spawns.sort((left, right) => compareStrings(left.spawnId, right.spawnId));
  return {
    mapId: input.mapId,
    timePhase: input.timePhase,
    weather: input.weather,
    spawns,
    defeatedSpawnIds: [],
    uniqueSpawns: [],
  };
}

/** True when the transient spawn state still matches the map/time/weather. */
export function spawnStateMatches(
  state: SpawnRuntimeState,
  input: Pick<SpawnResolutionInput, 'mapId' | 'timePhase' | 'weather'>,
): boolean {
  return (
    state.mapId === input.mapId &&
    state.timePhase === input.timePhase &&
    state.weather === input.weather
  );
}

/**
 * Mark one visible spawn as defeated or caught for this visit. Respawns are
 * refreshed by leaving the sub-area or resting; nothing is written to a save.
 */
export function defeatVisibleSpawn(
  state: SpawnRuntimeState,
  spawnId: string,
): SpawnRuntimeState {
  if (state.defeatedSpawnIds.includes(spawnId)) return state;
  const uniqueSpawns = (state.uniqueSpawns ?? []).filter(
    (spawn) => spawn.spawnId !== spawnId,
  );
  return {
    ...state,
    spawns: state.spawns.filter((spawn) => spawn.spawnId !== spawnId),
    ...(state.uniqueSpawns === undefined ? {} : { uniqueSpawns }),
    defeatedSpawnIds: [...state.defeatedSpawnIds, spawnId],
  };
}

/** The visible spawn on a tile, if any (the battle entry seam reads this). */
export function visibleSpawnAtTile(
  state: SpawnRuntimeState,
  tileX: number,
  tileY: number,
): ActiveSpawn | null {
  return (
    state.spawns.find(
      (spawn) => spawn.tileX === tileX && spawn.tileY === tileY,
    ) ?? null
  );
}

/** The visible unique confrontation on a tile, if any. */
export function visibleUniqueSpawnAtTile(
  state: SpawnRuntimeState,
  tileX: number,
  tileY: number,
): ActiveUniqueSpawn | null {
  return (
    (state.uniqueSpawns ?? []).find(
      (spawn) => spawn.tileX === tileX && spawn.tileY === tileY,
    ) ?? null
  );
}
