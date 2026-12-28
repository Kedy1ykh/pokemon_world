import { BATTLE_STYLES, type BattleStyle } from '@pokeworld/core';
import {
  DEFAULT_AUDIO_MIX,
  type AudioMix,
  type AudioMixPatch,
} from './audio';
import {
  DEFAULT_CONTROL_BINDINGS,
  normalizeControlBindings,
  type ControlBindings,
} from './controls';

/**
 * Device-level settings: audio, dialogue presentation, accessibility,
 * tutorials, battle style, and keyboard controls. They live in IndexedDB
 * beside the saves and are never part of a save snapshot.
 */
export const DEVICE_SETTINGS_SCHEMA_VERSION = 3 as const;

/** #26 text speeds; Normal is the default. */
export const DIALOGUE_TEXT_SPEEDS = ['slow', 'normal', 'fast', 'instant'] as const;
export type DialogueTextSpeed = (typeof DIALOGUE_TEXT_SPEEDS)[number];

/** #26 auto-advance cadence; off is the default and prompts always stop it. */
export const DIALOGUE_AUTO_ADVANCE = ['off', 'slow', 'normal', 'fast'] as const;
export type DialogueAutoAdvance = (typeof DIALOGUE_AUTO_ADVANCE)[number];

/** #26 UI text sizes; 100% is the default. */
export const TEXT_SCALES = [100, 125, 150, 200] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

export interface DialogueSettings {
  readonly textSpeed: DialogueTextSpeed;
  readonly autoAdvance: DialogueAutoAdvance;
}

export interface AccessibilitySettings {
  readonly textScale: TextScale;
  readonly reducedMotion: boolean;
  readonly strongerHints: boolean;
}

export interface TutorialSettings {
  /** Global tutorial prompts toggle; on by default. */
  readonly enabled: boolean;
  /** Prompt ids dismissed individually; reset clears them. */
  readonly dismissed: readonly string[];
}

export interface BattleSettings {
  /** Shift offers to switch after an opponent faints; Set never does. */
  readonly style: BattleStyle;
}

export interface DeviceSettings {
  readonly schemaVersion: typeof DEVICE_SETTINGS_SCHEMA_VERSION;
  readonly audio: AudioMix;
  readonly dialogue: DialogueSettings;
  readonly accessibility: AccessibilitySettings;
  readonly tutorials: TutorialSettings;
  readonly battle: BattleSettings;
  readonly controls: ControlBindings;
}

export function createDefaultDeviceSettings(): DeviceSettings {
  return {
    schemaVersion: DEVICE_SETTINGS_SCHEMA_VERSION,
    audio: { ...DEFAULT_AUDIO_MIX },
    dialogue: { textSpeed: 'normal', autoAdvance: 'off' },
    accessibility: {
      textScale: 100,
      reducedMotion: false,
      strongerHints: false,
    },
    tutorials: { enabled: true, dismissed: [] },
    battle: { style: 'shift' },
    controls: DEFAULT_CONTROL_BINDINGS,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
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

function textScale(value: unknown, fallback: TextScale): TextScale {
  return typeof value === 'number' &&
    (TEXT_SCALES as readonly number[]).includes(value)
    ? (value as TextScale)
    : fallback;
}

function stringList(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  return result;
}

/**
 * Read stored device settings defensively: a missing record or an older v1
 * record falls back to the accepted defaults for fields it does not carry, and
 * only in-range values are kept. Settings are not critical save data, so a
 * damaged record must never block the title.
 */
export function normalizeDeviceSettings(input: unknown): DeviceSettings {
  const defaults = createDefaultDeviceSettings();
  if (!isRecord(input)) return defaults;
  const version = input['schemaVersion'];
  if (version !== 1 && version !== 2 && version !== DEVICE_SETTINGS_SCHEMA_VERSION) {
    return defaults;
  }
  const audio = isRecord(input['audio']) ? input['audio'] : {};
  const legacyDialogue = isRecord(input['dialogue']) ? input['dialogue'] : {};
  const accessibility = isRecord(input['accessibility'])
    ? input['accessibility']
    : {};
  const tutorials = isRecord(input['tutorials']) ? input['tutorials'] : {};
  const battle = isRecord(input['battle']) ? input['battle'] : {};
  // v1 kept reduced motion beside the dialogue speeds; v2 moves it under
  // accessibility. A v1 record's value migrates without losing the choice.
  const reducedMotionInput =
    version === 1 ? legacyDialogue['reducedMotion'] : accessibility['reducedMotion'];
  return {
    schemaVersion: DEVICE_SETTINGS_SCHEMA_VERSION,
    audio: {
      music: volume(audio['music'], defaults.audio.music),
      sfx: volume(audio['sfx'], defaults.audio.sfx),
      cries: volume(audio['cries'], defaults.audio.cries),
      muted: bool(audio['muted'], defaults.audio.muted),
    },
    dialogue: {
      textSpeed: oneOf(
        legacyDialogue['textSpeed'],
        DIALOGUE_TEXT_SPEEDS,
        defaults.dialogue.textSpeed,
      ),
      autoAdvance: oneOf(
        legacyDialogue['autoAdvance'],
        DIALOGUE_AUTO_ADVANCE,
        defaults.dialogue.autoAdvance,
      ),
    },
    accessibility: {
      textScale: textScale(
        accessibility['textScale'],
        defaults.accessibility.textScale,
      ),
      reducedMotion: bool(
        reducedMotionInput,
        defaults.accessibility.reducedMotion,
      ),
      strongerHints: bool(
        accessibility['strongerHints'],
        defaults.accessibility.strongerHints,
      ),
    },
    tutorials: {
      enabled: bool(tutorials['enabled'], defaults.tutorials.enabled),
      dismissed: stringList(tutorials['dismissed']),
    },
    battle: {
      style: oneOf(
        battle['style'],
        BATTLE_STYLES,
        defaults.battle.style,
      ),
    },
    // v1 and v2 records predate remapping; missing controls take defaults.
    controls: normalizeControlBindings(input['controls']),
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
    ...settings,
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

/** Update dialogue presentation while keeping every other section intact. */
export function updateDeviceDialogue(
  settings: DeviceSettings,
  patch: Partial<DialogueSettings>,
): DeviceSettings {
  return {
    ...settings,
    dialogue: {
      textSpeed:
        patch.textSpeed === undefined
          ? settings.dialogue.textSpeed
          : oneOf(
              patch.textSpeed,
              DIALOGUE_TEXT_SPEEDS,
              settings.dialogue.textSpeed,
            ),
      autoAdvance:
        patch.autoAdvance === undefined
          ? settings.dialogue.autoAdvance
          : oneOf(
              patch.autoAdvance,
              DIALOGUE_AUTO_ADVANCE,
              settings.dialogue.autoAdvance,
            ),
    },
  };
}

/** Update accessibility preferences while keeping every other section intact. */
export function updateDeviceAccessibility(
  settings: DeviceSettings,
  patch: Partial<AccessibilitySettings>,
): DeviceSettings {
  const accessibility = settings.accessibility;
  return {
    ...settings,
    accessibility: {
      textScale:
        patch.textScale === undefined
          ? accessibility.textScale
          : textScale(patch.textScale, accessibility.textScale),
      reducedMotion:
        patch.reducedMotion === undefined
          ? accessibility.reducedMotion
          : patch.reducedMotion,
      strongerHints:
        patch.strongerHints === undefined
          ? accessibility.strongerHints
          : patch.strongerHints,
    },
  };
}

/** Toggle tutorial prompts or update the individually dismissed prompt ids. */
export function updateDeviceTutorials(
  settings: DeviceSettings,
  patch: Partial<TutorialSettings>,
): DeviceSettings {
  return {
    ...settings,
    tutorials: {
      enabled:
        patch.enabled === undefined
          ? settings.tutorials.enabled
          : patch.enabled,
      dismissed:
        patch.dismissed === undefined
          ? settings.tutorials.dismissed
          : stringList(patch.dismissed),
    },
  };
}

/** Re-enable tutorials and forget every individually dismissed prompt. */
export function resetDeviceTutorials(settings: DeviceSettings): DeviceSettings {
  return {
    ...settings,
    tutorials: { enabled: true, dismissed: [] },
  };
}

/** Update the Shift/Set battle style while keeping every other section intact. */
export function updateDeviceBattle(
  settings: DeviceSettings,
  patch: Partial<BattleSettings>,
): DeviceSettings {
  return {
    ...settings,
    battle: {
      style:
        patch.style === undefined
          ? settings.battle.style
          : oneOf(patch.style, BATTLE_STYLES, settings.battle.style),
    },
  };
}

/** Replace the keyboard control bindings after validation/normalization. */
export function updateDeviceControls(
  settings: DeviceSettings,
  bindings: ControlBindings,
): DeviceSettings {
  return {
    ...settings,
    controls: normalizeControlBindings(bindings),
  };
}

/** Restore every remappable gameplay action to the accepted #26 defaults. */
export function resetDeviceControls(settings: DeviceSettings): DeviceSettings {
  return {
    ...settings,
    controls: DEFAULT_CONTROL_BINDINGS,
  };
}
