import type {
  AccessibilitySettings,
  BattleSettings,
  TutorialSettings,
} from '../device-settings';
import type { ControlBindings } from '../controls';
import type { AppState } from '../state/app-state';

/** Read-only views of the device settings that runtime surfaces consume. */
export function selectAccessibilitySettings(
  state: AppState,
): AccessibilitySettings {
  return state.deviceSettings.accessibility;
}

export function selectBattleSettings(state: AppState): BattleSettings {
  return state.deviceSettings.battle;
}

export function selectControlBindings(state: AppState): ControlBindings {
  return state.deviceSettings.controls;
}

export function selectTutorialSettings(state: AppState): TutorialSettings {
  return state.deviceSettings.tutorials;
}
