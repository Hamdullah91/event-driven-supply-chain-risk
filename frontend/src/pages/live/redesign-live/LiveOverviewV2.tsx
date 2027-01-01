import { useMemo, useState } from "react";
import { ArrowUpRight, GitBranch, Info, Network, RefreshCw, Search } from "lucide-react";
import {
  useCompanies,
  useCompanyNetwork,
  useEntitySearch,
  useEventImpact,
  useEvents,
  useRiskRanking,
} from "../../../query/hooks";
import type { RiskLevel, SupplyChainEvent } from "../../../domain/types";
import { LiveWorkspace, QueryState } from "./LiveWorkspace";
import { liveHref } from "./liveRoutes";
import { LiveEmbeddedNetworkDag, type LiveViewMode } from "./LiveEmbeddedNetworkDag";
import { LightEntityInspector, type LightInspectorState } from "./LightEntityInspector";
import { RecentDisruptions } from "../overview-redesign/components/RecentDisruptions";
import { IndustryContext } from "../overview-redesign/components/IndustryContext";
import { CurrentRiskRanking } from "../overview-redesign/components/CurrentRiskRanking";
import {
  buildBriefSummary,
  formatEventType,
  formatScore,
  riskBandLabel,
  riskBandTone,
} from "../overview-redesign/overviewModel";

const BANDS: readonly RiskLevel[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "NONE"];

const DONUT_SEGMENTS: Array<{ key: RiskLevel; label: string; color: string }> = [
  { key: "CRITICAL", label: "Critical", color: "#be123c" },
  { key: "HIGH", label: "High", color: "#c2410c" },
  { key: "MEDIUM", label: "Medium", color: "#a16207" },
  { key: "LOW", label: "Low", color: "#0f766e" },
  { key: "NONE", label: "None", color: "#cbd5e1" },
];

function readHashParam(key: string): string | null {
  const hash = window.location.hash;
  const qIndex = hash.indexOf("?");
  if (qIndex === -1) return null;
  return new URLSearchParams(hash.slice(qIndex + 1)).get(key);
}

function writeHashParams(updates: Record<string, string | null>) {
  const hash = window.location.hash || "#/experiment/live/overview";
  const qIndex = hash.indexOf("?");
  const base = qIndex === -1 ? hash : hash.slice(0, qIndex);
  const params = new URLSearchParams(qIndex === -1 ? "" : hash.slice(qIndex + 1));
  for (const [k, v] of Object.entries(updates)) {
    if (v === null || v === "") params.delete(k);
    else params.set(k, v);
  }
  const qs = params.toString();
  window.history.replaceState(null, "", qs ? `${base}?${qs}` : base);
}

function deriveEventTitle(event: SupplyChainEvent, knownCompanyNames: string[]): string {
  const firstAssoc = event.graphAssociations?.[0]?.entity.name;
  if (firstAssoc) return firstAssoc;
  const firstAffected = event.affectedEntities?.[0]?.name;
  if (firstAffected) return firstAffected;
  const desc = event.description?.trim() ?? "";
  if (desc) {
    const matched = knownCompanyNames.find((name) =>
      desc.toLowerCase().includes(name.toLowerCase()),
    );
    if (matched) return matched;
    const short = desc.split(/[:,]/)[0]?.trim() ?? "";
    if (short.length >= 4 && short.length <= 26) return short;
  }
  return formatEventType(event.eventType);
}

export function LiveOverviewV2() {
  const companies = useCompanies({ limit: 100, offset: 0 });
  const events = useEvents(6, 0);
  const ranking = useRiskRanking({ maxHops: 3, limit: 100, offset: 0 });

  const [selectedEventId, setSelectedEventId] = useState<string | null>(() =>
    readHashParam("eventId"),
  );
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(() =>
    readHashParam("targetId"),
  );
  const [selectedPathId, setSelectedPathId] = useState<string | null>(() =>
    readHashParam("pathId"),
  );
  const [viewMode, setViewMode] = useState<LiveViewMode>("network");
  const [inspector, setInspector] = useState<LightInspectorState>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [distTableView, setDistTableView] = useState(false);

  const searchResults = useEntitySearch(searchQuery, 6);

  const r = ranking.isError ? undefined : ranking.data;
  const eventList = useMemo(
    () => (events.isError ? [] : events.data?.events ?? []),
    [events.isError, events.data],
  );

  // Pick one representative connected hub per industry dynamically (zero hardcoded IDs)
  const hubCompanyIds = useMemo(() => {
    const picked: string[] = [];
    const seenIndustries = new Set<string>();
    const rows = r?.rows ?? [];
    for (const row of rows) {
      const indId = row.industries[0]?.id;
      if (!indId || seenIndustries.has(indId)) continue;
      seenIndustries.add(indId);
      picked.push(row.companyId);
      if (picked.length >= 3) break;
    }
    if (picked.length === 0 && companies.data?.companies[0]) {
      picked.push(companies.data.companies[0].companyId);
    }
    return picked;
  }, [r, companies.data]);

  const net0 = useCompanyNetwork(hubCompanyIds[0], 3);
  const net1 = useCompanyNetwork(hubCompanyIds[1], 3);
  const net2 = useCompanyNetwork(hubCompanyIds[2], 3);

  const mergedNetworks = useMemo(() => {
    const list = [];
    if (net0.data && !net0.isError) list.push(net0.data);
    if (net1.data && !net1.isError) list.push(net1.data);
    if (net2.data && !net2.isError) list.push(net2.data);
    return list;
  }, [net0.data, net0.isError, net1.data, net1.isError, net2.data, net2.isError]);

  const networkPending =
    (Boolean(hubCompanyIds[0]) && net0.isPending) ||
    (Boolean(hubCompanyIds[1]) && net1.isPending) ||
    (Boolean(hubCompanyIds[2]) && net2.isPending);

  const networkError =
    mergedNetworks.length === 0
      ? net0.error ?? net1.error ?? net2.error ?? companies.error
      : undefined;

  const chosenEvent =
    eventList.find((e) => e.eventId === selectedEventId) ??
    (selectedEventId ? undefined : eventList[0]);

  const impact = useEventImpact(chosenEvent?.eventId, 3);
  const validImpact =
    chosenEvent && impact.data && !impact.isError && impact.data.origin.id === chosenEvent.eventId
      ? impact.data
      : null;

  const brief = useMemo(
    () => (chosenEvent ? buildBriefSummary(chosenEvent, validImpact) : null),
    [chosenEvent, validImpact],
  );

  // Unique risk band totals (strictly truthful — never sums overlapping industry memberships)
  const uniqueBands = useMemo(() => {
    if (!r) return undefined;
    if (
      r.offset === 0 &&
      r.rows.length === r.populationCount &&
      new Set(r.rows.map((x) => x.companyId)).size === r.populationCount
    ) {
      return BANDS.map((band) => ({
        band,
        count: r.rows.filter((x) => x.riskLevel === band).length,
      }));
    }
    const matrixSum = r.matrix.reduce(
      (s, x) => s + BANDS.reduce((n, b) => n + (x.counts[b] ?? 0), 0),
      0,
    );
    if (r.multiIndustryCount === 0 && matrixSum === r.populationCount) {
      return BANDS.map((band) => ({
        band,
        count: r.matrix.reduce((s, x) => s + (x.counts[band] ?? 0), 0),
      }));
    }
    return undefined;
  }, [r]);

  const bandSum = uniqueBands ? uniqueBands.reduce((s, x) => s + x.count, 0) : 0;
  const criticalCount = uniqueBands?.find((x) => x.band === "CRITICAL")?.count;
  const exposedCount = r ? Math.max(0, r.populationCount - r.zeroEventCount) : undefined;

  const knownCompanyNames = useMemo(
    () => (companies.data?.companies ?? []).map((c) => c.name).filter((n) => n.length >= 3),
    [companies.data],
  );

  const donutRadius = 28;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutArcs = useMemo(() => {
    if (!uniqueBands) return [];
    const total = Math.max(1, bandSum);
    return DONUT_SEGMENTS.reduce<
      Array<(typeof DONUT_SEGMENTS)[number] & { count: number; len: number; offset: number }>
    >((acc, seg) => {
      const count = uniqueBands.find((u) => u.band === seg.key)?.count ?? 0;
      const len = (count / total) * donutCircumference;
      const prev = acc.at(-1);
      const offset = prev ? prev.offset + prev.len : 0;
      return [...acc, { ...seg, count, len, offset }];
    }, []);
  }, [uniqueBands, bandSum, donutCircumference]);

  const graphStats = useMemo(() => {
    const nodeIds = new Set<string>();
    const edgeIds = new Set<string>();
    for (const net of mergedNetworks) {
      for (const n of net.nodes) nodeIds.add(n.id);
      for (const e of net.edges) edgeIds.add(e.id);
    }
    return { nodeCount: nodeIds.size, edgeCount: edgeIds.size };
  }, [mergedNetworks]);

  function handleSelectEvent(eventId: string) {
    if (viewMode === "dag" && selectedEventId === eventId) {
      handleClearImpact();
      return;
    }
    setSelectedEventId(eventId);
    setSelectedTargetId(null);
    setSelectedPathId(null);
    setViewMode("dag");
    writeHashParams({ eventId, targetId: null, pathId: null });
  }

  function handleClearImpact() {
    setSelectedTargetId(null);
    setSelectedPathId(null);
    setViewMode("network");
    writeHashParams({ eventId: null, targetId: null, pathId: null });
  }

  function handleSelectTarget(companyId: string, pathId?: string) {
    const resolvedPathId =
      pathId ??
      validImpact?.targets.find((t) => t.company.id === companyId)?.pathId ??
      null;
    setSelectedTargetId(companyId);
    setSelectedPathId(resolvedPathId);
    if (viewMode === "dag" && chosenEvent && resolvedPathId) {
      setInspector({
        kind: "target",
        eventId: chosenEvent.eventId,
        companyId,
        pathId: resolvedPathId,
      });
    } else {
      setInspector({ kind: "company", companyId });
    }
    writeHashParams({
      eventId: chosenEvent?.eventId ?? null,
      targetId: companyId,
      pathId: resolvedPathId,
    });
  }

  function handleResetSelection() {
    setSelectedTargetId(null);
    setSelectedPathId(null);
    setInspector(null);
    setViewMode("network");
    writeHashParams({ eventId: null, targetId: null, pathId: null });
  }

  const inspectedEvent =
    inspector && (inspector.kind === "event" || inspector.kind === "target")
      ? eventList.find((e) => e.eventId === inspector.eventId) ?? chosenEvent ?? null
      : null;

  const selectedPath =
    selectedTargetId && validImpact
      ? validImpact.paths.find(
          (p) =>
            p.pathId === selectedPathId ||
            p.nodes[p.nodes.length - 1]?.id === selectedTargetId,
        ) ?? null
      : null;

  const fullViewHref =
    viewMode === "dag" && chosenEvent
      ? liveHref("network", {
          mode: "impact",
          eventId: chosenEvent.eventId,
          targetId: selectedTargetId ?? undefined,
          pathId: selectedPathId ?? undefined,
          maxHops: 3,
        })
      : liveHref("network", {
          companyId: hubCompanyIds[0],
          maxHops: 3,
        });

  const headerToolsExtra = (
    <>
      <div className="ov-search-wrap">
        <Search size={13} className="ov-search-icon" aria-hidden="true" />
        <input
          type="search"
          className="ov-search-input"
          placeholder="Search companies, events…"
          aria-label="Search companies or events"
          value={searchQuery}
          onFocus={() => setSearchOpen(true)}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setSearchOpen(true);
          }}
          onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
        />
        {searchOpen && searchQuery.trim().length >= 2 && (
          <div className="ov-search-popover" role="listbox">
            {searchResults.isPending ? (
              <div className="lv2-search-msg">Searching…</div>
            ) : searchResults.isError ? (
              <div className="lv2-search-msg lv2-error">Search unavailable</div>
            ) : (searchResults.data?.length ?? 0) === 0 ? (
              <div className="lv2-search-msg">No matches</div>
            ) : (
              searchResults.data!.map((item) => (
                <button
                  key={`${item.entity.type}-${item.entity.id}`}
                  type="button"
                  className="ov-search-item"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery("");
                    if (item.entity.type === "Event") handleSelectEvent(item.entity.id);
                    else if (item.entity.type === "Company") setInspector({ kind: "company", companyId: item.entity.id });
                    else window.location.hash = liveHref("network", { companyId: hubCompanyIds[0], maxHops: 2 });
                  }}
                >
                  <span>{item.entity.name}</span>
                  <span className="ov-badge" data-tone="none">
                    {item.entity.type}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        className="ov-icon-btn"
        aria-label="Reset selection"
        title="Reset selection"
        onClick={handleResetSelection}
      >
        <RefreshCw size={14} aria-hidden="true" />
      </button>
    </>
  );

  const inspectorDrawer = inspector ? (
    <LightEntityInspector
      state={inspector}
      eventFallback={inspectedEvent}
      impact={validImpact}
      onClose={() => setInspector(null)}
    />
  ) : null;

  return (
    <LiveWorkspace
      active="overview"
      compactContainer
      headerToolsExtra={headerToolsExtra}
      inspector={inspectorDrawer}
    >
      {/* Hero Stage: Left column (2×2 KPI Card + Disruptions) | Light Dotted Network <-> Linear DAG */}
      <div className="ov-stage">
        <div className="ov-left-col">
          <section className="ov-kpi-strip" aria-label="Live key supply chain risk metrics">
            <div className="ov-kpi-cell" title="Known companies in Neo4j">
              <div className="ov-kpi-left">
                <span className="ov-kpi-label">Companies</span>
                <span className="ov-kpi-value ov-num">
                  {companies.isError ? "—" : companies.data?.count ?? "—"}
                </span>
              </div>
              <span className="ov-kpi-dot" style={{ background: "#64748b" }} aria-hidden="true" />
            </div>

            <div className="ov-kpi-cell" title="All-time recorded supply chain events">
              <div className="ov-kpi-left">
                <span className="ov-kpi-label">Events</span>
                <span className="ov-kpi-value ov-num">
                  {events.isError ? "—" : events.data?.count ?? "—"}
                </span>
              </div>
              <span className="ov-kpi-dot" style={{ background: "#1d4ed8" }} aria-hidden="true" />
            </div>

            <div className="ov-kpi-cell" title="Companies linked to at least one event">
              <div className="ov-kpi-left">
                <span className="ov-kpi-label">Exposed</span>
                <span className="ov-kpi-value ov-num">{exposedCount ?? "—"}</span>
              </div>
              <span className="ov-kpi-dot" style={{ background: "#c2410c" }} aria-hidden="true" />
            </div>

            <div className="ov-kpi-cell" title="Unique companies in Critical risk band">
              <div className="ov-kpi-left">
                <span className="ov-kpi-label">Critical</span>
                <span
                  className="ov-kpi-value ov-num"
                  style={{
                    color: criticalCount && criticalCount > 0 ? "var(--ov-critical-ink)" : undefined,
                  }}
                >
                  {criticalCount ?? "—"}
                </span>
              </div>
              <span
                className="ov-kpi-dot"
                style={{
                  background: criticalCount && criticalCount > 0 ? "#be123c" : "#94a3b8",
                }}
                aria-hidden="true"
              />
            </div>
          </section>

          {events.isPending || events.isError ? (
            <section className="ov-rail" aria-label="Recent disruptions">
              <div className="ov-card-head">
                <h2 className="ov-card-title">Disruptions</h2>
                <a className="ov-link" href={liveHref("events", { from: "overview", maxHops: 3 })}>
                  View all
                </a>
              </div>
              <QueryState pending={events.isPending} error={events.error} />
            </section>
          ) : (
            <RecentDisruptions
              allEventsHref={liveHref("events", { from: "overview", maxHops: 3 })}
              events={eventList}
              selectedEventId={viewMode === "dag" ? chosenEvent?.eventId ?? null : null}
              onSelectEvent={handleSelectEvent}
              getEventTitle={(ev) => deriveEventTitle(ev, knownCompanyNames)}
            />
          )}
        </div>

        <section
          className="ov-canvas-card"
          aria-label="Supply chain network and propagation flow"
        >
          <div className="ov-canvas-head">
            <div className="ov-canvas-title-group">
              {viewMode === "dag" && brief ? (
                <>
                  <h1 className="ov-hero-title">{brief.eventTypeLabel}</h1>
                  <span className="ov-badge" data-tone={riskBandTone(brief.severity)}>
                    {riskBandLabel(brief.severity)}
                  </span>
                </>
              ) : (
                <h1 className="ov-hero-title">Supply Chain Graph</h1>
              )}
            </div>

            <div className="ov-canvas-metrics">
              <div className="ov-seg-toggle" role="group" aria-label="Graph view mode">
                <button
                  type="button"
                  className="ov-seg-btn"
                  aria-pressed={viewMode === "network"}
                  onClick={() => setViewMode("network")}
                >
                  <Network size={13} aria-hidden="true" />
                  Network
                </button>
                <button
                  type="button"
                  className="ov-seg-btn"
                  aria-pressed={viewMode === "dag"}
                  disabled={!chosenEvent}
                  title="Highlight impacted companies and relations on the network"
                  onClick={() => setViewMode("dag")}
                >
                  <GitBranch size={13} aria-hidden="true" />
                  Impact
                </button>
              </div>

              {viewMode === "dag" && brief && (
                <>
                  <span className="ov-mini-stat">
                    Direct <strong>{validImpact ? brief.directCount : "—"}</strong>
                  </span>
                  <span className="ov-mini-stat">
                    Downstream <strong>{validImpact ? brief.potentialExposureCount : "—"}</strong>
                  </span>
                  <button
                    type="button"
                    className="ov-btn"
                    onClick={() => {
                      if (chosenEvent) {
                        setInspector({ kind: "event", eventId: chosenEvent.eventId });
                      }
                    }}
                  >
                    <Info size={13} aria-hidden="true" />
                    Brief
                  </button>
                </>
              )}

              <a className="ov-btn ov-btn-primary" href={fullViewHref}>
                Full view
                <ArrowUpRight size={13} aria-hidden="true" />
              </a>
            </div>
          </div>

          {viewMode === "network" && (networkPending || networkError) && mergedNetworks.length === 0 ? (
            <div className="ov-cy-shell lv2-cy-shell lv2-cy-state">
              <QueryState
                pending={networkPending}
                error={networkError}
                empty="No graph data returned."
              />
            </div>
          ) : (
            <LiveEmbeddedNetworkDag
              networks={mergedNetworks}
              events={eventList}
              rankingRows={r?.rows ?? []}
              selectedEvent={chosenEvent ?? null}
              impact={validImpact}
              impactPending={impact.isPending}
              impactError={impact.error}
              viewMode={viewMode}
              selectedTargetId={selectedTargetId}
              onSelectEventId={handleSelectEvent}
              onSelectCompanyId={handleSelectTarget}
              onClearImpact={handleClearImpact}
            />
          )}

          <div className="ov-canvas-footer">
            <div>
              {viewMode === "dag" && selectedPath ? (
                <span className="ov-path-pill">
                  {selectedPath.nodes.map((n) => n.name).join(" → ")}
                </span>
              ) : viewMode === "dag" ? (
                <span>Highlighted on network · Click an impacted company to inspect risk math & evidence</span>
              ) : (
                <span>
                  Drag or zoom the graph · Click an Event diamond or disruption on the left to highlight its impact
                </span>
              )}
            </div>
            <span className="ov-num">
              {viewMode === "dag"
                ? `${validImpact?.targets.length ?? 0} impacted · peak ${formatScore(brief?.peakEventRisk)}`
                : `${graphStats.nodeCount} nodes · ${graphStats.edgeCount} links`}
            </span>
          </div>
        </section>
      </div>

      {/* Bottom 3-Card Row: SVG Donut + Stacked Industry Bars + Top Risk Bars */}
      <div className="ov-analytics-grid">
        <section className="ov-vis-card" aria-label="Risk distribution">
          <div className="ov-card-head">
            <h2 className="ov-card-title">Distribution</h2>
            <div className="lv2-card-actions">
              {uniqueBands && (
                <button
                  type="button"
                  className="ov-link lv2-link-btn"
                  onClick={() => setDistTableView((v) => !v)}
                >
                  {distTableView ? "Donut view" : "Table view"}
                </button>
              )}
              <span className="lv2-card-sub ov-num">
                {uniqueBands ? `${bandSum} total` : "Scope limited"}
              </span>
            </div>
          </div>

          {ranking.isPending || ranking.isError ? (
            <QueryState pending={ranking.isPending} error={ranking.error} />
          ) : !uniqueBands ? (
            <p className="rw-note">
              Unique distribution unavailable from returned scope. Overlapping memberships are not
              counted as unique companies.
            </p>
          ) : distTableView ? (
            <div className="lv2-dist-bars" role="img" aria-label="Company risk band count bars">
              {DONUT_SEGMENTS.map((seg) => {
                const count = uniqueBands.find((u) => u.band === seg.key)?.count ?? 0;
                const maxBand = Math.max(1, ...uniqueBands.map((u) => u.count));
                const pct = (count / maxBand) * 100;
                const label = seg.key === "NONE" ? "None modeled" : seg.label;
                return (
                  <div key={seg.key} className="lv2-dist-row">
                    <span className="lv2-dist-label">{label}</span>
                    <div className="lv2-dist-track">
                      <div
                        className="lv2-dist-fill"
                        style={{
                          width: `${count > 0 ? Math.max(2, pct) : 0}%`,
                          background: seg.color,
                        }}
                      />
                    </div>
                    <span className="lv2-dist-count ov-num">{count}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="ov-donut-wrap">
              <svg
                width="74"
                height="74"
                viewBox="0 0 74 74"
                role="img"
                aria-label="Company risk band distribution"
              >
                <circle
                  cx="37"
                  cy="37"
                  r={donutRadius}
                  fill="none"
                  stroke="#f1f5f9"
                  strokeWidth="9"
                />
                {donutArcs.map(
                  (arc) =>
                    arc.count > 0 && (
                      <circle
                        key={arc.key}
                        cx="37"
                        cy="37"
                        r={donutRadius}
                        fill="none"
                        stroke={arc.color}
                        strokeWidth="9"
                        strokeDasharray={`${arc.len} ${donutCircumference}`}
                        strokeDashoffset={-arc.offset}
                        transform="rotate(-90 37 37)"
                      />
                    ),
                )}
                <text
                  x="37"
                  y="42"
                  textAnchor="middle"
                  fontSize="14"
                  fontWeight="700"
                  fill="#0f172a"
                >
                  {bandSum}
                </text>
              </svg>

              <ul className="ov-donut-legend">
                {DONUT_SEGMENTS.map((seg) => {
                  const count = uniqueBands.find((u) => u.band === seg.key)?.count ?? 0;
                  return (
                    <li key={seg.key}>
                      <span className="ov-legend-label">
                        <span
                          className="ov-sev-dot"
                          style={{ background: seg.color }}
                          aria-hidden="true"
                        />
                        {seg.label}
                      </span>
                      <span className="ov-num" style={{ fontWeight: 600 }}>
                        {count}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        {ranking.isPending || ranking.isError ? (
          <>
            <section className="ov-vis-card">
              <h2 className="ov-card-title">By industry</h2>
              <QueryState pending={ranking.isPending} error={ranking.error} />
            </section>
            <section className="ov-vis-card">
              <h2 className="ov-card-title">Top risk</h2>
              <QueryState pending={ranking.isPending} error={ranking.error} />
            </section>
          </>
        ) : (
          <>
            <IndustryContext
              matrix={r?.matrix ?? []}
              heatmapHref={liveHref("risk-analysis", { lens: "heatmap", maxHops: 3 })}
              linkLabel="View matrix"
              showTableToggle
            />
            <CurrentRiskRanking
              rows={r?.rows.slice(0, 4) ?? []}
              analysisHref={liveHref("risk-analysis", { lens: "ranking", maxHops: 3 })}
              linkLabel="Full ranking"
              showDetails
              onInspectCompany={(companyId) => setInspector({ kind: "company", companyId })}
            />
          </>
        )}
      </div>
    </LiveWorkspace>
  );
}
