import {
  activeDialogueStatement,
  messageLogSpeakerLabel,
  type MessageLogEntry,
} from '@pokeworld/core';
import {
  DIALOGUE_AUTO_ADVANCE,
  DIALOGUE_TEXT_SPEEDS,
  type DialogueSettings,
} from '../device-settings';
import type { AppState } from '../state/app-state';
import type { MessageLogRuntimeState } from '../state/dialogue';

export interface DialoguePromptView {
  readonly prompt: string;
  readonly options: readonly { readonly label: string }[];
}

export interface DialogueView {
  readonly scriptId: string;
  readonly variantIndex: number;
  readonly variantId: string | null;
  readonly statementIndex: number;
  readonly kind: 'line' | 'prompt';
  readonly speakerId: string | null;
  readonly speakerLabel: string | null;
  readonly lines: readonly string[];
  readonly text: string;
  readonly prompt: DialoguePromptView | null;
  readonly paused: boolean;
}

export function selectDialogueView(state: AppState): DialogueView | null {
  const dialogue = state.dialogue;
  if (dialogue === null) return null;
  const statement = activeDialogueStatement(dialogue.cursor);
  if (statement === null) return null;
  if (statement.kind === 'line') {
    const speakerId = statement.speakerId ?? null;
    const speakerLabel =
      speakerId === null
        ? null
        : dialogue.castNames[speakerId] ?? speakerId;
    return {
      scriptId: dialogue.scriptId,
      variantIndex: dialogue.variantIndex,
      variantId: dialogue.variantId,
      statementIndex: dialogue.cursor.index,
      kind: 'line',
      speakerId,
      speakerLabel,
      lines: statement.text.split('\n'),
      text: statement.text,
      prompt: null,
      paused: state.messageLog.open,
    };
  }
  return {
    scriptId: dialogue.scriptId,
    variantIndex: dialogue.variantIndex,
    variantId: dialogue.variantId,
    statementIndex: dialogue.cursor.index,
    kind: 'prompt',
    speakerId: null,
    speakerLabel: null,
    lines: [statement.prompt],
    text: statement.prompt,
    prompt: {
      prompt: statement.prompt,
      options: statement.options.map((option) => ({ label: option.label })),
    },
    paused: state.messageLog.open,
  };
}

export interface MessageLogView {
  readonly open: boolean;
  readonly entries: readonly (MessageLogEntry & {
    readonly label: string | null;
  })[];
}

export function selectMessageLog(state: AppState): MessageLogView {
  return {
    open: state.messageLog.open,
    entries: state.messageLog.entries.map((entry) => ({
      ...entry,
      label: messageLogSpeakerLabel(entry),
    })),
  };
}

export function selectMessageLogState(
  state: AppState,
): MessageLogRuntimeState {
  return state.messageLog;
}

export function selectDialogueSettings(state: AppState): DialogueSettings {
  return state.deviceSettings.dialogue;
}

export function selectDialogueClock(
  settings: DialogueSettings,
): {
  readonly textSpeed: (typeof DIALOGUE_TEXT_SPEEDS)[number];
  readonly autoAdvance: (typeof DIALOGUE_AUTO_ADVANCE)[number];
  readonly reducedMotion: boolean;
} {
  return {
    textSpeed: settings.textSpeed,
    autoAdvance: settings.autoAdvance,
    reducedMotion: settings.reducedMotion,
  };
}
