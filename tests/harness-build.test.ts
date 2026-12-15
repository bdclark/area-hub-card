// @vitest-environment node
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { buildCard } from "../dev/ha/build.ts";

test("concurrent harness builds stage isolated complete modules without touching dist", async () => {
  const directory = await mkdtemp(join(tmpdir(), "area-hub-build-"));
  const dist = new URL("../dist/area-hub-card.js", import.meta.url);
  const readDist = () =>
    readFile(dist).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
  const before = await readDist();
  const sessions = ["first", "second"].map((name) => ({
    buildDirectory: join(directory, name, "build"),
    resourceDirectory: join(directory, name, "www"),
  }));
  try {
    await Promise.all(sessions.map(buildCard));
    const artifacts = [];
    for (const session of sessions) {
      expect(await readdir(session.buildDirectory)).toEqual([
        "area-hub-card.js",
      ]);
      expect(await readdir(session.resourceDirectory)).toEqual([
        "area-hub-card.js",
      ]);
      const artifact = await readFile(
        join(session.resourceDirectory, "area-hub-card.js"),
        "utf8",
      );
      expect(artifact.length).toBeGreaterThan(0);
      expect(artifact).toBe(
        await readFile(
          join(session.buildDirectory, "area-hub-card.js"),
          "utf8",
        ),
      );
      artifacts.push(artifact);
    }
    expect(artifacts[0]).toBe(artifacts[1]);
    expect(await readDist()).toEqual(before);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
