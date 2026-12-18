import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Transform browser-oriented JSON and extensionless imports for real renderer tests.
    server: { deps: { inline: ["ha-nunjucks", "ts-py-datetime"] } },
    include: ["tests/**/*.test.ts"],
    setupFiles: ["./tests/setup.ts"],
  },
});
