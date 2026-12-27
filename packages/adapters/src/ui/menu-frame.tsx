import { useRef, type ReactElement, type ReactNode } from 'react';
import type { AppCommand } from '@pokeworld/application';
import { useFocusTrap } from './focus';
import { UI_STRINGS } from './strings';

export interface MenuFrameProps {
  readonly screen: string;
  readonly heading: string;
  readonly dispatch: (command: AppCommand) => void;
  /** Override the default one-level menu.back action. */
  readonly onBack?: () => void;
  /** Focus the control that opened this screen when Back returns to it. */
  readonly initialFocus?: () => HTMLElement | null;
  readonly children: ReactNode;
}

/**
 * One focus-trapped full-screen menu overlay above the canvas. Escape always
 * unwinds exactly one level through the application's menu stack; the world
 * stays mounted underneath because menu screens are overlays, not routes.
 */
export function MenuFrame({
  screen,
  heading,
  dispatch,
  onBack,
  initialFocus,
  children,
}: MenuFrameProps): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const goBack = (): void => {
    if (onBack === undefined) dispatch({ type: 'menu.back' });
    else onBack();
  };
  useFocusTrap(containerRef, {
    onEscape: goBack,
    initialFocus: () => initialFocus?.() ?? headingRef.current,
  });
  const headingId = `pw-menu-heading-${screen}`;
  return (
    <div className="pw-overlay" data-overlay={screen}>
      <div
        ref={containerRef}
        className="pw-menu"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
      >
        <div className="pw-menu-header">
          <h1 id={headingId} ref={headingRef} tabIndex={-1}>
            {heading}
          </h1>
          <button
            type="button"
            className="pw-menu-back"
            onClick={goBack}
          >
            {UI_STRINGS.back}
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
