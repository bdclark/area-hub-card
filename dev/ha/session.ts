import { readFileSync } from "node:fs";
import type { BrowserContext } from "@playwright/test";

export interface Session {
  url: string;
  token: string;
  dashboard: string;
  area: string;
  lab: string;
  resourceDirectory: string;
  buildDirectory: string;
  editorConfig: Record<string, unknown>;
}

export function readSession(): Session {
  const file = process.env.HA_HARNESS_SESSION;
  if (!file)
    throw new Error("Run through npm run test:e2e or npm run ha:serve");
  const value: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (
    typeof value !== "object" ||
    value === null ||
    ![
      "url",
      "token",
      "dashboard",
      "area",
      "lab",
      "resourceDirectory",
      "buildDirectory",
    ].every(
      (key) => typeof (value as Record<string, unknown>)[key] === "string",
    )
  )
    throw new Error("Invalid HA harness session descriptor");
  if (
    !("editorConfig" in value) ||
    typeof value.editorConfig !== "object" ||
    value.editorConfig === null
  )
    throw new Error("Missing editor dashboard configuration");
  return value as Session;
}

export async function authenticate(
  context: BrowserContext,
  session: Session,
  disableTransitions = false,
): Promise<void> {
  await context.addInitScript(
    ({ url, token, disableTransitions }) => {
      if (location.origin !== new URL(url).origin) return;
      // HA's transition helper reads this preference on startup. Only automated
      // navigation disables transitions; interactive sessions keep normal behavior.
      if (disableTransitions)
        localStorage.setItem("disableViewTransition", "true");
      localStorage.setItem(
        "hassTokens",
        JSON.stringify({
          access_token: token,
          token_type: "Bearer",
          refresh_token: null,
          expires_in: 3600,
          expires: Date.now() + 3_600_000,
          hassUrl: url,
          clientId: `${url}/`,
        }),
      );
    },
    { url: session.url, token: session.token, disableTransitions },
  );
}

export function dashboardUrl(session: Session): string {
  return `${session.url}/${session.dashboard}/editor?edit=1`;
}
