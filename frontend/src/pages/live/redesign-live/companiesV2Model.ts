import type {
  Company,
  CompanyExposureResult,
  CompanyRiskSummary,
  CompanySummary,
  EventSeverity,
  ExposureContribution,
  GraphEdge,
  GraphNode,
  HopDepth,
  RiskRanking,
  StructureGraph,
} from "../../../domain/types";
import type { BriefDraftEntry } from "../../../state/uiStore";
import { formatEventType, formatScore, formatUtcTimestamp, riskBandLabel } from "../overview-redesign/overviewModel";
import { formatWeightSource } from "./networkV2Model";

export const COMPANIES_PAGE_SIZE = 50;
export const DEFAULT_VISIBLE_CONTRIBUTIONS = 5;
export const DEFAULT_VISIBLE_HISTORY = 10;

export type GroupedContribution = {
  eventId: string;
  eventType?: string;
  severity: EventSeverity;
  timestamp?: string;
  source?: string;
  confidence?: number;
  description?: string;
  primary: ExposureContribution;
  otherPaths: ExposureContribution[];
  allRows: ExposureContribution[];
  hasTieForStrongest: boolean;
  isDirectAssociated: boolean;
  isUnknownSeverity: boolean;
  evidenceAvailability: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
};

export type ContributionReconciliation = {
  reconciled: boolean;
  groupCount: number;
  exposureEventCount?: number;
  summaryEventCount?: number;
  message?: string;
};

export type PartitionedRelationship = {
  edge: GraphEdge;
  sourceNode?: GraphNode;
  targetNode?: GraphNode;
  sourceName: string;
  targetName: string;
  directionToCompany: "incoming" | "outgoing" | "context";
  weightLabel: string;
  weightSourceLabel: "Recorded" | "Default" | "Not returned";
  extractedSentence?: string;
};

export type CompanyRelationshipGroups = {
  suppliers: PartitionedRelationship[];
  customers: PartitionedRelationship[];
  otherRelationships: PartitionedRelationship[];
};

export function isDifferentLegalName(company: Pick<CompanySummary, "name" | "legalName">): boolean {
  if (!company.legalName) return false;
  return company.legalName.trim().toLowerCase() !== company.name.trim().toLowerCase();
}

export function companyMemberships(company: Pick<CompanySummary, "industryId" | "industryIds">): string[] | undefined {
  if (Array.isArray(company.industryIds)) {
    return [...new Set(company.industryIds.filter((id) => Boolean(id && id.trim())))];
  }
  if (company.industryId && company.industryId.trim()) {
    return [company.industryId.trim()];
  }
  return undefined;
}

export function buildIndustryNameMap(rankingList: Array<RiskRanking | undefined>): Map<string, string> {
  const map = new Map<string, string>();
  for (const ranking of rankingList) {
    if (!ranking) continue;
    for (const row of ranking.matrix) {
      if (row.industryId && row.name) map.set(row.industryId, row.name);
    }
    for (const row of ranking.rows) {
      for (const ind of row.industries) {
        if (ind.id && ind.name && !map.has(ind.id)) map.set(ind.id, ind.name);
      }
    }
  }
  return map;
}

export function formatIndustryDisplayName(id: string, nameMap: Map<string, string>): string {
  return nameMap.get(id) ?? id;
}

export function formatConfidenceFraction(confidence: number | undefined): string {
  if (typeof confidence !== "number" || !Number.isFinite(confidence)) return "Unavailable";
  return confidence.toFixed(2);
}

export function groupExposureContributions(
  exposures: ExposureContribution[] | undefined,
): GroupedContribution[] {
  if (!exposures || exposures.length === 0) return [];

  const byEvent = new Map<string, ExposureContribution[]>();
  for (const row of exposures) {
    const bucket = byEvent.get(row.eventId);
    if (bucket) bucket.push(row);
    else byEvent.set(row.eventId, [row]);
  }

  const groups: GroupedContribution[] = [];
  for (const [eventId, rows] of byEvent.entries()) {
    const sorted = [...rows].sort((a, b) => {
      if (b.propagatedRisk !== a.propagatedRisk) return b.propagatedRisk - a.propagatedRisk;
      if (a.hop !== b.hop) return a.hop - b.hop;
      return a.exposureId.localeCompare(b.exposureId);
    });
    const primary = sorted[0];
    const otherPaths = sorted.slice(1);
    const hasTieForStrongest = otherPaths.some((row) => row.propagatedRisk === primary.propagatedRisk);
    const isDirectAssociated = rows.some((row) => row.hop === 0);
    const isUnknownSeverity = rows.some((row) => row.severity === "unknown");

    groups.push({
      eventId,
      ...(primary.eventType ? { eventType: primary.eventType } : {}),
      severity: primary.severity,
      ...(primary.timestamp ? { timestamp: primary.timestamp } : {}),
      ...(primary.source ? { source: primary.source } : {}),
      ...(primary.confidence !== undefined ? { confidence: primary.confidence } : {}),
      ...(primary.description ? { description: primary.description } : {}),
      primary,
      otherPaths,
      allRows: sorted,
      hasTieForStrongest,
      isDirectAssociated,
      isUnknownSeverity,
      evidenceAvailability: primary.evidence.availability,
    });
  }

  return groups.sort((a, b) => {
    if (b.primary.propagatedRisk !== a.primary.propagatedRisk) {
      return b.primary.propagatedRisk - a.primary.propagatedRisk;
    }
    return a.eventId.localeCompare(b.eventId);
  });
}

export function reconcileContributionCounts(
  groups: GroupedContribution[],
  exposureResult: Pick<CompanyExposureResult, "eventCount" | "maxHops"> | undefined,
  summary: Pick<CompanyRiskSummary, "contributingEventCount" | "maxHops"> | undefined,
  activeCap: HopDepth,
): ContributionReconciliation {
  const groupCount = groups.length;
  const exposureMatchesCap = exposureResult?.maxHops === activeCap;
  const summaryMatchesCap = summary?.maxHops === activeCap;
  const exposureEventCount = exposureMatchesCap ? exposureResult?.eventCount : undefined;
  const summaryEventCount = summaryMatchesCap ? summary?.contributingEventCount : undefined;

  if (exposureEventCount !== undefined && exposureEventCount !== groupCount) {
    return {
      reconciled: false,
      groupCount,
      exposureEventCount,
      summaryEventCount,
      message: `Grouped event count (${groupCount}) disagrees with exposure response count (${exposureEventCount}) at H${activeCap}. Refresh before comparing.`,
    };
  }
  if (summaryEventCount !== undefined && summaryEventCount !== groupCount) {
    return {
      reconciled: false,
      groupCount,
      exposureEventCount,
      summaryEventCount,
      message: `Grouped event count (${groupCount}) disagrees with aggregate summary count (${summaryEventCount}) at H${activeCap}. Refresh before comparing.`,
    };
  }

  return { reconciled: true, groupCount, exposureEventCount, summaryEventCount };
}

export function formatCompanyRiskBand(summary: Pick<CompanyRiskSummary, "riskLevel" | "riskBandValid" | "rawRiskLevel">): {
  label: string;
  tone: string;
  valid: boolean;
} {
  if (summary.riskBandValid === false) {
    return { label: "Band unavailable", tone: "none", valid: false };
  }
  const label = riskBandLabel(summary.riskLevel);
  const tone =
    summary.riskLevel === "CRITICAL"
      ? "critical"
      : summary.riskLevel === "HIGH"
        ? "high"
        : summary.riskLevel === "MEDIUM"
          ? "medium"
          : summary.riskLevel === "LOW"
            ? "low"
            : "none";
  return { label, tone, valid: true };
}

export function formatHistoryRiskBand(point: { riskLevel: CompanyRiskSummary["riskLevel"]; riskBandValid?: boolean }): {
  label: string;
  tone: string;
} {
  if (point.riskBandValid === false) {
    return { label: "Band unavailable", tone: "none" };
  }
  const tone =
    point.riskLevel === "CRITICAL"
      ? "critical"
      : point.riskLevel === "HIGH"
        ? "high"
        : point.riskLevel === "MEDIUM"
          ? "medium"
          : point.riskLevel === "LOW"
            ? "low"
            : "none";
  return { label: riskBandLabel(point.riskLevel), tone };
}

export function sectorCheckPrompts(industryIds: string[] | undefined): string[] {
  if (!industryIds || industryIds.length === 0) {
    return [
      "Which recorded dependency should be checked?",
      "What primary source confirms operational impact and recovery timing?",
    ];
  }
  const normalized = new Set(industryIds.map((id) => id.trim().toLowerCase()));
  const prompts: string[] = [];
  if (normalized.has("semiconductors")) {
    prompts.push(
      "Which fab, packaging site or input is named?",
      "Which wafer node, tool, or substrate supplier is affected?",
      "Is buffer inventory or an alternate foundry confirmed?",
    );
  }
  if (normalized.has("ev_batteries")) {
    prompts.push(
      "Which material, cell or pack is connected to this firm?",
      "Which cathode, anode, or precursor site is impacted?",
    );
  }
  if (normalized.has("aerospace_electronics")) {
    prompts.push(
      "Which component and approved source need confirmation?",
      "Is there a qualified second-source supplier or certification lag?",
    );
  }
  if (prompts.length === 0) {
    prompts.push(
      "Which recorded dependency should be checked?",
      "What primary source confirms operational impact and recovery timing?",
    );
  }
  return prompts;
}

export function partitionCompanyRelationships(
  graph: StructureGraph | undefined,
  companyId: string,
): CompanyRelationshipGroups {
  const suppliers: PartitionedRelationship[] = [];
  const customers: PartitionedRelationship[] = [];
  const otherRelationships: PartitionedRelationship[] = [];
  if (!graph) return { suppliers, customers, otherRelationships };

  const nodeById = new Map<string, GraphNode>(graph.nodes.map((node) => [node.id, node]));

  for (const edge of graph.edges) {
    const sourceNode = nodeById.get(edge.sourceId);
    const targetNode = nodeById.get(edge.targetId);
    const sourceMatches = sourceNode?.entityType === "Company" && sourceNode.entityId === companyId;
    const targetMatches = targetNode?.entityType === "Company" && targetNode.entityId === companyId;
    const directionToCompany: PartitionedRelationship["directionToCompany"] =
      targetMatches && !sourceMatches
        ? "incoming"
        : sourceMatches && !targetMatches
          ? "outgoing"
          : "context";
    const weightSourceLabel = formatWeightSource(edge.weightSource);
    const weightLabel =
      typeof edge.weight === "number" && Number.isFinite(edge.weight)
        ? edge.weight.toFixed(3)
        : "Not returned";
    const extractedRaw = edge.metadata?.extracted_sentence;
    const extractedSentence =
      typeof extractedRaw === "string" && extractedRaw.trim() ? extractedRaw.trim() : undefined;

    const item: PartitionedRelationship = {
      edge,
      sourceNode,
      targetNode,
      sourceName: sourceNode?.label ?? edge.sourceId,
      targetName: targetNode?.label ?? edge.targetId,
      directionToCompany,
      weightLabel,
      weightSourceLabel,
      ...(extractedSentence ? { extractedSentence } : {}),
    };

    if (edge.type === "SUPPLIES" && directionToCompany === "incoming") {
      suppliers.push(item);
    } else if (edge.type === "SUPPLIES" && directionToCompany === "outgoing") {
      customers.push(item);
    } else {
      otherRelationships.push(item);
    }
  }

  const byNames = (a: PartitionedRelationship, b: PartitionedRelationship) =>
    a.edge.type.localeCompare(b.edge.type) ||
    a.sourceName.localeCompare(b.sourceName) ||
    a.targetName.localeCompare(b.targetName) ||
    a.edge.id.localeCompare(b.edge.id);

  suppliers.sort(byNames);
  customers.sort(byNames);
  otherRelationships.sort(byNames);

  return { suppliers, customers, otherRelationships };
}

export function formatScoreWithPrecision(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "Unavailable";
  if (value > 0 && value < 0.0005) return "< 0.001";
  // Preserve extra precision near band boundaries (0.25, 0.50, 0.75)
  const boundaries = [0.25, 0.5, 0.75];
  for (const b of boundaries) {
    if (value < b && Number(value.toFixed(3)) >= b) return value.toFixed(4);
  }
  return formatScore(value, 3);
}

export function buildCompanyBriefText(params: {
  company: Company;
  maxHops: HopDepth;
  riskSummary?: CompanyRiskSummary;
  referringGroup?: GroupedContribution;
  referringEventId?: string;
  draft: BriefDraftEntry;
  readTimeUtc: string;
}): string {
  const { company, maxHops, riskSummary, referringGroup, referringEventId, draft, readTimeUtc } = params;
  const lines: string[] = [];

  if (referringGroup?.isUnknownSeverity) {
    lines.push("UNCERTAINTY LEAD: Severity unknown · exposure indeterminate.");
    lines.push("");
  }

  lines.push("1. SCOPE");
  lines.push("Data mode: Live API");
  lines.push(`Company: ${company.name} (${company.companyId})`);
  if (referringEventId) lines.push(`Event ID: ${referringEventId}`);
  lines.push(`Maximum supply hops: H${maxHops}`);
  lines.push(`Read time: ${readTimeUtc}`);
  lines.push("");

  lines.push("2. REPORTED");
  if (referringGroup) {
    lines.push(`Event type: ${formatEventType(referringGroup.eventType ?? referringGroup.eventId)}`);
    lines.push(`Source: ${referringGroup.source ?? "Not returned"}`);
    lines.push(`Recorded time: ${referringGroup.timestamp ? formatUtcTimestamp(referringGroup.timestamp) : "Unavailable"}`);
    lines.push(`URL: Not returned in exposure payload — verify in Events`);
    if (referringGroup.description) {
      lines.push(`Recorded description: ${referringGroup.description}`);
    }
  } else {
    lines.push("No referring event record matched at this cap.");
  }
  lines.push(`Source review: ${draft.sourceChecked.trim() || "Source not independently checked"}`);
  lines.push("");

  lines.push("3. GRAPH RECORD");
  if (referringGroup) {
    const seq = referringGroup.primary.path.map((n) => n.name).join(" → ");
    lines.push(
      referringGroup.primary.hop === 0
        ? `Direct association (H0 · 0 supply edges): ${seq}`
        : `Modeled route (H${referringGroup.primary.hop}): ${seq}`,
    );
    lines.push(`Origin company: ${referringGroup.primary.sourceEntity.name} (${referringGroup.primary.sourceEntity.id})`);
    if (referringGroup.otherPaths.length > 0) {
      lines.push(`Other returned paths for this event: ${referringGroup.otherPaths.length}`);
    }
  } else {
    lines.push("No matched route established for the active referring event at this cap.");
  }
  lines.push("");

  lines.push("4. COMPUTED");
  if (referringGroup) {
    lines.push(
      referringGroup.isUnknownSeverity
        ? `Event contribution: ${formatScoreWithPrecision(referringGroup.primary.propagatedRisk)} (unknown severity mapped to 0 for calculation)`
        : `Event contribution (strongest returned route): ${formatScoreWithPrecision(referringGroup.primary.propagatedRisk)} at H${referringGroup.primary.hop} (cap H${maxHops})`,
    );
  }
  if (riskSummary) {
    const band = formatCompanyRiskBand(riskSummary);
    lines.push(
      `Company aggregate exposure (H${maxHops}): ${formatScoreWithPrecision(riskSummary.currentRisk)} · ${band.label} · ${riskSummary.contributingEventCount} distinct event(s)`,
    );
  }
  lines.push("");

  lines.push("5. UNCERTAINTY AND ANALYST JUDGMENT");
  lines.push(`What remains unknown: ${draft.unknowns.trim() || "Not specified"}`);
  lines.push(`Conclusion: ${draft.conclusion || "Not selected"}`);
  lines.push(`Next check / proposed owner: ${draft.nextCheck.trim() || "Not specified"}`);
  lines.push("");

  lines.push("6. REFERENCES");
  lines.push(`- Company: ${company.companyId} (${company.name})`);
  if (referringEventId) lines.push(`- Event: ${referringEventId}`);
  if (referringGroup) lines.push(`- Exposure record: ${referringGroup.primary.exposureId}`);
  lines.push(`- Note: Session-only local brief; browser reload may discard drafts.`);

  return lines.join("\n");
}
