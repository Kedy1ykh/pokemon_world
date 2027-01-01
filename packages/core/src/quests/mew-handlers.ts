import type { Effect } from '../content/records/quests';
import type {
  QuestHandlerImplementation,
  QuestHandlerImplementationRegistry,
} from './handlers';

/**
 * The code-owned trial handler for `mythical.mew` (#199).
 *
 * The Mirage Census is a non-battle discernment and restoration trial. The
 * Mew-shaped mirages are scripted illusions, not instances; nothing here
 * starts a battle. Each of the three outer-islet tide-shrines restores one
 * neglected site in any order, and the handler records that site's
 * restoration flag. The chart completes when all three are set.
 */
export const MEW_MIRAGE_CENSUS_HANDLER_ID = 'mythical.mew.mirage-census';

const RESTORATION_BY_INTERACTION: Readonly<Record<string, string>> = {
  'mew-tide-shrine-charm': 'mythical.mew.restoration-tide-charm',
  'mew-tide-shrine-net': 'mythical.mew.restoration-net',
  'mew-tide-shrine-offering': 'mythical.mew.restoration-offering',
};

const mirageCensus: QuestHandlerImplementation = (invocation) => {
  const interactionId = invocation.interactionId;
  if (interactionId === undefined) return [];
  const flagId = RESTORATION_BY_INTERACTION[interactionId];
  if (flagId === undefined) return [];
  return [{ setFlag: flagId }] satisfies readonly Effect[];
};

export const MEW_QUEST_HANDLER_IMPLEMENTATIONS: QuestHandlerImplementationRegistry =
  {
    [MEW_MIRAGE_CENSUS_HANDLER_ID]: mirageCensus,
  };
