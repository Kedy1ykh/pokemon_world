/**
 * The accepted #25 autosave triggers. M1 adds no others; content may name one
 * of these triggers for a world event (see the field-task family), and the
 * application scheduler writes the snapshot through the same path.
 */
export const SAVE_AUTOSAVE_TRIGGERS = [
  'zone-transition',
  'battle-end',
  'healing-rest',
  'unique-acquisition',
  'evolution',
  'key-item-pickup',
  'quest-beat',
  'gym-league-milestone',
  'tab-hidden',
] as const;
export type SaveAutosaveTrigger = (typeof SAVE_AUTOSAVE_TRIGGERS)[number];

export function isSaveAutosaveTrigger(value: unknown): value is SaveAutosaveTrigger {
  return (
    typeof value === 'string' &&
    (SAVE_AUTOSAVE_TRIGGERS as readonly string[]).includes(value)
  );
}
