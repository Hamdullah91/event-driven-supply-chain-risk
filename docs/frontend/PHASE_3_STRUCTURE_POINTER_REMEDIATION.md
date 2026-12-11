# Structure relationship pointer selection

At 930 × 627, activating the TSMC → NVIDIA SUPPLIES label with Enter selected the correct relationship. A pointer click at the same label's center selected ASML → TSMC SUPPLIES. The browser hit test identified the ASML label at that point.

The renderer gives each native label button the correct edge callback. The layout offsets percentage-based midpoints independently for each unordered endpoint pair. It does not compare the resulting button rectangles across pairs or account for the canvas aspect ratio. The application's global button rule makes the label hitboxes at least 40 CSS pixels tall, even though their text line is 14 pixels tall. Buttons share a stacking level, so a later sibling intercepts pointer input in the overlap. The SVG edge layer already ignores pointer input. Keyboard activation addresses the focused button directly and therefore still selects the correct edge.

## Remediation

Place labels in CSS pixels using the measured graph surface and node bounds. Keep a label near its edge midpoint when there is space and use a dashed leader for displaced labels. If the canvas has no suitable slot, show the same native control below the graph with its source and target in the label. Resize and Inspector reflow can reposition a control without replacing its DOM node or changing its canonical relationship ID.

## Verification

- Live Neo4j backed the TSMC Structure view. Pointer selection of both TSMC–NVIDIA directions and ASML → TSMC resolved the expected canonical IDs at 930 × 627, 1280 × 800, and 1440 × 900. Enter selected the expected relationship at each size.
- Browser rectangle checks found no label-to-label or on-canvas label-to-node overlap at those sizes. Depth 2 exposed 42 relationship controls without overlapping hitboxes. Browser Back restored depth 1. Relationship filtering and top-level navigation cleared the incompatible Inspector. An overflow control remained clickable at 930 × 627 with the Inspector open.
- Frontend verification passed 52 Vitest tests and 33 Phase 2 integrity checks. ESLint and the production build passed. Vite reported its bundle-size warning.
- Live Structure uses a static SVG layout and exposes no graph-specific zoom or drag-to-pan controls.

## Acceptance notes

The running OpenAPI contract exposes company-scoped risk, history, blast radius, and exposure. It has no system-wide risk aggregate. Overview therefore shows N/A as specified in the Phase 3 contract audit.

Phase 2 treats Open Event as explicit workspace navigation and preserves Inspector context through its navigation snapshot. Its interaction audit does not specify a first-class Exposure Inspector. The Phase 3 route reconciler explicitly retains the selected exposure when its linked Event ID matches the destination Event. The earlier live check confirmed that the Event workspace used the canonical Event ID while the sidebar continued to display the Exposure ID.

Phase 3 runtime acceptance remains open. The grounded Intelligence flow and browser handling of a genuine risk.updated event are outstanding.
