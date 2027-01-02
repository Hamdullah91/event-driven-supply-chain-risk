import { test, expect } from "@playwright/test";

const COMPANIES = Array.from({ length: 50 }, (_, i) => ({
  company_id: i === 0 ? "nvidia" : i === 1 ? "tsmc" : `comp_${i}`,
  name: i === 0 ? "NVIDIA" : i === 1 ? "TSMC" : `Company ${i}`,
  legal_name: i === 0 ? "NVIDIA Corporation" : i === 1 ? "Taiwan Semiconductor Manufacturing Co." : `Company ${i} Inc.`,
  entity_type: "core",
  industry_id: i % 2 === 0 ? "semiconductors" : "ev_batteries",
  industry_ids: [i % 2 === 0 ? "semiconductors" : "ev_batteries"],
}));

test("C-A: directory performs 0 risk calls before selection and preserves filter/page on Back", async ({ page }) => {
  const riskRequests = [];
  await page.route("**/api/v1/health/detailed", (route) =>
    route.fulfill({ json: { status: "healthy", services: { neo4j: { status: "healthy" }, websocket: { status: "available" } } } }),
  );
  await page.route("**/companies?*", (route) => {
    const url = new URL(route.request().url());
    const search = (url.searchParams.get("search") ?? "").toLowerCase();
    const industry = url.searchParams.get("industry_id") ?? "";
    const filtered = COMPANIES.filter((c) => {
      if (industry && !c.industry_ids.includes(industry)) return false;
      if (search && ![c.name, c.legal_name, c.company_id].join(" ").toLowerCase().includes(search)) return false;
      return true;
    });
    return route.fulfill({ json: { companies: filtered, count: filtered.length, limit: 50, offset: 0 } });
  });
  await page.route("**/companies/nvidia", (route) =>
    route.fulfill({
      json: {
        ...COMPANIES[0],
        seed_source: "manual_seed",
        facilities: [],
        products: ["GPUs"],
        materials: [],
        technologies: [],
      },
    }),
  );
  await page.route("**/api/v1/risk/ranking*", (route) =>
    route.fulfill({
      json: {
        max_hops: 3,
        limit: 100,
        offset: 0,
        population_count: 50,
        total: 50,
        zero_event_count: 50,
        multi_industry_count: 0,
        rows: [],
        matrix: [{ industry_id: null, name: "Unassigned industry", counts: { NONE: 50, LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 }, company_count: 50 }],
      },
    }),
  );
  await page.route("**/risk/**", (route) => {
    const url = route.request().url();
    if (!url.includes("/api/v1/risk/ranking")) riskRequests.push(url);
    if (url.includes("/exposure")) {
      return route.fulfill({ json: { company_id: "nvidia", event_count: 0, exposures: [] } });
    }
    if (url.includes("/history")) {
      return route.fulfill({ json: { company_id: "nvidia", max_hops: 3, points: [], count: 0 } });
    }
    return route.fulfill({ json: { company_id: "nvidia", risk_score: 0, risk_level: "NONE", contributing_event_count: 0, max_hops: 3 } });
  });

  await page.goto("/#/experiment/live/companies");
  await expect(page.getByRole("region", { name: "Live company directory" })).toContainText("NVIDIA");
  expect(riskRequests).toHaveLength(0);

  await page.getByLabel("Search name, legal name or ID").fill("nvidia");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("Showing 1–1 of 1")).toBeVisible();

  await page.getByRole("link", { name: "NVIDIA", exact: true }).click();
  await expect(page.getByRole("heading", { name: "NVIDIA", exact: true })).toBeVisible();
  expect(riskRequests.length).toBeGreaterThan(0);

  await page.goBack();
  await expect(page.getByLabel("Search name, legal name or ID")).toHaveValue("nvidia");
  await expect(page.getByText("Showing 1–1 of 1")).toBeVisible();
});

test("C-B: groups duplicate event exposures without double counting and preserves cap on Trace", async ({ page }) => {
  await page.route("**/api/v1/health/detailed", (route) =>
    route.fulfill({ json: { status: "healthy", services: { neo4j: { status: "healthy" } } } }),
  );
  await page.route("**/companies?*", (route) =>
    route.fulfill({ json: { companies: COMPANIES.slice(0, 2), count: 2, limit: 50, offset: 0 } }),
  );
  await page.route("**/companies/nvidia", (route) =>
    route.fulfill({
      json: {
        ...COMPANIES[0],
        seed_source: "sec_filing",
        facilities: ["Santa Clara"],
        products: ["Data center GPUs"],
        materials: [],
        technologies: ["CUDA"],
      },
    }),
  );
  await page.route("**/risk/nvidia?max_hops=2", (route) =>
    route.fulfill({
      json: { company_id: "nvidia", risk_score: 0.715, risk_level: "HIGH", contributing_event_count: 2, max_hops: 2 },
    }),
  );
  await page.route("**/risk/nvidia/exposure?max_hops=2", (route) =>
    route.fulfill({
      json: {
        company_id: "nvidia",
        event_count: 2,
        exposures: [
          {
            event_id: "evt-1",
            event_type: "SUPPLY_DISRUPTION",
            severity: "high",
            timestamp: "2026-12-01T10:00:00Z",
            source: "Reuters",
            confidence: 0.81,
            affected_company_id: "tsmc",
            affected_company_name: "TSMC",
            hop_distance: 2,
            initial_risk: 0.75,
            path_dependency: 1,
            distance_decay: 0.7,
            propagated_risk: 0.525,
            path: [{ company_id: "tsmc", name: "TSMC" }, { company_id: "asml", name: "ASML" }, { company_id: "nvidia", name: "NVIDIA" }],
            evidence_status: "PARTIAL",
          },
          {
            event_id: "evt-1",
            event_type: "SUPPLY_DISRUPTION",
            severity: "high",
            timestamp: "2026-12-01T10:00:00Z",
            source: "Reuters",
            confidence: 0.81,
            affected_company_id: "tsmc",
            affected_company_name: "TSMC",
            hop_distance: 2,
            initial_risk: 0.75,
            path_dependency: 0.8,
            distance_decay: 0.7,
            propagated_risk: 0.4,
            path: [{ company_id: "tsmc", name: "TSMC" }, { company_id: "umc", name: "UMC" }, { company_id: "nvidia", name: "NVIDIA" }],
            evidence_status: "PARTIAL",
          },
          {
            event_id: "evt-2",
            event_type: "FACILITY_OUTAGE",
            severity: "medium",
            timestamp: "2026-12-02T10:00:00Z",
            source: "AP",
            affected_company_id: "amd",
            affected_company_name: "AMD",
            hop_distance: 1,
            initial_risk: 0.5,
            path_dependency: 0.8,
            distance_decay: 1,
            propagated_risk: 0.4,
            path: [{ company_id: "amd", name: "AMD" }, { company_id: "nvidia", name: "NVIDIA" }],
            evidence_status: "AVAILABLE",
          },
        ],
      },
    }),
  );
  await page.route("**/risk/nvidia/history*", (route) =>
    route.fulfill({ json: { company_id: "nvidia", max_hops: 2, points: [], count: 0 } }),
  );

  await page.goto("/#/experiment/live/companies?companyId=nvidia&maxHops=2&eventId=evt-1");
  await expect(page.getByText("2 distinct")).toBeVisible();
  await expect(page.getByText("0.715")).toBeVisible();
  await expect(page.getByText("Other returned paths (1)")).toBeVisible();
  const traceHref = await page.getByRole("link", { name: "Trace", exact: true }).first().getAttribute("href");
  expect(traceHref).toContain("mode=impact");
  expect(traceHref).toContain("eventId=evt-1");
  expect(traceHref).toContain("targetId=nvidia");
  expect(traceHref).toContain("maxHops=2");

  // Sector prompt for semiconductors
  await expect(page.getByRole("button", { name: "Which fab, packaging site or input is named?" })).toBeVisible();
});

test("C-C: failed risk preserves legal identity; Relationships loads lazily and classifies incoming SUPPLIES as suppliers", async ({ page }) => {
  let networkCalls = 0;
  await page.route("**/api/v1/health/detailed", (route) =>
    route.fulfill({ json: { status: "healthy", services: { neo4j: { status: "healthy" } } } }),
  );
  await page.route("**/companies?*", (route) =>
    route.fulfill({ json: { companies: COMPANIES.slice(0, 2), count: 2, limit: 50, offset: 0 } }),
  );
  await page.route("**/companies/nvidia", (route) =>
    route.fulfill({
      json: {
        ...COMPANIES[0],
        facilities: [],
        products: [],
        materials: [],
        technologies: [],
      },
    }),
  );
  await page.route("**/risk/nvidia*", (route) => route.fulfill({ status: 503, json: { detail: "Unavailable" } }));
  await page.route("**/companies/nvidia/network?depth=1", (route) => {
    networkCalls += 1;
    return route.fulfill({
      json: {
        company_id: "nvidia",
        depth: 1,
        nodes: [
          { id: "Company:tsmc", label: "Company", name: "TSMC", properties: { company_id: "tsmc" } },
          { id: "Company:nvidia", label: "Company", name: "NVIDIA", properties: { company_id: "nvidia" } },
          { id: "Company:msft", label: "Company", name: "Microsoft", properties: { company_id: "msft" } },
        ],
        relationships: [
          {
            id: "rel-in",
            source: "Company:tsmc",
            target: "Company:nvidia",
            relationship_type: "SUPPLIES",
            properties: { dependency_weight: 1, weight_source: "default" },
            evidence_status: "PARTIAL",
          },
          {
            id: "rel-out",
            source: "Company:nvidia",
            target: "Company:msft",
            relationship_type: "SUPPLIES",
            properties: { dependency_weight: 0.9, weight_source: "relationship" },
            evidence_status: "AVAILABLE",
          },
        ],
      },
    });
  });

  await page.goto("/#/experiment/live/companies?companyId=nvidia");
  await expect(page.getByText("Legal name: NVIDIA Corporation")).toBeVisible();
  await expect(page.getByText("Aggregate exposure unavailable")).toBeVisible();
  await expect(page.getByText("No facilities returned")).toBeVisible();
  expect(networkCalls).toBe(0);

  await page.getByRole("tab", { name: "Relationships" }).click();
  await expect(page.getByText("Recorded suppliers (incoming SUPPLIES)")).toBeVisible();
  expect(networkCalls).toBe(1);
  await expect(page.locator(".cm3-rel-group").nth(0)).toContainText("TSMC");
  await expect(page.locator(".cm3-rel-group").nth(1)).toContainText("Microsoft");
});
