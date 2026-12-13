import type { CytoscapeOptions } from "cytoscape";
import type { EntityType } from "../domain/types";

export const entityStyles = {
  Company: { shape: "ellipse", color: "#3B82F6", symbol: "●" },
  Facility: { shape: "rectangle", color: "#14B8A6", symbol: "■" },
  Material: { shape: "diamond", color: "#EAB308", symbol: "◆" },
  Product: { shape: "round-rectangle", color: "#818CF8", symbol: "▰" },
  Technology: { shape: "hexagon", color: "#A78BFA", symbol: "⬡" },
  Industry: { shape: "ellipse", color: "#22B8CF", symbol: "○" },
  Country: { shape: "hexagon", color: "#94A3B8", symbol: "⬢" },
  Location: { shape: "diamond", color: "#64748B", symbol: "◇" },
  Event: { shape: "triangle", color: "#C084FC", symbol: "▲" },
  Unknown: { shape: "round-rectangle", color: "#94A3B8", symbol: "□" },
} as const satisfies Record<EntityType, { shape: string; color: string; symbol: string }>;

const typedStyles = Object.entries(entityStyles).map(([type, style]) => ({
  selector: 'node[entityType = "' + type + '"]',
  style: { shape: style.shape, "border-color": style.color, "background-color": style.color,
    "background-opacity": type === "Industry" || type === "Location" || type === "Unknown" ? 0.12 : 0.35,
    "border-width": type === "Industry" || type === "Country" ? 3 : 2 },
}));

export const structureStyles: CytoscapeOptions["style"] = [
  { selector: "node", style: {
    shape: "round-rectangle", width: 42, height: 42, label: "data(label)",
    "text-valign": "bottom", "text-halign": "center", "text-margin-y": 7,
    color: "#F2F5F8", "font-size": 13, "font-family": "Inter, sans-serif",
    "text-wrap": "ellipsis", "text-max-width": "132px", "min-zoomed-font-size": 9,
    "text-outline-color": "#0B0F14", "text-outline-width": 2,
    "border-width": 2, "border-color": "#94A3B8", "background-color": "#64748B",
    "background-opacity": 0.3,
  } },
  ...typedStyles,
  { selector: "edge", style: {
    width: 1.6, "curve-style": "bezier", "control-point-step-size": 34,
    "line-color": "#75869B", "target-arrow-color": "#75869B", "target-arrow-shape": "triangle",
    "arrow-scale": 1.15, "font-family": "Inter, sans-serif", "font-size": 11, color: "#DDE5EF",
    "text-background-color": "#141B24", "text-background-opacity": 0.96,
    "text-background-padding": "3px", "text-rotation": "none", "min-zoomed-font-size": 9,
  } },
  { selector: 'edge[relationType = "SUPPLIES"]', style: { width: 2, "line-color": "#61A5FA", "target-arrow-color": "#61A5FA" } },
  { selector: 'edge[relationType = "DEPENDS_ON"]', style: { "line-style": "dashed", "line-color": "#9FA8D9", "target-arrow-color": "#9FA8D9" } },
  { selector: 'edge[relationType = "USES"], edge[relationType = "PRODUCES"]', style: { "line-color": "#B7A46D", "target-arrow-color": "#B7A46D" } },
  { selector: 'edge[relationType = "LOCATED_IN"], edge[relationType = "OPERATES_IN"]', style: { "line-color": "#64748B", "target-arrow-color": "#64748B", "line-style": "dotted" } },
  { selector: 'edge[relationType = "AFFECTS"], edge[relationType = "OCCURS_AT"]', style: { "line-color": "#C084FC", "target-arrow-color": "#C084FC", "line-style": "dashed" } },
  { selector: "node.graph-focus", style: { width: 56, height: 56, "border-width": 4 } },
  { selector: "edge.graph-labelled, edge.graph-detail-labelled, edge.graph-hover", style: { label: "data(relationType)" } },
  { selector: "node[impactHop]", style: { "font-size": 24, "text-max-width": "190px", "min-zoomed-font-size": 7, width: 52, height: 52 } },
  { selector: 'node[impactLevel = "TRANSMISSION"]', style: { "border-color": "#60A5FA", "background-color": "#60A5FA" } },
  { selector: 'node[impactLevel = "UNKNOWN"], node[impactLevel = "NONE"]', style: { "border-color": "#94A3B8", "background-color": "#94A3B8" } },
  { selector: 'node[impactLevel = "LOW"]', style: { "border-color": "#34D399", "background-color": "#34D399" } },
  { selector: 'node[impactLevel = "MEDIUM"]', style: { "border-color": "#EAB308", "background-color": "#EAB308" } },
  { selector: 'node[impactLevel = "HIGH"]', style: { "border-color": "#FB923C", "background-color": "#FB923C" } },
  { selector: 'node[impactLevel = "CRITICAL"]', style: { "border-color": "#F87171", "background-color": "#F87171" } },
  { selector: 'node[direct = "yes"]', style: { "border-width": 4, width: 52, height: 52 } },
  { selector: "node.graph-primary", style: { "border-color": "#F2F5F8", "border-width": 5, "z-index": 20 } },
  { selector: "edge.graph-primary", style: { width: 3.5, "line-color": "#22B8CF", "target-arrow-color": "#22B8CF", "z-index": 20, label: "data(relationType)" } },
  { selector: ".graph-muted", style: { opacity: 0.24 } },
  { selector: ".graph-hidden", style: { display: "none" } },
];
