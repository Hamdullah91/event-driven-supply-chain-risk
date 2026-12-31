import { useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core, type ElementDefinition, type StylesheetStyle } from "cytoscape";
import { Maximize2, Minus, Plus } from "lucide-react";
import type {
  EntityType,
  GraphEdge,
  GraphNode,
  ImpactAnalysis,
  RankingCompany,
  RiskLevel,
  StructureGraph,
  SupplyChainEvent,
} from "../../../domain/types";
import { formatEventType } from "../overview-redesign/overviewModel";

export type LiveViewMode = "network" | "dag";

type Props = {
  networks: StructureGraph[];
  events: SupplyChainEvent[];
  rankingRows: RankingCompany[];
  selectedEvent: SupplyChainEvent | null;
  impact: ImpactAnalysis | null;
  impactPending: boolean;
  impactError?: unknown;
  viewMode: LiveViewMode;
  selectedTargetId: string | null;
  onSelectEventId: (eventId: string) => void;
  onSelectCompanyId: (companyId: string, pathId?: string) => void;
};

type MergedGraph = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  presentKinds: EntityType[];
};

const BAND_HEX: Record<RiskLevel | "UNKNOWN", string> = {
  CRITICAL: "#be123c",
  HIGH: "#c2410c",
  MEDIUM: "#a16207",
  LOW: "#0f766e",
  NONE: "#64748b",
  UNKNOWN: "#64748b",
};

const KIND_HEX: Record<string, string> = {
  Company: "#fb7185",
  Event: "#be123c",
  Facility: "#38bdf8",
  Industry: "#a21caf",
  Material: "#a855f7",
  Product: "#6366f1",
  Technology: "#0284c7",
  Location: "#ec4899",
  Country: "#ea580c",
  Unknown: "#94a3b8",
};

const KIND_BG: Record<string, string> = {
  Company: "#ffe4e6",
  Event: "#be123c",
  Facility: "#e0f2fe",
  Industry: "#fae8ff",
  Material: "#f3e8ff",
  Product: "#e0e7ff",
  Technology: "#e0f2fe",
  Location: "#fce7f3",
  Country: "#ffedd5",
  Unknown: "#f1f5f9",
};

const FILTER_ORDER: EntityType[] = [
  "Company",
  "Event",
  "Facility",
  "Industry",
  "Location",
  "Country",
  "Material",
  "Product",
  "Technology",
];

const DAG_COL_HEADERS = ["EVENT", "H0 · DIRECT", "H1", "H2", "H3"] as const;

function mergeNetworks(networks: StructureGraph[]): MergedGraph {
  const nodeMap = new Map<string, GraphNode>();
  const edgeMap = new Map<string, GraphEdge>();
  for (const net of networks) {
    for (const node of net.nodes) if (!nodeMap.has(node.id)) nodeMap.set(node.id, node);
    for (const edge of net.edges) if (!edgeMap.has(edge.id)) edgeMap.set(edge.id, edge);
  }
  const nodes = [...nodeMap.values()];
  const edges = [...edgeMap.values()];
  const kindSet = new Set(nodes.map((n) => n.entityType));
  return { nodes, edges, presentKinds: FILTER_ORDER.filter((k) => kindSet.has(k)) };
}

function severityHex(severity: string | undefined): string {
  if (severity === "critical") return BAND_HEX.CRITICAL;
  if (severity === "high") return BAND_HEX.HIGH;
  if (severity === "medium") return BAND_HEX.MEDIUM;
  if (severity === "low") return BAND_HEX.LOW;
  return BAND_HEX.UNKNOWN;
}

const CY_STYLESHEET: StylesheetStyle[] = [
  {
    selector: "node",
    style: {
      label: "data(label)",
      "font-family": "Inter, system-ui, -apple-system, sans-serif",
      "font-size": 10.5,
      "font-weight": 600,
      color: "#0f172a",
      "text-valign": "bottom",
      "text-margin-y": 5,
      "background-color": "data(bgColor)",
      "border-width": 1.8,
      "border-color": "data(accentColor)",
      width: "data(nodeSize)",
      height: "data(nodeSize)",
      "text-background-color": "rgba(255,255,255,0.92)",
      "text-background-opacity": 1,
      "text-background-padding": "2px",
      "text-background-shape": "roundrectangle",
      "transition-property": "opacity, border-width, border-color, background-color, width, height",
      "transition-duration": 260,
    },
  },
  {
    selector: "node[?quietLabel]",
    style: { label: "" },
  },
  {
    selector: "node[?quietLabel]:selected, node[?quietLabel].hovered, node[?quietLabel].selected-node, node.dag-active",
    style: {
      label: "data(label)",
      "z-index": 24,
    },
  },
  {
    selector: 'node[kind = "Event"]',
    style: {
      shape: "diamond",
      "background-color": "data(accentColor)",
      "border-color": "#ffffff",
      "border-width": 2.5,
      color: "#0f172a",
      "z-index": 12,
    },
  },
  {
    selector: 'node[kind = "Industry"]',
    style: {
      shape: "ellipse",
      width: 28,
      height: 28,
      "background-color": "#fae8ff",
      "border-color": "#a21caf",
      "border-width": 2,
      "font-size": 10,
      color: "#581c87",
      "z-index": 8,
    },
  },
  {
    selector: 'node[kind = "Facility"]',
    style: {
      shape: "ellipse",
      width: 20,
      height: 20,
      "background-color": "#e0f2fe",
      "border-color": "#0284c7",
    },
  },
  {
    selector: 'node[kind = "Location"]',
    style: {
      shape: "ellipse",
      width: 18,
      height: 18,
      "background-color": "#fce7f3",
      "border-color": "#db2777",
    },
  },
  {
    selector: 'node[kind = "Country"]',
    style: {
      shape: "ellipse",
      width: 20,
      height: 20,
      "background-color": "#ffedd5",
      "border-color": "#ea580c",
    },
  },
  {
    selector: 'node[kind = "Material"], node[kind = "Product"], node[kind = "Technology"]',
    style: {
      shape: "ellipse",
      width: 18,
      height: 18,
      "background-color": "data(bgColor)",
      "border-color": "data(accentColor)",
    },
  },
  {
    selector: "node.selected-node",
    style: {
      "border-color": "#1d4ed8",
      "border-width": 3.5,
      "background-color": "#eff6ff",
      "z-index": 30,
    },
  },
  {
    selector: "node.dag-active",
    style: {
      opacity: 1,
      "background-opacity": 1,
      "border-opacity": 1,
      "text-opacity": 1,
      "background-color": "#ffffff",
      "border-color": "data(dagBorderColor)",
      "border-width": 2.6,
      width: 34,
      height: 34,
      "font-size": 11.5,
    },
  },
  {
    selector: 'node.dag-active[kind = "Event"]',
    style: {
      "background-color": "data(dagBorderColor)",
      "border-color": "#ffffff",
      "border-width": 2.5,
      width: 36,
      height: 36,
    },
  },
  {
    selector: "node.dimmed, node.dimmed[kind]",
    style: {
      opacity: 0.15,
      "background-opacity": 1,
      "border-opacity": 1,
      "text-opacity": 0.4,
      "z-index": 1,
    },
  },
  {
    selector: "node.filtered-out, node.filtered-out[kind]",
    style: {
      opacity: 0.12,
      "background-opacity": 1,
      "border-opacity": 1,
      "text-opacity": 0,
    },
  },
  {
    selector: "edge",
    style: {
      width: 1.1,
      "line-color": "#cbd5e1",
      "target-arrow-color": "#cbd5e1",
      "target-arrow-shape": "triangle",
      "arrow-scale": 0.68,
      "curve-style": "bezier",
      opacity: 0.38,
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
      opacity: 0.94,
      "line-opacity": 0.94,
      width: 2.2,
      "arrow-scale": 0.85,
      label: "data(weightLabel)",
      "font-size": 10.5,
      "font-weight": 600,
      color: "#1e3a8a",
      "text-background-color": "#ffffff",
      "text-background-opacity": 0.96,
      "text-background-padding": "2px",
      "text-background-shape": "roundrectangle",
      "z-index": 20,
    },
  },
  {
    selector: "edge.dimmed",
    style: {
      opacity: 0.12,
      "line-opacity": 1,
      "z-index": 1,
    },
  },
  {
    selector: "edge.filtered-out",
    style: {
      opacity: 0.1,
      "line-opacity": 1,
    },
  },
];

export function LiveEmbeddedNetworkDag({
  networks,
  events,
  rankingRows,
  selectedEvent,
  impact,
  impactPending,
  impactError,
  viewMode,
  selectedTargetId,
  onSelectEventId,
  onSelectCompanyId,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const networkPosRef = useRef<Record<string, { x: number; y: number }>>({});
  const layoutKeyRef = useRef<string>("");
  const [kindFilter, setKindFilter] = useState<"All" | EntityType>("All");
  const [canvasSize, setCanvasSize] = useState({ width: 890, height: 340 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      if (w > 0 && h > 0) {
        setCanvasSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const merged = useMemo(() => mergeNetworks(networks), [networks]);

  const companyRiskById = useMemo(() => {
    const map = new Map<string, RiskLevel>();
    for (const row of rankingRows) map.set(row.companyId, row.riskLevel);
    return map;
  }, [rankingRows]);

  const eventsById = useMemo(() => {
    const map = new Map<string, SupplyChainEvent>();
    for (const ev of events) map.set(ev.eventId, ev);
    return map;
  }, [events]);

  const importantNodeIds = useMemo(() => {
    const set = new Set<string>();
    for (const node of merged.nodes) {
      if (node.entityType === "Event" || node.entityType === "Industry") set.add(node.id);
      else if (node.entityType === "Company") {
        const risk = companyRiskById.get(node.entityId);
        if (risk && risk !== "NONE") set.add(node.id);
      }
    }
    for (const edge of merged.edges) {
      if (edge.type === "SUPPLIES" || edge.type === "AFFECTS") {
        set.add(edge.sourceId);
        set.add(edge.targetId);
      }
    }
    return set;
  }, [merged, companyRiskById]);

  const onSelectEventRef = useRef(onSelectEventId);
  const onSelectCompanyRef = useRef(onSelectCompanyId);
  useEffect(() => {
    onSelectEventRef.current = onSelectEventId;
    onSelectCompanyRef.current = onSelectCompanyId;
  }, [onSelectEventId, onSelectCompanyId]);

  // 1. Mount Cytoscape ONCE
  useEffect(() => {
    if (!containerRef.current) return;
    const cy = cytoscape({
      container: containerRef.current,
      elements: [],
      style: CY_STYLESHEET,
      layout: { name: "preset", fit: false },
      minZoom: 0.35,
      maxZoom: 2.4,
      wheelSensitivity: 0.25,
    });

    cy.on("tap", "node", (evt) => {
      const node = evt.target;
      const kind = node.data("kind") as EntityType;
      const entityId = String(node.data("entityId") ?? "");
      const pathId = node.data("pathId") as string | undefined;
      if (kind === "Event" && entityId) onSelectEventRef.current(entityId);
      else if (kind === "Company" && entityId) onSelectCompanyRef.current(entityId, pathId);
    });

    cy.on("mouseover", "node", (evt) => {
      evt.target.addClass("hovered");
      if (containerRef.current) containerRef.current.style.cursor = "pointer";
    });
    cy.on("mouseout", "node", (evt) => {
      evt.target.removeClass("hovered");
      if (containerRef.current) containerRef.current.style.cursor = "grab";
    });

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, []);

  // 2. Sync base real Neo4j network nodes/edges once & compute organic cose layout
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || merged.nodes.length === 0) return;

    const key = `${merged.nodes.length}:${merged.edges.length}`;
    if (layoutKeyRef.current === key) return;
    layoutKeyRef.current = key;

    const nodeEls: ElementDefinition[] = merged.nodes.map((node) => {
      const risk = node.entityType === "Company" ? companyRiskById.get(node.entityId) : undefined;
      const accentColor =
        node.entityType === "Company" && risk && risk !== "NONE"
          ? BAND_HEX[risk]
          : KIND_HEX[node.entityType] ?? KIND_HEX.Unknown;
      const isImportant = importantNodeIds.has(node.id);
      let displayLabel = node.label;
      if (node.entityType === "Event") {
        const ev = eventsById.get(node.entityId);
        displayLabel = ev
          ? `${formatEventType(ev.eventType)}${ev.severity && ev.severity !== "unknown" ? ` (${ev.severity})` : ""}`
          : node.label.length > 20 && /^[0-9a-f-]{20,}$/i.test(node.label)
            ? `Event ${node.label.slice(0, 6)}`
            : node.label;
      }

      return {
        data: {
          id: node.id,
          entityId: node.entityId,
          label: displayLabel,
          kind: node.entityType,
          accentColor,
          dagBorderColor: accentColor,
          bgColor:
            node.entityType === "Company" && risk && risk !== "NONE"
              ? "#ffe4e6"
              : KIND_BG[node.entityType] ?? KIND_BG.Unknown,
          nodeSize:
            node.entityType === "Event"
              ? 28
              : node.entityType === "Company"
                ? risk && risk !== "NONE"
                  ? 26
                  : 18
                : 22,
          quietLabel: !isImportant,
          weightLabel: "",
        },
      };
    });

    const nodeIdSet = new Set(merged.nodes.map((n) => n.id));
    const edgeEls: ElementDefinition[] = merged.edges
      .filter((e) => nodeIdSet.has(e.sourceId) && nodeIdSet.has(e.targetId))
      .map((edge) => ({
        data: {
          id: edge.id,
          source: edge.sourceId,
          target: edge.targetId,
          relType: edge.type,
          evidenceStatus: edge.evidence?.availability ?? "AVAILABLE",
          weightLabel: "",
        },
      }));

    cy.batch(() => {
      cy.elements().remove();
      cy.add([...nodeEls, ...edgeEls]);
    });

    const layout = cy.layout({
      name: "cose",
      animate: false,
      randomize: true,
      fit: true,
      padding: 24,
      idealEdgeLength: () => 56,
      nodeRepulsion: () => 8500,
      edgeElasticity: () => 120,
      gravity: 0.55,
      numIter: 420,
    });
    layout.run();

    const saved: Record<string, { x: number; y: number }> = {};
    cy.nodes().forEach((n) => {
      const p = n.position();
      saved[n.id()] = { x: p.x, y: p.y };
    });
    networkPosRef.current = saved;
  }, [merged, companyRiskById, importantNodeIds, eventsById]);

  // 3. Smoothly morph the ORIGINAL network into the Impact DAG (dimming unrelated nodes — NEVER deleting them!)
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const duration = prefersReduced ? 0 : 420;
    let cancelled = false;

    cy.stop(true);
    cy.elements().stop(true);

    // Clean up any temporary orphan event nodes / synthetic DAG edges from a previous selection
    cy.elements(".temp-dag").remove();
    cy.elements().removeClass("dag-active dimmed filtered-out");
    cy.edges().data("weightLabel", "");

    if (viewMode === "dag" && selectedEvent) {
      const safeW = Math.max(500, canvasSize.width);
      const safeH = Math.max(260, canvasSize.height);
      const colX = [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => f * safeW);
      const centerY = safeH * 0.5;
      const rowGap = 86;

      const eventNodeId = `event:${selectedEvent.eventId}`;
      const evtColor = severityHex(selectedEvent.severity);

      // Ensure the event diamond exists (add temporarily only if it's one of the 4 orphan news events)
      const eventEle = cy.getElementById(eventNodeId);
      if (eventEle.empty()) {
        cy.add({
          data: {
            id: eventNodeId,
            entityId: selectedEvent.eventId,
            label: formatEventType(selectedEvent.eventType),
            kind: "Event",
            accentColor: evtColor,
            dagBorderColor: evtColor,
            bgColor: evtColor,
            nodeSize: 34,
            quietLabel: false,
            weightLabel: "",
          },
          position: { x: colX[0], y: centerY },
          classes: "temp-dag",
        });
      } else {
        eventEle.data("dagBorderColor", evtColor);
      }

      const activeNodeIds = new Set<string>([eventNodeId]);
      const activeEdgeIds = new Set<string>();
      const cols: Record<number, string[]> = { 0: [eventNodeId], 1: [], 2: [], 3: [], 4: [] };

      if (impact) {
        for (const target of impact.targets) {
          const colIdx = Math.max(1, Math.min(4, target.hop + 1));
          const nid = `company:${target.company.id}`;
          const ele = cy.getElementById(nid);
          if (!ele.empty() && !activeNodeIds.has(nid)) {
            activeNodeIds.add(nid);
            cols[colIdx].push(nid);
            ele.data("dagBorderColor", BAND_HEX[target.riskLevel ?? "NONE"] ?? BAND_HEX.NONE);
            ele.data("pathId", target.pathId);
          }

          if (target.hop === 0 && !ele.empty()) {
            const existingAffects = cy.edges(
              `[source = "${eventNodeId}"][target = "${nid}"]`,
            );
            const wLabel =
              target.propagatedRisk !== undefined ? target.propagatedRisk.toFixed(2) : "";
            if (!existingAffects.empty()) {
              existingAffects.forEach((e) => {
                activeEdgeIds.add(e.id());
                e.data("weightLabel", wLabel);
              });
            } else {
              const tempId = `temp-affects:${eventNodeId}->${nid}`;
              cy.add({
                data: {
                  id: tempId,
                  source: eventNodeId,
                  target: nid,
                  relType: "AFFECTS",
                  weightLabel: wLabel,
                  evidenceStatus: selectedEvent.evidence?.availability ?? "AVAILABLE",
                },
                classes: "temp-dag",
              });
              activeEdgeIds.add(tempId);
            }
          }
        }

        for (const path of impact.paths) {
          for (const edge of path.edges ?? []) {
            const srcId = `company:${edge.sourceCompanyId}`;
            const tgtId = `company:${edge.targetCompanyId}`;
            if (!activeNodeIds.has(srcId) || !activeNodeIds.has(tgtId)) continue;
            const existing = cy.getElementById(edge.id);
            const wLabel = edge.dependencyWeight.toFixed(2);
            if (!existing.empty()) {
              activeEdgeIds.add(existing.id());
              existing.data("weightLabel", wLabel);
            } else {
              const byEndpoints = cy.edges(`[source = "${srcId}"][target = "${tgtId}"]`);
              if (!byEndpoints.empty()) {
                byEndpoints.forEach((e) => {
                  activeEdgeIds.add(e.id());
                  e.data("weightLabel", wLabel);
                });
              }
            }
          }
        }
      }

      // Anchor smoothly to exact column-header coordinates so nodes never blow up (>1x zoom)
      // and always land dead-center under EVENT | H0 · DIRECT | H1 | H2 | H3.
      const targetPos: Record<string, { x: number; y: number }> = {};
      ([0, 1, 2, 3, 4] as const).forEach((cIdx) => {
        const ids = cols[cIdx];
        const startY = centerY - ((ids.length - 1) * rowGap) / 2;
        ids.forEach((id, i) => {
          targetPos[id] = { x: colX[cIdx], y: startY + i * rowGap };
        });
      });

      // Highlight active nodes/edges; softly dim the rest of the ORIGINAL network behind them!
      cy.nodes().forEach((n) => {
        if (activeNodeIds.has(n.id())) n.addClass("dag-active");
        else n.addClass("dimmed");
      });
      cy.edges().forEach((e) => {
        if (activeEdgeIds.has(e.id())) e.addClass("dag-active");
        else e.addClass("dimmed");
      });

      // Smoothly glide camera back to exact 1:1 scale (keeps node sizes crisp & headers aligned)
      cy.animate(
        { zoom: 1, pan: { x: 0, y: 0 } },
        { duration, easing: "ease-in-out-cubic" },
      );

      cy.nodes(".dag-active").forEach((n) => {
        const p = targetPos[n.id()];
        if (!p) return;
        n.animate({ position: p }, { duration, easing: "ease-in-out-cubic" });
      });
    } else {
      // Smoothly return every node back to its cached organic cose Network position!
      const base = networkPosRef.current;
      cy.nodes().forEach((n) => {
        const saved = base[n.id()];
        if (saved) {
          n.animate({ position: saved }, { duration, easing: "ease-in-out-cubic" });
        }
      });

      if (kindFilter !== "All") {
        cy.nodes().forEach((n) => {
          if (n.data("kind") !== kindFilter) n.addClass("filtered-out");
        });
        cy.edges().forEach((e) => {
          if (e.source().data("kind") !== kindFilter && e.target().data("kind") !== kindFilter) {
            e.addClass("filtered-out");
          }
        });
      }

      const fitTimer = setTimeout(() => {
        if (cancelled || cy.destroyed() || cy.elements().length === 0) return;
        cy.animate(
          { fit: { eles: cy.elements(), padding: 24 } },
          { duration: prefersReduced ? 0 : 240, easing: "ease-out-cubic" },
        );
      }, duration > 0 ? Math.max(0, duration - 100) : 0);

      return () => {
        cancelled = true;
        clearTimeout(fitTimer);
        if (!cy.destroyed()) {
          cy.stop(true);
          cy.elements().stop(true);
        }
      };
    }

    return () => {
      cancelled = true;
      if (!cy.destroyed()) {
        cy.stop(true);
        cy.elements().stop(true);
      }
    };
  }, [viewMode, selectedEvent, impact, canvasSize, kindFilter, merged]);

  // Highlight selected target company node
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().removeClass("selected-node");
    if (selectedTargetId) cy.getElementById(`company:${selectedTargetId}`).addClass("selected-node");
  }, [selectedTargetId, merged]);

  function handleZoom(factor: number) {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: Math.max(0.35, Math.min(2.4, cy.zoom() * factor)),
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  }

  function handleFit() {
    const cy = cyRef.current;
    if (!cy) return;
    if (viewMode === "dag") {
      cy.animate({ zoom: 1, pan: { x: 0, y: 0 } }, { duration: 220 });
      return;
    }
    cy.animate({ fit: { eles: cy.elements(), padding: 24 } }, { duration: 220 });
  }

  const dagHasNoTargets =
    viewMode === "dag" &&
    !impactPending &&
    !impactError &&
    selectedEvent &&
    impact !== null &&
    impact.targets.length === 0;

  return (
    <div className="ov-cy-shell lv2-cy-shell">
      {viewMode === "network" ? (
        <div className="ov-cy-filters" role="group" aria-label="Filter graph entities">
          {(["All", ...merged.presentKinds] as const).map((kind) => (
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

      <div
        ref={containerRef}
        className="ov-cy-canvas"
        role="img"
        aria-label={
          viewMode === "dag"
            ? "Linear disruption impact DAG highlighted within the supply chain network"
            : "Interactive multi-tier live supply chain knowledge graph"
        }
      />

      {viewMode === "dag" && impactPending && (
        <div className="lv2-cy-notice" role="status">
          Loading live impact paths…
        </div>
      )}

      {viewMode === "dag" && Boolean(impactError) && (
        <div className="lv2-cy-notice lv2-cy-notice-error" role="alert">
          {impactError instanceof Error ? impactError.message : "Impact request failed."}
        </div>
      )}

      {dagHasNoTargets && (
        <div className="lv2-cy-notice" role="status">
          No company links recorded for this event in Neo4j.
        </div>
      )}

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

      <div className="ov-cy-legend" aria-hidden="true">
        <span><i style={{ background: "#fb7185", borderRadius: "50%" }} /> Company</span>
        <span><i style={{ background: "#a21caf", borderRadius: "50%" }} /> Industry</span>
        <span><i style={{ background: "#38bdf8", borderRadius: "50%" }} /> Facility</span>
        <span><i style={{ background: "#ec4899", borderRadius: "50%" }} /> Location</span>
        <span><i style={{ background: "#ea580c", borderRadius: "50%" }} /> Country</span>
        <span><i style={{ background: "#be123c", transform: "rotate(45deg)" }} /> Event</span>
      </div>
    </div>
  );
}
