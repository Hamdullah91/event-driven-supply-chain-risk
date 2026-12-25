import { test, expect } from "@playwright/test";

// Synthetic, isolated browser acceptance. No real backend or database writes.
test("overview redesign is opt-in and the existing Overview remains available", async ({ page }, testInfo) => {
  await page.routeWebSocket("**/risk-stream", socket => {
    socket.send(JSON.stringify({ type: "connection.established", message: "isolated preview test" }));
  });
  const previewRequests = [];
  let inPreview = true;
  await page.route("**/*", async route => {
    const request = route.request();
    if (!["fetch", "xhr"].includes(request.resourceType())) return route.continue();
    const path = new URL(request.url()).pathname;
    if (inPreview) previewRequests.push(path);
    if (path === "/api/v1/health/detailed") {
      return route.fulfill({ json: { status: "healthy", services: {} } });
    }
    return route.fulfill({ status: 503, json: { detail: "Intentional isolation: no live data" } });
  });

  await page.goto("/#/overview-redesign?fixture=1");
  await expect(page.getByTestId("overview-redesign-preview")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Overview redesign", exact: true })).toBeVisible();
  await expect(page.getByText("Experimental preview · No live Overview data")).toBeVisible();
  await expect(page.getByRole("region", { name: "Overview metrics", exact: true })).toHaveCount(0);
  expect(previewRequests.filter(path => path !== "/api/v1/health/detailed")).toEqual([]);

  const shell = page.locator(".overview-redesign-shell");
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(shell).toBeVisible();
  await expect(page.locator(".app-sidebar")).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "Overview", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("textbox", { name: "Global entity search" })).toBeVisible();
  await expect(page.locator(".topbar-status")).toBeVisible();
  await expect(shell).toHaveCSS("background-color", "rgb(244, 246, 249)");
  await expect(page.locator(".app-topbar")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(nav.getByRole("button", { name: "Overview", exact: true })).toHaveCSS("color", "rgb(29, 78, 216)");
  for (const name of ["Overview", "Events", "Network", "Companies", "Risk Analysis", "Intelligence"]) {
    await expect(nav.getByRole("button", { name, exact: true })).toHaveCount(1);
  }
  for (const [width, height] of [[1440, 900], [1920, 1080], [1280, 720], [1024, 768], [768, 1024], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole("heading", { name: "Overview redesign", exact: true })).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      width: document.documentElement.clientWidth,
    }));
    expect(dimensions.scroll, `document overflow at ${width}x${height}`).toBeLessThanOrEqual(dimensions.width);
    await expect(page.getByRole("textbox", { name: "Global entity search" })).toBeVisible();
    await expect(page.locator(".topbar-status")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`precision-light-${width}x${height}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  const metrics = page.getByRole("region", { name: "Fixture overview metrics" });
  const brief = page.getByRole("region", { name: "Selected disruption" });
  const queue = page.getByRole("region", { name: "Recent disruptions" });
  const exposure = page.getByRole("region", { name: "Selected-event exposure" });
  const aggregate = page.getByRole("region", { name: "Current company risk" });
  await expect(metrics).toBeVisible();
  await expect(brief).toContainText("Facility outage");
  await expect(exposure).toContainText("Example Vehicle Systems");
  const graph = page.getByRole("region", { name: "Propagation preview", exact: true });
  const selectedPath = graph.getByRole("region", { name: "Selected fixture path" });
  await expect(graph).toContainText("Showing 4 of 4 fixture companies");
  await expect(selectedPath.locator("[data-edge-id]")).toHaveCount(3);
  expect(await selectedPath.locator("[data-edge-id]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-edge-id")))).toEqual(["fixture-supply-ab", "fixture-supply-bc", "fixture-supply-cd"]);
  await exposure.getByRole("button", { name: "Explain Example Chip Design", exact: true }).click();
  await expect(selectedPath.locator("[data-edge-id]")).toHaveCount(1);
  await expect(page).toHaveURL(/targetId=fixture-b/);
  const hopNode = graph.getByRole("button", { name: /Example Vehicle Systems.*H3/ }).first();
  await hopNode.focus();
  await hopNode.press("Enter");
  await expect(selectedPath.locator("[data-edge-id]")).toHaveCount(3);
  await expect(page).toHaveURL(/targetId=fixture-d/);
  await page.screenshot({ path: testInfo.outputPath("selected-h3-path.png"), fullPage: true });
  const aggregateText = await aggregate.locator(".redesign-rank-row").allTextContents();
  expect(aggregateText).toHaveLength(5);
  await queue.getByRole("button", { name: /Sparse scenario/ }).click();
  await expect(page).toHaveURL(/eventId=fixture-sparse/);
  await expect(brief).toContainText("Supply disruption");
  await expect(exposure).toContainText("Example Materials");
  await expect(selectedPath.locator("[data-edge-id]")).toHaveCount(0);
  await expect(graph).toContainText("Showing 1 of 1 fixture companies");
  await expect(page).not.toHaveURL(/targetId=/);
  await expect(exposure).not.toContainText("Example Vehicle Systems");
  await expect.poll(() => aggregate.locator(".redesign-rank-row").allTextContents()).toEqual(aggregateText);
  await page.screenshot({ path: testInfo.outputPath("sparse-fixture.png"), fullPage: true });
  await queue.getByRole("button", { name: /regulatory report/ }).click();
  await expect(exposure).toContainText("No fixture targets returned.");
  await expect(selectedPath).toContainText("No fixture targets returned.");
  await expect(selectedPath.locator("[data-edge-id]")).toHaveCount(0);
  await expect(brief).toContainText("N/A");
  await page.goBack();
  await expect(brief).toContainText("Supply disruption");
  await page.goBack();
  await expect(brief).toContainText("Facility outage");
  await expect(page.locator(".redesign-system")).not.toHaveAttribute("open", "");
  await page.getByText("System details", { exact: true }).click();
  await expect(page.locator(".redesign-system")).toHaveAttribute("open", "");
  await page.getByText("System details", { exact: true }).click();
  expect(previewRequests.filter(path => path !== "/api/v1/health/detailed")).toEqual([]);

  inPreview = false;
  await page.getByRole("link", { name: "Return to current Overview" }).click();
  await expect(page).toHaveURL(/#\/overview$/);
  await expect(page.getByRole("region", { name: "Overview metrics", exact: true })).toBeVisible();
  await expect(page.getByTestId("overview-redesign-preview")).toHaveCount(0);
  await expect(page.locator(".overview-redesign-shell")).toHaveCount(0);
  await expect(page.locator(".app-sidebar")).toBeVisible();

  await page.goBack();
  await expect(page.getByTestId("overview-redesign-preview")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("overview-redesign-preview")).toBeVisible();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(page).toHaveURL(/#\/overview$/);
});
