import { useMemo, useState } from "react";
import { Menu, RefreshCw, Search, X } from "lucide-react";
import { safeHttpUrl } from "../../../api/safeUrl";
import {
  OVERVIEW_FIXTURE_SCENARIOS,
  resolveScenarioKey,
  type OverviewScenarioKey,
} from "./overviewFixtures";
import {
  buildBriefSummary,
  buildPropagationPreview,
  computeMetrics,
  formatScore,
  formatUtcTimestamp,
  riskBandLabel,
  riskBandTone,
  TOP_EVENTS_LIMIT,
  TOP_RANKING_LIMIT,
} from "./overviewModel";
import {
  experimentEventsHref,
  experimentCompaniesHref,
  experimentNavHref,
  experimentNetworkHref,
  experimentRiskHref,
  HEADER_DESTINATIONS,
} from "./overviewRoutes";
import { CurrentRiskRanking } from "./components/CurrentRiskRanking";
import { IndustryContext } from "./components/IndustryContext";
import { OverviewMetrics } from "./components/OverviewMetrics";
import { PropagationPreview } from "./components/PropagationPreview";
import { RecentDisruptions } from "./components/RecentDisruptions";
import "./OverviewRedesign.css";

type InspectorState =
  | { kind: "event"; eventId: string }
  | { kind: "target"; eventId: string; companyId: string; pathId: string }
  | { kind: "company"; companyId: string }
  | null;

function readHashQueryParam(key: string): string | null {
  const hash = window.location.hash;
  const qIndex = hash.indexOf("?");
  if (qIndex === -1) return null;
  return new URLSearchParams(hash.slice(qIndex + 1)).get(key);
}

function writeHashParams(updates: Record<string, string | null>) {
  const hash = window.location.hash || "#/experiment/overview";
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

const DONUT_SEGMENTS = [
  { key: "CRITICAL" as const, label: "Critical", color: "#be123c" },
  { key: "HIGH" as const, label: "High", color: "#c2410c" },
  { key: "MEDIUM" as const, label: "Medium", color: "#a16207" },
  { key: "LOW" as const, label: "Low", color: "#0f766e" },
  { key: "NONE" as const, label: "None", color: "#cbd5e1" },
];

export function OverviewRedesignPage() {
  const [scenarioKey, setScenarioKey] = useState<OverviewScenarioKey>(() =>
    resolveScenarioKey(readHashQueryParam("scenario")),
  );
  const scenario = OVERVIEW_FIXTURE_SCENARIOS[scenarioKey];

  const [selectedEventId, setSelectedEventId] = useState<string | null>(() => {
    const fromUrl = readHashQueryParam("eventId");
    if (fromUrl) return fromUrl;
    return scenario.events[0]?.eventId ?? null;
  });
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(() =>
    readHashQueryParam("targetId"),
  );
  const [selectedPathId, setSelectedPathId] = useState<string | null>(() =>
    readHashQueryParam("pathId"),
  );
  const [inspector, setInspector] = useState<InspectorState>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  const selectedEvent = useMemo(() => {
    if (!selectedEventId) return null;
    return scenario.events.find((e) => e.eventId === selectedEventId) ?? null;
  }, [scenario.events, selectedEventId]);

  const selectedImpact = selectedEvent
    ? scenario.impactsByEventId[selectedEvent.eventId] ?? null
    : null;

  const metrics = useMemo(
    () =>
      computeMetrics(
        scenario.companyCount,
        scenario.recordedEventsCount,
        scenario.ranking,
      ),
    [scenario.companyCount, scenario.recordedEventsCount, scenario.ranking],
  );

  const brief = useMemo(
    () => (selectedEvent ? buildBriefSummary(selectedEvent, selectedImpact) : null),
    [selectedEvent, selectedImpact],
  );

  const preview = useMemo(
    () => buildPropagationPreview(selectedImpact, selectedTargetId, selectedPathId),
    [selectedImpact, selectedTargetId, selectedPathId],
  );

  // Aggregate donut counts across industry matrix
  const bandTotals = useMemo(() => {
    const totals = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, NONE: 0 };
    for (const row of scenario.ranking.matrix) {
      totals.CRITICAL += row.counts.CRITICAL ?? 0;
      totals.HIGH += row.counts.HIGH ?? 0;
      totals.MEDIUM += row.counts.MEDIUM ?? 0;
      totals.LOW += row.counts.LOW ?? 0;
      totals.NONE += row.counts.NONE ?? 0;
    }
    const sum = totals.CRITICAL + totals.HIGH + totals.MEDIUM + totals.LOW + totals.NONE;
    return { totals, sum };
  }, [scenario.ranking.matrix]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const companyItems = scenario.ranking.rows
      .filter((r) => r.name.toLowerCase().includes(q) || r.companyId.toLowerCase().includes(q))
      .map((r) => ({ id: r.companyId, label: r.name, kind: "Company" as const }));
    const eventItems = scenario.events
      .filter(
        (e) =>
          (e.description ?? "").toLowerCase().includes(q) ||
          e.eventId.toLowerCase().includes(q),
      )
      .map((e) => ({
        id: e.eventId,
        label: (e.affectedEntities?.[0]?.name ?? e.eventId),
        kind: "Event" as const,
      }));
    return [...companyItems, ...eventItems].slice(0, 6);
  }, [searchQuery, scenario.events, scenario.ranking.rows]);

  function handleScenarioChange(next: OverviewScenarioKey) {
    const nextScenario = OVERVIEW_FIXTURE_SCENARIOS[next];
    const nextEventId = nextScenario.events[0]?.eventId ?? null;
    setScenarioKey(next);
    setSelectedEventId(nextEventId);
    setSelectedTargetId(null);
    setSelectedPathId(null);
    setInspector(null);
    writeHashParams({ scenario: next, eventId: nextEventId, targetId: null, pathId: null });
  }

  function handleSelectEvent(eventId: string) {
    if (!scenario.events.some(event => event.eventId === eventId)) return;
    setSelectedEventId(eventId);
    setSelectedTargetId(null);
    setSelectedPathId(null);
    setInspector(null);
    writeHashParams({ scenario: scenarioKey, eventId, targetId: null, pathId: null });
  }

  function handleSelectTarget(companyId: string, pathId?: string) {
    const resolvedPathId =
      pathId ??
      selectedImpact?.targets.find((t) => t.company.id === companyId)?.pathId ??
      null;
    setSelectedTargetId(companyId);
    setSelectedPathId(resolvedPathId);
    if (selectedEvent && resolvedPathId) {
      setInspector({
        kind: "target",
        eventId: selectedEvent.eventId,
        companyId,
        pathId: resolvedPathId,
      });
    }
    writeHashParams({
      scenario: scenarioKey,
      eventId: selectedEventId,
      targetId: companyId,
      pathId: resolvedPathId,
    });
  }

  const inspectedEvent =
    inspector && (inspector.kind === "event" || inspector.kind === "target")
      ? scenario.events.find((e) => e.eventId === inspector.eventId) ?? null
      : null;
  const inspectedImpact =
    inspector && inspector.kind === "target"
      ? scenario.impactsByEventId[inspector.eventId] ?? null
      : null;
  const inspectedTarget =
    inspector && inspector.kind === "target" && inspectedImpact
      ? inspectedImpact.targets.find((t) => t.company.id === inspector.companyId) ?? null
      : null;
  const inspectedPath =
    inspector && inspector.kind === "target" && inspectedImpact && inspectedTarget
      ? inspectedImpact.paths.find((p) => p.pathId === inspector.pathId) ?? null
      : null;
  const inspectedCompany =
    inspector && inspector.kind === "company"
      ? scenario.ranking.rows.find((r) => r.companyId === inspector.companyId) ?? null
      : null;

  // Build SVG donut arc offsets purely (no mutable outer variable)
  const donutRadius = 28;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutArcs = useMemo(() => {
    const total = Math.max(1, bandTotals.sum);
    return DONUT_SEGMENTS.reduce<
      Array<(typeof DONUT_SEGMENTS)[number] & { count: number; len: number; offset: number }>
    >((acc, seg) => {
      const count = bandTotals.totals[seg.key];
      const len = (count / total) * donutCircumference;
      const prev = acc.at(-1);
      const offset = prev ? prev.offset + prev.len : 0;
      return [...acc, { ...seg, count, len, offset }];
    }, []);
  }, [bandTotals, donutCircumference]);

  return (
    <div className="ov-shell">
      {/* Clean single 56px header — compact fixture pill instead of full yellow banner */}
      <header className="ov-header">
        <a className="ov-brand" href="#/experiment/overview">
          <span className="ov-brand-mark" aria-hidden="true">
            SC
          </span>
          <span>SC Risk</span>
        </a>

        <button
          type="button"
          className="ov-menu-btn"
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          <Menu size={16} aria-hidden="true" />
        </button>

        <nav
          className="ov-nav"
          aria-label="Primary navigation"
          data-open={menuOpen ? "true" : "false"}
        >
          {HEADER_DESTINATIONS.map((dest) => (
            <a
              key={dest.key}
              className="ov-nav-link"
              href={experimentNavHref(dest, scenarioKey)}
              aria-current={dest.active ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {dest.label}
            </a>
          ))}
        </nav>

        <div className="ov-header-tools"><a className="ov-btn" href="#/experiment/live/overview">Live data</a>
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
            {searchOpen && searchQuery.trim() && (
              <div className="ov-search-popover" role="listbox">
                {searchResults.length === 0 ? (
                  <div style={{ padding: 8, fontSize: 12, color: "var(--ov-muted)" }}>
                    No matches
                  </div>
                ) : (
                  searchResults.map((item) => (
                    <button
                      key={`${item.kind}-${item.id}`}
                      type="button"
                      className="ov-search-item"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery("");
                        if (item.kind === "Event") handleSelectEvent(item.id);
                        else setInspector({ kind: "company", companyId: item.id });
                      }}
                    >
                      <span>{item.label}</span>
                      <span className="ov-badge" data-tone="none">
                        {item.kind}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="ov-fixture-pill" title="Experimental prototype using isolated fixture data">
            <span>Fixture:</span>
            <select
              className="ov-fixture-select"
              aria-label="Prototype scenario"
              value={scenarioKey}
              onChange={(e) => handleScenarioChange(resolveScenarioKey(e.target.value))}
            >
              <option value="h3-controlled">H3 flow</option>
              <option value="sparse">Sparse</option>
              <option value="empty">Empty</option>
            </select>
          </div>

          <button
            type="button"
            className="ov-icon-btn"
            aria-label="Reset selection"
            title="Reset selection"
            onClick={() => {
              setSelectedTargetId(null);
              setSelectedPathId(null);
              setInspector(null);
              writeHashParams({ scenario: scenarioKey, eventId: selectedEventId, targetId: null, pathId: null });
            }}
          >
            <RefreshCw size={14} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="ov-body">
        <main className="ov-workspace">
          <div className="ov-container">
            {/* Hero Stage: Left column (2×2 KPI Card + Disruptions) | Dominant Supply Chain Graph */}
            <div className="ov-stage">
              <div className="ov-left-col">
                <OverviewMetrics
                  metrics={metrics}
                  populationCount={scenario.ranking.populationCount}
                />

                <RecentDisruptions
                  allEventsHref={experimentEventsHref(scenarioKey)}
                  events={scenario.events.slice(0, TOP_EVENTS_LIMIT)}
                  selectedEventId={selectedEventId}
                  onSelectEvent={handleSelectEvent}
                />
              </div>

              <PropagationPreview
                key={scenarioKey}
                scenarioKey={scenarioKey}
                brief={brief}
                eventId={selectedEvent?.eventId ?? null}
                preview={preview}
                selectedTargetId={selectedTargetId}
                onSelectEvent={handleSelectEvent}
                onSelectTarget={handleSelectTarget}
                onInspectEvent={() => {
                  if (selectedEvent) {
                    setInspector({ kind: "event", eventId: selectedEvent.eventId });
                  }
                }}
              />
            </div>

            {/* 3. Visual Analytics Row: Donut + Stacked Industry Bars + Top Risk Bars */}
            <div className="ov-analytics-grid">
              <section className="ov-vis-card" aria-label="Risk distribution">
                <div className="ov-card-head">
                  <h2 className="ov-card-title">Distribution</h2>
                  <span style={{ fontSize: 11, color: "var(--ov-muted)" }}>
                    {bandTotals.sum} total
                  </span>
                </div>

                <div className="ov-donut-wrap">
                  <svg width="74" height="74" viewBox="0 0 74 74" role="img" aria-label="Company risk band distribution">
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
                      {bandTotals.sum}
                    </text>
                  </svg>

                  <ul className="ov-donut-legend">
                    {DONUT_SEGMENTS.map((seg) => (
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
                          {bandTotals.totals[seg.key]}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>

              <IndustryContext matrix={scenario.ranking.matrix} heatmapHref={experimentRiskHref(scenarioKey,{lens:"heatmap"})} />

              <CurrentRiskRanking
                analysisHref={experimentRiskHref(scenarioKey)}
                rows={scenario.ranking.rows.slice(0, Math.min(4, TOP_RANKING_LIMIT))}
                onInspectCompany={(companyId) =>
                  setInspector({ kind: "company", companyId })
                }
              />
            </div>
          </div>
        </main>

        {/* Contextual Slide-Over Inspector — ALL text, math trace & evidence live here */}
        {inspector && (
          <aside className="ov-inspector" aria-label="Details and evidence">
            <div className="ov-inspector-head">
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ov-muted)", textTransform: "uppercase" }}>
                  {inspector.kind === "target"
                    ? "Impact trace"
                    : inspector.kind === "event"
                      ? "Event brief"
                      : "Company profile"}
                </div>
                <h2 style={{ margin: "2px 0 0", fontSize: 16, fontWeight: 700 }}>
                  {inspector.kind === "target"
                    ? inspectedTarget?.company.name ?? inspector.companyId
                    : inspector.kind === "event"
                      ? inspectedEvent?.eventId ?? inspector.eventId
                      : inspectedCompany?.name ?? inspector.companyId}
                </h2>
              </div>
              <button
                type="button"
                className="ov-icon-btn"
                aria-label="Close details"
                onClick={() => setInspector(null)}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            {inspector.kind === "target" && inspectedTarget && inspectedPath && (
              <>
                <dl className="ov-inspector-dl">
                  <dt>Hop</dt>
                  <dd className="ov-num">H{inspectedTarget.hop}</dd>
                  <dt>Risk band</dt>
                  <dd>
                    <span
                      className="ov-badge"
                      data-tone={riskBandTone(inspectedTarget.riskLevel ?? "UNKNOWN")}
                    >
                      {riskBandLabel(inspectedTarget.riskLevel ?? "UNKNOWN")}
                    </span>
                  </dd>
                  <dt>Initial (R0)</dt>
                  <dd className="ov-num">{formatScore(inspectedPath.trace.initialRisk)}</dd>
                  <dt>Dependency</dt>
                  <dd className="ov-num">{formatScore(inspectedPath.trace.combinedPathDependency)}</dd>
                  <dt>Decay</dt>
                  <dd className="ov-num">{formatScore(inspectedPath.trace.distanceDecay)}</dd>
                  <dt>Propagated</dt>
                  <dd className="ov-num" style={{ fontWeight: 700 }}>
                    {formatScore(inspectedTarget.propagatedRisk)}
                  </dd>
                </dl>

                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ov-muted)", textTransform: "uppercase", marginBottom: 4 }}>
                    Path
                  </div>
                  <div style={{ fontSize: 12, color: "var(--ov-secondary)" }}>
                    {inspectedPath.nodes.map((n) => n.name).join(" → ")}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ov-muted)", textTransform: "uppercase", marginBottom: 4 }}>
                    Edge evidence
                  </div>
                  {inspectedPath.edges && inspectedPath.edges.length > 0 ? (
                    <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: "var(--ov-secondary)" }}>
                      {inspectedPath.edges.map((edge) => (
                        <li key={edge.id} style={{ marginBottom: 4 }}>
                          {edge.sourceCompanyId} → {edge.targetCompanyId} (w={edge.dependencyWeight},{" "}
                          {edge.weightSource})
                        </li>
                      ))}
                    </ul>
                  ) : inspectedTarget.hop === 0 ? (
                    <div style={{ fontSize: 12, color: "var(--ov-muted)" }}>
                      Direct Event → Company link.
                    </div>
                  ) : (
                    <span className="ov-badge" data-tone="unknown">
                      Partial evidence · edges omitted
                    </span>
                  )}
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a
                    className="ov-btn ov-btn-primary"
                    href={experimentNetworkHref(scenarioKey, { eventId: inspector.eventId,
                      targetId: inspector.companyId,
                      pathId: inspector.pathId,
                    })}
                  >
                    Open in Network
                  </a>
                  <a className="ov-btn" href={experimentCompaniesHref(scenarioKey, inspector.companyId)}>
                    Company
                  </a>
                </div>
              </>
            )}

            {inspector.kind === "event" && inspectedEvent && (
              <>
                <div style={{ fontSize: 13, lineHeight: 20, color: "var(--ov-ink)" }}>
                  {inspectedEvent.description}
                </div>
                <dl className="ov-inspector-dl">
                  <dt>Severity</dt>
                  <dd>
                    <span className="ov-badge" data-tone={riskBandTone(inspectedEvent.severity)}>
                      {riskBandLabel(inspectedEvent.severity)}
                    </span>
                  </dd>
                  <dt>Timestamp</dt>
                  <dd>{formatUtcTimestamp(inspectedEvent.timestamp)}</dd>
                  <dt>Source</dt>
                  <dd>{inspectedEvent.source}</dd>
                  <dt>Evidence</dt>
                  <dd>{inspectedEvent.evidence?.availability ?? "UNAVAILABLE"}</dd>
                  <dt>Confidence</dt>
                  <dd className="ov-num">
                    {inspectedEvent.confidence !== undefined
                      ? `${Math.round(inspectedEvent.confidence * 100)}%`
                      : "Not available"}
                  </dd>
                </dl>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a className="ov-btn ov-btn-primary" href={experimentEventsHref(scenarioKey, inspectedEvent.eventId)}>
                    Open event
                  </a>
                  {safeHttpUrl(inspectedEvent.sourceUrl) && (
                    <a
                      className="ov-btn"
                      href={safeHttpUrl(inspectedEvent.sourceUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Source URL
                    </a>
                  )}
                </div>
              </>
            )}

            {inspector.kind === "company" && inspectedCompany && (
              <>
                <dl className="ov-inspector-dl">
                  <dt>Current risk</dt>
                  <dd className="ov-num" style={{ fontWeight: 700 }}>
                    {formatScore(inspectedCompany.currentRisk)}
                  </dd>
                  <dt>Risk band</dt>
                  <dd>
                    <span className="ov-badge" data-tone={riskBandTone(inspectedCompany.riskLevel)}>
                      {riskBandLabel(inspectedCompany.riskLevel)}
                    </span>
                  </dd>
                  <dt>Events</dt>
                  <dd className="ov-num">{inspectedCompany.contributingEventCount}</dd>
                  <dt>Industries</dt>
                  <dd>{inspectedCompany.industries.map((i) => i.name).join(", ") || "Unassigned"}</dd>
                </dl>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a
                    className="ov-btn ov-btn-primary"
                    href={experimentRiskHref(scenarioKey, {companyId:inspectedCompany.companyId})}
                  >
                    Analyze risk
                  </a>
                  <a className="ov-btn" href={experimentCompaniesHref(scenarioKey, inspectedCompany.companyId)}>
                    Open company
                  </a>
                </div>
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
