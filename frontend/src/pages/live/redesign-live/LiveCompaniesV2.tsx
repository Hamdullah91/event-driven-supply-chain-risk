import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Calculator,
  Check,
  Copy,
  FileText,
  GitBranch,
  HelpCircle,
  Info,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  useCompanies,
  useCompany,
  useCompanyExposureResult,
  useCompanyNetwork,
  useCompanyRisk,
  useEvent,
  useRiskHistory,
  useRiskRanking,
} from "../../../query/hooks";
import { safeHttpUrl } from "../../../api/safeUrl";
import { useUiStore, type BriefDraftEntry } from "../../../state/uiStore";
import type {
  Company,
  EventSeverity,
  ExposureContribution,
  HopDepth,
  RiskLevel,
  RiskRanking,
} from "../../../domain/types";
import {
  formatEventType,
  formatUtcTimestamp,
  riskBandLabel,
} from "../overview-redesign/overviewModel";
import { LiveWorkspace } from "./LiveWorkspace";
import {
  liveCompanyHref,
  liveEventsHref,
  liveHref,
  parseHopCap,
  useLiveParams,
} from "./liveRoutes";
import {
  COMPANIES_PAGE_SIZE,
  DEFAULT_VISIBLE_CONTRIBUTIONS,
  DEFAULT_VISIBLE_HISTORY,
  buildCompanyBriefText,
  buildIndustryNameMap,
  companyMemberships,
  formatCompanyRiskBand,
  formatConfidenceFraction,
  formatHistoryRiskBand,
  formatIndustryDisplayName,
  formatScoreWithPrecision,
  groupExposureContributions,
  isDifferentLegalName,
  partitionCompanyRelationships,
  reconcileContributionCounts,
  sectorCheckPrompts,
  type GroupedContribution,
  type PartitionedRelationship,
} from "./companiesV2Model";
import "./CompaniesRedesign.css";

type ProfileTab = "context" | "relationships" | "history";

type DrawerState =
  | { kind: "contribution"; group: GroupedContribution; row: ExposureContribution }
  | { kind: "relationship"; item: PartitionedRelationship }
  | { kind: "company"; company: Company }
  | { kind: "brief" }
  | null;

const TAB_ORDER: ProfileTab[] = ["context", "relationships", "history"];
const RISK_BAND_OPTIONS: RiskLevel[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "NONE"];

function parseRiskLevelFilter(raw: string | null): RiskLevel | "" {
  const upper = (raw ?? "").trim().toUpperCase();
  return RISK_BAND_OPTIONS.includes(upper as RiskLevel) ? (upper as RiskLevel) : "";
}

function replaceHash(href: string) {
  window.history.replaceState(null, "", href);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

function pushHash(href: string) {
  window.location.hash = href;
}

function formatReadTime(updatedAt: number): string {
  if (!updatedAt) return "Pending";
  return formatUtcTimestamp(new Date(updatedAt).toISOString());
}

function parseOffset(raw: string | null): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 0) return 0;
  return num;
}

function parseTab(raw: string | null): ProfileTab {
  if (raw === "relationships" || raw === "history") return raw;
  return "context";
}

function severityIcon(severity: EventSeverity) {
  if (severity === "unknown") return <HelpCircle size={12} aria-hidden="true" />;
  if (severity === "critical" || severity === "high") return <AlertTriangle size={12} aria-hidden="true" />;
  return <Info size={12} aria-hidden="true" />;
}

export function LiveCompaniesV2() {
  const params = useLiveParams();
  const queryClient = useQueryClient();

  // URL state (single source of truth for deep links & Back/Forward)
  const selectedId = params.get("companyId") || undefined;
  const maxHops: HopDepth = parseHopCap(params.get("maxHops"));
  const urlEventId = params.get("eventId") || undefined;
  const urlSearch = params.get("search") || "";
  const urlIndustry = params.get("industryId") || "";
  const urlEntityType = params.get("entityType") || "";
  const urlRiskLevel = parseRiskLevelFilter(params.get("riskLevel"));
  const offset = parseOffset(params.get("offset"));
  const activeTab = parseTab(params.get("tab"));

  // Optional session investigation context (never creates an association on its own)
  const investigation = useUiStore((s) => s.investigation);
  const setInvestigation = useUiStore((s) => s.setInvestigation);
  const setLastCompaniesHref = useUiStore((s) => s.setLastCompaniesHref);
  const briefDrafts = useUiStore((s) => s.briefDrafts);
  const setBriefDraft = useUiStore((s) => s.setBriefDraft);

  const referringEventId = urlEventId ?? investigation?.eventId;

  // Draft input state derived against URL so Back/Forward updates inputs without setState-in-effect
  const urlFilterKey = `${urlSearch}\0${urlIndustry}\0${urlEntityType}`;
  const [filterDraft, setFilterDraft] = useState<{
    key: string;
    search: string;
    industry: string;
    entityType: string;
  }>({ key: urlFilterKey, search: urlSearch, industry: urlIndustry, entityType: urlEntityType });
  const searchInput = filterDraft.key === urlFilterKey ? filterDraft.search : urlSearch;
  const industryExactInput = filterDraft.key === urlFilterKey ? filterDraft.industry : urlIndustry;
  const entityExactInput = filterDraft.key === urlFilterKey ? filterDraft.entityType : urlEntityType;
  const updateFilterDraft = (patch: Partial<{ search: string; industry: string; entityType: string }>) => {
    setFilterDraft({
      key: urlFilterKey,
      search: patch.search ?? searchInput,
      industry: patch.industry ?? industryExactInput,
      entityType: patch.entityType ?? entityExactInput,
    });
  };

  const [expandedCompanyId, setExpandedCompanyId] = useState<string | null>(null);
  const showAllContributions = Boolean(selectedId && expandedCompanyId === selectedId);
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [nextCheckByCompany, setNextCheckByCompany] = useState<Record<string, string>>({});
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "fallback">("idle");
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const drawerHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const tabRefs = useRef<Record<ProfileTab, HTMLButtonElement | null>>({
    context: null,
    relationships: null,
    history: null,
  });

  // Sync URL referring event to session store when present
  useEffect(() => {
    if (urlEventId || selectedId) {
      setInvestigation({
        ...(investigation ?? {}),
        ...(urlEventId ? { eventId: urlEventId } : {}),
        ...(selectedId ? { companyId: selectedId } : {}),
        maxHops,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlEventId, selectedId, maxHops]);


  // Sync current Companies URL (companyId, filters, riskLevel, cap, tab, offset) so returning
  // from Risk Analysis / Events / Network via the top nav preserves selection & filters.
  useEffect(() => {
    const href = liveHref("companies", {
      companyId: selectedId,
      maxHops: maxHops !== 3 ? maxHops : undefined,
      eventId: urlEventId,
      search: urlSearch || undefined,
      industryId: urlIndustry || undefined,
      entityType: urlEntityType || undefined,
      riskLevel: urlRiskLevel || undefined,
      offset: offset > 0 ? offset : undefined,
      tab: activeTab !== "context" ? activeTab : undefined,
    });
    setLastCompaniesHref(href);
  }, [selectedId, maxHops, urlEventId, urlSearch, urlIndustry, urlEntityType, urlRiskLevel, offset, activeTab, setLastCompaniesHref]);

  // Directory query (C1) — strictly 0 per-row company-risk calls (C-A).
  // Request up to 500 (backend max) so Critical-first ordering places BOTH NVIDIA and TSMC
  // at the very top even when alphabetically beyond row 50.
  const directory = useCompanies({
    limit: 500,
    offset: 0,
    search: urlSearch || undefined,
    industryId: urlIndustry || undefined,
    entityType: urlEntityType || undefined,
  });

  // Single portfolio R1Q read (0 per-row /risk/{company_id} calls!) used to:
  // 1) Pin/sort Critical -> High -> Medium -> Low companies at the top of the directory.
  // 2) Filter by risk band when selected.
  // 3) Provide human-readable industry names.
  const bandRanking = useRiskRanking(
    {
      maxHops,
      limit: 100,
      offset: 0,
      riskLevel: urlRiskLevel || undefined,
    },
    Boolean(urlRiskLevel),
  );
  const portfolioRanking = useRiskRanking(
    {
      maxHops,
      limit: 100,
      offset: 0,
    },
    true,
  );
  const portfolioData = portfolioRanking.data;

  // Industry name dictionary from cached or loaded R1Q ranking responses
  const industryNameMap = useMemo(() => {
    const cachedEntries = queryClient.getQueriesData<RiskRanking>({ queryKey: ["risk-ranking"] });
    return buildIndustryNameMap([portfolioData, ...cachedEntries.map(([, data]) => data)]);
  }, [queryClient, portfolioData]);

  // Profile reads (C2, R2Q, R3Q result with event_count, R5Q history)
  const companyQuery = useCompany(selectedId);
  const profile =
    companyQuery.data && selectedId && companyQuery.data.companyId === selectedId
      ? companyQuery.data
      : undefined;

  // Live E2 detail fetch when inspecting an event contribution drawer (pulls source_url, created_at, full description)
  const drawerEventId = drawer?.kind === "contribution" ? drawer.group.eventId : undefined;
  const drawerEventQuery = useEvent(drawerEventId);

  const riskQuery = useCompanyRisk(selectedId, maxHops);
  const exposureQuery = useCompanyExposureResult(selectedId, maxHops);
  const historyQuery = useRiskHistory(selectedId, maxHops, 100);

  // Lazy on-demand C3 depth-1 read ONLY when the Relationships tab is active (§9)
  const relationshipsQuery = useCompanyNetwork(
    activeTab === "relationships" ? selectedId : undefined,
    1,
  );

  // Observe industry IDs and entity types from loaded page + cached ranking matrix (with scope note)
  const observedIndustries = useMemo(() => {
    const set = new Set<string>(industryNameMap.keys());
    for (const c of directory.data?.companies ?? []) {
      const m = companyMemberships(c);
      if (m) m.forEach((id) => set.add(id));
    }
    if (urlIndustry) set.add(urlIndustry);
    return [...set].sort((a, b) =>
      formatIndustryDisplayName(a, industryNameMap).localeCompare(
        formatIndustryDisplayName(b, industryNameMap),
      ),
    );
  }, [directory.data, industryNameMap, urlIndustry]);

  const observedEntityTypes = useMemo(() => {
    const set = new Set<string>();
    for (const c of directory.data?.companies ?? []) {
      if (c.entityType) set.add(c.entityType);
    }
    if (urlEntityType) set.add(urlEntityType);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [directory.data, urlEntityType]);

  // Grouped exposure contributions (shared helper reusable by Risk Analysis)
  const groupedContributions = useMemo(() => {
    if (!exposureQuery.data || exposureQuery.data.maxHops !== maxHops) return [];
    return groupExposureContributions(exposureQuery.data.exposures);
  }, [exposureQuery.data, maxHops]);

  const reconciliation = useMemo(
    () =>
      reconcileContributionCounts(
        groupedContributions,
        exposureQuery.data,
        riskQuery.data,
        maxHops,
      ),
    [groupedContributions, exposureQuery.data, riskQuery.data, maxHops],
  );

  const referringGroup = useMemo(() => {
    if (!referringEventId) return undefined;
    return groupedContributions.find((g) => g.eventId === referringEventId);
  }, [groupedContributions, referringEventId]);


  // Pin referring event at top without duplicating it in the main list
  const visibleContributions = useMemo(() => {
    const rest = referringGroup
      ? groupedContributions.filter((g) => g.eventId !== referringGroup.eventId)
      : groupedContributions;
    const limit = showAllContributions ? rest.length : DEFAULT_VISIBLE_CONTRIBUTIONS;
    return {
      pinned: referringGroup,
      list: rest.slice(0, limit),
      remainingCount: Math.max(0, rest.length - limit),
      totalNonPinned: rest.length,
    };
  }, [groupedContributions, referringGroup, showAllContributions]);

  // Partition relationships (incoming SUPPLIES = suppliers, outgoing SUPPLIES = customers, DEPENDS_ON separate)
  const relationshipGroups = useMemo(
    () => (selectedId ? partitionCompanyRelationships(relationshipsQuery.data, selectedId) : null),
    [relationshipsQuery.data, selectedId],
  );

  // Sector-specific editable prompts (derived default per company without effect)
  const profileMemberships = profile ? companyMemberships(profile) : undefined;
  const prompts = useMemo(
    () => sectorCheckPrompts(profileMemberships),
    [profileMemberships],
  );
  const nextCheckNote =
    (profile && nextCheckByCompany[profile.companyId] !== undefined)
      ? nextCheckByCompany[profile.companyId]
      : (prompts[0] ?? "Which recorded dependency should be checked?");
  const setNextCheckNote = (value: string) => {
    if (!profile) return;
    setNextCheckByCompany((prev) => ({ ...prev, [profile.companyId]: value }));
  };

  // Drawer focus & Escape management (§4.3)
  useEffect(() => {
    if (!drawer) return;
    drawerHeadingRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setDrawer(null);
        window.requestAnimationFrame(() => {
          lastTriggerRef.current?.focus();
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  function openDrawer(next: NonNullable<DrawerState>, trigger?: HTMLElement | null) {
    lastTriggerRef.current = trigger ?? (document.activeElement as HTMLElement | null);
    setCopyStatus("idle");
    setDrawer(next);
  }

  function closeDrawer() {
    setDrawer(null);
    window.requestAnimationFrame(() => {
      lastTriggerRef.current?.focus();
    });
  }

  function buildCompaniesHref(changes: Record<string, string | number | undefined>) {
    return liveHref("companies", {
      companyId: selectedId,
      maxHops,
      eventId: urlEventId,
      search: urlSearch || undefined,
      industryId: urlIndustry || undefined,
      entityType: urlEntityType || undefined,
      riskLevel: urlRiskLevel || undefined,
      offset: offset > 0 ? offset : undefined,
      tab: activeTab !== "context" ? activeTab : undefined,
      ...changes,
    });
  }

  function applyFilters(changes: {
    search?: string;
    industryId?: string;
    entityType?: string;
    riskLevel?: string;
    offset?: number;
  }) {
    // Server filter changes reset offset to 0 (§4.2)
    replaceHash(
      buildCompaniesHref({
        ...changes,
        offset: changes.offset !== undefined ? (changes.offset > 0 ? changes.offset : undefined) : undefined,
      }),
    );
  }

  function resetAllFilters() {
    setFilterDraft({ key: "\0\0", search: "", industry: "", entityType: "" });
    replaceHash(
      buildCompaniesHref({
        search: undefined,
        industryId: undefined,
        entityType: undefined,
        riskLevel: undefined,
        offset: undefined,
      }),
    );
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, current: ProfileTab) {
    const idx = TAB_ORDER.indexOf(current);
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TAB_ORDER.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TAB_ORDER.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const targetTab = TAB_ORDER[nextIdx];
      tabRefs.current[targetTab]?.focus();
      replaceHash(buildCompaniesHref({ tab: targetTab === "context" ? undefined : targetTab }));
    }
  }

  // Brief draft keyed to referring event (or company fallback)
  const briefKey = referringEventId ?? (selectedId ? `company:${selectedId}` : "none");
  const savedDraft = briefDrafts?.[briefKey];
  const currentDraft = useMemo<BriefDraftEntry>(
    () =>
      savedDraft ?? {
        sourceChecked: "",
        unknowns: "",
        conclusion: "",
        nextCheck: nextCheckNote,
      },
    [savedDraft, nextCheckNote],
  );

  function updateDraft(patch: Partial<BriefDraftEntry>) {
    setCopyStatus("idle");
    setBriefDraft(briefKey, { ...currentDraft, ...patch });
  }

  const briefText = useMemo(() => {
    if (!profile) return "";
    return buildCompanyBriefText({
      company: profile,
      maxHops,
      riskSummary: riskQuery.data?.maxHops === maxHops ? riskQuery.data : undefined,
      referringGroup,
      referringEventId,
      draft: currentDraft,
      readTimeUtc: formatReadTime(Math.max(companyQuery.dataUpdatedAt, riskQuery.dataUpdatedAt, exposureQuery.dataUpdatedAt)),
    });
  }, [profile, maxHops, riskQuery.data, referringGroup, referringEventId, currentDraft, companyQuery.dataUpdatedAt, riskQuery.dataUpdatedAt, exposureQuery.dataUpdatedAt]);

  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(briefText);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("fallback");
    }
  }

  // Band lookup by company_id from portfolio R1Q (never calls /risk/{id} per row)
  const bandByCompanyId = useMemo(() => {
    const map = new Map<string, RiskLevel>();
    for (const row of portfolioData?.rows ?? []) {
      map.set(row.companyId, row.riskLevel);
    }
    return map;
  }, [portfolioData]);

  // Pagination & optional band intersection + Critical-first sorting
  const bandMatchedIds = useMemo(() => {
    if (!urlRiskLevel || !bandRanking.data) return null;
    return new Set(bandRanking.data.rows.map((r) => r.companyId));
  }, [urlRiskLevel, bandRanking.data]);

  const rawLoadedRows = useMemo(() => directory.data?.companies ?? [], [directory.data]);
  const loadedRows = useMemo(() => {
    const filtered = !urlRiskLevel
      ? rawLoadedRows
      : !bandMatchedIds
        ? []
        : rawLoadedRows.filter((c) => bandMatchedIds.has(c.companyId));
    const rankOrder: Record<RiskLevel, number> = {
      CRITICAL: 0,
      HIGH: 1,
      MEDIUM: 2,
      LOW: 3,
      NONE: 4,
    };
    return [...filtered].sort((a, b) => {
      const bandA = bandByCompanyId.get(a.companyId);
      const bandB = bandByCompanyId.get(b.companyId);
      const orderA = bandA ? rankOrder[bandA] : 5;
      const orderB = bandB ? rankOrder[bandB] : 5;
      if (orderA !== orderB) return orderA - orderB;
      return a.name.localeCompare(b.name);
    });
  }, [rawLoadedRows, urlRiskLevel, bandMatchedIds, bandByCompanyId]);

  const totalCount = urlRiskLevel ? loadedRows.length : (directory.data?.count ?? 0);
  const startIndex = totalCount === 0 || loadedRows.length === 0 ? 0 : 1;
  const endIndex = loadedRows.length === 0 ? 0 : loadedRows.length;
  const pageNum = 1;
  const totalPages = Math.max(1, Math.ceil(totalCount / 500));
  const selectedInCurrentPage = Boolean(selectedId && loadedRows.some((c) => c.companyId === selectedId));

  const hasActiveFilters = Boolean(urlSearch || urlIndustry || urlEntityType || urlRiskLevel);
  const riskBand = riskQuery.data && riskQuery.data.maxHops === maxHops
    ? formatCompanyRiskBand(riskQuery.data)
    : undefined;
  const historyPoints = historyQuery.data && historyQuery.data.maxHops === maxHops
    ? historyQuery.data.points.slice(-DEFAULT_VISIBLE_HISTORY).reverse()
    : [];

  return (
    <LiveWorkspace active="companies" compactContainer>
      <div className="cm3-shell">
        {/* 12-col directory controls (§9) */}
        <section className="cm3-filter-panel" aria-label="Company directory filters">
          <form
            className="cm3-filter-row"
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters({
                search: searchInput.trim() || undefined,
                industryId: industryExactInput.trim() || undefined,
                entityType: entityExactInput.trim() || undefined,
              });
            }}
          >
            <div className="cm3-field">
              <label htmlFor="cm3-search">Search name, legal name or ID</label>
              <input
                id="cm3-search"
                className="cm3-input"
                type="search"
                value={searchInput}
                onChange={(e) => updateFilterDraft({ search: e.target.value })}
                placeholder="Search name, legal name or ID"
              />
            </div>

            <div className="cm3-field">
              <label htmlFor="cm3-band-select">Risk band at H{maxHops}</label>
              <select
                id="cm3-band-select"
                className="cm3-select"
                value={urlRiskLevel}
                onChange={(e) => {
                  const val = e.target.value;
                  applyFilters({ riskLevel: val || undefined });
                }}
              >
                <option value="">All risk bands</option>
                {RISK_BAND_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {riskBandLabel(b)}
                  </option>
                ))}
              </select>
            </div>

            <div className="cm3-field">
              <label htmlFor="cm3-industry-select">Industry (observed)</label>
              <select
                id="cm3-industry-select"
                className="cm3-select"
                value={observedIndustries.includes(industryExactInput) ? industryExactInput : ""}
                onChange={(e) => {
                  const val = e.target.value;
                  updateFilterDraft({ industry: val });
                  applyFilters({ industryId: val || undefined });
                }}
              >
                <option value="">All industries</option>
                {observedIndustries.map((ind) => (
                  <option key={ind} value={ind}>
                    {formatIndustryDisplayName(ind, industryNameMap)}
                  </option>
                ))}
              </select>
            </div>

            <div className="cm3-field">
              <label htmlFor="cm3-entity-select">Entity type (observed)</label>
              <select
                id="cm3-entity-select"
                className="cm3-select"
                value={observedEntityTypes.includes(entityExactInput) ? entityExactInput : ""}
                onChange={(e) => {
                  const val = e.target.value;
                  updateFilterDraft({ entityType: val });
                  applyFilters({ entityType: val || undefined });
                }}
              >
                <option value="">All entity types</option>
                {observedEntityTypes.map((et) => (
                  <option key={et} value={et}>
                    {et}
                  </option>
                ))}
              </select>
            </div>

            <div className="cm3-field">
              <label htmlFor="cm3-industry-exact">Exact industry ID</label>
              <input
                id="cm3-industry-exact"
                className="cm3-input cm3-mono"
                type="text"
                value={industryExactInput}
                onChange={(e) => updateFilterDraft({ industry: e.target.value })}
                placeholder="Exact industry ID"
              />
            </div>

            <div className="cm3-field">
              <label htmlFor="cm3-entity-exact">Exact entity type</label>
              <input
                id="cm3-entity-exact"
                className="cm3-input cm3-mono"
                type="text"
                value={entityExactInput}
                onChange={(e) => updateFilterDraft({ entityType: e.target.value })}
                placeholder="Exact entity type"
              />
            </div>

            <div className="cm3-btn-group">
              <button className="cm3-btn cm3-btn-primary" type="submit">
                <Search size={14} aria-hidden="true" />
                Apply
              </button>
              <button
                className="cm3-btn"
                type="button"
                aria-label="Reset filters"
                disabled={!hasActiveFilters && !searchInput && !industryExactInput && !entityExactInput}
                onClick={resetAllFilters}
              >
                Reset
              </button>
            </div>
          </form>

          {hasActiveFilters && (
            <div className="cm3-filter-meta">
              <div className="cm3-chips" aria-label="Active directory filters">
                {urlRiskLevel && (
                  <span className="cm3-chip">
                    Band (H{maxHops}): {riskBandLabel(urlRiskLevel)} · via Risk Ranking
                    <button
                      type="button"
                      aria-label={`Remove risk band filter ${riskBandLabel(urlRiskLevel)}`}
                      onClick={() => applyFilters({ riskLevel: undefined })}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                )}
                {urlSearch && (
                  <span className="cm3-chip">
                    Search: {urlSearch}
                    <button
                      type="button"
                      aria-label={`Remove search filter ${urlSearch}`}
                      onClick={() => {
                        updateFilterDraft({ search: "" });
                        applyFilters({ search: undefined });
                      }}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                )}
                {urlIndustry && (
                  <span className="cm3-chip">
                    Industry: {formatIndustryDisplayName(urlIndustry, industryNameMap)}
                    <button
                      type="button"
                      aria-label={`Remove industry filter ${urlIndustry}`}
                      onClick={() => {
                        updateFilterDraft({ industry: "" });
                        applyFilters({ industryId: undefined });
                      }}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                )}
                {urlEntityType && (
                  <span className="cm3-chip">
                    Entity type: {urlEntityType}
                    <button
                      type="button"
                      aria-label={`Remove entity type filter ${urlEntityType}`}
                      onClick={() => {
                        updateFilterDraft({ entityType: "" });
                        applyFilters({ entityType: undefined });
                      }}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                )}
                {urlRiskLevel && (
                  <a
                    className="cm3-link"
                    style={{ marginLeft: 4 }}
                    href={liveHref("risk-analysis", { lens: "ranking", maxHops })}
                  >
                    Open in Risk Analysis
                  </a>
                )}
              </div>
              {urlRiskLevel && bandRanking.data && bandRanking.data.total > bandRanking.data.rows.length && (
                <span>
                  Ranking page returned {bandRanking.data.rows.length} of {bandRanking.data.total} — use Risk Analysis for full paging.
                </span>
              )}
            </div>
          )}
        </section>

        {/* Main 4 / 8 split (§9) */}
        <div className="cm3-grid">
          {/* 4-column Directory */}
          <section className="cm3-panel cm3-directory" aria-label="Live company directory">
            <div className="cm3-panel-head">
              <h2>Directory</h2>
              <span className="cm3-tag cm3-num">
                {directory.data ? `${loadedRows.length} loaded` : "Loading"}
              </span>
            </div>

            {directory.isPending || (Boolean(urlRiskLevel) && bandRanking.isPending) ? (
              <div className="cm3-panel-body" aria-busy="true" aria-label="Loading companies">
                <div className="cm3-skeleton" />
                <div className="cm3-skeleton" />
                <div className="cm3-skeleton" />
              </div>
            ) : urlRiskLevel && bandRanking.isError ? (
              <div className="cm3-panel-body">
                <div className="cm3-banner cm3-banner-error" role="alert">
                  <span>Risk band filter failed because Risk Ranking is unavailable.</span>
                  <div className="cm3-btn-group">
                    <button
                      type="button"
                      className="cm3-btn cm3-btn-sm"
                      onClick={() => void bandRanking.refetch()}
                    >
                      <RefreshCw size={13} aria-hidden="true" />
                      Retry band filter
                    </button>
                    <button
                      type="button"
                      className="cm3-btn cm3-btn-sm"
                      onClick={() => applyFilters({ riskLevel: undefined })}
                    >
                      Clear band
                    </button>
                  </div>
                </div>
              </div>
            ) : directory.isError ? (
              <div className="cm3-panel-body">
                <div className="cm3-banner cm3-banner-error" role="alert">
                  <span>
                    {directory.error instanceof Error
                      ? directory.error.message
                      : "Company directory request failed."}
                  </span>
                  <button
                    type="button"
                    className="cm3-btn cm3-btn-sm"
                    onClick={() => void directory.refetch()}
                  >
                    <RefreshCw size={13} aria-hidden="true" />
                    Retry directory
                  </button>
                </div>
              </div>
            ) : loadedRows.length === 0 ? (
              <div className="cm3-panel-body">
                <div className="cm3-empty" role="status">
                  {hasActiveFilters
                    ? "No companies matched the current server filters."
                    : offset > 0
                      ? "No companies returned on this page."
                      : "No companies returned."}
                  <div className="cm3-btn-group" style={{ marginTop: 10 }}>
                    {offset > 0 && (
                      <button
                        type="button"
                        className="cm3-btn cm3-btn-sm"
                        onClick={() =>
                          applyFilters({ offset: Math.max(0, offset - COMPANIES_PAGE_SIZE) })
                        }
                      >
                        Previous page
                      </button>
                    )}
                    {hasActiveFilters && (
                      <button
                        type="button"
                        className="cm3-btn cm3-btn-sm"
                        onClick={resetAllFilters}
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="cm3-table-wrap">
                <table className="cm3-table">
                  <caption>Server-paged company directory without per-row risk requests</caption>
                  <thead>
                    <tr>
                      <th scope="col">Company</th>
                      <th scope="col">Memberships & type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadedRows.map((c) => {
                      const memberships = companyMemberships(c);
                      const isSelected = selectedId === c.companyId;
                      const companyHref = liveCompanyHref(c.companyId, {
                        maxHops,
                        eventId: urlEventId,
                      });
                      const rowHref = buildCompaniesHref({
                        companyId: c.companyId,
                        tab: activeTab === "context" ? undefined : activeTab,
                      });
                      return (
                        <tr
                          key={c.companyId}
                          data-selected={isSelected ? "true" : "false"}
                          onClick={(e) => {
                            if ((e.target as HTMLElement).closest("a, button")) return;
                            pushHash(rowHref);
                          }}
                        >
                          <td>
                            <a className="cm3-dir-name" href={rowHref || companyHref}>
                              {c.name}
                            </a>
                            {isDifferentLegalName(c) && (
                              <p className="cm3-dir-legal">{c.legalName}</p>
                            )}
                            <p className="cm3-dir-id cm3-mono">{c.companyId}</p>
                          </td>
                          <td>
                            <div className="cm3-dir-tags">
                              {(() => {
                                const rowBand = bandByCompanyId.get(c.companyId);
                                if (!rowBand || rowBand === "NONE") return null;
                                const tone =
                                  rowBand === "CRITICAL"
                                    ? "critical"
                                    : rowBand === "HIGH"
                                      ? "high"
                                      : rowBand === "MEDIUM"
                                        ? "medium"
                                        : "low";
                                return (
                                  <span className="cm3-band" data-tone={tone}>
                                    {riskBandLabel(rowBand)}
                                  </span>
                                );
                              })()}
                              {c.entityType && <span className="cm3-tag">{c.entityType}</span>}
                              {memberships === undefined ? (
                                <span className="cm3-tag">Unknown membership</span>
                              ) : memberships.length === 0 ? (
                                <span className="cm3-tag">No memberships</span>
                              ) : (
                                memberships.map((mid) => (
                                  <span key={mid} className="cm3-tag" title={mid}>
                                    {formatIndustryDisplayName(mid, industryNameMap)}
                                  </span>
                                ))
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="cm3-panel-foot">
              <button
                type="button"
                className="cm3-btn cm3-btn-sm"
                disabled={true}
                onClick={() =>
                  applyFilters({ offset: Math.max(0, offset - COMPANIES_PAGE_SIZE) })
                }
              >
                Previous
              </button>
              <span className="cm3-num" style={{ textAlign: "center" }}>
                {totalCount === 0
                  ? "Page 1 of 1 · 0 matches"
                  : `Page ${pageNum} of ${totalPages} · Showing ${startIndex}–${endIndex} of ${totalCount}`}
              </span>
              <button
                type="button"
                className="cm3-btn cm3-btn-sm"
                disabled={true}
                onClick={() => applyFilters({ offset: offset + COMPANIES_PAGE_SIZE })}
              >
                Next
              </button>
            </div>
          </section>

          {/* 8-column Company Profile */}
          <aside className="cm3-profile" aria-label="Live company profile">
            {!selectedId ? (
              <section className="cm3-panel">
                <div className="cm3-panel-body">
                  <div className="cm3-empty" role="status">
                    Select a company from the directory to inspect its canonical identity, exposure at a chosen hop cap, grouped event contributions, and recorded relationships.
                  </div>
                </div>
              </section>
            ) : (
              <>
                {selectedId && !directory.isPending && !selectedInCurrentPage && (
                  <div className="cm3-banner cm3-banner-info" role="status">
                    <span>
                      Selected company <strong className="cm3-mono">{selectedId}</strong> is outside current directory results.
                    </span>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        className="cm3-btn cm3-btn-sm"
                        onClick={resetAllFilters}
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                )}

                {/* Identity & actions panel */}
                <section className="cm3-panel" aria-label="Company identity">
                  <div className="cm3-panel-head">
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Building2 size={18} aria-hidden="true" />
                      <h2>Company profile</h2>
                    </div>
                    <span className="cm3-ev-label cm3-ev-graph">
                      <GitBranch size={12} aria-hidden="true" />
                      Graph record
                    </span>
                  </div>

                  <div className="cm3-panel-body">
                    {companyQuery.isPending ? (
                      <div aria-busy="true" aria-label="Loading company profile">
                        <div className="cm3-skeleton" style={{ width: "55%", marginBottom: 8 }} />
                        <div className="cm3-skeleton" style={{ width: "35%" }} />
                      </div>
                    ) : companyQuery.isError ? (
                      <div className="cm3-banner cm3-banner-error" role="alert">
                        <span>
                          Failed to load canonical identity for <strong className="cm3-mono">{selectedId}</strong>:{" "}
                          {companyQuery.error instanceof Error ? companyQuery.error.message : "Request failed."}
                        </span>
                        <button
                          type="button"
                          className="cm3-btn cm3-btn-sm"
                          onClick={() => void companyQuery.refetch()}
                        >
                          <RefreshCw size={13} aria-hidden="true" />
                          Retry profile
                        </button>
                      </div>
                    ) : profile ? (
                      <>
                        <div className="cm3-identity-stack">
                          <div className="cm3-rule-graph">
                            <h3 className="cm3-identity-name">{profile.name}</h3>
                            {isDifferentLegalName(profile) && (
                              <p className="cm3-identity-legal">Legal name: {profile.legalName}</p>
                            )}
                            <p className="cm3-dir-id cm3-mono">{profile.companyId}</p>
                          </div>

                          <div className="cm3-profile-actions">
                            <a
                              className="cm3-btn cm3-btn-primary cm3-btn-sm"
                              href={liveHref("network", {
                                mode: "structure",
                                companyId: profile.companyId,
                                depth: 1,
                              })}
                            >
                              Explore relationships
                              <ArrowUpRight size={14} aria-hidden="true" />
                            </a>
                            <a
                              className="cm3-btn cm3-btn-sm"
                              href={liveHref("network", {
                                mode: "impact",
                                companyId: profile.companyId,
                                maxHops,
                              })}
                            >
                              Company reach
                            </a>
                            <button
                              type="button"
                              className="cm3-btn cm3-btn-sm"
                              onClick={(e) =>
                                openDrawer({ kind: "company", company: profile }, e.currentTarget)
                              }
                            >
                              Inspect identity
                            </button>
                            <button
                              type="button"
                              className="cm3-btn cm3-btn-sm"
                              onClick={(e) => openDrawer({ kind: "brief" }, e.currentTarget)}
                            >
                              <FileText size={13} aria-hidden="true" />
                              Draft brief
                            </button>
                          </div>
                        </div>

                        <dl className="cm3-meta-grid">
                          <div className="cm3-meta-card">
                            <dt>Entity type</dt>
                            <dd>{profile.entityType ?? "Not returned"}</dd>
                          </div>
                          <div className="cm3-meta-card">
                            <dt>Seed source</dt>
                            <dd>{profile.seedSource ?? "Not returned"}</dd>
                          </div>
                          <div className="cm3-meta-card">
                            <dt>Recorded memberships</dt>
                            <dd>
                              {profileMemberships === undefined ? (
                                "Unknown"
                              ) : profileMemberships.length === 0 ? (
                                "No memberships returned"
                              ) : (
                                <div className="cm3-dir-tags" style={{ marginTop: 0 }}>
                                  {profileMemberships.map((mid) => (
                                    <span key={mid} className="cm3-tag" title={mid}>
                                      {formatIndustryDisplayName(mid, industryNameMap)}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </dd>
                          </div>
                        </dl>

                        {/* Referring event callout */}
                        {referringEventId && (
                          <div
                            className={`cm3-banner ${referringGroup ? "cm3-banner-info" : ""}`}
                            role="status"
                          >
                            <div>
                              <strong>Referring event: </strong>
                              <a className="cm3-link cm3-mono" href={liveEventsHref(referringEventId)}>
                                {referringEventId}
                              </a>{" "}
                              {referringGroup ? (
                                <span>
                                  ·{" "}
                                  <strong>
                                    {referringGroup.isDirectAssociated
                                      ? "Direct (H0)"
                                      : `Downstream H${referringGroup.primary.hop}`}
                                  </strong>{" "}
                                  matched at H{maxHops}.
                                </span>
                              ) : exposureQuery.isPending ? (
                                <span>· Checking contribution match at H{maxHops}…</span>
                              ) : (
                                <span>
                                  · No matched direct or downstream contribution at H{maxHops}. A referring event alone establishes no relationship.
                                </span>
                              )}
                            </div>
                            <a
                              className="cm3-btn cm3-btn-sm"
                              href={liveHref("network", {
                                mode: "impact",
                                eventId: referringEventId,
                                targetId: profile.companyId,
                                maxHops,
                              })}
                            >
                              Trace event
                            </a>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="cm3-banner cm3-banner-error" role="alert">
                        Company identity mismatch between request and response.
                      </div>
                    )}
                  </div>
                </section>

                {/* Exposure at Hn cap panel (R2Q + grouped R3Q) */}
                <section className="cm3-panel" aria-label="Exposure summary and event contributions">
                  <div className="cm3-panel-head">
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                      <h2>Exposure at H{maxHops} cap</h2>
                      <span className="cm3-ev-label cm3-ev-computed">
                        <Calculator size={12} aria-hidden="true" />
                        Computed
                      </span>
                    </div>

                    <div className="cm3-btn-group">
                      <div className="cm3-seg-group" role="group" aria-label="Maximum supply hops">
                        {([1, 2, 3] as const).map((h) => (
                          <button
                            key={h}
                            type="button"
                            className="cm3-seg-btn"
                            aria-pressed={maxHops === h}
                            onClick={() => replaceHash(buildCompaniesHref({ maxHops: h }))}
                          >
                            H{h}
                          </button>
                        ))}
                      </div>
                      <a
                        className="cm3-btn cm3-btn-sm"
                        href={liveHref("risk-analysis", {
                          lens: "ranking",
                          companyId: selectedId,
                          maxHops,
                        })}
                      >
                        Review in Risk Analysis
                      </a>
                    </div>
                  </div>

                  <div className="cm3-panel-body">
                    {riskQuery.isPending ? (
                      <div className="cm3-kpi-row" aria-busy="true">
                        <div className="cm3-skeleton" style={{ height: 76 }} />
                        <div className="cm3-skeleton" style={{ height: 76 }} />
                        <div className="cm3-skeleton" style={{ height: 76 }} />
                      </div>
                    ) : riskQuery.isError ? (
                      <div className="cm3-banner cm3-banner-error" role="alert">
                        <span>
                          Aggregate exposure unavailable at H{maxHops}. Canonical identity and sibling sections remain accessible.
                        </span>
                        <button
                          type="button"
                          className="cm3-btn cm3-btn-sm"
                          onClick={() => void riskQuery.refetch()}
                        >
                          <RefreshCw size={13} aria-hidden="true" />
                          Retry exposure
                        </button>
                      </div>
                    ) : riskQuery.data && riskQuery.data.maxHops === maxHops ? (
                      <>
                        <div className="cm3-kpi-row cm3-rule-computed">
                          <div className="cm3-kpi">
                            <div className="cm3-kpi-label">Company exposure score</div>
                            <div className="cm3-kpi-value cm3-num">
                              {formatScoreWithPrecision(riskQuery.data.currentRisk)}
                            </div>
                            <div className="cm3-kpi-note">Modeled indicator (0–1), not probability of loss</div>
                          </div>
                          <div className="cm3-kpi">
                            <div className="cm3-kpi-label">Model band</div>
                            <div className="cm3-kpi-value">
                              <span className="cm3-band" data-tone={riskBand?.tone ?? "none"}>
                                {riskBand?.label ?? "Band unavailable"}
                              </span>
                            </div>
                            <div className="cm3-kpi-note">
                              {riskBand?.valid === false
                                ? `Unsupported raw value: ${riskQuery.data.rawRiskLevel}`
                                : riskQuery.data.riskLevel === "NONE" && riskQuery.data.contributingEventCount > 0
                                  ? "Events present · model score 0"
                                  : riskQuery.data.riskLevel === "NONE"
                                    ? "None modeled · 0 contributing events"
                                    : "Derived from unrounded aggregate"}
                            </div>
                          </div>
                          <div className="cm3-kpi">
                            <div className="cm3-kpi-label">Distinct contributing events</div>
                            <div className="cm3-kpi-value cm3-num">
                              {riskQuery.data.contributingEventCount}
                            </div>
                            <div className="cm3-kpi-note">Unique event IDs at H{maxHops} cap</div>
                          </div>
                        </div>
                      </>
                    ) : null}

                    {!reconciliation.reconciled && !exposureQuery.isPending && !riskQuery.isPending && (
                      <div className="cm3-banner cm3-banner-warn" role="alert">
                        <span>{reconciliation.message}</span>
                        <button
                          type="button"
                          className="cm3-btn cm3-btn-sm"
                          onClick={() => {
                            void riskQuery.refetch();
                            void exposureQuery.refetch();
                          }}
                        >
                          <RefreshCw size={13} aria-hidden="true" />
                          Refresh counts
                        </button>
                      </div>
                    )}

                    {/* Grouped Event Contributions */}
                    <div>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          marginBottom: 10,
                        }}
                      >
                        <h3 style={{ margin: 0, fontSize: 16 }}>
                          Event contributions{" "}
                          <span className="cm3-tag cm3-num">
                            {groupedContributions.length} distinct
                          </span>
                        </h3>
                        <span style={{ fontSize: 12, color: "var(--ov-muted)" }}>
                          Strongest returned route per event · H{maxHops} cap · 0–1 common scale
                        </span>
                      </div>

                      {exposureQuery.isPending ? (
                        <div aria-busy="true">
                          <div className="cm3-skeleton" style={{ height: 84, marginBottom: 8 }} />
                          <div className="cm3-skeleton" style={{ height: 84 }} />
                        </div>
                      ) : exposureQuery.isError ? (
                        <div className="cm3-banner cm3-banner-error" role="alert">
                          <span>
                            Event contribution details failed to load at H{maxHops}.
                          </span>
                          <button
                            type="button"
                            className="cm3-btn cm3-btn-sm"
                            onClick={() => void exposureQuery.refetch()}
                          >
                            <RefreshCw size={13} aria-hidden="true" />
                            Retry contributions
                          </button>
                        </div>
                      ) : groupedContributions.length === 0 ? (
                        <div className="cm3-empty" role="status">
                          No contributions returned at this cap (H{maxHops}).
                        </div>
                      ) : (
                        <>
                          <ul className="cm3-contrib-list">
                            {visibleContributions.pinned && (
                              <ContributionCard
                                key={`pinned-${visibleContributions.pinned.eventId}`}
                                group={visibleContributions.pinned}
                                targetCompanyId={selectedId}
                                maxHops={maxHops}
                                pinned
                                onInspect={(group, row, trigger) =>
                                  openDrawer({ kind: "contribution", group, row }, trigger)
                                }
                              />
                            )}
                            {visibleContributions.list.map((group) => (
                              <ContributionCard
                                key={group.eventId}
                                group={group}
                                targetCompanyId={selectedId}
                                maxHops={maxHops}
                                pinned={false}
                                onInspect={(g, row, trigger) =>
                                  openDrawer({ kind: "contribution", group: g, row }, trigger)
                                }
                              />
                            ))}
                          </ul>

                          {visibleContributions.totalNonPinned > DEFAULT_VISIBLE_CONTRIBUTIONS && (
                            <div style={{ marginTop: 12 }}>
                              <button
                                type="button"
                                className="cm3-btn cm3-btn-sm"
                                onClick={() =>
                                  setExpandedCompanyId(showAllContributions ? null : (selectedId ?? null))
                                }
                              >
                                {showAllContributions
                                  ? `Show top ${DEFAULT_VISIBLE_CONTRIBUTIONS}`
                                  : `Show all ${groupedContributions.length} events`}
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Sector-specific editable Next check prompts (§9) */}
                    {profile && (
                      <div
                        style={{
                          borderTop: "1px solid var(--ov-line)",
                          paddingTop: 14,
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        <label
                          htmlFor="cm3-next-check"
                          style={{ fontSize: 13, fontWeight: 600, color: "var(--ov-ink)" }}
                        >
                          Next check (editable analyst prompt)
                        </label>
                        <div className="cm3-prompts">
                          {prompts.map((prompt) => (
                            <button
                              key={prompt}
                              type="button"
                              className="cm3-btn cm3-btn-sm"
                              onClick={() => setNextCheckNote(prompt)}
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                        <textarea
                          id="cm3-next-check"
                          className="cm3-textarea"
                          rows={2}
                          value={nextCheckNote}
                          onChange={(e) => setNextCheckNote(e.target.value)}
                          placeholder="Record what dependency or source should be checked next…"
                        />
                        <div className="cm3-btn-group">
                          <button
                            type="button"
                            className="cm3-btn cm3-btn-sm"
                            onClick={(e) => {
                              updateDraft({ nextCheck: nextCheckNote });
                              openDrawer({ kind: "brief" }, e.currentTarget);
                            }}
                          >
                            <FileText size={13} aria-hidden="true" />
                            Use in Draft brief
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                {/* Tabs: Context | Relationships (lazy C3 depth 1) | History (R5Q) */}
                <section className="cm3-panel" aria-label="Company details tabs">
                  <div className="cm3-tablist" role="tablist" aria-label="Company detail sections">
                    <button
                      ref={(el) => {
                        tabRefs.current.context = el;
                      }}
                      id="cm3-tab-context"
                      type="button"
                      role="tab"
                      className="cm3-tab"
                      aria-selected={activeTab === "context"}
                      aria-controls="cm3-panel-context"
                      tabIndex={activeTab === "context" ? 0 : -1}
                      onKeyDown={(e) => handleTabKeyDown(e, "context")}
                      onClick={() => replaceHash(buildCompaniesHref({ tab: undefined }))}
                    >
                      Context
                    </button>
                    <button
                      ref={(el) => {
                        tabRefs.current.relationships = el;
                      }}
                      id="cm3-tab-relationships"
                      type="button"
                      role="tab"
                      className="cm3-tab"
                      aria-selected={activeTab === "relationships"}
                      aria-controls="cm3-panel-relationships"
                      tabIndex={activeTab === "relationships" ? 0 : -1}
                      onKeyDown={(e) => handleTabKeyDown(e, "relationships")}
                      onClick={() => replaceHash(buildCompaniesHref({ tab: "relationships" }))}
                    >
                      Relationships
                    </button>
                    <button
                      ref={(el) => {
                        tabRefs.current.history = el;
                      }}
                      id="cm3-tab-history"
                      type="button"
                      role="tab"
                      className="cm3-tab"
                      aria-selected={activeTab === "history"}
                      aria-controls="cm3-panel-history"
                      tabIndex={activeTab === "history" ? 0 : -1}
                      onKeyDown={(e) => handleTabKeyDown(e, "history")}
                      onClick={() => replaceHash(buildCompaniesHref({ tab: "history" }))}
                    >
                      History
                    </button>
                  </div>

                  {activeTab === "context" && (
                    <div
                      id="cm3-panel-context"
                      role="tabpanel"
                      aria-labelledby="cm3-tab-context"
                      className="cm3-panel-body"
                    >
                      <p style={{ margin: 0, fontSize: 13, color: "var(--ov-secondary)" }}>
                        Recorded context strings from the company profile. Listing an item does not establish that it was involved in a disruption; empty lists do not prove the company lacks sites or inputs.
                      </p>
                      {companyQuery.isPending ? (
                        <div className="cm3-skeleton" style={{ height: 64 }} />
                      ) : companyQuery.isError ? (
                        <div className="cm3-banner cm3-banner-error" role="alert">
                          Company context unavailable because profile request failed.
                        </div>
                      ) : profile ? (
                        <div className="cm3-context-grid">
                          {(
                            [
                              ["Facilities", profile.facilities, "facilities"],
                              ["Products", profile.products, "products"],
                              ["Materials", profile.materials, "materials"],
                              ["Technologies", profile.technologies, "technologies"],
                            ] as const
                          ).map(([label, list, key]) => (
                            <div key={key} className="cm3-context-box">
                              <h4>{label}</h4>
                              <p>{list.length > 0 ? list.join(", ") : `No ${key} returned`}</p>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )}

                  {activeTab === "relationships" && (
                    <div
                      id="cm3-panel-relationships"
                      role="tabpanel"
                      aria-labelledby="cm3-tab-relationships"
                      className="cm3-panel-body"
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span style={{ fontSize: 13, color: "var(--ov-secondary)" }}>
                          On-demand depth-1 neighborhood (stored direction preserved). Incoming{" "}
                          <code className="cm3-mono">SUPPLIES</code> = recorded suppliers; outgoing{" "}
                          <code className="cm3-mono">SUPPLIES</code> = recorded customers.
                        </span>
                        <a
                          className="cm3-btn cm3-btn-sm"
                          href={liveHref("network", {
                            mode: "structure",
                            companyId: selectedId,
                            depth: 1,
                          })}
                        >
                          Open Structure graph
                        </a>
                      </div>

                      {relationshipsQuery.isPending ? (
                        <div aria-busy="true">
                          <div className="cm3-skeleton" style={{ height: 48, marginBottom: 8 }} />
                          <div className="cm3-skeleton" style={{ height: 48 }} />
                        </div>
                      ) : relationshipsQuery.isError ? (
                        <div className="cm3-banner cm3-banner-error" role="alert">
                          <span>Failed to load depth-1 relationships.</span>
                          <button
                            type="button"
                            className="cm3-btn cm3-btn-sm"
                            onClick={() => void relationshipsQuery.refetch()}
                          >
                            <RefreshCw size={13} aria-hidden="true" />
                            Retry relationships
                          </button>
                        </div>
                      ) : relationshipGroups ? (
                        <>
                          <RelationshipGroup
                            title="Recorded suppliers (incoming SUPPLIES)"
                            items={relationshipGroups.suppliers}
                            emptyText="No recorded suppliers returned at depth 1."
                            onInspect={(item, trigger) =>
                              openDrawer({ kind: "relationship", item }, trigger)
                            }
                          />
                          <RelationshipGroup
                            title="Recorded customers (outgoing SUPPLIES)"
                            items={relationshipGroups.customers}
                            emptyText="No recorded customers returned at depth 1."
                            onInspect={(item, trigger) =>
                              openDrawer({ kind: "relationship", item }, trigger)
                            }
                          />
                          <RelationshipGroup
                            title="DEPENDS_ON and other relationships"
                            items={relationshipGroups.otherRelationships}
                            emptyText="No other relationships returned at depth 1."
                            onInspect={(item, trigger) =>
                              openDrawer({ kind: "relationship", item }, trigger)
                            }
                          />
                        </>
                      ) : null}
                    </div>
                  )}

                  {activeTab === "history" && (
                    <div
                      id="cm3-panel-history"
                      role="tabpanel"
                      aria-labelledby="cm3-tab-history"
                      className="cm3-panel-body"
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span style={{ fontSize: 13, color: "var(--ov-secondary)" }}>
                          Latest {DEFAULT_VISIBLE_HISTORY} reconstructed exposure points ordered by timestamped events at H{maxHops}. Not archived snapshots or forecasts.
                        </span>
                        <a
                          className="cm3-btn cm3-btn-sm"
                          href={liveHref("risk-analysis", {
                            lens: "exposure",
                            companyId: selectedId,
                            maxHops,
                          })}
                        >
                          Full history
                        </a>
                      </div>

                      {historyQuery.isPending ? (
                        <div className="cm3-skeleton" style={{ height: 96 }} />
                      ) : historyQuery.isError ? (
                        <div className="cm3-banner cm3-banner-error" role="alert">
                          <span>Failed to load reconstructed history at H{maxHops}.</span>
                          <button
                            type="button"
                            className="cm3-btn cm3-btn-sm"
                            onClick={() => void historyQuery.refetch()}
                          >
                            <RefreshCw size={13} aria-hidden="true" />
                            Retry history
                          </button>
                        </div>
                      ) : historyPoints.length === 0 ? (
                        <div className="cm3-empty" role="status">
                          No reconstructed history points returned at H{maxHops}.
                        </div>
                      ) : (
                        <>
                          {historyQuery.data?.truncated && (
                            <div className="cm3-banner cm3-banner-warn" role="status">
                              History truncated at limit ({historyQuery.data.limit ?? 100} of{" "}
                              {historyQuery.data.totalPoints ?? "unknown"} points).
                            </div>
                          )}
                          <div className="cm3-table-wrap">
                            <table className="cm3-table">
                              <caption>Latest 10 reconstructed exposure points</caption>
                              <thead>
                                <tr>
                                  <th scope="col">Timestamp (UTC)</th>
                                  <th scope="col">Event</th>
                                  <th scope="col">Band</th>
                                  <th scope="col" style={{ textAlign: "right" }}>Score</th>
                                </tr>
                              </thead>
                              <tbody>
                                {historyPoints.map((pt, i) => {
                                  const b = formatHistoryRiskBand(pt);
                                  return (
                                    <tr key={`${pt.eventId}-${pt.timestamp}-${i}`}>
                                      <td className="cm3-num">
                                        {formatUtcTimestamp(pt.timestamp)}
                                      </td>
                                      <td>
                                        <a className="cm3-link cm3-mono" href={liveEventsHref(pt.eventId)}>
                                          {pt.eventId}
                                        </a>
                                      </td>
                                      <td>
                                        <span className="cm3-band" data-tone={b.tone}>
                                          {b.label}
                                        </span>
                                      </td>
                                      <td className="cm3-num" style={{ textAlign: "right", fontWeight: 600 }}>
                                        {formatScoreWithPrecision(pt.currentRisk)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </section>
              </>
            )}
          </aside>
        </div>
      </div>

      {/* Shared Evidence / Brief Drawer Overlay (§5.2 & §5.4) */}
      {drawer && (
        <div
          className="cm3-drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDrawer();
          }}
        >
          <div
            className="cm3-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cm3-drawer-title"
          >
            <div className="cm3-drawer-head">
              <div>
                <span
                  className={`cm3-ev-label ${
                    drawer.kind === "contribution"
                      ? "cm3-ev-computed"
                      : drawer.kind === "brief"
                        ? "cm3-ev-reported"
                        : "cm3-ev-graph"
                  }`}
                >
                  {drawer.kind === "contribution"
                    ? "Computed · Event contribution"
                    : drawer.kind === "relationship"
                      ? "Graph record · Relationship"
                      : drawer.kind === "company"
                        ? "Graph record · Company"
                        : "Analyst judgment · Local brief"}
                </span>
                <h2 id="cm3-drawer-title" ref={drawerHeadingRef} tabIndex={-1}>
                  {drawer.kind === "contribution"
                    ? formatEventType(drawer.group.eventType ?? drawer.group.eventId)
                    : drawer.kind === "relationship"
                      ? `${drawer.item.sourceName} → ${drawer.item.edge.type} → ${drawer.item.targetName}`
                      : drawer.kind === "company"
                        ? drawer.company.name
                        : "Draft analyst brief"}
                </h2>
              </div>
              <button
                type="button"
                className="cm3-btn cm3-btn-sm"
                aria-label="Close drawer"
                onClick={closeDrawer}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="cm3-drawer-body">
              {drawer.kind === "contribution" && (() => {
                const liveEvent = drawerEventQuery.data?.eventId === drawer.group.eventId ? drawerEventQuery.data : undefined;
                const resolvedSource = liveEvent?.source ?? drawer.group.source;
                const resolvedDesc = liveEvent?.description ?? drawer.group.description;
                const resolvedTimestamp = liveEvent?.timestamp || drawer.group.timestamp;
                const resolvedUrl = safeHttpUrl(liveEvent?.sourceUrl);
                const resolvedUrlState = liveEvent?.sourceUrlState;
                const resolvedAvailability = liveEvent?.evidence.availability ?? drawer.row.evidence.availability;
                const resolvedConfidence = liveEvent?.confidence ?? drawer.group.confidence;
                const gaps: string[] = [];
                if (!resolvedSource) gaps.push("Source name not returned");
                if (!resolvedUrl) {
                  gaps.push(
                    resolvedUrlState === "unsafe"
                      ? "Returned source URL is unsafe or invalid"
                      : drawerEventQuery.isPending
                        ? "Checking event record for source URL…"
                        : "Source URL missing",
                  );
                }
                if (!resolvedDesc) gaps.push("Recorded description not returned");
                if (resolvedConfidence === undefined) gaps.push("Type confidence unavailable");
                if (drawer.group.isUnknownSeverity) gaps.push("Severity unknown (mapped to 0 for calculation)");
                return (
                  <>
                    <div className="cm3-drawer-identity-card">
                      <div className="cm3-drawer-icon" aria-hidden="true">
                        <Calculator size={20} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 16, fontWeight: 700, color: "var(--ov-ink)" }}>
                          {formatEventType(drawer.group.eventType ?? drawer.group.eventId)}
                        </div>
                        <div className="cm3-drawer-id-row">
                          <code className="cm3-mono" style={{ color: "var(--ov-secondary)", fontSize: 11.5, overflowWrap: "anywhere" }}>
                            {drawer.group.eventId}
                          </code>
                          <button
                            type="button"
                            className="cm3-link"
                            style={{ fontSize: 12 }}
                            onClick={() => {
                              void navigator.clipboard?.writeText(drawer.group.eventId);
                              setCopyStatus("copied");
                            }}
                          >
                            {copyStatus === "copied" ? "Copied ID" : "Copy ID"}
                          </button>
                        </div>
                      </div>
                    </div>

                    {drawer.group.isUnknownSeverity && (
                      <div className="cm3-banner cm3-banner-warn" style={{ fontSize: 12, justifyContent: "flex-start", gap: 8 }}>
                        <AlertCircle size={14} aria-hidden="true" />
                        <span>Severity unknown · exposure indeterminate (mapped to 0 for calculation).</span>
                      </div>
                    )}

                    <section className="cm3-drawer-section">
                      <h3>Actions</h3>
                      <div className="cm3-drawer-actions-grid">
                        <a className="cm3-btn cm3-btn-primary cm3-btn-sm" href={liveEventsHref(drawer.group.eventId)}>
                          Open event
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </a>
                        <a
                          className="cm3-btn cm3-btn-sm"
                          href={liveHref("network", {
                            mode: "impact",
                            eventId: drawer.group.eventId,
                            targetId: selectedId,
                            maxHops,
                          })}
                        >
                          Trace in Network
                        </a>
                        {resolvedUrl ? (
                          <a
                            className="cm3-btn cm3-btn-sm"
                            href={resolvedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Open source
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </a>
                        ) : (
                          <a
                            className="cm3-btn cm3-btn-sm"
                            href={liveCompanyHref(drawer.row.sourceEntity.id, { maxHops })}
                          >
                            Open origin
                          </a>
                        )}
                        <button
                          type="button"
                          className="cm3-btn cm3-btn-sm"
                          onClick={(e) => openDrawer({ kind: "brief" }, e.currentTarget)}
                        >
                          <FileText size={13} aria-hidden="true" />
                          Draft brief
                        </button>
                      </div>
                    </section>

                    <section className="cm3-drawer-section">
                      <h3>Contribution (cap H{maxHops})</h3>
                      <div className="cm3-drawer-score-row">
                        <div>
                          <div style={{ fontSize: 12, color: "var(--ov-secondary)" }}>
                            {drawer.row.hop === 0 ? "Direct association (H0)" : `Modeled contribution (H${drawer.row.hop})`}
                          </div>
                          <div className="cm3-drawer-score-val cm3-num">
                            {formatScoreWithPrecision(drawer.row.propagatedRisk)}
                          </div>
                        </div>
                        <span className="cm3-sev" data-sev={drawer.group.severity}>
                          {severityIcon(drawer.group.severity)}
                          {riskBandLabel(drawer.group.severity)}
                        </span>
                      </div>
                      <dl className="cm3-drawer-dl">
                        <dt>Initial input</dt>
                        <dd className="cm3-num">{drawer.row.initialRisk}</dd>
                        <dt>Dependency product</dt>
                        <dd className="cm3-num">{drawer.row.combinedPathDependency}</dd>
                        <dt>Distance decay</dt>
                        <dd className="cm3-num">{drawer.row.distanceDecay}</dd>
                        <dt>Type confidence</dt>
                        <dd className="cm3-num">
                          {resolvedConfidence !== undefined
                            ? `${formatConfidenceFraction(resolvedConfidence)} (recorded · task unconfirmed)`
                            : "Unavailable"}
                        </dd>
                      </dl>
                    </section>

                    <section className="cm3-drawer-section">
                      <h3>Source evidence</h3>
                      <dl className="cm3-drawer-dl">
                        <dt>Metadata status</dt>
                        <dd>
                          <span className="cm3-tag">{resolvedAvailability}</span>
                        </dd>
                        <dt>Source</dt>
                        <dd>{resolvedSource ?? "Not returned"}</dd>
                        <dt>Recorded time</dt>
                        <dd>{resolvedTimestamp ? formatUtcTimestamp(resolvedTimestamp) : "Unavailable"}</dd>
                        {liveEvent?.createdAt && (
                          <>
                            <dt>Created time</dt>
                            <dd>{formatUtcTimestamp(liveEvent.createdAt)}</dd>
                          </>
                        )}
                        <dt>Source link</dt>
                        <dd>
                          {resolvedUrl ? (
                            <a className="cm3-link" href={resolvedUrl} target="_blank" rel="noopener noreferrer">
                              Open source (new tab)
                            </a>
                          ) : drawerEventQuery.isPending ? (
                            "Loading event record…"
                          ) : resolvedUrlState === "unsafe" ? (
                            "Link unavailable (unsafe URL)"
                          ) : (
                            "URL missing"
                          )}
                        </dd>
                        <dt>Recorded description</dt>
                        <dd>{resolvedDesc ?? "Not returned"}</dd>
                      </dl>
                    </section>

                    <section className="cm3-drawer-section">
                      <h3>Relationship & route</h3>
                      <dl className="cm3-drawer-dl">
                        <dt>Origin company</dt>
                        <dd>
                          <a className="cm3-link" href={liveCompanyHref(drawer.row.sourceEntity.id, { maxHops })}>
                            {drawer.row.sourceEntity.name}
                          </a>{" "}
                          <span className="cm3-mono">({drawer.row.sourceEntity.id})</span>
                        </dd>
                        <dt>Target company</dt>
                        <dd className="cm3-mono">{drawer.row.targetCompany.id}</dd>
                        <dt>Route sequence</dt>
                        <dd>{drawer.row.path.map((n) => n.name).join(" → ")}</dd>
                      </dl>
                    </section>

                    <section className="cm3-drawer-section">
                      <h3>Gaps & limitations</h3>
                      {gaps.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: "var(--ov-secondary)" }}>
                          Source metadata and URL are present. Verify the external report independently before concluding impact.
                        </p>
                      ) : (
                        <ul className="cm3-drawer-gaps">
                          {gaps.map((gap) => (
                            <li key={gap}>{gap}</li>
                          ))}
                        </ul>
                      )}
                    </section>
                  </>
                );
              })()}

              {drawer.kind === "relationship" && (() => {
                const relUrl = safeHttpUrl(drawer.item.edge.evidence?.sourceUrl);
                const relGaps: string[] = [];
                if (!drawer.item.edge.evidence?.source) relGaps.push("Source name not returned");
                if (!relUrl) relGaps.push("Source URL missing or unavailable");
                if (drawer.item.weightLabel === "Not returned") relGaps.push("Dependency weight not returned");
                if (drawer.item.edge.confidence === undefined) relGaps.push("Edge confidence not returned");
                if (!drawer.item.extractedSentence) relGaps.push("No extracted excerpt returned");
                return (
                  <>
                    <div className="cm3-drawer-identity-card">
                      <div className="cm3-drawer-icon cm3-drawer-icon-graph" aria-hidden="true">
                        <GitBranch size={20} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ov-ink)", overflowWrap: "anywhere" }}>
                          {drawer.item.sourceName} → {drawer.item.targetName}
                        </div>
                        <div className="cm3-drawer-id-row">
                          <span className="cm3-tag cm3-mono">{drawer.item.edge.type}</span>
                          <button
                            type="button"
                            className="cm3-link"
                            style={{ fontSize: 12 }}
                            onClick={() => {
                              void navigator.clipboard?.writeText(drawer.item.edge.id);
                              setCopyStatus("copied");
                            }}
                          >
                            {copyStatus === "copied" ? "Copied ID" : "Copy ID"}
                          </button>
                        </div>
                      </div>
                    </div>

                    <section className="cm3-drawer-section">
                      <h3>Actions</h3>
                      <div className="cm3-drawer-actions-grid">
                        {relUrl ? (
                          <a className="cm3-btn cm3-btn-primary cm3-btn-sm" href={relUrl} target="_blank" rel="noopener noreferrer">
                            Open source
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </a>
                        ) : (
                          <a
                            className="cm3-btn cm3-btn-primary cm3-btn-sm"
                            href={liveHref("network", {
                              mode: "structure",
                              companyId: selectedId,
                              depth: 1,
                            })}
                          >
                            Explore in Network
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </a>
                        )}
                        {drawer.item.sourceNode?.entityType === "Company" && (
                          <a
                            className="cm3-btn cm3-btn-sm"
                            href={liveCompanyHref(drawer.item.sourceNode.entityId, { maxHops })}
                          >
                            Open {drawer.item.sourceName}
                          </a>
                        )}
                        {drawer.item.targetNode?.entityType === "Company" && (
                          <a
                            className="cm3-btn cm3-btn-sm"
                            href={liveCompanyHref(drawer.item.targetNode.entityId, { maxHops })}
                          >
                            Open {drawer.item.targetName}
                          </a>
                        )}
                        <button
                          type="button"
                          className="cm3-btn cm3-btn-sm"
                          onClick={(e) => openDrawer({ kind: "brief" }, e.currentTarget)}
                        >
                          <FileText size={13} aria-hidden="true" />
                          Draft brief
                        </button>
                      </div>
                    </section>

                    <section className="cm3-drawer-section">
                      <h3>Relationship</h3>
                      <dl className="cm3-drawer-dl">
                        <dt>Relationship ID</dt>
                        <dd className="cm3-mono" style={{ fontSize: 11.5 }}>{drawer.item.edge.id}</dd>
                        <dt>Type</dt>
                        <dd className="cm3-mono">{drawer.item.edge.type}</dd>
                        <dt>Stored direction</dt>
                        <dd>
                          {drawer.item.sourceName} → {drawer.item.targetName}
                        </dd>
                        <dt>Metadata status</dt>
                        <dd>
                          <span className="cm3-tag">{drawer.item.edge.evidence?.availability ?? "UNAVAILABLE"}</span>
                        </dd>
                        <dt>Dependency weight</dt>
                        <dd className="cm3-num">
                          {drawer.item.weightLabel === "Not returned" && drawer.item.weightSourceLabel === "Not returned"
                            ? "Not returned"
                            : `${drawer.item.weightLabel} (${drawer.item.weightSourceLabel})`}
                        </dd>
                        <dt>Edge confidence</dt>
                        <dd className="cm3-num">
                          {formatConfidenceFraction(drawer.item.edge.confidence)}
                        </dd>
                      </dl>
                    </section>

                    <section className="cm3-drawer-section">
                      <h3>Source & excerpt</h3>
                      <dl className="cm3-drawer-dl">
                        <dt>Source name</dt>
                        <dd>{drawer.item.edge.evidence?.source ?? "Not returned"}</dd>
                        <dt>Source link</dt>
                        <dd>
                          {relUrl ? (
                            <a className="cm3-link" href={relUrl} target="_blank" rel="noopener noreferrer">
                              Open source (new tab)
                            </a>
                          ) : (
                            "URL missing or unavailable"
                          )}
                        </dd>
                        {drawer.item.extractedSentence && (
                          <>
                            <dt>Returned excerpt</dt>
                            <dd>“{drawer.item.extractedSentence}”</dd>
                          </>
                        )}
                      </dl>
                    </section>

                    <section className="cm3-drawer-section">
                      <h3>Gaps & limitations</h3>
                      {relGaps.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: "var(--ov-secondary)" }}>
                          Source metadata and excerpt are present. Stored direction governs propagation.
                        </p>
                      ) : (
                        <ul className="cm3-drawer-gaps">
                          {relGaps.map((gap) => (
                            <li key={gap}>{gap}</li>
                          ))}
                        </ul>
                      )}
                    </section>
                  </>
                );
              })()}

              {drawer.kind === "company" && (() => {
                const c = drawer.company;
                const mem = companyMemberships(c);
                const missingFields: string[] = [];
                if (!c.legalName) missingFields.push("Legal name not returned");
                if (!c.seedSource) missingFields.push("Seed source not returned");
                if (c.facilities.length === 0) missingFields.push("No facilities returned");
                if (c.materials.length === 0) missingFields.push("No materials returned");
                if (c.technologies.length === 0) missingFields.push("No technologies returned");
                if (c.products.length === 0) missingFields.push("No products returned");
                const summary = riskQuery.data?.maxHops === maxHops ? riskQuery.data : undefined;
                const band = summary ? formatCompanyRiskBand(summary) : undefined;
                return (
                  <>
                    <div className="cm3-drawer-identity-card">
                      <div className="cm3-drawer-icon" aria-hidden="true">
                        <Building2 size={20} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 16, fontWeight: 700, color: "var(--ov-ink)" }}>
                          {c.name}
                        </div>
                        <div className="cm3-drawer-id-row">
                          <code className="cm3-mono" style={{ color: "var(--ov-secondary)" }}>
                            {c.companyId}
                          </code>
                          <button
                            type="button"
                            className="cm3-link"
                            style={{ fontSize: 12 }}
                            onClick={() => {
                              void navigator.clipboard?.writeText(c.companyId);
                              setCopyStatus("copied");
                            }}
                          >
                            {copyStatus === "copied" ? "Copied ID" : "Copy ID"}
                          </button>
                        </div>
                      </div>
                    </div>

                    <section className="cm3-drawer-section">
                      <h3>Actions</h3>
                      <div className="cm3-drawer-actions-grid">
                        <a
                          className="cm3-btn cm3-btn-primary cm3-btn-sm"
                          href={liveHref("network", {
                            mode: "structure",
                            companyId: c.companyId,
                            depth: 1,
                          })}
                        >
                          Explore relationships
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </a>
                        <a
                          className="cm3-btn cm3-btn-sm"
                          href={liveHref("network", {
                            mode: "impact",
                            companyId: c.companyId,
                            maxHops,
                          })}
                        >
                          Company reach
                        </a>
                        <a
                          className="cm3-btn cm3-btn-sm"
                          href={liveHref("risk-analysis", {
                            lens: "ranking",
                            companyId: c.companyId,
                            maxHops,
                          })}
                        >
                          Risk Analysis
                        </a>
                        <button
                          type="button"
                          className="cm3-btn cm3-btn-sm"
                          onClick={(e) => openDrawer({ kind: "brief" }, e.currentTarget)}
                        >
                          <FileText size={13} aria-hidden="true" />
                          Draft brief
                        </button>
                      </div>
                    </section>

                    <section className="cm3-drawer-section">
                      <h3>Canonical record</h3>
                      <dl className="cm3-drawer-dl">
                        <dt>Canonical name</dt>
                        <dd>{c.name}</dd>
                        <dt>Legal name</dt>
                        <dd>{c.legalName ?? "Not returned"}</dd>
                        <dt>Entity type</dt>
                        <dd>{c.entityType ?? "Not returned"}</dd>
                        <dt>Seed source</dt>
                        <dd>{c.seedSource ?? "Not returned"}</dd>
                        <dt>Memberships</dt>
                        <dd>
                          {mem === undefined
                            ? "Unknown"
                            : mem.length === 0
                              ? "No memberships returned"
                              : mem.map((mid) => formatIndustryDisplayName(mid, industryNameMap)).join(", ")}
                        </dd>
                        <dt>Profile read</dt>
                        <dd>{formatReadTime(companyQuery.dataUpdatedAt)}</dd>
                      </dl>
                    </section>

                    <section className="cm3-drawer-section">
                      <h3>Exposure snapshot (H{maxHops} cap)</h3>
                      {riskQuery.isPending ? (
                        <div className="cm3-skeleton" style={{ height: 52 }} />
                      ) : riskQuery.isError ? (
                        <div className="cm3-banner cm3-banner-error" style={{ fontSize: 12 }}>
                          Aggregate exposure unavailable at H{maxHops}.
                        </div>
                      ) : summary && band ? (
                        <>
                          <div className="cm3-drawer-score-row">
                            <div>
                              <div style={{ fontSize: 12, color: "var(--ov-secondary)" }}>
                                Modeled exposure score
                              </div>
                              <div className="cm3-drawer-score-val cm3-num">
                                {formatScoreWithPrecision(summary.currentRisk)}
                              </div>
                            </div>
                            <span className="cm3-band" data-tone={band.tone}>
                              {band.label}
                            </span>
                          </div>
                          <dl className="cm3-drawer-dl">
                            <dt>Distinct events</dt>
                            <dd className="cm3-num">{summary.contributingEventCount}</dd>
                            <dt>Grouped rows</dt>
                            <dd className="cm3-num">{groupedContributions.length}</dd>
                          </dl>
                        </>
                      ) : null}
                    </section>

                    <section className="cm3-drawer-section">
                      <h3>Recorded context</h3>
                      <dl className="cm3-drawer-dl">
                        <dt>Facilities</dt>
                        <dd>{c.facilities.length > 0 ? c.facilities.join(", ") : "No facilities returned"}</dd>
                        <dt>Products</dt>
                        <dd>{c.products.length > 0 ? c.products.join(", ") : "No products returned"}</dd>
                        <dt>Materials</dt>
                        <dd>{c.materials.length > 0 ? c.materials.join(", ") : "No materials returned"}</dd>
                        <dt>Technologies</dt>
                        <dd>{c.technologies.length > 0 ? c.technologies.join(", ") : "No technologies returned"}</dd>
                      </dl>
                    </section>

                    <section className="cm3-drawer-section">
                      <h3>Gaps & limitations</h3>
                      {missingFields.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: "var(--ov-secondary)" }}>
                          All canonical profile fields are populated. Listed context does not prove disruption involvement.
                        </p>
                      ) : (
                        <ul className="cm3-drawer-gaps">
                          {missingFields.map((gap) => (
                            <li key={gap}>{gap}</li>
                          ))}
                        </ul>
                      )}
                    </section>
                  </>
                );
              })()}

              {drawer.kind === "brief" && (
                <>
                  <div className="cm3-banner">
                    Session-only local brief. Browser reload can discard unsaved drafts.
                  </div>
                  <div className="cm3-field">
                    <label htmlFor="cm3-brief-source">Source review</label>
                    <input
                      id="cm3-brief-source"
                      className="cm3-input"
                      type="text"
                      value={currentDraft.sourceChecked}
                      onChange={(e) => updateDraft({ sourceChecked: e.target.value })}
                      placeholder="Source not independently checked"
                    />
                  </div>
                  <div className="cm3-field">
                    <label htmlFor="cm3-brief-unknowns">What remains unknown?</label>
                    <textarea
                      id="cm3-brief-unknowns"
                      className="cm3-textarea"
                      rows={2}
                      value={currentDraft.unknowns}
                      onChange={(e) => updateDraft({ unknowns: e.target.value })}
                    />
                  </div>
                  <div className="cm3-field">
                    <label htmlFor="cm3-brief-conclusion">Conclusion (required before copy)</label>
                    <select
                      id="cm3-brief-conclusion"
                      className="cm3-select"
                      value={currentDraft.conclusion}
                      onChange={(e) =>
                        updateDraft({
                          conclusion: e.target.value as BriefDraftEntry["conclusion"],
                        })
                      }
                    >
                      <option value="">Select judgment…</option>
                      <option value="Insufficient evidence">Insufficient evidence</option>
                      <option value="Verify">Verify</option>
                      <option value="Monitor">Monitor</option>
                      <option value="Escalate for human review">Escalate for human review</option>
                    </select>
                  </div>
                  <div className="cm3-field">
                    <label htmlFor="cm3-brief-next">Next check / proposed owner (required before copy)</label>
                    <textarea
                      id="cm3-brief-next"
                      className="cm3-textarea"
                      rows={2}
                      value={currentDraft.nextCheck}
                      onChange={(e) => updateDraft({ nextCheck: e.target.value })}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ov-muted)", marginBottom: 6 }}>
                      Plain-text preview
                    </div>
                    <pre className="cm3-brief-pre">{briefText}</pre>
                  </div>
                  <div className="cm3-btn-group">
                    <button
                      type="button"
                      className="cm3-btn cm3-btn-primary"
                      disabled={!currentDraft.conclusion || !currentDraft.nextCheck.trim()}
                      onClick={() => void copyBrief()}
                    >
                      {copyStatus === "copied" ? (
                        <>
                          <Check size={14} aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy size={14} aria-hidden="true" />
                          Copy brief
                        </>
                      )}
                    </button>
                    {(!currentDraft.conclusion || !currentDraft.nextCheck.trim()) && (
                      <span style={{ fontSize: 12, color: "var(--ov-muted)" }}>
                        Choose a conclusion and next check to enable Copy brief.
                      </span>
                    )}
                    {copyStatus === "fallback" && (
                      <span style={{ fontSize: 12, color: "#9f1239" }}>
                        Clipboard blocked — select text above and press Ctrl+C.
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </LiveWorkspace>
  );
}

function ContributionCard({
  group,
  targetCompanyId,
  maxHops,
  pinned,
  onInspect,
}: {
  group: GroupedContribution;
  targetCompanyId: string;
  maxHops: HopDepth;
  pinned: boolean;
  onInspect: (group: GroupedContribution, row: ExposureContribution, trigger: HTMLElement) => void;
}) {
  const barPct = Math.max(0, Math.min(100, group.primary.propagatedRisk * 100));

  return (
    <li className="cm3-contrib-card" data-pinned={pinned ? "true" : "false"}>
      <div className="cm3-contrib-head">
        <div className="cm3-contrib-title">
          {pinned && <span className="cm3-chip">Referring event comparison</span>}
          <a className="cm3-link" href={liveEventsHref(group.eventId)}>
            {formatEventType(group.eventType ?? group.eventId)}
          </a>
          <span className="cm3-mono" style={{ fontSize: 12, color: "var(--ov-muted)" }}>
            {group.eventId}
          </span>
          <span className="cm3-sev" data-sev={group.severity}>
            {severityIcon(group.severity)}
            Severity: {riskBandLabel(group.severity)}
          </span>
          {group.isDirectAssociated && <span className="cm3-tag">Direct (H0)</span>}
          {!group.isDirectAssociated && (
            <span className="cm3-tag">Indirect (H{group.primary.hop})</span>
          )}
          {group.hasTieForStrongest && (
            <span className="cm3-tag">Equal highest contributions</span>
          )}
        </div>
      </div>

      {group.isUnknownSeverity && (
        <div
          className="cm3-banner cm3-banner-warn"
          style={{ padding: "6px 10px", fontSize: 12, justifyContent: "flex-start", gap: 8 }}
        >
          <AlertCircle size={13} aria-hidden="true" />
          <span>Severity unknown · exposure indeterminate (mapped to 0 for calculation)</span>
        </div>
      )}

      <div className="cm3-bar-row">
        <div className="cm3-bar-track" aria-hidden="true">
          <div
            className="cm3-bar-fill"
            data-unknown={group.isUnknownSeverity ? "true" : "false"}
            style={{ width: `${barPct}%` }}
          />
        </div>
        <strong className="cm3-num" style={{ fontSize: 15 }}>
          {formatScoreWithPrecision(group.primary.propagatedRisk)}
        </strong>
      </div>

      <div className="cm3-contrib-meta">
        <span>Origin: {group.primary.sourceEntity.name}</span>
        <span>Source: {group.source ?? "Not returned"}</span>
        <span>Date: {group.timestamp ? formatUtcTimestamp(group.timestamp) : "Unavailable"}</span>
        <span>
          Type confidence:{" "}
          {group.confidence !== undefined
            ? `${formatConfidenceFraction(group.confidence)} (recorded · task unconfirmed)`
            : "Unavailable"}
        </span>
      </div>

      <div className="cm3-btn-group">
        <a className="cm3-btn cm3-btn-sm" href={liveEventsHref(group.eventId)}>
          Open event
        </a>
        <a
          className="cm3-btn cm3-btn-sm"
          href={liveHref("network", {
            mode: "impact",
            eventId: group.eventId,
            targetId: targetCompanyId,
            maxHops,
          })}
        >
          Trace
        </a>
        <button
          type="button"
          className="cm3-btn cm3-btn-sm"
          onClick={(e) => onInspect(group, group.primary, e.currentTarget)}
        >
          Inspect evidence
        </button>
      </div>

      {group.otherPaths.length > 0 && (
        <details className="cm3-other-paths">
          <summary>Other returned paths ({group.otherPaths.length})</summary>
          <ul>
            {group.otherPaths.map((alt) => (
              <li key={alt.exposureId}>
                <span>
                  H{alt.hop} · {alt.path.map((n) => n.name).join(" → ")} ·{" "}
                  <strong className="cm3-num">{formatScoreWithPrecision(alt.propagatedRisk)}</strong>
                </span>{" "}
                <button
                  type="button"
                  className="cm3-link"
                  onClick={(e) => onInspect(group, alt, e.currentTarget)}
                >
                  Inspect
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function RelationshipGroup({
  title,
  items,
  emptyText,
  onInspect,
}: {
  title: string;
  items: PartitionedRelationship[];
  emptyText: string;
  onInspect: (item: PartitionedRelationship, trigger: HTMLElement) => void;
}) {
  return (
    <div className="cm3-rel-group">
      <h4>
        {title}
        <span className="cm3-tag cm3-num">{items.length}</span>
      </h4>
      {items.length === 0 ? (
        <div className="cm3-empty" style={{ padding: "12px 14px", fontSize: 13 }}>
          {emptyText}
        </div>
      ) : (
        <ul className="cm3-rel-list">
          {items.map((item) => (
            <li key={item.edge.id} className="cm3-rel-item">
              <div>
                <strong>{item.sourceName}</strong>{" "}
                <code className="cm3-mono" style={{ color: "#115e59" }}>
                  —{item.edge.type}→
                </code>{" "}
                <strong>{item.targetName}</strong>
                <div style={{ fontSize: 12, color: "var(--ov-muted)", marginTop: 2 }}>
                  Metadata: {item.edge.evidence?.availability ?? "UNAVAILABLE"} · Weight:{" "}
                  <span className="cm3-num">
                    {item.weightLabel} ({item.weightSourceLabel})
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="cm3-btn cm3-btn-sm"
                onClick={(e) => onInspect(item, e.currentTarget)}
              >
                Inspect evidence
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
