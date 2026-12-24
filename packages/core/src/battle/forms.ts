import type {
  FormAbilitySlot,
  FormBaseStats,
  FormRuntimeRecord,
  TypeId,
} from '../content';
import type { BattleGender } from './types';

type FormLookup = Readonly<Record<string, FormRuntimeRecord>>;

export interface ResolvedFormFacts {
  types: TypeId[];
  baseStats: FormBaseStats;
  abilitySlots: FormAbilitySlot[];
  weightKg: number;
}

/** Applies the canonical gender-keyed form overrides for battle facts. */
export function formFactsForGender(
  form: FormRuntimeRecord,
  gender: BattleGender,
): ResolvedFormFacts {
  const override =
    gender === 'genderless' ? undefined : form.genderOverrides?.[gender];
  return {
    types: [...(override?.types ?? form.types)],
    baseStats: override?.baseStats ?? form.baseStats,
    abilitySlots: override?.abilitySlots ?? form.abilitySlots,
    weightKg: form.weightKg,
  };
}

export function formBaseKey(
  forms: FormLookup,
  formKey: string,
): string | null {
  const form = forms[formKey];
  if (form === undefined) return null;
  if (form.design.kind === 'battle' && form.design.battleForm !== undefined) {
    return form.design.battleForm.baseFormKey;
  }
  return formKey;
}

/**
 * All forms reachable in battle from the current form: the base form itself
 * plus every admitted battle form whose base form matches it. Forms whose
 * design kind is battle but which are for another base form are excluded.
 */
export function battleFormCandidates(
  forms: FormLookup,
  currentFormKey: string,
): string[] {
  const baseKey = formBaseKey(forms, currentFormKey);
  if (baseKey === null) return [];
  const candidates = new Set<string>([baseKey]);
  const keys = Object.keys(forms).sort();
  for (const key of keys) {
    const form = forms[key]!;
    if (form.design.kind !== 'battle') continue;
    if (form.design.battleForm?.baseFormKey !== baseKey) continue;
    candidates.add(key);
  }
  return [...candidates].sort();
}

export function isReachableBattleForm(
  forms: FormLookup,
  currentFormKey: string,
  targetFormKey: string,
): boolean {
  return battleFormCandidates(forms, currentFormKey).includes(targetFormKey);
}
