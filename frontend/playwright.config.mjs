import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.pw.mjs",
  // Frozen 4A measurements belong to their original code head; the legacy
  // canvas is intentionally retired from live Structure in 4B.
  testIgnore: "**/phase4a-*.pw.mjs",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 360_000,
  expect: { timeout: 20_000 },
  reporter: "list",
  outputDir: join(tmpdir(), "supply-chain-phase4a-playwright"),
  use: {
    baseURL: process.env.PHASE4_FRONTEND_URL || "http://127.0.0.1:5173",
    browserName: "chromium",
    channel: process.env.PHASE4_BROWSER_CHANNEL || "msedge",
    headless: true,
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    trace: "off",
  },
});
