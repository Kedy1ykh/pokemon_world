import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MAP_DIRECTION_OFFSETS,
  acquire,
  calculateInstanceStats,
  createSaveExportEnvelope,
  experienceForLevel,
  isTileBlocked,
  parseSaveExport,
  releaseInstance,
  replaceSaveBody,
  serializeSaveFile,
  stepPlayer,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
  type MapDirection,
  type NewPokemonInstance,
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
  resolveActiveUniqueSpawns,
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
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import { SAVE_FIXTURE_PATH } from './support/save-fixture';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import {
  faceAndInteractDismissingTriggers,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

let content: ProductionSaveContent;
let game: GameContent;
let world: WorldCatalog;
let quests: QuestCatalog;
let dialogue: DialogueCatalog;
let battleContent: BattleContent;

const fixture = JSON.parse(
  readFileSync(SAVE_FIXTURE_PATH, 'utf8'),
) as SaveSnapshot;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [game, world, quests, dialogue, battleContent] = await Promise.all([
    loadGameplayContent(content.session),
    loadWorldCatalog(content.session),
    loadQuestCatalog(content.session),
    loadDialogueCatalog(content.session),
    loadBattleContent(content.session),
  ]);
}, 240000);

afterAll(cleanupTempDirs);

const until = (predicate: () => boolean): Promise<void> =>
  waitUntil(predicate, 'The expected Generation I bird state was not reached.');

interface Bird {
  readonly questId: string;
  readonly speciesId: string;
  readonly level: number;
  readonly zoneId: string;
  readonly lairField: string;
  readonly lairId: string;
  readonly roomMapId: string;
  readonly roomEntryAnchor: string;
  readonly roomStartAnchor: string;
  readonly uniqueSpawnId: string;
  readonly antechamberObjectId: string;
  readonly entranceId: string;
  readonly returnAnchorId: string;
  readonly settledObjectId: string;
  readonly formBeatId: string;
  readonly finalBeatId: string;
  readonly baseFlag: string;
  readonly galarFlag: string;
  readonly baseFormKey: string;
  readonly galarFormKey: string;
  readonly roomOpenFlag: string;
  readonly worldChangeFlag: string;
  readonly signatureFlag: string;
  readonly priorFlags: readonly string[];
  readonly formOptionLabels: readonly string[];
}

function bird(options: {
  questId: string;
  speciesId: string;
  level: number;
  zoneId: string;
  lairField: string;
  lairId: string;
  roomMapId: string;
  anchorPrefix: string;
  uniqueSpawnId: string;
  antechamberObjectId: string;
  entranceId: string;
  returnAnchorId: string;
  settledObjectId: string;
  formBeatId: string;
  finalBeatId: string;
  baseFlag: string;
  galarFlag: string;
  roomOpenFlag: string;
  worldChangeFlag: string;
  signatureFlag: string;
  priorFlags: readonly string[];
  formOptionLabels: readonly string[];
}): Bird {
  return {
    ...options,
    baseFormKey: options.speciesId,
    galarFormKey: `${options.speciesId}-galar`,
    roomEntryAnchor: `${options.anchorPrefix}-entry`,
    roomStartAnchor: `${options.anchorPrefix}-start`,
  };
}

const BIRDS: readonly Bird[] = [
  bird({
    questId: 'legendary.articuno',
    speciesId: 'articuno',
    level: 36,
    zoneId: 'frostveil',
    lairField: 'aurora-spire',
    lairId: 'aurora-spire-lair',
    roomMapId: 'aurora-spire-long-winter-nave',
    anchorPrefix: 'long-winter-nave',
    uniqueSpawnId: 'long-winter-nave-articuno',
    antechamberObjectId: 'articuno-two-roosts',
    entranceId: 'aurora-spire-long-winter-nave-entrance',
    returnAnchorId: 'aurora-spire-long-winter-nave-exit',
    settledObjectId: 'long-winter-nave-settled',
    formBeatId: 'two-roosts',
    finalBeatId: 'long-winter-nave',
    baseFlag: 'legendary.articuno.form-base',
    galarFlag: 'legendary.articuno.form-galar',
    roomOpenFlag: 'legendary.articuno.long-winter-nave-open',
    worldChangeFlag: 'legendary.articuno.roost-reopened',
    signatureFlag: 'legendary.articuno.whiteout-passage',
    priorFlags: [
      'world.articuno.winter-guide-heard',
      'world.articuno.keystone-ring-read',
      'legendary.articuno.keystone-first-held',
      'legendary.articuno.keystone-second-held',
      'legendary.articuno.keystone-third-held',
      'legendary.articuno.whiteout-passage',
    ],
    formOptionLabels: [
      'Sing the Old Frost (base form)',
      'Sing the Far Flight (Galarian form)',
    ],
  }),
  bird({
    questId: 'legendary.zapdos',
    speciesId: 'zapdos',
    level: 58,
    zoneId: 'skyreach',
    lairField: 'cloudspire',
    lairId: 'cloudspire-lair',
    roomMapId: 'cloudspire-thunderhead-roost',
    anchorPrefix: 'thunderhead-roost',
    uniqueSpawnId: 'thunderhead-roost-zapdos',
    antechamberObjectId: 'zapdos-two-songs',
    entranceId: 'cloudspire-thunderhead-roost-entrance',
    returnAnchorId: 'cloudspire-thunderhead-roost-exit',
    settledObjectId: 'thunderhead-roost-settled',
    formBeatId: 'two-songs',
    finalBeatId: 'summer-storm',
    baseFlag: 'legendary.zapdos.form-base',
    galarFlag: 'legendary.zapdos.form-galar',
    roomOpenFlag: 'legendary.zapdos.thunderhead-roost-open',
    worldChangeFlag: 'legendary.zapdos.summer-storm-returns',
    signatureFlag: 'legendary.zapdos.struck-spire',
    priorFlags: [
      'world.zapdos.storm-watch-heard',
      'world.zapdos.split-vane-read',
      'legendary.zapdos.coil-windward-held',
      'legendary.zapdos.coil-leeward-held',
      'legendary.zapdos.coil-crown-held',
      'legendary.zapdos.vane-rung-held',
      'legendary.zapdos.struck-spire',
    ],
    formOptionLabels: [
      'Strike the High Storm fork (base form)',
      'Strike the Far Flight fork (Galarian form)',
    ],
  }),
  bird({
    questId: 'legendary.moltres',
    speciesId: 'moltres',
    level: 28,
    zoneId: 'cinder-caldera',
    lairField: 'boiling-crown',
    lairId: 'boiling-crown-lair',
    roomMapId: 'boiling-crown-spring-caldera',
    anchorPrefix: 'spring-caldera',
    uniqueSpawnId: 'spring-caldera-moltres',
    antechamberObjectId: 'moltres-two-hearths',
    entranceId: 'boiling-crown-spring-caldera-entrance',
    returnAnchorId: 'boiling-crown-spring-caldera-exit',
    settledObjectId: 'spring-caldera-settled',
    formBeatId: 'two-hearths',
    finalBeatId: 'phoenix-boiling-crown',
    baseFlag: 'legendary.moltres.form-base',
    galarFlag: 'legendary.moltres.form-galar',
    roomOpenFlag: 'legendary.moltres.spring-caldera-open',
    worldChangeFlag: 'legendary.moltres.spring-returns',
    signatureFlag: 'legendary.moltres.borrowed-ember',
    priorFlags: [
      'world.moltres.hot-springs-keeper-heard',
      'world.moltres.cold-hearth-read',
      'legendary.moltres.ember-taken-held',
      'legendary.moltres.ember-sheltered-lower-held',
      'legendary.moltres.ember-sheltered-upper-held',
      'legendary.moltres.fire-bowl-lit-held',
      'legendary.moltres.borrowed-ember',
    ],
    formOptionLabels: [
      'Light the Red Hearth (base form)',
      'Light the Dusk Hearth (Galarian form)',
    ],
  }),
];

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

function boostedSave(
  options: Bird,
  beatId: string,
  flags: readonly string[],
  location: LocationState,
): SaveSnapshot {
  const party = fixture.party.instances.map((instance) => {
    if (instance.id !== 'pokemon-1') return instance;
    const species = game.progression.species[instance.speciesId];
    if (species === undefined) throw new Error('Missing Eevee species facts.');
    const leveled = {
      ...instance,
      level: 100,
      experience: experienceForLevel(species.growthRate, 100),
    };
    const maxHp = calculateInstanceStats(leveled, game.progression).maxHp;
    return { ...leveled, currentHp: maxHp };
  });
  return replaceSaveBody(fixture, {
    party: { instances: party },
    location,
    lastHealingPoint: location,
    quests: { [options.questId]: { status: 'active', beatId } },
    flags: [...flags],
    bag: {
      items: [{ itemId: 'master-ball', quantity: 1 }],
      keyItems: [],
      tms: [],
    },
  });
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
    quests,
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

function pathToTile(
  map: RuntimeMapRecord,
  start: { tileX: number; tileY: number },
  goal: { x: number; y: number },
): MapDirection[] {
  const queue: Array<{ x: number; y: number; path: MapDirection[] }> = [
    { x: start.tileX, y: start.tileY, path: [] },
  ];
  const seen = new Set<string>([`${start.tileX},${start.tileY}`]);
  while (queue.length > 0) {
    const node = queue.shift()!;
    if (node.x === goal.x && node.y === goal.y) return node.path;
    for (const direction of ['up', 'down', 'left', 'right'] as const) {
      const offset = MAP_DIRECTION_OFFSETS[direction];
      const x = node.x + offset.dx;
      const y = node.y + offset.dy;
      const key = `${x},${y}`;
      if (seen.has(key) || isTileBlocked(map, x, y)) continue;
      seen.add(key);
      queue.push({ x, y, path: [...node.path, direction] });
    }
  }
  throw new Error('No walkable path to the target tile.');
}

async function walkToTile(
  controller: AppController,
  goal: { x: number; y: number },
): Promise<void> {
  for (let guard = 0; guard < 80; guard += 1) {
    // Enter-triggered waypoint/site dialogues must be read and cleared before
    // the next step can be accepted.
    for (let dialogueGuard = 0; dialogueGuard < 20; dialogueGuard += 1) {
      const pending = controller.store.getState();
      if (pending.dialogue === null) break;
      if (pending.battle !== null) {
        throw new Error('A battle opened while walking.');
      }
      controller.dispatch({ type: 'dialogue.advance' });
      await until(() => !controller.store.getState().busy);
    }
    const state = controller.store.getState();
    if (state.world === null) throw new Error('The world is not active.');
    if (state.world.player.tileX === goal.x && state.world.player.tileY === goal.y) {
      return;
    }
    const mapId = state.world.mapId;
    const path = pathToTile(state.world.map, state.world.player, goal);
    controller.dispatch({ type: 'world.step', direction: path[0]! });
    await until(() => !controller.store.getState().busy);
    if (controller.store.getState().world?.mapId !== mapId) return;
  }
  const stuck = controller.store.getState();
  throw new Error(
    `The player could not walk to the target tile: map=${stuck.world?.mapId} player=${stuck.world?.player.tileX},${stuck.world?.player.tileY} busy=${stuck.busy} dialogue=${stuck.dialogue !== null} battle=${stuck.battle !== null}`,
  );
}

async function walkIntoConfrontationBattle(
  controller: AppController,
): Promise<void> {
  await walkToTile(controller, { x: 8, y: 5 });
  controller.dispatch({ type: 'world.step', direction: 'up' });
  await until(() => controller.store.getState().battle !== null);
}

function formFlags(bird: Bird, choice: 'base' | 'galar'): readonly string[] {
  return [
    ...bird.priorFlags,
    choice === 'base' ? bird.baseFlag : bird.galarFlag,
    bird.roomOpenFlag,
  ];
}

async function reachFormPrompt(controller: AppController) {
  for (let guard = 0; guard < 20; guard += 1) {
    const view = selectDialogueView(controller.store.getState());
    if (view === null) {
      throw new Error('The antechamber dialogue closed before its prompt.');
    }
    if (view.kind === 'prompt') {
      return view;
    }
    controller.dispatch({ type: 'dialogue.advance' });
    await until(() => !controller.store.getState().busy);
  }
  throw new Error('The form-choice prompt was not reached.');
}

async function chooseFormOption(
  controller: AppController,
  optionIndex: number,
): Promise<void> {
  controller.dispatch({ type: 'dialogue.choose', optionIndex });
  await until(
    () =>
      controller.store.getState().dialogue === null &&
      !controller.store.getState().busy,
  );
}

function instanceOfSpecies(snapshot: SaveSnapshot, speciesId: string) {
  return [
    ...snapshot.party.instances,
    ...snapshot.boxes.boxes.flatMap((box) => box.instances),
  ].find((instance) => instance.speciesId === speciesId);
}

function instanceForForm(
  bird: Bird,
  formKey: string,
  id: string,
): NewPokemonInstance {
  const form = game.progression.forms[formKey];
  if (form === undefined) throw new Error(`Missing form facts for ${formKey}.`);
  const abilitySlot =
    form.abilitySlots.find((slot) => !slot.hidden) ?? form.abilitySlots[0];
  const nature = Object.keys(game.progression.natures).sort()[0];
  if (abilitySlot === undefined || nature === undefined) {
    throw new Error('Missing form ability or nature facts.');
  }
  return {
    id,
    speciesId: bird.speciesId,
    formKey,
    level: bird.level,
    abilityId: abilitySlot.abilityId,
    nature,
    gender: 'genderless',
  };
}

describe('Generation I bird confrontation content wiring', () => {
  it('gates each lair entrance, disables fast travel with a reason, and authors its unique node', async () => {
    for (const bird of BIRDS) {
      const field = await world.loadMap(bird.lairField);
      const lair = field.objects.find(
        (object) => object.kind === 'site' && object.id === bird.lairId,
      );
      expect(lair, bird.lairId).toBeDefined();
      if (lair === undefined) continue;
      const lairTile = {
        x: Math.floor(lair.x / 16),
        y: Math.floor(lair.y / 16),
      };
      expect(
        field.objects.find(
          (object) =>
            object.kind === 'transition' && object.id === bird.entranceId,
        ),
      ).toMatchObject({
        kind: 'transition',
        trigger: 'enter',
        visibleWhenFlag: bird.roomOpenFlag,
        target: {
          zoneId: bird.zoneId,
          subAreaId: bird.roomMapId,
          anchorId: bird.roomEntryAnchor,
        },
      });
      expect(
        field.spawns.some(
          (spawn) =>
            spawn.role === 'entry' && spawn.anchorId === bird.returnAnchorId,
        ),
      ).toBe(true);

      const from = {
        tileX: lairTile.x,
        tileY: lairTile.y + 1,
        facing: 'up' as const,
      };
      expect(stepPlayer(field, from, 'up', new Set())).toMatchObject({
        moved: true,
        transition: null,
      });
      expect(
        stepPlayer(field, from, 'up', new Set([bird.roomOpenFlag])).transition
          ?.id,
      ).toBe(bird.entranceId);

      const index = world.worldIndexByMapId[bird.roomMapId];
      expect(index).toMatchObject({ fastTravel: 'disabled' });
      expect(index?.fastTravelReason).toBeTruthy();
      const interior = await world.loadMap(bird.roomMapId);
      expect(interior).toMatchObject({ environment: 'interior' });
      expect(
        interior.spawns.filter((spawn) => spawn.role === 'unique'),
      ).toEqual([
        expect.objectContaining({
          id: bird.uniqueSpawnId,
          role: 'unique',
          referenceId: bird.speciesId,
        }),
      ]);
      expect(interior.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: bird.settledObjectId,
          visibleWhenFlag: bird.worldChangeFlag,
        }),
      );
      expect(
        interior.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.subAreaId === bird.lairField &&
            object.target.anchorId === bird.returnAnchorId,
        ),
      ).toBe(true);
      expect(interior.objects.filter((object) => object.kind === 'light').length)
        .toBeLessThanOrEqual(10);
    }
  });

  it('activates each unique only at the confrontation stage with the chosen form', async () => {
    for (const bird of BIRDS) {
      const room = await world.loadMap(bird.roomMapId);
      const snapshotAt = (
        beatId: string,
        flags: readonly string[],
        slot: 'acquired' | 'unacquired' = 'unacquired',
      ): SaveSnapshot => {
        const base = replaceSaveBody(fixture, {
          flags: [...flags],
          quests: { [bird.questId]: { status: 'active', beatId } },
          uniqueSlots: fixture.uniqueSlots.map((slotEntry) =>
            slotEntry.speciesId === bird.speciesId
              ? slot === 'acquired'
                ? {
                    speciesId: bird.speciesId,
                    state: 'acquired' as const,
                    ownerInstanceId: `${bird.speciesId}-owner`,
                  }
                : { speciesId: bird.speciesId, state: 'unacquired' as const }
              : slotEntry,
          ),
        });
        return base;
      };
      const active = (snapshot: SaveSnapshot) =>
        resolveActiveUniqueSpawns({
          map: room,
          snapshot,
          catalog: quests,
          game,
        });

      // Before the form is chosen the quest is still on the form-choice beat.
      expect(active(snapshotAt(bird.formBeatId, [bird.baseFlag]))).toEqual([]);
      // At the confrontation, the chosen option flag selects the form.
      expect(active(snapshotAt(bird.finalBeatId, [bird.baseFlag]))).toEqual([
        expect.objectContaining({
          speciesId: bird.speciesId,
          formKey: bird.baseFormKey,
          level: bird.level,
        }),
      ]);
      expect(active(snapshotAt(bird.finalBeatId, [bird.galarFlag]))).toEqual([
        expect.objectContaining({
          speciesId: bird.speciesId,
          formKey: bird.galarFormKey,
          level: bird.level,
        }),
      ]);
      // With no option flag the engine falls back to the species default.
      expect(active(snapshotAt(bird.finalBeatId, []))).toEqual([
        expect.objectContaining({ formKey: bird.baseFormKey }),
      ]);
      // An acquired slot keeps the node off the map.
      expect(
        active(snapshotAt(bird.finalBeatId, [bird.baseFlag], 'acquired')),
      ).toEqual([]);
    }
  });

  it('keeps the three per-save forms fixed with no form-change item', () => {
    for (const bird of BIRDS) {
      expect(game.progression.forms[bird.baseFormKey]).toMatchObject({
        speciesId: bird.speciesId,
        variantFlag: false,
      });
      expect(game.progression.forms[bird.galarFormKey]).toMatchObject({
        speciesId: bird.speciesId,
        variantFlag: true,
      });
      for (const formKey of [bird.baseFormKey, bird.galarFormKey]) {
        const form = game.progression.forms[formKey]!;
        expect(form.switchItemIds ?? []).toEqual([]);
        expect(form.formChangeItemIds ?? []).toEqual([]);
      }
    }
  });
});

describe('Generation I bird form choice through production interactions', () => {
  for (const [bird, optionIndex, choice] of [
    [BIRDS[0]!, 1, 'galar'],
    [BIRDS[1]!, 0, 'base'],
    [BIRDS[2]!, 0, 'base'],
  ] as const) {
    it(`offers the permanent choice at the antechamber and opens the confrontation room for ${bird.speciesId}`, async () => {
      const snapshot = boostedSave(
        bird,
        bird.formBeatId,
        bird.priorFlags,
        {
          zoneId: bird.zoneId,
          subAreaId: bird.lairField,
          anchorId: bird.returnAnchorId,
        },
      );
      const { controller, memory, audio } = await openJourney(snapshot);
      expect(controller.store.getState().world?.mapId).toBe(bird.lairField);
      await faceAndInteractDismissingTriggers(
        controller,
        bird.antechamberObjectId,
        until,
      );
      const promptView = await reachFormPrompt(controller);
      expect(promptView.prompt?.options.map((option) => option.label)).toEqual([
        ...bird.formOptionLabels,
      ]);

      await chooseFormOption(controller, optionIndex);
      let state = controller.store.getState();
      const chosenFlag = choice === 'base' ? bird.baseFlag : bird.galarFlag;
      const otherFlag = choice === 'base' ? bird.galarFlag : bird.baseFlag;
      expect(state.save?.flags).toContain(chosenFlag);
      expect(state.save?.flags).not.toContain(otherFlag);
      expect(state.save?.flags).toContain(bird.roomOpenFlag);
      expect(state.save?.quests[bird.questId]).toEqual({
        status: 'active',
        beatId: bird.finalBeatId,
      });
      expect(audio.stingers).toEqual([]);
      await until(
        () =>
          (memory.stored.get('slot-1')?.length ?? 0) >= 2 &&
          memory.stored.get('slot-1')?.[0]?.snapshot.quests[bird.questId]
            ?.beatId === bird.finalBeatId,
      );

      // The antechamber prop is replaced by the gated room entrance.
      const field = await world.loadMap(bird.lairField);
      const lair = field.objects.find(
        (object) => object.kind === 'site' && object.id === bird.lairId,
      );
      if (lair === undefined) throw new Error('Missing lair site.');
      await walkToTile(controller, {
        x: Math.floor(lair.x / 16),
        y: Math.floor(lair.y / 16),
      });
      await until(
        () =>
          controller.store.getState().world?.mapId === bird.roomMapId &&
          !controller.store.getState().busy,
      );
      state = controller.store.getState();
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(bird.uniqueSpawnId);
      expect(
        state.world?.spawns.uniqueSpawns?.find(
          (spawn) => spawn.spawnId === bird.uniqueSpawnId,
        ),
      ).toMatchObject({
        speciesId: bird.speciesId,
        formKey:
          choice === 'base' ? bird.baseFormKey : bird.galarFormKey,
        level: bird.level,
      });

      await walkIntoConfrontationBattle(controller);
      state = controller.store.getState();
      expect(state.battle?.kind).toBe('unique');
      expect(state.battle?.state.opponent.party[0]).toMatchObject({
        speciesId: bird.speciesId,
        formKey:
          choice === 'base' ? bird.baseFormKey : bird.galarFormKey,
        level: bird.level,
      });
      controller.dispatch({ type: 'battle.throwBall', ballId: 'master-ball' });
      await until(() => {
        const current = controller.store.getState();
        return current.battle?.finished === true && !current.busy;
      });
      state = controller.store.getState();
      expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
      expect(audio.stingers).toContain('stinger:acquisition');
      expect(state.world?.spawns.uniqueSpawns ?? []).toEqual([]);
      expect(state.save?.quests[bird.questId]).toEqual({
        status: 'complete',
        beatId: bird.finalBeatId,
      });
      expect(state.save?.flags).toContain(bird.worldChangeFlag);
      const captured = instanceOfSpecies(state.save!, bird.speciesId);
      expect(captured).toMatchObject({
        level: bird.level,
        formKey: choice === 'base' ? bird.baseFormKey : bird.galarFormKey,
      });
      expect(
        state.save?.uniqueSlots.find(
          (slot) => slot.speciesId === bird.speciesId,
        ),
      ).toMatchObject({ state: 'acquired', ownerInstanceId: captured?.id });
      const dex = state.save?.dexRecords.find(
        (record) => record.speciesId === bird.speciesId,
      );
      expect(dex).toMatchObject({ seen: true, caught: true });
      if (choice === 'galar') {
        expect(dex?.obtainedVariantFlags).toContain(bird.galarFormKey);
      } else {
        expect(dex?.obtainedVariantFlags ?? []).not.toContain(bird.galarFormKey);
      }
      // No item is delivered: the seeded Master Ball is consumed and no
      // form-change item appears.
      expect(state.save?.bag.items).toEqual([]);
      expect(
        instanceOfSpecies(state.save!, bird.speciesId)
          ? releaseInstance(state.save!, captured!.id, content.facts)
          : null,
      ).toMatchObject({ ok: false, reason: 'unique-cannot-release' });

      const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(stored?.quests[bird.questId]).toEqual({
        status: 'complete',
        beatId: bird.finalBeatId,
      });
      expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
      const exported = createSaveExportEnvelope(stored!, FIXED_NOW);
      const parsed = parseSaveExport(JSON.parse(serializeSaveFile(exported)));
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.snapshot).toEqual(stored);
        expect(validateSaveSnapshot(parsed.snapshot, content.facts)).toEqual([]);
      }
      const journal = selectJournalView(state, quests);
      expect(
        journal.entries.find((entry) => entry.id === bird.questId),
      ).toMatchObject({
        kind: 'quest',
        category: 'legendary-mythical',
        status: 'complete',
      });
      controller.dispose();
    }, 240000);
  }

  it('captures the Articuno base form without registering the Galarian variant flag', async () => {
    const bird = BIRDS[0]!;
    const snapshot = boostedSave(
      bird,
      bird.finalBeatId,
      formFlags(bird, 'base'),
      {
        zoneId: bird.zoneId,
        subAreaId: bird.roomMapId,
        anchorId: bird.roomEntryAnchor,
      },
    );
    const { controller, memory } = await openJourney(snapshot);
    await until(
      () =>
        controller.store.getState().world?.mapId === bird.roomMapId &&
        !controller.store.getState().busy,
    );
    await walkIntoConfrontationBattle(controller);
    const state = controller.store.getState();
    expect(state.battle?.state.opponent.party[0]).toMatchObject({
      speciesId: 'articuno',
      formKey: 'articuno',
      level: 36,
    });
    controller.dispatch({ type: 'battle.throwBall', ballId: 'master-ball' });
    await until(() => {
      const current = controller.store.getState();
      return current.battle?.finished === true && !current.busy;
    });
    const after = controller.store.getState();
    expect(after.battle?.state.outcome).toMatchObject({ kind: 'captured' });
    const captured = instanceOfSpecies(after.save!, 'articuno');
    expect(captured?.formKey).toBe('articuno');
    const dex = after.save?.dexRecords.find(
      (record) => record.speciesId === 'articuno',
    );
    expect(dex?.obtainedVariantFlags ?? []).not.toContain('articuno-galar');
    expect(
      after.save?.quests[bird.questId],
    ).toEqual({ status: 'complete', beatId: 'long-winter-nave' });
    expect(memory.stored.get('slot-1')?.[0]?.snapshot.flags).toContain(
      'legendary.articuno.roost-reopened',
    );
    // The unchosen regional branch is never obtainable after acquisition.
    const otherBranch = acquire(
      after.save!,
      {
        kind: 'gift',
        instance: instanceForForm(
          bird,
          bird.galarFormKey,
          'articuno-galar-unchosen',
        ),
      },
      game,
    );
    expect(otherBranch).toMatchObject({ ok: false });
    const afterAttempt = otherBranch.ok ? otherBranch.snapshot : after.save!;
    const articunoInstances = [
      ...afterAttempt.party.instances,
      ...afterAttempt.boxes.boxes.flatMap((box) => box.instances),
    ].filter((instance) => instance.speciesId === 'articuno');
    expect(articunoInstances).toHaveLength(1);
    expect(articunoInstances[0]?.formKey).toBe('articuno');
    controller.dispose();
  }, 240000);
});

describe('Generation I bird retry and save/load invariants', () => {
  for (const bird of BIRDS) {
    it(`retreats the same chosen Galarian instance, keeps the quest active, and reloads before acquisition for ${bird.speciesId}`, async () => {
      const snapshot = boostedSave(
        bird,
        bird.finalBeatId,
        formFlags(bird, 'galar'),
        {
          zoneId: bird.zoneId,
          subAreaId: bird.roomMapId,
          anchorId: bird.roomEntryAnchor,
        },
      );
      const { controller, memory, audio } = await openJourney(snapshot);
      await until(
        () =>
          controller.store.getState().world?.mapId === bird.roomMapId &&
          !controller.store.getState().busy,
      );
      await walkIntoConfrontationBattle(controller);
      let state = controller.store.getState();
      expect(state.battle?.state.opponent.party[0]).toMatchObject({
        speciesId: bird.speciesId,
        formKey: bird.galarFormKey,
        level: bird.level,
      });

      for (let attempt = 0; attempt < 12; attempt += 1) {
        await until(() => !controller.store.getState().busy);
        const battle = controller.store.getState().battle;
        if (battle === null || battle.finished) break;
        if (battle.state.phase !== 'active') break;
        controller.dispatch({ type: 'battle.run' });
        await until(() => !controller.store.getState().busy);
      }
      await until(() => {
        const current = controller.store.getState();
        return current.battle?.finished === true && !current.busy;
      });
      state = controller.store.getState();
      expect(state.battle?.state.outcome).toMatchObject({
        kind: 'fled',
        uniqueRetreat: true,
      });
      expect(audio.stingers).not.toContain('stinger:acquisition');
      expect(state.save?.quests[bird.questId]).toEqual({
        status: 'active',
        beatId: bird.finalBeatId,
      });
      expect(
        state.save?.uniqueSlots.find(
          (slot) => slot.speciesId === bird.speciesId,
        )?.state,
      ).toBe('unacquired');
      expect(state.save?.flags ?? []).not.toContain(bird.worldChangeFlag);
      expect(
        state.world?.spawns.uniqueSpawns?.find(
          (spawn) => spawn.spawnId === bird.uniqueSpawnId,
        ),
      ).toMatchObject({ formKey: bird.galarFormKey });
      const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(failed?.quests[bird.questId]).toEqual({
        status: 'active',
        beatId: bird.finalBeatId,
      });
      expect(
        failed?.uniqueSlots.find((slot) => slot.speciesId === bird.speciesId)
          ?.state,
      ).toBe('unacquired');
      expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);

      controller.dispatch({ type: 'battle.end' });
      await until(() => controller.store.getState().battle === null);
      expect(
        controller.store
          .getState()
          .world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(bird.uniqueSpawnId);
      controller.dispose();

      const reloaded = await resumeJourney(memory);
      const reloadedState = reloaded.controller.store.getState();
      expect(reloadedState.world?.mapId).toBe(bird.roomMapId);
      expect(reloadedState.save?.quests[bird.questId]).toEqual({
        status: 'active',
        beatId: bird.finalBeatId,
      });
      expect(
        reloadedState.save?.uniqueSlots.find(
          (slot) => slot.speciesId === bird.speciesId,
        )?.state,
      ).toBe('unacquired');
      expect(
        reloadedState.world?.spawns.uniqueSpawns?.find(
          (spawn) => spawn.spawnId === bird.uniqueSpawnId,
        ),
      ).toMatchObject({ formKey: bird.galarFormKey });
      reloaded.controller.dispose();
    }, 240000);
  }
});
