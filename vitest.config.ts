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
    // tests that build content once per case need more than the old 30s. The
    // merged M3 corpus (all field, story, and exhibit tickets) and a loaded
    // parallel-agent host push some per-case validations past two minutes, so
    // the merged-corpus ceiling is five minutes; the heaviest multi-validation
    // cases still carry larger per-test timeouts of their own.
    testTimeout: 300000,
    hookTimeout: 300000,
  },
});
