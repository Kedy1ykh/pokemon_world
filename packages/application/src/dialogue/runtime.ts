import {
  selectDialogueVariant,
  startDialogueCursor,
  type Condition,
  type DialogueScript,
  type DialogueCursor,
  type Statement,
  type StageAction,
} from '@pokeworld/core';
import type { DialogueConditionHolds } from '@pokeworld/core';

export interface StartedDialogue {
  readonly variantIndex: number;
  readonly variantId: string | null;
  readonly statements: readonly Statement[];
  readonly cursor: DialogueCursor;
  readonly stageActions: readonly StageAction[];
}

/** Resolve a script's applicable variant and position its first box. */
export function startDialogueScript(
  script: DialogueScript,
  conditionHolds: DialogueConditionHolds,
): StartedDialogue {
  const selection = selectDialogueVariant(script, conditionHolds);
  const started = startDialogueCursor(
    selection.variantIndex,
    selection.variant.statements,
  );
  return {
    variantIndex: selection.variantIndex,
    variantId: selection.variant.id ?? null,
    statements: selection.variant.statements,
    cursor: started.cursor,
    stageActions: started.stageActions,
  };
}

/** The distinct speakers a selected variant references. */
export function scriptSpeakerIds(script: DialogueScript): readonly string[] {
  const ids = new Set<string>();
  for (const variant of script.variants) {
    for (const statement of variant.statements) {
      if (statement.kind === 'line' && statement.speakerId !== undefined) {
        ids.add(statement.speakerId);
      }
      if (statement.kind === 'stage') {
        for (const action of statement.actions) {
          if ('enter' in action) ids.add(action.enter);
          if ('leave' in action) ids.add(action.leave);
          if ('move' in action) ids.add(action.move.actor);
        }
      }
    }
  }
  return [...ids].sort();
}

/** Speaker ids referenced only by the selected variant (the one that runs). */
export function statementSpeakerIds(
  statements: readonly Statement[],
): readonly string[] {
  const ids = new Set<string>();
  for (const statement of statements) {
    if (statement.kind === 'line' && statement.speakerId !== undefined) {
      ids.add(statement.speakerId);
    }
    if (statement.kind === 'stage') {
      for (const action of statement.actions) {
        if ('enter' in action) ids.add(action.enter);
        if ('leave' in action) ids.add(action.leave);
        if ('move' in action) ids.add(action.move.actor);
      }
    }
  }
  return [...ids].sort();
}

export type { Condition };
