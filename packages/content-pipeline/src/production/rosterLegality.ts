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
