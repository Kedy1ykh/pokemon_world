import { render } from '@testing-library/react';
import { App } from '@pokeworld/adapters/browser';
import {
  createAppController,
  type AudioService,
  type AppController,
  type DialogueCatalog,
  type MenuCatalog,
  type OfflineContentService,
  type PokedexCatalog,
  type QuestCatalog,
  type StarterHandoffConfig,
  type StarterCatalog,
  type TutorialPromptCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  validateSaveSnapshot,
  type GameContent,
  type SaveContentFacts,
  type SaveSnapshot,
  type ValidationIssue,
} from '@pokeworld/core';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './memory-save-service';
import {
  testSaveFacts,
  testStarterCatalog,
  zeroRandom,
} from './save-facts';

export interface UiHarness {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
  readonly downloads: Array<{ filename: string; text: string }>;
  readonly catalog: StarterCatalog;
  readonly facts: ReturnType<typeof testSaveFacts>;
  readonly container: HTMLElement;
  readonly unmount: () => void;
}

export interface RenderUiOptions {
  readonly validate?: (snapshot: SaveSnapshot) => readonly ValidationIssue[];
  readonly beforeStart?: (
    memory: MemorySaveServiceHandle,
  ) => Promise<void> | void;
  readonly catalog?: StarterCatalog;
  readonly facts?: SaveContentFacts;
  readonly dialogue?: DialogueCatalog;
  readonly handoff?: StarterHandoffConfig;
  /** Menu rules for the app state; tests that open pause menus pass this. */
  readonly game?: GameContent;
  readonly menu?: MenuCatalog;
  readonly pokedex?: PokedexCatalog;
  /** The device audio port injected for Settings flows. */
  readonly audio?: AudioService;
  /** Controller world catalog; the App itself gets none unless requested. */
  readonly world?: WorldCatalog;
  /** Pass the world to App (boots Phaser) instead of only to the controller. */
  readonly renderWorld?: WorldCatalog;
  /** Authored quest family for journal projection and interaction effects. */
  readonly quests?: QuestCatalog;
  /** Contextual tutorial prompt definitions; tests pass the fixture or the production catalog. */
  readonly tutorial?: TutorialPromptCatalog;
  /** The offline-pack port injected for Settings/offline flows. */
  readonly offline?: OfflineContentService;
}

/** Render the real application controller and DOM tree against a memory save port. */
export async function renderUiApp(
  options: RenderUiOptions = {},
): Promise<UiHarness> {
  const facts = options.facts ?? testSaveFacts();
  const catalog = options.catalog ?? testStarterCatalog();
  const memory = createMemorySaveService({
    validate:
      options.validate ?? ((snapshot) => validateSaveSnapshot(snapshot, facts)),
  });
  if (options.beforeStart !== undefined) {
    await options.beforeStart(memory);
  }
  const downloads: Array<{ filename: string; text: string }> = [];
  let counter = 0;
  const controller = createAppController({
    save: memory.service,
    catalog,
    facts,
    clock: { now: () => new Date('2026-01-02T03:04:05.000Z') },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    download: (file) => downloads.push(file),
    ...(options.dialogue === undefined ? {} : { dialogue: options.dialogue }),
    ...(options.handoff === undefined ? {} : { handoff: options.handoff }),
    ...(options.game === undefined ? {} : { game: options.game }),
    ...(options.audio === undefined ? {} : { audio: options.audio }),
    ...(options.world === undefined ? {} : { world: options.world }),
    ...(options.quests === undefined ? {} : { quests: options.quests }),
  });
  await controller.ready;
  const view = render(
    <App
      store={controller.store}
      dispatch={controller.dispatch}
      catalog={catalog}
      {...(options.game === undefined ? {} : { game: options.game })}
      {...(options.menu === undefined ? {} : { menu: options.menu })}
      {...(options.pokedex === undefined ? {} : { pokedex: options.pokedex })}
      {...(options.renderWorld === undefined ? {} : { world: options.renderWorld })}
      {...(options.quests === undefined ? {} : { quests: options.quests })}
      {...(options.tutorial === undefined ? {} : { tutorial: options.tutorial })}
      {...(options.offline === undefined ? {} : { offline: options.offline })}
    />,
  );
  return {
    controller,
    memory,
    downloads,
    catalog,
    facts,
    container: view.container,
    unmount: view.unmount,
  };
}
