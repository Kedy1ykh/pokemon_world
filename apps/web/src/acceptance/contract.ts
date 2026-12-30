import type {
  AppController,
  Clock,
  ContentSession,
  QuestCatalog,
  SaveService,
} from '@pokeworld/application';
import type {
  DeterministicIdGenerator,
  SeededRandomSource,
} from '@pokeworld/application/acceptance';
import type { GameContent, SaveContentFacts } from '@pokeworld/core';
import type { WorldCatalog } from '@pokeworld/application';

export interface AcceptanceInstallOptions {
  readonly controller: AppController;
  readonly game: GameContent;
  readonly world: WorldCatalog;
  readonly clock: Clock;
  readonly session: ContentSession;
  readonly facts: SaveContentFacts;
  readonly quests: QuestCatalog;
}

/**
 * The acceptance build's composition seam. The production build resolves the
 * runtime import to the disabled module, so none of this reaches a release
 * artifact.
 */
export interface AcceptanceRuntimeHandle {
  readonly random: SeededRandomSource;
  readonly ids: DeterministicIdGenerator;
  wrapSave(base: SaveService): SaveService;
  install(options: AcceptanceInstallOptions): Promise<void>;
}
