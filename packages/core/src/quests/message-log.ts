/** The Message Log keeps the last 100 dialogue and system messages. */
export const MESSAGE_LOG_LIMIT = 100 as const;

export const MESSAGE_LOG_KINDS = [
  'dialogue',
  'battle',
  'progress',
  'system',
] as const;
export type MessageLogKind = (typeof MESSAGE_LOG_KINDS)[number];

export interface MessageLogEntry {
  readonly id: number;
  readonly kind: MessageLogKind;
  /** The cast name, `Battle`, `Progress`, `System`, or null for narration. */
  readonly speaker: string | null;
  readonly text: string;
}

export interface MessageLogState {
  readonly entries: readonly MessageLogEntry[];
  readonly nextId: number;
}

export function emptyMessageLog(): MessageLogState {
  return { entries: [], nextId: 1 };
}

export interface AppendMessage {
  readonly kind: MessageLogKind;
  readonly speaker?: string | null;
  readonly text: string;
}

/** Append one message, dropping the oldest entries beyond the last 100. */
export function appendMessageLog(
  state: MessageLogState,
  message: AppendMessage,
): MessageLogState {
  const entry: MessageLogEntry = {
    id: state.nextId,
    kind: message.kind,
    speaker: message.speaker ?? null,
    text: message.text,
  };
  const entries = [...state.entries, entry];
  return {
    entries: entries.slice(-MESSAGE_LOG_LIMIT),
    nextId: state.nextId + 1,
  };
}

/** The fixed label for non-dialogue message kinds. */
export function messageLogSpeakerLabel(entry: MessageLogEntry): string | null {
  if (entry.speaker !== null) return entry.speaker;
  switch (entry.kind) {
    case 'battle':
      return 'Battle';
    case 'progress':
      return 'Progress';
    case 'system':
      return 'System';
    case 'dialogue':
      return null;
  }
}
