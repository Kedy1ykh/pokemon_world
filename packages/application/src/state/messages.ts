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
  'error.dialogue-failed',
  'error.effect-failed',
  'notice.recovered',
  'notice.exported',
  'notice.imported',
  'notice.deleted',
  'notice.saved',
  'notice.interaction-unavailable',
] as const;

export type AppMessageCode = (typeof APP_MESSAGE_CODES)[number];

export interface AppMessage {
  readonly code: AppMessageCode;
}

export function appMessage(code: AppMessageCode): AppMessage {
  return { code };
}
