import { safeHttpUrl } from "../../../api/safeUrl";
import type {
  EventSeverity,
  ImpactAnalysis,
  ImpactPath,
  ImpactPathEdge,
  ImpactTarget,
  IndustryRiskCounts,
  RiskLevel,
  RiskRanking,
  SupplyChainEvent,
} from "../../../domain/types";
import { projectImpact } from "../../../graph/impactProjection";

export const PROPAGATION_NODE_CAP = 20;
export const TOP_EVENTS_LIMIT = 6;
export const TOP_EXPOSURE_LIMIT = 5;
export const TOP_RANKING_LIMIT = 5;

export type OverviewMetricsModel = {
  knownCompanies: number;
  recordedEvents: number;
  companiesWithEvents: number;
  criticalCurrentRisk: number;
  criticalScopeLabel: string;
};

export type BriefSummary = {
  eventId: string;
  description: string;
  eventTypeLabel: string;
  severity: EventSeverity;
  confidencePct: string | null;
  source: string;
  sourceUrl?: string;
  timestampUtc: string;
  directCount: number;
  directScopeLabel: string;
  potentialExposureCount: number;
  peakEventRisk: number | null;
  evidenceStatus: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
};

export type ProjectedPreviewNode = {
  companyId: string;
  name: string;
  hop: number;
  isDirect: boolean;
  isIntermediateOnly: boolean;
  riskLevel: RiskLevel | "UNKNOWN";
  propagatedRisk: number | null;
  pathId?: string;
};

export type ProjectedPreviewEdge = {
  id: string;
  sourceCompanyId: string;
  targetCompanyId: string;
  dependencyWeight: number;
  weightSource: string;
  evidenceStatus: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
};

export type PropagationPreviewModel = {
  status: "ready" | "empty" | "invalid";
  errorMessage?: string;
  nodes: ProjectedPreviewNode[];
  edges: ProjectedPreviewEdge[];
  columns: Record<0 | 1 | 2 | 3, ProjectedPreviewNode[]>;
  totalReturnedCompanies: number;
  shownCompanyCount: number;
  truncatedNodeCount: number;
  intermediateOnlyCount: number;
  partialPathIds: Set<string>;
  selectedPathNodeIds: Set<string>;
  selectedPathEdgeIds: Set<string>;
  selectedTarget: ImpactTarget | null;
  selectedPath: ImpactPath | null;
  selectedPathPartial: boolean;
  hasConflictingPathOrder: boolean;
};

export type ExposureRow = {
  companyId: string;
  name: string;
  hop: number;
  riskLevel: RiskLevel | "UNKNOWN";
  propagatedRisk: number;
  pathId: string;
  isPartial: boolean;
};

export function formatScore(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

export function formatUtcTimestamp(iso: string | undefined): string {
  if (!iso) return "Timestamp unavailable";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return `${parsed.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

export function formatEventType(raw: string): string {
  return raw
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function computeMetrics(
  companyCount: number,
  recordedEvents: number,
  ranking: RiskRanking | null,
): OverviewMetricsModel {
  const companiesWithEvents = ranking
    ? Math.max(0, ranking.populationCount - ranking.zeroEventCount)
    : 0;
  const criticalFromMatrix = ranking
    ? ranking.matrix.reduce((sum, row) => sum + (row.counts.CRITICAL ?? 0), 0)
    : 0;
  const hasOverlap = (ranking?.multiIndustryCount ?? 0) > 0;
  return {
    knownCompanies: companyCount,
    recordedEvents,
    companiesWithEvents,
    criticalCurrentRisk: criticalFromMatrix,
    criticalScopeLabel: hasOverlap
      ? "Membership sum (may overlap)"
      : "Unique companies · current",
  };
}

export function buildBriefSummary(
  event: SupplyChainEvent,
  impact: ImpactAnalysis | null,
): BriefSummary {
  const hasDirectList = Boolean(impact?.directCompanies && impact.directCompanies.length > 0);
  const directIds = new Set<string>(
    hasDirectList
      ? (impact?.directCompanies ?? []).map((c) => c.id)
      : (impact?.targets ?? []).filter((t) => t.hop === 0).map((t) => t.company.id),
  );
  const potentialIds = new Set<string>(
    (impact?.targets ?? [])
      .filter((t) => t.hop >= 1 && t.hop <= 3 && !directIds.has(t.company.id))
      .map((t) => t.company.id),
  );
  const finiteRisks = (impact?.targets ?? [])
    .map((t) => t.propagatedRisk)
    .filter((v): v is number => v !== undefined && Number.isFinite(v));
  const peakEventRisk = finiteRisks.length > 0 ? Math.max(...finiteRisks) : null;

  const validConfidence =
    event.confidence !== undefined &&
    Number.isFinite(event.confidence) &&
    event.confidence >= 0 &&
    event.confidence <= 1
      ? `${Math.round(event.confidence * 100)}%`
      : null;

  return {
    eventId: event.eventId,
    description: event.description?.trim() || "No description recorded for this event.",
    eventTypeLabel: formatEventType(event.eventType),
    severity: event.severity,
    confidencePct: validConfidence,
    source: event.source || "Unknown source",
    sourceUrl: safeHttpUrl(event.sourceUrl),
    timestampUtc: formatUtcTimestamp(event.timestamp),
    directCount: directIds.size,
    directScopeLabel: hasDirectList ? "Direct AFFECTS links" : "H0 returned scope",
    potentialExposureCount: potentialIds.size,
    peakEventRisk,
    evidenceStatus: event.evidence?.availability ?? "UNAVAILABLE",
  };
}

function compareTargets(a: ImpactTarget, b: ImpactTarget): number {
  const scoreA = a.propagatedRisk ?? -1;
  const scoreB = b.propagatedRisk ?? -1;
  if (scoreB !== scoreA) return scoreB - scoreA;
  return a.company.id.localeCompare(b.company.id);
}

export function buildExposureRows(
  impact: ImpactAnalysis | null,
  partialPathIds: Set<string>,
  limit = TOP_EXPOSURE_LIMIT,
): { rows: ExposureRow[]; totalTargets: number } {
  if (!impact || impact.targets.length === 0) return { rows: [], totalTargets: 0 };
  const sorted = [...impact.targets].sort(compareTargets);
  const rows: ExposureRow[] = sorted.slice(0, limit).map((target) => ({
    companyId: target.company.id,
    name: target.company.name,
    hop: target.hop,
    riskLevel: target.riskLevel ?? "UNKNOWN",
    propagatedRisk: target.propagatedRisk ?? 0,
    pathId: target.pathId,
    isPartial: partialPathIds.has(target.pathId),
  }));
  return { rows, totalTargets: sorted.length };
}

export function buildPropagationPreview(
  impact: ImpactAnalysis | null,
  selectedTargetId: string | null,
  selectedPathId: string | null,
  nodeCap = PROPAGATION_NODE_CAP,
): PropagationPreviewModel {
  const emptyColumns: Record<0 | 1 | 2 | 3, ProjectedPreviewNode[]> = {
    0: [],
    1: [],
    2: [],
    3: [],
  };
  if (!impact || (impact.targets.length === 0 && (impact.directCompanies?.length ?? 0) === 0)) {
    return {
      status: "empty",
      nodes: [],
      edges: [],
      columns: emptyColumns,
      totalReturnedCompanies: 0,
      shownCompanyCount: 0,
      truncatedNodeCount: 0,
      intermediateOnlyCount: 0,
      partialPathIds: new Set(),
      selectedPathNodeIds: new Set(),
      selectedPathEdgeIds: new Set(),
      selectedTarget: null,
      selectedPath: null,
      selectedPathPartial: false,
      hasConflictingPathOrder: false,
    };
  }

  let projection;
  try {
    projection = projectImpact(impact);
  } catch (err) {
    return {
      status: "invalid",
      errorMessage: err instanceof Error ? err.message : "Invalid propagation payload.",
      nodes: [],
      edges: [],
      columns: emptyColumns,
      totalReturnedCompanies: impact.targets.length,
      shownCompanyCount: 0,
      truncatedNodeCount: 0,
      intermediateOnlyCount: 0,
      partialPathIds: new Set(),
      selectedPathNodeIds: new Set(),
      selectedPathEdgeIds: new Set(),
      selectedTarget: null,
      selectedPath: null,
      selectedPathPartial: false,
      hasConflictingPathOrder: false,
    };
  }

  const targetByCompanyId = new Map(impact.targets.map((t) => [t.company.id, t]));
  const pathById = new Map(impact.paths.map((p) => [p.pathId, p]));
  const totalReturnedCompanies = projection.nodes.length;

  // Determine accepted node IDs within deterministic nodeCap budget:
  // 1. Prioritize direct sources (H0) sorted by company ID.
  // 2. Accept downstream paths by propagatedRisk desc then company ID, including intermediates.
  const acceptedCompanyIds = new Set<string>();
  const directNodes = projection.nodes
    .filter((n) => projection.directIds.has(n.id))
    .sort((a, b) => a.entityId.localeCompare(b.entityId));

  for (const dn of directNodes) {
    if (acceptedCompanyIds.size >= nodeCap) break;
    acceptedCompanyIds.add(dn.entityId);
  }

  const sortedTargets = [...impact.targets].sort(compareTargets);
  for (const target of sortedTargets) {
    const path = pathById.get(target.pathId);
    const needed = new Set<string>([target.company.id]);
    if (path) {
      for (const n of path.nodes) {
        if (n.id) needed.add(n.id);
      }
    }
    const newCount = [...needed].filter((id) => !acceptedCompanyIds.has(id)).length;
    if (acceptedCompanyIds.size + newCount <= nodeCap) {
      for (const id of needed) acceptedCompanyIds.add(id);
    }
  }

  const edgeMap = new Map<string, ImpactPathEdge>();
  for (const path of impact.paths) {
    if (!path.edges) continue;
    for (const edge of path.edges) {
      if (
        acceptedCompanyIds.has(edge.sourceCompanyId) &&
        acceptedCompanyIds.has(edge.targetCompanyId)
      ) {
        edgeMap.set(edge.id, edge);
      }
    }
  }

  const columns: Record<0 | 1 | 2 | 3, ProjectedPreviewNode[]> = {
    0: [],
    1: [],
    2: [],
    3: [],
  };
  const nodes: ProjectedPreviewNode[] = [];
  let intermediateOnlyCount = 0;

  for (const projNode of projection.nodes) {
    if (!acceptedCompanyIds.has(projNode.entityId)) continue;
    const hop = projection.hops.get(projNode.id) ?? 0;
    const clampedHop = Math.min(3, Math.max(0, hop)) as 0 | 1 | 2 | 3;
    const target = targetByCompanyId.get(projNode.entityId);
    const isDirect = projection.directIds.has(projNode.id);
    const isIntermediateOnly = !target && !isDirect;
    if (isIntermediateOnly) intermediateOnlyCount += 1;

    const previewNode: ProjectedPreviewNode = {
      companyId: projNode.entityId,
      name: projNode.label,
      hop: clampedHop,
      isDirect,
      isIntermediateOnly,
      riskLevel: target?.riskLevel ?? (isDirect ? "NONE" : "UNKNOWN"),
      propagatedRisk: target?.propagatedRisk ?? null,
      pathId: target?.pathId,
    };
    nodes.push(previewNode);
    columns[clampedHop].push(previewNode);
  }

  ([0, 1, 2, 3] as const).forEach((hop) => {
    columns[hop].sort((a, b) => {
      const ra = a.propagatedRisk ?? -1;
      const rb = b.propagatedRisk ?? -1;
      if (rb !== ra) return rb - ra;
      return a.companyId.localeCompare(b.companyId);
    });
  });

  const edges: ProjectedPreviewEdge[] = [...edgeMap.values()]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((e) => ({
      id: e.id,
      sourceCompanyId: e.sourceCompanyId,
      targetCompanyId: e.targetCompanyId,
      dependencyWeight: e.dependencyWeight,
      weightSource: e.weightSource,
      evidenceStatus: e.evidence?.availability ?? "UNAVAILABLE",
    }));

  const selectedTarget =
    (selectedTargetId ? targetByCompanyId.get(selectedTargetId) : undefined) ?? null;
  const selectedPath = selectedTarget
    ? pathById.get(selectedPathId ?? selectedTarget.pathId) ??
      pathById.get(selectedTarget.pathId) ??
      null
    : null;
  const selectedPathPartial = selectedPath
    ? projection.partialPaths.has(selectedPath.pathId)
    : false;

  const selectedPathNodeIds = new Set<string>();
  const selectedPathEdgeIds = new Set<string>();
  let hasConflictingPathOrder = false;

  if (selectedPath) {
    selectedPath.nodes.forEach((n, index) => {
      if (n.id) {
        selectedPathNodeIds.add(n.id);
        const authoritativeHop = projection.hops.get(`company:${n.id}`);
        if (authoritativeHop !== undefined && authoritativeHop !== index) {
          hasConflictingPathOrder = true;
        }
      }
    });
    selectedPath.edges?.forEach((e) => {
      selectedPathEdgeIds.add(e.id);
    });
  }

  return {
    status: "ready",
    nodes,
    edges,
    columns,
    totalReturnedCompanies,
    shownCompanyCount: nodes.length,
    truncatedNodeCount: Math.max(0, totalReturnedCompanies - nodes.length),
    intermediateOnlyCount,
    partialPathIds: projection.partialPaths,
    selectedPathNodeIds,
    selectedPathEdgeIds,
    selectedTarget,
    selectedPath,
    selectedPathPartial,
    hasConflictingPathOrder,
  };
}

export function sortIndustryMatrix(matrix: IndustryRiskCounts[]): IndustryRiskCounts[] {
  return [...matrix].sort((a, b) => {
    const critDiff = (b.counts.CRITICAL ?? 0) - (a.counts.CRITICAL ?? 0);
    if (critDiff !== 0) return critDiff;
    const highDiff = (b.counts.HIGH ?? 0) - (a.counts.HIGH ?? 0);
    if (highDiff !== 0) return highDiff;
    return b.companyCount - a.companyCount;
  });
}

export function riskBandLabel(level: RiskLevel | "UNKNOWN" | EventSeverity): string {
  switch (level) {
    case "CRITICAL":
    case "critical":
      return "Critical";
    case "HIGH":
    case "high":
      return "High";
    case "MEDIUM":
    case "medium":
      return "Medium";
    case "LOW":
    case "low":
      return "Low";
    case "NONE":
      return "None";
    case "unknown":
    case "UNKNOWN":
    default:
      return "Unknown";
  }
}

export function riskBandTone(level: RiskLevel | "UNKNOWN" | EventSeverity): string {
  switch (level) {
    case "CRITICAL":
    case "critical":
      return "critical";
    case "HIGH":
    case "high":
      return "high";
    case "MEDIUM":
    case "medium":
      return "medium";
    case "LOW":
    case "low":
      return "low";
    case "NONE":
      return "none";
    case "unknown":
    case "UNKNOWN":
    default:
      return "unknown";
  }
}
