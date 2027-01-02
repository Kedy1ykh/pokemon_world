import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AZELF_THREE_REFUSALS_HANDLER_ID,
  DIALGA_REPEATING_NOON_HANDLER_ID,
  MESPRIT_ROAMING_HEART_HANDLER_ID,
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  UXIE_FORBIDDEN_INDEX_HANDLER_ID,
  advanceQuests,
  calculateInstanceStats,
  conditionFactsFromSave,
  createSaveExportEnvelope,
  experienceForLevel,
  isTileBlocked,
  parseSaveExport,
  questSchema,
  releaseInstance,
  replaceSaveBody,
  runQuestHandler,
  serializeSaveFile,
  stepPlayer,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
  type RuntimeMapRecord,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  createAppController,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadQuestCatalog,
  loadWorldCatalog,
  selectDialogueView,
  selectJournalView,
  type AppController,
  type AudioService,
  type DialogueCatalog,
  type QuestCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  expectIssuePrefix,
  repoRoot,
  runCli,
} from './support/content-fixtures';
import { gameSnapshot } from './support/game-content';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import { SAVE_FIXTURE_PATH } from './support/save-fixture';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import {
  faceAndInteract,
  faceAndInteractDismissingTriggers,
  pathToAdjacent,
  tileBounds,
} from './support/world-navigation';

const UXIE_QUEST_ID = 'legendary.uxie';
const MESPRIT_QUEST_ID = 'legendary.mesprit';
const AZELF_QUEST_ID = 'legendary.azelf';
const DIALGA_QUEST_ID = 'legendary.dialga';

function trialResult(
  handlerId: string,
  ownerQuestId: string,
  flags: readonly string[],
  interactionId: string,
) {
  const snapshot = gameSnapshot({ flags });
  return runQuestHandler(
    {
      handlerId,
      ownerQuestId,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId,
    },
    PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
    PRODUCTION_QUEST_HANDLER_REGISTRY,
  );
}

function effectsFor(
  handlerId: string,
  ownerQuestId: string,
  flags: readonly string[],
  interactionId: string,
): readonly unknown[] {
  const result = trialResult(handlerId, ownerQuestId, flags, interactionId);
  if (!result.ok) throw new Error(result.reason);
  return result.effects;
}

function chosenFlags(
  handlerId: string,
  ownerQuestId: string,
  flags: readonly string[],
  interactionId: string,
): string[] {
  return effectsFor(handlerId, ownerQuestId, flags, interactionId)
    .filter(
      (effect): effect is { choose: string } =>
        typeof effect === 'object' && effect !== null && 'choose' in effect,
    )
    .map((effect) => effect.choose);
}

function loadQuest(fileName: string) {
  const parsed = questSchema.parse(
    JSON.parse(
      readFileSync(
        path.join(repoRoot, `content/quests/quests/${fileName}`),
        'utf8',
      ),
    ),
  );
  if (parsed.kind !== 'legendary-mythical') {
    throw new Error(`${fileName} must be a Legendary/Mythical quest.`);
  }
  return parsed;
}

const uxieQuest = loadQuest('legendary.uxie.json');
const mespritQuest = loadQuest('legendary.mesprit.json');
const azelfQuest = loadQuest('legendary.azelf.json');
const dialgaQuest = loadQuest('legendary.dialga.json');

function progressionJson(quest: {
  readonly leads: readonly unknown[];
  readonly beats: readonly {
    readonly objectives: readonly unknown[];
    readonly completeWhen?: unknown;
  }[];
}): string {
  return JSON.stringify({
    leads: quest.leads,
    beats: quest.beats.map((beat) => ({
      objectives: beat.objectives,
      ...(beat.completeWhen === undefined
        ? {}
        : { completeWhen: beat.completeWhen }),
    })),
  });
}

function flagGroups(): Record<string, string> {
  const registry = JSON.parse(
    readFileSync(path.join(repoRoot, 'content/quests/flags.json'), 'utf8'),
  ) as { flags: { id: string; group?: string }[] };
  const groups: Record<string, string> = {};
  for (const flag of registry.flags) {
    if (flag.group !== undefined) groups[flag.id] = flag.group;
  }
  return groups;
}

function withFlags(
  snapshot: SaveSnapshot,
  added: readonly string[],
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    flags: [...new Set([...snapshot.flags, ...added])],
  });
}

function withUniqueSlot(
  snapshot: SaveSnapshot,
  speciesId: string,
  state: 'acquired' | 'unacquired',
): SaveSnapshot {
  const slots = snapshot.uniqueSlots.some(
    (slot) => slot.speciesId === speciesId,
  )
    ? snapshot.uniqueSlots
    : [...snapshot.uniqueSlots, { speciesId, state: 'unacquired' as const }];
  return replaceSaveBody(snapshot, {
    uniqueSlots: slots.map((slot) =>
      slot.speciesId === speciesId
        ? state === 'acquired'
          ? {
              speciesId,
              state: 'acquired' as const,
              ownerInstanceId: `${speciesId}-owner`,
            }
          : { speciesId, state: 'unacquired' as const }
        : slot,
    ),
  });
}

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

let content: ProductionSaveContent;
let game: GameContent;
let world: WorldCatalog;
let questCatalog: QuestCatalog;
let dialogue: DialogueCatalog;
let battleContent: BattleContent;

const fixture = JSON.parse(
  readFileSync(SAVE_FIXTURE_PATH, 'utf8'),
) as SaveSnapshot;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [game, world, questCatalog, dialogue, battleContent] = await Promise.all([
    loadGameplayContent(content.session),
    loadWorldCatalog(content.session),
    loadQuestCatalog(content.session),
    loadDialogueCatalog(content.session),
    loadBattleContent(content.session),
  ]);
}, 180000);

afterAll(cleanupTempDirs);

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 4000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected production-content state was not reached.');
}

class RecordingAudio implements AudioService {
  unlocked = true;
  readonly music: string[] = [];
  readonly stingers: string[] = [];
  readonly sfx: string[] = [];
  readonly cries: string[] = [];
  isSuspended(): boolean {
    return false;
  }
  getMix() {
    return { music: 0.7, sfx: 0.8, cries: 0.7, muted: false };
  }
  setMix(): void {}
  async unlock(): Promise<void> {}
  async suspend(): Promise<void> {}
  async resume(): Promise<void> {}
  async playMusic(assetId: string): Promise<void> {
    this.music.push(assetId);
  }
  async stopMusic(): Promise<void> {}
  currentMusicId(): string | null {
    return this.music[this.music.length - 1] ?? null;
  }
  async playStinger(assetId: string): Promise<void> {
    this.stingers.push(assetId);
  }
  async playSfx(assetId: string): Promise<void> {
    this.sfx.push(assetId);
  }
  async playCry(formKey: string): Promise<void> {
    this.cries.push(formKey);
  }
  async playAmbience(): Promise<void> {}
  async stopAmbience(): Promise<void> {}
  async preloadSfx(): Promise<void> {}
  dispose(): void {}
}

function seededSave(input: {
  readonly questId?: string;
  readonly beatId?: string;
  readonly flags: readonly string[];
  readonly location: LocationState;
}): SaveSnapshot {
  const party = fixture.party.instances.map((instance) => {
    if (instance.id !== 'pokemon-1') return instance;
    const species = game.progression.species[instance.speciesId];
    if (species === undefined) throw new Error('Missing Eevee species facts.');
    const leveled = {
      ...instance,
      level: 50,
      experience: experienceForLevel(species.growthRate, 50),
    };
    const maxHp = calculateInstanceStats(leveled, game.progression).maxHp;
    return { ...leveled, currentHp: maxHp };
  });
  return replaceSaveBody(fixture, {
    party: { instances: party },
    location: input.location,
    quests:
      input.questId !== undefined && input.beatId !== undefined
        ? {
            [input.questId]: {
              status: 'active' as const,
              beatId: input.beatId,
            },
          }
        : {},
    flags: [...input.flags],
    bag: {
      items: [{ itemId: 'master-ball', quantity: 1 }],
      keyItems: [],
      tms: [],
    },
  });
}

function atLocation(location: LocationState): SaveSnapshot {
  return replaceSaveBody(fixture, { location, quests: {}, flags: [] });
}

function makeController(
  memory: MemorySaveServiceHandle,
  audio: RecordingAudio,
): AppController {
  let counter = 0;
  return createAppController({
    save: memory.service,
    catalog: content.catalog,
    facts: content.facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: { nextUint32: () => 0 },
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    game,
    quests: questCatalog,
    battleContent: async () => battleContent,
    audio,
  });
}

async function continueJourney(controller: AppController): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'overworld' && state.world !== null && !state.busy;
  });
}

interface Journey {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
  readonly audio: RecordingAudio;
}

async function openJourney(snapshot: SaveSnapshot): Promise<Journey> {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  const audio = new RecordingAudio();
  const controller = makeController(memory, audio);
  await continueJourney(controller);
  return { controller, memory, audio };
}

async function resumeJourney(
  memory: MemorySaveServiceHandle,
): Promise<Journey> {
  const audio = new RecordingAudio();
  const controller = makeController(memory, audio);
  await continueJourney(controller);
  return { controller, memory, audio };
}

async function closeDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await until(() => !controller.store.getState().busy);
  }
  await until(() => controller.store.getState().dialogue === null);
}

async function advanceToPrompt(controller: AppController) {
  for (let guard = 0; guard < 20; guard += 1) {
    const view = selectDialogueView(controller.store.getState());
    if (view === null) throw new Error('The dialogue closed before its prompt.');
    if (view.kind === 'prompt') return view;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue never reached its prompt.');
}

async function choosePromptOption(
  controller: AppController,
  optionIndex: number,
): Promise<void> {
  const prompt = await advanceToPrompt(controller);
  expect(prompt.kind).toBe('prompt');
  controller.dispatch({ type: 'dialogue.choose', optionIndex });
  await until(() => !controller.store.getState().busy);
  await closeDialogue(controller);
}

async function interact(
  controller: AppController,
  objectId: string,
  options: { readonly field?: boolean; readonly dismissTriggers?: boolean } = {},
): Promise<void> {
  if (options.dismissTriggers === true) {
    await faceAndInteractDismissingTriggers(controller, objectId);
  } else {
    await faceAndInteract(controller, objectId);
  }
  expect(controller.store.getState().error).toBeNull();
}

function spawnTilesOf(map: RuntimeMapRecord): Set<string> {
  return new Set(map.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`));
}

function assertPropReachable(
  map: RuntimeMapRecord,
  start: { readonly tileX: number; readonly tileY: number },
  objectId: string,
): void {
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined || target.kind === 'light') {
    throw new Error(`Unknown interactable map object ${objectId}.`);
  }
  const route = pathToAdjacent(
    map,
    { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
    tileBounds(map, target),
    spawnTilesOf(map),
  );
  expect(route.length).toBeGreaterThanOrEqual(0);
}

function assertSpawnApproachable(
  map: RuntimeMapRecord,
  start: { readonly tileX: number; readonly tileY: number },
  spawnId: string,
): void {
  const spawn = map.spawns.find((candidate) => candidate.id === spawnId);
  if (spawn === undefined) throw new Error(`Unknown spawn ${spawnId}.`);
  expect(isTileBlocked(map, spawn.tileX, spawn.tileY)).toBe(false);
  const route = pathToAdjacent(
    map,
    { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
    tileBounds(map, {
      x: spawn.tileX * 16,
      y: spawn.tileY * 16,
      width: 16,
      height: 16,
    }),
    spawnTilesOf(map),
  );
  expect(route.length).toBeGreaterThanOrEqual(0);
}

function playerStart(map: RuntimeMapRecord) {
  const spawn = map.spawns.find(
    (candidate) => candidate.role === 'player-start',
  );
  if (spawn === undefined) {
    throw new Error(`${map.id} needs a player-start spawn.`);
  }
  return spawn;
}

function entrySpawn(map: RuntimeMapRecord, anchorId: string) {
  const spawn = map.spawns.find(
    (candidate) => candidate.anchorId === anchorId,
  );
  if (spawn === undefined) {
    throw new Error(`${map.id} needs the entry anchor ${anchorId}.`);
  }
  return spawn;
}

/**
 * The four rooms share the Heart-Cut room layout: the entry sits at the
 * bottom centre and the unique waits on the far side of the central wall
 * block. This route walks around that block to the unique tile.
 */
async function walkToUnique(controller: AppController): Promise<void> {
  const directions = [
    'left',
    'left',
    'left',
    'up',
    'up',
    'up',
    'up',
    'right',
    'right',
    'right',
    'up',
    'up',
  ] as const;
  for (const direction of directions) {
    if (controller.store.getState().battle !== null) break;
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
  }
  await until(() => controller.store.getState().battle !== null);
}

interface UniqueScenario {
  readonly questId: string;
  readonly beatId: string;
  readonly flags: readonly string[];
  readonly zoneId: string;
  readonly subAreaId: string;
  readonly entryAnchor: string;
  readonly spawnId: string;
  readonly speciesId: string;
  readonly level: number;
  readonly worldChangeFlag: string;
  readonly discoveryId: string;
  readonly itemId?: string;
}

function scenarioSnapshot(scenario: UniqueScenario): SaveSnapshot {
  return seededSave({
    questId: scenario.questId,
    beatId: scenario.beatId,
    flags: scenario.flags,
    location: {
      zoneId: scenario.zoneId,
      subAreaId: scenario.subAreaId,
      anchorId: scenario.entryAnchor,
    },
  });
}

describe('Gen IV-A code-owned handlers', () => {
  it('declares and implements one scoped species handler per quest', () => {
    const declarations = PRODUCTION_QUEST_HANDLER_REGISTRY.filter(
      (declaration) =>
        declaration.scope.startsWith('legendary.') &&
        [
          UXIE_QUEST_ID,
          MESPRIT_QUEST_ID,
          AZELF_QUEST_ID,
          DIALGA_QUEST_ID,
        ].includes(declaration.scope),
    );
    expect(declarations.map((declaration) => declaration.id)).toEqual([
      UXIE_FORBIDDEN_INDEX_HANDLER_ID,
      MESPRIT_ROAMING_HEART_HANDLER_ID,
      AZELF_THREE_REFUSALS_HANDLER_ID,
      DIALGA_REPEATING_NOON_HANDLER_ID,
    ]);
    for (const declaration of declarations) {
      expect(declaration.milestone).toBe('M3');
      expect(
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[declaration.id],
      ).toBeTypeOf('function');
    }
  });

  it('rejects the Gen IV-A handlers when invoked under another quest scope', () => {
    const cases: readonly (readonly [string, string, string])[] = [
      [UXIE_FORBIDDEN_INDEX_HANDLER_ID, MESPRIT_QUEST_ID, 'uxie-page-1'],
      [MESPRIT_ROAMING_HEART_HANDLER_ID, AZELF_QUEST_ID, 'mesprit-joy-act'],
      [
        AZELF_THREE_REFUSALS_HANDLER_ID,
        DIALGA_QUEST_ID,
        'azelf-stepping-stone-1',
      ],
      [DIALGA_REPEATING_NOON_HANDLER_ID, UXIE_QUEST_ID, 'dialga-mark-water'],
    ];
    for (const [handlerId, ownerQuestId, interactionId] of cases) {
      const result = trialResult(handlerId, ownerQuestId, [], interactionId);
      expect(result).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    }
  });

  it('declares every ordered trial pair in one exclusive group per step', () => {
    const groups = flagGroups();
    const pairs: [string, string][] = [
      ...[1, 2, 3].flatMap((n): [string, string][] => [
        [
          `legendary.uxie.index-${n}-held`,
          `legendary.uxie.index-${n}-unheld`,
        ],
        [
          `legendary.uxie.niche-${n}-held`,
          `legendary.uxie.niche-${n}-unheld`,
        ],
        [
          `legendary.mesprit.path-${n}-held`,
          `legendary.mesprit.path-${n}-unheld`,
        ],
        [
          `legendary.mesprit.lock-${n}-held`,
          `legendary.mesprit.lock-${n}-unheld`,
        ],
        [
          `legendary.azelf.crossing-${n}-held`,
          `legendary.azelf.crossing-${n}-unheld`,
        ],
      ]),
      ...['water', 'bell', 'shadow'].flatMap((key): [string, string][] => [
        [
          `legendary.dialga.mark-${key}-held`,
          `legendary.dialga.mark-${key}-unheld`,
        ],
        [
          `legendary.dialga.loop-${key}-held`,
          `legendary.dialga.loop-${key}-unheld`,
        ],
      ]),
      ...['shadow', 'bell', 'water'].map(
        (key): [string, string] => [
          `legendary.dialga.hand-${key}-held`,
          `legendary.dialga.hand-${key}-unheld`,
        ],
      ),
    ];
    for (const [held, reset] of pairs) {
      expect(groups[held], held).toBeDefined();
      expect(groups[held], held).toBe(groups[reset]);
    }
    const groupNames = pairs.map(([held]) => groups[held]);
    expect(new Set(groupNames).size).toBe(groupNames.length);
  });
});

describe('Uxie trial handler', () => {
  it('answers pages only while the blank memory-tag is carried', () => {
    expect(
      effectsFor(
        UXIE_FORBIDDEN_INDEX_HANDLER_ID,
        UXIE_QUEST_ID,
        [],
        'uxie-page-1',
      ),
    ).toEqual([]);
    expect(
      effectsFor(
        UXIE_FORBIDDEN_INDEX_HANDLER_ID,
        UXIE_QUEST_ID,
        ['world.uxie.blank-tag-taken'],
        'uxie-page-1',
      ),
    ).toEqual(
      expect.arrayContaining([
        { setFlag: 'legendary.uxie.page-1' },
        { setFlag: 'legendary.uxie.memory-1-restored' },
      ]),
    );
  });

  it('reads the three tags in order and resets the whole reading on a wrong order', () => {
    expect(
      chosenFlags(
        UXIE_FORBIDDEN_INDEX_HANDLER_ID,
        UXIE_QUEST_ID,
        ['legendary.uxie.index-1-held'],
        'uxie-lake-read-2',
      ),
    ).toEqual(['legendary.uxie.index-2-held']);
    expect(
      chosenFlags(
        UXIE_FORBIDDEN_INDEX_HANDLER_ID,
        UXIE_QUEST_ID,
        ['legendary.uxie.index-1-held'],
        'uxie-lake-read-3',
      ),
    ).toEqual([
      'legendary.uxie.index-1-unheld',
      'legendary.uxie.index-2-unheld',
      'legendary.uxie.index-3-unheld',
    ]);
    expect(
      chosenFlags(
        UXIE_FORBIDDEN_INDEX_HANDLER_ID,
        UXIE_QUEST_ID,
        ['legendary.uxie.index-1-held', 'legendary.uxie.index-2-held'],
        'uxie-lake-read-2',
      ),
    ).toEqual([]);
  });

  it('places the three eye-niches in order and resets them all when the eyes open', () => {
    expect(
      chosenFlags(
        UXIE_FORBIDDEN_INDEX_HANDLER_ID,
        UXIE_QUEST_ID,
        [],
        'uxie-eye-niche-1',
      ),
    ).toEqual(['legendary.uxie.niche-1-held']);
    expect(
      chosenFlags(
        UXIE_FORBIDDEN_INDEX_HANDLER_ID,
        UXIE_QUEST_ID,
        ['legendary.uxie.niche-1-held'],
        'uxie-eye-niche-3',
      ),
    ).toEqual([
      'legendary.uxie.niche-1-unheld',
      'legendary.uxie.niche-2-unheld',
      'legendary.uxie.niche-3-unheld',
    ]);
    expect(
      chosenFlags(
        UXIE_FORBIDDEN_INDEX_HANDLER_ID,
        UXIE_QUEST_ID,
        ['legendary.uxie.niche-1-held', 'legendary.uxie.niche-2-held'],
        'uxie-open-eyes',
      ),
    ).toEqual([
      'legendary.uxie.niche-1-unheld',
      'legendary.uxie.niche-2-unheld',
      'legendary.uxie.niche-3-unheld',
    ]);
  });
});

describe('Mesprit trial handler', () => {
  it('fills a feeling and its bowl at each of the three feeling-sites', () => {
    expect(
      effectsFor(
        MESPRIT_ROAMING_HEART_HANDLER_ID,
        MESPRIT_QUEST_ID,
        [],
        'mesprit-sorrow-act',
      ),
    ).toEqual(
      expect.arrayContaining([
        { setFlag: 'legendary.mesprit.sorrow-feeling' },
        { setFlag: 'legendary.mesprit.sorrow-bowl' },
      ]),
    );
  });

  it('walks the lit path in order and returns to the last marker on a wrong step', () => {
    expect(
      chosenFlags(
        MESPRIT_ROAMING_HEART_HANDLER_ID,
        MESPRIT_QUEST_ID,
        [
          'legendary.mesprit.joy-bowl',
          'legendary.mesprit.sorrow-bowl',
          'legendary.mesprit.pain-bowl',
        ],
        'mesprit-path-1',
      ),
    ).toEqual(['legendary.mesprit.path-1-held']);
    expect(
      chosenFlags(
        MESPRIT_ROAMING_HEART_HANDLER_ID,
        MESPRIT_QUEST_ID,
        [
          'legendary.mesprit.joy-bowl',
          'legendary.mesprit.sorrow-bowl',
          'legendary.mesprit.pain-bowl',
          'legendary.mesprit.path-1-held',
        ],
        'mesprit-path-3',
      ),
    ).toEqual(['legendary.mesprit.path-3-unheld']);
    expect(
      chosenFlags(
        MESPRIT_ROAMING_HEART_HANDLER_ID,
        MESPRIT_QUEST_ID,
        ['legendary.mesprit.joy-bowl'],
        'mesprit-path-1',
      ),
    ).toEqual([]);
  });

  it('sets the locks in order and lets an out-of-order lock fall back', () => {
    expect(
      chosenFlags(
        MESPRIT_ROAMING_HEART_HANDLER_ID,
        MESPRIT_QUEST_ID,
        [],
        'mesprit-lock-1',
      ),
    ).toEqual(['legendary.mesprit.lock-1-held']);
    expect(
      chosenFlags(
        MESPRIT_ROAMING_HEART_HANDLER_ID,
        MESPRIT_QUEST_ID,
        [],
        'mesprit-lock-2',
      ),
    ).toEqual([
      'legendary.mesprit.lock-2-unheld',
      'legendary.mesprit.lock-3-unheld',
    ]);
  });
});

describe('Azelf trial handler', () => {
  it('crosses the three stepping-stones in order and resets the crossing on a wrong step', () => {
    expect(
      chosenFlags(
        AZELF_THREE_REFUSALS_HANDLER_ID,
        AZELF_QUEST_ID,
        [],
        'azelf-stepping-stone-1',
      ),
    ).toEqual(['legendary.azelf.crossing-1-held']);
    expect(
      chosenFlags(
        AZELF_THREE_REFUSALS_HANDLER_ID,
        AZELF_QUEST_ID,
        ['legendary.azelf.crossing-1-held'],
        'azelf-stepping-stone-3',
      ),
    ).toEqual([
      'legendary.azelf.crossing-1-unheld',
      'legendary.azelf.crossing-2-unheld',
      'legendary.azelf.crossing-3-unheld',
    ]);
  });
});

describe('Dialga trial handler', () => {
  it('marks the three changes in order and resets the observation on a wrong order', () => {
    expect(
      chosenFlags(
        DIALGA_REPEATING_NOON_HANDLER_ID,
        DIALGA_QUEST_ID,
        [],
        'dialga-mark-water',
      ),
    ).toEqual(['legendary.dialga.mark-water-held']);
    expect(
      chosenFlags(
        DIALGA_REPEATING_NOON_HANDLER_ID,
        DIALGA_QUEST_ID,
        ['legendary.dialga.mark-water-held'],
        'dialga-mark-shadow',
      ),
    ).toEqual([
      'legendary.dialga.mark-water-unheld',
      'legendary.dialga.mark-bell-unheld',
      'legendary.dialga.mark-shadow-unheld',
    ]);
  });

  it('walks the three loops in mark order and resets the noon on a skipped step', () => {
    expect(
      chosenFlags(
        DIALGA_REPEATING_NOON_HANDLER_ID,
        DIALGA_QUEST_ID,
        [],
        'dialga-loop-water',
      ),
    ).toEqual(['legendary.dialga.loop-water-held']);
    expect(
      chosenFlags(
        DIALGA_REPEATING_NOON_HANDLER_ID,
        DIALGA_QUEST_ID,
        ['legendary.dialga.loop-water-held'],
        'dialga-loop-shadow',
      ),
    ).toEqual([
      'legendary.dialga.loop-water-unheld',
      'legendary.dialga.loop-bell-unheld',
      'legendary.dialga.loop-shadow-unheld',
    ]);
  });

  it('sets the three hands in reverse mark order and resets them on a wrong order', () => {
    expect(
      chosenFlags(
        DIALGA_REPEATING_NOON_HANDLER_ID,
        DIALGA_QUEST_ID,
        [],
        'dialga-hand-shadow',
      ),
    ).toEqual(['legendary.dialga.hand-shadow-held']);
    expect(
      chosenFlags(
        DIALGA_REPEATING_NOON_HANDLER_ID,
        DIALGA_QUEST_ID,
        ['legendary.dialga.hand-shadow-held'],
        'dialga-hand-water',
      ),
    ).toEqual([
      'legendary.dialga.hand-shadow-unheld',
      'legendary.dialga.hand-bell-unheld',
      'legendary.dialga.hand-water-unheld',
    ]);
  });
});

describe('Gen IV-A authored Legendary/Mythical content', () => {
  it('authors Uxie as five ordered beats with the Forbidden Index signature', () => {
    expect(uxieQuest).toMatchObject({
      id: UXIE_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'uxie',
      title: 'The Forbidden Index',
      uniqueEncounter: {
        speciesId: 'uxie',
        site: { lairId: 'ice-caves-lair' },
        level: 36,
        acquisition: 'capture',
      },
    });
    expect(uxieQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(uxieQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'hedda-talk' },
      { interactionId: 'uxie-memory-rack' },
    ]);
    expect(uxieQuest.beats.map((beat) => beat.id)).toEqual([
      'borrowed-memories',
      'three-forbidden-pages',
      'forbidden-index',
      'closed-eyes',
      'remembering-pool',
    ]);
    expect(uxieQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      uxieQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['legendary.uxie.forbidden-index']);
    expect(uxieQuest.beats[0]?.objectives[1]?.progress).toEqual({
      flags: [
        'world.uxie.memory-rack-read',
        'world.uxie.memory-hook.1',
        'world.uxie.memory-hook.2',
        'world.uxie.memory-hook.3',
        'world.uxie.blank-tag-taken',
      ],
      target: 5,
    });
    expect(uxieQuest.beats[2]?.effects).toEqual([
      { setFlag: 'legendary.uxie.index-solved' },
      { setFlag: 'legendary.uxie.pool-revealed' },
    ]);
    expect(uxieQuest.beats[3]?.effects).toEqual([
      { setFlag: 'legendary.uxie.lair-open' },
    ]);
    expect(uxieQuest.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'uxie', state: 'acquired' },
    });
    expect(uxieQuest.beats[4]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'uxie' } },
        { setFlag: 'legendary.uxie.lake-settled' },
      ]),
    );
    expect(uxieQuest.rewards).toEqual([
      { recordDiscovery: 'first-egg-knowledge' },
    ]);
  });

  it('authors Mesprit as five ordered beats with the Roaming Heart signature', () => {
    expect(mespritQuest).toMatchObject({
      id: MESPRIT_QUEST_ID,
      speciesId: 'mesprit',
      title: 'The Roaming Heart',
      uniqueEncounter: {
        speciesId: 'mesprit',
        site: { lairId: 'bog-sinkhole-lair' },
        level: 14,
        acquisition: 'capture',
      },
    });
    expect(mespritQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(mespritQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'sedge-talk' },
      { interactionId: 'mesprit-feeling-bowl-1' },
    ]);
    expect(mespritQuest.beats.map((beat) => beat.id)).toEqual([
      'flat-fen',
      'three-feelings',
      'roaming-heart',
      'hearts-door',
      'feeling-pool',
    ]);
    expect(mespritQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      mespritQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['legendary.mesprit.roaming-heart']);
    expect(mespritQuest.beats[2]?.effects).toEqual([
      { setFlag: 'legendary.mesprit.path-walked' },
      { setFlag: 'legendary.mesprit.feeling-pool-revealed' },
    ]);
    expect(mespritQuest.beats[3]?.effects).toEqual([
      { setFlag: 'legendary.mesprit.lair-open' },
    ]);
    expect(mespritQuest.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'mesprit', state: 'acquired' },
    });
    expect(mespritQuest.beats[4]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'mesprit' } },
        { setFlag: 'legendary.mesprit.fen-feels-again' },
      ]),
    );
    expect(mespritQuest.rewards).toEqual([
      { recordDiscovery: 'first-egg-emotion' },
    ]);
  });

  it('authors Azelf as five ordered beats with the Three Refusals signature', () => {
    expect(azelfQuest).toMatchObject({
      id: AZELF_QUEST_ID,
      speciesId: 'azelf',
      title: 'The Three Refusals',
      uniqueEncounter: {
        speciesId: 'azelf',
        site: { lairId: 'boiling-crown-lair' },
        level: 28,
        acquisition: 'capture',
      },
    });
    expect(azelfQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(azelfQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'yarrow-talk' },
      { interactionId: 'azelf-refusal-stone-1' },
    ]);
    expect(azelfQuest.beats.map((beat) => beat.id)).toEqual([
      'unwilling-crater',
      'first-refusal',
      'three-refusals',
      'still-lake',
      'lake-of-will',
    ]);
    expect(azelfQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      azelfQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['legendary.azelf.three-refusals']);
    expect(azelfQuest.beats[2]?.effects).toEqual([
      { setFlag: 'legendary.azelf.lake-open' },
    ]);
    expect(azelfQuest.beats[3]?.effects).toEqual([
      { setFlag: 'legendary.azelf.lair-open' },
    ]);
    expect(azelfQuest.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'azelf', state: 'acquired' },
    });
    expect(azelfQuest.beats[4]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'azelf' } },
        { setFlag: 'legendary.azelf.crater-resolve' },
      ]),
    );
    expect(azelfQuest.rewards).toEqual([
      { recordDiscovery: 'first-egg-will' },
    ]);
  });

  it('authors Dialga as five ordered beats with the Repeating Noon signature and Adamant Crystal', () => {
    expect(dialgaQuest).toMatchObject({
      id: DIALGA_QUEST_ID,
      speciesId: 'dialga',
      title: 'The Repeating Noon',
      uniqueEncounter: {
        speciesId: 'dialga',
        site: { seamLayer: 'rift' },
        level: 70,
        acquisition: 'capture',
      },
    });
    expect(dialgaQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(dialgaQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'quill-talk' },
      { interactionId: 'dialga-noon-shadow' },
    ]);
    expect(dialgaQuest.beats.map((beat) => beat.id)).toEqual([
      'same-noon',
      'three-changing-marks',
      'repeating-noon',
      'first-second',
      'hourglass',
    ]);
    expect(dialgaQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      dialgaQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['legendary.dialga.repeating-noon']);
    expect(dialgaQuest.beats[2]?.effects).toEqual([
      { setFlag: 'legendary.dialga.hourglass-open' },
    ]);
    expect(dialgaQuest.beats[3]?.effects).toEqual([
      { setFlag: 'legendary.dialga.lair-open' },
    ]);
    expect(dialgaQuest.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'dialga', state: 'acquired' },
    });
    expect(dialgaQuest.beats[4]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'dialga' } },
        { setFlag: 'legendary.dialga.noon-loop-broken' },
      ]),
    );
    expect(dialgaQuest.rewards).toEqual([
      { grantItem: { itemId: 'adamant-crystal', quantity: 1 } },
      { recordDiscovery: 'first-egg-time' },
    ]);
    expect(dialgaQuest.uniqueEncounter.formChoice).toBeUndefined();
  });

  it('records one First Egg stanza discovery per quest at the Written Stair', () => {
    const expected: readonly (readonly [string, string])[] = [
      ['first-egg-knowledge', 'The First Egg: The Voice of Knowledge'],
      ['first-egg-emotion', 'The First Egg: The Voice of Emotion'],
      ['first-egg-will', 'The First Egg: The Voice of Will'],
      ['first-egg-time', 'The First Egg: The Breath of Time'],
    ];
    for (const [id, title] of expected) {
      const record = JSON.parse(
        readFileSync(
          path.join(repoRoot, `content/quests/discoveries/${id}.json`),
          'utf8',
        ),
      ) as { id: string; title: string; prose: string; site: unknown };
      expect(record).toMatchObject({
        id,
        title,
        site: { zoneId: 'wayfarer', subAreaId: 'written-stair' },
      });
      expect(record.prose).toContain('First Egg');
    }
  });

  it('keeps every progression condition on its own flags and its own unique slot', () => {
    const cases = [
      {
        quest: uxieQuest,
        others: [MESPRIT_QUEST_ID, AZELF_QUEST_ID, DIALGA_QUEST_ID],
        species: 'uxie',
      },
      {
        quest: mespritQuest,
        others: [UXIE_QUEST_ID, AZELF_QUEST_ID, DIALGA_QUEST_ID],
        species: 'mesprit',
      },
      {
        quest: azelfQuest,
        others: [UXIE_QUEST_ID, MESPRIT_QUEST_ID, DIALGA_QUEST_ID],
        species: 'azelf',
      },
      {
        quest: dialgaQuest,
        others: [UXIE_QUEST_ID, MESPRIT_QUEST_ID, AZELF_QUEST_ID],
        species: 'dialga',
      },
    ];
    for (const { quest, others, species } of cases) {
      const text = progressionJson(quest);
      expect(text).not.toContain('badgeAtLeast');
      expect(text).not.toContain('"badge"');
      expect(text).not.toContain('completionMark');
      expect(text).not.toContain('questStatus');
      expect(text).not.toContain('itemAtLeast');
      expect(text).not.toContain('moneyAtLeast');
      expect(text).not.toContain('variantFlag');
      expect(text).not.toContain('fieldAbility');
      expect(text).not.toContain('"owned"');
      for (const other of others) expect(text).not.toContain(other);
      expect(
        [...text.matchAll(/"uniqueSlot":\{"speciesId":"([^"]+)"/g)].map(
          (match) => match[1],
        ),
      ).toEqual([species]);
    }
  });
});

describe('Gen IV-A beat progression', () => {
  const definitions = {
    [UXIE_QUEST_ID]: uxieQuest,
    [MESPRIT_QUEST_ID]: mespritQuest,
    [AZELF_QUEST_ID]: azelfQuest,
    [DIALGA_QUEST_ID]: dialgaQuest,
  };

  function beatSeed(
    questId: string,
    beatId: string,
    flags: readonly string[],
    speciesId: string,
  ): SaveSnapshot {
    const base = withUniqueSlot(gameSnapshot(), speciesId, 'unacquired');
    return replaceSaveBody(base, {
      flags: [...flags],
      quests: { [questId]: { status: 'active' as const, beatId } },
    });
  }

  it('walks Uxie from the Borrowed Memories to the Remembering Pool capture', () => {
    let current = beatSeed(UXIE_QUEST_ID, 'borrowed-memories', [
      'world.uxie.memory-keeper-heard',
      'world.uxie.memory-rack-read',
      'world.uxie.memory-hook.1',
      'world.uxie.memory-hook.2',
      'world.uxie.memory-hook.3',
      'world.uxie.blank-tag-taken',
    ], 'uxie');
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[UXIE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'three-forbidden-pages',
    });

    current = withFlags(result.snapshot, [
      'legendary.uxie.page-1',
      'legendary.uxie.page-2',
      'legendary.uxie.page-3',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[UXIE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'forbidden-index',
    });

    current = withFlags(result.snapshot, [
      'legendary.uxie.index-1-held',
      'legendary.uxie.index-2-held',
      'legendary.uxie.index-3-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[UXIE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'closed-eyes',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.uxie.index-solved',
        'legendary.uxie.pool-revealed',
      ]),
    );

    current = withFlags(result.snapshot, [
      'legendary.uxie.niche-1-held',
      'legendary.uxie.niche-2-held',
      'legendary.uxie.niche-3-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[UXIE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'remembering-pool',
    });
    expect(result.snapshot.flags).toContain('legendary.uxie.lair-open');

    current = withUniqueSlot(result.snapshot, 'uxie', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[UXIE_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'remembering-pool',
    });
    expect(result.snapshot.flags).toContain('legendary.uxie.lake-settled');
    expect(result.events).toEqual([
      {
        type: 'beat-complete',
        questId: UXIE_QUEST_ID,
        beatId: 'remembering-pool',
      },
      { type: 'quest-complete', questId: UXIE_QUEST_ID },
    ]);
  });

  it('walks Mesprit from the Flat Fen to the Feeling Pool capture', () => {
    let current = beatSeed(MESPRIT_QUEST_ID, 'flat-fen', [
      'world.mesprit.fen-warden-heard',
      'world.mesprit.feeling-bowl.1',
      'world.mesprit.feeling-bowl.2',
      'world.mesprit.feeling-bowl.3',
      'world.mesprit.empty-seat-read',
    ], 'mesprit');
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MESPRIT_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'three-feelings',
    });

    current = withFlags(result.snapshot, [
      'legendary.mesprit.joy-feeling',
      'legendary.mesprit.sorrow-feeling',
      'legendary.mesprit.pain-feeling',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MESPRIT_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'roaming-heart',
    });

    current = withFlags(result.snapshot, [
      'legendary.mesprit.path-1-held',
      'legendary.mesprit.path-2-held',
      'legendary.mesprit.path-3-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MESPRIT_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'hearts-door',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.mesprit.path-walked',
        'legendary.mesprit.feeling-pool-revealed',
      ]),
    );

    current = withFlags(result.snapshot, [
      'legendary.mesprit.lock-1-held',
      'legendary.mesprit.lock-2-held',
      'legendary.mesprit.lock-3-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MESPRIT_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'feeling-pool',
    });
    expect(result.snapshot.flags).toContain('legendary.mesprit.lair-open');

    current = withUniqueSlot(result.snapshot, 'mesprit', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MESPRIT_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'feeling-pool',
    });
    expect(result.snapshot.flags).toContain('legendary.mesprit.fen-feels-again');
  });

  it('walks Azelf from the Unwilling Crater to the Lake of Will capture', () => {
    let current = beatSeed(AZELF_QUEST_ID, 'unwilling-crater', [
      'world.azelf.hot-springs-keeper-heard',
      'world.azelf.refusal-stone.1',
      'world.azelf.refusal-stone.2',
      'world.azelf.refusal-stone.3',
      'world.azelf.still-lake-read',
    ], 'azelf');
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[AZELF_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'first-refusal',
    });

    current = withFlags(result.snapshot, [
      'legendary.azelf.refusal-first-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[AZELF_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'three-refusals',
    });

    current = withFlags(result.snapshot, [
      'legendary.azelf.refusal-second-held',
      'legendary.azelf.refusal-third-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[AZELF_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'still-lake',
    });
    expect(result.snapshot.flags).toContain('legendary.azelf.lake-open');

    current = withFlags(result.snapshot, [
      'legendary.azelf.crossing-1-held',
      'legendary.azelf.crossing-2-held',
      'legendary.azelf.crossing-3-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[AZELF_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'lake-of-will',
    });
    expect(result.snapshot.flags).toContain('legendary.azelf.lair-open');

    current = withUniqueSlot(result.snapshot, 'azelf', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[AZELF_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'lake-of-will',
    });
    expect(result.snapshot.flags).toContain('legendary.azelf.crater-resolve');
  });

  it('walks Dialga from the Same Noon to the Hourglass capture', () => {
    let current = beatSeed(DIALGA_QUEST_ID, 'same-noon', [
      'world.dialga.epigrapher-heard',
      'world.dialga.noon-shadow-read',
      'world.dialga.sun-dial-read',
      'world.dialga.hour-stone-read',
    ], 'dialga');
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[DIALGA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'three-changing-marks',
    });

    current = withFlags(result.snapshot, [
      'legendary.dialga.mark-water-held',
      'legendary.dialga.mark-bell-held',
      'legendary.dialga.mark-shadow-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[DIALGA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'repeating-noon',
    });

    current = withFlags(result.snapshot, [
      'legendary.dialga.loop-water-held',
      'legendary.dialga.loop-bell-held',
      'legendary.dialga.loop-shadow-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[DIALGA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'first-second',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.dialga.hourglass-open',
    );

    current = withFlags(result.snapshot, [
      'legendary.dialga.hand-shadow-held',
      'legendary.dialga.hand-bell-held',
      'legendary.dialga.hand-water-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[DIALGA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'hourglass',
    });
    expect(result.snapshot.flags).toContain('legendary.dialga.lair-open');

    current = withUniqueSlot(result.snapshot, 'dialga', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[DIALGA_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'hourglass',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.dialga.noon-loop-broken',
    );
  });
});

describe('Gen IV-A map wiring and reachability', () => {
  it('gates the Remembering Pool and wires the Uxie trial sites', async () => {
    const ice = await world.loadMap('ice-caves');
    const iceStart = playerStart(ice);
    for (const objectId of [
      'uxie-memory-rack',
      'uxie-memory-hook-1',
      'uxie-memory-hook-2',
      'uxie-memory-hook-3',
      'uxie-blank-memory-tag',
      'uxie-page-1',
      'uxie-page-2',
      'uxie-page-3',
      'uxie-lake-read-1',
      'uxie-lake-read-2',
      'uxie-lake-read-3',
    ]) {
      expect(ice.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(ice, iceStart, objectId);
    }
    expect(
      ice.objects.find(
        (object) => object.id === 'ice-caves-remembering-pool-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.uxie.pool-revealed',
      target: {
        zoneId: 'frostveil',
        subAreaId: 'ice-caves-remembering-pool',
        anchorId: 'remembering-pool-entry',
      },
    });
    expect(ice.spawns).toContainEqual(
      expect.objectContaining({
        id: 'ice-caves-remembering-pool-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(
        ice,
        { tileX: 34, tileY: 6, facing: 'down' },
        'down',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        ice,
        { tileX: 34, tileY: 6, facing: 'down' },
        'down',
        new Set(['legendary.uxie.pool-revealed']),
      ).transition?.id,
    ).toBe('ice-caves-remembering-pool-entrance');

    const index = world.worldIndexByMapId['ice-caves-remembering-pool'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Remembering Pool/);
    const room = await world.loadMap('ice-caves-remembering-pool');
    expect(room).toMatchObject({
      id: 'ice-caves-remembering-pool',
      zoneId: 'frostveil',
      subAreaId: 'ice-caves-remembering-pool',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'remembering-pool-uxie',
        role: 'unique',
        referenceId: 'uxie',
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'remembering-pool-lake-settled',
        visibleWhenFlag: 'legendary.uxie.lake-settled',
      }),
    );
    expect(
      room.objects.find(
        (object) => object.id === 'remembering-pool-exit',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'frostveil',
        subAreaId: 'ice-caves',
        anchorId: 'ice-caves-remembering-pool-exit',
      },
    });
    const entry = entrySpawn(room, 'remembering-pool-entry');
    expect(
      stepPlayer(
        room,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe('remembering-pool-exit');
    assertSpawnApproachable(room, entry, 'remembering-pool-uxie');
    for (const objectId of [
      'uxie-eye-niche-1',
      'uxie-eye-niche-2',
      'uxie-eye-niche-3',
      'uxie-open-eyes',
      'remembering-pool-inner-door',
      'remembering-pool-lake-settled',
    ]) {
      assertPropReachable(room, entry, objectId);
    }
    expect(
      room.objects.filter((object) => object.kind === 'light').length,
    ).toBeLessThanOrEqual(10);
  }, 240000);

  it('gates the Feeling Pool and wires the Mesprit trial sites', async () => {
    const bog = await world.loadMap('bog-sinkhole');
    const bogStart = playerStart(bog);
    for (const objectId of [
      'mesprit-feeling-bowl-1',
      'mesprit-feeling-bowl-2',
      'mesprit-feeling-bowl-3',
      'mesprit-empty-seat',
      'mesprit-pain-act',
      'mesprit-path-1',
      'mesprit-path-2',
      'mesprit-path-3',
    ]) {
      expect(bog.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(bog, bogStart, objectId);
    }
    const hamlet = await world.loadMap('stilt-hamlet');
    expect(hamlet.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'mesprit-joy-act',
        interactionId: 'mesprit-joy-act',
      }),
    );
    assertPropReachable(hamlet, playerStart(hamlet), 'mesprit-joy-act');
    const lock = await world.loadMap('sunken-lock');
    expect(lock.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'mesprit-sorrow-act',
        interactionId: 'mesprit-sorrow-act',
      }),
    );
    assertPropReachable(lock, playerStart(lock), 'mesprit-sorrow-act');

    expect(
      bog.objects.find(
        (object) => object.id === 'bog-sinkhole-feeling-pool-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.mesprit.feeling-pool-revealed',
      target: {
        zoneId: 'mirewood',
        subAreaId: 'bog-sinkhole-feeling-pool',
        anchorId: 'feeling-pool-entry',
      },
    });
    expect(bog.spawns).toContainEqual(
      expect.objectContaining({
        id: 'bog-sinkhole-feeling-pool-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(
        bog,
        { tileX: 27, tileY: 15, facing: 'down' },
        'down',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        bog,
        { tileX: 27, tileY: 15, facing: 'down' },
        'down',
        new Set(['legendary.mesprit.feeling-pool-revealed']),
      ).transition?.id,
    ).toBe('bog-sinkhole-feeling-pool-entrance');

    const index = world.worldIndexByMapId['bog-sinkhole-feeling-pool'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Feeling Pool/);
    const room = await world.loadMap('bog-sinkhole-feeling-pool');
    expect(room).toMatchObject({
      id: 'bog-sinkhole-feeling-pool',
      zoneId: 'mirewood',
      subAreaId: 'bog-sinkhole-feeling-pool',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'feeling-pool-mesprit',
        role: 'unique',
        referenceId: 'mesprit',
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'feeling-pool-fen-feels-again',
        visibleWhenFlag: 'legendary.mesprit.fen-feels-again',
      }),
    );
    expect(
      room.objects.find((object) => object.id === 'feeling-pool-exit'),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'mirewood',
        subAreaId: 'bog-sinkhole',
        anchorId: 'bog-sinkhole-feeling-pool-exit',
      },
    });
    const entry = entrySpawn(room, 'feeling-pool-entry');
    expect(
      stepPlayer(
        room,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe('feeling-pool-exit');
    assertSpawnApproachable(room, entry, 'feeling-pool-mesprit');
    for (const objectId of [
      'mesprit-lock-1',
      'mesprit-lock-2',
      'mesprit-lock-3',
      'feeling-pool-inner-door',
      'feeling-pool-fen-feels-again',
    ]) {
      assertPropReachable(room, entry, objectId);
    }
    expect(
      room.objects.filter((object) => object.kind === 'light').length,
    ).toBeLessThanOrEqual(10);
  }, 240000);

  it('gates the Lake of Will and wires the Azelf trial sites', async () => {
    const crown = await world.loadMap('boiling-crown');
    const rim = entrySpawn(crown, 'boiling-crown-rim');
    for (const objectId of [
      'azelf-refusal-stone-1',
      'azelf-refusal-stone-2',
      'azelf-refusal-stone-3',
      'azelf-still-lake',
      'azelf-gate-first',
      'azelf-gate-second',
      'azelf-gate-third',
    ]) {
      expect(crown.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(crown, rim, objectId);
    }
    const lake = entrySpawn(crown, 'boiling-crown-from-glide');
    for (const objectId of [
      'azelf-stepping-stone-1',
      'azelf-stepping-stone-2',
      'azelf-stepping-stone-3',
    ]) {
      expect(crown.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(crown, lake, objectId);
    }
    expect(
      crown.objects.find(
        (object) => object.id === 'boiling-crown-lake-of-will-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.azelf.lair-open',
      target: {
        zoneId: 'cinder-caldera',
        subAreaId: 'boiling-crown-lake-of-will',
        anchorId: 'lake-of-will-entry',
      },
    });
    expect(crown.spawns).toContainEqual(
      expect.objectContaining({
        id: 'boiling-crown-lake-of-will-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(
        crown,
        { tileX: 40, tileY: 7, facing: 'down' },
        'down',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        crown,
        { tileX: 40, tileY: 7, facing: 'down' },
        'down',
        new Set(['legendary.azelf.lair-open']),
      ).transition?.id,
    ).toBe('boiling-crown-lake-of-will-entrance');

    const index = world.worldIndexByMapId['boiling-crown-lake-of-will'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Lake of Will/);
    const room = await world.loadMap('boiling-crown-lake-of-will');
    expect(room).toMatchObject({
      id: 'boiling-crown-lake-of-will',
      zoneId: 'cinder-caldera',
      subAreaId: 'boiling-crown-lake-of-will',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'lake-of-will-azelf',
        role: 'unique',
        referenceId: 'azelf',
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'lake-of-will-crater-resolve',
        visibleWhenFlag: 'legendary.azelf.crater-resolve',
      }),
    );
    expect(
      room.objects.find((object) => object.id === 'lake-of-will-exit'),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'cinder-caldera',
        subAreaId: 'boiling-crown',
        anchorId: 'boiling-crown-lake-of-will-exit',
      },
    });
    const entry = entrySpawn(room, 'lake-of-will-entry');
    expect(
      stepPlayer(
        room,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe('lake-of-will-exit');
    assertSpawnApproachable(room, entry, 'lake-of-will-azelf');
    for (const objectId of [
      'lake-of-will-inner-door',
      'lake-of-will-crater-resolve',
    ]) {
      assertPropReachable(room, entry, objectId);
    }
    expect(
      room.objects.filter((object) => object.kind === 'light').length,
    ).toBeLessThanOrEqual(10);
  }, 240000);

  it('gates the Hourglass in the Seam and wires the Dialga trial sites', async () => {
    const stair = await world.loadMap('written-stair');
    const stairStart = playerStart(stair);
    for (const objectId of [
      'dialga-noon-shadow',
      'dialga-sun-dial',
      'dialga-hour-stone',
    ]) {
      expect(stair.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(stair, stairStart, objectId);
    }
    const rift = await world.loadMap('seam-rift');
    const riftStart = playerStart(rift);
    for (const objectId of [
      'dialga-mark-water',
      'dialga-mark-bell',
      'dialga-mark-shadow',
      'dialga-loop-water',
      'dialga-loop-bell',
      'dialga-loop-shadow',
    ]) {
      expect(rift.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(rift, riftStart, objectId);
    }
    expect(
      rift.objects.find(
        (object) => object.id === 'seam-rift-hourglass-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.dialga.hourglass-open',
      target: {
        zoneId: 'seam',
        subAreaId: 'seam-rift-hourglass',
        anchorId: 'hourglass-entry',
      },
    });
    expect(rift.spawns).toContainEqual(
      expect.objectContaining({
        id: 'seam-rift-hourglass-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(
        rift,
        { tileX: 33, tileY: 12, facing: 'down' },
        'down',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        rift,
        { tileX: 33, tileY: 12, facing: 'down' },
        'down',
        new Set(['legendary.dialga.hourglass-open']),
      ).transition?.id,
    ).toBe('seam-rift-hourglass-entrance');

    const index = world.worldIndexByMapId['seam-rift-hourglass'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Hourglass/);
    const room = await world.loadMap('seam-rift-hourglass');
    expect(room).toMatchObject({
      id: 'seam-rift-hourglass',
      zoneId: 'seam',
      subAreaId: 'seam-rift-hourglass',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'hourglass-dialga',
        role: 'unique',
        referenceId: 'dialga',
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'hourglass-noon-loop-broken',
        visibleWhenFlag: 'legendary.dialga.noon-loop-broken',
      }),
    );
    expect(
      room.objects.find((object) => object.id === 'hourglass-exit'),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'seam',
        subAreaId: 'rift',
        anchorId: 'seam-rift-hourglass-exit',
      },
    });
    const entry = entrySpawn(room, 'hourglass-entry');
    expect(
      stepPlayer(
        room,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe('hourglass-exit');
    assertSpawnApproachable(room, entry, 'hourglass-dialga');
    for (const objectId of [
      'dialga-hand-shadow',
      'dialga-hand-bell',
      'dialga-hand-water',
      'hourglass-inner-door',
      'hourglass-noon-loop-broken',
    ]) {
      assertPropReachable(room, entry, objectId);
    }
    expect(
      room.objects.filter((object) => object.kind === 'light').length,
    ).toBeLessThanOrEqual(10);
  }, 240000);
});

describe('Gen IV-A runtime discovery and trials', () => {
  it('discovers each quest from its supporting-cast social lead', async () => {
    const cases = [
      {
        questId: UXIE_QUEST_ID,
        beatId: 'borrowed-memories',
        flag: 'world.uxie.memory-keeper-heard',
        zoneId: 'frostveil',
        subAreaId: 'ice-fishing-town',
        anchorId: 'at-12-14',
        npc: 'hedda',
      },
      {
        questId: MESPRIT_QUEST_ID,
        beatId: 'flat-fen',
        flag: 'world.mesprit.fen-warden-heard',
        zoneId: 'mirewood',
        subAreaId: 'stilt-hamlet',
        anchorId: 'at-11-19',
        npc: 'sedge',
      },
      {
        questId: AZELF_QUEST_ID,
        beatId: 'unwilling-crater',
        flag: 'world.azelf.hot-springs-keeper-heard',
        zoneId: 'cinder-caldera',
        subAreaId: 'hot-springs-town',
        anchorId: 'at-24-11',
        npc: 'yarrow',
      },
      {
        questId: DIALGA_QUEST_ID,
        beatId: 'same-noon',
        flag: 'world.dialga.epigrapher-heard',
        zoneId: 'wayfarer',
        subAreaId: 'dig-camp',
        anchorId: 'at-12-13',
        npc: 'quill',
      },
    ] as const;
    for (const entry of cases) {
      const journey = await openJourney(
        atLocation({
          zoneId: entry.zoneId,
          subAreaId: entry.subAreaId,
          anchorId: entry.anchorId,
        }),
      );
      await interact(journey.controller, entry.npc, {
        dismissTriggers: true,
      });
      await closeDialogue(journey.controller);
      const state = journey.controller.store.getState();
      expect(state.save?.quests[entry.questId]).toEqual({
        status: 'active',
        beatId: entry.beatId,
      });
      expect(state.save?.flags).toContain(entry.flag);
      journey.controller.dispose();
    }
  }, 240000);

  it('discovers each quest from its environmental lead as well', async () => {
    const cases = [
      {
        questId: UXIE_QUEST_ID,
        beatId: 'borrowed-memories',
        flag: 'world.uxie.memory-rack-read',
        zoneId: 'frostveil',
        subAreaId: 'ice-caves',
        anchorId: 'at-4-22',
        objectId: 'uxie-memory-rack',
      },
      {
        questId: MESPRIT_QUEST_ID,
        beatId: 'flat-fen',
        flag: 'world.mesprit.feeling-bowl.1',
        zoneId: 'mirewood',
        subAreaId: 'bog-sinkhole',
        anchorId: 'at-23-15',
        objectId: 'mesprit-feeling-bowl-1',
      },
      {
        questId: AZELF_QUEST_ID,
        beatId: 'unwilling-crater',
        flag: 'world.azelf.refusal-stone.1',
        zoneId: 'cinder-caldera',
        subAreaId: 'boiling-crown',
        anchorId: 'at-17-6',
        objectId: 'azelf-refusal-stone-1',
      },
      {
        questId: DIALGA_QUEST_ID,
        beatId: 'same-noon',
        flag: 'world.dialga.noon-shadow-read',
        zoneId: 'wayfarer',
        subAreaId: 'written-stair',
        anchorId: 'at-13-12',
        objectId: 'dialga-noon-shadow',
      },
    ] as const;
    for (const entry of cases) {
      const journey = await openJourney(
        atLocation({
          zoneId: entry.zoneId,
          subAreaId: entry.subAreaId,
          anchorId: entry.anchorId,
        }),
      );
      await interact(journey.controller, entry.objectId, {
        dismissTriggers: true,
      });
      await closeDialogue(journey.controller);
      const state = journey.controller.store.getState();
      expect(state.save?.quests[entry.questId]).toEqual({
        status: 'active',
        beatId: entry.beatId,
      });
      expect(state.save?.flags).toContain(entry.flag);
      journey.controller.dispose();
    }
  }, 240000);

  it('answers the Uxie pages and reads the Forbidden Index through production interactions', async () => {
    const journey = await openJourney(
      seededSave({
        questId: UXIE_QUEST_ID,
        beatId: 'three-forbidden-pages',
        flags: [
          'legendary.uxie.lead-complete',
          'world.uxie.blank-tag-taken',
        ],
        location: {
          zoneId: 'frostveil',
          subAreaId: 'ice-caves',
          anchorId: 'at-2-21',
        },
      }),
    );
    const controller = journey.controller;
    for (const n of [1, 2, 3]) {
      await interact(controller, `uxie-page-${n}`, {
        dismissTriggers: true,
      });
      await closeDialogue(controller);
      let state = controller.store.getState();
      expect(state.save?.flags).toEqual(
        expect.arrayContaining([
          `legendary.uxie.page-${n}`,
          `legendary.uxie.memory-${n}-restored`,
        ]),
      );
      if (n < 3) {
        expect(state.save?.quests[UXIE_QUEST_ID]).toEqual({
          status: 'active',
          beatId: 'three-forbidden-pages',
        });
      }
    }
    let state = controller.store.getState();
    expect(state.save?.quests[UXIE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'forbidden-index',
    });

    for (const n of [1, 2, 3]) {
      await interact(controller, `uxie-lake-read-${n}`, {
        dismissTriggers: true,
      });
      await closeDialogue(controller);
      state = controller.store.getState();
      expect(state.save?.flags).toContain(
        `legendary.uxie.index-${n}-held`,
      );
    }
    state = controller.store.getState();
    expect(state.save?.quests[UXIE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'closed-eyes',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.uxie.index-solved',
        'legendary.uxie.pool-revealed',
      ]),
    );
    controller.dispose();
  }, 240000);

  it('places the Uxie eye-niches in the Remembering Pool and resets them when the eyes open', async () => {
    const journey = await openJourney(
      seededSave({
        questId: UXIE_QUEST_ID,
        beatId: 'closed-eyes',
        flags: [
          'legendary.uxie.index-solved',
          'legendary.uxie.pool-revealed',
        ],
        location: {
          zoneId: 'frostveil',
          subAreaId: 'ice-caves-remembering-pool',
          anchorId: 'remembering-pool-entry',
        },
      }),
    );
    const controller = journey.controller;
    await interact(controller, 'uxie-eye-niche-1');
    await closeDialogue(controller);
    let state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.uxie.niche-1-held');

    await interact(controller, 'uxie-open-eyes');
    await closeDialogue(controller);
    state = controller.store.getState();
    for (const n of [1, 2, 3]) {
      expect(state.save?.flags).not.toContain(
        `legendary.uxie.niche-${n}-held`,
      );
    }

    for (const n of [1, 2, 3]) {
      await interact(controller, `uxie-eye-niche-${n}`);
      await closeDialogue(controller);
    }
    state = controller.store.getState();
    expect(state.save?.quests[UXIE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'remembering-pool',
    });
    expect(state.save?.flags).toContain('legendary.uxie.lair-open');
    controller.dispose();
  }, 240000);

  it('restores Mesprit joy, sorrow, and pain at the three feeling-sites', async () => {
    const cases = [
      {
        feeling: 'joy',
        objectId: 'mesprit-joy-act',
        zoneId: 'mirewood',
        subAreaId: 'stilt-hamlet',
        anchorId: 'at-14-12',
      },
      {
        feeling: 'sorrow',
        objectId: 'mesprit-sorrow-act',
        zoneId: 'mirewood',
        subAreaId: 'sunken-lock',
        anchorId: 'at-16-21',
      },
      {
        feeling: 'pain',
        objectId: 'mesprit-pain-act',
        zoneId: 'mirewood',
        subAreaId: 'bog-sinkhole',
        anchorId: 'at-13-12',
      },
    ] as const;
    for (const entry of cases) {
      const journey = await openJourney(
        seededSave({
          questId: MESPRIT_QUEST_ID,
          beatId: 'three-feelings',
          flags: ['legendary.mesprit.lead-complete'],
          location: {
            zoneId: entry.zoneId,
            subAreaId: entry.subAreaId,
            anchorId: entry.anchorId,
          },
        }),
      );
      await interact(journey.controller, entry.objectId, {
        dismissTriggers: true,
      });
      await closeDialogue(journey.controller);
      const state = journey.controller.store.getState();
      expect(state.save?.flags).toEqual(
        expect.arrayContaining([
          `legendary.mesprit.${entry.feeling}-feeling`,
          `legendary.mesprit.${entry.feeling}-bowl`,
        ]),
      );
      journey.controller.dispose();
    }
  }, 240000);

  it('walks Mesprit\'s lit path through production interactions', async () => {
    const journey = await openJourney(
      seededSave({
        questId: MESPRIT_QUEST_ID,
        beatId: 'roaming-heart',
        flags: [
          'legendary.mesprit.lead-complete',
          'legendary.mesprit.joy-bowl',
          'legendary.mesprit.sorrow-bowl',
          'legendary.mesprit.pain-bowl',
        ],
        location: {
          zoneId: 'mirewood',
          subAreaId: 'bog-sinkhole',
          anchorId: 'at-20-1',
        },
      }),
    );
    const controller = journey.controller;
    for (const n of [1, 2, 3]) {
      await interact(controller, `mesprit-path-${n}`, {
        dismissTriggers: true,
      });
      await closeDialogue(controller);
      expect(controller.store.getState().save?.flags).toContain(
        `legendary.mesprit.path-${n}-held`,
      );
    }
    const state = controller.store.getState();
    expect(state.save?.quests[MESPRIT_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'hearts-door',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.mesprit.path-walked',
        'legendary.mesprit.feeling-pool-revealed',
      ]),
    );
    controller.dispose();
  }, 240000);

  it('opens Mesprit\'s Heart\'s Door only when the offer is refused', async () => {
    const journey = await openJourney(
      seededSave({
        questId: MESPRIT_QUEST_ID,
        beatId: 'hearts-door',
        flags: [
          'legendary.mesprit.path-walked',
          'legendary.mesprit.feeling-pool-revealed',
        ],
        location: {
          zoneId: 'mirewood',
          subAreaId: 'bog-sinkhole-feeling-pool',
          anchorId: 'feeling-pool-entry',
        },
      }),
    );
    const controller = journey.controller;
    await interact(controller, 'mesprit-lock-1');
    await choosePromptOption(controller, 1);
    let state = controller.store.getState();
    expect(state.save?.flags).not.toContain('legendary.mesprit.lock-1-held');

    await interact(controller, 'mesprit-lock-1');
    await choosePromptOption(controller, 0);
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.mesprit.lock-1-held');

    await interact(controller, 'mesprit-lock-2');
    await choosePromptOption(controller, 0);
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.mesprit.lock-2-held');

    await interact(controller, 'mesprit-lock-3');
    await choosePromptOption(controller, 0);
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.mesprit.lock-3-held');
    expect(state.save?.quests[MESPRIT_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'feeling-pool',
    });
    expect(state.save?.flags).toContain('legendary.mesprit.lair-open');
    controller.dispose();
  }, 240000);

  it('refuses Azelf\'s three gates and opens the Lake of Will', async () => {
    const journey = await openJourney(
      seededSave({
        questId: AZELF_QUEST_ID,
        beatId: 'first-refusal',
        flags: ['legendary.azelf.lead-complete'],
        location: {
          zoneId: 'cinder-caldera',
          subAreaId: 'boiling-crown',
          anchorId: 'at-28-12',
        },
      }),
    );
    const controller = journey.controller;
    await interact(controller, 'azelf-gate-first', {
      dismissTriggers: true,
    });
    await choosePromptOption(controller, 1);
    let state = controller.store.getState();
    expect(state.save?.quests[AZELF_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'first-refusal',
    });
    expect(state.save?.flags).not.toContain(
      'legendary.azelf.refusal-first-held',
    );

    await interact(controller, 'azelf-gate-first', {
      dismissTriggers: true,
    });
    await choosePromptOption(controller, 0);
    state = controller.store.getState();
    expect(state.save?.flags).toContain(
      'legendary.azelf.refusal-first-held',
    );
    expect(state.save?.quests[AZELF_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'three-refusals',
    });

    await interact(controller, 'azelf-gate-third', {
      dismissTriggers: true,
    });
    await closeDialogue(controller);
    state = controller.store.getState();
    expect(state.save?.flags).not.toContain(
      'legendary.azelf.refusal-third-held',
    );

    await interact(controller, 'azelf-gate-second', {
      dismissTriggers: true,
    });
    await choosePromptOption(controller, 0);
    await interact(controller, 'azelf-gate-third', {
      dismissTriggers: true,
    });
    await choosePromptOption(controller, 0);
    state = controller.store.getState();
    expect(state.save?.flags).toContain(
      'legendary.azelf.refusal-second-held',
    );
    expect(state.save?.flags).toContain(
      'legendary.azelf.refusal-third-held',
    );
    expect(state.save?.quests[AZELF_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'still-lake',
    });
    expect(state.save?.flags).toContain('legendary.azelf.lake-open');
    controller.dispose();
  }, 240000);

  it('crosses Azelf\'s stepping-stones and resets the crossing when the voice holds the stone', async () => {
    const journey = await openJourney(
      seededSave({
        questId: AZELF_QUEST_ID,
        beatId: 'still-lake',
        flags: [
          'legendary.azelf.lead-complete',
          'legendary.azelf.refusal-first-held',
          'legendary.azelf.refusal-second-held',
          'legendary.azelf.refusal-third-held',
          'legendary.azelf.lake-open',
        ],
        location: {
          zoneId: 'cinder-caldera',
          subAreaId: 'boiling-crown',
          anchorId: 'at-35-8',
        },
      }),
    );
    const controller = journey.controller;
    await interact(controller, 'azelf-stepping-stone-1', { dismissTriggers: true });
    await choosePromptOption(controller, 1);
    let state = controller.store.getState();
    expect(state.save?.flags).not.toContain(
      'legendary.azelf.crossing-1-held',
    );

    await interact(controller, 'azelf-stepping-stone-1', { dismissTriggers: true });
    await choosePromptOption(controller, 0);
    await interact(controller, 'azelf-stepping-stone-2', { dismissTriggers: true });
    await choosePromptOption(controller, 0);
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.azelf.crossing-1-held');
    expect(state.save?.flags).toContain('legendary.azelf.crossing-2-held');

    await interact(controller, 'azelf-stepping-stone-3', { dismissTriggers: true });
    await choosePromptOption(controller, 0);
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.azelf.crossing-3-held');
    expect(state.save?.quests[AZELF_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'lake-of-will',
    });
    expect(state.save?.flags).toContain('legendary.azelf.lair-open');
    controller.dispose();
  }, 240000);

  it('marks Dialga\'s three changes and walks the three loops through production interactions', async () => {
    const journey = await openJourney(
      seededSave({
        questId: DIALGA_QUEST_ID,
        beatId: 'three-changing-marks',
        flags: ['legendary.dialga.lead-complete'],
        location: {
          zoneId: 'seam',
          subAreaId: 'rift',
          anchorId: 'at-2-2',
        },
      }),
    );
    const controller = journey.controller;
    for (const key of ['water', 'bell', 'shadow']) {
      await interact(controller, `dialga-mark-${key}`, {
        dismissTriggers: true,
      });
      await closeDialogue(controller);
      expect(controller.store.getState().save?.flags).toContain(
        `legendary.dialga.mark-${key}-held`,
      );
    }
    let state = controller.store.getState();
    expect(state.save?.quests[DIALGA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'repeating-noon',
    });

    for (const key of ['water', 'bell', 'shadow']) {
      await interact(controller, `dialga-loop-${key}`, {
        dismissTriggers: true,
      });
      await closeDialogue(controller);
      expect(controller.store.getState().save?.flags).toContain(
        `legendary.dialga.loop-${key}-held`,
      );
    }
    state = controller.store.getState();
    expect(state.save?.quests[DIALGA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'first-second',
    });
    expect(state.save?.flags).toContain('legendary.dialga.hourglass-open');
    controller.dispose();
  }, 240000);

  it('sets Dialga\'s three hands to the marks in reverse order in the Hourglass', async () => {
    const journey = await openJourney(
      seededSave({
        questId: DIALGA_QUEST_ID,
        beatId: 'first-second',
        flags: [
          'legendary.dialga.lead-complete',
          'legendary.dialga.mark-water-held',
          'legendary.dialga.mark-bell-held',
          'legendary.dialga.mark-shadow-held',
          'legendary.dialga.loop-water-held',
          'legendary.dialga.loop-bell-held',
          'legendary.dialga.loop-shadow-held',
          'legendary.dialga.hourglass-open',
        ],
        location: {
          zoneId: 'seam',
          subAreaId: 'seam-rift-hourglass',
          anchorId: 'hourglass-entry',
        },
      }),
    );
    const controller = journey.controller;
    for (const key of ['shadow', 'bell', 'water']) {
      await interact(controller, `dialga-hand-${key}`);
      await closeDialogue(controller);
      expect(controller.store.getState().save?.flags).toContain(
        `legendary.dialga.hand-${key}-held`,
      );
    }
    const state = controller.store.getState();
    expect(state.save?.quests[DIALGA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'hourglass',
    });
    expect(state.save?.flags).toContain('legendary.dialga.lair-open');
    controller.dispose();
  }, 240000);
});

function bagQuantity(snapshot: SaveSnapshot, itemId: string): number {
  return snapshot.bag.items
    .filter((stack) => stack.itemId === itemId)
    .reduce((total, stack) => total + stack.quantity, 0);
}

const UXIE_SCENARIO: UniqueScenario = {
  questId: UXIE_QUEST_ID,
  beatId: 'remembering-pool',
  flags: [
    'legendary.uxie.page-1',
    'legendary.uxie.page-2',
    'legendary.uxie.page-3',
    'legendary.uxie.memory-1-restored',
    'legendary.uxie.memory-2-restored',
    'legendary.uxie.memory-3-restored',
    'legendary.uxie.index-1-held',
    'legendary.uxie.index-2-held',
    'legendary.uxie.index-3-held',
    'legendary.uxie.index-solved',
    'legendary.uxie.pool-revealed',
    'legendary.uxie.niche-1-held',
    'legendary.uxie.niche-2-held',
    'legendary.uxie.niche-3-held',
    'legendary.uxie.lair-open',
  ],
  zoneId: 'frostveil',
  subAreaId: 'ice-caves-remembering-pool',
  entryAnchor: 'remembering-pool-entry',
  spawnId: 'remembering-pool-uxie',
  speciesId: 'uxie',
  level: 36,
  worldChangeFlag: 'legendary.uxie.lake-settled',
  discoveryId: 'first-egg-knowledge',
};

const MESPRIT_SCENARIO: UniqueScenario = {
  questId: MESPRIT_QUEST_ID,
  beatId: 'feeling-pool',
  flags: [
    'legendary.mesprit.joy-feeling',
    'legendary.mesprit.sorrow-feeling',
    'legendary.mesprit.pain-feeling',
    'legendary.mesprit.joy-bowl',
    'legendary.mesprit.sorrow-bowl',
    'legendary.mesprit.pain-bowl',
    'legendary.mesprit.path-1-held',
    'legendary.mesprit.path-2-held',
    'legendary.mesprit.path-3-held',
    'legendary.mesprit.path-walked',
    'legendary.mesprit.feeling-pool-revealed',
    'legendary.mesprit.lock-1-held',
    'legendary.mesprit.lock-2-held',
    'legendary.mesprit.lock-3-held',
    'legendary.mesprit.lair-open',
  ],
  zoneId: 'mirewood',
  subAreaId: 'bog-sinkhole-feeling-pool',
  entryAnchor: 'feeling-pool-entry',
  spawnId: 'feeling-pool-mesprit',
  speciesId: 'mesprit',
  level: 14,
  worldChangeFlag: 'legendary.mesprit.fen-feels-again',
  discoveryId: 'first-egg-emotion',
};

const AZELF_SCENARIO: UniqueScenario = {
  questId: AZELF_QUEST_ID,
  beatId: 'lake-of-will',
  flags: [
    'legendary.azelf.refusal-first-held',
    'legendary.azelf.refusal-second-held',
    'legendary.azelf.refusal-third-held',
    'legendary.azelf.lake-open',
    'legendary.azelf.crossing-1-held',
    'legendary.azelf.crossing-2-held',
    'legendary.azelf.crossing-3-held',
    'legendary.azelf.lair-open',
  ],
  zoneId: 'cinder-caldera',
  subAreaId: 'boiling-crown-lake-of-will',
  entryAnchor: 'lake-of-will-entry',
  spawnId: 'lake-of-will-azelf',
  speciesId: 'azelf',
  level: 28,
  worldChangeFlag: 'legendary.azelf.crater-resolve',
  discoveryId: 'first-egg-will',
};

const DIALGA_SCENARIO: UniqueScenario = {
  questId: DIALGA_QUEST_ID,
  beatId: 'hourglass',
  flags: [
    'legendary.dialga.mark-water-held',
    'legendary.dialga.mark-bell-held',
    'legendary.dialga.mark-shadow-held',
    'legendary.dialga.loop-water-held',
    'legendary.dialga.loop-bell-held',
    'legendary.dialga.loop-shadow-held',
    'legendary.dialga.hourglass-open',
    'legendary.dialga.hand-shadow-held',
    'legendary.dialga.hand-bell-held',
    'legendary.dialga.hand-water-held',
    'legendary.dialga.lair-open',
  ],
  zoneId: 'seam',
  subAreaId: 'seam-rift-hourglass',
  entryAnchor: 'hourglass-entry',
  spawnId: 'hourglass-dialga',
  speciesId: 'dialga',
  level: 70,
  worldChangeFlag: 'legendary.dialga.noon-loop-broken',
  discoveryId: 'first-egg-time',
  itemId: 'adamant-crystal',
};

describe('Gen IV-A unique encounters and capture closure', () => {
  async function captureScenario(scenario: UniqueScenario): Promise<void> {
    const { controller, memory, audio } = await openJourney(
      scenarioSnapshot(scenario),
    );
    let state = controller.store.getState();
    expect(state.world?.mapId).toBe(scenario.subAreaId);
    expect(state.world?.fastTravelDisabledReason).toBeTruthy();
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain(scenario.spawnId);

    await walkToUnique(controller);
    state = controller.store.getState();
    expect(state.battle?.kind).toBe('unique');
    expect(state.battle?.state.ai.tier).toBe('wild');
    expect(state.battle?.state.opponent.party[0]).toMatchObject({
      speciesId: scenario.speciesId,
      level: scenario.level,
    });
    expect(
      state.save?.dexRecords.find(
        (record) => record.speciesId === scenario.speciesId,
      )?.seen,
    ).toBe(true);

    controller.dispatch({ type: 'battle.throwBall', ballId: 'master-ball' });
    await until(() => {
      const current = controller.store.getState();
      return current.battle?.finished === true && !current.busy;
    });
    state = controller.store.getState();
    expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
    expect(audio.stingers).toContain('stinger:acquisition');
    expect(state.world?.spawns.uniqueSpawns ?? []).toEqual([]);
    expect(state.save?.quests[scenario.questId]).toEqual({
      status: 'complete',
      beatId: scenario.beatId,
    });
    expect(state.save?.flags).toContain(scenario.worldChangeFlag);
    expect(state.save?.flags).toContain(
      `discovery.${scenario.discoveryId}`,
    );
    if (scenario.itemId !== undefined) {
      expect(bagQuantity(state.save!, scenario.itemId)).toBe(1);
    }
    expect(
      state.save?.bag.items.some((stack) => stack.itemId === 'master-ball'),
    ).toBe(false);
    const captured = [
      ...(state.save?.party.instances ?? []),
      ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
    ].find((instance) => instance.speciesId === scenario.speciesId);
    expect(captured, scenario.speciesId).toBeDefined();
    expect(captured).toMatchObject({ level: scenario.level });
    expect(
      state.save?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      ),
    ).toMatchObject({ state: 'acquired', ownerInstanceId: captured?.id });
    expect(
      state.save?.dexRecords.find(
        (record) => record.speciesId === scenario.speciesId,
      ),
    ).toMatchObject({ seen: true, caught: true });

    expect(memory.stored.get('slot-1')).toHaveLength(2);
    const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored?.quests[scenario.questId]).toEqual({
      status: 'complete',
      beatId: scenario.beatId,
    });
    expect(stored?.flags).toEqual(
      expect.arrayContaining([
        scenario.worldChangeFlag,
        `discovery.${scenario.discoveryId}`,
      ]),
    );
    if (scenario.itemId !== undefined) {
      expect(stored && bagQuantity(stored, scenario.itemId)).toBe(1);
    }
    expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
    expect(
      releaseInstance(stored!, captured!.id, content.facts),
    ).toMatchObject({ ok: false, reason: 'unique-cannot-release' });

    const exported = createSaveExportEnvelope(stored!, FIXED_NOW);
    const parsed = parseSaveExport(JSON.parse(serializeSaveFile(exported)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.snapshot).toEqual(stored);
      expect(validateSaveSnapshot(parsed.snapshot, content.facts)).toEqual([]);
    }

    const journal = selectJournalView(state, questCatalog);
    expect(
      journal.entries.find((entry) => entry.id === scenario.questId),
    ).toMatchObject({
      kind: 'quest',
      category: 'legendary-mythical',
      status: 'complete',
    });
    controller.dispose();
  }

  async function retreatScenario(scenario: UniqueScenario): Promise<void> {
    const { controller, memory, audio } = await openJourney(
      scenarioSnapshot(scenario),
    );
    await walkToUnique(controller);
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await until(() => !controller.store.getState().busy);
      const battle = controller.store.getState().battle;
      if (battle === null || battle.finished) break;
      if (battle.state.phase !== 'active') break;
      controller.dispatch({ type: 'battle.run' });
      await until(() => !controller.store.getState().busy);
    }
    await until(() => {
      const state = controller.store.getState();
      return state.battle?.finished === true && !state.busy;
    });
    let state = controller.store.getState();
    expect(state.battle?.state.outcome).toMatchObject({
      kind: 'fled',
      uniqueRetreat: true,
    });
    expect(audio.stingers).not.toContain('stinger:acquisition');
    expect(state.save?.quests[scenario.questId]).toEqual({
      status: 'active',
      beatId: scenario.beatId,
    });
    expect(
      state.save?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      )?.state,
    ).toBe('unacquired');
    expect(state.save?.flags ?? []).not.toContain(scenario.worldChangeFlag);
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain(scenario.spawnId);
    const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(failed?.quests[scenario.questId]).toEqual({
      status: 'active',
      beatId: scenario.beatId,
    });
    expect(
      failed?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      )?.state,
    ).toBe('unacquired');
    expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    state = controller.store.getState();
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain(scenario.spawnId);
    controller.dispose();

    const reloaded = await resumeJourney(memory);
    const reloadedState = reloaded.controller.store.getState();
    expect(reloadedState.world?.mapId).toBe(scenario.subAreaId);
    expect(reloadedState.save?.quests[scenario.questId]).toEqual({
      status: 'active',
      beatId: scenario.beatId,
    });
    expect(
      reloadedState.save?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      )?.state,
    ).toBe('unacquired');
    expect(
      reloadedState.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain(scenario.spawnId);
    reloaded.controller.dispose();
  }

  it('hides each unique until its confrontation beat', async () => {
    const hiddenSeeds = [
      {
        questId: UXIE_QUEST_ID,
        beatId: 'closed-eyes',
        flags: ['legendary.uxie.pool-revealed'],
        location: {
          zoneId: 'frostveil',
          subAreaId: 'ice-caves-remembering-pool',
          anchorId: 'remembering-pool-entry',
        },
      },
      {
        questId: MESPRIT_QUEST_ID,
        beatId: 'hearts-door',
        flags: ['legendary.mesprit.feeling-pool-revealed'],
        location: {
          zoneId: 'mirewood',
          subAreaId: 'bog-sinkhole-feeling-pool',
          anchorId: 'feeling-pool-entry',
        },
      },
      {
        questId: AZELF_QUEST_ID,
        beatId: 'still-lake',
        flags: ['legendary.azelf.lake-open'],
        location: {
          zoneId: 'cinder-caldera',
          subAreaId: 'boiling-crown-lake-of-will',
          anchorId: 'lake-of-will-entry',
        },
      },
      {
        questId: DIALGA_QUEST_ID,
        beatId: 'first-second',
        flags: ['legendary.dialga.hourglass-open'],
        location: {
          zoneId: 'seam',
          subAreaId: 'seam-rift-hourglass',
          anchorId: 'hourglass-entry',
        },
      },
    ];
    for (const seed of hiddenSeeds) {
      const journey = await openJourney(
        seededSave({
          questId: seed.questId,
          beatId: seed.beatId,
          flags: seed.flags,
          location: seed.location as LocationState,
        }),
      );
      expect(
        journey.controller.store.getState().world?.spawns.uniqueSpawns ?? [],
      ).toEqual([]);
      journey.controller.dispose();
    }
  }, 240000);

  it('captures the level-36 Uxie and commits slot, dex, quest, world change, stanza, and stinger', async () => {
    await captureScenario(UXIE_SCENARIO);
  }, 300000);

  it('captures the level-14 Mesprit and commits slot, dex, quest, world change, stanza, and stinger', async () => {
    await captureScenario(MESPRIT_SCENARIO);
  }, 300000);

  it('captures the level-28 Azelf and commits slot, dex, quest, world change, stanza, and stinger', async () => {
    await captureScenario(AZELF_SCENARIO);
  }, 300000);

  it('captures the level-70 Dialga and delivers the Adamant Crystal and time stanza', async () => {
    await captureScenario(DIALGA_SCENARIO);
  }, 300000);

  it('retreats Uxie without acquiring and reloads before acquisition', async () => {
    await retreatScenario(UXIE_SCENARIO);
  }, 300000);

  it('retreats Mesprit without acquiring and reloads before acquisition', async () => {
    await retreatScenario(MESPRIT_SCENARIO);
  }, 300000);

  it('retreats Azelf without acquiring and reloads before acquisition', async () => {
    await retreatScenario(AZELF_SCENARIO);
  }, 300000);

  it('retreats Dialga without acquiring and reloads before acquisition', async () => {
    await retreatScenario(DIALGA_SCENARIO);
  }, 300000);
});

describe('Gen IV-A negative validator mutations', () => {
  it('emits QST-UNIQUE when Uxie loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.uxie.json',
      ),
      (value) => {
        value.beats[4].effects = value.beats[4].effects.filter(
          (effect: any) => effect.acquireUnique === undefined,
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.uxie.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when the Azelf encounter level drifts from the lair band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.azelf.json',
      ),
      (value) => {
        value.uniqueEncounter.level = 29;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.azelf.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when the memory-keeper no longer discovers the Uxie quest', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/hedda-talk.json',
      ),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest !== 'legendary.uxie',
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      expect.stringContaining('quests/legendary.uxie.json.leads[0].source'),
    );
  });

  it('emits QST-HANDLER for an unregistered Uxie page handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/uxie-page-1.json',
      ),
      (value) => {
        value.handlerId = 'legendary.uxie.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/uxie-page-1.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Uxie page handler stops producing its page flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'uxie-page-1',
      'uxie-page-2',
      'uxie-page-3',
      'uxie-lake-read-1',
      'uxie-lake-read-2',
      'uxie-lake-read-3',
      'uxie-eye-niche-1',
      'uxie-eye-niche-2',
      'uxie-eye-niche-3',
      'uxie-open-eyes',
    ]) {
      editJson(
        path.join(
          path.dirname(contentDir),
          `quests/interactions/${interactionId}.json`,
        ),
        (value) => {
          delete value.handlerId;
        },
      );
    }
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      expect.stringContaining('flags.json'),
    );
  });

  it('emits QST-GATE for a badge read in an Azelf quest objective', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.azelf.json',
      ),
      (value) => {
        value.beats[0].objectives[0].doneWhen = {
          all: [value.beats[0].objectives[0].doneWhen, { badgeAtLeast: 1 }],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.azelf.json',
    );
  });

  it('emits QST-GATE when a Mesprit objective reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.mesprit.json',
      ),
      (value) => {
        value.beats[1].objectives[0].doneWhen = {
          all: [
            value.beats[1].objectives[0].doneWhen,
            { questStatus: 'legendary.uxie', status: 'complete' },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.mesprit.json',
    );
  });

  it('emits MAP-TRANSITION-TARGET when the Remembering Pool entrance points at no map', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'maps/ice-caves.tmj'),
      (value) => {
        const entrance = value.layers
          .flatMap((layer: any) => layer.objects ?? [])
          .find(
            (object: any) =>
              object.name === 'ice-caves-remembering-pool-entrance',
          );
        const target = entrance.properties.find(
          (property: any) => property.name === 'targetSubArea',
        );
        target.value = 'ice-caves-missing-pool';
        const finalTarget = entrance.properties.find(
          (property: any) => property.name === 'targetAnchor',
        );
        finalTarget.value = 'missing-pool-entry';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'MAP-TRANSITION-TARGET',
      'maps.ice-caves.objects.',
    );
  });
});
