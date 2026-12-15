import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  projects: [
    { name: "chromium", testIgnore: "serve.spec.ts" },
    { name: "serve", testMatch: "serve.spec.ts" },
  ],
  expect: { timeout: 15_000 },
  outputDir: "../../test-results/ha-browser",
  reporter: "list",
  use: {
    browserName: "chromium",
    // Disposable sessions must load current resources without SW activation reloads.
    serviceWorkers: "block",
    viewport: { width: 1280, height: 900 },
    locale: "en-US",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    screenshot: "only-on-failure",
    // Traces can retain the temporary authentication token in browser storage.
    trace: "off",
  },
});
