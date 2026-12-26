/**
 * Ability ids whose Ability cannot be suppressed or replaced (Showdown's
 * `cantsuppress` flag). Neutralizing Gas leaves these abilities running, and
 * Mummy / Lingering Aroma will not overwrite them.
 */
export const CANNOT_BE_SUPPRESSED_ABILITY_IDS: ReadonlySet<string> = new Set([
  'as-one-glastrier',
  'as-one-spectrier',
  'battle-bond',
  'comatose',
  'disguise',
  'gulp-missile',
  'ice-face',
  'multitype',
  'power-construct',
  'rks-system',
  'schooling',
  'shields-down',
  'stance-change',
  'tera-shift',
  'zen-mode',
  'zero-to-hero',
]);
