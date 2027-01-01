import { describe, expect, it } from "vitest";
import type { ImpactAnalysis, ImpactPathEdge, StructureGraph } from "../domain/types";
import { projectImpact, impactVisibility } from "./impactProjection";
import { filterStructure, nodeRendererId, edgeRendererId, projectStructure } from "./structureProjection";
import {
  adaptProjectionToNvl,
  b1EntityStyles,
  b1ImpactColors,
  IMPACT_LANE_SPACING,
} from "./nvlAdapter";

const edge = (id: string, a: string, b: string): ImpactPathEdge => ({
  id,
  sourceCompanyId: a,
  targetCompanyId: b,
  dependencyWeight: 0.8,
  weightSource: "relationship",
  evidence: { availability: "AVAILABLE", source: "filing" },
});

function sampleStructure(): StructureGraph {
  return {
    focus: { id: "tsmc", type: "Company", name: "TSMC" },
    depth: 2,
    nodes: [
      { id: "company:tsmc", entityId: "tsmc", entityType: "Company", label: "TSMC", metadata: {} },
      { id: "company:nvidia", entityId: "nvidia", entityType: "Company", label: "NVIDIA", metadata: {} },
      { id: "facility:fab18", entityId: "fab18", entityType: "Facility", label: "Fab 18", metadata: {} },
      { id: "event:e1", entityId: "e1", entityType: "Event", label: "e1", metadata: { event_type: "FACILITY_OUTAGE" } },
    ],
    edges: [
      { id: "r1", type: "SUPPLIES", sourceId: "company:tsmc", targetId: "company:nvidia", directed: true, weight: 0.9, metadata: {} },
      { id: "r2", type: "OPERATES", sourceId: "company:tsmc", targetId: "facility:fab18", directed: true, metadata: {} },
      { id: "r3", type: "AFFECTS", sourceId: "event:e1", targetId: "company:tsmc", directed: true, metadata: {} },
    ],
  };
}

function sampleImpact(maxHops: 2 | 3 = 3): ImpactAnalysis {
  const paths = [
    { pathId: "p0", nodes: [{ id: "tsmc", name: "TSMC" }], edges: [], trace: { hop: 0, propagatedRisk: 0.75 } },
    { pathId: "p1", nodes: [{ id: "tsmc", name: "TSMC" }, { id: "nvidia", name: "NVIDIA" }], edges: [edge("e01", "tsmc", "nvidia")], trace: { hop: 1, propagatedRisk: 0.6 } },
    { pathId: "p2", nodes: [{ id: "tsmc", name: "TSMC" }, { id: "nvidia", name: "NVIDIA" }, { id: "msft", name: "Microsoft" }], edges: [edge("e01", "tsmc", "nvidia"), edge("e12", "nvidia", "msft")], trace: { hop: 2, propagatedRisk: 0.336 } },
    ...(maxHops === 3
      ? [{ pathId: "p3", nodes: [{ id: "tsmc", name: "TSMC" }, { id: "nvidia", name: "NVIDIA" }, { id: "msft", name: "Microsoft" }, { id: "acme", name: "Acme" }], edges: [edge("e01", "tsmc", "nvidia"), edge("e12", "nvidia", "msft"), edge("e23", "msft", "acme")], trace: { hop: 3, propagatedRisk: 0.188 } }]
      : []),
  ];
  return {
    origin: { kind: "Event", id: "evt-1", name: "FACILITY_OUTAGE" },
    maxHops,
    metricType: "PROPAGATED_RISK",
    directCompanies: [{ id: "tsmc", name: "TSMC", type: "Company" }],
    paths,
    targets: paths.map((p, i) => ({
      company: { id: p.nodes.at(-1)!.id!, name: p.nodes.at(-1)!.name, type: "Company" },
      hop: p.trace.hop,
      propagatedRisk: p.trace.propagatedRisk,
      riskLevel: i === 0 ? "CRITICAL" : i === 1 ? "HIGH" : i === 2 ? "MEDIUM" : "LOW",
      pathId: p.pathId,
    })),
  };
}

describe("NVL adapter (B1 Light)", () => {
  it("adapts real Structure nodes and directed edges with canonical IDs and entity colors", () => {
    const raw = sampleStructure();
    const before = JSON.stringify(raw);
    const proj = projectStructure(raw);
    if (!proj.ok) throw new Error(proj.reason);
    const visible = filterStructure(proj.value, "ALL", "ALL");

    const adapted = adaptProjectionToNvl({
      projection: proj.value,
      visible,
      mode: "structure",
      selectedRendererId: nodeRendererId("company:tsmc"),
    });

    expect(JSON.stringify(raw)).toBe(before);
    expect(adapted.nodes).toHaveLength(4);
    expect(adapted.rels).toHaveLength(3);
    expect(adapted.nodes.find((n) => n.id === nodeRendererId("company:tsmc"))).toMatchObject({
      color: b1EntityStyles.Company.color,
      selected: true,
      disabled: false,
    });
    expect(adapted.nodes.find((n) => n.id === nodeRendererId("facility:fab18"))).toMatchObject({
      color: b1EntityStyles.Facility.color,
    });
    expect(adapted.rels.find((r) => r.id === edgeRendererId("r1"))).toMatchObject({
      from: nodeRendererId("company:tsmc"),
      to: nodeRendererId("company:nvidia"),
      caption: "SUPPLIES",
    });
    expect(adapted.positions).toHaveLength(4);
    expect(adapted.hopLanes).toHaveLength(0);
  });

  it("lays out Impact mode into strictly separated horizontal hop lanes (H0..H3 and H0..H2)", () => {
    for (const maxHops of [2, 3] as const) {
      const analysis = sampleImpact(maxHops);
      const proj = projectImpact(analysis);
      const visible = impactVisibility(proj, analysis.targets, undefined, true);

      const adapted = adaptProjectionToNvl({
        projection: proj,
        visible,
        mode: "impact",
        selectedRendererId: null,
      });

      expect(adapted.hopLanes.map((l) => l.hop)).toEqual(maxHops === 3 ? [0, 1, 2, 3] : [0, 1, 2]);
      const posById = new Map(adapted.positions!.map((p) => [p.id, p]));
      expect(posById.get(nodeRendererId("company:nvidia"))!.x! - posById.get(nodeRendererId("company:tsmc"))!.x!).toBe(IMPACT_LANE_SPACING);
      expect(posById.get(nodeRendererId("company:msft"))!.x! - posById.get(nodeRendererId("company:nvidia"))!.x!).toBe(IMPACT_LANE_SPACING);
      if (maxHops === 3) {
        expect(posById.get(nodeRendererId("company:acme"))!.x! - posById.get(nodeRendererId("company:msft"))!.x!).toBe(IMPACT_LANE_SPACING);
      }

      expect(adapted.nodes.find((n) => n.id === nodeRendererId("company:tsmc"))?.color).toBe(b1ImpactColors.CRITICAL);
      expect(adapted.nodes.find((n) => n.id === nodeRendererId("company:nvidia"))?.color).toBe(b1ImpactColors.HIGH);
      expect(adapted.nodes.every((n) => n.pinned)).toBe(true);
    }
  });

  it("mutes non-path elements when an explicit Impact path is emphasized", () => {
    const analysis = sampleImpact(3);
    const proj = projectImpact(analysis);
    const visible = impactVisibility(proj, analysis.targets, analysis.paths[1], true);
    const emphasis = proj.pathIds.get("p1")!;

    const adapted = adaptProjectionToNvl({
      projection: proj,
      visible,
      mode: "impact",
      selectedRendererId: nodeRendererId("company:nvidia"),
      emphasisIds: emphasis,
    });

    expect(adapted.nodes.find((n) => n.id === nodeRendererId("company:tsmc"))?.disabled).toBe(false);
    expect(adapted.nodes.find((n) => n.id === nodeRendererId("company:nvidia"))?.disabled).toBe(false);
    expect(adapted.nodes.find((n) => n.id === nodeRendererId("company:acme"))?.disabled).toBe(true);
    expect(adapted.rels.find((r) => r.id === edgeRendererId("e01"))?.color).toBe("#1D4ED8");
    expect(adapted.rels.find((r) => r.id === edgeRendererId("e23"))?.disabled).toBe(true);
  });

  it("suppresses implicit edge labels on dense Structure graphs while preserving selected edge labels", () => {
    const nodes = [
      { id: "a", entityId: "a", entityType: "Company" as const, label: "Hub", metadata: {} },
      ...Array.from({ length: 18 }, (_, i) => ({ id: `n${i}`, entityId: `n${i}`, entityType: "Company" as const, label: `Supplier ${i}`, metadata: {} })),
    ];
    const edges = Array.from({ length: 18 }, (_, i) => ({
      id: `e${i}`,
      type: "SUPPLIES",
      sourceId: "a",
      targetId: `n${i}`,
      directed: true as const,
      metadata: {},
    }));
    const proj = projectStructure({ focus: { id: "a", type: "Company", name: "Hub" }, depth: 1, nodes, edges });
    if (!proj.ok) throw new Error(proj.reason);
    const visible = filterStructure(proj.value, "ALL", "ALL");

    const unselected = adaptProjectionToNvl({ projection: proj.value, visible, mode: "structure", selectedRendererId: null });
    expect(unselected.showDenseHint).toBe(true);
    expect(unselected.rels.every((r) => r.caption === undefined)).toBe(true);

    const selected = adaptProjectionToNvl({ projection: proj.value, visible, mode: "structure", selectedRendererId: edgeRendererId("e5") });
    expect(selected.rels.find((r) => r.id === edgeRendererId("e5"))?.caption).toBe("SUPPLIES");
    expect(selected.rels.find((r) => r.id === edgeRendererId("e0"))?.caption).toBeUndefined();
  });
});
