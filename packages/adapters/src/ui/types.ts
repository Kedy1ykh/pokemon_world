import type {
  AppCommand,
  AppState,
  StarterCatalog,
} from '@pokeworld/application';

export interface ScreenProps {
  readonly state: AppState;
  readonly dispatch: (command: AppCommand) => void;
}

export interface CatalogScreenProps extends ScreenProps {
  readonly catalog: StarterCatalog;
}
