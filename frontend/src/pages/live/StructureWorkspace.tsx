import {matchPath,parsePathRequest} from "../../graph/agentPath";
import { memo, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { GitBranch, ShieldAlert } from "lucide-react";
import { GraphCanvas } from "../../graph/GraphCanvas";
import { filterStructure, projectStructure, selectionFromInspector, type GraphSelection } from "../../graph/structureProjection";
import { entityStyles } from "../../graph/rendererStyles";
import type { EntityType, GraphNode, GraphEdge } from "../../domain/types";
import type { NetworkUrlState } from "../../router/networkState";
import { useCompanyNetwork } from "../../query/hooks";
import { useUiStore, type InspectorRef } from "../../state/uiStore";
import { STRUCTURE_RELATIONSHIP_TYPES } from "./networkLayout";
import "./StructureWorkspace.css";

type FocusFilter = "ALL" | EntityType;

type Props = {
  state: NetworkUrlState;
  nodeTypeFilter: FocusFilter;
  relationshipFilter: string;
  onNodeTypeFilter: (value: FocusFilter) => void;
  onRelationshipFilter: (value: string) => void;
  inspectorRef: InspectorRef | null;
  resetVersion: number;
  onClearAgentPath?:()=>void;
};

function State({ title, detail, error = false }: { title: string; detail: string; error?: boolean }) {
  return <div className="network-canvas network-canvas--state">
    <div className="network-canvas-header"><div><strong>{title}</strong><span className="metadata-text">LIVE NETWORK STATE</span></div></div>
    <div className="phase2-network-state" role={error ? "alert" : "status"}>
      {error ? <ShieldAlert size={20} aria-hidden="true" /> : <GitBranch size={20} aria-hidden="true" />}
      <div><strong>{title}</strong><span>{detail}</span></div>
    </div>
  </div>;
}


const StructureNodeRow = memo(function StructureNodeRow({ node, selected, stale, focus }: {
  node: GraphNode; selected: boolean; stale: boolean; focus: boolean;
}) {
  return <button type="button" className="structure-item" data-structure-node={node.id}
    data-entity-type={node.entityType} disabled={stale} aria-pressed={selected}
    aria-label={"Inspect " + node.label + " (" + node.entityType + ", " + node.entityId + ")"}>
    <span><strong>{node.label}</strong><small>{node.entityType} · {node.entityId}</small></span>
    {focus && <small>FOCUS</small>}
  </button>;
});

const StructureEdgeRow = memo(function StructureEdgeRow({ edge, selected, stale, sourceLabel, targetLabel, parallel }: {
  edge: GraphEdge; selected: boolean; stale: boolean; sourceLabel?: string; targetLabel?: string; parallel: boolean;
}) {
  return <button type="button" className="structure-item" data-structure-edge={edge.id}
    disabled={stale} aria-pressed={selected}
    aria-label={"Inspect " + edge.type + " " + edge.sourceId + " to " + edge.targetId + (parallel ? " · " + edge.id : "")}>
    <span><strong>{edge.type}</strong><small>{sourceLabel} → {targetLabel}</small>{parallel && <small>{edge.id}</small>}</span>
    <small>{edge.evidence?.availability ?? "UNAVAILABLE"}</small>
  </button>;
});

const parallelKey = (edge: GraphEdge) => JSON.stringify([edge.type, edge.sourceId, edge.targetId]);


const DENSE_LIST_THRESHOLD = 256;
const DENSE_LIST_PAGE_SIZE = 64;

// This is presentation-only paging over the complete filtered return, not
// backend pagination or graph truncation. New canonical selection reveals its
// page; manual browsing does not clear or replace that selection.
function StructureRecordList<T extends { id: string }>({ items, selectedId, kind, stale, onClick, renderRow }: {
  items: T[]; selectedId: string | null; kind: "node" | "edge"; stale: boolean;
  onClick: (event: MouseEvent<HTMLDivElement>) => void; renderRow: (item: T) => ReactNode;
}) {
  const paged = items.length > DENSE_LIST_THRESHOLD;
  const pageSize = paged ? DENSE_LIST_PAGE_SIZE : Math.max(1, items.length);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const selectedIndex = selectedId === null ? -1 : items.findIndex(item => item.id === selectedId);
  const [navigation, setNavigation] = useState(() => ({
    page: selectedIndex < 0 ? 0 : Math.floor(selectedIndex / pageSize),
    selection: selectedId, selectionIndex: selectedIndex,
  }));
  const selectionChanged = navigation.selection !== selectedId || navigation.selectionIndex !== selectedIndex;
  const page = Math.min(pageCount - 1, selectionChanged && selectedIndex >= 0
    ? Math.floor(selectedIndex / pageSize) : navigation.page);
  if (selectionChanged || navigation.page !== page) {
    setNavigation({ page, selection: selectedId, selectionIndex: selectedIndex });
  }
  const start = page * pageSize;
  const rows = items.slice(start, start + pageSize);
  const label = kind === "node" ? "Node list page" : "Relationship list page";
  return <>
    {paged && <div className="structure-list-pagination">
      <span aria-live="polite">Showing {start + 1}–{start + rows.length} of {items.length}</span>
      <label>{label}<select aria-label={label} value={String(page)} disabled={stale}
        onChange={event => setNavigation({ page: Number(event.target.value), selection: selectedId, selectionIndex: selectedIndex })}>
        {Array.from({ length: pageCount }, (_, index) => <option key={index} value={String(index)}>Page {index + 1} of {pageCount}</option>)}
      </select></label>
    </div>}
    <div role="group" aria-label={kind === "node" ? "Structure nodes" : "Structure relationships"}
      data-dense={rows.length > 64 ? "true" : undefined} className="structure-list-content" onClick={onClick}>
      {items.length === 0 && <p>No {kind === "node" ? "nodes" : "relationships"} match the current filter.</p>}
      {rows.map(renderRow)}
    </div>
  </>;
}

export function StructureWorkspace({ state, nodeTypeFilter, relationshipFilter, onNodeTypeFilter, onRelationshipFilter, inspectorRef, resetVersion,onClearAgentPath }: Props) {
  const focusId = state.focusType === "Company" ? state.focusId : undefined;
  const graph = useCompanyNetwork(focusId, state.depth, true);
  const result = useMemo(() => graph.data ? projectStructure(graph.data) : null, [graph.data]);
  const projection = result?.ok ? result.value : null;
  const visible = useMemo(() => projection ? filterStructure(projection, nodeTypeFilter, relationshipFilter) : null,
    [projection, nodeTypeFilter, relationshipFilter]);
  const stale = !!graph.isPlaceholderData;
  const correctScope = !!graph.data && graph.data.focus?.id === focusId && graph.data.focus?.type === "Company"
    && (stale || graph.data.depth === state.depth);
  const emphasis=useMemo(()=>correctScope&&!stale&&visible?matchPath(parsePathRequest(state.agentPath??null),visible.nodes,visible.edges,focusId):undefined,[correctScope,stale,visible,state.agentPath,focusId]);
  const selection = correctScope && visible ? selectionFromInspector(visible, inspectorRef) : null;
  const labels = useMemo(() => new Map(projection?.nodes.map(node => [node.id, node.label]) ?? []), [projection]);
  const parallelCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const edge of visible?.edges ?? []) {
      const key = parallelKey(edge);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [visible]);

  // Inspector is the canonical primary identity. A valid selection persists
  // while the next depth is pending; only reconcile a successful response.
  useEffect(() => {
    if (!correctScope || stale || graph.isPending || graph.isError || !visible || !projection) return;
    const current = useUiStore.getState();
    const ref = current.inspectorRef;
    const match = selectionFromInspector(visible, ref);
    if (!ref) {
      if (current.selectedGraphObjectId !== null || current.highlightedPathId !== null) current.clearSelection();
      return;
    }
    if (!match) {
      const graphOwned = ref.context?.graphFocusId !== undefined;
      // An unrelated global-search Inspector is not graph selection; keep it
      // open without leaving the previously highlighted graph object active.
      if (graphOwned) current.clearSelection();
      else if (current.selectedGraphObjectId !== null || current.highlightedPathId !== null) {
        useUiStore.setState({ selectedGraphObjectId: null, highlightedPathId: null });
      }
      return;
    }
    const contextChanged = ref.context?.graphFocusId !== focusId || ref.context?.graphDepth !== state.depth;
    if (contextChanged || current.selectedGraphObjectId !== match.id || current.highlightedPathId !== null) {
      useUiStore.setState({
        inspectorRef: contextChanged ? { ...ref, context: { ...ref.context, graphFocusId: focusId, graphDepth: state.depth } } : ref,
        selectedGraphObjectId: match.id, highlightedPathId: null,
      });
    }
  }, [correctScope, stale, graph.isPending, graph.isError, visible, projection, inspectorRef, focusId, state.depth]);

  const select = (item: GraphSelection) => {
    if (!visible || stale || !correctScope) return;
    if(state.agentPath)onClearAgentPath?.();
    const context = { graphFocusId: focusId, graphDepth: state.depth };
    if (item.kind === "node") {
      const node = visible.nodes.find(n => n.id === item.id);
      if (!node) return;
      useUiStore.setState({
        inspectorRef: { kind: node.entityType === "Event" ? "event" : "entity", id: node.entityId,
          entityType: node.entityType, name: node.label, context },
        selectedGraphObjectId: node.id, highlightedPathId: null,
      });
    } else {
      const edge = visible.edges.find(e => e.id === item.id);
      if (!edge) return;
      useUiStore.setState({
        inspectorRef: { kind: "relationship", id: edge.id, name: edge.type, context: { ...context, relationshipId: edge.id } },
        selectedGraphObjectId: edge.id, highlightedPathId: null,
      });
    }
  };

  // Native button activation (pointer or keyboard) bubbles to the list.
  // Rows receive stable record props instead of new handlers on every selection.
  const selectListItem = (event: MouseEvent<HTMLDivElement>, kind: GraphSelection["kind"]) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button[data-structure-" + kind + "]") : null;
    if (!button || button.disabled || !event.currentTarget.contains(button)) return;
    const id = button.getAttribute("data-structure-" + kind);
    if (id) select({ kind, id });
  };

  if (state.focusType !== "Company") return <State title="Structure focus not supported by the current endpoint"
    detail={`The live structural endpoint requires a Company focus. ${state.focusType}:${state.focusId} is preserved in the URL; it is not replaced with another company.`} />;
  if (graph.isError) return <State title="Structure graph unavailable"
    detail={`${graph.error instanceof Error ? graph.error.message : "Unknown backend error."} No development topology is substituted.${inspectorRef?.context?.graphFocusId ? " Previous Inspector context has not been revalidated for this request." : ""}`} error />;
  if (graph.isPending) return <State title="Loading Structure graph" detail="Retrieving the bounded live company neighborhood…" />;
  if (!graph.data || !correctScope) return <State title="Structure graph unavailable" detail="No graph response matching the requested canonical focus and depth was returned." error />;
  if (!result?.ok || !projection || !visible) return <State title="Malformed Structure graph"
    detail={`${result && !result.ok ? result.reason : "No valid graph projection."} No missing graph objects are invented.`} error />;
  if (projection.nodes.length === 0) return <State title="Empty Structure graph" detail="The backend returned no nodes for this focus. No other graph is substituted." />;

  const relationshipTypes = [...new Set([...STRUCTURE_RELATIONSHIP_TYPES, ...projection.edges.map(edge => edge.type)])].sort();
  if (relationshipFilter !== "ALL" && !relationshipTypes.includes(relationshipFilter)) relationshipTypes.push(relationshipFilter);

  return <div className="network-canvas network-canvas--structure production-structure" aria-busy={stale}>
    <div className="network-canvas-header">
      <div><strong>{graph.data.focus.name}</strong><span className="metadata-text">STRUCTURE · DEPTH {graph.data.depth}</span></div>
      <div className="network-canvas-actions"><button type="button" className="structure-filter-clear" disabled={graph.isFetching} onClick={()=>void graph.refetch()}>Refresh Structure</button><span data-testid="structure-counts">{visible.nodes.length} / {projection.nodes.length} nodes · {visible.edges.length} / {projection.edges.length} relationships</span></div>
    </div>
    <div className="structure-body">
      <div className="structure-notice">{graph.isFetching?"Refreshing returned neighborhood… ":graph.isStale?"Cached neighborhood — refresh for current graph. ":"Returned neighborhood. "}{graph.dataUpdatedAt?new Date(graph.dataUpdatedAt).toLocaleString():""}</div>
      {stale && <div className="structure-notice" role="status">Loading depth {state.depth}; showing the previous depth {graph.data.depth} for this same focus. Selection is temporarily paused.</div>}
      <div className="structure-filters" role="group" aria-label="Structure filters">
        <label className="live-network-select structure-filter">Node type<select aria-label="Node type" value={nodeTypeFilter} disabled={stale} onChange={event => onNodeTypeFilter(event.target.value as FocusFilter)}>
          <option value="ALL">All</option>{Object.keys(entityStyles).map(type => <option key={type}>{type}</option>)}
        </select></label>
        <label className="live-network-select structure-filter">Relationship<select aria-label="Relationship type" value={relationshipFilter} disabled={stale} onChange={event => onRelationshipFilter(event.target.value)}>
          <option value="ALL">All</option>{relationshipTypes.map(type => <option key={type}>{type}</option>)}
        </select></label>
        <button type="button" className="structure-filter-clear" disabled={stale || (nodeTypeFilter === "ALL" && relationshipFilter === "ALL")}
          onClick={() => { onNodeTypeFilter("ALL"); onRelationshipFilter("ALL"); }}>Clear Filters</button>
        <span>Visible / unique returned counts</span>
      </div>
      {state.agentPath&&<div className="structure-notice" role="status" data-testid="agent-path-status">{emphasis?"Exact requested Agent path matched current directed graph records.":"Requested Agent path unavailable in the current visible neighborhood; no substitute highlighted."} <button type="button" className="structure-filter-clear" onClick={onClearAgentPath}>Clear Agent path</button></div>}
      <GraphCanvas emphasisIds={emphasis} key={focusId} projection={projection} visible={visible} selection={selection} resetVersion={resetVersion}
        stale={stale} onSelect={select} onClear={() => useUiStore.getState().clearSelection()} />
      <div className="structure-notice">Depth is structural distance, not risk hop. Arrows retain backend direction.
        The backend neighborhood is capped at 500 returned paths and does not report completeness.
        {projection.duplicateCount > 0 && ` ${projection.duplicateCount} identical duplicate records collapsed.`}
      </div>
      <div className="structure-lists" aria-label="Accessible graph alternatives">
        <details className="structure-list" open>
          <summary>Nodes ({visible.nodes.length})</summary>
          <StructureRecordList key={JSON.stringify([focusId, graph.data.depth, nodeTypeFilter, relationshipFilter])}
            items={visible.nodes} kind="node" stale={stale}
            selectedId={selection?.kind === "node" ? selection.id : null}
            onClick={event => selectListItem(event, "node")}
            renderRow={node => <StructureNodeRow key={node.id} node={node} stale={stale}
              selected={selection?.kind === "node" && selection.id === node.id}
              focus={node.entityId === focusId && node.entityType === "Company"} />} />
        </details>
        <details className="structure-list" open>
          <summary>Directed relationships ({visible.edges.length})</summary>
          <StructureRecordList key={JSON.stringify([focusId, graph.data.depth, nodeTypeFilter, relationshipFilter])}
            items={visible.edges} kind="edge" stale={stale}
            selectedId={selection?.kind === "edge" ? selection.id : null}
            onClick={event => selectListItem(event, "edge")}
            renderRow={edge => <StructureEdgeRow key={edge.id} edge={edge} stale={stale}
              selected={selection?.kind === "edge" && selection.id === edge.id}
              sourceLabel={labels.get(edge.sourceId)} targetLabel={labels.get(edge.targetId)}
              parallel={(parallelCounts.get(parallelKey(edge)) ?? 0) > 1} />} />
        </details>
      </div>
    </div>
    <div className="network-legend"><span className="network-legend-item">Layout and visibility are presentation only; the graph does not calculate risk.</span></div>
  </div>;
}
