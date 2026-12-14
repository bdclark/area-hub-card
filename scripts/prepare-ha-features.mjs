import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const version = "4.11.3";
const source = `https://raw.githubusercontent.com/Nerwyn/custom-card-features/${version}/dist/custom-card-features.min.js`;
const destination = fileURLToPath(
  new URL("../dev/ha/www/custom-card-features.min.js", import.meta.url),
);

const response = await fetch(source);
if (!response.ok) {
  throw new Error(
    `Could not download Custom Features Row ${version}: HTTP ${response.status}`,
  );
}

const content = new Uint8Array(await response.arrayBuffer());
if (content.length === 0) {
  throw new Error(`Custom Features Row ${version} download was empty`);
}

await mkdir(fileURLToPath(new URL("../dev/ha/www/", import.meta.url)), {
  recursive: true,
});
await writeFile(destination, content);
console.log(`Downloaded Custom Features Row ${version} to ${destination}`);
