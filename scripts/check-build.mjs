import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";

const outputDirectory = "dist";
const artifact = "area-hub-card.js";
const entries = await readdir(outputDirectory, { withFileTypes: true });

if (
  entries.length !== 1 ||
  !entries[0].isFile() ||
  entries[0].name !== artifact ||
  (await stat(join(outputDirectory, artifact))).size === 0
) {
  throw new Error(
    `Expected only a nonempty ${outputDirectory}/${artifact} build artifact`,
  );
}
