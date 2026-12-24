import type {
  AbilityRecord,
  BattleRules,
  FormRuntimeRecord,
  ItemRecord,
  MoveRecord,
  Nature,
  SpeciesRecord,
  TypeChart,
} from '../content';
import type { BattleHandlerRegistry } from './handlers/registry';

/**
 * Synchronous content slices injected into a battle. Application resolves
 * these from the async content session before starting the battle; core never
 * reads the loader, files, or the network.
 */
export interface BattleContent {
  readonly rules: BattleRules;
  readonly typeChart: TypeChart;
  readonly natures: Readonly<Record<string, Nature>>;
  readonly moves: Readonly<Record<string, MoveRecord>>;
  readonly abilities: Readonly<Record<string, AbilityRecord>>;
  readonly items: Readonly<Record<string, ItemRecord>>;
  readonly species: Readonly<Record<string, SpeciesRecord>>;
  readonly forms: Readonly<Record<string, FormRuntimeRecord>>;
  /**
   * Handler implementations. Omitted means the production registry, which is
   * composed from the code-owned handler implementation files.
   */
  readonly handlers?: BattleHandlerRegistry;
}
