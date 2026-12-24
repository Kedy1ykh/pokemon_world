import { describe, expect, it, vi } from 'vitest';
import {
  onPhaserScene,
  type PhaserSceneHost,
} from '@pokeworld/adapters/browser';

interface FakeGame extends PhaserSceneHost {
  setScene(scene: unknown): void;
  emitReady(): void;
  readonly readyListeners: number;
}

function fakeGame(initialScene: unknown): FakeGame {
  let scene = initialScene;
  const listeners = new Set<() => void>();
  return {
    scene: { getScene: () => scene },
    events: {
      once: (_event, listener) => {
        listeners.add(listener);
      },
      off: (_event, listener) => {
        listeners.delete(listener);
      },
    },
    setScene(next) {
      scene = next;
    },
    emitReady() {
      for (const listener of [...listeners]) {
        listeners.delete(listener);
        listener();
      }
    },
    get readyListeners() {
      return listeners.size;
    },
  };
}

describe('onPhaserScene', () => {
  it('attaches immediately when the scene already exists', () => {
    const scene = { applyState: vi.fn() };
    const game = fakeGame(scene);
    const attach = vi.fn();
    const dispose = onPhaserScene(game, 'overworld', attach);
    expect(attach).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledWith(scene);
    expect(game.readyListeners).toBe(0);
    dispose();
  });

  it('waits for the game ready event while Phaser boots its scenes', () => {
    const scene = { applyState: vi.fn() };
    const game = fakeGame(null);
    const attach = vi.fn();
    onPhaserScene(game, 'overworld', attach);
    expect(attach).not.toHaveBeenCalled();
    expect(game.readyListeners).toBe(1);
    game.setScene(scene);
    game.emitReady();
    expect(attach).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledWith(scene);
  });

  it('detaches a pending listener when the view unmounts first', () => {
    const game = fakeGame(null);
    const attach = vi.fn();
    const dispose = onPhaserScene(game, 'overworld', attach);
    dispose();
    expect(game.readyListeners).toBe(0);
    game.setScene({ applyState: vi.fn() });
    game.emitReady();
    expect(attach).not.toHaveBeenCalled();
  });
});
