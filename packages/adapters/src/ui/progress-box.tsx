import type { ReactElement } from 'react';
import type { AppCommand, AppState } from '@pokeworld/application';
import { UI_STRINGS } from './strings';
import { SystemBox } from './system-box';

export interface ProgressBoxProps {
  readonly state: AppState;
  readonly dispatch: (command: AppCommand) => void;
}

/**
 * Post-battle result lines in the bottom GBA system box. The battle closes
 * first; the queued evolution check starts only after these lines clear.
 */
export function ProgressBox({
  state,
  dispatch,
}: ProgressBoxProps): ReactElement | null {
  const box = state.progressBox;
  if (box === null) return null;
  return (
    <SystemBox
      state={state}
      lines={box.lines}
      index={box.index}
      label={UI_STRINGS.evolution.refusalLabel}
      kind="progress"
      className="pw-progress-box"
      onAdvance={() => dispatch({ type: 'progress.advance' })}
    />
  );
}
