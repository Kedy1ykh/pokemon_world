import { asRecord, type RawRecord } from './familyRecords';

/** Whether a species is ordinary (not Legendary, Mythical, Ultra Beast, or Paradox). */
export function isOrdinarySpecies(species: RawRecord | undefined): boolean {
  if (species === undefined) return false;
  return (
    species['isLegendary'] !== true &&
    species['isMythical'] !== true &&
    species['isUltraBeast'] !== true &&
    species['isParadox'] !== true
  );
}

/**
 * Whether a trainer member may know a move. The accepted #40 review rule
 * (#17's `legal_moves()`) accepts every latest-generation learnset method —
 * level-up, machine, tutor, egg — without level-gating, so a low-level gym
 * member may carry its accepted TM or egg moves and its accepted level-up
 * moves above the gym's zone band. Moves absent from the form's canonical
 * latest-generation learnset fail. This is the one rule shared by the gym,
 * rival, League and field-lead validators.
 */
export function knownLearnsetMove(
  forms: Readonly<Record<string, RawRecord>>,
  learnsets: Readonly<Record<string, RawRecord>>,
  member: { readonly formKey: string },
  moveId: string,
): boolean {
  const form = forms[member.formKey];
  if (form === undefined) return false;
  const learnsetId =
    typeof form['learnsetId'] === 'string' ? form['learnsetId'] : member.formKey;
  const learnset = learnsets[learnsetId];
  if (learnset === undefined) return false;
  const entries = Array.isArray(learnset['entries'])
    ? (learnset['entries'] as unknown[])
    : [];
  for (const rawEntry of entries) {
    const entry = asRecord(rawEntry);
    if (entry === null || entry['moveId'] !== moveId) continue;
    const methods = asRecord(entry['methods']);
    if (methods === null) continue;
    if (
      Object.values(methods).some(
        (value) => value === true || typeof value === 'number',
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Whether a form can legally exist at a level: every level-up evolution on
 * some path into it must be available at or below that level. Non-level
 * methods are legal at any level, mirroring the accepted roster validator.
 */
export function legalAtLevel(
  evolutions: Readonly<Record<string, RawRecord>>,
  formKey: string,
  level: number,
  visited: ReadonlySet<string> = new Set(),
): boolean {
  if (visited.has(formKey)) return true;
  const nextVisited = new Set(visited);
  nextVisited.add(formKey);
  const incoming = Object.values(evolutions).filter(
    (raw) => raw['targetFormKey'] === formKey,
  );
  if (incoming.length === 0) return true;
  for (const outcome of incoming) {
    if (outcome['method'] === 'level-up') {
      const conditions = Array.isArray(outcome['conditions'])
        ? (outcome['conditions'] as unknown[])
        : [];
      const levelBlocked = conditions.some((condition) => {
        const record = asRecord(condition);
        return (
          record?.['kind'] === 'level' &&
          typeof record['level'] === 'number' &&
          record['level'] > level
        );
      });
      if (levelBlocked) continue;
    }
    const source = outcome['sourceFormKey'];
    if (
      typeof source === 'string' &&
      legalAtLevel(evolutions, source, level, nextVisited)
    ) {
      return true;
    }
  }
  return false;
}
