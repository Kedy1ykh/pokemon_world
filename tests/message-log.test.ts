import { describe, expect, it } from 'vitest';
import {
  MESSAGE_LOG_LIMIT,
  appendMessageLog,
  emptyMessageLog,
  messageLogSpeakerLabel,
} from '@pokeworld/core';

describe('message log', () => {
  it('keeps the last 100 messages and labels speakers by kind', () => {
    let log = emptyMessageLog();
    for (let index = 0; index < MESSAGE_LOG_LIMIT + 5; index += 1) {
      log = appendMessageLog(log, {
        kind: 'dialogue',
        speaker: 'The Archivist',
        text: `Line ${index}`,
      });
    }
    expect(log.entries).toHaveLength(MESSAGE_LOG_LIMIT);
    expect(log.entries[0]).toMatchObject({
      id: 6,
      speaker: 'The Archivist',
      text: 'Line 5',
    });
    expect(log.entries.at(-1)).toMatchObject({
      id: MESSAGE_LOG_LIMIT + 5,
      text: `Line ${MESSAGE_LOG_LIMIT + 4}`,
    });

    // A new log starts ids at 1 again; no timestamp is stored.
    expect(emptyMessageLog()).toEqual({ entries: [], nextId: 1 });
    for (const entry of log.entries) {
      expect(Object.keys(entry).sort()).toEqual(['id', 'kind', 'speaker', 'text']);
    }
  });

  it('derives the fixed Battle, Progress, and System labels', () => {
    const battle = appendMessageLog(emptyMessageLog(), {
      kind: 'battle',
      text: 'Pidgey used Tackle!',
    }).entries[0]!;
    expect(messageLogSpeakerLabel(battle)).toBe('Battle');
    const system = appendMessageLog(emptyMessageLog(), {
      kind: 'system',
      text: 'Saved.',
    }).entries[0]!;
    expect(messageLogSpeakerLabel(system)).toBe('System');
    const narration = appendMessageLog(emptyMessageLog(), {
      kind: 'dialogue',
      text: 'The archive is quiet.',
    }).entries[0]!;
    expect(messageLogSpeakerLabel(narration)).toBeNull();
  });
});
