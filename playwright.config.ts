import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

/**
 * Browser smoke tests against a production build with the built-in mock content, so they need no CMS.
 * The munitions scene loads the real 3D package from public/local. WebGL runs in software in headless
 * Chromium, which is slow (a first scene load takes about a minute on a GitHub runner), hence the generous
 * timeouts and a modest desktop viewport: software rendering cost grows with the pixels.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 30_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Software WebGL is CPU-bound: more scenes at once only make each one too slow to load.
  workers: 2,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 720 },
      },
    },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npx vite build --mode mock && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
