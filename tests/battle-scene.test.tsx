// @vitest-environment jsdom
// @vitest-environment-options {"pretendToBeVisual": true}
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { BattleScene, BattleSceneState } from '@pokeworld/adapters/scenes';
import { installCanvas2dShim } from './support/canvas-shim';

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 5000,
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error('The battle scene did not reach the expected state.');
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function sceneState(
  overrides: Partial<BattleSceneState> = {},
): BattleSceneState {
  return {
    backdropUrl: null,
    player: {
      formKey: 'species-a',
      name: 'Species A',
      spriteUrl: null,
      fainted: false,
    },
    opponent: {
      formKey: 'species-b',
      name: 'Species B',
      spriteUrl: null,
      fainted: false,
    },
    ball: null,
    reducedMotion: false,
    ...overrides,
  };
}

describe('Phaser HEADLESS battle scene', () => {
  type Scenes = typeof import('@pokeworld/adapters/scenes');
  let scenes: Scenes;
  let restoreCanvas: (() => void) | null = null;

  beforeAll(async () => {
    restoreCanvas = installCanvas2dShim();
    scenes = await import('@pokeworld/adapters/scenes');
  });

  afterAll(() => {
    restoreCanvas?.();
  });

  const games: Array<{
    game: ReturnType<Scenes['createBattleGame']>;
    parent: HTMLElement;
  }> = [];

  afterEach(() => {
    for (const { game, parent } of games.splice(0)) {
      game.destroy(true);
      parent.remove();
    }
  });

  it('boots the shared backdrop stage, draws both sprites and the ball, and follows state changes', async () => {
    const parent = document.createElement('div');
    document.body.append(parent);
    const game = scenes.createBattleGame({
      parent,
      renderer: 'headless',
      width: 320,
      height: 180,
    });
    games.push({ game, parent });
    let scene: BattleScene | null = null;
    await waitFor(() => {
      try {
        const found = game.scene.getScene(scenes.BATTLE_SCENE_KEY) as
          | BattleScene
          | undefined;
        if (found === undefined || found === null) return false;
        scene = found;
        return found.getSnapshot().booted;
      } catch {
        return false;
      }
    });
    expect(scene).not.toBeNull();
    const activeScene = scene as unknown as BattleScene;
    activeScene.applyState(
      sceneState({
        ball: { ballId: 'poke-ball', spriteUrl: null, visible: true },
        reducedMotion: true,
      }),
    );
    expect(activeScene.getSnapshot()).toEqual({
      booted: true,
      backdrop: 'placeholder',
      playerFormKey: 'species-a',
      opponentFormKey: 'species-b',
      renderedSprites: 2,
      ballVisible: true,
      reducedMotion: true,
    });

    // Send-out/withdraw and form changes redraw the stage without rebuilding it.
    activeScene.applyState(
      sceneState({
        player: {
          formKey: 'species-a-branch',
          name: 'Species A Branch',
          spriteUrl: null,
          fainted: false,
        },
        reducedMotion: false,
      }),
    );
    expect(activeScene.getSnapshot()).toMatchObject({
      backdrop: 'placeholder',
      playerFormKey: 'species-a-branch',
      opponentFormKey: 'species-b',
      renderedSprites: 2,
      ballVisible: false,
      reducedMotion: false,
    });

    activeScene.applyState(sceneState({ opponentSpriteInDom: true }));
    expect(activeScene.getSnapshot()).toMatchObject({
      playerFormKey: 'species-a',
      opponentFormKey: 'species-b',
      renderedSprites: 1,
    });
  });
});
