import { defineConfig } from 'vitest/config';

export default defineConfig({
  // No React plugin dependency: Vitest 5 transforms `.tsx` with the automatic
  // JSX runtime, which is enough for the adapter's DOM overlays and the RTL
  // tests. UI tests opt into jsdom with a per-file
  // `@vitest-environment jsdom` docblock; the rest stay headless.
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    environment: 'node',
    // The vendored art corpus (#161) makes a full content build copy ~86 MB;
    // tests that build content once per case need more than the old 30s.
    testTimeout: 120000,
    hookTimeout: 120000,
  },
});
