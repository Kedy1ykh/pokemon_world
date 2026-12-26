import type { Combatant } from '../battle/types';
import type {
  NewPokemonInstance,
  ProgressionContent,
} from './types';

export interface CapturedInstanceInput {
  readonly instanceId: string;
  readonly combatant: Combatant;
  readonly content: ProgressionContent;
  readonly nickname?: string | null;
}

/**
 * Turn the engine's captured target into the new instance draft committed by
 * the acquisition operation. A battle-only form is never persisted: the
 * species' base form is stored and the ability falls back to that form's
 * first standard ability when the battle form's ability does not exist there.
 */
export function createCapturedInstanceDraft(
  input: CapturedInstanceInput,
): NewPokemonInstance {
  const { combatant, content } = input;
  const form = content.forms[combatant.formKey];
  if (form === undefined) {
    throw new Error(`Unknown captured form "${combatant.formKey}".`);
  }
  const persistedFormKey =
    form.kind === 'battle' && form.battleBaseFormKey !== null
      ? form.battleBaseFormKey
      : form.key;
  const persistedForm = content.forms[persistedFormKey];
  if (persistedForm === undefined) {
    throw new Error(`Unknown persisted form "${persistedFormKey}".`);
  }
  let abilityId = combatant.abilityId;
  if (
    form.kind === 'battle' &&
    !persistedForm.abilitySlots.some((slot) => slot.abilityId === abilityId)
  ) {
    const fallback =
      persistedForm.abilitySlots.find((slot) => !slot.hidden) ??
      persistedForm.abilitySlots[0];
    if (fallback !== undefined) abilityId = fallback.abilityId;
  }
  return {
    id: input.instanceId,
    nickname: input.nickname ?? null,
    speciesId: combatant.speciesId,
    formKey: persistedFormKey,
    level: combatant.level,
    abilityId,
    nature: combatant.natureId,
    gender: combatant.gender,
    currentHp: combatant.hp,
    status: combatant.status ?? 'none',
    moves: combatant.moves.map((move) => ({
      moveId: move.moveId,
      currentPp: move.pp,
    })),
    heldItemId: combatant.heldItemId,
  };
}

