import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  ariaKeyShortcut,
  controlKeyLabel,
  selectPauseAvailability,
  selectBikeDashUnlocked,
  selectOverworldFreeControl,
  selectWorldPresentation,
  selectZoneLabel,
  type AppCommand,
  type AppState,
  type TutorialPromptCatalog,
  type WorldCatalog,
  type WorldPresentation,
} from '@pokeworld/application';
import type { OverworldSceneState } from '../scenes/overworld-scene';
import { bindOverworldKeyboard } from '../input/keyboard';
import { onPhaserScene, type PhaserSceneHost } from './phaser-scene';
import { SaveStatusLine } from './parts';
import { UI_STRINGS, menuReasonText } from './strings';
import { TutorialCallout } from './tutorial';

export interface OverworldViewProps {
  readonly state: AppState;
  readonly dispatch: (command: AppCommand) => void;
  readonly world: WorldCatalog;
  readonly tutorial?: TutorialPromptCatalog;
}

interface OverworldSceneLike {
  applyState(state: OverworldSceneState): void;
}

interface PhaserGameLike extends PhaserSceneHost {
  destroy(removeCanvas: boolean, noReturn?: boolean): void;
}

function sceneStateFor(
  state: AppState,
  presentation: WorldPresentation | null,
  world: WorldCatalog,
): OverworldSceneState | null {
  if (presentation === null || state.world === null) return null;
  return {
    map: state.world.map,
    player: presentation.player,
    timePhase: presentation.timePhase,
    weather: presentation.weather,
    zoneName: presentation.zoneName,
    prompt: presentation.prompt,
    spawns: state.world.spawns.spawns,
    uniqueSpawns: state.world.spawns.uniqueSpawns ?? [],
    follower: presentation.follower,
    flags: state.save?.flags ?? [],
    assetColors: world.assetColors,
    ...(world.art === undefined ? {} : { art: world.art }),
  };
}

/**
 * The overworld surface: one Phaser canvas behind a thin DOM HUD. React and
 * Phaser are both readers/commanders only; the Phaser scene is loaded lazily
 * so the title/save shell does not carry the engine until the world starts.
 */
export function OverworldView({
  state,
  dispatch,
  world,
  tutorial,
}: OverworldViewProps): ReactElement {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<OverworldSceneLike | null>(null);
  const sceneStateRef = useRef<OverworldSceneState | null>(null);
  const enabledRef = useRef(false);
  const bikeDashRef = useRef(false);
  const bindingsRef = useRef(state.deviceSettings.controls);
  const active = state.phase === 'overworld';
  const presentation = selectWorldPresentation(state, world);
  const zoneKey =
    presentation === null ? null : presentation.zoneId;
  const [bannerKey, setBannerKey] = useState<string | null>(null);
  useEffect(() => {
    if (zoneKey === null) return undefined;
    setBannerKey(zoneKey);
    const timer = setTimeout(
      () => setBannerKey((current) => (current === zoneKey ? null : current)),
      2500,
    );
    return () => clearTimeout(timer);
  }, [zoneKey]);
  const nextState = sceneStateFor(state, presentation, world);
  sceneStateRef.current = nextState;
  bikeDashRef.current =
    selectBikeDashUnlocked(state);
  bindingsRef.current = state.deviceSettings.controls;
  enabledRef.current = selectOverworldFreeControl(state);
  const controls = state.deviceSettings.controls;
  const pauseAvailability = selectPauseAvailability(state);
  const interactKey =
    controlKeyLabel(controls.interact.primary) ?? UI_STRINGS.unboundKey;
  const menuKey =
    controlKeyLabel(controls.menu.primary) ?? UI_STRINGS.unboundKey;
  const menuShortcuts = Array.from(
    new Set(
      [
        ariaKeyShortcut(controls.menu.primary),
        ariaKeyShortcut('Escape'),
      ].filter((shortcut): shortcut is string => shortcut !== null),
    ),
  ).join(' ');

  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    let game: PhaserGameLike | null = null;
    let stopWaiting: (() => void) | null = null;
    let unbind: (() => void) | null = null;
    void (async () => {
      const module = await import('../scenes/overworld-scene');
      if (cancelled || hostRef.current === null) return;
      game = module.createOverworldGame({
        parent: hostRef.current,
      }) as unknown as PhaserGameLike;
      stopWaiting = onPhaserScene<OverworldSceneLike>(
        game,
        module.OVERWORLD_SCENE_KEY,
        (scene) => {
          if (cancelled) return;
          sceneRef.current = scene;
          const initial = sceneStateRef.current;
          if (initial !== null) scene.applyState(initial);
          unbind = bindOverworldKeyboard({
            dispatch,
            isEnabled: () => enabledRef.current,
            hasBikeDash: () => bikeDashRef.current,
            bindings: () => bindingsRef.current,
          });
        },
      );
    })();
    return () => {
      cancelled = true;
      stopWaiting?.();
      unbind?.();
      sceneRef.current = null;
      game?.destroy(true);
      game = null;
    };
  }, [active, dispatch]);

  useEffect(() => {
    if (nextState !== null) sceneRef.current?.applyState(nextState);
  });

  return (
    <section
      className="pw-overworld"
      data-screen="overworld"
      aria-label={UI_STRINGS.world.mapLabel(presentation?.mapName ?? '')}
    >
      <div className="pw-world-canvas" ref={hostRef} />
      {presentation === null ? (
        <p className="pw-world-loading" role="status">
          {UI_STRINGS.world.loading}
        </p>
      ) : (
        <>
          <header className="pw-world-hud">
            <div className="pw-world-zone">
              <strong>{selectZoneLabel(presentation)}</strong>
              <span>{UI_STRINGS.world.mapLabel(presentation.mapName)}</span>
            </div>
            <div className="pw-world-status">
              <span>{UI_STRINGS.world.timePhases[presentation.timePhase]}</span>
              <span>{UI_STRINGS.world.weatherLabel(presentation.weather)}</span>
              <SaveStatusLine state={state} />
            </div>
          </header>
          <div className="pw-world-actions">
            <button
              type="button"
              disabled={!pauseAvailability.available}
              aria-describedby={
                pauseAvailability.available
                  ? undefined
                  : 'pw-world-pause-reason'
              }
              aria-keyshortcuts={menuShortcuts}
              onClick={() => dispatch({ type: 'menu.open' })}
            >
              {UI_STRINGS.world.menu}
              <span className="pw-hint">
                {' '}
                ({UI_STRINGS.world.menuHint(menuKey)})
              </span>
            </button>
            {!pauseAvailability.available &&
              pauseAvailability.reason !== null && (
                <p id="pw-world-pause-reason" className="pw-hint">
                  {menuReasonText(pauseAvailability.reason)}
                </p>
              )}
          </div>
          {presentation.prompt !== null && (
            <p className="pw-world-prompt" role="status">
              {UI_STRINGS.world.interactPrompt(
                interactKey,
                presentation.prompt,
              )}
            </p>
          )}
          {bannerKey === zoneKey && presentation !== null && (
            <p className="pw-zone-banner" role="status" aria-live="polite">
              <strong>{presentation.zoneName}</strong>
              {presentation.levelBand === null
                ? null
                : `  Lv ${presentation.levelBand.min}–${presentation.levelBand.max}`}
            </p>
          )}
          <TutorialCallout
            state={state}
            dispatch={dispatch}
            catalog={tutorial}
            surface="overworld"
          />
        </>
      )}
    </section>
  );
}
