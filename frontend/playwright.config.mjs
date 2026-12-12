import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

const frontendUrl=process.env.PHASE4_FRONTEND_URL||"http://127.0.0.1:5173";
const backendUrl=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000";
function localPort(raw){
  const url=new URL(raw);
  if(url.protocol!=="http:"||url.hostname!=="127.0.0.1"||!url.port||url.pathname!=="/"||url.search||url.hash||url.username||url.password)throw new Error("Managed test servers require explicit loopback HTTP ports.");
  return url.port;
}
const managed=process.env.PHASE4_FIXTURE_CI==="1"||process.env.PHASE4_LIVE_TEST_SERVER==="1";
const frontendPort=managed?localPort(frontendUrl):"5173";
const backendPort=managed&&process.env.PHASE4C_MANAGE_BACKEND==="1"?localPort(backendUrl):"8000";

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
      ...(process.env.PHASE4C_MANAGE_BACKEND === "1" ? [{ command: "python -m uvicorn src.api.app:app --host 127.0.0.1 --port "+backendPort, cwd: "..", url: backendUrl+"/api/v1/health/detailed", reuseExistingServer: false, timeout: 90_000, env: { NEWS_POLLER_ENABLED: "false" } }] : []),
      {
      command: (process.env.PHASE4_FIXTURE_CI === "1" || process.env.PHASE4_PRODUCTION_PREVIEW === "1") ? "npm run preview -- --host 127.0.0.1 --port "+frontendPort+" --strictPort" : "npm run dev -- --host 127.0.0.1 --port "+frontendPort+" --strictPort",
      url: frontendUrl, reuseExistingServer: false, timeout: 60_000,
      env: { VITE_DATA_MODE: "live", VITE_DEV_BACKEND_TARGET:backendUrl, VITE_API_BASE_URL:"", VITE_WS_BASE_URL:"" },
    }],
  } : {}),
  use: {
    baseURL: frontendUrl,
    browserName: "chromium",
    channel: process.env.PHASE4_BROWSER_CHANNEL || "msedge",
    headless: true,
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    trace: "off",
  },
});
