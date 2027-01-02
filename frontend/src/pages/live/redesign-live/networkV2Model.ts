import { safeHttpUrl } from "../../../api/safeUrl";
import type {
  EntityType,
  EventSeverity,
  GraphEdge,
  GraphNode,
  HopDepth,
  ImpactAnalysis,
  ImpactPath,
  ImpactPathEdge,
  ImpactTarget,
  SupplyChainEvent,
} from "../../../domain/types";
import { edgeRendererId, nodeRendererId, type GraphProjection, type GraphSelection, type VisibleStructure } from "../../../graph/structureProjection";
import type { ImpactProjection } from "../../../graph/impactProjection";
import { formatEventType, formatScore, formatUtcTimestamp } from "../overview-redesign/overviewModel";

export const NETWORK_MAX_NODES = 50;
export const NETWORK_MAX_EDGES = 80;

export type StructureDirectionFilter = "ALL" | "INCOMING" | "OUTGOING";
export type WeightSourceLabel = "Recorded" | "Default" | "Not returned";

export function parseHopParam(raw: string | null | undefined, fallback: HopDepth): HopDepth {
  if (raw === "1") return 1;
  if (raw === "2") return 2;
  if (raw === "3") return 3;
  return fallback;
}

export function getSourceAccess(url: string | undefined, urlState?: SupplyChainEvent["sourceUrlState"]): {
  href?: string;
  label: "Open source" | "URL missing" | "Link unavailable";
} {
  const safe = safeHttpUrl(url);
  if (safe) return { href: safe, label: "Open source" };
  if (urlState === "unsafe" || (typeof url === "string" && url.trim().length > 0)) {
    return { label: "Link unavailable" };
  }
  return { label: "URL missing" };
}

export function formatWeightSource(weightSource: string | undefined): WeightSourceLabel {
  const norm = (weightSource ?? "").trim().toLowerCase();
  if (norm === "relationship") return "Recorded";
  if (norm === "default") return "Default";
  return "Not returned";
}

export function pathWeightCaveat(path: ImpactPath | undefined, hop: number): string {
  if (hop === 0) return "Direct · 0 edges";
  if (!path) return "Route unavailable";
  if (!path.edges || path.edges.length !== hop) return "Edges unavailable";
  const defaultCount = path.edges.filter((e) => formatWeightSource(e.weightSource) === "Default").length;
  const missingCount = path.edges.filter((e) => formatWeightSource(e.weightSource) === "Not returned").length;
  if (defaultCount > 0 && missingCount > 0) return `${defaultCount} default · ${missingCount} unreturned`;
  if (defaultCount > 0) return `${defaultCount} default weight${defaultCount === 1 ? "" : "s"}`;
  if (missingCount > 0) return `${missingCount} source unreturned`;
  return "All recorded";
}

export function impactRouteFingerprint(analysis: ImpactAnalysis, path: ImpactPath): string {
  return JSON.stringify({
    originKind: analysis.origin.kind,
    originId: analysis.origin.id,
    maxHops: analysis.maxHops,
    hop: path.trace.hop,
    nodes: path.nodes.map((n) => n.id ?? n.name),
    edges: (path.edges ?? []).map((e) => [
      e.id,
      e.sourceCompanyId,
      e.targetCompanyId,
      e.dependencyWeight,
      e.weightSource,
    ]),
  });
}

export function impactEdgeKey(edge: ImpactPathEdge): string {
  return `${edge.id}|${edge.sourceCompanyId}|${edge.targetCompanyId}|${edge.dependencyWeight}|${edge.weightSource}`;
}

export type HopCountValidation = {
  valid: boolean;
  reason?: string;
  uniqueCount: number;
  downstreamCount: number;
  directState: "missing" | "empty" | "present";
  directCount: number;
  buckets: Array<{ hop: number; count: number; returned: number }>;
};

export function validateImpactCounts(analysis: ImpactAnalysis): HopCountValidation {
  const directState: HopCountValidation["directState"] =
    analysis.directCompanies === undefined
      ? "missing"
      : analysis.directCompanies.length === 0
        ? "empty"
        : "present";
  const directCount = analysis.directCompanies?.length ?? 0;

  const uniqueTargetIds = new Set(analysis.targets.map((t) => t.company.id));
  const startHop = analysis.origin.kind === "Event" ? 0 : 1;
  const buckets: HopCountValidation["buckets"] = [];
  let sumReported = 0;
  let valid = true;
  let reason: string | undefined;

  if (uniqueTargetIds.size !== analysis.targets.length) {
    valid = false;
    reason = "Duplicate target company IDs in returned impact payload.";
  }

  for (let h = startHop; h <= analysis.maxHops; h++) {
    const rowCount = analysis.targets.filter((t) => t.hop === h).length;
    const rawBucket = analysis.hopCounts?.[String(h)];
    const bucketCount = typeof rawBucket === "number" && Number.isInteger(rawBucket) && rawBucket >= 0 ? rawBucket : rowCount;
    if (typeof rawBucket === "number" && rawBucket !== rowCount) {
      valid = false;
      reason = reason ?? `Hop H${h} count (${rawBucket}) disagrees with returned rows (${rowCount}).`;
    }
    sumReported += bucketCount;
    buckets.push({ hop: h, count: bucketCount, returned: rowCount });
  }

  if (analysis.hopCounts && sumReported !== uniqueTargetIds.size) {
    valid = false;
    reason = reason ?? `Hop buckets sum to ${sumReported}, expected ${uniqueTargetIds.size} unique targets.`;
  }

  const downstreamCount = buckets
    .filter((b) => b.hop >= 1 && b.hop <= analysis.maxHops)
    .reduce((sum, b) => sum + b.returned, 0);

  return {
    valid,
    reason,
    uniqueCount: uniqueTargetIds.size,
    downstreamCount,
    directState,
    directCount,
    buckets,
  };
}

export function sortImpactTargets(analysis: ImpactAnalysis, targets: ImpactTarget[]): ImpactTarget[] {
  const metric = (t: ImpactTarget) =>
    analysis.metricType === "TRANSMISSION_FACTOR" ? (t.transmissionFactor ?? -1) : (t.propagatedRisk ?? -1);
  return [...targets].sort((a, b) => {
    if (a.hop !== b.hop) return a.hop - b.hop;
    const diff = metric(b) - metric(a);
    if (Math.abs(diff) > 1e-12) return diff;
    return a.company.id.localeCompare(b.company.id);
  });
}

export function filterStructureWithDirection(
  projection: GraphProjection,
  entityType: EntityType | "ALL",
  relationship: string,
  direction: StructureDirectionFilter,
): VisibleStructure {
  const focusNode = projection.focusId
    ? projection.nodes.find((n) => nodeRendererId(n.id) === projection.focusId)
    : undefined;
  const focusDomainId = focusNode?.id;

  const baseNodes = projection.nodes.filter(
    (node) => entityType === "ALL" || node.entityType === entityType || node.id === focusDomainId,
  );
  const allowedNodeIds = new Set(baseNodes.map((n) => n.id));

  let edges = projection.edges.filter(
    (edge) =>
      allowedNodeIds.has(edge.sourceId) &&
      allowedNodeIds.has(edge.targetId) &&
      (relationship === "ALL" || edge.type === relationship),
  );

  if (direction === "INCOMING" && focusDomainId) {
    edges = edges.filter((e) => e.targetId === focusDomainId);
  } else if (direction === "OUTGOING" && focusDomainId) {
    edges = edges.filter((e) => e.sourceId === focusDomainId);
  }

  let nodes: GraphNode[];
  if (direction !== "ALL" && focusDomainId) {
    const incidentIds = new Set<string>([focusDomainId]);
    for (const e of edges) {
      incidentIds.add(e.sourceId);
      incidentIds.add(e.targetId);
    }
    nodes = baseNodes.filter((n) => incidentIds.has(n.id));
  } else {
    nodes = baseNodes;
  }

  const ids = new Set<string>([
    ...nodes.map((n) => nodeRendererId(n.id)),
    ...edges.map((e) => edgeRendererId(e.id)),
  ]);
  return { nodes, edges, ids };
}

export type BudgetedStructureResult = VisibleStructure & {
  hiddenNodes: number;
  hiddenEdges: number;
  totalNodes: number;
  totalEdges: number;
  selectionHiddenByFilter: boolean;
  focusOnly: boolean;
};

export function applyStructureBudget(
  visible: VisibleStructure,
  focusId: string | null,
  selection: GraphSelection | null,
  emphasisIds?: ReadonlySet<string>,
  maxNodes = NETWORK_MAX_NODES,
  maxEdges = NETWORK_MAX_EDGES,
): BudgetedStructureResult {
  const focusOnly = visible.nodes.length === 1 && visible.edges.length === 0;
  if (visible.nodes.length <= maxNodes && visible.edges.length <= maxEdges) {
    return {
      ...visible,
      hiddenNodes: 0,
      hiddenEdges: 0,
      totalNodes: visible.nodes.length,
      totalEdges: visible.edges.length,
      selectionHiddenByFilter: false,
      focusOnly,
    };
  }

  const nodeById = new Map(visible.nodes.map((n) => [n.id, n]));
  const keptNodeIds = new Set<string>();
  const tryAddNode = (id: string) => {
    if (keptNodeIds.size < maxNodes && nodeById.has(id)) keptNodeIds.add(id);
  };

  if (focusId) {
    const focusNode = visible.nodes.find((n) => nodeRendererId(n.id) === focusId);
    if (focusNode) tryAddNode(focusNode.id);
  }
  if (selection?.kind === "node") tryAddNode(selection.id);
  if (selection?.kind === "edge") {
    const e = visible.edges.find((item) => item.id === selection.id);
    if (e) {
      tryAddNode(e.sourceId);
      tryAddNode(e.targetId);
    }
  }
  if (emphasisIds) {
    for (const n of visible.nodes) {
      if (emphasisIds.has(nodeRendererId(n.id))) tryAddNode(n.id);
    }
  }

  const sortedEdges = [...visible.edges].sort((a, b) => {
    const aSel = selection?.kind === "edge" && a.id === selection.id ? 0 : 1;
    const bSel = selection?.kind === "edge" && b.id === selection.id ? 0 : 1;
    if (aSel !== bSel) return aSel - bSel;
    const aFocus = focusId && (nodeRendererId(a.sourceId) === focusId || nodeRendererId(a.targetId) === focusId) ? 0 : 1;
    const bFocus = focusId && (nodeRendererId(b.sourceId) === focusId || nodeRendererId(b.targetId) === focusId) ? 0 : 1;
    if (aFocus !== bFocus) return aFocus - bFocus;
    if (a.type !== b.type) return a.type.localeCompare(b.type);
    return a.id.localeCompare(b.id);
  });

  const keptEdges: GraphEdge[] = [];
  for (const edge of sortedEdges) {
    if (keptEdges.length >= maxEdges) break;
    const needSrc = !keptNodeIds.has(edge.sourceId) ? 1 : 0;
    const needDst = !keptNodeIds.has(edge.targetId) && edge.targetId !== edge.sourceId ? 1 : 0;
    if (keptNodeIds.size + needSrc + needDst > maxNodes) continue;
    tryAddNode(edge.sourceId);
    tryAddNode(edge.targetId);
    keptEdges.push(edge);
  }

  const remainingNodes = [...visible.nodes].sort((a, b) => {
    if (a.entityType !== b.entityType) return a.entityType.localeCompare(b.entityType);
    return a.id.localeCompare(b.id);
  });
  for (const n of remainingNodes) {
    if (keptNodeIds.size >= maxNodes) break;
    tryAddNode(n.id);
  }

  const keptNodes = visible.nodes.filter((n) => keptNodeIds.has(n.id));
  const ids = new Set<string>([
    ...keptNodes.map((n) => nodeRendererId(n.id)),
    ...keptEdges.map((e) => edgeRendererId(e.id)),
  ]);

  return {
    nodes: keptNodes,
    edges: keptEdges,
    ids,
    hiddenNodes: visible.nodes.length - keptNodes.length,
    hiddenEdges: visible.edges.length - keptEdges.length,
    totalNodes: visible.nodes.length,
    totalEdges: visible.edges.length,
    selectionHiddenByFilter: false,
    focusOnly,
  };
}

export type BudgetedImpactResult = VisibleStructure & {
  hiddenNodes: number;
  hiddenEdges: number;
  totalNodes: number;
  totalEdges: number;
  skippedPaths: number;
};

export function applyImpactBudget(
  projection: ImpactProjection,
  analysis: ImpactAnalysis,
  visibleTargets: ImpactTarget[],
  selectedPath: ImpactPath | undefined,
  maxNodes = NETWORK_MAX_NODES,
  maxEdges = NETWORK_MAX_EDGES,
): BudgetedImpactResult {
  const byPathId = new Map(analysis.paths.map((p) => [p.pathId, p]));
  const nodeByRendererId = new Map(projection.nodes.map((n) => [nodeRendererId(n.id), n]));
  const edgeById = new Map(projection.edges.map((e) => [e.id, e]));

  const keptNodeIds = new Set<string>();
  const keptEdgeIds = new Set<string>();
  let skippedPaths = 0;

  // Always reserve origin (company-origin) and direct H0 companies
  for (const directCanonicalId of projection.directIds) {
    const rid = nodeRendererId(directCanonicalId);
    if (nodeByRendererId.has(rid) && keptNodeIds.size < maxNodes) {
      keptNodeIds.add(rid);
    }
  }

  const tryAddCompletePath = (path: ImpactPath | undefined, force = false): boolean => {
    if (!path || projection.partialPaths.has(path.pathId)) return false;
    const pathNodeRids = path.nodes
      .map((n) => (n.id ? nodeRendererId("company:" + n.id) : ""))
      .filter((rid) => Boolean(rid) && nodeByRendererId.has(rid));
    const pathEdgeIds = (path.edges ?? [])
      .map((e) => e.id)
      .filter((id) => edgeById.has(id));

    const newNodes = pathNodeRids.filter((id) => !keptNodeIds.has(id));
    const newEdges = pathEdgeIds.filter((id) => !keptEdgeIds.has(id));
    if (!force && (keptNodeIds.size + newNodes.length > maxNodes || keptEdgeIds.size + newEdges.length > maxEdges)) {
      return false;
    }
    for (const rid of newNodes) {
      if (keptNodeIds.size < maxNodes || force) keptNodeIds.add(rid);
    }
    for (const eid of newEdges) {
      if (keptEdgeIds.size < maxEdges || force) keptEdgeIds.add(eid);
    }
    return true;
  };

  if (selectedPath) {
    tryAddCompletePath(selectedPath, true);
  }

  const orderedTargets = sortImpactTargets(analysis, visibleTargets);
  for (const target of orderedTargets) {
    if (selectedPath && target.pathId === selectedPath.pathId) continue;
    const path = byPathId.get(target.pathId);
    if (path && !projection.partialPaths.has(path.pathId)) {
      const ok = tryAddCompletePath(path, false);
      if (!ok) skippedPaths += 1;
    } else {
      const rid = nodeRendererId("company:" + target.company.id);
      if (nodeByRendererId.has(rid) && !keptNodeIds.has(rid) && keptNodeIds.size < maxNodes) {
        keptNodeIds.add(rid);
      }
    }
  }

  const nodes = projection.nodes.filter((n) => keptNodeIds.has(nodeRendererId(n.id)));
  const edges = projection.edges.filter((e) => keptEdgeIds.has(e.id));
  const ids = new Set<string>([
    ...nodes.map((n) => nodeRendererId(n.id)),
    ...edges.map((e) => edgeRendererId(e.id)),
  ]);

  return {
    nodes,
    edges,
    ids,
    hiddenNodes: projection.nodes.length - nodes.length,
    hiddenEdges: projection.edges.length - edges.length,
    totalNodes: projection.nodes.length,
    totalEdges: projection.edges.length,
    skippedPaths,
  };
}

export function buildNetworkBriefText(input: {
  mode: "impact" | "structure";
  event?: SupplyChainEvent | null;
  analysis?: ImpactAnalysis | null;
  selectedTarget?: ImpactTarget | null;
  selectedPath?: ImpactPath | null;
  companyId?: string;
  companyName?: string;
  depth?: HopDepth;
  maxHops?: HopDepth;
  readTimeUtc?: string;
  routeChanged?: boolean;
  judgment: string;
  unknowns: string;
  nextCheck: string;
  pinnedRefs?: string[];
}): string {
  const lines: string[] = [];
  const severity: EventSeverity | undefined = input.event?.severity ?? input.analysis?.severity;
  if (severity === "unknown") {
    lines.push("UNCERTAINTY LEAD: Severity unknown · exposure indeterminate (calculation maps unknown to 0).");
    lines.push("");
  }

  lines.push("SCOPE");
  lines.push("- Data mode: Live API");
  if (input.readTimeUtc) lines.push(`- Read time: ${input.readTimeUtc}`);
  if (input.mode === "impact" && input.analysis) {
    lines.push(`- Origin: ${input.analysis.origin.kind} ${input.analysis.origin.id}`);
    lines.push(`- Maximum supply hops: H${input.maxHops ?? input.analysis.maxHops}`);
    if (input.selectedTarget) {
      lines.push(`- Target: ${input.selectedTarget.company.name} (${input.selectedTarget.company.id}) · H${input.selectedTarget.hop}`);
    }
    if (input.routeChanged) lines.push("- Flag: Route changed since selection · recheck required.");
  } else if (input.companyId) {
    lines.push(`- Structure focus: ${input.companyName ?? input.companyId} (${input.companyId}) · Depth ${input.depth ?? 1}`);
  }

  if (input.event) {
    lines.push("");
    lines.push("REPORTED");
    lines.push(`- Event: ${formatEventType(input.event.eventType)} (${input.event.eventId})`);
    lines.push(`- Source: ${input.event.source || "Unknown"}`);
    const access = getSourceAccess(input.event.sourceUrl, input.event.sourceUrlState);
    lines.push(`- Source link: ${access.href ?? access.label}`);
    lines.push(`- Timestamp: ${formatUtcTimestamp(input.event.timestamp)}`);
    lines.push(`- Severity: ${input.event.severity}`);
    lines.push(`- Recorded description: ${input.event.description?.trim() || "None returned"}`);
    lines.push("- Verification: Source not independently checked.");
  }

  lines.push("");
  lines.push("GRAPH RECORD");
  if (input.selectedPath && input.selectedTarget) {
    lines.push(`- Ordered sequence: ${input.selectedPath.nodes.map((n) => n.name).join(" → ")}`);
    if (input.selectedTarget.hop === 0) {
      lines.push("- Direct association · 0 supply edges.");
    } else if (input.selectedPath.edges?.length === input.selectedTarget.hop) {
      input.selectedPath.edges.forEach((e, idx) => {
        lines.push(
          `  H${idx + 1}: ${e.sourceCompanyId} —SUPPLIES→ ${e.targetCompanyId} | weight=${formatScore(e.dependencyWeight)} (${formatWeightSource(e.weightSource)}) | edge=${e.id} | metadata=${e.evidence.availability}`,
        );
      });
    } else {
      lines.push("- Company sequence returned · edge evidence unavailable.");
    }
  } else if (input.mode === "impact") {
    lines.push("- No target route selected.");
  } else {
    lines.push("- Recorded structure neighborhood only (not an event impact route).");
  }

  if (input.mode === "impact" && input.selectedTarget && input.analysis) {
    lines.push("");
    lines.push("COMPUTED");
    if (input.analysis.metricType === "PROPAGATED_RISK") {
      lines.push(`- Event contribution: ${formatScore(input.selectedTarget.propagatedRisk)} (H${input.selectedTarget.hop} of max H${input.analysis.maxHops})`);
      if (input.selectedPath?.trace.initialRisk !== undefined) {
        lines.push(`- Initial input: ${formatScore(input.selectedPath.trace.initialRisk)}`);
      }
      if (input.selectedPath?.trace.combinedPathDependency !== undefined) {
        lines.push(`- Path dependency: ${formatScore(input.selectedPath.trace.combinedPathDependency)}`);
      }
      if (input.selectedPath?.trace.distanceDecay !== undefined) {
        lines.push(`- Distance decay: ${formatScore(input.selectedPath.trace.distanceDecay)}`);
      }
    } else {
      lines.push(`- Transmission factor: ${formatScore(input.selectedTarget.transmissionFactor)}× (company-origin, no event severity)`);
    }
    lines.push(`- Weight caveat: ${pathWeightCaveat(input.selectedPath ?? undefined, input.selectedTarget.hop)}`);
  }

  lines.push("");
  lines.push("UNCERTAINTY AND JUDGMENT");
  lines.push(`- What remains unknown: ${input.unknowns.trim() || "Not specified"}`);
  lines.push(`- Conclusion: ${input.judgment}`);
  lines.push(`- Next check / proposed owner: ${input.nextCheck.trim() || "Not specified"}`);

  lines.push("");
  lines.push("REFERENCES");
  if (input.event) lines.push(`- Event: ${input.event.eventId} (${input.event.source || "source unknown"})`);
  if (input.selectedTarget) lines.push(`- Target Company: ${input.selectedTarget.company.id} (${input.selectedTarget.company.name})`);
  if (input.selectedPath?.edges?.length) {
    for (const e of input.selectedPath.edges) {
      lines.push(`- Edge: ${e.id} [${e.evidence.availability}]`);
    }
  }
  if (input.pinnedRefs?.length) {
    const existing = new Set(lines);
    for (const ref of input.pinnedRefs) {
      const entry = `- Pinned: ${ref}`;
      if (!existing.has(entry)) {
        existing.add(entry);
        lines.push(entry);
      }
    }
  }
  return lines.join("\n");
}
