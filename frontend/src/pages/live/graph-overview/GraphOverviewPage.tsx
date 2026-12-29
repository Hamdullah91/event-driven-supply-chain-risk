import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core, type ElementDefinition } from "cytoscape";
import {
  ArrowLeft,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  BAND_COLOR,
  DISRUPTION_SCENARIOS,
  KG_EDGES,
  KG_NODES,
  KIND_COLOR,
  middleTruncate,
  type DisruptionScenario,
  type GraphEntityKind,
  type KgEdge,
  type KgNode,
} from "./graphOverviewData";
import "./GraphOverview.css";

type KindFilter = "All" | GraphEntityKind;
type Selection =
  | { kind: "node"; node: KgNode }
  | { kind: "edge"; edge: KgEdge }
  | null;

const DAG_LANE_LABELS = ["Event", "H0 · Direct", "H1", "H2", "H3"];
const FILTER_OPTIONS: KindFilter[] = ["All", "Company", "Event", "Facility", "Material"];

function formatScore(value: number | undefined, digits = 3): string {
  if (value === undefined || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

function buildElements(): ElementDefinition[] {
  const nodes: ElementDefinition[] = KG_NODES.map((n) => ({
    data: {
      id: n.id,
      label: middleTruncate(n.label, 14),
      fullLabel: n.label,
      kind: n.kind,
      riskLevel: n.riskLevel ?? "NONE",
      color: n.kind === "Event"
        ? BAND_COLOR[n.riskLevel ?? "CRITICAL"]
        : n.kind === "Company"
          ? BAND_COLOR[n.riskLevel ?? "NONE"]
          : KIND_COLOR[n.kind],
    },
  }));
  const edges: ElementDefinition[] = KG_EDGES.map((e) => ({
    data: {
      id: e.id,
      source: e.source,
      target: e.target,
      type: e.type,
      weight: e.weight,
      width: 1.5 + e.weight * 3.8,
      evidenceStatus: e.evidenceStatus,
    },
  }));
  return [...nodes, ...edges];
}

function computeDagPositions(
  scenario: DisruptionScenario,
  width: number,
  height: number,
  inspectorOpen: boolean,
): Map<string, { x: number; y: number }> {
  const leftPad = width > 720 ? 316 : 56;
  const rightPad = inspectorOpen && width > 960 ? 390 : 48;
  const usableW = Math.max(480, width - leftPad - rightPad);
  const topPad = 128;
  const bottomPad = 88;
  const usableH = Math.max(240, height - topPad - bottomPad);

  const byCol: Record<number, string[]> = { 0: [], 1: [], 2: [], 3: [], 4: [] };
  for (const step of scenario.steps) {
    byCol[step.column].push(step.nodeId);
  }

  const positions = new Map<string, { x: number; y: number }>();
  for (let col = 0; col <= 4; col++) {
    const ids = byCol[col];
    const x = leftPad + (col / 4) * usableW;
    ids.forEach((id, idx) => {
      const y = topPad + ((idx + 1) / (ids.length + 1)) * usableH;
      positions.set(id, { x, y });
    });
  }
  return positions;
}

export function GraphOverviewPage() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const homePositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const hoveringRef = useRef(false);

  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<KindFilter>("All");
  const [selection, setSelection] = useState<Selection>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [ambientDrift, setAmbientDrift] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  const activeScenario = useMemo(
    () => DISRUPTION_SCENARIOS.find((s) => s.eventId === activeScenarioId) ?? null,
    [activeScenarioId],
  );

  const stats = useMemo(() => {
    const companies = KG_NODES.filter((n) => n.kind === "Company");
    const events = KG_NODES.filter((n) => n.kind === "Event");
    const exposed = companies.filter((c) => (c.baseRisk ?? 0) > 0).length;
    const critical = companies.filter((c) => c.riskLevel === "CRITICAL").length;
    return {
      companies: companies.length,
      events: events.length,
      exposed,
      critical,
    };
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return KG_NODES.filter(
      (n) =>
        n.label.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q) ||
        (n.industry ?? "").toLowerCase().includes(q),
    ).slice(0, 6);
  }, [searchQuery]);

  const morphToDag = useCallback(
    (scenario: DisruptionScenario, cy: Core, inspectorOpen: boolean) => {
      const container = mountRef.current;
      const w = container?.clientWidth ?? 1200;
      const h = container?.clientHeight ?? 720;
      const activeIds = new Set(scenario.steps.map((s) => s.nodeId));
      const activeEdges = new Set(scenario.activeEdgeIds);
      const targets = computeDagPositions(scenario, w, h, inspectorOpen);

      cy.batch(() => {
        cy.nodes().forEach((n) => {
          const isActive = activeIds.has(n.id());
          n.toggleClass("dimmed", !isActive);
          n.toggleClass("dag-active", isActive);
        });
        cy.edges().forEach((e) => {
          const isActive = activeEdges.has(e.id());
          e.toggleClass("dimmed", !isActive);
          e.toggleClass("dag-edge", isActive);
        });
      });

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const duration = reduce ? 0 : 480;

      cy.nodes().forEach((n) => {
        const pos = targets.get(n.id());
        if (pos) {
          n.stop(true).animate(
            { position: pos },
            { duration, easing: "ease-out-cubic" },
          );
        }
      });

      setTimeout(() => {
        const activeCollection = cy.nodes().filter((n) => activeIds.has(n.id()));
        if (activeCollection.length > 0) {
          cy.stop(true).animate({
            fit: {
              eles: activeCollection,
              padding: w > 720 ? 72 : 36,
            },
            duration: reduce ? 0 : 380,
            easing: "ease-out-cubic",
          });
        }
      }, duration > 0 ? 120 : 0);
    },
    [],
  );

  const morphToNetwork = useCallback((cy: Core) => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reduce ? 0 : 480;

    cy.batch(() => {
      cy.nodes().removeClass("dimmed dag-active");
      cy.edges().removeClass("dimmed dag-edge");
    });

    cy.nodes().forEach((n) => {
      const home = homePositionsRef.current.get(n.id());
      if (home) {
        n.stop(true).animate(
          { position: home },
          { duration, easing: "ease-out-cubic" },
        );
      }
    });

    setTimeout(() => {
      cy.stop(true).animate({
        fit: { eles: cy.elements(), padding: 72 },
        duration: reduce ? 0 : 380,
        easing: "ease-out-cubic",
      });
    }, duration > 0 ? 120 : 0);
  }, []);

  // Initialize Cytoscape once
  useEffect(() => {
    if (!mountRef.current) return;

    const cy = cytoscape({
      container: mountRef.current,
      elements: buildElements(),
      minZoom: 0.35,
      maxZoom: 2.6,
      wheelSensitivity: 0.25,
      style: [
        {
          selector: "node",
          style: {
            label: "data(label)",
            "font-family": "Inter, system-ui, sans-serif",
            "font-size": 12,
            "font-weight": 600,
            color: "#0f172a",
            "text-valign": "bottom",
            "text-margin-y": 7,
            "text-background-color": "#f8fafc",
            "text-background-opacity": 0.88,
            "text-background-padding": "2px",
            "text-background-shape": "roundrectangle",
            width: 34,
            height: 34,
            "background-color": "#ffffff",
            "border-width": 3,
            "border-color": "data(color)",
            "transition-property": "opacity, border-width, width, height",
            "transition-duration": 260,
          },
        },
        {
          selector: 'node[kind = "Event"]',
          style: {
            shape: "diamond",
            width: 40,
            height: 40,
            "background-color": "data(color)",
            "border-color": "#ffffff",
            "border-width": 2.5,
          },
        },
        {
          selector: 'node[kind = "Facility"]',
          style: {
            shape: "round-rectangle",
            width: 30,
            height: 26,
          },
        },
        {
          selector: 'node[kind = "Material"]',
          style: {
            shape: "hexagon",
            width: 28,
            height: 28,
          },
        },
        {
          selector: "node.dag-active",
          style: {
            width: 42,
            height: 42,
            "border-width": 3.5,
          },
        },
        {
          selector: "node.dimmed",
          style: {
            opacity: 0.08,
          },
        },
        {
          selector: "node:selected",
          style: {
            "overlay-color": "#1d4ed8",
            "overlay-opacity": 0.16,
            "overlay-padding": 6,
            "border-color": "#1d4ed8",
            "border-width": 4,
          },
        },
        {
          selector: "edge",
          style: {
            "curve-style": "bezier",
            width: "data(width)",
            "line-color": "#94a3b8",
            "target-arrow-color": "#94a3b8",
            "target-arrow-shape": "triangle",
            "arrow-scale": 0.85,
            opacity: 0.58,
            "transition-property": "opacity, line-color, target-arrow-color, width",
            "transition-duration": 260,
          },
        },
        {
          selector: 'edge[evidenceStatus = "PARTIAL"]',
          style: {
            "line-style": "dashed",
          },
        },
        {
          selector: "edge.dag-edge",
          style: {
            "line-color": "#1d4ed8",
            "target-arrow-color": "#1d4ed8",
            opacity: 0.92,
          },
        },
        {
          selector: "edge.dimmed",
          style: {
            opacity: 0.06,
          },
        },
      ],
      layout: {
        name: "cose",
        animate: false,
        randomize: false,
        nodeRepulsion: () => 9500,
        idealEdgeLength: () => 115,
        padding: 80,
      },
    });

    // Save home coordinates for smooth morph back to network
    const home = new Map<string, { x: number; y: number }>();
    cy.nodes().forEach((n) => {
      const p = n.position();
      home.set(n.id(), { x: p.x, y: p.y });
    });
    homePositionsRef.current = home;

    cy.fit(cy.elements(), 72);

    // Interactions
    cy.on("tap", "node", (evt) => {
      const id = evt.target.id();
      const node = KG_NODES.find((n) => n.id === id);
      if (!node) return;
      setSelection({ kind: "node", node });

      // Clicking an Event node automatically morphs to its Linear DAG!
      const scenario = DISRUPTION_SCENARIOS.find((s) => s.eventId === id);
      if (scenario) {
        setActiveScenarioId(scenario.eventId);
        morphToDag(scenario, cy, true);
      }
    });

    cy.on("tap", "edge", (evt) => {
      const id = evt.target.id();
      const edge = KG_EDGES.find((e) => e.id === id);
      if (edge) setSelection({ kind: "edge", edge });
    });

    cy.on("tap", (evt) => {
      if (evt.target === cy) {
        setSelection(null);
      }
    });

    cy.on("dragfree", "node", (evt) => {
      // If dragging in default network mode, persist updated position
      if (cy.$("node.dag-active").length === 0) {
        const p = evt.target.position();
        homePositionsRef.current.set(evt.target.id(), { x: p.x, y: p.y });
      }
    });

    cy.on("mouseover", () => {
      hoveringRef.current = true;
    });
    cy.on("mouseout", () => {
      hoveringRef.current = false;
    });

    cyRef.current = cy;

    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [morphToDag]);

  // Subtle calm ambient breathing drift when idle in Network mode (pauses on hover/drag/DAG)
  useEffect(() => {
    if (!ambientDrift || activeScenarioId) return;
    let raf = 0;
    let last = performance.now();
    let phase = 0;

    const tick = (now: number) => {
      const dt = now - last;
      if (dt >= 40 && !hoveringRef.current && cyRef.current) {
        last = now;
        phase += 0.025;
        const cy = cyRef.current;
        cy.nodes().forEach((n, idx) => {
          if (n.grabbed()) return;
          const home = homePositionsRef.current.get(n.id());
          if (!home) return;
          const ox = Math.sin(phase + idx * 0.9) * 3.5;
          const oy = Math.cos(phase * 0.8 + idx * 1.1) * 3.5;
          n.position({ x: home.x + ox, y: home.y + oy });
        });
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ambientDrift, activeScenarioId]);

  // Entity type filter in full network view
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || activeScenarioId) return;
    cy.batch(() => {
      cy.nodes().forEach((n) => {
        const visible = kindFilter === "All" || n.data("kind") === kindFilter;
        n.toggleClass("dimmed", !visible);
      });
      cy.edges().forEach((e) => {
        if (kindFilter === "All") {
          e.removeClass("dimmed");
        } else {
          const match =
            e.source().data("kind") === kindFilter ||
            e.target().data("kind") === kindFilter;
          e.toggleClass("dimmed", !match);
        }
      });
    });
  }, [kindFilter, activeScenarioId]);

  // Escape key returns to full network
  const handleBackToNetwork = useCallback(() => {
    setActiveScenarioId(null);
    setSelection(null);
    if (cyRef.current) morphToNetwork(cyRef.current);
  }, [morphToNetwork]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (activeScenarioId) handleBackToNetwork();
        else setSelection(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeScenarioId, handleBackToNetwork]);

  function handleSelectScenario(scenario: DisruptionScenario) {
    setActiveScenarioId(scenario.eventId);
    const eventNode = KG_NODES.find((n) => n.id === scenario.eventId);
    if (eventNode) setSelection({ kind: "node", node: eventNode });
    if (cyRef.current) morphToDag(scenario, cyRef.current, true);
  }

  function handleJumpToNode(node: KgNode) {
    setSearchOpen(false);
    setSearchQuery("");
    setSelection({ kind: "node", node });
    const scenario = DISRUPTION_SCENARIOS.find((s) => s.eventId === node.id);
    if (scenario && cyRef.current) {
      setActiveScenarioId(scenario.eventId);
      morphToDag(scenario, cyRef.current, true);
      return;
    }
    const cy = cyRef.current;
    if (!cy) return;
    const ele = cy.$id(node.id);
    if (ele.length) {
      cy.animate({
        center: { eles: ele },
        zoom: 1.35,
        duration: 360,
        easing: "ease-out-cubic",
      });
      ele.select();
    }
  }

  const activeStep = useMemo(() => {
    if (!activeScenario || selection?.kind !== "node") return null;
    return activeScenario.steps.find((s) => s.nodeId === selection.node.id) ?? null;
  }, [activeScenario, selection]);

  return (
    <div className="go-shell">
      <header className="go-header">
        <a className="go-brand" href="#/experiment/graph-overview">
          <span className="go-brand-mark" aria-hidden="true">
            SC
          </span>
          <span>SC Risk Intelligence</span>
        </a>

        <nav className="go-nav" aria-label="Workspace navigation">
          <a className="go-nav-link" href="#/experiment/graph-overview" aria-current="page">
            Graph Overview
          </a>
          <a className="go-nav-link" href="#/experiment/overview">
            V2 Cards
          </a>
          <a className="go-nav-link" href="#/events">
            Events
          </a>
          <a className="go-nav-link" href="#/network">
            Network
          </a>
          <a className="go-nav-link" href="#/companies">
            Companies
          </a>
          <a className="go-nav-link" href="#/risk-analysis">
            Risk Analysis
          </a>
        </nav>

        <div className="go-header-tools">
          <div className="go-search-wrap">
            <Search size={13} className="go-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="go-search-input"
              placeholder="Search companies, events…"
              aria-label="Search knowledge graph entities"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
            />
            {searchOpen && searchQuery.trim() && (
              <div className="go-search-menu" role="listbox">
                {searchResults.length === 0 ? (
                  <div style={{ padding: 8, fontSize: 12, color: "var(--go-muted)" }}>
                    No matching entities
                  </div>
                ) : (
                  searchResults.map((node) => (
                    <button
                      key={node.id}
                      type="button"
                      className="go-search-row"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleJumpToNode(node)}
                    >
                      <span>{node.label}</span>
                      <span className="go-badge" data-tone={node.riskLevel ?? "NONE"}>
                        {node.kind}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <span className="go-mode-pill" title="Interactive prototype backed by simulated Neo4j data">
            <span className="go-mode-dot" aria-hidden="true" />
            Simulated KG
          </span>
        </div>
      </header>

      <div className="go-stage">
        {/* Left Floating Rail: Compact KPIs + Click-to-Morph Disruptions + Legend */}
        <aside className="go-left-rail" aria-label="Network summary and disruptions">
          <div className="go-glass-card">
            <div className="go-kpi-grid">
              <div className="go-kpi-item">
                <span className="go-kpi-label">Companies</span>
                <span className="go-kpi-val go-num">{stats.companies}</span>
              </div>
              <div className="go-kpi-item">
                <span className="go-kpi-label">Events</span>
                <span className="go-kpi-val go-num">{stats.events}</span>
              </div>
              <div className="go-kpi-item">
                <span className="go-kpi-label">Exposed</span>
                <span className="go-kpi-val go-num">{stats.exposed}</span>
              </div>
              <div className="go-kpi-item">
                <span className="go-kpi-label">Critical</span>
                <span className="go-kpi-val go-num" style={{ color: "var(--go-critical)" }}>
                  {stats.critical}
                </span>
              </div>
            </div>
          </div>

          <div className="go-glass-card">
            <div className="go-rail-head">
              <h2 className="go-rail-title">Disruptions</h2>
              <span style={{ fontSize: 12, color: "var(--go-muted)", fontWeight: 500 }}>
                Click to isolate
              </span>
            </div>
            <ul className="go-evt-list">
              {DISRUPTION_SCENARIOS.map((sc) => {
                const isActive = sc.eventId === activeScenarioId;
                return (
                  <li key={sc.eventId}>
                    <button
                      type="button"
                      className="go-evt-btn"
                      aria-pressed={isActive}
                      onClick={() => handleSelectScenario(sc)}
                    >
                      <span className="go-dot" data-tone={sc.severity} aria-hidden="true" />
                      <div style={{ minWidth: 0 }}>
                        <div className="go-evt-name">{sc.title}</div>
                        <div className="go-evt-meta">
                          <span>{sc.severity.charAt(0) + sc.severity.slice(1).toLowerCase()}</span>
                          <span className="go-num">{sc.dateLabel}</span>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="go-glass-card">
            <div className="go-legend-row">
              <span className="go-legend-item">
                <span className="go-dot" style={{ marginTop: 0, background: "#be123c" }} />
                Critical
              </span>
              <span className="go-legend-item">
                <span className="go-dot" style={{ marginTop: 0, background: "#c2410c" }} />
                High
              </span>
              <span className="go-legend-item">
                <span className="go-dot" style={{ marginTop: 0, background: "#a16207" }} />
                Medium
              </span>
              <span className="go-legend-item">
                <span className="go-dot" style={{ marginTop: 0, background: "#0f766e" }} />
                Low
              </span>
            </div>
          </div>
        </aside>

        {/* Top Floating Filter / Back-to-Network Overlay */}
        <div className="go-top-bar-overlay" data-inspector={selection ? "true" : "false"}>
          {!activeScenario ? (
            <div className="go-filter-group" role="group" aria-label="Filter entity types">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className="go-chip"
                  aria-pressed={kindFilter === opt}
                  onClick={() => setKindFilter(opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          ) : (
            <button type="button" className="go-back-btn" onClick={handleBackToNetwork}>
              <ArrowLeft size={14} aria-hidden="true" />
              Back to full network
            </button>
          )}
        </div>

        {/* Tier Lane Headers (shown only in Linear DAG mode) */}
        {activeScenario && (
          <div className="go-dag-lanes" data-inspector={selection ? "true" : "false"}>
            {DAG_LANE_LABELS.map((label) => (
              <span key={label} className="go-dag-lane-pill">
                {label}
              </span>
            ))}
          </div>
        )}

        {/* Full-Bleed Interactive Cytoscape Canvas */}
        <div ref={mountRef} className="go-cy-mount" aria-label="Interactive supply chain knowledge graph" />

        {/* Bottom Floating Canvas Controls */}
        <div className="go-controls" role="toolbar" aria-label="Graph controls">
          <button
            type="button"
            className="go-ctrl-btn"
            aria-label="Zoom in"
            onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() ?? 1) * 1.2)}
          >
            <ZoomIn size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="go-ctrl-btn"
            aria-label="Zoom out"
            onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() ?? 1) / 1.2)}
          >
            <ZoomOut size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="go-ctrl-btn"
            aria-label="Fit graph to view"
            onClick={() => {
              const cy = cyRef.current;
              if (!cy) return;
              const target = activeScenario
                ? cy.nodes().filter((n) => n.hasClass("dag-active"))
                : cy.elements();
              cy.animate({ fit: { eles: target, padding: 72 }, duration: 300 });
            }}
          >
            <Maximize2 size={14} aria-hidden="true" />
            Fit
          </button>
          <span className="go-ctrl-sep" aria-hidden="true" />
          <button
            type="button"
            className="go-ctrl-btn"
            aria-pressed={ambientDrift}
            onClick={() => setAmbientDrift((v) => !v)}
            title="Toggle subtle idle graph motion"
          >
            {ambientDrift ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
            {ambientDrift ? "Drift" : "Static"}
          </button>
          {activeScenario && (
            <button type="button" className="go-ctrl-btn" onClick={handleBackToNetwork}>
              <RotateCcw size={13} aria-hidden="true" />
              Reset
            </button>
          )}
        </div>

        {/* Contextual Slide-Over Inspector Drawer (closed by default) */}
        {selection && (
          <aside className="go-inspector" aria-label="Evidence and risk details">
            <div className="go-insp-head">
              <div>
                <div className="go-insp-eyebrow">
                  {selection.kind === "edge"
                    ? `${selection.edge.type} relationship`
                    : activeStep
                      ? `Impact trace · ${activeStep.hopLabel}`
                      : selection.node.kind}
                </div>
                <h2 className="go-insp-title">
                  {selection.kind === "node"
                    ? selection.node.label
                    : `${selection.edge.source.replace(/^cmp-|^evt-/, "")} → ${selection.edge.target.replace(/^cmp-|^fac-|^mat-/, "")}`}
                </h2>
              </div>
              <button
                type="button"
                className="go-ctrl-btn"
                aria-label="Close inspector"
                onClick={() => setSelection(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {selection.kind === "node" && (
              <>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: "var(--go-secondary)" }}>
                  {selection.node.summary}
                </p>

                {activeStep && (
                  <>
                    <div className="go-path-box">{activeStep.pathText}</div>
                    <dl className="go-insp-dl">
                      <dt>Hop tier</dt>
                      <dd className="go-num">{activeStep.hopLabel}</dd>
                      <dt>Risk band</dt>
                      <dd>
                        <span className="go-badge" data-tone={activeStep.riskLevel}>
                          {activeStep.riskLevel}
                        </span>
                      </dd>
                      <dt>Initial (R0)</dt>
                      <dd className="go-num">{formatScore(activeStep.initialRisk)}</dd>
                      <dt>Dependency</dt>
                      <dd className="go-num">{formatScore(activeStep.pathDependency)}</dd>
                      <dt>Distance decay</dt>
                      <dd className="go-num">{formatScore(activeStep.distanceDecay)}</dd>
                      <dt>Propagated risk</dt>
                      <dd className="go-num">{formatScore(activeStep.propagatedRisk)}</dd>
                    </dl>
                  </>
                )}

                {!activeStep && (
                  <dl className="go-insp-dl">
                    <dt>Entity type</dt>
                    <dd>{selection.node.kind}</dd>
                    {selection.node.industry && (
                      <>
                        <dt>Industry</dt>
                        <dd>{selection.node.industry}</dd>
                      </>
                    )}
                    {selection.node.country && (
                      <>
                        <dt>Country</dt>
                        <dd>{selection.node.country}</dd>
                      </>
                    )}
                    {selection.node.riskLevel && (
                      <>
                        <dt>Risk band</dt>
                        <dd>
                          <span className="go-badge" data-tone={selection.node.riskLevel}>
                            {selection.node.riskLevel}
                          </span>
                        </dd>
                      </>
                    )}
                    {selection.node.baseRisk !== undefined && (
                      <>
                        <dt>Modeled risk</dt>
                        <dd className="go-num">{formatScore(selection.node.baseRisk)}</dd>
                      </>
                    )}
                    {selection.node.confidence !== undefined && (
                      <>
                        <dt>Confidence</dt>
                        <dd className="go-num">{Math.round(selection.node.confidence * 100)}%</dd>
                      </>
                    )}
                    <dt>Source</dt>
                    <dd>{selection.node.source}</dd>
                  </dl>
                )}

                {selection.node.kind === "Event" && !activeScenario && (
                  <button
                    type="button"
                    className="go-btn go-btn-primary"
                    onClick={() => {
                      const sc = DISRUPTION_SCENARIOS.find((s) => s.eventId === selection.node.id);
                      if (sc) handleSelectScenario(sc);
                    }}
                  >
                    Isolate linear DAG
                  </button>
                )}
              </>
            )}

            {selection.kind === "edge" && (
              <dl className="go-insp-dl">
                <dt>Relation</dt>
                <dd>{selection.edge.type}</dd>
                <dt>Dependency wt.</dt>
                <dd className="go-num">{formatScore(selection.edge.weight)}</dd>
                <dt>Evidence</dt>
                <dd>
                  <span
                    className="go-badge"
                    data-tone={selection.edge.evidenceStatus === "AVAILABLE" ? "LOW" : "MEDIUM"}
                  >
                    {selection.edge.evidenceStatus}
                  </span>
                </dd>
                <dt>Source</dt>
                <dd>{selection.edge.sourceCitation}</dd>
              </dl>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
