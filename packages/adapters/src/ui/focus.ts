import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled]):not([tabindex="-1"])',
  '[href]:not([tabindex="-1"])',
  'input:not([disabled]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  'summary:not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export interface FocusTrapOptions {
  /** While false (an overlay is on top), the container neither traps nor reacts. */
  readonly active?: boolean;
  readonly onEscape?: () => void;
  readonly initialFocus?: () => HTMLElement | null;
}

function focusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter(
    (element) =>
      element.getAttribute('aria-hidden') !== 'true' &&
      element.getAttribute('aria-disabled') !== 'true',
  );
}

type FocusTrapLayer = object;

const focusTrapLayers: FocusTrapLayer[] = [];

function isTopLayer(layer: FocusTrapLayer): boolean {
  return focusTrapLayers[focusTrapLayers.length - 1] === layer;
}

/**
 * Focus management for the DOM overlays:
 * - focus starts on the requested element (or the first focusable element);
 * - Tab / Shift+Tab cycle inside the container;
 * - Escape calls the one-level-back handler;
 * - unmounting restores focus to the element that opened the overlay.
 *
 * Inactive containers (a save list under an open dialog) stop trapping so the
 * dialog owns keyboard focus, and do not steal focus back when they reactivate.
 *
 * Active traps form a stack: an action tray or confirmation inside a menu is
 * its own layer, so Tab and Escape belong to the innermost surface. Escape
 * unwinds exactly that layer without closing the menu beneath it.
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  options: FocusTrapOptions = {},
): void {
  const active = options.active ?? true;
  const onEscapeRef = useRef(options.onEscape);
  onEscapeRef.current = options.onEscape;
  const initialFocusRef = useRef(options.initialFocus);
  initialFocusRef.current = options.initialFocus;
  const hasFocused = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return () => {
      if (previous !== null && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [containerRef]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null || !active) return;
    const layer: FocusTrapLayer = {};
    focusTrapLayers.push(layer);
    if (!hasFocused.current) {
      hasFocused.current = true;
      const requested = initialFocusRef.current?.();
      const target = requested ?? focusableElements(container)[0] ?? container;
      if (target === container && !container.hasAttribute('tabindex')) {
        container.setAttribute('tabindex', '-1');
      }
      target.focus({ preventScroll: true });
    } else {
      // A closing dialog restores focus to its opener when it is still in the
      // DOM; if the opener was removed (a slot is now empty), or focus was
      // otherwise lost, bring focus back to this surface's initial target.
      const current = document.activeElement;
      if (current === null || !container.contains(current)) {
        const fallback =
          initialFocusRef.current?.() ??
          focusableElements(container)[0] ??
          container;
        if (fallback === container && !container.hasAttribute('tabindex')) {
          container.setAttribute('tabindex', '-1');
        }
        fallback.focus({ preventScroll: true });
      }
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && onEscapeRef.current !== undefined) {
        if (!isTopLayer(layer)) return;
        event.preventDefault();
        event.stopPropagation();
        onEscapeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !isTopLayer(layer)) return;
      const items = focusableElements(container);
      if (items.length === 0) {
        event.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const current = document.activeElement;
      if (event.shiftKey) {
        if (current === first || !container.contains(current)) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (current === last || !container.contains(current)) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const index = focusTrapLayers.lastIndexOf(layer);
      if (index >= 0) focusTrapLayers.splice(index, 1);
    };
  }, [active, containerRef]);

  // A re-render can remove the focused control without the overlay closing
  // (for example, the Delete button becomes New Game once a slot is empty).
  // Re-anchor focus on the active surface whenever focus is lost.
  useEffect(() => {
    if (!active || !hasFocused.current) return;
    const container = containerRef.current;
    if (container === null) return;
    const current = document.activeElement;
    if (current !== null && container.contains(current)) return;
    const fallback =
      initialFocusRef.current?.() ??
      focusableElements(container)[0] ??
      container;
    if (fallback === container && !container.hasAttribute('tabindex')) {
      container.setAttribute('tabindex', '-1');
    }
    fallback.focus({ preventScroll: true });
  });
}
