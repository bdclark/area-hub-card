import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build, type Rolldown } from "vite";
import type { Session } from "./session.ts";

export async function watchCard(session: Session) {
  // Build away from dist and /local so partial writes cannot affect either
  // another build or HA. Only complete, successful bundles are published.
  const watcher = (await build({
    build: { outDir: session.buildDirectory, watch: {}, emptyOutDir: true },
    plugins: [
      {
        name: "stage-ha-resource",
        async writeBundle(_options, bundle) {
          const artifact = bundle["area-hub-card.js"];
          if (!artifact || artifact.type !== "chunk" || !artifact.code)
            throw new Error("Watch build did not produce the card module");
          await mkdir(session.resourceDirectory, { recursive: true });
          const destination = join(
            session.resourceDirectory,
            "area-hub-card.js",
          );
          await writeFile(`${destination}.next`, artifact.code);
          await rename(`${destination}.next`, destination);
          console.log("Card rebuilt; refresh the dashboard to load it.");
        },
      },
    ],
  })) as Rolldown.RolldownWatcher;
  try {
    await new Promise<void>((resolve, reject) => {
      const ready = (event: Rolldown.RolldownWatcherEvent) => {
        if (event.code === "END") {
          watcher.off("event", ready);
          resolve();
        }
        if (event.code === "ERROR") {
          watcher.off("event", ready);
          reject(event.error);
        }
      };
      watcher.on("event", ready);
    });
    return watcher;
  } catch (error) {
    await watcher.close();
    throw error;
  }
}
