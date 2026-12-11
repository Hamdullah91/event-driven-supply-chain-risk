import { test, expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";

// Baseline only: the legacy renderer has no pan/zoom API or layout-end
// lifecycle. Measure its actual exported label-placement function against
// the live graph and real DOM geometry, not a synthetic stress fixture.
test("Phase 4A legacy label layout timing", async ({ page, request, baseURL }, testInfo) => {
  const backend = process.env.PHASE4_BACKEND_URL || "http://127.0.0.1:8000";
  const health = await request.get(backend + "/api/v1/health/detailed");
  expect(health.ok()).toBeTruthy();
  expect((await health.json()).services.event_poller.status).toBe("disabled");
  const results = [];

  for (const depth of [1, 2, 3]) {
    await page.goto(baseURL + "/#/network?mode=structure&focusType=Company&focusId=tsmc&depth=" + depth);
    await expect(page.locator(".network-canvas--structure")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);

    const result = await page.evaluate(async (depth) => {
      // This baseline intentionally targets Vite DEV, which serves the frozen
      // source helper; it is not a production-bundle renderer benchmark.
      const { relationshipLabelPositions } = await import("/src/pages/live/networkLayout.ts");
      const response = await fetch("/companies/tsmc/network?depth=" + depth);
      if (!response.ok) throw new Error("Network GET failed: " + response.status);
      const graph = await response.json();
      const surface = document.querySelector(".network-graph-surface");
      if (!surface) throw new Error("Legacy graph surface missing");
      const positions = new Map(), sizes = new Map();
      for (const node of surface.querySelectorAll("[data-structure-node]")) {
        if (!node.style.left.endsWith("%") || !node.style.top.endsWith("%")) {
          throw new Error("Unexpected legacy position format");
        }
        positions.set(node.dataset.structureNode, {
          x: parseFloat(node.style.left), y: parseFloat(node.style.top),
        });
        sizes.set(node.dataset.structureNode, { width: node.offsetWidth, height: node.offsetHeight });
      }
      const edges = graph.relationships.map(e => ({
        id: e.id, sourceId: e.source, targetId: e.target, type: e.relationship_type,
      }));
      if (positions.size !== graph.nodes.length ||
          edges.some(e => !positions.has(e.sourceId) || !positions.has(e.targetId))) {
        throw new Error("Live graph payload and rendered node identities disagree");
      }
      const dimensions = { width: surface.clientWidth, height: surface.clientHeight };
      if (!dimensions.width || !dimensions.height) throw new Error("Invalid graph surface size");
      const run = () => relationshipLabelPositions(edges, positions, dimensions, sizes);
      run(); // one unmeasured warmup
      const samples = [];
      let placed = 0;
      for (let i = 0; i < 20; i++) {
        const start = performance.now();
        const labels = run();
        samples.push(performance.now() - start);
        placed = labels.size;
      }
      const sorted = [...samples].sort((a, b) => a - b);
      return {
        depth, nodes: positions.size, edges: edges.length, labelsPlaced: placed,
        dimensions, samplesMs: samples, medianMs: (sorted[9] + sorted[10]) / 2,
        p95Ms: sorted[Math.ceil(sorted.length * .95) - 1],
      };
    }, depth);
    results.push(result);
  }

  const report = {
    timestamp: new Date().toISOString(),
    browser: page.context().browser()?.version(),
    methodology: "Actual frozen relationshipLabelPositions helper, real live TSMC payload and rendered DOM geometry, 1 warmup + 20 timed calls per depth. Excludes React lifecycle, structural positioning, browser paint, API latency and pan/zoom.",
    results,
  };
  await writeFile(testInfo.outputPath("legacy-layout.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
});
