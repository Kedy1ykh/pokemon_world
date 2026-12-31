// @vitest-environment jsdom
// @vitest-environment-options {"pretendToBeVisual": true}
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ActiveSpawn, ActiveUniqueSpawn } from '@pokeworld/core';
import type { OverworldSceneState } from '@pokeworld/adapters/scenes';
import type { OverworldScene } from '@pokeworld/adapters/scenes';
import { installCanvas2dShim } from './support/canvas-shim';
import {
  LAB_ENTRY,
  TOWN_START,
  testLabMap,
  testTownMap,
} from './support/world-fixtures';

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 5000,
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error('The scene did not reach the expected state.');
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function townState(overrides: Partial<OverworldSceneState> = {}): OverworldSceneState {
  return {
    map: testTownMap(),
    player: TOWN_START,
    timePhase: 'night',
    weather: 'rain',
    zoneName: 'Hearthplain',
    prompt: null,
    ...overrides,
  };
}

const VISIBLE_SPAWN: ActiveSpawn = {
  spawnId: 'sp-0016-hearthplain-primary-node-1',
  appearanceId: 'sp-0016-hearthplain-primary',
  entryId: 'sp-0016',
  habitatId: 'forest',
  speciesId: 'pidgey',
  formKey: 'pidgey',
  level: 5,
  rarity: 'common',
  tierWeight: 50,
  spawnWeight: 2.7778,
  activeSpawnRange: { min: 4, max: 8 },
  respawnRule: 'sub-area-leave-or-rest',
  tileX: 3,
  tileY: 3,
  facing: 'down',
};

const VISIBLE_UNIQUE: ActiveUniqueSpawn = {
  spawnId: 'heart-cut-diancie',
  questId: 'mythical.diancie',
  speciesId: 'diancie',
  formKey: 'diancie',
  level: 10,
  tileX: 3,
  tileY: 3,
  facing: 'down',
};

describe('Phaser HEADLESS overworld scene', () => {
  type SceneModule = typeof import('@pokeworld/adapters/scenes');
  let scenes: SceneModule;
  let restoreCanvas: (() => void) | null = null;

  beforeAll(async () => {
    restoreCanvas = installCanvas2dShim();
    scenes = await import('@pokeworld/adapters/scenes');
  });

  afterAll(() => {
    restoreCanvas?.();
  });

  const games: Array<{
    game: ReturnType<SceneModule['createOverworldGame']>;
    parent: HTMLElement;
  }> = [];

  afterEach(() => {
    for (const { game, parent } of games.splice(0)) {
      game.destroy(true);
      parent.remove();
    }
  });

  it('boots, renders one map with y-sorted actors/props, and follows state transitions', async () => {
    const parent = document.createElement('div');
    document.body.append(parent);
    const game = scenes.createOverworldGame({
      parent,
      renderer: 'headless',
      width: 320,
      height: 180,
    });
    games.push({ game, parent });

    let scene: OverworldScene | null = null;
    await waitFor(() => {
      try {
        const found = game.scene.getScene(scenes.OVERWORLD_SCENE_KEY) as
          | OverworldScene
          | undefined;
        if (found === undefined || found === null) return false;
        scene = found;
        return found.getSnapshot().booted;
      } catch {
        return false;
      }
    });
    expect(scene).not.toBeNull();
    const activeScene = scene as unknown as OverworldScene;

    activeScene.applyState(townState());
    await waitFor(() => activeScene.getSnapshot().mapId === 'test-town');
    let snapshot = activeScene.getSnapshot();
    expect(snapshot).toMatchObject({
      booted: true,
      mapId: 'test-town',
      player: TOWN_START,
      timePhase: 'night',
      weather: 'rain',
      renderedTiles: 35,
      renderedArtTiles: 0,
      renderedActorSprites: 0,
      renderedArtObjects: 0,
      renderedArtSpawns: 0,
      renderedObjects: 3,
      renderedLights: 1,
      ySorted: true,
    });

    // Walking updates the rendered player without rebuilding the map.
    activeScene.applyState(townState({ player: { tileX: 2, tileY: 3, facing: 'down' } }));
    snapshot = activeScene.getSnapshot();
    expect(snapshot.player).toEqual({ tileX: 2, tileY: 3, facing: 'down' });
    expect(snapshot.renderedTiles).toBe(35);
    expect(snapshot.renderedObjects).toBe(3);

    // A map transition swaps the active map and its presentation.
    activeScene.applyState({
      map: testLabMap(),
      player: LAB_ENTRY,
      timePhase: 'day',
      weather: 'clear',
      zoneName: 'Hearthplain',
      prompt: 'Archive',
    });
    await waitFor(() => activeScene.getSnapshot().mapId === 'test-lab');
    snapshot = activeScene.getSnapshot();
    expect(snapshot).toMatchObject({
      mapId: 'test-lab',
      player: LAB_ENTRY,
      timePhase: 'day',
      weather: 'clear',
      prompt: 'Archive',
      renderedTiles: 20,
      renderedObjects: 1,
      renderedLights: 0,
      ySorted: true,
    });

    // Returning to the town restores its presentation from state.
    activeScene.applyState(townState({ timePhase: 'dusk' }));
    await waitFor(() => activeScene.getSnapshot().mapId === 'test-town');
    expect(activeScene.getSnapshot()).toMatchObject({
      mapId: 'test-town',
      timePhase: 'dusk',
      weather: 'rain',
      renderedTiles: 35,
    });
  });

  it('renders the visible wild spawns and refreshes only their markers', async () => {
    const parent = document.createElement('div');
    document.body.append(parent);
    const game = scenes.createOverworldGame({
      parent,
      renderer: 'headless',
      width: 320,
      height: 180,
    });
    games.push({ game, parent });
    let scene: OverworldScene | null = null;
    await waitFor(() => {
      try {
        const found = game.scene.getScene(scenes.OVERWORLD_SCENE_KEY) as
          | OverworldScene
          | undefined;
        if (found === undefined || found === null) return false;
        scene = found;
        return found.getSnapshot().booted;
      } catch {
        return false;
      }
    });
    const activeScene = scene as unknown as OverworldScene;
    activeScene.applyState(townState({ spawns: [VISIBLE_SPAWN] }));
    await waitFor(() => activeScene.getSnapshot().mapId === 'test-town');
    expect(activeScene.getSnapshot().renderedSpawns).toBe(1);
    // Defeating the spawn updates the marker count without rebuilding the map.
    activeScene.applyState(townState({ spawns: [] }));
    expect(activeScene.getSnapshot().renderedSpawns).toBe(0);
    expect(activeScene.getSnapshot().renderedTiles).toBe(35);
    // A rest/leave refresh brings the visible spawn back.
    activeScene.applyState(townState({ spawns: [VISIBLE_SPAWN] }));
    expect(activeScene.getSnapshot().renderedSpawns).toBe(1);
  });

  it('renders a stage-gated unique confrontation marker', async () => {
    const parent = document.createElement('div');
    document.body.append(parent);
    const game = scenes.createOverworldGame({
      parent,
      renderer: 'headless',
      width: 320,
      height: 180,
    });
    games.push({ game, parent });
    let scene: OverworldScene | null = null;
    await waitFor(() => {
      try {
        const found = game.scene.getScene(scenes.OVERWORLD_SCENE_KEY) as
          | OverworldScene
          | undefined;
        if (found === undefined || found === null) return false;
        scene = found;
        return found.getSnapshot().booted;
      } catch {
        return false;
      }
    });
    const activeScene = scene as unknown as OverworldScene;
    activeScene.applyState(townState({ uniqueSpawns: [VISIBLE_UNIQUE] }));
    await waitFor(() => activeScene.getSnapshot().mapId === 'test-town');
    expect(activeScene.getSnapshot().renderedSpawns).toBe(1);
    activeScene.applyState(townState({ uniqueSpawns: [] }));
    expect(activeScene.getSnapshot().renderedSpawns).toBe(0);
  });

  it('draws ground and prop art for any authored T0 zone sheet from manifest metadata', async () => {
    const parent = document.createElement('div');
    document.body.append(parent);
    const game = scenes.createOverworldGame({
      parent,
      renderer: 'headless',
      width: 320,
      height: 180,
    });
    games.push({ game, parent });
    let scene: OverworldScene | null = null;
    await waitFor(() => {
      try {
        const found = game.scene.getScene(scenes.OVERWORLD_SCENE_KEY) as
          | OverworldScene
          | undefined;
        if (found === undefined || found === null) return false;
        scene = found;
        return found.getSnapshot().booted;
      } catch {
        return false;
      }
    });
    const source = document.createElement('canvas');
    source.width = 256;
    source.height = 256;
    const texture = game.textures.addCanvas(
      'tileset:env:glimmerwood-tileset',
      source,
    );
    expect(texture).not.toBeNull();
    for (let index = 0; index < 64; index += 1) {
      texture!.add(
        index,
        0,
        (index % 8) * 32,
        Math.floor(index / 8) * 32,
        32,
        32,
      );
    }
    const addFrames = (
      key: string,
      width: number,
      height: number,
      frameWidth = 32,
      frameHeight = 32,
    ): void => {
      const sheet = document.createElement('canvas');
      sheet.width = width;
      sheet.height = height;
      const added = game.textures.addCanvas(key, sheet);
      expect(added).not.toBeNull();
      const columns = width / frameWidth;
      const rows = height / frameHeight;
      for (let index = 0; index < columns * rows; index += 1) {
        added!.add(
          index,
          0,
          (index % columns) * frameWidth,
          Math.floor(index / columns) * frameHeight,
          frameWidth,
          frameHeight,
        );
      }
    };
    addFrames('actor:sprite:player', 128, 128);
    addFrames('actor:sprite:npc-set', 128, 256);
    addFrames('sheet:env:glimmerwood-props', 256, 128);
    addFrames('pmd:pidgey', 120, 320, 24, 40);
    expect(game.textures.exists('tileset:env:glimmerwood-tileset')).toBe(true);
    expect(
      game.textures.get('tileset:env:glimmerwood-tileset').frameTotal,
    ).toBeGreaterThan(1);

    const activeScene = scene as unknown as OverworldScene;
    const baseMap = testTownMap();
    const glimmerwoodMap = {
      ...baseMap,
      tilesets: baseMap.tilesets.map((tileset) => ({
        ...tileset,
        assetId: 'env:glimmerwood-tileset',
      })),
      objects: baseMap.objects.map((object) =>
        object.kind === 'prop'
          ? { ...object, assetId: 'env:glimmerwood-props' }
          : object,
      ),
    };
    activeScene.applyState(
      townState({
        map: glimmerwoodMap,
        art: {
          environmentUrls: {
            'env:glimmerwood-tileset': 'memory://overworld-art-test',
            'env:glimmerwood-props': 'memory://props-art-test',
          },
          environmentSheets: {
            'env:glimmerwood-tileset': {
              frameWidth: 32,
              frameHeight: 32,
              columns: 8,
              rows: 8,
            },
            'env:glimmerwood-props': {
              frameWidth: 32,
              frameHeight: 32,
              columns: 8,
              rows: 4,
            },
          },
          actorUrls: {
            'sprite:player': 'memory://player-art-test',
            'sprite:npc-set': 'memory://npc-art-test',
          },
          npcSpriteRows: { townsfolk: 0 },
          overworldSprites: {
            pidgey: {
              url: 'memory://pidgey-art-test',
              frameWidth: 24,
              frameHeight: 40,
              columns: 5,
              rows: 8,
            },
          },
        },
        spawns: [VISIBLE_SPAWN],
      }),
    );
    await waitFor(() => activeScene.getSnapshot().mapId === 'test-town');
    expect(activeScene.getSnapshot()).toMatchObject({
      renderedTiles: 35,
      renderedArtTiles: 35,
      renderedActorSprites: 2,
      renderedArtObjects: 1,
      renderedSpawns: 1,
      renderedArtSpawns: 1,
    });
  });
});
