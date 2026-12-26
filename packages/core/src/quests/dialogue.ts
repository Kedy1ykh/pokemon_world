import type {
  Condition,
  DialogueScript,
  DialogueVariant,
  Statement,
} from '../content/records/quests';

export type LineStatement = Extract<Statement, { kind: 'line' }>;
export type PromptStatement = Extract<Statement, { kind: 'prompt' }>;
export type StageStatement = Extract<Statement, { kind: 'stage' }>;
export type StageAction = StageStatement['actions'][number];

/** The first condition-selected variant, or the final unconditional default. */
export interface DialogueVariantSelection {
  readonly variantIndex: number;
  readonly variant: DialogueVariant;
}

export type DialogueConditionHolds = (condition: Condition) => boolean;

/**
 * Ordered selection: the first variant whose condition holds wins, and the
 * last variant is the unconditional default the content validator requires.
 */
export function selectDialogueVariant(
  script: DialogueScript,
  conditionHolds: DialogueConditionHolds,
): DialogueVariantSelection {
  for (let index = 0; index < script.variants.length; index += 1) {
    const variant = script.variants[index]!;
    if (variant.condition === undefined || conditionHolds(variant.condition)) {
      return { variantIndex: index, variant };
    }
  }
  throw new Error(
    `Dialogue script "${script.id}" has no applicable variant; an unconditional default is required.`,
  );
}

export type DialogueActiveStatement = LineStatement | PromptStatement;

/**
 * The cursor points at the active line or prompt. `index === statements.length`
 * is the end of the variant. Stage statements are never active: advancing
 * through them returns their actions so a scene can apply the staging.
 */
export interface DialogueCursor {
  readonly variantIndex: number;
  readonly statements: readonly Statement[];
  readonly index: number;
}

export interface DialogueCursorStep {
  readonly cursor: DialogueCursor;
  readonly stageActions: readonly StageAction[];
}

function moveCursor(
  variantIndex: number,
  statements: readonly Statement[],
  from: number,
): DialogueCursorStep {
  const stageActions: StageAction[] = [];
  let index = from;
  while (index < statements.length && statements[index]!.kind === 'stage') {
    const statement = statements[index]!;
    if (statement.kind === 'stage') {
      stageActions.push(...statement.actions);
    }
    index += 1;
  }
  return {
    cursor: { variantIndex, statements, index },
    stageActions,
  };
}

/** Begin a selected variant, applying any leading staging before its first box. */
export function startDialogueCursor(
  variantIndex: number,
  statements: readonly Statement[],
): DialogueCursorStep {
  return moveCursor(variantIndex, statements, 0);
}

/** Confirm a line (or answer a prompt) and move to the next active statement. */
export function advanceDialogueCursor(cursor: DialogueCursor): DialogueCursorStep {
  return moveCursor(cursor.variantIndex, cursor.statements, cursor.index + 1);
}

export function activeDialogueStatement(
  cursor: DialogueCursor,
): DialogueActiveStatement | null {
  const statement = cursor.statements[cursor.index];
  if (statement === undefined) return null;
  return statement.kind === 'stage' ? null : statement;
}

export function isDialogueComplete(cursor: DialogueCursor): boolean {
  return cursor.index >= cursor.statements.length;
}
