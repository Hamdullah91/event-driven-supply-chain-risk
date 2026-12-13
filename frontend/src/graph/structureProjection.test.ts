import cytoscape from "cytoscape";
import { describe, expect, it } from "vitest";
import type { GraphEdge, GraphNode, StructureGraph } from "../domain/types";
import { filterStructure, nodeRendererId, edgeRendererId, projectStructure, selectionFromInspector } from "./structureProjection";
import { newRendererState, syncStructureRenderer } from "./rendererSync";
import { structureStyles } from "./rendererStyles";

const node = (id: string, entityType: GraphNode["entityType"] = "Company", entityId = id): GraphNode =>
  ({ id, entityId, entityType, label: id, metadata: {} });
const edge = (id: string, sourceId: string, targetId: string, type = "SUPPLIES"): GraphEdge =>
  ({ id, sourceId, targetId, type, directed: true, metadata: {} });
function graph(): StructureGraph {
  return {
    focus: { id: "a", type: "Company", name: "Alpha" }, depth: 1,
    nodes: [node("a"), node("b"), node("facility:a", "Facility", "a"), node("isolated")],
    edges: [edge("a", "a", "b"), edge("parallel", "a", "b"), edge("reverse", "b", "a", "DEPENDS_ON"),
      edge("facility", "a", "facility:a", "OPERATES"), edge("self", "a", "a")],
  };
}
function projected(value: StructureGraph) {
  const result = projectStructure(value);
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

describe("Phase 4B validated Structure projection", () => {
  it("preserves directed parallel/self-loop edges, namespaced identities and metadata without mutating domain objects", () => {
    const input = graph();
    input.edges[0].weight = 0;
    input.edges[0].confidence = 0.8;
    input.edges[0].weightSource = "relationship";
    input.edges[0].evidence = { availability: "PARTIAL", source: "fixture" };
    const before = JSON.stringify(input);
    const result = projected(input);
    expect(result.focusId).toBe(nodeRendererId("a"));
    expect(result.elements).toHaveLength(9);
    const e = result.elements.find(element => element.data.id === edgeRendererId("a"))!;
    expect(e.data).toMatchObject({ domainId: "a", source: nodeRendererId("a"), target: nodeRendererId("b"),
      weight: 0, confidence: 0.8, weightSource: "relationship", evidence: { availability: "PARTIAL" } });
    expect(result.elements.find(element => element.data.id === edgeRendererId("reverse"))?.data).toMatchObject({ source: nodeRendererId("b"), target: nodeRendererId("a") });
    expect(JSON.stringify(input)).toBe(before);
  });

  it("deduplicates identical IDs but rejects conflicting identity or missing endpoints", () => {
    const input = graph();
    const duplicate = projected({ ...input, nodes: [...input.nodes, input.nodes[0]], edges: [...input.edges, input.edges[0]] });
    expect(duplicate.duplicateCount).toBe(2);
    expect(duplicate.edges).toHaveLength(5);
    expect(projectStructure({ ...input, edges: [...input.edges, edge("a", "b", "a")] }).ok).toBe(false);
    expect(projectStructure({ ...input, edges: [...input.edges, edge("bad", "a", "missing")] }).ok).toBe(false);
    expect(projectStructure({ ...input, nodes: [...input.nodes, node("another", "Company", "a")] }).ok).toBe(false);
    expect(projectStructure({ ...input, nodes: [node("b")], edges: [] }).ok).toBe(false);
  });

  it("distinguishes empty and isolated graphs", () => {
    const input = graph();
    expect(projected({ ...input, nodes: [], edges: [] }).focusId).toBeNull();
    const isolated = projected({ ...input, nodes: [node("a")], edges: [] });
    expect(isolated.nodes).toHaveLength(1);
    expect(isolated.edges).toHaveLength(0);
  });

  it("filters incident edges without changing returned topology; matches Inspector by type and ID", () => {
    const input = projected(graph());
    const filtered = filterStructure(input, "Facility", "ALL");
    expect(filtered.nodes).toHaveLength(1);
    expect(filtered.edges).toHaveLength(0);
    expect(selectionFromInspector(filtered, { kind: "entity", entityType: "Company", id: "a" })).toBeNull();
    expect(selectionFromInspector(filtered, { kind: "entity", entityType: "Facility", id: "a" })).toEqual({ kind: "node", id: "facility:a" });
    const supplies = filterStructure(input, "ALL", "SUPPLIES");
    expect(supplies.edges).toHaveLength(3);
    expect(selectionFromInspector(supplies, { kind: "relationship", id: "reverse" })).toBeNull();
    expect(input.edges).toHaveLength(5);
  });

  it("uses actual Event type for compact label and retains full canonical ID", () => {
    const input = graph();
    const event = { ...node("uuid", "Event"), metadata: { event_type: "FACILITY_OUTAGE" } };
    const result = projected({ ...input, nodes: [...input.nodes, event] });
    expect(result.elements.find(e => e.data.id === nodeRendererId("uuid"))?.data).toMatchObject({
      label: "FACILITY_OUTAGE · uuid", entityId: "uuid", fullLabel: "uuid", entityType: "Event",
    });
  });

  it("keeps topology, layout and viewport independent of filtering and selection in actual Cytoscape", () => {
    const input = projected(graph());
    const cy = cytoscape({ headless: true, styleEnabled: true, style: structureStyles, layout: { name: "preset" }, minZoom: 0.15, maxZoom: 3 });
    const state = newRendererState();
    try {
      const all = filterStructure(input, "ALL", "ALL");
      syncStructureRenderer(cy, state, input, all.ids, null, 0, false);
      expect(cy.nodes().length).toBe(4);
      expect(cy.edges().length).toBe(5);
      expect(state.layoutCount).toBe(1);
      const pos = { ...cy.getElementById(nodeRendererId("a")).position() };
      cy.viewport({ zoom: 1.2, pan: { x: 42, y: 27 } });
      syncStructureRenderer(cy, state, input, all.ids, edgeRendererId("parallel"), 0, false);
      expect(cy.getElementById(edgeRendererId("parallel")).hasClass("graph-primary")).toBe(true);
      expect(cy.getElementById(edgeRendererId("reverse")).hasClass("graph-muted")).toBe(true);
      expect(state.layoutCount).toBe(1);
      expect(cy.getElementById(nodeRendererId("a")).position()).toEqual(pos);
      expect(cy.zoom()).toBe(1.2);
      const filtered = filterStructure(input, "Facility", "ALL");
      syncStructureRenderer(cy, state, input, filtered.ids, null, 0, false);
      expect(cy.getElementById(nodeRendererId("a")).hasClass("graph-hidden")).toBe(true);
      expect(cy.getElementById(nodeRendererId("facility:a")).hasClass("graph-hidden")).toBe(false);
      expect(cy.edges().length).toBe(5);
      expect(state.layoutCount).toBe(1);
      expect(cy.pan()).toEqual({ x: 42, y: 27 });
      const next = graph();
      next.nodes.push(node("c"));
      next.edges.push(edge("b-c", "b", "c"));
      const expanded = projected(next);
      syncStructureRenderer(cy, state, expanded, filterStructure(expanded, "ALL", "ALL").ids, null, 0, false);
      expect(cy.nodes().length).toBe(5);
      expect(state.layoutCount).toBe(2);
      expect(cy.zoom()).toBe(1.2);
      expect(cy.pan()).toEqual({ x: 42, y: 27 });
    } finally {
      state.layout?.stop();
      cy.destroy();
    }
    expect(cy.destroyed()).toBe(true);
  });
});

describe("Phase 4I incremental renderer styling", () => {
  it("keeps exact class membership across repeated selections, filters and explicit path emphasis", () => {
    const input = projected(graph());
    const cy = cytoscape({ headless: true, styleEnabled: true, style: structureStyles, elements: [] });
    try {
      const state = newRendererState(), all = filterStructure(input, "ALL", "ALL"), supplies = filterStructure(input, "ALL", "SUPPLIES");
      const ids = (name: string) => cy.elements("." + name).map(e => e.id()).sort();
      const update = (selected: string | null, visible = all, emphasis?: Set<string>) =>
        syncStructureRenderer(cy, state, input, visible.ids, selected, 0, false, emphasis);
      update(null);
      const layoutCount = state.layoutCount;
      update(edgeRendererId("parallel"));
      expect(ids("graph-primary")).toEqual([edgeRendererId("parallel")]);
      expect(ids("graph-emphasis")).toEqual([edgeRendererId("parallel"), nodeRendererId("a"), nodeRendererId("b")].sort());
      expect(ids("graph-muted")).toContain(edgeRendererId("a"));
      const before = ids("graph-emphasis");
      update(edgeRendererId("parallel"));
      expect(ids("graph-emphasis")).toEqual(before);
      update(edgeRendererId("reverse"));
      expect(ids("graph-primary")).toEqual([edgeRendererId("reverse")]);
      expect(ids("graph-emphasis")).not.toContain(edgeRendererId("parallel"));
      update(null, supplies, new Set([edgeRendererId("reverse"), nodeRendererId("b")]));
      expect(ids("graph-hidden")).toContain(edgeRendererId("reverse"));
      expect(ids("graph-emphasis")).toEqual([nodeRendererId("b")]);
      update(null, all, new Set([edgeRendererId("reverse"), nodeRendererId("b")]));
      expect(ids("graph-emphasis")).toEqual([edgeRendererId("reverse"), nodeRendererId("b")].sort());
      update(null);
      expect(ids("graph-hidden")).toEqual([]);
      expect(ids("graph-primary")).toEqual([]);
      expect(ids("graph-muted")).toEqual([]);
      expect(ids("graph-emphasis")).toEqual([]);
      expect(ids("graph-focus")).toEqual([nodeRendererId("a")]);
      expect(state.layoutCount).toBe(layoutCount);
    } finally { cy.destroy(); }
  });
});

describe("Phase 4I dense graph presentation budget", () => {
  it("preserves every directed edge and exact highlight while bounding implicit labels", () => {
    const input = projected({ focus: { id: "a", type: "Company", name: "Alpha" }, depth: 1,
      nodes: [node("a"), ...Array.from({length: 20}, (_, i) => node("b" + i))],
      edges: Array.from({length: 20}, (_, i) => edge("e" + i, "a", "b" + i)) });
    const cy = cytoscape({ headless: true, styleEnabled: true, style: structureStyles, elements: [] });
    const state = newRendererState(), all = filterStructure(input, "ALL", "ALL");
    try {
      syncStructureRenderer(cy, state, input, all.ids, nodeRendererId("a"), 0, false);
      expect(cy.nodes().length).toBe(21);
      expect(cy.edges().length).toBe(20);
      expect(cy.edges(".graph-emphasis").length).toBe(20);
      expect(cy.edges(".graph-detail-labelled").length).toBe(0);
      expect(cy.getElementById(edgeRendererId("e19")).style("label")).toBe("");
      const selected = edgeRendererId("e19");
      syncStructureRenderer(cy, state, input, all.ids, selected, 0, false);
      expect(cy.getElementById(selected).style("label")).toBe("SUPPLIES");
      expect(cy.getElementById(selected).hasClass("graph-primary")).toBe(true);
      expect(cy.edges(".graph-emphasis").length).toBe(1);
      syncStructureRenderer(cy, state, input, all.ids, null, 0, false, new Set([edgeRendererId("e0"), edgeRendererId("e19")]));
      expect(cy.edges(".graph-detail-labelled").map(e => e.id()).sort()).toEqual([edgeRendererId("e0"), edgeRendererId("e19")].sort());
      expect(cy.edges(".graph-hidden").length).toBe(0);
      expect(state.layoutCount).toBe(1);
      syncStructureRenderer(cy, state, input, all.ids, null, 0, false);
      expect(cy.edges(".graph-detail-labelled").length).toBe(0);
      cy.getElementById(selected).addClass("graph-hover");
      expect(cy.getElementById(selected).style("label")).toBe("SUPPLIES");
    } finally { cy.destroy(); }
  });
});
