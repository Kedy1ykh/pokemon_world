import { afterAll, describe, expect, it } from 'vitest';
import {
  acquire,
  calculateInstanceStats,
  computePostBattleEvolutionOffers,
  computeSummaryEvolutionOffers,
  defaultMoveSlotsForLevel,
  experienceForLevel,
  replaceSaveBody,
  validateSaveSnapshot,
  type BattleOutcome,
  type GameContent,
  type PokemonInstance,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  createInitialAppState,
  handleAppCommand,
  loadGameplayContent,
  type AppState,
} from '@pokeworld/application';
import { buildSaveFixture } from './support/save-fixture';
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
  formKey: string = speciesId,
): PokemonInstance {
  const species = content.progression.species[speciesId];
  const form = content.progression.forms[formKey];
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

function caught(snapshot: SaveSnapshot, speciesId: string): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    dexRecords: snapshot.dexRecords.map((record) =>
      record.speciesId === speciesId
        ? { ...record, seen: true, caught: true }
        : record,
    ),
  });
}

function withPartyAndBalls(
  base: SaveSnapshot,
  party: readonly PokemonInstance[],
  ballCount: number,
): SaveSnapshot {
  return replaceSaveBody(base, {
    party: { instances: [...party] },
    boxes: { boxes: [] },
    bag: {
      items:
        ballCount === 0 ? [] : [{ itemId: 'poke-ball', quantity: ballCount }],
      keyItems: [],
      tms: [],
    },
  });
}

describe('production slice evolutions', () => {
  it('offers and commits a real level-up evolution with the shared acquisition operation', async () => {
    const production = await loadProductionSaveContent();
    const content = await loadGameplayContent(production.session);
    const base = buildSaveFixture(production);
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
    const base = buildSaveFixture(production);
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

  it('keeps damage-taken and critical-hit battle facts with the member that earned them', async () => {
    const production = await loadProductionSaveContent();
    const content = await loadGameplayContent(production.session);
    const base = buildSaveFixture(production);
    const yamask = instanceFor(content, 'real-yamask', 'yamask', 50, {}, 'yamask-galar');
    const farfetchd = instanceFor(
      content,
      'real-farfetchd',
      'farfetchd',
      50,
      {},
      'farfetchd-galar',
    );
    const snapshot = replaceSaveBody(
      caught(caught(base, 'yamask'), 'farfetchd'),
      { party: { instances: [yamask, farfetchd] } },
    );
    expect(validateSaveSnapshot(snapshot, content.save)).toEqual([]);
    const outcome = settled([yamask.id, farfetchd.id]);

    const crossed = computePostBattleEvolutionOffers({
      snapshot,
      outcome,
      content,
      context: {
        zoneId: 'wayfarer',
        battle: {
          damageTakenByInstance: {
            [farfetchd.id]: {
              zoneId: 'wayfarer',
              site: 'written-stair',
              amount: 49,
            },
          },
          criticalHitsByInstance: { [yamask.id]: 3 },
        },
      },
    });
    expect(crossed).toEqual([]);

    const earned = computePostBattleEvolutionOffers({
      snapshot,
      outcome,
      content,
      context: {
        zoneId: 'wayfarer',
        battle: {
          damageTakenByInstance: {
            [yamask.id]: {
              zoneId: 'wayfarer',
              site: 'written-stair',
              amount: 49,
            },
          },
          criticalHitsByInstance: { [farfetchd.id]: 3 },
        },
      },
    });
    expect(
      earned
        .map((offer) => ({
          instanceId: offer.instanceId,
          targets: offer.options.map((option) => option.targetFormKey),
        }))
        .sort((left, right) => left.instanceId.localeCompare(right.instanceId)),
    ).toEqual([
      { instanceId: farfetchd.id, targets: ['sirfetchd'] },
      { instanceId: yamask.id, targets: ['runerigus'] },
    ]);
  });
});

describe('production Shedinja add-on evolution', () => {
  it('offers only Ninjask and adds Shedinja beside it with a free slot and a Poké Ball', async () => {
    const production = await loadProductionSaveContent();
    const content = await loadGameplayContent(production.session);
    const base = buildSaveFixture(production);
    const nincada = instanceFor(content, 'nincada-1', 'nincada', 100);
    const snapshot = withPartyAndBalls(base, [nincada], 2);

    const offers = computeSummaryEvolutionOffers({ snapshot, content });
    expect(offers).toHaveLength(1);
    expect(offers[0]!.instanceId).toBe('nincada-1');
    expect(
      offers[0]!.options.map((option) => ({
        target: option.targetFormKey,
        disabled: option.disabled,
      })),
    ).toEqual([{ target: 'ninjask', disabled: false }]);

    const acquired = acquire(
      snapshot,
      {
        kind: 'evolution',
        instanceId: 'nincada-1',
        outcomeId: 'evo-ninjask',
      },
      content,
    );
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    expect(
      acquired.snapshot.party.instances.map((instance) => ({
        id: instance.id,
        formKey: instance.formKey,
        level: instance.level,
      })),
    ).toEqual([
      { id: 'nincada-1', formKey: 'ninjask', level: 100 },
      { id: 'nincada-1-shedinja', formKey: 'shedinja', level: 100 },
    ]);
    expect(acquired.snapshot.bag.items).toEqual([
      { itemId: 'poke-ball', quantity: 1 },
    ]);
    expect(acquired.acquired.companions).toEqual([
      {
        instanceId: 'nincada-1-shedinja',
        speciesId: 'shedinja',
        formKey: 'shedinja',
        placed: 'party',
      },
    ]);
    expect(
      acquired.snapshot.dexRecords.find(
        (record) => record.speciesId === 'shedinja',
      ),
    ).toMatchObject({ seen: true, caught: true });
    expect(validateSaveSnapshot(acquired.snapshot, content.save)).toEqual([]);
  });

  it('keeps Ninjask but does not add Shedinja when the party is full', async () => {
    const production = await loadProductionSaveContent();
    const content = await loadGameplayContent(production.session);
    const base = buildSaveFixture(production);
    const nincada = instanceFor(content, 'nincada-1', 'nincada', 100);
    const fillers = Array.from({ length: 5 }, (_, index) =>
      instanceFor(content, `filler-${index + 1}`, 'bidoof', 100),
    );
    const snapshot = caught(
      withPartyAndBalls(base, [nincada, ...fillers], 2),
      'bidoof',
    );

    const acquired = acquire(
      snapshot,
      {
        kind: 'evolution',
        instanceId: 'nincada-1',
        outcomeId: 'evo-ninjask',
      },
      content,
    );
    expect(
      acquired.ok,
      acquired.ok ? '' : `${acquired.reason}: ${acquired.detail ?? ''}`,
    ).toBe(true);
    if (!acquired.ok) return;
    expect(acquired.snapshot.party.instances).toHaveLength(6);
    expect(
      acquired.snapshot.party.instances.some(
        (instance) => instance.formKey === 'shedinja',
      ),
    ).toBe(false);
    expect(
      acquired.snapshot.party.instances.find(
        (instance) => instance.id === 'nincada-1',
      )?.formKey,
    ).toBe('ninjask');
    expect(acquired.snapshot.bag.items).toEqual([
      { itemId: 'poke-ball', quantity: 2 },
    ]);
    expect(acquired.acquired.companions).toBeUndefined();
    expect(
      acquired.snapshot.dexRecords.find(
        (record) => record.speciesId === 'shedinja',
      )?.caught,
    ).toBe(false);
  });

  it('keeps Ninjask but does not add Shedinja without a Poké Ball', async () => {
    const production = await loadProductionSaveContent();
    const content = await loadGameplayContent(production.session);
    const base = buildSaveFixture(production);
    const nincada = instanceFor(content, 'nincada-1', 'nincada', 100);
    const snapshot = withPartyAndBalls(base, [nincada], 0);

    const acquired = acquire(
      snapshot,
      {
        kind: 'evolution',
        instanceId: 'nincada-1',
        outcomeId: 'evo-ninjask',
      },
      content,
    );
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    expect(
      acquired.snapshot.party.instances.map((instance) => instance.formKey),
    ).toEqual(['ninjask']);
    expect(acquired.snapshot.bag.items).toEqual([]);
    expect(acquired.acquired.companions).toBeUndefined();
  });

  it('requires level 20 and consumes exactly one ball when the add-on fires', async () => {
    const production = await loadProductionSaveContent();
    const content = await loadGameplayContent(production.session);
    const base = buildSaveFixture(production);
    const before = instanceFor(content, 'nincada-1', 'nincada', 19);
    const beforeSnapshot = withPartyAndBalls(base, [before], 1);
    expect(
      computePostBattleEvolutionOffers({
        snapshot: beforeSnapshot,
        outcome: settled(['nincada-1']),
        content,
      }),
    ).toEqual([]);

    const atLevel = instanceFor(content, 'nincada-1', 'nincada', 20);
    const snapshot = withPartyAndBalls(base, [atLevel], 1);
    const offers = computePostBattleEvolutionOffers({
      snapshot,
      outcome: settled(['nincada-1']),
      content,
    });
    expect(offers).toHaveLength(1);
    expect(offers[0]!.options.map((option) => option.targetFormKey)).toEqual([
      'ninjask',
    ]);

    const acquired = acquire(
      snapshot,
      {
        kind: 'evolution',
        instanceId: 'nincada-1',
        outcomeId: 'evo-ninjask',
      },
      content,
    );
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    expect(
      acquired.snapshot.party.instances.map((instance) => instance.formKey),
    ).toEqual(['ninjask', 'shedinja']);
    expect(acquired.snapshot.bag.items).toEqual([]);
    expect(acquired.acquired.companions).toHaveLength(1);
  });

  it('exposes Shedinja through the evolution.request/select/confirm command path', async () => {
    const production = await loadProductionSaveContent();
    const content = await loadGameplayContent(production.session);
    const base = buildSaveFixture(production);
    const nincada = instanceFor(content, 'nincada-1', 'nincada', 100);
    const snapshot = withPartyAndBalls(base, [nincada], 1);
    const initial: AppState = {
      ...createInitialAppState(),
      slotsLoaded: true,
      phase: 'overworld',
      screen: 'overworld',
      activeSlotId: 'slot-1',
      save: snapshot,
      menuStack: ['pause'],
      blockers: [],
    };

    const requested = handleAppCommand(
      initial,
      { type: 'evolution.request', instanceId: 'nincada-1' },
      { game: content },
    );
    expect(requested.state.evolution).not.toBeNull();
    expect(requested.state.evolution?.offers[0]?.instanceId).toBe(
      'nincada-1',
    );
    expect(
      requested.state.evolution?.offers[0]?.options.map(
        (option) => option.targetFormKey,
      ),
    ).toEqual(['ninjask']);

    const selected = handleAppCommand(
      requested.state,
      { type: 'evolution.select', outcomeId: 'evo-ninjask' },
      { game: content },
    );
    expect(selected.state.evolution?.selectedOutcomeId).toBe('evo-ninjask');
    const confirmed = handleAppCommand(
      selected.state,
      { type: 'evolution.confirm' },
      { game: content },
    );
    expect(confirmed.state.evolution?.scene?.targetFormKey).toBe('ninjask');

    const acquired = acquire(
      snapshot,
      {
        kind: 'evolution',
        instanceId: 'nincada-1',
        outcomeId: 'evo-ninjask',
      },
      content,
    );
    if (!acquired.ok) throw new Error('The Ninjask evolution was refused.');
    const withSnapshot = handleAppCommand(
      confirmed.state,
      { type: 'internal.gameplaySnapshot', snapshot: acquired.snapshot },
      { game: content },
    );
    const committed = handleAppCommand(
      withSnapshot.state,
      {
        type: 'internal.evolutionCommitted',
        ok: true,
        instanceId: 'nincada-1',
        outcomeId: 'evo-ninjask',
        uniqueSlotFilled: false,
        companions: acquired.acquired.companions ?? [],
      },
      { game: content },
    );
    expect(committed.state.evolution?.scene?.committed).toBe(true);
    expect(committed.state.evolution?.scene?.companions).toEqual(
      acquired.acquired.companions,
    );
    expect(
      committed.state.save?.party.instances.map((instance) => instance.formKey),
    ).toEqual(['ninjask', 'shedinja']);
  });
});
