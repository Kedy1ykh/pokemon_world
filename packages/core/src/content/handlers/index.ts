import { ABILITY_HANDLER_DECLARATIONS } from './abilities';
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
export { MOVE_HANDLER_DECLARATIONS } from './moves';

/** The code-owned registry every content family resolves handler ids against. */
export const HANDLER_REGISTRY = createHandlerRegistry([
  ...ABILITY_HANDLER_DECLARATIONS,
  ...MOVE_HANDLER_DECLARATIONS,
]);
