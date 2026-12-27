import { replaceSaveBody } from '../save/mutate';
import { validateNickname, validatePlayerName } from '../save/naming';
import {
  PARTY_LIMIT,
  type StorageBox,
} from '../save/sections/party';
import type {
  PokemonInstance,
  SaveContentFacts,
} from '../save/records';
import type { SaveSnapshot } from '../save/snapshot';

export const DEFAULT_STORAGE_BOX_ID = 'box-1' as const;

export type StorageFailure =
  | 'instance-not-found'
  | 'instance-id-exists'
  | 'party-full'
  | 'box-not-found'
  | 'box-id-exists'
  | 'invalid-index'
  | 'unique-cannot-release'
  | 'invalid-name';

export type StorageResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshot }
  | { readonly ok: false; readonly reason: StorageFailure };

export type PlacementResult =
  | {
      readonly ok: true;
      readonly snapshot: SaveSnapshot;
      readonly placement: 'party' | 'storage';
      readonly boxId?: string;
    }
  | { readonly ok: false; readonly reason: StorageFailure };

export type InstanceLocation =
  | { readonly area: 'party'; readonly index: number }
  | {
      readonly area: 'storage';
      readonly boxId: string;
      readonly index: number;
    };

function updateSnapshot(
  snapshot: SaveSnapshot,
  changes: {
    readonly party?: SaveSnapshot['party'];
    readonly boxes?: SaveSnapshot['boxes'];
  },
): SaveSnapshot {
  return replaceSaveBody(snapshot, changes);
}

function cloneBoxes(boxes: readonly StorageBox[]): StorageBox[] {
  return boxes.map((box) => ({
    ...box,
    instances: [...box.instances],
  }));
}

export function findInstanceLocation(
  snapshot: SaveSnapshot,
  instanceId: string,
): InstanceLocation | null {
  const partyIndex = snapshot.party.instances.findIndex(
    (instance) => instance.id === instanceId,
  );
  if (partyIndex >= 0) return { area: 'party', index: partyIndex };
  for (const box of snapshot.boxes.boxes) {
    const index = box.instances.findIndex(
      (instance) => instance.id === instanceId,
    );
    if (index >= 0) {
      return { area: 'storage', boxId: box.id, index };
    }
  }
  return null;
}

export function findInstance(
  snapshot: SaveSnapshot,
  instanceId: string,
): PokemonInstance | null {
  const location = findInstanceLocation(snapshot, instanceId);
  if (location === null) return null;
  if (location.area === 'party') {
    return snapshot.party.instances[location.index] ?? null;
  }
  const box = snapshot.boxes.boxes.find(
    (entry) => entry.id === location.boxId,
  );
  return box?.instances[location.index] ?? null;
}

export function allOwnedInstances(
  snapshot: SaveSnapshot,
): readonly PokemonInstance[] {
  return [
    ...snapshot.party.instances,
    ...snapshot.boxes.boxes.flatMap((box) => box.instances),
  ];
}

function boxNameFor(id: string, fallbackIndex: number): string {
  const match = /^box-(\d+)$/.exec(id);
  return match === null ? `Box ${fallbackIndex}` : `Box ${match[1]}`;
}

function nextBoxId(boxes: readonly StorageBox[]): string {
  const ids = new Set(boxes.map((box) => box.id));
  let index = 1;
  while (ids.has(`box-${index}`)) index += 1;
  return `box-${index}`;
}

export function createStorageBox(
  snapshot: SaveSnapshot,
  options: { readonly id?: string; readonly name?: string } = {},
): StorageResult {
  const boxes = cloneBoxes(snapshot.boxes.boxes);
  if (
    options.id !== undefined &&
    boxes.some((box) => box.id === options.id)
  ) {
    return { ok: false, reason: 'box-id-exists' };
  }
  const id = options.id ?? nextBoxId(boxes);
  const name =
    options.name ?? boxNameFor(id, boxes.length + 1);
  boxes.push({ id, name, instances: [] });
  return {
    ok: true,
    snapshot: updateSnapshot(snapshot, { boxes: { boxes } }),
  };
}

function ensureBoxFor(
  boxes: StorageBox[],
  requestedId: string | undefined,
): { readonly id: string } {
  if (boxes.length === 0) {
    const id = requestedId ?? DEFAULT_STORAGE_BOX_ID;
    boxes.push({ id, name: boxNameFor(id, 1), instances: [] });
    return { id };
  }
  if (requestedId === undefined) {
    return { id: boxes[0]!.id };
  }
  const existing = boxes.find((box) => box.id === requestedId);
  if (existing !== undefined) return { id: existing.id };
  boxes.push({
    id: requestedId,
    name: boxNameFor(requestedId, boxes.length + 1),
    instances: [],
  });
  return { id: requestedId };
}

export function depositInstance(
  snapshot: SaveSnapshot,
  instanceId: string,
  options: { readonly boxId?: string } = {},
): StorageResult {
  const partyIndex = snapshot.party.instances.findIndex(
    (instance) => instance.id === instanceId,
  );
  if (partyIndex < 0) return { ok: false, reason: 'instance-not-found' };
  const party = snapshot.party.instances.filter(
    (instance) => instance.id !== instanceId,
  );
  const moved = snapshot.party.instances[partyIndex]!;
  const boxes = cloneBoxes(snapshot.boxes.boxes);
  const { id: boxId } = ensureBoxFor(boxes, options.boxId);
  const box = boxes.find((entry) => entry.id === boxId)!;
  box.instances.push(moved);
  return {
    ok: true,
    snapshot: updateSnapshot(snapshot, {
      party: { instances: party },
      boxes: { boxes },
    }),
  };
}

export function withdrawInstance(
  snapshot: SaveSnapshot,
  instanceId: string,
  options: { readonly partyIndex?: number } = {},
): StorageResult {
  const location = findInstanceLocation(snapshot, instanceId);
  if (location === null) return { ok: false, reason: 'instance-not-found' };
  if (location.area !== 'storage') {
    return { ok: false, reason: 'instance-not-found' };
  }
  if (snapshot.party.instances.length >= PARTY_LIMIT) {
    return { ok: false, reason: 'party-full' };
  }
  const boxes = cloneBoxes(snapshot.boxes.boxes);
  const box = boxes.find((entry) => entry.id === location.boxId)!;
  const [moved] = box.instances.splice(location.index, 1);
  if (moved === undefined) return { ok: false, reason: 'instance-not-found' };
  const party = [...snapshot.party.instances];
  const requestedIndex = options.partyIndex;
  if (
    requestedIndex !== undefined &&
    (!Number.isInteger(requestedIndex) ||
      requestedIndex < 0 ||
      requestedIndex > party.length)
  ) {
    return { ok: false, reason: 'invalid-index' };
  }
  party.splice(requestedIndex ?? party.length, 0, moved);
  return {
    ok: true,
    snapshot: updateSnapshot(snapshot, {
      party: { instances: party },
      boxes: { boxes },
    }),
  };
}

function validIndex(index: number, length: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < length;
}

export function moveWithinParty(
  snapshot: SaveSnapshot,
  fromIndex: number,
  toIndex: number,
): StorageResult {
  const instances = [...snapshot.party.instances];
  if (
    !validIndex(fromIndex, instances.length) ||
    !validIndex(toIndex, instances.length)
  ) {
    return { ok: false, reason: 'invalid-index' };
  }
  if (fromIndex === toIndex) {
    return { ok: true, snapshot };
  }
  const [moved] = instances.splice(fromIndex, 1);
  instances.splice(toIndex, 0, moved!);
  return {
    ok: true,
    snapshot: updateSnapshot(snapshot, {
      party: { instances },
    }),
  };
}

export function moveWithinStorage(
  snapshot: SaveSnapshot,
  boxId: string,
  fromIndex: number,
  toIndex: number,
): StorageResult {
  const boxes = cloneBoxes(snapshot.boxes.boxes);
  const box = boxes.find((entry) => entry.id === boxId);
  if (box === undefined) return { ok: false, reason: 'box-not-found' };
  if (
    !validIndex(fromIndex, box.instances.length) ||
    !validIndex(toIndex, box.instances.length)
  ) {
    return { ok: false, reason: 'invalid-index' };
  }
  if (fromIndex === toIndex) return { ok: true, snapshot };
  const [moved] = box.instances.splice(fromIndex, 1);
  box.instances.splice(toIndex, 0, moved!);
  return {
    ok: true,
    snapshot: updateSnapshot(snapshot, { boxes: { boxes } }),
  };
}

export function moveBetweenBoxes(
  snapshot: SaveSnapshot,
  fromBoxId: string,
  fromIndex: number,
  toBoxId: string,
  toIndex?: number,
): StorageResult {
  if (fromBoxId === toBoxId) {
    if (toIndex === undefined) {
      return { ok: false, reason: 'invalid-index' };
    }
    return moveWithinStorage(snapshot, fromBoxId, fromIndex, toIndex);
  }
  const boxes = cloneBoxes(snapshot.boxes.boxes);
  const fromBox = boxes.find((entry) => entry.id === fromBoxId);
  const toBox = boxes.find((entry) => entry.id === toBoxId);
  if (fromBox === undefined || toBox === undefined) {
    return { ok: false, reason: 'box-not-found' };
  }
  if (!validIndex(fromIndex, fromBox.instances.length)) {
    return { ok: false, reason: 'invalid-index' };
  }
  const targetIndex = toIndex ?? toBox.instances.length;
  if (
    !Number.isInteger(targetIndex) ||
    targetIndex < 0 ||
    targetIndex > toBox.instances.length
  ) {
    return { ok: false, reason: 'invalid-index' };
  }
  const [moved] = fromBox.instances.splice(fromIndex, 1);
  toBox.instances.splice(targetIndex, 0, moved!);
  return {
    ok: true,
    snapshot: updateSnapshot(snapshot, { boxes: { boxes } }),
  };
}

export function replaceInstance(
  snapshot: SaveSnapshot,
  updated: PokemonInstance,
): StorageResult {
  const location = findInstanceLocation(snapshot, updated.id);
  if (location === null) return { ok: false, reason: 'instance-not-found' };
  if (location.area === 'party') {
    const instances = [...snapshot.party.instances];
    instances[location.index] = updated;
    return {
      ok: true,
      snapshot: updateSnapshot(snapshot, {
        party: { instances },
      }),
    };
  }
  const boxes = cloneBoxes(snapshot.boxes.boxes);
  const box = boxes.find((entry) => entry.id === location.boxId)!;
  box.instances[location.index] = updated;
  return {
    ok: true,
    snapshot: updateSnapshot(snapshot, { boxes: { boxes } }),
  };
}

/**
 * A Legendary/Mythical instance, or the descendant survivor that owns its
 * unique-slot ledger chain, is protected from release.
 */
export function isUniqueOwnedInstance(
  snapshot: SaveSnapshot,
  instance: PokemonInstance,
  facts: SaveContentFacts,
): boolean {
  return (
    facts.uniqueSpeciesIds.includes(instance.speciesId) ||
    snapshot.uniqueSlots.some(
      (slot) =>
        slot.state === 'acquired' && slot.ownerInstanceId === instance.id,
    )
  );
}

/**
 * Rename one owned instance from Party or Storage. A blank nickname clears it
 * and restores the species name; the shared display-name rules apply.
 */
export function renameInstance(
  snapshot: SaveSnapshot,
  instanceId: string,
  rawName: string,
): StorageResult {
  const instance = findInstance(snapshot, instanceId);
  if (instance === null) return { ok: false, reason: 'instance-not-found' };
  const validation = validateNickname(rawName);
  if (!validation.ok) return { ok: false, reason: 'invalid-name' };
  return replaceInstance(snapshot, {
    ...instance,
    nickname: validation.value,
  });
}

/** Rename one Storage box; the shared display-name rules apply. */
export function renameStorageBox(
  snapshot: SaveSnapshot,
  boxId: string,
  rawName: string,
): StorageResult {
  const validation = validatePlayerName(rawName);
  if (!validation.ok) return { ok: false, reason: 'invalid-name' };
  const boxes = cloneBoxes(snapshot.boxes.boxes);
  const box = boxes.find((entry) => entry.id === boxId);
  if (box === undefined) return { ok: false, reason: 'box-not-found' };
  box.name = validation.value;
  return {
    ok: true,
    snapshot: updateSnapshot(snapshot, { boxes: { boxes } }),
  };
}

/**
 * Release is allowed only for non-unique species that own no unique slot. A
 * Legendary/Mythical instance, or the descendant survivor that owns its
 * ledger chain, can never be released.
 */
export function releaseInstance(
  snapshot: SaveSnapshot,
  instanceId: string,
  facts: SaveContentFacts,
): StorageResult {
  const location = findInstanceLocation(snapshot, instanceId);
  if (location === null) return { ok: false, reason: 'instance-not-found' };
  const instance = findInstance(snapshot, instanceId)!;
  if (isUniqueOwnedInstance(snapshot, instance, facts)) {
    return { ok: false, reason: 'unique-cannot-release' };
  }
  if (location.area === 'party') {
    return {
      ok: true,
      snapshot: updateSnapshot(snapshot, {
        party: {
          instances: snapshot.party.instances.filter(
            (entry) => entry.id !== instanceId,
          ),
        },
      }),
    };
  }
  const boxes = cloneBoxes(snapshot.boxes.boxes);
  const box = boxes.find((entry) => entry.id === location.boxId)!;
  box.instances.splice(location.index, 1);
  return {
    ok: true,
    snapshot: updateSnapshot(snapshot, { boxes: { boxes } }),
  };
}

/**
 * Put a newly committed instance into the first free party slot, otherwise
 * Storage. A full party sends the catch to Storage; Storage is unlimited.
 */
export function placeNewInstance(
  snapshot: SaveSnapshot,
  instance: PokemonInstance,
  options: { readonly boxId?: string } = {},
): PlacementResult {
  if (findInstanceLocation(snapshot, instance.id) !== null) {
    return { ok: false, reason: 'instance-id-exists' };
  }
  if (snapshot.party.instances.length < PARTY_LIMIT) {
    return {
      ok: true,
      snapshot: updateSnapshot(snapshot, {
        party: {
          instances: [...snapshot.party.instances, instance],
        },
      }),
      placement: 'party',
    };
  }
  const boxes = cloneBoxes(snapshot.boxes.boxes);
  const { id: boxId } = ensureBoxFor(boxes, options.boxId);
  const box = boxes.find((entry) => entry.id === boxId)!;
  box.instances.push(instance);
  return {
    ok: true,
    snapshot: updateSnapshot(snapshot, { boxes: { boxes } }),
    placement: 'storage',
    boxId,
  };
}
