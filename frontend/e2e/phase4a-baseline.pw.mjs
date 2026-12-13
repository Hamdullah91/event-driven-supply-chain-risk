import { test, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const api = process.env.PHASE4_BACKEND_URL || "http://127.0.0.1:8000";
const focus = "tsmc";
const scenarios = [
  ["overview", "/overview", ".live-overview-event"],
  ["events", "/events", ".event-row"],
  ...[1, 2, 3].map(depth => [
    "structure-d" + depth,
    "/network?mode=structure&focusType=Company&focusId=" + focus + "&depth=" + depth,
    "[data-structure-node]",
  ]),
  ["company-impact", "/network?mode=impact&focusType=Company&focusId=asml&maxHops=3", ".live-impact-company"],
  ["companies", "/companies", "tbody tr"],
  ["company-profile", "/companies/tsmc", ".company-risk-summary"],
  ["risk-analysis", "/risk-analysis?companyId=tsmc&maxHops=3", ".live-risk-primary"],
  ["intelligence", "/intelligence", '[aria-label="Ask Intelligence"]'],
];

function summarize(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return {
    count: sorted.length,
    min: sorted[0],
    median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    max: sorted.at(-1),
  };
}

async function json(request, route) {
  const response = await request.get(api + route);
  expect(response.ok(), "GET " + route).toBeTruthy();
  return response.json();
}

async function snapshot(request) {
  const health = await json(request, "/api/v1/health/detailed");
  expect(health.services.neo4j.status).toBe("healthy");
  expect(health.services.event_poller.status, "Disable the news poller before benchmarking").toBe("disabled");
  const list = await json(request, "/api/v1/events?limit=100&offset=0");
  expect(list.events.length, "This baseline requires a complete finite Event snapshot").toBe(list.count);
  expect(list.events.length).toBeGreaterThan(0);
  return {
    latest: list.events[0].event_id,
    events: list.events.map(e => ({ id: e.event_id, severity: e.severity, timestamp: e.timestamp })).sort((a, b) => a.id.localeCompare(b.id)),
  };
}

test("Phase 4A controlled live baseline", async ({ browser, request, baseURL }, testInfo) => {
  const out = testInfo.outputPath("evidence");
  await mkdir(out, { recursive: true });
  const report = {
    started: new Date().toISOString(),
    browser: browser.version(),
    viewport: { width: 1440, height: 900 },
    methodology: "Fresh browser context per navigation; running backend; five samples per repeated scenario; p95 nearest rank. Readiness and selection include browser automation overhead.",
    before: null, after: null, runs: [], failures: [], summary: {},
  };

  async function measure([name, route, selector], round, capture) {
    const context = await browser.newContext({ viewport: report.viewport, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors = [], responses = [], failedRequests = [];
    const isApi = req => ["fetch", "xhr"].includes(req.resourceType());
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", res => {
      if (isApi(res.request())) responses.push({ url: res.url(), status: res.status() });
    });
    page.on("requestfailed", req => {
      if (isApi(req)) failedRequests.push({ url: req.url(), error: req.failure()?.errorText });
    });

    try {
      const start = performance.now();
      await page.goto(baseURL + "/#" + route, { waitUntil: "domcontentloaded" });
      await page.locator(selector).first().waitFor({ state: "visible" });
      const result = { name, round, readyMs: Math.round(performance.now() - start) };
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      result.nodes = await page.locator("[data-structure-node]").count();
      result.edges = await page.locator("line.network-edge").count();
      result.targets = await page.locator(".live-impact-company").count();

      if (capture) await page.screenshot({ path: join(out, name + ".png"), fullPage: true, animations: "disabled" });

      if (name.startsWith("structure")) {
        const startSelection = performance.now();
        await page.locator(".graph-node.is-focus").click();
        await expect(page.locator(".entity-inspector")).toBeVisible();
        result.selectionMs = Math.round(performance.now() - startSelection);
        if (capture && name === "structure-d1") {
          await page.waitForLoadState("networkidle");
          await expect(page.locator(".entity-inspector .inspector-section-label").filter({ hasText: /^LOADING$/ })).toHaveCount(0);
          await page.screenshot({ path: join(out, "inspector.png"), fullPage: true, animations: "disabled" });
          await page.setViewportSize({ width: 1024, height: 768 });
          await page.screenshot({ path: join(out, "inspector-narrow.png"), fullPage: true, animations: "disabled" });
        }
      }

      if (capture && name === "events") {
        await page.locator(".event-row").first().click();
        await expect(page.locator(".event-detail-grid")).toBeVisible();
        await page.waitForLoadState("networkidle");
        await page.screenshot({ path: join(out, "event-detail.png"), fullPage: true, animations: "disabled" });
      }
      if (capture && name === "event-impact" && result.targets > 0) {
        await page.locator(".live-impact-company").first().click();
        await expect(page.locator(".entity-inspector")).toBeVisible();
        await page.waitForLoadState("networkidle");
        await page.screenshot({ path: join(out, "event-impact-selected.png"), fullPage: true, animations: "disabled" });
      }

      result.responses = responses;
      result.failedRequests = failedRequests;
      result.pageErrors = errors;
      result.resourceTiming = await page.evaluate(() => performance.getEntriesByType("resource")
        .filter(e => ["fetch", "xmlhttprequest"].includes(e.initiatorType))
        .map(e => ({ path: new URL(e.name).pathname, durationMs: Math.round(e.duration) })));
      report.runs.push(result);
      expect(errors).toEqual([]);
      expect(responses.filter(res => res.status >= 400)).toEqual([]);
      expect(failedRequests.filter(req => !/abort/i.test(req.error || ""))).toEqual([]);
      console.log(name + " round=" + round + " ready=" + result.readyMs + "ms");
    } catch (error) {
      report.failures.push({ name, round, message: error.message });
      if (!page.isClosed()) await page.screenshot({ path: join(out, name + "-" + round + "-failure.png"), fullPage: true }).catch(() => {});
    } finally {
      await context.close();
    }
  }

  try {
    report.before = await snapshot(request);
    const id = encodeURIComponent(report.before.latest);
    for (const scenario of [...scenarios, ["event-impact", "/network?mode=impact&focusType=Event&focusId=" + id + "&eventId=" + id + "&maxHops=3", ".impact-canvas"]]) {
      await measure(scenario, 0, true);
    }
    const repeated = scenarios.filter(([name]) => name === "overview" || name.startsWith("structure") || name === "company-impact" || name === "risk-analysis");
    for (let round = 1; round <= 5; round++) {
      for (const scenario of repeated) await measure(scenario, round, false);
    }
    for (const [name] of repeated) {
      const runs = report.runs.filter(r => r.name === name && r.round > 0);
      report.summary[name] = { readinessMs: summarize(runs.map(r => r.readyMs)), selectionMs: summarize(runs.flatMap(r => r.selectionMs === undefined ? [] : [r.selectionMs])) };
    }
    report.after = await snapshot(request);
    expect(report.after.events, "Event snapshot must remain stable").toEqual(report.before.events);
    expect(report.failures, "All baseline scenarios must succeed").toEqual([]);
  } finally {
    await writeFile(join(out, "controlled-baseline.json"), JSON.stringify(report, null, 2));
    console.log("Evidence directory: " + out);
    console.log(JSON.stringify({ summary: report.summary, failures: report.failures }, null, 2));
  }
});
