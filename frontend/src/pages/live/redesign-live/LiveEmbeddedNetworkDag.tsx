import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  NVL,
  Node as NvlNode,
  NvlOptions,
  Relationship as NvlRelationship,
} from "@neo4j-nvl/base";
import { InteractiveNvlWrapper } from "@neo4j-nvl/react";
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
import {
  b1EntityStyles,
  b1ImpactColors,
  compactCaption,
} from "../../../graph/nvlAdapter";
import { formatEventType } from "../overview-redesign/overviewModel";

const whiteIconCache = new Map<EntityType, string>();

/**
 * Generates a crisp 64x64 pure-white monochrome SVG icon data URL.
 * Using explicit #FFFFFF avoids NVL's heuristic auto-inversion rendering
 * black icons on teal Industry / colored nodes.
 */
function whiteEntityIconUrl(entityType: EntityType): string {
  const cached = whiteIconCache.get(entityType);
  if (cached) return cached;
  const style = b1EntityStyles[entityType] ?? b1EntityStyles.Unknown;
  const whitePath = style.svgPath.replace(/#000000|#000/gi, "#FFFFFF");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24">${whitePath}</svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  whiteIconCache.set(entityType, url);
  return url;
}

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
  onClearImpact?: () => void;
};

type MergedGraph = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  presentKinds: EntityType[];
};

type TooltipMeta = {
  label: string;
  sublabel: string;
  x: number;
  y: number;
};

type LabelPill = {
  id: string;
  x: number;
  y: number;
  text: string;
  sub?: string;
  accent?: string;
  active: boolean;
  isFocus: boolean;
  scale: number;
  anchor?: "below" | "right";
};

type EdgePill = {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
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

const NVL_STYLE = { width: "100%", height: "100%" } as const;

const NVL_INTERACTION_OPTIONS = {
  selectOnClick: false,
  // CRITICAL: NVL's default drawShadowOnHover=true calls updateElementsInGraph() on every
  // hover/unhover, which restarts d3ForceLayout continuously, causing the graph to jitter/rotate
  // endlessly under the cursor and blocking node clicks.
  drawShadowOnHover: false,
  selectOnRelease: false,
  excludeNodeMargin: true,
} as const;

const EDGE_COLOR_BY_TYPE: Record<string, string> = {
  SUPPLIES: "#2563EB",
  DEPENDS_ON: "#6366F1",
  USES: "#B45309",
  PRODUCES: "#0D9488",
  OPERATES: "#0F766E",
  LOCATED_IN: "#64748B",
  OPERATES_IN: "#64748B",
  IN_INDUSTRY: "#0891B2",
  AFFECTS: "#9333EA",
  OCCURS_AT: "#9333EA",
};

const LEGEND_ENTRIES: Array<{ label: string; color: string; diamond?: boolean }> = [
  { label: "Company", color: b1EntityStyles.Company.color },
  { label: "Industry", color: b1EntityStyles.Industry.color },
  { label: "Facility", color: b1EntityStyles.Facility.color },
  { label: "Location", color: b1EntityStyles.Location.color },
  { label: "Country", color: b1EntityStyles.Country.color },
  { label: "Event", color: b1ImpactColors.CRITICAL, diamond: true },
];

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
  if (severity === "critical") return b1ImpactColors.CRITICAL;
  if (severity === "high") return b1ImpactColors.HIGH;
  if (severity === "medium") return b1ImpactColors.MEDIUM;
  if (severity === "low") return b1ImpactColors.LOW;
  return b1ImpactColors.UNKNOWN;
}

function nodeRiskHex(risk: RiskLevel | undefined): string {
  if (!risk || risk === "NONE") return b1EntityStyles.Company.color;
  return b1ImpactColors[risk] ?? b1EntityStyles.Company.color;
}

/**
 * Deterministic radial bouquet seed layout so NVL never spawns all nodes at (0,0),
 * never violently explodes on reload, and immediately frames Semiconductors dead-center
 * matching the reference Neo4j NVL radial structure.
 */
function computeRadialSeedPositions(
  nodes: GraphNode[],
  neighbors: Map<string, Set<string>>,
): Array<{ id: string; x: number; y: number }> {
  if (nodes.length === 0) return [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const placed = new Map<string, { x: number; y: number }>();

  const industries = nodes.filter((n) => n.entityType === "Industry");
  const semi =
    industries.find((n) => /semiconductor/i.test(n.label)) ??
    [...industries].sort(
      (a, b) => (neighbors.get(b.id)?.size ?? 0) - (neighbors.get(a.id)?.size ?? 0),
    )[0];

  const orderedIndustries = semi
    ? [semi, ...industries.filter((i) => i.id !== semi.id)]
    : industries;

  // Center Semiconductors at (0, 0); place sibling industry clusters off to the sides
  // so they never collide on load and appear neatly when zoomed out.
  const clusterCenters: Array<{ x: number; y: number }> = [
    { x: 0, y: 0 },
    { x: 1050, y: 0 },
    { x: -1050, y: 0 },
    { x: 0, y: 950 },
  ];

  orderedIndustries.forEach((hub, cIdx) => {
    const center = clusterCenters[cIdx] ?? { x: cIdx * 1050, y: 0 };
    placed.set(hub.id, center);

    const t1 = [...(neighbors.get(hub.id) ?? [])]
      .filter((id) => !placed.has(id) && byId.has(id))
      .sort((a, b) => (byId.get(a)?.label ?? a).localeCompare(byId.get(b)?.label ?? b));

    const r1 = cIdx === 0 ? 235 : 195;
    t1.forEach((id, i) => {
      const angle = (2 * Math.PI * i) / Math.max(1, t1.length) - Math.PI / 2;
      placed.set(id, {
        x: center.x + Math.cos(angle) * r1,
        y: center.y + Math.sin(angle) * r1,
      });

      const t2 = [...(neighbors.get(id) ?? [])].filter(
        (nid) => !placed.has(nid) && byId.has(nid) && byId.get(nid)?.entityType !== "Industry",
      );
      const r2 = cIdx === 0 ? 360 : 310;
      t2.forEach((nid, j) => {
        const spread = t2.length === 1 ? 0 : (j - (t2.length - 1) / 2) * 0.22;
        const a2 = angle + spread;
        placed.set(nid, {
          x: center.x + Math.cos(a2) * r2,
          y: center.y + Math.sin(a2) * r2,
        });
      });
    });
  });

  // Any remaining disconnected nodes sit neatly in an outer ring around their nearest neighbor or origin
  let fallbackIdx = 0;
  for (const node of nodes) {
    if (placed.has(node.id)) continue;
    const neighborPos = [...(neighbors.get(node.id) ?? [])]
      .map((nid) => placed.get(nid))
      .find((p): p is { x: number; y: number } => Boolean(p));
    if (neighborPos) {
      const angle = (fallbackIdx++ * 2.39996) % (2 * Math.PI);
      placed.set(node.id, {
        x: neighborPos.x + Math.cos(angle) * 95,
        y: neighborPos.y + Math.sin(angle) * 95,
      });
    } else {
      const angle = (fallbackIdx++ * 2.39996) % (2 * Math.PI);
      placed.set(node.id, {
        x: Math.cos(angle) * 400,
        y: Math.sin(angle) * 400,
      });
    }
  }

  return [...placed.entries()].map(([id, p]) => ({ id, x: p.x, y: p.y }));
}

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
  onClearImpact,
}: Props) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const nvlRef = useRef<NVL | null>(null);
  const networkPosRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const autoFittedKeyRef = useRef<string>("");
  const lastFramedImpactKeyRef = useRef<string>("");
  const lastHighlightKeyRef = useRef<string>("");
  const d3ForceActivatedRef = useRef<boolean>(false);
  const labelRafRef = useRef<number | undefined>(undefined);

  const [kindFilter, setKindFilter] = useState<"All" | EntityType>("All");
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const focusedNodeIdRef = useRef<string | null>(null);
  const [tooltip, setTooltip] = useState<TooltipMeta | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const [pills, setPills] = useState<LabelPill[]>([]);
  const [edgePills, setEdgePills] = useState<EdgePill[]>([]);

  useEffect(() => {
    focusedNodeIdRef.current = focusedNodeId;
  }, [focusedNodeId]);

  // Save final dragged node positions smoothly on drag end so updates preserve them
  const persistCurrentPositions = useCallback(() => {
    const nvl = nvlRef.current;
    if (!nvl) return;
    for (const item of nvl.getNodes()) {
      if (typeof item.x === "number" && typeof item.y === "number") {
        networkPosRef.current.set(item.id, { x: item.x, y: item.y });
      }
    }
  }, []);
  // Clear 1-hop neighbor highlight when switching into disruption impact highlight mode
  useEffect(() => {
    if (viewMode === "dag") {
      setFocusedNodeId(null);
    } else {
      lastFramedImpactKeyRef.current = "";
    }
  }, [viewMode]);

  const merged = useMemo(() => mergeNetworks(networks), [networks]);

  // 1-hop adjacency map for Neo4j-style click-to-highlight neighbors
  const adjacency = useMemo(() => {
    const neighbors = new Map<string, Set<string>>();
    const relsByNode = new Map<string, Set<string>>();
    for (const edge of merged.edges) {
      if (!neighbors.has(edge.sourceId)) neighbors.set(edge.sourceId, new Set());
      if (!neighbors.has(edge.targetId)) neighbors.set(edge.targetId, new Set());
      neighbors.get(edge.sourceId)!.add(edge.targetId);
      neighbors.get(edge.targetId)!.add(edge.sourceId);
      if (!relsByNode.has(edge.sourceId)) relsByNode.set(edge.sourceId, new Set());
      if (!relsByNode.has(edge.targetId)) relsByNode.set(edge.targetId, new Set());
      relsByNode.get(edge.sourceId)!.add(edge.id);
      relsByNode.get(edge.targetId)!.add(edge.id);
    }
    return { neighbors, relsByNode };
  }, [merged.edges]);

  // Dynamic initial focus: Semiconductors industry cluster (tight radial bouquet like the reference NVL view)
  const focusClusterIds = useMemo(() => {
    const industryNodes = merged.nodes.filter((n) => n.entityType === "Industry");
    const semi =
      industryNodes.find((n) => /semiconductor/i.test(n.label)) ??
      [...industryNodes].sort(
        (a, b) =>
          (adjacency.neighbors.get(b.id)?.size ?? 0) -
          (adjacency.neighbors.get(a.id)?.size ?? 0),
      )[0];
    if (!semi) return merged.nodes.map((n) => n.id);
    const ids = new Set<string>([semi.id]);
    const tier1 = adjacency.neighbors.get(semi.id) ?? new Set<string>();
    for (const n1 of tier1) {
      ids.add(n1);
      // Include directly attached Events / Facilities / key context on hub companies
      const n1Neighbors = adjacency.neighbors.get(n1);
      if (!n1Neighbors) continue;
      for (const n2 of n1Neighbors) {
        const node2 = merged.nodes.find((x) => x.id === n2);
        if (
          node2 &&
          (node2.entityType === "Event" ||
            node2.entityType === "Facility" ||
            node2.entityType === "Technology" ||
            node2.entityType === "Product" ||
            node2.entityType === "Location")
        ) {
          ids.add(n2);
        }
      }
    }
    return [...ids];
  }, [merged.nodes, adjacency]);

  // Identify primary focus node (first risk company inside Semiconductors cluster, e.g. TSMC)
  const primaryFocusId = useMemo(() => {
    const riskHit = rankingRows.find(
      (r) => r.riskLevel !== "NONE" && focusClusterIds.includes(`company:${r.companyId}`),
    );
    return riskHit ? `company:${riskHit.companyId}` : null;
  }, [rankingRows, focusClusterIds]);

  const adjacencyRef = useRef(adjacency);
  const focusClusterIdsRef = useRef(focusClusterIds);
  const primaryFocusIdRef = useRef(primaryFocusId);
  useEffect(() => {
    adjacencyRef.current = adjacency;
    focusClusterIdsRef.current = focusClusterIds;
    primaryFocusIdRef.current = primaryFocusId;
  }, [adjacency, focusClusterIds, primaryFocusId]);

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

  const onSelectEventRef = useRef(onSelectEventId);
  const onSelectCompanyRef = useRef(onSelectCompanyId);
  const onClearImpactRef = useRef(onClearImpact);
  useEffect(() => {
    onSelectEventRef.current = onSelectEventId;
    onSelectCompanyRef.current = onSelectCompanyId;
    onClearImpactRef.current = onClearImpact;
  }, [onSelectEventId, onSelectCompanyId, onClearImpact]);

  const displayLabelFor = useCallback(
    (node: GraphNode): string => {
      if (node.entityType === "Event") {
        const ev = eventsById.get(node.entityId);
        if (ev) {
          return `${formatEventType(ev.eventType)}${ev.severity && ev.severity !== "unknown" ? ` (${ev.severity})` : ""}`;
        }
        if (node.label.length > 20 && /^[0-9a-f-]{20,}$/i.test(node.label)) {
          return `Event ${node.label.slice(0, 6)}`;
        }
      }
      return node.label;
    },
    [eventsById],
  );

  // Build NVL nodes, relationships, metadata, and in-place disruption impact highlight set
  const scene = useMemo(() => {
    const nodeIdSet = new Set(merged.nodes.map((n) => n.id));
    const nodeMeta = new Map<
      string,
      {
        kind: EntityType;
        entityId: string;
        label: string;
        sublabel: string;
        pathId?: string;
        important: boolean;
        activeInDag: boolean;
        impactTag?: string;
        accent?: string;
      }
    >();
    const edgeMeta = new Map<string, { label: string; sublabel: string }>();

    const importantIds = new Set<string>();
    for (const node of merged.nodes) {
      if (node.entityType === "Event" || node.entityType === "Industry") importantIds.add(node.id);
      else if (node.entityType === "Company") {
        const risk = companyRiskById.get(node.entityId);
        if (risk && risk !== "NONE") importantIds.add(node.id);
      }
    }
    for (const edge of merged.edges) {
      if (edge.type === "SUPPLIES" || edge.type === "AFFECTS") {
        importantIds.add(edge.sourceId);
        importantIds.add(edge.targetId);
      }
    }

    const activeNodeIds = new Set<string>();
    const activeEdgeIds = new Set<string>();
    const edgeCaptionById = new Map<string, string>();
    const impactColorById = new Map<string, string>();
    const impactTagById = new Map<string, string>();
    const hopByNodeId = new Map<string, number>();
    const pathByCompany = new Map<string, string>();

    const resolveNodeId = (rawId: string | undefined, rawType: EntityType | undefined): string | null => {
      if (!rawId) return null;
      if (rawType) {
        const candidate = `${rawType.toLowerCase()}:${rawId}`;
        if (nodeIdSet.has(candidate)) return candidate;
      }
      for (const prefix of ["company", "event", "facility", "industry", "location", "country", "material", "product", "technology"]) {
        const candidate = `${prefix}:${rawId}`;
        if (nodeIdSet.has(candidate)) return candidate;
      }
      return nodeIdSet.has(rawId) ? rawId : null;
    };

    if (viewMode === "dag" && selectedEvent) {
      const eventNodeId = `event:${selectedEvent.eventId}`;
      const evtColor = severityHex(selectedEvent.severity);
      if (nodeIdSet.has(eventNodeId)) {
        activeNodeIds.add(eventNodeId);
        impactColorById.set(eventNodeId, evtColor);
        impactTagById.set(eventNodeId, "EVENT");
      }

      // Include direct graphAssociations (e.g. OCCURS_AT Facility, AFFECTS Company) immediately
      // so the disruption lights up on the network even while /impact is loading or has 0 hops.
      for (const assoc of selectedEvent.graphAssociations ?? []) {
        const targetId = resolveNodeId(assoc.entity.id, assoc.entity.type);
        if (!targetId) continue;
        activeNodeIds.add(targetId);
        if (!impactTagById.has(targetId)) {
          impactTagById.set(targetId, assoc.linkage === "OCCURS_AT" ? "SITE" : "DIRECT");
        }
        for (const e of merged.edges) {
          if (
            (e.sourceId === eventNodeId && e.targetId === targetId) ||
            (e.sourceId === targetId && e.targetId === eventNodeId)
          ) {
            activeEdgeIds.add(e.id);
            edgeCaptionById.set(e.id, e.type);
          }
        }
      }

      // Also include any direct edges attached to the event node in the loaded graph
      for (const e of merged.edges) {
        if (e.sourceId === eventNodeId || e.targetId === eventNodeId) {
          const otherId = e.sourceId === eventNodeId ? e.targetId : e.sourceId;
          activeNodeIds.add(otherId);
          activeEdgeIds.add(e.id);
          if (!edgeCaptionById.has(e.id)) edgeCaptionById.set(e.id, e.type);
          if (!impactTagById.has(otherId)) impactTagById.set(otherId, "DIRECT");
        }
      }

      if (impact) {
        for (const target of impact.targets) {
          const nid = `company:${target.company.id}`;
          if (!nodeIdSet.has(nid)) continue;
          activeNodeIds.add(nid);
          hopByNodeId.set(nid, target.hop);
          const color = target.riskLevel && target.riskLevel !== "NONE"
            ? nodeRiskHex(target.riskLevel)
            : b1EntityStyles.Company.color;
          impactColorById.set(nid, color);
          const riskText = target.riskLevel && target.riskLevel !== "NONE" ? ` · ${target.riskLevel}` : "";
          impactTagById.set(nid, `H${target.hop}${riskText}`);
          pathByCompany.set(target.company.id, target.pathId);

          if (target.hop === 0) {
            const wLabel = target.propagatedRisk !== undefined ? target.propagatedRisk.toFixed(2) : "";
            for (const e of merged.edges) {
              if (
                (e.sourceId === eventNodeId && e.targetId === nid) ||
                (e.sourceId === nid && e.targetId === eventNodeId)
              ) {
                activeEdgeIds.add(e.id);
                edgeCaptionById.set(e.id, wLabel ? `${e.type} · ${wLabel}` : e.type);
              }
            }
          }
        }

        for (const path of impact.paths) {
          // Include intermediate nodes along every propagation path (companies, facilities, etc.)
          for (let i = 0; i < path.nodes.length; i++) {
            const pNode = path.nodes[i];
            const nid = resolveNodeId(pNode.id, pNode.type);
            if (!nid) continue;
            activeNodeIds.add(nid);
            if (i > 0) {
              const prevId = resolveNodeId(path.nodes[i - 1].id, path.nodes[i - 1].type);
              if (prevId) {
                for (const e of merged.edges) {
                  if (
                    (e.sourceId === prevId && e.targetId === nid) ||
                    (e.sourceId === nid && e.targetId === prevId)
                  ) {
                    activeEdgeIds.add(e.id);
                    if (!edgeCaptionById.has(e.id)) edgeCaptionById.set(e.id, e.type);
                  }
                }
              }
            }
          }

          for (const edge of path.edges ?? []) {
            const srcId = `company:${edge.sourceCompanyId}`;
            const tgtId = `company:${edge.targetCompanyId}`;
            if (!activeNodeIds.has(srcId) || !activeNodeIds.has(tgtId)) continue;
            const wLabel = edge.dependencyWeight.toFixed(2);
            const exact = merged.edges.find((e) => e.id === edge.id);
            if (exact) {
              activeEdgeIds.add(exact.id);
              edgeCaptionById.set(exact.id, `${exact.type} · ${wLabel}`);
            } else {
              for (const e of merged.edges) {
                if (e.sourceId === srcId && e.targetId === tgtId) {
                  activeEdgeIds.add(e.id);
                  edgeCaptionById.set(e.id, `${e.type} · ${wLabel}`);
                }
              }
            }
          }
        }
      }
    }

    const baseNodes: NvlNode[] = merged.nodes.map((node) => {
      const risk = node.entityType === "Company" ? companyRiskById.get(node.entityId) : undefined;
      const isRiskCompany = node.entityType === "Company" && risk && risk !== "NONE";
      const baseColor =
        node.entityType === "Event"
          ? severityHex(eventsById.get(node.entityId)?.severity)
          : isRiskCompany
            ? nodeRiskHex(risk)
            : (b1EntityStyles[node.entityType] ?? b1EntityStyles.Unknown).color;
      const label = displayLabelFor(node);
      const important = importantIds.has(node.id);
      const activeInDag = activeNodeIds.has(node.id);
      const isEventHighlight = viewMode === "dag" && selectedEvent !== null && node.id === `event:${selectedEvent.eventId}`;
      const isSelected = selectedTargetId !== null && node.id === `company:${selectedTargetId}`;
      const matchesFilter = kindFilter === "All" || node.entityType === kindFilter;

      const dimmed = viewMode === "dag" ? !activeInDag : !matchesFilter;
      const impactColor = impactColorById.get(node.id) ?? baseColor;
      const hop = hopByNodeId.get(node.id);

      nodeMeta.set(node.id, {
        kind: node.entityType,
        entityId: node.entityId,
        label,
        sublabel:
          viewMode === "dag" && activeInDag && impactTagById.has(node.id)
            ? `${node.entityType} · ${impactTagById.get(node.id)}`
            : isRiskCompany
              ? `${node.entityType} · ${risk}`
              : node.entityType,
        pathId: pathByCompany.get(node.entityId),
        important,
        activeInDag,
        impactTag: viewMode === "dag" && activeInDag ? impactTagById.get(node.id) : undefined,
        accent: viewMode === "dag" && activeInDag ? impactColor : isRiskCompany ? baseColor : undefined,
      });

      const baseSize =
        node.entityType === "Event"
          ? 30
          : node.entityType === "Industry"
            ? 30
            : isRiskCompany
              ? 28
              : node.entityType === "Company"
                ? 25
                : 22;

      return {
        id: node.id,
        size:
          viewMode === "dag" && activeInDag
            ? isEventHighlight
              ? 36
              : hop === 0
                ? 32
                : Math.max(baseSize, 28)
            : baseSize,
        color: dimmed ? "#CBD5E1" : viewMode === "dag" ? impactColor : baseColor,
        overlayIcon: dimmed
          ? undefined
          : { url: whiteEntityIconUrl(node.entityType), size: 0.56, position: [0, 0] },
        selected: isEventHighlight || isSelected,
        disabled: dimmed,
        pinned: false,
      };
    });

    const baseRels: NvlRelationship[] = merged.edges
      .filter((e) => nodeIdSet.has(e.sourceId) && nodeIdSet.has(e.targetId))
      .map((edge) => {
        const isActive = activeEdgeIds.has(edge.id);
        const sourceKind = merged.nodes.find((n) => n.id === edge.sourceId)?.entityType;
        const targetKind = merged.nodes.find((n) => n.id === edge.targetId)?.entityType;
        const matchesFilter =
          kindFilter === "All" || sourceKind === kindFilter || targetKind === kindFilter;
        const dimmed = viewMode === "dag" ? !isActive : !matchesFilter;
        const isEventEdge = edge.type === "AFFECTS" || edge.type === "OCCURS_AT";
        const activeColor = isEventEdge
          ? severityHex(selectedEvent?.severity)
          : "#1D4ED8";

        edgeMeta.set(edge.id, {
          label: edge.type,
          sublabel: edge.evidence?.availability ?? "Graph link",
        });

        return {
          id: edge.id,
          from: edge.sourceId,
          to: edge.targetId,
          width:
            viewMode === "dag" && isActive
              ? 2.8
              : edge.type === "SUPPLIES" || edge.type === "AFFECTS"
                ? 1.6
                : 1,
          color: dimmed
            ? "#E2E8F0"
            : viewMode === "dag" && isActive
              ? activeColor
              : EDGE_COLOR_BY_TYPE[edge.type] ?? "#94A3B8",
          captions: [],
        };
      });

    return {
      nodes: baseNodes,
      rels: baseRels,
      nodeMeta,
      edgeMeta,
      activeNodeIds: [...activeNodeIds],
      activeEdges: [...activeEdgeIds].map((id) => {
        const rel = baseRels.find((r) => r.id === id);
        return {
          id,
          from: rel?.from ?? "",
          to: rel?.to ?? "",
          label: edgeCaptionById.get(id) ?? edgeMeta.get(id)?.label ?? "",
          color: rel?.color ?? "#1D4ED8",
        };
      }).filter((e) => e.from && e.to && e.label),
      impactedCount: impact?.targets.length ?? 0,
    };
  }, [
    merged,
    companyRiskById,
    eventsById,
    displayLabelFor,
    viewMode,
    selectedEvent,
    impact,
    selectedTargetId,
    kindFilter,
  ]);

  const seedPositions = useMemo(
    () => computeRadialSeedPositions(merged.nodes, adjacency.neighbors),
    [merged.nodes, adjacency.neighbors],
  );

  // Keep positions referentially stable so hover/tooltip/highlight updates NEVER trigger NVL re-layout.
  // Use saved dragged positions ONLY when every current node has a saved entry (prevents
  // partial-load races where the first arriving industry cluster leaves others stacked at (0,0)).
  const stablePositions = useMemo(() => {
    const allSaved =
      seedPositions.length > 0 &&
      networkPosRef.current.size === seedPositions.length &&
      seedPositions.every((p) => networkPosRef.current.has(p.id));
    if (allSaved) {
      return [...networkPosRef.current.entries()].map(([id, p]) => ({ id, x: p.x, y: p.y }));
    }
    return seedPositions.length > 0 ? seedPositions : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedPositions]);

  const latestRef = useRef({ scene, viewMode, selectedTargetId });
  useEffect(() => {
    latestRef.current = { scene, viewMode, selectedTargetId };
  });

  const syncLabels = useCallback(() => {
    if (labelRafRef.current !== undefined) return;
    labelRafRef.current = requestAnimationFrame(() => {
      labelRafRef.current = undefined;
      const nvl = nvlRef.current;
      const host = hostRef.current;
      if (!nvl || !host) return;
      try {
        const scale = nvl.getScale();
        const pan = nvl.getPan();
        const w = host.clientWidth || 1;
        const h = host.clientHeight || 1;
        const cur = latestRef.current;
        const nvlNodes = nvl.getNodes();
        const activeFocus = cur.viewMode === "network" ? focusedNodeIdRef.current : null;
        const focusNeighbors = activeFocus ? adjacencyRef.current.neighbors.get(activeFocus) : undefined;
        // Keep labels strictly proportional to node circle diameter — crisp, compact, low cognitive load.
        // Shrink cleanly on zoom-out so long names never spill across neighboring nodes.
        const labelScale = cur.viewMode === "dag" ? 0.96 : Math.max(0.54, Math.min(1.02, (scale / 0.36) * 0.85));
        const maxChars = scale >= 0.48 ? 22 : scale >= 0.35 ? 16 : scale >= 0.25 ? 13 : 10;

        // Pre-seed collision boxes with every visible node circle so label pills NEVER render on top of
        // another node's circle (e.g. Applied Materials / STMicroelectronics when zoomed out).
        const nodeCircleBoxes: Array<{ id: string; x1: number; y1: number; x2: number; y2: number }> = [];
        for (const item of nvlNodes) {
          if (typeof item.x !== "number" || typeof item.y !== "number") continue;
          if (item.disabled === true) continue;
          const r = Math.max(5, (item.size ?? 24) * scale * 0.78);
          const nx = (item.x - pan.x) * scale + w / 2;
          const ny = (item.y - pan.y) * scale + h / 2;
          if (nx < -60 || nx > w + 60 || ny < -60 || ny > h + 60) continue;
          nodeCircleBoxes.push({ id: item.id, x1: nx - r, y1: ny - r, x2: nx + r, y2: ny + r });
        }

        type Candidate = LabelPill & { priority: number; mustShow: boolean };
        const candidates: Candidate[] = [];

        for (const item of nvlNodes) {
          const meta = cur.scene.nodeMeta.get(item.id);
          if (!meta || typeof item.x !== "number" || typeof item.y !== "number") continue;
          const isSelected = cur.selectedTargetId !== null && item.id === `company:${cur.selectedTargetId}`;
          const isHovered = hoveredIdRef.current === item.id;
          const isFocusedOrNeighbor =
            activeFocus !== null && (item.id === activeFocus || Boolean(focusNeighbors?.has(item.id)));
          const isPrimaryFocus =
            (cur.viewMode === "network" && activeFocus !== null && item.id === activeFocus) ||
            (cur.viewMode === "dag" && meta.impactTag === "EVENT");
          const isDimmed = item.disabled === true;

          const show =
            cur.viewMode === "dag"
              ? meta.activeInDag || isHovered
              : activeFocus !== null
                ? isFocusedOrNeighbor || isHovered
                : !isDimmed || isHovered;
          if (!show) continue;

          const radiusPx = Math.max(6, (item.size ?? 24) * scale);
          const cx = (item.x - pan.x) * scale + w / 2;
          const cy = (item.y - pan.y) * scale + h / 2;
          // For the highlighted Event node, place its label cleanly to the right so it never
          // covers the directly impacted company circle sitting underneath it.
          const isEventInImpact = cur.viewMode === "dag" && meta.impactTag === "EVENT";
          const anchor: "below" | "right" = isEventInImpact ? "right" : "below";
          const sx = isEventInImpact ? cx + radiusPx + 8 : cx;
          const sy = isEventInImpact ? cy : cy + radiusPx + 2;
          if (cx < -60 || cx > w + 60 || cy < -40 || cy > h + 40) continue;

          const priority = isHovered
            ? 120
            : cur.viewMode === "dag" && meta.activeInDag
              ? meta.impactTag === "EVENT"
                ? 115
                : 105
              : item.id === activeFocus
                ? 110
                : isFocusedOrNeighbor
                  ? 95
                  : meta.kind === "Event"
                    ? 85
                    : meta.kind === "Industry"
                      ? 80
                      : meta.important
                        ? 72
                        : meta.kind === "Company"
                          ? 60
                          : 40;
          const mustShow =
            (cur.viewMode === "dag" && meta.activeInDag) ||
            isHovered ||
            isSelected ||
            item.id === activeFocus ||
            (cur.viewMode === "network" && meta.kind === "Industry");

          candidates.push({
            id: item.id,
            x: sx,
            y: sy,
            text: compactCaption(meta.label, cur.viewMode === "dag" && meta.activeInDag ? Math.max(maxChars, 18) : maxChars),
            sub: cur.viewMode === "dag" && meta.activeInDag ? meta.impactTag : undefined,
            accent: isPrimaryFocus ? "#2563EB" : item.id === activeFocus ? "#1D4ED8" : meta.accent,
            active: isPrimaryFocus || isFocusedOrNeighbor || isSelected || isHovered || (cur.viewMode === "dag" && meta.activeInDag),
            isFocus: isPrimaryFocus,
            scale: cur.viewMode === "dag" && meta.activeInDag ? Math.max(0.76, labelScale) : labelScale,
            anchor,
            priority,
            mustShow,
          });
        }

        // Greedy screen-space collision avoidance against BOTH other pills AND other node circles
        candidates.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
        const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
        const nextPills: LabelPill[] = [];
        for (const c of candidates) {
          const estW = Math.min(96, Math.max(28, c.text.length * 4.9 + 10)) * c.scale;
          const estH = (c.sub ? 22 : 13) * c.scale;
          const box = c.anchor === "right"
            ? {
                x1: c.x - 1,
                y1: c.y - estH / 2 - 1,
                x2: c.x + estW + 1,
                y2: c.y + estH / 2 + 1,
              }
            : {
                x1: c.x - estW / 2 - 1,
                y1: c.y - 1,
                x2: c.x + estW / 2 + 1,
                y2: c.y + estH + 1,
              };
          const hitsPill = placedBoxes.some(
            (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2),
          );
          const hitsOtherNode = nodeCircleBoxes.some(
            (b) =>
              b.id !== c.id &&
              !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2),
          );
          if (!c.mustShow && (hitsPill || hitsOtherNode)) continue;
          placedBoxes.push(box);
          nextPills.push({
            id: c.id,
            x: c.x,
            y: c.y,
            text: c.text,
            sub: c.sub,
            accent: c.accent,
            active: c.active,
            isFocus: c.isFocus,
            scale: c.scale,
            anchor: c.anchor,
          });
        }
        setPills(nextPills);

        // Compute crisp horizontal relation pill tags along highlighted edges in impact mode
        if (cur.viewMode === "dag" && cur.scene.activeEdges.length > 0) {
          const nodePos = new Map<string, { x: number; y: number }>();
          for (const item of nvlNodes) {
            if (typeof item.x === "number" && typeof item.y === "number") {
              nodePos.set(item.id, {
                x: (item.x - pan.x) * scale + w / 2,
                y: (item.y - pan.y) * scale + h / 2,
              });
            }
          }
          const byPair = new Map<string, typeof cur.scene.activeEdges>();
          for (const edge of cur.scene.activeEdges) {
            const pairKey = [edge.from, edge.to].sort().join("|");
            const arr = byPair.get(pairKey) ?? [];
            arr.push(edge);
            byPair.set(pairKey, arr);
          }
          const nextEdgePills: EdgePill[] = [];
          const placedEdgeBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
          const overlaps = (
            a: { x1: number; y1: number; x2: number; y2: number },
            b: { x1: number; y1: number; x2: number; y2: number },
          ) => !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);

          for (const edges of byPair.values()) {
            const p1 = nodePos.get(edges[0].from);
            const p2 = nodePos.get(edges[0].to);
            if (!p1 || !p2) continue;
            const mx = (p1.x + p2.x) / 2;
            const my = (p1.y + p2.y) / 2;
            // Deduplicate identical labels (e.g. parallel edges with same relation)
            const seenLabels = new Set<string>();
            const unique = edges.filter((e) => {
              if (seenLabels.has(e.label)) return false;
              seenLabels.add(e.label);
              return true;
            });
            unique.forEach((edge, idx) => {
              const estW = Math.max(46, edge.label.length * 5.2 + 12);
              const estH = 14;
              let py = my + (idx - (unique.length - 1) / 2) * 18;
              // Nudge cleanly vertically if colliding with another edge pill or node circle
              for (const dy of [0, 18, -18, 34, -34]) {
                const candidateY = py + dy;
                const box = {
                  x1: mx - estW / 2 - 2,
                  y1: candidateY - estH / 2 - 2,
                  x2: mx + estW / 2 + 2,
                  y2: candidateY + estH / 2 + 2,
                };
                const hitsEdge = placedEdgeBoxes.some((b) => overlaps(box, b));
                const hitsNode = nodeCircleBoxes.some((b) => overlaps(box, b));
                if (!hitsEdge && !hitsNode) {
                  py = candidateY;
                  placedEdgeBoxes.push(box);
                  break;
                }
              }
              nextEdgePills.push({
                id: edge.id,
                x: mx,
                y: py,
                text: edge.label,
                color: edge.color,
              });
            });
          }
          setEdgePills(nextEdgePills);
        } else {
          setEdgePills((prev) => (prev.length === 0 ? prev : []));
        }
      } catch {
        // Ignore while tearing down.
      }
    });
  }, []);

  // In-place Neo4j Browser highlight via updateElementsInGraph (zero re-layout / zero remount):
  // Handles (1) disruption impact highlight, (2) 1-hop node neighbor highlight, and (3) normal network.
  // Never pass `size` here: NVL's d3ForceLayout treats any update containing `size` as a full
  // simulation reheat (alpha = 1), causing the whole graph to jump/rotate!
  useEffect(() => {
    const nvl = nvlRef.current;
    if (!nvl) return;
    const highlightKey = `${viewMode}|${focusedNodeId ?? ""}|${selectedEvent?.eventId ?? ""}|${selectedTargetId ?? ""}|${kindFilter}|${scene.activeNodeIds.length}|${scene.nodes.length}|${scene.rels.length}`;
    if (lastHighlightKeyRef.current === "") {
      // Initial mount already renders scene.nodes / scene.rels directly; skip redundant update.
      lastHighlightKeyRef.current = highlightKey;
      return;
    }
    if (lastHighlightKeyRef.current === highlightKey) return;
    lastHighlightKeyRef.current = highlightKey;
    try {
      if (viewMode === "dag" || !focusedNodeId) {
        nvl.updateElementsInGraph(
          scene.nodes.map((n) => ({
            id: n.id,
            color: n.color,
            overlayIcon: n.overlayIcon,
            disabled: n.disabled,
            selected: n.selected,
          })),
          scene.rels.map((r) => ({
            id: r.id,
            color: r.color,
            width: r.width,
            captions: r.captions,
          })),
        );
        syncLabels();
        return;
      }

      const neighborIds = adjacency.neighbors.get(focusedNodeId) ?? new Set<string>();
      const connectedRelIds = adjacency.relsByNode.get(focusedNodeId) ?? new Set<string>();

      nvl.updateElementsInGraph(
        scene.nodes.map((n) => {
          const isFocus = n.id === focusedNodeId;
          const isNeighbor = neighborIds.has(n.id);
          const meta = scene.nodeMeta.get(n.id);
          if (isFocus || isNeighbor) {
            return {
              id: n.id,
              color:
                meta?.accent ??
                (meta ? (b1EntityStyles[meta.kind] ?? b1EntityStyles.Unknown).color : n.color),
              overlayIcon: meta
                ? { url: whiteEntityIconUrl(meta.kind), size: 0.56, position: [0, 0] }
                : n.overlayIcon,
              disabled: false,
              selected: isFocus,
            };
          }
          return {
            id: n.id,
            color: "#CBD5E1",
            overlayIcon: undefined,
            disabled: true,
            selected: false,
          };
        }),
        scene.rels.map((r) => {
          const isConnected = connectedRelIds.has(r.id);
          const edgeMeta = scene.edgeMeta.get(r.id);
          if (isConnected) {
            return {
              id: r.id,
              color: (edgeMeta && EDGE_COLOR_BY_TYPE[edgeMeta.label]) || "#1D4ED8",
              width: 2.5,
              captions: edgeMeta ? [{ value: edgeMeta.label }] : [],
            };
          }
          return {
            id: r.id,
            color: "#E2E8F0",
            width: 0.9,
            captions: [],
          };
        }),
      );
      syncLabels();
    } catch {
      // Safe guard if NVL is tearing down.
    }
  }, [focusedNodeId, viewMode, selectedEvent?.eventId, selectedTargetId, kindFilter, scene, adjacency, syncLabels]);

  // Keep label pills updated on mode/selection/filter changes
  useEffect(() => {
    syncLabels();
  }, [scene, viewMode, selectedTargetId, syncLabels]);

  // Seed deterministic radial positions when the merged graph grows, and gently pan/fit ONLY
  // if a newly selected disruption has highlighted nodes outside the current viewport.
  useEffect(() => {
    const nvl = nvlRef.current;
    if (!nvl) return;
    if (seedPositions.length > 0) {
      const missingNewNodes = seedPositions.some((p) => !networkPosRef.current.has(p.id));
      if (missingNewNodes || networkPosRef.current.size === 0) {
        try {
          nvl.setNodePositions(seedPositions, false);
          for (const p of seedPositions) networkPosRef.current.set(p.id, { x: p.x, y: p.y });
          const targetIds =
            focusClusterIdsRef.current.length > 0
              ? focusClusterIdsRef.current
              : merged.nodes.map((n) => n.id);
          nvl.fit(targetIds, { animated: false, maxZoom: 0.95, minZoom: 0.2 });
          requestAnimationFrame(() => syncLabels());
        } catch {
          // Safe guard during teardown.
        }
      }
    }
  }, [seedPositions, merged.nodes, syncLabels]);

  useEffect(() => {
    if (viewMode !== "dag" || !selectedEvent || scene.activeNodeIds.length === 0) return;
    const frameKey = `${selectedEvent.eventId}:${scene.activeNodeIds.length}`;
    if (lastFramedImpactKeyRef.current === frameKey) return;
    lastFramedImpactKeyRef.current = frameKey;

    const nvl = nvlRef.current;
    const host = hostRef.current;
    if (!nvl || !host) return;
    try {
      const scale = nvl.getScale();
      const pan = nvl.getPan();
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      const activeSet = new Set(scene.activeNodeIds);
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let outOfView = false;
      for (const item of nvl.getNodes()) {
        if (!activeSet.has(item.id) || typeof item.x !== "number" || typeof item.y !== "number") continue;
        minX = Math.min(minX, item.x);
        maxX = Math.max(maxX, item.x);
        minY = Math.min(minY, item.y);
        maxY = Math.max(maxY, item.y);
        const sx = (item.x - pan.x) * scale + w / 2;
        const sy = (item.y - pan.y) * scale + h / 2;
        // Leave generous margins for top filter chips (~68px) and bottom legend + subtag (~92px)
        if (sx < 64 || sx > w - 64 || sy < 68 || sy > h - 92) {
          outOfView = true;
        }
      }
      if (outOfView && Number.isFinite(minX)) {
        const usableW = Math.max(200, w - 180);
        const usableH = Math.max(130, h - 165);
        const worldW = Math.max(120, maxX - minX);
        const worldH = Math.max(120, maxY - minY);
        const nextZoom = Math.max(0.22, Math.min(0.62, Math.min(usableW / worldW, usableH / worldH)));
        // Shift slightly upward in screen space so labels sit centered between filter bar and legend bar
        const screenOffsetY = 12;
        const nextPanX = (minX + maxX) / 2;
        const nextPanY = (minY + maxY) / 2 + screenOffsetY / nextZoom;
        nvl.setZoom(nextZoom);
        nvl.setPan(nextPanX, nextPanY);
      }
      requestAnimationFrame(() => syncLabels());
    } catch {
      // Safe guard.
    }
  }, [viewMode, selectedEvent, scene.activeNodeIds, syncLabels]);

  useEffect(() => {
    return () => {
      if (labelRafRef.current !== undefined) {
        cancelAnimationFrame(labelRafRef.current);
        labelRafRef.current = undefined;
      }
    };
  }, []);

  const nvlOptions = useMemo<NvlOptions>(
    () => ({
      renderer: "canvas",
      // Use deterministic radial positions with "free" layout so every reload lands instantaneously
      // on the exact calm, centered Semiconductors ring — zero colliding/flying apart, and dragging
      // activates classic NVL d3Force physics.
      layout: "free",
      layoutOptions: undefined,
      minZoom: 0.15,
      maxZoom: 3,
      allowDynamicMinZoom: false,
      initialZoom: 0.72,
      disableTelemetry: true,
      disableWebWorkers: true,
      disableAria: true,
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
    [],
  );

  const nvlCallbacks = useMemo(
    () => ({
      onLayoutDone: () => {
        const nvl = nvlRef.current;
        if (!nvl) return;
        const key = `${merged.nodes.length}:${merged.edges.length}`;
        if (autoFittedKeyRef.current !== key) {
          autoFittedKeyRef.current = key;
          const allSaved =
            seedPositions.length > 0 &&
            networkPosRef.current.size === seedPositions.length &&
            seedPositions.every((p) => networkPosRef.current.has(p.id));
          if (!allSaved && seedPositions.length > 0) {
            networkPosRef.current.clear();
            for (const p of seedPositions) networkPosRef.current.set(p.id, { x: p.x, y: p.y });
            try {
              nvl.setNodePositions(seedPositions, false);
            } catch {
              // Safe guard.
            }
          }
          try {
            const targetIds =
              focusClusterIdsRef.current.length > 0
                ? focusClusterIdsRef.current
                : merged.nodes.map((n) => n.id);
            nvl.fit(targetIds, { animated: false, maxZoom: 0.95, minZoom: 0.2 });
          } catch {
            // Safe guard.
          }
        }
        syncLabels();
      },
      onLayoutStep: () => {
        syncLabels();
      },
    }),
    [merged.nodes, merged.edges.length, seedPositions, syncLabels],
  );

  const mouseEventCallbacks = useMemo(
    () => ({
      onNodeClick: (node: NvlNode) => {
        const meta = latestRef.current.scene.nodeMeta.get(node.id);
        if (!meta) return;
        if (meta.kind === "Event" && meta.entityId) {
          onSelectEventRef.current(meta.entityId);
          return;
        }
        if (latestRef.current.viewMode === "dag") {
          if (meta.activeInDag && meta.kind === "Company" && meta.entityId) {
            onSelectCompanyRef.current(meta.entityId, meta.pathId);
            return;
          }
          // Clicking an unaffected node leaves impact highlight and inspects its 1-hop neighborhood
          onClearImpactRef.current?.();
          setFocusedNodeId(node.id);
          return;
        }
        setFocusedNodeId((prev) => (prev === node.id ? null : node.id));
      },
      onCanvasClick: () => {
        setTooltip(null);
        setFocusedNodeId(null);
        if (latestRef.current.viewMode === "dag") {
          onClearImpactRef.current?.();
        }
      },
      onHover: (
        element: NvlNode | NvlRelationship | undefined,
        _hit: unknown,
        event: MouseEvent,
      ) => {
        const nextId = element?.id ?? null;
        if (hoveredIdRef.current === nextId) return;
        hoveredIdRef.current = nextId;
        if (hostRef.current) {
          hostRef.current.style.cursor = element ? "pointer" : "";
        }
        if (!element) {
          setTooltip(null);
          return;
        }
        const rect = shellRef.current?.getBoundingClientRect();
        const x = rect ? Math.min(Math.max(10, event.clientX - rect.left + 12), Math.max(10, rect.width - 230)) : 12;
        const y = rect ? Math.min(Math.max(10, event.clientY - rect.top + 12), Math.max(10, rect.height - 70)) : 12;
        const nodeMeta = latestRef.current.scene.nodeMeta.get(element.id);
        if (nodeMeta) {
          setTooltip({ label: nodeMeta.label, sublabel: nodeMeta.sublabel, x, y });
          return;
        }
        const edgeMeta = latestRef.current.scene.edgeMeta.get(element.id);
        if (edgeMeta) {
          setTooltip({ label: edgeMeta.label, sublabel: edgeMeta.sublabel, x, y });
        }
      },
      onPan: true,
      onZoom: true,
      onZoomAndPan: () => {
        syncLabels();
      },
      onDrag: true,
      onDragStart: () => {
        const nvl = nvlRef.current;
        if (!nvl || d3ForceActivatedRef.current) return;
        d3ForceActivatedRef.current = true;
        try {
          // Activate classic NVL d3Force physics only once the user starts dragging
          // so initial reload stays calm in the exact radial Semiconductors ring.
          nvl.setLayout("d3Force");
        } catch {
          // Safe guard.
        }
      },
      onDragEnd: () => {
        persistCurrentPositions();
        syncLabels();
      },
    }),
    [persistCurrentPositions, syncLabels],
  );

  function handleZoom(factor: number) {
    const nvl = nvlRef.current;
    if (!nvl) return;
    try {
      const pan = nvl.getPan();
      const next = Math.max(0.15, Math.min(3, nvl.getScale() * factor));
      nvl.setZoom(next);
      nvl.setPan(pan.x, pan.y);
      requestAnimationFrame(() => syncLabels());
    } catch {
      // Safe guard.
    }
  }

  function handleFit() {
    const nvl = nvlRef.current;
    if (!nvl) return;
    try {
      if (viewMode === "dag" && scene.activeNodeIds.length > 0) {
        nvl.fit(scene.activeNodeIds, { animated: true, maxZoom: 0.85, minZoom: 0.2 });
        window.setTimeout(() => syncLabels(), 200);
        window.setTimeout(() => syncLabels(), 400);
      } else {
        const targetIds =
          focusClusterIdsRef.current.length > 0
            ? focusClusterIdsRef.current
            : scene.nodes.map((n) => n.id);
        nvl.fit(targetIds, { animated: false, maxZoom: 0.95, minZoom: 0.2 });
      }
      requestAnimationFrame(() => syncLabels());
    } catch {
      // Safe guard.
    }
  }

  const dagHasNoTargets =
    viewMode === "dag" &&
    !impactPending &&
    !impactError &&
    selectedEvent &&
    impact !== null &&
    impact.targets.length === 0;

  return (
    <div ref={shellRef} className="ov-cy-shell lv2-cy-shell" data-renderer="nvl">
      <div className="ov-cy-filters" role="group" aria-label="Filter graph entities" style={{ zIndex: 20 }}>
        {(["All", ...merged.presentKinds] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className="ov-cy-chip"
            aria-pressed={viewMode === "network" && kindFilter === kind}
            onClick={() => {
              if (viewMode === "dag") onClearImpact?.();
              setKindFilter(kind);
            }}
          >
            {kind}
          </button>
        ))}
      </div>

      {viewMode === "dag" && selectedEvent ? (
        <button
          type="button"
          onClick={() => onClearImpact?.()}
          style={{
            position: "absolute",
            bottom: 44,
            right: 12,
            zIndex: 25,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "4px 10px",
            borderRadius: 999,
            border: "1px solid #fecdd3",
            background: "#fff1f2",
            color: "#be123c",
            fontSize: 11.5,
            fontWeight: 600,
            cursor: "pointer",
            boxShadow: "0 2px 6px rgba(190,18,60,0.14)",
          }}
          aria-label="Clear disruption impact highlight"
        >
          <span>
            {formatEventType(selectedEvent.eventType)} ·{" "}
            {impact ? `${scene.impactedCount} impacted` : "highlighting…"}
          </span>
          <span aria-hidden="true">×</span>
        </button>
      ) : focusedNodeId ? (
        <button
          type="button"
          onClick={() => setFocusedNodeId(null)}
          style={{
            position: "absolute",
            bottom: 44,
            right: 12,
            zIndex: 25,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "4px 10px",
            borderRadius: 999,
            border: "1px solid #bfdbfe",
            background: "#eff6ff",
            color: "#1d4ed8",
            fontSize: 11.5,
            fontWeight: 600,
            cursor: "pointer",
            boxShadow: "0 2px 6px rgba(29,78,216,0.12)",
          }}
          aria-label="Clear connected node highlight"
        >
          <span>
            {scene.nodeMeta.get(focusedNodeId)?.label ?? focusedNodeId} ·{" "}
            {adjacency.neighbors.get(focusedNodeId)?.size ?? 0} connected
          </span>
          <span aria-hidden="true">×</span>
        </button>
      ) : null}

      <div
        ref={hostRef}
        className="ov-cy-canvas"
        role="img"
        aria-label={
          viewMode === "dag"
            ? "Disruption impact highlighted on the Neo4j NVL supply chain network"
            : "Interactive multi-tier Neo4j NVL live supply chain knowledge graph"
        }
        style={{ position: "relative" }}
      >
        <InteractiveNvlWrapper
          key={merged.nodes.length}
          ref={nvlRef}
          nodes={scene.nodes}
          rels={scene.rels}
          positions={stablePositions}
          nvlOptions={nvlOptions}
          nvlCallbacks={nvlCallbacks}
          mouseEventCallbacks={mouseEventCallbacks}
          interactionOptions={NVL_INTERACTION_OPTIONS}
          style={NVL_STYLE}
        />

        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 9,
            pointerEvents: "none",
            overflow: "hidden",
          }}
        >
          {edgePills.map((ep) => (
            <div
              key={ep.id}
              style={{
                position: "absolute",
                left: ep.x,
                top: ep.y,
                transform: "translate(-50%, -50%)",
                fontSize: 8,
                fontWeight: 700,
                letterSpacing: "0.02em",
                lineHeight: 1.15,
                color: ep.color,
                background: "rgba(255,255,255,0.95)",
                border: `1px solid ${ep.color}4D`,
                borderRadius: 999,
                padding: "1px 5px",
                whiteSpace: "nowrap",
                boxShadow: "0 1px 2px rgba(15,23,42,0.06)",
              }}
            >
              {ep.text}
            </div>
          ))}
        </div>

        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 10,
            pointerEvents: "none",
            overflow: "hidden",
          }}
        >
          {pills.map((pill) => (
            <div
              key={pill.id}
              style={{
                position: "absolute",
                left: pill.x,
                top: pill.y,
                transform:
                  pill.anchor === "right"
                    ? `translate(0, -50%) scale(${pill.scale.toFixed(3)})`
                    : `translate(-50%, 0) scale(${pill.scale.toFixed(3)})`,
                transformOrigin: pill.anchor === "right" ? "left center" : "top center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                fontSize: pill.isFocus ? 10 : pill.active ? 9.5 : 9,
                fontWeight: pill.isFocus ? 600 : pill.active ? 600 : 500,
                lineHeight: 1.15,
                color: pill.isFocus ? "#1d4ed8" : "#0f172a",
                background: pill.isFocus ? "#eff6ff" : "rgba(255,255,255,0.92)",
                border: pill.isFocus
                  ? "1px solid #93c5fd"
                  : pill.accent
                    ? `1px solid ${pill.accent}40`
                    : "1px solid rgba(15,23,42,0.10)",
                borderRadius: 3,
                padding: pill.isFocus ? "1px 5px" : "1px 4px",
                whiteSpace: "nowrap",
                boxShadow: pill.isFocus
                  ? "0 1px 3px rgba(37,99,235,0.12)"
                  : "0 1px 1px rgba(15,23,42,0.04)",
              }}
            >
              <span>{pill.text}</span>
              {pill.sub && (
                <small style={{ fontSize: 7.5, fontWeight: 500, color: "#64748b", marginTop: 0.5 }}>
                  {pill.sub}
                </small>
              )}
            </div>
          ))}
        </div>
      </div>

      {tooltip && (
        <div
          style={{
            position: "absolute",
            left: tooltip.x,
            top: tooltip.y,
            pointerEvents: "none",
            background: "rgba(255,255,255,0.96)",
            border: "1px solid #e2e8f0",
            borderRadius: 8,
            padding: "6px 10px",
            boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
            zIndex: 40,
            maxWidth: 220,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 600, color: "#0f172a" }}>{tooltip.label}</div>
          <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 2 }}>{tooltip.sublabel}</div>
        </div>
      )}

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

      <div className="ov-cy-zoom" style={{ zIndex: 20 }}>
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

      <div className="ov-cy-legend" aria-hidden="true" style={{ zIndex: 20 }}>
        {LEGEND_ENTRIES.map((entry) => (
          <span key={entry.label}>
            <i
              style={{
                background: entry.color,
                borderRadius: entry.diamond ? undefined : "50%",
                transform: entry.diamond ? "rotate(45deg)" : undefined,
              }}
            />{" "}
            {entry.label}
          </span>
        ))}
        <span style={{ color: "#1d4ed8", fontWeight: 600 }}>Neo4j NVL</span>
      </div>
    </div>
  );
}
