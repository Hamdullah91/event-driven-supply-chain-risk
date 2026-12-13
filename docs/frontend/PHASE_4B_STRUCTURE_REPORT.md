# Phase 4B — Production Structure renderer

Date: 2026-12-12 PKT. Owner authorized 4B only. Branch feat/frontend-phase4. 4A final documentation-head CI 48883639037 passed. Frozen main adb1a2c2cd8822c77a6292416d667cd94cfdda98 is not changed by this work.

## Requirement evidence

| ID | Implementation / verification | Status |
|---|---|---|
| 4B-01 | graph/structureProjection.ts, rendererSync.ts, rendererStyles.ts, useCytoscape.ts, GraphCanvas.tsx; lazy engine, batched changes, lifecycle cleanup, independent topology/selection/filter reconciliation; no backend calls in canvas handlers | Complete — hosted and live acceptance |
| 4B-02 | pages/live/StructureWorkspace.tsx, LiveNetworkPage.tsx, query/hooks.ts; bounded company depth queries; same-focus placeholder marked stale; neutral/invalid/unsupported/empty states; built-in breadthfirst layout; no invented endpoint or fallback | Complete — hosted and live acceptance |
| 4B-03 | graph/rendererStyles.ts; entity type shapes/colors, directional edges and type-specific treatments, parallel edges, selected neighborhood, legend and text alternatives | Complete — visual review; density/viewport limitations recorded |
| 4B-04 | GraphCanvas.tsx and LiveNetworkPage.tsx; pan/zoom controls, drag background, fit/center, reset, bounded depth expansion; no unsupported expand canvas | Complete — hosted and live acceptance |
| 4B-05 | StructureWorkspace.tsx, LiveApp.tsx; exact canonical node and relationship identity, Inspector reconciliation, explicit navigation and clear | Complete — hosted and live acceptance |
| 4B-06 | structureProjection.ts, StructureWorkspace.tsx, rendererSync.ts; visible/returned counts, filters, selection preservation during depth changes; invalidated primary cleared; no graph data mutation | Complete — hosted and live acceptance |
| 4B-07 | GraphCanvas.tsx/CSS and StructureWorkspace.tsx/CSS; resize observer, controls, accessible lists, hover and full identity, narrow responsive behavior | Complete — visual review; density/viewport limitations recorded |
| 4B-08 | structureProjection.test.ts; existing semantic tests; phase4b-renderer.pw.mjs (hosted synthetic HTTP); phase4b-live.pw.mjs (actual local backend) | COMPLETE — actual live test passed; eight screenshots and JSON independently reviewed |

## Dependency and design choices

- Exact Cytoscape 3.34.5, MIT, bundled declarations; hosted dependency preflight run 48884089132 succeeded. Manifest and lock pinned at 1003b9b4 from observed npm resolution; no extra transitive dependency. No layout extension; use built-in breadthfirst circular layout and preserve focus anchor on topology changes.
- Renderer is lazy-loaded. Live Structure SVG/HTML canvas retired; Phase 2 demo and current Impact remain as before. 4C will integrate the same engine with a separate Impact projection/layout; not started here.
- Only Company focus is supported by existing network API. Existing 500-path bound lacks completeness metadata; visible/returned counts and UI caveat describe this. Canonical edge IDs are snapshot-local when derived from Neo4j elementId. No database writes, risk algorithm changes, backend schema changes, or synthetic graph injected into live mode.
- Historical 4A browser benchmarks remain at their verified head; current test configuration excludes obsolete 4A canvas tests rather than presenting those as current renderer coverage.
- No separate hierarchy layout or Expand Canvas (optional). Exact edge IDs also in accessible lists for parallel relationships.

## Hosted verification

Code head b6b1c9557ea3912d0871d11ebdfd7a6bc2b44bc8. Run 48887381959 frontend job 150344657045 success. npm ci, lint, 33 integrity checks, 60 Vitest tests/15 files (six new tests), production build, three actual Chromium browser tests using explicitly synthetic HTTP contracts passed (5.0s). Browser coverage includes pointer node and edge selection, keyboard exact parallel-edge selection, filters, viewport, resize, late same-focus depth response, navigation/search/reset, malformed/empty/sparse/unsupported states. Earlier TypeScript and browser selector/timing assertion failures were corrected before this green run; no failing tests waived. Backend job 150344656605 completed successfully: 411 tests passed, 1 warning, 13.86s. Exact implementation-and-documentation head 79f25c9 also passed both CI jobs in run 48887805930. Hosted browser is not proof of real Neo4j acceptance.

Build output: initial JS 529.03 kB / 148.22 kB gzip vs 4A 513.16 / 143.37 (delta +15.87 / +4.85 kB); lazy Cytoscape chunk 435.52 / 138.03 kB gzip; CSS 116.53 / 16.43 vs 113.16 / 15.90. Existing large-chunk warning and vulnerability findings remain: 19 total (10 moderate, 6 high, 3 critical), 2 high production. Security gate and performance targets still open; no blanket upgrade or final release claim.

## Required local acceptance

Owner runs phase4b-live.pw.mjs once against existing healthy FastAPI/Neo4j, disabled poller, real Edge and live Vite. Test validates actual TSMC depths 1–3, NVIDIA and Samsung if present (otherwise ASML), returned graph counts/directions, canonical selections, expansion/reset/filters, pan/zoom/fit, Inspector/profile/history and invalid/unsupported states. Collect JSON timings and screenshots including 1024px Inspector state. Owner completed this step at exact head 79f25c9, with results below. No 4C started.

## Actual local acceptance — PASS (2026-12-12 PKT)

Owner terminal: fast-forward adb2976 -> 79f25c9; npm ci succeeded (319 installed, 320 audited); Playwright actual live Structure test passed (test 18.4s, total 35.7s), clean tracking working tree. Browser Edge 158.0.4370.61, Vite dev server in LIVE mode, healthy Neo4j and disabled poller as asserted by test. Uploaded phase4b-live-evidence.zip independently opened: eight PNG screenshots, phase4b-live-evidence.json, .last-run.json status passed and no failed tests. JSON reports no unhandled page exceptions. Five captured successful network responses (HTTP 200) and one intentionally invalid company request (HTTP 404). These are recorded network endpoint responses, not a count of all HTTP calls.

| Company | Depth | Nodes | Edges | Ready (ms) | Graph sync + layout (ms) |
|---|---:|---:|---:|---:|---:|
| TSMC | 1 | 11 | 12 | 2685 | 89.2 |
| TSMC | 2 | 31 | 42 | 512 | 51.2 |
| TSMC | 3 | 46 | 57 | 1125 | 44.7 |
| NVIDIA | 1 | 7 | 7 | 252 | 20.4 |
| Samsung Electronics | 1 | 4 | 3 | 260 | 9.2 |

Test verified count parity with actual API, canonical TSMC node selection by canvas pointer, Company filter and preservation, expansion/depth URL and selection, Reset, exact SUPPLIES edge keyboard selection and Inspector direction, relationship filter preservation and removal, zoom/pan/fit control interactions, resize, explicit profile navigation and history, invalid and unsupported contexts. Actual sparse Samsung graph displayed without fallback. Hosted synthetic tests separately exercise parallel edges, cycles, malformed/empty/sparse states, late depth response and pointer edge selection. Full backend and frontend reproducible suites passed on GitHub; exact tested head 79f25c929c1990bdde9512aa65e96c419754cf25 run 48887805930 successful (both jobs). No additional local full regression required for this unchanged backend.

### Screenshot review (all eight)

- tsmc-depth1.png: actual 11/12 neighborhood, colored entity shapes, directed lines, compact focus and lists. Less congestion than frozen radial canvas.
- tsmc-depth2.png / tsmc-depth3.png: 31/42 and 46/57 respectively; shape/type vocabulary and exact counts visible; outer nodes/edges extend past canvas at preserved viewport, with small or truncated labels and dense crossing edges. Depth navigation preserves viewport rather than automatically fitting. Explicit Fit/zoom and full text lists remain available. Initial hard-load fit of dense graphs and fitted label readability across every viewport were not separately measured; not a claim of all nodes fitting simultaneously.
- nvidia-depth1.png / samsung_electronics-depth1.png: actual distinct focused 7/7 and 4/3 neighborhoods; no substituted TSMC topology.
- tsmc-expanded-inspector.png: depth 2 selection retained and resolved TSMC identity/risk 0.750; test-origin risk caveat remains. Some nodes off canvas at preserved viewport. Selected-neighborhood emphasis and list active state visible.
- tsmc-relationship-inspector.png: exact SUPPLIES relationship and TSMC -> NVIDIA direction; unavailable stored dependency weight/source explicitly shown, confidence 100%; evidence status AVAILABLE by backend rule, displayed source unavailable. Full-page capture includes repeated sticky shell/header while scrolled; do not treat this as proof of viewport duplication. Evidence availability does not authenticate a source.
- tsmc-narrow-inspector.png: 1024px desktop graph and Inspector side by side, controls reachable/wrapped, both lists stacked. Screenshot after explicit pan/zoom and resize shows clipped outer nodes and small/hidden labels at 33% zoom. This is not a fit-all screenshot. No overlay observed. Re-evaluate fitted/zoomed readability, hit targets and screenshot capture across required sizes in 4I/4J.

### Limitations and next gate

Single live observation per configuration, not median/p95, and not a cold/warm controlled repeated comparison. Graph sync+layout includes element updates and synchronous layout, excludes full paint and network latency; not directly comparable to 4A label-helper timing. First measured page readiness 2685ms exceeded 2s target; other four below. Final performance and visual/accessibility gates remain open. Two Vite WS proxy error bursts in owner log (ECONNABORTED during run, ECONNRESET near shutdown). No unhandled browser errors or failed Structure assertions; cause not independently verified. Do not claim reliable streaming or pass 4G from this test. Existing dependency advisories and data-quality limits remain.

Verdict: 4B Structure implementation and milestone-level acceptance COMPLETE, 8/8 requirements addressed. Visual density/viewport limitations are recorded, not final visual/performance acceptance. Full final-phase P4-T/C criteria remain subject to final-head retesting. Closure documentation-only commit CI tracked separately. No merge, freeze or 4C implementation authorized by this report.
