import { useMemo, useState } from "react";
import { NvlGraphCanvas } from "../../../graph/NvlGraphCanvas";
import {
  projectStructure,
  type GraphSelection,
} from "../../../graph/structureProjection";
import {
  projectImpact,
  replayHighlight,
} from "../../../graph/impactProjection";
import { matchPath, parsePathRequest } from "../../../graph/agentPath";
import type { EntityType, ImpactAnalysis, ImpactTarget, StructureGraph } from "../../../domain/types";
import { formatScore, riskBandLabel } from "../overview-redesign/overviewModel";
import { QueryState } from "./LiveWorkspace";
import { liveCompanyHref } from "./liveRoutes";
import {
  NETWORK_MAX_EDGES,
  NETWORK_MAX_NODES,
  applyImpactBudget,
  applyStructureBudget,
  filterStructureWithDirection,
  formatWeightSource,
  type StructureDirectionFilter,
} from "./networkV2Model";

type StructureProps = {
  data: StructureGraph;
  agentPath?: string | null;
  entityTypeFilter?: EntityType | "ALL";
  relationshipFilter?: string;
  directionFilter?: StructureDirectionFilter;
  selection?: GraphSelection | null;
  onSelectionChange?: (selection: GraphSelection | null) => void;
  resetVersion?: number;
  stale?: boolean;
  maxNodes?: number;
  maxEdges?: number;
  hideEmbeddedRecords?: boolean;
  onRevealFilters?: () => void;
};

export function LiveStructureGraph({
  data,
  agentPath,
  entityTypeFilter = "ALL",
  relationshipFilter = "ALL",
  directionFilter = "ALL",
  selection: controlledSelection,
  onSelectionChange,
  resetVersion = 0,
  stale = false,
  maxNodes = NETWORK_MAX_NODES,
  maxEdges = NETWORK_MAX_EDGES,
  hideEmbeddedRecords = false,
  onRevealFilters,
}: StructureProps) {
  const result = useMemo(() => projectStructure(data), [data]);
  const [internalSelection, setInternalSelection] = useState<GraphSelection | null>(null);
  const selection = controlledSelection !== undefined ? controlledSelection : internalSelection;
  const setSelection = (next: GraphSelection | null) => {
    if (onSelectionChange) onSelectionChange(next);
    else setInternalSelection(next);
  };

  if (!result.ok) return <QueryState pending={false} error={new Error(result.reason)} />;
  const projection = result.value;

  const filtered = filterStructureWithDirection(
    projection,
    entityTypeFilter,
    relationshipFilter,
    directionFilter,
  );
  const emphasis = matchPath(
    parsePathRequest(agentPath ?? null),
    filtered.nodes,
    filtered.edges,
    data.focus.id,
  );
  const budgeted = applyStructureBudget(
    filtered,
    projection.focusId,
    selection,
    emphasis,
    maxNodes,
    maxEdges,
  );

  const selected =
    selection?.kind === "node" ? projection.nodes.find((n) => n.id === selection.id) : undefined;
  const edge =
    selection?.kind === "edge" ? projection.edges.find((e) => e.id === selection.id) : undefined;

  const selectionHiddenByFilter = Boolean(
    selection &&
      ((selection.kind === "node" && !filtered.nodes.some((n) => n.id === selection.id)) ||
        (selection.kind === "edge" && !filtered.edges.some((e) => e.id === selection.id))),
  );
  const selectionHiddenByBudget = Boolean(
    selection &&
      !selectionHiddenByFilter &&
      ((selection.kind === "node" && !budgeted.nodes.some((n) => n.id === selection.id)) ||
        (selection.kind === "edge" && !budgeted.edges.some((e) => e.id === selection.id))),
  );

  const filteredOutNodes = projection.nodes.length - filtered.nodes.length;
  const filteredOutEdges = projection.edges.length - filtered.edges.length;

  return (
    <>
      <div className="nw3-graph-canvas-wrap">
        <NvlGraphCanvas
          projection={projection}
          visible={budgeted}
          selection={selection}
          stale={stale}
          resetVersion={resetVersion}
          emphasisIds={emphasis}
          onSelect={setSelection}
          onClear={() => setSelection(null)}
        />
      </div>

      {agentPath && !emphasis && (
        <p role="status" className="rw-note" style={{ padding: "6px 14px" }}>
          Requested exact path is not present in this returned neighborhood.
        </p>
      )}
      {budgeted.focusOnly && (
        <p role="status" className="rw-note" style={{ padding: "6px 14px" }}>
          Focus-only result: no neighboring records returned at depth {data.depth}.
        </p>
      )}
      {selectionHiddenByFilter && (
        <div role="status" className="nw3-warning-banner" style={{ margin: "6px 14px" }}>
          <span>Selection hidden by active filters.</span>
          {onRevealFilters && (
            <button type="button" className="ov-btn" onClick={onRevealFilters}>
              Reveal
            </button>
          )}
        </div>
      )}
      {selectionHiddenByBudget && (
        <p role="status" className="rw-note" style={{ padding: "6px 14px" }}>
          Selection lies outside the {maxNodes}-node / {maxEdges}-edge display budget. It remains readable in the table.
        </p>
      )}

      <div className="nw3-budget-bar" role="status">
        <span>
          Showing <strong className="ov-num">{budgeted.nodes.length}</strong> of{" "}
          <strong className="ov-num">{projection.nodes.length}</strong> returned nodes ·{" "}
          <strong className="ov-num">{budgeted.edges.length}</strong> of{" "}
          <strong className="ov-num">{projection.edges.length}</strong> returned relationships
          {(filteredOutNodes > 0 || filteredOutEdges > 0) &&
            ` (${filteredOutNodes} node / ${filteredOutEdges} edge filtered out)`}
          {(budgeted.hiddenNodes > 0 || budgeted.hiddenEdges > 0) &&
            ` · ${budgeted.hiddenNodes} node / ${budgeted.hiddenEdges} edge outside display budget`}
        </span>
        <span>
          Cap: {maxNodes} nodes / {maxEdges} edges · Stored arrow directions
        </span>
      </div>

      {!hideEmbeddedRecords && (
        <>
          <div className="lv2-graph-detail">
            {selected ? (
              <>
                <strong>
                  {selected.label} · {selected.entityType}
                </strong>
                {selected.entityType === "Company" && (
                  <a className="ov-link" href={liveCompanyHref(selected.entityId)}>
                    Company profile
                  </a>
                )}
              </>
            ) : edge ? (
              <>
                <strong>{edge.type}</strong>
                <span>
                  Weight {formatScore(edge.weight)} · {formatWeightSource(edge.weightSource)} ·{" "}
                  {edge.evidence?.availability ?? "UNAVAILABLE"}
                </span>
              </>
            ) : (
              <span>Select a node or relationship to inspect returned records.</span>
            )}
          </div>
          <details className="lv2-records">
            <summary>
              Accessible node and relationship records · {filtered.nodes.length} nodes /{" "}
              {filtered.edges.length} links
            </summary>
            <div className="rw-table-wrap">
              <table className="rw-table">
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Relationship</th>
                    <th>Target</th>
                    <th>Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.edges.map((e) => (
                    <tr key={e.id}>
                      <td>{projection.nodes.find((n) => n.id === e.sourceId)?.label ?? e.sourceId}</td>
                      <td>
                        <button
                          className="ov-btn"
                          type="button"
                          onClick={() => setSelection({ kind: "edge", id: e.id })}
                        >
                          {e.type}
                        </button>
                      </td>
                      <td>{projection.nodes.find((n) => n.id === e.targetId)?.label ?? e.targetId}</td>
                      <td>{e.evidence?.availability ?? "UNAVAILABLE"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="rw-list">
              {filtered.nodes.map((n) => (
                <li key={n.id}>
                  <button
                    className="ov-btn"
                    type="button"
                    onClick={() => setSelection({ kind: "node", id: n.id })}
                  >
                    {n.label}
                  </button>
                  <span>{n.entityType}</span>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </>
  );
}

type ImpactProps = {
  data: ImpactAnalysis;
  targetId?: string;
  pathId?: string;
  onTarget: (id: string, path: string) => void;
  compact?: boolean;
  visibleTargets?: ImpactTarget[];
  replayStage?: number | null;
  resetVersion?: number;
  stale?: boolean;
  suppressHighlight?: boolean;
  maxNodes?: number;
  maxEdges?: number;
  hideEmbeddedGrid?: boolean;
};

export function LiveImpactGraph({
  data,
  targetId,
  pathId,
  onTarget,
  compact = false,
  visibleTargets,
  replayStage = null,
  resetVersion = 0,
  stale = false,
  suppressHighlight = false,
  maxNodes = NETWORK_MAX_NODES,
  maxEdges = NETWORK_MAX_EDGES,
  hideEmbeddedGrid = false,
}: ImpactProps) {
  const result = useMemo(() => {
    try {
      return { projection: projectImpact(data), error: undefined };
    } catch (e) {
      return { projection: undefined, error: e };
    }
  }, [data]);
  const projection = result.projection;
  if (!projection) {
    return (
      <QueryState
        pending={false}
        error={result.error ?? new Error("Path inconsistent · invalid impact response")}
      />
    );
  }

  const selected = data.targets.find(
    (t) => t.company.id === targetId && (!pathId || t.pathId === pathId),
  );
  const path = selected ? data.paths.find((p) => p.pathId === selected.pathId) : undefined;
  const selectedIsPartial = Boolean(path && projection.partialPaths.has(path.pathId));
  const targetsForBudget = visibleTargets ?? data.targets;

  const budgeted = applyImpactBudget(
    projection,
    data,
    targetsForBudget,
    selectedIsPartial ? undefined : path,
    maxNodes,
    maxEdges,
  );

  const pathEmphasis =
    !suppressHighlight && path && !selectedIsPartial
      ? projection.pathIds.get(path.pathId)
      : undefined;

  const stageEmphasis =
    !suppressHighlight && replayStage !== null
      ? (() => {
          const allowed = replayHighlight(projection, replayStage);
          if (!pathEmphasis) return allowed;
          const intersection = new Set<string>();
          for (const id of pathEmphasis) {
            if (allowed.has(id)) intersection.add(id);
          }
          return intersection;
        })()
      : pathEmphasis;

  return (
    <div className={compact ? "lv2-compact-graph" : undefined}>
      <div className={compact ? undefined : "nw3-graph-canvas-wrap"}>
        <NvlGraphCanvas
          projection={projection}
          visible={budgeted}
          selection={
            selected && !suppressHighlight
              ? { kind: "node", id: "company:" + selected.company.id }
              : null
          }
          stale={stale}
          resetVersion={resetVersion}
          mode="impact"
          emphasisIds={stageEmphasis}
          compact={compact}
          onSelect={(s) => {
            if (s.kind !== "node") return;
            const node = projection.nodes.find((x) => x.id === s.id);
            if (!node) return;
            const match =
              (pathId &&
                data.targets.find((x) => x.company.id === node.entityId && x.pathId === pathId)) ||
              data.targets.find((x) => x.company.id === node.entityId);
            if (match) onTarget(match.company.id, match.pathId);
          }}
          onClear={() => onTarget("", "")}
        />
      </div>

      {selectedIsPartial && selected && selected.hop > 0 && (
        <div className="nw3-warning-banner" role="status">
          Company sequence returned · edge evidence unavailable. No synthetic supply line is drawn.
        </div>
      )}

      {!compact && (
        <div className="nw3-budget-bar" role="status">
          <span>
            Showing <strong className="ov-num">{budgeted.nodes.length}</strong> of{" "}
            <strong className="ov-num">{projection.nodes.length}</strong> returned companies ·{" "}
            <strong className="ov-num">{budgeted.edges.length}</strong> of{" "}
            <strong className="ov-num">{projection.edges.length}</strong> exact edges
            {(budgeted.hiddenNodes > 0 || budgeted.hiddenEdges > 0) &&
              ` · ${budgeted.hiddenNodes} node / ${budgeted.hiddenEdges} edge outside display budget`}
            {budgeted.skippedPaths > 0 &&
              ` · ${budgeted.skippedPaths} complete route${budgeted.skippedPaths === 1 ? "" : "s"} deferred`}
          </span>
          <span>Cap: {maxNodes} nodes / {maxEdges} edges · Forward SUPPLIES only</span>
        </div>
      )}

      {!compact && !hideEmbeddedGrid && (
        <div className="rw-hop-grid">
          {Array.from({ length: data.maxHops + 1 }, (_, h) => (
            <div key={h} className="rw-hop">
              <h3>
                H{h} {h === 0 ? "· Direct" : ""}
              </h3>
              {data.targets
                .filter((t) => t.hop === h)
                .map((t) => (
                  <button
                    className="ov-btn lv2-hop-target"
                    type="button"
                    key={t.company.id + ":" + t.pathId}
                    aria-pressed={selected?.pathId === t.pathId}
                    onClick={() => onTarget(t.company.id, t.pathId)}
                  >
                    {t.company.name}
                    <span>
                      {data.metricType === "PROPAGATED_RISK"
                        ? riskBandLabel(t.riskLevel ?? "UNKNOWN") +
                          " · " +
                          formatScore(t.propagatedRisk)
                        : "Transmission " + formatScore(t.transmissionFactor)}
                    </span>
                  </button>
                ))}
              {!data.targets.some((t) => t.hop === h) && <p>No returned targets</p>}
            </div>
          ))}
        </div>
      )}

      {selected && !hideEmbeddedGrid && (
        <div className="lv2-graph-detail">
          <strong>
            {selected.company.name} · H{selected.hop}
          </strong>
          <span>{path?.nodes.map((n) => n.name).join(" → ") ?? "Path unavailable"}</span>
          <a className="ov-link" href={liveCompanyHref(selected.company.id)}>
            Company profile
          </a>
        </div>
      )}
    </div>
  );
}
