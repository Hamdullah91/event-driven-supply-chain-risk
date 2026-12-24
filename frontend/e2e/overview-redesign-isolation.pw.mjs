import { test, expect } from "@playwright/test";

// Synthetic, isolated browser acceptance. No real backend or database writes.
test("overview redesign is opt-in and the existing Overview remains available", async ({ page }) => {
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

  await page.goto("/#/overview-redesign");
  await expect(page.getByTestId("overview-redesign-preview")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Overview redesign", exact: true })).toBeVisible();
  await expect(page.getByText("Experimental preview · No live Overview data")).toBeVisible();
  await expect(page.getByRole("region", { name: "Overview metrics" })).toHaveCount(0);
  expect(previewRequests.filter(path => path !== "/api/v1/health/detailed")).toEqual([]);

  inPreview = false;
  await page.getByRole("link", { name: "Return to current Overview" }).click();
  await expect(page).toHaveURL(/#\/overview$/);
  await expect(page.getByRole("region", { name: "Overview metrics" })).toBeVisible();
  await expect(page.getByTestId("overview-redesign-preview")).toHaveCount(0);

  await page.goBack();
  await expect(page.getByTestId("overview-redesign-preview")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("overview-redesign-preview")).toBeVisible();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(page).toHaveURL(/#\/overview$/);
});
