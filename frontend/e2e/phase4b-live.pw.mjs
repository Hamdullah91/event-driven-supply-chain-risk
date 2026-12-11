import { test, expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";

const backend = process.env.PHASE4_BACKEND_URL || "http://127.0.0.1:8000";
const graphUrl = (id, depth) => "/#/network?mode=structure&focusType=Company&focusId=" + encodeURIComponent(id) + "&depth=" + depth;
const canvas = page => page.getByTestId("structure-canvas");
async function get(request, path) {
  const response = await request.get(backend + path);
  expect(response.ok(), path).toBeTruthy();
  return response.json();
}
async function assertGraph(page, graph) {
  await expect(canvas(page)).toHaveAttribute("data-graph-ready", "true");
  await expect(canvas(page)).toHaveAttribute("data-graph-nodes", String(graph.nodes.length));
  await expect(canvas(page)).toHaveAttribute("data-graph-edges", String(graph.relationships.length));
  await expect(page.getByTestId("structure-counts")).toHaveText(graph.nodes.length + " / " + graph.nodes.length + " nodes · " + graph.relationships.length + " / " + graph.relationships.length + " relationships");
}

test("Phase 4B actual live Structure graph and navigation", async ({ page, request }, testInfo) => {
  const health = await get(request, "/api/v1/health/detailed");
  expect(health.services.neo4j.status).toBe("healthy");
  expect(health.services.event_poller.status).toBe("disabled");
  const errors = [], graphResponses = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    const url = new URL(response.url());
    const parts = url.pathname.split("/");
    if (parts.length === 4 && parts[1] === "companies" && parts[3] === "network") graphResponses.push({ path: url.pathname, depth: url.searchParams.get("depth"), status: response.status() });
  });
  const evidence = { browser: page.context().browser()?.version(), mode: "LIVE", screenshots: [], measurements: [], graphResponses, errors };
  const screenshot = async name => {
    await page.screenshot({ path: testInfo.outputPath(name + ".png"), fullPage: true, animations: "disabled" });
    evidence.screenshots.push(name + ".png");
  };
  const companySearch = await get(request, "/companies?limit=100&offset=0&search=Samsung");
  const samsung = companySearch.companies.find(c => /Samsung Electronics/i.test(c.name) || c.company_id === "samsung");
  const third = samsung?.company_id || "asml";
  evidence.thirdCompany = third;
  const cases = [["tsmc", 1], ["tsmc", 2], ["tsmc", 3], ["nvidia", 1], [third, 1]];
  for (const [id, depth] of cases) {
    const graph = await get(request, "/companies/" + encodeURIComponent(id) + "/network?depth=" + depth);
    const start = performance.now();
    await page.goto(graphUrl(id, depth));
    await assertGraph(page, graph);
    evidence.measurements.push({
      company: id, depth, nodes: graph.nodes.length, edges: graph.relationships.length,
      readyMs: Math.round(performance.now() - start),
      graphSyncAndLayoutMs: Number(await canvas(page).getAttribute("data-layout-ms")),
    });
    expect(graphResponses.some(r => r.path === "/companies/" + encodeURIComponent(id) + "/network" && r.depth === String(depth) && r.status === 200)).toBe(true);
    await screenshot(id + "-depth" + depth);
  }

  const graph = await get(request, "/companies/tsmc/network?depth=1");
  await page.goto(graphUrl("tsmc", 1));
  await assertGraph(page, graph);
  await page.getByRole("button", { name: "Center Focus" }).click();
  const box = await canvas(page).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 8);
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "node:company:tsmc");
  await expect(page.locator(".entity-inspector .inspector-identity p")).toHaveText("tsmc");
  const layoutCount = await canvas(page).getAttribute("data-layout-count");
  await page.getByRole("combobox", { name: "Node type", exact: true }).selectOption("Company");
  const companyNodes = graph.nodes.filter(n => n.label === "Company");
  const companyIds = new Set(companyNodes.map(n => n.id));
  const companyEdges = graph.relationships.filter(e => companyIds.has(e.source) && companyIds.has(e.target));
  await expect(canvas(page)).toHaveAttribute("data-graph-nodes", String(companyNodes.length));
  await expect(canvas(page)).toHaveAttribute("data-graph-edges", String(companyEdges.length));
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "node:company:tsmc");
  await expect(canvas(page)).toHaveAttribute("data-layout-count", layoutCount);
  await page.getByRole("button", { name: "Clear Filters" }).click();
  await assertGraph(page, graph);

  const depth2 = await get(request, "/companies/tsmc/network?depth=2");
  // The query may already be cached from earlier navigation; the exact
  // URL depth and returned graph are both verified.
  await page.getByRole("button", { name: "Expand 1 Hop" }).click();
  await expect(page).toHaveURL(/depth=2/);
  await assertGraph(page, depth2);
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "node:company:tsmc");
  await screenshot("tsmc-expanded-inspector");

  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await assertGraph(page, graph);
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "");
  await expect(page.locator(".entity-inspector")).toHaveCount(0);
  const edge = graph.relationships.find(e => e.relationship_type === "SUPPLIES") ?? graph.relationships[0];
  if (edge) {
    // Select the exact backend relationship ID, not a guessed name.
    const item = page.locator("[data-structure-edge=" + JSON.stringify(edge.id) + "]");
    await expect(item).toHaveCount(1);
    await item.focus();
    await page.keyboard.press("Enter");
    await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "edge:" + edge.id);
    await expect(page.locator(".entity-inspector .inspector-identity p")).toHaveText(edge.id);
    const source = graph.nodes.find(n => n.id === edge.source)?.name;
    const target = graph.nodes.find(n => n.id === edge.target)?.name;
    await expect(page.locator(".entity-inspector")).toContainText(source + " → " + target);
    await screenshot("tsmc-relationship-inspector");
    await page.getByRole("combobox", { name: "Relationship type", exact: true }).selectOption(edge.relationship_type);
    await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "edge:" + edge.id);
    await expect(canvas(page)).toHaveAttribute("data-graph-edges", String(graph.relationships.filter(e => e.relationship_type === edge.relationship_type).length));
    await page.getByRole("combobox", { name: "Relationship type", exact: true }).selectOption(edge.relationship_type === "SUPPLIES" ? "DEPENDS_ON" : "SUPPLIES");
    await expect(page.locator(".entity-inspector")).toHaveCount(0);
    await page.getByRole("button", { name: "Clear Filters" }).click();
    await assertGraph(page, graph);
  }

  await page.locator('[data-structure-node="company:tsmc"]').click();
  await expect(page.locator(".entity-inspector")).toBeVisible();
  await page.getByRole("button", { name: "Fit to View" }).click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(canvas(page)).toHaveAttribute("data-zoom", /[0-9]/);
  const initialZoom = Number(await canvas(page).getAttribute("data-zoom"));
  if (initialZoom < 3) {
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await expect.poll(async () => Number(await canvas(page).getAttribute("data-zoom"))).toBeGreaterThan(initialZoom);
  }
  const pan = Number(await canvas(page).getAttribute("data-pan-x"));
  await page.getByRole("button", { name: "Pan right" }).click();
  await expect.poll(async () => Number(await canvas(page).getAttribute("data-pan-x"))).toBeGreaterThan(pan);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(canvas(page)).toBeVisible();
  await expect(page.locator(".entity-inspector")).toBeVisible();
  await screenshot("tsmc-narrow-inspector");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Open Profile", exact: true }).click();
  await expect(page).toHaveURL(/#\/companies\/tsmc/);
  await page.goBack();
  await assertGraph(page, graph);
  await expect(page).toHaveURL(/focusId=tsmc/);

  await page.goto(graphUrl("phase4b-invalid-company", 1));
  await expect(page.getByText("Structure graph unavailable", { exact: true }).first()).toBeVisible();
  await expect(canvas(page)).toHaveCount(0);
  await page.goto("/#/network?mode=structure&focusType=Facility&focusId=phase4b-unsupported&depth=1");
  await expect(page.getByText("Structure focus not supported by the current endpoint", { exact: true }).first()).toBeVisible();
  await expect(canvas(page)).toHaveCount(0);
  expect(errors).toEqual([]);
  await writeFile(testInfo.outputPath("phase4b-live-evidence.json"), JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence, null, 2));
});
