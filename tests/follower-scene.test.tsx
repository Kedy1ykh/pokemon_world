// @vitest-environment jsdom
// @vitest-environment-options {"pretendToBeVisual": true}
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { OverworldScene } from '@pokeworld/adapters/scenes';
import type {
  OverworldFollower,
  OverworldSceneArt,
  OverworldSceneState,
} from '@pokeworld/adapters/scenes';
import { installCanvas2dShim } from './support/canvas-shim';
import { LAB_ENTRY, TOWN_START, testLabMap, testTownMap } from './support/world-fixtures';

const PIGEY_SHEET = {
  url: 'memory://pidgey-art-test',
  frameWidth: 24,
  frameHeight: 40,
  columns: 5,
  rows: 8,
} as const;

const FOLLOWER: OverworldFollower = {
  instanceId: 'mon-1',
  speciesId: 'pidgey',
  formKey: 'pidgey',
};

const FOLLOWER_ART: OverworldSceneArt = {
  environmentUrls: {},
  environmentSheets: {},
  actorUrls: {},
  npcSpriteRows: {},
  overworldSprites: { pidgey: PIGEY_SHEET },
};

function townState(
  overrides: Partial<OverworldSceneState> = {},
): OverworldSceneState {
  return {
    map: testTownMap(),
    player: TOWN_START,
    timePhase: 'night',
    weather: 'rain',
    zoneName: 'Hearthplain',
    prompt: null,
    follower: FOLLOWER,
    art: FOLLOWER_ART,
    ...overrides,
  };
}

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

describe('overworld follower presentation', () => {
  let scenes: typeof import('@pokeworld/adapters/scenes');
  let restoreCanvas: (() => void) | null = null;

  beforeAll(async () => {
    restoreCanvas = installCanvas2dShim();
    scenes = await import('@pokeworld/adapters/scenes');
  });

  afterAll(() => {
    restoreCanvas?.();
  });

  const games: Array<{
    game: ReturnType<typeof scenes.createOverworldGame>;
    parent: HTMLElement;
  }> = [];

  afterEach(() => {
    for (const { game, parent } of games.splice(0)) {
      game.destroy(true);
      parent.remove();
    }
  });

  async function boot(): Promise<{
    scene: OverworldScene;
    game: ReturnType<typeof scenes.createOverworldGame>;
  }> {
    const parent = document.createElement('div');
    document.body.append(parent);
    const game = scenes.createOverworldGame({
      parent,
      renderer: 'headless',
      width: 320,
      height: 180,
    });
    games.push({ game, parent });
    let found: OverworldScene | null = null;
    await waitFor(() => {
      try {
        const scene = game.scene.getScene(scenes.OVERWORLD_SCENE_KEY) as
          | OverworldScene
          | undefined;
        if (scene === undefined || scene === null) return false;
        found = scene;
        return scene.getSnapshot().booted;
      } catch {
        return false;
      }
    });
    const scene = found as unknown as OverworldScene;
    const sheet = document.createElement('canvas');
    sheet.width = 120;
    sheet.height = 320;
    const texture = game.textures.addCanvas('pmd:pidgey', sheet);
    expect(texture).not.toBeNull();
    const columns = 120 / 24;
    const rows = 320 / 40;
    for (let index = 0; index < columns * rows; index += 1) {
      texture!.add(
        index,
        0,
        (index % columns) * 24,
        Math.floor(index / columns) * 40,
        24,
        40,
      );
    }
    return { scene, game };
  }

  it('draws the follower as a y-sorted actor and trails the recorded tile path', async () => {
    const { scene } = await boot();
    scene.applyState(townState());
    await waitFor(() => scene.getSnapshot().mapId === 'test-town');
    let snapshot = scene.getSnapshot();
    expect(snapshot).toMatchObject({
      renderedFollowers: 1,
      renderedFollowerArt: 1,
      renderedLights: 1,
      renderedObjects: 3,
      ySorted: true,
      follower: {
        instanceId: 'mon-1',
        speciesId: 'pidgey',
        formKey: 'pidgey',
        // It appears on the tile behind the player's facing, not on top of it.
        tileX: TOWN_START.tileX,
        tileY: TOWN_START.tileY - 1,
        facing: 'down',
        art: true,
      },
    });

    // Each committed step moves the follower onto the player's previous tile.
    scene.applyState(
      townState({ player: { tileX: 2, tileY: 3, facing: 'down' } }),
    );
    snapshot = scene.getSnapshot();
    expect(snapshot.follower).toMatchObject({
      tileX: 2,
      tileY: 2,
      facing: 'down',
    });

    scene.applyState(
      townState({ player: { tileX: 3, tileY: 3, facing: 'right' } }),
    );
    snapshot = scene.getSnapshot();
    expect(snapshot.follower).toMatchObject({
      tileX: 2,
      tileY: 3,
      facing: 'right',
    });

    // Turning in place is not a step: the follower stops where it is.
    scene.applyState(
      townState({ player: { tileX: 3, tileY: 3, facing: 'up' } }),
    );
    snapshot = scene.getSnapshot();
    expect(snapshot.follower).toMatchObject({
      tileX: 2,
      tileY: 3,
      facing: 'right',
    });

    // A map transition snaps the follower back beside the player.
    scene.applyState(
      townState({
        map: testLabMap(),
        player: LAB_ENTRY,
        timePhase: 'day',
        weather: 'clear',
      }),
    );
    await waitFor(() => scene.getSnapshot().mapId === 'test-lab');
    snapshot = scene.getSnapshot();
    expect(snapshot.follower).toMatchObject({
      // LAB_ENTRY faces up, so the tile behind it is one south.
      tileX: LAB_ENTRY.tileX,
      tileY: LAB_ENTRY.tileY + 1,
      facing: 'up',
    });
    expect(snapshot.renderedFollowers).toBe(1);

    // Hide it: the whole actor, shadow and trailing state disappear.
    scene.applyState(
      townState({
        map: testLabMap(),
        player: LAB_ENTRY,
        timePhase: 'day',
        weather: 'clear',
        follower: null,
      }),
    );
    snapshot = scene.getSnapshot();
    expect(snapshot.renderedFollowers).toBe(0);
    expect(snapshot.renderedFollowerArt).toBe(0);
    expect(snapshot.follower).toBeNull();

    // Free walk resumes: it reappears beside the player, not on the old trail.
    scene.applyState(
      townState({
        map: testLabMap(),
        player: LAB_ENTRY,
        timePhase: 'day',
        weather: 'clear',
      }),
    );
    snapshot = scene.getSnapshot();
    expect(snapshot.follower).toMatchObject({
      tileX: LAB_ENTRY.tileX,
      tileY: LAB_ENTRY.tileY + 1,
    });

    // A same-map flag rebuild (authored prop visibility) keeps the trail
    // instead of snapping the follower back to the player.
    scene.applyState(
      townState({
        map: testLabMap(),
        player: LAB_ENTRY,
        timePhase: 'day',
        weather: 'clear',
      }),
    );
    scene.applyState(
      townState({
        map: testLabMap(),
        player: { tileX: 2, tileY: 1, facing: 'up' },
        timePhase: 'day',
        weather: 'clear',
      }),
    );
    scene.applyState(
      townState({
        map: testLabMap(),
        player: { tileX: 2, tileY: 1, facing: 'right' },
        timePhase: 'day',
        weather: 'clear',
      }),
    );
    const beforeFlags = scene.getSnapshot().follower;
    expect(beforeFlags).toMatchObject({ tileX: 2, tileY: 2 });
    scene.applyState(
      townState({
        map: testLabMap(),
        player: { tileX: 2, tileY: 1, facing: 'right' },
        timePhase: 'day',
        weather: 'clear',
        flags: ['test.flag'],
      }),
    );
    expect(scene.getSnapshot().follower).toMatchObject({
      tileX: 2,
      tileY: 2,
    });
  });

  it('uses the base-species sprite for forms and the marker fallback with no PMD sprite', async () => {
    const { scene } = await boot();
    scene.applyState(
      townState({
        follower: {
          instanceId: 'mon-1',
          speciesId: 'pidgey',
          formKey: 'pidgey-alternate',
        },
      }),
    );
    await waitFor(() => scene.getSnapshot().mapId === 'test-town');
    expect(scene.getSnapshot()).toMatchObject({
      renderedFollowers: 1,
      renderedFollowerArt: 1,
      follower: { speciesId: 'pidgey', formKey: 'pidgey-alternate', art: true },
    });

    scene.applyState(
      townState({
        follower: {
          instanceId: 'mon-1',
          speciesId: 'mewtwo',
          formKey: 'mewtwo',
        },
      }),
    );
    expect(scene.getSnapshot()).toMatchObject({
      renderedFollowers: 1,
      renderedFollowerArt: 0,
      renderedLights: 1,
      ySorted: true,
      follower: { speciesId: 'mewtwo', formKey: 'mewtwo', art: false },
    });
  });

  it('syncs to a changed party lead while keeping the trail', async () => {
    const { scene } = await boot();
    scene.applyState(townState());
    await waitFor(() => scene.getSnapshot().mapId === 'test-town');
    scene.applyState(
      townState({ player: { tileX: 2, tileY: 3, facing: 'down' } }),
    );
    scene.applyState(
      townState({
        player: { tileX: 2, tileY: 3, facing: 'down' },
        follower: {
          instanceId: 'mon-2',
          speciesId: 'pidgey',
          formKey: 'pidgey',
        },
      }),
    );
    expect(scene.getSnapshot().follower).toMatchObject({
      instanceId: 'mon-2',
      tileX: 2,
      tileY: 2,
    });
  });
});
