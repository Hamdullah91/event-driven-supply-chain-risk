import type { CSSProperties } from "react";
import { Button } from "../components/ui/Button";
import { centerFocus, fitVisible } from "./rendererSync";
import { entityStyles } from "./rendererStyles";
import { selectionRendererId, type GraphProjection, type GraphSelection, type VisibleStructure } from "./structureProjection";
import { useCytoscape } from "./useCytoscape";
import "./GraphCanvas.css";

type Props = {
  projection: GraphProjection;
  visible: VisibleStructure;
  selection: GraphSelection | null;
  resetVersion: number;
  stale: boolean;
  onSelect: (selection: GraphSelection) => void;
  onClear: () => void;
};

export function GraphCanvas({ projection, visible, selection, resetVersion, stale, onSelect, onClear }: Props) {
  const { container, core, failure, hoverText, zoom } = useCytoscape({
    projection, visibleIds: visible.ids, selectedRendererId: selectionRendererId(selection),
    resetVersion, stale, onSelect,
  });
  const ready = !!core && !failure;
  const hasVisible = visible.nodes.length > 0;
  const canCenter = ready && !!projection.focusId && visible.ids.has(projection.focusId);
  const adjustZoom = (factor: number) => {
    if (!core || core.destroyed()) return;
    core.zoom({ level: Math.min(core.maxZoom(), Math.max(core.minZoom(), core.zoom() * factor)),
      renderedPosition: { x: core.width() / 2, y: core.height() / 2 } });
  };
  const pan = (x: number, y: number) => { if (core && !core.destroyed()) core.panBy({ x, y }); };

  return <section className="production-graph" aria-label="Structure graph workspace">
    <div className="production-graph-controls" role="group" aria-label="Graph viewport controls">
      <Button variant="secondary" disabled={!ready || !hasVisible} onClick={() => { if (core) fitVisible(core); }}>Fit to View</Button>
      <Button variant="secondary" disabled={!canCenter} onClick={() => { if (core) centerFocus(core, projection.focusId); }}>Center Focus</Button>
      <Button variant="ghost" aria-label="Zoom in" disabled={!ready || !hasVisible || zoom >= 300} onClick={() => adjustZoom(1.25)}>+</Button>
      <output aria-label="Graph zoom">{zoom}%</output>
      <Button variant="ghost" aria-label="Zoom out" disabled={!ready || !hasVisible || zoom <= 15} onClick={() => adjustZoom(0.8)}>−</Button>
      <div className="production-graph-pan" role="group" aria-label="Keyboard-operable pan controls">
        {([["Pan left", -64, 0, "←"], ["Pan right", 64, 0, "→"], ["Pan up", 0, -64, "↑"], ["Pan down", 0, 64, "↓"]] as const).map(([label, x, y, symbol]) =>
          <Button key={label} variant="ghost" aria-label={label} disabled={!ready || !hasVisible} onClick={() => pan(x, y)}>{symbol}</Button>)}
      </div>
      <Button variant="ghost" disabled={!selection || stale} onClick={onClear}>Clear Highlight</Button>
    </div>
    <div className="production-graph-frame">
      <div className="production-graph-host" ref={container} data-testid="structure-canvas"
        role="img" aria-label="Directed supply chain graph. Use the viewport controls and accessible node and relationship lists to explore by keyboard." />
      {failure ? <div className="production-graph-overlay" role="alert">{failure}</div>
        : !ready ? <div className="production-graph-overlay" role="status">Initializing graph renderer…</div>
          : !hasVisible ? <div className="production-graph-overlay" role="status">No nodes match the current filter.</div> : null}
    </div>
    <div className="production-graph-context">
      <span>Drag background to pan · drag nodes to arrange · scroll or use controls to zoom · select a node or edge to inspect.</span>
      <span className="production-graph-hover">{hoverText || "Hover for full identity and direction."}</span>
    </div>
    <div className="production-graph-legend" aria-label="Entity and relationship legend">
      {Object.entries(entityStyles).map(([type, item]) => <span key={type}>
        <b style={{ "--entity-color": item.color } as CSSProperties} aria-hidden="true">{item.symbol}</b>{type}
      </span>)}
      <span>→ SUPPLIES / directed association</span><span>⇢ DEPENDS_ON / Event association</span>
      <span>⋯ geographic / industry</span><span>Type colors are not risk levels.</span>
    </div>
  </section>;
}
