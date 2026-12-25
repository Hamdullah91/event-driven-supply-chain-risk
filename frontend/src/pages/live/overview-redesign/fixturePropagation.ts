import type { PreviewEvent, PreviewTarget } from "./overviewFixtures";

export const PREVIEW_NODE_CAP = 20;
export type FixtureSupplyEdge = { id: string; from: string; to: string; type: "SUPPLIES" };
const edgesByEvent: Record<string, readonly FixtureSupplyEdge[]> = {
  "fixture-outage": [
    { id: "fixture-supply-ab", from: "fixture-a", to: "fixture-b", type: "SUPPLIES" },
    { id: "fixture-supply-bc", from: "fixture-b", to: "fixture-c", type: "SUPPLIES" },
    { id: "fixture-supply-cd", from: "fixture-c", to: "fixture-d", type: "SUPPLIES" },
  ],
};

export function fixturePath(event: PreviewEvent, target: PreviewTarget) {
  const nodes = target.path.map(id => event.targets.find(node => node.id === id));
  const edges = target.path.slice(1).map((id, index) => (edgesByEvent[event.id] ?? [])
    .find(edge => edge.from === target.path[index] && edge.to === id && edge.type === "SUPPLIES"));
  const complete = target.path.length === target.hop + 1
    && target.path.at(-1) === target.id
    && new Set(target.path).size === target.path.length
    && nodes.every((node, index) => node?.hop === index)
    && edges.every(Boolean);
  return { nodes, edges, complete };
}

export function fixtureProjection(event: PreviewEvent | undefined) {
  if (!event) return { nodes: [] as PreviewTarget[], total: 0 };
  const ordered = [...event.targets].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const accepted = new Map<string, PreviewTarget>();
  for (const node of ordered.filter(node => node.hop === 0)) {
    if (accepted.size >= PREVIEW_NODE_CAP) break;
    accepted.set(node.id, node);
  }
  for (const target of ordered.filter(node => node.hop > 0)) {
    const path = fixturePath(event, target);
    if (!path.complete) continue;
    const nodes = path.nodes.filter((node): node is PreviewTarget => node !== undefined);
    if (accepted.size + nodes.filter(node => !accepted.has(node.id)).length > PREVIEW_NODE_CAP) continue;
    nodes.forEach(node => accepted.set(node.id, node));
  }
  return { nodes: [...accepted.values()], total: event.targets.length };
}
