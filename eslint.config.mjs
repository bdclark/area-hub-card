import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import prettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  {
    ignores: [
      "dist/**",
      "coverage/**",
      "dev/ha/www/**",
      ".venv/**",
      "test-results/**",
      "playwright-report/**",
    ],
  },
  {
    files: ["**/*.{js,mjs,ts}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
  },
  {
    files: ["src/**/*.ts", "tests/**/*.ts", "e2e/**/*.ts", "dev/ha/*.ts"],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: [
      "*.{js,mjs,ts}",
      "scripts/**/*.{js,mjs,ts}",
      "e2e/**/*.ts",
      "dev/ha/*.ts",
    ],
    languageOptions: {
      globals: globals.node,
    },
  },
  prettier,
]);
