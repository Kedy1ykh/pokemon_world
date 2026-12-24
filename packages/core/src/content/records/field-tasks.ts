import { z } from 'zod';
import { SAVE_AUTOSAVE_TRIGGERS } from '../../save/autosave-triggers';
import {
  fieldAbilityIdSchema,
  flagIdSchema,
  objectIdSchema,
  scriptIdSchema,
  subAreaIdSchema,
  zoneIdSchema,
} from './quests';

export const FIELD_TASKS_FAMILY_ID = 'field-tasks' as const;
export const FIELD_TASK_SCHEMA_VERSION = 1 as const;

const kebabId = z.string().regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case id');

/**
 * One step of a field task. The step is bound to a world object and the
 * completion flag it sets; the interaction that triggers it carries the
 * shared effects and the `world.field-task` handler reads this record for the
 * script and the accepted autosave trigger.
 */
export const fieldTaskStepSchema = z.strictObject({
  id: kebabId,
  title: z.string().min(1),
  zoneId: zoneIdSchema,
  subAreaId: subAreaIdSchema,
  objectId: objectIdSchema,
  /** The world flag that records this step's completion. */
  flag: flagIdSchema,
  /** Present when the step completes the task's field ability. */
  grantsFieldAbility: fieldAbilityIdSchema.optional(),
  scriptId: scriptIdSchema.optional(),
  /** The accepted #25 trigger emitted when the step commits. */
  autosaveTrigger: z.enum(SAVE_AUTOSAVE_TRIGGERS).optional(),
});
export type FieldTaskStep = z.infer<typeof fieldTaskStepSchema>;

export const fieldTaskRecordSchema = z
  .strictObject({
    id: kebabId,
    name: z.string().min(1),
    description: z.string().min(1),
    zoneId: zoneIdSchema,
    /** The permanent field ability the finished task grants. */
    fieldAbility: fieldAbilityIdSchema,
    steps: z.array(fieldTaskStepSchema).min(1),
  })
  .superRefine((task, context) => {
    const stepIds = new Set<string>();
    const objects = new Set<string>();
    task.steps.forEach((step, index) => {
      if (stepIds.has(step.id)) {
        context.addIssue({
          code: 'custom',
          path: ['steps', index, 'id'],
          message: `Field task "${task.id}" repeats step id "${step.id}".`,
        });
      }
      stepIds.add(step.id);
      const objectKey = `${step.zoneId}/${step.subAreaId}/${step.objectId}`;
      if (objects.has(objectKey)) {
        context.addIssue({
          code: 'custom',
          path: ['steps', index, 'objectId'],
          message: `Field task "${task.id}" binds object "${objectKey}" more than once.`,
        });
      }
      objects.add(objectKey);
      if (step.zoneId !== task.zoneId) {
        context.addIssue({
          code: 'custom',
          path: ['steps', index, 'zoneId'],
          message: `Field task "${task.id}" step "${step.id}" must stay in the task's zone.`,
        });
      }
      if (step.flag === undefined || !step.flag.startsWith('world.')) {
        context.addIssue({
          code: 'custom',
          path: ['steps', index, 'flag'],
          message: `Field task "${task.id}" step "${step.id}" must use a world flag.`,
        });
      }
    });
    const grants = task.steps.filter(
      (step) => step.grantsFieldAbility === task.fieldAbility,
    );
    if (grants.length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['steps'],
        message: `Field task "${task.id}" must grant its field ability "${task.fieldAbility}" at a step.`,
      });
    }
  });
export type FieldTaskRecord = z.infer<typeof fieldTaskRecordSchema>;
