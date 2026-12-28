import type {
  AppCommand,
  AppState,
  MenuCatalog,
  OfflineContentService,
  PokedexCatalog,
  StarterCatalog,
  TutorialPromptCatalog,
  WorldCatalog,
} from '@pokeworld/application';
import type { GameContent } from '@pokeworld/core';

export interface ScreenProps {
  readonly state: AppState;
  readonly dispatch: (command: AppCommand) => void;
}

export interface CatalogScreenProps extends ScreenProps {
  readonly catalog: StarterCatalog;
}

export interface MenuScreenProps extends CatalogScreenProps {
  /** Content rules for item use and summaries. */
  readonly game?: GameContent;
  /** Display facts for item/ability names and sprites. */
  readonly menu?: MenuCatalog;
  /** Pokédex content facts for the Pokédex screen. */
  readonly pokedex?: PokedexCatalog;
  /** Authored zone facts for the summary's weather-gated evolutions. */
  readonly world?: Pick<WorldCatalog, 'zonesById'>;
  /** Test-only/M2 prompt definitions for contextual tutorial callouts. */
  readonly tutorial?: TutorialPromptCatalog;
  /** Offline pack controls shared by Settings and Download All Content. */
  readonly offline?: OfflineContentService;
}
