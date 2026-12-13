import { useEffect, useRef, useState } from "react";
import type { Core, EventObject } from "cytoscape";
import { structureStyles } from "./rendererStyles";
import { newRendererState, syncStructureRenderer } from "./rendererSync";
import type { GraphProjection, GraphSelection } from "./structureProjection";

// Numeric lifecycle diagnostics only; no retained Core, DOM or callback references.
let createdRenderers = 0, destroyedRenderers = 0, resizeBindings = 0;
function publishLifecycle() {
  const data = document.documentElement.dataset;
  data.rendererCreated = String(createdRenderers);
  data.rendererDestroyed = String(destroyedRenderers);
  data.rendererActive = String(createdRenderers - destroyedRenderers);
  data.rendererResizeBindings = String(resizeBindings);
}

type Inputs = {
  projection: GraphProjection;
  visibleIds: ReadonlySet<string>;
  selectedRendererId: string | null;
  resetVersion: number;
  stale: boolean;
  emphasisIds?: ReadonlySet<string>;
  onSelect: (selection: GraphSelection) => void;
};

export function useCytoscape({ projection, visibleIds, selectedRendererId, resetVersion, stale, emphasisIds, onSelect }: Inputs) {
  const container = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onSelect, stale });
  const lifecycle = useRef(newRendererState());
  const presetMode = useRef(Boolean(projection.positions));
  const [core, setCore] = useState<Core | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [hoverText, setHoverText] = useState("");
  const [zoom, setZoom] = useState(100);

  useEffect(() => { callbacks.current = { onSelect, stale }; }, [onSelect, stale]);

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    let disposed = false;
    let instance: Core | undefined;
    let observer: ResizeObserver | undefined;
    let frame: number | undefined;
    let registered = false, resizeBound = false, lastZoom = 100;

    const selectedPosition = () => {
      const id = host.dataset.selectedRendererId;
      const selected = id && instance ? instance.getElementById(id) : null;
      if (!selected?.length || selected.hasClass("graph-hidden")) {
        if (host.dataset.selectedX !== undefined) delete host.dataset.selectedX;
        if (host.dataset.selectedY !== undefined) delete host.dataset.selectedY;
        return;
      }
      try {
        const point = selected.nodes().length ? selected.nodes()[0].renderedPosition() : selected.edges()[0].renderedMidpoint();
        if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) {
          if (host.dataset.selectedX !== String(point.x)) host.dataset.selectedX = String(point.x);
          if (host.dataset.selectedY !== String(point.y)) host.dataset.selectedY = String(point.y);
        }
      } catch { /* A diagnostic must never disrupt graph interaction. */ }
    };
    const resize = () => {
      if (instance && !instance.destroyed()) instance.resize();
    };
    const tap = (event: EventObject) => {
      if (callbacks.current.stale || event.target.hasClass("graph-hidden")) return;
      callbacks.current.onSelect({ kind: event.target.isNode() ? "node" : "edge", id: String(event.target.data("domainId")) });
    };
    const enter = (event: EventObject) => {
      const target = event.target;
      if (target.hasClass("graph-hidden")) return;
      target.addClass("graph-hover");
      setHoverText(target.isNode()
        ? String(target.data("entityType")) + " · " + String(target.data("fullLabel")) + (target.data("impactHop") === undefined ? "" : " · H" + target.data("impactHop") + (typeof target.data("metric") === "number" ? " · " + target.data("metric").toFixed(3) : ""))
        : String(target.data("relationType")) + " · " + String(target.source().data("fullLabel")) + " → " + String(target.target().data("fullLabel")));
    };
    const leave = (event: EventObject) => { event.target.removeClass("graph-hover"); setHoverText(""); };
    const viewport = () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (!instance || instance.destroyed() || disposed) return;
        const pan = instance.pan();
        host.dataset.zoom = String(instance.zoom());
        host.dataset.panX = String(pan.x);
        host.dataset.panY = String(pan.y);
        const nextZoom = Math.round(instance.zoom() * 100);
        if (nextZoom !== lastZoom) { lastZoom = nextZoom; setZoom(nextZoom); }
        selectedPosition();
      });
    };


    const dispose = () => {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      if (resizeBound) { resizeBindings--; resizeBound = false; }
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (instance && !instance.destroyed()) {
        lifecycle.current.layout?.stop();
        instance.off("tap", "node, edge", tap);
        instance.off("mouseover", "node, edge", enter);
        instance.off("mouseout", "node, edge", leave);
        instance.off("viewport", viewport);
        instance.off("render", selectedPosition);
        instance.stop(true, false);
        instance.destroy();
      }
      if (registered && instance?.destroyed()) { destroyedRenderers++; registered = false; }
      instance = undefined;
      delete host.dataset.graphReady;
      publishLifecycle();
    };

    // Lazy engine loading keeps the graph library out of non-graph route execution.
    void import("cytoscape").then(({ default: cytoscape }) => {
      if (disposed) return;
      lifecycle.current = newRendererState();
      instance = cytoscape({
        container: host, elements: [], style: structureStyles,
        layout: { name: "preset" }, minZoom: 0.15, maxZoom: 3,
        boxSelectionEnabled: false, autounselectify: true,
        selectionType: "single", autoungrabify: presetMode.current,
      });
      registered = true;
      host.dataset.rendererInstance = String(++createdRenderers);
      publishLifecycle();
      instance.on("tap", "node, edge", tap);
      instance.on("mouseover", "node, edge", enter);
      instance.on("mouseout", "node, edge", leave);
      instance.on("viewport", viewport);
      instance.on("render", selectedPosition);
      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(resize);
        observer.observe(host);
      } else window.addEventListener("resize", resize);
      resizeBound = true; resizeBindings++; publishLifecycle();
      viewport();
      setCore(instance);
    }).catch(() => {
      if (!disposed) {
        dispose();
        setFailure("The graph renderer could not initialize. The returned graph remains available in the text lists.");
      }
    });

    return dispose;
  }, []);

  useEffect(() => {
    const host = container.current;
    if (!core || core.destroyed() || !host) return;
    let cancelled = false;
    let layoutFrame: number | undefined;
    try {
      const previousLayouts = lifecycle.current.layoutCount;
      const started = performance.now();
      syncStructureRenderer(core, lifecycle.current, projection, visibleIds, selectedRendererId, resetVersion, stale, emphasisIds);
      const elapsed = performance.now() - started;
      host.dataset.syncMs = String(elapsed);
      if (previousLayouts !== lifecycle.current.layoutCount) {
        host.dataset.layoutMs = String(elapsed);
        host.dataset.layoutRunMs = String(lifecycle.current.layoutRunMs ?? 0);
        delete host.dataset.layoutFrameMs;
        const syncEnded = performance.now();
        // Browser-local two-frame readiness proxy, not a GPU paint measurement.
        layoutFrame = requestAnimationFrame(() => {
          layoutFrame = requestAnimationFrame(() => {
            layoutFrame = undefined;
            if (!cancelled) host.dataset.layoutFrameMs = String(performance.now() - syncEnded);
          });
        });
      }
      queueMicrotask(() => { if (!cancelled) setFailure(null); });
      host.dataset.graphReady = "true";
      host.dataset.emphasisCount=String(core.elements(".graph-emphasis").length);
      host.dataset.layoutCount = String(lifecycle.current.layoutCount);
      host.dataset.graphNodes = String(core.nodes().filter(n => !n.hasClass("graph-hidden")).length);
      host.dataset.graphEdges = String(core.edges().filter(e => !e.hasClass("graph-hidden")).length);
      host.dataset.selectedRendererId = selectedRendererId ?? "";
      // The render listener publishes the selected geometry after paint.
      delete host.dataset.selectedX;
      delete host.dataset.selectedY;
    } catch {
      delete host.dataset.graphReady;
      queueMicrotask(() => {
        if (!cancelled) setFailure("The live graph could not be rendered. No alternate topology is substituted; use the returned text lists.");
      });
    }
    return () => { cancelled = true; if (layoutFrame !== undefined) cancelAnimationFrame(layoutFrame); };
  }, [core, projection, visibleIds, selectedRendererId, resetVersion, stale, emphasisIds]);

  return { container, core, failure, hoverText, zoom };
}
