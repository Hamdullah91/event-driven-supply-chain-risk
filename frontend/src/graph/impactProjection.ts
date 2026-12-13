import type { ImpactAnalysis, ImpactPath, ImpactTarget, GraphNode, GraphEdge, EntityRef } from "../domain/types";
import { nodeRendererId, edgeRendererId, type GraphProjection, type VisibleStructure } from "./structureProjection";

export type ImpactProjection = GraphProjection & {
  positions: NonNullable<GraphProjection["positions"]>;
  rings: NonNullable<GraphProjection["rings"]>;
  hops: Map<string, number>;
  directIds: Set<string>;
  partialPaths: Set<string>;
  pathIds: Map<string, Set<string>>;
};

const canonical = (id: string) => "company:" + id;
const rid = (id: string) => nodeRendererId(canonical(id));
const validMetric = (value: number | undefined) => value !== undefined && Number.isFinite(value) && value >= 0 && value <= 1;
export const impactMetric = (analysis: ImpactAnalysis, target: ImpactTarget) =>
  analysis.metricType === "TRANSMISSION_FACTOR" ? target.transmissionFactor : target.propagatedRisk;

export function projectImpact(analysis: ImpactAnalysis): ImpactProjection {
  if (!analysis.origin.id || ![1,2,3].includes(analysis.maxHops) || (analysis.origin.kind === "Event" ? analysis.metricType !== "PROPAGATED_RISK" : analysis.origin.kind !== "Company" || analysis.metricType !== "TRANSMISSION_FACTOR")) throw Error("Invalid Impact origin or metric scope.");
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const hops = new Map<string, number>();
  const directIds = new Set<string>();
  const partialPaths = new Set<string>();
  const pathIds = new Map<string, Set<string>>();
  const targets = new Map<string, ImpactTarget>();
  function add(entity: EntityRef, hop: number, authoritative = false) {
    const id = canonical(entity.id);
    if (!entity.id || !entity.name || entity.type !== "Company" || hop < 0 || hop > analysis.maxHops) throw Error("Invalid company identity or hop.");
    if (!nodes.has(id)) nodes.set(id, { id, entityId: entity.id, entityType: "Company", label: entity.name, metadata: {} });
    if (authoritative || !hops.has(id)) hops.set(id, hop);
    else if (!targets.has(entity.id) && !directIds.has(id)) hops.set(id, Math.min(hops.get(id)!, hop));
  }
  if (analysis.origin.kind === "Company") {
    add({ id: analysis.origin.id, name: analysis.origin.name, type: "Company" }, 0, true);
    directIds.add(canonical(analysis.origin.id));
  }
  for (const target of analysis.targets) {
    if (targets.has(target.company.id) || !Number.isInteger(target.hop) || target.hop < (analysis.origin.kind === "Company" ? 1 : 0) || target.hop > analysis.maxHops || !validMetric(impactMetric(analysis, target))) throw Error("Invalid or duplicate Impact target.");
    targets.set(target.company.id, target);
    add(target.company, target.hop, true);
  }
  for (const direct of analysis.directCompanies ?? []) {
    directIds.add(canonical(direct.id));
    add(direct, 0, true);
  }
  const byPath = new Map(analysis.paths.map(path => [path.pathId, path]));
  if (byPath.size !== analysis.paths.length) throw Error("Duplicate Impact path identity.");
  for (const target of analysis.targets) {
    const path = byPath.get(target.pathId);
    if (!path || path.trace.hop !== target.hop) throw Error("Missing or inconsistent path trace.");
    const ids = new Set<string>([rid(target.company.id)]);
    pathIds.set(path.pathId, ids);
    const canonicalPath = path.nodes.length === target.hop + 1 && path.nodes.every(node => !!node.id && (!node.type || node.type === "Company"))
      && path.nodes.at(-1)?.id === target.company.id && new Set(path.nodes.map(n => n.id)).size === path.nodes.length
      && (analysis.origin.kind !== "Company" || path.nodes[0].id === analysis.origin.id);
    if (!canonicalPath) { partialPaths.add(path.pathId); continue; }
    path.nodes.forEach((node, index) => {
      const id = node.id!;
      if (index === 0) directIds.add(canonical(id));
      add({ id, name: node.name, type: "Company" }, index, index === 0);
      ids.add(rid(id));
    });
    if (!path.edges || path.edges.length !== target.hop ||
      path.edges.some((edge, index) => !edge.id || edge.sourceCompanyId !== path.nodes[index].id || edge.targetCompanyId !== path.nodes[index + 1].id || !validMetric(edge.dependencyWeight))) {
      if (target.hop !== 0) partialPaths.add(path.pathId);
      continue;
    }
    for (const edge of path.edges) {
      const item: GraphEdge = { id: edge.id, type: "SUPPLIES", sourceId: canonical(edge.sourceCompanyId), targetId: canonical(edge.targetCompanyId), directed: true, weight: edge.dependencyWeight, weightSource: edge.weightSource, evidence: edge.evidence, metadata: {} };
      const previous = edges.get(item.id);
      if (previous && (previous.sourceId !== item.sourceId || previous.targetId !== item.targetId || previous.weight !== item.weight)) throw Error("Conflicting path edge identity.");
      edges.set(item.id, item);
      ids.add(edgeRendererId(item.id));
    }
  }
  const nodeList = [...nodes.values()].sort((a,b) => a.id.localeCompare(b.id));
  const edgeList = [...edges.values()].sort((a,b) => a.id.localeCompare(b.id));
  const positions: ImpactProjection["positions"] = {};
  const rings: ImpactProjection["rings"] = [];
  let previousRadius = 0;
  for (let hop = 0; hop <= analysis.maxHops; hop++) {
    const group = nodeList.filter(node => hops.get(node.id) === hop);
    const radius = hop === 0 ? (group.length <= 1 ? 0 : Math.max(85, group.length * 145 / (2 * Math.PI))) : Math.max(previousRadius + 175, group.length * 145 / (2 * Math.PI));
    previousRadius = radius;
    if (hop > 0 || radius > 0) rings.push({ hop, radius });
    group.forEach((node, i) => {
      const angle = -Math.PI / 2 + 2 * Math.PI * i / group.length;
      positions[nodeRendererId(node.id)] = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    });
  }
  return {
    nodes: nodeList, edges: edgeList, positions, rings, hops, directIds, partialPaths, pathIds, duplicateCount: 0,
    focusId: analysis.origin.kind === "Company" ? rid(analysis.origin.id) : null,
    topologyKey: JSON.stringify([analysis.origin.kind, analysis.origin.id, analysis.maxHops, nodeList.map(n => [n.id,hops.get(n.id)]), edgeList.map(e => [e.id,e.sourceId,e.targetId])]),
    elements: [
      ...nodeList.map(node => {
        const target = targets.get(node.entityId);
        return { group: "nodes" as const, data: { id: nodeRendererId(node.id), domainId: node.id, entityId: node.entityId, entityType: "Company", label: node.label, fullLabel: node.label, impactHop: hops.get(node.id), direct: directIds.has(node.id) ? "yes" : "no", impactLevel: analysis.origin.kind === "Event" ? target?.riskLevel ?? "UNKNOWN" : "TRANSMISSION", metric: target ? impactMetric(analysis,target) : null } };
      }),
      ...edgeList.map(edge => ({ group: "edges" as const, data: { id: edgeRendererId(edge.id), domainId: edge.id, source: nodeRendererId(edge.sourceId), target: nodeRendererId(edge.targetId), relationType: "SUPPLIES", weight: edge.weight, weightSource: edge.weightSource } })),
    ],
  };
}

export function impactVisibility(projection: ImpactProjection, visibleTargets: ImpactTarget[], selected: ImpactPath | undefined, allTargets = false): VisibleStructure {
  const ids = new Set<string>([...projection.directIds].map(nodeRendererId));
  for (const target of visibleTargets) ids.add(rid(target.company.id));
  if (allTargets) for (const node of projection.nodes) ids.add(nodeRendererId(node.id));
  // A selected, visible target explicitly reveals its entire authoritative path.
  if (selected) for (const id of projection.pathIds.get(selected.pathId) ?? []) ids.add(id);
  const nodes = projection.nodes.filter(n => ids.has(nodeRendererId(n.id)));
  const edges = projection.edges.filter(e => ids.has(nodeRendererId(e.sourceId)) && ids.has(nodeRendererId(e.targetId)));
  for (const edge of edges) ids.add(edgeRendererId(edge.id));
  return { nodes, edges, ids };
}

export function replayHighlight(projection: ImpactProjection, stage: number): Set<string> {
  const ids = new Set(projection.nodes.filter(n => (projection.hops.get(n.id) ?? 4) <= stage).map(n => nodeRendererId(n.id)));
  for (const edge of projection.edges) if (ids.has(nodeRendererId(edge.sourceId)) && ids.has(nodeRendererId(edge.targetId))) ids.add(edgeRendererId(edge.id));
  return ids;
}
