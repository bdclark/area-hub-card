import { defineConfig } from "@playwright/test";

// Chromium is the default; Firefox and WebKit (Safari's engine) run only when
// selected with the harness's --browser option, and need their own install.
const browserProject = (name: "chromium" | "firefox" | "webkit") => ({
  name,
  testIgnore: "serve.spec.ts",
  use: { browserName: name },
});

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  projects: [
    browserProject("chromium"),
    browserProject("firefox"),
    browserProject("webkit"),
    // Launches its own browser, chosen like serve's (HA_HARNESS_BROWSER).
    { name: "serve", testMatch: "serve.spec.ts" },
  ],
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    viewport: { width: 1280, height: 900 },
    locale: "en-US",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    screenshot: "only-on-failure",
    // Traces can retain the temporary authentication token in browser storage.
    trace: "off",
  },
});
