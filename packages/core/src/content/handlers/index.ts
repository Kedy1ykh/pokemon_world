import { ABILITY_HANDLER_DECLARATIONS } from './abilities';
import { ITEM_HANDLER_DECLARATIONS } from './items';
import { MOVE_HANDLER_DECLARATIONS } from './moves';
import { createHandlerRegistry } from './registry';

export {
  HANDLER_KINDS,
  HANDLER_MILESTONES,
  createHandlerRegistry,
  defineHandlers,
  type HandlerDeclaration,
  type HandlerKind,
  type HandlerMilestone,
  type HandlerRegistry,
} from './registry';
export { ABILITY_HANDLER_DECLARATIONS } from './abilities';
export { ITEM_HANDLER_DECLARATIONS } from './items';
export { MOVE_HANDLER_DECLARATIONS } from './moves';
export {
  ABILITY_HANDLER_IMPLEMENTATIONS,
  HANDLER_IMPLEMENTATIONS,
  HANDLER_IMPLEMENTATION_REGISTRY,
  ITEM_HANDLER_IMPLEMENTATIONS,
  MOVE_HANDLER_IMPLEMENTATIONS,
  createHandlerImplementationRegistry,
  hasHandlerImplementation,
  type HandlerImplementation,
  type HandlerImplementationRegistry,
} from './implementations';

/** The code-owned registry every content family resolves handler ids against. */
export const HANDLER_REGISTRY = createHandlerRegistry([
  ...ABILITY_HANDLER_DECLARATIONS,
  ...ITEM_HANDLER_DECLARATIONS,
  ...MOVE_HANDLER_DECLARATIONS,
]);
