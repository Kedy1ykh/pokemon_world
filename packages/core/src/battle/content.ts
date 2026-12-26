import type {
  AbilityRecord,
  BattleRules,
  FormRuntimeRecord,
  HandlerKind,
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
  /**
   * Code-owned handler declarations, used only to tell an undeclared handler
   * (`BATTLE-HANDLER-MISSING`) from a declared-but-unimplemented one
   * (`BATTLE-HANDLER-UNIMPLEMENTED`). It is build/validation metadata and is
   * not shipped in the production app: when omitted, a missing handler is
   * treated as declared-and-unimplemented, which is the only case production
   * content can contain because the content pipeline rejects undeclared ids.
   */
  readonly handlerDeclarations?: {
    has(kind: HandlerKind, handlerId: string): boolean;
  };
}
