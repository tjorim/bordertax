import { redact } from "@tanstack/redact/vite";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import tailwindcss from "@tailwindcss/vite";
import reactPlugin from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite-plus";
import { themeInitPlugin } from "./scripts/theme-init.ts";

export default defineConfig(({ command }) => ({
  // `vp lint` and `vp fmt` read these two blocks. They ignore `oxlint.config.ts` and `.oxfmtrc.json`.
  lint: {
    plugins: ["react"],
    jsPlugins: ["@shadcn/lint"],
    ignorePatterns: ["dist/**", "build/**", "coverage/**", "node_modules/**", "src/paraglide/**"],
    rules: {
      "shadcn/no-arbitrary-values": "error",
      "shadcn/no-raw-colors": "error",
      "shadcn/no-inline-styles": "error",
      "shadcn/no-unknown-classes": "error",
    },
  },
  fmt: {
    ignorePatterns: ["**/node_modules", "**/dist", "**/build", "**/coverage"],
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "src"),
    },
  },
  plugins: [
    themeInitPlugin(),
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./src/paraglide",
      // Dev and build share outdir, so both write real files: Paraglide's virtual modules
      // only resolve in the process that wrote them. Dev groups messages because one module
      // per message makes page loads several times slower.
      outputStructure: "message-modules",
      messageModuleSize: command === "serve" ? 100 : 1,
      strategy: ["localStorage", "preferredLanguage", "baseLocale"],
      routeStrategies: [
        {
          match: "/reference/:path(.*)?",
          strategy: ["url", "localStorage", "preferredLanguage", "baseLocale"],
        },
        {
          match: "/naslagwerk/:path(.*)?",
          strategy: ["url", "localStorage", "preferredLanguage", "baseLocale"],
        },
      ],
      urlPatterns: [
        {
          pattern: "/",
          localized: [
            ["en", "/"],
            ["nl", "/"],
          ],
        },
        {
          pattern: "/reference/salary-split",
          localized: [
            ["en", "/reference/salary-split"],
            ["nl", "/naslagwerk/salary-split"],
          ],
        },
        {
          pattern: "/reference/pension",
          localized: [
            ["en", "/reference/pension"],
            ["nl", "/naslagwerk/pensioen"],
          ],
        },
        {
          pattern: "/reference",
          localized: [
            ["en", "/reference"],
            ["nl", "/naslagwerk"],
          ],
        },
        {
          pattern: "/:path(.*)?",
          localized: [
            ["en", "/:path(.*)?"],
            ["nl", "/:path(.*)?"],
          ],
        },
      ],
    }),
    redact({
      preset: "full",
      environments: ["client"],
      // Client-only mount; no Activity boundaries or Fragment DOM refs are used.
      features: { hydration: false, activity: false, fragmentRefs: false },
    }),
    reactPlugin(),
    tailwindcss(),
  ],
  css: {
    transformer: "lightningcss",
  },
  build: {
    cssMinify: "lightningcss",
    minify: "terser",
    terserOptions: {
      compress: {
        drop_console: true,
        drop_debugger: true,
      },
    },
    rollupOptions: {
      output: {
        chunkFileNames: "assets/js/[name]-[hash].js",
        entryFileNames: "assets/js/[name]-[hash].js",
        assetFileNames: "assets/[ext]/[name]-[hash].[ext]",
        manualChunks(id) {
          // Match the React runtime packages exactly. A substring match also pulls in
          // every package with "react" in its name (charts, table, router, icons),
          // which would keep lazily loaded views in the initial vendor chunk.
          if (
            /[\\/]node_modules[\\/](?:react|react-dom|scheduler|@tanstack[\\/]redact)[\\/]/.test(id)
          ) {
            return "vendor-react";
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    open: true,
  },
}));
