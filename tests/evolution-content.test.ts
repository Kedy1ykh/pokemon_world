import { afterAll, describe, expect, it } from 'vitest';
import {
  acquire,
  calculateInstanceStats,
  computePostBattleEvolutionOffers,
  defaultMoveSlotsForLevel,
  experienceForLevel,
  replaceSaveBody,
  validateSaveSnapshot,
  type BattleOutcome,
  type GameContent,
  type PokemonInstance,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import { loadGameplayContent } from '@pokeworld/application';
import { buildSaveFixtureV1 } from './support/save-fixture';
import {
  cleanupTempDirs,
  loadProductionSaveContent,
} from './support/save-content';

afterAll(cleanupTempDirs);

function settled(participants: readonly string[]): BattleOutcome {
  return {
    kind: 'victory',
    winner: 'player',
    uniqueRetreat: false,
    turns: 1,
    trainerName: null,
    prizeMoney: 0,
    highestOpponentLevel: 5,
    defeatedOpponents: [],
    playerParticipants: participants,
    capture: null,
  };
}

function instanceFor(
  content: GameContent,
  id: string,
  speciesId: string,
  level: number,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  const species = content.progression.species[speciesId];
  const form = content.progression.forms[speciesId];
  if (species === undefined || form === undefined) {
    throw new Error(`Missing production species facts for "${speciesId}".`);
  }
  const abilityId =
    form.abilitySlots.find((slot) => !slot.hidden)?.abilityId ??
    form.abilitySlots[0]?.abilityId;
  if (abilityId === undefined) {
    throw new Error(`No ability for "${speciesId}".`);
  }
  const base: PokemonInstance = {
    id,
    nickname: null,
    speciesId,
    formKey: form.key,
    level,
    experience: experienceForLevel(species.growthRate, level),
    abilityId,
    nature: 'adamant',
    gender: 'male',
    friendship: 70,
    currentHp: 1,
    status: 'none',
    moves: defaultMoveSlotsForLevel(
      content.progression,
      form,
      'male',
      level,
    ),
    heldItemId: null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
    ...overrides,
  };
  return {
    ...base,
    currentHp: calculateInstanceStats(base, content.progression).maxHp,
  };
}

function caught(snapshot: SaveSnapshotV1, speciesId: string): SaveSnapshotV1 {
  return replaceSaveBody(snapshot, {
    dexRecords: snapshot.dexRecords.map((record) =>
      record.speciesId === speciesId
        ? { ...record, seen: true, caught: true }
        : record,
    ),
  });
}

describe('production slice evolutions', () => {
  it('offers and commits a real level-up evolution with the shared acquisition operation', async () => {
    const production = await loadProductionSaveContent();
    const content = await loadGameplayContent(production.session);
    const base = buildSaveFixtureV1(production);
    const member = instanceFor(content, 'real-bidoof', 'bidoof', 15);
    let snapshot = caught(
      replaceSaveBody(base, { party: { instances: [member] } }),
      'bidoof',
    );
    expect(validateSaveSnapshot(snapshot, content.save)).toEqual([]);

    const offers = computePostBattleEvolutionOffers({
      snapshot,
      outcome: settled(['real-bidoof']),
      content,
    });
    expect(offers).toHaveLength(1);
    expect(offers[0]!.instanceId).toBe('real-bidoof');
    expect(
      offers[0]!.options.map((option) => ({
        target: option.targetFormKey,
        disabled: option.disabled,
      })),
    ).toEqual([{ target: 'bibarel', disabled: false }]);

    const acquired = acquire(
      snapshot,
      {
        kind: 'evolution',
        instanceId: 'real-bidoof',
        outcomeId: 'evo-bibarel',
      },
      content,
    );
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    snapshot = acquired.snapshot;
    expect(validateSaveSnapshot(snapshot, content.save)).toEqual([]);
    const evolved = snapshot.party.instances[0]!;
    expect(evolved.id).toBe('real-bidoof');
    expect(evolved.speciesId).toBe('bibarel');
    expect(evolved.formKey).toBe('bibarel');
    expect(evolved.level).toBe(15);
    expect(evolved.experience).toBe(member.experience);
    expect(evolved.moves).toEqual(member.moves);
    expect(evolved.friendship).toBe(member.friendship);
    expect(
      snapshot.dexRecords.find((record) => record.speciesId === 'bibarel'),
    ).toMatchObject({ seen: true, caught: true });
    expect(acquired.acquired).toMatchObject({
      method: 'evolution',
      instanceId: 'real-bidoof',
      speciesId: 'bibarel',
      placed: 'in-place',
    });
  });

  it('offers real Eevee branches and commits the chosen Espeon branch', async () => {
    const production = await loadProductionSaveContent();
    const content = await loadGameplayContent(production.session);
    const base = buildSaveFixtureV1(production);
    const starter = base.party.instances.find(
      (instance) => instance.speciesId === 'eevee',
    );
    if (starter === undefined) throw new Error('The fixture has no Eevee.');
    const member: PokemonInstance = {
      ...starter,
      level: 16,
      experience: experienceForLevel(
        content.progression.species['eevee']!.growthRate,
        16,
      ),
      friendship: 255,
      moves: defaultMoveSlotsForLevel(
        content.progression,
        content.progression.forms['eevee']!,
        starter.gender,
        16,
      ),
    };
    const snapshot = replaceSaveBody(base, {
      party: { instances: [member] },
    });
    expect(validateSaveSnapshot(snapshot, content.save)).toEqual([]);
    // The canonical level 16 learnset includes a Fairy-type move, so both
    // daytime friendship branches are eligible at once.
    expect(member.moves.some((slot) => slot.moveId === 'baby-doll-eyes')).toBe(
      true,
    );

    const offers = computePostBattleEvolutionOffers({
      snapshot,
      outcome: settled([member.id]),
      content,
      context: { timePhase: 'day' },
    });
    expect(offers).toHaveLength(1);
    expect(
      offers[0]!.options.map((option) => option.targetFormKey),
    ).toEqual(['espeon', 'sylveon']);

    const acquired = acquire(
      snapshot,
      {
        kind: 'evolution',
        instanceId: member.id,
        outcomeId: 'evo-espeon',
      },
      content,
    );
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    expect(validateSaveSnapshot(acquired.snapshot, content.save)).toEqual([]);
    expect(acquired.snapshot.party.instances[0]).toMatchObject({
      id: member.id,
      speciesId: 'espeon',
      formKey: 'espeon',
      nickname: member.nickname,
      nature: member.nature,
      gender: member.gender,
      friendship: 255,
      level: 16,
    });
  });
});
