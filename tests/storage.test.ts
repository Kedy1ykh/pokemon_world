import { describe, expect, it } from 'vitest';
import {
  createStorageBox,
  depositInstance,
  findInstanceLocation,
  moveBetweenBoxes,
  moveWithinParty,
  moveWithinStorage,
  placeNewInstance,
  releaseInstance,
  replaceInstance,
  withdrawInstance,
} from '@pokeworld/core';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
  testGameSaveFacts,
} from './support/game-content';

describe('party and Storage rules', () => {
  it('moves party members within the party and into Storage', () => {
    const content = testGameContent();
    const party = (['species-a', 'species-b', 'species-c'] as const).map(
      (speciesId, index) =>
        gameInstance(content, {
          id: `member-${index + 1}`,
          speciesId,
          level: 5,
        }),
    );
    const snapshot = gameSnapshot({ party });
    const reordered = moveWithinParty(snapshot, 0, 2);
    expect(reordered.ok).toBe(true);
    if (!reordered.ok) return;
    expect(
      reordered.snapshot.party.instances.map((instance) => instance.id),
    ).toEqual(['member-2', 'member-3', 'member-1']);
    expect(findInstanceLocation(reordered.snapshot, 'member-1')).toEqual({
      area: 'party',
      index: 2,
    });

    const deposited = depositInstance(reordered.snapshot, 'member-1');
    expect(deposited.ok).toBe(true);
    if (!deposited.ok) return;
    expect(deposited.snapshot.party.instances.map((instance) => instance.id)).toEqual([
      'member-2',
      'member-3',
    ]);
    expect(deposited.snapshot.boxes.boxes[0]).toMatchObject({
      id: 'box-1',
      name: 'Box 1',
    });
    expect(
      deposited.snapshot.boxes.boxes[0]!.instances.map((instance) => instance.id),
    ).toEqual(['member-1']);
    expect(findInstanceLocation(deposited.snapshot, 'member-1')).toEqual({
      area: 'storage',
      boxId: 'box-1',
      index: 0,
    });

    const withdrawn = withdrawInstance(deposited.snapshot, 'member-1', {
      partyIndex: 0,
    });
    expect(withdrawn.ok).toBe(true);
    if (!withdrawn.ok) return;
    expect(withdrawn.snapshot.party.instances.map((instance) => instance.id)).toEqual([
      'member-1',
      'member-2',
      'member-3',
    ]);
    expect(withdrawn.snapshot.boxes.boxes[0]!.instances).toEqual([]);
  });

  it('refuses to withdraw when the party is full', () => {
    const content = testGameContent();
    const party = (
      ['species-a', 'species-b', 'species-c', 'species-d', 'species-e', 'species-f'] as const
    ).map((speciesId, index) =>
      gameInstance(content, {
        id: `member-${index + 1}`,
        speciesId,
        level: 5,
      }),
    );
    const stored = gameInstance(content, {
      id: 'stored',
      speciesId: 'species-g',
      level: 5,
    });
    const snapshot = gameSnapshot({ party, boxes: [[stored]] });
    const result = withdrawInstance(snapshot, 'stored');
    expect(result).toEqual({ ok: false, reason: 'party-full' });
    expect(snapshot.party.instances).toHaveLength(6);
  });

  it('creates unlimited boxes and moves instances between them', () => {
    const content = testGameContent();
    const first = gameInstance(content, { id: 'first', speciesId: 'species-a' });
    const second = gameInstance(content, { id: 'second', speciesId: 'species-b' });
    const third = gameInstance(content, { id: 'third', speciesId: 'species-c' });
    let snapshot = gameSnapshot({ boxes: [[first, second], [third]] });
    // The fixture already named the boxes; create new boxes after them.
    const created = createStorageBox(snapshot);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    snapshot = created.snapshot;
    const createdSecond = createStorageBox(snapshot);
    expect(createdSecond.ok).toBe(true);
    if (!createdSecond.ok) return;
    snapshot = createdSecond.snapshot;
    expect(snapshot.boxes.boxes.map((box) => box.id)).toEqual([
      'box-1',
      'box-2',
      'box-3',
      'box-4',
    ]);

    const movedWithinBox = moveWithinStorage(snapshot, 'box-1', 0, 1);
    expect(movedWithinBox.ok).toBe(true);
    if (!movedWithinBox.ok) return;
    snapshot = movedWithinBox.snapshot;
    expect(
      snapshot.boxes.boxes[0]!.instances.map((instance) => instance.id),
    ).toEqual(['second', 'first']);

    const movedAcross = moveBetweenBoxes(snapshot, 'box-1', 1, 'box-2', 0);
    expect(movedAcross.ok).toBe(true);
    if (!movedAcross.ok) return;
    snapshot = movedAcross.snapshot;
    expect(
      snapshot.boxes.boxes[0]!.instances.map((instance) => instance.id),
    ).toEqual(['second']);
    expect(
      snapshot.boxes.boxes[1]!.instances.map((instance) => instance.id),
    ).toEqual(['first', 'third']);

    expect(createStorageBox(snapshot, { id: 'box-1' }).ok).toBe(false);
  });

  it('places a new instance in Storage when the party is full and keeps its nickname', () => {
    const content = testGameContent();
    const party = (
      ['species-a', 'species-b', 'species-c', 'species-d', 'species-e', 'species-f'] as const
    ).map((speciesId, index) =>
      gameInstance(content, {
        id: `member-${index + 1}`,
        speciesId,
        level: 5,
      }),
    );
    const newcomer = gameInstance(content, {
      id: 'newcomer',
      speciesId: 'species-g',
      level: 5,
      nickname: 'Mochi',
    });
    const full = gameSnapshot({ party });
    const placed = placeNewInstance(full, newcomer);
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(placed.placement).toBe('storage');
    expect(placed.boxId).toBe('box-1');
    expect(placed.snapshot.party.instances).toHaveLength(6);
    expect(placed.snapshot.boxes.boxes[0]!.instances).toEqual([newcomer]);

    const room = gameSnapshot({ party: party.slice(0, 5) });
    const placedInParty = placeNewInstance(room, newcomer);
    expect(placedInParty.ok).toBe(true);
    if (!placedInParty.ok) return;
    expect(placedInParty.placement).toBe('party');
    expect(placedInParty.snapshot.party.instances.at(-1)).toEqual(newcomer);
    expect(placedInParty.snapshot.boxes.boxes).toEqual([]);
  });

  it('replaces an instance in party or Storage', () => {
    const content = testGameContent();
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
    });
    const stored = gameInstance(content, {
      id: 'stored',
      speciesId: 'species-b',
    });
    const snapshot = gameSnapshot({ party: [member], boxes: [[stored]] });
    const renamed = { ...member, nickname: 'Mochi' };
    const party = replaceInstance(snapshot, renamed);
    expect(party.ok).toBe(true);
    if (!party.ok) return;
    expect(party.snapshot.party.instances[0]!.nickname).toBe('Mochi');
    const storedUpdate = replaceInstance(party.snapshot, {
      ...stored,
      friendship: 200,
    });
    expect(storedUpdate.ok).toBe(true);
    if (!storedUpdate.ok) return;
    expect(storedUpdate.snapshot.boxes.boxes[0]!.instances[0]!.friendship).toBe(200);
    expect(
      replaceInstance(snapshot, { ...member, id: 'missing' }),
    ).toEqual({ ok: false, reason: 'instance-not-found' });
  });

  it('refuses releasing a Legendary or Mythical instance', () => {
    const content = testGameContent();
    const unique = gameInstance(content, {
      id: 'unique',
      speciesId: 'unique-a',
      level: 10,
    });
    const normal = gameInstance(content, {
      id: 'normal',
      speciesId: 'species-a',
      level: 5,
    });
    const snapshot = gameSnapshot({ party: [unique, normal] });
    expect(
      releaseInstance(snapshot, 'unique', testGameSaveFacts()),
    ).toEqual({ ok: false, reason: 'unique-cannot-release' });
    expect(snapshot.party.instances.map((instance) => instance.id)).toEqual([
      'unique',
      'normal',
    ]);
    const released = releaseInstance(snapshot, 'normal', testGameSaveFacts());
    expect(released.ok).toBe(true);
    if (!released.ok) return;
    expect(
      released.snapshot.party.instances.map((instance) => instance.id),
    ).toEqual(['unique']);
  });
});

