import { mkdir, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build, type InlineConfig, type Rolldown } from "vite";
import type { Session } from "./session.ts";

type BuildPaths = Pick<Session, "buildDirectory" | "resourceDirectory">;

function configuration(session: BuildPaths): InlineConfig {
  // Build away from dist and /local so partial writes cannot affect either
  // another build or HA. Only complete, successful bundles are published.
  return {
    build: { outDir: session.buildDirectory, emptyOutDir: true },
    plugins: [
      {
        name: "stage-ha-resource",
        async writeBundle(_options, bundle) {
          const artifact = bundle["area-hub-card.js"];
          if (
            Object.keys(bundle).length !== 1 ||
            !artifact ||
            artifact.type !== "chunk" ||
            !artifact.code
          )
            throw new Error(
              "Expected exactly one nonempty area-hub-card.js module",
            );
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
  };
}

export async function buildCard(session: BuildPaths): Promise<void> {
  await build(configuration(session));
}

export async function watchCard(session: BuildPaths) {
  const options = configuration(session);
  const watcher = (await build({
    ...options,
    build: { ...options.build, watch: {} },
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

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const [buildDirectory, resourceDirectory] = process.argv.slice(2);
  if (!buildDirectory || !resourceDirectory)
    throw new Error("Expected private build and resource directories");
  void buildCard({ buildDirectory, resourceDirectory }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
