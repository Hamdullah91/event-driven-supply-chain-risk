import { describe, expect, it } from "vitest";
import { buildGeoModel, type GeoSnapshot } from "../../../geography/geoModel";
import type { IndustryRiskCounts, RiskHistory } from "../../../domain/types";
import {
  buildGeoSections,
  buildHistorySeries,
  companySummaryMatchesCap,
  describeNoneBand,
  formatRankingRange,
  historyMatchesScope,
  matrixBandHeading,
  matrixCellTintLevel,
  maxMatrixCellCount,
  parseRiskUrlState,
  serializeRiskHref,
  sortRiskMatrixRows,
} from "./riskV2Model";

const SAMPLE_MATRIX: IndustryRiskCounts[] = [
  {
    industryId: null,
    name: "Unassigned industry",
    counts: { NONE: 10, LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 },
    companyCount: 10,
  },
  {
    industryId: "semiconductors",
    name: "Semiconductors",
    counts: { NONE: 4, LOW: 1, MEDIUM: 2, HIGH: 0, CRITICAL: 2 },
    companyCount: 9,
  },
  {
    industryId: "aerospace_electronics",
    name: "Aerospace electronics",
    counts: { NONE: 5, LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 },
    companyCount: 5,
  },
];

describe("riskV2Model URL state", () => {
  it("parses and enforces mutual exclusivity between unassigned and industryId", () => {
    const state = parseRiskUrlState(
      new URLSearchParams("lens=heatmap&maxHops=2&industryId=semiconductors&unassigned=true&riskLevel=CRITICAL&offset=25&companyId=tsmc&eventId=evt-1"),
    );
    expect(state).toEqual({
      lens: "heatmap",
      maxHops: 2,
      companyId: "tsmc",
      eventId: "evt-1",
      industryId: undefined,
      unassigned: true,
      riskLevel: "CRITICAL",
      offset: 25,
    });
    const href = serializeRiskHref(state);
    expect(href).toContain("unassigned=true");
    expect(href).not.toContain("industryId=");
    expect(href).toContain("maxHops=2");
    expect(href).toContain("offset=25");
  });

  it("defaults safely on invalid lens, cap, band, and offset", () => {
    const state = parseRiskUrlState(
      new URLSearchParams("lens=bogus&maxHops=9&riskLevel=SEVERE&offset=-5"),
    );
    expect(state.lens).toBe("ranking");
    expect(state.maxHops).toBe(3);
    expect(state.riskLevel).toBeUndefined();
    expect(state.offset).toBe(0);
  });
});

describe("riskV2Model matrix and bands", () => {
  it("sorts matrix alphabetically with Unassigned last and uses None modeled heading", () => {
    const sorted = sortRiskMatrixRows(SAMPLE_MATRIX);
    expect(sorted.map((r) => r.industryId)).toEqual([
      "aerospace_electronics",
      "semiconductors",
      null,
    ]);
    expect(matrixBandHeading("NONE")).toBe("None");
    expect(matrixBandHeading("CRITICAL")).toBe("Critical");
  });

  it("computes single-hue tint levels cleanly without tinting zero", () => {
    const max = maxMatrixCellCount(SAMPLE_MATRIX);
    expect(max).toBe(10);
    expect(matrixCellTintLevel(0, max)).toBe(0);
    expect(matrixCellTintLevel(1, max)).toBe(1);
    expect(matrixCellTintLevel(4, max)).toBe(2);
    expect(matrixCellTintLevel(5, max)).toBe(3);
    expect(matrixCellTintLevel(9, max)).toBe(4);
  });

  it("distinguishes NONE with contributing events from zero-event companies (R-B)", () => {
    expect(describeNoneBand(0)).toBe("0 contributing events");
    expect(describeNoneBand(2)).toBe("Events present · model score 0");
  });

  it("formats ranking ranges without ever displaying 1–0", () => {
    expect(formatRankingRange(0, 0, 0)).toBe("Showing 0 of 0");
    expect(formatRankingRange(25, 0, 25)).toBe("Showing 0 of 25");
    expect(formatRankingRange(0, 25, 51)).toBe("Showing 1–25 of 51");
    expect(formatRankingRange(25, 25, 51)).toBe("Showing 26–50 of 51");
    expect(formatRankingRange(50, 1, 51)).toBe("Showing 51–51 of 51");
  });
});

describe("riskV2Model cross-cap guards & history (R-C)", () => {
  it("rejects mismatched company summary and history caps", () => {
    expect(
      companySummaryMatchesCap(
        { companyId: "nvidia", currentRisk: 0.75, riskLevel: "CRITICAL", contributingEventCount: 2, maxHops: 3 },
        "nvidia",
        1,
      ),
    ).toBe(false);
    expect(
      companySummaryMatchesCap(
        { companyId: "nvidia", currentRisk: 0.5, riskLevel: "HIGH", contributingEventCount: 1, maxHops: 1 },
        "nvidia",
        1,
      ),
    ).toBe(true);
    expect(
      historyMatchesScope(
        { companyId: "nvidia", maxHops: 3, points: [], count: 0, semantics: "EVENT_DERIVED_RECONSTRUCTION" },
        "nvidia",
        1,
      ),
    ).toBe(false);
  });

  it("builds truncated and unknown-total reconstructed history summaries", () => {
    const truncatedHistory: RiskHistory = {
      companyId: "nvidia",
      maxHops: 2,
      count: 2,
      totalPoints: 5,
      limit: 2,
      truncated: true,
      semantics: "EVENT_DERIVED_RECONSTRUCTION",
      points: [
        { timestamp: "2026-12-01T00:00:00Z", currentRisk: 0.25, riskLevel: "MEDIUM", riskBandValid: true, eventId: "evt-1" },
        { timestamp: "2026-12-02T00:00:00Z", currentRisk: 0.5, riskLevel: "HIGH", riskBandValid: true, eventId: "evt-2" },
      ],
    };
    const model = buildHistorySeries(truncatedHistory);
    expect(model.summaryLabel).toBe("Reconstructed from timestamped events · 2 of 5 points");
    expect(model.isTruncated).toBe(true);
    expect(model.hasChart).toBe(true);
    expect(model.isSinglePoint).toBe(false);

    const unknownTotal: RiskHistory = {
      companyId: "tsmc",
      maxHops: 2,
      count: 1,
      semantics: "EVENT_DERIVED_RECONSTRUCTION",
      points: [
        { timestamp: "2026-12-01T00:00:00Z", currentRisk: 0.5, riskLevel: "HIGH", riskBandValid: true, eventId: "evt-1" },
      ],
    };
    const single = buildHistorySeries(unknownTotal);
    expect(single.summaryLabel).toBe("Reconstructed from timestamped events · 1 returned · total unavailable");
    expect(single.isSinglePoint).toBe(true);
  });
});

describe("riskV2Model geography grouping (R-D)", () => {
  it("groups and filters relationships while keeping OCCURS_AT separate from AFFECTS", () => {
    const snapshot: GeoSnapshot = {
      coordinate_precision: "CITY_CONTEXT_ONLY",
      geographic_risk_aggregation: "UNAVAILABLE",
      counts: { Company: 1, Facility: 1, Location: 1, Country: 1, Event: 1, Industry: 0 },
      nodes: [
        { kind: "Company", id: "tsmc", name: "TSMC", city: null, region: null, coordinate_source: null, coordinate_status: "NOT_APPLICABLE", latitude: null, longitude: null, verification_status: null, source_type: null, facility_type: null, severity: null },
        { kind: "Facility", id: "fab-18", name: "Fab 18", city: "Tainan", region: null, coordinate_source: null, coordinate_status: "NOT_APPLICABLE", latitude: null, longitude: null, verification_status: "verified", source_type: null, facility_type: "fab", severity: null },
        { kind: "Location", id: "tainan", name: "Tainan", city: "Tainan", region: "Taiwan", coordinate_source: "geonames", coordinate_status: "CITY_SOURCE_BACKED", latitude: 22.9997, longitude: 120.227, verification_status: null, source_type: null, facility_type: null, severity: null },
        { kind: "Country", id: "tw", name: "Taiwan", city: null, region: null, coordinate_source: null, coordinate_status: "NOT_APPLICABLE", latitude: null, longitude: null, verification_status: null, source_type: null, facility_type: null, severity: null },
        { kind: "Event", id: "evt-1", name: "Power outage", city: null, region: null, coordinate_source: null, coordinate_status: "NOT_APPLICABLE", latitude: null, longitude: null, verification_status: null, source_type: "reuters", facility_type: null, severity: "high" },
      ],
      links: [
        { id: "l1", type: "OPERATES", source_kind: "Company", source_id: "tsmc", target_kind: "Facility", target_id: "fab-18", verification_status: "verified", source: "sec", confidence: 0.9 },
        { id: "l2", type: "LOCATED_IN", source_kind: "Facility", source_id: "fab-18", target_kind: "Location", target_id: "tainan", verification_status: "verified", source: "sec", confidence: null },
        { id: "l3", type: "OCCURS_AT", source_kind: "Event", source_id: "evt-1", target_kind: "Facility", target_id: "fab-18", verification_status: null, source: "reuters", confidence: 0.7 },
        { id: "l4", type: "AFFECTS", source_kind: "Event", source_id: "evt-1", target_kind: "Company", target_id: "tsmc", verification_status: null, source: "reuters", confidence: 0.8 },
      ],
    };

    const model = buildGeoModel(snapshot);
    const sections = buildGeoSections(model, snapshot.nodes, snapshot.links, "tainan");
    expect(sections.find((s) => s.kind === "Facility")?.rows.map((r) => r.link.type)).toEqual([
      "LOCATED_IN",
      "OCCURS_AT",
    ]);

    const allSections = buildGeoSections(model, snapshot.nodes, snapshot.links, "");
    const companyLinks = allSections.find((s) => s.kind === "Company")?.rows.map((r) => r.link.type) ?? [];
    const facilityLinks = allSections.find((s) => s.kind === "Facility")?.rows.map((r) => r.link.type) ?? [];
    expect(companyLinks).toContain("AFFECTS");
    expect(companyLinks).toContain("OPERATES");
    expect(facilityLinks).toContain("OCCURS_AT");
    expect(facilityLinks).not.toContain("AFFECTS");
  });
});
