import { createHash } from "node:crypto";

import { defineConfig, devices } from "@playwright/test";

// Every checkout has its own port (20000-29999, the same on each run), so a run never tests another worktree's app and
// worktrees can run browser tests side by side. PLAYWRIGHT_PORT overrides it.
const checkout = createHash("sha256")
  .update(import.meta.dirname)
  .digest()
  .readUInt32BE(0);
const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 20_000 + (checkout % 10_000));
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;

// CI has just built the app; elsewhere build first, so a run never tests an old `dist/`.
const preview = `pnpm preview --port ${PORT} --strictPort --no-open`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Stop repeated matrix failures early on PRs; main/manual runs retain full diagnostics.
  maxFailures: process.env.CI && process.env.GITHUB_EVENT_NAME === "pull_request" ? 3 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
    launchOptions: { executablePath },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: process.env.CI ? preview : `pnpm build && ${preview}`,
    url: `http://localhost:${PORT}`,
    timeout: 120_000,
  },
});
