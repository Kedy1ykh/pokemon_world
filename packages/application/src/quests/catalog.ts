import {
  QUEST_FAMILY_IDS,
  flagDeclarationSchema,
  journalDiscoverySchema,
  questSchema,
  type FlagDeclaration,
  type JournalDiscovery,
  type Quest,
} from '@pokeworld/core';
import type { ContentSession } from '../index';

/**
 * Authored quest-family content loaded once from the content session. The
 * quest definitions feed the pure runtime, the journal projection, and the
 * save validation facts; nothing here writes gameplay state.
 */
export interface QuestCatalog {
  readonly contentVersion: string;
  readonly quests: Readonly<Record<string, Quest>>;
  readonly discoveries: Readonly<Record<string, JournalDiscovery>>;
  readonly flags: readonly FlagDeclaration[];
  /** flagId -> exclusive group id, for `choose` effects. */
  readonly flagGroups: Readonly<Record<string, string>>;
}

/** Registry initial-true flags, visible even on saves that predate them. */
export function initialFlagIds(
  flags: readonly FlagDeclaration[],
): readonly string[] {
  return flags
    .filter((flag) => flag.initial)
    .map((flag) => flag.id)
    .sort();
}

export async function loadQuestCatalog(
  session: ContentSession,
): Promise<QuestCatalog> {
  const questIds = [...session.listRecordIds(QUEST_FAMILY_IDS.quests)].sort();
  const discoveryIds = [
    ...session.listRecordIds(QUEST_FAMILY_IDS.discoveries),
  ].sort();
  const flagIds = [...session.listRecordIds(QUEST_FAMILY_IDS.flags)].sort();
  const [quests, discoveries, flags] = await Promise.all([
    Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    ),
    Promise.all(
      discoveryIds.map((id) =>
        session.getRecord(
          QUEST_FAMILY_IDS.discoveries,
          id,
          journalDiscoverySchema,
        ),
      ),
    ),
    Promise.all(
      flagIds.map((id) =>
        session.getRecord(
          QUEST_FAMILY_IDS.flags,
          id,
          flagDeclarationSchema,
        ),
      ),
    ),
  ]);
  const flagGroups: Record<string, string> = {};
  for (const flag of flags) {
    if (flag.group !== undefined) flagGroups[flag.id] = flag.group;
  }
  return {
    contentVersion: session.contentVersion,
    quests: Object.fromEntries(quests.map((quest) => [quest.id, quest] as const)),
    discoveries: Object.fromEntries(
      discoveries.map((discovery) => [discovery.id, discovery] as const),
    ),
    flags,
    flagGroups,
  };
}

/** The authored unique encounter level for a species, when one exists. */
export function uniqueEncounterLevel(
  catalog: QuestCatalog,
  speciesId: string,
): number | null {
  for (const questId of Object.keys(catalog.quests).sort()) {
    const quest = catalog.quests[questId]!;
    if (
      quest.kind === 'legendary-mythical' &&
      quest.uniqueEncounter.speciesId === speciesId
    ) {
      return quest.uniqueEncounter.level;
    }
  }
  return null;
}
