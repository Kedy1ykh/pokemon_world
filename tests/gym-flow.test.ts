import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAppController,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadGymCatalog,
  loadQuestCatalog,
  loadServiceCatalog,
  loadWorldCatalog,
  starterPoolFacts,
  type AppController,
  type AudioService,
  type DialogueCatalog,
  type GymCatalog,
  type QuestCatalog,
  type ServiceCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  awardBadge,
  commitStarterChoice,
  createStarterInstance,
  createStarterPendingSnapshot,
  experienceForLevel,
  isTileBlocked,
  maxHpAtLevel,
  replaceSaveBody,
  rollRivalStarter,
  rollStarterCandidates,
  startingMoveIds,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
  type MapDirection,
  type PokemonInstance,
  type RuntimeMapRecord,
  type SaveSnapshot,
} from '@pokeworld/core';
import { buildTrainerBattleInit } from '@pokeworld/application';
import { cleanupTempDirs } from './support/content-fixtures';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import { sequenceRandom, zeroRandom } from './support/save-facts';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const GYM_LOCATION: LocationState = {
  zoneId: 'hearthplain',
  subAreaId: 'marlow-gym',
  anchorId: 'gym-entry',
};
const TANSY_GYM_LOCATION: LocationState = {
  zoneId: 'glimmerwood',
  subAreaId: 'tansy-gym',
  anchorId: 'gym-entry',
};
const NIV_GYM_LOCATION: LocationState = {
  zoneId: 'frostveil',
  subAreaId: 'niv-gym',
  anchorId: 'gym-entry',
};
const MAREN_GYM_LOCATION: LocationState = {
  zoneId: 'harborline',
  subAreaId: 'maren-gym',
  anchorId: 'gym-entry',
};

const RHEA_GYM_LOCATION: LocationState = {
  zoneId: 'cinder-caldera',
  subAreaId: 'rhea-gym',
  anchorId: 'gym-entry',
};
const CIEL_GYM_LOCATION: LocationState = {
  zoneId: 'skyreach',
  subAreaId: 'ciel-gym',
  anchorId: 'gym-entry',
};

let content: ProductionSaveContent;
let world: WorldCatalog;
let dialogue: DialogueCatalog;
let services: ServiceCatalog;
let quests: QuestCatalog;
let gyms: GymCatalog;
let game: GameContent;
let battleContent: BattleContent;

class RecordingAudio implements AudioService {
  unlocked = true;
  readonly music: string[] = [];
  readonly stingers: string[] = [];
  readonly sfx: string[] = [];
  readonly cries: string[] = [];
  isSuspended(): boolean {
    return false;
  }
  getMix(): { music: number; sfx: number; cries: number; muted: boolean } {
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

// The merged gym suite loads the full production content and every gameplay
// catalog; the hook can exceed the old three-minute limit on a loaded host.
beforeAll(async () => {
  content = await loadProductionSaveContent();
  const session = content.session;
  [world, dialogue, services, quests, gyms, game, battleContent] =
    await Promise.all([
      loadWorldCatalog(session),
      loadDialogueCatalog(session),
      loadServiceCatalog(session),
      loadQuestCatalog(session),
      loadGymCatalog(session),
      loadGameplayContent(session),
      loadBattleContent(session),
    ]);
}, 480000);

afterAll(cleanupTempDirs);

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected gym state was not reached.');
}

function createController(
  memory: MemorySaveServiceHandle,
  audio?: RecordingAudio,
): AppController {
  let counter = 0;
  return createAppController({
    save: memory.service,
    catalog: content.catalog,
    facts: content.facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    services,
    quests,
    gyms,
    game,
    battleContent: async () => battleContent,
    ...(audio === undefined ? {} : { audio }),
  });
}

function baseCommittedSnapshot(): SaveSnapshot {
  const pool = starterPoolFacts(content.catalog);
  // The full-pool all-selection no longer offers Pidgey in the zero roll, so
  // seed the first draw with Pidgey's pool index while the rest of the draw
  // stays deterministic. Any legal six-species roll is a valid new game.
  const pidgeyIndex = pool.findIndex((entry) => entry.speciesId === 'pidgey');
  if (pidgeyIndex < 0) throw new Error('Pidgey is not in the starter pool.');
  const roll = rollStarterCandidates(
    pool,
    content.catalog.natureIds,
    sequenceRandom([pidgeyIndex, 0]),
  );
  const pending = createStarterPendingSnapshot({
    facts: content.facts,
    contentVersion: content.contentVersion,
    playerName: 'Player',
    starterRoll: roll,
    savedAt: FIXED_NOW,
  });
  const candidate = roll.candidates.find(
    (entry) => entry.speciesId === 'pidgey',
  );
  if (candidate === undefined) throw new Error('Pidgey is not rolled.');
  const rival = rollRivalStarter(
    pool,
    candidate.speciesId,
    content.catalog.natureIds,
    zeroRandom(),
  );
  return commitStarterChoice(pending, {
    candidate,
    speciesFacts: content.catalog.factsById['pidgey']!,
    nickname: null,
    rivalStarter: rival,
    instanceId: 'pokemon-starter',
    savedAt: FIXED_NOW,
    battleRules: content.catalog.battleRules,
  });
}

function pidgeyAt(level: number, experience: number): PokemonInstance {
  const facts = content.catalog.factsById['pidgey']!;
  const starter = baseCommittedSnapshot().party.instances[0]!;
  return {
    ...starter,
    level,
    experience,
    currentHp: maxHpAtLevel(
      facts.baseStats.hp,
      level,
      content.catalog.battleRules.ivs,
      content.catalog.battleRules.evs,
    ),
    moves: startingMoveIds(facts.learnsetEntries, level).map((moveId) => ({
      moveId,
      currentPp: battleContent.moves[moveId]!.pp,
    })),
  };
}

function fighterEevee(level = 60): PokemonInstance {
  const facts = content.catalog.factsById['eevee']!;
  const base = createStarterInstance({
    instanceId: 'fighter-eevee',
    candidate: {
      speciesId: 'eevee',
      formKey: 'eevee',
      abilityId: facts.standardAbilityIds[0]!,
      nature: 'adamant',
      gender: 'male',
    },
    facts,
    nickname: null,
    battleRules: content.catalog.battleRules,
  });
  return {
    ...base,
    level,
    experience: experienceForLevel(facts.growthRate, level),
    currentHp: maxHpAtLevel(
      facts.baseStats.hp,
      level,
      content.catalog.battleRules.ivs,
      content.catalog.battleRules.evs,
    ),
    moves: startingMoveIds(facts.learnsetEntries, level).map((moveId) => ({
      moveId,
      currentPp: battleContent.moves[moveId]!.pp,
    })),
  };
}

function victorySnapshot(): SaveSnapshot {
  const base = baseCommittedSnapshot();
  const facts = content.catalog.factsById['pidgey']!;
  const starter = {
    ...pidgeyAt(5, experienceForLevel(facts.growthRate, 6) - 1),
  };
  return replaceSaveBody(base, {
    party: { instances: [fighterEevee(), starter] },
    dexRecords: base.dexRecords.map((record) =>
      record.speciesId === 'eevee'
        ? { ...record, seen: true, caught: true }
        : record,
    ),
    bag: {
      ...base.bag,
      items: [{ itemId: 'poke-ball', quantity: 1 }],
    },
    location: GYM_LOCATION,
    lastHealingPoint: GYM_LOCATION,
  });
}

function tansyVictorySnapshot(): SaveSnapshot {
  return replaceSaveBody(victorySnapshot(), {
    location: TANSY_GYM_LOCATION,
    lastHealingPoint: TANSY_GYM_LOCATION,
  });
}

function nivVictorySnapshot(): SaveSnapshot {
  const base = victorySnapshot();
  const pidgeyFacts = content.catalog.factsById['pidgey']!;
  return replaceSaveBody(base, {
    party: {
      instances: [
        fighterEevee(100),
        pidgeyAt(100, experienceForLevel(pidgeyFacts.growthRate, 100)),
      ],
    },
    location: NIV_GYM_LOCATION,
    lastHealingPoint: NIV_GYM_LOCATION,
  });
}

function cielVictorySnapshot(): SaveSnapshot {
  const base = victorySnapshot();
  const pidgeyFacts = content.catalog.factsById['pidgey']!;
  const fighter = fighterEevee(100);
  return replaceSaveBody(base, {
    party: {
      instances: [
        {
          ...fighter,
          // Ciel's Psychic team carries Magic Guard, Leftovers, Recover, and a
          // level-58 Gardevoir. Give this lane's fighter always-hit single-target
          // moves so the authored badge/prize flow settles deterministically;
          // the save validator only requires admitted move ids.
          moves: ['shadow-punch', 'aerial-ace', 'magical-leaf', 'shock-wave'].map(
            (moveId) => ({
              moveId,
              currentPp: battleContent.moves[moveId]!.pp,
            }),
          ),
        },
        pidgeyAt(100, experienceForLevel(pidgeyFacts.growthRate, 100)),
      ],
    },
    location: CIEL_GYM_LOCATION,
    lastHealingPoint: CIEL_GYM_LOCATION,
  });
}

function marenVictorySnapshot(): SaveSnapshot {
  const base = victorySnapshot();
  // Maren's four bulky Water Pokémon with Minimize, Aqua Ring, Wide Guard,
  // Leftovers and Black Sludge outlast the shared Eevee's level-up move PP and
  // accuracy. Give this lane's fighter a level-100 Eevee with always-hit
  // single-target moves so the authored badge/prize flow settles
  // deterministically; the save validator only requires admitted move ids.
  const instances = base.party.instances.map((instance, index) => {
    if (index !== 0) return instance;
    const facts = content.catalog.factsById[instance.speciesId]!;
    const level = 100;
    return {
      ...instance,
      level,
      experience: experienceForLevel(facts.growthRate, level),
      currentHp: maxHpAtLevel(
        facts.baseStats.hp,
        level,
        content.catalog.battleRules.ivs,
        content.catalog.battleRules.evs,
      ),
      moves: ['shadow-punch', 'aerial-ace', 'magical-leaf', 'shock-wave'].map(
        (moveId) => ({
          moveId,
          currentPp: battleContent.moves[moveId]!.pp,
        }),
      ),
    };
  });
  return replaceSaveBody(base, {
    party: { ...base.party, instances },
    location: MAREN_GYM_LOCATION,
    lastHealingPoint: MAREN_GYM_LOCATION,
  });
}

function rheaVictorySnapshot(): SaveSnapshot {
  const base = replaceSaveBody(victorySnapshot(), {
    location: RHEA_GYM_LOCATION,
    lastHealingPoint: RHEA_GYM_LOCATION,
  });
  // The generic level-60 Eevee carries recoil moves and can lose a long
  // four-Pokémon gym battle. Rhea's deterministic flow uses a legal level-100
  // Eevee with non-recoil moves so the test exercises the badge and prize
  // flow rather than move-pool luck.
  const eevee = base.party.instances[0]!;
  const facts = content.catalog.factsById['eevee']!;
  const makeFighter = (id: string): PokemonInstance => ({
    ...eevee,
    id,
    level: 100,
    experience: experienceForLevel(facts.growthRate, 100),
    currentHp: maxHpAtLevel(
      facts.baseStats.hp,
      100,
      content.catalog.battleRules.ivs,
      content.catalog.battleRules.evs,
    ),
    moves: ['swift', 'bite', 'quick-attack', 'tackle'].map((moveId) => ({
      moveId,
      currentPp: battleContent.moves[moveId]!.pp,
    })),
  });
  return replaceSaveBody(base, {
    party: {
      instances: [
        makeFighter('fighter-eevee'),
        base.party.instances[1]!,
      ],
    },
  });
}

function defeatSnapshot(): SaveSnapshot {
  const base = baseCommittedSnapshot();
  const facts = content.catalog.factsById['pidgey']!;
  return replaceSaveBody(base, {
    party: {
      instances: [
        pidgeyAt(2, experienceForLevel(facts.growthRate, 2)),
      ],
    },
    location: GYM_LOCATION,
    lastHealingPoint: GYM_LOCATION,
  });
}

function seedMemory(
  snapshot: SaveSnapshot,
): MemorySaveServiceHandle {
  const memory = createMemorySaveService({
    validate: (candidate) =>
      validateSaveSnapshot(candidate, content.facts),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  return memory;
}

async function startInGym(
  controller: AppController,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === 'marlow-gym' &&
      !state.busy
    );
  });
}

async function startInTansyGym(
  controller: AppController,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === 'tansy-gym' &&
      !state.busy
    );
  });
}

async function startInNivGym(
  controller: AppController,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === 'niv-gym' &&
      !state.busy
    );
  });
}

async function startInCielGym(
  controller: AppController,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === 'ciel-gym' &&
      !state.busy
    );
  });
}

async function startInMarenGym(
  controller: AppController,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === 'maren-gym' &&
      !state.busy
    );
  });
}

async function startInRheaGym(
  controller: AppController,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === 'rhea-gym' &&
      !state.busy
    );
  });
}

function transitionTiles(map: RuntimeMapRecord): Set<string> {
  const tiles = new Set<string>();
  for (const object of map.objects) {
    if (object.kind !== 'transition') continue;
    for (let x = object.x / map.tileWidth; x < (object.x + object.width) / map.tileWidth; x += 1) {
      for (let y = object.y / map.tileHeight; y < (object.y + object.height) / map.tileHeight; y += 1) {
        tiles.add(`${x},${y}`);
      }
    }
  }
  return tiles;
}

function pathToTile(
  map: RuntimeMapRecord,
  from: { tileX: number; tileY: number },
  targetX: number,
  targetY: number,
): MapDirection[] | null {
  const blockedTriggers = transitionTiles(map);
  const key = (x: number, y: number): string => `${x},${y}`;
  const queue: Array<{ x: number; y: number; path: MapDirection[] }> = [
    { x: from.tileX, y: from.tileY, path: [] },
  ];
  const seen = new Set<string>([key(from.tileX, from.tileY)]);
  const offsets: Record<MapDirection, { dx: number; dy: number }> = {
    up: { dx: 0, dy: -1 },
    down: { dx: 0, dy: 1 },
    left: { dx: -1, dy: 0 },
    right: { dx: 1, dy: 0 },
  };
  while (queue.length > 0) {
    const node = queue.shift()!;
    if (node.x === targetX && node.y === targetY) return node.path;
    for (const direction of ['up', 'down', 'left', 'right'] as const) {
      const offset = offsets[direction];
      const x = node.x + offset.dx;
      const y = node.y + offset.dy;
      const id = key(x, y);
      if (seen.has(id)) continue;
      if (id !== key(targetX, targetY) && blockedTriggers.has(id)) continue;
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
      if (isTileBlocked(map, x, y)) continue;
      seen.add(id);
      queue.push({ x, y, path: [...node.path, direction] });
    }
  }
  return null;
}

async function walk(
  controller: AppController,
  path: readonly MapDirection[],
): Promise<void> {
  for (const direction of path) {
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
  }
}

async function standBeforeMarlow(controller: AppController): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const marlow = map.objects.find(
    (object) => object.kind === 'npc' && object.id === 'marlow',
  );
  if (marlow === undefined) throw new Error('Marlow is not in the gym.');
  const tileX = marlow.x / map.tileWidth;
  const tileY = marlow.y / map.tileHeight;
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = {
      up: { dx: 0, dy: -1 },
      down: { dx: 0, dy: 1 },
      left: { dx: -1, dy: 0 },
      right: { dx: 1, dy: 0 },
    }[direction];
    const candidateX = tileX - offset.dx;
    const candidateY = tileY - offset.dy;
    const path = pathToTile(
      map,
      state.world.player,
      candidateX,
      candidateY,
    );
    if (path === null) continue;
    await walk(controller, path);
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
    return;
  }
  throw new Error('No walkable tile adjacent to Marlow.');
}

async function standBeforeTansy(controller: AppController): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const tansy = map.objects.find(
    (object) => object.kind === 'npc' && object.id === 'tansy',
  );
  if (tansy === undefined) throw new Error('Tansy is not in the gym.');
  const tileX = tansy.x / map.tileWidth;
  const tileY = tansy.y / map.tileHeight;
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = {
      up: { dx: 0, dy: -1 },
      down: { dx: 0, dy: 1 },
      left: { dx: -1, dy: 0 },
      right: { dx: 1, dy: 0 },
    }[direction];
    const candidateX = tileX - offset.dx;
    const candidateY = tileY - offset.dy;
    const path = pathToTile(
      map,
      state.world.player,
      candidateX,
      candidateY,
    );
    if (path === null) continue;
    await walk(controller, path);
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
    return;
  }
  throw new Error('No walkable tile adjacent to Tansy.');
}

async function standBeforeNiv(controller: AppController): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const niv = map.objects.find(
    (object) => object.kind === 'npc' && object.id === 'niv',
  );
  if (niv === undefined) throw new Error('Niv is not in the gym.');
  const tileX = niv.x / map.tileWidth;
  const tileY = niv.y / map.tileHeight;
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = {
      up: { dx: 0, dy: -1 },
      down: { dx: 0, dy: 1 },
      left: { dx: -1, dy: 0 },
      right: { dx: 1, dy: 0 },
    }[direction];
    const candidateX = tileX - offset.dx;
    const candidateY = tileY - offset.dy;
    const path = pathToTile(
      map,
      state.world.player,
      candidateX,
      candidateY,
    );
    if (path === null) continue;
    await walk(controller, path);
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
    return;
  }
  throw new Error('No walkable tile adjacent to Niv.');
}

async function standBeforeCiel(controller: AppController): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const ciel = map.objects.find(
    (object) => object.kind === 'npc' && object.id === 'ciel',
  );
  if (ciel === undefined) throw new Error('Ciel is not in the gym.');
  const tileX = ciel.x / map.tileWidth;
  const tileY = ciel.y / map.tileHeight;
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = {
      up: { dx: 0, dy: -1 },
      down: { dx: 0, dy: 1 },
      left: { dx: -1, dy: 0 },
      right: { dx: 1, dy: 0 },
    }[direction];
    const candidateX = tileX - offset.dx;
    const candidateY = tileY - offset.dy;
    const path = pathToTile(
      map,
      state.world.player,
      candidateX,
      candidateY,
    );
    if (path === null) continue;
    await walk(controller, path);
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
    return;
  }
  throw new Error('No walkable tile adjacent to Ciel.');
}

async function standBeforeMaren(controller: AppController): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const maren = map.objects.find(
    (object) => object.kind === 'npc' && object.id === 'maren',
  );
  if (maren === undefined) throw new Error('Maren is not in the gym.');
  const tileX = maren.x / map.tileWidth;
  const tileY = maren.y / map.tileHeight;
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = {
      up: { dx: 0, dy: -1 },
      down: { dx: 0, dy: 1 },
      left: { dx: -1, dy: 0 },
      right: { dx: 1, dy: 0 },
    }[direction];
    const candidateX = tileX - offset.dx;
    const candidateY = tileY - offset.dy;
    const path = pathToTile(
      map,
      state.world.player,
      candidateX,
      candidateY,
    );
    if (path === null) continue;
    await walk(controller, path);
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
    return;
  }
  throw new Error('No walkable tile adjacent to Maren.');
}

async function standBeforeRhea(controller: AppController): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const rhea = map.objects.find(
    (object) => object.kind === 'npc' && object.id === 'rhea',
  );
  if (rhea === undefined) throw new Error('Rhea is not in the gym.');
  const tileX = rhea.x / map.tileWidth;
  const tileY = rhea.y / map.tileHeight;
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = {
      up: { dx: 0, dy: -1 },
      down: { dx: 0, dy: 1 },
      left: { dx: -1, dy: 0 },
      right: { dx: 1, dy: 0 },
    }[direction];
    const candidateX = tileX - offset.dx;
    const candidateY = tileY - offset.dy;
    const path = pathToTile(
      map,
      state.world.player,
      candidateX,
      candidateY,
    );
    if (path === null) continue;
    await walk(controller, path);
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
    return;
  }
  throw new Error('No walkable tile adjacent to Rhea.');
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

/**
 * Close the accepted post-battle GBA panels (progress lines, then any queued
 * evolution offers) before the overworld accepts another interaction.
 */
async function finishPostBattlePanels(
  controller: AppController,
): Promise<void> {
  for (let guard = 0; guard < 50; guard += 1) {
    const state = controller.store.getState();
    if (state.progressBox !== null) {
      controller.dispatch({ type: 'progress.advance' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    if (state.evolution !== null) {
      if (state.evolution.scene !== null) {
        throw new Error('Unexpected evolution scene in the gym flow test.');
      }
      controller.dispatch({ type: 'evolution.cancel' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    return;
  }
  throw new Error('The post-battle panels did not close.');
}

async function startGymBattle(
  controller: AppController,
): Promise<void> {
  await standBeforeMarlow(controller);
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
  const pre = controller.store.getState();
  expect(pre.dialogue?.scriptId).toBe('marlow-talk-script');
  expect(pre.dialogue?.variantId).toBeNull();
  await advanceDialogue(controller);
  await until(() => controller.store.getState().battle !== null);
}

async function startTansyBattle(
  controller: AppController,
): Promise<void> {
  await standBeforeTansy(controller);
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
  const pre = controller.store.getState();
  expect(pre.dialogue?.scriptId).toBe('tansy-talk-script');
  expect(pre.dialogue?.variantId).toBeNull();
  await advanceDialogue(controller);
  await until(() => controller.store.getState().battle !== null);
}

async function startNivBattle(
  controller: AppController,
): Promise<void> {
  await standBeforeNiv(controller);
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
  const pre = controller.store.getState();
  expect(pre.dialogue?.scriptId).toBe('niv-talk-script');
  expect(pre.dialogue?.variantId).toBeNull();
  await advanceDialogue(controller);
  await until(() => controller.store.getState().battle !== null);
}

async function startCielBattle(
  controller: AppController,
): Promise<void> {
  await standBeforeCiel(controller);
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
  const pre = controller.store.getState();
  expect(pre.dialogue?.scriptId).toBe('ciel-talk-script');
  expect(pre.dialogue?.variantId).toBeNull();
  await advanceDialogue(controller);
  await until(() => controller.store.getState().battle !== null);
}

async function startMarenBattle(
  controller: AppController,
): Promise<void> {
  await standBeforeMaren(controller);
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
  const pre = controller.store.getState();
  expect(pre.dialogue?.scriptId).toBe('maren-talk-script');
  expect(pre.dialogue?.variantId).toBeNull();
  await advanceDialogue(controller);
  await until(() => controller.store.getState().battle !== null);
}

async function startRheaBattle(
  controller: AppController,
): Promise<void> {
  await standBeforeRhea(controller);
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
  const pre = controller.store.getState();
  expect(pre.dialogue?.scriptId).toBe('rhea-talk-script');
  expect(pre.dialogue?.variantId).toBeNull();
  await advanceDialogue(controller);
  await until(() => controller.store.getState().battle !== null);
}

function chosenAttack(active: {
  readonly moves: readonly { readonly moveId: string; readonly pp: number }[];
}): string | null {
  const candidates = active.moves
    .filter((slot) => slot.pp > 0)
    .map((slot) => ({
      slot,
      move: battleContent.moves[slot.moveId],
    }))
    .filter(
      ({ move }) =>
        move !== undefined &&
        move.category !== 'status' &&
        (move.basePower ?? 0) > 0 &&
        move.effect.kind !== 'bespoke',
    )
    .sort(
      (left, right) =>
        (right.move?.basePower ?? 0) - (left.move?.basePower ?? 0),
    );
  return (
    candidates[0]?.slot.moveId ??
    active.moves.find((slot) => slot.pp > 0)?.moveId ??
    null
  );
}

async function fightToEnd(
  controller: AppController,
): Promise<{ readonly shiftSeen: boolean }> {
  let shiftSeen = false;
  for (let guard = 0; guard < 300; guard += 1) {
    await until(() => !controller.store.getState().busy);
    const state = controller.store.getState();
    const battle = state.battle;
    if (battle === null) return { shiftSeen };
    if (battle.reward?.pendingMoveLearn !== null && battle.reward !== null) {
      const pending = battle.reward.pendingMoveLearn;
      controller.dispatch({
        type: 'battle.resolveMoveLearn',
        action: 'decline',
      });
      await until(() => {
        const next = controller.store.getState().battle;
        return (
          next === null ||
          next.finished ||
          next.reward?.pendingMoveLearn !== pending
        );
      });
      continue;
    }
    if (battle.state.outcome !== null || battle.finished) {
      await until(() => {
        const next = controller.store.getState().battle;
        return next === null || next.finished;
      });
      return { shiftSeen };
    }
    if (battle.state.phase === 'shift-prompt') {
      shiftSeen = true;
      controller.dispatch({ type: 'battle.shift', accept: false });
      await until(() => !controller.store.getState().busy);
      continue;
    }
    if (battle.state.phase === 'replacement') {
      const activeIndex = battle.state.player.activeIndex;
      const bench = battle.state.player.party.findIndex(
        (combatant, index) => index !== activeIndex && !combatant.fainted,
      );
      if (bench < 0) return { shiftSeen };
      controller.dispatch({ type: 'battle.switch', partyIndex: bench });
      await until(() => !controller.store.getState().busy);
      continue;
    }
    if (battle.state.phase !== 'active') {
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    const active =
      battle.state.player.party[battle.state.player.activeIndex];
    if (active === undefined) throw new Error('No active player Pokémon.');
    const moveId = chosenAttack(active);
    if (moveId === null) throw new Error('The player has no usable move.');
    controller.dispatch({ type: 'battle.useMove', moveId });
    await until(() => !controller.store.getState().busy);
  }
  throw new Error('The gym battle did not finish.');
}

function newestStored(memory: MemorySaveServiceHandle): SaveSnapshot {
  const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
  if (stored === undefined) throw new Error('No stored snapshot.');
  return stored;
}

describe('trainer battle construction', () => {
  it('uses the device battle style in a trainer init', async () => {
    const gym = await content.session.getGym('gym-hearthplain');
    const init = buildTrainerBattleInit({
      battleId: 'battle-1',
      save: victorySnapshot(),
      gym,
      style: 'set',
      game,
      content: battleContent,
    });
    expect(init?.style).toBe('set');
  });

  it('builds a trainer init from the authored roster, held items, and Boss plan', async () => {
    const gym = await content.session.getGym('gym-hearthplain');
    const init = buildTrainerBattleInit({
      battleId: 'battle-1',
      save: victorySnapshot(),
      gym,
      game,
      content: battleContent,
    });
    expect(init).not.toBeNull();
    expect(init).toMatchObject({
      kind: 'trainer',
      style: 'shift',
      ai: { tier: 'boss' },
    });
    expect(init!.ai?.plan).toEqual(gym.ai.plan);
    expect(init!.opponent.trainerName).toBe('Marlow');
    expect(init!.opponent.trainerKind).toBe('gym');
    expect(
      init!.opponent.party.map((member) => ({
        speciesId: member.speciesId,
        formKey: member.formKey,
        level: member.level,
        abilityId: member.abilityId,
        natureId: member.natureId,
        heldItemId: member.heldItemId,
        moves: member.moves.map((move) => move.moveId),
      })),
    ).toEqual([
      {
        speciesId: 'lillipup',
        formKey: 'lillipup',
        level: 10,
        abilityId: 'vital-spirit',
        natureId: 'adamant',
        heldItemId: 'oran-berry',
        moves: ['tackle', 'leer', 'bite', 'work-up'],
      },
      {
        speciesId: 'wooloo',
        formKey: 'wooloo',
        level: 10,
        abilityId: 'fluffy',
        natureId: 'impish',
        heldItemId: 'oran-berry',
        moves: ['tackle', 'growl', 'defense-curl', 'copycat'],
      },
      {
        speciesId: 'eevee',
        formKey: 'eevee',
        level: 10,
        abilityId: 'adaptability',
        natureId: 'jolly',
        heldItemId: 'silk-scarf',
        moves: ['tackle', 'growl', 'sand-attack', 'quick-attack'],
      },
    ]);
  });

  it('awards a badge once and round-trips the save through validation', () => {
    const base = baseCommittedSnapshot();
    const once = awardBadge(base, 'hearthplain-badge');
    expect(once.progress.badges).toEqual(['hearthplain-badge']);
    expect(awardBadge(once, 'hearthplain-badge')).toBe(once);
    expect(validateSaveSnapshot(once, content.facts)).toEqual([]);
  });
});

describe('Marlow gym battle flow', () => {
  it('enters the gym through the Starter Town marlow-gym site transition', async () => {
    const snapshot = replaceSaveBody(victorySnapshot(), {
      location: {
        zoneId: 'hearthplain',
        subAreaId: 'starter-town',
        anchorId: 'starter-town-gym-door',
      },
    });
    const controller = createController(seedMemory(snapshot));
    await controller.ready;
    controller.dispatch({ type: 'title.openSaveList' });
    controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => {
      const state = controller.store.getState();
      return (
        state.phase === 'overworld' &&
        state.world?.mapId === 'starter-town' &&
        !state.busy
      );
    });
    controller.dispatch({ type: 'world.step', direction: 'down' });
    await until(() => !controller.store.getState().busy);
    controller.dispatch({ type: 'world.step', direction: 'up' });
    await until(() => {
      const state = controller.store.getState();
      return (
        state.world?.mapId === 'marlow-gym' &&
        state.world.subAreaId === 'marlow-gym' &&
        !state.busy
      );
    });
    expect(controller.store.getState().world?.anchorId).toBe('gym-entry');
    controller.dispose();
  });

  it('plays Marlow, wins with Boss AI, pays ₽1,000, awards the badge once, and survives reload', async () => {
    const memory = seedMemory(victorySnapshot());
    const audio = new RecordingAudio();
    const controller = createController(memory, audio);
    await startInGym(controller);
    const loaded = controller.store.getState();
    expect(loaded.save?.location).toEqual(GYM_LOCATION);
    expect(loaded.save?.player.money).toBe(3000);
    expect(loaded.save?.progress.badges).toEqual([]);

    await startGymBattle(controller);
    let state = controller.store.getState();
    const battle = state.battle;
    expect(battle).not.toBeNull();
    expect(battle!.kind).toBe('trainer');
    expect(battle!.spawnId).toBeNull();
    expect(state.blockers).toContain('battle');
    expect(battle!.state.opponent.trainerName).toBe('Marlow');
    expect(battle!.state.opponent.trainerKind).toBe('gym');
    expect(battle!.state.ai.tier).toBe('boss');
    expect(battle!.state.ai.plan).toEqual({
      lookahead: true,
      openingMoveId: 'work-up',
      preferredMoveIds: ['bite', 'quick-attack', 'tackle'],
    });
    expect(battle!.beats.map((beat) => beat.kind)).toContain('trainer-intro');
    expect(
      battle!.beats.find((beat) => beat.kind === 'trainer-intro')?.message,
    ).toBe('Marlow wants to battle!');
    expect(audio.music).toContain('music:battle-trainer');

    // Run and capture are refused in a trainer battle.
    const beforeRefusals = controller.store.getState();
    controller.dispatch({ type: 'battle.run' });
    controller.dispatch({ type: 'battle.throwBall', ballId: 'poke-ball' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    state = controller.store.getState();
    expect(state.busy).toBe(false);
    expect(state.battle?.battleId).toBe(beforeRefusals.battle?.battleId);
    expect(state.battle?.state.phase).toBe('active');
    expect(
      state.save?.bag.items.find((stack) => stack.itemId === 'poke-ball')
        ?.quantity,
    ).toBe(1);

    const { shiftSeen } = await fightToEnd(controller);
    expect(shiftSeen).toBe(true);
    await until(
      () => controller.store.getState().battle?.finished === true,
    );
    state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    expect(state.battle!.state.outcome?.prizeMoney).toBe(1000);
    expect(state.battle!.reward?.pendingMoveLearn).toBeNull();
    expect(
      state.battle!.reward?.lines.some(
        (line) =>
          line.kind === 'level-up' && line.instanceId === 'pokemon-starter',
      ),
    ).toBe(true);

    // ₽1,000 at 50 x highest level 10 x 2 for the gym, and the badge once.
    expect(state.save?.player.money).toBe(4000);
    expect(state.save?.progress.badges).toEqual(['hearthplain-badge']);
    // Exp. Share levels the starter from just below Lv. 6 to Lv. 9 and it
    // learns Gust at Lv. 9 with the room available.
    const starter = state.save!.party.instances.find(
      (instance) => instance.id === 'pokemon-starter',
    );
    expect(starter?.level).toBe(9);
    expect(starter?.moves.map((move) => move.moveId)).toContain('gust');
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const stored = newestStored(memory);
    expect(stored.progress.badges).toEqual(['hearthplain-badge']);
    expect(stored.player.money).toBe(4000);
    expect(
      stored.party.instances.find(
        (instance) => instance.id === 'pokemon-starter',
      )?.level,
    ).toBe(9);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);
    // Talking again shows the badge-conditioned post-battle lines and never
    // starts a rematch.
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const post = controller.store.getState();
    expect(post.dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    controller.dispose();

    const reloaded = createController(memory);
    await startInGym(reloaded);
    state = reloaded.store.getState();
    expect(state.save?.progress.badges).toEqual(['hearthplain-badge']);
    expect(state.save?.player.money).toBe(4000);
    expect(
      state.save!.party.instances.find(
        (instance) => instance.id === 'pokemon-starter',
      )?.level,
    ).toBe(9);
    // After reload the badge still gates the battle: facing Marlow shows the
    // post-battle line instead of restarting the gym.
    reloaded.dispatch({ type: 'world.step', direction: 'up' });
    await until(() => !reloaded.store.getState().busy);
    reloaded.dispatch({ type: 'world.interact' });
    await until(() => reloaded.store.getState().dialogue !== null);
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    reloaded.dispose();
  });

  it('commits a defeat, whiteouts to the last healing point, and allows a retry', async () => {
    const memory = seedMemory(defeatSnapshot());
    const controller = createController(memory, new RecordingAudio());
    await startInGym(controller);
    await startGymBattle(controller);

    await fightToEnd(controller);
    await until(() => {
      const state = controller.store.getState();
      return (
        state.battle?.finished === true &&
        state.notice?.code === 'notice.whiteout' &&
        state.world?.anchorId === GYM_LOCATION.anchorId &&
        !state.busy
      );
    });
    let state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('defeat');
    expect(state.battle!.state.outcome?.prizeMoney).toBe(0);
    expect(state.save?.progress.badges).toEqual([]);
    expect(state.save?.player.money).toBe(3000);
    expect(state.save?.location).toEqual(GYM_LOCATION);
    expect(state.save?.lastHealingPoint).toEqual(GYM_LOCATION);
    const retryParty = state.save!.party.instances[0]!;
    expect(retryParty.currentHp).toBeGreaterThan(0);
    expect(retryParty.status).toBe('none');

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    // The badge is still unawarded, so the same leader can be challenged again.
    await startGymBattle(controller);
    state = controller.store.getState();
    expect(state.battle?.kind).toBe('trainer');
    expect(state.battle?.state.opponent.trainerName).toBe('Marlow');
    expect(state.save?.progress.badges).toEqual([]);
    controller.dispose();
  });
});

describe('Tansy gym battle flow', () => {
  it('plays Tansy, awards only the Glimmerwood badge and prize once, and never rematches after the badge', async () => {
    const memory = seedMemory(tansyVictorySnapshot());
    const controller = createController(memory, new RecordingAudio());
    await startInTansyGym(controller);
    let state = controller.store.getState();
    expect(state.save?.location).toEqual(TANSY_GYM_LOCATION);
    expect(state.save?.player.money).toBe(3000);
    expect(state.save?.progress.badges).toEqual([]);

    await startTansyBattle(controller);
    state = controller.store.getState();
    const battle = state.battle!;
    expect(battle.kind).toBe('trainer');
    expect(battle.state.opponent.trainerName).toBe('Tansy');
    expect(battle.state.opponent.trainerKind).toBe('gym');
    expect(battle.state.ai.tier).toBe('boss');
    expect(battle.state.ai.plan).toEqual({
      lookahead: true,
      openingMoveId: 'sleep-powder',
      preferredMoveIds: [
        'sleep-powder',
        'confusion',
        'gust',
        'morning-sun',
        'absorb',
        'twineedle',
        'rage',
      ],
    });
    expect(
      battle.state.opponent.party.map((member) => member.speciesId),
    ).toEqual(['butterfree', 'beautifly', 'beedrill']);
    expect(
      battle.state.opponent.party.every((member) => member.level === 14),
    ).toBe(true);

    await fightToEnd(controller);
    await until(
      () => controller.store.getState().battle?.finished === true,
    );
    state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    // 50 x highest level 14 x 2 for the gym.
    expect(state.battle!.state.outcome?.prizeMoney).toBe(1400);
    expect(state.save?.player.money).toBe(4400);
    expect(state.save?.progress.badges).toEqual(['glimmerwood-badge']);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const stored = newestStored(memory);
    expect(stored.progress.badges).toEqual(['glimmerwood-badge']);
    expect(stored.player.money).toBe(4400);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);
    // The badge-conditioned post-battle lines never start a rematch.
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const post = controller.store.getState();
    expect(post.dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    controller.dispose();

    const reloaded = createController(memory, new RecordingAudio());
    await startInTansyGym(reloaded);
    state = reloaded.store.getState();
    expect(state.save?.progress.badges).toEqual(['glimmerwood-badge']);
    expect(state.save?.player.money).toBe(4400);
    await standBeforeTansy(reloaded);
    reloaded.dispatch({ type: 'world.interact' });
    await until(() => reloaded.store.getState().dialogue !== null);
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    reloaded.dispose();
  });
});

describe('Niv gym battle flow', () => {
  it('plays Niv, awards only the Frostveil badge and prize once, and never rematches after the badge', async () => {
    const memory = seedMemory(nivVictorySnapshot());
    const controller = createController(memory, new RecordingAudio());
    await startInNivGym(controller);
    let state = controller.store.getState();
    expect(state.save?.location).toEqual(NIV_GYM_LOCATION);
    expect(state.save?.player.money).toBe(3000);
    expect(state.save?.progress.badges).toEqual([]);

    await startNivBattle(controller);
    state = controller.store.getState();
    const battle = state.battle!;
    expect(battle.kind).toBe('trainer');
    expect(battle.state.opponent.trainerName).toBe('Niv');
    expect(battle.state.opponent.trainerKind).toBe('gym');
    expect(battle.state.ai.tier).toBe('boss');
    expect(battle.state.ai.plan).toEqual({
      lookahead: true,
      openingMoveId: 'aurora-veil',
      preferredMoveIds: [
        'aurora-veil',
        'blizzard',
        'icicle-crash',
        'ice-punch',
        'confuse-ray',
        'earthquake',
        'ice-shard',
        'ancient-power',
      ],
    });
    expect(
      battle.state.opponent.party.map((member) => member.speciesId),
    ).toEqual(['ninetales', 'sandslash', 'darmanitan', 'lapras', 'mamoswine']);
    expect(
      battle.state.opponent.party.map((member) => member.formKey),
    ).toEqual([
      'ninetales-alola',
      'sandslash-alola',
      'darmanitan-galar',
      'lapras',
      'mamoswine',
    ]);
    expect(
      battle.state.opponent.party.every((member) => member.level === 36),
    ).toBe(true);

    await fightToEnd(controller);
    await until(() => controller.store.getState().battle?.finished === true);
    state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    // 50 x highest level 36 x 2 for the gym.
    expect(state.battle!.state.outcome?.prizeMoney).toBe(3600);
    expect(state.save?.player.money).toBe(6600);
    expect(state.save?.progress.badges).toEqual(['frostveil-badge']);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const stored = newestStored(memory);
    expect(stored.progress.badges).toEqual(['frostveil-badge']);
    expect(stored.player.money).toBe(6600);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);
    // The badge-conditioned post-battle lines never start a rematch.
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const post = controller.store.getState();
    expect(post.dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    controller.dispose();

    const reloaded = createController(memory, new RecordingAudio());
    await startInNivGym(reloaded);
    state = reloaded.store.getState();
    expect(state.save?.progress.badges).toEqual(['frostveil-badge']);
    expect(state.save?.player.money).toBe(6600);
    await standBeforeNiv(reloaded);
    reloaded.dispatch({ type: 'world.interact' });
    await until(() => reloaded.store.getState().dialogue !== null);
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    reloaded.dispose();
  });
});

describe('Maren gym battle flow', () => {
  it('plays Maren, awards only the Harborline badge and prize once, and never rematches after the badge', async () => {
    const memory = seedMemory(marenVictorySnapshot());
    const controller = createController(memory, new RecordingAudio());
    await startInMarenGym(controller);
    let state = controller.store.getState();
    expect(state.save?.location).toEqual(MAREN_GYM_LOCATION);
    expect(state.save?.player.money).toBe(3000);
    expect(state.save?.progress.badges).toEqual([]);

    await startMarenBattle(controller);
    state = controller.store.getState();
    const battle = state.battle!;
    expect(battle.kind).toBe('trainer');
    expect(battle.state.opponent.trainerName).toBe('Maren');
    expect(battle.state.opponent.trainerKind).toBe('gym');
    expect(battle.state.ai.tier).toBe('boss');
    expect(battle.state.ai.plan).toEqual({
      lookahead: true,
      openingMoveId: 'water-pulse',
      preferredMoveIds: [
        'water-pulse',
        'aqua-ring',
        'wide-guard',
        'minimize',
        'fell-stinger',
        'aqua-jet',
        'bind',
        'bite',
        'rapid-spin',
        'tackle',
        'water-gun',
        'harden',
        'growl',
        'pound',
        'play-nice',
      ],
    });
    expect(
      battle.state.opponent.party.map((member) => member.speciesId),
    ).toEqual(['drizzile', 'qwilfish', 'alomomola', 'wartortle']);
    expect(
      battle.state.opponent.party.every((member) => member.level === 18),
    ).toBe(true);

    await fightToEnd(controller);
    await until(
      () => controller.store.getState().battle?.finished === true,
    );
    state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    // 50 x highest level 18 x 2 for the gym.
    expect(state.battle!.state.outcome?.prizeMoney).toBe(1800);
    expect(state.save?.player.money).toBe(4800);
    expect(state.save?.progress.badges).toEqual(['harborline-badge']);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const stored = newestStored(memory);
    expect(stored.progress.badges).toEqual(['harborline-badge']);
    expect(stored.player.money).toBe(4800);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);
    // The badge-conditioned post-battle lines never start a rematch.
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const post = controller.store.getState();
    expect(post.dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    controller.dispose();

    const reloaded = createController(memory, new RecordingAudio());
    await startInMarenGym(reloaded);
    state = reloaded.store.getState();
    expect(state.save?.progress.badges).toEqual(['harborline-badge']);
    expect(state.save?.player.money).toBe(4800);
    await standBeforeMaren(reloaded);
    reloaded.dispatch({ type: 'world.interact' });
    await until(() => reloaded.store.getState().dialogue !== null);
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    reloaded.dispose();
  });
});

describe('Rhea gym battle flow', () => {
  it('plays Rhea, awards only the Cinder Caldera badge and prize once, and never rematches after the badge', async () => {
    const memory = seedMemory(rheaVictorySnapshot());
    const controller = createController(memory, new RecordingAudio());
    await startInRheaGym(controller);
    let state = controller.store.getState();
    expect(state.save?.location).toEqual(RHEA_GYM_LOCATION);
    expect(state.save?.player.money).toBe(3000);
    expect(state.save?.progress.badges).toEqual([]);

    await startRheaBattle(controller);
    state = controller.store.getState();
    const battle = state.battle!;
    expect(battle.kind).toBe('trainer');
    expect(battle.state.opponent.trainerName).toBe('Rhea');
    expect(battle.state.opponent.trainerKind).toBe('gym');
    expect(battle.state.ai.tier).toBe('boss');
    expect(battle.state.ai.plan).toEqual({
      lookahead: true,
      openingMoveId: 'fire-punch',
      preferredMoveIds: [
        'fire-punch',
        'confuse-ray',
        'scary-face',
        'lava-plume',
        'protect',
        'clear-smog',
        'fire-fang',
        'bite',
        'retaliate',
        'incinerate',
        'flame-charge',
        'night-shade',
        'will-o-wisp',
      ],
    });
    expect(
      battle.state.opponent.party.map((member) => member.speciesId),
    ).toEqual(['magby', 'torkoal', 'growlithe', 'ceruledge']);
    expect(
      battle.state.opponent.party.map((member) => member.formKey),
    ).toEqual(['magby', 'torkoal', 'growlithe-hisui', 'ceruledge']);
    expect(
      battle.state.opponent.party.every((member) => member.level === 28),
    ).toBe(true);
    expect(
      battle.state.opponent.party.map((member) => member.heldItemId),
    ).toEqual(['eviolite', 'heat-rock', 'eviolite', 'charcoal']);

    await fightToEnd(controller);
    await until(
      () => controller.store.getState().battle?.finished === true,
    );
    state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    // 50 x highest level 28 x 2 for the gym.
    expect(state.battle!.state.outcome?.prizeMoney).toBe(2800);
    expect(state.save?.player.money).toBe(5800);
    expect(state.save?.progress.badges).toEqual(['cinder-caldera-badge']);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const stored = newestStored(memory);
    expect(stored.progress.badges).toEqual(['cinder-caldera-badge']);
    expect(stored.player.money).toBe(5800);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);
    // The badge-conditioned post-battle lines never start a rematch.
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const post = controller.store.getState();
    expect(post.dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    controller.dispose();

    const reloaded = createController(memory, new RecordingAudio());
    await startInRheaGym(reloaded);
    state = reloaded.store.getState();
    expect(state.save?.progress.badges).toEqual(['cinder-caldera-badge']);
    expect(state.save?.player.money).toBe(5800);
    await standBeforeRhea(reloaded);
    reloaded.dispatch({ type: 'world.interact' });
    await until(() => reloaded.store.getState().dialogue !== null);
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    reloaded.dispose();
  });
});

describe('Ciel gym battle flow', () => {
  it('plays Ciel, awards only the Skyreach badge and prize once, and never rematches after the badge', async () => {
    const memory = seedMemory(cielVictorySnapshot());
    const controller = createController(memory, new RecordingAudio());
    await startInCielGym(controller);
    let state = controller.store.getState();
    expect(state.save?.location).toEqual(CIEL_GYM_LOCATION);
    expect(state.save?.player.money).toBe(3000);
    expect(state.save?.progress.badges).toEqual([]);

    await startCielBattle(controller);
    state = controller.store.getState();
    const battle = state.battle!;
    expect(battle.kind).toBe('trainer');
    expect(battle.state.opponent.trainerName).toBe('Ciel');
    expect(battle.state.opponent.trainerKind).toBe('gym');
    expect(battle.state.ai.tier).toBe('boss');
    expect(battle.state.ai.plan).toEqual({
      lookahead: true,
      openingMoveId: 'calm-mind',
      preferredMoveIds: [
        'calm-mind',
        'psychic',
        'recover',
        'stealth-rock',
        'gyro-ball',
        'heavy-slam',
        'air-slash',
        'moonblast',
      ],
    });
    expect(
      battle.state.opponent.party.map((member) => member.speciesId),
    ).toEqual([
      'alakazam',
      'reuniclus',
      'bronzong',
      'sigilyph',
      'gardevoir',
    ]);
    expect(
      battle.state.opponent.party.map((member) => member.formKey),
    ).toEqual([
      'alakazam',
      'reuniclus',
      'bronzong',
      'sigilyph',
      'gardevoir',
    ]);
    expect(
      battle.state.opponent.party.every((member) => member.level === 58),
    ).toBe(true);

    await fightToEnd(controller);
    await until(() => controller.store.getState().battle?.finished === true);
    state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    // 50 x highest level 58 x 2 for the gym.
    expect(state.battle!.state.outcome?.prizeMoney).toBe(5800);
    expect(state.save?.player.money).toBe(8800);
    expect(state.save?.progress.badges).toEqual(['skyreach-badge']);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const stored = newestStored(memory);
    expect(stored.progress.badges).toEqual(['skyreach-badge']);
    expect(stored.player.money).toBe(8800);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);
    // The badge-conditioned post-battle lines never start a rematch.
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const post = controller.store.getState();
    expect(post.dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    controller.dispose();

    const reloaded = createController(memory, new RecordingAudio());
    await startInCielGym(reloaded);
    state = reloaded.store.getState();
    expect(state.save?.progress.badges).toEqual(['skyreach-badge']);
    expect(state.save?.player.money).toBe(8800);
    await standBeforeCiel(reloaded);
    reloaded.dispatch({ type: 'world.interact' });
    await until(() => reloaded.store.getState().dialogue !== null);
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    reloaded.dispose();
  });
});

describe('gym dialogue badge gates', () => {
  function withBadges(
    snapshot: SaveSnapshot,
    badges: readonly string[],
  ): SaveSnapshot {
    return replaceSaveBody(snapshot, {
      progress: { ...snapshot.progress, badges: [...badges] },
    });
  }

  it("shows Marlow's pre-battle line when only another badge is earned", async () => {
    const controller = createController(
      seedMemory(withBadges(victorySnapshot(), ['glimmerwood-badge'])),
      new RecordingAudio(),
    );
    await startInGym(controller);
    await standBeforeMarlow(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    expect(controller.store.getState().dialogue?.variantId).toBeNull();
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    expect(
      controller.store.getState().battle?.state.opponent.trainerName,
    ).toBe('Marlow');
    controller.dispose();
  });

  it("shows Marlow's post-battle line only after the Hearthplain badge", async () => {
    const controller = createController(
      seedMemory(withBadges(victorySnapshot(), ['hearthplain-badge'])),
      new RecordingAudio(),
    );
    await startInGym(controller);
    await standBeforeMarlow(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-badge');
    expect(state.battle).toBeNull();
    controller.dispose();
  });

  it("shows Tansy's pre-battle line when only the earlier badge is earned", async () => {
    const controller = createController(
      seedMemory(withBadges(tansyVictorySnapshot(), ['hearthplain-badge'])),
      new RecordingAudio(),
    );
    await startInTansyGym(controller);
    await standBeforeTansy(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    expect(controller.store.getState().dialogue?.variantId).toBeNull();
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    expect(
      controller.store.getState().battle?.state.opponent.trainerName,
    ).toBe('Tansy');
    controller.dispose();
  });

  it("shows Tansy's post-battle line only after the Glimmerwood badge", async () => {
    const controller = createController(
      seedMemory(withBadges(tansyVictorySnapshot(), ['glimmerwood-badge'])),
      new RecordingAudio(),
    );
    await startInTansyGym(controller);
    await standBeforeTansy(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-badge');
    expect(state.battle).toBeNull();
    controller.dispose();
  });

  it("shows Niv's pre-battle line when only the earlier badges are earned", async () => {
    const controller = createController(
      seedMemory(
        withBadges(nivVictorySnapshot(), [
          'hearthplain-badge',
          'glimmerwood-badge',
        ]),
      ),
      new RecordingAudio(),
    );
    await startInNivGym(controller);
    await standBeforeNiv(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    expect(controller.store.getState().dialogue?.variantId).toBeNull();
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    expect(
      controller.store.getState().battle?.state.opponent.trainerName,
    ).toBe('Niv');
    controller.dispose();
  });

  it("shows Niv's post-battle line only after the Frostveil badge", async () => {
    const controller = createController(
      seedMemory(withBadges(nivVictorySnapshot(), ['frostveil-badge'])),
      new RecordingAudio(),
    );
    await startInNivGym(controller);
    await standBeforeNiv(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-badge');
    expect(state.battle).toBeNull();
    controller.dispose();
  });

  it("shows Maren's pre-battle line when only an earlier badge is earned", async () => {
    const controller = createController(
      seedMemory(withBadges(marenVictorySnapshot(), ['glimmerwood-badge'])),
      new RecordingAudio(),
    );
    await startInMarenGym(controller);
    await standBeforeMaren(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    expect(controller.store.getState().dialogue?.variantId).toBeNull();
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    expect(
      controller.store.getState().battle?.state.opponent.trainerName,
    ).toBe('Maren');
    controller.dispose();
  });

  it("shows Maren's post-battle line only after the Harborline badge", async () => {
    const controller = createController(
      seedMemory(withBadges(marenVictorySnapshot(), ['harborline-badge'])),
      new RecordingAudio(),
    );
    await startInMarenGym(controller);
    await standBeforeMaren(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-badge');
    expect(state.battle).toBeNull();
    controller.dispose();
  });

  it("shows Bram's pre-battle line when only earlier badges are earned", async () => {
    const controller = createController(
      seedMemory(
        withBadges(bramVictorySnapshot(), [
          'hearthplain-badge',
          'glimmerwood-badge',
          'cinderworks-badge',
        ]),
      ),
      new RecordingAudio(),
    );
    await startInBramGym(controller);
    await standBeforeBram(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    expect(controller.store.getState().dialogue?.variantId).toBeNull();
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    expect(
      controller.store.getState().battle?.state.opponent.trainerName,
    ).toBe('Bram');
    controller.dispose();
  });
  it("shows Bram's post-battle line only after the Sunscar badge", async () => {
    const controller = createController(
      seedMemory(withBadges(bramVictorySnapshot(), ['sunscar-badge'])),
      new RecordingAudio(),
    );
    await startInBramGym(controller);
    await standBeforeBram(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-badge');
    expect(state.battle).toBeNull();
    controller.dispose();
  });
  it("shows Rhea's pre-battle line when only another badge is earned", async () => {
    const controller = createController(
      seedMemory(withBadges(rheaVictorySnapshot(), ['glimmerwood-badge'])),
      new RecordingAudio(),
    );
    await startInRheaGym(controller);
    await standBeforeRhea(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    expect(controller.store.getState().dialogue?.variantId).toBeNull();
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    expect(
      controller.store.getState().battle?.state.opponent.trainerName,
    ).toBe('Rhea');
    controller.dispose();
  });

  it("shows Rhea's post-battle line only after the Cinder Caldera badge", async () => {
    const controller = createController(
      seedMemory(withBadges(rheaVictorySnapshot(), ['cinder-caldera-badge'])),
      new RecordingAudio(),
    );
    await startInRheaGym(controller);
    await standBeforeRhea(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-badge');
    expect(state.battle).toBeNull();
    controller.dispose();
  });

  it("shows Ciel's pre-battle line when only the earlier badges are earned", async () => {
    const controller = createController(
      seedMemory(
        withBadges(cielVictorySnapshot(), [
          'hearthplain-badge',
          'glimmerwood-badge',
          'frostveil-badge',
        ]),
      ),
      new RecordingAudio(),
    );
    await startInCielGym(controller);
    await standBeforeCiel(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    expect(controller.store.getState().dialogue?.variantId).toBeNull();
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    expect(
      controller.store.getState().battle?.state.opponent.trainerName,
    ).toBe('Ciel');
    controller.dispose();
  });

  it("shows Ciel's post-battle line only after the Skyreach badge", async () => {
    const controller = createController(
      seedMemory(withBadges(cielVictorySnapshot(), ['skyreach-badge'])),
      new RecordingAudio(),
    );
    await startInCielGym(controller);
    await standBeforeCiel(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-badge');
    expect(state.battle).toBeNull();
    controller.dispose();
  });

  it("shows Kett's pre-battle line when only earlier badges are earned", async () => {
    const controller = createController(
      seedMemory(
        withBadges(kettVictorySnapshot(), [
          'hearthplain-badge',
          'glimmerwood-badge',
        ]),
      ),
      new RecordingAudio(),
    );
    await startInKettGym(controller);
    await standBeforeKett(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    expect(controller.store.getState().dialogue?.variantId).toBeNull();
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    expect(
      controller.store.getState().battle?.state.opponent.trainerName,
    ).toBe('Kett');
    controller.dispose();
  });
  it("shows Kett's post-battle line only after the Cinderworks badge", async () => {
    const controller = createController(
      seedMemory(withBadges(kettVictorySnapshot(), ['cinderworks-badge'])),
      new RecordingAudio(),
    );
    await startInKettGym(controller);
    await standBeforeKett(controller);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-badge');
    expect(state.battle).toBeNull();
    controller.dispose();
  });
});

const BRAM_GYM_LOCATION: LocationState = {
  zoneId: 'sunscar',
  subAreaId: 'bram-gym',
  anchorId: 'gym-entry',
};

function bramVictorySnapshot(): SaveSnapshot {
  return replaceSaveBody(victorySnapshot(), {
    location: BRAM_GYM_LOCATION,
    lastHealingPoint: BRAM_GYM_LOCATION,
  });
}

async function startInBramGym(
  controller: AppController,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === 'bram-gym' &&
      !state.busy
    );
  });
}

async function standBeforeBram(controller: AppController): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const bram = map.objects.find(
    (object) => object.kind === 'npc' && object.id === 'bram',
  );
  if (bram === undefined) throw new Error('Bram is not in the gym.');
  const tileX = bram.x / map.tileWidth;
  const tileY = bram.y / map.tileHeight;
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = {
      up: { dx: 0, dy: -1 },
      down: { dx: 0, dy: 1 },
      left: { dx: -1, dy: 0 },
      right: { dx: 1, dy: 0 },
    }[direction];
    const candidateX = tileX - offset.dx;
    const candidateY = tileY - offset.dy;
    const path = pathToTile(
      map,
      state.world.player,
      candidateX,
      candidateY,
    );
    if (path === null) continue;
    await walk(controller, path);
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
    return;
  }
  throw new Error('No walkable tile adjacent to Bram.');
}

async function startBramBattle(
  controller: AppController,
): Promise<void> {
  await standBeforeBram(controller);
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
  const pre = controller.store.getState();
  expect(pre.dialogue?.scriptId).toBe('bram-talk-script');
  expect(pre.dialogue?.variantId).toBeNull();
  await advanceDialogue(controller);
  await until(() => controller.store.getState().battle !== null);
}

describe('Bram gym battle flow', () => {
  it('enters the gym through the Oasis Town bram-gym site transition', async () => {
    const snapshot = replaceSaveBody(victorySnapshot(), {
      location: {
        zoneId: 'sunscar',
        subAreaId: 'oasis-town',
        anchorId: 'oasis-town-gym-door',
      },
    });
    const controller = createController(seedMemory(snapshot));
    await controller.ready;
    controller.dispatch({ type: 'title.openSaveList' });
    controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => {
      const state = controller.store.getState();
      return (
        state.phase === 'overworld' &&
        state.world?.mapId === 'oasis-town' &&
        !state.busy
      );
    });
    controller.dispatch({ type: 'world.step', direction: 'up' });
    await until(() => {
      const state = controller.store.getState();
      return (
        state.world?.mapId === 'bram-gym' &&
        state.world.subAreaId === 'bram-gym' &&
        !state.busy
      );
    });
    expect(controller.store.getState().world?.anchorId).toBe('gym-entry');
    controller.dispose();
  });

  it('plays Bram, awards only the Sunscar badge and prize once, and never rematches after the badge', async () => {
    const memory = seedMemory(bramVictorySnapshot());
    const controller = createController(memory, new RecordingAudio());
    await startInBramGym(controller);
    let state = controller.store.getState();
    expect(state.save?.location).toEqual(BRAM_GYM_LOCATION);
    expect(state.save?.player.money).toBe(3000);
    expect(state.save?.progress.badges).toEqual([]);

    await startBramBattle(controller);
    state = controller.store.getState();
    const battle = state.battle!;
    expect(battle.kind).toBe('trainer');
    expect(battle.state.opponent.trainerName).toBe('Bram');
    expect(battle.state.opponent.trainerKind).toBe('gym');
    expect(battle.state.ai.tier).toBe('boss');
    expect(battle.state.ai.plan).toEqual({
      lookahead: true,
      openingMoveId: 'bulldoze',
      preferredMoveIds: [
        'sucker-punch',
        'sandstorm',
        'bulldoze',
        'knock-off',
        'assurance',
        'rollout',
        'iron-head',
        'mud-slap',
        'dig',
        'crunch',
        'sand-tomb',
        'stomp',
        'strength',
        'counter',
      ],
    });
    expect(
      battle.state.opponent.party.map((member) => member.speciesId),
    ).toEqual(['mudbray', 'donphan', 'hippopotas', 'dugtrio']);
    expect(
      battle.state.opponent.party.every((member) => member.level === 26),
    ).toBe(true);
    expect(battle.state.opponent.party.at(-1)?.formKey).toBe('dugtrio-alola');

    await fightToEnd(controller);
    await until(
      () => controller.store.getState().battle?.finished === true,
    );
    state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    // 50 x highest level 26 x 2 for the gym.
    expect(state.battle!.state.outcome?.prizeMoney).toBe(2600);
    expect(state.save?.player.money).toBe(5600);
    expect(state.save?.progress.badges).toEqual(['sunscar-badge']);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const stored = newestStored(memory);
    expect(stored.progress.badges).toEqual(['sunscar-badge']);
    expect(stored.player.money).toBe(5600);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);
    // The badge-conditioned post-battle lines never start a rematch.
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const post = controller.store.getState();
    expect(post.dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    controller.dispose();

    const reloaded = createController(memory, new RecordingAudio());
    await startInBramGym(reloaded);
    state = reloaded.store.getState();
    expect(state.save?.progress.badges).toEqual(['sunscar-badge']);
    expect(state.save?.player.money).toBe(5600);
    await standBeforeBram(reloaded);
    reloaded.dispatch({ type: 'world.interact' });
    await until(() => reloaded.store.getState().dialogue !== null);
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    reloaded.dispose();
  });
});

const KETT_GYM_LOCATION: LocationState = {
  zoneId: 'cinderworks',
  subAreaId: 'kett-gym',
  anchorId: 'gym-entry',
};

function kettVictorySnapshot(): SaveSnapshot {
  return replaceSaveBody(victorySnapshot(), {
    location: KETT_GYM_LOCATION,
    lastHealingPoint: KETT_GYM_LOCATION,
  });
}

async function startInKettGym(
  controller: AppController,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === 'kett-gym' &&
      !state.busy
    );
  });
}

async function standBeforeKett(controller: AppController): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const kett = map.objects.find(
    (object) => object.kind === 'npc' && object.id === 'kett',
  );
  if (kett === undefined) throw new Error('Kett is not in the gym.');
  const tileX = kett.x / map.tileWidth;
  const tileY = kett.y / map.tileHeight;
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = {
      up: { dx: 0, dy: -1 },
      down: { dx: 0, dy: 1 },
      left: { dx: -1, dy: 0 },
      right: { dx: 1, dy: 0 },
    }[direction];
    const candidateX = tileX - offset.dx;
    const candidateY = tileY - offset.dy;
    const path = pathToTile(
      map,
      state.world.player,
      candidateX,
      candidateY,
    );
    if (path === null) continue;
    await walk(controller, path);
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
    return;
  }
  throw new Error('No walkable tile adjacent to Kett.');
}

async function startKettBattle(
  controller: AppController,
): Promise<void> {
  await standBeforeKett(controller);
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
  const pre = controller.store.getState();
  expect(pre.dialogue?.scriptId).toBe('kett-talk-script');
  expect(pre.dialogue?.variantId).toBeNull();
  await advanceDialogue(controller);
  await until(() => controller.store.getState().battle !== null);
}

describe('Kett gym battle flow', () => {
  it('enters the gym through the Industrial Town kett-gym site transition', async () => {
    const snapshot = replaceSaveBody(victorySnapshot(), {
      location: {
        zoneId: 'cinderworks',
        subAreaId: 'industrial-town',
        anchorId: 'industrial-town-gym-door',
      },
    });
    const controller = createController(seedMemory(snapshot));
    await controller.ready;
    controller.dispatch({ type: 'title.openSaveList' });
    controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => {
      const state = controller.store.getState();
      return (
        state.phase === 'overworld' &&
        state.world?.mapId === 'industrial-town' &&
        !state.busy
      );
    });
    controller.dispatch({ type: 'world.step', direction: 'up' });
    await until(() => {
      const state = controller.store.getState();
      return (
        state.world?.mapId === 'kett-gym' &&
        state.world.subAreaId === 'kett-gym' &&
        !state.busy
      );
    });
    expect(controller.store.getState().world?.anchorId).toBe('gym-entry');
    controller.dispose();
  });

  it('plays Kett, awards only the Cinderworks badge and prize once, and never rematches after the badge', async () => {
    const memory = seedMemory(kettVictorySnapshot());
    const controller = createController(memory, new RecordingAudio());
    await startInKettGym(controller);
    let state = controller.store.getState();
    expect(state.save?.location).toEqual(KETT_GYM_LOCATION);
    expect(state.save?.player.money).toBe(3000);
    expect(state.save?.progress.badges).toEqual([]);

    await startKettBattle(controller);
    state = controller.store.getState();
    const battle = state.battle!;
    expect(battle.kind).toBe('trainer');
    expect(battle.state.opponent.trainerName).toBe('Kett');
    expect(battle.state.opponent.trainerKind).toBe('gym');
    expect(battle.state.ai.tier).toBe('boss');
    expect(battle.state.ai.plan).toEqual({
      lookahead: true,
      openingMoveId: 'spark',
      preferredMoveIds: [
        'spark',
        'bite',
        'thunder-wave',
        'gyro-ball',
        'electro-ball',
        'thunder-shock',
        'fell-stinger',
        'thunderbolt',
        'discharge',
      ],
    });
    expect(
      battle.state.opponent.party.map((member) => member.speciesId),
    ).toEqual(['luxio', 'magnemite', 'togedemaru', 'raichu']);
    expect(
      battle.state.opponent.party.every((member) => member.level === 22),
    ).toBe(true);

    await fightToEnd(controller);
    await until(
      () => controller.store.getState().battle?.finished === true,
    );
    state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    // 50 x highest level 22 x 2 for the gym.
    expect(state.battle!.state.outcome?.prizeMoney).toBe(2200);
    expect(state.save?.player.money).toBe(5200);
    expect(state.save?.progress.badges).toEqual(['cinderworks-badge']);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const stored = newestStored(memory);
    expect(stored.progress.badges).toEqual(['cinderworks-badge']);
    expect(stored.player.money).toBe(5200);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);
    // The badge-conditioned post-battle lines never start a rematch.
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    const post = controller.store.getState();
    expect(post.dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    controller.dispose();

    const reloaded = createController(memory, new RecordingAudio());
    await startInKettGym(reloaded);
    state = reloaded.store.getState();
    expect(state.save?.progress.badges).toEqual(['cinderworks-badge']);
    expect(state.save?.player.money).toBe(5200);
    await standBeforeKett(reloaded);
    reloaded.dispatch({ type: 'world.interact' });
    await until(() => reloaded.store.getState().dialogue !== null);
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-badge');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    reloaded.dispose();
  });
});
