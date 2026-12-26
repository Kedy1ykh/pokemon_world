import {
  DEFAULT_AUDIO_MIX,
  type AudioMix,
  type AudioMixPatch,
} from './audio';

/**
 * Device-level settings: audio, input, accessibility, and text speed. They
 * live in IndexedDB beside the saves and are never part of a save snapshot.
 * M1 only exposes the audio mix; later menus extend the same schema.
 */
export const DEVICE_SETTINGS_SCHEMA_VERSION = 1 as const;

/** #26 text speeds; Normal is the default. */
export const DIALOGUE_TEXT_SPEEDS = ['slow', 'normal', 'fast', 'instant'] as const;
export type DialogueTextSpeed = (typeof DIALOGUE_TEXT_SPEEDS)[number];

/** #26 auto-advance cadence; off is the default and prompts always stop it. */
export const DIALOGUE_AUTO_ADVANCE = ['off', 'slow', 'normal', 'fast'] as const;
export type DialogueAutoAdvance = (typeof DIALOGUE_AUTO_ADVANCE)[number];

export interface DialogueSettings {
  readonly textSpeed: DialogueTextSpeed;
  readonly autoAdvance: DialogueAutoAdvance;
  readonly reducedMotion: boolean;
}

export interface DeviceSettings {
  readonly schemaVersion: typeof DEVICE_SETTINGS_SCHEMA_VERSION;
  readonly audio: AudioMix;
  readonly dialogue: DialogueSettings;
}

export function createDefaultDeviceSettings(): DeviceSettings {
  return {
    schemaVersion: DEVICE_SETTINGS_SCHEMA_VERSION,
    audio: { ...DEFAULT_AUDIO_MIX },
    dialogue: { textSpeed: 'normal', autoAdvance: 'off', reducedMotion: false },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function volume(value: unknown, fallback: number): number {
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
    ? value
    : fallback;
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/**
 * Read stored device settings defensively: a missing or older record falls
 * back to the accepted defaults, and only in-range values are kept. Settings
 * are not critical save data, so a damaged record must never block the title.
 */
export function normalizeDeviceSettings(input: unknown): DeviceSettings {
  const defaults = createDefaultDeviceSettings();
  if (
    !isRecord(input) ||
    input['schemaVersion'] !== DEVICE_SETTINGS_SCHEMA_VERSION
  ) {
    return defaults;
  }
  const audio = isRecord(input['audio']) ? input['audio'] : {};
  const dialogue = isRecord(input['dialogue']) ? input['dialogue'] : {};
  return {
    schemaVersion: DEVICE_SETTINGS_SCHEMA_VERSION,
    audio: {
      music: volume(audio['music'], defaults.audio.music),
      sfx: volume(audio['sfx'], defaults.audio.sfx),
      cries: volume(audio['cries'], defaults.audio.cries),
      muted:
        typeof audio['muted'] === 'boolean'
          ? audio['muted']
          : defaults.audio.muted,
    },
    dialogue: {
      textSpeed: oneOf(
        dialogue['textSpeed'],
        DIALOGUE_TEXT_SPEEDS,
        defaults.dialogue.textSpeed,
      ),
      autoAdvance: oneOf(
        dialogue['autoAdvance'],
        DIALOGUE_AUTO_ADVANCE,
        defaults.dialogue.autoAdvance,
      ),
      reducedMotion:
        typeof dialogue['reducedMotion'] === 'boolean'
          ? dialogue['reducedMotion']
          : defaults.dialogue.reducedMotion,
    },
  };
}

function clampedVolume(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

/**
 * Apply a device audio patch to the stored settings. Pure and range-safe so
 * the application handler can update state before the adapter persists it.
 */
export function updateDeviceAudio(
  settings: DeviceSettings,
  patch: AudioMixPatch,
): DeviceSettings {
  const audio = settings.audio;
  return {
    schemaVersion: DEVICE_SETTINGS_SCHEMA_VERSION,
    audio: {
      music:
        patch.music === undefined
          ? audio.music
          : clampedVolume(patch.music, audio.music),
      sfx:
        patch.sfx === undefined
          ? audio.sfx
          : clampedVolume(patch.sfx, audio.sfx),
      cries:
        patch.cries === undefined
          ? audio.cries
          : clampedVolume(patch.cries, audio.cries),
      muted: patch.muted === undefined ? audio.muted : patch.muted,
    },
    dialogue: settings.dialogue,
  };
}
