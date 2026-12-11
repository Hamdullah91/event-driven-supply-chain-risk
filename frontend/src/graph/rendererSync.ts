import type { Core, ElementDefinition, Layouts } from "cytoscape";
import type { GraphProjection } from "./structureProjection";

export type RendererState = {
  topologyKey: string | null;
  projection: GraphProjection | null;
  focusId: string | null;
  resetVersion: number;
  layoutCount: number;
  layout: Layouts | null;
};

export function newRendererState(): RendererState {
  return { topologyKey: null, projection: null, focusId: null, resetVersion: -1, layoutCount: 0, layout: null };
}

function visibleElements(cy: Core) { return cy.elements().filter(element => !element.hasClass("graph-hidden")); }

export function fitVisible(cy: Core, projection?: GraphProjection) {
  if (projection?.rings?.length) {
    const radius = Math.max(...projection.rings.map(ring => ring.radius)) + 85;
    const zoom = Math.max(cy.minZoom(), Math.min(cy.maxZoom(), Math.min(cy.width(), cy.height()) / (radius * 2)));
    cy.viewport({ zoom, pan: { x: cy.width() / 2, y: cy.height() / 2 } });
    return;
  }
  const visible = visibleElements(cy);
  if (visible.length) cy.fit(visible, 40);
}

export function centerFocus(cy: Core, focusId: string | null) {
  if (!focusId) return;
  const node = cy.getElementById(focusId);
  if (node.length && !node.hasClass("graph-hidden")) cy.center(node);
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
      // Nodes precede edges in the validated projection.
      for (const definition of projection.elements) {
        const current = cy.getElementById(String(definition.data.id));
        if (current.empty()) cy.add(dataCopy(definition));
        else current.data({ ...definition.data });
      }
    }
    cy.elements().removeClass("graph-focus graph-muted graph-emphasis graph-primary graph-labelled graph-hover");
    if (projection.focusId) cy.getElementById(projection.focusId).addClass("graph-focus");
    cy.elements().forEach(element => { element.toggleClass("graph-hidden", !visibleIds.has(element.id())); });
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
      state.layout.run();
      if (!projection.positions && previousFocus && !resetRequested && projection.focusId) {
        const currentFocus = cy.getElementById(projection.focusId).position();
        const dx = previousFocus.x - currentFocus.x, dy = previousFocus.y - currentFocus.y;
        cy.nodes().positions(node => ({ x: node.position().x + dx, y: node.position().y + dy }));
      }
      state.layoutCount++;
    }
    cy.batch(() => cy.elements().forEach(element => { element.toggleClass("graph-hidden", !visibleIds.has(element.id())); }));
    if (focusChanged || resetRequested) fitVisible(cy, projection);
    else cy.viewport(viewport);
    state.topologyKey = projection.topologyKey;
    state.focusId = projection.focusId;
    if (!stale) state.resetVersion = resetVersion;
  }

  state.projection = projection;
  cy.batch(() => {
    const visible = visibleElements(cy);
    if (visible.edges().length <= 14) visible.edges().addClass("graph-labelled");
    if (emphasisIds) {
      const related = visible.filter(element => emphasisIds.has(element.id()));
      visible.difference(related).addClass("graph-muted");
      related.addClass("graph-emphasis");
      if (selectedId && visibleIds.has(selectedId)) cy.getElementById(selectedId).addClass("graph-primary");
      return;
    }
    if (!selectedId || !visibleIds.has(selectedId)) return;
    const selected = cy.getElementById(selectedId);
    if (selected.empty()) return;
    const related = selected.nodes().length ? selected.closedNeighborhood() : selected.union(selected.edges().connectedNodes());
    visible.difference(related).addClass("graph-muted");
    related.intersection(visible).addClass("graph-emphasis");
    selected.addClass("graph-primary");
  });
}
