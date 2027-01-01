import type {
  ActiveUniqueSpawn,
  GameContent,
  Quest,
  RuntimeMapRecord,
  SaveSnapshot,
} from '@pokeworld/core';
import type { QuestCatalog } from '../quests/catalog';

export interface ResolveUniqueSpawnsInput {
  readonly map: Pick<RuntimeMapRecord, 'spawns'>;
  readonly snapshot: SaveSnapshot;
  readonly catalog: QuestCatalog;
  readonly game: GameContent;
}

/**
 * The unique confrontation visible on one map (#84). A node is authored as a
 * map spawn with role `unique` and its species as `referenceId`; it is shown
 * only while the owning mythical quest is active on its final beat and the
 * species' unique slot is still unacquired. Failed attempts leave the same
 * node available because nothing here stores a cooldown, counter, or pending
 * instance.
 */
export function resolveActiveUniqueSpawns(
  input: ResolveUniqueSpawnsInput,
): readonly ActiveUniqueSpawn[] {
  const nodes = input.map.spawns.filter((spawn) => spawn.role === 'unique');
  if (nodes.length === 0) return [];
  const quests = Object.values(input.catalog.quests)
    .filter((quest): quest is Quest & {
      kind: 'legendary-mythical';
    } => quest.kind === 'legendary-mythical')
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const active: ActiveUniqueSpawn[] = [];
  for (const node of nodes) {
    const speciesId = node.referenceId;
    if (speciesId === undefined) continue;
    const quest = quests.find(
      (candidate) => candidate.uniqueEncounter.speciesId === speciesId,
    );
    if (quest === undefined) continue;
    // Gift, choice, and evolution routes complete through their authored
    // interaction; only a capture route puts a battle node on the map.
    if (quest.uniqueEncounter.acquisition !== 'capture') continue;
    const entry = input.snapshot.quests[quest.id];
    const finalBeat = quest.beats[quest.beats.length - 1];
    if (
      entry === undefined ||
      finalBeat === undefined ||
      entry.status !== 'active' ||
      entry.beatId !== finalBeat.id
    ) {
      continue;
    }
    const slot = input.snapshot.uniqueSlots.find(
      (candidate) => candidate.speciesId === speciesId,
    );
    if (slot === undefined || slot.state === 'acquired') continue;
    const species = input.game.save.species.find(
      (candidate) => candidate.id === speciesId,
    );
    if (species === undefined) continue;
    const chosenForm = quest.uniqueEncounter.formChoice?.options.find(
      (option) => input.snapshot.flags.includes(option.flagId),
    );
    active.push({
      spawnId: node.id,
      questId: quest.id,
      speciesId,
      formKey: chosenForm?.formKey ?? species.defaultFormKey,
      level: quest.uniqueEncounter.level,
      tileX: node.tileX,
      tileY: node.tileY,
      facing: node.facing,
    });
  }
  return active.sort((left, right) =>
    left.spawnId < right.spawnId ? -1 : left.spawnId > right.spawnId ? 1 : 0,
  );
}
