import type {
  CompanyRiskSummary,
  HopDepth,
  IndustryRiskCounts,
  RankingCompany,
  RiskHistory,
  RiskHistoryPoint,
  RiskLevel,
  RiskRanking,
} from "../../../domain/types";
import type { GeoLink, GeoModel, GeoNode } from "../../../geography/geoModel";
import { formatUtcTimestamp, riskBandLabel } from "../overview-redesign/overviewModel";
import { parseHopCap } from "./liveRoutes";

export const RISK_PAGE_SIZE = 25;
export const RISK_HISTORY_LIMIT = 100;

export const RISK_LENSES = ["ranking", "heatmap", "exposure", "geography"] as const;
export type RiskLens = (typeof RISK_LENSES)[number];

export const MATRIX_BAND_ORDER: RiskLevel[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "NONE"];
export const FILTER_BAND_ORDER: RiskLevel[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "NONE"];

export type RiskUrlState = {
  lens: RiskLens;
  maxHops: HopDepth;
  companyId?: string;
  eventId?: string;
  industryId?: string;
  unassigned: boolean;
  riskLevel?: RiskLevel;
  offset: number;
};

export function parseRiskLens(raw: string | null): RiskLens {
  if (raw === "heatmap" || raw === "exposure" || raw === "geography") return raw;
  return "ranking";
}

export function parseRiskBand(raw: string | null): RiskLevel | undefined {
  const upper = (raw ?? "").trim().toUpperCase();
  return FILTER_BAND_ORDER.includes(upper as RiskLevel) ? (upper as RiskLevel) : undefined;
}

export function parseRiskOffset(raw: string | null): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 0 || num > 2000) return 0;
  return num;
}

export function parseRiskUrlState(params: URLSearchParams): RiskUrlState {
  const unassigned = params.get("unassigned") === "true";
  const rawIndustry = params.get("industryId")?.trim() || undefined;
  return {
    lens: parseRiskLens(params.get("lens")),
    maxHops: parseHopCap(params.get("maxHops")),
    companyId: params.get("companyId")?.trim() || undefined,
    eventId: params.get("eventId")?.trim() || undefined,
    // Mutual exclusivity: unassigned wins if both appear in a crafted URL.
    industryId: unassigned ? undefined : rawIndustry,
    unassigned,
    riskLevel: parseRiskBand(params.get("riskLevel")),
    offset: parseRiskOffset(params.get("offset")),
  };
}

export function serializeRiskHref(state: RiskUrlState): string {
  const query = new URLSearchParams();
  query.set("lens", state.lens);
  query.set("maxHops", String(state.maxHops));
  if (state.companyId) query.set("companyId", state.companyId);
  if (state.eventId) query.set("eventId", state.eventId);
  if (state.unassigned) {
    query.set("unassigned", "true");
  } else if (state.industryId) {
    query.set("industryId", state.industryId);
  }
  if (state.riskLevel) query.set("riskLevel", state.riskLevel);
  if (state.offset > 0) query.set("offset", String(state.offset));
  return `#/experiment/live/risk-analysis?${query.toString()}`;
}

export function matrixBandHeading(band: RiskLevel): string {
  return riskBandLabel(band);
}

/**
 * Sorts industry matrix rows alphabetically by name with Unassigned (`industryId === null`) last.
 * Matches Section 10 of Frontend_Design_Specification_v3.1.md.
 */
export function sortRiskMatrixRows(matrix: IndustryRiskCounts[]): IndustryRiskCounts[] {
  return [...matrix].sort((a, b) => {
    const aUnassigned = a.industryId === null;
    const bUnassigned = b.industryId === null;
    if (aUnassigned !== bUnassigned) return aUnassigned ? 1 : -1;
    const nameDiff = a.name.localeCompare(b.name);
    if (nameDiff !== 0) return nameDiff;
    return (a.industryId ?? "").localeCompare(b.industryId ?? "");
  });
}

export function maxMatrixCellCount(matrix: IndustryRiskCounts[]): number {
  let max = 0;
  for (const row of matrix) {
    for (const band of MATRIX_BAND_ORDER) {
      const val = row.counts[band] ?? 0;
      if (val > max) max = val;
    }
  }
  return max;
}

/**
 * Returns a light single-hue tint level (0–4) scaled relative to the largest cell count.
 * Zero stays completely untinted so all integer counts stay highly legible.
 */
export function matrixCellTintLevel(count: number, maxCount: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0 || maxCount <= 0) return 0;
  const ratio = count / maxCount;
  if (ratio >= 0.75) return 4;
  if (ratio >= 0.5) return 3;
  if (ratio >= 0.25) return 2;
  return 1;
}

export function describeNoneBand(contributingEventCount: number): string {
  return contributingEventCount > 0
    ? "Events present · model score 0"
    : "0 contributing events";
}

export function formatRankingRange(offset: number, rowCount: number, total: number): string {
  if (total === 0) return "Showing 0 of 0";
  if (rowCount === 0) return `Showing 0 of ${total}`;
  const start = offset + 1;
  const end = offset + rowCount;
  return `Showing ${start}–${end} of ${total}`;
}

export function rankingMatchesRequest(
  ranking: RiskRanking | undefined,
  expected: {
    maxHops: HopDepth;
    limit: number;
    offset: number;
    industryId?: string;
    unassigned: boolean;
    riskLevel?: RiskLevel;
  },
): boolean {
  if (!ranking) return false;
  return (
    ranking.maxHops === expected.maxHops &&
    ranking.limit === expected.limit &&
    ranking.offset === expected.offset
  );
}

export function companySummaryMatchesCap(
  summary: CompanyRiskSummary | undefined,
  expectedCompanyId: string | undefined,
  expectedCap: HopDepth,
): boolean {
  if (!summary || !expectedCompanyId) return false;
  return summary.companyId === expectedCompanyId && summary.maxHops === expectedCap;
}

export function historyMatchesScope(
  history: RiskHistory | undefined,
  expectedCompanyId: string | undefined,
  expectedCap: HopDepth,
): boolean {
  if (!history || !expectedCompanyId) return false;
  return history.companyId === expectedCompanyId && history.maxHops === expectedCap;
}

export function findSelectedRankingRow(
  ranking: RiskRanking | undefined,
  companyId: string | undefined,
): RankingCompany | undefined {
  if (!ranking || !companyId) return undefined;
  return ranking.rows.find((row) => row.companyId === companyId);
}

export function industryOptionsFromMatrix(
  matrix: IndustryRiskCounts[] | undefined,
): Array<{ id: string; name: string }> {
  if (!matrix) return [];
  return sortRiskMatrixRows(matrix)
    .filter((row): row is IndustryRiskCounts & { industryId: string } => row.industryId !== null)
    .map((row) => ({ id: row.industryId, name: row.name }));
}

export function resolveIndustryLabel(
  industryId: string | undefined,
  unassigned: boolean,
  matrix: IndustryRiskCounts[] | undefined,
): string | undefined {
  if (unassigned) return "Unassigned";
  if (!industryId) return undefined;
  const match = matrix?.find((row) => row.industryId === industryId);
  return match?.name ?? industryId;
}

export type HistoryChartPoint = {
  index: number;
  epochMs: number;
  hasValidTime: boolean;
  timestampRaw: string;
  timestampLabel: string;
  shortDateLabel: string;
  score: number;
  riskLevel: RiskLevel;
  riskBandValid: boolean;
  eventId: string;
};

export type HistorySeriesModel = {
  points: HistoryChartPoint[];
  chartPoints: HistoryChartPoint[];
  summaryLabel: string;
  isTruncated: boolean;
  unparseableCount: number;
  hasChart: boolean;
  isSinglePoint: boolean;
};

export function buildHistorySeries(history: RiskHistory | undefined): HistorySeriesModel {
  if (!history) {
    return {
      points: [],
      chartPoints: [],
      summaryLabel: "No history loaded",
      isTruncated: false,
      unparseableCount: 0,
      hasChart: false,
      isSinglePoint: false,
    };
  }

  const points: HistoryChartPoint[] = history.points.map((point: RiskHistoryPoint, index: number) => {
    const parsed = point.timestamp ? Date.parse(point.timestamp) : Number.NaN;
    const hasValidTime = Number.isFinite(parsed);
    const timestampLabel = hasValidTime
      ? formatUtcTimestamp(point.timestamp)
      : point.timestamp
        ? `Zone/time unverified (${point.timestamp})`
        : "Time unavailable";
    const shortDateLabel = hasValidTime
      ? new Date(parsed).toISOString().slice(0, 10)
      : `#${index + 1}`;
    return {
      index,
      epochMs: hasValidTime ? parsed : index,
      hasValidTime,
      timestampRaw: point.timestamp,
      timestampLabel,
      shortDateLabel,
      score: point.currentRisk,
      riskLevel: point.riskLevel,
      riskBandValid: point.riskBandValid !== false,
      eventId: point.eventId,
    };
  });

  const chartPoints = points.filter((p) => p.hasValidTime);
  const unparseableCount = points.length - chartPoints.length;
  const k = history.points.length;
  const hasTotal = typeof history.totalPoints === "number" && Number.isInteger(history.totalPoints);
  const isTruncated = history.truncated === true || (hasTotal && (history.totalPoints ?? 0) > k);
  const summaryLabel = hasTotal
    ? `Reconstructed from timestamped events · ${k} of ${history.totalPoints} points`
    : `Reconstructed from timestamped events · ${k} returned · total unavailable`;

  return {
    points,
    chartPoints,
    summaryLabel,
    isTruncated,
    unparseableCount,
    hasChart: chartPoints.length > 0,
    isSinglePoint: chartPoints.length === 1,
  };
}

export type GeoRelationshipRow = {
  id: string;
  link: GeoLink;
  sourceNode?: GeoNode;
  targetNode?: GeoNode;
  sourceName: string;
  targetName: string;
  roleLabel: string;
  coordinateStatusLabel: string;
  coordinateSource?: string;
  city?: string;
  region?: string;
  searchText: string;
};

export type GeoGroupSection = {
  kind: "Company" | "Facility" | "Location";
  label: string;
  rows: GeoRelationshipRow[];
};

const COORD_STATUS_LABELS: Record<GeoNode["coordinate_status"], string> = {
  CITY_SOURCE_BACKED: "City source-backed",
  MISSING: "Coordinates missing",
  INVALID: "Coordinates invalid",
  UNSOURCED_OR_UNTYPED: "Unsourced / untyped",
  NOT_APPLICABLE: "Not applicable",
};

export function formatCoordStatus(status: GeoNode["coordinate_status"]): string {
  return COORD_STATUS_LABELS[status] ?? status;
}

export function geoLinkRoleLabel(link: GeoLink): string {
  switch (link.type) {
    case "OCCURS_AT":
      return "Event occurrence location (OCCURS_AT)";
    case "AFFECTS":
      return "Event direct association (AFFECTS)";
    case "OPERATES":
      return "Facility operator (OPERATES)";
    case "LOCATED_IN":
      return "Location membership (LOCATED_IN)";
    case "OPERATES_IN":
      return "Industry membership (OPERATES_IN)";
    default:
      return link.type;
  }
}

export function buildGeoSections(
  model: GeoModel | undefined,
  rawNodes: GeoNode[],
  rawLinks: GeoLink[],
  filterQuery: string,
  companyFilterId?: string,
): GeoGroupSection[] {
  if (!model) return [];
  const q = filterQuery.trim().toLowerCase();
  const nodeByKey = new Map<string, GeoNode>(rawNodes.map((n) => [`${n.kind}:${n.id}`, n]));

  const makeRow = (link: GeoLink): GeoRelationshipRow => {
    const sourceNode = nodeByKey.get(`${link.source_kind}:${link.source_id}`);
    const targetNode = nodeByKey.get(`${link.target_kind}:${link.target_id}`);
    const locNode =
      targetNode?.kind === "Location"
        ? targetNode
        : sourceNode?.kind === "Location"
          ? sourceNode
          : undefined;
    const coordNode = locNode ?? targetNode ?? sourceNode;
    const city = coordNode?.city ?? undefined;
    const region = coordNode?.region ?? undefined;
    const coordinateSource = coordNode?.coordinate_source ?? undefined;
    const sourceName = sourceNode?.name ?? link.source_id;
    const targetName = targetNode?.name ?? link.target_id;
    return {
      id: link.id,
      link,
      sourceNode,
      targetNode,
      sourceName,
      targetName,
      roleLabel: geoLinkRoleLabel(link),
      coordinateStatusLabel: coordNode ? formatCoordStatus(coordNode.coordinate_status) : "Not applicable",
      ...(coordinateSource ? { coordinateSource } : {}),
      ...(city ? { city } : {}),
      ...(region ? { region } : {}),
      searchText: [
        sourceName,
        link.source_id,
        targetName,
        link.target_id,
        link.type,
        city ?? "",
        region ?? "",
        coordinateSource ?? "",
        link.source ?? "",
      ]
        .join(" ")
        .toLowerCase(),
    };
  };

  const matches = (row: GeoRelationshipRow) => {
    if (companyFilterId) {
      const linkedToCompany =
        (row.link.source_kind === "Company" && row.link.source_id === companyFilterId) ||
        (row.link.target_kind === "Company" && row.link.target_id === companyFilterId);
      if (!linkedToCompany) return false;
    }
    if (q && !row.searchText.includes(q)) return false;
    return true;
  };

  const allRows = rawLinks.map(makeRow).filter(matches);

  const companyRows = allRows.filter(
    (r) =>
      r.link.source_kind === "Company" ||
      (r.link.type === "AFFECTS" && r.link.target_kind === "Company"),
  );
  const facilityRows = allRows.filter(
    (r) =>
      r.link.source_kind === "Facility" ||
      (r.link.type === "OCCURS_AT" && r.link.target_kind === "Facility") ||
      (r.link.type === "AFFECTS" && r.link.target_kind === "Facility"),
  );
  const locationRows = allRows.filter(
    (r) =>
      r.link.source_kind === "Location" ||
      (r.link.type === "OCCURS_AT" &&
        (r.link.target_kind === "Location" || r.link.target_kind === "Country")),
  );

  const dedupe = (rows: GeoRelationshipRow[]) => {
    const seen = new Set<string>();
    const out: GeoRelationshipRow[] = [];
    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push(r);
    }
    return out.sort(
      (a, b) =>
        a.sourceName.localeCompare(b.sourceName) ||
        a.link.type.localeCompare(b.link.type) ||
        a.targetName.localeCompare(b.targetName) ||
        a.id.localeCompare(b.id),
    );
  };

  return [
    { kind: "Company", label: "Company associations", rows: dedupe(companyRows) },
    { kind: "Facility", label: "Facility associations", rows: dedupe(facilityRows) },
    { kind: "Location", label: "Location & occurrence associations", rows: dedupe(locationRows) },
  ];
}

export function matrixFocusStorageKey(industryId: string | null, band: RiskLevel): string {
  return `matrix-cell:${industryId ?? "__UNASSIGNED__"}:${band}`;
}
