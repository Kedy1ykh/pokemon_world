import type { ReactElement } from 'react';
import {
  selectTutorialPrompt,
  type AppCommand,
  type AppState,
  type TutorialPromptCatalog,
  type TutorialSurface,
} from '@pokeworld/application';
import { UI_STRINGS } from './strings';

export interface TutorialCalloutProps {
  readonly state: AppState;
  readonly dispatch: (command: AppCommand) => void;
  /** Authored prompt definitions; absent or empty means no callouts. */
  readonly catalog: TutorialPromptCatalog | undefined;
  /** The surface this callout is rendered in; only its prompts can appear. */
  readonly surface: TutorialSurface;
  /** True while the Bag holds at least one Ball (catching moment only). */
  readonly holdingBall?: boolean;
}

/**
 * One contextual, non-blocking tutorial callout. It renders inside the
 * relevant focus-trapped surface, so its Dismiss button stays keyboard
 * reachable without a second focus trap. Dismissal and the global skip live
 * in the device-level settings; nothing is written to a save.
 */
export function TutorialCallout({
  state,
  dispatch,
  catalog,
  surface,
  holdingBall,
}: TutorialCalloutProps): ReactElement | null {
  if (catalog === undefined) return null;
  const prompt = selectTutorialPrompt(state, catalog, {
    surface,
    ...(holdingBall === undefined ? {} : { holdingBall }),
  });
  if (prompt === null) return null;
  return (
    <aside
      className="pw-tutorial"
      role="note"
      aria-label={UI_STRINGS.tutorial.label}
      aria-live="polite"
      data-tutorial-id={prompt.id}
      data-tutorial-moment={prompt.trigger.moment}
      data-tutorial-anchor={surface}
    >
      <h2 className="pw-tutorial-title">{prompt.title}</h2>
      <p className="pw-tutorial-body">{prompt.body}</p>
      {prompt.accept !== undefined && (
        <button
          type="button"
          className="pw-tutorial-accept"
          aria-label={UI_STRINGS.tutorial.acceptNamed(
            prompt.accept.label,
            prompt.title,
          )}
          onClick={(event) => {
            event.stopPropagation();
            dispatch({ type: 'tutorial.dismiss', promptId: prompt.id });
          }}
        >
          {prompt.accept.label}
        </button>
      )}
      <button
        type="button"
        className="pw-tutorial-dismiss"
        aria-label={UI_STRINGS.tutorial.dismissNamed(prompt.title)}
        onClick={(event) => {
          event.stopPropagation();
          dispatch({
            type: 'tutorial.dismiss',
            promptId: prompt.id,
            ...(prompt.dismissAlso === undefined
              ? {}
              : { alsoPromptIds: prompt.dismissAlso }),
          });
        }}
      >
        {UI_STRINGS.tutorial.dismiss}
      </button>
    </aside>
  );
}
