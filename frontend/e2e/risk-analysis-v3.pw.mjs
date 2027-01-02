import { test, expect } from "@playwright/test";

const HEALTH_OK = {
  status: "healthy",
  services: { neo4j: { status: "healthy" }, websocket: { status: "available" } },
};

const MATRIX = [
  {
    industry_id: "ev_batteries",
    name: "EV batteries",
    counts: { NONE: 0, LOW: 0, MEDIUM: 1, HIGH: 0, CRITICAL: 1 },
    company_count: 2,
  },
  {
    industry_id: "semiconductors",
    name: "Semiconductors",
    counts: { NONE: 1, LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 1 },
    company_count: 2,
  },
  {
    industry_id: null,
    name: "Unassigned industry",
    counts: { NONE: 1, LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 },
    company_count: 1,
  },
];

const ROWS_H3 = [
  {
    company_id: "nvidia",
    name: "NVIDIA",
    industries: [
      { id: "semiconductors", name: "Semiconductors" },
      { id: "ev_batteries", name: "EV batteries" },
    ],
    risk_score: 0.75,
    risk_level: "CRITICAL",
    contributing_event_count: 2,
  },
  {
    company_id: "catl",
    name: "CATL",
    industries: [{ id: "ev_batteries", name: "EV batteries" }],
    risk_score: 0.35,
    risk_level: "MEDIUM",
    contributing_event_count: 1,
  },
  {
    company_id: "alpha_none_events",
    name: "Alpha Events Zero",
    industries: [{ id: "semiconductors", name: "Semiconductors" }],
    risk_score: 0,
    risk_level: "NONE",
    contributing_event_count: 1,
  },
  {
    company_id: "beta_unassigned",
    name: "Beta Unassigned",
    industries: [],
    risk_score: 0,
    risk_level: "NONE",
    contributing_event_count: 0,
  },
];

const GEO_SNAPSHOT = {
  coordinate_precision: "CITY_CONTEXT_ONLY",
  geographic_risk_aggregation: "UNAVAILABLE",
  counts: { Company: 1, Facility: 1, Location: 1, Country: 1, Event: 1, Industry: 0 },
  nodes: [
    { kind: "Company", id: "tsmc", name: "TSMC", city: null, region: null, coordinate_source: null, coordinate_status: "NOT_APPLICABLE", latitude: null, longitude: null, verification_status: null, source_type: null, facility_type: null, severity: null },
    { kind: "Facility", id: "fab-18", name: "Fab 18", city: "Tainan", region: null, coordinate_source: null, coordinate_status: "NOT_APPLICABLE", latitude: null, longitude: null, verification_status: "verified", source_type: null, facility_type: "fab", severity: null },
    { kind: "Location", id: "tainan", name: "Tainan", city: "Tainan", region: "Taiwan", coordinate_source: "geonames", coordinate_status: "CITY_SOURCE_BACKED", latitude: 22.9997, longitude: 120.227, verification_status: null, source_type: null, facility_type: null, severity: null },
    { kind: "Country", id: "tw", name: "Taiwan", city: null, region: null, coordinate_source: null, coordinate_status: "NOT_APPLICABLE", latitude: null, longitude: null, verification_status: null, source_type: null, facility_type: null, severity: null },
    { kind: "Event", id: "evt-geo-1", name: "Power outage", city: null, region: null, coordinate_source: null, coordinate_status: "NOT_APPLICABLE", latitude: null, longitude: null, verification_status: null, source_type: "reuters", facility_type: null, severity: "high" },
  ],
  links: [
    { id: "g1", type: "OPERATES", source_kind: "Company", source_id: "tsmc", target_kind: "Facility", target_id: "fab-18", verification_status: "verified", source: "sec", confidence: 0.9 },
    { id: "g2", type: "LOCATED_IN", source_kind: "Facility", source_id: "fab-18", target_kind: "Location", target_id: "tainan", verification_status: "verified", source: "sec", confidence: null },
    { id: "g3", type: "OCCURS_AT", source_kind: "Event", source_id: "evt-geo-1", target_kind: "Facility", target_id: "fab-18", verification_status: null, source: "reuters", confidence: 0.7 },
    { id: "g4", type: "AFFECTS", source_kind: "Event", source_id: "evt-geo-1", target_kind: "Company", target_id: "tsmc", verification_status: null, source: "reuters", confidence: 0.8 },
    { id: "g5", type: "LOCATED_IN", source_kind: "Location", source_id: "tainan", target_kind: "Country", target_id: "tw", verification_status: "verified", source: "geonames", confidence: null },
  ],
};

function mockRanking(route) {
  const url = new URL(route.request().url());
  const maxHops = Number(url.searchParams.get("max_hops") ?? "3");
  const limit = Number(url.searchParams.get("limit") ?? "25");
  const offset = Number(url.searchParams.get("offset") ?? "0");
  const industryId = url.searchParams.get("industry_id");
  const unassigned = url.searchParams.get("unassigned") === "true";
  const riskLevel = url.searchParams.get("risk_level");

  if (industryId && unassigned) {
    return route.fulfill({ status: 422, json: { detail: "Mutually exclusive filters" } });
  }

  const eligible = ROWS_H3.filter((row) => {
    if (unassigned && row.industries.length > 0) return false;
    if (industryId && !row.industries.some((i) => i.id === industryId)) return false;
    if (riskLevel && row.risk_level !== riskLevel) return false;
    return true;
  });

  return route.fulfill({
    json: {
      max_hops: maxHops,
      limit,
      offset,
      population_count: ROWS_H3.length,
      total: eligible.length,
      zero_event_count: 1,
      multi_industry_count: 1,
      rows: eligible.slice(offset, offset + limit),
      matrix: MATRIX,
    },
  });
}

test("R-A & R-B: filters keep population invariants, unassigned never sends industry_id, NONE-with-events stays distinct", async ({ page }) => {
  const seenRankingUrls = [];
  await page.route("**/api/v1/health/detailed", (route) => route.fulfill({ json: HEALTH_OK }));
  await page.route("**/api/v1/risk/ranking*", (route) => {
    seenRankingUrls.push(route.request().url());
    return mockRanking(route);
  });

  await page.goto("/#/experiment/live/risk-analysis");
  await expect(page.getByRole("tablist", { name: "Risk Analysis lenses" })).toBeVisible();

  const strip = page.getByRole("region", { name: "Shared ranking context" });
  await expect(strip).toContainText("4"); // population
  await expect(page.getByText("Events present · model score 0")).toBeVisible();
  await expect(page.getByText("0 contributing events").first()).toBeVisible();

  // Filter to Semiconductors + Critical
  await page.getByLabel("Industry", { exact: true }).selectOption("semiconductors");
  await page.getByLabel("Model band", { exact: true }).selectOption("CRITICAL");
  await expect(strip).toContainText("1"); // filtered matches
  await expect(page.getByRole("table").first()).toContainText("NVIDIA");

  // Population-wide invariants unchanged
  await expect(strip).toContainText("Population4");
  await expect(strip).toContainText("Multiple industries1");

  // Unassigned never sends industry_id
  await page.getByLabel("Model band", { exact: true }).selectOption("");
  await page.getByLabel("Industry", { exact: true }).selectOption("__UNASSIGNED__");
  await expect(page.getByRole("table").first()).toContainText("Beta Unassigned");
  const unassignedUrl = seenRankingUrls.find((u) => u.includes("unassigned=true"));
  expect(unassignedUrl).toBeTruthy();
  expect(unassignedUrl).not.toContain("industry_id=");

  // Matrix cell drill-down and Back focus restoration
  await page.getByRole("tab", { name: "Industry heatmap" }).click();
  await expect(page.getByRole("table").first()).toContainText("Unassigned");
  const cellBtn = page.getByRole("button", { name: /Filter Ranking to Semiconductors, Critical: 1/i });
  await cellBtn.click();
  await expect(page.getByRole("tab", { name: "Ranking" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("table").first()).toContainText("NVIDIA");
  await page.goBack();
  await expect(page.getByRole("tab", { name: "Industry heatmap" })).toHaveAttribute("aria-selected", "true");
});

test("R-C: switching H3 to H1 guards against delayed H3 responses and shows truncated history", async ({ page }) => {
  await page.route("**/api/v1/health/detailed", (route) => route.fulfill({ json: HEALTH_OK }));
  await page.route("**/api/v1/risk/ranking*", (route) => mockRanking(route));
  await page.route("**/companies/nvidia", (route) =>
    route.fulfill({
      json: {
        company_id: "nvidia",
        name: "NVIDIA",
        legal_name: "NVIDIA Corp.",
        entity_type: "core",
        industry_ids: ["semiconductors"],
        facilities: [],
        products: [],
        materials: [],
        technologies: [],
      },
    }),
  );
  await page.route("**/risk/nvidia?max_hops=3", (route) =>
    route.fulfill({
      json: { company_id: "nvidia", risk_score: 0.75, risk_level: "CRITICAL", contributing_event_count: 2, max_hops: 3 },
    }),
  );
  await page.route("**/risk/nvidia?max_hops=1", (route) =>
    route.fulfill({
      json: { company_id: "nvidia", risk_score: 0.5, risk_level: "HIGH", contributing_event_count: 1, max_hops: 1 },
    }),
  );
  await page.route("**/risk/nvidia/exposure?max_hops=3", (route) =>
    route.fulfill({
      json: {
        company_id: "nvidia",
        event_count: 2,
        exposures: [
          { event_id: "evt-1", event_type: "SUPPLY_DISRUPTION", severity: "high", affected_company_id: "tsmc", affected_company_name: "TSMC", hop_distance: 1, initial_risk: 0.75, path_dependency: 1, distance_decay: 1, propagated_risk: 0.75, path: [{ company_id: "tsmc", name: "TSMC" }, { company_id: "nvidia", name: "NVIDIA" }], evidence_status: "AVAILABLE" },
          { event_id: "evt-2", event_type: "FACILITY_OUTAGE", severity: "unknown", affected_company_id: "tsmc", affected_company_name: "TSMC", hop_distance: 2, initial_risk: 0, path_dependency: 1, distance_decay: 0.7, propagated_risk: 0, path: [{ company_id: "tsmc", name: "TSMC" }, { company_id: "nvidia", name: "NVIDIA" }], evidence_status: "PARTIAL" },
        ],
      },
    }),
  );
  await page.route("**/risk/nvidia/exposure?max_hops=1", (route) =>
    route.fulfill({
      json: {
        company_id: "nvidia",
        event_count: 1,
        exposures: [
          { event_id: "evt-1", event_type: "SUPPLY_DISRUPTION", severity: "medium", affected_company_id: "tsmc", affected_company_name: "TSMC", hop_distance: 1, initial_risk: 0.5, path_dependency: 1, distance_decay: 1, propagated_risk: 0.5, path: [{ company_id: "tsmc", name: "TSMC" }, { company_id: "nvidia", name: "NVIDIA" }], evidence_status: "AVAILABLE" },
        ],
      },
    }),
  );
  await page.route("**/risk/nvidia/history?*", (route) => {
    const url = new URL(route.request().url());
    const cap = Number(url.searchParams.get("max_hops") ?? "3");
    return route.fulfill({
      json: {
        company_id: "nvidia",
        max_hops: cap,
        count: 2,
        total_points: 5,
        limit: 2,
        truncated: true,
        points: [
          { timestamp: "2026-12-01T00:00:00Z", event_id: "evt-1", risk_score: cap === 1 ? 0.5 : 0.75, risk_level: cap === 1 ? "HIGH" : "CRITICAL" },
          { timestamp: "2026-12-02T00:00:00Z", event_id: "evt-2", risk_score: cap === 1 ? 0.5 : 0.75, risk_level: cap === 1 ? "HIGH" : "CRITICAL" },
        ],
      },
    });
  });

  await page.goto("/#/experiment/live/risk-analysis?lens=exposure&companyId=nvidia&maxHops=3");
  await expect(page.getByText("0.750").first()).toBeVisible();
  await expect(page.getByText("No event selected")).toBeVisible();
  await expect(page.getByText("Exposure indeterminate")).toBeVisible();
  await expect(page.getByText("Reconstructed from timestamped events · 2 of 5 points")).toBeVisible();

  // Select event in place without navigating away
  await page.getByRole("button", { name: "Supply Disruption" }).click();
  await expect(page.getByText("Selected event contribution · evt-1")).toBeVisible();
  await expect(page.getByText("H1 from TSMC")).toBeVisible();

  // Switch H3 -> H1
  await page.getByRole("button", { name: "H1" }).click();
  await expect(page.getByText("0.500").first()).toBeVisible();
  await expect(page.getByText("evt-2").first()).toBeVisible(); // history table still links evt-2
  await expect(page.getByText("Exposure indeterminate")).toHaveCount(0); // H3 contribution is gone
});

test("R-D: ranking 503 withholds totals and leaves Geography independently accessible", async ({ page }) => {
  await page.route("**/api/v1/health/detailed", (route) => route.fulfill({ json: HEALTH_OK }));
  await page.route("**/api/v1/risk/ranking*", (route) =>
    route.fulfill({ status: 503, json: { detail: "Complete ranking unavailable" } }),
  );
  await page.route("**/api/v1/geography", (route) => route.fulfill({ json: GEO_SNAPSHOT }));

  await page.goto("/#/experiment/live/risk-analysis");
  await expect(page.getByRole("alert")).toContainText("Complete ranking unavailable");

  await page.getByRole("tab", { name: "Geography" }).click();
  await expect(page.getByRole("button", { name: "H1" })).toBeDisabled();
  await expect(page.getByText("Not used in Geography")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Selected city footprint" })).toContainText("Tainan");

  // Filter local geography list with dropdowns (Company, City / Location, Country) and inspect relationship
  await page.getByLabel("Country").selectOption("tw");
  await page.getByLabel("City / Location").selectOption("Tainan");
  await expect(page.getByRole("complementary", { name: "Selected city footprint" })).toContainText("Fab 18");
  await page.getByRole("button", { name: /^Associations \(/ }).click();
  await expect(page.getByRole("table").first()).toContainText("Tainan");
  await page.getByRole("button", { name: "Fab 18" }).first().click();
  await expect(page.getByRole("complementary", { name: "Selected geographic relationship" })).toContainText("LOCATED_IN");
  await expect(page.getByRole("complementary", { name: "Selected geographic relationship" })).toContainText("City source-backed");
});

test("Responsive & live overflow check: 390px mobile and 1440px desktop have no horizontal page overflow", async ({ page }) => {
  await page.route("**/api/v1/health/detailed", (route) => route.fulfill({ json: HEALTH_OK }));
  await page.route("**/api/v1/risk/ranking*", (route) => mockRanking(route));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/experiment/live/risk-analysis");
  await expect(page.getByRole("tablist", { name: "Risk Analysis lenses" })).toBeVisible();
  const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(desktopOverflow).toBeLessThanOrEqual(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("region", { name: "Ranking records" })).toBeVisible();
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(mobileOverflow).toBeLessThanOrEqual(1);

  // Matrix mobile cards render cleanly
  await page.getByRole("tab", { name: "Industry heatmap" }).click();
  await expect(page.getByRole("region", { name: "Industry counts list" })).toBeVisible();
});
