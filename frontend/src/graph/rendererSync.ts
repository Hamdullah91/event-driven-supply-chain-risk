import type { Core, CollectionReturnValue, ElementDefinition, Layouts } from "cytoscape";
import type { GraphProjection } from "./structureProjection";

export type RendererState = {
  topologyKey: string | null;
  projection: GraphProjection | null;
  focusId: string | null;
  resetVersion: number;
  layoutCount: number;
  layout: Layouts | null;
  layoutRunMs: number | null;
  visibleIds: ReadonlySet<string> | null;
};

export function newRendererState(): RendererState {
  return { topologyKey: null, projection: null, focusId: null, resetVersion: -1, layoutCount: 0, layout: null, layoutRunMs: null, visibleIds: null };
}

function visibleElements(cy: Core) { return cy.elements().filter(element => !element.hasClass("graph-hidden")); }

const MAX_AUTO_FIT_ZOOM = 0.88;

export function fitVisible(cy: Core, projection?: GraphProjection) {
  if (projection?.rings?.length) {
    const radius = Math.max(...projection.rings.map(ring => ring.radius)) + 85;
    const zoom = Math.max(cy.minZoom(), Math.min(cy.maxZoom(), MAX_AUTO_FIT_ZOOM, Math.min(cy.width(), cy.height()) / (radius * 2)));
    cy.viewport({ zoom, pan: { x: cy.width() / 2, y: cy.height() / 2 } });
    return;
  }
  const visible = visibleElements(cy);
  if (visible.length) {
    cy.fit(visible, 40);
    if (cy.zoom() > MAX_AUTO_FIT_ZOOM) {
      cy.zoom(MAX_AUTO_FIT_ZOOM);
      cy.center(visible);
    }
  }
}

export function centerFocus(cy: Core, focusId: string | null) {
  if (!focusId) return;
  const node = cy.getElementById(focusId);
  if (node.length && !node.hasClass("graph-hidden")) cy.center(node);
}

// Change only membership differences. Clearing/reapplying every class on
// every selection causes needless style invalidation on dense canvases.
function syncClass(cy: Core, name: string, desired: CollectionReturnValue) {
  const previous = cy.elements("." + name);
  previous.difference(desired).removeClass(name);
  desired.difference(previous).addClass(name);
}

function dataCopy(definition: ElementDefinition): ElementDefinition {
  return { group: definition.group, data: { ...definition.data } };
}

// A shared presentation lifecycle for live Structure now and Impact later.
// No API queries or state-store mutations occur in this module.
export function syncStructureRenderer(
  cy: Core, state: RendererState, projection: GraphProjection, visibleIds: ReadonlySet<string>,
  selectedId: string | null, resetVersion: number, stale: boolean, emphasisIds?: ReadonlySet<string>,
) {
  const topologyChanged = state.topologyKey !== projection.topologyKey;
  const focusChanged = state.focusId !== projection.focusId || state.topologyKey === null;
  const resetRequested = state.resetVersion !== resetVersion && !stale;
  const previousFocus = !focusChanged && state.focusId && cy.getElementById(state.focusId).length
    ? { ...cy.getElementById(state.focusId).position() } : null;
  const dataChanged = state.projection !== projection;

  cy.batch(() => {
    if (dataChanged) {
      const desired = new Map(projection.elements.map(element => [String(element.data.id), element]));
      cy.elements().forEach(element => {
        const next = desired.get(element.id());
        if (!next || (element.isEdge() && (element.data("source") !== next.data.source || element.data("target") !== next.data.target))) {
          element.remove();
        }
      });
      // Nodes precede edges in the validated projection. Insert the entire
      // missing collection once rather than repeatedly notifying the renderer.
      const additions: ElementDefinition[] = [];
      for (const definition of projection.elements) {
        const current = cy.getElementById(String(definition.data.id));
        if (current.empty()) additions.push(dataCopy(definition));
        else current.data({ ...definition.data });
      }
      if (additions.length) cy.add(additions);
    }
    syncClass(cy, "graph-focus", projection.focusId ? cy.getElementById(projection.focusId) : cy.collection());
    cy.elements(".graph-hover").removeClass("graph-hover");
    if (dataChanged || state.visibleIds !== visibleIds) {
      syncClass(cy, "graph-hidden", cy.elements().filter(element => !visibleIds.has(element.id())));
    }
  });

  if (topologyChanged || resetRequested) {
    state.layout?.stop();
    const viewport = { zoom: cy.zoom(), pan: { ...cy.pan() } };
    cy.elements().removeClass("graph-hidden");
    if (cy.nodes().length) {
      const focus = projection.focusId ? cy.getElementById(projection.focusId) : cy.collection();
      state.layout = projection.positions ? cy.layout({ name: "preset", positions: projection.positions, fit: false, animate: false }) : cy.layout({
        name: "breadthfirst", directed: false, circle: true, avoidOverlap: true,
        nodeDimensionsIncludeLabels: true, spacingFactor: 1.55, animate: false, fit: false,
        ...(focus.length ? { roots: focus } : {}),
      });
      const layoutStarted = performance.now();
      state.layout.run();
      state.layoutRunMs = performance.now() - layoutStarted;
      if (!projection.positions && previousFocus && !resetRequested && projection.focusId) {
        const currentFocus = cy.getElementById(projection.focusId).position();
        const dx = previousFocus.x - currentFocus.x, dy = previousFocus.y - currentFocus.y;
        cy.nodes().positions(node => ({ x: node.position().x + dx, y: node.position().y + dy }));
      }
      state.layoutCount++;
    }
    cy.batch(() => syncClass(cy, "graph-hidden", cy.elements().filter(element => !visibleIds.has(element.id()))));
    if (focusChanged || resetRequested) fitVisible(cy, projection);
    else cy.viewport(viewport);
    state.topologyKey = projection.topologyKey;
    state.focusId = projection.focusId;
    if (!stale) state.resetVersion = resetVersion;
  }

  state.projection = projection;
  state.visibleIds = visibleIds;
  cy.batch(() => {
    const visible = visibleElements(cy);
    const edges = visible.filter(element => element.isEdge());
    syncClass(cy, "graph-labelled", edges.length <= 14 ? edges : cy.collection());
    const selected = selectedId && visibleIds.has(selectedId) ? cy.getElementById(selectedId) : cy.collection();
    let related = cy.collection();
    if (emphasisIds) related = visible.filter(element => emphasisIds.has(element.id()));
    else if (selected.length) {
      related = (selected.nodes().length ? selected.closedNeighborhood() : selected.union(selected.edges().connectedNodes())).intersection(visible);
    }
    syncClass(cy, "graph-muted", emphasisIds || selected.length ? visible.difference(related) : cy.collection());
    syncClass(cy, "graph-emphasis", related);
    // Keep exact neighborhood/path membership, but avoid laying out hundreds
    // of automatic edge labels after selecting a high-degree node. Explicit
    // Agent/Impact path edges retain labels; hover/primary styling is separate.
    const relatedEdges = related.filter(element => element.isEdge());
    syncClass(cy, "graph-detail-labelled", emphasisIds || relatedEdges.length <= 14 ? relatedEdges : cy.collection());
    syncClass(cy, "graph-primary", selected);
  });
}
