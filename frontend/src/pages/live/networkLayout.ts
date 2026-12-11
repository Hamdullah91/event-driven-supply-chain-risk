import type { GraphEdge } from "../../domain/types";

export type NetworkPosition = { x: number; y: number };
type Size = { width: number; height: number };
type Bounds = NetworkPosition & Size;

export const STRUCTURE_RELATIONSHIP_TYPES = [
  "SUPPLIES",
  "DEPENDS_ON",
  "OPERATES",
  "OWNS",
  "USES",
  "PRODUCES",
  "LOCATED_IN",
  "OPERATES_IN",
  "AFFECTS",
  "OCCURS_AT",
] as const;

export const RELATIONSHIP_LABEL_SIZE = { width: 94, height: 40 };
const LABEL_GAP = 6;

function overlaps(first: Bounds, second: Bounds): boolean {
  return Math.abs(first.x - second.x) < (first.width + second.width) / 2 + LABEL_GAP
    && Math.abs(first.y - second.y) < (first.height + second.height) / 2 + LABEL_GAP;
}

function distanceSquared(first: NetworkPosition, second: NetworkPosition): number {
  return (first.x - second.x) ** 2 + (first.y - second.y) ** 2;
}

export function relationshipLabelPositions(
  edges: GraphEdge[],
  positions: Map<string, NetworkPosition>,
  surface: Size,
  nodeSizes: Map<string, Size>,
): Map<string, { center: NetworkPosition; midpoint: NetworkPosition }> {
  const { width, height } = RELATIONSHIP_LABEL_SIZE;
  const toPixels = ({ x, y }: NetworkPosition) => ({ x: x * surface.width / 100, y: y * surface.height / 100 });
  const occupied: Bounds[] = [];
  for (const [id, position] of positions) {
    const size = nodeSizes.get(id);
    if (size) occupied.push({ ...toPixels(position), ...size });
  }

  const slots: NetworkPosition[] = [];
  for (let y = height / 2 + LABEL_GAP; y <= surface.height - height / 2 - LABEL_GAP; y += (height + LABEL_GAP) / 2) {
    for (let x = width / 2 + LABEL_GAP; x <= surface.width - width / 2 - LABEL_GAP; x += (width + LABEL_GAP) / 2) {
      slots.push({ x, y });
    }
  }

  // Place reciprocal and parallel relationships before single edges so dense
  // neighborhoods keep the labels most easily confused with each other together.
  const pairKey = ({ sourceId, targetId }: GraphEdge) => JSON.stringify([sourceId, targetId].sort());
  const pairCounts = new Map<string, number>();
  for (const edge of edges) {
    const key = pairKey(edge);
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
  }
  const orderedEdges = [...edges].sort((left, right) => (
    (pairCounts.get(pairKey(right)) ?? 0) - (pairCounts.get(pairKey(left)) ?? 0)
    || left.id.localeCompare(right.id)
  ));

  const result = new Map<string, { center: NetworkPosition; midpoint: NetworkPosition }>();
  for (const edge of orderedEdges) {
    const sourcePosition = positions.get(edge.sourceId);
    const targetPosition = positions.get(edge.targetId);
    if (!sourcePosition || !targetPosition) continue;

    const source = toPixels(sourcePosition);
    const target = toPixels(targetPosition);
    const midpoint = { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 };
    const fits = (point: NetworkPosition) => (
      point.x >= width / 2 + LABEL_GAP && point.x <= surface.width - width / 2 - LABEL_GAP
      && point.y >= height / 2 + LABEL_GAP && point.y <= surface.height - height / 2 - LABEL_GAP
      && !occupied.some((bounds) => overlaps({ ...point, width, height }, bounds))
    );

    // Keep the label on its edge where there is room. Search the whole surface
    // for the nearest free slot when this edge shares space with another object.
    const center = fits(midpoint) ? midpoint : slots.reduce<NetworkPosition | undefined>((nearest, slot) => (
      (!nearest || distanceSquared(slot, midpoint) < distanceSquared(nearest, midpoint)) && fits(slot)
        ? slot
        : nearest
    ), undefined);
    if (!center) continue;

    occupied.push({ ...center, width, height });
    result.set(edge.id, { center, midpoint });
  }

  return result;
}
