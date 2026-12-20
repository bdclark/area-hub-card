// Copies the built card into a Home Assistant config checkout's www folder so
// it can be tried on a real dashboard before release.
//
// Register ONE dashboard resource (type "module") pointing at the loader:
//   /local/area-hub-card/loader.js
// The loader imports the card with a fresh query string on every page load, so
// Home Assistant's long-lived /local caching never serves a stale build and the
// resource never needs editing again. Remove it before installing via HACS.
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const artifact = "area-hub-card.js";
const configDirectory = resolve(
  process.env.HA_CONFIG_DIR ?? "../home-assistant-config/config",
);
const targetDirectory = join(configDirectory, "www", "area-hub-card");

if (!process.argv.includes("--no-build")) {
  execFileSync("npm", ["run", "build"], { stdio: "inherit" });
}

await mkdir(targetDirectory, { recursive: true });
await copyFile(join("dist", artifact), join(targetDirectory, artifact));
await writeFile(
  join(targetDirectory, "loader.js"),
  `import(\`./${artifact}?v=\${Date.now()}\`);\n`,
);

console.log(`Deployed ${artifact} to ${targetDirectory}`);
console.log("Resource URL: /local/area-hub-card/loader.js (type: module)");
