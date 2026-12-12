import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ImpactAnalysis, ImpactTarget, SupplyChainEvent } from "../../domain/types";
import type { NetworkUrlState } from "../../router/networkState";
import { useCompany, useCompanyImpact, useEvent, useEventImpact } from "../../query/hooks";
import { GraphCanvas } from "../../graph/GraphCanvas";
import { impactMetric, impactVisibility, projectImpact, replayHighlight } from "../../graph/impactProjection";
import { type GraphSelection } from "../../graph/structureProjection";
import { Button } from "../../components/ui/Button";
import { useUiStore } from "../../state/uiStore";
import "./ImpactWorkspace.css";

type Props = { state: NetworkUrlState; selectedId: string | null; highlightedPathId: string | null;
  onSelect: (target: ImpactTarget) => void; onRestore: (target: ImpactTarget) => void; onClear: () => void; onRingChange: (ring: NetworkUrlState['ring']) => void; resetVersion: number };

function Notice({ title, text, error = false }: { title: string; text: string; error?: boolean }) {
  return <div className="network-canvas network-canvas--state"><div className="network-canvas-header"><strong>{title}</strong></div>
    <div className="phase2-network-state" role={error ? "alert" : "status"}><div><strong>{title}</strong><span>{text}</span></div></div></div>;
}

export function ImpactWorkspace(props: Props) {
  const { state } = props;
  const companyId = state.focusType === "Company" ? state.focusId : undefined;
  const eventId = state.focusType === "Event" && (!state.eventId || state.eventId === state.focusId) ? state.focusId : undefined;
  const companyImpact = useCompanyImpact(companyId, state.maxHops, true);
  const eventImpact = useEventImpact(eventId, state.maxHops, true);
  const company = useCompany(companyId);
  const event = useEvent(eventId);
  const query = companyId ? companyImpact : eventId ? eventImpact : undefined;
  if (!query) return <Notice title="Impact origin not supported" text="Choose a canonical Company or Event origin. Conflicting or unsupported IDs are preserved, never replaced." />;
  if (query.isError) return <Notice title="Impact data unavailable" text={(query.error instanceof Error ? query.error.message : "Backend error") + ". No alternative origin or path is substituted."} error />;
  if (query.isPending) return <Notice title="Loading Impact analysis" text="Retrieving authoritative hop-bounded propagation." />;
  const data = query.data;
  if (!data || data.origin.id !== state.focusId || data.origin.kind !== state.focusType || (!query.isPlaceholderData && data.maxHops !== state.maxHops)) return <Notice title="Impact data unavailable" text="No matching origin and hop scope returned." error />;
  return <ImpactResult key={data.origin.kind + ":" + data.origin.id} {...props} analysis={data}
    originName={companyId ? company.data?.name ?? data.origin.name : event.data?.eventType ?? data.origin.name}
    event={eventId ? event.data : undefined} stale={!!query.isPlaceholderData} updatedAt={query.dataUpdatedAt} onRefresh={()=>void query.refetch()} refreshing={query.isFetching} cached={query.isStale} />;
}

export function ImpactResult({ state, analysis, originName, event, stale, updatedAt, selectedId, highlightedPathId, onSelect, onRestore, onClear, onRingChange, resetVersion, onRefresh, refreshing=false,cached=false }: Props & {
  analysis: ImpactAnalysis; originName: string; event?: SupplyChainEvent; stale: boolean; updatedAt: number; onRefresh?:()=>void; refreshing?:boolean;cached?:boolean;
}) {
  const [filters, setFilters] = useState({ reset: resetVersion, metric: "ALL" });
  const ring = state.ring !== undefined && state.ring <= analysis.maxHops ? String(state.ring) : "ALL";
  const metric = filters.reset === resetVersion ? filters.metric : "ALL";
  const [replay, setReplay] = useState<{ scope: string; stage: number; running: boolean } | null>(null);
  const result = useMemo(() => {
    try { return { projection: projectImpact({ ...analysis, origin: { ...analysis.origin, name: originName } }), error: null }; }
    catch (error) { return { projection: null, error: error instanceof Error ? error.message : "Malformed Impact response." }; }
  }, [analysis, originName]);
  const projection = result.projection;
  const eventMode = analysis.metricType === "PROPAGATED_RISK";
  const metricName = eventMode ? "Propagated Event Risk" : "Transmission Factor";
  const visibleTargets = useMemo(() => analysis.targets.filter(target => (ring === "ALL" || String(target.hop) === ring) &&
    (metric === "ALL" || (eventMode ? (target.riskLevel ?? "UNKNOWN") === metric : metric === "zero" ? target.transmissionFactor === 0 : metric === "low" ? (target.transmissionFactor ?? 0) > 0 && (target.transmissionFactor ?? 0) < .5 : (target.transmissionFactor ?? 0) >= .5))), [analysis, ring, metric, eventMode]);
  const selected = visibleTargets.find(target => target.company.id === state.selectedTargetId && (!state.pathId || target.pathId === state.pathId));
  const path = selected ? analysis.paths.find(item => item.pathId === selected.pathId) : undefined;
  const scope = JSON.stringify([projection?.topologyKey, state.maxHops, resetVersion, ring, metric, state.selectedTargetId, state.pathId]);
  const activeReplay = replay?.scope === scope ? replay : null;
  useEffect(() => {
    if (!replay || replay.scope === scope) return;
    const timer = window.setTimeout(() => setReplay(current => current?.scope !== scope ? null : current), 0);
    return () => window.clearTimeout(timer);
  }, [replay, scope]);
  useEffect(() => {
    if (!activeReplay?.running || stale) return;
    const timer = window.setTimeout(() => {
      setReplay(current => current?.scope === scope && current.running
        ? { ...current, stage: Math.min(current.stage + 1, analysis.maxHops), running: current.stage + 1 < analysis.maxHops } : current);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [activeReplay, scope, analysis.maxHops, stale]);

  useEffect(() => {
    if (!projection || stale) return;
    if (!state.selectedTargetId) {
      const current = useUiStore.getState();
      if (current.inspectorRef?.context?.impactOriginId === analysis.origin.id && current.inspectorRef.context.impactOriginType === analysis.origin.kind) current.clearSelection();
      return;
    }
    if (!selected) { onClear(); return; }
    // Restore is idempotent and refreshes scope after a successful hop change.
    onRestore(selected);
  }, [projection, stale, state.selectedTargetId, selected, selectedId, highlightedPathId, onClear, onRestore, analysis.origin.id, analysis.origin.kind]);
  const visible = useMemo(() => projection ? impactVisibility(projection, visibleTargets, path, ring === "ALL" && metric === "ALL") : null, [projection, visibleTargets, path, ring, metric]);
  const emphasis = useMemo(() => projection ? activeReplay ? replayHighlight(projection, activeReplay.stage) : path ? projection.pathIds.get(path.pathId) : undefined : undefined, [projection, activeReplay, path]);
  if (!projection || !visible) return <Notice title="Malformed Impact data" text={(result.error ?? "Projection unavailable") + " No edges or scores are fabricated."} error />;
  const select = (target: ImpactTarget) => { if (!stale) { setReplay(null); onSelect(target); } };
  const graphSelect = (selection: GraphSelection) => {
    if (selection.kind !== "node") return; // edges are evidence, not guessed target selections
    const node = projection.nodes.find(n => n.id === selection.id);
    const target = visibleTargets.find(t => t.company.id === node?.entityId);
    if (target) select(target);
  };
  const selection = selected ? { kind: "node" as const, id: "company:" + selected.company.id } : null;
  const counts = Array.from({ length: analysis.maxHops + 1 }, (_, hop) => ({ hop, count: analysis.targets.filter(t => t.hop === hop).length }));
  const changeFilter = (next: {ring?: string; metric?: string}) => { setReplay(null); setFilters({ reset: resetVersion, metric: next.metric ?? metric }); if (next.ring !== undefined) onRingChange(next.ring === "ALL" ? undefined : Number(next.ring) as 0|1|2|3); };
  const display = (value: number | undefined) => value === undefined ? "Not available" : value.toFixed(3);
  const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  return <div className="network-canvas production-structure impact-canvas" aria-busy={stale}>
    <div className="structure-notice">{refreshing?"Refreshing propagation… ":cached?"Cached propagation — refresh for current graph. ":"Returned propagation. "}{onRefresh&&<button type="button" className="structure-filter-clear" disabled={refreshing} onClick={onRefresh}>Refresh Impact</button>}</div>
    <div className="network-canvas-header"><div><strong>{originName}</strong><span className="metadata-text">IMPACT · MAX {analysis.maxHops} HOPS</span></div>
      <div data-testid="impact-counts">{visibleTargets.length} / {analysis.targets.length} returned targets · {metricName}</div></div>
    <div className="impact-live-origin">
      <div><strong>{analysis.origin.kind} origin</strong><p>{originName} · {analysis.origin.id}</p>
      {eventMode && <p>Severity: {event?.severity ?? analysis.severity ?? "Unknown"} · Classifier confidence: {event?.confidence === undefined ? "Not available" : (event.confidence * 100).toFixed(1) + "%"}</p>}
      <p>Retrieved: {updatedAt ? new Date(updatedAt).toLocaleString() : "Not available"}</p></div>
      <Link to={eventMode ? "/events/" + encodeURIComponent(analysis.origin.id) : "/companies/" + encodeURIComponent(analysis.origin.id)}>{eventMode ? "Open Event" : "Open Profile"}</Link>
    </div>
    {stale && <p className="structure-notice" role="status">Loading max hops {state.maxHops}; previous scope {analysis.maxHops} is shown. Selection paused.</p>}
    <div className="structure-filters" role="group" aria-label="Impact filters">
      <label className="live-network-select">Show Ring<select aria-label="Show Ring" value={ring} disabled={stale} onChange={e => changeFilter({ring:e.target.value})}><option value="ALL">All</option>{counts.map(({hop,count}) => <option key={hop} value={hop}>H{hop} ({count})</option>)}</select></label>
      <label className="live-network-select">{eventMode ? "Event risk level" : "Transmission factor range"}<select aria-label={eventMode ? "Event risk level" : "Transmission factor range"} value={metric} disabled={stale} onChange={e => changeFilter({metric:e.target.value})}>
        <option value="ALL">All</option>{eventMode ? ["NONE","LOW","MEDIUM","HIGH","CRITICAL","UNKNOWN"].map(level => <option key={level}>{level}</option>) : <><option value="zero">0</option><option value="low">Above 0, below 0.5</option><option value="high">0.5–1</option></>}</select></label>
      <Button variant="ghost" disabled={stale || (ring === "ALL" && metric === "ALL")} onClick={() => changeFilter({ring:"ALL",metric:"ALL"})}>Clear Filters</Button>
      <Button variant="secondary" disabled={stale || !analysis.targets.length} onClick={() => setReplay({ scope, stage: reduced() ? analysis.maxHops : 0, running: !reduced() })}>Replay Propagation</Button>
      <Button variant="ghost" disabled={!activeReplay?.running} onClick={() => setReplay(null)}>Stop Replay</Button>
      <Button variant="ghost" disabled={stale || !analysis.targets.length} onClick={() => setReplay({scope, stage: Math.min((activeReplay?.stage ?? -1) + 1, analysis.maxHops), running:false})}>Next Hop</Button>
      <span role="status" data-testid="replay-stage">{activeReplay ? "Replay H" + activeReplay.stage + (activeReplay.running ? " · running" : " · paused / complete") : "Replay idle"}</span>
    </div>
    {eventMode && <div className="impact-level-legend" aria-label="Event score band legend">{[["NONE","#94A3B8"],["LOW","#34D399"],["MEDIUM","#EAB308"],["HIGH","#FB923C"],["CRITICAL","#F87171"],["UNKNOWN","#94A3B8"]].map(([label,color]) => <span key={label}><i style={{backgroundColor:color}} aria-hidden="true"/>{label}</span>)}</div>}
    <div className="impact-hop-counts">{counts.map(({hop,count}) => <span key={hop}>H{hop}: {count}{hop === 0 && !eventMode ? " targets (origin separate)" : ""}</span>)}</div>
    <GraphCanvas projection={projection} visible={visible} selection={selection} mode="impact" emphasisIds={emphasis}
      resetVersion={resetVersion} stale={stale} onSelect={graphSelect} onClear={onClear} />
    <div className="structure-notice">{eventMode ? "Backend Event score bands, distinct from aggregate risk and classifier confidence." : "Transmission factor is propagation strength under unit starting risk. Range filters are presentation only, not risk severity."} One strongest representative path per target; no additional paths inferred. Direct origins stay visible; selecting a visible target reveals its full returned path even if intermediate nodes do not match the filter. Replay reveals a computed result, not real propagation time.</div>
    {projection.partialPaths.size > 0 && <p className="structure-notice" role="status">Partial path evidence: exact relationship IDs unavailable for {projection.partialPaths.size} returned path(s). Text retained; no unsupported edges drawn.</p>}
    <div className="impact-live-details">
      <section className="structure-list"><h3>Returned targets</h3><div className="structure-list-content" role="group" aria-label="Impact targets">
        {visibleTargets.length === 0 && <p>{analysis.targets.length === 0 ? "No affected targets returned" : "No targets match the current filters."}</p>}
        {visibleTargets.map(target => <button type="button" className="structure-item live-impact-target" key={target.company.id} disabled={stale} aria-pressed={selected?.company.id === target.company.id} data-impact-target={target.company.id} onClick={() => select(target)}>
          <span><strong>{target.company.name}</strong><small>H{target.hop} · {target.company.id}</small></span>
          <span><strong>{display(impactMetric(analysis,target))}</strong><small>{eventMode ? target.riskLevel ?? "UNKNOWN" : "Transmission factor"}</small></span>
        </button>)}
      </div></section>
      <section className="structure-list impact-trace" aria-label="Selected calculation trace"><h3>Selected path · {metricName}</h3>
        {path && selected ? <><p>{path.nodes.map(node => node.name).join(" → ")}</p>
          <p>Target: {selected.company.id} · H{selected.hop} · Origin: {analysis.origin.id}</p>
          <dl>{eventMode && <><dt>Initial Risk</dt><dd>{display(path.trace.initialRisk)}</dd></>}<dt>Combined Path Dependency</dt><dd>{display(path.trace.combinedPathDependency)}</dd><dt>Distance Decay</dt><dd>{display(path.trace.distanceDecay)}</dd><dt>{metricName}</dt><dd>{display(impactMetric(analysis,selected))}</dd></dl>
          <Link to={"/companies/" + encodeURIComponent(selected.company.id)}>Open target profile</Link>
          <Link to={"/network?mode=structure&focusType=Company&focusId=" + encodeURIComponent(selected.company.id) + "&depth=1"}>Explore target Structure</Link>
        </> : <p>Select a returned target to inspect its trace and evidence.</p>}
      </section>
    </div>
    <details className="structure-list impact-edge-list"><summary>Visible authoritative path edges ({visible.edges.length})</summary><div className="structure-list-content">{visible.edges.length ? visible.edges.map(edge => <div key={edge.id} className="structure-item"><span><strong>{edge.sourceId} → {edge.targetId}</strong><small>{edge.id}</small><small>Weight: {display(edge.weight)} · {edge.weightSource ?? "Not available"} · Evidence: {edge.evidence?.availability ?? "UNAVAILABLE"}</small></span></div>) : <p>No exact supply edges in the current view.</p>}</div></details>
  </div>;
}
