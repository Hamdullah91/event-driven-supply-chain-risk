import { useEffect, useState } from "react";
import { GitBranch, RotateCcw, Search, ShieldAlert } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import type { EntityType, ImpactTarget, SearchResult } from "../../domain/types";
import { useEntitySearch } from "../../query/hooks";
import { parseNetworkUrlState, serializeNetworkUrlState, type NetworkMode, type NetworkUrlState } from "../../router/networkState";
import { useUiStore } from "../../state/uiStore";
import { StructureWorkspace } from "./StructureWorkspace";
import { ImpactWorkspace } from "./ImpactWorkspace";

import "../NetworkPage.css";
import "../NetworkPhase2.css";
import "./LiveNetworkPage.css";

type FocusFilter = "ALL" | EntityType;

export function LiveNetworkPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const state = parseNetworkUrlState(searchParams);
  const inspectorRef = useUiStore((store) => store.inspectorRef);
  const selectedId = useUiStore((store) => store.selectedGraphObjectId);
  const highlightedPathId = useUiStore((store) => store.highlightedPathId);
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
    if (!state.focusId || (state.focusType !== "Company" && state.focusType !== "Event")) return;
    const current = useUiStore.getState();
    const context = { impactOriginId: state.focusId, impactOriginType: state.focusType, impactMaxHops: state.maxHops, impactPathId: target.pathId };
    if (current.inspectorRef?.id === target.company.id && current.inspectorRef.context?.impactPathId === target.pathId &&
        current.inspectorRef.context.impactMaxHops === state.maxHops && current.inspectorRef.context.impactOriginId === state.focusId &&
        current.inspectorRef.context.impactOriginType === state.focusType && current.selectedGraphObjectId === target.company.id &&
        current.highlightedPathId === target.pathId) return;
    useUiStore.setState({ selectedGraphObjectId: target.company.id, highlightedPathId: target.pathId,
      inspectorRef: { kind: "entity", id: target.company.id, entityType: "Company", name: target.company.name, context } });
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
    const preserve = state.focusType === "Company" && inspectorRef?.entityType === "Company" && inspectorRef.kind === "entity";
    updateUrl({
      ...state, mode, ring: undefined,agentPath:undefined,
      selectedTargetId: preserve && mode === "impact" && inspectorRef.id !== state.focusId ? inspectorRef.id : undefined,
      pathId: undefined,
      eventId: state.focusType === "Event" ? state.focusId : undefined,
    });
    setNodeTypeFilter("ALL");
    setRelationshipFilter("ALL");
    if (preserve) useUiStore.setState({ inspectorRef: { ...inspectorRef, context: mode === "structure" ? { graphFocusId: state.focusId, graphDepth: state.depth } : undefined }, highlightedPathId: null, selectedGraphObjectId: null });
    else clearSelection();
  };

  const chooseFocus = (result: SearchResult) => {
    const type = result.entity.type;
    updateUrl({
      ...state,
      focusType: type,
      focusId: result.entity.id,
      agentPath:undefined,
      ring: undefined,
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
    updateUrl({ ...state, agentPath:undefined, depth: 1, maxHops: 1, ring: undefined, selectedTargetId: undefined, pathId: undefined });
    setNodeTypeFilter("ALL");
    setRelationshipFilter("ALL");
    setResetVersion(version => version + 1);
    clearSelection();
  };

  return (
    <div className="network-page">
      <header className="network-header">
        <div><div className="network-title-context"><span className="metadata-text">GRAPH INVESTIGATION</span><span className="demo-badge">LIVE DATA</span></div><h1 className="page-title">Network</h1><p className="body-text network-subtitle">Structure answers how entities connect. Impact answers where a disruption propagates. These are separate live data products.</p></div>
        <div className="network-mode-switch" role="group" aria-label="Network mode"><button type="button" className={`network-mode-button${state.mode === "structure" ? " is-active" : ""}`} aria-pressed={state.mode==="structure"} onClick={() => changeMode("structure")}>STRUCTURE</button><button type="button" className={`network-mode-button${state.mode === "impact" ? " is-active" : ""}`} aria-pressed={state.mode==="impact"} onClick={() => changeMode("impact")}>IMPACT</button></div>
      </header>

      <section className="network-toolbar" aria-label="Network controls">
        <div className="network-focus-control"><Search size={14} aria-hidden="true" /><input value={focusQuery} onChange={(event) => setFocusQuery(event.target.value)} placeholder={state.focusId ? "Change focus…" : "Choose focus…"} aria-label="Focus Network" onKeyDown={event=>{if(event.key==="Escape"){event.stopPropagation();setFocusQuery("");}}} /><small>{state.focusType ?? "None"}</small>{focusQuery.trim().length >= 2 && <div className="network-focus-results" role="region" aria-label="Network focus results">{search.isPending || focusQuery.trim() !== debouncedFocusQuery ? <div className="network-focus-empty" role="status">Searching live graph…</div> : search.isError ? <div className="network-focus-empty" role="alert">Search unavailable. Current focus is unchanged.</div> : search.data?.length ? search.data.map((result) => <button type="button" key={`${result.entity.type}:${result.entity.id}`} onClick={() => chooseFocus(result)}><strong>{result.entity.name}</strong><span>{result.entity.type} · {result.entity.id}</span></button>) : <div className="network-focus-empty" role="status">No matching entity.</div>}</div>}</div>
        <span className="network-toolbar-divider" />
        <div className="network-control-group"><span className="network-control-label">{state.mode === "structure" ? "Depth" : "Max Hops"}</span>{([1, 2, 3] as const).map((value) => <button type="button" className={`depth-button${(state.mode === "structure" ? state.depth : state.maxHops) === value ? " is-active" : ""}`} key={value} aria-pressed={(state.mode==="structure"?state.depth:state.maxHops)===value} onClick={() => changeDepth(value)}>{value}</button>)}</div>
        {state.mode === "structure" && <Button variant="secondary" disabled={state.focusType !== "Company" || !state.focusId || state.depth === 3} onClick={() => { if (state.depth < 3) changeDepth((state.depth + 1) as 2 | 3); }}>Expand 1 Hop</Button>}
        <div className="network-toolbar-spacer" /><Button variant="ghost" icon={<RotateCcw size={14} />} onClick={reset}>Reset</Button>
      </section>

      {!state.focusId || !state.focusType ? <NetworkState title="Choose a focus" detail="Use live graph search to choose an entity. Search typing alone never replaces the current analytical focus." />
        : state.mode === "structure" ? <StructureWorkspace
          state={state} nodeTypeFilter={nodeTypeFilter} relationshipFilter={relationshipFilter}
          onNodeTypeFilter={setNodeTypeFilter} onRelationshipFilter={setRelationshipFilter}
          inspectorRef={inspectorRef} resetVersion={resetVersion} onClearAgentPath={()=>updateUrl({...state,agentPath:undefined})} />
        : <ImpactWorkspace state={state} selectedId={selectedId} highlightedPathId={highlightedPathId} onSelect={selectImpactTarget} onRestore={restoreImpactTarget} onClear={clearImpactSelection} onRingChange={ring => updateUrl({...state,ring})} resetVersion={resetVersion} />}
    </div>
  );
}

function NetworkState({ title, detail, error = false }: { title: string; detail: string; error?: boolean }) {
  return <div className="network-canvas network-canvas--state"><div className="network-canvas-header"><div><strong>{title}</strong><span className="metadata-text">LIVE NETWORK STATE</span></div></div><div className="phase2-network-state" role={error ? "alert" : "status"}>{error ? <ShieldAlert size={20} aria-hidden="true" /> : <GitBranch size={20} aria-hidden="true" />}<div><strong>{title}</strong><span>{detail}</span></div></div></div>;
}

