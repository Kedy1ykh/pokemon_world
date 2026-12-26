import {
  acquire,
  type GameContent,
  type NewPokemonInstance,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import {
  uniqueEncounterLevel,
  type QuestCatalog,
} from '../quests/catalog';

/**
 * The `acquireUnique` effect hook (#82/#84). A capture route fills the
 * UniqueSlot through the battle-end acquisition before the quest beat can
 * close, so an already-filled slot is a successful no-op. A still-open slot
 * is filled through the same single domain acquisition operation as any
 * other grant; the quest's unique encounter supplies the level.
 *
 * Content without an authored unique encounter (gift/choice routes) keeps
 * whatever the caller decided: with no level there is nothing to fabricate.
 */
export function acquireUniqueInSnapshot(
  snapshot: SaveSnapshotV1,
  speciesId: string,
  game: GameContent,
  catalog: QuestCatalog,
): SaveSnapshotV1 {
  const slot = snapshot.uniqueSlots.find(
    (candidate) => candidate.speciesId === speciesId,
  );
  if (slot === undefined || slot.state === 'acquired') return snapshot;
  const level = uniqueEncounterLevel(catalog, speciesId);
  const species = game.progression.species[speciesId];
  if (level === null || species === undefined) return snapshot;
  const form = game.progression.forms[species.defaultFormKey];
  if (form === undefined) return snapshot;
  const abilitySlot =
    form.abilitySlots.find((ability) => !ability.hidden) ??
    form.abilitySlots[0];
  const nature = Object.keys(game.progression.natures).sort()[0];
  if (abilitySlot === undefined || nature === undefined) return snapshot;
  const instance: NewPokemonInstance = {
    id: `unique-${speciesId}`,
    speciesId,
    formKey: species.defaultFormKey,
    level,
    abilityId: abilitySlot.abilityId,
    nature,
    gender: 'genderless',
  };
  const acquired = acquire(snapshot, { kind: 'gift', instance }, game);
  return acquired.ok ? acquired.snapshot : snapshot;
}
