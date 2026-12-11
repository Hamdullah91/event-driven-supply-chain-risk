import { describe, expect, it } from "vitest";
import type { GraphEdge } from "../../domain/types";
import { relationshipLabelPositions, RELATIONSHIP_LABEL_SIZE, STRUCTURE_RELATIONSHIP_TYPES } from "./networkLayout";

function edge(id: string, type: string, sourceId: string, targetId: string): GraphEdge {
  return {
    id,
    type,
    sourceId,
    targetId,
    directed: true,
    metadata: {},
  };
}

describe("live network relationship layout", () => {
  const edges = [
    edge("a-supplies-b", "SUPPLIES", "a", "b"),
    edge("b-depends-a", "DEPENDS_ON", "b", "a"),
    edge("c-supplies-a", "SUPPLIES", "c", "a"),
  ];
  const positions = new Map([
    ["a", { x: 50, y: 50 }],
    ["b", { x: 80, y: 47 }],
    ["c", { x: 80, y: 54 }],
  ]);
  const nodeSizes = new Map([...positions.keys()].map((id) => [id, { width: 92, height: 85 }]));

  it.each([520, 790, 1100])("keeps reciprocal and adjacent hitboxes clear at canvas width %i", (width) => {
    const surface = { width, height: 390 };
    const labels = relationshipLabelPositions(edges, positions, surface, nodeSizes);
    expect([...labels.keys()]).toEqual(edges.map(({ id }) => id));
    expect(relationshipLabelPositions([...edges].reverse(), positions, surface, nodeSizes)).toEqual(labels);

    const { width: labelWidth, height: labelHeight } = RELATIONSHIP_LABEL_SIZE;
    const centers = [...labels.values()].map(({ center }) => center);
    centers.forEach((center, index) => {
      expect(center.x - labelWidth / 2).toBeGreaterThan(0);
      expect(center.x + labelWidth / 2).toBeLessThan(width);
      expect(center.y - labelHeight / 2).toBeGreaterThan(0);
      expect(center.y + labelHeight / 2).toBeLessThan(surface.height);
      for (const other of centers.slice(index + 1)) {
        expect(Math.abs(center.x - other.x) >= labelWidth || Math.abs(center.y - other.y) >= labelHeight).toBe(true);
      }
      for (const [id, point] of positions) {
        const node = nodeSizes.get(id)!;
        const horizontalDistance = Math.abs(center.x - point.x * width / 100);
        const verticalDistance = Math.abs(center.y - point.y * surface.height / 100);
        expect(horizontalDistance >= (labelWidth + node.width) / 2
          || verticalDistance >= (labelHeight + node.height) / 2).toBe(true);
      }
    });
  });

  it("leaves labels that cannot fit for the outside-canvas controls", () => {
    expect(relationshipLabelPositions(edges, positions, { width: 80, height: 390 }, nodeSizes).size).toBe(0);
  });

  it("keeps the full backend relationship vocabulary filterable", () => {
    expect(STRUCTURE_RELATIONSHIP_TYPES).toEqual([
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
    ]);
  });
});
