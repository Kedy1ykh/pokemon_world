import { describe, expect, it } from 'vitest';
import {
  createBattle,
  resolveTurn,
  validateSaveSnapshot,
  type BattleEvent,
  type BattleOutcome,
  type GameContent,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import {
  acquisitionTrigger,
  commitAcquisition,
  commitEvolution,
  consumeThrownBall,
  createAppController,
  createBattleRewardSession,
  type AppController,
  type AutosaveTrigger,
  type GameplaySaveHost,
  type SaveService,
  type SaveWriteResult,
} from '@pokeworld/application';
import {
  buildGameBattleContent,
  battleSideFromInstances,
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';
import { testStarterCatalog } from './support/save-facts';
import {
  constantRng,
  makeBattleInit,
  makeCombatant,
  makeSide,
  sequenceRng,
  throwingRng,
} from './support/battle-fixtures';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected application state was not reached.');
}

function victoryOutcome(
  defeated: readonly { baseExperience: number; level: number }[],
  participants: readonly string[],
): BattleOutcome {
  return {
    kind: 'victory',
    winner: 'player',
    uniqueRetreat: false,
    turns: 1,
    trainerName: null,
    prizeMoney: 0,
    highestOpponentLevel: defeated.reduce(
      (highest, opponent) => Math.max(highest, opponent.level),
      0,
    ),
    defeatedOpponents: defeated.map((opponent, index) => ({
      instanceId: `opponent-${index + 1}`,
      speciesId: 'species-g',
      formKey: 'species-g',
      level: opponent.level,
      baseExperience: opponent.baseExperience,
    })),
    playerParticipants: participants,
    capture: null,
  };
}

function eventOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }> | undefined {
  return events.find(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

interface Harness {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
  readonly content: GameContent;
  readonly host: GameplaySaveHost;
  readonly triggers: AutosaveTrigger[];
  readonly service: SaveService;
  activeSnapshot(): SaveSnapshotV1;
  storedCount(): number;
}

async function setup(
  snapshot: SaveSnapshotV1,
  content: GameContent = testGameContent(),
): Promise<Harness> {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.save),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  let counter = 0;
  const controller = createAppController({
    save: memory.service,
    catalog: testStarterCatalog(),
    facts: content.save,
    clock: { now: () => new Date(FIXED_NOW) },
    random: { nextUint32: () => 0 },
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    autosave: {
      debounceMs: 60_000,
      setTimer: () => 1,
      clearTimer: () => undefined,
    },
  });
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(
    () =>
      controller.store.getState().phase === 'handoff' &&
      controller.store.getState().save !== null,
  );
  const triggers: AutosaveTrigger[] = [];
  const host: GameplaySaveHost = {
    currentSnapshot: () => controller.currentSnapshot(),
    applySnapshot: (candidate) => controller.applySnapshot(candidate),
    commitAutosave: async (trigger): Promise<SaveWriteResult> => {
      triggers.push(trigger);
      return controller.commitAutosave(trigger);
    },
  };
  return {
    controller,
    memory,
    content,
    host,
    triggers,
    service: memory.service,
    activeSnapshot: () =>
      memory.stored.get('slot-1')![0]!.snapshot,
    storedCount: () => memory.stored.get('slot-1')!.length,
  };
}

describe('battle-end ordering', () => {
  it('commits battle rewards before evolution offers, then commits each evolution at reveal', async () => {
    const content = testGameContent();
    const participant = gameInstance(content, {
      id: 'participant',
      speciesId: 'species-a',
      level: 5,
      moves: [{ moveId: 'move-a' }],
    });
    const bystander = gameInstance(content, {
      id: 'bystander',
      speciesId: 'species-a',
      level: 6,
      moves: [{ moveId: 'move-a' }],
    });
    const snapshot = gameSnapshot({ party: [participant, bystander] });
    const h = await setup(snapshot, content);
    expect(h.storedCount()).toBe(1);

    const session = createBattleRewardSession({
      host: h.host,
      content,
      outcome: victoryOutcome(
        [{ baseExperience: 250, level: 5 }],
        ['participant'],
      ),
    });
    expect(session.current().done).toBe(true);
    expect(session.current().snapshot.party.instances.map((i) => i.level)).toEqual([
      7, 6,
    ]);
    // Nothing is written until the battle-end commit.
    expect(h.storedCount()).toBe(1);

    const result = await session.commit();
    expect(result.write.ok).toBe(true);
    expect(h.triggers).toEqual(['battle-end']);
    expect(h.storedCount()).toBe(2);
    const battleEndSnapshot = h.activeSnapshot();
    expect(
      battleEndSnapshot.party.instances.map((instance) => ({
        id: instance.id,
        level: instance.level,
        speciesId: instance.speciesId,
      })),
    ).toEqual([
      { id: 'participant', level: 7, speciesId: 'species-a' },
      { id: 'bystander', level: 6, speciesId: 'species-a' },
    ]);
    expect(
      result.evolutionOffers.map((offer) => offer.instanceId),
    ).toEqual(['participant', 'bystander']);
    expect(result.acquisition).toBeNull();
    expect(result.deferredEvolutionCheck).toBe(false);

    const firstEvolution = await commitEvolution(h.host, content, {
      instanceId: 'participant',
      outcomeId: 'evo-species-a-species-b',
    });
    expect(firstEvolution.ok).toBe(true);
    expect(h.triggers).toEqual(['battle-end', 'evolution']);
    expect(h.storedCount()).toBe(3);
    expect(
      h
        .activeSnapshot()
        .party.instances.find((instance) => instance.id === 'participant')
        ?.speciesId,
    ).toBe('species-b');
    expect(
      h
        .activeSnapshot()
        .party.instances.find((instance) => instance.id === 'bystander')
        ?.speciesId,
    ).toBe('species-a');

    const secondEvolution = await commitEvolution(h.host, content, {
      instanceId: 'bystander',
      outcomeId: 'evo-species-a-species-b',
    });
    expect(secondEvolution.ok).toBe(true);
    expect(h.triggers).toEqual(['battle-end', 'evolution', 'evolution']);
    expect(h.storedCount()).toBe(4);
    expect(
      h
        .activeSnapshot()
        .party.instances.find((instance) => instance.id === 'bystander')
        ?.speciesId,
    ).toBe('species-b');
    expect(validateSaveSnapshot(h.activeSnapshot(), content.save)).toEqual([]);
  });

  it('finishes move-learning follow-ups before the battle-end write', async () => {
    const content = testGameContent();
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 5,
      moves: [
        { moveId: 'move-e' },
        { moveId: 'move-f' },
        { moveId: 'move-g' },
        { moveId: 'move-c' },
      ],
    });
    const h = await setup(gameSnapshot({ party: [member] }), content);
    const session = createBattleRewardSession({
      host: h.host,
      content,
      outcome: victoryOutcome(
        [{ baseExperience: 250, level: 5 }],
        ['member'],
      ),
    });
    expect(session.current().pendingOffer?.moveId).toBe('move-d');
    await expect(session.commit()).rejects.toThrow(/pending move-learning/);
    expect(h.storedCount()).toBe(1);

    session.resolveMoveLearn({
      instanceId: 'member',
      level: 6,
      moveId: 'move-d',
      action: 'decline',
    });
    expect(session.current().done).toBe(true);
    expect(
      session.current().snapshot.party.instances[0]!.moves.map(
        (move) => move.moveId,
      ),
    ).toEqual(['move-e', 'move-f', 'move-g', 'move-c']);
    const result = await session.commit();
    expect(result.write.ok).toBe(true);
    expect(h.storedCount()).toBe(2);
    expect(result.lines.map((line) => line.message)).toEqual([
      'Species A grew to Lv. 6!',
      'Species A grew to Lv. 7!',
    ]);
    expect(h.activeSnapshot().party.instances[0]!.level).toBe(7);
  });
});

describe('capture integration with the battle engine', () => {
  it('consumes the thrown ball, commits the catch to Storage for a full party, and writes once', async () => {
    const content = testGameContent();
    const party = (
      ['species-a', 'species-b', 'species-c', 'species-d', 'species-e', 'species-f'] as const
    ).map((speciesId, index) =>
      gameInstance(content, {
        id: `member-${index + 1}`,
        speciesId,
        level: 5,
        moves: [{ moveId: 'move-a' }],
      }),
    );
    const snapshot = gameSnapshot({
      party,
      bag: {
        items: [{ itemId: 'master-ball', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const h = await setup(snapshot, content);
    const battleContent = buildGameBattleContent(undefined, content);
    const init = makeBattleInit({
      kind: 'wild',
      player: battleSideFromInstances(party, battleContent),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'wild-1',
          speciesId: 'species-g',
          level: 1,
          abilityId: 'ability-a',
          natureId: 'adamant',
          gender: 'male',
          moves: [{ moveId: 'move-a' }],
        }),
      ]),
    });
    const started = createBattle(init, battleContent, constantRng(1));
    const action = resolveTurn(
      started.state,
      { player: { type: 'catch', ballId: 'master-ball' }, opponent: { type: 'none' } },
      battleContent,
      throwingRng(),
      {
        capture: {
          isNewSpecies: true,
          partyFull: true,
          targetEvolvesByMoonStone: false,
        },
      },
    );
    expect(action.outcome?.kind).toBe('captured');
    const thrown = eventOf(action.events, 'ball-thrown');
    expect(thrown?.consumed).toBe(true);
    expect(eventOf(action.events, 'catch-succeeded')?.message).toContain(
      'Gotcha!',
    );

    const consumed = consumeThrownBall(h.host, 'master-ball');
    expect(consumed.ok).toBe(true);
    expect(h.storedCount()).toBe(1);
    expect(h.controller.currentSnapshot()!.bag.items).toEqual([]);

    const session = createBattleRewardSession({
      host: h.host,
      content,
      outcome: action.outcome!,
      battleState: action.state,
      captureInstanceId: 'captured-1',
      captureMetadata: {
        questUpdates: {
          'side.test': { status: 'active', beatId: 'one' },
        },
        flags: ['side.test.caught'],
        completionMarks: ['champion'],
      },
    });
    const result = await session.commit();
    expect(result.write.ok).toBe(true);
    expect(h.triggers).toEqual(['battle-end']);
    expect(h.storedCount()).toBe(2);
    expect(result.acquisition).toMatchObject({
      method: 'capture',
      instanceId: 'captured-1',
      speciesId: 'species-g',
      placed: 'storage',
      storageBoxId: 'box-1',
      pokedexCaughtAdded: true,
    });
    expect(result.evolutionOffers).toEqual([]);
    const kept = h.activeSnapshot();
    expect(kept.bag.items).toEqual([]);
    expect(kept.party.instances).toHaveLength(6);
    expect(kept.boxes.boxes[0]!.instances.map((instance) => instance.id)).toEqual([
      'captured-1',
    ]);
    expect(
      kept.dexRecords.find((record) => record.speciesId === 'species-g'),
    ).toMatchObject({ seen: true, caught: true });
    expect(kept.quests).toEqual({
      'side.test': { status: 'active', beatId: 'one' },
    });
    expect(kept.flags).toEqual(['side.test.caught']);
    expect(kept.completion.marks).toEqual(['champion']);
    expect(validateSaveSnapshot(kept, content.save)).toEqual([]);
  });

  it('consumes the ball on a critical capture and commits the caught instance once', async () => {
    const content = testGameContent();
    const party = [
      gameInstance(content, {
        id: 'starter',
        speciesId: 'species-a',
        level: 20,
        moves: [{ moveId: 'move-a' }],
      }),
    ];
    const snapshot = gameSnapshot({
      party,
      bag: {
        items: [{ itemId: 'poke-ball', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const h = await setup(snapshot, content);
    const battleContent = buildGameBattleContent(undefined, content);
    const init = makeBattleInit({
      kind: 'wild',
      player: battleSideFromInstances(party, battleContent),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'wild-1',
          speciesId: 'species-a',
          level: 5,
          abilityId: 'ability-a',
          natureId: 'adamant',
          gender: 'male',
          moves: [{ moveId: 'move-a' }],
        }),
      ]),
    });
    const started = createBattle(init, battleContent, constantRng(1));
    const action = resolveTurn(
      started.state,
      { player: { type: 'catch', ballId: 'poke-ball' }, opponent: { type: 'none' } },
      battleContent,
      sequenceRng([0, 0]),
      {
        capture: {
          pokedexCaughtSpeciesIds: Array.from(
            { length: 31 },
            (_, index) => `caught-${index}`,
          ),
        },
      },
    );
    expect(action.outcome?.capture).toMatchObject({
      caught: true,
      critical: true,
      shakes: 1,
    });
    expect(eventOf(action.events, 'catch-critical')).toBeDefined();
    consumeThrownBall(h.host, 'poke-ball');

    const session = createBattleRewardSession({
      host: h.host,
      content,
      outcome: action.outcome!,
      battleState: action.state,
      captureInstanceId: 'captured-critical',
    });
    const result = await session.commit();
    expect(result.write.ok).toBe(true);
    expect(h.storedCount()).toBe(2);
    expect(result.acquisition).toMatchObject({
      instanceId: 'captured-critical',
      placed: 'party',
    });
    const kept = h.activeSnapshot();
    expect(kept.party.instances.map((instance) => instance.id)).toEqual([
      'starter',
      'captured-critical',
    ]);
    expect(kept.bag.items).toEqual([]);
    expect(validateSaveSnapshot(kept, content.save)).toEqual([]);
  });

  it('consumes the ball on a failed unique attempt and retires the unique encounter without state', async () => {
    const content = testGameContent();
    const party = [
      gameInstance(content, {
        id: 'starter',
        speciesId: 'species-a',
        level: 20,
        moves: [{ moveId: 'move-a' }],
      }),
    ];
    const snapshot = gameSnapshot({
      party,
      bag: {
        items: [{ itemId: 'poke-ball', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const h = await setup(snapshot, content);
    const battleContent = buildGameBattleContent(undefined, content);
    const init = makeBattleInit({
      kind: 'unique',
      player: battleSideFromInstances(party, battleContent),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'unique-target',
          speciesId: 'unique-a',
          level: 10,
          abilityId: 'ability-a',
          natureId: 'adamant',
          gender: 'genderless',
          moves: [{ moveId: 'move-a' }],
        }),
      ]),
    });
    const started = createBattle(init, battleContent, constantRng(1));
    const failed = resolveTurn(
      started.state,
      { player: { type: 'catch', ballId: 'poke-ball' }, opponent: { type: 'none' } },
      battleContent,
      constantRng(65535),
    );
    expect(failed.outcome).toBeNull();
    expect(eventOf(failed.events, 'catch-failed')).toBeDefined();
    expect(eventOf(failed.events, 'ball-thrown')?.consumed).toBe(true);
    consumeThrownBall(h.host, 'poke-ball');

    const ran = resolveTurn(
      failed.state,
      { player: { type: 'run' }, opponent: { type: 'none' } },
      battleContent,
      constantRng(0),
    );
    expect(ran.outcome).toMatchObject({
      kind: 'fled',
      uniqueRetreat: true,
    });
    expect(eventOf(ran.events, 'unique-retreat')).toBeDefined();

    const session = createBattleRewardSession({
      host: h.host,
      content,
      outcome: ran.outcome!,
      battleState: ran.state,
    });
    const result = await session.commit();
    expect(result.write.ok).toBe(true);
    expect(result.acquisition).toBeNull();
    expect(result.evolutionOffers).toEqual([]);
    expect(result.deferredEvolutionCheck).toBe(false);
    expect(h.storedCount()).toBe(2);
    const kept = h.activeSnapshot();
    expect(kept.bag.items).toEqual([]);
    expect(
      kept.party.instances.some((instance) => instance.speciesId === 'unique-a'),
    ).toBe(false);
    expect(
      kept.boxes.boxes.flatMap((box) => box.instances).some(
        (instance) => instance.speciesId === 'unique-a',
      ),
    ).toBe(false);
    expect(
      kept.uniqueSlots.find((slot) => slot.speciesId === 'unique-a')?.state,
    ).toBe('unacquired');
    expect(
      kept.dexRecords.find((record) => record.speciesId === 'unique-a'),
    ).toMatchObject({ seen: true, caught: false });
    expect(validateSaveSnapshot(kept, content.save)).toEqual([]);
  });
});

describe('acquisition triggers', () => {
  it('maps capture, evolution, unique gift, and ordinary gift to accepted triggers', () => {
    expect(acquisitionTrigger({ kind: 'capture' }, { uniqueSlotFilled: true })).toBe(
      'battle-end',
    );
    expect(acquisitionTrigger({ kind: 'evolution' }, { uniqueSlotFilled: true })).toBe(
      'evolution',
    );
    expect(acquisitionTrigger({ kind: 'gift' }, { uniqueSlotFilled: true })).toBe(
      'unique-acquisition',
    );
    expect(acquisitionTrigger({ kind: 'gift' }, { uniqueSlotFilled: false })).toBe(
      'quest-beat',
    );
  });

  it('autosaves a unique gift acquisition', async () => {
    const content = testGameContent();
    const snapshot = gameSnapshot({
      party: [
        gameInstance(content, {
          id: 'starter',
          speciesId: 'species-a',
          level: 5,
          moves: [{ moveId: 'move-a' }],
        }),
      ],
    });
    const h = await setup(snapshot, content);
    const result = await commitAcquisition(h.host, content, {
      kind: 'gift',
      instance: {
        id: 'gift-unique',
        speciesId: 'unique-a',
        level: 10,
        abilityId: 'ability-a',
        nature: 'adamant',
        gender: 'genderless',
        moves: [{ moveId: 'move-a' }],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.write.ok).toBe(true);
    expect(h.triggers).toEqual(['unique-acquisition']);
    expect(h.storedCount()).toBe(2);
    expect(result.acquired.uniqueSlotFilled).toBe(true);
    expect(
      h
        .activeSnapshot()
        .uniqueSlots.find((slot) => slot.speciesId === 'unique-a'),
    ).toMatchObject({ state: 'acquired', ownerInstanceId: 'gift-unique' });
    expect(validateSaveSnapshot(h.activeSnapshot(), content.save)).toEqual([]);
  });

  it('returns an acquisition failure without writing when the unique slot is filled', async () => {
    const content = testGameContent();
    const owned = gameInstance(content, {
      id: 'owned',
      speciesId: 'unique-a',
      level: 10,
      gender: 'genderless',
    });
    const snapshot = gameSnapshot({ party: [owned] });
    const h = await setup(snapshot, content);
    const result = await commitAcquisition(h.host, content, {
      kind: 'gift',
      instance: {
        id: 'gift-2',
        speciesId: 'unique-a',
        level: 10,
        abilityId: 'ability-a',
        nature: 'adamant',
        gender: 'genderless',
        moves: [{ moveId: 'move-a' }],
      },
    });
    expect(result).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
    expect(h.storedCount()).toBe(1);
    expect(h.triggers).toEqual([]);
  });
});
