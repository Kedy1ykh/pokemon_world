/**
 * The headless acceptance pilot (#133).
 *
 * One save runs the checked-in slice plan from a deterministic new game
 * through the real application controller, production content, production
 * handlers, production save validation, and the real IndexedDB SaveService
 * (backed by fake-indexeddb in Node). The pilot never calls a handler
 * directly to acquire a target: every acquisition uses the same semantic
 * commands and save path a player's UI would use. The checked-in acceptance
 * manifest fixes the lane seeds, content version, and plan hash.
 *
 * The only fixture-granted state is the accepted bootstrap loadout (one
 * starter, ordinary stock, all content-derived waypoints and field
 * abilities). Every later acquisition, evolution, quest beat, and save write
 * is production code.
 */
import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONTENT_FORMAT_VERSION,
  MAP_DIRECTION_OFFSETS,
  QUEST_FAMILY_IDS,
  SAVE_AUTOSAVE_TRIGGERS,
  SAVE_INTEGRITY_MATRIX_ROW_IDS,
  SAVE_MIGRATIONS,
  SAVE_SCHEMA_VERSION,
  UNIQUE_SLOT_MATRIX_ROW_IDS,
  calculateInstanceStats,
  deriveSaveIntegrityMatrix,
  deriveUniqueSlotMatrix,
  interactionSchema,
  isTileBlocked,
  objectTileBounds,
  ownedItemCount,
  releaseInstance,
  saveSnapshotBodyV2Schema,
  saveSnapshotV2Schema,
  summarizeSaveSnapshot,
  validateSaveSnapshot,
  type AcquisitionPlan,
  type AcquisitionPlanStep,
  type BattleContent,
  type ContentManifest,
  type GameContent,
  type Interaction,
  type LocationState,
  type MapDirection,
  type PokemonInstance,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type SaveContentFacts,
  type SaveSlotId,
  type SaveSnapshot,
  type WorldIndexRecord,
} from '@pokeworld/core';
import {
  createAppController,
  createAutosaveScheduler,
  findNpcMapIndex,
  handleAppCommand,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadGymCatalog,
  loadQuestCatalog,
  loadSaveContentFacts,
  loadServiceCatalog,
  loadStarterCatalog,
  loadWorldCatalog,
  openContent,
  selectDialogueView,
  type AppController,
  type AppState,
  type ContentSession,
  type DialogueCatalog,
  type GymCatalog,
  type QuestCatalog,
  type SaveService,
  type SaveWriteResult,
  type ServiceCatalog,
  type StarterCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  ACCEPTANCE_MANIFEST_VERSION,
  bootstrapAccessFromWorld,
  createAcceptanceBridge,
  createAcceptanceSavePort,
  createDeterministicIdGenerator,
  createSeededRandomSource,
  deriveScenarioSeed,
  validateAcceptanceManifest,
  type AcceptanceBridge,
  type AcceptanceManifest,
  type AcceptanceSaveFaultController,
  type BootstrapAccess,
  type DeterministicIdGenerator,
  type SeededRandomSource,
} from '@pokeworld/application/acceptance';
import {
  DirectoryChunkSource,
} from '@pokeworld/adapters';
import { createIdbSaveService } from '@pokeworld/adapters/browser';
import {
  runProductionAcquisitionPlan,
  runProductionContentBuild,
  runProductionValidation,
} from '@pokeworld/content-pipeline';
import { canonicalJson } from '@pokeworld/core';
import {
  HEADLESS_ACCEPTANCE_BUDGET_MS,
  HEADLESS_REPORT_SCHEMA_VERSION,
  validateHeadlessEvidenceReport,
  type HeadlessBoundaryRecord,
  type HeadlessEvidenceReport,
  type HeadlessMatrixRowSummary,
  type HeadlessMatrixSummary,
  type HeadlessPendingRecord,
  type HeadlessStepEvidence,
  type HeadlessTestRecord,
  type HeadlessWriteRecord,
} from './headless-report';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

const S13_GREEN_SUBCASES = [
  'S13.triggers',
  'S13.debounce',
  'S13.single-flight',
  'S13.tab-hidden',
  'S13.whiteout-not-save-point',
  'S13.manual-save-safe-states',
] as const;
const S13_PENDING_SUBCASE = 'S13.completion-autosave';
const S15_GREEN_SUBCASES = [
  'S15.rng-stream',
  'S15.starter-regeneration-seed',
  'S15.in-progress-battle',
  'S15.pending-unique-instance',
  'S15.transient-dialogue',
  'S15.device-settings',
  'S15.derived-weather',
] as const;
const S15_PENDING_SUBCASE = 'S15.derived-battle-form-state';

export interface HeadlessAcceptanceOptions {
  readonly contentDir?: string;
  readonly acceptanceManifestPath?: string;
  readonly outDir?: string;
  readonly budgetMs?: number;
  readonly quiet?: boolean;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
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

function uniqueSlotOwnerSummary(
  snapshot: SaveSnapshot,
): { readonly speciesId: string; readonly ownerInstanceId: string }[] {
  return snapshot.uniqueSlots
    .filter(
      (
        slot,
      ): slot is Extract<
        SaveSnapshot['uniqueSlots'][number],
        { state: 'acquired' }
      > => slot.state === 'acquired',
    )
    .map((slot) => ({
      speciesId: slot.speciesId,
      ownerInstanceId: slot.ownerInstanceId,
    }))
    .sort((left, right) => compareIds(left.speciesId, right.speciesId));
}

function snapshotCounts(snapshot: SaveSnapshot): {
  readonly caughtSpecies: number;
  readonly uniqueSlotsAcquired: number;
  readonly questsComplete: number;
} {
  return {
    caughtSpecies: caughtSpeciesIds(snapshot).length,
    uniqueSlotsAcquired: snapshot.uniqueSlots.filter(
      (slot) => slot.state === 'acquired',
    ).length,
    questsComplete: completedQuestIds(snapshot).length,
  };
}

function collectSnapshotKeys(value: unknown, keys = new Set<string>()): string[] {
  if (Array.isArray(value)) {
    for (const entry of value) collectSnapshotKeys(entry, keys);
    return [...keys];
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, entry] of Object.entries(value)) {
      keys.add(key);
      collectSnapshotKeys(entry, keys);
    }
  }
  return [...keys];
}

function withoutChecksum(snapshot: SaveSnapshot): Record<string, unknown> {
  const { checksum: _checksum, ...body } = snapshot;
  return body;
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
      | { readonly flag?: unknown; readonly countAtLeast?: { readonly flags?: unknown } }
      | undefined;
    if (typeof doneWhen?.flag === 'string') flags.push(doneWhen.flag);
    if (Array.isArray(doneWhen?.countAtLeast?.flags)) {
      flags.push(...doneWhen.countAtLeast.flags.filter((id): id is string => typeof id === 'string'));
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
    if (
      spawn.role === 'wild' ||
      spawn.role === 'unique'
    ) {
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

class TestRecorder {
  readonly tests: HeadlessTestRecord[] = [];
  readonly requiredIds: string[] = [];

  registerRequired(id: string): void {
    if (!this.requiredIds.includes(id)) this.requiredIds.push(id);
  }

  async check<T>(
    id: string,
    fn: () => T | Promise<T>,
    options: { readonly required?: boolean; readonly detail?: (value: T) => string } = {},
  ): Promise<T> {
    if (options.required !== false) this.registerRequired(id);
    const started = Date.now();
    try {
      const value = await fn();
      this.tests.push({
        id,
        status: 'passed',
        durationMs: Date.now() - started,
        ...(options.detail === undefined ? {} : { detail: options.detail(value) }),
      });
      return value;
    } catch (error) {
      this.tests.push({
        id,
        status: 'failed',
        durationMs: Date.now() - started,
        detail: errorMessage(error),
      });
      throw error;
    }
  }

  fail(id: string, error: unknown): void {
    this.tests.push({
      id,
      status: 'failed',
      durationMs: 0,
      detail: errorMessage(error),
    });
  }

  fillMissingRequired(): void {
    for (const id of this.requiredIds) {
      if (!this.tests.some((test) => test.id === id)) {
        this.tests.push({
          id,
          status: 'failed',
          durationMs: 0,
          detail: 'The lane stopped before this required test ran.',
        });
      }
    }
  }
}

interface WriteLogger {
  readonly writes: HeadlessWriteRecord[];
  nextSequence(): number;
}

function createRecordingSaveService(
  inner: SaveService,
  logger: WriteLogger,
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
      logger.writes.push({
        sequence: logger.nextSequence(),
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
    logger.writes.push({
      sequence: logger.nextSequence(),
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

export interface HeadlessRuntime {
  readonly session: ContentSession;
  readonly facts: SaveContentFacts;
  readonly catalog: StarterCatalog;
  readonly world: WorldCatalog;
  readonly game: GameContent;
  readonly dialogue: DialogueCatalog;
  readonly services: ServiceCatalog;
  readonly gyms: GymCatalog;
  readonly quests: QuestCatalog;
  readonly battleContent: BattleContent;
  readonly handoff: {
    readonly scriptId: string;
    readonly location: LocationState;
  } | null;
  readonly maps: Readonly<Record<string, RuntimeMapRecord>>;
  readonly interactions: readonly Interaction[];
  readonly appearances: readonly import('@pokeworld/core').ZoneAppearanceRecord[];
}

async function loadRuntime(
  session: ContentSession,
): Promise<HeadlessRuntime> {
  const [facts, catalog, world, game, dialogue, services, gyms, quests, battleContent] =
    await Promise.all([
      loadSaveContentFacts(session),
      loadStarterCatalog(session, { resolveAssetUrl: (file) => file }),
      loadWorldCatalog(session),
      loadGameplayContent(session),
      loadDialogueCatalog(session),
      loadServiceCatalog(session),
      loadGymCatalog(session),
      loadQuestCatalog(session),
      loadBattleContent(session),
    ]);
  const handoffCast = await dialogue.getHandoffCast();
  const handoffMap =
    handoffCast === null ? null : await findNpcMapIndex(world, handoffCast.id);
  const handoff =
    handoffCast?.scriptId !== undefined && handoffMap !== null
      ? {
          scriptId: handoffCast.scriptId,
          location: {
            zoneId: handoffMap.zoneId,
            subAreaId: handoffMap.subAreaId,
            anchorId: handoffMap.startAnchorId,
          },
        }
      : null;
  const maps: Record<string, RuntimeMapRecord> = {};
  for (const mapId of [...session.listMapIds()].sort(compareIds)) {
    maps[mapId] = await session.getMap(mapId);
  }
  const interactionIds = [...session.listRecordIds(QUEST_FAMILY_IDS.interactions)].sort(
    compareIds,
  );
  const interactions = await Promise.all(
    interactionIds.map((id) =>
      session.getRecord(QUEST_FAMILY_IDS.interactions, id, interactionSchema),
    ),
  );
  const appearances = await session.listZoneAppearances();
  return {
    session,
    facts,
    catalog,
    world,
    game,
    dialogue,
    services,
    gyms,
    quests,
    battleContent,
    handoff,
    maps,
    interactions,
    appearances: [...appearances],
  };
}

function matrixSummary(report: {
  readonly contentVersion: string | null;
  readonly pendingRowIds: readonly string[];
  readonly pendingSubcaseIds?: readonly string[];
  readonly pendingContentIds: readonly string[];
  readonly rows: readonly {
    readonly id: string;
    readonly status: string;
    readonly layers?: readonly string[];
    readonly subjectIds: readonly string[];
    readonly pendingContentIds: readonly string[];
    readonly subcases?: readonly {
      readonly id: string;
      readonly status: string;
      readonly subjectIds: readonly string[];
      readonly pendingContentIds: readonly string[];
    }[];
  }[];
}): HeadlessMatrixSummary {
  return {
    contentVersion: report.contentVersion,
    pendingRowIds: [...report.pendingRowIds],
    pendingSubcaseIds: [...(report.pendingSubcaseIds ?? [])],
    pendingContentIds: [...report.pendingContentIds],
    rows: report.rows.map(
      (row): HeadlessMatrixRowSummary => ({
        id: row.id,
        status: row.status,
        layers: [...(row.layers ?? [])],
        subjectIds: [...row.subjectIds],
        pendingContentIds: [...row.pendingContentIds],
        subcases: (row.subcases ?? []).map((subcase) => ({
          id: subcase.id,
          status: subcase.status,
          subjectIds: [...subcase.subjectIds],
          pendingContentIds: [...subcase.pendingContentIds],
        })),
      }),
    ),
  };
}

function expectedUniquePendingRows(
  facts: SaveContentFacts,
  quests: QuestCatalog,
  scope: { readonly speciesIds: readonly string[]; readonly formKeys: readonly string[]; readonly questIds: readonly string[] },
): string[] {
  const species = new Set(scope.speciesIds);
  const forms = new Set(scope.formKeys);
  const questIds = new Set(scope.questIds);
  const pending: string[] = [];
  const uniqueQuests = Object.values(quests.quests).filter(
    (quest) => quest.kind === 'legendary-mythical',
  );
  if (
    !uniqueQuests.some(
      (quest) =>
        quest.uniqueEncounter.acquisition === 'capture' &&
        questIds.has(quest.id) &&
        species.has(quest.speciesId),
    )
  ) {
    pending.push('U2');
  }
  if (
    !uniqueQuests.some(
      (quest) =>
        quest.uniqueEncounter.acquisition === 'gift' ||
        quest.uniqueEncounter.acquisition === 'choice',
    )
  ) {
    pending.push('U3');
  }
  const routes = facts.uniqueEvolutionRoutes ?? [];
  if (
    !routes.some(
      (route) =>
        species.has(route.sourceSpeciesId) && species.has(route.targetSpeciesId),
    )
  ) {
    pending.push('U4', 'U5');
  }
  if (
    !uniqueQuests.some(
      (quest) => questIds.has(quest.id) && species.has(quest.speciesId),
    )
  ) {
    pending.push('U6', 'U7', 'U9');
  }
  if (!facts.uniqueSpeciesIds.some((speciesId) => species.has(speciesId))) {
    pending.push('U8', 'U11', 'U12', 'U13', 'U14', 'U15', 'U20');
  }
  const multiFormUniqueSpecies = facts.uniqueSpeciesIds.filter(
    (speciesId) =>
      facts.forms.filter((form) => form.speciesId === speciesId).length > 1,
  );
  if (
    !multiFormUniqueSpecies.some((speciesId) =>
      facts.forms.some(
        (form) =>
          form.speciesId === speciesId &&
          form.key !==
            facts.species.find((entry) => entry.id === speciesId)?.defaultFormKey &&
          forms.has(form.key),
      ),
    )
  ) {
    pending.push('U10');
  }
  const routeTargets = new Set(routes.map((route) => route.targetSpeciesId));
  if (
    ![...routeTargets].some((speciesId) => {
      const quest = uniqueQuests.find(
        (candidate) => candidate.speciesId === speciesId,
      );
      return (
        quest !== undefined &&
        questIds.has(quest.id) &&
        species.has(speciesId) &&
        routes.some(
          (route) =>
            route.targetSpeciesId === speciesId &&
            species.has(route.sourceSpeciesId),
        )
      );
    })
  ) {
    pending.push('U16');
  }
  if (
    facts.uniqueSpeciesIds.some(
      (speciesId) =>
        !uniqueQuests.some((quest) => quest.speciesId === speciesId) ||
        !uniqueQuests.some(
          (quest) =>
            quest.speciesId === speciesId && questIds.has(quest.id),
        ),
    )
  ) {
    pending.push('U17');
  }
  if (
    !facts.perSaveAlternatives.some(
      (alternative) =>
        forms.has(alternative.baseFormKey) &&
        forms.has(alternative.alternativeFormKey),
    )
  ) {
    pending.push('U18');
  }
  if (
    routes.length > 0 &&
    routes.some(
      (route) =>
        !species.has(route.sourceSpeciesId) ||
        !species.has(route.targetSpeciesId),
    )
  ) {
    pending.push('U19');
  }
  return pending.sort(
    (left, right) =>
      UNIQUE_SLOT_MATRIX_ROW_IDS.indexOf(left as never) -
      UNIQUE_SLOT_MATRIX_ROW_IDS.indexOf(right as never),
  );
}

function fixtureSchemaVersions(fixtureDir: string): number[] {
  if (!existsSync(fixtureDir)) return [];
  return readdirSync(fixtureDir)
    .map((file) => /^v(\d+)\.json$/.exec(file)?.[1])
    .filter((value): value is string => value !== undefined)
    .map(Number)
    .sort((left, right) => left - right);
}

function mapLocationKey(zoneId: string, subAreaId: string): string {
  return `${zoneId}/${subAreaId}`;
}

function findWorldWaypointForMap(
  world: WorldCatalog,
  mapId: string,
): string | null {
  const record: WorldIndexRecord | undefined = world.worldIndexByMapId[mapId];
  if (record === undefined) return null;
  const waypoint = record.sites
    .filter((site) => site.category === 'waypoint')
    .map((site) => site.id)
    .sort(compareIds)[0];
  return waypoint ?? null;
}

function uniqueRowSummary(report: SaveIntegrityMatrixSummary): HeadlessMatrixSummary {
  return matrixSummary(report);
}

type SaveIntegrityMatrixSummary = import('@pokeworld/core').SaveIntegrityMatrixReport;

// Re-exported for tests of the report helpers.
export {
  beatObjectiveFlags,
  distinguishingToken,
  matrixSummary,
  expectedUniquePendingRows,
  fixtureSchemaVersions,
  pathToTile,
  triggerTilesExcept,
  withoutChecksum,
  collectSnapshotKeys,
  interactionEffectFlags,
  conditionBeat,
  mapLocationKey,
  findWorldWaypointForMap,
  uniqueRowSummary,
};

interface MutableEvidence {
  contentVersion: string | null;
  contentFormatVersion: number | null;
  saveSchemaVersion: number | null;
  manifestVersion: number | null;
  planHash: string | null;
  seeds: HeadlessEvidenceReport['seeds'];
  content: HeadlessEvidenceReport['content'];
  matrices: HeadlessEvidenceReport['matrices'];
  bootstrap: HeadlessEvidenceReport['bootstrap'];
  completion: HeadlessEvidenceReport['completion'];
  final: HeadlessEvidenceReport['final'];
  save: HeadlessEvidenceReport['save'];
  faultInjection: HeadlessEvidenceReport['faultInjection'];
  boundaries: HeadlessBoundaryRecord[];
  pending: HeadlessPendingRecord[];
  artifacts: HeadlessEvidenceReport['artifacts'];
  errors: string[];
}

interface Stack {
  readonly saveService: SaveService;
  readonly savePort: AcceptanceSaveFaultController;
  readonly controller: AppController;
  readonly bridge: AcceptanceBridge;
}

function numericCounts(
  counts: object,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(
    counts as Record<string, unknown>,
  )) {
    if (typeof value === 'number') result[key] = value;
  }
  return result;
}

function requireValue<T>(
  value: T | null | undefined,
  message: string,
): NonNullable<T> {
  if (value === null || value === undefined) throw new Error(message);
  return value as NonNullable<T>;
}

export async function runHeadlessAcceptance(
  options: HeadlessAcceptanceOptions = {},
): Promise<HeadlessEvidenceReport> {
  const repoRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    '..',
  );
  const contentDir = path.resolve(
    options.contentDir ?? path.join(repoRoot, 'content', 'pokemon'),
  );
  const acceptanceManifestPath = path.resolve(
    options.acceptanceManifestPath ??
      path.join(repoRoot, 'acceptance', 'manifest.json'),
  );
  const outDir = path.resolve(
    options.outDir ??
      path.join(repoRoot, '.generated', 'acceptance', 'headless'),
  );
  const fixtureDir = path.join(repoRoot, 'tests', 'fixtures', 'save');
  const budgetMs = options.budgetMs ?? HEADLESS_ACCEPTANCE_BUDGET_MS;
  const startedAt = Date.now();
  const timestamp = new Date(startedAt).toISOString();
  const runId = randomUUID();
  const reportPath = path.join(outDir, 'report.json');
  const contentOutDir = path.join(outDir, 'content');
  const bootstrapSavePath = path.join(outDir, 'bootstrap-save.json');
  const finalSavePath = path.join(outDir, 'final-save.json');

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const recorder = new TestRecorder();
  let writeSequence = 0;
  const logger: WriteLogger = {
    writes: [],
    nextSequence: () => {
      writeSequence += 1;
      return writeSequence;
    },
  };
  const autosaveTriggerCounts: Record<string, number> = {};
  const collected: MutableEvidence = {
    contentVersion: null,
    contentFormatVersion: null,
    saveSchemaVersion: null,
    manifestVersion: null,
    planHash: null,
    seeds: null,
    content: {
      validationOk: false,
      validationIssueCount: 0,
      buildOk: false,
      counts: null,
    },
    matrices: { unique: null, saveIntegrity: null },
    bootstrap: null,
    completion: null,
    final: null,
    save: null,
    faultInjection: null,
    boundaries: [],
    pending: [],
    artifacts: {
      contentDir: contentOutDir,
      bootstrapSave: null,
      finalSave: null,
      report: reportPath,
    },
    errors: [],
  };

  let manifest: AcceptanceManifest | null = null;
  let plan: AcquisitionPlan | null = null;
  let runtime: HeadlessRuntime | null = null;
  let current: Stack | null = null;
  let completionPhase = false;
  let reloadCount = 0;
  let networkRequests = 0;
  let starterInstanceId: string | null = null;
  let access: BootstrapAccess | null = null;
  const stepInstanceIds = new Map<string, string>();
  const stepEvidence: HeadlessStepEvidence[] = [];
  let planRouting: {
    readonly entryId: string;
    readonly speciesId: string;
    readonly mapId: string;
    readonly waypointId: string;
    readonly timeGate?: import('@pokeworld/core').TimePhase;
  }[] = [];

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    networkRequests += 1;
    throw new Error('Network access is disabled in the headless acceptance lane.');
  }) as typeof fetch;

  const state = (): AppState => {
    if (current === null) throw new Error('The headless session is not open.');
    return current.controller.store.getState();
  };
  const snapshot = (): SaveSnapshot => {
    if (current === null) throw new Error('The headless session is not open.');
    const value = current.controller.currentSnapshot();
    return requireValue(value, 'There is no active save snapshot.');
  };
  const tick = (): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  const delay = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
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
  const assertWithinBudget = (): void => {
    if (Date.now() - startedAt > budgetMs) {
      throw new Error(
        `The headless acceptance lane exceeded its ${budgetMs}ms budget.`,
      );
    }
  };

  const dbName = `pokeworld-acceptance-headless-${runId}`;
  let random: SeededRandomSource | null = null;
  let ids: DeterministicIdGenerator | null = null;

  const makeStack = (): Stack => {
    const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
    const manifestValue = requireValue<AcceptanceManifest>(
      manifest,
      'The acceptance manifest is not loaded.',
    );
    const accessValue = requireValue(access, 'The bootstrap access is not derived.');
    const randomValue = requireValue(random, 'The seeded random source is not ready.');
    const idsValue = requireValue(ids, 'The deterministic id generator is not ready.');
    const inner = createIdbSaveService({
      dbName,
      validate: (candidate) => validateSaveSnapshot(candidate, runtimeValue.facts),
      now: () => FIXED_NOW,
    });
    const recording = createRecordingSaveService(inner, logger);
    const savePort = createAcceptanceSavePort(recording);
    const controller = createAppController({
      save: savePort.service,
      catalog: runtimeValue.catalog,
      facts: runtimeValue.facts,
      clock: { now: () => new Date(FIXED_NOW) },
      random: randomValue,
      ids: idsValue,
      world: runtimeValue.world,
      dialogue: runtimeValue.dialogue,
      ...(runtimeValue.handoff === null
        ? {}
        : { handoff: runtimeValue.handoff }),
      game: runtimeValue.game,
      services: runtimeValue.services,
      gyms: runtimeValue.gyms,
      quests: runtimeValue.quests,
      battleContent: async () => runtimeValue.battleContent,
      autosave: {
        onSettled: (_result, trigger) => {
          autosaveTriggerCounts[trigger] =
            (autosaveTriggerCounts[trigger] ?? 0) + 1;
        },
      },
    });
    const bridge = createAcceptanceBridge({
      manifest: manifestValue,
      controller,
      savePort,
      game: runtimeValue.game,
      access: accessValue,
      random: randomValue,
      ids: idsValue,
      clock: { now: () => new Date(FIXED_NOW) },
    });
    return {
      saveService: savePort.service,
      savePort,
      controller,
      bridge,
    };
  };

  const finish = (): HeadlessEvidenceReport => {
    recorder.fillMissingRequired();
    const errors = [...collected.errors];
    const report: HeadlessEvidenceReport = {
      schemaVersion: HEADLESS_REPORT_SCHEMA_VERSION,
      lane: 'headless',
      runType: 'acceptance',
      host: 'headless-node',
      engine: 'node',
      engineVersion: process.version,
      os: {
        platform: os.platform(),
        release: os.release(),
        arch: os.arch(),
      },
      timestamp,
      runId,
      status: errors.length === 0 ? 'passed' : 'failed',
      budgetMs,
      durationMs: Date.now() - startedAt,
      contentVersion: collected.contentVersion,
      contentFormatVersion: collected.contentFormatVersion,
      saveSchemaVersion: collected.saveSchemaVersion,
      manifestVersion: collected.manifestVersion,
      planHash: collected.planHash,
      seeds: collected.seeds,
      content: collected.content,
      matrices: collected.matrices,
      bootstrap: collected.bootstrap,
      completion: collected.completion,
      final: collected.final,
      save: collected.save,
      boundaries: collected.boundaries,
      reloadRestart: { count: reloadCount },
      faultInjection: collected.faultInjection,
      network: {
        offline: true,
        requests: networkRequests,
        enforced: true,
      },
      pending: [...collected.pending].sort((left, right) =>
        compareIds(left.id, right.id),
      ),
      requiredTestIds: [...recorder.requiredIds],
      tests: [...recorder.tests],
      artifacts: collected.artifacts,
      errors,
    };
    return report;
  };

  const writeReport = (report: HeadlessEvidenceReport): void => {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(reportPath, `${canonicalJson(report)}\n`, 'utf8');
  };

  async function advanceDialogueToEnd(): Promise<void> {
    for (let guard = 0; guard < 100; guard += 1) {
      const currentState = state();
      if (currentState.dialogue === null) return;
      const view = selectDialogueView(currentState);
      const beforeIndex = currentState.dialogue.cursor.index;
      const beforeVariant = currentState.dialogue.cursor.variantIndex;
      if (view?.kind === 'prompt') {
        current!.bridge.dispatch({ type: 'dialogue.choose', optionIndex: 0 });
      } else {
        current!.bridge.dispatch({ type: 'dialogue.advance' });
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
        current!.bridge.dispatch({ type: 'progress.advance' });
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
      current!.bridge.dispatch({ type: 'menu.back' });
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
      current!.bridge.dispatch({ type: 'world.step', direction });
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
    if (currentState.world === null) throw new Error('The world is not active.');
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
    current!.bridge.dispatch({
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
    if (currentState.world === null) throw new Error('The world is not active.');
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
    current!.bridge.dispatch({ type: 'world.step', direction: facing });
    await until(() => {
      const next = state();
      return next.world !== null && !next.busy && !next.world.transitioning;
    }, 'face interaction object');
    current!.bridge.dispatch({ type: 'ui.clearMessages' });
    current!.bridge.dispatch({ type: 'world.interact' });
    await waitForInteractionOutcome(label);
    if (state().dialogue !== null) await advanceDialogueToEnd();
    await current!.controller.flushAutosave();
  }

  async function fastTravelToWaypoint(
    waypointId: string,
    expectedMapId: string,
  ): Promise<void> {
    await closeToOverworld();
    current!.bridge.dispatch({ type: 'menu.open' });
    await until(
      () => state().screen === 'pause' || state().menuStack.length > 0,
      'pause menu',
    );
    current!.bridge.dispatch({ type: 'menu.openScreen', screen: 'map' });
    await until(() => state().screen === 'map', 'map screen');
    current!.bridge.dispatch({ type: 'world.fastTravel', waypointId });
    await until(() => {
      const next = state();
      if (next.error !== null) {
        throw new Error(`Fast travel to ${waypointId} failed: ${next.error.code}.`);
      }
      return (
        next.world !== null &&
        next.world.mapId === expectedMapId &&
        !next.world.transitioning &&
        !next.busy
      );
    }, `fast travel to ${waypointId}`);
    await current!.controller.flushAutosave();
  }

  async function fastTravelToMap(mapId: string): Promise<void> {
    const waypointId = findWorldWaypointForMap(
      requireValue(runtime, 'The content runtime is not loaded.').world,
      mapId,
    );
    if (waypointId === null) {
      throw new Error(`The map ${mapId} has no waypoint to fast travel to.`);
    }
    await fastTravelToWaypoint(waypointId, mapId);
  }

  async function enterTransitionToMap(targetMapId: string): Promise<void> {
    if (state().world?.mapId === targetMapId) return;
    const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
    const flags = new Set(state().save?.flags ?? []);
    const transitionFor = (sourceMapId: string): string | null => {
      const map = runtimeValue.maps[sourceMapId];
      if (map === undefined) return null;
      const matches = map.objects
        .filter(
          (object) =>
            object.kind === 'transition' &&
            object.target !== undefined &&
            runtimeValue.world.mapIdByLocation[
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
    const sourceMaps = Object.keys(runtimeValue.maps)
      .sort(compareIds)
      .filter(
        (mapId) =>
          mapId !== targetMapId &&
          transitionFor(mapId) !== null &&
          findWorldWaypointForMap(runtimeValue.world, mapId) !== null,
      );
    const sourceMapId = sourceMaps[0];
    if (sourceMapId === undefined) {
      throw new Error(`No route to the map ${targetMapId}.`);
    }
    await fastTravelToMap(sourceMapId);
    const transition = transitionFor(sourceMapId);
    if (transition === null) throw new Error(`No transition from ${sourceMapId}.`);
    await triggerEnter(transition, targetMapId);
  }

  async function ensureOnMap(mapId: string): Promise<void> {
    if (state().world?.mapId === mapId) return;
    const waypointId = findWorldWaypointForMap(
      requireValue(runtime, 'The content runtime is not loaded.').world,
      mapId,
    );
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
    targetPhase: import('@pokeworld/core').TimePhase | undefined,
  ): Promise<void> {
    if (targetPhase === undefined) return;
    if (state().save?.time.phase === targetPhase) return;
    if (state().service?.kind !== 'healing') await openHealingService();
    for (let guard = 0; guard < 5; guard += 1) {
      if (state().save?.time.phase === targetPhase) break;
      current!.bridge.dispatch({ type: 'heal.rest' });
      await tick();
      await current!.controller.flushAutosave();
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
    if (currentState.world === null) throw new Error('The world is not active.');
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
    current!.bridge.dispatch({ type: 'world.step', direction: chosen.direction });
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
        current!.bridge.dispatch({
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
            runtime!.game.progression,
          ).maxHp;
          const needsHeal =
            lead.currentHp <= maxHp * 0.4 || lead.status !== 'none';
          if (needsHeal && ownedItemCount(save, 'full-restore') > 0) {
            const beforeHeal = ownedItemCount(save, 'full-restore');
            current!.bridge.dispatch({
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
        current!.bridge.dispatch({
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
      current!.bridge.dispatch({ type: 'battle.end' });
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
      current!.bridge.dispatch({ type: 'progress.advance' });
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
      current!.bridge.dispatch({ type: 'evolution.cancel' });
      await tick();
    }
    if (state().evolution !== null) {
      throw new Error('A battle-end evolution offer did not close.');
    }
    await closeToOverworld();
    await current!.controller.flushAutosave();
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
    const before = logger.writes.length;
    current!.bridge.dispatch({ type: 'save.now' });
    await until(
      () => logger.writes.length > before && !state().busy,
      'manual save write',
      60_000,
    );
    if (state().saveStatus !== 'saved') {
      throw new Error(`The manual save did not succeed (${state().saveStatus}).`);
    }
    await current!.controller.flushAutosave();
  }

  async function storeNonStarterParty(): Promise<void> {
    const currentState = state();
    if (currentState.save === null) throw new Error('There is no active save.');
    const toStore = currentState.save.party.instances
      .filter((instance) => instance.id !== starterInstanceId)
      .map((instance) => instance.id);
    if (toStore.length === 0) return;
    await closeToOverworld();
    current!.bridge.dispatch({ type: 'menu.open' });
    await until(
      () => state().screen === 'pause' || state().menuStack.length > 0,
      'pause menu',
    );
    for (const instanceId of toStore) {
      current!.bridge.dispatch({ type: 'storage.deposit', instanceId });
      await tick();
    }
    const depositState = state();
    if (depositState.error !== null) {
      throw new Error(
        `Storing a party member failed: ${depositState.error.code}.`,
      );
    }
    current!.bridge.dispatch({ type: 'menu.back' });
    await until(
      () =>
        state().screen === 'overworld' &&
        state().menuStack.length === 0 &&
        state().service === null,
      'menu closed',
    );
    await manualSave();
  }

  async function continueSlot(): Promise<void> {
    current!.bridge.dispatch({ type: 'title.openSaveList' });
    await until(() => state().slotsLoaded, 'slot list');
    current!.bridge.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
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
      throw new Error('The save loaded from recovery instead of the active snapshot.');
    }
    await current!.controller.flushAutosave();
  }

  async function restartSession(): Promise<void> {
    const previous = current;
    if (previous !== null) {
      await previous.controller.flushAutosave();
      previous.controller.dispose();
    }
    const next = makeStack();
    current = next;
    if (completionPhase) {
      next.bridge.beginCompletion(
        requireValue<AcceptanceManifest>(
          manifest,
          'The acceptance manifest is not loaded.',
        ).seeds.completion,
      );
    }
    await next.controller.ready;
    await continueSlot();
    reloadCount += 1;
  }

  async function performBoundary(
    id: string,
    label: string,
    afterStepId: string | null,
  ): Promise<HeadlessBoundaryRecord> {
    await current!.controller.flushAutosave();
    const before = await current!.saveService.readSlot('slot-1');
    if (before.outcome !== 'loaded' || before.snapshot === undefined) {
      throw new Error(
        `The ${label} boundary did not load the active save (${before.outcome}).`,
      );
    }
    const beforeIssues = validateSaveSnapshot(
      before.snapshot,
      requireValue(runtime, 'The content runtime is not loaded.').facts,
    );
    if (beforeIssues.length > 0) {
      throw new Error(`The ${label} boundary save is invalid before reload.`);
    }
    const beforeCounts = snapshotCounts(before.snapshot);
    await restartSession();
    const afterSave = state().save;
    if (afterSave === null) {
      throw new Error(`The ${label} boundary did not restore a save.`);
    }
    const afterIssues = validateSaveSnapshot(
      afterSave,
      requireValue(runtime, 'The content runtime is not loaded.').facts,
    );
    if (afterIssues.length > 0) {
      throw new Error(`The ${label} boundary save is invalid after reload.`);
    }
    if (afterSave.checksum !== before.snapshot.checksum) {
      throw new Error(`The ${label} boundary changed the save checksum.`);
    }
    const afterCounts = snapshotCounts(afterSave);
    if (
      afterCounts.caughtSpecies !== beforeCounts.caughtSpecies ||
      afterCounts.uniqueSlotsAcquired !== beforeCounts.uniqueSlotsAcquired ||
      afterCounts.questsComplete !== beforeCounts.questsComplete
    ) {
      throw new Error(`The ${label} boundary changed the saved counts.`);
    }
    const record: HeadlessBoundaryRecord = {
      id,
      label,
      afterStepId,
      reloaded: true,
      outcome: before.outcome,
      activeSnapshotId: before.activeSnapshotId ?? null,
      checksum: before.snapshot.checksum,
      valid: true,
      caughtSpecies: beforeCounts.caughtSpecies,
      uniqueSlotsAcquired: beforeCounts.uniqueSlotsAcquired,
      questsComplete: beforeCounts.questsComplete,
      detail: 'reloaded through a fresh controller and IndexedDB save service',
    };
    collected.boundaries.push(record);
    return record;
  }

  async function startNewGame(): Promise<void> {
    current!.bridge.dispatch({ type: 'title.openSaveList' });
    await until(() => state().slotsLoaded, 'slot list');
    current!.bridge.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
    await until(() => state().screen === 'name-entry', 'name entry');
    current!.bridge.dispatch({
      type: 'newGame.submitName',
      name: 'Acceptance',
    });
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
    const route = planRouting.find(
      (candidate) => candidate.entryId === step.routeId,
    );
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
    const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
    for (const mapId of Object.keys(runtimeValue.maps).sort(compareIds)) {
      const map = runtimeValue.maps[mapId]!;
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
    const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
    for (const mapId of Object.keys(runtimeValue.maps).sort(compareIds)) {
      const map = runtimeValue.maps[mapId]!;
      if (map.objects.some((object) => object.kind === 'site' && object.id === siteId)) {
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
    }
    throw new Error(`Could not capture the unique ${speciesId}.`);
  }

  function interactionObjectId(interaction: Interaction): string {
    if (interaction.target.kind === 'npc') return interaction.target.castId;
    if (interaction.target.kind === 'object') return interaction.target.objectId;
    throw new Error(
      `The quest interaction ${interaction.id} targets a site, not an object.`,
    );
  }

  function interactionMapId(interaction: Interaction): string {
    const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
    if (interaction.target.kind === 'object') {
      const mapId =
        runtimeValue.world.mapIdByLocation[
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
      const mapId = Object.keys(runtimeValue.maps)
        .sort(compareIds)
        .find((candidate) =>
          runtimeValue.maps[candidate]!.objects.some(
            (object) =>
              object.kind === 'npc' && object.id === castId,
          ),
        );
      if (mapId === undefined) {
        throw new Error(`No map holds the NPC ${castId}.`);
      }
      return mapId;
    }
    throw new Error(`The quest interaction ${interaction.id} targets a site.`);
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
    const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
    for (const flag of needed) {
      if (state().save!.flags.includes(flag)) continue;
      const direct = runtimeValue.interactions
        .filter((interaction) => interactionEffectFlags(interaction).includes(flag))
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
          (handlerInteractions.length === 1 ? handlerInteractions[0] : undefined);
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
      if (progress?.status === 'complete' || progress?.beatId !== beat.id) break;
    }
  }

  async function executeQuestStep(
    step: AcquisitionPlanStep,
  ): Promise<{
    readonly instanceId: string;
    readonly handlers: readonly string[];
    readonly beats: readonly string[];
    readonly throws: number;
    readonly detail: string;
  }> {
    const questId = step.questId;
    if (questId === null) throw new Error('A quest step names no quest.');
    const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
    const quest = runtimeValue.quests.quests[questId];
    if (quest === undefined) throw new Error(`Unknown quest ${questId}.`);
    if (quest.kind !== 'legendary-mythical') {
      throw new Error(
        `The headless pilot does not drive the ${quest.kind} quest ${questId}.`,
      );
    }
    const unique = quest.uniqueEncounter;
    const uniqueMapId = findMapWithUniqueSpawn(unique.speciesId);
    if (!('lairId' in unique.site)) {
      throw new Error(
        `The headless pilot does not drive the Seam encounter for ${questId}.`,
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
          : quest.beats.find((candidate) => candidate.id === progress.beatId)) ??
        quest.beats[0];
      if (beat === undefined) throw new Error(`The quest ${questId} has no beats.`);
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
      const handlerInteractions = runtimeValue.interactions.filter(
        (interaction) => {
          if (interaction.handlerId === undefined) return false;
          const condition = conditionBeat(interaction.condition);
          return (
            condition?.questId === questId && condition.beatId === beat.id
          );
        },
      );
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
        throw new Error(`The quest ${questId} never ran the handler ${handlerId}.`);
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

  async function executeEvolutionStep(step: AcquisitionPlanStep): Promise<{
    readonly instanceId: string;
    readonly detail: string;
  }> {
    const dependency = step.dependsOn[0];
    if (step.dependsOn.length !== 1 || dependency === undefined) {
      throw new Error(`The evolution step ${step.id} does not name one source.`);
    }
    const instanceId = stepInstanceIds.get(dependency);
    if (instanceId === undefined) {
      throw new Error(
        `The evolution step ${step.id} has no instance from ${dependency}.`,
      );
    }
    const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
    const source = allInstances(snapshot()).find(
      (instance) => instance.id === instanceId,
    );
    if (source === undefined) {
      throw new Error(`The evolution source ${instanceId} is not owned.`);
    }
    const outcome = runtimeValue.game.progression.evolutionOutcomes.find(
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
    current!.bridge.dispatch({ type: 'menu.open' });
    await until(
      () => state().screen === 'pause' || state().menuStack.length > 0,
      'pause menu',
    );
    while (!state().save!.party.instances.some((instance) => instance.id === instanceId)) {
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
        current!.bridge.dispatch({
          type: 'storage.deposit',
          instanceId: victim.id,
        });
        await tick();
      } else {
        current!.bridge.dispatch({
          type: 'storage.withdraw',
          instanceId,
        });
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
      current!.bridge.dispatch({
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
      throw new Error(`The evolution source ${instanceId} could not reach level 100.`);
    }
    for (const condition of outcome.conditions) {
      if (condition.kind !== 'known-move-type') continue;
      const typeId = condition.typeId;
      const known = evolving.moves.some(
        (slot) =>
          runtimeValue.game.progression.moves[slot.moveId]?.type === typeId,
      );
      if (known) continue;
      const form = runtimeValue.game.progression.forms[evolving.formKey];
      if (form === undefined) {
        throw new Error(`The evolution source has no form ${evolving.formKey}.`);
      }
      const candidate = form.learnsetEntries.find(
        (entry) =>
          entry.methods.machine === true &&
          runtimeValue.game.progression.moves[entry.moveId]?.type === typeId,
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
      current!.bridge.dispatch({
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
        throw new Error(`The TM ${itemId} did not teach the fairy move.`);
      }
      evolving = next;
    }
    current!.bridge.dispatch({ type: 'evolution.request', instanceId });
    await until(() => state().evolution !== null, 'evolution offer');
    const offer = state().evolution!.offers.find(
      (candidate) => candidate.instanceId === instanceId,
    );
    if (offer === undefined) {
      throw new Error(`The evolution source ${instanceId} was offered no outcome.`);
    }
    const option = offer.options.find(
      (candidate) =>
        candidate.targetFormKey === step.target.formKey && !candidate.disabled,
    );
    if (option === undefined) {
      throw new Error(
        `The evolution to ${step.target.formKey} is unavailable: ${offer.options
          .map((candidate) => `${candidate.targetFormKey}:${candidate.disabledReason ?? 'ok'}`)
          .join(', ')}.`,
      );
    }
    current!.bridge.dispatch({
      type: 'evolution.select',
      outcomeId: option.outcomeId,
    });
    await tick();
    current!.bridge.dispatch({ type: 'evolution.confirm' });
    await until(() => state().evolution?.scene !== null && state().evolution?.scene !== undefined, 'evolution scene');
    current!.bridge.dispatch({ type: 'evolution.advance' });
    await tick();
    current!.bridge.dispatch({ type: 'evolution.advance' });
    await until(() => {
      const evolution = state().evolution;
      return (
        evolution === null ||
        evolution.refusal !== null ||
        evolution.scene?.committed === true ||
        evolution.scene?.done === true
      );
    }, 'evolution commit');
    if (state().evolution?.refusal !== null && state().evolution?.refusal !== undefined) {
      throw new Error(
        `The evolution to ${step.target.formKey} was refused: ${state().evolution!.refusal!.text}`,
      );
    }
    current!.bridge.dispatch({ type: 'evolution.advance' });
    await until(
      () => state().evolution === null && !state().busy,
      'evolution finish',
    );
    await current!.controller.flushAutosave();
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

  async function ensureLastHealingPoint(): Promise<void> {
    if (state().save?.lastHealingPoint !== null && state().save?.lastHealingPoint !== undefined) {
      return;
    }
    if (state().service?.kind !== 'healing') await openHealingService();
    current!.bridge.dispatch({ type: 'heal.healParty' });
    await tick();
    await current!.controller.flushAutosave();
    await closeToOverworld();
  }

  function fakeOkWrite(): SaveWriteResult {
    return {
      ok: true,
      slotId: 'slot-1',
      snapshotId: 'headless-s13',
      summary: summarizeSaveSnapshot(snapshot()),
    };
  }

  async function runMatrixSubcases(): Promise<void> {
    const s15Handlers: Record<
      string,
      () => void
    > = {
      'S15.rng-stream': () => {
        expectSchemaRejects('rngState');
        expectSchemaRejects('rng');
        const keys = collectSnapshotKeys(snapshot());
        if (keys.some((key) => /rng|random/i.test(key))) {
          throw new Error('The save snapshot carries an RNG stream field.');
        }
      },
      'S15.starter-regeneration-seed': () => {
        expectSchemaRejects('starterSeed');
        expectSchemaRejects('regenerationSeed');
        const value = snapshot();
        if (Object.keys(value.starterRoll).sort().join(',') !== 'candidates') {
          throw new Error('The starter roll carries a field besides candidates.');
        }
        const keys = collectSnapshotKeys(value);
        if (keys.some((key) => /seed/i.test(key))) {
          throw new Error('The save snapshot carries a seed field.');
        }
        const chosen = value.chosenStarter;
        if (
          chosen !== null &&
          !value.starterRoll.candidates.some(
            (candidate) => candidate.speciesId === chosen.speciesId,
          )
        ) {
          throw new Error('The chosen starter is not in the persisted roll.');
        }
      },
      'S15.in-progress-battle': () => {
        expectSchemaRejects('battle');
        expectSchemaRejects('battleState');
        const keys = collectSnapshotKeys(snapshot());
        if (keys.some((key) => /battle/i.test(key))) {
          throw new Error('The save snapshot carries an in-progress battle.');
        }
      },
      'S15.pending-unique-instance': () => {
        expectSchemaRejects('pendingUniqueInstance');
        expectSchemaRejects('pendingUnique');
        const value = snapshot();
        const keys = collectSnapshotKeys(value);
        if (keys.some((key) => /pendingUnique/i.test(key))) {
          throw new Error('The save snapshot carries a pending unique instance.');
        }
        const allowed = new Set(['speciesId', 'state', 'ownerInstanceId']);
        for (const slot of value.uniqueSlots) {
          if (!Object.keys(slot).every((key) => allowed.has(key))) {
            throw new Error('A unique slot carries a field outside its shape.');
          }
        }
      },
      'S15.transient-dialogue': () => {
        expectSchemaRejects('dialogue');
        expectSchemaRejects('dialogueCursor');
        const keys = collectSnapshotKeys(snapshot());
        if (keys.some((key) => /dialogue/i.test(key))) {
          throw new Error('The save snapshot carries transient dialogue state.');
        }
      },
      'S15.device-settings': () => {
        expectSchemaRejects('deviceSettings');
        expectSchemaRejects('settings');
        const keys = collectSnapshotKeys(snapshot());
        if (
          keys.includes('deviceSettings') ||
          keys.includes('settings') ||
          keys.includes('audio')
        ) {
          throw new Error('The save snapshot carries device settings.');
        }
      },
      'S15.derived-weather': () => {
        expectSchemaRejects('weather');
        expectSchemaRejects('derived');
        const value = snapshot();
        if (Object.keys(value.time).sort().join(',') !== 'phase,progress') {
          throw new Error('The save time state carries a derived field.');
        }
        const keys = collectSnapshotKeys(value);
        if (keys.some((key) => /weather/i.test(key))) {
          throw new Error('The save snapshot carries derived weather.');
        }
      },
    };
    const s13Handlers: Record<string, () => Promise<void> | void> = {
      'S13.triggers': async () => {
        for (const trigger of SAVE_AUTOSAVE_TRIGGERS) {
          const before = await current!.saveService.readSlot('slot-1');
          const result = await current!.controller.commitAutosave(trigger);
          if (!result.ok) {
            throw new Error(`The autosave trigger ${trigger} failed: ${result.reason}.`);
          }
          const after = await current!.saveService.readSlot('slot-1');
          if (
            after.outcome !== 'loaded' ||
            after.activeSnapshotId === before.activeSnapshotId
          ) {
            throw new Error(`The autosave trigger ${trigger} wrote no active snapshot.`);
          }
        }
      },
      'S13.debounce': async () => {
        const calls: string[] = [];
        const scheduler = createAutosaveScheduler({
          write: async (trigger) => {
            calls.push(trigger);
            return fakeOkWrite();
          },
          debounceMs: 30,
        });
        scheduler.trigger('battle-end');
        scheduler.trigger('quest-beat');
        await delay(10);
        if (calls.length !== 0 || !scheduler.isPending()) {
          throw new Error('The autosave debounce did not collapse the trigger burst.');
        }
        await until(() => calls.length === 1, 'debounce write', 5000);
        await scheduler.whenIdle();
        if (calls.join(',') !== 'quest-beat') {
          throw new Error('The autosave debounce did not keep the last trigger.');
        }
        scheduler.dispose();
      },
      'S13.single-flight': async () => {
        const calls: string[] = [];
        const resolvers: Array<(result: SaveWriteResult) => void> = [];
        const scheduler = createAutosaveScheduler({
          write: (trigger) => {
            calls.push(trigger);
            return new Promise<SaveWriteResult>((resolve) => {
              resolvers.push(resolve);
            });
          },
          debounceMs: 30,
        });
        scheduler.trigger('battle-end');
        await until(() => calls.length === 1, 'single-flight first write', 5000);
        if (!scheduler.isWriting()) {
          throw new Error('The first autosave write was not in flight.');
        }
        scheduler.trigger('quest-beat');
        scheduler.trigger('evolution');
        await delay(80);
        if (calls.length !== 1) {
          throw new Error('A second autosave write started while one was in flight.');
        }
        resolvers.shift()!(fakeOkWrite());
        await until(() => calls.length === 2, 'single-flight follow-up', 5000);
        if (calls.join(',') !== 'battle-end,evolution') {
          throw new Error('The single-flight follow-up did not keep the last trigger.');
        }
        resolvers.shift()!(fakeOkWrite());
        await scheduler.whenIdle();
        scheduler.dispose();
      },
      'S13.tab-hidden': async () => {
        const before = await current!.saveService.readSlot('slot-1');
        current!.controller.triggerAutosave('tab-hidden');
        await current!.controller.flushAutosave();
        const after = await current!.saveService.readSlot('slot-1');
        if (
          after.outcome !== 'loaded' ||
          after.activeSnapshotId === before.activeSnapshotId
        ) {
          throw new Error('The tab-hidden best-effort write did not commit.');
        }
      },
      'S13.whiteout-not-save-point': () => {
        const currentState = state();
        if (currentState.save?.lastHealingPoint === null || currentState.save?.lastHealingPoint === undefined) {
          throw new Error('The whiteout check needs a last healing point.');
        }
        const result = handleAppCommand(
          currentState,
          { type: 'world.whiteout' },
          { game: runtime!.game },
        );
        if (result.effects.some((effect) => effect.type.startsWith('save.'))) {
          throw new Error('A whiteout produced a save effect.');
        }
        if (
          result.state.save?.location === null ||
          result.state.save?.location === undefined ||
          result.state.save.location.zoneId !==
            currentState.save.lastHealingPoint.zoneId ||
          result.state.save.location.subAreaId !==
            currentState.save.lastHealingPoint.subAreaId ||
          result.state.save.location.anchorId !==
            currentState.save.lastHealingPoint.anchorId
        ) {
          throw new Error('The whiteout did not return to the last healing point.');
        }
      },
      'S13.manual-save-safe-states': () => {
        const currentState = state();
        const context = { game: runtime!.game };
        const safe = handleAppCommand(currentState, { type: 'save.now' }, context);
        if (
          !safe.effects.some((effect) => effect.type === 'save.writeCurrent')
        ) {
          throw new Error('A safe manual save produced no write effect.');
        }
        const busy = handleAppCommand(
          { ...currentState, busy: true },
          { type: 'save.now' },
          context,
        );
        const logOpen = handleAppCommand(
          {
            ...currentState,
            messageLog: { ...currentState.messageLog, open: true },
          },
          { type: 'save.now' },
          context,
        );
        const blocked = handleAppCommand(
          { ...currentState, blockers: ['battle'] },
          { type: 'save.now' },
          context,
        );
        for (const [label, outcome] of [
          ['busy', busy],
          ['message-log', logOpen],
          ['battle-blocker', blocked],
        ] as const) {
          if (outcome.effects.some((effect) => effect.type === 'save.writeCurrent')) {
            throw new Error(`A manual save was allowed in the ${label} state.`);
          }
        }
      },
    };
    for (const id of S15_GREEN_SUBCASES) {
      const handler = s15Handlers[id];
      if (handler === undefined) throw new Error(`No S15 handler for ${id}.`);
      await recorder.check(id, handler);
    }
    await ensureLastHealingPoint();
    for (const id of S13_GREEN_SUBCASES) {
      const handler = s13Handlers[id];
      if (handler === undefined) throw new Error(`No S13 handler for ${id}.`);
      await recorder.check(id, handler);
    }
  }

  function expectSchemaRejects(field: string): void {
    const base = withoutChecksum(snapshot());
    if (!saveSnapshotBodyV2Schema.safeParse(base).success) {
      throw new Error('The save snapshot body is not schema-valid before mutation.');
    }
    if (
      saveSnapshotBodyV2Schema.safeParse({ ...base, [field]: 1 }).success
    ) {
      throw new Error(`The save schema accepts the transient field "${field}".`);
    }
  }

  async function runFaultInjection(): Promise<void> {
    await until(() => {
      const next = state();
      return (
        next.phase === 'overworld' &&
        next.screen === 'overworld' &&
        !next.busy &&
        next.dialogue === null &&
        next.blockers.length === 0
      );
    }, 'fault-injection safe state');
    await current!.controller.flushAutosave();
    const beforeQuota = await current!.saveService.readSlot('slot-1');
    const writesBeforeQuota = logger.writes.length;
    current!.bridge.setSaveWriteFailure('quota');
    current!.bridge.dispatch({ type: 'save.now' });
    await until(
      () => {
        const next = state();
        return !next.busy && next.saveStatus === 'failed';
      },
      'quota failure',
      30_000,
    );
    const afterQuota = await current!.saveService.readSlot('slot-1');
    if (
      afterQuota.activeSnapshotId !== beforeQuota.activeSnapshotId ||
      logger.writes.length !== writesBeforeQuota
    ) {
      throw new Error('The quota failure changed the active save or wrote a snapshot.');
    }
    current!.bridge.setSaveWriteFailure(null);
    current!.bridge.dispatch({ type: 'save.retryPending' });
    await until(
      () =>
        logger.writes.length > writesBeforeQuota &&
        !state().busy &&
        state().saveStatus === 'saved',
      'quota retry',
      30_000,
    );
    const retried = await current!.saveService.readSlot('slot-1');
    if (
      retried.outcome !== 'loaded' ||
      retried.activeSnapshotId === beforeQuota.activeSnapshotId
    ) {
      throw new Error('The quota retry did not commit a new active snapshot.');
    }
    const beforeBarrier = await current!.saveService.readSlot('slot-1');
    const writesBeforeBarrier = logger.writes.length;
    current!.bridge.armSaveBarrier('headless-barrier');
    const reached = current!.bridge.waitForSaveBarrier();
    current!.bridge.dispatch({ type: 'save.now' });
    await Promise.race([
      reached,
      delay(10_000).then(() => {
        throw new Error('The pre-commit save barrier was never reached.');
      }),
    ]);
    const held = state();
    if (logger.writes.length !== writesBeforeBarrier) {
      throw new Error('The save reached IndexedDB before the barrier was released.');
    }
    if (!held.busy && held.saveStatus !== 'saving') {
      throw new Error('The held save did not report as saving.');
    }
    current!.bridge.releaseSaveBarrier();
    await until(
      () =>
        logger.writes.length > writesBeforeBarrier &&
        !state().busy &&
        state().saveStatus === 'saved',
      'barrier release',
      30_000,
    );
    const afterBarrier = await current!.saveService.readSlot('slot-1');
    if (
      afterBarrier.outcome !== 'loaded' ||
      afterBarrier.activeSnapshotId === beforeBarrier.activeSnapshotId
    ) {
      throw new Error('The barrier release did not commit the save.');
    }
    collected.faultInjection = {
      quota: {
        failedAsReported: true,
        activeSnapshotUnchanged: true,
        retrySucceeded: true,
      },
      barrier: {
        heldBeforeCommit: true,
        releasedAndCommitted: true,
      },
    };
  }

  try {
    assertWithinBudget();
    const validation = await recorder.check(
      'headless.production-validation',
      async () => {
        const report = await runProductionValidation(contentDir, {
          m2Gate: true,
          acceptanceManifestPath,
        });
        collected.content = {
          validationOk: report.ok,
          validationIssueCount: report.issues.length,
          buildOk: false,
          counts: numericCounts(report.counts),
        };
        if (!report.ok) {
          throw new Error(
            `Production validation failed: ${report.issues
              .slice(0, 5)
              .map((issue) => `${issue.code} ${issue.location}`)
              .join('; ')}`,
          );
        }
        collected.contentVersion = report.contentVersion ?? null;
        return report;
      },
      {
        detail: (report) =>
          `${report.counts.species ?? 0} species, ${report.counts.moves ?? 0} moves, ${report.counts.abilities ?? 0} abilities, ${report.counts.items ?? 0} items`,
      },
    );
    void validation;
    assertWithinBudget();

    await recorder.check('headless.content-build', async () => {
      rmSync(contentOutDir, { recursive: true, force: true });
      mkdirSync(contentOutDir, { recursive: true });
      const report = await runProductionContentBuild(contentDir, contentOutDir, {
        m2Gate: true,
        acceptanceManifestPath,
      });
      collected.content = {
        ...collected.content,
        buildOk: report.ok,
        counts: numericCounts(report.counts),
      };
      if (!report.ok) {
        throw new Error(
          `Production content build failed: ${report.issues
            .slice(0, 5)
            .map((issue) => `${issue.code} ${issue.location}`)
            .join('; ')}`,
        );
      }
    });
    assertWithinBudget();

    const contentManifest = JSON.parse(
      readFileSync(path.join(contentOutDir, 'manifest.json'), 'utf8'),
    ) as ContentManifest;
    collected.contentVersion = contentManifest.contentVersion;
    collected.contentFormatVersion = contentManifest.formatVersion;
    collected.saveSchemaVersion = SAVE_SCHEMA_VERSION;

    const manifestValidation = await recorder.check(
      'headless.acceptance-manifest',
      async () => {
        const raw = JSON.parse(
          readFileSync(acceptanceManifestPath, 'utf8'),
        ) as unknown;
        const validationResult = validateAcceptanceManifest(raw, {
          contentVersion: contentManifest.contentVersion,
          contentFormatVersion: CONTENT_FORMAT_VERSION,
          saveSchemaVersion: SAVE_SCHEMA_VERSION,
          manifestVersion: ACCEPTANCE_MANIFEST_VERSION,
          requirePlanHash: true,
        });
        if (validationResult.manifest === null) {
          throw new Error(
            `The acceptance manifest is invalid: ${validationResult.issues
              .map((issue) => `${issue.code} ${issue.location}`)
              .join('; ')}`,
          );
        }
        if (validationResult.issues.length > 0) {
          throw new Error(
            `The acceptance manifest does not match this content: ${validationResult.issues
              .map((issue) => `${issue.code} ${issue.location}`)
              .join('; ')}`,
          );
        }
        manifest = validationResult.manifest;
        collected.manifestVersion = manifest.manifestVersion;
        collected.planHash = manifest.planHash;
        collected.seeds = { ...manifest.seeds };
        return manifest;
      },
      {
        detail: (value) =>
          `manifest v${value.manifestVersion}, content ${value.contentVersion}, plan ${value.planHash ?? 'absent'}`,
      },
    );
    void manifestValidation;
    assertWithinBudget();

    await recorder.check(
      'headless.acquisition-plan',
      async () => {
        const report = await runProductionAcquisitionPlan(contentDir, {
          acceptanceManifestPath,
        });
        if (!report.ok || report.plan === null || report.planHash === null) {
          throw new Error(
            `The production acquisition plan is missing or invalid: ${report.issues
              .slice(0, 5)
              .map((issue) => `${issue.code} ${issue.location}`)
              .join('; ')}`,
          );
        }
        const manifestValue = requireValue(
          manifest,
          'The acceptance manifest is not loaded.',
        );
        if (manifestValue.plan === null || manifestValue.planHash === null) {
          throw new Error('The acceptance manifest records no plan.');
        }
        if (canonicalJson(report.plan) !== canonicalJson(manifestValue.plan)) {
          throw new Error(
            'The content-derived acquisition plan differs from the recorded manifest plan.',
          );
        }
        if (report.planHash !== manifestValue.planHash) {
          throw new Error(
            'The content-derived acquisition plan hash differs from the recorded manifest hash.',
          );
        }
        if (report.plan.contentVersion !== manifestValue.contentVersion) {
          throw new Error(
            'The acquisition plan content version differs from the acceptance manifest.',
          );
        }
        plan = report.plan;
        return report.plan;
      },
      {
        detail: (value) =>
          `${value.steps.length} steps, ${value.targets.speciesIds.length} species, ${value.counts.quests} quests`,
      },
    );
    assertWithinBudget();

    const planValue = requireValue<AcquisitionPlan>(
      plan,
      'The acquisition plan is not loaded.',
    );
    const manifestValue = requireValue<AcceptanceManifest>(
      manifest,
      'The acceptance manifest is not loaded.',
    );

    const session = await openContent(
      contentManifest,
      new DirectoryChunkSource(path.join(contentOutDir, 'chunks')),
    );
    runtime = await loadRuntime(session);

    await recorder.check(
      'headless.matrices',
      async () => {
        const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
        const scopeSpecies = new Set(planValue.targets.speciesIds);
        const scopeFormKeys = runtimeValue.facts.forms
          .filter((form) => scopeSpecies.has(form.speciesId))
          .map((form) => form.key);
        const uniqueQuests = Object.values(runtimeValue.quests.quests)
          .filter(
            (quest): quest is Extract<typeof quest, { kind: 'legendary-mythical' }> =>
              quest.kind === 'legendary-mythical',
          )
          .map((quest) => ({
            questId: quest.id,
            speciesId: quest.speciesId,
            acquisition: quest.uniqueEncounter.acquisition,
          }));
        const uniqueMatrix = deriveUniqueSlotMatrix(
          {
            contentVersion: runtimeValue.session.contentVersion,
            species: runtimeValue.facts.species,
            uniqueSpeciesIds: runtimeValue.facts.uniqueSpeciesIds,
            forms: runtimeValue.facts.forms,
            uniqueEvolutionRoutes:
              runtimeValue.facts.uniqueEvolutionRoutes ?? [],
            perSaveAlternatives: runtimeValue.facts.perSaveAlternatives,
            uniqueQuests,
          },
          {
            speciesIds: planValue.targets.speciesIds,
            formKeys: scopeFormKeys,
            questIds: planValue.scope.questIds,
          },
        );
        const expectedUniquePending = expectedUniquePendingRows(
          runtimeValue.facts,
          runtimeValue.quests,
          {
            speciesIds: planValue.targets.speciesIds,
            formKeys: scopeFormKeys,
            questIds: planValue.scope.questIds,
          },
        );
        if (
          uniqueMatrix.rows.map((row) => row.id).join(',') !==
          UNIQUE_SLOT_MATRIX_ROW_IDS.join(',')
        ) {
          throw new Error('The unique-slot matrix did not derive all 21 rows.');
        }
        if (
          uniqueMatrix.pendingRowIds.join(',') !== expectedUniquePending.join(',')
        ) {
          throw new Error(
            `The U-matrix pending rows "${uniqueMatrix.pendingRowIds.join(',')}" differ from the content-derived pending rows "${expectedUniquePending.join(',')}".`,
          );
        }
        for (const row of uniqueMatrix.rows) {
          if (row.status === 'pending-content' && row.pendingContentIds.length === 0) {
            throw new Error(`The pending U row "${row.id}" names no missing content.`);
          }
          if (row.status === 'green' && row.pendingContentIds.length > 0) {
            throw new Error(`The green U row "${row.id}" still names pending content.`);
          }
        }
        if (
          uniqueMatrix.pendingContentIds.join(',') !==
          sortedUnique(
            uniqueMatrix.rows.flatMap((row) => row.pendingContentIds),
          ).join(',')
        ) {
          throw new Error('The U-matrix pending-content union is inconsistent.');
        }

        const saveMatrix = deriveSaveIntegrityMatrix(
          {
            contentVersion: runtimeValue.session.contentVersion,
            facts: runtimeValue.facts,
            saveSchemaVersion: SAVE_SCHEMA_VERSION,
            fixtureSchemaVersions: fixtureSchemaVersions(fixtureDir),
            migrations: SAVE_MIGRATIONS.map(({ from, to }) => ({ from, to })),
            autosaveTriggers: SAVE_AUTOSAVE_TRIGGERS,
          },
          {
            speciesIds: planValue.targets.speciesIds,
            formKeys: scopeFormKeys,
          },
        );
        if (
          saveMatrix.rows.map((row) => row.id).join(',') !==
          SAVE_INTEGRITY_MATRIX_ROW_IDS.join(',')
        ) {
          throw new Error('The save-integrity matrix did not derive all 16 rows.');
        }
        const allSpecies = runtimeValue.facts.species
          .map((species) => species.id)
          .sort(compareIds);
        const missingSpecies = allSpecies.filter(
          (speciesId) => !scopeSpecies.has(speciesId),
        );
        const allBattleForms = runtimeValue.facts.forms
          .filter((form) => form.kind === 'battle')
          .map((form) => form.key)
          .sort(compareIds);
        const scopeForms = new Set(scopeFormKeys);
        const missingBattleForms = allBattleForms.filter(
          (formKey) => !scopeForms.has(formKey),
        );
        const expectedPendingSubcases: string[] = [];
        if (missingSpecies.length > 0) {
          expectedPendingSubcases.push(S13_PENDING_SUBCASE);
        }
        if (missingBattleForms.length > 0) {
          expectedPendingSubcases.push(S15_PENDING_SUBCASE);
        }
        if (
          saveMatrix.pendingSubcaseIds.join(',') !==
          expectedPendingSubcases.join(',')
        ) {
          throw new Error(
            `The S-matrix pending subcases "${saveMatrix.pendingSubcaseIds.join(',')}" differ from the content-derived pending subcases "${expectedPendingSubcases.join(',')}".`,
          );
        }
        const expectedPendingContent = sortedUnique([
          ...missingSpecies,
          ...missingBattleForms,
        ]);
        if (
          saveMatrix.pendingContentIds.join(',') !==
          expectedPendingContent.join(',')
        ) {
          throw new Error(
            'The S-matrix pending-content set is not the exact content-derived missing set.',
          );
        }
        const s13 = saveMatrix.rows.find((row) => row.id === 'S13');
        const s15 = saveMatrix.rows.find((row) => row.id === 'S15');
        if (s13 === undefined || s15 === undefined) {
          throw new Error('The save-integrity matrix is missing S13 or S15.');
        }
        if (
          s13.pendingContentIds.join(',') !== missingSpecies.join(',') ||
          s15.pendingContentIds.join(',') !== missingBattleForms.join(',')
        ) {
          throw new Error('The S13/S15 pending-content sets are not exact.');
        }
        for (const subcase of s13.subcases) {
          if (subcase.status === 'green') {
            recorder.registerRequired(subcase.id);
            if (
              !(S13_GREEN_SUBCASES as readonly string[]).includes(subcase.id)
            ) {
              throw new Error(
                `No headless check exists for the green S13 subcase "${subcase.id}".`,
              );
            }
          } else {
            collected.pending.push({
              id: subcase.id,
              pendingContentIds: [...subcase.pendingContentIds],
            });
          }
        }
        for (const subcase of s15.subcases) {
          if (subcase.status === 'green') {
            recorder.registerRequired(subcase.id);
            if (
              !(S15_GREEN_SUBCASES as readonly string[]).includes(subcase.id)
            ) {
              throw new Error(
                `No headless check exists for the green S15 subcase "${subcase.id}".`,
              );
            }
          } else {
            collected.pending.push({
              id: subcase.id,
              pendingContentIds: [...subcase.pendingContentIds],
            });
          }
        }
        for (const row of uniqueMatrix.rows) {
          if (row.status === 'pending-content') {
            collected.pending.push({
              id: row.id,
              pendingContentIds: [...row.pendingContentIds],
            });
          }
        }
        collected.matrices = {
          unique: matrixSummary(uniqueMatrix),
          saveIntegrity: matrixSummary(saveMatrix),
        };
        return { uniqueMatrix, saveMatrix, missingSpecies, missingBattleForms };
      },
      {
        detail: (value) =>
          `U pending ${value.uniqueMatrix.pendingRowIds.join(',')}; S pending subcases ${value.saveMatrix.pendingSubcaseIds.join(',')} (${value.missingSpecies.length} species, ${value.missingBattleForms.length} battle forms missing)`,
      },
    );
    assertWithinBudget();

    access = bootstrapAccessFromWorld(
      requireValue(runtime, 'The content runtime is not loaded.').world,
    );
    random = createSeededRandomSource(manifestValue.seeds.bootstrap);
    ids = createDeterministicIdGenerator(manifestValue.seeds.bootstrap);
    current = makeStack();
    await current.controller.ready;

    await recorder.check('headless.bootstrap.new-game', async () => {
      await startNewGame();
      const pending = requireValue(state().save, 'There is no starter-pending save.');
      const candidateIds = pending.starterRoll.candidates.map(
        (candidate) => candidate.speciesId,
      );
      if (candidateIds.length !== 6) {
        throw new Error(`The starter roll offered ${candidateIds.length} candidates.`);
      }
      if (new Set(candidateIds).size !== candidateIds.length) {
        throw new Error('The starter roll repeated a candidate.');
      }
      if (candidateIds[0] !== planValue.starter.speciesId) {
        throw new Error(
          `The bootstrap seed rolled ${candidateIds[0]}, but the manifest plan starts with ${planValue.starter.speciesId}.`,
        );
      }
      current!.bridge.dispatch({
        type: 'starter.confirm',
        speciesId: planValue.starter.speciesId,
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
      starterInstanceId = requireValue(
        state().save?.chosenStarter?.instanceId ?? null,
        'The starter was not committed.',
      );
      current!.bridge.dispatch({ type: 'handoff.begin' });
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
      current!.bridge.dispatch({ type: 'intro.begin' });
      await until(() => state().screen === 'intro', 'intro');
      current!.bridge.dispatch({ type: 'world.enter' });
      await until(() => {
        const next = state();
        return (
          next.phase === 'overworld' &&
          next.world !== null &&
          !next.busy &&
          !next.world.transitioning
        );
      }, 'overworld after new game', 60_000);
      await current!.controller.flushAutosave();
      stepInstanceIds.set(planValue.starter.stepId, starterInstanceId!);
      return `bootstrap seed ${manifestValue.seeds.bootstrap}: rolled ${candidateIds.join(', ')}; chose ${planValue.starter.speciesId} (${starterInstanceId})`;
    });
    assertWithinBudget();

    await recorder.check('headless.bootstrap.checkpoint', async () => {
      const result = await current!.bridge.bootstrapLoadout({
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
      await current!.controller.flushAutosave();
      const checkpoint = snapshot();
      const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
      const issues = validateSaveSnapshot(checkpoint, runtimeValue.facts);
      if (issues.length > 0) {
        throw new Error(
          `The bootstrap checkpoint is invalid: ${issues
            .slice(0, 5)
            .map((issue) => `${issue.code} ${issue.location}`)
            .join('; ')}`,
        );
      }
      const caught = caughtSpeciesIds(checkpoint);
      if (caught.length !== 1 || caught[0] !== planValue.starter.speciesId) {
        throw new Error(
          `The bootstrap checkpoint caught ${caught.join(', ')} instead of the starter.`,
        );
      }
      if (obtainedVariantFlags(checkpoint).length !== 0) {
        throw new Error('The bootstrap checkpoint obtained a variant flag.');
      }
      if (checkpoint.uniqueSlots.some((slot) => slot.state === 'acquired')) {
        throw new Error('The bootstrap checkpoint acquired a unique slot.');
      }
      if (completedQuestIds(checkpoint).length !== 0) {
        throw new Error('The bootstrap checkpoint completed a quest.');
      }
      const accessValue = requireValue(access, 'The bootstrap access is not derived.');
      const fieldAbilities = sortedUnique(checkpoint.world.fieldAbilities);
      const waypoints = sortedUnique(checkpoint.world.discoveredWaypoints);
      for (const ability of accessValue.fieldAbilityIds) {
        if (!fieldAbilities.includes(ability)) {
          throw new Error(`The bootstrap checkpoint lacks the field ability ${ability}.`);
        }
      }
      for (const waypoint of accessValue.waypointIds) {
        if (!waypoints.includes(waypoint)) {
          throw new Error(`The bootstrap checkpoint lacks the waypoint ${waypoint}.`);
        }
      }
      if (!checkpoint.flags.includes('world.handoff-complete')) {
        throw new Error('The bootstrap checkpoint did not finish onboarding.');
      }
      for (const limit of runtimeValue.game.save.itemLimits ?? []) {
        for (const itemId of limit.itemIds) {
          if (ownedItemCount(checkpoint, itemId) !== 0) {
            throw new Error(
              `The bootstrap checkpoint carries the per-save-limited item ${itemId}.`,
            );
          }
        }
      }
      const exported = await current!.bridge.exportSaveFile('slot-1');
      if (exported === null) {
        throw new Error('The bootstrap checkpoint could not be exported.');
      }
      writeFileSync(bootstrapSavePath, exported.text, 'utf8');
      collected.artifacts = {
        ...collected.artifacts,
        bootstrapSave: bootstrapSavePath,
      };
      collected.bootstrap = {
        starterSpeciesId: planValue.starter.speciesId,
        starterInstanceId,
        caughtSpeciesIds: caught,
        variantFlags: obtainedVariantFlags(checkpoint),
        uniqueSlotsAcquired: checkpoint.uniqueSlots.filter(
          (slot) => slot.state === 'acquired',
        ).length,
        completedQuests: completedQuestIds(checkpoint),
        fieldAbilityIds: fieldAbilities,
        discoveredWaypoints: waypoints,
        checkpointValid: true,
        snapshotId: result.write.ok ? result.write.snapshotId : null,
        checksum: checkpoint.checksum,
      };
      return `level 100, ${caught.length} caught species, ${waypoints.length} waypoints, ${fieldAbilities.length} field abilities`;
    });
    assertWithinBudget();

    await recorder.check('headless.bootstrap.boundary', async () => {
      const record = await performBoundary(
        'bootstrap',
        'bootstrap checkpoint',
        null,
      );
      return `${record.id}: ${record.checksum}`;
    });
    current!.bridge.beginCompletion(manifestValue.seeds.completion);
    completionPhase = true;

    await recorder.check('headless.unique.initial-ledger', async () => {
      const save = snapshot();
      const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
      const uniqueIds = new Set(runtimeValue.facts.uniqueSpeciesIds);
      if (save.uniqueSlots.length !== uniqueIds.size) {
        throw new Error(
          `The initial unique ledger has ${save.uniqueSlots.length} rows, expected ${uniqueIds.size}.`,
        );
      }
      if (save.uniqueSlots.some((slot) => slot.state !== 'unacquired')) {
        throw new Error('The initial unique ledger has an acquired slot.');
      }
      if (allInstances(save).some((instance) => uniqueIds.has(instance.speciesId))) {
        throw new Error('The initial save owns a unique instance.');
      }
      const uniqueQuestIds = new Set(
        Object.values(runtimeValue.quests.quests)
          .filter((quest) => quest.kind === 'legendary-mythical')
          .map((quest) => quest.id),
      );
      if (
        completedQuestIds(save).some((questId) => uniqueQuestIds.has(questId))
      ) {
        throw new Error('The initial save completed a unique quest.');
      }
      return `${save.uniqueSlots.length} rows, all unacquired`;
    });
    assertWithinBudget();

    await recorder.check('headless.plan.routes', async () => {
      const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
      const zoneIds = new Set(planValue.scope.zoneIds);
      planRouting = [];
      const wildSteps = planValue.steps.filter((step) => step.kind === 'wild');
      for (const step of wildSteps) {
        const entry = await runtimeValue.session.getWildEntry(step.routeId);
        if (entry.speciesId !== step.target.speciesId) {
          throw new Error(
            `The route ${step.routeId} resolves ${entry.speciesId}, not ${step.target.speciesId}.`,
          );
        }
        const appearances = runtimeValue.appearances.filter(
          (appearance) =>
            appearance.entryId === step.routeId &&
            zoneIds.has(appearance.zoneId),
        );
        let chosen: (typeof planRouting)[number] | null = null;
        for (const mapId of Object.keys(runtimeValue.maps).sort(compareIds)) {
          const map = runtimeValue.maps[mapId]!;
          const mapAppearances = appearances.filter((appearance) =>
            map.spawns.some(
              (spawn) =>
                spawn.role === 'wild' && spawn.referenceId === appearance.id,
            ),
          );
          if (mapAppearances.length === 0) continue;
          const waypointId = findWorldWaypointForMap(runtimeValue.world, mapId);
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
        planRouting.push(chosen);
      }
      if (planRouting.length !== wildSteps.length) {
        throw new Error('Not every wild plan step has a slice route.');
      }
      return `${planRouting.length} wild routes across ${new Set(planRouting.map((route) => route.mapId)).size} maps`;
    });
    assertWithinBudget();

    const planSteps = planValue.steps;
    const lastStep = planSteps[planSteps.length - 1];
    if (lastStep === undefined) {
      throw new Error('The acquisition plan has no steps.');
    }
    const beforeLast = planSteps[planSteps.length - 2] ?? null;
    const lastWild =
      [...planSteps].reverse().find((step) => step.kind === 'wild') ?? null;
    const lastQuest =
      [...planSteps].reverse().find((step) => step.kind === 'quest') ?? null;
    for (const step of planSteps) {
      recorder.registerRequired(`plan.step:${step.id}`);
    }
    for (const step of planSteps) {
      if (step.id === lastStep.id) {
        await recorder.check('headless.boundary.last-target-before', async () => {
          const record = await performBoundary(
            'before-last-target',
            'before the final target',
            beforeLast?.id ?? null,
          );
          return `${record.id}: ${record.checksum}`;
        });
      }
      const scenarioSeed = deriveScenarioSeed(
        manifestValue.seeds.completion,
        `plan:${step.id}`,
      );
      current!.bridge.seedSession(scenarioSeed);
      const writesBefore = step.kind === 'starter' ? 0 : logger.writes.length;
      const started = Date.now();
      await recorder.check(`plan.step:${step.id}`, async () => {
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
          if (instanceId !== starterInstanceId) {
            throw new Error('The bootstrap starter instance changed.');
          }
          detail = 'starter committed by the bootstrap new game';
        } else if (step.kind === 'wild') {
          const result = await executeWildStep(step);
          instanceId = result.instanceId;
          throws = result.throws;
          detail = result.detail;
        } else if (step.kind === 'evolution') {
          const result = await executeEvolutionStep(step);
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
          throw new Error(`The headless pilot cannot execute the step kind ${step.kind}.`);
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
          if (
            slot?.state !== 'acquired' ||
            slot.ownerInstanceId !== instanceId
          ) {
            throw new Error(
              `The quest step ${step.id} did not fill the unique slot.`,
            );
          }
          if (
            step.questId === null ||
            !completedQuestIds(snapshot()).includes(step.questId)
          ) {
            throw new Error(`The quest step ${step.id} did not complete its quest.`);
          }
        }
        stepInstanceIds.set(step.id, instanceId);
        const executedMs = Date.now() - started;
        const writesAfter = logger.writes.length;
        if (step.kind === 'starter') {
          if (writesAfter <= 0) {
            throw new Error('The bootstrap new game performed no save write.');
          }
        } else if (writesAfter <= writesBefore) {
          throw new Error(`The step ${step.id} performed no save write.`);
        }
        const boundary = await performBoundary(
          `after-step:${step.id}`,
          `after plan step ${step.id}`,
          step.id,
        );
        stepEvidence.push({
          id: step.id,
          kind: step.kind,
          targetSpeciesId: step.target.speciesId,
          scenarioSeed,
          instanceId,
          durationMs: executedMs,
          writesBefore,
          writesAfter,
          throws,
          ...(handlers.length === 0 ? {} : { handlers }),
          ...(beats.length === 0 ? {} : { beats }),
          detail: `${detail}; boundary ${boundary.id}`,
        });
        return `${detail}; ${throws} throws; writes ${writesBefore}->${writesAfter}`;
      });
      assertWithinBudget();
    }

    collected.completion = {
      planStepCount: planSteps.length,
      executedStepCount: stepEvidence.length,
      wildSteps: planSteps.filter((step) => step.kind === 'wild').length,
      evolutionSteps: planSteps.filter((step) => step.kind === 'evolution')
        .length,
      questSteps: planSteps.filter((step) => step.kind === 'quest').length,
      throws: stepEvidence.reduce((sum, step) => sum + step.throws, 0),
      steps: [...stepEvidence],
    };

    await recorder.check('headless.boundary.zone-batch', async () => {
      if (lastWild === null) {
        throw new Error('The plan has no wild acquisition to batch.');
      }
      const record = collected.boundaries.find(
        (boundary) =>
          boundary.afterStepId === lastWild.id &&
          boundary.label === `after plan step ${lastWild.id}`,
      );
      if (record === undefined || !record.reloaded || !record.valid) {
        throw new Error(
          `No reloaded valid boundary follows the last wild acquisition ${lastWild.id}.`,
        );
      }
      return `${record.id}: ${record.checksum}`;
    });
    await recorder.check('headless.boundary.unique', async () => {
      if (lastQuest === null) {
        throw new Error('The plan has no unique quest to checkpoint.');
      }
      const record = collected.boundaries.find(
        (boundary) =>
          boundary.afterStepId === lastQuest.id &&
          boundary.label === `after plan step ${lastQuest.id}`,
      );
      if (record === undefined || !record.reloaded || !record.valid) {
        throw new Error(
          `No reloaded valid boundary follows the unique quest ${lastQuest.id}.`,
        );
      }
      return `${record.id}: ${record.checksum}`;
    });
    await recorder.check('headless.boundary.last-target-after', async () => {
      const record = collected.boundaries.find(
        (boundary) =>
          boundary.afterStepId === lastStep.id &&
          boundary.label === `after plan step ${lastStep.id}`,
      );
      if (record === undefined || !record.reloaded || !record.valid) {
        throw new Error(
          `No reloaded valid boundary follows the final target ${lastStep.id}.`,
        );
      }
      return `${record.id}: ${record.checksum}`;
    });

    const runtimeValue = requireValue(runtime, 'The content runtime is not loaded.');
    const expectedUniqueSpecies = sortedUnique(
      planSteps
        .map((step) => step.target.speciesId)
        .filter((speciesId) =>
          runtimeValue.facts.uniqueSpeciesIds.includes(speciesId),
        ),
    );

    await recorder.check('headless.completion.final', async () => {
      const save = snapshot();
      const targets = new Set(planValue.targets.speciesIds);
      const caught = caughtSpeciesIds(save);
      if (caught.length !== targets.size) {
        throw new Error(
          `The final save caught ${caught.length} species, expected ${targets.size}.`,
        );
      }
      const missing = [...targets].filter(
        (speciesId) => !caught.includes(speciesId),
      );
      if (missing.length > 0) {
        throw new Error(`The final save is missing ${missing.join(', ')}.`);
      }
      const extra = caught.filter((speciesId) => !targets.has(speciesId));
      if (extra.length > 0) {
        throw new Error(`The final save caught out-of-scope species ${extra.join(', ')}.`);
      }
      const flags = obtainedVariantFlags(save);
      const expectedFlags = sortedUnique(planValue.targets.variantFormKeys);
      if (flags.join(',') !== expectedFlags.join(',')) {
        throw new Error(
          `The final variant flags "${flags.join(',')}" differ from "${expectedFlags.join(',')}".`,
        );
      }
      const acquired = uniqueSlotOwnerSummary(save).map((slot) => slot.speciesId);
      if (acquired.join(',') !== expectedUniqueSpecies.join(',')) {
        throw new Error(
          `The final unique slots "${acquired.join(',')}" differ from "${expectedUniqueSpecies.join(',')}".`,
        );
      }
      const expectedQuests = sortedUnique(
        planSteps
          .map((step) => step.questId)
          .filter((questId): questId is string => questId !== null),
      );
      const completed = completedQuestIds(save);
      for (const questId of expectedQuests) {
        if (!completed.includes(questId)) {
          throw new Error(`The final save did not complete ${questId}.`);
        }
      }
      const full = save.completion.marks.includes('pokedex-complete');
      const allSpecies = runtimeValue.facts.species.length;
      if (caught.length < allSpecies && full) {
        throw new Error('The slice save marked the full Pokédex complete.');
      }
      if (caught.length === allSpecies && !full) {
        throw new Error('The full Pokédex save lacks its completion mark.');
      }
      return `${caught.length}/${targets.size} target species, ${flags.length} variant flags, ${acquired.length} unique slots, ${completed.length} completed quests`;
    });

    await recorder.check('headless.final.save-valid', async () => {
      const issues = validateSaveSnapshot(snapshot(), runtimeValue.facts);
      if (issues.length > 0) {
        throw new Error(
          `The final save is invalid: ${issues
            .slice(0, 5)
            .map((issue) => `${issue.code} ${issue.location}`)
            .join('; ')}`,
        );
      }
      return 'production save invariants pass';
    });

    await recorder.check('headless.final.no-new-fields', async () => {
      const expected = Object.keys(saveSnapshotV2Schema.shape).sort(compareIds);
      const actual = Object.keys(snapshot()).sort(compareIds);
      if (actual.join(',') !== expected.join(',')) {
        throw new Error(
          `The final save fields "${actual.join(',')}" differ from the schema "${expected.join(',')}".`,
        );
      }
      return `${actual.length} schema fields, no additions`;
    });

    await recorder.check('headless.unique.final-ledger', async () => {
      const save = snapshot();
      const acquired = uniqueSlotOwnerSummary(save);
      if (acquired.length !== expectedUniqueSpecies.length) {
        throw new Error(
          `The final unique ledger has ${acquired.length} acquired slots, expected ${expectedUniqueSpecies.length}.`,
        );
      }
      for (const owner of acquired) {
        if (!expectedUniqueSpecies.includes(owner.speciesId)) {
          throw new Error(`The unique slot ${owner.speciesId} was not in the plan.`);
        }
        const instances = allInstances(save).filter(
          (instance) => instance.speciesId === owner.speciesId,
        );
        if (
          instances.length !== 1 ||
          instances[0]!.id !== owner.ownerInstanceId
        ) {
          throw new Error(
            `The unique ${owner.speciesId} does not have exactly its owner instance.`,
          );
        }
        const released = releaseInstance(save, owner.ownerInstanceId, runtimeValue.facts);
        if (released.ok || released.reason !== 'unique-cannot-release') {
          throw new Error(`The unique ${owner.speciesId} could be released.`);
        }
      }
      for (const slot of save.uniqueSlots) {
        if (expectedUniqueSpecies.includes(slot.speciesId)) continue;
        if (slot.state !== 'unacquired') {
          throw new Error(`The out-of-plan unique ${slot.speciesId} is acquired.`);
        }
        if (allInstances(save).some((instance) => instance.speciesId === slot.speciesId)) {
          throw new Error(`The out-of-plan unique ${slot.speciesId} has an instance.`);
        }
      }
      const uniqueQuestIds = new Set(
        Object.values(runtimeValue.quests.quests)
          .filter((quest) => quest.kind === 'legendary-mythical')
          .map((quest) => quest.id),
      );
      const completedUniqueQuests = completedQuestIds(save).filter((questId) =>
        uniqueQuestIds.has(questId),
      );
      const expectedUniqueQuests = sortedUnique(
        planSteps
          .map((step) => step.questId)
          .filter(
            (questId): questId is string =>
              questId !== null && uniqueQuestIds.has(questId),
          ),
      );
      if (
        completedUniqueQuests.join(',') !== expectedUniqueQuests.join(',')
      ) {
        throw new Error(
          `The final unique quests "${completedUniqueQuests.join(',')}" differ from "${expectedUniqueQuests.join(',')}".`,
        );
      }
      return `${acquired.length} acquired unique slots, one owner each, release refused`;
    });

    await recorder.check('headless.boundary.export-import', async () => {
      await current!.controller.flushAutosave();
      const before = await current!.saveService.readSlot('slot-1');
      if (before.outcome !== 'loaded' || before.snapshot === undefined) {
        throw new Error('There is no active save to export.');
      }
      const file = await current!.bridge.exportSaveFile('slot-1');
      if (file === null) throw new Error('The active save could not be exported.');
      const imported = await current!.bridge.importSaveFile('slot-1', file.text);
      if (!imported.ok) {
        throw new Error(`The exported save could not be imported: ${imported.message}`);
      }
      const afterImport = await current!.saveService.readSlot('slot-1');
      if (
        afterImport.outcome !== 'loaded' ||
        afterImport.snapshot?.checksum !== before.snapshot.checksum
      ) {
        throw new Error('The save import changed the active checksum.');
      }
      const boundary = await performBoundary(
        'export-import',
        'after export and import',
        lastStep.id,
      );
      return `${file.filename}; checksum ${afterImport.snapshot.checksum}; ${boundary.id}`;
    });

    await runMatrixSubcases();
    assertWithinBudget();

    await recorder.check('headless.save.fault-injection', async () => {
      await runFaultInjection();
      return 'quota failed truthfully and retried; pre-commit barrier held and released';
    });

    await recorder.check('headless.save.write-service', async () => {
      if (logger.writes.length === 0) {
        throw new Error('The lane performed no save writes.');
      }
      const failed = logger.writes.filter((write) => !write.ok);
      if (failed.length > 0) {
        throw new Error(
          `The production save service refused ${failed.length} writes.`,
        );
      }
      for (const step of stepEvidence) {
        if (step.writesAfter <= step.writesBefore) {
          throw new Error(`The step ${step.id} has no production save write.`);
        }
      }
      return `${logger.writes.length} production save writes, all successful`;
    });

    await recorder.check('headless.final.artifact', async () => {
      await current!.controller.flushAutosave();
      const file = await current!.bridge.exportSaveFile('slot-1');
      if (file === null) throw new Error('The final save could not be exported.');
      writeFileSync(finalSavePath, file.text, 'utf8');
      collected.artifacts = {
        ...collected.artifacts,
        finalSave: finalSavePath,
      };
      return `${file.filename} (${file.text.length} bytes)`;
    });

    await recorder.check('headless.offline', async () => {
      if (networkRequests !== 0) {
        throw new Error(
          `The headless lane made ${networkRequests} network requests.`,
        );
      }
      return 'no network request was attempted';
    });

    assertWithinBudget();
    const finalSnapshot = snapshot();
    const finalRead = await current!.saveService.readSlot('slot-1');
    if (finalRead.outcome !== 'loaded' || finalRead.snapshot === undefined) {
      throw new Error('The final active save could not be loaded.');
    }
    const finalIssues = validateSaveSnapshot(finalSnapshot, runtimeValue.facts);
    const targets = new Set(planValue.targets.speciesIds);
    const caught = caughtSpeciesIds(finalSnapshot);
    collected.final = {
      caughtSpecies: caught.length,
      targetSpeciesCaught: caught.filter((speciesId) => targets.has(speciesId))
        .length,
      targetSpeciesTotal: targets.size,
      variantFlags: obtainedVariantFlags(finalSnapshot).length,
      targetVariantFlags: planValue.targets.variantFormKeys.length,
      uniqueSlotsAcquired: finalSnapshot.uniqueSlots.filter(
        (slot) => slot.state === 'acquired',
      ).length,
      uniqueSlotsTotal: finalSnapshot.uniqueSlots.length,
      uniqueSlotOwners: uniqueSlotOwnerSummary(finalSnapshot),
      completedQuests: completedQuestIds(finalSnapshot),
      completionMarks: [...finalSnapshot.completion.marks].sort(compareIds),
      fullPokedexComplete: finalSnapshot.completion.marks.includes(
        'pokedex-complete',
      ),
      saveFields: Object.keys(finalSnapshot).sort(compareIds),
      valid: finalIssues.length === 0,
      activeSnapshotId: finalRead.activeSnapshotId ?? null,
      checksum: finalSnapshot.checksum,
    };
    collected.save = {
      writeCount: logger.writes.length,
      successfulWrites: logger.writes.filter((write) => write.ok).length,
      failedWrites: logger.writes.filter((write) => !write.ok).length,
      writes: [...logger.writes],
      autosaveTriggerCounts: { ...autosaveTriggerCounts },
      validationIssueCount: finalIssues.length,
    };

    const report = finish();
    const reportValidation = validateHeadlessEvidenceReport(report);
    const finalReport: HeadlessEvidenceReport = reportValidation.ok
      ? report
      : {
          ...report,
          status: 'failed',
          errors: [...report.errors, ...reportValidation.issues],
        };
    writeReport(finalReport);
    if (current !== null) current.controller.dispose();
    globalThis.fetch = originalFetch;
    return finalReport;
  } catch (error) {
    collected.errors.push(errorMessage(error));
    recorder.fail('headless.fatal', error);
    const report = finish();
    const reportValidation = validateHeadlessEvidenceReport(report);
    const finalReport: HeadlessEvidenceReport = reportValidation.ok
      ? report
      : {
          ...report,
          status: 'failed',
          errors: [...report.errors, ...reportValidation.issues],
        };
    writeReport(finalReport);
    if (current !== null) {
      try {
        current.controller.dispose();
      } catch {
        // The lane is already failing; disposal is best effort.
      }
    }
    globalThis.fetch = originalFetch;
    return finalReport;
  }
}
