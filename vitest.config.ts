import { paraglideVitePlugin } from "@inlang/paraglide-js";
import reactPlugin from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

// Vitest gets a copy of its own: it empties the directory it compiles to, which broke a type check, build or browser test
// that used `src/paraglide` at the same time or after it.
const paraglideTestDir = resolve(import.meta.dirname, ".vitest/paraglide");

export default defineConfig({
  plugins: [
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any -- paraglide plugin types don't match vitest's plugin type
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: paraglideTestDir,
      strategy: ["localStorage", "preferredLanguage", "baseLocale"],
    }) as any,
    reactPlugin(),
  ],
  resolve: {
    alias: [
      // Most of `src` imports the translations with a relative path; both forms must reach the same copy.
      { find: /^(?:@|\.{1,2}(?:\/\.\.)*)\/paraglide(\/|$)/, replacement: `${paraglideTestDir}$1` },
      { find: "@", replacement: resolve(import.meta.dirname, "src") },
    ],
  },
  test: {
    environment: "happy-dom",
    globals: true,
    setupFiles: ["./tests/test-setup.ts"],
    exclude: ["**/node_modules/**", "**/dist/**", "e2e/**"],
    coverage: {
      provider: "v8",
      include: ["src/**"],
      exclude: ["src/paraglide/**", "src/main.tsx", "src/assets/**", "src/tax/types.ts"],
    },
  },
});
