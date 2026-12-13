import { test, expect } from "@playwright/test";

// Explicitly synthetic, intercepted HTTP/WS fixture. This exercises the real
// production frontend and actual Cytoscape canvas, not Neo4j or live risk.
const node = (id, name, label = "Company") => ({
  id: label.toLowerCase() + ":" + id, name, label,
  properties: { [label.toLowerCase() + "_id"]: id },
});
const relationship = (id, source, target, relationship_type) => ({
  id, source, target, relationship_type, properties: { source: "browser fixture", confidence: 0.8 },
  evidence_status: "AVAILABLE",
});
const alpha = node("a", "Alpha"), beta = node("b", "Beta"), facility = node("f", "Facility F", "Facility");
const gamma = node("c", "Gamma"), event = node("evt", "Event E", "Event");
const industry = node("i", "Industry I", "Industry");
const d1 = [
  relationship("supply-1", alpha.id, beta.id, "SUPPLIES"),
  relationship("supply-2", alpha.id, beta.id, "SUPPLIES"),
  relationship("reverse", beta.id, alpha.id, "DEPENDS_ON"),
  relationship("operates", alpha.id, facility.id, "OPERATES"),
];
function network(id, depth) {
  if (id === "sparse") return { company_id: id, depth, nodes: [node(id, "Sparse")], relationships: [] };
  if (id === "b") return { company_id: id, depth, nodes: [beta, alpha], relationships: d1.slice(0, 3) };
  if (id === "broken") return { company_id: id, depth, nodes: [node(id, "Broken")], relationships: [relationship("bad", "company:broken", "company:missing", "SUPPLIES")] };
  if (id === "empty") return { company_id: id, depth, nodes: [], relationships: [] };
  if (id !== "a") return null;
  return {
    company_id: id, depth,
    nodes: [alpha, beta, facility, ...(depth >= 2 ? [gamma] : []), ...(depth >= 3 ? [event, industry] : [])],
    relationships: [...d1, ...(depth >= 2 ? [relationship("bc", beta.id, gamma.id, "SUPPLIES"), relationship("ca", gamma.id, alpha.id, "DEPENDS_ON")] : []),
      ...(depth >= 3 ? [relationship("event-a", event.id, alpha.id, "AFFECTS"), relationship("industry", alpha.id, industry.id, "OPERATES_IN")] : [])],
  };
}
const health = { status: "healthy", services: { neo4j: { status: "healthy" }, event_poller: { status: "disabled" } } };

async function fixture(page, holdDepth2) {
  await page.routeWebSocket("**/risk-stream", socket => {
    socket.send(JSON.stringify({ type: "connection.established", message: "synthetic renderer test" }));
  });
  await page.route("**/*", async route => {
    const req = route.request();
    if (!["fetch", "xhr"].includes(req.resourceType())) return route.continue();
    const url = new URL(req.url());
    const p = url.pathname;
    let body, status = 200;
    if (p === "/api/v1/health/detailed") body = health;
    else if (p === "/api/v1/search") body = { query: url.searchParams.get("q"), count: 1,
      results: [{ label: "Company", entity_id: "b", name: "Beta", properties: { company_id: "b" } }] };
    else if (/^\/companies\/[^/]+\/network$/.test(p)) {
      const id = decodeURIComponent(p.split("/")[2]), depth = Number(url.searchParams.get("depth"));
      if (id === "a" && depth === 2 && holdDepth2) await holdDepth2();
      body = network(id, depth);
      if (!body) { status = 404; body = { detail: "Company not found" }; }
    } else if (/^\/companies\/[^/]+$/.test(p)) {
      const id = decodeURIComponent(p.split("/")[2]);
      const name = id === "a" ? "Alpha" : id === "b" ? "Beta" : id;
      body = { company_id: id, name, legal_name: name, entity_type: "Company", industry_id: "i", facilities: [], products: [], materials: [], technologies: [] };
    } else if (/^\/risk\/[^/]+$/.test(p)) body = { company_id: p.split("/")[2], risk_score: 0, risk_level: "NONE", contributing_event_count: 0, max_hops: 3 };
    else if (/^\/risk\/[^/]+\/exposure$/.test(p)) body = { company_id: p.split("/")[2], event_count: 0, exposures: [] };
    else if (/^\/api\/v1\/events\/[^/]+$/.test(p)) body = { event_id: p.split("/").at(-1), event_type: "FACILITY_OUTAGE", timestamp: "2026-01-01T00:00:00Z", severity: "unknown", source: "fixture", payload: {}, evidence_status: "PARTIAL" };
    else return route.continue();
    // The late-depth case can intentionally abort a routed request.
    await route.fulfill({ status, json: body }).catch(error => {
      if (!req.failure() && !/aborted|closed|cancel/i.test(error.message)) throw error;
    });
  });
}

const url = (id, depth = 1) => "/#/network?mode=structure&focusType=Company&focusId=" + id + "&depth=" + depth;
const canvas = page => page.getByTestId("structure-canvas");
async function ready(page, nodes, edges) {
  await expect(canvas(page)).toHaveAttribute("data-graph-ready", "true");
  await expect(canvas(page)).toHaveAttribute("data-graph-nodes", String(nodes));
  await expect(canvas(page)).toHaveAttribute("data-graph-edges", String(edges));
}
async function point(page) {
  return canvas(page).evaluate(el => ({ x: Number(el.dataset.selectedX), y: Number(el.dataset.selectedY) }));
}
async function centerClick(page) {
  await page.getByRole("button", { name: "Center Focus", exact: true }).click();
  const box = await canvas(page).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 8);
}

test("synthetic renderer: canvas pointer, keyboard parity, filters and viewport", async ({ page }, testInfo) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await fixture(page);
  await page.goto(url("a"));
  await ready(page, 3, 4);
  await expect(page.getByTestId("structure-counts")).toHaveText("3 / 3 nodes · 4 / 4 relationships");
  const initialLayoutCount = await canvas(page).getAttribute("data-layout-count");

  // Actual pointer on canvas, not a DOM surrogate.
  await centerClick(page);
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "node:company:a");
  await expect(page.locator(".entity-inspector h2")).toHaveText("Alpha");
  const focusList = page.locator('[data-structure-node="company:a"]');
  await expect(focusList).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("combobox", { name: "Node type", exact: true }).selectOption("Company");
  await ready(page, 2, 3);
  await expect(focusList).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Node type").selectOption("Facility");
  await ready(page, 1, 0);
  await expect(page.locator(".entity-inspector")).toHaveCount(0);
  await page.getByRole("button", { name: "Clear Filters" }).click();
  await ready(page, 3, 4);
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "");

  // Every parallel relationship remains individually inspectable.
  for (const id of ["supply-1", "supply-2", "reverse"]) {
    const item = page.locator('[data-structure-edge="' + id + '"]');
    await item.focus();
    await page.keyboard.press("Enter");
    await expect(item).toHaveAttribute("aria-pressed", "true");
    await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "edge:" + id);
    await expect(page.locator(".entity-inspector .inspector-identity p")).toHaveText(id);
  }
  await page.getByRole("combobox", { name: "Relationship type", exact: true }).selectOption("SUPPLIES");
  await ready(page, 3, 2);
  await expect(page.locator(".entity-inspector")).toHaveCount(0);
  await page.getByRole("button", { name: "Clear Filters" }).click();
  await ready(page, 3, 4);

  // Locate a real rendered edge via the presentation-only selected midpoint.
  await page.locator('[data-structure-edge="operates"]').click();
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "edge:operates");
  await page.getByRole("button", { name: "Fit to View" }).click();
  await expect.poll(async () => {
    const p = await point(page), box = await canvas(page).boundingBox();
    return Number.isFinite(p.x) && Number.isFinite(p.y) && p.x > 0 && p.y > 0 && p.x < box.width && p.y < box.height;
  }).toBe(true);
  const midpoint = await point(page);
  // Change selection while retaining the reserved Inspector column, so the
  // captured point is not used across an asynchronous workspace resize.
  await focusList.click();
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "node:company:a");
  await canvas(page).scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const box = await canvas(page).boundingBox();
  await page.mouse.click(box.x + midpoint.x, box.y + midpoint.y);
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "edge:operates");
  await expect(page.locator(".entity-inspector .inspector-identity p")).toHaveText("operates");

  await expect(canvas(page)).toHaveAttribute("data-zoom", /[0-9]/);
  const beforeZoomOut = Number(await canvas(page).getAttribute("data-zoom"));
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await expect.poll(async () => Number(await canvas(page).getAttribute("data-zoom"))).toBeLessThan(beforeZoomOut);
  const zoomBefore = Number(await canvas(page).getAttribute("data-zoom"));
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect.poll(async () => Number(await canvas(page).getAttribute("data-zoom"))).toBeGreaterThan(zoomBefore);
  const panBefore = Number(await canvas(page).getAttribute("data-pan-x"));
  await page.getByRole("button", { name: "Pan right" }).click();
  await expect.poll(async () => Number(await canvas(page).getAttribute("data-pan-x"))).toBeGreaterThan(panBefore);
  await expect(canvas(page)).toHaveAttribute("data-layout-count", initialLayoutCount);
  await page.getByRole("button", { name: "Fit to View" }).click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const dragBox = await canvas(page).boundingBox();
  const dragPan = Number(await canvas(page).getAttribute("data-pan-x"));
  await page.mouse.move(dragBox.x + 8, dragBox.y + 8);
  await page.mouse.down();
  await page.mouse.move(dragBox.x + 65, dragBox.y + 45, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Number(await canvas(page).getAttribute("data-pan-x"))).toBeGreaterThan(dragPan + 10);
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "edge:operates");
  await expect(canvas(page)).toHaveAttribute("data-layout-count", initialLayoutCount);
  await page.screenshot({ path: testInfo.outputPath("fixture-structure-inspector.png"), fullPage: true, animations: "disabled" });
  const widthBefore = (await canvas(page).boundingBox()).width;
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(async () => (await canvas(page).boundingBox()).width).toBeLessThan(widthBefore);
  await expect(canvas(page)).toHaveAttribute("data-layout-count", initialLayoutCount);
  await page.screenshot({ path: testInfo.outputPath("fixture-structure-narrow.png"), fullPage: true, animations: "disabled" });
  await page.getByRole("button", { name: "Close inspector" }).click();
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "");
  await expect(page.locator(".entity-inspector")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("synthetic renderer: bounded depth, late response, reset, search and navigation", async ({ page }, testInfo) => {
  let release, entered;
  const gate = new Promise(resolve => { release = resolve; });
  const requested = new Promise(resolve => { entered = resolve; });
  await fixture(page, async () => { entered(); await gate; });
  await page.goto(url("a"));
  await ready(page, 3, 4);
  await page.locator('[data-structure-node="company:a"]').click();
  await expect(page.locator(".entity-inspector h2")).toHaveText("Alpha");
  await page.getByRole("button", { name: "Expand 1 Hop" }).click();
  await requested;
  await expect(page.getByText("Loading depth 2;", { exact: false })).toBeVisible();
  await expect(page.locator(".entity-inspector h2")).toHaveText("Alpha");
  await page.getByRole("button", { name: "3", exact: true }).click();
  await ready(page, 6, 8);
  release();
  await expect(page.getByRole("button", { name: "Expand 1 Hop" })).toBeDisabled();
  await expect(page.locator(".entity-inspector h2")).toHaveText("Alpha");
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "node:company:a");
  await expect(page).toHaveURL(/depth=3/);
  await page.screenshot({ path: testInfo.outputPath("fixture-structure-d3.png"), fullPage: true, animations: "disabled" });

  await page.locator('[data-structure-node="company:c"]').click();
  await expect(page.locator(".entity-inspector h2")).toHaveText("c");
  await page.getByRole("button", { name: "1", exact: true }).click();
  await ready(page, 3, 4);
  await expect(page.locator(".entity-inspector")).toHaveCount(0);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page).toHaveURL(/focusId=a&depth=1/);
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id", "");

  await page.locator('[data-structure-node="company:a"]').click();
  await page.getByRole("button", { name: "Open Profile", exact: true }).click();
  await expect(page).toHaveURL(/#\/companies\/a/);
  await page.goBack();
  await ready(page, 3, 4);
  await expect(page).toHaveURL(/focusId=a/);

  await page.getByLabel("Focus Network").fill("Beta");
  await page.locator(".network-focus-results").getByRole("button", { name: /Beta.*Company/ }).click();
  await expect(page).toHaveURL(/focusId=b/);
  await ready(page, 2, 3);
  await expect(page.getByTestId("structure-counts")).toHaveText("2 / 2 nodes · 3 / 3 relationships");
});

test("synthetic renderer: honest sparse, empty, malformed, invalid and unsupported scopes", async ({ page }) => {
  await fixture(page);
  await page.goto(url("sparse"));
  await ready(page, 1, 0);
  await expect(page.getByText("No relationships match the current filter.")).toBeVisible();
  await page.goto(url("empty"));
  await expect(page.getByText("Empty Structure graph", { exact: true }).first()).toBeVisible();
  await expect(canvas(page)).toHaveCount(0);
  await page.goto(url("broken"));
  await expect(page.getByText("Malformed Structure graph", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/absent endpoint/)).toBeVisible();
  await expect(canvas(page)).toHaveCount(0);
  await page.goto(url("nonexistent"));
  await expect(page.getByText("Structure graph unavailable", { exact: true }).first()).toBeVisible();
  await expect(canvas(page)).toHaveCount(0);
  await page.goto("/#/network?mode=structure&focusType=Facility&focusId=f&depth=1");
  await expect(page.getByText("Structure focus not supported by the current endpoint", { exact: true }).first()).toBeVisible();
  await expect(canvas(page)).toHaveCount(0);
  await page.goto("/#/network");
  await expect(page.getByText("Choose a focus", { exact: true }).first()).toBeVisible();
  await expect(canvas(page)).toHaveCount(0);
});
