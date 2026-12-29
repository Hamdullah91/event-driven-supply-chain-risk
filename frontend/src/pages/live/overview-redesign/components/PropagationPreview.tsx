import { useState } from "react";
import { ArrowUpRight, GitBranch, Info, Network } from "lucide-react";
import {
  riskBandLabel,
  riskBandTone,
  type BriefSummary,
  type PropagationPreviewModel,
} from "../overviewModel";
import { eventNetworkHref } from "../overviewRoutes";
import { EmbeddedNetworkDag, type ViewMode } from "./EmbeddedNetworkDag";

type Props = {
  brief: BriefSummary | null;
  eventId: string | null;
  preview: PropagationPreviewModel;
  selectedTargetId: string | null;
  onSelectEvent: (eventId: string) => void;
  onSelectTarget: (companyId: string, pathId?: string) => void;
  onInspectEvent: () => void;
};

const SUPPORTED_GRAPH_EVENTS = new Set(["fx-evt-001", "fx-evt-002", "fx-evt-003"]);

export function PropagationPreview({
  brief,
  eventId,
  preview,
  selectedTargetId,
  onSelectEvent,
  onSelectTarget,
  onInspectEvent,
}: Props) {
  const [viewMode, setViewMode] = useState<ViewMode>("network");
  const [lastEventId, setLastEventId] = useState<string | null>(eventId);

  // When the user picks a different disruption from the left rail, auto-morph into the linear DAG.
  if (eventId !== lastEventId) {
    setLastEventId(eventId);
    if (eventId && SUPPORTED_GRAPH_EVENTS.has(eventId)) {
      setViewMode("dag");
    } else {
      setViewMode("network");
    }
  }

  const networkHref = eventId
    ? eventNetworkHref(eventId, {
        targetId: selectedTargetId ?? undefined,
        pathId: preview.selectedPath?.pathId,
      })
    : "#/network";

  const hasDagForEvent = Boolean(eventId && SUPPORTED_GRAPH_EVENTS.has(eventId));

  return (
    <section className="ov-canvas-card" aria-label="Supply chain network and propagation flow">
      {/* Clean header keeping V2 metrics + adding a simple Network / Impact DAG toggle */}
      <div className="ov-canvas-head">
        <div className="ov-canvas-title-group">
          {brief && viewMode === "dag" ? (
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
              disabled={!hasDagForEvent}
              onClick={() => setViewMode("dag")}
              title={hasDagForEvent ? "View linear impact DAG for selected disruption" : "Select one of the top disruptions to view its DAG"}
            >
              <GitBranch size={13} aria-hidden="true" />
              Impact DAG
            </button>
          </div>

          {brief && (
            <>
              <span className="ov-mini-stat">
                Direct <strong>{brief.directCount}</strong>
              </span>
              <span className="ov-mini-stat">
                Downstream <strong>{brief.potentialExposureCount}</strong>
              </span>
              <button
                type="button"
                className="ov-btn"
                onClick={onInspectEvent}
                title="View full description, source, and evidence"
              >
                <Info size={13} aria-hidden="true" />
                Brief
              </button>
            </>
          )}
          <a className="ov-btn ov-btn-primary" href={networkHref}>
            Full view
            <ArrowUpRight size={13} aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Embedded Interactive Cytoscape Network <-> Linear DAG */}
      <EmbeddedNetworkDag
        eventId={eventId}
        viewMode={viewMode}
        selectedTargetId={selectedTargetId}
        onSelectEventId={(fxId) => {
          onSelectEvent(fxId);
          setViewMode("dag");
        }}
        onSelectCompanyId={(companyId) => onSelectTarget(companyId)}
      />

      {/* Quiet minimal footer */}
      <div className="ov-canvas-footer">
        <div>
          {viewMode === "dag" && preview.selectedTarget && preview.selectedPath ? (
            <span className="ov-path-pill">
              {preview.selectedPath.nodes.map((n) => n.name).join(" → ")}
              {preview.selectedPathPartial ? " (partial)" : ""}
            </span>
          ) : viewMode === "dag" ? (
            <span>Linear impact path · Click a node to inspect risk math & evidence</span>
          ) : (
            <span>Drag or zoom the graph · Click an Event diamond or disruption on the left to isolate its path</span>
          )}
        </div>
        <span className="ov-num">
          {viewMode === "dag"
            ? `${preview.shownCompanyCount}/${preview.totalReturnedCompanies} impacted`
            : "23 nodes · 23 links"}
        </span>
      </div>
    </section>
  );
}
