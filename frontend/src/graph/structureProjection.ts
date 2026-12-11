import type { ElementDefinition } from "cytoscape";
import type { EntityType, GraphEdge, GraphNode, StructureGraph } from "../domain/types";
import type { InspectorRef } from "../state/uiStore";

export const nodeRendererId = (id: string) => "node:" + id;
export const edgeRendererId = (id: string) => "edge:" + id;

export type GraphSelection = { kind: "node" | "edge"; id: string };
export type GraphProjection = {
  focusId: string | null;
  nodes: GraphNode[];
  edges: GraphEdge[];
  elements: ElementDefinition[];
  topologyKey: string;
  duplicateCount: number;
  positions?: Record<string, { x: number; y: number }>;
  rings?: { hop: number; radius: number }[];
};
export type ProjectionResult = { ok: true; value: GraphProjection } | { ok: false; reason: string };

const nonblank = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

function sorted<T extends { id: string }>(values: Iterable<T>): T[] {
  return [...values].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function displayLabel(node: GraphNode): string {
  if (node.entityType === "Event" && node.label === node.entityId) {
    const category = node.metadata.event_type;
    if (nonblank(category)) return category + " · " + node.entityId.slice(0, 8);
  }
  return node.label;
}

// Reject contradictory or dangling records rather than inventing topology.
// Identical duplicate records collapse; distinct parallel edges remain distinct.
export function projectStructure(graph: StructureGraph): ProjectionResult {
  if (!graph?.focus || !nonblank(graph.focus.id) || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    return { ok: false, reason: "Missing graph identity or topology arrays." };
  }
  const nodes = new Map<string, GraphNode>();
  const identities = new Set<string>();
  const edges = new Map<string, GraphEdge>();
  let duplicateCount = 0;
  for (const node of graph.nodes) {
    if (!node || !nonblank(node.id) || !nonblank(node.entityId) || !nonblank(node.entityType)
      || !nonblank(node.label) || !node.metadata || typeof node.metadata !== "object" || Array.isArray(node.metadata)) {
      return { ok: false, reason: "Invalid node identity, label or metadata." };
    }
    const previous = nodes.get(node.id);
    if (previous) {
      if (JSON.stringify(previous) !== JSON.stringify(node)) return { ok: false, reason: "Conflicting node ID: " + node.id };
      duplicateCount++;
      continue;
    }
    const identity = JSON.stringify([node.entityType, node.entityId]);
    if (identities.has(identity)) return { ok: false, reason: "Duplicate canonical entity identity: " + node.entityId };
    identities.add(identity);
    nodes.set(node.id, node);
  }
  for (const edge of graph.edges) {
    if (!edge || !nonblank(edge.id) || !nonblank(edge.type) || edge.directed !== true
      || !nonblank(edge.sourceId) || !nonblank(edge.targetId)
      || !edge.metadata || typeof edge.metadata !== "object" || Array.isArray(edge.metadata)
      || (edge.weight !== undefined && !Number.isFinite(edge.weight))
      || (edge.confidence !== undefined && !Number.isFinite(edge.confidence))) {
      return { ok: false, reason: "Invalid directed relationship record." };
    }
    if (!nodes.has(edge.sourceId) || !nodes.has(edge.targetId)) {
      return { ok: false, reason: "Relationship has an absent endpoint: " + edge.id };
    }
    const previous = edges.get(edge.id);
    if (previous) {
      if (JSON.stringify(previous) !== JSON.stringify(edge)) return { ok: false, reason: "Conflicting relationship ID: " + edge.id };
      duplicateCount++;
      continue;
    }
    edges.set(edge.id, edge);
  }
  const nodeList = sorted(nodes.values());
  const edgeList = sorted(edges.values());
  const focus = nodeList.find(node => node.entityType === graph.focus.type && node.entityId === graph.focus.id);
  if (nodeList.length && !focus) return { ok: false, reason: "Returned neighborhood does not contain its canonical focus." };

  const elements: ElementDefinition[] = [
    ...nodeList.map(node => ({
      group: "nodes" as const,
      data: {
        id: nodeRendererId(node.id), domainId: node.id, entityId: node.entityId,
        entityType: node.entityType, label: displayLabel(node), fullLabel: node.label,
        metadata: node.metadata,
      },
    })),
    ...edgeList.map(edge => ({
      group: "edges" as const,
      data: {
        id: edgeRendererId(edge.id), domainId: edge.id,
        source: nodeRendererId(edge.sourceId), target: nodeRendererId(edge.targetId),
        relationType: edge.type, weight: edge.weight ?? null,
        weightSource: edge.weightSource ?? null, confidence: edge.confidence ?? null,
        evidence: edge.evidence ?? null, metadata: edge.metadata,
      },
    })),
  ];
  return {
    ok: true,
    value: {
      focusId: focus ? nodeRendererId(focus.id) : null,
      nodes: nodeList, edges: edgeList, elements, duplicateCount,
      topologyKey: JSON.stringify([focus?.id, nodeList.map(n => n.id), edgeList.map(e => [e.id, e.sourceId, e.targetId])]),
    },
  };
}

export type VisibleStructure = { nodes: GraphNode[]; edges: GraphEdge[]; ids: Set<string> };

export function filterStructure(projection: GraphProjection, entityType: EntityType | "ALL", relationship: string): VisibleStructure {
  const nodes = projection.nodes.filter(node => entityType === "ALL" || node.entityType === entityType);
  const nodeIds = new Set(nodes.map(node => node.id));
  const edges = projection.edges.filter(edge => nodeIds.has(edge.sourceId) && nodeIds.has(edge.targetId)
    && (relationship === "ALL" || edge.type === relationship));
  return { nodes, edges, ids: new Set([...nodes.map(n => nodeRendererId(n.id)), ...edges.map(e => edgeRendererId(e.id))]) };
}

export function selectionFromInspector(visible: VisibleStructure, inspector: InspectorRef | null): GraphSelection | null {
  if (!inspector) return null;
  if (inspector.kind === "relationship") {
    return visible.edges.some(edge => edge.id === inspector.id) ? { kind: "edge", id: inspector.id } : null;
  }
  if (inspector.kind !== "entity" && inspector.kind !== "event") return null;
  const node = visible.nodes.find(candidate => candidate.entityType === inspector.entityType && candidate.entityId === inspector.id);
  return node ? { kind: "node", id: node.id } : null;
}

export function selectionRendererId(selection: GraphSelection | null): string | null {
  return selection ? (selection.kind === "node" ? nodeRendererId(selection.id) : edgeRendererId(selection.id)) : null;
}
