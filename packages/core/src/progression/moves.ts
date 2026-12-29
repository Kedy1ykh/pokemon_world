import { startingMoveIds } from '../save/starter';
import type {
  LearnsetEntry,
  LearnsetMethodId,
} from '../content/records/learnsets';
import type {
  PokemonInstance,
  PokemonMoveSlot,
} from '../save/records';
import type {
  ProgressionContent,
  ProgressionFormFacts,
  ProgressionLine,
} from './types';

export type MoveLearnAction =
  | { readonly kind: 'learn'; readonly forgetMoveId?: string | null }
  | { readonly kind: 'decline' };

export type MoveLearnFailure =
  | 'move-unknown'
  | 'moves-full'
  | 'forget-move-not-known';

export type MoveLearnResolution =
  | {
      readonly ok: true;
      readonly instance: PokemonInstance;
      readonly learned: boolean;
      readonly line: ProgressionLine | null;
    }
  | { readonly ok: false; readonly reason: MoveLearnFailure };

export function instanceDisplayName(
  instance: PokemonInstance,
  content: ProgressionContent,
): string {
  if (instance.nickname !== null && instance.nickname.length > 0) {
    return instance.nickname;
  }
  return (
    content.species[instance.speciesId]?.name ??
    content.forms[instance.formKey]?.key ??
    instance.speciesId
  );
}

export function moveDisplayName(
  moveId: string,
  content: ProgressionContent,
): string {
  return content.moves[moveId]?.name ?? moveId;
}

/**
 * The learnset the instance resolves against. Gender-keyed learnsets only
 * apply when the form actually overrides that gender's learnset.
 */
export function learnsetForInstance(
  form: ProgressionFormFacts,
  gender: PokemonInstance['gender'],
): readonly LearnsetEntry[] {
  if (gender === 'male' && form.maleLearnsetEntries !== undefined) {
    return form.maleLearnsetEntries;
  }
  if (gender === 'female' && form.femaleLearnsetEntries !== undefined) {
    return form.femaleLearnsetEntries;
  }
  return form.learnsetEntries;
}

/**
 * Whether the form's resolved learnset lists the move under one method. TM
 * legality reads the `machine` method, while the Move Reminder reads every
 * non-machine method, so both follow the current form after a form change.
 */
export function formLearnsetAllowsMove(
  form: ProgressionFormFacts,
  gender: PokemonInstance['gender'],
  moveId: string,
  method: LearnsetMethodId,
): boolean {
  return learnsetForInstance(form, gender).some(
    (entry) =>
      entry.moveId === moveId &&
      entry.methods[method] !== undefined &&
      entry.methods[method] !== false,
  );
}

/** Level-up moves newly offered at exactly this level, in learnset order. */
export function movesAtLevel(
  content: ProgressionContent,
  instance: PokemonInstance,
  level: number,
): string[] {
  const form = content.forms[instance.formKey];
  if (form === undefined) throw new Error(`Unknown form "${instance.formKey}".`);
  const seen = new Set<string>();
  const moveIds: string[] = [];
  for (const entry of learnsetForInstance(form, instance.gender)) {
    if (entry.methods['level-up'] !== level) continue;
    if (seen.has(entry.moveId)) continue;
    if (content.moves[entry.moveId] === undefined) {
      throw new Error(`Unknown move "${entry.moveId}" in learnset.`);
    }
    seen.add(entry.moveId);
    moveIds.push(entry.moveId);
  }
  return moveIds;
}

/** Canonical starting moves for a new instance at a level, at most four. */
export function defaultMoveSlotsForLevel(
  content: ProgressionContent,
  form: ProgressionFormFacts,
  gender: PokemonInstance['gender'],
  level: number,
): PokemonMoveSlot[] {
  return startingMoveIds(
    learnsetForInstance(form, gender),
    level,
  ).map((moveId) => {
    const move = content.moves[moveId];
    if (move === undefined) {
      throw new Error(`Unknown move "${moveId}" in learnset.`);
    }
    return { moveId, currentPp: move.pp };
  });
}

function learnedLine(
  instance: PokemonInstance,
  moveId: string,
  forgottenMoveId: string | null,
  content: ProgressionContent,
): ProgressionLine {
  const name = instanceDisplayName(instance, content);
  const move = moveDisplayName(moveId, content);
  if (forgottenMoveId === null) {
    return {
      kind: 'move-learned',
      message: `${name} learned ${move}!`,
      instanceId: instance.id,
      moveId,
    };
  }
  return {
    kind: 'move-replaced',
    message: `${name} forgot ${moveDisplayName(forgottenMoveId, content)} and learned ${move}!`,
    instanceId: instance.id,
    moveId,
    forgottenMoveId,
  };
}

/**
 * Resolve one move-learning prompt/selection. With room it auto-learns; with
 * four moves it replaces the chosen move, and `decline` changes nothing and
 * emits no line. The shared move-learning overlay, TMs, and the Move Reminder
 * all use this operation.
 */
export function resolveMoveLearn(
  instance: PokemonInstance,
  moveId: string,
  action: MoveLearnAction,
  content: ProgressionContent,
): MoveLearnResolution {
  if (action.kind === 'decline') {
    return { ok: true, instance, learned: false, line: null };
  }
  const move = content.moves[moveId];
  if (move === undefined) {
    return { ok: false, reason: 'move-unknown' };
  }
  if (instance.moves.some((slot) => slot.moveId === moveId)) {
    return { ok: true, instance, learned: false, line: null };
  }
  if (instance.moves.length < 4) {
    const updated: PokemonInstance = {
      ...instance,
      moves: [...instance.moves, { moveId, currentPp: move.pp }],
    };
    return {
      ok: true,
      instance: updated,
      learned: true,
      line: learnedLine(updated, moveId, null, content),
    };
  }
  if (action.forgetMoveId === undefined || action.forgetMoveId === null) {
    return { ok: false, reason: 'moves-full' };
  }
  const forgetIndex = instance.moves.findIndex(
    (slot) => slot.moveId === action.forgetMoveId,
  );
  if (forgetIndex < 0) {
    return { ok: false, reason: 'forget-move-not-known' };
  }
  const moves = instance.moves.map((slot) => ({ ...slot }));
  moves[forgetIndex] = { moveId, currentPp: move.pp };
  const updated: PokemonInstance = { ...instance, moves };
  return {
    ok: true,
    instance: updated,
    learned: true,
    line: learnedLine(updated, moveId, action.forgetMoveId, content),
  };
}

/**
 * The Party summary's direct forget action: removes a known move silently.
 * An unknown move leaves the instance untouched.
 */
export function forgetMove(
  instance: PokemonInstance,
  moveId: string,
): PokemonInstance {
  if (!instance.moves.some((slot) => slot.moveId === moveId)) return instance;
  return {
    ...instance,
    moves: instance.moves.filter((slot) => slot.moveId !== moveId),
  };
}

/**
 * The Party summary's move-order action: moves one known move to another
 * slot while keeping each move's current PP. Unknown moves and out-of-range
 * targets leave the instance untouched.
 */
export function reorderMove(
  instance: PokemonInstance,
  moveId: string,
  toIndex: number,
): PokemonInstance {
  const fromIndex = instance.moves.findIndex((slot) => slot.moveId === moveId);
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    toIndex >= instance.moves.length ||
    toIndex === fromIndex
  ) {
    return instance;
  }
  const moves = [...instance.moves];
  const [slot] = moves.splice(fromIndex, 1);
  if (slot === undefined) return instance;
  moves.splice(toIndex, 0, slot);
  return { ...instance, moves };
}

/**
 * Moves the current form's canonical learnset keeps available from the Move
 * Reminder: every move with a non-machine method, in learnset order. A
 * declined level-up move therefore needs no save field to stay available.
 */
export function moveReminderMoveIds(
  content: ProgressionContent,
  instance: PokemonInstance,
): string[] {
  const form = content.forms[instance.formKey];
  if (form === undefined) throw new Error(`Unknown form "${instance.formKey}".`);
  const seen = new Set<string>();
  const moveIds: string[] = [];
  for (const entry of learnsetForInstance(form, instance.gender)) {
    if (seen.has(entry.moveId)) continue;
    const reminder = Object.entries(entry.methods).some(
      ([method, value]) => method !== 'machine' && value !== false,
    );
    if (!reminder) continue;
    seen.add(entry.moveId);
    moveIds.push(entry.moveId);
  }
  return moveIds;
}

/**
 * Moves the current form's canonical learnset marks with the machine flag, in
 * learnset order. TMs teach only these moves; the same helper feeds the Bag's
 * legality checks and the reusable TM item effect.
 */
export function machineMoveIds(
  content: ProgressionContent,
  instance: PokemonInstance,
): string[] {
  const form = content.forms[instance.formKey];
  if (form === undefined) throw new Error(`Unknown form "${instance.formKey}".`);
  const seen = new Set<string>();
  const moveIds: string[] = [];
  for (const entry of learnsetForInstance(form, instance.gender)) {
    if (seen.has(entry.moveId)) continue;
    if (entry.methods.machine === undefined || entry.methods.machine === false) {
      continue;
    }
    seen.add(entry.moveId);
    moveIds.push(entry.moveId);
  }
  return moveIds;
}

/** True when the current form's learnset lists this move as a machine move. */
export function canLearnMoveByMachine(
  content: ProgressionContent,
  instance: PokemonInstance,
  moveId: string,
): boolean {
  return machineMoveIds(content, instance).includes(moveId);
}
