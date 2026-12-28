import { projectJournal, type JournalView } from '@pokeworld/core';
import { initialFlagIds, type QuestCatalog } from '../quests/catalog';
import type { AppState } from '../state/app-state';

/**
 * The Journal screen's derived projection. It reads only the saved quests
 * and flags plus authored definitions; there is no available-quest list and
 * no entry for undiscovered content.
 */
export function selectJournalView(
  state: Pick<AppState, 'save'> & { readonly world?: AppState['world'] },
  catalog: QuestCatalog,
): JournalView {
  if (state.save === null) return { entries: [] };
  const weather = state.world?.spawns.weather;
  return projectJournal(state.save, {
    questDefinitions: catalog.quests,
    discoveries: Object.values(catalog.discoveries),
    initialFlags: initialFlagIds(catalog.flags),
    ...(weather === undefined ? {} : { weather }),
  });
}
