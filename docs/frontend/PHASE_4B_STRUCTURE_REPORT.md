# Phase 4B — Production Structure renderer

Date: 2026-12-12 PKT. Owner authorized 4B only. Branch feat/frontend-phase4. 4A final documentation-head CI 48883639037 passed. Frozen main adb1a2c2cd8822c77a6292416d667cd94cfdda98 is not changed by this work.

## Requirement evidence

| ID | Implementation / verification | Status |
|---|---|---|
| 4B-01 | graph/structureProjection.ts, rendererSync.ts, rendererStyles.ts, useCytoscape.ts, GraphCanvas.tsx; lazy engine, batched changes, lifecycle cleanup, independent topology/selection/filter reconciliation; no backend calls in canvas handlers | Implemented; hosted checks pass |
| 4B-02 | pages/live/StructureWorkspace.tsx, LiveNetworkPage.tsx, query/hooks.ts; bounded company depth queries; same-focus placeholder marked stale; neutral/invalid/unsupported/empty states; built-in breadthfirst layout; no invented endpoint or fallback | Implemented; hosted checks pass |
| 4B-03 | graph/rendererStyles.ts; entity type shapes/colors, directional edges and type-specific treatments, parallel edges, selected neighborhood, legend and text alternatives | Implemented; local visual review pending |
| 4B-04 | GraphCanvas.tsx and LiveNetworkPage.tsx; pan/zoom controls, drag background, fit/center, reset, bounded depth expansion; no unsupported expand canvas | Implemented; hosted checks pass |
| 4B-05 | StructureWorkspace.tsx, LiveApp.tsx; exact canonical node and relationship identity, Inspector reconciliation, explicit navigation and clear | Implemented; hosted checks pass |
| 4B-06 | structureProjection.ts, StructureWorkspace.tsx, rendererSync.ts; visible/returned counts, filters, selection preservation during depth changes; invalidated primary cleared; no graph data mutation | Implemented; hosted checks pass |
| 4B-07 | GraphCanvas.tsx/CSS and StructureWorkspace.tsx/CSS; resize observer, controls, accessible lists, hover and full identity, narrow responsive behavior | Implemented; local visual review pending |
| 4B-08 | structureProjection.test.ts; existing semantic tests; phase4b-renderer.pw.mjs (hosted synthetic HTTP); phase4b-live.pw.mjs (actual local backend) | PARTIAL; live test, screenshots and timings pending |

## Dependency and design choices

- Exact Cytoscape 3.34.5, MIT, bundled declarations; hosted dependency preflight run 48884089132 succeeded. Manifest and lock pinned at 1003b9b4 from observed npm resolution; no extra transitive dependency. No layout extension; use built-in breadthfirst circular layout and preserve focus anchor on topology changes.
- Renderer is lazy-loaded. Live Structure SVG/HTML canvas retired; Phase 2 demo and current Impact remain as before. 4C will integrate the same engine with a separate Impact projection/layout; not started here.
- Only Company focus is supported by existing network API. Existing 500-path bound lacks completeness metadata; visible/returned counts and UI caveat describe this. Canonical edge IDs are snapshot-local when derived from Neo4j elementId. No database writes, risk algorithm changes, backend schema changes, or synthetic graph injected into live mode.
- Historical 4A browser benchmarks remain at their verified head; current test configuration excludes obsolete 4A canvas tests rather than presenting those as current renderer coverage.
- No separate hierarchy layout or Expand Canvas (optional). Exact edge IDs also in accessible lists for parallel relationships.

## Hosted verification

Code head b6b1c9557ea3912d0871d11ebdfd7a6bc2b44bc8. Run 48887381959 frontend job 150344657045 success. npm ci, lint, 33 integrity checks, 60 Vitest tests/15 files (six new tests), production build, three actual Chromium browser tests using explicitly synthetic HTTP contracts passed (5.0s). Browser coverage includes pointer node and edge selection, keyboard exact parallel-edge selection, filters, viewport, resize, late same-focus depth response, navigation/search/reset, malformed/empty/sparse/unsupported states. Earlier TypeScript and browser selector/timing assertion failures were corrected before this green run; no failing tests waived. Backend job status checked separately at closure. Hosted browser is not proof of real Neo4j acceptance.

Build output: initial JS 529.03 kB / 148.22 kB gzip vs 4A 513.16 / 143.37 (delta +15.87 / +4.85 kB); lazy Cytoscape chunk 435.52 / 138.03 kB gzip; CSS 116.53 / 16.43 vs 113.16 / 15.90. Existing large-chunk warning and vulnerability findings remain: 19 total (10 moderate, 6 high, 3 critical), 2 high production. Security gate and performance targets still open; no blanket upgrade or final release claim.

## Required local acceptance

Owner runs phase4b-live.pw.mjs once against existing healthy FastAPI/Neo4j, disabled poller, real Edge and live Vite. Test validates actual TSMC depths 1–3, NVIDIA and Samsung if present (otherwise ASML), returned graph counts/directions, canonical selections, expansion/reset/filters, pan/zoom/fit, Inspector/profile/history and invalid/unsupported states. Collect JSON timings and screenshots including 1024px Inspector state. Actual data, screenshots and performance remain unverified at this stage; no 4B completion claim until local evidence is reviewed and exact-head CI checked. No 4C started.
