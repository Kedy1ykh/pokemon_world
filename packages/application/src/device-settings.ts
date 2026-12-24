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

export interface DeviceSettings {
  readonly schemaVersion: typeof DEVICE_SETTINGS_SCHEMA_VERSION;
  readonly audio: AudioMix;
}

export function createDefaultDeviceSettings(): DeviceSettings {
  return {
    schemaVersion: DEVICE_SETTINGS_SCHEMA_VERSION,
    audio: { ...DEFAULT_AUDIO_MIX },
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
  };
}
