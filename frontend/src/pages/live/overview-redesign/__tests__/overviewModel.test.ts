import { describe, expect, it } from "vitest";
import { OVERVIEW_FIXTURE_SCENARIOS } from "../overviewFixtures";
import {
  buildBriefSummary,
  buildExposureRows,
  buildPropagationPreview,
  computeMetrics,
  formatScore,
} from "../overviewModel";
import { eventDetailHref, eventNetworkHref } from "../overviewRoutes";

describe("overviewModel", () => {
  it("computes H0 direct vs H1–H3 potential exposure separately and preserves peak risk", () => {
    const scenario = OVERVIEW_FIXTURE_SCENARIOS["h3-controlled"];
    const event = scenario.events[0];
    const impact = scenario.impactsByEventId[event.eventId];
    const brief = buildBriefSummary(event, impact);

    expect(brief.directCount).toBe(1);
    expect(brief.potentialExposureCount).toBe(7);
    expect(brief.peakEventRisk).toBe(1.0);
    expect(brief.severity).toBe("critical");
    expect(brief.confidencePct).toBe("92%");
  });

  it("keeps unknown severity distinct from zero and handles missing confidence", () => {
    const scenario = OVERVIEW_FIXTURE_SCENARIOS["h3-controlled"];
    const event = scenario.events.find((e) => e.eventId === "fx-evt-005")!;
    const impact = scenario.impactsByEventId[event.eventId];
    const brief = buildBriefSummary(event, impact);

    expect(brief.severity).toBe("unknown");
    expect(brief.confidencePct).toBeNull();
    expect(brief.peakEventRisk).toBe(0);
    expect(formatScore(brief.peakEventRisk)).toBe("0.000");
  });

  it("builds bounded H0–H3 layered preview and flags partial edge evidence", () => {
    const scenario = OVERVIEW_FIXTURE_SCENARIOS["h3-controlled"];
    const impact = scenario.impactsByEventId["fx-evt-002"];
    const preview = buildPropagationPreview(impact, "cmp-rivian", "p-002-rivn");

    expect(preview.status).toBe("ready");
    expect(preview.columns[0].map((n) => n.companyId)).toEqual(["cmp-catl"]);
    expect(preview.columns[1].map((n) => n.companyId)).toEqual(["cmp-tesla"]);
    expect(preview.columns[2].map((n) => n.companyId)).toEqual(["cmp-rivian"]);
    expect(preview.columns[3]).toEqual([]);
    expect(preview.selectedPathPartial).toBe(true);
    expect(preview.partialPathIds.has("p-002-rivn")).toBe(true);
  });

  it("enforces deterministic 20-node cap without inventing edges", () => {
    const scenario = OVERVIEW_FIXTURE_SCENARIOS["h3-controlled"];
    const impact = scenario.impactsByEventId["fx-evt-001"];
    const preview = buildPropagationPreview(impact, null, null, 3);

    expect(preview.status).toBe("ready");
    expect(preview.shownCompanyCount).toBeLessThanOrEqual(3);
    expect(preview.truncatedNodeCount).toBe(
      preview.totalReturnedCompanies - preview.shownCompanyCount,
    );
  });

  it("handles empty scenario without fabricating targets or events", () => {
    const scenario = OVERVIEW_FIXTURE_SCENARIOS.empty;
    const metrics = computeMetrics(
      scenario.companyCount,
      scenario.recordedEventsCount,
      scenario.ranking,
    );
    const preview = buildPropagationPreview(null, null, null);
    const exposure = buildExposureRows(null, new Set());

    expect(metrics.recordedEvents).toBe(0);
    expect(metrics.companiesWithEvents).toBe(0);
    expect(metrics.criticalCurrentRisk).toBe(0);
    expect(preview.status).toBe("empty");
    expect(exposure.rows).toEqual([]);
  });

  it("orders selected-event exposure table by propagated risk desc with deterministic tie-break", () => {
    const scenario = OVERVIEW_FIXTURE_SCENARIOS["h3-controlled"];
    const impact = scenario.impactsByEventId["fx-evt-001"];
    const { rows, totalTargets } = buildExposureRows(impact, new Set(), 5);

    expect(totalTargets).toBe(8);
    expect(rows).toHaveLength(5);
    expect(rows[0].companyId).toBe("cmp-tsmc");
    expect(rows[1].companyId).toBe("cmp-nvidia");
    expect(rows[4].companyId).toBe("cmp-foxconn");
  });

  it("generates canonical HashRouter URLs", () => {
    expect(eventDetailHref("fx-evt-001")).toBe("#/events/fx-evt-001");
    expect(
      eventNetworkHref("fx-evt-001", { targetId: "cmp-nvidia", pathId: "p-001-nvda" }),
    ).toBe(
      "#/network?mode=impact&focusType=Event&focusId=fx-evt-001&eventId=fx-evt-001&maxHops=3&targetId=cmp-nvidia&pathId=p-001-nvda",
    );
  });
});
