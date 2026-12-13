import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  build: {
    target: "es2022",
    lib: {
      entry: "src/area-hub-card.ts",
      formats: ["es"],
      fileName: () => "area-hub-card.js",
    },
    rolldownOptions: {
      output: {
        codeSplitting: false,
      },
    },
  },
  preview: {
    host: "0.0.0.0",
    port: 4000,
    strictPort: true,
    cors: true,
  },
});
