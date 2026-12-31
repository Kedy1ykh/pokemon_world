/**
 * The closed set of contextual tutorial moments, surfaces, and prompt
 * definitions. The M2 runtime is generic; the first-hour prompt families are
 * authored in `first-hour.ts`, and tests may still exercise this contract with
 * a test-only fixture catalog.
 */
export const TUTORIAL_MOMENTS = [
  'first-control',
  'pause-hub',
  'battle',
  'catching',
  'healing',
  'field-ability',
  'evolution',
] as const;
export type TutorialMoment = (typeof TUTORIAL_MOMENTS)[number];

/** The DOM surface a prompt can be anchored to. */
export const TUTORIAL_SURFACES = [
  'overworld',
  'pause',
  'battle',
  'healing',
  'evolution',
] as const;
export type TutorialSurface = (typeof TUTORIAL_SURFACES)[number];

export type TutorialFieldTaskStage = 'site' | 'earned';

/**
 * What activated a prompt. State-derived moments need only `moment`; a
 * field-ability event also names its task and step (and whether it is the
 * task site or the earned notice) so each site-specific prompt can match it.
 * Optional keys on a prompt's trigger are wildcards.
 */
export interface TutorialTrigger {
  readonly moment: TutorialMoment;
  readonly fieldTaskStage?: TutorialFieldTaskStage;
  readonly fieldTaskId?: string;
  readonly fieldTaskStepId?: string;
  /** Optional location scope; omitted keys are wildcards. */
  readonly zone?: string;
  readonly subAreaId?: string;
}

export interface TutorialPrompt {
  readonly id: string;
  readonly trigger: TutorialTrigger;
  /** Every surface this prompt may render in, e.g. pause and overworld. */
  readonly surfaces: readonly TutorialSurface[];
  readonly title: string;
  readonly body: string;
  /**
   * Optional accept control. When present the callout offers this action
   * beside Dismiss; accepting dismisses only this prompt.
   */
  readonly accept?: { readonly label: string };
  /**
   * Extra prompt ids dismissed together with this prompt when the player
   * declines it with Dismiss. Used by the guided first catch so a declined
   * offer and its reveal-only guide disappear together in one device write.
   */
  readonly dismissAlso?: readonly string[];
}

export interface TutorialPromptCatalog {
  /** Authored prompts, in the order they should be offered. */
  readonly prompts: readonly TutorialPrompt[];
}
