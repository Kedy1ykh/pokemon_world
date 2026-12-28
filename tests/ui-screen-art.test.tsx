// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup } from '@testing-library/react';
import { UI_SCREEN_ART_KEYS } from '@pokeworld/application';
import { testMenuCatalog } from './support/menu-catalog';
import { renderUiApp } from './support/ui-harness';

afterEach(cleanup);

describe('M2 27-screen interface art (#125)', () => {
  it('publishes every screen-art URL as a per-screen CSS custom property', async () => {
    const screenArt = Object.fromEntries(
      UI_SCREEN_ART_KEYS.map((key) => [
        key,
        `/art/t0/ui/screen-${key}.png`,
      ]),
    );
    const harness = await renderUiApp({
      menu: { ...testMenuCatalog(), screenArt },
    });
    const main = harness.container.querySelector('main');
    expect(main).not.toBeNull();
    expect(main!.getAttribute('data-ui-art')).toBe('t0');
    for (const key of UI_SCREEN_ART_KEYS) {
      expect(
        main!.style.getPropertyValue(`--pw-screen-${key}-url`),
        key,
      ).toContain(`/art/t0/ui/screen-${key}.png`);
    }
  });
});
