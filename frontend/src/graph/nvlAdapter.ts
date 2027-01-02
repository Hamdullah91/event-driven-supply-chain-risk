import type { Node as NvlNode, Relationship as NvlRelationship, StyledCaption } from "@neo4j-nvl/base";
import type { EntityType, GraphEdge, GraphNode } from "../domain/types";
import { edgeRendererId, nodeRendererId, type GraphProjection, type VisibleStructure } from "./structureProjection";

export type GraphViewMode = "structure" | "impact";

export type EntityVisualStyle = {
  color: string;
  softBg: string;
  symbol: string;
  label: string;
  svgPath: string;
};

/**
 * Approved Precision Light B1 entity palette inspired by Neo4j Browser / Bloom.
 * Colors represent entity type identity only — never risk severity.
 */
export const b1EntityStyles: Record<EntityType, EntityVisualStyle> = {
  Company: {
    color: "#2563EB",
    softBg: "#EFF6FF",
    symbol: "●",
    label: "Company",
    svgPath: '<rect x="5" y="4" width="14" height="16" rx="1.5" fill="none" stroke="#000" stroke-width="2"/><path d="M9 8h2M13 8h2M9 12h2M13 12h2M10 20v-4h4v4" stroke="#000" stroke-width="1.8" stroke-linecap="round"/>',
  },
  Facility: {
    color: "#0D9488",
    softBg: "#F0FDFA",
    symbol: "■",
    label: "Facility",
    svgPath: '<path d="M3 20V10l6 4v-4l6 4V6l6 4v10H3z" fill="none" stroke="#000" stroke-width="2" stroke-linejoin="round"/>',
  },
  Material: {
    color: "#CA8A04",
    softBg: "#FEFCE8",
    symbol: "◆",
    label: "Material",
    svgPath: '<polygon points="12 3 21 9 12 21 3 9" fill="none" stroke="#000" stroke-width="2" stroke-linejoin="round"/>',
  },
  Product: {
    color: "#4F46E5",
    softBg: "#EEF2FF",
    symbol: "▰",
    label: "Product",
    svgPath: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" fill="none" stroke="#000" stroke-width="2" stroke-linejoin="round"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" stroke="#000" stroke-width="1.7"/>',
  },
  Technology: {
    color: "#7C3AED",
    softBg: "#F5F3FF",
    symbol: "⬡",
    label: "Technology",
    svgPath: '<rect x="7" y="7" width="10" height="10" rx="1.5" fill="none" stroke="#000" stroke-width="2"/><path d="M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4" stroke="#000" stroke-width="1.8" stroke-linecap="round"/>',
  },
  Industry: {
    color: "#0891B2",
    softBg: "#ECFEFF",
    symbol: "○",
    label: "Industry",
    svgPath: '<circle cx="12" cy="12" r="8" fill="none" stroke="#000" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="none" stroke="#000" stroke-width="2"/>',
  },
  Country: {
    color: "#475569",
    softBg: "#F1F5F9",
    symbol: "⬢",
    label: "Country",
    svgPath: '<circle cx="12" cy="12" r="9" fill="none" stroke="#000" stroke-width="2"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" fill="none" stroke="#000" stroke-width="1.6"/>',
  },
  Location: {
    color: "#64748B",
    softBg: "#F8FAFC",
    symbol: "◇",
    label: "Location",
    svgPath: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" fill="none" stroke="#000" stroke-width="2"/><circle cx="12" cy="10" r="2.5" fill="none" stroke="#000" stroke-width="2"/>',
  },
  Event: {
    color: "#9333EA",
    softBg: "#FAF5FF",
    symbol: "▲",
    label: "Event",
    svgPath: '<path d="M12 4l9 16H3L12 4z" fill="none" stroke="#000" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v4M12 17h.01" stroke="#000" stroke-width="2" stroke-linecap="round"/>',
  },
  Unknown: {
    color: "#64748B",
    softBg: "#F1F5F9",
    symbol: "□",
    label: "Unknown",
    svgPath: '<rect x="5" y="5" width="14" height="14" rx="2" fill="none" stroke="#000" stroke-width="2"/>',
  },
};

export const b1ImpactColors: Record<string, string> = {
  CRITICAL: "#DC2626",
  HIGH: "#EA580C",
  MEDIUM: "#CA8A04",
  LOW: "#16A34A",
  NONE: "#64748B",
  UNKNOWN: "#64748B",
  TRANSMISSION: "#2563EB",
};

const b1EdgeColors: Record<string, { color: string; lineStyle?: "solid" | "dashed" }> = {
  SUPPLIES: { color: "#2563EB", lineStyle: "solid" },
  DEPENDS_ON: { color: "#6366F1", lineStyle: "dashed" },
  USES: { color: "#B45309", lineStyle: "solid" },
  PRODUCES: { color: "#0D9488", lineStyle: "solid" },
  OPERATES: { color: "#0F766E", lineStyle: "solid" },
  LOCATED_IN: { color: "#64748B", lineStyle: "dashed" },
  OPERATES_IN: { color: "#64748B", lineStyle: "dashed" },
  IN_INDUSTRY: { color: "#0891B2", lineStyle: "dashed" },
  AFFECTS: { color: "#9333EA", lineStyle: "dashed" },
  OCCURS_AT: { color: "#9333EA", lineStyle: "dashed" },
};

const iconUrlCache = new Map<EntityType, string>();

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return 0.5;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(parseInt(clean.slice(0, 2), 16));
  const g = toLinear(parseInt(clean.slice(2, 4), 16));
  const b = toLinear(parseInt(clean.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Generates a small, square, monochrome SVG data URL for NVL node icons.
 * NVL auto-inverts icons on dark fills (relative luminance < 0.17, e.g. Company blue),
 * so pass #000 there (renders white) and #FFFFFF on lighter fills (stays white).
 */
export function entityIconUrl(entityType: EntityType): string {
  const cached = iconUrlCache.get(entityType);
  if (cached) return cached;
  const style = b1EntityStyles[entityType] ?? b1EntityStyles.Unknown;
  const strokeColor = relativeLuminance(style.color) < 0.17 ? "#000" : "#FFFFFF";
  const path = style.svgPath.replaceAll("#000", strokeColor);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">${path}</svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  iconUrlCache.set(entityType, url);
  return url;
}

export function compactCaption(text: string, maxLen = 22): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1).trimEnd()}…`;
}

export type NvlNodeTooltipMeta = {
  rendererId: string;
  domainId: string;
  entityId: string;
  entityType: EntityType;
  label: string;
  fullLabel: string;
  isFocus: boolean;
  isDirect: boolean;
  impactHop?: number;
  impactLevel?: string;
  metric?: number | null;
};

export type NvlEdgeTooltipMeta = {
  rendererId: string;
  domainId: string;
  relationType: string;
  sourceId: string;
  targetId: string;
  sourceLabel: string;
  targetLabel: string;
  weight?: number | null;
  weightSource?: string | null;
  confidence?: number | null;
  evidenceAvailability?: string | null;
};

export type HopLaneSpec = {
  hop: number;
  label: string;
  sublabel: string;
  x: number;
  width: number;
};

export type NvlAdaptedGraph = {
  nodes: NvlNode[];
  rels: NvlRelationship[];
  positions: NvlNode[] | undefined;
  hopLanes: HopLaneSpec[];
  nodeMeta: Map<string, NvlNodeTooltipMeta>;
  edgeMeta: Map<string, NvlEdgeTooltipMeta>;
  showDenseHint: boolean;
};

export const IMPACT_LANE_SPACING = 280;
export const IMPACT_LANE_WIDTH = 220;
export const IMPACT_NODE_Y_SPACING = 132;
export const DENSE_LABEL_EDGE_THRESHOLD = 14;
export const OVERVIEW_LABEL_EDGE_THRESHOLD = 24;

function extractElementDataMap(projection: GraphProjection) {
  const map = new Map<string, Record<string, unknown>>();
  for (const el of projection.elements) {
    if (el.data?.id !== undefined) map.set(String(el.data.id), el.data as Record<string, unknown>);
  }
  return map;
}

/**
 * Computes deterministic left-to-right hierarchical hop lanes (H0 → H1 → H2 → H3)
 * strictly from the validated backend hop assignments returned in the projection.
 * No relationships, scores, or intermediate hops are fabricated.
 */
export function computeImpactLaneLayout(
  visibleNodes: GraphNode[],
  dataMap: Map<string, Record<string, unknown>>,
): { positions: NvlNode[]; hopLanes: HopLaneSpec[] } {
  const byHop = new Map<number, { node: GraphNode; rid: string; metric: number }[]>();
  let maxHop = 0;

  for (const node of visibleNodes) {
    const rid = nodeRendererId(node.id);
    const data = dataMap.get(rid);
    const rawHop = typeof data?.impactHop === "number" && Number.isInteger(data.impactHop) ? data.impactHop : 0;
    const metric = typeof data?.metric === "number" && Number.isFinite(data.metric) ? data.metric : -1;
    maxHop = Math.max(maxHop, rawHop);
    const group = byHop.get(rawHop) ?? [];
    group.push({ node, rid, metric });
    byHop.set(rawHop, group);
  }

  // Always show at least H0..HmaxHop so the user sees the actual hop progression clearly.
  const laneCount = Math.max(maxHop + 1, 2);
  const centerOffset = ((laneCount - 1) * IMPACT_LANE_SPACING) / 2;
  const hopLanes: HopLaneSpec[] = [];
  const positions: NvlNode[] = [];

  for (let hop = 0; hop < laneCount; hop++) {
    const x = hop * IMPACT_LANE_SPACING - centerOffset;
    hopLanes.push({
      hop,
      label: `H${hop}`,
      sublabel: hop === 0 ? "Origin / Direct" : hop === 1 ? "1st Hop" : hop === 2 ? "2nd Hop" : "3rd Hop",
      x,
      width: IMPACT_LANE_WIDTH,
    });

    const group = (byHop.get(hop) ?? []).sort(
      (a, b) => b.metric - a.metric || a.node.label.localeCompare(b.node.label) || a.node.id.localeCompare(b.node.id),
    );
    const yStart = -((group.length - 1) * IMPACT_NODE_Y_SPACING) / 2;
    group.forEach((entry, index) => {
      positions.push({
        id: entry.rid,
        x,
        y: yStart + index * IMPACT_NODE_Y_SPACING,
        pinned: true,
      });
    });
  }

  return { positions, hopLanes };
}

/**
 * Computes deterministic spaced initial positions for Structure mode so NVL's
 * force-directed layout starts cleanly separated (avoiding overlapping tangles)
 * around the focal entity.
 */
export function computeStructureSeedPositions(
  projection: GraphProjection,
  visibleNodes: GraphNode[],
  visibleEdges: GraphEdge[],
): NvlNode[] {
  if (!visibleNodes.length) return [];
  const focusNode = visibleNodes.find((node) => nodeRendererId(node.id) === projection.focusId) ?? visibleNodes[0];
  const focusDomainId = focusNode.id;

  // BFS structural distance purely for initial seeding coordinates.
  const adjacency = new Map<string, Set<string>>();
  for (const node of visibleNodes) adjacency.set(node.id, new Set());
  for (const edge of visibleEdges) {
    adjacency.get(edge.sourceId)?.add(edge.targetId);
    adjacency.get(edge.targetId)?.add(edge.sourceId);
  }

  const dist = new Map<string, number>([[focusDomainId, 0]]);
  const queue = [focusDomainId];
  while (queue.length) {
    const cur = queue.shift()!;
    const d = dist.get(cur)!;
    for (const next of adjacency.get(cur) ?? []) {
      if (!dist.has(next)) {
        dist.set(next, d + 1);
        queue.push(next);
      }
    }
  }

  const byRing = new Map<number, GraphNode[]>();
  for (const node of visibleNodes) {
    const ring = dist.get(node.id) ?? 3;
    const list = byRing.get(ring) ?? [];
    list.push(node);
    byRing.set(ring, list);
  }

  const seeds: NvlNode[] = [];
  for (const [ring, list] of [...byRing.entries()].sort((a, b) => a[0] - b[0])) {
    list.sort((a, b) => a.entityType.localeCompare(b.entityType) || a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
    if (ring === 0 && list.length === 1) {
      seeds.push({ id: nodeRendererId(list[0].id), x: 0, y: 0 });
      continue;
    }
    const radius = ring === 0 ? 110 : Math.max(ring * 240, (list.length * 145) / (2 * Math.PI));
    list.forEach((node, index) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * index) / list.length;
      seeds.push({
        id: nodeRendererId(node.id),
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
      });
    });
  }
  return seeds;
}

/**
 * Pure adapter transforming our validated GraphProjection & VisibleStructure
 * into official @neo4j-nvl/base Node & Relationship records with B1 Light styling.
 */
export function adaptProjectionToNvl(options: {
  projection: GraphProjection;
  visible: VisibleStructure;
  mode: GraphViewMode;
  selectedRendererId: string | null;
  emphasisIds?: ReadonlySet<string>;
  hoveredRendererId?: string | null;
  compact?: boolean;
}): NvlAdaptedGraph {
  const { projection, visible, mode, selectedRendererId, emphasisIds, hoveredRendererId, compact = false } = options;
  const dataMap = extractElementDataMap(projection);
  const labelByDomainId = new Map<string, string>(visible.nodes.map((node) => [node.id, node.label]));

  // Compute direct neighborhood emphasis for single-node/edge selection when no explicit path emphasis is set.
  let activeSet: Set<string> | null = null;
  if (emphasisIds) {
    activeSet = new Set(emphasisIds);
  } else if (selectedRendererId && visible.ids.has(selectedRendererId)) {
    activeSet = new Set([selectedRendererId]);
    if (selectedRendererId.startsWith("node:")) {
      const targetDomainId = selectedRendererId.slice("node:".length);
      for (const edge of visible.edges) {
        if (edge.sourceId === targetDomainId || edge.targetId === targetDomainId) {
          activeSet.add(edgeRendererId(edge.id));
          activeSet.add(nodeRendererId(edge.sourceId));
          activeSet.add(nodeRendererId(edge.targetId));
        }
      }
    } else if (selectedRendererId.startsWith("edge:")) {
      const edgeId = selectedRendererId.slice("edge:".length);
      const match = visible.edges.find((edge) => edge.id === edgeId);
      if (match) {
        activeSet.add(nodeRendererId(match.sourceId));
        activeSet.add(nodeRendererId(match.targetId));
      }
    }
  }

  const nodeMeta = new Map<string, NvlNodeTooltipMeta>();
  const edgeMeta = new Map<string, NvlEdgeTooltipMeta>();

  const nodes: NvlNode[] = visible.nodes.map((node) => {
    const rid = nodeRendererId(node.id);
    const data = dataMap.get(rid) ?? {};
    const isFocus = rid === projection.focusId;
    const isSelected = rid === selectedRendererId;
    const isHovered = rid === hoveredRendererId;
    const isDirect = data.direct === "yes";
    const impactHop = typeof data.impactHop === "number" ? data.impactHop : undefined;
    const impactLevel = typeof data.impactLevel === "string" ? data.impactLevel : undefined;
    const metric = typeof data.metric === "number" ? data.metric : null;
    const isMuted = activeSet !== null && !activeSet.has(rid);

    const displayLabel = typeof data.label === "string" ? data.label : node.label;
    const fullLabel = typeof data.fullLabel === "string" ? data.fullLabel : node.label;
    const entityStyle = b1EntityStyles[node.entityType] ?? b1EntityStyles.Unknown;

    const color =
      mode === "impact" && impactLevel
        ? b1ImpactColors[impactLevel] ?? entityStyle.color
        : entityStyle.color;

    const size = compact
      ? isSelected || isDirect
        ? 28
        : 24
      : mode === "impact"
        ? isSelected
          ? 38
          : isDirect || isFocus
            ? 34
            : 30
        : isSelected
          ? 36
          : isFocus
            ? 36
            : node.entityType === "Company"
              ? 28
              : node.entityType === "Industry" || node.entityType === "Country"
                ? 25
                : 23;

    // NVL canvas renderer displays crisp entity icons inside circles.
    // Crisp, always-readable text labels (with hop/score pills) are rendered in the
    // synchronized B1 Light label overlay below each node so labels never overlap icons
    // or blow up / disappear across zoom levels.
    const captions: StyledCaption[] = [];

    nodeMeta.set(rid, {
      rendererId: rid,
      domainId: node.id,
      entityId: node.entityId,
      entityType: node.entityType,
      label: displayLabel,
      fullLabel,
      isFocus,
      isDirect,
      impactHop,
      impactLevel,
      metric,
    });

    return {
      id: rid,
      color,
      size,
      captionAlign: "bottom",
      captionSize: 0.9,
      captions,
      icon: entityIconUrl(node.entityType),
      selected: isSelected,
      hovered: isHovered,
      disabled: isMuted,
      ...(mode === "impact" ? { pinned: true } : {}),
    };
  });

  const edgeThreshold = compact ? OVERVIEW_LABEL_EDGE_THRESHOLD : DENSE_LABEL_EDGE_THRESHOLD;
  const showAllEdgeLabels = visible.edges.length <= edgeThreshold;
  const relatedEdgeCount = activeSet
    ? visible.edges.filter((edge) => activeSet!.has(edgeRendererId(edge.id))).length
    : 0;
  const showActiveEdgeLabels = Boolean(emphasisIds) || (relatedEdgeCount > 0 && relatedEdgeCount <= edgeThreshold);

  const rels: NvlRelationship[] = visible.edges.map((edge) => {
    const rid = edgeRendererId(edge.id);
    const data = dataMap.get(rid) ?? {};
    const isSelected = rid === selectedRendererId;
    const isHovered = rid === hoveredRendererId;
    const isActive = activeSet !== null && activeSet.has(rid);
    const isMuted = activeSet !== null && !isActive;

    const palette = b1EdgeColors[edge.type] ?? { color: "#64748B", lineStyle: "solid" as const };
    const isEmphasizedPath = Boolean(emphasisIds?.has(rid));
    const color = isSelected || isEmphasizedPath ? "#1D4ED8" : palette.color;
    const width = isSelected ? 3.5 : isEmphasizedPath ? 3 : mode === "impact" ? 2.6 : 2.0;
    const showCaption = showAllEdgeLabels || isSelected || isHovered || (isActive && showActiveEdgeLabels);
    const captionText =
      mode === "impact" && typeof edge.weight === "number"
        ? `${edge.type} (${edge.weight.toFixed(2)})`
        : edge.type;

    edgeMeta.set(rid, {
      rendererId: rid,
      domainId: edge.id,
      relationType: edge.type,
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      sourceLabel: labelByDomainId.get(edge.sourceId) ?? edge.sourceId,
      targetLabel: labelByDomainId.get(edge.targetId) ?? edge.targetId,
      weight: typeof data.weight === "number" ? data.weight : edge.weight ?? null,
      weightSource: typeof data.weightSource === "string" ? data.weightSource : edge.weightSource ?? null,
      confidence: typeof data.confidence === "number" ? data.confidence : edge.confidence ?? null,
      evidenceAvailability: edge.evidence?.availability ?? null,
    });

    return {
      id: rid,
      from: nodeRendererId(edge.sourceId),
      to: nodeRendererId(edge.targetId),
      type: edge.type,
      color,
      width,
      lineStyle: palette.lineStyle ?? "solid",
      caption: showCaption ? captionText : undefined,
      // NVL captionSize is a relative multiplier (default 1.0), NOT CSS pixels.
      captionSize: compact ? 1.2 : mode === "impact" ? 2.0 : 1.85,
      selected: isSelected,
      hovered: isHovered,
      disabled: isMuted,
    };
  });

  if (mode === "impact") {
    const { positions, hopLanes } = computeImpactLaneLayout(visible.nodes, dataMap);
    return {
      nodes,
      rels,
      positions,
      hopLanes,
      nodeMeta,
      edgeMeta,
      showDenseHint: false,
    };
  }

  return {
    nodes,
    rels,
    positions: computeStructureSeedPositions(projection, visible.nodes, visible.edges),
    hopLanes: [],
    nodeMeta,
    edgeMeta,
    showDenseHint: visible.edges.length > DENSE_LABEL_EDGE_THRESHOLD,
  };
}
