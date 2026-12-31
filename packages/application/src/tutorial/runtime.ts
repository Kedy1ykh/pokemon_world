import {
  INPUT_ACTIONS,
  controlKeyLabel,
  type ControlBindings,
  type InputAction,
} from '../controls';
import { selectOverworldFreeControl } from '../selectors/world';
import type { AppState } from '../state/app-state';
import type {
  TutorialPrompt,
  TutorialPromptCatalog,
  TutorialSurface,
  TutorialTrigger,
} from './catalog';

export interface TutorialSelectionOptions {
  /** Only prompts whose surfaces include this one are eligible to render. */
  readonly surface?: TutorialSurface;
  /** True when the player currently holds at least one Ball in the Bag. */
  readonly holdingBall?: boolean;
}

const ACTION_TOKENS = new Set<string>(INPUT_ACTIONS);
const UNBOUND_LABEL = 'Unbound';

/**
 * Resolve `{action}` tokens to the action's current primary key label. The
 * catalog is authored with tokens and resolved at selection time, so a remap
 * changes the next callout without regenerating the catalog. Unknown tokens
 * are left untouched; authored content is validated to use only actions.
 */
function resolveActionTokens(
  text: string,
  controls: ControlBindings,
): string {
  return text.replace(/\{([a-z-]+)\}/g, (whole, token: string) => {
    if (!ACTION_TOKENS.has(token)) return whole;
    const binding = controls[token as InputAction];
    return controlKeyLabel(binding.primary) ?? UNBOUND_LABEL;
  });
}

function resolvePromptText(
  prompt: TutorialPrompt,
  controls: ControlBindings,
): TutorialPrompt {
  return {
    ...prompt,
    title: resolveActionTokens(prompt.title, controls),
    body: resolveActionTokens(prompt.body, controls),
  };
}

function derivedTriggers(
  state: AppState,
  options: Pick<TutorialSelectionOptions, 'holdingBall'>,
): readonly TutorialTrigger[] {
  const triggers: TutorialTrigger[] = [];
  const freeControl = selectOverworldFreeControl(state);
  if (freeControl && state.world !== null) {
    triggers.push({
      moment: 'first-control',
      zone: state.world.zoneId,
      subAreaId: state.world.subAreaId,
    });
  }
  // The pause-hub family also queues an event trigger when a save succeeds,
  // covering the first autosave before the player opens the pause hub.
  if (state.screen === 'pause') {
    triggers.push({ moment: 'pause-hub' });
  }
  if (state.battle !== null) {
    triggers.push({ moment: 'battle' });
    if (state.battle.kind === 'wild' && options.holdingBall === true) {
      triggers.push({ moment: 'catching' });
    }
  }
  if (state.screen === 'healing' || state.service?.kind === 'healing') {
    triggers.push({ moment: 'healing' });
  }
  if (state.evolution !== null || state.pendingEvolution !== null) {
    triggers.push({ moment: 'evolution' });
  }
  return triggers;
}

/**
 * The tutorial triggers the app is currently in. State-derived triggers are
 * live only while their relevant control or menu is available. Gameplay
 * events (the field-ability task sites and save moments) queue until the
 * player has free overworld control again, so a callout never covers a
 * blocking dialogue.
 */
export function activeTutorialTriggers(
  state: AppState,
  options: Pick<TutorialSelectionOptions, 'holdingBall'> = {},
): readonly TutorialTrigger[] {
  const triggers = [...derivedTriggers(state, options)];
  if (selectOverworldFreeControl(state)) triggers.push(...state.tutorialTriggers);
  return triggers;
}

function matchesTrigger(
  wanted: TutorialTrigger,
  active: TutorialTrigger,
): boolean {
  if (wanted.moment !== active.moment) return false;
  if (
    wanted.fieldTaskStage !== undefined &&
    wanted.fieldTaskStage !== active.fieldTaskStage
  ) {
    return false;
  }
  if (
    wanted.fieldTaskId !== undefined &&
    wanted.fieldTaskId !== active.fieldTaskId
  ) {
    return false;
  }
  if (
    wanted.fieldTaskStepId !== undefined &&
    wanted.fieldTaskStepId !== active.fieldTaskStepId
  ) {
    return false;
  }
  if (wanted.zone !== undefined && wanted.zone !== active.zone) return false;
  if (
    wanted.subAreaId !== undefined &&
    wanted.subAreaId !== active.subAreaId
  ) {
    return false;
  }
  return true;
}

/**
 * Pick the one callout to show. A prompt is eligible only while tutorials are
 * enabled, its trigger is active, it has not been dismissed individually, and
 * it lists the surface being rendered. Catalog order is the order prompts are
 * offered.
 */
export function selectTutorialPrompt(
  state: AppState,
  catalog: TutorialPromptCatalog,
  options: TutorialSelectionOptions = {},
): TutorialPrompt | null {
  const { enabled, dismissed } = state.deviceSettings.tutorials;
  if (!enabled) return null;
  const dismissedIds = new Set(dismissed);
  const triggers = activeTutorialTriggers(state, options);
  if (triggers.length === 0) return null;
  for (const prompt of catalog.prompts) {
    if (dismissedIds.has(prompt.id)) continue;
    if (
      options.surface !== undefined &&
      !prompt.surfaces.includes(options.surface)
    ) {
      continue;
    }
    if (
      !triggers.some((trigger) => matchesTrigger(prompt.trigger, trigger))
    ) {
      continue;
    }
    return resolvePromptText(prompt, state.deviceSettings.controls);
  }
  return null;
}
