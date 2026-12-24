/**
 * The slice of a Phaser game a mounted view needs to find its scene.
 * Structural so views can keep Phaser out of the title/shell bundle.
 */
export interface PhaserSceneHost {
  readonly scene: { getScene(key: string): unknown };
  readonly events: {
    once(event: string, listener: () => void): unknown;
    off(event: string, listener: () => void): unknown;
  };
}

/**
 * Runs `attach` once Phaser has created the scene named `sceneKey`.
 *
 * Phaser creates scenes only after its TextureManager emits `ready`; the
 * default textures load asynchronously, so `getScene` is empty immediately
 * after `new Game`. Attach immediately when the scene already exists and
 * otherwise wait for the game's `ready` event. The returned cleanup function
 * cancels a pending attachment and removes the listener.
 */
export function onPhaserScene<TScene>(
  game: PhaserSceneHost,
  sceneKey: string,
  attach: (scene: TScene) => void,
): () => void {
  let settled = false;
  const attachIfReady = (): void => {
    if (settled) return;
    const scene = game.scene.getScene(sceneKey);
    if (scene === null || scene === undefined) return;
    settled = true;
    attach(scene as TScene);
  };
  attachIfReady();
  if (!settled) {
    game.events.once('ready', attachIfReady);
  }
  return () => {
    settled = true;
    game.events.off('ready', attachIfReady);
  };
}
