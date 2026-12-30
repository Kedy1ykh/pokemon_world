/**
 * The browser acceptance scenario driver (#134).
 *
 * The browser app already holds the real controller, save service, content,
 * and deterministic streams. This module drives the same slice plan the
 * headless pilot runs, but only through the acceptance bridge's semantic
 * commands and the content the app loaded. It never mutates app state or
 * IndexedDB directly: every acquisition, evolution, quest beat, and save
 * write goes through a production command or the production save service.
 *
 * The driver is stateless across browser reloads. Callers pass the instance
 * id recorded for each already-executed plan step, so a reload at a boundary
 * never loses the evolution lineage the plan needs.
 */
import {
  MAP_DIRECTION_OFFSETS,
  calculateInstanceStats,
  isTileBlocked,
  objectTileBounds,
  ownedItemCount,
  validateSaveSnapshot,
  type AcquisitionPlan,
  type AcquisitionPlanStep,
  type GameContent,
  type Interaction,
  type MapDirection,
  type PokemonInstance,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type SaveContentFacts,
  type SaveSlotId,
  type SaveSnapshot,
  type TimePhase,
  type ZoneAppearanceRecord,
} from '@pokeworld/core';
import type { SaveService, SaveWriteResult } from '../ports';
import type { AppState } from '../state/app-state';
import type { ContentSession, QuestCatalog, WorldCatalog } from '../index';
import { selectDialogueView } from '../selectors/dialogue';
import type { AcceptanceBridge } from './bridge';
import { bootstrapAccessFromWorld } from './bootstrap';
import { deriveScenarioSeed } from './manifest';

/** The read-only content the browser app already loaded. */
export interface AcceptancePilotContent {
  readonly session: ContentSession;
  readonly game: GameContent;
  readonly world: WorldCatalog;
  readonly quests: QuestCatalog;
  readonly facts: SaveContentFacts;
  readonly maps: Readonly<Record<string, RuntimeMapRecord>>;
  readonly interactions: readonly Interaction[];
  readonly appearances: readonly ZoneAppearanceRecord[];
}

export interface AcceptancePilotWriteRecord {
  readonly sequence: number;
  readonly slotId: string;
  readonly snapshotId: string | null;
  readonly checksum: string | null;
  readonly ok: boolean;
  readonly reason: string | null;
  readonly startedAt: string;
  readonly durationMs: number;
}

export interface AcceptanceWriteLog {
  readonly writes: AcceptancePilotWriteRecord[];
  nextSequence(): number;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * Record every write the production save service receives (including the
 * acceptance barriers/faults in front of it) without implementing storage.
 */
export function createAcceptanceRecordingSaveService(
  inner: SaveService,
  log: AcceptanceWriteLog,
): SaveService {
  async function record(
    slotId: SaveSlotId,
    snapshot: SaveSnapshot,
    write: () => Promise<SaveWriteResult>,
  ): Promise<SaveWriteResult> {
    const startedAt = new Date().toISOString();
    const started = Date.now();
    let result: SaveWriteResult;
    try {
      result = await write();
    } catch (error) {
      log.writes.push({
        sequence: log.nextSequence(),
        slotId,
        snapshotId: null,
        checksum: snapshot.checksum,
        ok: false,
        reason: errorMessage(error),
        startedAt,
        durationMs: Date.now() - started,
      });
      throw error;
    }
    log.writes.push({
      sequence: log.nextSequence(),
      slotId,
      snapshotId: result.ok ? result.snapshotId : null,
      checksum: snapshot.checksum,
      ok: result.ok,
      reason: result.ok ? null : result.reason,
      startedAt,
      durationMs: Date.now() - started,
    });
    return result;
  }

  return {
    listSlots: () => inner.listSlots(),
    readSlot: (slotId) => inner.readSlot(slotId),
    writeSnapshot: (slotId, snapshot, options) =>
      record(slotId, snapshot, () => inner.writeSnapshot(slotId, snapshot, options)),
    deleteSlot: (slotId) => inner.deleteSlot(slotId),
    exportSlot: (slotId) => inner.exportSlot(slotId),
    exportRawSlot: (slotId) => inner.exportRawSlot(slotId),
    inspectImport: (input) => inner.inspectImport(input),
    importSnapshot: (slotId, snapshot) =>
      record(slotId, snapshot, () => inner.importSnapshot(slotId, snapshot)),
    readDeviceSettings: () => inner.readDeviceSettings(),
    writeDeviceSettings: (settings) => inner.writeDeviceSettings(settings),
    requestPersistentStorage: () => inner.requestPersistentStorage(),
  };
}

/**
 * A failed unique encounter must cross a save/load boundary before its retry.
 * The driver cannot reload the page itself, so it signals the host through a
 * message prefix: `page.evaluate` does not preserve a custom error class.
 */
export const PILOT_BOUNDARY_REQUIRED_PREFIX = '[[PILOT_BOUNDARY_REQUIRED]]';

/** The global name the browser acceptance pilot uses to reach the scenario driver. */
export const ACCEPTANCE_PILOT_GLOBAL = '__POKEWORLD_ACCEPTANCE_PILOT__';

export interface AcceptancePilotOptions {
  readonly bridge: AcceptanceBridge;
  readonly content: AcceptancePilotContent;
  readonly writeLog: () => readonly AcceptancePilotWriteRecord[];
}

export interface AcceptancePilotBootstrapResult {
  readonly candidateIds: readonly string[];
  readonly starterSpeciesId: string;
  readonly starterInstanceId: string;
  readonly caughtSpeciesIds: readonly string[];
  readonly snapshotId: string | null;
  readonly checksum: string;
  readonly writeCount: number;
}

export interface AcceptancePilotLoadoutResult {
  readonly starterSpeciesId: string;
  readonly starterInstanceId: string;
  readonly caughtSpeciesIds: readonly string[];
  readonly variantFlags: readonly string[];
  readonly uniqueSlotsAcquired: number;
  readonly completedQuests: readonly string[];
  readonly fieldAbilityIds: readonly string[];
  readonly discoveredWaypoints: readonly string[];
  readonly snapshotId: string | null;
  readonly checksum: string;
  readonly writeCount: number;
}

export interface AcceptancePilotStepResult {
  readonly id: string;
  readonly kind: string;
  readonly targetSpeciesId: string;
  readonly scenarioSeed: number;
  readonly instanceId: string;
  readonly throws: number;
  readonly handlers: readonly string[];
  readonly beats: readonly string[];
  readonly detail: string;
  readonly writesBefore: number;
  readonly writesAfter: number;
}

export interface AcceptancePilotStepOptions {
  /**
   * Override the per-step scenario seed after a mid-step browser boundary.
   * The headless pilot resumes such a retry from the completion lane seed.
   */
  readonly seed?: number;
}

export interface AcceptancePilotDriver {
  readonly plan: AcquisitionPlan;
  readonly planHash: string | null;
  readonly contentVersion: string;
  readonly bootstrapStarterStepId: string;
  readonly writeLog: () => readonly AcceptancePilotWriteRecord[];
  bootstrapNewGame(): Promise<AcceptancePilotBootstrapResult>;
  applyBootstrapLoadout(): Promise<AcceptancePilotLoadoutResult>;
  beginCompletion(seed?: number): void;
  continueSlot(slotId?: SaveSlotId): Promise<void>;
  executeStep(
    stepId: string,
    stepInstanceIds: Readonly<Record<string, string>>,
    options?: AcceptancePilotStepOptions,
  ): Promise<AcceptancePilotStepResult>;
  flushAutosave(): Promise<void>;
}

function compareIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function sortedUnique(values: Iterable<string>): string[] {
  return [...new Set(values)].sort(compareIds);
}

function allInstances(snapshot: SaveSnapshot): PokemonInstance[] {
  return [
    ...snapshot.party.instances,
    ...snapshot.boxes.boxes.flatMap((box) => box.instances),
  ];
}

function instanceIds(snapshot: SaveSnapshot): Set<string> {
  return new Set(allInstances(snapshot).map((instance) => instance.id));
}

function caughtSpeciesIds(snapshot: SaveSnapshot): string[] {
  return snapshot.dexRecords
    .filter((record) => record.caught)
    .map((record) => record.speciesId)
    .sort(compareIds);
}

function obtainedVariantFlags(snapshot: SaveSnapshot): string[] {
  return sortedUnique(
    snapshot.dexRecords.flatMap((record) => record.obtainedVariantFlags),
  );
}

function completedQuestIds(snapshot: SaveSnapshot): string[] {
  return Object.entries(snapshot.quests)
    .filter(([, state]) => state.status === 'complete')
    .map(([questId]) => questId)
    .sort(compareIds);
}

function uniqueSlotsAcquired(snapshot: SaveSnapshot): number {
  return snapshot.uniqueSlots.filter((slot) => slot.state === 'acquired').length;
}

function mapLocationKey(zoneId: string, subAreaId: string): string {
  return `${zoneId}/${subAreaId}`;
}

function findWorldWaypointForMap(
  world: WorldCatalog,
  mapId: string,
): string | null {
  const record = world.worldIndexByMapId[mapId];
  if (record === undefined) return null;
  const waypoint = record.sites
    .filter((site) => site.category === 'waypoint')
    .map((site) => site.id)
    .sort(compareIds)[0];
  return waypoint ?? null;
}

interface BeatLike {
  readonly id: string;
  readonly role?: string;
  readonly signatureId?: string;
  readonly objectives?: readonly unknown[];
}

function beatObjectiveFlags(beat: BeatLike): string[] {
  const flags: string[] = [];
  for (const objective of beat.objectives ?? []) {
    const record = objective as {
      readonly progress?: { readonly flags?: readonly string[] };
      readonly doneWhen?: unknown;
    };
    const progressFlags = record.progress?.flags;
    if (Array.isArray(progressFlags) && progressFlags.length > 0) {
      flags.push(...progressFlags);
      continue;
    }
    const doneWhen = record.doneWhen as
      | {
          readonly flag?: unknown;
          readonly countAtLeast?: { readonly flags?: unknown };
        }
      | undefined;
    if (typeof doneWhen?.flag === 'string') flags.push(doneWhen.flag);
    if (Array.isArray(doneWhen?.countAtLeast?.flags)) {
      flags.push(
        ...doneWhen.countAtLeast.flags.filter(
          (id): id is string => typeof id === 'string',
        ),
      );
    }
  }
  const ordered: string[] = [];
  for (const flag of flags) {
    if (!ordered.includes(flag)) ordered.push(flag);
  }
  return ordered;
}

function distinguishingToken(
  flags: readonly string[],
  target: string,
): string | null {
  const tokensFor = (flag: string): string[] =>
    flag.split(/[.-]/).filter((token) => token.length > 0);
  const targetTokens = tokensFor(target);
  const others = flags
    .filter((flag) => flag !== target)
    .flatMap((flag) => tokensFor(flag));
  const unique = targetTokens.find((token) => !others.includes(token));
  return unique ?? null;
}

function conditionBeat(
  condition: Interaction['condition'],
): { readonly questId: string; readonly beatId: string | null } | null {
  if (condition === undefined) return null;
  if ('questStatus' in condition) {
    return {
      questId: condition.questStatus,
      beatId: condition.beatId ?? null,
    };
  }
  return null;
}

function interactionEffectFlags(interaction: Interaction): string[] {
  const flags: string[] = [];
  for (const effect of interaction.effects ?? []) {
    if ('setFlag' in effect && typeof effect.setFlag === 'string') {
      flags.push(effect.setFlag);
    }
  }
  return flags;
}

function objectTiles(
  map: RuntimeMapRecord,
  object: RuntimeMapObject,
): string[] {
  if (object.kind === 'light') return [];
  const bounds = objectTileBounds(map, object);
  const tiles: string[] = [];
  for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
    for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
      tiles.push(`${x},${y}`);
    }
  }
  return tiles;
}

function triggerTilesExcept(
  map: RuntimeMapRecord,
  targetId: string,
): Set<string> {
  const tiles = new Set<string>();
  for (const object of map.objects) {
    if (object.kind === 'light' || object.id === targetId) continue;
    if (object.kind === 'transition') {
      for (const tile of objectTiles(map, object)) tiles.add(tile);
      continue;
    }
    if (
      object.kind === 'npc' ||
      object.kind === 'prop' ||
      object.kind === 'site'
    ) {
      if (object.interactionId !== undefined) {
        for (const tile of objectTiles(map, object)) tiles.add(tile);
      }
    }
  }
  return tiles;
}

function encounterTiles(map: RuntimeMapRecord): Set<string> {
  const tiles = new Set<string>();
  for (const spawn of map.spawns) {
    if (spawn.role === 'wild' || spawn.role === 'unique') {
      tiles.add(`${spawn.tileX},${spawn.tileY}`);
    }
  }
  return tiles;
}

function pathToTile(
  map: RuntimeMapRecord,
  start: { readonly tileX: number; readonly tileY: number },
  target: string,
  forbidden: ReadonlySet<string>,
): MapDirection[] | null {
  const key = (x: number, y: number): string => `${x},${y}`;
  const encounters = encounterTiles(map);
  const queue: Array<{ x: number; y: number; path: MapDirection[] }> = [
    { x: start.tileX, y: start.tileY, path: [] },
  ];
  const seen = new Set<string>([key(start.tileX, start.tileY)]);
  while (queue.length > 0) {
    const node = queue.shift()!;
    if (key(node.x, node.y) === target) return node.path;
    for (const direction of ['up', 'down', 'left', 'right'] as const) {
      const offset = MAP_DIRECTION_OFFSETS[direction];
      const x = node.x + offset.dx;
      const y = node.y + offset.dy;
      const id = key(x, y);
      if (seen.has(id)) continue;
      if (id !== target && (forbidden.has(id) || encounters.has(id))) continue;
      if (isTileBlocked(map, x, y)) continue;
      seen.add(id);
      queue.push({ x, y, path: [...node.path, direction] });
    }
  }
  return null;
}

function requireValue<T>(
  value: T | null | undefined,
  message: string,
): NonNullable<T> {
  if (value === null || value === undefined) throw new Error(message);
  return value as NonNullable<T>;
}

interface PlanRoute {
  readonly entryId: string;
  readonly speciesId: string;
  readonly mapId: string;
  readonly waypointId: string;
  readonly timeGate?: TimePhase;
}

export function createAcceptancePilotDriver(
  options: AcceptancePilotOptions,
): AcceptancePilotDriver {
  const { bridge, content, writeLog } = options;
  const writeCount = (): number => writeLog().length;
  const plan = requireValue(
    bridge.manifest.plan,
    'The acceptance manifest records no acquisition plan.',
  );
  const state = (): AppState => bridge.getState();
  const snapshot = (): SaveSnapshot =>
    requireValue(bridge.currentSnapshot(), 'There is no active save snapshot.');
  const timerGlobals = globalThis as unknown as {
    setTimeout?: (callback: () => void, ms: number) => unknown;
  };
  const tick = (): Promise<void> =>
    new Promise((resolve) => {
      if (timerGlobals.setTimeout === undefined) {
        resolve();
        return;
      }
      timerGlobals.setTimeout(resolve, 0);
    });
  const until = async (
    predicate: () => boolean,
    label: string,
    timeoutMs = 45_000,
  ): Promise<void> => {
    const deadline = Date.now() + timeoutMs;
    while (!predicate()) {
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for ${label}.`);
      }
      await tick();
    }
  };
  const access = bootstrapAccessFromWorld(content.world);

  let planRouting: PlanRoute[] | null = null;
  async function ensurePlanRouting(): Promise<readonly PlanRoute[]> {
    if (planRouting !== null) return planRouting;
    const zoneIds = new Set(plan.scope.zoneIds);
    const routes: PlanRoute[] = [];
    for (const step of plan.steps) {
      if (step.kind !== 'wild') continue;
      const entry = await content.session.getWildEntry(step.routeId);
      if (entry.speciesId !== step.target.speciesId) {
        throw new Error(
          `The route ${step.routeId} resolves ${entry.speciesId}, not ${step.target.speciesId}.`,
        );
      }
      const appearances = content.appearances.filter(
        (appearance) =>
          appearance.entryId === step.routeId && zoneIds.has(appearance.zoneId),
      );
      let chosen: PlanRoute | null = null;
      for (const mapId of Object.keys(content.maps).sort(compareIds)) {
        const map = content.maps[mapId]!;
        const mapAppearances = appearances.filter((appearance) =>
          map.spawns.some(
            (spawn) =>
              spawn.role === 'wild' && spawn.referenceId === appearance.id,
          ),
        );
        if (mapAppearances.length === 0) continue;
        const waypointId = findWorldWaypointForMap(content.world, mapId);
        if (waypointId === null) continue;
        chosen = {
          entryId: step.routeId,
          speciesId: step.target.speciesId,
          mapId,
          waypointId,
          ...(mapAppearances[0]!.timeGate === undefined
            ? {}
            : { timeGate: mapAppearances[0]!.timeGate }),
        };
        break;
      }
      if (chosen === null) {
        throw new Error(
          `No slice map with a waypoint authors the route ${step.routeId}.`,
        );
      }
      routes.push(chosen);
    }
    planRouting = routes;
    return routes;
  }

  async function advanceDialogueToEnd(): Promise<void> {
    for (let guard = 0; guard < 100; guard += 1) {
      const currentState = state();
      if (currentState.dialogue === null) return;
      const view = selectDialogueView(currentState);
      const beforeIndex = currentState.dialogue.cursor.index;
      const beforeVariant = currentState.dialogue.cursor.variantIndex;
      if (view?.kind === 'prompt') {
        bridge.dispatch({ type: 'dialogue.choose', optionIndex: 0 });
      } else {
        bridge.dispatch({ type: 'dialogue.advance' });
      }
      await until(
        () => {
          const next = state();
          return (
            next.dialogue === null ||
            next.dialogue.cursor.index !== beforeIndex ||
            next.dialogue.cursor.variantIndex !== beforeVariant
          );
        },
        'dialogue advance',
      );
    }
    throw new Error('The dialogue did not finish.');
  }

  async function closeToOverworld(): Promise<void> {
    for (let guard = 0; guard < 16; guard += 1) {
      const currentState = state();
      if (currentState.dialogue !== null) {
        await advanceDialogueToEnd();
        continue;
      }
      if (currentState.progressBox !== null) {
        bridge.dispatch({ type: 'progress.advance' });
        await tick();
        continue;
      }
      if (
        currentState.screen === 'overworld' &&
        currentState.menuStack.length === 0 &&
        currentState.service === null
      ) {
        return;
      }
      bridge.dispatch({ type: 'menu.back' });
      await tick();
    }
    throw new Error('The overlays did not close to the overworld.');
  }

  async function waitForInteractionOutcome(label: string): Promise<void> {
    await until(() => {
      const currentState = state();
      return (
        currentState.dialogue !== null ||
        currentState.service !== null ||
        currentState.screen === 'healing' ||
        currentState.screen === 'shop' ||
        currentState.error !== null ||
        currentState.notice !== null
      );
    }, label);
    const outcome = state();
    if (outcome.error !== null) {
      throw new Error(`The interaction ${label} failed: ${outcome.error.code}.`);
    }
    if (
      outcome.dialogue === null &&
      outcome.service === null &&
      outcome.notice !== null
    ) {
      throw new Error(
        `The interaction ${label} did not start: ${outcome.notice.code}.`,
      );
    }
  }

  async function walk(path: readonly MapDirection[]): Promise<void> {
    for (const direction of path) {
      const before = state();
      if (before.world === null) throw new Error('The world is not active.');
      const beforeMap = before.world.mapId;
      bridge.dispatch({ type: 'world.step', direction });
      await until(() => {
        const next = state();
        return (
          next.world !== null &&
          !next.busy &&
          !next.world.transitioning &&
          next.battle === null
        );
      }, 'walk step');
      const after = state();
      if (after.world === null || after.world.mapId !== beforeMap) {
        throw new Error('A planned walk crossed a map transition.');
      }
    }
  }

  async function triggerEnter(
    objectId: string,
    targetMapId: string,
  ): Promise<void> {
    const currentState = state();
    if (currentState.world === null) {
      throw new Error('The world is not active.');
    }
    const map = currentState.world.map;
    const object = map.objects.find((candidate) => candidate.id === objectId);
    if (object === undefined || object.kind === 'light') {
      throw new Error(`Unknown map object ${objectId}.`);
    }
    const target = objectTiles(map, object)[0];
    if (target === undefined) {
      throw new Error(`The object ${objectId} has no tiles.`);
    }
    const path = pathToTile(
      map,
      currentState.world.player,
      target,
      triggerTilesExcept(map, objectId),
    );
    if (path === null) {
      throw new Error(`No walkable path to ${objectId}.`);
    }
    if (path.length === 0) {
      throw new Error(`The player is already on the transition ${objectId}.`);
    }
    if (path.length > 1) await walk(path.slice(0, -1));
    bridge.dispatch({
      type: 'world.step',
      direction: path[path.length - 1]!,
    });
    await until(() => {
      const next = state();
      return (
        next.world !== null &&
        next.world.mapId === targetMapId &&
        !next.world.transitioning &&
        !next.busy
      );
    }, `transition to ${targetMapId}`, 60_000);
  }

  async function triggerInteract(
    objectId: string,
    label: string,
  ): Promise<void> {
    const currentState = state();
    if (currentState.world === null) {
      throw new Error('The world is not active.');
    }
    const map = currentState.world.map;
    const object = map.objects.find((candidate) => candidate.id === objectId);
    if (object === undefined || object.kind === 'light') {
      throw new Error(`Unknown map object ${objectId}.`);
    }
    const bounds = objectTileBounds(map, object);
    const forbidden = triggerTilesExcept(map, objectId);
    for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
      for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
        forbidden.add(`${x},${y}`);
      }
    }
    const encounters = encounterTiles(map);
    let path: MapDirection[] | null = null;
    let facing: MapDirection | null = null;
    for (const direction of ['up', 'down', 'left', 'right'] as const) {
      const offset = MAP_DIRECTION_OFFSETS[direction];
      const x = bounds.minX - offset.dx;
      const y = bounds.minY - offset.dy;
      if (isTileBlocked(map, x, y)) continue;
      const key = `${x},${y}`;
      if (encounters.has(key)) continue;
      const candidatePath = pathToTile(
        map,
        currentState.world.player,
        key,
        forbidden,
      );
      if (candidatePath !== null) {
        path = candidatePath;
        facing = direction;
        break;
      }
    }
    if (path === null || facing === null) {
      throw new Error(`No walkable path adjacent to ${objectId}.`);
    }
    if (path.length > 0) await walk(path);
    bridge.dispatch({ type: 'world.step', direction: facing });
    await until(() => {
      const next = state();
      return next.world !== null && !next.busy && !next.world.transitioning;
    }, 'face interaction object');
    bridge.dispatch({ type: 'ui.clearMessages' });
    bridge.dispatch({ type: 'world.interact' });
    await waitForInteractionOutcome(label);
    if (state().dialogue !== null) await advanceDialogueToEnd();
    await bridge.flushAutosave();
  }

  async function fastTravelToWaypoint(
    waypointId: string,
    expectedMapId: string,
  ): Promise<void> {
    await closeToOverworld();
    bridge.dispatch({ type: 'menu.open' });
    await until(
      () => state().screen === 'pause' || state().menuStack.length > 0,
      'pause menu',
    );
    bridge.dispatch({ type: 'menu.openScreen', screen: 'map' });
    await until(() => state().screen === 'map', 'map screen');
    bridge.dispatch({ type: 'world.fastTravel', waypointId });
    await until(() => {
      const next = state();
      if (next.error !== null) {
        throw new Error(
          `Fast travel to ${waypointId} failed: ${next.error.code}.`,
        );
      }
      return (
        next.world !== null &&
        next.world.mapId === expectedMapId &&
        !next.world.transitioning &&
        !next.busy
      );
    }, `fast travel to ${waypointId}`);
    await bridge.flushAutosave();
  }

  async function fastTravelToMap(mapId: string): Promise<void> {
    const waypointId = findWorldWaypointForMap(content.world, mapId);
    if (waypointId === null) {
      throw new Error(`The map ${mapId} has no waypoint to fast travel to.`);
    }
    await fastTravelToWaypoint(waypointId, mapId);
  }

  async function enterTransitionToMap(targetMapId: string): Promise<void> {
    if (state().world?.mapId === targetMapId) return;
    const flags = new Set(state().save?.flags ?? []);
    const transitionFor = (sourceMapId: string): string | null => {
      const map = content.maps[sourceMapId];
      if (map === undefined) return null;
      const matches = map.objects
        .filter(
          (object) =>
            object.kind === 'transition' &&
            object.target !== undefined &&
            content.world.mapIdByLocation[
              mapLocationKey(object.target.zoneId, object.target.subAreaId)
            ] === targetMapId &&
            (object.visibleWhenFlag === undefined ||
              flags.has(object.visibleWhenFlag)),
        )
        .map((object) => object.id)
        .sort(compareIds);
      return matches[0] ?? null;
    };
    const currentMapId = state().world?.mapId;
    if (currentMapId !== undefined) {
      const transition = transitionFor(currentMapId);
      if (transition !== null) {
        await triggerEnter(transition, targetMapId);
        return;
      }
    }
    const sourceMaps = Object.keys(content.maps)
      .sort(compareIds)
      .filter(
        (mapId) =>
          mapId !== targetMapId &&
          transitionFor(mapId) !== null &&
          findWorldWaypointForMap(content.world, mapId) !== null,
      );
    const sourceMapId = sourceMaps[0];
    if (sourceMapId === undefined) {
      throw new Error(`No route to the map ${targetMapId}.`);
    }
    await fastTravelToMap(sourceMapId);
    const transition = transitionFor(sourceMapId);
    if (transition === null) {
      throw new Error(`No transition from ${sourceMapId}.`);
    }
    await triggerEnter(transition, targetMapId);
  }

  async function ensureOnMap(mapId: string): Promise<void> {
    if (state().world?.mapId === mapId) return;
    const waypointId = findWorldWaypointForMap(content.world, mapId);
    if (waypointId !== null) {
      await fastTravelToWaypoint(waypointId, mapId);
      return;
    }
    await enterTransitionToMap(mapId);
  }

  async function openHealingService(): Promise<void> {
    await ensureOnMap('starter-town');
    await enterTransitionToMap('starter-town-healing');
    await triggerInteract('healer', 'healing service');
    await until(() => {
      const next = state();
      return next.service?.kind === 'healing' && next.screen === 'healing';
    }, 'healing service');
  }

  async function ensureTimePhase(
    targetPhase: TimePhase | undefined,
  ): Promise<void> {
    if (targetPhase === undefined) return;
    if (state().save?.time.phase === targetPhase) return;
    if (state().service?.kind !== 'healing') await openHealingService();
    for (let guard = 0; guard < 5; guard += 1) {
      if (state().save?.time.phase === targetPhase) break;
      bridge.dispatch({ type: 'heal.rest' });
      await tick();
      await bridge.flushAutosave();
    }
    if (state().save?.time.phase !== targetPhase) {
      throw new Error(`Could not reach the ${targetPhase} time phase.`);
    }
    await closeToOverworld();
  }

  function visibleWildSpawn(
    entryId: string,
    speciesId: string,
  ): {
    readonly spawnId: string;
    readonly tileX: number;
    readonly tileY: number;
  } | null {
    const currentState = state();
    if (currentState.world === null) return null;
    const spawn = currentState.world.spawns.spawns.find(
      (candidate) =>
        candidate.entryId === entryId && candidate.speciesId === speciesId,
    );
    return spawn === undefined
      ? null
      : {
          spawnId: spawn.spawnId,
          tileX: spawn.tileX,
          tileY: spawn.tileY,
        };
  }

  async function engageSpawn(
    spawn: {
      readonly spawnId: string;
      readonly tileX: number;
      readonly tileY: number;
    },
    label: string,
  ): Promise<void> {
    const currentState = state();
    if (currentState.world === null) {
      throw new Error('The world is not active.');
    }
    const map = currentState.world.map;
    const forbidden = triggerTilesExcept(map, spawn.spawnId);
    const encounters = encounterTiles(map);
    let chosen: { direction: MapDirection; path: MapDirection[] } | null = null;
    for (const direction of ['up', 'down', 'left', 'right'] as const) {
      const offset = MAP_DIRECTION_OFFSETS[direction];
      const x = spawn.tileX - offset.dx;
      const y = spawn.tileY - offset.dy;
      const key = `${x},${y}`;
      if (isTileBlocked(map, x, y)) continue;
      if (encounters.has(key)) continue;
      const path = pathToTile(
        map,
        currentState.world.player,
        key,
        forbidden,
      );
      if (path !== null) {
        chosen = { direction, path };
        break;
      }
    }
    if (chosen === null) {
      throw new Error(`No walkable tile adjacent to ${label}.`);
    }
    if (chosen.path.length > 0) await walk(chosen.path);
    bridge.dispatch({ type: 'world.step', direction: chosen.direction });
    await until(() => {
      const next = state();
      return next.battle !== null && !next.busy;
    }, `${label} battle start`, 60_000);
  }

  async function waitForBattleSettle(label: string): Promise<void> {
    await until(
      () => {
        const next = state();
        const battle = next.battle;
        if (battle === null) return true;
        if (next.busy) return false;
        if (battle.finished) return true;
        if (battle.reward?.pendingMoveLearn != null) return true;
        return battle.state.phase === 'active';
      },
      label,
      60_000,
    );
  }

  async function battleCaptureLoop(
    label: string,
  ): Promise<{ throws: number; outcomeKind: string }> {
    let throws = 0;
    let healUnavailable = false;
    for (let guard = 0; guard < 100_000; guard += 1) {
      const currentState = state();
      const battle = currentState.battle;
      if (battle === null) {
        throw new Error(`${label}: the battle closed unexpectedly.`);
      }
      if (battle.reward?.pendingMoveLearn != null) {
        bridge.dispatch({
          type: 'battle.resolveMoveLearn',
          action: 'decline',
        });
        await waitForBattleSettle(`${label} move-learn`);
        continue;
      }
      if (battle.finished) {
        return {
          throws,
          outcomeKind: battle.state.outcome?.kind ?? 'unknown',
        };
      }
      if (!currentState.busy && battle.state.phase === 'active') {
        const save = currentState.save;
        if (save === null) throw new Error(`${label}: there is no active save.`);
        const lead = save.party.instances[0];
        if (lead !== undefined && !healUnavailable) {
          const maxHp = calculateInstanceStats(
            lead,
            content.game.progression,
          ).maxHp;
          const needsHeal =
            lead.currentHp <= maxHp * 0.4 || lead.status !== 'none';
          if (needsHeal && ownedItemCount(save, 'full-restore') > 0) {
            const beforeHeal = ownedItemCount(save, 'full-restore');
            bridge.dispatch({
              type: 'battle.useItem',
              itemId: 'full-restore',
              targetPartyIndex: 0,
            });
            await waitForBattleSettle(`${label} heal`);
            const healedSave = state().save;
            const afterHeal =
              healedSave === null
                ? beforeHeal
                : ownedItemCount(healedSave, 'full-restore');
            const healedLead = healedSave?.party.instances[0];
            if (
              afterHeal === beforeHeal &&
              healedLead !== undefined &&
              (healedLead.currentHp <= maxHp * 0.4 ||
                healedLead.status !== 'none')
            ) {
              healUnavailable = true;
            }
            continue;
          }
        }
        if (throws >= 5000) {
          throw new Error(`${label}: exceeded the throw guard.`);
        }
        bridge.dispatch({
          type: 'battle.throwBall',
          ballId: 'poke-ball',
        });
        throws += 1;
        await waitForBattleSettle(`${label} throw`);
        continue;
      }
      await waitForBattleSettle(label);
      await tick();
    }
    throw new Error(`${label}: the battle action guard was exceeded.`);
  }

  async function endBattleCleanup(): Promise<void> {
    if (state().battle !== null) {
      bridge.dispatch({ type: 'battle.end' });
      await until(
        () => {
          const next = state();
          return (
            next.battle === null ||
            next.progressBox !== null ||
            next.evolution !== null
          );
        },
        'battle end',
      );
    }
    for (
      let guard = 0;
      guard < 200 && state().progressBox !== null;
      guard += 1
    ) {
      bridge.dispatch({ type: 'progress.advance' });
      await tick();
      await until(
        () => {
          const next = state();
          return (
            next.dialogue !== null ||
            next.progressBox === null ||
            next.evolution !== null
          );
        },
        'progress advance',
      );
    }
    if (state().progressBox !== null) {
      throw new Error('The battle reward lines did not finish.');
    }
    if (state().dialogue !== null) await advanceDialogueToEnd();
    for (let guard = 0; guard < 20 && state().evolution !== null; guard += 1) {
      bridge.dispatch({ type: 'evolution.cancel' });
      await tick();
    }
    if (state().evolution !== null) {
      throw new Error('A battle-end evolution offer did not close.');
    }
    await closeToOverworld();
    await bridge.flushAutosave();
  }

  async function manualSave(): Promise<void> {
    await until(() => {
      const next = state();
      return (
        next.phase === 'overworld' &&
        next.screen === 'overworld' &&
        !next.busy &&
        next.dialogue === null &&
        !next.messageLog.open &&
        next.blockers.length === 0
      );
    }, 'safe manual save state');
    const before = writeCount();
    bridge.dispatch({ type: 'save.now' });
    await until(
      () => writeCount() > before && !state().busy,
      'manual save write',
      60_000,
    );
    if (state().saveStatus !== 'saved') {
      throw new Error(`The manual save did not succeed (${state().saveStatus}).`);
    }
    await bridge.flushAutosave();
  }

  async function storeNonStarterParty(): Promise<void> {
    const currentState = state();
    if (currentState.save === null) {
      throw new Error('There is no active save.');
    }
    const starterInstanceId = currentState.save.chosenStarter?.instanceId;
    const toStore = currentState.save.party.instances
      .filter((instance) => instance.id !== starterInstanceId)
      .map((instance) => instance.id);
    if (toStore.length === 0) return;
    await closeToOverworld();
    bridge.dispatch({ type: 'menu.open' });
    await until(
      () => state().screen === 'pause' || state().menuStack.length > 0,
      'pause menu',
    );
    for (const instanceId of toStore) {
      bridge.dispatch({ type: 'storage.deposit', instanceId });
      await tick();
    }
    const depositState = state();
    if (depositState.error !== null) {
      throw new Error(
        `Storing a party member failed: ${depositState.error.code}.`,
      );
    }
    bridge.dispatch({ type: 'menu.back' });
    await until(
      () =>
        state().screen === 'overworld' &&
        state().menuStack.length === 0 &&
        state().service === null,
      'menu closed',
    );
    await manualSave();
  }

  async function continueSlot(slotId: SaveSlotId = 'slot-1'): Promise<void> {
    bridge.dispatch({ type: 'title.openSaveList' });
    await until(() => {
      const next = state();
      const status = next.slots.find((slot) => slot.slotId === slotId);
      return (
        next.slotsLoaded &&
        status !== undefined &&
        status.state !== 'empty'
      );
    }, 'slot list');
    bridge.dispatch({ type: 'slot.continue', slotId });
    await until(
      () => {
        const next = state();
        return (
          next.phase === 'overworld' &&
          next.save !== null &&
          next.world !== null &&
          !next.busy &&
          !next.world.transitioning &&
          next.screen === 'overworld'
        );
      },
      'continue saved journey',
      60_000,
    );
    if (state().notice?.code === 'notice.recovered') {
      throw new Error(
        'The save loaded from recovery instead of the active snapshot.',
      );
    }
    await bridge.flushAutosave();
  }

  async function startNewGame(): Promise<void> {
    bridge.dispatch({ type: 'title.openSaveList' });
    await until(() => state().slotsLoaded, 'slot list');
    bridge.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
    await until(() => state().screen === 'name-entry', 'name entry');
    bridge.dispatch({ type: 'newGame.submitName', name: 'Acceptance' });
    await until(() => {
      const next = state();
      return (
        next.phase === 'starter-pending' &&
        next.screen === 'starter-select' &&
        next.save !== null &&
        !next.busy
      );
    }, 'starter roll');
  }

  async function executeWildStep(step: AcquisitionPlanStep): Promise<{
    readonly instanceId: string;
    readonly throws: number;
    readonly detail: string;
  }> {
    const routes = await ensurePlanRouting();
    const route = routes.find((candidate) => candidate.entryId === step.routeId);
    if (route === undefined) {
      throw new Error(`No slice route for the wild step "${step.id}".`);
    }
    if (route.speciesId !== step.target.speciesId) {
      throw new Error(
        `The wild route ${step.routeId} resolves ${route.speciesId}, not ${step.target.speciesId}.`,
      );
    }
    const beforeIds = instanceIds(snapshot());
    let throws = 0;
    for (let attempt = 1; attempt <= 20; attempt += 1) {
      await ensureTimePhase(route.timeGate);
      await fastTravelToMap(route.mapId);
      const spawn = visibleWildSpawn(route.entryId, route.speciesId);
      if (spawn === null) {
        throw new Error(
          `No visible spawn for ${route.entryId} on ${route.mapId}.`,
        );
      }
      await engageSpawn(spawn, `wild ${step.target.speciesId}`);
      const result = await battleCaptureLoop(`wild ${step.target.speciesId}`);
      throws += result.throws;
      await endBattleCleanup();
      if (result.outcomeKind === 'captured') {
        const newInstance = allInstances(snapshot()).find(
          (instance) =>
            !beforeIds.has(instance.id) &&
            instance.speciesId === step.target.speciesId,
        );
        if (newInstance === undefined) {
          throw new Error(
            `The capture of ${step.target.speciesId} created no new instance.`,
          );
        }
        await storeNonStarterParty();
        return {
          instanceId: newInstance.id,
          throws,
          detail: `captured on attempt ${attempt}`,
        };
      }
    }
    throw new Error(`Could not capture the wild ${step.target.speciesId}.`);
  }

  function findMapWithUniqueSpawn(speciesId: string): string {
    for (const mapId of Object.keys(content.maps).sort(compareIds)) {
      const map = content.maps[mapId]!;
      if (
        map.spawns.some(
          (spawn) => spawn.role === 'unique' && spawn.referenceId === speciesId,
        )
      ) {
        return mapId;
      }
    }
    throw new Error(`No map authors a unique spawn for ${speciesId}.`);
  }

  function findMapWithSite(siteId: string): string {
    for (const mapId of Object.keys(content.maps).sort(compareIds)) {
      const map = content.maps[mapId]!;
      if (
        map.objects.some(
          (object) => object.kind === 'site' && object.id === siteId,
        )
      ) {
        return mapId;
      }
    }
    throw new Error(`No map authors the site ${siteId}.`);
  }

  async function captureUnique(
    speciesId: string,
    uniqueMapId: string,
    lairMapId: string,
  ): Promise<{ readonly instanceId: string; readonly throws: number }> {
    const beforeIds = instanceIds(snapshot());
    let throws = 0;
    for (let attempt = 1; attempt <= 40; attempt += 1) {
      await ensureOnMap(uniqueMapId);
      const currentState = state();
      const spawn = currentState.world?.spawns.uniqueSpawns?.find(
        (candidate) => candidate.speciesId === speciesId,
      );
      if (spawn === undefined) {
        throw new Error(
          `The unique ${speciesId} is not visible at ${uniqueMapId}.`,
        );
      }
      await engageSpawn(
        { spawnId: spawn.spawnId, tileX: spawn.tileX, tileY: spawn.tileY },
        `unique ${speciesId}`,
      );
      const result = await battleCaptureLoop(`unique ${speciesId}`);
      throws += result.throws;
      await endBattleCleanup();
      if (result.outcomeKind === 'captured') {
        const newInstance = allInstances(snapshot()).find(
          (instance) => !beforeIds.has(instance.id),
        );
        if (newInstance === undefined) {
          throw new Error(
            `The unique capture of ${speciesId} created no new instance.`,
          );
        }
        await enterTransitionToMap(lairMapId);
        await storeNonStarterParty();
        return { instanceId: newInstance.id, throws };
      }
      throw new Error(
        `${PILOT_BOUNDARY_REQUIRED_PREFIX}${speciesId}:${attempt}`,
      );
    }
    throw new Error(`Could not capture the unique ${speciesId}.`);
  }

  function interactionObjectId(interaction: Interaction): string {
    if (interaction.target.kind === 'npc') return interaction.target.castId;
    if (interaction.target.kind === 'object') {
      return interaction.target.objectId;
    }
    throw new Error(
      `The quest interaction ${interaction.id} targets a site, not an object.`,
    );
  }

  function interactionMapId(interaction: Interaction): string {
    if (interaction.target.kind === 'object') {
      const mapId =
        content.world.mapIdByLocation[
          mapLocationKey(
            interaction.target.site.zoneId,
            interaction.target.site.subAreaId,
          )
        ];
      if (mapId === undefined) {
        throw new Error(`No map holds the quest object ${interaction.id}.`);
      }
      return mapId;
    }
    if (interaction.target.kind === 'npc') {
      const castId = interaction.target.castId;
      const mapId = Object.keys(content.maps)
        .sort(compareIds)
        .find((candidate) =>
          content.maps[candidate]!.objects.some(
            (object) => object.kind === 'npc' && object.id === castId,
          ),
        );
      if (mapId === undefined) {
        throw new Error(`No map holds the NPC ${castId}.`);
      }
      return mapId;
    }
    throw new Error(
      `The quest interaction ${interaction.id} targets a site.`,
    );
  }

  async function performQuestInteraction(
    interaction: Interaction,
  ): Promise<void> {
    await ensureOnMap(interactionMapId(interaction));
    await triggerInteract(
      interactionObjectId(interaction),
      `quest interaction ${interaction.id}`,
    );
  }

  async function driveQuestBeat(
    questId: string,
    beat: BeatLike,
    allFlags: readonly string[],
    handlerInteractions: readonly Interaction[],
    handlersUsed: Set<string>,
  ): Promise<void> {
    const needed = allFlags.filter(
      (flag) => !state().save!.flags.includes(flag),
    );
    if (needed.length === 0) {
      throw new Error(
        `The quest ${questId} beat ${beat.id} has no unset objective flags to drive.`,
      );
    }
    for (const flag of needed) {
      if (state().save!.flags.includes(flag)) continue;
      const direct = content.interactions
        .filter((interaction) =>
          interactionEffectFlags(interaction).includes(flag),
        )
        .sort((left, right) => compareIds(left.id, right.id));
      let interaction: Interaction | undefined = direct[0];
      if (interaction === undefined) {
        const token = distinguishingToken(allFlags, flag);
        const candidates = handlerInteractions.filter(
          (candidate) =>
            token !== null && candidate.id.split('-').includes(token),
        );
        interaction =
          candidates.sort((left, right) => compareIds(left.id, right.id))[0] ??
          (handlerInteractions.length === 1
            ? handlerInteractions[0]
            : undefined);
      }
      if (interaction === undefined) {
        throw new Error(
          `No interaction sets ${flag} for the quest ${questId} beat ${beat.id}.`,
        );
      }
      await performQuestInteraction(interaction);
      if (interaction.handlerId !== undefined) {
        handlersUsed.add(interaction.handlerId);
      }
      const progress = state().save!.quests[questId];
      if (progress?.status === 'complete' || progress?.beatId !== beat.id) {
        break;
      }
    }
  }

  async function executeQuestStep(step: AcquisitionPlanStep): Promise<{
    readonly instanceId: string;
    readonly handlers: readonly string[];
    readonly beats: readonly string[];
    readonly throws: number;
    readonly detail: string;
  }> {
    const questId = step.questId;
    if (questId === null) throw new Error('A quest step names no quest.');
    const quest = content.quests.quests[questId];
    if (quest === undefined) throw new Error(`Unknown quest ${questId}.`);
    if (quest.kind !== 'legendary-mythical') {
      throw new Error(
        `The browser pilot does not drive the ${quest.kind} quest ${questId}.`,
      );
    }
    const unique = quest.uniqueEncounter;
    const uniqueMapId = findMapWithUniqueSpawn(unique.speciesId);
    if (!('lairId' in unique.site)) {
      throw new Error(
        `The browser pilot does not drive the Seam encounter for ${questId}.`,
      );
    }
    const lairMapId = findMapWithSite(unique.site.lairId);
    const handlersUsed = new Set<string>();
    const beatsProcessed: string[] = [];
    let capturedInstanceId: string | null = null;
    let throws = 0;
    for (let guard = 0; guard < 50; guard += 1) {
      const currentState = state();
      const progress = currentState.save!.quests[questId];
      if (progress?.status === 'complete') break;
      const beat =
        (progress === undefined
          ? quest.beats[0]
          : quest.beats.find(
              (candidate) => candidate.id === progress.beatId,
            )) ?? quest.beats[0];
      if (beat === undefined) {
        throw new Error(`The quest ${questId} has no beats.`);
      }
      if (beatsProcessed[beatsProcessed.length - 1] !== beat.id) {
        beatsProcessed.push(beat.id);
      }
      if (beat.role === 'confrontation') {
        const captured = await captureUnique(
          unique.speciesId,
          uniqueMapId,
          lairMapId,
        );
        capturedInstanceId = captured.instanceId;
        throws += captured.throws;
        continue;
      }
      const handlerInteractions = content.interactions.filter((interaction) => {
        if (interaction.handlerId === undefined) return false;
        const condition = conditionBeat(interaction.condition);
        return condition?.questId === questId && condition.beatId === beat.id;
      });
      await driveQuestBeat(
        questId,
        beat,
        beatObjectiveFlags(beat),
        handlerInteractions,
        handlersUsed,
      );
    }
    if (state().save!.quests[questId]?.status !== 'complete') {
      throw new Error(`The quest ${questId} did not complete.`);
    }
    if (capturedInstanceId === null) {
      throw new Error(`The quest ${questId} captured no unique instance.`);
    }
    const expectedBeats = quest.beats.map((beat) => beat.id).join(',');
    if (beatsProcessed.join(',') !== expectedBeats) {
      throw new Error(
        `The quest ${questId} processed beats "${beatsProcessed.join(',')}", expected "${expectedBeats}".`,
      );
    }
    for (const handlerId of step.handlerIds) {
      if (!handlersUsed.has(handlerId)) {
        throw new Error(
          `The quest ${questId} never ran the handler ${handlerId}.`,
        );
      }
    }
    return {
      instanceId: capturedInstanceId,
      handlers: [...handlersUsed].sort(compareIds),
      beats: [...beatsProcessed],
      throws,
      detail: `beats ${beatsProcessed.join(' -> ')}; handlers ${[...handlersUsed]
        .sort(compareIds)
        .join(', ')}`,
    };
  }

  async function executeEvolutionStep(
    step: AcquisitionPlanStep,
    stepInstanceIds: Readonly<Record<string, string>>,
  ): Promise<{ readonly instanceId: string; readonly detail: string }> {
    const dependency = step.dependsOn[0];
    if (step.dependsOn.length !== 1 || dependency === undefined) {
      throw new Error(
        `The evolution step ${step.id} does not name one source.`,
      );
    }
    const instanceId = stepInstanceIds[dependency];
    if (instanceId === undefined) {
      throw new Error(
        `The evolution step ${step.id} has no instance from ${dependency}.`,
      );
    }
    const source = allInstances(snapshot()).find(
      (instance) => instance.id === instanceId,
    );
    if (source === undefined) {
      throw new Error(`The evolution source ${instanceId} is not owned.`);
    }
    const outcome = content.game.progression.evolutionOutcomes.find(
      (candidate) =>
        candidate.sourceFormKey === source.formKey &&
        candidate.targetFormKey === step.target.formKey,
    );
    if (outcome === undefined) {
      throw new Error(
        `No evolution outcome takes ${source.formKey} to ${step.target.formKey}.`,
      );
    }
    const timeCondition = outcome.conditions.find(
      (condition) => condition.kind === 'time',
    );
    if (timeCondition !== undefined && 'phases' in timeCondition) {
      const phases = timeCondition.phases;
      const preferred = phases.includes('day')
        ? 'day'
        : phases.includes('dusk')
          ? 'dusk'
          : phases[0];
      await ensureTimePhase(preferred);
    }
    await closeToOverworld();
    bridge.dispatch({ type: 'menu.open' });
    await until(
      () => state().screen === 'pause' || state().menuStack.length > 0,
      'pause menu',
    );
    const starterInstanceId = state().save!.chosenStarter?.instanceId;
    while (
      !state().save!.party.instances.some(
        (instance) => instance.id === instanceId,
      )
    ) {
      const party = state().save!.party.instances;
      if (party.length >= 6) {
        const victim = [...party]
          .reverse()
          .find((instance) => instance.id !== starterInstanceId);
        if (victim === undefined) {
          throw new Error(
            `No party member can make room for the evolution source ${instanceId}.`,
          );
        }
        bridge.dispatch({ type: 'storage.deposit', instanceId: victim.id });
        await tick();
      } else {
        bridge.dispatch({ type: 'storage.withdraw', instanceId });
        await tick();
      }
    }
    let evolving = state().save!.party.instances.find(
      (instance) => instance.id === instanceId,
    );
    if (evolving === undefined) {
      throw new Error(`The evolution source ${instanceId} is not in the party.`);
    }
    for (let guard = 0; guard < 200 && evolving.level < 100; guard += 1) {
      const beforeLevel = evolving.level;
      bridge.dispatch({
        type: 'item.use',
        itemId: 'rare-candy',
        instanceId,
      });
      await tick();
      const next = state().save!.party.instances.find(
        (instance) => instance.id === instanceId,
      );
      if (next === undefined || next.level !== beforeLevel + 1) {
        throw new Error('A Rare Candy did not level the evolution source.');
      }
      evolving = next;
    }
    if (evolving.level < 100) {
      throw new Error(
        `The evolution source ${instanceId} could not reach level 100.`,
      );
    }
    for (const condition of outcome.conditions) {
      if (condition.kind !== 'known-move-type') continue;
      const typeId = condition.typeId;
      const known = evolving.moves.some(
        (slot) => content.game.progression.moves[slot.moveId]?.type === typeId,
      );
      if (known) continue;
      const form = content.game.progression.forms[evolving.formKey];
      if (form === undefined) {
        throw new Error(
          `The evolution source has no form ${evolving.formKey}.`,
        );
      }
      const candidate = form.learnsetEntries.find(
        (entry) =>
          entry.methods.machine === true &&
          content.game.progression.moves[entry.moveId]?.type === typeId,
      );
      if (candidate === undefined) {
        throw new Error(
          `No machine move of type ${typeId} exists for ${evolving.formKey}.`,
        );
      }
      const itemId = `tm-${candidate.moveId}`;
      if (ownedItemCount(state().save!, itemId) <= 0) {
        throw new Error(`The bootstrap stock does not include ${itemId}.`);
      }
      const forgetMoveId = evolving.moves[0]?.moveId;
      bridge.dispatch({
        type: 'item.use',
        itemId,
        instanceId,
        ...(forgetMoveId === undefined ? {} : { forgetMoveId }),
      });
      await tick();
      const next = state().save!.party.instances.find(
        (instance) => instance.id === instanceId,
      );
      if (
        next === undefined ||
        !next.moves.some((slot) => slot.moveId === candidate.moveId)
      ) {
        throw new Error(`The TM ${itemId} did not teach the required move.`);
      }
      evolving = next;
    }
    bridge.dispatch({ type: 'evolution.request', instanceId });
    await until(() => state().evolution !== null, 'evolution offer');
    const offer = state().evolution!.offers.find(
      (candidate) => candidate.instanceId === instanceId,
    );
    if (offer === undefined) {
      throw new Error(
        `The evolution source ${instanceId} was offered no outcome.`,
      );
    }
    const option = offer.options.find(
      (candidate) =>
        candidate.targetFormKey === step.target.formKey && !candidate.disabled,
    );
    if (option === undefined) {
      throw new Error(
        `The evolution to ${step.target.formKey} is unavailable: ${offer.options
          .map(
            (candidate) =>
              `${candidate.targetFormKey}:${candidate.disabledReason ?? 'ok'}`,
          )
          .join(', ')}.`,
      );
    }
    bridge.dispatch({
      type: 'evolution.select',
      outcomeId: option.outcomeId,
    });
    await tick();
    bridge.dispatch({ type: 'evolution.confirm' });
    await until(
      () =>
        state().evolution?.scene !== null &&
        state().evolution?.scene !== undefined,
      'evolution scene',
    );
    bridge.dispatch({ type: 'evolution.advance' });
    await tick();
    bridge.dispatch({ type: 'evolution.advance' });
    await until(() => {
      const evolution = state().evolution;
      return (
        evolution === null ||
        evolution.refusal !== null ||
        evolution.scene?.committed === true ||
        evolution.scene?.done === true
      );
    }, 'evolution commit');
    if (
      state().evolution?.refusal !== null &&
      state().evolution?.refusal !== undefined
    ) {
      throw new Error(
        `The evolution to ${step.target.formKey} was refused: ${state().evolution!.refusal!.text}`,
      );
    }
    bridge.dispatch({ type: 'evolution.advance' });
    await until(
      () => state().evolution === null && !state().busy,
      'evolution finish',
    );
    await bridge.flushAutosave();
    const evolved = allInstances(snapshot()).find(
      (instance) => instance.id === instanceId,
    );
    if (evolved === undefined || evolved.formKey !== step.target.formKey) {
      throw new Error(
        `The evolution did not produce ${step.target.formKey} on ${instanceId}.`,
      );
    }
    await storeNonStarterParty();
    return {
      instanceId,
      detail: `${outcome.id}: ${source.formKey} -> ${step.target.formKey}`,
    };
  }

  return {
    plan,
    planHash: bridge.manifest.planHash,
    contentVersion: content.session.contentVersion,
    bootstrapStarterStepId: plan.starter.stepId,
    writeLog,
    bootstrapNewGame: async () => {
      await startNewGame();
      const pending = requireValue(
        state().save,
        'There is no starter-pending save.',
      );
      const candidateIds = pending.starterRoll.candidates.map(
        (candidate) => candidate.speciesId,
      );
      if (candidateIds.length !== 6) {
        throw new Error(
          `The starter roll offered ${candidateIds.length} candidates.`,
        );
      }
      if (new Set(candidateIds).size !== candidateIds.length) {
        throw new Error('The starter roll repeated a candidate.');
      }
      if (candidateIds[0] !== plan.starter.speciesId) {
        throw new Error(
          `The bootstrap seed rolled ${candidateIds[0]}, but the manifest plan starts with ${plan.starter.speciesId}.`,
        );
      }
      bridge.dispatch({
        type: 'starter.confirm',
        speciesId: plan.starter.speciesId,
        nickname: '',
      });
      await until(() => {
        const next = state();
        return (
          next.phase === 'handoff' &&
          next.save?.chosenStarter !== null &&
          next.save?.chosenStarter !== undefined &&
          !next.busy
        );
      }, 'starter handoff');
      const starterInstanceId = requireValue(
        state().save?.chosenStarter?.instanceId ?? null,
        'The starter was not committed.',
      );
      bridge.dispatch({ type: 'handoff.begin' });
      await until(
        () => state().dialogue !== null || state().handoffStage === 'ready',
        'handoff dialogue',
      );
      if (state().dialogue !== null) await advanceDialogueToEnd();
      await until(() => {
        const next = state();
        return (
          next.phase === 'handoff' &&
          next.handoffStage === 'ready' &&
          !next.busy &&
          next.screen === 'handoff' &&
          next.save?.location !== null &&
          next.save?.location !== undefined &&
          next.saveStatus === 'saved'
        );
      }, 'handoff complete', 60_000);
      bridge.dispatch({ type: 'intro.begin' });
      await until(() => state().screen === 'intro', 'intro');
      bridge.dispatch({ type: 'world.enter' });
      await until(() => {
        const next = state();
        return (
          next.phase === 'overworld' &&
          next.world !== null &&
          !next.busy &&
          !next.world.transitioning
        );
      }, 'overworld after new game', 60_000);
      await bridge.flushAutosave();
      const current = snapshot();
      return {
        candidateIds,
        starterSpeciesId: plan.starter.speciesId,
        starterInstanceId,
        caughtSpeciesIds: caughtSpeciesIds(current),
        snapshotId: writeLog().at(-1)?.snapshotId ?? null,
        checksum: current.checksum,
        writeCount: writeCount(),
      };
    },
    applyBootstrapLoadout: async () => {
      const result = await bridge.bootstrapLoadout({
        level: 100,
        money: 100000,
        items: [
          { itemId: 'poke-ball', quantity: 10000 },
          { itemId: 'rare-candy', quantity: 5000 },
          { itemId: 'full-restore', quantity: 500 },
          { itemId: 'tm-alluring-voice', quantity: 1 },
        ],
      });
      if (!result.ok) {
        throw new Error(
          `The bootstrap loadout failed: ${result.code} ${result.message}`,
        );
      }
      await bridge.flushAutosave();
      const checkpoint = result.snapshot;
      const issues = validateSaveSnapshot(checkpoint, content.facts);
      if (issues.length > 0) {
        throw new Error(
          `The bootstrap checkpoint is invalid: ${issues
            .slice(0, 5)
            .map((issue) => `${issue.code} ${issue.location}`)
            .join('; ')}`,
        );
      }
      const caught = caughtSpeciesIds(checkpoint);
      if (
        caught.length !== 1 ||
        caught[0] !== plan.starter.speciesId
      ) {
        throw new Error(
          `The bootstrap checkpoint caught ${caught.join(', ')} instead of the starter.`,
        );
      }
      if (obtainedVariantFlags(checkpoint).length !== 0) {
        throw new Error('The bootstrap checkpoint obtained a variant flag.');
      }
      if (uniqueSlotsAcquired(checkpoint) !== 0) {
        throw new Error('The bootstrap checkpoint acquired a unique slot.');
      }
      if (completedQuestIds(checkpoint).length !== 0) {
        throw new Error('The bootstrap checkpoint completed a quest.');
      }
      const fieldAbilities = sortedUnique(checkpoint.world.fieldAbilities);
      const waypoints = sortedUnique(checkpoint.world.discoveredWaypoints);
      for (const ability of access.fieldAbilityIds) {
        if (!fieldAbilities.includes(ability)) {
          throw new Error(
            `The bootstrap checkpoint lacks the field ability ${ability}.`,
          );
        }
      }
      for (const waypoint of access.waypointIds) {
        if (!waypoints.includes(waypoint)) {
          throw new Error(
            `The bootstrap checkpoint lacks the waypoint ${waypoint}.`,
          );
        }
      }
      if (!checkpoint.flags.includes('world.handoff-complete')) {
        throw new Error('The bootstrap checkpoint did not finish onboarding.');
      }
      for (const limit of content.game.save.itemLimits ?? []) {
        for (const itemId of limit.itemIds) {
          if (ownedItemCount(checkpoint, itemId) !== 0) {
            throw new Error(
              `The bootstrap checkpoint carries the per-save-limited item ${itemId}.`,
            );
          }
        }
      }
      return {
        starterSpeciesId: plan.starter.speciesId,
        starterInstanceId:
          checkpoint.chosenStarter?.instanceId ?? '',
        caughtSpeciesIds: caught,
        variantFlags: obtainedVariantFlags(checkpoint),
        uniqueSlotsAcquired: uniqueSlotsAcquired(checkpoint),
        completedQuests: completedQuestIds(checkpoint),
        fieldAbilityIds: fieldAbilities,
        discoveredWaypoints: waypoints,
        snapshotId: result.write.ok ? result.write.snapshotId : null,
        checksum: checkpoint.checksum,
        writeCount: writeCount(),
      };
    },
    beginCompletion: (seed) => {
      if (bridge.phase === 'completion') return;
      bridge.beginCompletion(seed ?? bridge.manifest.seeds.completion);
    },
    continueSlot,
    flushAutosave: () => bridge.flushAutosave(),
    executeStep: async (stepId, stepInstanceIds, stepOptions = {}) => {
      const step = plan.steps.find((candidate) => candidate.id === stepId);
      if (step === undefined) {
        throw new Error(`The acceptance plan has no step "${stepId}".`);
      }
      const scenarioSeed =
        stepOptions.seed ??
        deriveScenarioSeed(
          bridge.manifest.seeds.completion,
          `plan:${step.id}`,
        );
      bridge.seedSession(scenarioSeed);
      const writesBefore = writeCount();
      let instanceId: string | null = null;
      let throws = 0;
      let handlers: string[] = [];
      let beats: string[] = [];
      let detail = '';
      if (step.kind === 'starter') {
        const save = snapshot();
        const chosenStarter = save.chosenStarter;
        if (
          chosenStarter === null ||
          chosenStarter.speciesId !== step.target.speciesId
        ) {
          throw new Error('The bootstrap new game chose the wrong starter.');
        }
        instanceId = chosenStarter.instanceId;
        detail = 'starter committed by the bootstrap new game';
      } else if (step.kind === 'wild') {
        const result = await executeWildStep(step);
        instanceId = result.instanceId;
        throws = result.throws;
        detail = result.detail;
      } else if (step.kind === 'evolution') {
        const result = await executeEvolutionStep(step, stepInstanceIds);
        instanceId = result.instanceId;
        detail = result.detail;
      } else if (step.kind === 'quest') {
        const result = await executeQuestStep(step);
        instanceId = result.instanceId;
        handlers = [...result.handlers];
        beats = [...result.beats];
        throws = result.throws;
        detail = result.detail;
      } else {
        throw new Error(
          `The browser pilot cannot execute the step kind ${step.kind}.`,
        );
      }
      if (instanceId === null) {
        throw new Error(`The step ${step.id} produced no instance.`);
      }
      const owned = allInstances(snapshot()).find(
        (instance) => instance.id === instanceId,
      );
      if (owned === undefined || owned.speciesId !== step.target.speciesId) {
        throw new Error(
          `The step ${step.id} did not own the target species ${step.target.speciesId}.`,
        );
      }
      if (step.kind === 'evolution' && owned.formKey !== step.target.formKey) {
        throw new Error(
          `The step ${step.id} did not put ${instanceId} in the form ${step.target.formKey}.`,
        );
      }
      if (
        !snapshot().dexRecords.some(
          (record) =>
            record.speciesId === step.target.speciesId && record.caught,
        )
      ) {
        throw new Error(
          `The step ${step.id} did not register ${step.target.speciesId} as caught.`,
        );
      }
      if (step.kind === 'quest') {
        const slot = snapshot().uniqueSlots.find(
          (candidate) => candidate.speciesId === step.target.speciesId,
        );
        if (slot?.state !== 'acquired' || slot.ownerInstanceId !== instanceId) {
          throw new Error(
            `The quest step ${step.id} did not fill the unique slot.`,
          );
        }
        if (
          step.questId === null ||
          !completedQuestIds(snapshot()).includes(step.questId)
        ) {
          throw new Error(
            `The quest step ${step.id} did not complete its quest.`,
          );
        }
      }
      const writesAfter = writeCount();
      if (step.kind !== 'starter' && writesAfter <= writesBefore) {
        throw new Error(`The step ${step.id} performed no save write.`);
      }
      return {
        id: step.id,
        kind: step.kind,
        targetSpeciesId: step.target.speciesId,
        scenarioSeed,
        instanceId,
        throws,
        handlers,
        beats,
        detail,
        writesBefore,
        writesAfter,
      };
    },
  };
}
