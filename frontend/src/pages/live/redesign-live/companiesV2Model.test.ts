import { describe, expect, it } from "vitest";
import type { ExposureContribution, StructureGraph } from "../../../domain/types";
import {
  buildCompanyBriefText,
  formatCompanyRiskBand,
  formatScoreWithPrecision,
  groupExposureContributions,
  isDifferentLegalName,
  partitionCompanyRelationships,
  reconcileContributionCounts,
  sectorCheckPrompts,
} from "./companiesV2Model";

function makeExposure(overrides: Partial<ExposureContribution>): ExposureContribution {
  return {
    exposureId: overrides.exposureId ?? "exp-1",
    eventId: overrides.eventId ?? "evt-1",
    eventType: overrides.eventType ?? "SUPPLY_DISRUPTION",
    severity: overrides.severity ?? "high",
    sourceEntity: overrides.sourceEntity ?? { id: "tsmc", type: "Company", name: "TSMC" },
    targetCompany: overrides.targetCompany ?? { id: "nvidia", type: "Company", name: "NVIDIA" },
    hop: overrides.hop ?? 1,
    initialRisk: overrides.initialRisk ?? 0.75,
    combinedPathDependency: overrides.combinedPathDependency ?? 1,
    distanceDecay: overrides.distanceDecay ?? 1,
    propagatedRisk: overrides.propagatedRisk ?? 0.75,
    path: overrides.path ?? [
      { id: "tsmc", type: "Company", name: "TSMC" },
      { id: "nvidia", type: "Company", name: "NVIDIA" },
    ],
    evidence: overrides.evidence ?? { availability: "PARTIAL", eventId: overrides.eventId ?? "evt-1" },
    ...overrides,
  };
}

describe("companiesV2Model", () => {
  it("groups 3 exposure rows into 2 distinct event groups using strongest unrounded contribution (C-B)", () => {
    const groups = groupExposureContributions([
      makeExposure({ exposureId: "e1-weak", eventId: "evt-1", hop: 2, propagatedRisk: 0.4 }),
      makeExposure({ exposureId: "e1-strong", eventId: "evt-1", hop: 1, propagatedRisk: 0.525 }),
      makeExposure({ exposureId: "e2", eventId: "evt-2", hop: 2, propagatedRisk: 0.6 }),
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0].eventId).toBe("evt-2");
    expect(groups[1].eventId).toBe("evt-1");
    expect(groups[1].primary.exposureId).toBe("e1-strong");
    expect(groups[1].otherPaths).toHaveLength(1);
    expect(groups[1].otherPaths[0].exposureId).toBe("e1-weak");
    expect(groups[1].hasTieForStrongest).toBe(false);
  });

  it("flags equal highest contributions when duplicate event rows tie", () => {
    const groups = groupExposureContributions([
      makeExposure({ exposureId: "e1-a", eventId: "evt-1", propagatedRisk: 0.525 }),
      makeExposure({ exposureId: "e1-b", eventId: "evt-1", propagatedRisk: 0.525 }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].hasTieForStrongest).toBe(true);
    expect(groups[0].otherPaths).toHaveLength(1);
  });

  it("reconciles counts only at matching maxHops and flags discrepancies", () => {
    const groups = groupExposureContributions([
      makeExposure({ exposureId: "e1", eventId: "evt-1" }),
      makeExposure({ exposureId: "e2", eventId: "evt-2" }),
    ]);
    expect(
      reconcileContributionCounts(
        groups,
        { eventCount: 2, maxHops: 2 },
        { contributingEventCount: 2, maxHops: 2 },
        2,
      ).reconciled,
    ).toBe(true);
    expect(
      reconcileContributionCounts(
        groups,
        { eventCount: 3, maxHops: 2 },
        { contributingEventCount: 2, maxHops: 2 },
        2,
      ).reconciled,
    ).toBe(false);
    // Ignores stale cap
    expect(
      reconcileContributionCounts(
        groups,
        { eventCount: 99, maxHops: 3 },
        { contributingEventCount: 99, maxHops: 3 },
        2,
      ).reconciled,
    ).toBe(true);
  });

  it("separates incoming SUPPLIES as suppliers, outgoing SUPPLIES as customers, and DEPENDS_ON separately (C-C)", () => {
    const graph: StructureGraph = {
      focus: { id: "nvidia", type: "Company", name: "NVIDIA" },
      depth: 1,
      nodes: [
        { id: "c:tsmc", entityId: "tsmc", entityType: "Company", label: "TSMC", metadata: {} },
        { id: "c:nvidia", entityId: "nvidia", entityType: "Company", label: "NVIDIA", metadata: {} },
        { id: "c:msft", entityId: "msft", entityType: "Company", label: "Microsoft", metadata: {} },
        { id: "c:asml", entityId: "asml", entityType: "Company", label: "ASML", metadata: {} },
      ],
      edges: [
        { id: "r1", type: "SUPPLIES", sourceId: "c:tsmc", targetId: "c:nvidia", directed: true, weight: 1, weightSource: "default", metadata: {} },
        { id: "r2", type: "SUPPLIES", sourceId: "c:nvidia", targetId: "c:msft", directed: true, weight: 0.8, weightSource: "relationship", metadata: {} },
        { id: "r3", type: "DEPENDS_ON", sourceId: "c:nvidia", targetId: "c:asml", directed: true, metadata: {} },
      ],
    };

    const grouped = partitionCompanyRelationships(graph, "nvidia");
    expect(grouped.suppliers.map((r) => r.sourceName)).toEqual(["TSMC"]);
    expect(grouped.suppliers[0].weightSourceLabel).toBe("Default");
    expect(grouped.customers.map((r) => r.targetName)).toEqual(["Microsoft"]);
    expect(grouped.customers[0].weightSourceLabel).toBe("Recorded");
    expect(grouped.otherRelationships.map((r) => r.edge.type)).toEqual(["DEPENDS_ON"]);
  });

  it("returns sector-specific editable prompts only for known memberships", () => {
    expect(sectorCheckPrompts(["semiconductors"])[0]).toBe("Which fab, packaging site or input is named?");
    expect(sectorCheckPrompts(["semiconductors"]).length).toBeGreaterThanOrEqual(2);
    expect(sectorCheckPrompts(["ev_batteries"])[0]).toBe("Which material, cell or pack is connected to this firm?");
    expect(sectorCheckPrompts(["ev_batteries"]).length).toBeGreaterThanOrEqual(2);
    expect(sectorCheckPrompts(["aerospace_electronics"])[0]).toBe(
      "Which component and approved source need confirmation?",
    );
    expect(sectorCheckPrompts(["aerospace_electronics"]).length).toBeGreaterThanOrEqual(2);
    expect(sectorCheckPrompts(undefined)[0]).toBe("Which recorded dependency should be checked?");
    expect(sectorCheckPrompts(undefined).length).toBeGreaterThanOrEqual(2);
  });

  it("reports Band unavailable for invalid risk band and avoids rounding across boundaries", () => {
    expect(formatCompanyRiskBand({ riskLevel: "NONE", riskBandValid: false, rawRiskLevel: "EXTREME" })).toEqual({
      label: "Band unavailable",
      tone: "none",
      valid: false,
    });
    expect(formatScoreWithPrecision(0.2499)).toBe("0.2499");
    expect(formatScoreWithPrecision(0.0001)).toBe("< 0.001");
    expect(isDifferentLegalName({ name: "NVIDIA", legalName: "NVIDIA Corporation" })).toBe(true);
    expect(isDifferentLegalName({ name: "NVIDIA", legalName: "nvidia" })).toBe(false);
  });

  it("leads copied brief with uncertainty notice for unknown-severity event", () => {
    const groups = groupExposureContributions([
      makeExposure({ eventId: "evt-u", severity: "unknown", propagatedRisk: 0, hop: 0 }),
    ]);
    const text = buildCompanyBriefText({
      company: {
        companyId: "nvidia",
        name: "NVIDIA",
        facilities: [],
        products: [],
        materials: [],
        technologies: [],
      },
      maxHops: 2,
      referringGroup: groups[0],
      referringEventId: "evt-u",
      draft: {
        sourceChecked: "",
        unknowns: "No source URL",
        conclusion: "Insufficient evidence",
        nextCheck: "Check filing",
      },
      readTimeUtc: "2027-01-02 02:00 UTC",
    });
    expect(text.startsWith("UNCERTAINTY LEAD: Severity unknown")).toBe(true);
    expect(text).toContain("Source not independently checked");
    expect(text).toContain("Insufficient evidence");
  });
});
