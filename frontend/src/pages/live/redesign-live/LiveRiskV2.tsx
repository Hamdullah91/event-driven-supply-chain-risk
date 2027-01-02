import { Suspense, lazy, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Calculator,
  Circle,
  Diamond,
  GitBranch,
  Grid3X3,
  HelpCircle,
  MapPin,
  Minus,
  OctagonAlert,
  RefreshCw,
  RotateCcw,
  X,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  useCompany,
  useCompanyExposureResult,
  useCompanyRisk,
  useGeography,
  useRiskHistory,
  useRiskRanking,
} from "../../../query/hooks";
import { buildGeoModel, hasCityPoint } from "../../../geography/geoModel";
import type { MappedCityPoint } from "./InteractiveGeoMap";
import type {
  EventSeverity,
  ExposureContribution,
  HopDepth,
  RiskLevel,
} from "../../../domain/types";
import {
  formatEventType,
  formatUtcTimestamp,
  riskBandLabel,
  riskBandTone,
} from "../overview-redesign/overviewModel";
import {
  formatCompanyRiskBand,
  formatConfidenceFraction,
  formatHistoryRiskBand,
  formatScoreWithPrecision,
  groupExposureContributions,
  reconcileContributionCounts,
  type GroupedContribution,
} from "./companiesV2Model";
import { LiveWorkspace } from "./LiveWorkspace";
import { liveCompanyHref, liveEventsHref, liveHref, useLiveParams } from "./liveRoutes";
import {
  FILTER_BAND_ORDER,
  MATRIX_BAND_ORDER,
  RISK_HISTORY_LIMIT,
  RISK_LENSES,
  RISK_PAGE_SIZE,
  buildGeoSections,
  buildHistorySeries,
  companySummaryMatchesCap,
  describeNoneBand,
  findSelectedRankingRow,
  formatRankingRange,
  historyMatchesScope,
  industryOptionsFromMatrix,
  matrixBandHeading,
  matrixCellTintLevel,
  matrixFocusStorageKey,
  maxMatrixCellCount,
  parseRiskUrlState,
  rankingMatchesRequest,
  resolveIndustryLabel,
  serializeRiskHref,
  sortRiskMatrixRows,
  type GeoRelationshipRow,
  type RiskLens,
  type RiskUrlState,
} from "./riskV2Model";
import "./RiskAnalysisV2.css";

const InteractiveGeoMap = lazy(() =>
  import("./InteractiveGeoMap").then((mod) => ({ default: mod.InteractiveGeoMap })),
);

type DrawerState =
  | { kind: "how_calculated" }
  | { kind: "calculation"; group: GroupedContribution; row: ExposureContribution }
  | null;

const LENS_META: Array<{ key: RiskLens; label: string; icon: typeof BarChart3 }> = [
  { key: "ranking", label: "Ranking", icon: BarChart3 },
  { key: "heatmap", label: "Industry heatmap", icon: Grid3X3 },
  { key: "exposure", label: "Company exposure", icon: GitBranch },
  { key: "geography", label: "Geography", icon: MapPin },
];

const MATRIX_FOCUS_SESSION_KEY = "sc-risk:ra3:last-matrix-cell";

function pushHash(href: string) {
  window.location.hash = href;
}

function replaceHash(href: string) {
  window.history.replaceState(null, "", href);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

function formatReadTime(updatedAt: number): string {
  if (!updatedAt) return "Pending";
  return formatUtcTimestamp(new Date(updatedAt).toISOString());
}

function bandIcon(level: RiskLevel | "UNKNOWN", valid = true) {
  if (!valid || level === "UNKNOWN") return <HelpCircle size={12} aria-hidden="true" />;
  switch (level) {
    case "CRITICAL":
      return <OctagonAlert size={12} aria-hidden="true" />;
    case "HIGH":
      return <AlertTriangle size={12} aria-hidden="true" />;
    case "MEDIUM":
      return <Diamond size={12} aria-hidden="true" />;
    case "LOW":
      return <Circle size={12} aria-hidden="true" />;
    case "NONE":
    default:
      return <Minus size={12} aria-hidden="true" />;
  }
}

function severityIcon(severity: EventSeverity) {
  if (severity === "unknown") return <HelpCircle size={12} aria-hidden="true" />;
  if (severity === "critical") return <OctagonAlert size={12} aria-hidden="true" />;
  if (severity === "high") return <AlertTriangle size={12} aria-hidden="true" />;
  if (severity === "medium") return <Diamond size={12} aria-hidden="true" />;
  return <Circle size={12} aria-hidden="true" />;
}

export function LiveRiskV2() {
  const params = useLiveParams();
  const state = useMemo(() => parseRiskUrlState(params), [params]);
  const { lens, maxHops, companyId, eventId, industryId, unassigned, riskLevel, offset } = state;

  const [geoCompanyFilter, setGeoCompanyFilter] = useState("");
  const [geoCityFilter, setGeoCityFilter] = useState("");
  const [geoCountryFilter, setGeoCountryFilter] = useState("");
  const [geoGroupFilter, setGeoGroupFilter] = useState<"ALL" | "Company" | "Facility" | "Location">("ALL");
  const [geoViewMode, setGeoViewMode] = useState<"map" | "table">("map");
  const [selectedGeoLinkId, setSelectedGeoLinkId] = useState<string | null>(null);
  const [expandedEvents, setExpandedEvents] = useState<Record<string, boolean>>({});
  const [drawer, setDrawer] = useState<DrawerState>(null);

  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const drawerHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const tabRefs = useRef<Partial<Record<RiskLens, HTMLButtonElement | null>>>({});
  const matrixBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Queries — single R1Q read provides both filtered rows and invariant population/matrix!
  const rankingQuery = useRiskRanking(
    {
      maxHops,
      limit: RISK_PAGE_SIZE,
      offset,
      industryId: unassigned ? undefined : industryId,
      unassigned: unassigned || undefined,
      riskLevel,
    },
    lens !== "geography",
  );

  // When on Geography, don't force ranking fetches; still validate if cached data exists.
  const companyQuery = useCompany(companyId);
  const riskQuery = useCompanyRisk(companyId, maxHops);
  const exposureQuery = useCompanyExposureResult(companyId, maxHops);
  const historyQuery = useRiskHistory(companyId, maxHops, RISK_HISTORY_LIMIT);
  const geoQuery = useGeography(lens === "geography");

  // Strict cap/scope matching so delayed H3 responses never pair with H1 state (R-C).
  const activeRanking = useMemo(() => {
    if (!rankingQuery.data) return undefined;
    return rankingMatchesRequest(rankingQuery.data, {
      maxHops,
      limit: RISK_PAGE_SIZE,
      offset,
      industryId,
      unassigned,
      riskLevel,
    })
      ? rankingQuery.data
      : undefined;
  }, [rankingQuery.data, maxHops, offset, industryId, unassigned, riskLevel]);

  const rankingStale = Boolean(activeRanking && rankingQuery.isError);
  const rankingUnavailable = rankingQuery.isError && !activeRanking;

  const activeRiskSummary = useMemo(
    () => (companySummaryMatchesCap(riskQuery.data, companyId, maxHops) ? riskQuery.data : undefined),
    [riskQuery.data, companyId, maxHops],
  );

  const activeExposure = useMemo(
    () =>
      exposureQuery.data &&
      exposureQuery.data.companyId === companyId &&
      exposureQuery.data.maxHops === maxHops
        ? exposureQuery.data
        : undefined,
    [exposureQuery.data, companyId, maxHops],
  );

  const activeHistory = useMemo(
    () => (historyMatchesScope(historyQuery.data, companyId, maxHops) ? historyQuery.data : undefined),
    [historyQuery.data, companyId, maxHops],
  );

  const groupedContributions = useMemo(
    () => groupExposureContributions(activeExposure?.exposures),
    [activeExposure],
  );

  const reconciliation = useMemo(
    () => reconcileContributionCounts(groupedContributions, activeExposure, activeRiskSummary, maxHops),
    [groupedContributions, activeExposure, activeRiskSummary, maxHops],
  );

  const referringContribution = useMemo(
    () => (eventId ? groupedContributions.find((g) => g.eventId === eventId) : undefined),
    [groupedContributions, eventId],
  );

  const sortedMatrix = useMemo(
    () => (activeRanking ? sortRiskMatrixRows(activeRanking.matrix) : []),
    [activeRanking],
  );
  const maxCellCount = useMemo(() => maxMatrixCellCount(sortedMatrix), [sortedMatrix]);
  const industryOptions = useMemo(
    () => industryOptionsFromMatrix(activeRanking?.matrix),
    [activeRanking],
  );
  const activeIndustryLabel = useMemo(
    () => resolveIndustryLabel(industryId, unassigned, activeRanking?.matrix),
    [industryId, unassigned, activeRanking],
  );

  const selectedRankingRow = useMemo(
    () => findSelectedRankingRow(activeRanking, companyId),
    [activeRanking, companyId],
  );

  const isSelectedOutsidePage = Boolean(
    companyId &&
      activeRanking &&
      !selectedRankingRow &&
      (lens === "ranking" || activeRanking.rows.length > 0),
  );

  const historyModel = useMemo(() => buildHistorySeries(activeHistory), [activeHistory]);

  const geoModel = useMemo(
    () => (geoQuery.data ? buildGeoModel(geoQuery.data) : undefined),
    [geoQuery.data],
  );

  const geoCompanyOptions = useMemo(() => {
    if (!geoModel) return [];
    return [...geoModel.companies].sort(
      (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    );
  }, [geoModel]);

  const geoCityOptions = useMemo(() => {
    if (!geoQuery.data) return [];
    const names = new Set<string>();
    for (const n of geoQuery.data.nodes) {
      if (n.kind === "Location" && n.name.trim()) names.add(n.name.trim());
      if (n.city && n.city.trim()) names.add(n.city.trim());
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [geoQuery.data]);

  const geoCountryOptions = useMemo(() => {
    if (!geoModel) return [];
    return [...geoModel.countries].sort(
      (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    );
  }, [geoModel]);

  const geoSections = useMemo(() => {
    if (!geoQuery.data) return [];
    const sections = buildGeoSections(
      geoModel,
      geoQuery.data.nodes,
      geoQuery.data.links,
      geoCityFilter,
      geoCompanyFilter || undefined,
    );
    if (!geoCountryFilter || !geoModel) return sections;
    const targetCountryId = geoCountryFilter;
    const facilityCountries = new Map<string, Set<string>>();
    for (const f of geoModel.facilities) {
      facilityCountries.set(f.facility.id, new Set(f.countries.map((c) => c.id)));
    }
    const matchesCountry = (row: GeoRelationshipRow): boolean => {
      if (row.link.source_kind === "Country" && row.link.source_id === targetCountryId) return true;
      if (row.link.target_kind === "Country" && row.link.target_id === targetCountryId) return true;
      if (row.link.source_kind === "Location") {
        if ((geoModel.locationCountries.get(row.link.source_id) ?? []).some((c) => c.id === targetCountryId)) return true;
      }
      if (row.link.target_kind === "Location") {
        if ((geoModel.locationCountries.get(row.link.target_id) ?? []).some((c) => c.id === targetCountryId)) return true;
      }
      if (row.link.source_kind === "Facility" && facilityCountries.get(row.link.source_id)?.has(targetCountryId)) return true;
      if (row.link.target_kind === "Facility" && facilityCountries.get(row.link.target_id)?.has(targetCountryId)) return true;
      return false;
    };
    return sections.map((section) => ({
      ...section,
      rows: section.rows.filter(matchesCountry),
    }));
  }, [geoModel, geoQuery.data, geoCityFilter, geoCompanyFilter, geoCountryFilter]);

  const allGeoRows = useMemo(() => {
    const map = new Map<string, GeoRelationshipRow>();
    for (const s of geoSections) {
      for (const r of s.rows) {
        if (!map.has(r.id)) map.set(r.id, r);
      }
    }
    return map;
  }, [geoSections]);

  const visibleGeoRows = useMemo(() => {
    if (geoGroupFilter === "ALL") {
      return [...allGeoRows.values()].sort(
        (a, b) =>
          a.sourceName.localeCompare(b.sourceName) ||
          a.link.type.localeCompare(b.link.type) ||
          a.targetName.localeCompare(b.targetName),
      );
    }
    return geoSections.find((s) => s.kind === geoGroupFilter)?.rows ?? [];
  }, [geoGroupFilter, allGeoRows, geoSections]);

  const geoNodes = geoQuery.data?.nodes;

  const mappedCities = useMemo<MappedCityPoint[]>(() => {
    if (!geoModel || !geoNodes) return [];
    const byLocId = new Map<string, MappedCityPoint>();
    const ensure = (loc: (typeof geoNodes)[number]) => {
      if (!hasCityPoint(loc)) return undefined;
      let entry = byLocId.get(loc.id);
      if (!entry) {
        const countries = geoModel.locationCountries.get(loc.id) ?? [];
        entry = {
          location: loc,
          countryNames: countries.map((c) => c.name),
          facilityCount: 0,
          facilityNames: [],
          companyNames: [],
          eventCount: 0,
        };
        byLocId.set(loc.id, entry);
      }
      return entry;
    };

    const companySetByLoc = new Map<string, Set<string>>();
    const eventSetByLoc = new Map<string, Set<string>>();

    for (const f of geoModel.facilities) {
      if (geoCompanyFilter && !f.operators.some((c) => c.id === geoCompanyFilter)) continue;
      if (geoCountryFilter && !f.countries.some((c) => c.id === geoCountryFilter)) continue;
      for (const loc of f.locations) {
        if (!hasCityPoint(loc)) continue;
        const label = loc.city?.trim() || loc.name.trim();
        if (geoCityFilter && label.toLowerCase() !== geoCityFilter.toLowerCase()) continue;
        const entry = ensure(loc);
        if (!entry) continue;
        entry.facilityCount += 1;
        entry.facilityNames.push(f.facility.name);
        const cset = companySetByLoc.get(loc.id) ?? new Set<string>();
        for (const op of f.operators) cset.add(op.name);
        companySetByLoc.set(loc.id, cset);
      }
    }

    for (const ev of geoModel.events) {
      if (geoCompanyFilter && !ev.affected.some((c) => c.id === geoCompanyFilter)) continue;
      for (const site of ev.sites) {
        if (geoCountryFilter && !site.countries.some((c) => c.id === geoCountryFilter)) continue;
        for (const loc of site.locations) {
          if (!hasCityPoint(loc)) continue;
          const label = loc.city?.trim() || loc.name.trim();
          if (geoCityFilter && label.toLowerCase() !== geoCityFilter.toLowerCase()) continue;
          const entry = ensure(loc);
          if (!entry) continue;
          const eset = eventSetByLoc.get(loc.id) ?? new Set<string>();
          eset.add(ev.event.id);
          eventSetByLoc.set(loc.id, eset);
        }
      }
    }

    // If no facilities or events matched a location filter directly, still plot matching city-backed nodes when unfiltered by company
    if (!geoCompanyFilter) {
      for (const loc of geoNodes) {
        if (!hasCityPoint(loc)) continue;
        const label = loc.city?.trim() || loc.name.trim();
        if (geoCityFilter && label.toLowerCase() !== geoCityFilter.toLowerCase()) continue;
        const countries = geoModel.locationCountries.get(loc.id) ?? [];
        if (geoCountryFilter && !countries.some((c) => c.id === geoCountryFilter)) continue;
        ensure(loc);
      }
    }

    for (const [id, entry] of byLocId.entries()) {
      entry.companyNames = [...(companySetByLoc.get(id) ?? [])].sort();
      entry.eventCount = eventSetByLoc.get(id)?.size ?? 0;
    }

    return [...byLocId.values()].sort((a, b) => a.location.name.localeCompare(b.location.name));
  }, [geoModel, geoNodes, geoCompanyFilter, geoCityFilter, geoCountryFilter]);

  const selectedCityDetails = useMemo(() => {
    if (!geoModel || !geoCityFilter) return undefined;
    const matchCity = (name: string | null | undefined) =>
      Boolean(name && name.trim().toLowerCase() === geoCityFilter.trim().toLowerCase());
    const point = mappedCities.find(
      (pt) => matchCity(pt.location.city) || matchCity(pt.location.name),
    );
    const facilities = geoModel.facilities.filter((f) => {
      if (geoCompanyFilter && !f.operators.some((c) => c.id === geoCompanyFilter)) return false;
      return f.locations.some((loc) => matchCity(loc.city) || matchCity(loc.name));
    });
    const events = geoModel.events.filter((ev) => {
      if (geoCompanyFilter && !ev.affected.some((c) => c.id === geoCompanyFilter)) return false;
      return ev.sites.some((s) =>
        s.locations.some((loc) => matchCity(loc.city) || matchCity(loc.name)),
      );
    });
    return {
      cityName: point?.location.city?.trim() || point?.location.name.trim() || geoCityFilter,
      region: point?.location.region ?? undefined,
      countryNames: point?.countryNames ?? [],
      coordinateSource: point?.location.coordinate_source ?? undefined,
      facilities,
      events,
    };
  }, [geoModel, geoCityFilter, geoCompanyFilter, mappedCities]);

  const selectedGeoRow = selectedGeoLinkId ? allGeoRows.get(selectedGeoLinkId) : undefined;

  // Restore focus to the exact matrix cell button when returning via Back.
  useEffect(() => {
    if (lens !== "heatmap" || !sortedMatrix.length) return;
    try {
      const saved = window.sessionStorage.getItem(MATRIX_FOCUS_SESSION_KEY);
      if (saved && matrixBtnRefs.current[saved]) {
        matrixBtnRefs.current[saved]?.focus();
        window.sessionStorage.removeItem(MATRIX_FOCUS_SESSION_KEY);
      }
    } catch {
      // sessionStorage may be unavailable in restricted contexts
    }
  }, [lens, sortedMatrix.length]);

  // Drawer focus & Escape handling (§4.3)
  useEffect(() => {
    if (!drawer) return;
    drawerHeadingRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setDrawer(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  const closeDrawer = () => {
    setDrawer(null);
    window.requestAnimationFrame(() => lastTriggerRef.current?.focus());
  };

  const openDrawer = (next: NonNullable<DrawerState>, trigger?: HTMLElement | null) => {
    lastTriggerRef.current = trigger ?? (document.activeElement as HTMLElement | null);
    setDrawer(next);
  };

  const navigate = (changes: Partial<RiskUrlState>, replace = false) => {
    const next: RiskUrlState = { ...state, ...changes };
    if (next.unassigned) next.industryId = undefined;
    const href = serializeRiskHref(next);
    if (replace) replaceHash(href);
    else pushHash(href);
  };

  const handleCapChange = (nextCap: HopDepth) => {
    if (nextCap === maxHops) return;
    navigate({ maxHops: nextCap, offset: 0 });
  };

  const handleLensKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let targetIndex = -1;
    if (e.key === "ArrowRight") targetIndex = (currentIndex + 1) % RISK_LENSES.length;
    else if (e.key === "ArrowLeft")
      targetIndex = (currentIndex - 1 + RISK_LENSES.length) % RISK_LENSES.length;
    else if (e.key === "Home") targetIndex = 0;
    else if (e.key === "End") targetIndex = RISK_LENSES.length - 1;
    if (targetIndex >= 0) {
      e.preventDefault();
      const targetLens = RISK_LENSES[targetIndex];
      tabRefs.current[targetLens]?.focus();
      navigate({ lens: targetLens });
    }
  };

  const handleMatrixCellClick = (rowIndustryId: string | null, band: RiskLevel) => {
    const focusKey = matrixFocusStorageKey(rowIndustryId, band);
    try {
      window.sessionStorage.setItem(MATRIX_FOCUS_SESSION_KEY, focusKey);
    } catch {
      // ignore storage failure
    }
    navigate({
      lens: "ranking",
      industryId: rowIndustryId ?? undefined,
      unassigned: rowIndustryId === null,
      riskLevel: band,
      offset: 0,
    });
  };

  const primaryReadTime =
    lens === "geography"
      ? formatReadTime(geoQuery.dataUpdatedAt)
      : formatReadTime(rankingQuery.dataUpdatedAt);

  const hasFilters = Boolean(industryId || unassigned || riskLevel);
  const currentPage = Math.floor(offset / RISK_PAGE_SIZE) + 1;
  const pageCount = activeRanking
    ? Math.max(1, Math.ceil(activeRanking.total / RISK_PAGE_SIZE))
    : 1;

  const selectedCompanyName =
    companyQuery.data?.name ?? selectedRankingRow?.name ?? companyId ?? "";

  const isCapDisabled = lens === "geography";
  const rankingEmptyBecauseFilter = Boolean(
    activeRanking && activeRanking.total === 0 && activeRanking.populationCount > 0 && hasFilters,
  );

  return (
    <LiveWorkspace active="risk-analysis" compactContainer>
      <div className="ra3-shell">
        {/* 4 URL-synced lens tabs (§5.1 / §10) */}
        <div className="ra3-tabs" role="tablist" aria-label="Risk Analysis lenses">
          {LENS_META.map(({ key, label, icon: Icon }, idx) => (
            <button
              key={key}
              ref={(el) => {
                tabRefs.current[key] = el;
              }}
              id={`ra3-tab-${key}`}
              type="button"
              role="tab"
              aria-selected={lens === key}
              aria-controls={`ra3-panel-${key}`}
              tabIndex={lens === key ? 0 : -1}
              className="ra3-tab"
              onKeyDown={(e) => handleLensKeyDown(e, idx)}
              onClick={() => navigate({ lens: key })}
            >
              <Icon size={15} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {/* Shared context strip: swaps to geographic scope on Geography (§10) */}
        {lens !== "geography" ? (
          <section className="ra3-strip" aria-label="Shared ranking context">
            <div className="ra3-stat">
              <span className="ra3-stat-label">Population</span>
              <strong className="ra3-stat-value">{activeRanking ? activeRanking.populationCount : "—"}</strong>
            </div>
            <div className="ra3-stat">
              <span className="ra3-stat-label">Filtered matches</span>
              <strong className="ra3-stat-value">{activeRanking ? activeRanking.total : "—"}</strong>
            </div>
            <div className="ra3-stat">
              <span className="ra3-stat-label">Rows on page</span>
              <strong className="ra3-stat-value">{activeRanking ? activeRanking.rows.length : "—"}</strong>
            </div>
            <div className="ra3-stat">
              <span className="ra3-stat-label">0 contributing events</span>
              <strong className="ra3-stat-value">{activeRanking ? activeRanking.zeroEventCount : "—"}</strong>
            </div>
            <div className="ra3-stat">
              <span className="ra3-stat-label">Multiple industries</span>
              <strong className="ra3-stat-value">{activeRanking ? activeRanking.multiIndustryCount : "—"}</strong>
            </div>
          </section>
        ) : (
          <section className="ra3-strip ra3-strip-geo" aria-label="Geographic scope summary">
            <div className="ra3-stat">
              <span className="ra3-stat-label">Companies</span>
              <strong className="ra3-stat-value">{geoQuery.data?.counts.Company ?? "—"}</strong>
            </div>
            <div className="ra3-stat">
              <span className="ra3-stat-label">Facilities</span>
              <strong className="ra3-stat-value">{geoQuery.data?.counts.Facility ?? "—"}</strong>
            </div>
            <div className="ra3-stat">
              <span className="ra3-stat-label">City-backed locations</span>
              <strong className="ra3-stat-value">
                {geoModel ? geoModel.coverage.sourceBackedLocations : "—"}
              </strong>
            </div>
            <div className="ra3-stat">
              <span className="ra3-stat-label">Events w/ OCCURS_AT</span>
              <strong className="ra3-stat-value">
                {geoModel ? geoModel.coverage.eventsWithOccurrence : "—"}
              </strong>
            </div>
            <div className="ra3-stat">
              <span className="ra3-stat-label">Geo risk aggregation</span>
              <strong className="ra3-stat-value">None</strong>
            </div>
          </section>
        )}

        {/* Ranking stale / unavailable banners (R-D) */}
        {lens !== "geography" && rankingStale && (
          <div className="ra3-banner ra3-banner-warn" role="status">
            <span className="ra3-banner-copy">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>
                Stale · as of {formatReadTime(rankingQuery.dataUpdatedAt)}. Refresh failed;
                showing retained data for this exact request scope.
              </span>
            </span>
            <button type="button" className="ra3-btn ra3-btn-sm" onClick={() => void rankingQuery.refetch()}>
              <RefreshCw size={13} aria-hidden="true" />
              Retry ranking
            </button>
          </div>
        )}

        {lens !== "geography" && rankingUnavailable && (
          <div className="ra3-banner ra3-banner-error" role="alert">
            <span className="ra3-banner-copy">
              <AlertCircle size={16} aria-hidden="true" />
              <span>
                <strong>Complete ranking unavailable.</strong>{" "}
                {rankingQuery.error instanceof Error
                  ? rankingQuery.error.message
                  : "Backend failed or returned malformed totals."}{" "}
                No totals are rebuilt from partial rows. Geography remains available independently.
              </span>
            </span>
            <div className="ra3-actions-row">
              <button type="button" className="ra3-btn ra3-btn-sm" onClick={() => void rankingQuery.refetch()}>
                <RefreshCw size={13} aria-hidden="true" />
                Retry ranking
              </button>
              <button type="button" className="ra3-btn ra3-btn-sm" onClick={() => navigate({ lens: "geography" })}>
                Open Geography
              </button>
            </div>
          </div>
        )}

        {/* ── LENS 1: RANKING (8 / 4 split) ─────────────────────────────── */}
        {lens === "ranking" && (
          <div
            id="ra3-panel-ranking"
            role="tabpanel"
            aria-labelledby="ra3-tab-ranking"
            className="ra3-grid-8-4"
          >
            <section className="ra3-panel" aria-label="Company risk ranking">
              <div className="ra3-panel-head">
                <h2>Ranking</h2>
                {rankingQuery.isFetching && activeRanking && (
                  <span className="ra3-panel-sub" role="status">Refreshing…</span>
                )}
              </div>

              {/* Server filters */}
              <div className="ra3-filters" aria-label="Ranking filters">
                <div className="ra3-field">
                  <label htmlFor="ra3-filter-industry">Industry</label>
                  <select
                    id="ra3-filter-industry"
                    className="ra3-select"
                    value={unassigned ? "__UNASSIGNED__" : industryId ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "__UNASSIGNED__") {
                        navigate({ unassigned: true, industryId: undefined, offset: 0 });
                      } else {
                        navigate({ unassigned: false, industryId: val || undefined, offset: 0 });
                      }
                    }}
                  >
                    <option value="">All industries</option>
                    {industryOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                    <option value="__UNASSIGNED__">Unassigned</option>
                  </select>
                </div>

                <div className="ra3-field">
                  <label htmlFor="ra3-filter-band">Model band</label>
                  <select
                    id="ra3-filter-band"
                    className="ra3-select"
                    value={riskLevel ?? ""}
                    onChange={(e) => {
                      const val = e.target.value as RiskLevel | "";
                      navigate({ riskLevel: val || undefined, offset: 0 });
                    }}
                  >
                    <option value="">All bands</option>
                    {FILTER_BAND_ORDER.map((b) => (
                      <option key={b} value={b}>
                        {matrixBandHeading(b)}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  className="ra3-btn"
                  disabled={!hasFilters}
                  onClick={() =>
                    navigate({ industryId: undefined, unassigned: false, riskLevel: undefined, offset: 0 })
                  }
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Reset filters
                </button>
              </div>

              {/* Active filter chips */}
              {hasFilters && (
                <div className="ra3-chips" aria-label="Active ranking filters">
                  {activeIndustryLabel && (
                    <span className="ra3-chip">
                      Industry: {activeIndustryLabel}
                      <button
                        type="button"
                        aria-label={`Remove industry filter ${activeIndustryLabel}`}
                        onClick={() => navigate({ industryId: undefined, unassigned: false, offset: 0 })}
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    </span>
                  )}
                  {riskLevel && (
                    <span className="ra3-chip">
                      Band: {matrixBandHeading(riskLevel)}
                      <button
                        type="button"
                        aria-label={`Remove band filter ${matrixBandHeading(riskLevel)}`}
                        onClick={() => navigate({ riskLevel: undefined, offset: 0 })}
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    </span>
                  )}
                  <span className="ra3-panel-sub">
                    {activeRanking ? `${activeRanking.total} match(es)` : "Updating…"}
                  </span>
                </div>
              )}

              {rankingQuery.isPending || (!activeRanking && rankingQuery.isFetching) ? (
                <div className="ra3-panel-body" aria-busy="true">
                  <div className="ra3-skeleton" />
                  <div className="ra3-skeleton" />
                  <div className="ra3-skeleton" />
                  <div className="ra3-skeleton" />
                </div>
              ) : rankingUnavailable ? (
                <div className="ra3-empty">
                  <strong>Complete ranking unavailable</strong>
                  Unable to load verified population rows for H{maxHops}.
                </div>
              ) : activeRanking && activeRanking.rows.length === 0 ? (
                <div className="ra3-empty">
                  <strong>
                    {rankingEmptyBecauseFilter
                      ? "No companies match the active ranking filters"
                      : offset > 0
                        ? "This page is empty"
                        : "No ranked companies returned"}
                  </strong>
                  <p>
                    {rankingEmptyBecauseFilter
                      ? `The full population at H${maxHops} still contains ${activeRanking.populationCount} companies.`
                      : "Adjust your filters or return to an earlier page."}
                  </p>
                  <div className="ra3-actions-row">
                    {hasFilters && (
                      <button
                        type="button"
                        className="ra3-btn"
                        onClick={() =>
                          navigate({
                            industryId: undefined,
                            unassigned: false,
                            riskLevel: undefined,
                            offset: 0,
                          })
                        }
                      >
                        Reset filters
                      </button>
                    )}
                    {offset > 0 && (
                      <button
                        type="button"
                        className="ra3-btn"
                        onClick={() => navigate({ offset: Math.max(0, offset - RISK_PAGE_SIZE) })}
                      >
                        Previous page
                      </button>
                    )}
                  </div>
                </div>
              ) : activeRanking ? (
                <>
                  {/* Desktop table */}
                  <div className="ra3-table-wrap ra3-ranking-desktop">
                    <table className="ra3-table">
                      <caption>
                        All ranked companies matching current server filters at H{maxHops}.
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col" className="ra3-col-num">Position</th>
                          <th scope="col">Company</th>
                          <th scope="col">Industries</th>
                          <th scope="col" className="ra3-col-num">Exposure (0–1)</th>
                          <th scope="col">Band</th>
                          <th scope="col" className="ra3-col-num">Distinct events</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeRanking.rows.map((row, idx) => {
                          const position = offset + idx + 1;
                          const band = formatCompanyRiskBand(row);
                          const isSelected = companyId === row.companyId;
                          return (
                            <tr
                              key={row.companyId}
                              data-selected={isSelected}
                              onClick={(e) => {
                                if ((e.target as HTMLElement).closest("a,button")) return;
                                navigate({ companyId: row.companyId });
                              }}
                            >
                              <td className="ra3-col-num">{position}</td>
                              <td>
                                <button
                                  type="button"
                                  className="ra3-row-link"
                                  onClick={() => navigate({ companyId: row.companyId })}
                                >
                                  {row.name}
                                </button>
                                <span className="ra3-cell-sub ra3-mono">{row.companyId}</span>
                              </td>
                              <td>
                                {row.industries.length > 0
                                  ? row.industries.map((i) => i.name).join(", ")
                                  : "Unassigned"}
                              </td>
                              <td className="ra3-col-num">
                                <div className="ra3-score-cell">
                                  <div className="ra3-bar-track" aria-hidden="true">
                                    <div
                                      className="ra3-bar-fill"
                                      data-tone={band.tone}
                                      style={{
                                        width: `${Math.max(0, Math.min(100, row.currentRisk * 100))}%`,
                                      }}
                                    />
                                  </div>
                                  <strong>{formatScoreWithPrecision(row.currentRisk)}</strong>
                                </div>
                              </td>
                              <td>
                                <span className="ra3-band-badge" data-tone={band.tone}>
                                  {bandIcon(row.riskLevel, band.valid)}
                                  {row.riskLevel === "NONE" && band.valid ? "None modeled" : band.label}
                                </span>
                                {row.riskLevel === "NONE" && band.valid && (
                                  <span className="ra3-cell-sub">
                                    {describeNoneBand(row.contributingEventCount)}
                                  </span>
                                )}
                              </td>
                              <td className="ra3-col-num">{row.contributingEventCount}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile cards */}
                  <div className="ra3-ranking-mobile" role="region" aria-label="Ranking records">
                    {activeRanking.rows.map((row, idx) => {
                      const band = formatCompanyRiskBand(row);
                      return (
                        <article
                          key={row.companyId}
                          className="ra3-rank-card"
                          data-selected={companyId === row.companyId}
                        >
                          <div className="ra3-top-item-head">
                            <button
                              type="button"
                              className="ra3-row-link"
                              onClick={() => navigate({ companyId: row.companyId })}
                            >
                              #{offset + idx + 1} · {row.name}
                            </button>
                            <span className="ra3-band-badge" data-tone={band.tone}>
                              {bandIcon(row.riskLevel, band.valid)}
                              {row.riskLevel === "NONE" && band.valid ? "None modeled" : band.label}
                            </span>
                          </div>
                          <div className="ra3-cell-sub">
                            {row.industries.length > 0
                              ? row.industries.map((i) => i.name).join(", ")
                              : "Unassigned"}
                          </div>
                          <div className="ra3-actions-row">
                            <strong className="ra3-num">
                              {formatScoreWithPrecision(row.currentRisk)}
                            </strong>
                            <span className="ra3-panel-sub">
                              {row.contributingEventCount} distinct event(s)
                            </span>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {/* Pagination */}
                  <div className="ra3-panel-foot">
                    <span>{formatRankingRange(offset, activeRanking.rows.length, activeRanking.total)}</span>
                    <div className="ra3-pagination">
                      <button
                        type="button"
                        className="ra3-btn ra3-btn-sm"
                        disabled={offset === 0 || rankingQuery.isFetching}
                        onClick={() => navigate({ offset: Math.max(0, offset - RISK_PAGE_SIZE) })}
                      >
                        Previous
                      </button>
                      <span className="ra3-num">
                        Page {currentPage} of {pageCount}
                      </span>
                      <button
                        type="button"
                        className="ra3-btn ra3-btn-sm"
                        disabled={offset + RISK_PAGE_SIZE >= activeRanking.total || rankingQuery.isFetching}
                        onClick={() => navigate({ offset: offset + RISK_PAGE_SIZE })}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              ) : null}
            </section>

            {/* 4-column detail pane */}
            <aside className="ra3-panel" aria-label="Selected company summary">
              <div className="ra3-panel-head">
                <h2>{companyId ? selectedCompanyName : "Risk interpretation"}</h2>
              </div>
              <div className="ra3-panel-body">
                {!companyId ? (
                  <>
                    <p className="ra3-aside-copy">
                      Scores describe modelled exposure in the recorded research graph, not
                      probability of loss.
                    </p>
                    <div className="ra3-aside-section">
                      <h3>Aggregation</h3>
                      <p className="ra3-aside-copy">
                        Current risk combines strongest contributions per event. Path-level scores
                        remain separate.
                      </p>
                    </div>
                    <div className="ra3-aside-section">
                      <h3>Coverage</h3>
                      <p className="ra3-aside-copy">
                        Choose a ranked company to inspect its scope. Missing observations remain
                        unavailable.
                      </p>
                    </div>
                    <div className="ra3-aside-section">
                      <h3>Risk bands</h3>
                      <div className="ra3-legend">
                        {FILTER_BAND_ORDER.map((b) => (
                          <span
                            key={b}
                            className="ra3-legend-badge"
                            data-tone={riskBandTone(b)}
                          >
                            {bandIcon(b)}
                            {riskBandLabel(b)}
                          </span>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {isSelectedOutsidePage && (
                      <div className="ra3-banner ra3-banner-info" role="status">
                        <span>Outside current results</span>
                        {hasFilters && (
                          <button
                            type="button"
                            className="ra3-btn ra3-btn-sm"
                            onClick={() =>
                              navigate({
                                industryId: undefined,
                                unassigned: false,
                                riskLevel: undefined,
                                offset: 0,
                              })
                            }
                          >
                            Show all
                          </button>
                        )}
                      </div>
                    )}

                    <div className="ra3-rule-graph">
                      <span className="ra3-ev-label ra3-ev-graph">Identity</span>
                      <dl className="ra3-dl" style={{ marginTop: 8 }}>
                        <dt>Canonical ID</dt>
                        <dd className="ra3-mono">{companyId}</dd>
                        <dt>Legal name</dt>
                        <dd>{companyQuery.data?.legalName ?? "Not returned"}</dd>
                        <dt>Entity type</dt>
                        <dd>{companyQuery.data?.entityType ?? "Not returned"}</dd>
                      </dl>
                    </div>

                    <div className="ra3-rule-computed">
                      <span className="ra3-ev-label ra3-ev-computed">
                        Aggregate · H{maxHops}
                      </span>
                      {riskQuery.isPending || (!activeRiskSummary && riskQuery.isFetching) ? (
                        <div className="ra3-skeleton" style={{ marginTop: 8 }} />
                      ) : riskQuery.isError ? (
                        <p className="ra3-panel-sub" role="alert">
                          Aggregate unavailable at H{maxHops}.
                        </p>
                      ) : activeRiskSummary ? (
                        <dl className="ra3-dl" style={{ marginTop: 8 }}>
                          <dt>Exposure score</dt>
                          <dd className="ra3-num">
                            <strong>{formatScoreWithPrecision(activeRiskSummary.currentRisk)}</strong>
                          </dd>
                          <dt>Model band</dt>
                          <dd>
                            {(() => {
                              const b = formatCompanyRiskBand(activeRiskSummary);
                              return (
                                <span className="ra3-band-badge" data-tone={b.tone}>
                                  {bandIcon(activeRiskSummary.riskLevel, b.valid)}
                                  {activeRiskSummary.riskLevel === "NONE" && b.valid
                                    ? "None modeled"
                                    : b.label}
                                </span>
                              );
                            })()}
                          </dd>
                          <dt>Distinct events</dt>
                          <dd className="ra3-num">
                            {activeRiskSummary.contributingEventCount}
                            {activeRiskSummary.riskLevel === "NONE" && (
                              <span className="ra3-cell-sub">
                                {describeNoneBand(activeRiskSummary.contributingEventCount)}
                              </span>
                            )}
                          </dd>
                        </dl>
                      ) : null}
                    </div>

                    <div>
                      <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>Top 3 distinct contributions</h3>
                      {exposureQuery.isPending || (!activeExposure && exposureQuery.isFetching) ? (
                        <div className="ra3-skeleton" />
                      ) : exposureQuery.isError ? (
                        <p className="ra3-panel-sub" role="alert">Contributions unavailable.</p>
                      ) : groupedContributions.length === 0 ? (
                        <p className="ra3-panel-sub">
                          No contributions returned at H{maxHops}.
                        </p>
                      ) : (
                        <ul className="ra3-top-list">
                          {groupedContributions.slice(0, 3).map((group) => (
                            <li key={group.eventId} className="ra3-top-item">
                              <div className="ra3-top-item-head">
                                <a className="ra3-row-link" href={liveEventsHref(group.eventId)}>
                                  {formatEventType(group.eventType ?? group.eventId)}
                                </a>
                                <strong className="ra3-num">
                                  {formatScoreWithPrecision(group.primary.propagatedRisk)}
                                </strong>
                              </div>
                              <span className="ra3-panel-sub">
                                H{group.primary.hop} · Origin: {group.primary.sourceEntity.name}
                                {group.isUnknownSeverity ? " · Exposure indeterminate" : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="ra3-actions-row">
                      <button
                        type="button"
                        className="ra3-btn ra3-btn-primary"
                        onClick={() => navigate({ lens: "exposure" })}
                      >
                        Company exposure
                      </button>
                      <a
                        className="ra3-btn"
                        href={liveCompanyHref(companyId, { maxHops, eventId })}
                      >
                        Open profile
                        <ArrowUpRight size={14} aria-hidden="true" />
                      </a>
                    </div>
                  </>
                )}
              </div>
            </aside>
          </div>
        )}

        {/* ── LENS 2: INDUSTRY HEATMAP (12 columns) ─────────────────────── */}
        {lens === "heatmap" && (
          <section
            id="ra3-panel-heatmap"
            role="tabpanel"
            aria-labelledby="ra3-tab-heatmap"
            className="ra3-panel"
            aria-label="Industry heatmap matrix"
          >
            <div className="ra3-panel-head">
              <h2>Industry heatmap</h2>
            </div>

            {rankingQuery.isPending || (!activeRanking && rankingQuery.isFetching) ? (
              <div className="ra3-panel-body" aria-busy="true">
                <div className="ra3-skeleton" />
                <div className="ra3-skeleton" />
                <div className="ra3-skeleton" />
              </div>
            ) : rankingUnavailable ? (
              <div className="ra3-empty">
                <strong>Complete ranking unavailable</strong>
                Industry × band matrix cannot be displayed without a validated population response.
              </div>
            ) : activeRanking ? (
              <>
                <div className="ra3-table-wrap ra3-matrix-desktop">
                  <table className="ra3-table ra3-matrix">
                    <colgroup>
                      <col className="ra3-matrix-col-industry" />
                      {MATRIX_BAND_ORDER.map((band) => (
                        <col key={band} className="ra3-matrix-col-band" />
                      ))}
                      <col className="ra3-matrix-col-total" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">Industry</th>
                        {MATRIX_BAND_ORDER.map((band) => (
                          <th key={band} scope="col">{matrixBandHeading(band)}</th>
                        ))}
                        <th scope="col">Memberships</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedMatrix.map((row) => (
                        <tr key={row.industryId ?? "__UNASSIGNED__"}>
                          <th scope="row" style={{ background: "transparent", fontWeight: 600 }}>
                            {row.industryId === null ? "Unassigned" : row.name}
                          </th>
                          {MATRIX_BAND_ORDER.map((band) => {
                            const count = row.counts[band] ?? 0;
                            const tint = matrixCellTintLevel(count, maxCellCount);
                            const cellKey = matrixFocusStorageKey(row.industryId, band);
                            const rowLabel = row.industryId === null ? "Unassigned" : row.name;
                            return (
                              <td key={band}>
                                <button
                                  ref={(el) => {
                                    matrixBtnRefs.current[cellKey] = el;
                                  }}
                                  type="button"
                                  className="ra3-matrix-cell-btn"
                                  data-tone={riskBandTone(band)}
                                  data-tint={tint}
                                  aria-label={`Filter Ranking to ${rowLabel}, ${matrixBandHeading(band)}: ${count}`}
                                  onClick={() => handleMatrixCellClick(row.industryId, band)}
                                >
                                  {count}
                                </button>
                              </td>
                            );
                          })}
                          <td className="ra3-num" style={{ fontWeight: 700 }}>{row.companyCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile expandable row-by-row alternative */}
                <div className="ra3-matrix-mobile" role="region" aria-label="Industry counts list">
                  {sortedMatrix.map((row) => {
                    const rowLabel = row.industryId === null ? "Unassigned" : row.name;
                    return (
                      <details key={row.industryId ?? "__UNASSIGNED__"} className="ra3-matrix-card" open>
                        <summary>
                          <span>{rowLabel}</span>
                          <span className="ra3-num">{row.companyCount} memberships</span>
                        </summary>
                        <div className="ra3-matrix-card-grid">
                          {MATRIX_BAND_ORDER.map((band) => {
                            const count = row.counts[band] ?? 0;
                            return (
                              <button
                                key={band}
                                type="button"
                                className="ra3-matrix-cell-btn"
                                data-tone={riskBandTone(band)}
                                data-tint={matrixCellTintLevel(count, maxCellCount)}
                                onClick={() => handleMatrixCellClick(row.industryId, band)}
                              >
                                {matrixBandHeading(band)}: {count}
                              </button>
                            );
                          })}
                        </div>
                      </details>
                    );
                  })}
                </div>

                <div className="ra3-panel-foot">
                  <span>
                    Population: <strong>{activeRanking.populationCount}</strong> unique firms ·
                    Multi-industry: <strong>{activeRanking.multiIndustryCount}</strong>
                  </span>
                  <span>Unassigned uses the dedicated unassigned flag when filtering Ranking.</span>
                </div>
              </>
            ) : null}
          </section>
        )}

        {/* ── LENS 3: COMPANY EXPOSURE (7 / 5 split) ────────────────────── */}
        {lens === "exposure" && (
          <div
            id="ra3-panel-exposure"
            role="tabpanel"
            aria-labelledby="ra3-tab-exposure"
            className="ra3-grid-7-5"
          >
            <section className="ra3-panel" aria-label="Company event contributions">
              <div className="ra3-panel-head">
                <h2>{companyId ? `${selectedCompanyName} · Exposure` : "Company exposure"}</h2>
                {companyId && (
                  <div className="ra3-actions-row">
                    <a
                      className="ra3-btn ra3-btn-sm"
                      href={liveHref("network", {
                        mode: "impact",
                        companyId,
                        maxHops,
                      })}
                    >
                      Company reach
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </a>
                  </div>
                )}
              </div>

              <div className="ra3-panel-body">
                {!companyId ? (
                  <div className="ra3-empty">
                    <strong>No company selected</strong>
                    <p>Choose a firm from Ranking to inspect its event contributions and history.</p>
                    <button
                      type="button"
                      className="ra3-btn ra3-btn-primary"
                      onClick={() => navigate({ lens: "ranking" })}
                    >
                      Choose from ranking
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Separate labeled comparison rows (§10) */}
                    <div className="ra3-compare-grid">
                      <div className="ra3-compare-card ra3-rule-computed">
                        <span className="ra3-panel-sub">Company aggregate · H{maxHops}</span>
                        {riskQuery.isPending || (!activeRiskSummary && riskQuery.isFetching) ? (
                          <strong>…</strong>
                        ) : riskQuery.isError ? (
                          <strong>Unavailable</strong>
                        ) : activeRiskSummary ? (
                          <>
                            <strong>{formatScoreWithPrecision(activeRiskSummary.currentRisk)}</strong>
                            <span className="ra3-panel-sub">
                              {formatCompanyRiskBand(activeRiskSummary).label} ·{" "}
                              {activeRiskSummary.contributingEventCount} distinct event(s)
                            </span>
                          </>
                        ) : null}
                      </div>

                      <div className="ra3-compare-card ra3-rule-reported">
                        <div className="ra3-top-item-head">
                          <span className="ra3-panel-sub">
                            {eventId ? `Selected event contribution · ${eventId}` : "Selected event contribution"}
                          </span>
                          {eventId && (
                            <button
                              type="button"
                              className="ra3-btn ra3-btn-sm"
                              onClick={() => navigate({ eventId: undefined }, true)}
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        {!eventId ? (
                          <>
                            <strong>No event selected</strong>
                            <span className="ra3-panel-sub">
                              Select any event row below or in Reconstructed history to compare side by side.
                            </span>
                          </>
                        ) : referringContribution ? (
                          <>
                            <strong>
                              {referringContribution.isUnknownSeverity
                                ? "Indeterminate"
                                : formatScoreWithPrecision(referringContribution.primary.propagatedRisk)}
                            </strong>
                            <span className="ra3-panel-sub">
                              {referringContribution.isUnknownSeverity
                                ? "Severity unknown · mapped to 0 in calculation"
                                : `H${referringContribution.primary.hop} from ${referringContribution.primary.sourceEntity.name}`}
                            </span>
                          </>
                        ) : (
                          <>
                            <strong>Not contributing</strong>
                            <span className="ra3-panel-sub">
                              No returned contribution for {eventId} at H{maxHops}.
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {!reconciliation.reconciled && (
                      <div className="ra3-banner ra3-banner-warn" role="alert">
                        <span className="ra3-banner-copy">
                          <AlertTriangle size={15} aria-hidden="true" />
                          <span>{reconciliation.message}</span>
                        </span>
                        <button
                          type="button"
                          className="ra3-btn ra3-btn-sm"
                          onClick={() => {
                            void exposureQuery.refetch();
                            void riskQuery.refetch();
                          }}
                        >
                          Refresh
                        </button>
                      </div>
                    )}

                    {exposureQuery.isPending || (!activeExposure && exposureQuery.isFetching) ? (
                      <div aria-busy="true" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <div className="ra3-skeleton" />
                        <div className="ra3-skeleton" />
                      </div>
                    ) : exposureQuery.isError ? (
                      <div className="ra3-banner ra3-banner-error" role="alert">
                        <span>Exposure contributions unavailable for H{maxHops}.</span>
                        <button type="button" className="ra3-btn ra3-btn-sm" onClick={() => void exposureQuery.refetch()}>
                          Retry
                        </button>
                      </div>
                    ) : groupedContributions.length === 0 ? (
                      <div className="ra3-empty">
                        <strong>No contributions returned at H{maxHops}</strong>
                        This does not establish safety or rule out unrecorded links.
                      </div>
                    ) : (
                      <div className="ra3-table-wrap">
                        <table className="ra3-table">
                          <caption>
                            Distinct event contributions for {selectedCompanyName} at H{maxHops}.
                            Rows are not additive.
                          </caption>
                          <thead>
                            <tr>
                              <th scope="col">Event & origin</th>
                              <th scope="col">Severity</th>
                              <th scope="col">Hop</th>
                              <th scope="col" className="ra3-col-num">Strongest contribution</th>
                              <th scope="col">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {groupedContributions.map((group) => {
                              const isExpanded = Boolean(expandedEvents[group.eventId]);
                              const isSelectedEvent = eventId === group.eventId;
                              return (
                                <tr
                                  key={group.eventId}
                                  data-selected={isSelectedEvent}
                                  onClick={(e) => {
                                    if ((e.target as HTMLElement).closest("a,button")) return;
                                    navigate({ eventId: isSelectedEvent ? undefined : group.eventId }, true);
                                  }}
                                >
                                  <td>
                                    <button
                                      type="button"
                                      className="ra3-row-link"
                                      aria-pressed={isSelectedEvent}
                                      onClick={() =>
                                        navigate({ eventId: isSelectedEvent ? undefined : group.eventId }, true)
                                      }
                                    >
                                      {formatEventType(group.eventType ?? group.eventId)}
                                    </button>
                                    <span className="ra3-cell-sub ra3-mono">{group.eventId}</span>
                                    <span className="ra3-cell-sub">
                                      Origin: {group.primary.sourceEntity.name}
                                      {group.source ? ` · ${group.source}` : ""}
                                    </span>
                                    {group.hasTieForStrongest && (
                                      <span className="ra3-cell-sub">Equal highest contributions</span>
                                    )}
                                    {group.otherPaths.length > 0 && (
                                      <div style={{ marginTop: 4 }}>
                                        <button
                                          type="button"
                                          className="ra3-btn ra3-btn-sm"
                                          aria-expanded={isExpanded}
                                          onClick={() =>
                                            setExpandedEvents((prev) => ({
                                              ...prev,
                                              [group.eventId]: !prev[group.eventId],
                                            }))
                                          }
                                        >
                                          {isExpanded ? "Hide" : "Show"} {group.otherPaths.length} other path(s)
                                        </button>
                                        {isExpanded && (
                                          <ul className="ra3-top-list" style={{ marginTop: 6 }}>
                                            {group.otherPaths.map((alt) => (
                                              <li key={alt.exposureId} className="ra3-top-item">
                                                <span className="ra3-panel-sub">
                                                  H{alt.hop} · {formatScoreWithPrecision(alt.propagatedRisk)} ·{" "}
                                                  {alt.path.map((n) => n.name).join(" → ")}
                                                </span>
                                              </li>
                                            ))}
                                          </ul>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  <td>
                                    <span className="ra3-sev-badge" data-tone={riskBandTone(group.severity)}>
                                      {severityIcon(group.severity)}
                                      {riskBandLabel(group.severity)}
                                    </span>
                                    {group.isUnknownSeverity && (
                                      <span className="ra3-cell-sub">
                                        Exposure indeterminate
                                      </span>
                                    )}
                                  </td>
                                  <td className="ra3-num">H{group.primary.hop}</td>
                                  <td className="ra3-col-num">
                                    <div className="ra3-score-cell">
                                      <div className="ra3-bar-track" aria-hidden="true">
                                        <div
                                          className="ra3-bar-fill"
                                          style={{
                                            width: `${Math.max(0, Math.min(100, group.primary.propagatedRisk * 100))}%`,
                                          }}
                                        />
                                      </div>
                                      <strong>{formatScoreWithPrecision(group.primary.propagatedRisk)}</strong>
                                    </div>
                                  </td>
                                  <td>
                                    <div className="ra3-actions-row">
                                      <button
                                        type="button"
                                        className="ra3-btn ra3-btn-sm"
                                        onClick={(e) =>
                                          openDrawer(
                                            { kind: "calculation", group, row: group.primary },
                                            e.currentTarget,
                                          )
                                        }
                                      >
                                        Inspect calculation
                                      </button>
                                      <a
                                        className="ra3-btn ra3-btn-sm"
                                        href={liveEventsHref(group.eventId)}
                                      >
                                        Open event
                                      </a>
                                      <a
                                        className="ra3-btn ra3-btn-sm"
                                        href={liveHref("network", {
                                          mode: "impact",
                                          eventId: group.eventId,
                                          targetId: companyId,
                                          maxHops,
                                        })}
                                      >
                                        Trace
                                      </a>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>

            {/* Right 5 cols: Reconstructed exposure history */}
            <aside className="ra3-panel" aria-label="Reconstructed exposure history">
              <div className="ra3-panel-head">
                <h2>Reconstructed history</h2>
                {companyId && (
                  <a className="ra3-btn ra3-btn-sm" href={liveCompanyHref(companyId, { maxHops, eventId })}>
                    Open company
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                )}
              </div>

              <div className="ra3-panel-body">
                {!companyId ? (
                  <p className="ra3-panel-sub">Select a company to view its reconstructed series.</p>
                ) : historyQuery.isPending || (!activeHistory && historyQuery.isFetching) ? (
                  <div className="ra3-skeleton" />
                ) : historyQuery.isError ? (
                  <div className="ra3-banner ra3-banner-error" role="alert">
                    <span>Reconstructed history unavailable.</span>
                    <button type="button" className="ra3-btn ra3-btn-sm" onClick={() => void historyQuery.refetch()}>
                      Retry
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="ra3-rule-computed">
                      <strong>{historyModel.summaryLabel}</strong>
                      {historyModel.isTruncated && (
                        <span className="ra3-cell-sub">
                          Series truncated to limit {activeHistory?.limit ?? RISK_HISTORY_LIMIT}.
                        </span>
                      )}
                      {historyModel.unparseableCount > 0 && (
                        <span className="ra3-cell-sub">
                          {historyModel.unparseableCount} point(s) omitted from chart due to unverified timestamps.
                        </span>
                      )}
                    </div>

                    {historyModel.hasChart ? (
                      <div className="ra3-chart-wrap" role="img" aria-label={`Step-after reconstructed exposure chart for ${selectedCompanyName} at H${maxHops}`}>
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={historyModel.chartPoints} margin={{ top: 10, right: 12, bottom: 8, left: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis
                              dataKey="epochMs"
                              type="number"
                              domain={["dataMin", "dataMax"]}
                              tickFormatter={(ms: number) => new Date(ms).toISOString().slice(0, 10)}
                              tick={{ fontSize: 12, fill: "#475569" }}
                              stroke="#94a3b8"
                            />
                            <YAxis
                              domain={[0, 1]}
                              ticks={[0, 0.25, 0.5, 0.75, 1]}
                              tick={{ fontSize: 12, fill: "#475569" }}
                              stroke="#94a3b8"
                            />
                            <Tooltip
                              formatter={(val: unknown) => [
                                formatScoreWithPrecision(typeof val === "number" ? val : Number(val)),
                                "Exposure",
                              ]}
                              labelFormatter={(ms: unknown) =>
                                typeof ms === "number" ? formatUtcTimestamp(new Date(ms).toISOString()) : String(ms)
                              }
                            />
                            <Line
                              type="stepAfter"
                              dataKey="score"
                              stroke="#1d4ed8"
                              strokeWidth={2}
                              dot={{ r: historyModel.isSinglePoint ? 6 : 3, fill: "#1d4ed8" }}
                              activeDot={{ r: 6 }}
                              isAnimationActive={false}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <p className="ra3-panel-sub">
                        No timestamped history points returned; chart omitted.
                      </p>
                    )}

                    {historyModel.points.length > 0 && (
                      <div className="ra3-table-wrap">
                        <table className="ra3-table">
                          <caption>Synchronized event table in returned chronological order.</caption>
                          <thead>
                            <tr>
                              <th scope="col">Timestamp (UTC)</th>
                              <th scope="col">Event</th>
                              <th scope="col" className="ra3-col-num">Score</th>
                              <th scope="col">Band</th>
                            </tr>
                          </thead>
                          <tbody>
                            {historyModel.points.map((pt, i) => {
                              const b = formatHistoryRiskBand({
                                riskLevel: pt.riskLevel,
                                riskBandValid: pt.riskBandValid,
                              });
                              const isSelectedEvent = eventId === pt.eventId;
                              return (
                                <tr
                                  key={`${pt.eventId}:${i}`}
                                  data-selected={isSelectedEvent}
                                  onClick={(e) => {
                                    if ((e.target as HTMLElement).closest("a,button")) return;
                                    navigate({ eventId: isSelectedEvent ? undefined : pt.eventId }, true);
                                  }}
                                >
                                  <td className="ra3-num">{pt.timestampLabel}</td>
                                  <td>
                                    <button
                                      type="button"
                                      className="ra3-row-link ra3-mono"
                                      aria-pressed={isSelectedEvent}
                                      onClick={() =>
                                        navigate({ eventId: isSelectedEvent ? undefined : pt.eventId }, true)
                                      }
                                    >
                                      {pt.eventId}
                                    </button>
                                  </td>
                                  <td className="ra3-col-num">{formatScoreWithPrecision(pt.score)}</td>
                                  <td>
                                    <span className="ra3-band-badge" data-tone={b.tone}>
                                      {bandIcon(pt.riskLevel, pt.riskBandValid)}
                                      {pt.riskLevel === "NONE" && pt.riskBandValid ? "None modeled" : b.label}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            </aside>
          </div>
        )}

        {/* ── LENS 4: GEOGRAPHY (8 / 4 split, independent of ranking) ───── */}
        {lens === "geography" && (
          <div
            id="ra3-panel-geography"
            role="tabpanel"
            aria-labelledby="ra3-tab-geography"
            className="ra3-grid-8-4 ra3-geo-grid"
          >
            <section className="ra3-panel" aria-label="Geographic association context">
              <div className="ra3-panel-head">
                <h2>Geography</h2>
                <div className="ra3-actions-row">
                  <div className="ra3-geo-switch" role="group" aria-label="Geography view">
                    <button
                      type="button"
                      className="ra3-geo-switch-btn"
                      aria-pressed={geoViewMode === "map"}
                      onClick={() => setGeoViewMode("map")}
                    >
                      Map
                    </button>
                    <button
                      type="button"
                      className="ra3-geo-switch-btn"
                      aria-pressed={geoViewMode === "table"}
                      onClick={() => setGeoViewMode("table")}
                    >
                      Associations ({allGeoRows.size})
                    </button>
                  </div>
                  {geoQuery.dataUpdatedAt > 0 && (
                    <span className="ra3-panel-sub">Read: {formatReadTime(geoQuery.dataUpdatedAt)}</span>
                  )}
                </div>
              </div>

              <div className="ra3-filters" aria-label="Geography filters">
                <div className="ra3-field">
                  <label htmlFor="ra3-geo-company">Company</label>
                  <select
                    id="ra3-geo-company"
                    className="ra3-select"
                    value={geoCompanyFilter}
                    onChange={(e) => setGeoCompanyFilter(e.target.value)}
                  >
                    <option value="">All companies</option>
                    {geoCompanyOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ra3-field">
                  <label htmlFor="ra3-geo-city">City / Location</label>
                  <select
                    id="ra3-geo-city"
                    className="ra3-select"
                    value={geoCityFilter}
                    onChange={(e) => setGeoCityFilter(e.target.value)}
                  >
                    <option value="">All locations</option>
                    {geoCityOptions.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ra3-field">
                  <label htmlFor="ra3-geo-country">Country</label>
                  <select
                    id="ra3-geo-country"
                    className="ra3-select"
                    value={geoCountryFilter}
                    onChange={(e) => setGeoCountryFilter(e.target.value)}
                  >
                    <option value="">All countries</option>
                    {geoCountryOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  className="ra3-btn"
                  disabled={!geoCompanyFilter && !geoCityFilter && !geoCountryFilter && geoGroupFilter === "ALL"}
                  onClick={() => {
                    setGeoCompanyFilter("");
                    setGeoCityFilter("");
                    setGeoCountryFilter("");
                    setGeoGroupFilter("ALL");
                  }}
                >
                  Clear filters
                </button>
              </div>

              {geoQuery.isPending ? (
                <div className="ra3-panel-body" aria-busy="true">
                  <div className="ra3-skeleton" />
                  <div className="ra3-skeleton" />
                  <div className="ra3-skeleton" />
                </div>
              ) : geoQuery.isError ? (
                <div className="ra3-empty" role="alert">
                  <strong>Complete geographic context unavailable</strong>
                  <p>
                    {geoQuery.error instanceof Error
                      ? geoQuery.error.message
                      : "Failed to load geographic snapshot."}
                  </p>
                  <button type="button" className="ra3-btn" onClick={() => void geoQuery.refetch()}>
                    <RefreshCw size={14} aria-hidden="true" />
                    Retry geography
                  </button>
                </div>
              ) : allGeoRows.size === 0 ? (
                <div className="ra3-empty">
                  <strong>No geographic associations match the filter</strong>
                  Try clearing the company or city filter.
                </div>
              ) : geoViewMode === "map" ? (
                mappedCities.length > 0 ? (
                  <Suspense
                    fallback={
                      <div className="ra3-panel-body" aria-busy="true">
                        <div className="ra3-skeleton" style={{ height: 420 }} />
                      </div>
                    }
                  >
                    <InteractiveGeoMap
                      points={mappedCities}
                      selectedCityName={geoCityFilter || undefined}
                      onSelectCity={(city) =>
                        setGeoCityFilter((prev) =>
                          prev.toLowerCase() === city.toLowerCase() ? "" : city,
                        )
                      }
                    />
                  </Suspense>
                ) : (
                  <div className="ra3-empty">
                    <strong>No mapped cities match the current filters</strong>
                    Try clearing your company, city, or country filter.
                  </div>
                )
              ) : (
                <>
                  <div className="ra3-geo-pills" role="group" aria-label="Filter geography by type">
                    <button
                      type="button"
                      className="ra3-geo-pill"
                      aria-pressed={geoGroupFilter === "ALL"}
                      onClick={() => setGeoGroupFilter("ALL")}
                    >
                      All <span className="ra3-num">{allGeoRows.size}</span>
                    </button>
                    {geoSections.map((section) => (
                      <button
                        key={section.kind}
                        type="button"
                        className="ra3-geo-pill"
                        aria-pressed={geoGroupFilter === section.kind}
                        onClick={() => setGeoGroupFilter(section.kind)}
                      >
                        {section.kind} <span className="ra3-num">{section.rows.length}</span>
                      </button>
                    ))}
                  </div>

                  {visibleGeoRows.length === 0 ? (
                    <div className="ra3-empty">
                      <strong>No {geoGroupFilter.toLowerCase()} associations match the filter</strong>
                    </div>
                  ) : (
                    <div className="ra3-table-wrap">
                      <table className="ra3-table">
                        <thead>
                          <tr>
                            <th scope="col">From</th>
                            <th scope="col">Link</th>
                            <th scope="col">To</th>
                            <th scope="col">City / Region</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleGeoRows.map((row) => (
                            <tr
                              key={row.id}
                              data-selected={selectedGeoLinkId === row.id}
                              onClick={(e) => {
                                if ((e.target as HTMLElement).closest("a,button")) return;
                                setSelectedGeoLinkId(row.id);
                              }}
                            >
                              <td>
                                <button
                                  type="button"
                                  className="ra3-row-link"
                                  onClick={() => setSelectedGeoLinkId(row.id)}
                                >
                                  {row.sourceName}
                                </button>
                                <span className="ra3-cell-sub">{row.link.source_kind}</span>
                              </td>
                              <td>
                                <span className="ra3-link-pill" data-type={row.link.type}>
                                  {row.link.type}
                                </span>
                              </td>
                              <td>
                                <span>{row.targetName}</span>
                                <span className="ra3-cell-sub">{row.link.target_kind}</span>
                              </td>
                              <td>
                                {[row.city, row.region].filter(Boolean).join(", ") || "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Synchronized right panel: City footprint / City list in Map mode, Relationship detail in Associations mode */}
            <aside
              className="ra3-panel ra3-geo-aside"
              aria-label={geoViewMode === "map" ? "Selected city footprint" : "Selected geographic relationship"}
            >
              <div className="ra3-panel-head">
                <h2>
                  {geoViewMode === "map"
                    ? selectedCityDetails
                      ? selectedCityDetails.cityName
                      : `Cities (${mappedCities.length})`
                    : "Relationship detail"}
                </h2>
                {geoViewMode === "map" && selectedCityDetails && (
                  <button
                    type="button"
                    className="ra3-btn ra3-btn-sm"
                    onClick={() => setGeoCityFilter("")}
                  >
                    All cities
                  </button>
                )}
              </div>
              <div className="ra3-panel-body">
                {geoViewMode === "map" ? (
                  selectedCityDetails ? (
                    <>
                      <div className="ra3-rule-graph">
                        <span className="ra3-ev-label ra3-ev-graph">City context</span>
                        <dl className="ra3-dl" style={{ marginTop: 8 }}>
                          <dt>Region</dt>
                          <dd>
                            {[selectedCityDetails.region, ...selectedCityDetails.countryNames]
                              .filter(Boolean)
                              .join(", ") || "Not returned"}
                          </dd>
                          <dt>Coord source</dt>
                          <dd>{selectedCityDetails.coordinateSource ?? "Not returned"}</dd>
                        </dl>
                      </div>

                      <div>
                        <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>
                          Facilities ({selectedCityDetails.facilities.length})
                        </h3>
                        {selectedCityDetails.facilities.length === 0 ? (
                          <p className="ra3-panel-sub">No recorded facilities at this city.</p>
                        ) : (
                          <ul className="ra3-top-list">
                            {selectedCityDetails.facilities.map((f) => (
                              <li key={f.facility.id} className="ra3-top-item">
                                <strong>{f.facility.name}</strong>
                                <span className="ra3-panel-sub">
                                  {f.operators.length > 0 ? (
                                    f.operators.map((op, idx) => (
                                      <span key={op.id}>
                                        {idx > 0 ? ", " : ""}
                                        <a className="ra3-row-link" href={liveCompanyHref(op.id, { maxHops })}>
                                          {op.name}
                                        </a>
                                      </span>
                                    ))
                                  ) : (
                                    "Operator not returned"
                                  )}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div>
                        <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>
                          Events · OCCURS_AT ({selectedCityDetails.events.length})
                        </h3>
                        {selectedCityDetails.events.length === 0 ? (
                          <p className="ra3-panel-sub">No event occurrences linked here.</p>
                        ) : (
                          <ul className="ra3-top-list">
                            {selectedCityDetails.events.map((ev) => (
                              <li key={ev.event.id} className="ra3-top-item">
                                <a className="ra3-row-link" href={liveEventsHref(ev.event.id)}>
                                  {ev.event.name}
                                </a>
                                <span className="ra3-panel-sub ra3-mono">{ev.event.id}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <button
                        type="button"
                        className="ra3-btn ra3-btn-sm"
                        onClick={() => setGeoViewMode("table")}
                      >
                        View associations in table ({allGeoRows.size})
                      </button>
                    </>
                  ) : mappedCities.length === 0 ? (
                    <p className="ra3-panel-sub">No mapped cities match your active filters.</p>
                  ) : (
                    <ul className="ra3-city-list" aria-label="Mapped cities list">
                      {mappedCities.map((pt) => {
                        const label = pt.location.city?.trim() || pt.location.name.trim();
                        return (
                          <li key={pt.location.id}>
                            <button
                              type="button"
                              className="ra3-city-item"
                              onClick={() => setGeoCityFilter(label)}
                            >
                              <div className="ra3-top-item-head">
                                <strong>{label}</strong>
                                <span className="ra3-panel-sub ra3-num">
                                  {pt.facilityCount} fac.{pt.eventCount > 0 ? ` · ${pt.eventCount} evt` : ""}
                                </span>
                              </div>
                              <span className="ra3-panel-sub">
                                {[pt.location.region, ...pt.countryNames].filter(Boolean).join(", ") || "—"}
                                {pt.companyNames.length > 0 ? ` · ${pt.companyNames.join(", ")}` : ""}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )
                ) : !selectedGeoRow ? (
                  <p className="ra3-panel-sub">
                    Select any geographic association to inspect its exact type (<code>OCCURS_AT</code>,{" "}
                    <code>AFFECTS</code>, <code>OPERATES</code>, or <code>LOCATED_IN</code>), source,
                    and linked canonical IDs. Geographic risk aggregation is unavailable by design.
                  </p>
                ) : (
                  <>
                    <div className="ra3-rule-graph">
                      <span className="ra3-ev-label ra3-ev-graph">Graph record</span>
                      <dl className="ra3-dl" style={{ marginTop: 8 }}>
                        <dt>Relation type</dt>
                        <dd className="ra3-mono"><strong>{selectedGeoRow.link.type}</strong></dd>
                        <dt>Role</dt>
                        <dd>{selectedGeoRow.roleLabel}</dd>
                        <dt>From</dt>
                        <dd>
                          {selectedGeoRow.sourceName}{" "}
                          <span className="ra3-mono">({selectedGeoRow.link.source_kind}:{selectedGeoRow.link.source_id})</span>
                        </dd>
                        <dt>To</dt>
                        <dd>
                          {selectedGeoRow.targetName}{" "}
                          <span className="ra3-mono">({selectedGeoRow.link.target_kind}:{selectedGeoRow.link.target_id})</span>
                        </dd>
                        <dt>Source</dt>
                        <dd>{selectedGeoRow.link.source ?? "Not returned"}</dd>
                        <dt>Verification</dt>
                        <dd>{selectedGeoRow.link.verification_status ?? "Not returned"}</dd>
                        <dt>Confidence</dt>
                        <dd className="ra3-num">
                          {selectedGeoRow.link.confidence !== null
                            ? formatConfidenceFraction(selectedGeoRow.link.confidence)
                            : "Unavailable"}
                        </dd>
                        <dt>Coordinates</dt>
                        <dd>
                          {selectedGeoRow.coordinateStatusLabel}
                          {selectedGeoRow.coordinateSource ? ` (${selectedGeoRow.coordinateSource})` : ""}
                        </dd>
                      </dl>
                    </div>

                    <div className="ra3-actions-row">
                      {selectedGeoRow.link.source_kind === "Company" && (
                        <a className="ra3-btn ra3-btn-sm" href={liveCompanyHref(selectedGeoRow.link.source_id, { maxHops })}>
                          Open source company
                        </a>
                      )}
                      {selectedGeoRow.link.target_kind === "Company" && (
                        <a className="ra3-btn ra3-btn-sm" href={liveCompanyHref(selectedGeoRow.link.target_id, { maxHops })}>
                          Open target company
                        </a>
                      )}
                      {selectedGeoRow.link.source_kind === "Event" && (
                        <a className="ra3-btn ra3-btn-sm" href={liveEventsHref(selectedGeoRow.link.source_id)}>
                          Open event
                        </a>
                      )}
                    </div>
                  </>
                )}
              </div>
            </aside>
          </div>
        )}

        {/* Bottom scope & controls bar */}
        <div className="ra3-header ra3-footer-bar">
          <div className="ra3-scope-meta">
            <span>
              Last read: <strong className="ra3-num">{primaryReadTime}</strong>
            </span>
            <span>
              Scope: <strong>{lens === "geography" ? "Geographic context" : `Maximum supply hops H${maxHops}`}</strong>
            </span>
            <span className="ra3-ev-label ra3-ev-computed">
              <Calculator size={12} aria-hidden="true" />
              Computed
            </span>
          </div>

          <div className="ra3-header-controls">
            <div className="ra3-hop-group" role="group" aria-label="Maximum supply hops">
              <span className="ra3-hop-label">Maximum supply hops</span>
              <div className="ra3-hop-buttons">
                {([1, 2, 3] as HopDepth[]).map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    className="ra3-hop-btn"
                    disabled={isCapDisabled}
                    aria-pressed={maxHops === cap}
                    onClick={() => handleCapChange(cap)}
                  >
                    H{cap}
                  </button>
                ))}
              </div>
              {isCapDisabled && (
                <span className="ra3-disabled-reason">Not used in Geography</span>
              )}
            </div>

            <button
              type="button"
              className="ra3-btn"
              onClick={(e) => openDrawer({ kind: "how_calculated" }, e.currentTarget)}
            >
              <Calculator size={15} aria-hidden="true" />
              How calculated
            </button>
          </div>
        </div>

        {/* ── DRAWER OVERLAY (§4.1 / §5.2) ─────────────────────────────── */}
        {drawer && (
          <div
            className="ra3-drawer-backdrop"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeDrawer();
            }}
          >
            <div
              className="ra3-drawer"
              role="dialog"
              aria-modal="true"
              aria-labelledby="ra3-drawer-title"
            >
              <div className="ra3-drawer-head">
                <div>
                  <span className="ra3-ev-label ra3-ev-computed">
                    <Calculator size={12} aria-hidden="true" />
                    Computed
                  </span>
                  <h2 id="ra3-drawer-title" ref={drawerHeadingRef} tabIndex={-1}>
                    {drawer.kind === "how_calculated"
                      ? "How exposure is calculated"
                      : `Calculation · ${formatEventType(drawer.group.eventType ?? drawer.group.eventId)}`}
                  </h2>
                </div>
                <button
                  type="button"
                  className="ra3-drawer-close"
                  aria-label="Close drawer"
                  onClick={closeDrawer}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>

              <div className="ra3-drawer-body">
                {drawer.kind === "how_calculated" ? (
                  <>
                    <div className="ra3-rule-computed">
                      <strong>Severity mapping (initial input s)</strong>
                      <p className="ra3-panel-sub">
                        unknown → 0 · low → 0.25 · medium → 0.50 · high → 0.75 · critical → 1.00.
                        Direct associations (H0) use dependency = 1 and decay = 1.
                      </p>
                    </div>
                    <div className="ra3-rule-computed">
                      <strong>Propagation (forward SUPPLIES only)</strong>
                      <p className="ra3-panel-sub">
                        For hop h ∈ {"{1, 2, 3}"}, dependency <code>D = ∏ wᵢ</code> and decay{" "}
                        <code>d = 0.70^(h − 1)</code>. Event contribution{" "}
                        <code>r = s × D × d</code>. A default weight of 1.0 indicates a missing
                        stored weight, distinct from a recorded 1.0.
                      </p>
                    </div>
                    <div className="ra3-rule-computed">
                      <strong>Company aggregate & bands</strong>
                      <p className="ra3-panel-sub">
                        Keep the strongest route per distinct event (<code>rₑ</code>), then combine:{" "}
                        <code>R = 1 − ∏ₑ(1 − rₑ)</code>. Bands use unrounded values: NONE at 0, LOW
                        (0–0.25), MEDIUM [0.25–0.50), HIGH [0.50–0.75), CRITICAL [0.75–1.00].
                      </p>
                    </div>
                    <div className="ra3-rule-reported">
                      <strong>Unknown severity rule</strong>
                      <p className="ra3-panel-sub">
                        Events with unknown severity are labeled{" "}
                        <em>Severity unknown · exposure indeterminate</em> even though the engine maps
                        them to 0 for calculation.
                      </p>
                    </div>
                    <p className="ra3-panel-sub">
                      Example: high (0.75) → B → C with 2 default weights gives H2 = 0.525. A
                      distinct event scoring 0.400 yields 1 − (1 − 0.525)(1 − 0.400) = 0.715.
                    </p>
                  </>
                ) : (
                  <>
                    {drawer.group.isUnknownSeverity && (
                      <div className="ra3-banner ra3-banner-warn" role="status">
                        <span>
                          <strong>Severity unknown · exposure indeterminate.</strong> Unknown
                          severity mapped to 0 for calculation.
                        </span>
                      </div>
                    )}
                    <dl className="ra3-dl">
                      <dt>Event ID</dt>
                      <dd className="ra3-mono">{drawer.row.eventId}</dd>
                      <dt>Origin company</dt>
                      <dd>{drawer.row.sourceEntity.name}</dd>
                      <dt>Target company</dt>
                      <dd>{selectedCompanyName}</dd>
                      <dt>Hop / Cap</dt>
                      <dd className="ra3-num">H{drawer.row.hop} (cap H{maxHops})</dd>
                      <dt>Initial risk (s)</dt>
                      <dd className="ra3-num">{formatScoreWithPrecision(drawer.row.initialRisk)}</dd>
                      <dt>Dependency (D)</dt>
                      <dd className="ra3-num">{formatScoreWithPrecision(drawer.row.combinedPathDependency)}</dd>
                      <dt>Decay (d)</dt>
                      <dd className="ra3-num">{formatScoreWithPrecision(drawer.row.distanceDecay)}</dd>
                      <dt>Contribution (r)</dt>
                      <dd className="ra3-num">
                        <strong>{formatScoreWithPrecision(drawer.row.propagatedRisk)}</strong>
                      </dd>
                      <dt>Evidence</dt>
                      <dd>{drawer.row.evidence.availability}</dd>
                    </dl>
                    <div className="ra3-rule-graph">
                      <strong>Ordered company sequence</strong>
                      <p className="ra3-panel-sub" style={{ marginTop: 4 }}>
                        {drawer.row.hop === 0
                          ? "Direct association · no supply edge required."
                          : drawer.row.path.map((n) => n.name).join(" → ")}
                      </p>
                    </div>
                    <p className="ra3-panel-sub">
                      Exact edge IDs, weight provenance, and source URLs are inspected on Events or
                      Network.
                    </p>
                    <div className="ra3-actions-row">
                      <a className="ra3-btn ra3-btn-primary" href={liveEventsHref(drawer.row.eventId)}>
                        Open event
                      </a>
                      <a
                        className="ra3-btn"
                        href={liveHref("network", {
                          mode: "impact",
                          eventId: drawer.row.eventId,
                          targetId: companyId,
                          maxHops,
                        })}
                      >
                        Trace in Network
                      </a>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </LiveWorkspace>
  );
}
