import {
  QUEST_FAMILY_IDS,
  castEntrySchema,
  conditionFactsFromSave,
  dialogueScriptSchema,
  evaluateQuestCondition,
  interactionSchema,
  type CastEntry,
  type Condition,
  type ConditionFacts,
  type DialogueScript,
  type Interaction,
  type Quest,
  type RuntimeMapObject,
  type SaveSnapshot,
} from '@pokeworld/core';
import type { ContentSession } from '../index';

export interface DialogueInteractionQuery {
  readonly object: RuntimeMapObject;
  readonly zoneId: string;
  readonly subAreaId: string;
  readonly event: 'interact' | 'enter';
}

export interface DialogueFactOverrides {
  readonly weather?: string;
  /** Registry initial-true flags, visible even on saves that predate them. */
  readonly initialFlags?: readonly string[];
  readonly objectives?: ReadonlySet<string>;
  /** Quest definitions let conditions read completed beats and objectives. */
  readonly questDefinitions?: Readonly<Record<string, Quest>>;
}

/**
 * Content lookup for dialogue and interaction dispatch. The session is
 * read-only; all loaded records stay lazy through the content family chunks.
 */
export interface DialogueCatalog {
  readonly contentVersion: string;
  getScript(scriptId: string): Promise<DialogueScript>;
  getCastEntry(castId: string): Promise<CastEntry | null>;
  /** The content-marked cast entry that opens the new-game handoff. */
  getHandoffCast(): Promise<CastEntry | null>;
  getCastNames(
    castIds: readonly string[],
  ): Promise<Readonly<Record<string, string>>>;
  /**
   * Structural matches in deterministic id order. The caller evaluates
   * conditions (and picks the first applicable binding) against the current
   * save, so a logical target may carry ordered condition-gated bindings.
   */
  findInteractions(query: DialogueInteractionQuery): Promise<readonly Interaction[]>;
  factsFor(
    snapshot: SaveSnapshot,
    overrides?: DialogueFactOverrides,
  ): ConditionFacts;
  conditionHolds(
    condition: Condition,
    snapshot: SaveSnapshot,
    overrides?: DialogueFactOverrides,
  ): boolean;
}

function compareIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function sameSite(
  site: { readonly zoneId: string; readonly subAreaId: string },
  zoneId: string,
  subAreaId: string,
): boolean {
  return site.zoneId === zoneId && site.subAreaId === subAreaId;
}

function targetMatches(
  interaction: Interaction,
  query: DialogueInteractionQuery,
): boolean {
  const { object } = query;
  const target = interaction.target;
  if (object.kind === 'npc') {
    return target.kind === 'npc' && target.castId === object.id;
  }
  if (object.kind === 'prop') {
    return (
      target.kind === 'object' &&
      target.objectId === object.id &&
      sameSite(target.site, query.zoneId, query.subAreaId)
    );
  }
  if (object.kind === 'site') {
    if (
      target.kind === 'object' &&
      target.objectId === object.id &&
      sameSite(target.site, query.zoneId, query.subAreaId)
    ) {
      return true;
    }
    return (
      target.kind === 'site' &&
      sameSite(target.site, query.zoneId, query.subAreaId)
    );
  }
  return false;
}

function explicitInteractionId(object: RuntimeMapObject): string | null {
  if (object.kind === 'npc' || object.kind === 'site' || object.kind === 'prop') {
    return object.interactionId ?? null;
  }
  return null;
}

/**
 * The read-only save facts dialogue conditions read. This is the one place
 * that projects the snapshot into the closed condition vocabulary; the
 * quest runtime (#82) extends the same projection.
 */
export function dialogueFactsFromSave(
  snapshot: SaveSnapshot,
  overrides: DialogueFactOverrides = {},
): ConditionFacts {
  return conditionFactsFromSave(snapshot, {
    ...(overrides.weather === undefined ? {} : { weather: overrides.weather }),
    ...(overrides.initialFlags === undefined
      ? {}
      : { initialFlags: overrides.initialFlags }),
    ...(overrides.objectives === undefined
      ? {}
      : { objectives: overrides.objectives }),
    ...(overrides.questDefinitions === undefined
      ? {}
      : { questDefinitions: overrides.questDefinitions }),
  });
}

/**
 * Build the dialogue catalog over a live content session. Nothing is loaded
 * until a script, cast entry, interaction, or condition is actually needed.
 */
export function loadDialogueCatalog(session: ContentSession): DialogueCatalog {
  const castCache = new Map<string, CastEntry | null>();
  let interactionsPromise: Promise<readonly Interaction[]> | null = null;
  let handoffCastPromise: Promise<CastEntry | null> | null = null;

  const getCastEntry = async (castId: string): Promise<CastEntry | null> => {
    if (castCache.has(castId)) return castCache.get(castId) ?? null;
    try {
      const entry = await session.getRecord(
        QUEST_FAMILY_IDS.cast,
        castId,
        castEntrySchema,
      );
      castCache.set(castId, entry);
      return entry;
    } catch {
      castCache.set(castId, null);
      return null;
    }
  };

  const loadInteractions = (): Promise<readonly Interaction[]> => {
    if (interactionsPromise === null) {
      interactionsPromise = (async () => {
        const ids = [...session.listRecordIds(QUEST_FAMILY_IDS.interactions)].sort(
          compareIds,
        );
        const records = await Promise.all(
          ids.map((id) =>
            session.getRecord(
              QUEST_FAMILY_IDS.interactions,
              id,
              interactionSchema,
            ),
          ),
        );
        return records.sort((left, right) => compareIds(left.id, right.id));
      })();
    }
    return interactionsPromise;
  };

  const getHandoffCast = (): Promise<CastEntry | null> => {
    if (handoffCastPromise === null) {
      handoffCastPromise = (async () => {
        const ids = [...session.listRecordIds(QUEST_FAMILY_IDS.cast)].sort(
          compareIds,
        );
        for (const id of ids) {
          const entry = await getCastEntry(id);
          if (entry?.handoff === true) return entry;
        }
        return null;
      })();
    }
    return handoffCastPromise;
  };

  const factsFor = dialogueFactsFromSave;

  return {
    contentVersion: session.contentVersion,
    getScript: (scriptId) =>
      session.getRecord(
        QUEST_FAMILY_IDS.dialogue,
        scriptId,
        dialogueScriptSchema,
      ),
    getCastEntry,
    getHandoffCast,
    getCastNames: async (castIds) => {
      const unique = [...new Set(castIds)].sort(compareIds);
      const entries = await Promise.all(
        unique.map(async (id) => [id, await getCastEntry(id)] as const),
      );
      const names: Record<string, string> = {};
      for (const [id, entry] of entries) {
        if (entry !== null) names[id] = entry.name;
      }
      return names;
    },
    findInteractions: async (query) => {
      const interactions = await loadInteractions();
      const explicit = explicitInteractionId(query.object);
      if (explicit !== null) {
        const found = interactions.find(
          (interaction) =>
            interaction.id === explicit && interaction.event === query.event,
        );
        return found === undefined ? [] : [found];
      }
      return interactions.filter(
        (interaction) =>
          interaction.event === query.event &&
          targetMatches(interaction, query),
      );
    },
    factsFor,
    conditionHolds: (condition, snapshot, overrides) =>
      evaluateQuestCondition(condition, factsFor(snapshot, overrides)),
  };
}
