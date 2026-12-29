/**
 * UI-facing message codes. The English text lives in one string catalog in
 * the adapters package; application state only carries codes and optional
 * technical detail, keeping later localization possible.
 */
export const APP_MESSAGE_CODES = [
  'error.name-empty',
  'error.name-too-long',
  'error.name-invalid-character',
  'error.nickname-invalid',
  'error.unknown-starter',
  'error.save-failed-quota',
  'error.save-failed-unavailable',
  'error.save-failed-aborted',
  'error.save-failed-invalid',
  'error.save-failed-unknown',
  'error.load-failed',
  'error.delete-failed',
  'error.export-failed',
  'error.import-invalid',
  'error.import-failed',
  'error.storage-unavailable',
  'error.build-failed',
  'error.world-failed',
  'error.battle-failed',
  'error.dialogue-failed',
  'error.effect-failed',
  'error.menu-unavailable',
  'error.item-use-failed',
  'error.item-give-failed',
  'error.item-take-failed',
  'error.item-toss-failed',
  'error.move-forget-failed',
  'error.move-learn-failed',
  'error.move-reorder-failed',
  'error.party-failed',
  'error.pokemon-failed',
  'error.unique-release-refused',
  'error.box-name-invalid',
  'error.storage-failed',
  'error.settings-save-failed',
  'error.shop-failed',
  'error.heal-failed',
  'error.fast-travel-unavailable',
  'error.pin-limit',
  'error.pin-unavailable',
  'error.no-healing-point',
  'notice.item-used',
  'notice.form-changed',
  'notice.item-given',
  'notice.item-taken',
  'notice.item-tossed',
  'notice.move-forgotten',
  'notice.move-learned',
  'notice.move-reordered',
  'notice.party-reordered',
  'notice.pokemon-renamed',
  'notice.pokemon-released',
  'notice.box-renamed',
  'notice.storage-updated',
  'notice.recovered',
  'notice.exported',
  'notice.imported',
  'notice.deleted',
  'notice.saved',
  'notice.interaction-unavailable',
  'notice.purchased',
  'notice.sold',
  'notice.healed',
  'notice.rested',
  'notice.whiteout',
] as const;

export type AppMessageCode = (typeof APP_MESSAGE_CODES)[number];

export interface AppMessage {
  readonly code: AppMessageCode;
}

export function appMessage(code: AppMessageCode): AppMessage {
  return { code };
}
