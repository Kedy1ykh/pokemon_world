import { render } from '@testing-library/react';
import { App } from '@pokeworld/adapters/browser';
import {
  createAppController,
  type AppController,
  type DialogueCatalog,
  type StarterHandoffConfig,
  type StarterCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  validateSaveSnapshot,
  type SaveSnapshotV1,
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
  readonly validate?: (snapshot: SaveSnapshotV1) => readonly ValidationIssue[];
  readonly beforeStart?: (
    memory: MemorySaveServiceHandle,
  ) => Promise<void> | void;
  readonly catalog?: StarterCatalog;
  readonly dialogue?: DialogueCatalog;
  readonly handoff?: StarterHandoffConfig;
  readonly world?: WorldCatalog;
}

/** Render the real application controller and DOM tree against a memory save port. */
export async function renderUiApp(
  options: RenderUiOptions = {},
): Promise<UiHarness> {
  const facts = testSaveFacts();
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
    ...(options.world === undefined ? {} : { world: options.world }),
    ...(options.dialogue === undefined ? {} : { dialogue: options.dialogue }),
    ...(options.handoff === undefined ? {} : { handoff: options.handoff }),
  });
  await controller.ready;
  const view = render(
    <App
      store={controller.store}
      dispatch={controller.dispatch}
      catalog={catalog}
      {...(options.world === undefined ? {} : { world: options.world })}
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
