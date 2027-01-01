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
    // the merged M3 corpus (Deepreach stories #194 plus the concurrently
    // merged zones) pushes full content builds past the old 120s budget under
    // parallel agents. Keep the per-test overrides for the heaviest builds and
    // raise the defaults for the rest.
    testTimeout: 360_000,
    hookTimeout: 360_000,
  },
});
