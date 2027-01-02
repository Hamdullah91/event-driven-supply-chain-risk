import { describe, expect, it } from "vitest";
import type { ImpactAnalysis, StructureGraph } from "../../../domain/types";
import { projectImpact } from "../../../graph/impactProjection";
import { projectStructure } from "../../../graph/structureProjection";
import {
  NETWORK_MAX_EDGES,
  NETWORK_MAX_NODES,
  applyImpactBudget,
  applyStructureBudget,
  buildNetworkBriefText,
  filterStructureWithDirection,
  formatWeightSource,
  impactRouteFingerprint,
  parseHopParam,
  pathWeightCaveat,
  validateImpactCounts,
} from "./networkV2Model";

function makeStructure(): StructureGraph {
  return {
    focus: { id: "a", type: "Company", name: "Alpha" },
    depth: 1,
    nodes: [
      { id: "company:a", entityId: "a", entityType: "Company", label: "Alpha", metadata: {} },
      { id: "company:b", entityId: "b", entityType: "Company", label: "Beta", metadata: {} },
      { id: "company:c", entityId: "c", entityType: "Company", label: "Gamma", metadata: {} },
    ],
    edges: [
      {
        id: "e1",
        type: "SUPPLIES",
        sourceId: "company:a",
        targetId: "company:b",
        directed: true,
        weight: 1,
        weightSource: "default",
        evidence: { availability: "AVAILABLE" },
        metadata: {},
      },
      {
        id: "e2",
        type: "DEPENDS_ON",
        sourceId: "company:c",
        targetId: "company:a",
        directed: true,
        evidence: { availability: "PARTIAL" },
        metadata: {},
      },
    ],
  };
}

function makeControlledEventImpact(overrides?: Partial<ImpactAnalysis>): ImpactAnalysis {
  return {
    origin: { kind: "Event", id: "evt-1", name: "FACILITY_OUTAGE" },
    maxHops: 3,
    metricType: "PROPAGATED_RISK",
    severity: "high",
    directCompanies: [{ id: "a", type: "Company", name: "Alpha" }],
    hopCounts: { "0": 1, "1": 1, "2": 1, "3": 1 },
    targets: [
      { company: { id: "a", type: "Company", name: "Alpha" }, hop: 0, propagatedRisk: 0.75, riskLevel: "CRITICAL", pathId: "p0" },
      { company: { id: "b", type: "Company", name: "Beta" }, hop: 1, propagatedRisk: 0.75, riskLevel: "CRITICAL", pathId: "p1" },
      { company: { id: "c", type: "Company", name: "Gamma" }, hop: 2, propagatedRisk: 0.525, riskLevel: "HIGH", pathId: "p2" },
      { company: { id: "d", type: "Company", name: "Delta" }, hop: 3, propagatedRisk: 0.3675, riskLevel: "MEDIUM", pathId: "p3" },
    ],
    paths: [
      { pathId: "p0", nodes: [{ id: "a", name: "Alpha", type: "Company" }], trace: { hop: 0, initialRisk: 0.75, propagatedRisk: 0.75 } },
      {
        pathId: "p1",
        nodes: [{ id: "a", name: "Alpha", type: "Company" }, { id: "b", name: "Beta", type: "Company" }],
        edges: [{ id: "s1", sourceCompanyId: "a", targetCompanyId: "b", dependencyWeight: 1, weightSource: "default", evidence: { availability: "AVAILABLE" } }],
        trace: { hop: 1, initialRisk: 0.75, combinedPathDependency: 1, distanceDecay: 1, propagatedRisk: 0.75 },
      },
      {
        pathId: "p2",
        nodes: [{ id: "a", name: "Alpha", type: "Company" }, { id: "b", name: "Beta", type: "Company" }, { id: "c", name: "Gamma", type: "Company" }],
        edges: [
          { id: "s1", sourceCompanyId: "a", targetCompanyId: "b", dependencyWeight: 1, weightSource: "default", evidence: { availability: "AVAILABLE" } },
          { id: "s2", sourceCompanyId: "b", targetCompanyId: "c", dependencyWeight: 1, weightSource: "relationship", evidence: { availability: "AVAILABLE" } },
        ],
        trace: { hop: 2, initialRisk: 0.75, combinedPathDependency: 1, distanceDecay: 0.7, propagatedRisk: 0.525 },
      },
      {
        pathId: "p3",
        nodes: [{ id: "a", name: "Alpha", type: "Company" }, { id: "b", name: "Beta", type: "Company" }, { id: "c", name: "Gamma", type: "Company" }, { id: "d", name: "Delta", type: "Company" }],
        edges: [
          { id: "s1", sourceCompanyId: "a", targetCompanyId: "b", dependencyWeight: 1, weightSource: "default", evidence: { availability: "AVAILABLE" } },
          { id: "s2", sourceCompanyId: "b", targetCompanyId: "c", dependencyWeight: 1, weightSource: "relationship", evidence: { availability: "AVAILABLE" } },
          { id: "s3", sourceCompanyId: "c", targetCompanyId: "d", dependencyWeight: 1, weightSource: "default", evidence: { availability: "PARTIAL" } },
        ],
        trace: { hop: 3, initialRisk: 0.75, combinedPathDependency: 1, distanceDecay: 0.49, propagatedRisk: 0.3675 },
      },
    ],
    ...overrides,
  };
}

describe("Network v3.1 model rules (N1–N5)", () => {
  it("keeps depth and maxHops parsing strict with separate defaults", () => {
    expect(parseHopParam("1", 3)).toBe(1);
    expect(parseHopParam("2", 1)).toBe(2);
    expect(parseHopParam("invalid", 1)).toBe(1);
    expect(parseHopParam(null, 3)).toBe(3);
  });

  it("N1: filters Structure direction at focus only while keeping focus visible", () => {
    const projected = projectStructure(makeStructure());
    expect(projected.ok).toBe(true);
    if (!projected.ok) return;

    const incoming = filterStructureWithDirection(projected.value, "ALL", "ALL", "INCOMING");
    expect(incoming.edges.map((e) => e.id)).toEqual(["e2"]);
    expect(incoming.nodes.map((n) => n.entityId).sort()).toEqual(["a", "c"]);

    const outgoing = filterStructureWithDirection(projected.value, "ALL", "ALL", "OUTGOING");
    expect(outgoing.edges.map((e) => e.id)).toEqual(["e1"]);
    expect(outgoing.nodes.map((n) => n.entityId).sort()).toEqual(["a", "b"]);
  });

  it("N2: validates H0–H3 counts and reports missing vs empty direct companies", () => {
    const valid = validateImpactCounts(makeControlledEventImpact());
    expect(valid.valid).toBe(true);
    expect(valid.uniqueCount).toBe(4);
    expect(valid.downstreamCount).toBe(3);
    expect(valid.directState).toBe("present");

    const missingDirect = validateImpactCounts(
      makeControlledEventImpact({ directCompanies: undefined }),
    );
    expect(missingDirect.directState).toBe("missing");

    const emptyDirect = validateImpactCounts(
      makeControlledEventImpact({ directCompanies: [], targets: [], hopCounts: { "0": 0, "1": 0, "2": 0, "3": 0 } }),
    );
    expect(emptyDirect.directState).toBe("empty");

    const mismatch = validateImpactCounts(
      makeControlledEventImpact({ hopCounts: { "0": 1, "1": 2, "2": 1, "3": 1 } }),
    );
    expect(mismatch.valid).toBe(false);
  });

  it("N3: detects parallel edge swaps via fingerprint and distinguishes Recorded vs Default 1.0", () => {
    const impact = makeControlledEventImpact();
    const p2 = impact.paths.find((p) => p.pathId === "p2")!;
    expect(formatWeightSource("relationship")).toBe("Recorded");
    expect(formatWeightSource("default")).toBe("Default");
    expect(formatWeightSource(undefined)).toBe("Not returned");
    expect(pathWeightCaveat(p2, 2)).toBe("1 default weight");
    expect(pathWeightCaveat(impact.paths[0], 0)).toBe("Direct · 0 edges");

    const fpBefore = impactRouteFingerprint(impact, p2);
    const swappedPath = {
      ...p2,
      edges: [
        { ...p2.edges![0], id: "s1-alt" },
        p2.edges![1],
      ],
    };
    expect(impactRouteFingerprint(impact, swappedPath)).not.toBe(fpBefore);
  });

  it("N4: enforces 50-node / 80-edge budget while prioritizing selected edge and complete paths", () => {
    const nodes = Array.from({ length: 65 }, (_, i) => ({
      id: `company:c${i}`,
      entityId: `c${i}`,
      entityType: "Company" as const,
      label: `Company ${i}`,
      metadata: {},
    }));
    const edges = Array.from({ length: 64 }, (_, i) => ({
      id: `edge-${i}`,
      type: "SUPPLIES",
      sourceId: `company:c0`,
      targetId: `company:c${i + 1}`,
      directed: true as const,
      evidence: { availability: "AVAILABLE" as const },
      metadata: {},
    }));
    const projected = projectStructure({
      focus: { id: "c0", type: "Company", name: "Company 0" },
      depth: 1,
      nodes,
      edges,
    });
    expect(projected.ok).toBe(true);
    if (!projected.ok) return;

    const visible = filterStructureWithDirection(projected.value, "ALL", "ALL", "ALL");
    const budgeted = applyStructureBudget(
      visible,
      projected.value.focusId,
      { kind: "edge", id: "edge-63" },
    );
    expect(budgeted.nodes.length).toBeLessThanOrEqual(NETWORK_MAX_NODES);
    expect(budgeted.edges.length).toBeLessThanOrEqual(NETWORK_MAX_EDGES);
    expect(budgeted.edges.some((e) => e.id === "edge-63")).toBe(true);
    expect(budgeted.hiddenNodes).toBeGreaterThan(0);

    const impact = makeControlledEventImpact();
    const impProj = projectImpact(impact);
    const impBudget = applyImpactBudget(impProj, impact, impact.targets, impact.paths[2], 3, 2);
    expect(impBudget.nodes.length).toBeLessThanOrEqual(3);
    expect(impBudget.edges.length).toBeLessThanOrEqual(2);
    expect(impBudget.skippedPaths).toBeGreaterThan(0);
  });

  it("N5: formats unknown-severity lead, company-reach multipliers, and pinned references", () => {
    const impact = makeControlledEventImpact({ severity: "unknown" });
    const text = buildNetworkBriefText({
      mode: "impact",
      analysis: impact,
      selectedTarget: impact.targets[2],
      selectedPath: impact.paths[2],
      maxHops: 3,
      judgment: "Insufficient evidence",
      unknowns: "Missing URL",
      nextCheck: "Confirm weight",
      pinnedRefs: ["Edge: s2 [AVAILABLE]", "Edge: s2 [AVAILABLE]"],
    });
    expect(text).toContain("Severity unknown · exposure indeterminate");
    expect(text.match(/Pinned: Edge: s2 \[AVAILABLE\]/g)?.length).toBe(1);

    const companyReach: ImpactAnalysis = {
      origin: { kind: "Company", id: "a", name: "Alpha" },
      maxHops: 2,
      metricType: "TRANSMISSION_FACTOR",
      hopCounts: { "1": 1 },
      targets: [
        { company: { id: "b", type: "Company", name: "Beta" }, hop: 1, transmissionFactor: 1, pathId: "cp1" },
      ],
      paths: [
        { pathId: "cp1", nodes: [{ id: "a", name: "Alpha", type: "Company" }, { id: "b", name: "Beta", type: "Company" }], trace: { hop: 1, combinedPathDependency: 1, distanceDecay: 1 } },
      ],
    };
    const reachText = buildNetworkBriefText({
      mode: "impact",
      analysis: companyReach,
      selectedTarget: companyReach.targets[0],
      selectedPath: companyReach.paths[0],
      maxHops: 2,
      judgment: "Monitor",
      unknowns: "",
      nextCheck: "Verify tier-1 contract",
    });
    expect(reachText).toContain("Transmission factor: 1.000×");
    expect(reachText).not.toContain("Event contribution");
  });
});
