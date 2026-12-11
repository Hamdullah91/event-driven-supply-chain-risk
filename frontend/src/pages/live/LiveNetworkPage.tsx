import { useEffect, useMemo, useState } from "react";
import { GitBranch, RotateCcw, Search, ShieldAlert } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import type { EntityType, ImpactAnalysis, ImpactTarget, SearchResult } from "../../domain/types";
import { useCompany, useCompanyImpact, useEntitySearch, useEvent, useEventImpact } from "../../query/hooks";
import { parseNetworkUrlState, serializeNetworkUrlState, type NetworkMode, type NetworkUrlState } from "../../router/networkState";
import { useUiStore } from "../../state/uiStore";
import { StructureWorkspace } from "./StructureWorkspace";

import "../NetworkPage.css";
import "../NetworkPhase2.css";
import "./LiveNetworkPage.css";

type Position = { x: number; y: number };
type FocusFilter = "ALL" | EntityType;

export function LiveNetworkPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const state = parseNetworkUrlState(searchParams);
  const setInspectorRef = useUiStore((store) => store.setInspectorRef);
  const inspectorRef = useUiStore((store) => store.inspectorRef);
  const selectedId = useUiStore((store) => store.selectedGraphObjectId);
  const highlightedPathId = useUiStore((store) => store.highlightedPathId);
  const setSelectedId = useUiStore((store) => store.setSelectedGraphObjectId);
  const setHighlightedPathId = useUiStore((store) => store.setHighlightedPathId);
  const clearSelection = useUiStore((store) => store.clearSelection);
  const [focusQuery, setFocusQuery] = useState("");
  const [debouncedFocusQuery, setDebouncedFocusQuery] = useState("");
  const [nodeTypeFilter, setNodeTypeFilter] = useState<FocusFilter>("ALL");
  const [relationshipFilter, setRelationshipFilter] = useState("ALL");
  const [resetVersion, setResetVersion] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedFocusQuery(focusQuery.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [focusQuery]);

  const search = useEntitySearch(debouncedFocusQuery, 20);
  const updateUrl = (next: NetworkUrlState) => setSearchParams(serializeNetworkUrlState(next));

  const restoreImpactTarget = (target: ImpactTarget) => {
    setSelectedId(target.company.id);
    setHighlightedPathId(target.pathId);
    setInspectorRef({ kind: "entity", id: target.company.id, entityType: "Company", name: target.company.name });
  };

  const selectImpactTarget = (target: ImpactTarget) => {
    restoreImpactTarget(target);
    updateUrl({ ...state, selectedTargetId: target.company.id, pathId: target.pathId });
  };

  const clearImpactSelection = () => {
    updateUrl({ ...state, selectedTargetId: undefined, pathId: undefined });
    clearSelection();
  };

  const changeMode = (mode: NetworkMode) => {
    if (mode === state.mode) return;
    updateUrl({
      ...state,
      mode,
      selectedTargetId: undefined,
      pathId: undefined,
      ...(mode === "impact" && state.focusType === "Event" && state.focusId ? { eventId: state.focusId } : {}),
    });
    setNodeTypeFilter("ALL");
    setRelationshipFilter("ALL");
    clearSelection();
  };

  const chooseFocus = (result: SearchResult) => {
    const type = result.entity.type;
    updateUrl({
      ...state,
      focusType: type,
      focusId: result.entity.id,
      selectedTargetId: undefined,
      pathId: undefined,
      ...(type === "Event" ? { eventId: result.entity.id } : { eventId: undefined }),
    });
    setFocusQuery("");
    setNodeTypeFilter("ALL");
    setRelationshipFilter("ALL");
    clearSelection();
  };

  const changeDepth = (value: 1 | 2 | 3) => {
    // Preserve an Impact selection while the new hop-bounded result loads.
    // ImpactWorkspace clears it only if the selected target/path is absent
    // from the authoritative response at the new max-hop limit.
    updateUrl({
      ...state,
      ...(state.mode === "structure" ? { depth: value } : { maxHops: value }),
    });
  };

  const reset = () => {
    updateUrl({ ...state, depth: 1, maxHops: 1, selectedTargetId: undefined, pathId: undefined });
    setNodeTypeFilter("ALL");
    setRelationshipFilter("ALL");
    setResetVersion(version => version + 1);
    clearSelection();
  };

  return (
    <div className="network-page">
      <header className="network-header">
        <div><div className="network-title-context"><span className="metadata-text">GRAPH INVESTIGATION</span><span className="demo-badge">LIVE DATA</span></div><h1 className="page-title">Network</h1><p className="body-text network-subtitle">Structure answers how entities connect. Impact answers where a disruption propagates. These are separate live data products.</p></div>
        <div className="network-mode-switch" role="group" aria-label="Network mode"><button type="button" className={`network-mode-button${state.mode === "structure" ? " is-active" : ""}`} onClick={() => changeMode("structure")}>STRUCTURE</button><button type="button" className={`network-mode-button${state.mode === "impact" ? " is-active" : ""}`} onClick={() => changeMode("impact")}>IMPACT</button></div>
      </header>

      <section className="network-toolbar" aria-label="Network controls">
        <div className="network-focus-control"><Search size={14} aria-hidden="true" /><input value={focusQuery} onChange={(event) => setFocusQuery(event.target.value)} placeholder={state.focusId ? "Change focus…" : "Choose focus…"} aria-label="Focus Network" /><small>{state.focusType ?? "None"}</small>{focusQuery.trim().length >= 2 && <div className="network-focus-results">{search.isPending || focusQuery.trim() !== debouncedFocusQuery ? <div className="network-focus-empty">Searching live graph…</div> : search.isError ? <div className="network-focus-empty">Search unavailable. Current focus is unchanged.</div> : search.data?.length ? search.data.map((result) => <button type="button" key={`${result.entity.type}:${result.entity.id}`} onClick={() => chooseFocus(result)}><strong>{result.entity.name}</strong><span>{result.entity.type} · {result.entity.id}</span></button>) : <div className="network-focus-empty">No matching entity.</div>}</div>}</div>
        <span className="network-toolbar-divider" />
        <div className="network-control-group"><span className="network-control-label">{state.mode === "structure" ? "Depth" : "Max Hops"}</span>{([1, 2, 3] as const).map((value) => <button type="button" className={`depth-button${(state.mode === "structure" ? state.depth : state.maxHops) === value ? " is-active" : ""}`} key={value} onClick={() => changeDepth(value)}>{value}</button>)}</div>
        {state.mode === "structure" && <Button variant="secondary" disabled={state.focusType !== "Company" || !state.focusId || state.depth === 3} onClick={() => { if (state.depth < 3) changeDepth((state.depth + 1) as 2 | 3); }}>Expand 1 Hop</Button>}
        <div className="network-toolbar-spacer" /><Button variant="ghost" icon={<RotateCcw size={14} />} onClick={reset}>Reset</Button>
      </section>

      {!state.focusId || !state.focusType ? <NetworkState title="Choose a focus" detail="Use live graph search to choose an entity. Search typing alone never replaces the current analytical focus." />
        : state.mode === "structure" ? <StructureWorkspace
          state={state} nodeTypeFilter={nodeTypeFilter} relationshipFilter={relationshipFilter}
          onNodeTypeFilter={setNodeTypeFilter} onRelationshipFilter={setRelationshipFilter}
          inspectorRef={inspectorRef} resetVersion={resetVersion} />
        : <ImpactWorkspace state={state} selectedId={selectedId} highlightedPathId={highlightedPathId} onSelect={selectImpactTarget} onRestore={restoreImpactTarget} onClear={clearImpactSelection} />}
    </div>
  );
}

function ImpactWorkspace({ state, selectedId, highlightedPathId, onSelect, onRestore, onClear }: { state: NetworkUrlState; selectedId: string | null; highlightedPathId: string | null; onSelect: (target: ImpactTarget) => void; onRestore: (target: ImpactTarget) => void; onClear: () => void }) {
  const companyImpact = useCompanyImpact(state.focusType === "Company" ? state.focusId : undefined, state.maxHops);
  const eventImpact = useEventImpact(state.focusType === "Event" ? state.eventId ?? state.focusId : undefined, state.maxHops);
  const company = useCompany(state.focusType === "Company" ? state.focusId : undefined);
  const event = useEvent(state.focusType === "Event" ? state.eventId ?? state.focusId : undefined);
  const query = state.focusType === "Company" ? companyImpact : state.focusType === "Event" ? eventImpact : undefined;
  const analysis = query?.data;
  const urlTarget = useMemo(() => analysis?.targets.find((target) => target.company.id === state.selectedTargetId && (!state.pathId || target.pathId === state.pathId)), [analysis, state.pathId, state.selectedTargetId]);

  useEffect(() => {
    // Wait for a successful response before deciding that a URL-restored
    // selection is invalid. A pending request or API error must not erase it.
    if (!analysis || !state.selectedTargetId) return;

    if (!urlTarget) {
      onClear();
      return;
    }

    if (selectedId !== urlTarget.company.id || highlightedPathId !== urlTarget.pathId) {
      onRestore(urlTarget);
    }
  }, [
    analysis,
    highlightedPathId,
    onClear,
    onRestore,
    selectedId,
    state.selectedTargetId,
    urlTarget,
  ]);

  if (state.focusType !== "Company" && state.focusType !== "Event") return <NetworkState title="Impact origin not supported" detail={`Impact requires a Company or Event origin. ${state.focusType ?? "Unknown"}:${state.focusId} remains preserved; no origin is substituted.`} />;
  if (query?.isPending) return <NetworkState title="Loading Impact analysis" detail="Retrieving backend-authoritative propagation results…" />;
  if (query?.isError) return <NetworkState title="Impact data unavailable" detail={`${errorText(query.error)} The requested origin is preserved and no TSMC or other demo path is substituted.`} error />;
  if (!analysis) return <NetworkState title="Impact data unavailable" detail="No propagation response was returned for this origin." />;

  const originName = state.focusType === "Company" ? company.data?.name ?? state.focusId ?? "Company" : String(event.data?.eventType ?? state.focusId ?? "Event");
  return <ImpactCanvas analysis={analysis} originName={originName} selectedId={selectedId} highlightedPathId={highlightedPathId} onSelect={onSelect} onClear={onClear} />;
}

function ImpactCanvas({ analysis, originName, selectedId, highlightedPathId, onSelect, onClear }: { analysis: ImpactAnalysis; originName: string; selectedId: string | null; highlightedPathId: string | null; onSelect: (target: ImpactTarget) => void; onClear: () => void }) {
  const highlightedPath = analysis.paths.find((path) => path.pathId === highlightedPathId);
  return <div className="network-canvas impact-canvas"><div className="network-canvas-header"><div><strong>{originName}</strong><span className="metadata-text">IMPACT · MAX {analysis.maxHops} HOPS</span></div><div className="network-canvas-actions"><span>{analysis.targets.length} returned targets · {analysis.metricType === "TRANSMISSION_FACTOR" ? "Transmission Factor" : "Propagated Risk"}</span>{selectedId && <Button variant="ghost" onClick={onClear}>Clear Highlight</Button>}</div></div><div className="impact-surface"><div className="impact-origin-card"><strong>Origin</strong><span>{originName}</span><span>{analysis.origin.kind}</span></div><div className="blast-radius-stage"><div className="blast-ring blast-ring--one"><span className="blast-ring-label">HOP 1</span></div>{analysis.maxHops >= 2 && <div className="blast-ring blast-ring--two"><span className="blast-ring-label">HOP 2</span></div>}{analysis.maxHops >= 3 && <div className="blast-ring blast-ring--three"><span className="blast-ring-label">HOP 3</span></div>}<div className="blast-origin-node"><strong>{originName}</strong><span>{analysis.origin.kind}</span></div>{analysis.targets.map((target, index) => { const position = impactPosition(target.hop, index, analysis.targets); const metric = analysis.metricType === "TRANSMISSION_FACTOR" ? target.transmissionFactor : target.propagatedRisk; return <button type="button" className={`impact-company live-impact-company${selectedId === target.company.id ? " is-selected" : ""}`} style={{ left: `${position.x}%`, top: `${position.y}%` }} key={`${target.company.id}:${target.pathId}`} onClick={() => onSelect(target)}><span className="impact-company-node" /><span className="impact-company-copy"><strong>{target.company.name}</strong><span>Hop {target.hop}</span><span>{analysis.metricType === "TRANSMISSION_FACTOR" ? "Transmission Factor" : "Propagated Risk"}: {metric === undefined ? "—" : metric.toFixed(3)}</span></span></button>; })}{analysis.targets.length === 0 && <div className="phase2-impact-filter-empty"><strong>No affected targets returned</strong><span>The backend returned an empty impact set for this origin and max-hop depth.</span></div>}</div><aside className="impact-context-panel"><div><span className="metadata-text">SELECTED PATH</span><strong>{highlightedPath ? highlightedPath.nodes.map((node) => node.name).join(" → ") : "Select a target"}</strong></div>{highlightedPath ? <><div className="impact-context-grid"><div><span>Hop</span><strong>{highlightedPath.trace.hop}</strong></div>{highlightedPath.trace.initialRisk !== undefined && <div><span>Initial Risk</span><strong>{highlightedPath.trace.initialRisk.toFixed(3)}</strong></div>}{highlightedPath.trace.combinedPathDependency !== undefined && <div><span>Path Dependency</span><strong>{highlightedPath.trace.combinedPathDependency.toFixed(3)}</strong></div>}{highlightedPath.trace.distanceDecay !== undefined && <div><span>Distance Decay</span><strong>{highlightedPath.trace.distanceDecay.toFixed(3)}</strong></div>}{highlightedPath.trace.propagatedRisk !== undefined && <div><span>Propagated Risk</span><strong>{highlightedPath.trace.propagatedRisk.toFixed(3)}</strong></div>}</div><p>{analysis.metricType === "TRANSMISSION_FACTOR" ? "Company-origin Blast Radius uses Transmission Factor. It is not labeled Current Risk." : "Event-origin Impact displays backend-returned propagated risk factors. Direct Hop 0 exposure is valid."}</p></> : <p>Single click selects a target, highlights its returned path, and opens the Inspector. The frontend does not invent alternative paths.</p>}</aside></div><div className="impact-legend"><span>{analysis.metricType === "TRANSMISSION_FACTOR" ? "Transmission Factor = structural propagation strength under unit starting risk" : "Propagated Risk = backend event-risk result"}</span></div></div>;
}

function impactPosition(hop: number, index: number, targets: ImpactTarget[]): Position {
  const sameHop = targets.filter((target) => target.hop === hop);
  const positionInHop = sameHop.findIndex((target) => target === targets[index]);
  const count = Math.max(1, sameHop.length);
  const xByHop: Record<number, number> = { 0: 55, 1: 64, 2: 76, 3: 87 };
  const y = 18 + ((positionInHop + 1) * 64) / (count + 1);
  return { x: xByHop[hop] ?? 88, y };
}

function NetworkState({ title, detail, error = false }: { title: string; detail: string; error?: boolean }) {
  return <div className="network-canvas network-canvas--state"><div className="network-canvas-header"><div><strong>{title}</strong><span className="metadata-text">LIVE NETWORK STATE</span></div></div><div className="phase2-network-state" role={error ? "alert" : "status"}>{error ? <ShieldAlert size={20} aria-hidden="true" /> : <GitBranch size={20} aria-hidden="true" />}<div><strong>{title}</strong><span>{detail}</span></div></div></div>;
}

function errorText(error: unknown): string { return error instanceof Error ? error.message : "Unknown backend error."; }
