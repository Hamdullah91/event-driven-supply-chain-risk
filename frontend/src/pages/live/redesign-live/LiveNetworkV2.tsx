import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  Focus,
  GitBranch,
  Link2,
  Maximize2,
  Network,
  RadioTower,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  useCompanies,
  useCompanyImpact,
  useCompanyNetwork,
  useEvent,
  useEventImpact,
  useEvents,
} from "../../../query/hooks";
import type {
  EntityType,
  GraphEdge,
  GraphNode,
  HopDepth,
  ImpactPathEdge,
} from "../../../domain/types";
import type { GraphSelection } from "../../../graph/structureProjection";
import { projectImpact } from "../../../graph/impactProjection";
import {
  formatEventType,
  formatScore,
  formatUtcTimestamp,
  riskBandLabel,
  riskBandTone,
} from "../overview-redesign/overviewModel";
import { LiveWorkspace, QueryState } from "./LiveWorkspace";
import {
  liveCompanyHref,
  liveEventsHref,
  liveHref,
  useLiveParams,
} from "./liveRoutes";
import { LiveImpactGraph, LiveStructureGraph } from "./LiveGraph";
import {
  NETWORK_MAX_EDGES,
  NETWORK_MAX_NODES,
  buildNetworkBriefText,
  formatWeightSource,
  getSourceAccess,
  impactRouteFingerprint,
  parseHopParam,
  pathWeightCaveat,
  sortImpactTargets,
  validateImpactCounts,
  type StructureDirectionFilter,
} from "./networkV2Model";
import "./NetworkRedesign.css";

type DrawerState =
  | { kind: "edge-impact"; edge: ImpactPathEdge; step: number }
  | { kind: "edge-structure"; edge: GraphEdge; sourceName: string; targetName: string }
  | { kind: "node-structure"; node: GraphNode }
  | { kind: "event" }
  | { kind: "brief" }
  | null;

type RelSortKey = "source" | "type" | "target" | "availability";

function navigateHash(href: string, replace = false) {
  if (replace) {
    window.history.replaceState(null, "", href);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    window.location.hash = href;
  }
}

function formatReadTime(updatedAt: number): string {
  if (!updatedAt) return "Pending";
  return formatUtcTimestamp(new Date(updatedAt).toISOString());
}

export function LiveNetworkV2() {
  const params = useLiveParams();
  const mode: "structure" | "impact" = params.get("mode") === "impact" ? "impact" : "structure";
  const eventId = params.get("eventId") || undefined;
  const companyId = params.get("companyId") || params.get("focusId") || undefined;
  const agentPath = params.get("agentPath");
  const targetId = params.get("targetId") || undefined;
  const pathId = params.get("pathId") || undefined;

  // Strictly separate Structure depth (default 1) from Impact maxHops (default 3)
  const structureDepth: HopDepth = parseHopParam(params.get("depth"), 1);
  const impactMaxHops: HopDepth = parseHopParam(params.get("maxHops"), 3);

  const impactKind: "event" | "company" | "none" = eventId
    ? "event"
    : companyId
      ? "company"
      : "none";

  const [companySearch, setCompanySearch] = useState("");
  const [targetFilter, setTargetFilter] = useState("");
  const [hopFilter, setHopFilter] = useState<number | "ALL">("ALL");
  const [entityTypeFilter, setEntityTypeFilter] = useState<EntityType | "ALL">("ALL");
  const [relationshipFilter, setRelationshipFilter] = useState<string>("ALL");
  const [directionFilter, setDirectionFilter] = useState<StructureDirectionFilter>("ALL");
  const [localFind, setLocalFind] = useState("");
  const [relSort, setRelSort] = useState<{ key: RelSortKey; dir: "asc" | "desc" }>({
    key: "type",
    dir: "asc",
  });
  const [structureSelection, setStructureSelection] = useState<GraphSelection | null>(null);
  const [resetVersion, setResetVersion] = useState(0);
  const [replayState, setReplayState] = useState<{ key: string; stage: number | null }>({
    key: "",
    stage: null,
  });
  const [switchPromptOpen, setSwitchPromptOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [drawer, setDrawer] = useState<DrawerState>(null);

  // Brief state (session-only, never overwritten on refresh)
  const [briefJudgment, setBriefJudgment] = useState("Insufficient evidence");
  const [briefUnknowns, setBriefUnknowns] = useState("");
  const [briefNextCheck, setBriefNextCheck] = useState("");
  const [pinnedRefs, setPinnedRefs] = useState<string[]>([]);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "fallback">("idle");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const briefTextRef = useRef<HTMLTextAreaElement | null>(null);

  function pinReference(ref: string) {
    const trimmed = ref.trim();
    if (!trimmed) return;
    setPinnedRefs((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
  }

  async function handleCopyId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      setCopiedId(null);
    }
  }

  // Fingerprint tracking for Route changed · review again (stored in state for pure renders)
  const [savedFingerprint, setSavedFingerprint] = useState<{ key: string; fingerprint: string } | null>(null);

  const graphSectionRef = useRef<HTMLElement | null>(null);
  const tableSectionRef = useRef<HTMLElement | null>(null);

  // Queries
  const companies = useCompanies({ limit: 100, offset: 0, search: companySearch.trim() || undefined });
  const events = useEvents(50, 0);
  const eventDetail = useEvent(mode === "impact" ? eventId : undefined);
  const structure = useCompanyNetwork(mode === "structure" ? companyId : undefined, structureDepth);
  const eventImpact = useEventImpact(
    mode === "impact" && eventId ? eventId : undefined,
    impactMaxHops,
  );
  const companyImpact = useCompanyImpact(
    mode === "impact" && !eventId && companyId ? companyId : undefined,
    impactMaxHops,
  );

  const activeImpactQuery = impactKind === "event" ? eventImpact : companyImpact;
  const readyImpact = useMemo(() => {
    if (mode !== "impact" || !activeImpactQuery.data || activeImpactQuery.isError) return undefined;
    const expectedId = impactKind === "event" ? eventId : companyId;
    const expectedKind = impactKind === "event" ? "Event" : "Company";
    const data = activeImpactQuery.data;
    if (
      data.origin.id !== expectedId ||
      data.origin.kind !== expectedKind ||
      data.maxHops !== impactMaxHops
    ) {
      return undefined;
    }
    return data;
  }, [activeImpactQuery.data, activeImpactQuery.isError, companyId, eventId, impactKind, impactMaxHops, mode]);

  const impactCounts = useMemo(
    () => (readyImpact ? validateImpactCounts(readyImpact) : null),
    [readyImpact],
  );

  const impactProjectionResult = useMemo(() => {
    if (!readyImpact) return { projection: undefined, error: undefined };
    try {
      return { projection: projectImpact(readyImpact), error: undefined };
    } catch (err) {
      return {
        projection: undefined,
        error: err instanceof Error ? err.message : "Invalid impact topology.",
      };
    }
  }, [readyImpact]);

  const selectedTarget = useMemo(() => {
    if (!readyImpact || !targetId) return undefined;
    return readyImpact.targets.find(
      (t) => t.company.id === targetId && (!pathId || t.pathId === pathId),
    );
  }, [readyImpact, targetId, pathId]);

  const targetOnlyFallback = useMemo(() => {
    if (!readyImpact || !targetId || selectedTarget) return undefined;
    return readyImpact.targets.find((t) => t.company.id === targetId);
  }, [readyImpact, targetId, selectedTarget]);

  const selectedPath = useMemo(() => {
    if (!readyImpact || !selectedTarget) return undefined;
    return readyImpact.paths.find((p) => p.pathId === selectedTarget.pathId);
  }, [readyImpact, selectedTarget]);

  const selectedPathPartial = Boolean(
    selectedPath &&
      impactProjectionResult.projection?.partialPaths.has(selectedPath.pathId),
  );

  const pathMismatchMissing = Boolean(readyImpact && targetId && pathId && !selectedTarget);

  // E2 vs E3 origin mismatch check (Section 8.2 / Section 7 parity)
  const originMismatch = useMemo(() => {
    if (mode !== "impact" || impactKind !== "event") return false;
    if (!eventDetail.data || eventDetail.isError || eventDetail.data.eventId !== eventId) return false;
    if (!eventDetail.data.graphAssociations || !readyImpact || readyImpact.directCompanies === undefined) {
      return false;
    }
    const e2DirectIds = new Set(
      eventDetail.data.graphAssociations
        .filter((a) => a.linkage === "AFFECTS" && a.entity.type === "Company")
        .map((a) => a.entity.id),
    );
    const e3DirectIds = new Set(readyImpact.directCompanies.map((c) => c.id));
    if (e2DirectIds.size !== e3DirectIds.size) return true;
    for (const id of e2DirectIds) {
      if (!e3DirectIds.has(id)) return true;
    }
    return false;
  }, [eventDetail.data, eventDetail.isError, eventId, impactKind, mode, readyImpact]);

  const currentFingerprint = useMemo(
    () =>
      readyImpact && selectedPath
        ? impactRouteFingerprint(readyImpact, selectedPath)
        : null,
    [readyImpact, selectedPath],
  );

  const replayKey = `${mode}:${eventId ?? ""}:${companyId ?? ""}:${targetId ?? ""}:${impactMaxHops}`;
  const replayStage = replayState.key === replayKey ? replayState.stage : null;
  const setReplayStage = (updater: number | null | ((prev: number | null) => number | null)) => {
    setReplayState((prev) => {
      const current = prev.key === replayKey ? prev.stage : null;
      const next = typeof updater === "function" ? updater(current) : updater;
      return { key: replayKey, stage: next };
    });
  };

  const routeKey = selectedTarget ? `${readyImpact?.origin.kind}:${readyImpact?.origin.id}:${selectedTarget.company.id}:${impactMaxHops}` : "";
  const routeChanged = Boolean(
    currentFingerprint &&
      routeKey &&
      savedFingerprint &&
      savedFingerprint.key === routeKey &&
      savedFingerprint.fingerprint !== currentFingerprint,
  );

  // Capture initial fingerprint for a newly selected route key (no effect needed if handled on selection; guard when loaded)
  if (
    currentFingerprint &&
    routeKey &&
    (!savedFingerprint || savedFingerprint.key !== routeKey)
  ) {
    setSavedFingerprint({ key: routeKey, fingerprint: currentFingerprint });
  }

  // Filtered and sorted Impact targets
  const filteredTargets = useMemo(() => {
    if (!readyImpact) return [];
    const needle = targetFilter.trim().toLowerCase();
    const list = readyImpact.targets.filter((t) => {
      if (hopFilter !== "ALL" && t.hop !== hopFilter) return false;
      if (needle) {
        const hay = `${t.company.name} ${t.company.id}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    return sortImpactTargets(readyImpact, list);
  }, [readyImpact, targetFilter, hopFilter]);

  // Structure metadata options & sortable relationships
  const structureReady = useMemo(() => {
    if (
      mode !== "structure" ||
      !companyId ||
      !structure.data ||
      structure.isError ||
      structure.data.focus.id !== companyId ||
      structure.data.depth !== structureDepth
    ) {
      return undefined;
    }
    return structure.data;
  }, [companyId, mode, structure.data, structure.isError, structureDepth]);

  const entityTypes = useMemo(() => {
    const set = new Set<EntityType>();
    for (const n of structureReady?.nodes ?? []) set.add(n.entityType);
    return [...set].sort();
  }, [structureReady]);

  const relationshipTypes = useMemo(() => {
    const set = new Set<string>();
    for (const e of structureReady?.edges ?? []) set.add(e.type);
    return [...set].sort();
  }, [structureReady]);

  const nodeLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of structureReady?.nodes ?? []) map.set(n.id, n.label);
    return map;
  }, [structureReady]);

  const sortedStructureEdges = useMemo(() => {
    if (!structureReady) return [];
    const focusNode = structureReady.nodes.find(
      (n) => n.entityType === "Company" && n.entityId === structureReady.focus.id,
    );
    const focusId = focusNode?.id;
    const needle = localFind.trim().toLowerCase();

    const filtered = structureReady.edges.filter((edge) => {
      if (relationshipFilter !== "ALL" && edge.type !== relationshipFilter) return false;
      if (entityTypeFilter !== "ALL") {
        const src = structureReady.nodes.find((n) => n.id === edge.sourceId);
        const dst = structureReady.nodes.find((n) => n.id === edge.targetId);
        const srcOk = src?.entityType === entityTypeFilter || src?.id === focusId;
        const dstOk = dst?.entityType === entityTypeFilter || dst?.id === focusId;
        if (!srcOk || !dstOk) return false;
      }
      if (directionFilter === "INCOMING" && focusId && edge.targetId !== focusId) return false;
      if (directionFilter === "OUTGOING" && focusId && edge.sourceId !== focusId) return false;
      if (needle) {
        const sLabel = nodeLabelById.get(edge.sourceId) ?? edge.sourceId;
        const tLabel = nodeLabelById.get(edge.targetId) ?? edge.targetId;
        if (!`${sLabel} ${tLabel} ${edge.type} ${edge.id}`.toLowerCase().includes(needle)) {
          return false;
        }
      }
      return true;
    });

    const mult = relSort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const val = (e: GraphEdge) => {
        if (relSort.key === "source") return nodeLabelById.get(e.sourceId) ?? e.sourceId;
        if (relSort.key === "target") return nodeLabelById.get(e.targetId) ?? e.targetId;
        if (relSort.key === "availability") return e.evidence?.availability ?? "UNAVAILABLE";
        return e.type;
      };
      const cmp = val(a).localeCompare(val(b));
      return cmp !== 0 ? cmp * mult : a.id.localeCompare(b.id);
    });
  }, [
    structureReady,
    relationshipFilter,
    entityTypeFilter,
    directionFilter,
    localFind,
    nodeLabelById,
    relSort,
  ]);

  const localFindMatches = useMemo(() => {
    const needle = localFind.trim().toLowerCase();
    if (!needle || !structureReady) return [];
    return structureReady.nodes.filter((n) =>
      `${n.label} ${n.entityId} ${n.entityType}`.toLowerCase().includes(needle),
    );
  }, [localFind, structureReady]);

  // Clean URL builders (never mix Structure depth with Impact maxHops)
  const structureHref = (next: { companyId?: string; depth?: HopDepth; agentPath?: string | null }) =>
    liveHref("network", {
      mode: "structure",
      companyId: next.companyId ?? companyId,
      depth: next.depth ?? structureDepth,
      agentPath: next.agentPath === null ? undefined : (next.agentPath ?? undefined),
    });

  const impactHref = (next: {
    eventId?: string | null;
    companyId?: string | null;
    maxHops?: HopDepth;
    targetId?: string | null;
    pathId?: string | null;
  }) => {
    const eId = next.eventId === null ? undefined : (next.eventId ?? eventId);
    const cId = eId ? undefined : next.companyId === null ? undefined : (next.companyId ?? companyId);
    return liveHref("network", {
      mode: "impact",
      eventId: eId,
      companyId: cId,
      maxHops: next.maxHops ?? impactMaxHops,
      targetId: next.targetId === null ? undefined : (next.targetId ?? undefined),
      pathId: next.pathId === null ? undefined : (next.pathId ?? undefined),
    });
  };

  function handleModeSwitch(nextMode: "structure" | "impact") {
    if (nextMode === mode) return;
    setStructureSelection(null);
    setSwitchPromptOpen(false);
    if (nextMode === "structure") {
      if (mode === "impact" && eventId) {
        // Section 8.1: prompt canonical company choice (selected target first, then direct companies)
        const candidates = [
          ...(selectedTarget ? [selectedTarget.company] : []),
          ...(readyImpact?.directCompanies ?? []),
        ].filter((c, i, arr) => arr.findIndex((x) => x.id === c.id) === i);
        if (candidates.length > 0) {
          setSwitchPromptOpen(true);
          return;
        }
      }
      navigateHash(structureHref({ companyId, depth: 1, agentPath: null }));
    } else {
      navigateHash(
        impactHref({
          eventId: eventId ?? null,
          companyId: eventId ? null : companyId ?? null,
          maxHops: impactMaxHops,
          targetId: null,
          pathId: null,
        }),
      );
    }
  }

  function handleSelectTarget(nextTargetId: string, nextPathId: string) {
    if (!nextTargetId) {
      navigateHash(impactHref({ targetId: null, pathId: null }), true);
      return;
    }
    setSavedFingerprint(null);
    navigateHash(impactHref({ targetId: nextTargetId, pathId: nextPathId || null }), true);
  }

  function handleAcknowledgeRouteChange() {
    if (currentFingerprint && routeKey) {
      setSavedFingerprint({ key: routeKey, fingerprint: currentFingerprint });
      setResetVersion((v) => v + 1);
    }
  }

  const eventRecord =
    eventDetail.data?.eventId === eventId
      ? eventDetail.data
      : events.data?.events.find((e) => e.eventId === eventId) ?? null;

  const eventSeverity = eventRecord?.severity ?? readyImpact?.severity;
  const sourceAccess = eventRecord
    ? getSourceAccess(eventRecord.sourceUrl, eventRecord.sourceUrlState)
    : null;

  const switchCandidates = useMemo(() => {
    const out: Array<{ id: string; name: string; role: string }> = [];
    if (selectedTarget) {
      out.push({ id: selectedTarget.company.id, name: selectedTarget.company.name, role: "Selected target" });
    }
    for (const c of readyImpact?.directCompanies ?? []) {
      if (!out.some((x) => x.id === c.id)) {
        out.push({ id: c.id, name: c.name, role: "Direct company (H0)" });
      }
    }
    return out;
  }, [selectedTarget, readyImpact]);

  const maxStep = selectedTarget?.hop ?? 0;
  const stepAnnouncement =
    replayStage === null
      ? selectedTarget
        ? `Showing final result (H${maxStep})`
        : ""
      : `Model step H${replayStage} of H${maxStep}`;

  const briefText = useMemo(
    () =>
      buildNetworkBriefText({
        mode,
        event: impactKind === "event" ? eventRecord : null,
        analysis: readyImpact ?? null,
        selectedTarget: selectedTarget ?? null,
        selectedPath: selectedPath ?? null,
        companyId,
        companyName: structureReady?.focus.name,
        depth: structureDepth,
        maxHops: impactMaxHops,
        readTimeUtc:
          mode === "impact"
            ? formatReadTime(activeImpactQuery.dataUpdatedAt)
            : formatReadTime(structure.dataUpdatedAt),
        routeChanged,
        judgment: briefJudgment,
        unknowns: briefUnknowns,
        nextCheck: briefNextCheck,
        pinnedRefs,
      }),
    [
      activeImpactQuery.dataUpdatedAt,
      briefJudgment,
      briefNextCheck,
      briefUnknowns,
      companyId,
      eventRecord,
      impactKind,
      impactMaxHops,
      mode,
      pinnedRefs,
      readyImpact,
      routeChanged,
      selectedPath,
      selectedTarget,
      structure.dataUpdatedAt,
      structureDepth,
      structureReady?.focus.name,
    ],
  );

  async function handleCopyBrief() {
    try {
      await navigator.clipboard.writeText(briefText);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("fallback");
      setTimeout(() => {
        briefTextRef.current?.focus();
        briefTextRef.current?.select();
      }, 0);
    }
  }

  function toggleRelSort(key: RelSortKey) {
    setRelSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" },
    );
  }

  const sortIcon = (key: RelSortKey) =>
    relSort.key === key ? (
      relSort.dir === "asc" ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />
    ) : null;

  const activeOriginLabel =
    mode === "structure"
      ? structureReady?.focus.name ?? companyId ?? "None"
      : impactKind === "event"
        ? eventRecord
          ? `${formatEventType(eventRecord.eventType)} · ${eventId}`
          : eventId ?? "None"
        : impactKind === "company"
          ? `${readyImpact?.origin.name ?? companyId} (Company reach)`
          : "None";

  const activeReadTime =
    mode === "structure"
      ? formatReadTime(structure.dataUpdatedAt)
      : formatReadTime(activeImpactQuery.dataUpdatedAt);

  const selectedEdgeStructure =
    structureSelection?.kind === "edge"
      ? structureReady?.edges.find((e) => e.id === structureSelection.id)
      : undefined;
  const selectedNodeStructure =
    structureSelection?.kind === "node"
      ? structureReady?.nodes.find((n) => n.id === structureSelection.id)
      : undefined;

  const activeStructureFilterCount =
    (entityTypeFilter !== "ALL" ? 1 : 0) +
    (relationshipFilter !== "ALL" ? 1 : 0) +
    (directionFilter !== "ALL" ? 1 : 0) +
    (localFind.trim() ? 1 : 0);

  return (
    <LiveWorkspace active="network" compactContainer>
      {/* Primary Controls Bar (Section 8.1) */}
      <div className="nw3-controls" aria-label="Network controls">
        <div className="nw3-seg-group" role="group" aria-label="Graph mode">
          <button
            type="button"
            className="nw3-seg-btn"
            aria-pressed={mode === "structure"}
            onClick={() => handleModeSwitch("structure")}
          >
            <Network size={14} aria-hidden="true" />
            Structure
          </button>
          <button
            type="button"
            className="nw3-seg-btn"
            aria-pressed={mode === "impact"}
            onClick={() => handleModeSwitch("impact")}
          >
            <GitBranch size={14} aria-hidden="true" />
            Impact
          </button>
        </div>

        <div className="nw3-field">
          <label htmlFor="nw3-company-search" className="nw3-sr-only">
            Search companies
          </label>
          <input
            id="nw3-company-search"
            type="search"
            value={companySearch}
            onChange={(e) => setCompanySearch(e.target.value)}
            placeholder="Search companies…"
          />
        </div>

        <div className="nw3-field nw3-field-wide">
          <label htmlFor="nw3-company-select" className="nw3-sr-only">
            {mode === "impact" ? "Company reach origin" : "Focus company"}
          </label>
          <select
            id="nw3-company-select"
            value={mode === "impact" && eventId ? "" : companyId ?? ""}
            onChange={(e) => {
              const next = e.target.value || undefined;
              setStructureSelection(null);
              if (mode === "structure") {
                navigateHash(structureHref({ companyId: next, depth: structureDepth, agentPath: null }));
              } else {
                navigateHash(
                  impactHref({ eventId: null, companyId: next ?? null, targetId: null, pathId: null }),
                );
              }
            }}
          >
            <option value="">{mode === "impact" ? "Company reach…" : "Select company…"}</option>
            {companyId &&
              !(mode === "impact" && eventId) &&
              !companies.data?.companies.some((c) => c.companyId === companyId) && (
                <option value={companyId}>{companyId} (deep link)</option>
              )}
            {companies.data?.companies.map((c) => (
              <option key={c.companyId} value={c.companyId}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {mode === "impact" && (
          <div className="nw3-field nw3-field-wide">
            <label htmlFor="nw3-event-select" className="nw3-sr-only">
              Event Impact origin
            </label>
            <select
              id="nw3-event-select"
              value={eventId ?? ""}
              onChange={(e) => {
                const next = e.target.value || undefined;
                setSavedFingerprint(null);
                navigateHash(
                  impactHref({
                    eventId: next ?? null,
                    companyId: null,
                    targetId: null,
                    pathId: null,
                  }),
                );
              }}
            >
              <option value="">Select event…</option>
              {eventId && !events.data?.events.some((e) => e.eventId === eventId) && (
                <option value={eventId}>
                  {eventRecord ? `${formatEventType(eventRecord.eventType)} · ` : ""}
                  {eventId} (off-page)
                </option>
              )}
              {events.data?.events.map((e) => (
                <option key={e.eventId} value={e.eventId}>
                  {formatEventType(e.eventType)} · {e.eventId.slice(0, 12)}
                </option>
              ))}
            </select>
          </div>
        )}

        {mode === "structure" ? (
          <div className="nw3-inline-field">
            <span id="nw3-depth-label" className="nw3-inline-label">
              Depth
            </span>
            <div className="nw3-seg-group nw3-hop-seg" role="group" aria-labelledby="nw3-depth-label">
              {([1, 2, 3] as HopDepth[]).map((n) => (
                <button
                  key={n}
                  type="button"
                  className="nw3-seg-btn ov-num"
                  aria-pressed={structureDepth === n}
                  onClick={() =>
                    navigateHash(
                      structureHref({
                        companyId,
                        depth: n,
                        agentPath: null,
                      }),
                    )
                  }
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="nw3-inline-field">
            <span id="nw3-hops-label" className="nw3-inline-label" title="Maximum supply hops">
              Hops
            </span>
            <div className="nw3-seg-group nw3-hop-seg" role="group" aria-label="Maximum supply hops">
              {([1, 2, 3] as HopDepth[]).map((n) => (
                <button
                  key={n}
                  type="button"
                  className="nw3-seg-btn ov-num"
                  aria-pressed={impactMaxHops === n}
                  onClick={() => {
                    setSavedFingerprint(null);
                    navigateHash(
                      impactHref({
                        maxHops: n,
                        targetId: null,
                        pathId: null,
                      }),
                    );
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="nw3-controls-right">
          {mode === "impact" && (
            <a className="ov-btn" href={liveEventsHref(eventId)} title="Browse all Events">
              Events
            </a>
          )}
          <button
            type="button"
            className="ov-btn"
            onClick={() => {
              setCopyStatus("idle");
              setDrawer({ kind: "brief" });
            }}
            title="Draft local analyst brief"
          >
            <FileText size={13} aria-hidden="true" />
            Brief
          </button>
          <button
            type="button"
            className="ov-btn"
            onClick={() => setResetVersion((v) => v + 1)}
            title="Fit and reset graph camera without clearing scope"
          >
            <Maximize2 size={13} aria-hidden="true" />
            Reset view
          </button>
        </div>
      </div>

      {/* Explicit company prompt when switching from Event Impact -> Structure */}
      {switchPromptOpen && (
        <div className="nw3-switch-prompt" role="region" aria-label="Choose company for Structure mode">
          <span>
            <strong>Choose a company to open Structure mode (Depth 1):</strong>
          </span>
          <div className="nw3-switch-choices">
            {switchCandidates.map((c) => (
              <button
                key={c.id}
                type="button"
                className="ov-btn ov-btn-primary"
                onClick={() => {
                  setSwitchPromptOpen(false);
                  navigateHash(structureHref({ companyId: c.id, depth: 1, agentPath: null }));
                }}
              >
                {c.name} ({c.role})
              </button>
            ))}
            <button
              type="button"
              className="ov-btn"
              onClick={() => setSwitchPromptOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {companies.isError && <QueryState pending={false} error={companies.error} />}

      {/* Event Source Header + H0 Strip inside Event Impact Mode (Section 8.2) */}
      {mode === "impact" && impactKind === "event" && eventId && (
        <section className="nw3-source-header" aria-label="Event source summary">
          <div className="nw3-source-top">
            <div className="nw3-source-title">
              <span className="nw3-evidence-tag" data-kind="reported">
                Reported
              </span>
              <h2>
                {eventRecord ? formatEventType(eventRecord.eventType) : "Event"} ·{" "}
                <span className="nw3-mono">{eventId}</span>
              </h2>
              {eventSeverity && (
                <span className="ov-badge" data-tone={riskBandTone(eventSeverity)}>
                  Severity: {eventSeverity}
                </span>
              )}
            </div>
            <div className="nw3-graph-actions">
              {sourceAccess?.href ? (
                <a
                  className="ov-btn"
                  href={sourceAccess.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open source <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              ) : sourceAccess ? (
                <span className="ov-badge" data-tone="none">
                  {sourceAccess.label}
                </span>
              ) : null}
              <a className="ov-btn" href={liveEventsHref(eventId)}>
                Open event
              </a>
              <button
                type="button"
                className="ov-btn"
                onClick={() => setDrawer({ kind: "event" })}
              >
                Inspect evidence
              </button>
            </div>
          </div>

          <p className="nw3-source-desc">
            {eventRecord?.description?.trim()
              ? eventRecord.description
              : eventDetail.isPending
                ? "Loading recorded description…"
                : "No recorded description returned."}
          </p>

          <div className="nw3-source-meta">
            <span>Publisher: {eventRecord?.source || "Unknown"}</span>
            <span>Recorded: {formatUtcTimestamp(eventRecord?.timestamp)}</span>
            {eventRecord?.confidence !== undefined && (
              <span>Confidence: {eventRecord.confidence.toFixed(2)} (task unconfirmed)</span>
            )}
          </div>

          {/* Direct H0 Companies Strip */}
          {readyImpact && impactCounts && (
            <div className="nw3-h0-strip" aria-label="Direct H0 companies">
              <strong>H0 direct companies:</strong>
              {impactCounts.directState === "missing" ? (
                <span>Not returned in E3 response</span>
              ) : impactCounts.directState === "empty" ? (
                <span>No direct company returned · check associations in Events</span>
              ) : (
                readyImpact.directCompanies!.map((c) => (
                  <a
                    key={c.id}
                    className="ov-badge"
                    data-tone="low"
                    href={liveCompanyHref(c.id)}
                  >
                    {c.name}
                  </a>
                ))
              )}
            </div>
          )}
        </section>
      )}

      {/* Validation / Route Changed / Inconsistent alerts */}
      {mode === "impact" && impactCounts && !impactCounts.valid && (
        <div className="nw3-error-banner" role="alert">
          <span>
            <AlertTriangle size={14} aria-hidden="true" /> <strong>Count discrepancy:</strong>{" "}
            {impactCounts.reason}
          </span>
        </div>
      )}
      {mode === "impact" && originMismatch && (
        <div className="nw3-error-banner" role="alert">
          <span>
            <AlertTriangle size={14} aria-hidden="true" />{" "}
            <strong>Origin mismatch · refresh evidence.</strong> E2 direct AFFECTS companies and
            E3 blast radius origins disagree. Highlight paused pending review.
          </span>
          <button
            type="button"
            className="ov-btn"
            onClick={() => {
              void eventDetail.refetch();
              void activeImpactQuery.refetch();
            }}
          >
            Refresh evidence
          </button>
        </div>
      )}
      {mode === "impact" && routeChanged && (
        <div className="nw3-warning-banner" role="alert">
          <span>
            <strong>Route changed · review again.</strong> Ordered nodes, directed edges, or
            weights differ from the previous selection. Highlight paused until reviewed.
          </span>
          <button type="button" className="ov-btn" onClick={handleAcknowledgeRouteChange}>
            Acknowledge current route
          </button>
        </div>
      )}
      {mode === "impact" && pathMismatchMissing && (
        <div className="nw3-warning-banner" role="status">
          <span>
            Requested exact path ID no longer matches returned routes.{" "}
            {targetOnlyFallback
              ? "Review current route for this target below."
              : "Target is outside current scope."}
          </span>
          {targetOnlyFallback && (
            <button
              type="button"
              className="ov-btn"
              onClick={() =>
                handleSelectTarget(targetOnlyFallback.company.id, targetOnlyFallback.pathId)
              }
            >
              Review current route
            </button>
          )}
        </div>
      )}

      {/* Desktop 8/4 Main Split */}
      <div className="nw3-main-grid">
        <section
          ref={graphSectionRef}
          className="nw3-graph-panel"
          aria-label="Live network graph"
        >
          <div className="nw3-graph-head">
            <h2>
              {mode === "structure"
                ? `Structure · ${structureReady?.focus.name ?? "Select company"} (Depth ${structureDepth})`
                : impactKind === "company"
                  ? `Company reach · ${readyImpact?.origin.name ?? companyId} (Max H${impactMaxHops})`
                  : `Event Impact · Max H${impactMaxHops}`}
            </h2>
            <div className="nw3-graph-actions">
              {mode === "structure" && companyId && (
                <>
                  <button
                    type="button"
                    className="ov-btn"
                    disabled={structureDepth <= 1}
                    onClick={() =>
                      navigateHash(
                        structureHref({
                          companyId,
                          depth: Math.max(1, structureDepth - 1) as HopDepth,
                          agentPath: null,
                        }),
                      )
                    }
                  >
                    Collapse
                  </button>
                  <button
                    type="button"
                    className="ov-btn"
                    disabled={structureDepth >= 3}
                    onClick={() =>
                      navigateHash(
                        structureHref({
                          companyId,
                          depth: Math.min(3, structureDepth + 1) as HopDepth,
                          agentPath: null,
                        }),
                      )
                    }
                  >
                    Expand
                  </button>
                </>
              )}
              {mode === "structure" && structureReady && (
                <button
                  type="button"
                  className="ov-btn nw3-filter-toggle"
                  aria-expanded={filtersOpen}
                  aria-controls="nw3-structure-filters"
                  data-active={activeStructureFilterCount > 0 ? "true" : undefined}
                  onClick={() => setFiltersOpen((v) => !v)}
                >
                  <SlidersHorizontal size={13} aria-hidden="true" />
                  Filters{activeStructureFilterCount > 0 ? ` (${activeStructureFilterCount})` : ""}
                </button>
              )}
              <button
                type="button"
                className="ov-btn"
                onClick={() => setResetVersion((v) => v + 1)}
              >
                <Focus size={13} aria-hidden="true" />
                Fit selection
              </button>
              <button
                type="button"
                className="nw3-skip-link"
                onClick={() => tableSectionRef.current?.scrollIntoView({ behavior: "smooth" })}
              >
                Jump to table
              </button>
            </div>
          </div>

          {/* Collapsible Structure Filter Strip (Section 8.3) */}
          {mode === "structure" && structureReady && filtersOpen && (
            <div
              id="nw3-structure-filters"
              className="nw3-filter-strip"
              aria-label="Structure graph filters"
            >
              <div className="nw3-field">
                <label htmlFor="nw3-filter-entity">Node type</label>
                <select
                  id="nw3-filter-entity"
                  value={entityTypeFilter}
                  onChange={(e) => setEntityTypeFilter(e.target.value as EntityType | "ALL")}
                >
                  <option value="ALL">All types</option>
                  {entityTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="nw3-field">
                <label htmlFor="nw3-filter-rel">Relationship</label>
                <select
                  id="nw3-filter-rel"
                  value={relationshipFilter}
                  onChange={(e) => setRelationshipFilter(e.target.value)}
                >
                  <option value="ALL">All relationships</option>
                  {relationshipTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="nw3-field">
                <label htmlFor="nw3-filter-dir" title="Direct links at focus only">
                  Direction at focus
                </label>
                <select
                  id="nw3-filter-dir"
                  aria-label="Direction (direct links at focus only)"
                  value={directionFilter}
                  onChange={(e) => setDirectionFilter(e.target.value as StructureDirectionFilter)}
                >
                  <option value="ALL">All returned</option>
                  <option value="INCOMING">Incoming to focus</option>
                  <option value="OUTGOING">Outgoing from focus</option>
                </select>
              </div>
              <div className="nw3-field">
                <label htmlFor="nw3-local-find">Local find</label>
                <input
                  id="nw3-local-find"
                  type="search"
                  value={localFind}
                  onChange={(e) => setLocalFind(e.target.value)}
                  placeholder="Find node or edge"
                />
              </div>
              <button
                type="button"
                className="ov-btn"
                onClick={() => {
                  setEntityTypeFilter("ALL");
                  setRelationshipFilter("ALL");
                  setDirectionFilter("ALL");
                  setLocalFind("");
                }}
              >
                <RotateCcw size={13} aria-hidden="true" />
                Reset filters
              </button>
              {directionFilter !== "ALL" && (
                <p className="nw3-dir-note" role="status">
                  Direct links at focus only.
                </p>
              )}
            </div>
          )}

          {/* Graph Canvas Area */}
          {mode === "structure" ? (
            !companyId ? (
              <QueryState
                pending={false}
                empty="Choose a company above to inspect its recorded neighborhood."
              />
            ) : structure.isPending || structure.isError ? (
              <QueryState pending={structure.isPending} error={structure.error} />
            ) : structureReady ? (
              <LiveStructureGraph
                key={`${companyId}:${structureDepth}`}
                data={structureReady}
                agentPath={agentPath}
                entityTypeFilter={entityTypeFilter}
                relationshipFilter={relationshipFilter}
                directionFilter={directionFilter}
                selection={structureSelection}
                onSelectionChange={setStructureSelection}
                resetVersion={resetVersion}
                stale={structure.isFetching && !structure.isPending}
                hideEmbeddedRecords
                onRevealFilters={() => {
                  setEntityTypeFilter("ALL");
                  setRelationshipFilter("ALL");
                  setDirectionFilter("ALL");
                  setLocalFind("");
                }}
              />
            ) : (
              <QueryState
                pending={false}
                error={new Error("Returned neighborhood scope mismatch.")}
              />
            )
          ) : impactKind === "none" ? (
            <QueryState
              pending={false}
              empty="Choose an Event Impact origin or a Company reach origin above."
            />
          ) : activeImpactQuery.isPending || activeImpactQuery.isError ? (
            <QueryState
              pending={activeImpactQuery.isPending}
              error={activeImpactQuery.error}
            />
          ) : readyImpact && impactProjectionResult.error ? (
            <QueryState
              pending={false}
              error={new Error(`Path inconsistent · ${impactProjectionResult.error}`)}
            />
          ) : readyImpact ? (
            <>
              <LiveImpactGraph
                data={readyImpact}
                targetId={selectedTarget?.company.id}
                pathId={selectedTarget?.pathId}
                onTarget={handleSelectTarget}
                visibleTargets={filteredTargets}
                replayStage={replayStage}
                resetVersion={resetVersion}
                stale={activeImpactQuery.isFetching && !activeImpactQuery.isPending}
                suppressHighlight={routeChanged || pathMismatchMissing || originMismatch}
                maxNodes={NETWORK_MAX_NODES}
                maxEdges={NETWORK_MAX_EDGES}
                hideEmbeddedGrid
              />

              {/* Model Steps Bar (Section 8.2.5) */}
              {selectedTarget && !selectedPathPartial && !routeChanged && (
                <div className="nw3-steps-bar" aria-label="Model step replay controls">
                  <span className="nw3-steps-label">Model steps:</span>
                  <button
                    type="button"
                    className="nw3-chip"
                    disabled={replayStage === 0}
                    onClick={() =>
                      setReplayStage((s) => (s === null ? Math.max(0, maxStep - 1) : Math.max(0, s - 1)))
                    }
                  >
                    <ChevronLeft size={13} aria-hidden="true" />
                    Previous
                  </button>
                  {Array.from({ length: maxStep + 1 }, (_, h) => (
                    <button
                      key={h}
                      type="button"
                      className="nw3-chip"
                      aria-pressed={replayStage === h}
                      onClick={() => setReplayStage(h)}
                    >
                      H{h}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="nw3-chip"
                    disabled={replayStage === null || replayStage >= maxStep}
                    onClick={() =>
                      setReplayStage((s) => {
                        if (s === null) return null;
                        return s + 1 >= maxStep ? null : s + 1;
                      })
                    }
                  >
                    Next
                    <ChevronRight size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="nw3-chip"
                    aria-pressed={replayStage === null}
                    onClick={() => setReplayStage(null)}
                  >
                    Show final result
                  </button>
                  <span className="nw3-sr-only" aria-live="polite">
                    {stepAnnouncement}
                  </span>
                </div>
              )}
            </>
          ) : (
            <QueryState pending={false} error={new Error("Returned impact scope mismatch.")} />
          )}
        </section>

        {/* Right 4-Col Side Panel: Targets (Impact) OR Selected Relationship/Node (Structure) */}
        <aside
          className="nw3-side-panel"
          aria-label={mode === "impact" ? "Impact targets" : "Selected relationship"}
        >
          {mode === "impact" ? (
            <>
              <div className="nw3-side-head">
                <h2>Targets</h2>
                <span className="ov-num" style={{ fontSize: 12, color: "var(--ov-muted)" }}>
                  {filteredTargets.length} shown / {readyImpact?.targets.length ?? 0} returned
                </span>
              </div>

              {readyImpact && (
                <div className="nw3-side-filters">
                  <input
                    type="search"
                    aria-label="Filter returned targets"
                    placeholder="Filter returned targets by name or ID"
                    value={targetFilter}
                    onChange={(e) => setTargetFilter(e.target.value)}
                  />
                  <div className="nw3-hop-chips" role="group" aria-label="Filter by hop">
                    <button
                      type="button"
                      className="nw3-chip"
                      aria-pressed={hopFilter === "ALL"}
                      onClick={() => setHopFilter("ALL")}
                    >
                      All ({readyImpact.targets.length})
                    </button>
                    {impactCounts?.buckets.map((b) => (
                      <button
                        key={b.hop}
                        type="button"
                        className="nw3-chip"
                        aria-pressed={hopFilter === b.hop}
                        onClick={() => setHopFilter(b.hop)}
                      >
                        H{b.hop} ({b.returned})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="nw3-side-body">
                {!readyImpact ? (
                  <p className="rw-note" style={{ padding: 14 }}>
                    Select an origin to inspect returned targets.
                  </p>
                ) : readyImpact.targets.length === 0 ? (
                  <p className="rw-note" style={{ padding: 14 }}>
                    {impactKind === "event"
                      ? impactCounts?.directState === "empty"
                        ? "No direct company returned · check associations."
                        : `No company returned through H${impactMaxHops}.`
                      : `No company reached through H${impactMaxHops}.`}
                  </p>
                ) : filteredTargets.length === 0 ? (
                  <p className="rw-note" style={{ padding: 14 }}>
                    No matching visible rows for this filter.
                  </p>
                ) : (
                  <ul className="nw3-target-list">
                    {filteredTargets.map((t) => {
                      const p = readyImpact.paths.find((x) => x.pathId === t.pathId);
                      const isSel = selectedTarget?.pathId === t.pathId;
                      return (
                        <li
                          key={`${t.company.id}:${t.pathId}`}
                          className="nw3-target-row"
                          data-selected={isSel ? "true" : undefined}
                          onClick={() => handleSelectTarget(t.company.id, t.pathId)}
                        >
                          <div className="nw3-target-row-top">
                            <button
                              type="button"
                              className="nw3-target-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectTarget(t.company.id, t.pathId);
                              }}
                            >
                              {t.company.name}
                            </button>
                            <span className="ov-badge" data-tone={t.hop === 0 ? "low" : "none"}>
                              H{t.hop}
                            </span>
                          </div>
                          <div className="nw3-target-meta">
                            <span className="ov-num">
                              {readyImpact.metricType === "PROPAGATED_RISK"
                                ? `Contribution ${formatScore(t.propagatedRisk)}`
                                : `Factor ${formatScore(t.transmissionFactor)}×`}
                            </span>
                            {readyImpact.metricType === "PROPAGATED_RISK" && t.riskLevel && (
                              <span>{riskBandLabel(t.riskLevel)}</span>
                            )}
                            <span>{pathWeightCaveat(p, t.hop)}</span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="nw3-side-head">
                <h2>Selected record</h2>
                {structureSelection && (
                  <button
                    type="button"
                    className="ov-btn"
                    onClick={() => setStructureSelection(null)}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="nw3-side-body" style={{ padding: 14 }}>
                {selectedEdgeStructure ? (
                  <>
                    <span className="nw3-evidence-tag" data-kind="graph">
                      Graph record
                    </span>
                    <h3 style={{ margin: "8px 0 4px" }}>{selectedEdgeStructure.type}</h3>
                    <p className="rw-note">
                      {nodeLabelById.get(selectedEdgeStructure.sourceId) ?? selectedEdgeStructure.sourceId}{" "}
                      →{" "}
                      {nodeLabelById.get(selectedEdgeStructure.targetId) ?? selectedEdgeStructure.targetId}
                    </p>
                    <dl className="rw-meta">
                      <div>
                        <dt>Metadata</dt>
                        <dd>{selectedEdgeStructure.evidence?.availability ?? "UNAVAILABLE"}</dd>
                      </div>
                      <div>
                        <dt>Weight</dt>
                        <dd>
                          {selectedEdgeStructure.weight !== undefined
                            ? formatScore(selectedEdgeStructure.weight)
                            : "Not returned"}
                        </dd>
                      </div>
                      <div>
                        <dt>Weight source</dt>
                        <dd>{formatWeightSource(selectedEdgeStructure.weightSource)}</dd>
                      </div>
                      <div>
                        <dt>Confidence</dt>
                        <dd>
                          {selectedEdgeStructure.confidence !== undefined
                            ? selectedEdgeStructure.confidence.toFixed(2)
                            : "Unavailable"}
                        </dd>
                      </div>
                    </dl>
                    <button
                      type="button"
                      className="ov-btn ov-btn-primary"
                      onClick={() =>
                        setDrawer({
                          kind: "edge-structure",
                          edge: selectedEdgeStructure,
                          sourceName:
                            nodeLabelById.get(selectedEdgeStructure.sourceId) ??
                            selectedEdgeStructure.sourceId,
                          targetName:
                            nodeLabelById.get(selectedEdgeStructure.targetId) ??
                            selectedEdgeStructure.targetId,
                        })
                      }
                    >
                      Inspect evidence
                    </button>
                  </>
                ) : selectedNodeStructure ? (
                  <>
                    <span className="nw3-evidence-tag" data-kind="graph">
                      {selectedNodeStructure.entityType}
                    </span>
                    <h3 style={{ margin: "8px 0 4px" }}>{selectedNodeStructure.label}</h3>
                    <p className="nw3-mono rw-note">{selectedNodeStructure.entityId}</p>
                    <div className="rw-actions">
                      {selectedNodeStructure.entityType === "Company" && (
                        <>
                          <button
                            type="button"
                            className="ov-btn ov-btn-primary"
                            onClick={() =>
                              navigateHash(
                                structureHref({
                                  companyId: selectedNodeStructure.entityId,
                                  depth: 1,
                                  agentPath: null,
                                }),
                              )
                            }
                          >
                            Refocus company
                          </button>
                          <a className="ov-btn" href={liveCompanyHref(selectedNodeStructure.entityId)}>
                            Company profile
                          </a>
                          <a
                            className="ov-btn"
                            href={liveHref("network", {
                              mode: "impact",
                              companyId: selectedNodeStructure.entityId,
                              maxHops: 3,
                            })}
                          >
                            Company reach
                          </a>
                        </>
                      )}
                      <button
                        type="button"
                        className="ov-btn"
                        onClick={() =>
                          setDrawer({ kind: "node-structure", node: selectedNodeStructure })
                        }
                      >
                        Inspect evidence
                      </button>
                    </div>
                  </>
                ) : localFindMatches.length > 0 ? (
                  <>
                    <p className="rw-note">{localFindMatches.length} node match(es) in returned graph:</p>
                    <ul className="rw-list">
                      {localFindMatches.map((n) => (
                        <li key={n.id}>
                          <button
                            type="button"
                            className="nw3-target-btn"
                            onClick={() => setStructureSelection({ kind: "node", id: n.id })}
                          >
                            {n.label}
                          </button>
                          <span>{n.entityType}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="rw-note">
                    Select any node or directed arrow in the graph or Relationships table below.
                    <br />
                    <br />
                    <em>DEPENDS_ON</em> edges appear here as context without transmitting modeled
                    supply exposure.
                  </p>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Full-Width Bottom Table: Ordered Path (Impact) OR Relationships (Structure) */}
      <section
        ref={tableSectionRef}
        className="nw3-table-panel"
        aria-label={mode === "impact" ? "Ordered path and calculation" : "Recorded relationships"}
      >
        <div className="nw3-table-head">
          <h2>{mode === "impact" ? "Ordered path" : "Relationships"}</h2>
          <div className="nw3-graph-actions">
            <button
              type="button"
              className="nw3-skip-link"
              onClick={() => graphSectionRef.current?.scrollIntoView({ behavior: "smooth" })}
            >
              Back to graph
            </button>
            {mode === "impact" && selectedTarget && (
              <>
                <a className="ov-btn" href={liveCompanyHref(selectedTarget.company.id)}>
                  Open target company
                </a>
                <a
                  className="ov-btn"
                  href={liveHref("risk-analysis", {
                    lens: "exposure",
                    companyId: selectedTarget.company.id,
                    maxHops: impactMaxHops,
                  })}
                >
                  Assess exposure
                </a>
                {impactKind === "event" && eventId && (
                  <a className="ov-btn" href={liveEventsHref(eventId)}>
                    Inspect event
                  </a>
                )}
                <button
                  type="button"
                  className="ov-btn"
                  onClick={() =>
                    pinReference(
                      `Route ${readyImpact?.origin.kind ?? ""}:${readyImpact?.origin.id ?? ""} → ${selectedTarget.company.id} (H${selectedTarget.hop})`,
                    )
                  }
                >
                  Add reference
                </button>
              </>
            )}
          </div>
        </div>

        {mode === "impact" ? (
          !readyImpact ? (
            <p className="rw-note" style={{ padding: 14 }}>
              Select an origin to view its ordered propagation path.
            </p>
          ) : !selectedTarget ? (
            <p className="rw-note" style={{ padding: 14 }}>
              {impactKind === "event" && impactCounts?.directState !== "empty" && impactCounts?.downstreamCount === 0
                ? `Direct only · no downstream target returned through H${impactMaxHops}.`
                : "Select a target from the Targets panel or graph to inspect its step-by-step path."}
            </p>
          ) : (
            <>
              {/* Indeterminate Unknown Severity Lead */}
              {impactKind === "event" && eventSeverity === "unknown" && (
                <div className="nw3-warning-banner" role="status">
                  <strong>Severity unknown · exposure indeterminate.</strong> Calculation maps
                  unknown severity to 0; preserve the route evidence separately.
                </div>
              )}

              {/* Calculation Box (Computed evidence class) */}
              <div className="nw3-calc-box" aria-label="Path calculation breakdown">
                <span className="nw3-evidence-tag" data-kind="computed">
                  Computed
                </span>{" "}
                <strong>
                  {selectedTarget.company.name} · H{selectedTarget.hop} (max H{impactMaxHops})
                </strong>
                {selectedTarget.hop === 0 ? (
                  <p style={{ margin: "6px 0 0" }}>Direct association · 0 supply edges required.</p>
                ) : (
                  <div className="nw3-calc-grid">
                    {impactKind === "event" && (
                      <div className="nw3-calc-cell">
                        <span>Initial input</span>
                        <strong className="ov-num">
                          {formatScore(selectedPath?.trace.initialRisk)}
                        </strong>
                      </div>
                    )}
                    <div className="nw3-calc-cell">
                      <span>Path dependency</span>
                      <strong className="ov-num">
                        {formatScore(selectedPath?.trace.combinedPathDependency)}
                      </strong>
                    </div>
                    <div className="nw3-calc-cell">
                      <span>Distance decay</span>
                      <strong className="ov-num">
                        {formatScore(selectedPath?.trace.distanceDecay)}
                      </strong>
                    </div>
                    <div className="nw3-calc-cell">
                      <span>
                        {impactKind === "event" ? "Event contribution" : "Transmission factor"}
                      </span>
                      <strong className="ov-num">
                        {impactKind === "event"
                          ? formatScore(selectedTarget.propagatedRisk)
                          : `${formatScore(selectedTarget.transmissionFactor)}×`}
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              {selectedTarget.hop === 0 ? (
                <p className="rw-note" style={{ padding: "0 14px 14px" }}>
                  Origin sequence:{" "}
                  <strong>{selectedPath?.nodes.map((n) => n.name).join(" → ") ?? selectedTarget.company.name}</strong>
                </p>
              ) : selectedPathPartial || !selectedPath?.edges?.length ? (
                <div className="nw3-warning-banner" role="status">
                  <span>
                    <strong>Company sequence returned · edge evidence unavailable:</strong>{" "}
                    {selectedPath?.nodes.map((n) => n.name).join(" → ") ?? "Sequence unavailable"}.
                    No synthetic connecting edge is inferred.
                  </span>
                </div>
              ) : (
                <div className="nw3-table-wrap">
                  <table className="nw3-table">
                    <caption>
                      Ordered forward SUPPLIES steps for {selectedTarget.company.name} (
                      {selectedPath.edges.length} edge{selectedPath.edges.length === 1 ? "" : "s"})
                    </caption>
                    <thead>
                      <tr>
                        <th>Step</th>
                        <th>From → To</th>
                        <th>Relationship</th>
                        <th className="nw3-num">Weight</th>
                        <th>Weight source</th>
                        <th>Metadata</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedPath.edges.map((edge, idx) => {
                        const wSrc = formatWeightSource(edge.weightSource);
                        const fromNode = selectedPath.nodes[idx];
                        const toNode = selectedPath.nodes[idx + 1];
                        return (
                          <tr key={edge.id}>
                            <td className="ov-num">
                              <strong>H{idx + 1}</strong>
                            </td>
                            <td>
                              {fromNode?.name ?? edge.sourceCompanyId} →{" "}
                              {toNode?.name ?? edge.targetCompanyId}
                              <div className="nw3-mono" style={{ color: "var(--ov-muted)" }}>
                                {edge.sourceCompanyId} → {edge.targetCompanyId}
                              </div>
                            </td>
                            <td>
                              <span className="nw3-mono">SUPPLIES</span>
                            </td>
                            <td className="nw3-num">{formatScore(edge.dependencyWeight)}</td>
                            <td>
                              <span className="nw3-weight-badge" data-source={wSrc}>
                                {wSrc}
                              </span>
                            </td>
                            <td>{edge.evidence.availability}</td>
                            <td>
                              <button
                                type="button"
                                className="ov-btn"
                                onClick={() =>
                                  setDrawer({ kind: "edge-impact", edge, step: idx + 1 })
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
              )}
            </>
          )
        ) : !structureReady ? (
          <p className="rw-note" style={{ padding: 14 }}>
            Select a company to inspect recorded relationships.
          </p>
        ) : sortedStructureEdges.length === 0 ? (
          <p className="rw-note" style={{ padding: 14 }}>
            {structureReady.edges.length === 0
              ? `No neighboring records returned at depth ${structureDepth}.`
              : "No matching visible rows for the active filters."}
          </p>
        ) : (
          <div className="nw3-table-wrap">
            <table className="nw3-table">
              <caption>
                Returned relationships ({sortedStructureEdges.length} shown /{" "}
                {structureReady.edges.length} returned) · stored arrow directions preserved
              </caption>
              <thead>
                <tr>
                  <th>
                    <button type="button" onClick={() => toggleRelSort("source")}>
                      From {sortIcon("source")}
                    </button>
                  </th>
                  <th>
                    <button type="button" onClick={() => toggleRelSort("type")}>
                      Relationship {sortIcon("type")}
                    </button>
                  </th>
                  <th>
                    <button type="button" onClick={() => toggleRelSort("target")}>
                      To {sortIcon("target")}
                    </button>
                  </th>
                  <th>
                    <button type="button" onClick={() => toggleRelSort("availability")}>
                      Metadata {sortIcon("availability")}
                    </button>
                  </th>
                  <th>Inspect</th>
                </tr>
              </thead>
              <tbody>
                {sortedStructureEdges.map((edge) => {
                  const isSel =
                    structureSelection?.kind === "edge" && structureSelection.id === edge.id;
                  const srcName = nodeLabelById.get(edge.sourceId) ?? edge.sourceId;
                  const dstName = nodeLabelById.get(edge.targetId) ?? edge.targetId;
                  return (
                    <tr
                      key={edge.id}
                      data-selected={isSel ? "true" : undefined}
                      onClick={() => setStructureSelection({ kind: "edge", id: edge.id })}
                    >
                      <td>{srcName}</td>
                      <td>
                        <span className="nw3-mono">{edge.type}</span>
                      </td>
                      <td>{dstName}</td>
                      <td>{edge.evidence?.availability ?? "UNAVAILABLE"}</td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "nowrap" }}>
                          <button
                            type="button"
                            className="ov-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setStructureSelection({ kind: "edge", id: edge.id });
                              setResetVersion((v) => v + 1);
                              graphSectionRef.current?.scrollIntoView({ behavior: "smooth" });
                            }}
                          >
                            Focus
                          </button>
                          <button
                            type="button"
                            className="ov-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setStructureSelection({ kind: "edge", id: edge.id });
                              setDrawer({
                                kind: "edge-structure",
                                edge,
                                sourceName: srcName,
                                targetName: dstName,
                              });
                            }}
                          >
                            Inspect
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Scope Summary Bar (moved to page bottom per user request) */}
      <section className="nw3-scope-bar" aria-label="Active network scope">
        <div className="nw3-scope-items">
          <span className="nw3-scope-item">
            Mode:{" "}
            <strong>
              {mode === "structure"
                ? "Structure"
                : impactKind === "company"
                  ? "Company reach"
                  : "Event Impact"}
            </strong>
          </span>
          <span className="nw3-scope-item">
            Origin: <strong>{activeOriginLabel}</strong>
          </span>
          <span className="nw3-scope-item">
            Direction:{" "}
            <strong>{mode === "structure" ? "Either (stored arrows)" : "Downstream SUPPLIES only"}</strong>
          </span>
          <span className="nw3-scope-item">
            Cap:{" "}
            <strong>
              {mode === "structure" ? `Depth ${structureDepth}` : `Max H${impactMaxHops}`}
            </strong>
          </span>
          {mode === "impact" && selectedTarget && (
            <span className="nw3-scope-item">
              Target:{" "}
              <strong>
                {selectedTarget.company.name} (H{selectedTarget.hop})
              </strong>
            </span>
          )}
          {mode === "impact" && impactCounts && (
            <span className="nw3-scope-item">
              Unique targets: <strong className="ov-num">{impactCounts.uniqueCount}</strong> ·{" "}
              Downstream H1–H{impactMaxHops}:{" "}
              <strong className="ov-num">{impactCounts.downstreamCount}</strong>
            </span>
          )}
        </div>
        <span className="nw3-scope-item ov-num">Read: {activeReadTime}</span>
      </section>

      {/* Slide-over Evidence Inspector & Local Draft Brief Drawer (LightEntityInspector / Events v3.1 polish) */}
      {drawer && (() => {
        const drawerKind: "reported" | "graph" | "computed" =
          drawer.kind === "edge-impact" || drawer.kind === "edge-structure" || drawer.kind === "node-structure"
            ? "graph"
            : "reported";
        const drawerEyebrow = drawer.kind === "brief" ? "SESSION DRAFT" : "EVIDENCE";
        const drawerBadge =
          drawer.kind === "brief"
            ? "LOCAL ONLY"
            : drawer.kind === "edge-impact"
              ? drawer.edge.evidence.availability
              : drawer.kind === "edge-structure"
                ? drawer.edge.evidence?.availability ?? "UNAVAILABLE"
                : drawer.kind === "node-structure"
                  ? drawer.node.entityType.toUpperCase()
                  : "LIVE DATA";
        const drawerTitle =
          drawer.kind === "brief"
            ? "Draft analyst brief"
            : drawer.kind === "edge-impact"
              ? `SUPPLIES · Step H${drawer.step}`
              : drawer.kind === "edge-structure"
                ? `${drawer.edge.type}`
                : drawer.kind === "node-structure"
                  ? drawer.node.label
                  : eventRecord
                    ? formatEventType(eventRecord.eventType)
                    : eventId ?? "Event";
        const drawerCanonicalId =
          drawer.kind === "brief"
            ? undefined
            : drawer.kind === "edge-impact"
              ? drawer.edge.id
              : drawer.kind === "edge-structure"
                ? drawer.edge.id
                : drawer.kind === "node-structure"
                  ? drawer.node.entityId
                  : eventId;
        const DrawerIcon =
          drawer.kind === "brief"
            ? FileText
            : drawer.kind === "edge-impact" || drawer.kind === "edge-structure"
              ? Link2
              : drawer.kind === "node-structure"
                ? Building2
                : RadioTower;
        const drawerKindLabel =
          drawer.kind === "brief"
            ? "SESSION-ONLY HANDOFF"
            : drawer.kind === "edge-impact"
              ? "IMPACT SUPPLY EDGE"
              : drawer.kind === "edge-structure"
                ? "STRUCTURE RELATIONSHIP"
                : drawer.kind === "node-structure"
                  ? drawer.node.entityType.toUpperCase()
                  : "REPORTED EVENT";
        const edgeAccess =
          drawer.kind === "edge-impact"
            ? getSourceAccess(drawer.edge.evidence.sourceUrl)
            : drawer.kind === "event" && eventRecord
              ? getSourceAccess(eventRecord.sourceUrl, eventRecord.sourceUrlState)
              : null;

        return (
          <div
            className="nw3-drawer-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={drawer.kind === "brief" ? "Draft brief" : "Evidence inspector"}
            onClick={(e) => {
              if (e.target === e.currentTarget) setDrawer(null);
            }}
          >
            <div className="nw3-drawer">
              <div className="nw3-drawer-toolbar">
                <div className="nw3-drawer-toolbar-left">
                  <span className="nw3-drawer-eyebrow">{drawerEyebrow}</span>
                  <span
                    className="ov-badge"
                    data-tone={drawerBadge === "AVAILABLE" || drawerBadge === "LIVE DATA" ? "low" : "none"}
                  >
                    {drawerBadge}
                  </span>
                </div>
                <button
                  type="button"
                  className="ov-icon-btn"
                  aria-label="Close drawer"
                  onClick={() => setDrawer(null)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>

              <section className="nw3-drawer-identity">
                <div className="nw3-drawer-icon" data-kind={drawerKind} aria-hidden="true">
                  <DrawerIcon size={18} />
                </div>
                <div className="nw3-drawer-id-col">
                  <span className="nw3-drawer-kind">{drawerKindLabel}</span>
                  <h2>{drawerTitle}</h2>
                  {drawerCanonicalId && (
                    <div className="nw3-drawer-id-row">
                      <span className="nw3-mono">{drawerCanonicalId}</span>
                      <button
                        type="button"
                        className="nw3-copy-id-btn"
                        onClick={() => void handleCopyId(drawerCanonicalId)}
                      >
                        {copiedId === drawerCanonicalId ? (
                          <>
                            <Check size={11} aria-hidden="true" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy size={11} aria-hidden="true" /> Copy ID
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {drawer.kind !== "brief" && (
                <section className="nw3-drawer-actions" aria-label="Inspector actions">
                  {drawer.kind === "node-structure" && drawer.node.entityType === "Company" && (
                    <>
                      <a
                        className="ov-btn ov-btn-primary"
                        href={liveCompanyHref(drawer.node.entityId)}
                      >
                        Open profile
                      </a>
                      <button
                        type="button"
                        className="ov-btn"
                        onClick={() => {
                          setDrawer(null);
                          navigateHash(
                            structureHref({
                              companyId: drawer.node.entityId,
                              depth: 1,
                              agentPath: null,
                            }),
                          );
                        }}
                      >
                        Refocus depth 1
                      </button>
                      <a
                        className="ov-btn nw3-action-wide"
                        href={liveHref("network", {
                          mode: "impact",
                          companyId: drawer.node.entityId,
                          maxHops: 3,
                        })}
                      >
                        Open Company reach
                      </a>
                    </>
                  )}
                  {drawer.kind === "edge-impact" && (
                    <>
                      <a
                        className="ov-btn ov-btn-primary"
                        href={liveCompanyHref(drawer.edge.sourceCompanyId)}
                      >
                        Source company
                      </a>
                      <a
                        className="ov-btn"
                        href={liveCompanyHref(drawer.edge.targetCompanyId)}
                      >
                        Target company
                      </a>
                    </>
                  )}
                  {drawer.kind === "event" && eventId && (
                    <a className="ov-btn ov-btn-primary" href={liveEventsHref(eventId)}>
                      Open in Events
                    </a>
                  )}
                  {drawerCanonicalId && (
                    <button
                      type="button"
                      className="ov-btn"
                      onClick={() =>
                        pinReference(`${drawerKindLabel}: ${drawerTitle} (${drawerCanonicalId})`)
                      }
                    >
                      Add reference
                    </button>
                  )}
                  <button
                    type="button"
                    className={`ov-btn${drawer.kind === "edge-structure" && !drawerCanonicalId ? " nw3-action-wide" : ""}`}
                    onClick={() => {
                      setCopyStatus("idle");
                      setDrawer({ kind: "brief" });
                    }}
                  >
                    <FileText size={13} aria-hidden="true" />
                    Draft brief
                  </button>
                </section>
              )}

              <div className="nw3-drawer-body">
                {drawer.kind === "brief" ? (
                  <>
                    <p className="rw-note" style={{ margin: 0 }}>
                      Session-only draft. Reloading the browser clears uncopied text.
                    </p>
                    <div className="nw3-field">
                      <label htmlFor="nw3-brief-judgment">Conclusion</label>
                      <select
                        id="nw3-brief-judgment"
                        value={briefJudgment}
                        onChange={(e) => setBriefJudgment(e.target.value)}
                      >
                        <option>Insufficient evidence</option>
                        <option>Verify</option>
                        <option>Monitor</option>
                        <option>Escalate for human review</option>
                      </select>
                    </div>
                    <div className="nw3-field">
                      <label htmlFor="nw3-brief-unknowns">What remains unknown?</label>
                      <textarea
                        id="nw3-brief-unknowns"
                        rows={2}
                        value={briefUnknowns}
                        onChange={(e) => setBriefUnknowns(e.target.value)}
                        placeholder="Missing URL, default weights, unconfirmed facility…"
                      />
                    </div>
                    <div className="nw3-field">
                      <label htmlFor="nw3-brief-next">Next check / proposed owner</label>
                      <input
                        id="nw3-brief-next"
                        type="text"
                        value={briefNextCheck}
                        onChange={(e) => setBriefNextCheck(e.target.value)}
                        placeholder="e.g. Confirm dependency weight with supply manager"
                      />
                    </div>
                    <textarea
                      ref={briefTextRef}
                      readOnly
                      className="nw3-brief-preview"
                      aria-label="Plain text brief preview"
                      value={briefText}
                    />
                  </>
                ) : drawer.kind === "edge-impact" ? (
                  <>
                    <section className="nw3-drawer-sec" data-kind="graph">
                      <h3>Directed Supply Relationship</h3>
                      <p className="nw3-drawer-box">
                        <strong>{drawer.edge.sourceCompanyId}</strong> —SUPPLIES→{" "}
                        <strong>{drawer.edge.targetCompanyId}</strong>
                      </p>
                      <dl className="nw3-drawer-dl">
                        <dt>Step</dt>
                        <dd className="ov-num">H{drawer.step}</dd>
                        <dt>Dependency weight</dt>
                        <dd className="ov-num">{formatScore(drawer.edge.dependencyWeight)}</dd>
                        <dt>Weight source</dt>
                        <dd>
                          <span
                            className="nw3-weight-badge"
                            data-source={formatWeightSource(drawer.edge.weightSource)}
                          >
                            {formatWeightSource(drawer.edge.weightSource)}
                          </span>
                        </dd>
                        <dt>Metadata</dt>
                        <dd>{drawer.edge.evidence.availability}</dd>
                        <dt>Source</dt>
                        <dd>{drawer.edge.evidence.source ?? "Not returned"}</dd>
                        <dt>Confidence</dt>
                        <dd className="ov-num">
                          {drawer.edge.evidence.confidence !== undefined
                            ? drawer.edge.evidence.confidence.toFixed(2)
                            : "Unavailable"}
                        </dd>
                      </dl>
                    </section>
                    <section className="nw3-drawer-sec" data-kind="reported">
                      <h3>Source Link</h3>
                      {edgeAccess?.href ? (
                        <a
                          className="nw3-drawer-url"
                          href={edgeAccess.href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span>{edgeAccess.href}</span>
                          <ArrowUpRight size={14} aria-hidden="true" />
                        </a>
                      ) : (
                        <p className="rw-note" style={{ margin: 0 }}>
                          {edgeAccess?.label ?? "URL missing"}
                        </p>
                      )}
                    </section>
                  </>
                ) : drawer.kind === "edge-structure" ? (
                  <section className="nw3-drawer-sec" data-kind="graph">
                    <h3>Recorded Relationship</h3>
                    <p className="nw3-drawer-box">
                      <strong>{drawer.sourceName}</strong> —{drawer.edge.type}→{" "}
                      <strong>{drawer.targetName}</strong>
                    </p>
                    <dl className="nw3-drawer-dl">
                      <dt>Metadata</dt>
                      <dd>{drawer.edge.evidence?.availability ?? "UNAVAILABLE"}</dd>
                      <dt>Source</dt>
                      <dd>{drawer.edge.evidence?.source ?? "Not returned"}</dd>
                      <dt>Weight</dt>
                      <dd className="ov-num">
                        {drawer.edge.weight !== undefined
                          ? formatScore(drawer.edge.weight)
                          : "Not returned"}
                      </dd>
                      <dt>Weight source</dt>
                      <dd>{formatWeightSource(drawer.edge.weightSource)}</dd>
                      <dt>Confidence</dt>
                      <dd className="ov-num">
                        {drawer.edge.confidence !== undefined
                          ? drawer.edge.confidence.toFixed(2)
                          : "Unavailable"}
                      </dd>
                    </dl>
                    {drawer.edge.type !== "SUPPLIES" && (
                      <p className="rw-note" style={{ margin: 0 }}>
                        Context only — does not propagate modeled supply risk.
                      </p>
                    )}
                  </section>
                ) : drawer.kind === "node-structure" ? (
                  <section className="nw3-drawer-sec" data-kind="graph">
                    <h3>Entity Identity</h3>
                    <dl className="nw3-drawer-dl">
                      <dt>Display name</dt>
                      <dd>{drawer.node.label}</dd>
                      <dt>Entity type</dt>
                      <dd>{drawer.node.entityType}</dd>
                      <dt>Canonical ID</dt>
                      <dd className="nw3-mono">{drawer.node.entityId}</dd>
                      <dt>Graph node ID</dt>
                      <dd className="nw3-mono">{drawer.node.id}</dd>
                    </dl>
                  </section>
                ) : (
                  <>
                    <section className="nw3-drawer-sec" data-kind="reported">
                      <h3>Reported Event</h3>
                      <p className="nw3-drawer-box">
                        {eventRecord?.description?.trim() || "No recorded description returned."}
                      </p>
                      <dl className="nw3-drawer-dl">
                        <dt>Publisher</dt>
                        <dd>{eventRecord?.source || "Unknown"}</dd>
                        <dt>Recorded</dt>
                        <dd className="ov-num">{formatUtcTimestamp(eventRecord?.timestamp)}</dd>
                        {eventRecord?.createdAt && (
                          <>
                            <dt>Created</dt>
                            <dd className="ov-num">{formatUtcTimestamp(eventRecord.createdAt)}</dd>
                          </>
                        )}
                        <dt>Severity</dt>
                        <dd>{eventSeverity ?? "unknown"}</dd>
                        <dt>Confidence</dt>
                        <dd className="ov-num">
                          {eventRecord?.confidence !== undefined
                            ? `${eventRecord.confidence.toFixed(2)} (task unconfirmed)`
                            : "Unavailable"}
                        </dd>
                      </dl>
                    </section>
                    <section className="nw3-drawer-sec" data-kind="reported">
                      <h3>Source Link</h3>
                      {edgeAccess?.href ? (
                        <a
                          className="nw3-drawer-url"
                          href={edgeAccess.href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span>{edgeAccess.href}</span>
                          <ArrowUpRight size={14} aria-hidden="true" />
                        </a>
                      ) : (
                        <p className="rw-note" style={{ margin: 0 }}>
                          {edgeAccess?.label ?? "URL missing"}
                        </p>
                      )}
                    </section>
                  </>
                )}
              </div>

              {drawer.kind === "brief" && (
                <div className="nw3-drawer-foot">
                  {!briefNextCheck.trim() && (
                    <span className="rw-note" style={{ marginRight: "auto" }}>
                      Enter a next check before copying.
                    </span>
                  )}
                  {copyStatus === "fallback" && (
                    <span className="rw-note" style={{ marginRight: "auto" }}>
                      Clipboard blocked — press Ctrl+C to copy.
                    </span>
                  )}
                  <button
                    type="button"
                    className="ov-btn ov-btn-primary"
                    disabled={!briefNextCheck.trim()}
                    onClick={() => void handleCopyBrief()}
                  >
                    {copyStatus === "copied" ? (
                      <>
                        <Check size={13} aria-hidden="true" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy size={13} aria-hidden="true" /> Copy brief
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </LiveWorkspace>
  );
}
