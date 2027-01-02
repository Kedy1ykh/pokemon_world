import {
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  type Effect,
  type EffectKind,
  type QuestHandlerDeclaration,
} from '../content/records/quests';
import type { SaveSnapshot } from '../save/snapshot';
import type { ConditionFacts } from './condition';
import { DIANCIE_QUEST_HANDLER_IMPLEMENTATIONS } from './diancie-handlers';
import { BIRD_QUEST_HANDLER_IMPLEMENTATIONS } from './bird-handlers';
import { GEN5A_QUEST_HANDLER_IMPLEMENTATIONS } from './gen5a-handlers';
import { GEN8C_QUEST_HANDLER_IMPLEMENTATIONS } from './gen8c-handlers';
import { GEN8B_QUEST_HANDLER_IMPLEMENTATIONS } from './gen8b-handlers';
import { GEN8A_QUEST_HANDLER_IMPLEMENTATIONS } from './gen8a-handlers';
import { GEN6A_QUEST_HANDLER_IMPLEMENTATIONS } from './gen6a-handlers';
import { GEN5B_QUEST_HANDLER_IMPLEMENTATIONS } from './gen5b-handlers';
import { GEN5C_QUEST_HANDLER_IMPLEMENTATIONS } from './gen5c-handlers';
import { MEW_QUEST_HANDLER_IMPLEMENTATIONS } from './mew-handlers';
import { MEWTWO_QUEST_HANDLER_IMPLEMENTATIONS } from './mewtwo-handlers';
import { GEN2A_QUEST_HANDLER_IMPLEMENTATIONS } from './gen2a-handlers';
import { GEN3A_QUEST_HANDLER_IMPLEMENTATIONS } from './gen3a-handlers';
import { GEN3B_QUEST_HANDLER_IMPLEMENTATIONS } from './gen3b-handlers';
import { GEN3C_QUEST_HANDLER_IMPLEMENTATIONS } from './gen3c-handlers';
import { MELOETTA_QUEST_HANDLER_IMPLEMENTATIONS } from './meloetta-handlers';
import { GENESECT_QUEST_HANDLER_IMPLEMENTATIONS } from './genesect-handlers';
import { GEN2B_QUEST_HANDLER_IMPLEMENTATIONS } from './gen2b-handlers';
import { GEN4B_QUEST_HANDLER_IMPLEMENTATIONS } from './gen4b-handlers';
import { GEN7C_QUEST_HANDLER_IMPLEMENTATIONS } from './gen7c-handlers';
import { GEN9A_QUEST_HANDLER_IMPLEMENTATIONS } from './gen9a-handlers';
import { GEN6B_QUEST_HANDLER_IMPLEMENTATIONS } from './gen6b-handlers';
import { GEN4A_QUEST_HANDLER_IMPLEMENTATIONS } from './gen4a-handlers';
import { GEN4D_QUEST_HANDLER_IMPLEMENTATIONS } from './gen4d-handlers';
import { GEN7A_QUEST_HANDLER_IMPLEMENTATIONS } from './gen7a-handlers';
import { GEN7B_QUEST_HANDLER_IMPLEMENTATIONS } from './gen7b-handlers';
import { GEN9C_QUEST_HANDLER_IMPLEMENTATIONS } from './gen9c-handlers';
import { GEN4C_QUEST_HANDLER_IMPLEMENTATIONS } from './gen4c-handlers';
import { GEN7D_QUEST_HANDLER_IMPLEMENTATIONS } from './gen7d-handlers';
import { GEN9B_QUEST_HANDLER_IMPLEMENTATIONS } from './gen9b-handlers';

/**
 * Code-owned quest handler seam (#42/#48/#82). A handler is ID-addressed,
 * scoped to the world or one quest, and returns effects through the shared
 * vocabulary; it never mutates a save. The production registry is populated
 * by the owning tickets (Diancie in #84), not by content.
 */
export interface QuestHandlerInvocation {
  readonly handlerId: string;
  /** The owning quest, or null for a world-scoped handler. */
  readonly ownerQuestId: string | null;
  readonly snapshot: SaveSnapshot;
  readonly facts: ConditionFacts;
  /**
   * The interaction that triggered the handler, when it was an authored
   * interaction. Step-based handlers use it to identify the ledge/seam the
   * player acted on without reading the map layer.
   */
  readonly interactionId?: string;
}

export type QuestHandlerImplementation = (
  invocation: QuestHandlerInvocation,
) => readonly Effect[];

export type QuestHandlerImplementationRegistry = Readonly<
  Record<string, QuestHandlerImplementation>
>;

/**
 * M1/M3 quest-scoped handler implementations. The Orris quest is data-only;
 * Diancie's Carbink Dance and Diamond Storm and the wave-3 legendary quest
 * handlers own their trial state (#84, #198, #199).
 */
export const PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    ...DIANCIE_QUEST_HANDLER_IMPLEMENTATIONS,
    ...BIRD_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN5A_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN8C_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN8B_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN8A_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN5B_QUEST_HANDLER_IMPLEMENTATIONS,
    ...MEWTWO_QUEST_HANDLER_IMPLEMENTATIONS,
    ...MEW_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN2A_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN3A_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN3B_QUEST_HANDLER_IMPLEMENTATIONS,
    ...MELOETTA_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GENESECT_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN5C_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN2B_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN3C_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN4B_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN6B_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN7D_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN4A_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN4D_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN7A_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN7C_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN7B_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN4C_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN6A_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN9B_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN9C_QUEST_HANDLER_IMPLEMENTATIONS,
    ...GEN9A_QUEST_HANDLER_IMPLEMENTATIONS,
  };

export type QuestHandlerFailureReason =
  | 'handler-unregistered'
  | 'handler-unimplemented'
  | 'scope-mismatch'
  | 'undeclared-effect'
  | 'undeclared-flag-write';

export type QuestHandlerRunResult =
  | {
      readonly ok: true;
      readonly handlerId: string;
      readonly effects: readonly Effect[];
    }
  | {
      readonly ok: false;
      readonly handlerId: string;
      readonly reason: QuestHandlerFailureReason;
      readonly detail: string;
      readonly effectIndex?: number;
    };

function effectKind(effect: Effect): EffectKind {
  if ('setFlag' in effect) return 'setFlag';
  if ('choose' in effect) return 'choose';
  if ('grantItem' in effect) return 'grantItem';
  if ('grantMoney' in effect) return 'grantMoney';
  if ('discoverWaypoint' in effect) return 'discoverWaypoint';
  if ('grantFieldAbility' in effect) return 'grantFieldAbility';
  if ('recordDiscovery' in effect) return 'recordDiscovery';
  if ('acquireUnique' in effect) return 'acquireUnique';
  if ('setCompletionMark' in effect) return 'setCompletionMark';
  return 'discoverQuest';
}

/**
 * Run one handler and guard its returned effects against the declaration:
 * the handler must be registered, attached to the matching scope, and may
 * only return effect kinds and flag writes it declared.
 */
export function runQuestHandler(
  invocation: QuestHandlerInvocation,
  implementations: QuestHandlerImplementationRegistry,
  declarations: readonly QuestHandlerDeclaration[] =
    PRODUCTION_QUEST_HANDLER_REGISTRY,
): QuestHandlerRunResult {
  const { handlerId } = invocation;
  const declaration = declarations.find(
    (candidate) => candidate.id === handlerId,
  );
  if (declaration === undefined) {
    return {
      ok: false,
      handlerId,
      reason: 'handler-unregistered',
      detail: `Handler "${handlerId}" has no code-owned declaration.`,
    };
  }
  const expectedScope = invocation.ownerQuestId ?? 'world';
  if (declaration.scope !== expectedScope) {
    return {
      ok: false,
      handlerId,
      reason: 'scope-mismatch',
      detail: `Handler "${handlerId}" is scoped to "${declaration.scope}", not "${expectedScope}".`,
    };
  }
  const implementation = implementations[handlerId];
  if (implementation === undefined) {
    return {
      ok: false,
      handlerId,
      reason: 'handler-unimplemented',
      detail: `Handler "${handlerId}" has no implementation.`,
    };
  }
  const effects = implementation(invocation);
  for (let effectIndex = 0; effectIndex < effects.length; effectIndex += 1) {
    const effect = effects[effectIndex]!;
    const kind = effectKind(effect);
    if (!declaration.allowedEffectKinds.includes(kind)) {
      return {
        ok: false,
        handlerId,
        reason: 'undeclared-effect',
        detail: `Handler "${handlerId}" returned undeclared effect kind "${kind}".`,
        effectIndex,
      };
    }
    const flagId =
      'setFlag' in effect
        ? effect.setFlag
        : 'choose' in effect
          ? effect.choose
          : undefined;
    if (
      flagId !== undefined &&
      !declaration.allowedFlagWrites.includes(flagId)
    ) {
      return {
        ok: false,
        handlerId,
        reason: 'undeclared-flag-write',
        detail: `Handler "${handlerId}" writes undeclared flag "${flagId}".`,
        effectIndex,
      };
    }
  }
  return { ok: true, handlerId, effects };
}
