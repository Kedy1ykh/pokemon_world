import { useRef, type ReactElement } from 'react';
import { useFocusTrap } from './focus';
import { UI_STRINGS } from './strings';
import type { ScreenProps } from './types';

export function TitleScreen({
  state,
  dispatch,
  active,
}: ScreenProps & { readonly active: boolean }): ReactElement {
  const containerRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(containerRef, {
    active,
    initialFocus: () =>
      playRef.current !== null && !playRef.current.disabled
        ? playRef.current
        : headingRef.current,
  });
  return (
    <section
      ref={containerRef}
      className="pw-screen pw-title"
      aria-labelledby="pw-title-heading"
      data-base-screen="title"
    >
      <h1 id="pw-title-heading" ref={headingRef} tabIndex={-1}>
        {UI_STRINGS.appName}
      </h1>
      <p className="pw-tagline">{UI_STRINGS.title.tagline}</p>
      <div className="pw-title-actions">
        <button
          ref={playRef}
          type="button"
          className="pw-primary"
          disabled={!state.slotsLoaded || state.busy}
          onClick={() => dispatch({ type: 'title.openSaveList' })}
        >
          {UI_STRINGS.title.play}
        </button>
        <button
          type="button"
          disabled
          aria-describedby="pw-settings-pending"
        >
          {UI_STRINGS.title.settings}
        </button>
      </div>
      <p id="pw-settings-pending" className="pw-hint">
        {UI_STRINGS.title.settingsPending}
      </p>
      {!state.slotsLoaded && (
        <p role="status" className="pw-hint">
          {UI_STRINGS.title.loadingSaves}
        </p>
      )}
    </section>
  );
}
