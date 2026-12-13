import { useEffect, useRef, type CSSProperties } from "react";
import type { Core } from "cytoscape";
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
  mode?: "structure" | "impact";
  emphasisIds?: ReadonlySet<string>;
  onSelect: (selection: GraphSelection) => void;
  onClear: () => void;
};

export function GraphCanvas({ projection, visible, selection, resetVersion, stale, mode = "structure", emphasisIds, onSelect, onClear }: Props) {
  const { container, core, failure, hoverText, zoom } = useCytoscape({
    projection, visibleIds: visible.ids, selectedRendererId: selectionRendererId(selection),
    resetVersion, stale, emphasisIds, onSelect,
  });
  const ready = !!core && !failure;
  const hasVisible = visible.nodes.length > 0;
  const canCenter = ready && (mode === "impact" || (!!projection.focusId && visible.ids.has(projection.focusId)));
  const adjustZoom = (factor: number) => {
    if (!core || core.destroyed()) return;
    core.zoom({ level: Math.min(core.maxZoom(), Math.max(core.minZoom(), core.zoom() * factor)),
      renderedPosition: { x: core.width() / 2, y: core.height() / 2 } });
  };
  const pan = (x: number, y: number) => { if (core && !core.destroyed()) core.panBy({ x, y }); };

  return <section className="production-graph" aria-label={mode === "impact" ? "Impact graph workspace" : "Structure graph workspace"}>
    <div className="production-graph-controls" role="group" aria-label="Graph viewport controls">
      <Button variant="secondary" disabled={!ready || (!hasVisible && mode !== "impact")} onClick={() => { if (core) fitVisible(core, projection); }}>Fit to View</Button>
      <Button variant="secondary" disabled={!canCenter} onClick={() => { if (core) { if (mode === "impact") core.pan({ x: core.width() / 2, y: core.height() / 2 }); else centerFocus(core, projection.focusId); } }}>{mode === "impact" ? "Center Origin" : "Center Focus"}</Button>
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
      {mode === "impact" && <HopRings core={core} rings={projection.rings ?? []} />}
      <div className="production-graph-host" ref={container} data-testid={mode === "impact" ? "impact-canvas" : "structure-canvas"}
        role="img" aria-label="Directed supply chain graph. Use the viewport controls and accessible node and relationship lists to explore by keyboard." />
      {failure ? <div className="production-graph-overlay" role="alert">{failure}</div>
        : !ready ? <div className="production-graph-overlay" role="status">Initializing graph renderer…</div>
          : !hasVisible && mode !== "impact" ? <div className="production-graph-overlay" role="status">No nodes match the current filter.</div> : null}
    </div>
    <div className="production-graph-context">
      <span>{mode === "impact" ? "Drag background to pan · zoom to inspect · positions represent returned hop groups, not elapsed time." : "Drag background to pan · drag nodes to arrange · scroll or use controls to zoom · select a node or edge to inspect."}</span>
      {visible.edges.length > 14 && <span>Dense graph: relationship labels are shown on hover, selected edges and small or explicit highlighted paths. Full records remain available in the lists.</span>}
      <span className="production-graph-hover">{hoverText || "Hover for full identity and direction."}</span>
    </div>
    {mode === "structure" ? <div className="production-graph-legend" aria-label="Entity and relationship legend">
      {Object.entries(entityStyles).map(([type, item]) => <span key={type} data-entity-type={type}>
        <b style={{ "--entity-color": item.color } as CSSProperties} aria-hidden="true">{item.symbol}</b>{type}
      </span>)}
      <span>→ SUPPLIES / directed association</span><span>⇢ DEPENDS_ON / Event association</span>
      <span>⋯ geographic / industry</span><span>Type colors are not risk levels.</span>
    </div> : <div className="production-graph-legend"><span>H0 direct company / origin · H1–H3 downstream</span><span>→ exact returned SUPPLIES</span><span>Highlighted path is not an additional risk calculation.</span></div>}
  </section>;
}

function HopRings({ core, rings }: { core: Core | null; rings: { hop: number; radius: number }[] }) {
  const group = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!core || core.destroyed()) return;
    const update = () => {
      if (core.destroyed()) return;
      const pan = core.pan();
      group.current?.setAttribute("transform", `translate(${pan.x} ${pan.y}) scale(${core.zoom()})`);
      group.current?.querySelectorAll("text").forEach(text => text.setAttribute("font-size", String(12 / core.zoom())));
    };
    core.on("viewport resize", update);
    update();
    return () => { if (!core.destroyed()) core.off("viewport resize", update); };
  }, [core, rings]);
  return <svg className="impact-hop-overlay" aria-hidden="true"><g ref={group}>
    {rings.map(ring => <g key={ring.hop}><circle r={ring.radius} fill="none" stroke="#52657a" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" /><text x={ring.radius} y={-8} fill="#b4c3d4" fontSize={15}>H{ring.hop}</text></g>)}
  </g></svg>;
}
