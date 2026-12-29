/**
 * The 27-screen T0 interface art set (#125). Each key names one delivered
 * `ui:screen-<key>` entry that the UI resolves into a per-screen CSS custom
 * property (`--pw-screen-<key>-url`). Keys follow the actual rendered
 * surfaces so App and the stylesheet stay data-driven.
 */
export const UI_SCREEN_ART_KEYS = [
  'title',
  'save-list',
  'name-entry',
  'starter-select',
  'intro',
  'pause',
  'party',
  'pokedex',
  'bag',
  'storage',
  'map',
  'journal',
  'shop',
  'healing',
  'battle',
  'dialogue',
  'message-log',
  'save-menu',
  'settings',
  'download-all-content',
  'credits',
  'certificate',
  'recovery',
  'tutorial',
  'evolution-confirm',
  'move-learning',
  'evolution',
] as const;
export type UiScreenArtKey = (typeof UI_SCREEN_ART_KEYS)[number];

export function uiScreenArtAssetId(key: UiScreenArtKey): string {
  return `ui:screen-${key}`;
}
