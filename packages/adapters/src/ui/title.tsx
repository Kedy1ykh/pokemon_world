import { useRef, type ReactElement } from 'react';
import { useFocusTrap } from './focus';
import { UI_STRINGS, menuReasonText } from './strings';
import type { ScreenProps } from './types';

export function TitleScreen({
  state,
  dispatch,
  active,
}: ScreenProps & { readonly active: boolean }): ReactElement {
  const containerRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  const settingsRef = useRef<HTMLButtonElement>(null);
  const downloadRef = useRef<HTMLButtonElement>(null);
  const creditsRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(containerRef, {
    active,
    initialFocus: () => {
      if (state.menuReturnFocus === 'settings') {
        return settingsRef.current ?? headingRef.current;
      }
      if (state.menuReturnFocus === 'credits') {
        return creditsRef.current ?? headingRef.current;
      }
      if (state.menuReturnFocus === 'download-all-content') {
        return downloadRef.current ?? headingRef.current;
      }
      return playRef.current !== null && !playRef.current.disabled
        ? playRef.current
        : headingRef.current;
    },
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
          aria-describedby={
            !state.slotsLoaded
              ? 'pw-title-loading'
              : state.busy
                ? 'pw-title-busy'
                : undefined
          }
          onClick={() => dispatch({ type: 'title.openSaveList' })}
        >
          {UI_STRINGS.title.play}
        </button>
        <button
          ref={settingsRef}
          type="button"
          disabled={state.busy}
          aria-describedby={state.busy ? 'pw-title-busy' : undefined}
          onClick={() =>
            dispatch({ type: 'menu.openScreen', screen: 'settings' })
          }
        >
          {UI_STRINGS.title.settings}
        </button>
        <button
          ref={downloadRef}
          type="button"
          disabled={state.busy}
          aria-describedby={state.busy ? 'pw-title-busy' : undefined}
          onClick={() =>
            dispatch({
              type: 'menu.openScreen',
              screen: 'download-all-content',
            })
          }
        >
          {UI_STRINGS.title.download}
        </button>
        <button
          ref={creditsRef}
          type="button"
          disabled={state.busy}
          aria-describedby={state.busy ? 'pw-title-busy' : undefined}
          onClick={() =>
            dispatch({ type: 'menu.openScreen', screen: 'credits' })
          }
        >
          {UI_STRINGS.title.credits}
        </button>
      </div>
      {!state.slotsLoaded && (
        <p id="pw-title-loading" role="status" className="pw-hint">
          {UI_STRINGS.title.loadingSaves}
        </p>
      )}
      {state.busy && (
        <p id="pw-title-busy" role="status" className="pw-hint">
          {menuReasonText('busy')}
        </p>
      )}
    </section>
  );
}
