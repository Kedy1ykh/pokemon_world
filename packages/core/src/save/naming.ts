import { z } from 'zod';

/**
 * Player-facing names. #26 fixes the accepted shape: 1-12 characters after
 * trimming, Latin letters, digits, spaces, and basic punctuation. English
 * only, no profanity filter. The same field rules serve the optional starter
 * nickname and later renames; a blank nickname means "use the species name".
 */
export const DISPLAY_NAME_MAX_LENGTH = 12 as const;

/**
 * Latin letters, digits, spaces, and basic punctuation. Apostrophes, commas,
 * full stops, exclamation and question marks, ampersands, plus and hyphen are
 * the basic punctuation set; anything else is refused with a clear message.
 */
const displayNamePattern = /^[A-Za-z0-9 '.,!?&+-]+$/;

export const displayNameSchema = z
  .string()
  .min(1)
  .max(DISPLAY_NAME_MAX_LENGTH)
  .regex(displayNamePattern, 'Use Latin letters, digits, spaces, and basic punctuation.');

export type DisplayNameIssue = 'empty' | 'too-long' | 'invalid-character';

export type DisplayNameValidation =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly reason: DisplayNameIssue };

function checkDisplayName(trimmed: string): DisplayNameValidation {
  if (trimmed.length === 0) return { ok: false, reason: 'empty' };
  if (trimmed.length > DISPLAY_NAME_MAX_LENGTH) {
    return { ok: false, reason: 'too-long' };
  }
  if (!displayNamePattern.test(trimmed)) {
    return { ok: false, reason: 'invalid-character' };
  }
  return { ok: true, value: trimmed };
}

/** Validate a player name; leading and trailing whitespace is trimmed first. */
export function validatePlayerName(raw: string): DisplayNameValidation {
  return checkDisplayName(raw.trim());
}

/** An optional starter nickname: blank means "use the species name" (null). */
export function validateStarterNickname(
  raw: string,
): DisplayNameValidation | { readonly ok: true; readonly value: null } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: true, value: null };
  return checkDisplayName(trimmed);
}

export const DEFAULT_PLAYER_NAME = 'Player' as const;
