# Phase 4I — Performance and reliability (baseline instrumentation, in progress)

Authorized after Phase 4H closure commit 3dff698, all four jobs green (49019299819). Current Phase 4I work does not modify production application logic or dependencies. Main remains frozen. Specification section 14 governs.

## Sequence

1. Record reproducible pre-optimization production baseline, actual research and intercepted stress cases separately.
2. Audit dependency advisories and isolate justified compatible remediation.
3. Split eager live/demo and route imports with loading/error boundaries; compare actual initial download and chunk sizes.
4. Profile renderer and query/socket lifecycle; optimize observed issues only, preserve exact graph selection, stale-scope and 4G behavior.
5. Re-run same measurement protocol and all regression suites, expand resource and native realtime verification, record missed targets and limitations; no 4J until owner authorization.

## Existing evidence

4H build main JS 599.92 kB / 167.25 kB gzip, CSS 129.55 / 18.43; Cytoscape 435.52 / 138.03; ChartSurfaces 445.78 / 125.86. 19 npm advisories, including two high production; exact advisory paths and patched versions require fresh audit. Existing development proxy warnings not diagnosed. Actual graph 101 nodes / 119 relationships, only two SUPPLIES, not stress-scale live graph.

## New measurement protocol

`phase4i-performance.pw.mjs` uses actual production preview, five fresh browser contexts per 100-node/200-edge and 300-node/600-edge synthetic graph, three in-app warm transitions each, and five actual API/graph runs per depth 1–3 when explicitly enabled. Default actual focus NVIDIA (nvidia); may set PHASE4I_FOCUS before local script. Synthetic graph is injected only into browser responses, never Neo4j; HTTP routing disables browser cache in those cases. Actual graph tests use real API and browser, no Agent provider calls or news polling. API timing includes response body parsing and transport; renderer layoutSyncMs is existing synchronization diagnostic, not pure layout or GPU paint. Cold graph readiness includes navigation and double animation frame; warm readiness includes return from Intelligence. Accessible list activation is measured in browser until selection and Inspector appear, not hardware-pointer end-to-end latency. Pan frame intervals are requestAnimationFrame observations, not GPU FPS. Median and nearest-rank p95 from five cold samples; p95 at n=5 is maximum, not reliable tail estimate. Browser WebSocket event counts are observations, not server connection count or leak proof. Full lifecycle/memory, update-to-notification, refresh, Overview readiness and native reconnect benchmarks remain to implement. No target certified by adding the harness. Hosted environment differs from owner PC; compare like for like.

Build asset bytes/gzip, loaded JS/CSS resource entries, request paths, graph size, browser/OS/CPU/RAM and commit recorded. Existing synthetic 4B cases remain independent correctness gate. Hosted baseline new test and artifact pending. Local PowerShell runner uses current venv, installed frontend packages, existing Neo4j and dedicated loopback ports; no installs or data writes. Retain distinct SHA-named evidence archives. Actual local measurements cannot be executed from GitHub against owner PC.

## Status

4I-01/02/03 open. No optimization, security fix, memory-leak claim or final performance acceptance yet. No merge, tag or 4J.


## Verified pre-optimization baseline (4093582)

Owner local archive phase4i-4093582-evidence.zip SHA256 90d537348b7a5ad7596fe98738c994ac6d45026aacd2f872edf545fd452d3e79, CRC clean, two JSON reports plus .last-run passed, 2 passed in 2.1m, clean branch; both JSON embed full head 4093582fb187cab1d6f97169fcfb9d0c7eb65696. Reference Windows 10 build19045, Intel i7-5600U 2.60GHz, four logical CPUs, RAM 8458973184 bytes, Edge159.0.4402.55, Node20.19.6, 1440x900, unthrottled production preview. Five cold runs and 15 warm transitions per row. All times ms; median / nearest-rank p95.

| Scope | Nodes/edges | API | Cold ready | Layout sync | Selection | Warm ready |
|---|---|---|---|---|---|---|
| Actual NVIDIA d1 | 7/7 | 62.8/91.5 | 838.9/984.2 | 47.4/50.2 | 24.5/26.8 | 157.1/189.7 |
| Actual NVIDIA d2 | 30/39 | 106.3/163.5 | 872.2/950.8 | 107.7/126.8 | 57.3/67.7 | 210.1/327.9 |
| Actual NVIDIA d3 | 46/57 | 226.3/403.2 | 1110.9/1516.8 | 143.5/175.3 | 58.3/68.3 | 235.5/388.7 |
| Synthetic A | 100/200 | intercepted | 1125.5/2251.7 | 222/298.8 | 91.4/165.5 | 472.7/719.2 |
| Synthetic B | 300/600 | intercepted | 1763/2107 | 544.5/636.1 | 212.3/272.1 | 907.3/1259.4 |

Actual browser samples all peak one native socket, one open, zero close *before* context shutdown; not post-unmount leak evidence. Synthetic WebSocket interception hides native events from page observer; zero is not proof of no connection. Actual frame medians approximately 16–17ms; synthetic A 16.8–18.4ms with occasional high p95 (255ms first sample), synthetic B 32.5–35.5ms and p95 37–105.8ms. Graph count and no extra layout on selection/pan asserted. Actual sample request paths include one each network, health, profile, risk and exposure in first sample per depth; repeated navigation is bounded in tested scopes. LayoutSync is combined sync/layout time; selected list activation, not physical pointer latency. p95 five-sample maximum, not definitive tail. Main JS 599924 bytes, gzipSync 165962 bytes (different compressor from Vite 167.25 kB); CSS129557/18416. Preserve methodology for comparison.

Exact hosted CI 49020276792 all four jobs green. Frontend 82 tests/20 files, 33 integrity, 3 renderer browser tests, 1 synthetic benchmark passed/1 real skipped, 31.5s. Hosted 100/200 median cold575.2/layout119.7/selection52/warm225.5; 300/600 cold911.1/layout260.3/selection106.5/warm476.6; different reference machine, do not compare directly to Windows. Audit: 19 total (10 moderate,6 high,3 critical), two production high. React Router advisories GHSA-2rq8-3rm6-2w8f (SSR route-manifest DoS) and GHSA-qhgm-jj2j-75wj (turbo-stream prototype pollution), affected through 7.18.4. Target 7.18.5 via separate npm-generated lockfile preflight; no production patch until verified. Actual graph timing targets observed, synthetic B median layout sync and selection exceed desired goals. No overall acceptance yet.

## Route code-splitting implementation (pending regression)

Six live page modules deferred using React.lazy; demo module separated from eager live entry. Suspense and section-keyed error boundary inside existing shell, with app-level socket/query providers preserved. Demo has own loading/error boundary. No threshold increase, no risk/ontology change. Measure cold loaded resources and actual entry and lazy chunks, not just main chunk. Targeted router preflight runs separately, no blanket npm fix. Further renderer and reliability work remains.


## Verified route split and router remediation

aa4099d hosted frontend job 150782059976 passed 82 unit tests/20 files, 33 integrity, lint/build, three Structure cases, and synthetic benchmark. Main JS 368.57/112.29 kB gzip vs 599.92/167.25; main CSS 36.43/6.45 vs 129.55/18.43. No 500 kB warning. Separate LiveNetwork 43.65/12.91, DemoApp104.18/23.68, Cytoscape435.52/138.03, ChartSurfaces445.81/125.87, GeoMap74.65/31.58. Entry size not total route download. Hosted 100/200 median cold401.6/layout68.6/selection33.2/warm161; 300/600 cold555.2/layout151.3/selection72.4/warm317.2. Different hosted runner instances; not a controlled causal attribution. Actual local comparison pending.

Targeted preflight 49020908808 success (job150782059480): npm generated exact 7.18.5 router and router-dom plus nested set-cookie-parser 2.7.3 lock delta, no removed entries. npm ci, lint, tests and build passed. Production npm audit zero at preflight time; total 17 findings (10 moderate,4 high,3 critical), all development dependencies. Applied exact preflight package metadata and integrity hashes, no hand-generated values. Current commit regression and audit pending. Remaining tooling findings: minimatch/eslint/typescript-eslint dependency chain (moderate); cross-spawn (critical, Windows command invocation), source-map-js, Vite, ws, zod (high); Vitest/mocker/tinypool (critical/moderate, major Vitest update proposed by npm). Separate compatible remediation preflight required, no blanket npm audit fix. Keep test/dev servers loopback-only; do not use untrusted test code, globs, source maps, editor commands or mock registrations. Not a waiver of development security findings.


## Incremental renderer styling (pending CI)

Profile candidate from prior code audit: each sync stripped focus, selection, emphasis, edge label and hover classes across every element then re-applied them, even when only Inspector identity changed. Replace class reset with collection membership differences; visibility recomputed only when data or immutable visible-ID set changes, restored after layouts. Existing layout algorithm, topology keys, exact edge direction, selection neighborhoods, explicit path emphasis, filtered elements, reset/focus viewport behavior and stale handling retained. Expose latest synchronous renderer update time as data-sync-ms without changing existing layoutSyncMs benchmark definition. New real headless Cytoscape test checks exact membership across repeated selection, parallel/reverse edges, filters and explicit emphasis, no extra layouts. No claimed speedup before regression and comparable benchmark. Further profiling/large graph layout, native socket cleanup, Overview readiness, memory and developer security investigation remain open.


## Type correction and targeted development remediation

Router commit fcfd49d workflow 49021241131 all four jobs success; production audit zero, 17 total, 82 unit tests/33 integrity, build and browser regression. Hosted 300/600 selection median112.8ms on this runner vs72.4ms previous runner; illustrates variability, no causal improvement asserted. Renderer commit 4315e16 had 83 unit tests passed including new incremental membership test, but build TS2345 because EdgeCollection is narrower than CollectionReturnValue. Correct using visible.filter(isEdge) rather than a cast. No runtime semantics change. Dev tooling preflight 49021346891 npm ci, lint and 83 tests passed under Node20.19.6; same pre-existing TypeScript build error, so full candidate verification pending. Applied its exact npm-generated lock delta (47 changed/new entries, 2 removed, root unchanged); cross-spawn7.1.2, source-map-js1.3.0, ws8.23.2, zod4.6.7, Vite8.4.2 and nested7.3.8, eslint10.17.0 and TypeScript-eslint8.75.0/minimatch11.0.12. All within npm-resolved ranges; no unrelated application dependency upgrade. Audit candidate 3 remaining (1 moderate,2 critical, Vitest/mocker/tinypool). Separate narrowly justified Vitest4.1.12 preflight on Node20.19.6, no upgrade until test/build/audit review. Exact-head regression still required.


## Verified patched Vitest and full audit gate

Vitest preflight 49021870735 completed successfully under local-matching Node20.19.6; npm generated exact Vitest4.1.12 and its aligned test subpackages; removed vulnerable tinypool, previous nested Vite7 and old Rollup/esbuild tree. 41 changed/new lock entries, 39 removed; only direct manifest change Vitest ^3.2.4 -> 4.1.12. Justified test-runner major update, not application/framework migration. npm ci, 33 integrity, 83 unit tests/20 files, lint/build passed. Full npm audit reported zero (all severities and production/development combined), at time of preflight, not guarantee of no undiscovered vulnerabilities. Applied exact npm-generated lock delta, no manual integrity fabrication. Existing Phase4 CI now fails on either production or full audit instead of continue-on-error; report/audit database may change later. Full current-head browser/CI and Windows npm ci still required.


## Targeted React and connection lifecycle refinements (pending exact-head CI)

Large synthetic 300/600 selection measured 212.3ms median on owner machine. Existing workspace re-rendered up to 900 button rows and rebuilt label/parallel maps on selection; memoized immutable record rows, native delegated button activation, memoized derived metadata. No pagination, lost text alternative, identity or direction change. Same baseline harness remains comparable; selection change is a plausible hotspot, not independently profiled causal attribution. Renderer exposes numeric created/destroyed/active/resize-binding counts on document root, instance ID on host; no retained object references in diagnostics. Explicit dispose is idempotent, used on initialization failure and unmount; only records actual destroyed instances; no per-frame zoom state updates on unchanged rounded zoom; selected geometry attributes updated only when changed; Impact ring overlay no longer listens to every render. StrictMode discards initial effect before zero-delay socket startup; clears startup/retry/stability timers, preserves bounded reconnect/explicit refresh policy, handles synchronous bad configuration safely. Added StrictMode one-socket and constructor failure tests. This mitigates disposable dev handshakes; historical ECONNABORTED/ECONNRESET/EPIPE cause not proven and no warning suppression. Exact live regression and additional memory/native socket measurements still pending.


## Extended acceptance and reference-machine comparison (pending CI)

Same five-run baseline protocol retained; additional selectionSyncMs diagnostic and explicit renderer instance preservation assert no reconstruction during selection/pan. Added independent 12-cycle synthetic 300/600 and actual read-only graph navigation lifecycle tests; warm at cycle3, samples after GC at cycles3/6/9/12 on the same Intelligence route. Record Chromium CDP used JS heap, documents, nodes and listeners; exact renderer created/destroyed counts and resize binding zero after every unmount, one active during graph; one intended native socket throughout actual route changes; bounded same-scope network reads. Synthetic sockets intercepted and not counted as native. Guardrails (engineering decision): post-warm heap growth <= max(8MiB,50%), node growth <= max(500,25%), listener growth <= max(100,25%), document growth <=1. Not a universal leak proof or GPU-memory test. Five separate actual cold Overview runs wait for ranking/core panels, selected Event spotlight when present, and two animation frames; confirm deferred demo/Network/chart/map chunks not loaded by Overview. No earlier Overview baseline; first absolute observation. Isolated hosted real API graph uses p4c-a; Windows actual uses NVIDIA. Controlled 4G native scenario adds Node monotonic first risk-frame-to-visible-notice observation, three explicit refresh timings, reconnect observation; includes test transport/assertion overhead, not paint or external news latency; one first-notice sample only. No injected production Events. Dedicated local runner now executes npm ci (required by lock change), audit, production build and all performance/lifecycle tests in one command, with distinct temp output and SHA evidence archive. No performance threshold silently adjusted; missed local targets remain open until reviewed. Final 4J separate.


## Dense graph memory gate failure and targeted diagnosis

e3d9a7c exact hosted frontend job 150787664232: 85 unit tests, lint/build, three existing Structure cases and synthetic timing cases passed; dense lifecycle case FAILED post-GC DOM node growth guard (8784 > 500). Renderer/resize counts and bounded requests passed before memory assertion; no memory acceptance. Synthetic 300/600 median cold560.6ms, sync150.7ms, selection70.3ms, selection-only sync5.4ms, warm301.2ms on this runner; not directly comparable to Windows. Retain original guards unchanged. New diagnostic workflow compares locator navigation with direct browser-native button activation, captures raw and second-GC snapshots, weak references to removed workspace/canvas/list targets, detached-node information and bounded heap retainer paths from synthetic browser only. No raw heap artifact or actual graph data in diagnostic. Standard lifecycle JSON/log now written before memory guard assertion to preserve failed evidence. Investigate actual retained path rather than relaxing threshold; diagnostic test is not a functional pass.
