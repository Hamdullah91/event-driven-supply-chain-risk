import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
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
import { ApiError } from "../../../api/error";
import { safeHttpUrl } from "../../../api/safeUrl";
import type { CanonicalAgentEdge } from "../../../graph/agentPath";
import type {
  EntityRef,
  EventSeverity,
  ImpactTarget,
  SupplyChainEvent,
} from "../../../domain/types";
import {
  useEntitySearch,
  useEvent,
  useEventImpact,
  useEvents,
} from "../../../query/hooks";
import {
  formatEventType,
  formatScore,
  formatUtcTimestamp,
  riskBandLabel,
  riskBandTone,
} from "../overview-redesign/overviewModel";
import { LiveWorkspace, QueryState } from "./LiveWorkspace";
import { liveCompanyHref, liveHref, useLiveParams } from "./liveRoutes";
import "../events-redesign/EventsRedesign.css";

const PAGE_SIZE = 50;

const CANONICAL_TYPES: Array<{ value: string; label: string }> = [
  { value: "SUPPLY_DISRUPTION", label: "Supply disruption" },
  { value: "REGULATION_CHANGE", label: "Regulation change" },
  { value: "FACILITY_OUTAGE", label: "Facility outage" },
  { value: "TECHNOLOGY_EMBARGO", label: "Technology embargo" },
  { value: "TRADE_POLICY_CHANGE", label: "Trade policy change" },
  { value: "QUOTA_CHANGE", label: "Quota change" },
];

const SEVERITY_OPTIONS: EventSeverity[] = [
  "critical",
  "high",
  "medium",
  "low",
  "unknown",
];

type ReviewReason =
  | "missing_url"
  | "unknown_severity"
  | "missing_confidence"
  | "no_linked_company"
  | "linkage_not_checked"
  | "link_check_failed";

const REVIEW_REASONS: Array<{ key: ReviewReason; label: string }> = [
  { key: "missing_url", label: "Missing source URL" },
  { key: "unknown_severity", label: "Unknown severity" },
  { key: "missing_confidence", label: "Missing confidence" },
  { key: "no_linked_company", label: "No linked company" },
  { key: "linkage_not_checked", label: "Linkage not checked" },
  { key: "link_check_failed", label: "Link check failed" },
];

type BriefJudgment =
  | "Insufficient evidence"
  | "Verify"
  | "Monitor"
  | "Escalate for human review";

type BriefDraft = {
  sourceChecked: string;
  unknowns: string;
  conclusion: BriefJudgment | "";
  nextCheck: string;
};

type DrawerState =
  | { kind: "report"; event: SupplyChainEvent }
  | {
      kind: "association";
      event: SupplyChainEvent;
      entity: EntityRef;
      linkage: "AFFECTS" | "OCCURS_AT";
      relationshipId: string;
      evidence: CanonicalAgentEdge;
    }
  | {
      kind: "target";
      event: SupplyChainEvent;
      target: ImpactTarget;
      maxHops: 1 | 2 | 3;
      originName: string;
      pathText: string;
    }
  | { kind: "brief"; event: SupplyChainEvent }
  | null;

type LinkageStatus = "checked_linked" | "checked_none" | "unchecked" | "failed";

function parseHopCap(value: string | null): 1 | 2 | 3 {
  if (value === "1") return 1;
  if (value === "2") return 2;
  return 3;
}

function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 12)}…` : id;
}

function urlAccessState(event: SupplyChainEvent): {
  href?: string;
  label: "Open source" | "URL missing" | "Link unavailable";
} {
  const safe = safeHttpUrl(event.sourceUrl);
  if (safe) return { href: safe, label: "Open source" };
  if (event.sourceUrlState === "unsafe") return { label: "Link unavailable" };
  return { label: "URL missing" };
}

function getLinkageStatus(
  event: SupplyChainEvent,
  failed: boolean,
): { status: LinkageStatus; companyCount: number } {
  if (failed) return { status: "failed", companyCount: 0 };
  if (!event.graphAssociations) return { status: "unchecked", companyCount: 0 };
  const uniqueCompanies = new Set(
    event.graphAssociations
      .filter((a) => a.linkage === "AFFECTS" && a.entity.type === "Company")
      .map((a) => a.entity.id),
  );
  return uniqueCompanies.size > 0
    ? { status: "checked_linked", companyCount: uniqueCompanies.size }
    : { status: "checked_none", companyCount: 0 };
}

function getEventReasons(
  event: SupplyChainEvent,
  failed: boolean,
): ReviewReason[] {
  const reasons: ReviewReason[] = [];
  if (!safeHttpUrl(event.sourceUrl)) reasons.push("missing_url");
  if (event.severity === "unknown") reasons.push("unknown_severity");
  if (event.confidence === undefined || !Number.isFinite(event.confidence)) {
    reasons.push("missing_confidence");
  }
  const linkage = getLinkageStatus(event, failed);
  if (linkage.status === "failed") reasons.push("link_check_failed");
  else if (linkage.status === "unchecked") reasons.push("linkage_not_checked");
  else if (linkage.status === "checked_none") reasons.push("no_linked_company");
  return reasons;
}

function isNotFoundError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}

function formatReadUtc(updatedAt: number | undefined): string {
  if (!updatedAt || updatedAt <= 0) return "Pending";
  return formatUtcTimestamp(new Date(updatedAt).toISOString());
}

function emptyDraft(): BriefDraft {
  return {
    sourceChecked: "Source not independently checked",
    unknowns: "",
    conclusion: "",
    nextCheck: "",
  };
}

const EVENTS_FILTER_STORAGE_KEY = "sc-risk:events-v3:filters";

type PersistedEventsFilters = {
  offset: number;
  search: string;
  sourceFilter: string;
  severityFilter: string;
  categoryFilter: string;
  selectedReasons: ReviewReason[];
};

const VALID_REASON_SET = new Set<string>(REVIEW_REASONS.map((r) => r.key));

function readPersistedFilters(): PersistedEventsFilters {
  const fallback: PersistedEventsFilters = {
    offset: 0,
    search: "",
    sourceFilter: "all",
    severityFilter: "all",
    categoryFilter: "all",
    selectedReasons: [],
  };
  try {
    const raw = window.sessionStorage.getItem(EVENTS_FILTER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedEventsFilters>;
    return {
      offset:
        typeof parsed.offset === "number" && Number.isInteger(parsed.offset) && parsed.offset >= 0
          ? parsed.offset
          : 0,
      search: typeof parsed.search === "string" ? parsed.search : "",
      sourceFilter: typeof parsed.sourceFilter === "string" ? parsed.sourceFilter : "all",
      severityFilter: typeof parsed.severityFilter === "string" ? parsed.severityFilter : "all",
      categoryFilter: typeof parsed.categoryFilter === "string" ? parsed.categoryFilter : "all",
      selectedReasons: Array.isArray(parsed.selectedReasons)
        ? parsed.selectedReasons.filter((r): r is ReviewReason => VALID_REASON_SET.has(r))
        : [],
    };
  } catch {
    return fallback;
  }
}

export function LiveEventsV2() {
  const params = useLiveParams();
  const urlEventId = params.get("eventId") ?? undefined;
  const urlMaxHops = parseHopCap(params.get("maxHops"));
  const urlTargetId = params.get("targetId") ?? undefined;
  const fromOverview = params.get("from") === "overview";

  const [initialFilters] = useState<PersistedEventsFilters>(readPersistedFilters);
  const [offset, setOffset] = useState(initialFilters.offset);
  const [maxHops, setMaxHops] = useState<1 | 2 | 3>(urlMaxHops);
  const [search, setSearch] = useState(initialFilters.search);
  const [sourceFilter, setSourceFilter] = useState(initialFilters.sourceFilter);
  const [severityFilter, setSeverityFilter] = useState(initialFilters.severityFilter);
  const [categoryFilter, setCategoryFilter] = useState(initialFilters.categoryFilter);
  const [selectedReasons, setSelectedReasons] = useState<ReviewReason[]>(
    initialFilters.selectedReasons,
  );
  const [detachedEventId, setDetachedEventId] = useState<string | null>(null);
  const [checkedMap, setCheckedMap] = useState<Record<string, SupplyChainEvent>>({});
  const [failedMap, setFailedMap] = useState<Record<string, boolean>>({});
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, BriefDraft>>({});
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "fallback">("idle");
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);

  const briefTextRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    try {
      const payload: PersistedEventsFilters = {
        offset,
        search,
        sourceFilter,
        severityFilter,
        categoryFilter,
        selectedReasons,
      };
      window.sessionStorage.setItem(EVENTS_FILTER_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }, [offset, search, sourceFilter, severityFilter, categoryFilter, selectedReasons]);

  useEffect(() => {
    setMaxHops(urlMaxHops);
  }, [urlMaxHops]);

  useEffect(() => {
    setCopyStatus("idle");
  }, [drawer]);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  const activeId = urlEventId && urlEventId !== detachedEventId ? urlEventId : undefined;

  const page = useEvents(PAGE_SIZE, offset);
  const detail = useEvent(activeId);
  const impact = useEventImpact(activeId, maxHops);
  const findResults = useEntitySearch(findQuery, 8);

  // Record visited E2 results locally (zero fan-out to other events)
  useEffect(() => {
    if (!activeId) return;
    if (detail.data && !detail.isError && detail.data.eventId === activeId) {
      setCheckedMap((prev) =>
        prev[activeId] === detail.data ? prev : { ...prev, [activeId]: detail.data },
      );
      setFailedMap((prev) => {
        if (!prev[activeId]) return prev;
        const next = { ...prev };
        delete next[activeId];
        return next;
      });
    } else if (detail.isError) {
      setFailedMap((prev) => (prev[activeId] ? prev : { ...prev, [activeId]: true }));
    }
  }, [activeId, detail.data, detail.isError]);

  const detailIs404 = Boolean(activeId && detail.isError && isNotFoundError(detail.error));

  // Preserve server order across pages (do NOT re-sort client-side)
  const loadedEvents = useMemo(() => {
    const raw = page.data?.events ?? [];
    return raw.map((ev) => checkedMap[ev.eventId] ?? ev);
  }, [page.data, checkedMap]);

  const sourceOptions = useMemo(() => {
    const values = new Set(loadedEvents.map((e) => e.source).filter(Boolean));
    return [...values].sort((a, b) => a.localeCompare(b));
  }, [loadedEvents]);

  const categoryOptions = useMemo(() => {
    const map = new Map<string, string>(CANONICAL_TYPES.map((t) => [t.value, t.label]));
    for (const ev of loadedEvents) {
      if (!map.has(ev.eventType)) map.set(ev.eventType, formatEventType(ev.eventType));
    }
    return [...map.entries()].map(([value, label]) => ({ value, label }));
  }, [loadedEvents]);

  const checkedLoadedCount = useMemo(
    () => loadedEvents.filter((e) => Boolean(e.graphAssociations)).length,
    [loadedEvents],
  );

  // AND across dimensions; OR across checked review reasons
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return loadedEvents.filter((ev) => {
      if (q) {
        const hay = [
          ev.eventId,
          ev.description ?? "",
          ev.source,
          ev.eventType,
          formatEventType(ev.eventType),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (sourceFilter !== "all" && ev.source !== sourceFilter) return false;
      if (severityFilter !== "all" && ev.severity !== severityFilter) return false;
      if (categoryFilter !== "all" && ev.eventType !== categoryFilter) return false;
      if (selectedReasons.length > 0) {
        const evReasons = getEventReasons(ev, Boolean(failedMap[ev.eventId]));
        if (!selectedReasons.some((r) => evReasons.includes(r))) return false;
      }
      return true;
    });
  }, [loadedEvents, search, sourceFilter, severityFilter, categoryFilter, selectedReasons, failedMap]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    sourceFilter !== "all" ||
    severityFilter !== "all" ||
    categoryFilter !== "all" ||
    selectedReasons.length > 0;

  function resetFilters() {
    setSearch("");
    setSourceFilter("all");
    setSeverityFilter("all");
    setCategoryFilter("all");
    setSelectedReasons([]);
  }

  function toggleReason(reason: ReviewReason) {
    setSelectedReasons((prev) =>
      prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason],
    );
  }

  function selectEventHref(eventId: string) {
    return liveHref("events", {
      eventId,
      maxHops,
      from: fromOverview ? "overview" : undefined,
    });
  }

  // Deep-linked / selected event can render even if outside page or queue fails
  const selectedFromQueue = activeId
    ? loadedEvents.find((e) => e.eventId === activeId)
    : undefined;
  const selectedEvent =
    detail.data && !detail.isError && detail.data.eventId === activeId
      ? detail.data
      : selectedFromQueue;

  const validImpact =
    activeId &&
    impact.data &&
    !impact.isError &&
    impact.data.origin.id === activeId &&
    impact.data.maxHops === maxHops
      ? impact.data
      : null;

  const associations = detail.data?.graphAssociations;
  const affectsAssocs = useMemo(
    () => (associations ?? []).filter((a) => a.linkage === "AFFECTS"),
    [associations],
  );
  const occursAtAssocs = useMemo(
    () => (associations ?? []).filter((a) => a.linkage === "OCCURS_AT"),
    [associations],
  );
  const uniqueAffectsCompanyIds = useMemo(
    () =>
      new Set(
        affectsAssocs
          .filter((a) => a.entity.type === "Company")
          .map((a) => a.entity.id),
      ),
    [affectsAssocs],
  );

  // Detect E2 vs E3 direct-company disagreement
  const e3DirectIds = useMemo(() => {
    if (!validImpact) return null;
    if (validImpact.directCompanies) {
      return new Set(validImpact.directCompanies.map((c) => c.id));
    }
    return new Set(validImpact.targets.filter((t) => t.hop === 0).map((t) => t.company.id));
  }, [validImpact]);

  const originMismatch = useMemo(() => {
    if (!associations || !e3DirectIds) return false;
    if (uniqueAffectsCompanyIds.size !== e3DirectIds.size) return true;
    for (const id of uniqueAffectsCompanyIds) {
      if (!e3DirectIds.has(id)) return true;
    }
    return false;
  }, [associations, e3DirectIds, uniqueAffectsCompanyIds]);

  const directCount = validImpact
    ? e3DirectIds?.size ?? 0
    : associations
      ? uniqueAffectsCompanyIds.size
      : null;

  const downstreamTargets = useMemo(() => {
    if (!validImpact) return [];
    return [...validImpact.targets]
      .filter((t) => t.hop >= 1 && t.hop <= maxHops)
      .sort((a, b) => {
        if (a.hop !== b.hop) return a.hop - b.hop;
        const sa = a.propagatedRisk ?? -1;
        const sb = b.propagatedRisk ?? -1;
        if (sb !== sa) return sb - sa;
        return a.company.id.localeCompare(b.company.id);
      });
  }, [validImpact, maxHops]);

  const totalCount = page.data?.count ?? 0;
  const pageNum = Math.floor(offset / PAGE_SIZE) + 1;
  const rangeStart = totalCount === 0 || loadedEvents.length === 0 ? 0 : offset + 1;
  const rangeEnd = offset + loadedEvents.length;
  const showEmptyPageRecovery =
    !page.isPending && !page.isError && totalCount > 0 && loadedEvents.length === 0 && offset > 0;

  async function copyEventId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1500);
    } catch {
      setCopiedId(false);
    }
  }

  function buildBriefText(ev: SupplyChainEvent, draft: BriefDraft): string {
    const access = urlAccessState(ev);
    const directNames = [...affectsAssocs]
      .filter((a) => a.entity.type === "Company")
      .map((a) => `${a.entity.name} (${a.entity.id})`);
    const lines: string[] = [];
    if (ev.severity === "unknown") {
      lines.push("WARNING: Severity unknown · exposure indeterminate.");
      lines.push("");
    }
    lines.push("SCOPE");
    lines.push(`- Mode: Live API`);
    lines.push(`- Event ID: ${ev.eventId}`);
    lines.push(`- Event time: ${formatUtcTimestamp(ev.timestamp)}`);
    lines.push(`- Read time: ${formatReadUtc(detail.dataUpdatedAt || page.dataUpdatedAt)}`);
    lines.push(`- Impact cap: H${maxHops}`);
    lines.push("");
    lines.push("REPORTED");
    lines.push(`- Source: ${ev.source || "Unknown"} (${access.href ?? access.label})`);
    lines.push(`- Recorded description: ${ev.description?.trim() || "Unavailable"}`);
    lines.push(`- Source review: ${draft.sourceChecked || "Source not independently checked"}`);
    lines.push("");
    lines.push("GRAPH RECORD");
    if (!associations) {
      lines.push("- Associations: Not checked (E2 detail unavailable or pending).");
    } else if (associations.length === 0) {
      lines.push("- Associations: No associations returned.");
    } else if (directNames.length === 0) {
      lines.push("- Direct companies (AFFECTS): None (facility/location context only).");
    } else {
      lines.push(`- Direct companies (AFFECTS): ${directNames.join(", ")}`);
    }
    if (originMismatch) {
      lines.push("- CAUTION: Origin mismatch between E2 associations and E3 blast radius.");
    }
    lines.push("");
    lines.push("COMPUTED");
    if (!validImpact) {
      lines.push("- Modeled reach: Unavailable or not loaded.");
    } else {
      lines.push(`- Direct (H0): ${directCount ?? 0}`);
      lines.push(`- Downstream (H1–H${maxHops}): ${downstreamTargets.length}`);
      if (downstreamTargets.length > 0) {
        const top = downstreamTargets[0];
        lines.push(
          `- Strongest downstream target: ${top.company.name} (H${top.hop}, ${
            ev.severity === "unknown"
              ? "indeterminate — unknown severity mapped to 0"
              : formatScore(top.propagatedRisk)
          })`,
        );
      }
    }
    lines.push("");
    lines.push("UNCERTAINTY AND JUDGMENT");
    lines.push(`- What remains unknown?: ${draft.unknowns.trim() || "Not specified"}`);
    lines.push(`- Conclusion: ${draft.conclusion || "Not selected"}`);
    lines.push(`- Next check / proposed owner: ${draft.nextCheck.trim() || "Not specified"}`);
    lines.push("");
    lines.push("REFERENCES");
    lines.push(`- [E1] ${ev.eventId} · ${ev.source || "Unknown"} · ${ev.evidence.availability}`);
    return lines.join("\n");
  }

  const activeDraft = selectedEvent
    ? drafts[selectedEvent.eventId] ?? emptyDraft()
    : emptyDraft();

  function updateActiveDraft(patch: Partial<BriefDraft>) {
    if (!selectedEvent) return;
    setDrafts((prev) => ({
      ...prev,
      [selectedEvent.eventId]: { ...(prev[selectedEvent.eventId] ?? emptyDraft()), ...patch },
    }));
  }

  async function handleCopyBrief(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("fallback");
      briefTextRef.current?.select();
    }
  }

  const activeTargetFromUrl = urlTargetId && validImpact
    ? validImpact.targets.find((t) => t.company.id === urlTargetId)
    : undefined;

  const traceNetworkHref = selectedEvent
    ? liveHref("network", {
        mode: "impact",
        eventId: selectedEvent.eventId,
        maxHops,
        targetId: activeTargetFromUrl?.company.id,
        pathId: activeTargetFromUrl?.pathId,
      })
    : undefined;

  const needsOriginSearch = Boolean(
    selectedEvent &&
      associations &&
      uniqueAffectsCompanyIds.size === 0 &&
      !originMismatch,
  );

  return (
    <LiveWorkspace active="events" compactContainer>
      <div className="ev3-head">
        <div>
          <h1>Events</h1>
          <p>Newest recorded first. Verify the source report and check which associations authorize a trace.</p>
        </div>
        <div className="ev3-scope">
          {fromOverview && (
            <a className="ov-btn" href={liveHref("overview")}>
              <ArrowLeft size={13} aria-hidden="true" /> Return to Overview
            </a>
          )}
          <span>
            Page <strong>{pageNum}</strong>
          </span>
          <span>
            ·{" "}
            {page.data
              ? totalCount === 0
                ? "0 stored"
                : showEmptyPageRecovery
                  ? `0 on page (${totalCount} stored)`
                  : `Showing ${rangeStart}–${rangeEnd} of ${totalCount} stored`
              : "Count unavailable"}
          </span>
          <span>
            · <strong>{loadedEvents.length}</strong> loaded
          </span>
          <span>
            · <strong>{filteredRows.length}</strong> matches
          </span>
        </div>
      </div>

      {/* Compact single-row Filter loaded page bar */}
      <section className="ev3-filter-card" aria-label="Filter loaded page">
        <div className="ev3-filter-row">
          <div className="ev3-field">
            <label htmlFor="ev3-search">Search loaded page</label>
            <input
              id="ev3-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, description, source, or type…"
            />
          </div>

          <div className="ev3-field">
            <label htmlFor="ev3-source">Source</label>
            <select
              id="ev3-source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
            >
              <option value="all">All sources</option>
              {sourceFilter !== "all" && !sourceOptions.includes(sourceFilter) && (
                <option value={sourceFilter}>{sourceFilter} (not on page)</option>
              )}
              {sourceOptions.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>

          <div className="ev3-field">
            <label htmlFor="ev3-severity">Severity</label>
            <select
              id="ev3-severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
            >
              <option value="all">All severities</option>
              {SEVERITY_OPTIONS.map((sev) => (
                <option key={sev} value={sev}>
                  {riskBandLabel(sev)}
                </option>
              ))}
            </select>
          </div>

          <div className="ev3-field">
            <label htmlFor="ev3-category">Category</label>
            <select
              id="ev3-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div className="ev3-filter-actions">
            <button
              type="button"
              className="ov-btn"
              aria-expanded={reviewOpen}
              onClick={() => setReviewOpen((v) => !v)}
            >
              Review filters{selectedReasons.length > 0 ? ` (${selectedReasons.length})` : ""} {reviewOpen ? "▴" : "▾"}
            </button>
            <button
              type="button"
              className="ov-btn"
              disabled={!hasActiveFilters}
              onClick={resetFilters}
            >
              Reset
            </button>
            <button
              type="button"
              className="ov-icon-btn"
              aria-label="Refresh events"
              title="Refresh events"
              disabled={page.isFetching}
              onClick={() => void page.refetch()}
            >
              <RefreshCw size={13} aria-hidden="true" />
            </button>
          </div>
        </div>

        {reviewOpen && (
          <div className="ev3-checks" role="group" aria-label="Review reasons (OR combined)">
            {REVIEW_REASONS.map((item) => (
              <label key={item.key} className="ev3-check">
                <input
                  type="checkbox"
                  checked={selectedReasons.includes(item.key)}
                  onChange={() => toggleReason(item.key)}
                />
                {item.label}
              </label>
            ))}
            <span className="ev3-checks-meta">
              {checkedLoadedCount} of {loadedEvents.length} checked for linkage
            </span>
          </div>
        )}

        {hasActiveFilters && (
          <div className="ev3-chips" aria-label="Active filters">
            {search.trim() && (
              <span className="ev3-chip">
                Search: “{search.trim()}”
                <button type="button" aria-label="Remove search filter" onClick={() => setSearch("")}>
                  <X size={12} />
                </button>
              </span>
            )}
            {sourceFilter !== "all" && (
              <span className="ev3-chip">
                Source: {sourceFilter}
                <button type="button" aria-label="Remove source filter" onClick={() => setSourceFilter("all")}>
                  <X size={12} />
                </button>
              </span>
            )}
            {severityFilter !== "all" && (
              <span className="ev3-chip">
                Severity: {riskBandLabel(severityFilter as EventSeverity)}
                <button type="button" aria-label="Remove severity filter" onClick={() => setSeverityFilter("all")}>
                  <X size={12} />
                </button>
              </span>
            )}
            {categoryFilter !== "all" && (
              <span className="ev3-chip">
                Category: {formatEventType(categoryFilter)}
                <button type="button" aria-label="Remove category filter" onClick={() => setCategoryFilter("all")}>
                  <X size={12} />
                </button>
              </span>
            )}
            {selectedReasons.map((r) => (
              <span key={r} className="ev3-chip">
                {REVIEW_REASONS.find((x) => x.key === r)?.label}
                <button type="button" aria-label={`Remove ${r} filter`} onClick={() => toggleReason(r)}>
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Main 5 / 7 split */}
      <div className="ev3-split">
        {/* Left 5 columns — Review queue */}
        <section className="ev2-panel" aria-label="Review queue">
          <div className="ev2-panel-head">
            <h2>Review queue</h2>
            <span>Read {formatReadUtc(page.dataUpdatedAt)}</span>
          </div>

          {page.isPending || page.isError ? (
            <QueryState
              pending={page.isPending}
              error={page.error}
            />
          ) : totalCount === 0 ? (
            <QueryState pending={false} empty="No stored events returned." />
          ) : showEmptyPageRecovery ? (
            <div className="ov-empty">
              <p>This page returned no events.</p>
              <button
                type="button"
                className="ov-btn"
                onClick={() => setOffset((v) => Math.max(0, v - PAGE_SIZE))}
              >
                Previous page
              </button>
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="ov-empty">
              <p>No matches on this loaded page.</p>
              <button type="button" className="ov-btn" onClick={resetFilters}>
                Reset filters
              </button>
            </div>
          ) : (
            <ul className="ev3-queue-list">
              {filteredRows.map((ev) => {
                const isSelected = activeId === ev.eventId;
                const linkage = getLinkageStatus(ev, Boolean(failedMap[ev.eventId]));
                const gapLabels = getEventReasons(ev, Boolean(failedMap[ev.eventId])).filter(
                  (r) =>
                    r === "missing_url" ||
                    r === "unknown_severity" ||
                    r === "missing_confidence",
                );
                const confText =
                  ev.confidence !== undefined && Number.isFinite(ev.confidence)
                    ? ev.confidence.toFixed(2)
                    : "Unavailable";
                const access = urlAccessState(ev);

                return (
                  <li key={ev.eventId}>
                    <a
                      className="ev3-queue-item"
                      data-selected={isSelected ? "true" : "false"}
                      aria-current={isSelected ? "true" : undefined}
                      href={selectEventHref(ev.eventId)}
                      onClick={() => setDetachedEventId(null)}
                    >
                      <div className="ev3-queue-desc">
                        {ev.description?.trim() ||
                          `${formatEventType(ev.eventType)} · ${shortId(ev.eventId)}`}
                      </div>
                      <div className="ev3-queue-meta">
                        <span>{ev.source || "Unknown source"}</span>
                        <time className="ov-num">{formatUtcTimestamp(ev.timestamp)}</time>
                        <span>{formatEventType(ev.eventType)}</span>
                      </div>
                      <div className="ev3-queue-badges">
                        <span className="ov-badge" data-tone={riskBandTone(ev.severity)}>
                          {ev.severity === "unknown" && <HelpCircle size={11} aria-hidden="true" />}
                          Severity: {riskBandLabel(ev.severity)}
                        </span>
                        <span className="ev3-conf">Type confidence: {confText}</span>
                        <span
                          className="ev3-link-state"
                          data-state={
                            linkage.status === "checked_linked"
                              ? "linked"
                              : linkage.status === "checked_none"
                                ? "missing"
                                : linkage.status === "failed"
                                  ? "failed"
                                  : "unchecked"
                          }
                        >
                          {linkage.status === "checked_linked"
                            ? `${linkage.companyCount} linked ${linkage.companyCount === 1 ? "company" : "companies"}`
                            : linkage.status === "checked_none"
                              ? "No linked company"
                              : linkage.status === "failed"
                                ? "Link check failed"
                                : "Linkage not checked"}
                        </span>
                      </div>
                      {(gapLabels.length > 0 || access.label === "Link unavailable") && (
                        <div className="ev3-queue-badges">
                          {access.label === "Link unavailable" && (
                            <span className="ev3-gap-chip">Link unavailable</span>
                          )}
                          {gapLabels.map((g) => (
                            <span key={g} className="ev3-gap-chip">
                              {REVIEW_REASONS.find((r) => r.key === g)?.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="ev3-pager">
            <div className="rw-actions">
              <button
                type="button"
                className="ov-btn"
                disabled={offset === 0 || page.isFetching}
                onClick={() => setOffset((v) => Math.max(0, v - PAGE_SIZE))}
              >
                Previous
              </button>
              <button
                type="button"
                className="ov-btn"
                disabled={!page.data || offset + PAGE_SIZE >= totalCount || page.isFetching}
                onClick={() => setOffset((v) => v + PAGE_SIZE)}
              >
                Next
              </button>
            </div>
            <span>
              Page {pageNum} ·{" "}
              {totalCount === 0 || loadedEvents.length === 0
                ? `0 of ${totalCount}`
                : `Showing ${rangeStart}–${rangeEnd} of ${totalCount}`}
            </span>
          </div>
        </section>

        {/* Right 7 columns — Selected Event Detail */}
        <div className="ev3-detail-stack" aria-label="Selected event detail">
          {detailIs404 ? (
            <section className="ev3-card ev3-card-reported" role="alert">
              <h2>Event not found (404)</h2>
              <p>The requested event <span className="ev3-mono">{urlEventId}</span> could not be found.</p>
              <button
                type="button"
                className="ov-btn"
                onClick={() => setDetachedEventId(urlEventId ?? null)}
              >
                Detach selection
              </button>
            </section>
          ) : !activeId ? (
            <section className="ev3-card">
              <div className="ov-empty" role="status">
                Select an event from the review queue to verify its source, associations, and modeled reach.
              </div>
            </section>
          ) : !selectedEvent && (detail.isPending || detail.isError) ? (
            <section className="ev3-card">
              <QueryState pending={detail.isPending} error={detail.error} />
            </section>
          ) : selectedEvent ? (
            <>
              {/* 1. Report evidence */}
              <section className="ev3-card ev3-card-reported" aria-label="Report evidence">
                <span className="ev3-class-tag" data-kind="reported">
                  <FileText size={12} aria-hidden="true" /> Reported
                </span>
                <div className="ev3-card-head">
                  <div>
                    <h2>{formatEventType(selectedEvent.eventType)}</h2>
                    <div className="ev3-id-row">
                      <span className="ev3-mono">{selectedEvent.eventId}</span>
                      <button
                        type="button"
                        className="ev3-btn-ghost"
                        onClick={() => void copyEventId(selectedEvent.eventId)}
                      >
                        {copiedId ? <Check size={12} /> : <Copy size={12} />}
                        {copiedId ? "Copied" : "Copy ID"}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ov-btn"
                    onClick={() => setDrawer({ kind: "report", event: selectedEvent })}
                  >
                    <Info size={13} aria-hidden="true" /> Inspect evidence
                  </button>
                </div>

                {detail.isError && (
                  <div className="ev3-warn" role="alert">
                    <AlertCircle size={14} aria-hidden="true" />
                    Detail unavailable — showing loaded list summary only. Associations were not cleared or assumed empty.
                    <button type="button" className="ov-btn" onClick={() => void detail.refetch()}>
                      Retry
                    </button>
                  </div>
                )}

                <div className="ev3-source-bar">
                  <span>
                    Source: <strong>{selectedEvent.source || "Unknown"}</strong>
                  </span>
                  {(() => {
                    const access = urlAccessState(selectedEvent);
                    return access.href ? (
                      <a
                        className="ov-link"
                        href={access.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open source <ArrowUpRight size={12} aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="ev3-gap-chip">{access.label}</span>
                    );
                  })()}
                  <span className="ov-num">
                    Event time: {formatUtcTimestamp(selectedEvent.timestamp)}
                  </span>
                  {selectedEvent.createdAt && (
                    <span className="ov-num">
                      Created: {formatUtcTimestamp(selectedEvent.createdAt)}
                    </span>
                  )}
                </div>

                <div className="ev3-desc-label">Recorded description</div>
                <p className="ev3-desc">
                  {selectedEvent.description?.trim() || "No recorded description available."}
                </p>

                <hr className="ev3-divider" />

                <dl className="ev3-meta-grid">
                  <div>
                    <dt>Event type</dt>
                    <dd>{formatEventType(selectedEvent.eventType)}</dd>
                  </div>
                  <div>
                    <dt>Type confidence</dt>
                    <dd className="ov-num">
                      {selectedEvent.confidence !== undefined &&
                      Number.isFinite(selectedEvent.confidence)
                        ? selectedEvent.confidence.toFixed(2)
                        : "Unavailable"}
                    </dd>
                  </div>
                  <div>
                    <dt>Severity</dt>
                    <dd>
                      <span className="ov-badge" data-tone={riskBandTone(selectedEvent.severity)}>
                        {selectedEvent.severity === "unknown" && (
                          <HelpCircle size={11} aria-hidden="true" />
                        )}
                        {riskBandLabel(selectedEvent.severity)}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>Metadata</dt>
                    <dd>{selectedEvent.evidence.availability}</dd>
                  </div>
                </dl>
              </section>

              {/* 2. Associated entities (E2) */}
              <section className="ev3-card ev3-card-graph" aria-label="Associated entities">
                <span className="ev3-class-tag" data-kind="graph">
                  <GitBranch size={12} aria-hidden="true" /> Graph record
                </span>
                <div className="ev3-card-head">
                  <h2>Associated entities</h2>
                  <span className="ev3-conf">
                    Read {formatReadUtc(detail.dataUpdatedAt)}
                  </span>
                </div>

                {originMismatch && (
                  <div className="ev3-warn ev3-warn-mismatch" role="alert">
                    <AlertCircle size={14} aria-hidden="true" />
                    Origin mismatch · refresh evidence (E2 direct companies and E3 blast radius disagree).
                    <button
                      type="button"
                      className="ov-btn"
                      onClick={() => {
                        void detail.refetch();
                        void impact.refetch();
                      }}
                    >
                      Refresh
                    </button>
                  </div>
                )}

                {detail.isPending ? (
                  <p className="ev3-conf">Loading associations…</p>
                ) : detail.isError ? (
                  <p className="ev3-conf">
                    Detail unavailable — cannot confirm whether associations exist.
                  </p>
                ) : !associations ? (
                  <p className="ev3-conf">Not checked (no association field returned).</p>
                ) : associations.length === 0 ? (
                  <p className="ev3-conf">No associations returned.</p>
                ) : (
                  <>
                    <div className="ev3-group-head">
                      <span>
                        AFFECTS · {uniqueAffectsCompanyIds.size} unique{" "}
                        {uniqueAffectsCompanyIds.size === 1 ? "company" : "companies"} (
                        {affectsAssocs.length} record{affectsAssocs.length === 1 ? "" : "s"})
                      </span>
                    </div>
                    {affectsAssocs.length === 0 ? (
                      <p className="ev3-conf">No company origin in these associations.</p>
                    ) : (
                      <div className="rw-table-wrap">
                        <table className="ev3-table">
                          <thead>
                            <tr>
                              <th scope="col">Type</th>
                              <th scope="col">Name</th>
                              <th scope="col">ID</th>
                              <th scope="col">Metadata</th>
                              <th scope="col">Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {affectsAssocs.map((a) => (
                              <tr key={a.relationship_id}>
                                <td>{a.entity.type}</td>
                                <td>
                                  {a.entity.type === "Company" ? (
                                    <a className="ov-link" href={liveCompanyHref(a.entity.id)}>
                                      {a.entity.name}
                                    </a>
                                  ) : (
                                    a.entity.name
                                  )}
                                </td>
                                <td className="ev3-mono">{a.entity.id}</td>
                                <td>{a.evidence.availability}</td>
                                <td>
                                  <button
                                    type="button"
                                    className="ev3-btn-ghost"
                                    onClick={() =>
                                      setDrawer({
                                        kind: "association",
                                        event: selectedEvent,
                                        entity: a.entity,
                                        linkage: a.linkage,
                                        relationshipId: a.relationship_id,
                                        evidence: a.evidence,
                                      })
                                    }
                                  >
                                    Inspect evidence
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {occursAtAssocs.length > 0 && (
                      <>
                        <div className="ev3-group-head">
                          <span>
                            OCCURS_AT · Location / facility context ({occursAtAssocs.length})
                          </span>
                        </div>
                        <div className="rw-table-wrap">
                          <table className="ev3-table">
                            <thead>
                              <tr>
                                <th scope="col">Type</th>
                                <th scope="col">Name</th>
                                <th scope="col">ID</th>
                                <th scope="col">Metadata</th>
                                <th scope="col">Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {occursAtAssocs.map((a) => (
                                <tr key={a.relationship_id}>
                                  <td>{a.entity.type}</td>
                                  <td>{a.entity.name}</td>
                                  <td className="ev3-mono">{a.entity.id}</td>
                                  <td>{a.evidence.availability}</td>
                                  <td>
                                    <button
                                      type="button"
                                      className="ev3-btn-ghost"
                                      onClick={() =>
                                        setDrawer({
                                          kind: "association",
                                          event: selectedEvent,
                                          entity: a.entity,
                                          linkage: a.linkage,
                                          relationshipId: a.relationship_id,
                                          evidence: a.evidence,
                                        })
                                      }
                                    >
                                      Inspect evidence
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </>
                )}

                {needsOriginSearch && (
                  <div className="ev3-actions">
                    <button
                      type="button"
                      className="ov-btn"
                      onClick={() => setFindOpen((v) => !v)}
                    >
                      <Search size={13} aria-hidden="true" /> Find company
                    </button>
                    <button
                      type="button"
                      className="ov-btn"
                      onClick={() => setDrawer({ kind: "brief", event: selectedEvent })}
                    >
                      Draft verification brief
                    </button>
                  </div>
                )}

                {findOpen && (
                  <div className="ev3-find-box">
                    <label htmlFor="ev3-find-company" className="ev3-filter-title">
                      Search candidate companies (read-only — does not create an association)
                    </label>
                    <input
                      id="ev3-find-company"
                      type="search"
                      value={findQuery}
                      onChange={(e) => setFindQuery(e.target.value)}
                      placeholder="Type at least 2 characters…"
                    />
                    {findQuery.trim().length >= 2 && (
                      findResults.isPending ? (
                        <span className="ev3-conf">Searching…</span>
                      ) : findResults.isError ? (
                        <span className="ev3-conf lv2-error">Search failed.</span>
                      ) : (findResults.data?.length ?? 0) === 0 ? (
                        <span className="ev3-conf">No matching companies.</span>
                      ) : (
                        <ul className="ev3-find-results">
                          {findResults.data!.map((item) => (
                            <li key={`${item.entity.type}-${item.entity.id}`}>
                              <span>
                                <strong>{item.entity.name}</strong> · {item.entity.type} (
                                <span className="ev3-mono">{item.entity.id}</span>)
                              </span>
                              {item.entity.type === "Company" && (
                                <a className="ov-link" href={liveCompanyHref(item.entity.id)}>
                                  Profile
                                </a>
                              )}
                            </li>
                          ))}
                        </ul>
                      )
                    )}
                  </div>
                )}
              </section>

              {/* 3. Modeled reach (E3) */}
              <section className="ev3-card ev3-card-computed" aria-label="Modeled reach">
                <span className="ev3-class-tag" data-kind="computed">
                  <Calculator size={12} aria-hidden="true" /> Computed
                </span>
                <div className="ev3-card-head">
                  <h2>Modeled reach</h2>
                  <div className="ev3-cap-group" role="group" aria-label="Maximum supply hops">
                    {([1, 2, 3] as const).map((cap) => (
                      <button
                        key={cap}
                        type="button"
                        className="ev3-cap-btn"
                        aria-pressed={maxHops === cap}
                        onClick={() => setMaxHops(cap)}
                      >
                        H{cap}
                      </button>
                    ))}
                  </div>
                </div>

                {selectedEvent.severity === "unknown" && (
                  <div className="ev3-warn ev3-warn-unknown">
                    <HelpCircle size={14} aria-hidden="true" />
                    Severity unknown · exposure indeterminate. Calculation maps unknown severity to 0.
                  </div>
                )}

                <div className="ev3-reach-stats">
                  <div className="ev3-stat">
                    <span>Direct (H0)</span>
                    <strong>{directCount ?? "—"}</strong>
                  </div>
                  <div className="ev3-stat">
                    <span>Downstream (H1–H{maxHops})</span>
                    <strong>{validImpact ? downstreamTargets.length : "—"}</strong>
                  </div>
                  <div className="ev3-stat">
                    <span>Cap</span>
                    <strong>H{maxHops}</strong>
                  </div>
                </div>

                {impact.isPending ? (
                  <p className="ev3-conf">Loading modeled reach…</p>
                ) : impact.isError ? (
                  <div className="ev3-warn" role="alert">
                    <AlertCircle size={14} aria-hidden="true" />
                    Reach unavailable.
                    <button type="button" className="ov-btn" onClick={() => void impact.refetch()}>
                      Retry
                    </button>
                  </div>
                ) : !validImpact ? (
                  <p className="ev3-conf">No modeled reach returned.</p>
                ) : downstreamTargets.length === 0 ? (
                  <p className="ev3-conf">
                    {directCount && directCount > 0
                      ? `H0 only — no downstream target returned through H${maxHops}.`
                      : `No downstream companies returned through H${maxHops}.`}
                  </p>
                ) : (
                  <>
                    <div className="ev3-group-head">
                      <span>
                        Showing {Math.min(5, downstreamTargets.length)} of{" "}
                        {downstreamTargets.length} downstream companies
                      </span>
                    </div>
                    <div className="rw-table-wrap">
                      <table className="ev3-table">
                        <thead>
                          <tr>
                            <th scope="col">Target</th>
                            <th scope="col">Hop</th>
                            <th scope="col">Origin</th>
                            <th scope="col" className="ev3-num-col">
                              Contribution
                            </th>
                            <th scope="col">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {downstreamTargets.slice(0, 5).map((t) => {
                            const path = validImpact.paths.find((p) => p.pathId === t.pathId);
                            const originName = path?.nodes[0]?.name ?? "—";
                            const pathText = path
                              ? path.nodes.map((n) => n.name).join(" → ")
                              : "Path unavailable";
                            return (
                              <tr key={`${t.company.id}:${t.pathId}`}>
                                <td>
                                  <a className="ov-link" href={liveCompanyHref(t.company.id)}>
                                    {t.company.name}
                                  </a>
                                </td>
                                <td className="ov-num">H{t.hop}</td>
                                <td>{originName}</td>
                                <td className="ev3-num-col">
                                  {selectedEvent.severity === "unknown"
                                    ? "Indeterminate"
                                    : formatScore(t.propagatedRisk)}
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className="ev3-btn-ghost"
                                    onClick={() =>
                                      setDrawer({
                                        kind: "target",
                                        event: selectedEvent,
                                        target: t,
                                        maxHops,
                                        originName,
                                        pathText,
                                      })
                                    }
                                  >
                                    Inspect
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                <div className="ev3-actions">
                  {traceNetworkHref && !originMismatch && (
                    <a className="ov-btn ov-btn-primary" href={traceNetworkHref}>
                      Trace in Network <ArrowUpRight size={13} aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    className="ov-btn"
                    onClick={() => setDrawer({ kind: "brief", event: selectedEvent })}
                  >
                    <FileText size={13} aria-hidden="true" /> Draft brief
                  </button>
                </div>
              </section>

              {/* Payload entity mentions (strictly separate from confirmed links) */}
              {selectedEvent.affectedEntities.length > 0 && (
                <section className="ev3-card">
                  <details className="ev3-mentions">
                    <summary>
                      Payload entity mentions ({selectedEvent.affectedEntities.length}) — not confirmed graph links
                    </summary>
                    <div className="ev2-entities" style={{ marginTop: 10 }}>
                      {selectedEvent.affectedEntities.map((e) => (
                        <div key={`${e.type}:${e.id}`}>
                          <strong>{e.name}</strong>
                          <span>
                            {e.type} · {e.id}
                          </span>
                        </div>
                      ))}
                    </div>
                  </details>
                </section>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* Overlay drawer: Inspect evidence OR Draft brief (LightEntityInspector polish) */}
      {drawer && (() => {
        const drawerKind: "reported" | "graph" | "computed" =
          drawer.kind === "association"
            ? "graph"
            : drawer.kind === "target"
              ? "computed"
              : "reported";
        const drawerClassLabel =
          drawer.kind === "brief"
            ? "Session draft"
            : drawer.kind === "association"
              ? "Graph record"
              : drawer.kind === "target"
                ? "Computed"
                : "Reported";
        const drawerRecordType =
          drawer.kind === "brief"
            ? "ANALYST BRIEF"
            : drawer.kind === "association"
              ? `${drawer.linkage} · ${drawer.entity.type.toUpperCase()}`
              : drawer.kind === "target"
                ? "MODELED TARGET"
                : "EVENT";
        const drawerTitle =
          drawer.kind === "brief"
            ? formatEventType(drawer.event.eventType)
            : drawer.kind === "association"
              ? drawer.entity.name
              : drawer.kind === "target"
                ? drawer.target.company.name
                : formatEventType(drawer.event.eventType);
        const drawerId =
          drawer.kind === "association"
            ? drawer.entity.id
            : drawer.kind === "target"
              ? drawer.target.company.id
              : drawer.event.eventId;
        const reportAccess = urlAccessState(drawer.event);
        const reportGaps = getEventReasons(drawer.event, Boolean(failedMap[drawer.event.eventId]));
        const routeSteps =
          drawer.kind === "target" && drawer.pathText !== "Path unavailable"
            ? drawer.pathText.split(" → ")
            : [];

        return (
          <div
            className="ev3-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={drawer.kind === "brief" ? "Draft brief" : "Evidence inspector"}
            onClick={(e) => {
              if (e.target === e.currentTarget) setDrawer(null);
            }}
          >
            <div className="ev3-drawer">
              {/* Top toolbar */}
              <div className="ev3-drawer-toolbar">
                <div className="ev3-drawer-toolbar-left">
                  <span className="ev3-drawer-eyebrow">
                    {drawer.kind === "brief" ? "Session-only draft" : "Evidence inspector"}
                  </span>
                  <span className="ev3-class-tag" data-kind={drawerKind} style={{ margin: 0 }}>
                    {drawerClassLabel}
                  </span>
                </div>
                <button
                  type="button"
                  className="ov-icon-btn"
                  aria-label="Close drawer"
                  onClick={() => setDrawer(null)}
                >
                  <X size={15} />
                </button>
              </div>

              {/* Identity header */}
              <div className="ev3-drawer-identity">
                <div className="ev3-drawer-icon" data-kind={drawerKind} aria-hidden="true">
                  {drawerKind === "graph" ? (
                    <GitBranch size={18} />
                  ) : drawerKind === "computed" ? (
                    <Calculator size={18} />
                  ) : (
                    <FileText size={18} />
                  )}
                </div>
                <div className="ev3-drawer-id-col">
                  <div className="ev3-drawer-kind">{drawerRecordType}</div>
                  <h2>{drawerTitle}</h2>
                  <div className="ev3-drawer-id-row">
                    <span className="ev3-mono">{drawerId}</span>
                    <button
                      type="button"
                      className="ev3-btn-ghost"
                      onClick={() => void copyEventId(drawerId)}
                    >
                      {copiedId ? <Check size={11} /> : <Copy size={11} />}
                      {copiedId ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
              </div>

              {/* Primary action buttons */}
              {drawer.kind === "report" && (
                <div className="ev3-drawer-actions">
                  {reportAccess.href ? (
                    <a
                      className="ov-btn ov-btn-primary"
                      href={reportAccess.href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open source <ArrowUpRight size={13} aria-hidden="true" />
                    </a>
                  ) : (
                    <button type="button" className="ov-btn" disabled>
                      {reportAccess.label}
                    </button>
                  )}
                  <button
                    type="button"
                    className="ov-btn"
                    onClick={() => setDrawer({ kind: "brief", event: drawer.event })}
                  >
                    <FileText size={13} aria-hidden="true" /> Draft brief
                  </button>
                </div>
              )}

              {drawer.kind === "association" && drawer.entity.type === "Company" && (
                <div className="ev3-drawer-actions">
                  <a
                    className="ov-btn ov-btn-primary ev3-action-wide"
                    href={liveCompanyHref(drawer.entity.id)}
                  >
                    Open company profile <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                </div>
              )}

              {drawer.kind === "target" && (
                <div className="ev3-drawer-actions">
                  <a
                    className="ov-btn ov-btn-primary"
                    href={liveHref("network", {
                      mode: "impact",
                      eventId: drawer.event.eventId,
                      maxHops: drawer.maxHops,
                      targetId: drawer.target.company.id,
                      pathId: drawer.target.pathId,
                    })}
                  >
                    Trace in Network <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                  <a className="ov-btn" href={liveCompanyHref(drawer.target.company.id)}>
                    Open profile <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                </div>
              )}

              {/* Scrollable body */}
              <div className="ev3-drawer-body">
                {drawer.kind === "report" && (
                  <>
                    <section className="ev3-drawer-section" data-kind="reported">
                      <span className="ev3-drawer-section-label">Source record</span>
                      <dl className="ev3-drawer-dl">
                        <dt>Source</dt>
                        <dd>{drawer.event.source || "Unknown"}</dd>
                        <dt>Event time</dt>
                        <dd className="ov-num">{formatUtcTimestamp(drawer.event.timestamp)}</dd>
                        {drawer.event.createdAt && (
                          <>
                            <dt>Created</dt>
                            <dd className="ov-num">{formatUtcTimestamp(drawer.event.createdAt)}</dd>
                          </>
                        )}
                        <dt>Severity</dt>
                        <dd>
                          <span className="ov-badge" data-tone={riskBandTone(drawer.event.severity)}>
                            {drawer.event.severity === "unknown" && (
                              <HelpCircle size={11} aria-hidden="true" />
                            )}
                            {riskBandLabel(drawer.event.severity)}
                          </span>
                        </dd>
                        <dt>Type confidence</dt>
                        <dd className="ov-num">
                          {drawer.event.confidence !== undefined &&
                          Number.isFinite(drawer.event.confidence)
                            ? drawer.event.confidence.toFixed(2)
                            : "Unavailable"}
                        </dd>
                        <dt>Metadata</dt>
                        <dd>{drawer.event.evidence.availability}</dd>
                      </dl>
                    </section>

                    <section className="ev3-drawer-section" data-kind="reported">
                      <span className="ev3-drawer-section-label">Recorded description</span>
                      <p className="ev3-drawer-box">
                        {drawer.event.description?.trim() || "No recorded description available."}
                      </p>
                      <span className="ev3-drawer-section-label">Source link</span>
                      {reportAccess.href ? (
                        <a
                          href={reportAccess.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ev3-drawer-url"
                        >
                          <span>{reportAccess.href}</span>
                          <ArrowUpRight size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                        </a>
                      ) : (
                        <span className="ev3-gap-chip" style={{ alignSelf: "flex-start" }}>
                          {reportAccess.label}
                        </span>
                      )}
                    </section>

                    {reportGaps.length > 0 && (
                      <section className="ev3-drawer-section">
                        <span className="ev3-drawer-section-label">Identified gaps</span>
                        <div className="ev3-queue-badges">
                          {reportGaps.map((g) => (
                            <span key={g} className="ev3-gap-chip">
                              {REVIEW_REASONS.find((r) => r.key === g)?.label}
                            </span>
                          ))}
                        </div>
                      </section>
                    )}
                  </>
                )}

                {drawer.kind === "association" && (
                  <>
                    <section className="ev3-drawer-section" data-kind="graph">
                      <span className="ev3-drawer-section-label">Relationship</span>
                      <p className="ev3-drawer-box">
                        Event ({shortId(drawer.event.eventId)}) →{" "}
                        <strong>{drawer.linkage}</strong> → {drawer.entity.name}
                      </p>
                      <dl className="ev3-drawer-dl">
                        <dt>Entity type</dt>
                        <dd>{drawer.entity.type}</dd>
                        <dt>Availability</dt>
                        <dd>{drawer.evidence.availability}</dd>
                        <dt>Traversal</dt>
                        <dd>{drawer.evidence.traversal}</dd>
                        {drawer.evidence.confidence != null && (
                          <>
                            <dt>Confidence</dt>
                            <dd className="ov-num">{drawer.evidence.confidence.toFixed(2)}</dd>
                          </>
                        )}
                      </dl>
                    </section>

                    <section className="ev3-drawer-section" data-kind="graph">
                      <span className="ev3-drawer-section-label">Relationship ID</span>
                      <p className="ev3-pre">{drawer.relationshipId}</p>
                      {drawer.evidence.source_name && (
                        <dl className="ev3-drawer-dl">
                          <dt>Source name</dt>
                          <dd>{drawer.evidence.source_name}</dd>
                        </dl>
                      )}
                      {drawer.evidence.source_document && (
                        <>
                          <span className="ev3-drawer-section-label">Source document</span>
                          <p className="ev3-drawer-box">{drawer.evidence.source_document}</p>
                        </>
                      )}
                      {drawer.evidence.excerpt && (
                        <>
                          <span className="ev3-drawer-section-label">Returned excerpt</span>
                          <blockquote className="ev3-drawer-quote">
                            “{drawer.evidence.excerpt}”
                          </blockquote>
                        </>
                      )}
                    </section>
                  </>
                )}

                {drawer.kind === "target" && (
                  <>
                    <section className="ev3-drawer-section" data-kind="computed">
                      <span className="ev3-drawer-section-label">Event contribution</span>
                      {drawer.event.severity === "unknown" ? (
                        <div className="ev3-warn ev3-warn-unknown" style={{ margin: 0 }}>
                          <HelpCircle size={14} aria-hidden="true" />
                          Severity unknown · exposure indeterminate. Unknown severity mapped to 0.
                        </div>
                      ) : (
                        <div className="ev3-drawer-score">
                          {formatScore(drawer.target.propagatedRisk)}
                        </div>
                      )}
                      <dl className="ev3-drawer-dl">
                        <dt>Origin (H0)</dt>
                        <dd>{drawer.originName}</dd>
                        <dt>Target</dt>
                        <dd>{drawer.target.company.name}</dd>
                        <dt>Hop / Cap</dt>
                        <dd className="ov-num">
                          H{drawer.target.hop} / max H{drawer.maxHops}
                        </dd>
                        {drawer.target.riskLevel && (
                          <>
                            <dt>Model band</dt>
                            <dd>
                              <span
                                className="ov-badge"
                                data-tone={riskBandTone(drawer.target.riskLevel)}
                              >
                                {riskBandLabel(drawer.target.riskLevel)}
                              </span>
                            </dd>
                          </>
                        )}
                      </dl>
                    </section>

                    <section className="ev3-drawer-section" data-kind="computed">
                      <span className="ev3-drawer-section-label">Ordered route</span>
                      {routeSteps.length > 0 ? (
                        <ol className="ev3-drawer-steps">
                          {routeSteps.map((name, idx) => (
                            <li key={`${name}-${idx}`}>
                              <span className="ev3-drawer-step-num">H{idx}</span>
                              <span>{name}</span>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="ev3-drawer-box">{drawer.pathText}</p>
                      )}
                    </section>
                  </>
                )}

                {drawer.kind === "brief" && (
                  <>
                    <p className="ev3-conf" style={{ margin: 0 }}>
                      Local session draft only — reloading the browser clears unsaved text.
                    </p>
                    <label>
                      <strong>Source check</strong>
                      <textarea
                        value={activeDraft.sourceChecked}
                        onChange={(e) => updateActiveDraft({ sourceChecked: e.target.value })}
                      />
                    </label>
                    <label>
                      <strong>What remains unknown?</strong>
                      <textarea
                        value={activeDraft.unknowns}
                        onChange={(e) => updateActiveDraft({ unknowns: e.target.value })}
                        placeholder="Missing links, unverified shipment delays, default weights…"
                      />
                    </label>
                    <label>
                      <strong>Conclusion (required)</strong>
                      <select
                        value={activeDraft.conclusion}
                        onChange={(e) =>
                          updateActiveDraft({ conclusion: e.target.value as BriefJudgment | "" })
                        }
                      >
                        <option value="">Choose conclusion…</option>
                        <option value="Insufficient evidence">Insufficient evidence</option>
                        <option value="Verify">Verify</option>
                        <option value="Monitor">Monitor</option>
                        <option value="Escalate for human review">Escalate for human review</option>
                      </select>
                    </label>
                    <label>
                      <strong>Next check / proposed owner (required)</strong>
                      <textarea
                        value={activeDraft.nextCheck}
                        onChange={(e) => updateActiveDraft({ nextCheck: e.target.value })}
                        placeholder="Who should verify what next?"
                      />
                    </label>
                    <div>
                      <strong>Plain-text preview</strong>
                      <textarea
                        ref={briefTextRef}
                        readOnly
                        className="ev3-pre"
                        style={{ minHeight: 170 }}
                        value={buildBriefText(drawer.event, activeDraft)}
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="ev3-drawer-foot">
                {drawer.kind === "brief" && (
                  <>
                    {copyStatus === "fallback" && (
                      <span className="ev3-copy-err">
                        Clipboard blocked — text is selected above; press Ctrl+C to copy.
                      </span>
                    )}
                    <button
                      type="button"
                      className="ov-btn ov-btn-primary"
                      disabled={!activeDraft.conclusion || !activeDraft.nextCheck.trim()}
                      onClick={() =>
                        void handleCopyBrief(buildBriefText(drawer.event, activeDraft))
                      }
                    >
                      {copyStatus === "copied" ? <Check size={13} /> : <Copy size={13} />}
                      {copyStatus === "copied" ? "Copied" : "Copy brief"}
                    </button>
                  </>
                )}
                <button type="button" className="ov-btn" onClick={() => setDrawer(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </LiveWorkspace>
  );
}
