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
  outputDir: process.env.PHASE4_PLAYWRIGHT_OUTPUT || join(tmpdir(), "supply-chain-phase4-playwright"),
  ...(process.env.PHASE4_FIXTURE_CI === "1" || process.env.PHASE4_LIVE_TEST_SERVER === "1" ? {
    webServer: [
      ...(process.env.PHASE4C_MANAGE_BACKEND === "1" ? [{ command: "python -m uvicorn src.api.app:app --host 127.0.0.1 --port 8000", cwd: "..", url: "http://127.0.0.1:8000/api/v1/health/detailed", reuseExistingServer: false, timeout: 90_000, env: { NEWS_POLLER_ENABLED: "false" } }] : []),
      {
      command: process.env.PHASE4_FIXTURE_CI === "1" ? "npm run preview -- --host 127.0.0.1 --port 5173 --strictPort" : "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
      url: "http://127.0.0.1:5173", reuseExistingServer: false, timeout: 60_000,
      env: { VITE_DATA_MODE: "live" },
    }],
  } : {}),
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
