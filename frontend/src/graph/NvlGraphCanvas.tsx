import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { NVL, Node as NvlNode, NvlOptions, Relationship as NvlRelationship } from "@neo4j-nvl/base";
import { InteractiveNvlWrapper } from "@neo4j-nvl/react";
import {
  adaptProjectionToNvl,
  b1EntityStyles,
  b1ImpactColors,
  compactCaption,
  type GraphViewMode,
  type HopLaneSpec,
  type NvlEdgeTooltipMeta,
  type NvlNodeTooltipMeta,
} from "./nvlAdapter";
import { selectionRendererId, type GraphProjection, type GraphSelection, type VisibleStructure } from "./structureProjection";
import "./NvlGraphCanvas.css";

// Numeric lifecycle diagnostics only; no retained NVL, DOM or callback references.
let createdRenderers = 0;
let destroyedRenderers = 0;
function publishLifecycle() {
  const data = document.documentElement.dataset;
  data.rendererCreated = String(createdRenderers);
  data.rendererDestroyed = String(destroyedRenderers);
  data.rendererActive = String(Math.max(0, createdRenderers - destroyedRenderers));
}

type TooltipState =
  | { kind: "node"; meta: NvlNodeTooltipMeta; x: number; y: number }
  | { kind: "edge"; meta: NvlEdgeTooltipMeta; x: number; y: number };

type Props = {
  projection: GraphProjection;
  visible: VisibleStructure;
  selection: GraphSelection | null;
  resetVersion: number;
  stale: boolean;
  mode?: GraphViewMode;
  emphasisIds?: ReadonlySet<string>;
  compact?: boolean;
  onSelect: (selection: GraphSelection) => void;
  onClear: () => void;
};

type LabelPlacement = {
  id: string;
  x: number;
  y: number;
  name: string;
  sub?: string;
  isFocus: boolean;
  isSelected: boolean;
  isMuted: boolean;
  accent?: string;
};

const NVL_MIN_ZOOM = 0.15;
const NVL_MAX_ZOOM = 3;

export function NvlGraphCanvas({
  projection,
  visible,
  selection,
  resetVersion,
  stale,
  mode = "structure",
  emphasisIds,
  compact = false,
  onSelect,
  onClear,
}: Props) {
  const nvlRef = useRef<NVL | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const laneGroupRef = useRef<SVGGElement>(null);
  const lastTopologyKeyRef = useRef<string | null>(null);
  const lastResetRef = useRef<number>(-1);
  const layoutCountRef = useRef<number>(0);
  const layoutStartedRef = useRef<number>(0);
  const autoFittedTopologyRef = useRef<string | null>(null);

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [labels, setLabels] = useState<LabelPlacement[]>([]);
  const labelFrameRef = useRef<number | undefined>(undefined);

  const selectedRendererId = selectionRendererId(selection);
  const hasVisible = visible.nodes.length > 0;

  const adapted = useMemo(
    () =>
      adaptProjectionToNvl({
        projection,
        visible,
        mode,
        selectedRendererId,
        emphasisIds,
        hoveredRendererId: hoveredId,
        compact,
      }),
    [projection, visible, mode, selectedRendererId, emphasisIds, hoveredId, compact],
  );

  // Pure memo keyed strictly by topology + visible node IDs + resetVersion so
  // hovering, selecting, or path highlighting NEVER shifts dragged nodes or triggers re-layout.
  const visibleNodeKey = useMemo(() => visible.nodes.map((n) => n.id).join("|"), [visible.nodes]);
  const layoutPositions = useMemo(() => {
    void resetVersion;
    void visibleNodeKey;
    return adapted.positions;
    // Intentionally scoped to topology/node-membership/reset rather than hover/selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, projection.topologyKey, resetVersion, visibleNodeKey]);

  // Refs allow stable NVL callbacks without re-registering handlers on every render.
  const latestRef = useRef({
    onSelect,
    onClear,
    stale,
    adapted,
    projection,
    visible,
    mode,
    compact,
  });
  useEffect(() => {
    latestRef.current = { onSelect, onClear, stale, adapted, projection, visible, mode, compact };
  });

  const syncLaneOverlay = useCallback(() => {
    const nvl = nvlRef.current;
    const host = hostRef.current;
    if (!nvl || !host) return;
    try {
      const scale = nvl.getScale();
      const pan = nvl.getPan();
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      const group = laneGroupRef.current;
      if (group && latestRef.current.mode === "impact") {
        // Official NVL mapping: screen = (world - pan) * scale + containerSize / 2
        const tx = w / 2 - pan.x * scale;
        const ty = h / 2 - pan.y * scale;
        group.setAttribute("transform", `translate(${tx} ${ty}) scale(${scale})`);
      }

      if (labelFrameRef.current !== undefined) return;
      labelFrameRef.current = requestAnimationFrame(() => {
        labelFrameRef.current = undefined;
        const curNvl = nvlRef.current;
        const curHost = hostRef.current;
        if (!curNvl || !curHost) return;
        try {
          const curScale = curNvl.getScale();
          const curPan = curNvl.getPan();
          const cw = curHost.clientWidth || 1;
          const ch = curHost.clientHeight || 1;
          const cur = latestRef.current;
          const nvlNodes = curNvl.getNodes();
          const candidates: (LabelPlacement & { priority: number; radiusPx: number })[] = [];
          for (const item of nvlNodes) {
            const meta = cur.adapted.nodeMeta.get(item.id);
            if (!meta || typeof item.x !== "number" || typeof item.y !== "number") continue;
            const sx = (item.x - curPan.x) * curScale + cw / 2;
            const sy = (item.y - curPan.y) * curScale + ch / 2;
            const radiusPx = Math.max(8, (item.size ?? 26) * curScale);
            if (sx < -120 || sx > cw + 120 || sy < -80 || sy > ch + 80) continue;
            const isSelected = item.selected === true;
            const isHovered = item.hovered === true;
            const isMuted = item.disabled === true;
            const sub =
              cur.mode === "impact" && meta.impactHop !== undefined
                ? meta.metric !== null && meta.metric !== undefined
                  ? `H${meta.impactHop} · ${meta.metric.toFixed(3)}${meta.isDirect && meta.impactHop === 0 ? " · Direct" : ""}`
                  : `H${meta.impactHop}${meta.isDirect && meta.impactHop === 0 ? " · Direct" : ""}`
                : meta.isFocus
                  ? "Focus"
                  : undefined;
            const accent =
              cur.mode === "impact" && meta.impactLevel
                ? b1ImpactColors[meta.impactLevel]
                : b1EntityStyles[meta.entityType]?.color;
            const priority = isHovered ? 100 : isSelected ? 90 : meta.isFocus ? 80 : meta.isDirect ? 70 : !isMuted ? 50 : 10;
            candidates.push({
              id: item.id,
              x: sx,
              y: sy + radiusPx,
              name: compactCaption(meta.label, cur.compact ? 18 : curScale < 0.55 ? 16 : 22),
              sub,
              isFocus: meta.isFocus,
              isSelected: isSelected || isHovered,
              isMuted,
              accent,
              priority,
              radiusPx,
            });
          }

          // Greedy screen-space collision avoidance so dense Structure graphs stay readable.
          candidates.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
          const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];
          const nextLabels: LabelPlacement[] = [];
          for (const c of candidates) {
            const estW = Math.min(156, Math.max(46, c.name.length * 6.5 + 18));
            const estH = c.sub ? 34 : 21;
            const box = { x1: c.x - estW / 2 - 2, y1: c.y + 4, x2: c.x + estW / 2 + 2, y2: c.y + 4 + estH };
            const mustShow = cur.mode === "impact" || c.priority >= 80;
            const collides =
              !mustShow &&
              placedBoxes.some((b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2));
            if (collides) continue;
            placedBoxes.push(box);
            nextLabels.push({
              id: c.id,
              x: c.x,
              y: c.y,
              name: c.name,
              sub: c.sub,
              isFocus: c.isFocus,
              isSelected: c.isSelected,
              isMuted: c.isMuted,
              accent: c.accent,
            });
          }
          setLabels(nextLabels);
        } catch {
          // Safe guard during teardown.
        }
      });
    } catch {
      // Overlay sync is cosmetic and must never interrupt graph interaction.
    }
  }, []);

  const publishViewport = useCallback(() => {
    const nvl = nvlRef.current;
    const host = hostRef.current;
    if (!nvl || !host) return;
    try {
      const scale = nvl.getScale();
      const pan = nvl.getPan();
      if (Number.isFinite(scale)) {
        host.dataset.zoom = String(scale);
        setZoomPct(Math.round(scale * 100));
      }
      if (pan && Number.isFinite(pan.x) && Number.isFinite(pan.y)) {
        host.dataset.panX = String(pan.x);
        host.dataset.panY = String(pan.y);
      }
      syncLaneOverlay();
    } catch {
      // Safe guard if NVL instance is tearing down.
    }
  }, [syncLaneOverlay]);

  const fitAllVisible = useCallback(() => {
    const nvl = nvlRef.current;
    if (!nvl) return;
    const ids = latestRef.current.adapted.nodes.map((node) => node.id);
    if (!ids.length) return;
    try {
      nvl.fit(ids, {
        animated: false,
        maxZoom: latestRef.current.compact ? 1.15 : latestRef.current.mode === "impact" ? 1.1 : 1.05,
        minZoom: NVL_MIN_ZOOM,
      });
      requestAnimationFrame(() => publishViewport());
    } catch {
      // Ignore if tearing down.
    }
  }, [publishViewport]);

  const centerTarget = useCallback(() => {
    const nvl = nvlRef.current;
    if (!nvl) return;
    try {
      const { projection: curProj, mode: curMode } = latestRef.current;
      if (curMode === "impact") {
        nvl.setPan(0, 0);
      } else if (curProj.focusId) {
        const pos = nvl.getPositionById(curProj.focusId);
        if (pos && typeof pos.x === "number" && typeof pos.y === "number") {
          nvl.setPan(pos.x, pos.y);
        } else {
          nvl.fit([curProj.focusId], { animated: false, maxZoom: 1.1 });
        }
      }
      requestAnimationFrame(() => publishViewport());
    } catch {
      // Ignore if tearing down.
    }
  }, [publishViewport]);

  const adjustZoom = useCallback(
    (factor: number) => {
      const nvl = nvlRef.current;
      if (!nvl) return;
      try {
        const next = Math.min(NVL_MAX_ZOOM, Math.max(NVL_MIN_ZOOM, nvl.getScale() * factor));
        nvl.setZoom(next);
        requestAnimationFrame(() => publishViewport());
      } catch {
        // Ignore if tearing down.
      }
    },
    [publishViewport],
  );

  const panBy = useCallback(
    (dx: number, dy: number) => {
      const nvl = nvlRef.current;
      if (!nvl) return;
      try {
        const pan = nvl.getPan();
        const scale = Math.max(NVL_MIN_ZOOM, nvl.getScale());
        // Negate delta so "Pan right" shifts viewport contents right (matching prior Cytoscape test expectations).
        nvl.setPan(pan.x + dx / scale, pan.y + dy / scale);
        requestAnimationFrame(() => publishViewport());
      } catch {
        // Ignore if tearing down.
      }
    },
    [publishViewport],
  );

  // Track lifecycle metrics cleanly.
  useEffect(() => {
    const host = hostRef.current;
    createdRenderers++;
    if (host) host.dataset.rendererInstance = String(createdRenderers);
    publishLifecycle();
    return () => {
      if (labelFrameRef.current !== undefined) cancelAnimationFrame(labelFrameRef.current);
      destroyedRenderers++;
      publishLifecycle();
      if (host) delete host.dataset.graphReady;
    };
  }, []);

  // Re-sync overlay and diagnostics on resize.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      syncLaneOverlay();
      publishViewport();
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [syncLaneOverlay, publishViewport]);

  // Synchronize diagnostic attributes whenever projection, visibility, or selection updates.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (failure) {
      delete host.dataset.graphReady;
      return;
    }

    const topologyChanged = lastTopologyKeyRef.current !== projection.topologyKey;
    const resetChanged = lastResetRef.current !== resetVersion && !stale;
    if (topologyChanged || resetChanged) {
      layoutStartedRef.current = performance.now();
      layoutCountRef.current += 1;
      lastTopologyKeyRef.current = projection.topologyKey;
      if (!stale) lastResetRef.current = resetVersion;
      if (resetChanged) autoFittedTopologyRef.current = null;
      host.dataset.layoutCount = String(layoutCountRef.current);
      if (ready && nvlRef.current) {
        if (layoutPositions?.length) {
          try {
            nvlRef.current.setNodePositions(layoutPositions, mode === "structure");
          } catch {
            // Safe guard if wrapper hasn't finished mounting nodes yet.
          }
        }
        const elapsed = performance.now() - layoutStartedRef.current;
        host.dataset.layoutMs = String(elapsed);
        host.dataset.layoutRunMs = String(elapsed);
        if (mode === "impact" || resetChanged) {
          requestAnimationFrame(() => {
            fitAllVisible();
            autoFittedTopologyRef.current = projection.topologyKey;
          });
        }
      }
    }

    host.dataset.graphNodes = String(visible.nodes.length);
    host.dataset.graphEdges = String(visible.edges.length);
    host.dataset.selectedRendererId = selectedRendererId ?? "";
    host.dataset.emphasisCount = String(emphasisIds?.size ?? 0);
    if (ready) {
      host.dataset.graphReady = "true";
      publishViewport();
    }
  }, [
    layoutPositions,
    emphasisIds,
    failure,
    fitAllVisible,
    mode,
    projection.topologyKey,
    publishViewport,
    ready,
    resetVersion,
    selectedRendererId,
    stale,
    visible.edges.length,
    visible.nodes.length,
  ]);

  const nvlOptions = useMemo<NvlOptions>(
    () => ({
      renderer: "canvas",
      layout: mode === "impact" ? "free" : "forceDirected",
      layoutOptions: mode === "structure" ? { seedingMethod: "circle" } : undefined,
      minZoom: NVL_MIN_ZOOM,
      maxZoom: NVL_MAX_ZOOM,
      allowDynamicMinZoom: true,
      initialZoom: mode === "impact" ? 0.95 : 0.85,
      disableTelemetry: true,
      disableWebWorkers: true,
      disableAria: true, // Our component provides full accessible DOM alternatives and labels.
      styling: {
        defaultNodeColor: "#2563EB",
        defaultRelationshipColor: "#64748B",
        nodeDefaultBorderColor: "#FFFFFF",
        selectedBorderColor: "#1D4ED8",
        selectedInnerBorderColor: "#DBEAFE",
        dropShadowColor: "rgba(15, 23, 42, 0.16)",
        disabledItemColor: "#CBD5E1",
        disabledItemFontColor: "#94A3B8",
        overlayLineColor: "#475569",
      },
    }),
    [mode],
  );

  const nvlCallbacks = useMemo(
    () => ({
      onLayoutDone: () => {
        const host = hostRef.current;
        setReady(true);
        if (host) {
          host.dataset.graphReady = "true";
          const elapsed = layoutStartedRef.current ? performance.now() - layoutStartedRef.current : 0;
          if (elapsed > 0) {
            host.dataset.layoutMs = String(elapsed);
            host.dataset.layoutRunMs = String(elapsed);
          }
          host.dataset.layoutCount = String(Math.max(1, layoutCountRef.current));
        }
        if (autoFittedTopologyRef.current !== latestRef.current.projection.topologyKey) {
          autoFittedTopologyRef.current = latestRef.current.projection.topologyKey;
          requestAnimationFrame(() => fitAllVisible());
        } else {
          publishViewport();
        }
      },
      onLayoutStep: () => {
        syncLaneOverlay();
      },
    }),
    [fitAllVisible, publishViewport, syncLaneOverlay],
  );

  const mouseEventCallbacks = useMemo(
    () => ({
      onNodeClick: (node: NvlNode) => {
        const { stale: isStale, adapted: cur, onSelect: notify } = latestRef.current;
        if (isStale) return;
        const meta = cur.nodeMeta.get(node.id);
        if (meta) notify({ kind: "node", id: meta.domainId });
      },
      onRelationshipClick: (rel: NvlRelationship) => {
        const { stale: isStale, adapted: cur, onSelect: notify } = latestRef.current;
        if (isStale) return;
        const meta = cur.edgeMeta.get(rel.id);
        if (meta) notify({ kind: "edge", id: meta.domainId });
      },
      onCanvasClick: () => {
        setTooltip(null);
      },
      onHover: (element: NvlNode | NvlRelationship | undefined, _hit: unknown, event: MouseEvent) => {
        if (!element) {
          setHoveredId(null);
          setTooltip(null);
          syncLaneOverlay();
          return;
        }
        setHoveredId(element.id);
        syncLaneOverlay();
        const frameRect = frameRef.current?.getBoundingClientRect();
        const x = frameRect ? Math.min(Math.max(12, event.clientX - frameRect.left + 14), frameRect.width - 292) : 16;
        const y = frameRect ? Math.min(Math.max(12, event.clientY - frameRect.top + 14), frameRect.height - 130) : 16;
        const cur = latestRef.current.adapted;
        const nodeMeta = cur.nodeMeta.get(element.id);
        if (nodeMeta) {
          setTooltip({ kind: "node", meta: nodeMeta, x, y });
          return;
        }
        const edgeMeta = cur.edgeMeta.get(element.id);
        if (edgeMeta) {
          setTooltip({ kind: "edge", meta: edgeMeta, x, y });
        }
      },
      onPan: () => {
        publishViewport();
      },
      onZoomAndPan: () => {
        publishViewport();
      },
      onDrag: mode === "structure",
      onDragEnd: () => {
        syncLaneOverlay();
      },
    }),
    [mode, publishViewport, syncLaneOverlay],
  );

  const interactionOptions = useMemo(
    () => ({
      selectOnClick: false,
      drawShadowOnHover: true,
      excludeNodeMargin: true,
    }),
    [],
  );

  const handleInitError = useCallback((error: unknown) => {
    setFailure(
      error instanceof Error
        ? `The graph renderer could not initialize (${error.message}). Full records remain available in the lists below.`
        : "The graph renderer could not initialize. Full records remain available in the lists below.",
    );
  }, []);

  // Ensure initial readiness and fit-to-view even if a force layout settles slowly or is empty.
  useEffect(() => {
    if (failure) return;
    let attempts = 0;
    let timer: number | undefined;
    const check = () => {
      attempts += 1;
      if (nvlRef.current) {
        setReady(true);
        const host = hostRef.current;
        if (host) {
          host.dataset.graphReady = "true";
          host.dataset.layoutCount = String(Math.max(1, layoutCountRef.current));
        }
        if (hasVisible && autoFittedTopologyRef.current !== latestRef.current.projection.topologyKey) {
          if (mode === "impact" || !nvlRef.current.isLayoutMoving() || attempts >= 18) {
            autoFittedTopologyRef.current = latestRef.current.projection.topologyKey;
            fitAllVisible();
          }
        }
        if (mode === "impact" || !hasVisible || !nvlRef.current.isLayoutMoving() || attempts >= 18) {
          publishViewport();
          return;
        }
      }
      if (attempts < 30) {
        timer = window.setTimeout(check, 80);
      }
    };
    timer = window.setTimeout(check, 60);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [failure, mode, hasVisible, fitAllVisible, publishViewport, projection.topologyKey]);

  const hoverSummary = tooltip
    ? tooltip.kind === "node"
      ? `${tooltip.meta.entityType} · ${tooltip.meta.fullLabel}${tooltip.meta.impactHop !== undefined ? ` · H${tooltip.meta.impactHop}` : ""}${typeof tooltip.meta.metric === "number" ? ` · ${tooltip.meta.metric.toFixed(3)}` : ""}`
      : `${tooltip.meta.relationType} · ${tooltip.meta.sourceLabel} → ${tooltip.meta.targetLabel}${typeof tooltip.meta.weight === "number" ? ` · weight ${tooltip.meta.weight.toFixed(2)}` : ""}`
    : "Hover a node or relationship for full identity and direction.";

  const canCenter = ready && (mode === "impact" || (!!projection.focusId && visible.ids.has(projection.focusId)));

  return (
    <section
      className={`nvl-graph${compact ? " nvl-graph--compact" : ""}`}
      aria-label={mode === "impact" ? "Impact graph workspace" : "Structure graph workspace"}
      data-renderer="neo4j-nvl"
    >
      {compact ? (
        <div className="nvl-graph-controls nvl-graph-controls-compact" role="group" aria-label="Preview graph controls">
          <span className="nvl-graph-badge">Neo4j NVL · H0–H3</span>
          <div>
            <button type="button" disabled={!ready || !hasVisible} onClick={fitAllVisible}>Fit</button>
            <button type="button" className="nvl-ctrl-icon" aria-label="Zoom in" disabled={!ready || !hasVisible || zoomPct >= 300} onClick={() => adjustZoom(1.25)}>+</button>
            <output aria-label="Graph zoom">{zoomPct}%</output>
            <button type="button" className="nvl-ctrl-icon" aria-label="Zoom out" disabled={!ready || !hasVisible || zoomPct <= 15} onClick={() => adjustZoom(0.8)}>−</button>
          </div>
        </div>
      ) : (
        <div className="nvl-graph-controls" role="group" aria-label="Graph viewport controls">
          <button type="button" disabled={!ready || (!hasVisible && mode !== "impact")} onClick={fitAllVisible}>Fit to View</button>
          <button type="button" disabled={!canCenter} onClick={centerTarget}>{mode === "impact" ? "Center Origin" : "Center Focus"}</button>
          <button type="button" className="nvl-ctrl-icon" aria-label="Zoom in" disabled={!ready || !hasVisible || zoomPct >= 300} onClick={() => adjustZoom(1.25)}>+</button>
          <output aria-label="Graph zoom">{zoomPct}%</output>
          <button type="button" className="nvl-ctrl-icon" aria-label="Zoom out" disabled={!ready || !hasVisible || zoomPct <= 15} onClick={() => adjustZoom(0.8)}>−</button>
          <div className="nvl-graph-pan" role="group" aria-label="Keyboard-operable pan controls">
            {([
              ["Pan left", -64, 0, "←"],
              ["Pan right", 64, 0, "→"],
              ["Pan up", 0, -64, "↑"],
              ["Pan down", 0, 64, "↓"],
            ] as const).map(([label, dx, dy, symbol]) => (
              <button key={label} type="button" className="nvl-ctrl-icon" aria-label={label} disabled={!ready || !hasVisible} onClick={() => panBy(dx, dy)}>
                {symbol}
              </button>
            ))}
          </div>
          <span className="nvl-graph-badge">{mode === "impact" ? "NVL · Hop Lanes" : "NVL · Force Layout"}</span>
          <button type="button" className="nvl-ctrl-clear" disabled={!selection || stale} onClick={onClear}>Clear Highlight</button>
        </div>
      )}

      <div className="nvl-graph-frame" ref={frameRef}>
        {mode === "impact" && adapted.hopLanes.length > 0 && (
          <HopLanesOverlay groupRef={laneGroupRef} lanes={adapted.hopLanes} compact={compact} />
        )}

        <div
          className="nvl-graph-host"
          ref={hostRef}
          data-testid={mode === "impact" ? "impact-canvas" : "structure-canvas"}
          role="img"
          aria-label="Directed supply chain graph powered by Neo4j Visualization Library. Use viewport controls and accessible node and relationship lists to explore by keyboard."
        >
          {!failure && (
            <InteractiveNvlWrapper
              key={mode}
              ref={nvlRef}
              nodes={adapted.nodes}
              rels={adapted.rels}
              positions={layoutPositions}
              nvlOptions={nvlOptions}
              nvlCallbacks={nvlCallbacks}
              mouseEventCallbacks={mouseEventCallbacks}
              interactionOptions={interactionOptions}
              onInitializationError={handleInitError}
              style={{ width: "100%", height: "100%" }}
            />
          )}
        </div>

        <div className="nvl-node-labels" aria-hidden="true">
          {labels.map((label) => (
            <div
              key={label.id}
              className={`nvl-node-label${label.isFocus ? " is-focus" : ""}${label.isSelected ? " is-selected" : ""}${label.isMuted ? " is-muted" : ""}${compact ? " nvl-node-label--compact" : ""}`}
              style={{
                transform: `translate(${Math.round(label.x)}px, ${Math.round(label.y)}px) translate(-50%, 5px)`,
              }}
            >
              <span>{label.name}</span>
              {label.sub && (
                <small style={mode === "impact" && label.accent ? { color: label.accent } : undefined}>
                  {label.sub}
                </small>
              )}
            </div>
          ))}
        </div>

        {tooltip && (
          <div className="nvl-tooltip" role="tooltip" style={{ left: tooltip.x, top: tooltip.y }}>
            {tooltip.kind === "node" ? (
              <>
                <span className="nvl-tooltip-type">
                  <i
                    className="nvl-tooltip-dot"
                    style={{
                      "--dot-color":
                        mode === "impact" && tooltip.meta.impactLevel
                          ? b1ImpactColors[tooltip.meta.impactLevel] ?? "#2563EB"
                          : b1EntityStyles[tooltip.meta.entityType]?.color ?? "#2563EB",
                    } as CSSProperties}
                    aria-hidden="true"
                  />
                  {tooltip.meta.entityType}
                  {tooltip.meta.impactHop !== undefined ? ` · H${tooltip.meta.impactHop}` : ""}
                  {tooltip.meta.isDirect ? " · Direct" : ""}
                </span>
                <strong>{tooltip.meta.fullLabel}</strong>
                <small>ID: {tooltip.meta.entityId}</small>
                {typeof tooltip.meta.metric === "number" && (
                  <small>
                    {tooltip.meta.impactLevel === "TRANSMISSION" ? "Transmission factor" : "Propagated risk"}:{" "}
                    {tooltip.meta.metric.toFixed(3)}
                    {tooltip.meta.impactLevel && tooltip.meta.impactLevel !== "TRANSMISSION"
                      ? ` (${tooltip.meta.impactLevel})`
                      : ""}
                  </small>
                )}
              </>
            ) : (
              <>
                <span className="nvl-tooltip-type">
                  <i className="nvl-tooltip-dot" style={{ "--dot-color": "#1D4ED8" } as CSSProperties} aria-hidden="true" />
                  Relationship
                </span>
                <strong>{tooltip.meta.relationType}</strong>
                <small>
                  {tooltip.meta.sourceLabel} → {tooltip.meta.targetLabel}
                </small>
                {typeof tooltip.meta.weight === "number" && (
                  <small>
                    Weight: {tooltip.meta.weight.toFixed(3)}
                    {tooltip.meta.weightSource ? ` (${tooltip.meta.weightSource})` : ""}
                  </small>
                )}
                {tooltip.meta.evidenceAvailability && <small>Evidence: {tooltip.meta.evidenceAvailability}</small>}
              </>
            )}
          </div>
        )}

        {failure ? (
          <div className="nvl-graph-overlay" role="alert">{failure}</div>
        ) : !ready ? (
          <div className="nvl-graph-overlay" role="status">Initializing Neo4j NVL renderer…</div>
        ) : !hasVisible && mode !== "impact" ? (
          <div className="nvl-graph-overlay" role="status">No nodes match the current filter.</div>
        ) : null}
      </div>

      {!compact && (
        <>
          <div className="nvl-graph-context">
            <span>
              {mode === "impact"
                ? "Scroll to zoom · drag background to pan · lanes group returned H0–H3 risk propagation hops."
                : "Scroll to zoom · drag nodes to arrange (pinned on drop) · drag background to pan · click to inspect."}
            </span>
            {adapted.showDenseHint && (
              <span>Dense graph: relationship labels reveal on hover, selection, or highlighted paths.</span>
            )}
            <span className="nvl-graph-hover">{hoverSummary}</span>
          </div>

          {mode === "structure" ? (
            <div className="nvl-graph-legend" aria-label="Entity and relationship legend">
              {Object.entries(b1EntityStyles).map(([type, item]) => (
                <span key={type} data-entity-type={type}>
                  <b style={{ "--entity-color": item.color } as CSSProperties} aria-hidden="true">{item.symbol}</b>
                  {item.label}
                </span>
              ))}
              <span className="nvl-graph-legend-note">Type colors identify entities, not risk severity.</span>
            </div>
          ) : (
            <div className="nvl-graph-legend" aria-label="Impact legend">
              <span>H0 direct / origin → H1–H3 downstream</span>
              <span>→ exact returned SUPPLIES</span>
              <span className="nvl-graph-legend-note">Highlighted path is authoritative backend evidence, not a new risk score.</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function HopLanesOverlay({
  groupRef,
  lanes,
  compact,
}: {
  groupRef: React.RefObject<SVGGElement | null>;
  lanes: HopLaneSpec[];
  compact: boolean;
}) {
  const height = compact ? 520 : 900;
  const top = -height / 2;
  return (
    <svg className="nvl-hop-lanes" aria-hidden="true">
      <g ref={groupRef}>
        {lanes.map((lane, index) => (
          <g key={lane.hop}>
            <rect
              x={lane.x - lane.width / 2}
              y={top}
              width={lane.width}
              height={height}
              rx={16}
              fill={lane.hop === 0 ? "#EFF6FF" : index % 2 === 1 ? "#F1F5F9" : "#F8FAFC"}
              fillOpacity={0.72}
              stroke={lane.hop === 0 ? "#BFDBFE" : "#E2E8F0"}
              strokeWidth={1.5}
              strokeDasharray={lane.hop === 0 ? undefined : "6 5"}
            />
            <text
              x={lane.x}
              y={compact ? -145 : -210}
              textAnchor="middle"
              fill={lane.hop === 0 ? "#1D4ED8" : "#334155"}
              fontSize={compact ? 14 : 16}
              fontWeight={700}
              fontFamily="Inter, system-ui, sans-serif"
            >
              {lane.label}
            </text>
            <text
              x={lane.x}
              y={compact ? -128 : -190}
              textAnchor="middle"
              fill="#64748B"
              fontSize={compact ? 11 : 12}
              fontWeight={500}
              fontFamily="Inter, system-ui, sans-serif"
            >
              {lane.sublabel}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}
