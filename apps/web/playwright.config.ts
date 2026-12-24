import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, chromium } from 'playwright/test';

const webRoot = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PW_SMOKE_PORT ?? '4173');
const baseURL = `http://127.0.0.1:${port}`;

// CI installs Playwright's bundled Chromium. The local sandbox may only have a
// system Chrome; an explicit PW_CHANNEL=chrome (or PW_EXECUTABLE_PATH) selects
// it, and when the bundled binary is absent we fall back to system Chrome.
function browserLaunchOptions(): { channel?: string; executablePath?: string } {
  const executablePath = process.env.PW_EXECUTABLE_PATH;
  if (executablePath !== undefined && executablePath.length > 0) return { executablePath };
  const channel = process.env.PW_CHANNEL;
  if (channel !== undefined && channel.length > 0) return { channel };
  if (existsSync(chromium.executablePath())) return {};
  return { channel: 'chrome' };
}

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 10 * 60 * 1000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  outputDir: path.resolve(webRoot, '../../.generated/smoke-results'),
  use: {
    baseURL,
    viewport: { width: 1280, height: 900 },
    trace: 'off',
    screenshot: 'only-on-failure',
    video: 'off',
    launchOptions: browserLaunchOptions(),
  },
  webServer: {
    command: `node ./node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    cwd: webRoot,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
