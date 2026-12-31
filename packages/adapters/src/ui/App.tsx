import {
  useEffect,
  useSyncExternalStore,
  type CSSProperties,
  type ReactElement,
} from 'react';
import {
  isMenuScreen,
  type AudioService,
  type AppCommand,
  type AppState,
  type BattleCatalog,
  type MenuScreen,
  type OfflineContentService,
  type StarterCatalog,
  type Store,
  type WorldCatalog,
  type MenuCatalog,
  type PokedexCatalog,
  type QuestCatalog,
  type TutorialPromptCatalog,
} from '@pokeworld/application';
import { selectAccessibilitySettings } from '@pokeworld/application';
import type { GameContent } from '@pokeworld/core';
import { BagScreen } from './bag';
import { BattleView } from './battle';
import { CertificateScreen } from './certificate';
import { CreditsScreen } from './credits';
import { DownloadAllContentScreen } from './offline-content';
import { HealingScreen } from './healing';
import { HandoffScreen } from './handoff';
import { IntroScreen } from './intro';
import { JournalScreen } from './journal';
import { MapScreen } from './map';
import { ShopScreen } from './shop';
import { DialogueBox } from './dialogue';
import { EvolutionView } from './evolution';
import { MessageLogOverlay, MessageLogScreen } from './message-log';
import { NameEntryScreen } from './name-entry';
import {
  ConfirmDeleteScreen,
  ConfirmOverwriteScreen,
  ImportScreen,
  RecoveryScreen,
} from './overlays';
import { PauseScreen } from './pause';
import { PartyScreen } from './party';
import { PokedexScreen } from './pokedex';
import { ProgressBox } from './progress-box';
import { StatusMessages } from './parts';
import { SaveListScreen } from './save-list';
import { ExitToTitleScreen, SaveScreen } from './save-menu';
import { SettingsScreen } from './settings';
import { cssAssetUrl } from './skin';
import { StarterSelectScreen } from './starter-select';
import { StorageScreen } from './storage';
import { TitleScreen } from './title';
import { OverworldView } from './world-view';

export interface AppProps {
  /** The application store; overlays subscribe and dispatch semantic commands. */
  readonly store: Store<AppState>;
  readonly dispatch: (command: AppCommand) => void;
  readonly catalog: StarterCatalog;
  readonly world?: WorldCatalog;
  /** Content rules for the pause menus (item use, summaries). */
  readonly game?: GameContent;
  /** Display facts for the pause menus (item/ability names, sprites). */
  readonly menu?: MenuCatalog;
  /** Pokédex content facts for the Pokédex screen. */
  readonly pokedex?: PokedexCatalog;
  /** Battle display assets from the #70 manifest (backdrop, sprites, balls). */
  readonly battle?: BattleCatalog;
  /** The device audio port for battle cues, cries, and SFX. */
  readonly audio?: AudioService;
  /** Authored quest family for the Journal projection. */
  readonly quests?: QuestCatalog;
  /** Contextual tutorial prompt definitions; the web app passes the first-hour catalog. */
  readonly tutorial?: TutorialPromptCatalog;
  /** Offline pack controls for Settings and Download All Content. */
  readonly offline?: OfflineContentService;
}

type BaseScreen =
  | 'title'
  | 'save-list'
  | 'starter-select'
  | 'handoff'
  | 'intro'
  | 'overworld';
type OverlayScreen =
  | 'name-entry'
  | 'confirm-overwrite'
  | 'confirm-delete'
  | 'import'
  | 'recovery';

function overlayFor(screen: AppState['screen']): OverlayScreen | null {
  switch (screen) {
    case 'name-entry':
    case 'confirm-overwrite':
    case 'confirm-delete':
    case 'import':
    case 'recovery':
      return screen;
    default:
      return null;
  }
}

function baseFor(state: AppState): BaseScreen {
  switch (state.screen) {
    case 'title':
      return 'title';
    case 'starter-select':
      return 'starter-select';
    case 'handoff':
      return 'handoff';
    case 'intro':
      return 'intro';
    case 'overworld':
      return 'overworld';
    case 'save-list':
      return 'save-list';
    default:
      // Menu screens are overlays above whichever base opened them: the
      // overworld for the pause hub, the title for its Settings entry.
      if (isMenuScreen(state.screen)) {
        return state.phase === 'overworld' ? 'overworld' : 'title';
      }
      return 'save-list';
  }
}

function menuOverlayFor(
  state: AppState,
): MenuScreen | null {
  return isMenuScreen(state.screen) ? state.screen : null;
}

function t0SkinStyle(menu: MenuCatalog | undefined): CSSProperties | undefined {
  const skin = menu?.skin;
  if (
    skin === undefined ||
    skin.panelUrl === null ||
    skin.buttonUrl === null ||
    skin.buttonPrimaryUrl === null ||
    skin.buttonDangerUrl === null
  ) {
    return undefined;
  }
  return {
    '--pw-panel-url': cssAssetUrl(skin.panelUrl),
    '--pw-button-url': cssAssetUrl(skin.buttonUrl),
    '--pw-button-primary-url': cssAssetUrl(skin.buttonPrimaryUrl),
    '--pw-button-danger-url': cssAssetUrl(skin.buttonDangerUrl),
  } as CSSProperties;
}

function t0ScreenArtStyle(
  menu: MenuCatalog | undefined,
): CSSProperties | undefined {
  const screenArt = menu?.screenArt;
  if (screenArt === undefined) return undefined;
  const entries = Object.entries(screenArt).filter(
    (pair): pair is [string, string] => pair[1] !== undefined,
  );
  if (entries.length === 0) return undefined;
  return Object.fromEntries(
    entries.map(([key, url]) => [`--pw-screen-${key}-url`, cssAssetUrl(url)]),
  ) as CSSProperties;
}

/**
 * Root DOM overlay tree. The world (or title/save list) stays mounted under
 * the pause hub so Escape can unwind one level and focus returns to where it
 * was; the underlying surface is hidden from assistive tech while a dialog
 * owns the screen.
 */
export function App({
  store,
  dispatch,
  catalog,
  world,
  game,
  menu,
  pokedex,
  battle,
  audio,
  quests,
  tutorial,
  offline,
}: AppProps): ReactElement {
  const state = useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState,
  );
  const textScale = selectAccessibilitySettings(state).textScale;
  // #26 text scaling: rem-based CSS across every DOM surface follows the root
  // font-size, so the whole interface scales together without per-component
  // font-size forks. The original root size is restored on unmount.
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.fontSize;
    root.style.fontSize = `${textScale}%`;
    return () => {
      root.style.fontSize = previous;
    };
  }, [textScale]);
  const overlay = overlayFor(state.screen);
  const menuScreen = menuOverlayFor(state);
  const base = baseFor(state);
  const skinStyle = t0SkinStyle(menu);
  const screenArtStyle = t0ScreenArtStyle(menu);
  const artStyle =
    skinStyle === undefined && screenArtStyle === undefined
      ? undefined
      : { ...skinStyle, ...screenArtStyle };
  const modalOpen = overlay !== null || menuScreen !== null;
  const modalSurface =
    modalOpen ||
    state.dialogue !== null ||
    state.battle !== null ||
    state.evolution !== null ||
    state.progressBox !== null ||
    state.messageLog.open;
  const menuProps = {
    state,
    dispatch,
    catalog,
    ...(game === undefined ? {} : { game }),
    ...(menu === undefined ? {} : { menu }),
    ...(pokedex === undefined ? {} : { pokedex }),
    ...(world === undefined ? {} : { world }),
    ...(tutorial === undefined ? {} : { tutorial }),
    ...(offline === undefined ? {} : { offline }),
  };
  return (
    <main
      className={`pw-app pw-app--${base}`}
      data-skin={skinStyle === undefined ? undefined : 't0'}
      data-ui-art={screenArtStyle === undefined ? undefined : 't0'}
      style={artStyle}
      data-screen={state.screen}
      data-phase={state.phase}
      data-menu-open={menuScreen !== null ? 'true' : undefined}
      data-text-scale={textScale}
    >
      <div
        className="pw-base"
        aria-hidden={modalSurface ? true : undefined}
      >
        {base === 'title' && (
          <TitleScreen
            state={state}
            dispatch={dispatch}
            active={!modalOpen}
          />
        )}
        {base === 'save-list' && (
          <SaveListScreen
            state={state}
            dispatch={dispatch}
            catalog={catalog}
            active={!modalOpen}
          />
        )}
        {base === 'starter-select' && (
          <StarterSelectScreen
            state={state}
            dispatch={dispatch}
            catalog={catalog}
          />
        )}
        {base === 'handoff' && (
          <HandoffScreen
            state={state}
            dispatch={dispatch}
            catalog={catalog}
          />
        )}
        {base === 'intro' && (
          <IntroScreen
            state={state}
            dispatch={dispatch}
            catalog={catalog}
          />
        )}
        {base === 'overworld' && world !== undefined && (
          <OverworldView
            state={state}
            dispatch={dispatch}
            world={world}
            {...(tutorial === undefined ? {} : { tutorial })}
          />
        )}
      </div>
      <DialogueBox state={state} dispatch={dispatch} />
      {state.battle !== null && (
        <BattleView
          state={state}
          dispatch={dispatch}
          {...(game === undefined ? {} : { game })}
          {...(menu === undefined ? {} : { menu })}
          {...(battle === undefined ? {} : { battleAssets: battle })}
          {...(audio === undefined ? {} : { audio })}
          {...(tutorial === undefined ? {} : { tutorial })}
        />
      )}
      <EvolutionView
        state={state}
        dispatch={dispatch}
        {...(battle === undefined ? {} : { battleAssets: battle })}
        {...(tutorial === undefined ? {} : { tutorial })}
      />
      <ProgressBox state={state} dispatch={dispatch} />
      {overlay === 'name-entry' && (
        <NameEntryScreen state={state} dispatch={dispatch} />
      )}
      {overlay === 'confirm-overwrite' && (
        <ConfirmOverwriteScreen
          state={state}
          dispatch={dispatch}
          catalog={catalog}
        />
      )}
      {overlay === 'confirm-delete' && (
        <ConfirmDeleteScreen
          state={state}
          dispatch={dispatch}
          catalog={catalog}
        />
      )}
      {overlay === 'import' && (
        <ImportScreen
          state={state}
          dispatch={dispatch}
          catalog={catalog}
        />
      )}
      {overlay === 'recovery' && (
        <RecoveryScreen state={state} dispatch={dispatch} />
      )}
      {menuScreen === 'pause' && <PauseScreen {...menuProps} />}
      {menuScreen === 'party' && <PartyScreen {...menuProps} />}
      {menuScreen === 'pokedex' && <PokedexScreen {...menuProps} />}
      {menuScreen === 'bag' && <BagScreen {...menuProps} />}
      {menuScreen === 'storage' && <StorageScreen {...menuProps} />}
      {menuScreen === 'save-menu' && <SaveScreen {...menuProps} />}
      {menuScreen === 'exit-to-title' && <ExitToTitleScreen {...menuProps} />}
      {menuScreen === 'settings' && <SettingsScreen {...menuProps} />}
      {menuScreen === 'download-all-content' && (
        <DownloadAllContentScreen {...menuProps} />
      )}
      {menuScreen === 'message-log' && (
        <MessageLogScreen state={state} dispatch={dispatch} />
      )}
      {menuScreen === 'map' && <MapScreen {...menuProps} />}
      {menuScreen === 'shop' && <ShopScreen {...menuProps} />}
      {menuScreen === 'healing' && <HealingScreen {...menuProps} />}
      {menuScreen === 'journal' && (
        <JournalScreen
          state={state}
          dispatch={dispatch}
          catalog={catalog}
          quests={quests}
        />
      )}
      {menuScreen === 'certificate' && (
        <CertificateScreen {...menuProps} quests={quests} />
      )}
      {menuScreen === 'credits' && (
        <CreditsScreen {...menuProps} quests={quests} />
      )}
      {state.messageLog.open && (
        <MessageLogOverlay state={state} dispatch={dispatch} />
      )}
      <StatusMessages state={state} />
    </main>
  );
}
