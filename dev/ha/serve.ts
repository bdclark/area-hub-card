import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, firefox, webkit } from "@playwright/test";
import {
  authenticate,
  dashboardUrl,
  readSession,
  type Session,
} from "./session.ts";
import { watchCard } from "./build.ts";

const browsers = { chromium, firefox, webkit };
export type BrowserName = keyof typeof browsers;

/** The browser the harness runner selected; Chromium unless --browser was given. */
export function selectedBrowser(
  value = process.env.HA_HARNESS_BROWSER,
): BrowserName {
  if (value === undefined || value === "") return "chromium";
  if (value in browsers) return value as BrowserName;
  throw new Error(
    `Unknown browser "${value}"; use chromium, firefox, or webkit`,
  );
}

export async function openManualSession(
  session: Session,
  browserName: BrowserName = selectedBrowser(),
) {
  const browser = await browsers[browserName].launch({
    headless: false,
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
  });
  const closed = new Promise<void>((resolve) =>
    browser.once("disconnected", () => resolve()),
  );
  try {
    const context = await browser.newContext({
      viewport: null,
      locale: "en-US",
    });
    await authenticate(context, session);
    // Routing makes refresh revalidate the watched module instead of reusing a
    // fresh HTTP cache entry. Other dashboard state stays untouched.
    await context.route("**/local/area-hub-card.js*", (route) =>
      route.continue(),
    );
    const page = await context.newPage();
    await page.goto(dashboardUrl(session));
    await page.locator("area-hub-card .primary").waitFor({ state: "visible" });
    return { browser, page, closed };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

async function main() {
  const session = readSession();
  const watcher = await watchCard(session);
  let manual: Awaited<ReturnType<typeof openManualSession>> | undefined;
  const stop = () => {
    void manual?.browser.close();
  };
  try {
    manual = await openManualSession(session);
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    process.once("SIGHUP", stop);
    console.log(`Serve ready: ${manual.page.url()}`);
    await manual.closed;
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    process.removeListener("SIGHUP", stop);
    await manual?.browser.close();
    await watcher.close();
  }
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  void main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
