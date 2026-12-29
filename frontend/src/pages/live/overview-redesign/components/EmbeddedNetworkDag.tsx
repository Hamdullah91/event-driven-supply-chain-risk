import { useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core, type ElementDefinition, type StylesheetStyle } from "cytoscape";
import { Maximize2, Minus, Plus } from "lucide-react";
import {
  BAND_COLOR,
  KIND_COLOR,
  type DisruptionScenario,
  type GraphEntityKind,
} from "../../graph-overview/graphOverviewData";

import { fixtureGraph, FIXTURE_TO_KG_EVENT } from "../fixtureGraph";
import type { OverviewScenarioKey } from "../overviewFixtures";

export type ViewMode = "network" | "dag";

type Props = {
  scenarioKey: OverviewScenarioKey;
  /** Selected V2 fixture event ID (e.g. fx-evt-001). */
  eventId: string | null;
  viewMode: ViewMode;
  selectedTargetId: string | null;
  onSelectEventId: (fixtureEventId: string) => void;
  onSelectCompanyId: (companyId: string) => void;
};

const KG_TO_FIXTURE_EVENT: Record<string, string> = {
  "evt-fab18": "fx-evt-001",
  "evt-cathode": "fx-evt-002",
  "evt-titanium": "fx-evt-003",
};

const KIND_FILTERS: Array<"All" | GraphEntityKind> = [
  "All",
  "Company",
  "Event",
  "Facility",
  "Material",
];

const DAG_COL_HEADERS = ["EVENT", "H0 · DIRECT", "H1", "H2", "H3"] as const;

function buildNetworkPositions(): Record<string, { x: number; y: number }> {
  // Hand-tuned balanced coordinates so the embedded card looks crisp immediately on load
  // (no jumpy layout explosion, while remaining 100% draggable/zoomable).
  return {
    "evt-fab18": { x: 80, y: 120 },
    "cmp-asml": { x: 80, y: 240 },
    "cmp-tsmc": { x: 215, y: 155 },
    "fac-fab18": { x: 215, y: 270 },
    "mat-wafer": { x: 345, y: 295 },
    "cmp-nvidia": { x: 350, y: 75 },
    "cmp-apple": { x: 355, y: 165 },
    "cmp-amd": { x: 350, y: 230 },
    "cmp-supermicro": { x: 500, y: 80 },
    "cmp-foxconn": { x: 500, y: 185 },
    "cmp-hp": { x: 645, y: 80 },
    "cmp-dell": { x: 645, y: 185 },

    // EV Battery cluster (top-right / mid-bottom)
    "evt-cathode": { x: 75, y: 390 },
    "cmp-catl": { x: 215, y: 390 },
    "mat-lithium": { x: 215, y: 495 },
    "cmp-tesla": { x: 385, y: 375 },
    "cmp-ford": { x: 385, y: 470 },
    "cmp-rivian": { x: 545, y: 375 },

    // Aerospace cluster (right-bottom)
    "evt-titanium": { x: 515, y: 500 },
    "cmp-honeywell": { x: 650, y: 410 },
    "mat-titanium": { x: 760, y: 495 },
    "cmp-boeing": { x: 775, y: 330 },
    "cmp-airbus": { x: 775, y: 410 },
  };
}

function buildDagPositions(scenario: DisruptionScenario, nodes: ReturnType<typeof fixtureGraph>["nodes"]): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  const cols: Record<number, string[]> = { 0: [], 1: [], 2: [], 3: [], 4: [] };
  for (const step of scenario.steps) {
    cols[step.column].push(step.nodeId);
  }

  const colX = [70, 235, 405, 575, 745];
  const centerY = 195;
  const rowGap = 92;

  ([0, 1, 2, 3, 4] as const).forEach((colIdx) => {
    const ids = cols[colIdx];
    const startY = centerY - ((ids.length - 1) * rowGap) / 2;
    ids.forEach((id, i) => {
      positions[id] = { x: colX[colIdx], y: startY + i * rowGap };
    });
  });

  // Place inactive nodes neatly below and faded out so morph animation is smooth
  const base = buildNetworkPositions();
  for (const node of nodes) {
    if (!positions[node.id]) {
      positions[node.id] = base[node.id] ?? { x: 400, y: 420 };
    }
  }
  return positions;
}

const CY_STYLESHEET: StylesheetStyle[] = [
  {
    selector: "node",
    style: {
      label: "data(label)",
      "font-family": "Inter, system-ui, -apple-system, sans-serif",
      "font-size": 11,
      "font-weight": 600,
      color: "#0f172a",
      "text-valign": "bottom",
      "text-margin-y": 6,
      "background-color": "#ffffff",
      "border-width": 2,
      "border-color": "data(accentColor)",
      width: 34,
      height: 34,
      "text-background-color": "rgba(255,255,255,0.88)",
      "text-background-opacity": 1,
      "text-background-padding": "2px",
      "text-background-shape": "roundrectangle",
      "transition-property": "opacity, border-width, border-color, background-color",
      "transition-duration": 260,
    },
  },
  {
    selector: 'node[kind = "Event"]',
    style: {
      shape: "diamond",
      "background-color": "data(accentColor)",
      "border-color": "#ffffff",
      "border-width": 2.5,
      width: 36,
      height: 36,
      color: "#0f172a",
    },
  },
  {
    selector: 'node[kind = "Facility"]',
    style: {
      shape: "round-rectangle",
      width: 30,
      height: 24,
      "background-color": "#f0fdfa",
      "border-color": "#0f766e",
    },
  },
  {
    selector: 'node[kind = "Material"]',
    style: {
      shape: "hexagon",
      width: 28,
      height: 28,
      "background-color": "#f1f5f9",
      "border-color": "#64748b",
    },
  },
  {
    selector: "node.selected-node",
    style: {
      "border-color": "#1d4ed8",
      "border-width": 3.5,
      "background-color": "#eff6ff",
    },
  },
  {
    selector: "node.dimmed",
    style: {
      opacity: 0.1,
    },
  },
  {
    selector: "node.filtered-out",
    style: {
      opacity: 0.08,
    },
  },
  {
    selector: "node.dag-active",
    style: {
      opacity: 1,
      "border-width": 2.5,
    },
  },
  {
    selector: "edge",
    style: {
      width: "data(strokeWidth)",
      "line-color": "#94a3b8",
      "target-arrow-color": "#94a3b8",
      "target-arrow-shape": "triangle",
      "arrow-scale": 0.78,
      "curve-style": "bezier",
      opacity: 0.52,
      "transition-property": "opacity, line-color, target-arrow-color, width",
      "transition-duration": 260,
    },
  },
  {
    selector: 'edge[evidenceStatus = "PARTIAL"]',
    style: {
      "line-style": "dashed",
      "line-dash-pattern": [6, 4],
    },
  },
  {
    selector: "edge.dag-active",
    style: {
      "line-color": "#1d4ed8",
      "target-arrow-color": "#1d4ed8",
      opacity: 0.92,
      label: "data(weightLabel)",
      "font-size": 10,
      "font-weight": 600,
      color: "#1e3a8a",
      "text-background-color": "#ffffff",
      "text-background-opacity": 0.95,
      "text-background-padding": "2px",
      "text-background-shape": "roundrectangle",
    },
  },
  {
    selector: "edge.dimmed",
    style: {
      opacity: 0.06,
    },
  },
  {
    selector: "edge.filtered-out",
    style: {
      opacity: 0.05,
    },
  },
];

export function EmbeddedNetworkDag({
  scenarioKey,
  eventId,
  viewMode,
  selectedTargetId,
  onSelectEventId,
  onSelectCompanyId,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const [kindFilter, setKindFilter] = useState<"All" | GraphEntityKind>("All");

  const graph = useMemo(() => fixtureGraph(scenarioKey), [scenarioKey]);
  const activeScenario = useMemo(() => {
    const kgEventId = eventId ? FIXTURE_TO_KG_EVENT[eventId] : null;
    if (!kgEventId) return null;
    return graph.scenarios.find((s) => s.eventId === kgEventId) ?? null;
  }, [eventId, graph]);

  const effectiveMode: ViewMode = viewMode === "dag" && activeScenario ? "dag" : "network";

  // Keep latest callbacks in refs so Cytoscape event listeners never go stale
  const onSelectEventRef = useRef(onSelectEventId);
  const onSelectCompanyRef = useRef(onSelectCompanyId);
  useEffect(() => {
    onSelectEventRef.current = onSelectEventId;
    onSelectCompanyRef.current = onSelectCompanyId;
  }, [onSelectEventId, onSelectCompanyId]);

  // Initialize Cytoscape once
  useEffect(() => {
    if (!containerRef.current) return;
    const netPos = buildNetworkPositions();

    const elements: ElementDefinition[] = [
      ...graph.nodes.map((n) => ({
        data: {
          id: n.id,
          label: n.label,
          kind: n.kind,
          accentColor:
            n.kind === "Company" && n.riskLevel
              ? BAND_COLOR[n.riskLevel]
              : KIND_COLOR[n.kind],
        },
        position: netPos[n.id] ?? { x: 400, y: 260 },
      })),
      ...graph.edges.map((e) => ({
        data: {
          id: e.id,
          source: e.source,
          target: e.target,
          evidenceStatus: e.evidenceStatus,
          strokeWidth: 1.4 + Math.max(0, Math.min(1, e.weight)) * 2.4,
          weightLabel: e.weight.toFixed(2),
        },
      })),
    ];

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      style: CY_STYLESHEET,
      layout: { name: "preset", fit: true, padding: 28 },
      minZoom: 0.45,
      maxZoom: 2.2,
      wheelSensitivity: 0.25,
    });

    cy.on("tap", "node", (evt) => {
      const node = evt.target;
      const id = node.id();
      const kind = node.data("kind") as GraphEntityKind;
      if (kind === "Event") {
        const fxId = KG_TO_FIXTURE_EVENT[id];
        if (fxId) onSelectEventRef.current(fxId);
      } else if (kind === "Company") {
        onSelectCompanyRef.current(id);
      }
    });

    cy.on("mouseover", "node", () => {
      if (containerRef.current) containerRef.current.style.cursor = "pointer";
    });
    cy.on("mouseout", "node", () => {
      if (containerRef.current) containerRef.current.style.cursor = "grab";
    });

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [graph]);

  // Morph smoothly between full network and linear DAG whenever mode or scenario changes
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const duration = prefersReduced ? 0 : 450;

    let cancelled = false;
    let fitTimer: ReturnType<typeof setTimeout> | undefined;
    cy.stop(true);
    cy.elements().stop(true);
    cy.elements().removeClass("dag-active dimmed filtered-out");

    if (effectiveMode === "dag" && activeScenario) {
      const dagPos = buildDagPositions(activeScenario, graph.nodes);
      const activeNodeIds = new Set(activeScenario.steps.map((s) => s.nodeId));
      const activeEdgeIds = new Set(activeScenario.activeEdgeIds);

      cy.nodes().forEach((n) => {
        if (activeNodeIds.has(n.id())) n.addClass("dag-active");
        else n.addClass("dimmed");
      });
      cy.edges().forEach((e) => {
        if (activeEdgeIds.has(e.id())) e.addClass("dag-active");
        else e.addClass("dimmed");
      });

      const activeCollection = cy.nodes(".dag-active");
      cy.animate(
        {
          fit: { eles: activeCollection, padding: 44 },
        },
        { duration: 0 },
      );

      cy.nodes().forEach((n) => {
        const targetPos = dagPos[n.id()];
        if (!targetPos) return;
        n.animate(
          { position: targetPos },
          {
            duration,
            easing: "ease-in-out-cubic",
            complete: () => {
              if (!cancelled && !cy.destroyed() && n.id() === activeScenario.eventId) {
                cy.animate(
                  { fit: { eles: activeCollection, padding: 46 } },
                  { duration: prefersReduced ? 0 : 180, easing: "ease-out-cubic" },
                );
              }
            },
          },
        );
      });
    } else {
      const netPos = buildNetworkPositions();
      cy.nodes().forEach((n) => {
        const targetPos = netPos[n.id()];
        if (targetPos) {
          n.animate({ position: targetPos }, { duration, easing: "ease-in-out-cubic" });
        }
      });

      // Apply entity filter cleanly in network mode
      if (kindFilter !== "All") {
        cy.nodes().forEach((n) => {
          if (n.data("kind") !== kindFilter) n.addClass("filtered-out");
        });
        cy.edges().forEach((e) => {
          const srcMatch = e.source().data("kind") === kindFilter;
          const tgtMatch = e.target().data("kind") === kindFilter;
          if (!srcMatch && !tgtMatch) e.addClass("filtered-out");
        });
      }

      fitTimer = setTimeout(() => {
        if (cancelled || cy.destroyed()) return;
        cy.animate(
          { fit: { eles: cy.elements(), padding: 26 } },
          { duration: prefersReduced ? 0 : 220, easing: "ease-out-cubic" },
        );
      }, duration > 0 ? duration - 120 : 0);
    }
    return () => { cancelled = true; clearTimeout(fitTimer); if (!cy.destroyed()) { cy.stop(true); cy.elements().stop(true); } };
  }, [effectiveMode, activeScenario, kindFilter, graph]);

  // Highlight selected company node
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().removeClass("selected-node");
    if (selectedTargetId) {
      cy.getElementById(selectedTargetId).addClass("selected-node");
    }
  }, [selectedTargetId, graph]);

  function handleZoom(factor: number) {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: Math.max(0.45, Math.min(2.2, cy.zoom() * factor)),
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  }

  function handleFit() {
    const cy = cyRef.current;
    if (!cy) return;
    const eles = effectiveMode === "dag" ? cy.nodes(".dag-active") : cy.elements();
    cy.animate({ fit: { eles, padding: effectiveMode === "dag" ? 44 : 26 } }, { duration: 240 });
  }

  return (
    <div className="ov-cy-shell">
      {/* Subtle top strip inside the graph viewport */}
      {effectiveMode === "network" ? (
        <div className="ov-cy-filters" role="group" aria-label="Filter graph entities">
          {KIND_FILTERS.map((kind) => (
            <button
              key={kind}
              type="button"
              className="ov-cy-chip"
              aria-pressed={kindFilter === kind}
              onClick={() => setKindFilter(kind)}
            >
              {kind}
            </button>
          ))}
        </div>
      ) : (
        <div className="ov-cy-dag-headers" aria-hidden="true">
          {DAG_COL_HEADERS.map((lbl) => (
            <span key={lbl}>{lbl}</span>
          ))}
        </div>
      )}

      {/* Cytoscape interactive graph canvas */}
      <div
        ref={containerRef}
        className="ov-cy-canvas"
        role="img"
        aria-label={
          effectiveMode === "dag"
            ? "Linear disruption impact DAG from Event through H3"
            : "Interactive multi-tier supply chain knowledge graph"
        }
      />

      {/* Quiet bottom-right zoom controls */}
      <div className="ov-cy-zoom">
        <button type="button" className="ov-cy-zoom-btn" onClick={() => handleZoom(1.2)} aria-label="Zoom in">
          <Plus size={13} aria-hidden="true" />
        </button>
        <button type="button" className="ov-cy-zoom-btn" onClick={() => handleZoom(0.82)} aria-label="Zoom out">
          <Minus size={13} aria-hidden="true" />
        </button>
        <button type="button" className="ov-cy-zoom-btn" onClick={handleFit} aria-label="Fit graph">
          <Maximize2 size={12} aria-hidden="true" />
        </button>
      </div>

      {/* Subtle legend pill */}
      <div className="ov-cy-legend" aria-hidden="true">
        <span><i style={{ background: "#1d4ed8", borderRadius: "50%" }} /> Company</span>
        <span><i style={{ background: "#be123c", transform: "rotate(45deg)" }} /> Event</span>
        <span><i style={{ background: "#0f766e", borderRadius: "2px" }} /> Facility</span>
        <span><i style={{ background: "#64748b", borderRadius: "2px" }} /> Material</span>
      </div>
    </div>
  );
}
