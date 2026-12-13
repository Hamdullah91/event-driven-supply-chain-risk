# Phase 4 performance report — controlled baseline

Status: baseline observations recorded; final comparison NOT RUN. Date: 2026-12-12 PKT. Source application: adb1a2c2cd8822c77a6292416d667cd94cfdda98 (frontend-phase3-freeze). Browser harness: 59eae05a2fb81058ef3aabd0e6f8d49af56f9820. Playwright 1.66.0 installed locally; manifest/lockfile additions subsequently committed at adb2976.

## Environment and method

Windows 10 Home 19045; Intel i7-5600U, 2 cores/4 threads, 7.88 GB RAM; Python 3.14.3; Node 20.19.6; npm 10.8.2; Docker 29.7.2, Compose 5.4.0; Neo4j 5 Community. Edge 158.0.4370.61, headless; viewport 1440x900 and 1024x768 Inspector. Live frontend http://127.0.0.1:5173 (Vite development server), backend http://127.0.0.1:8000. No production-build page timing measured. Initial screenshot archive phase4a-baseline.zip: 13 screenshots and two JSON reports; 10 initial and 30 repeated scenarios. Poller running in original capture, therefore uncontrolled. Controlled run after verified poller disable: npx playwright test from frontend, 1 test passed in 1.6m, 11 initial and 30 repeated scenarios; zero reported failures. Suite checks healthy Neo4j, poller disabled before/after and equality of Event ID/severity/timestamp snapshot. This is not proof of a fully immutable graph or external-service uptime.

Fresh browser context per navigation; running backend. Readiness = navigation start to first visible target selector; selection = automation click to visible Inspector, not pure layout or complete Inspector resolution. Five repeated samples per scenario, nearest-rank p95 = max; not a robust tail estimate. Initial Overview 6245 ms (controlled), previous 9471 ms (uncontrolled). No causal attribution to poller or cold start.

| Scenario | Median readiness ms | p95 ms | Median selection ms | p95 selection ms |
|---|---:|---:|---:|---:|
| Overview | 1167 | 2927 | N/A | N/A |
| TSMC Structure D1 | 1075 | 2735 | 159 | 260 |
| TSMC Structure D2 | 1260 | 1352 | 193 | 202 |
| TSMC Structure D3 | 1836 | 1936 | 220 | 242 |
| ASML Company Impact | 1146 | 1187 | N/A | N/A |
| TSMC Risk Analysis | 1165 | 1220 | N/A | N/A |

Median readiness <=2s in all six; p95 >2s for Overview/D1. Selection medians above 100ms. Initial uncontrolled Structure nodes/edges: 11/12, 31/42, 46/57. ASML Impact targets: 2. Initial observed completed HTTP responses per scenario: Overview 3, Events/detail 3, D1/Inspector 4, D2 2, D3 2, Company Impact 3, directory 2, profile 5, risk 5, Intelligence 1; all 200. Resource-timing entries include canceled/repeated requests and are not independent backend query timings. Controlled JSON/screenshot bundle subsequently uploaded and independently reviewed; see evidence audit below. Earlier archive visually reviewed: overlapping labels D2/D3, no actual directed path lines in Impact, narrow Inspector preserves workspace but labels congested. Earlier Inspector screenshot captured during loading; controlled suite waits for loading label to clear.

## Build baseline

npm ci succeeded after Windows native Rolldown file lock resolved; ESLint passed, 33 integrity checks and 54 Vitest tests (14 files), build passed. Vite 8.3.0: 1994 modules, 2.06s bundling, JS 513.16 kB minified /143.37 kB gzip; CSS 113.16/15.90 kB. >500 kB warning. Fonts separate. No production lazy chunk baseline. Do not increase warning limit simply to hide issue.

## Outstanding comparisons

Legacy pan/zoom absent, so N/A rather than invented timings. Whole-renderer graph layout duration, frame rate, 100/200 and 300/600 stress cases not measured; legacy label placement subsequently measured (below); renderer-specific instrumentation to be introduced in 4B/4I, with explicit baseline limitation. Final production chunks, repeated API latency, chart rendering, WS performance, accessibility and full acceptance not yet run. Record comparable method and preserve original data. Do not present synthetic stress fixture as live graph.

## Controlled evidence archive review — 2026-12-12

Owner supplied phase4a-controlled-baseline.zip: 14 PNG files, controlled-baseline.json, .last-run.json (status passed, failedTests empty). All 41 runs present; zero scenario failures and zero pageErrors. 152 completed HTTP responses, all 200; 146 requestfailed entries, all net::ERR_ABORTED, explicitly tolerated by harness. Do not report zero canceled requests or infer their cause; compare development and production request lifecycles in 4I. Before/after snapshot identical (six Events, latest b7279f82-be4d-5d8a-804a-7079df1bd557; same ID/severity/timestamp tuples). No full database hash checked. Overview screenshot verifies event_poller disabled and WS connected; connection is not live publisher acceptance. Controlled initial TSMC Structure D1 11 nodes/12 edges; D2 31/42; D3 46/57. Company ASML Impact two targets; latest Event QUOTA_CHANGE Impact zero targets, honest empty state shown. No Event selected-target screenshot because no targets, so no nonempty Event impact path proof. Desktop and narrow Inspector resolved TSMC details and current risk 0.750 (test-origin exposure caveat); narrow Inspector reserves space but graph labels clip/overlap. D2/D3 label congestion and long Event UUID labels persist. Event filter styling visible; Intelligence idle only, no agent query proven. All six workspaces visually reviewed, no claim of full accessibility or visual correctness. Raw controlled evidence retained by owner; do not commit local absolute paths or screenshots without review. 

## Isolated legacy label-placement baseline — PASS

Owner executed frontend/e2e/phase4a-legacy-layout.pw.mjs at e751c6c, 1 test passed (16.4s total, test 8.1s). Edge 158.0.4370.61, real TSMC payload and rendered 1150x420 graph surface; one warmup then 20 measured calls per depth to actual frozen relationshipLabelPositions helper.

| Depth | Nodes | Edges | Placed labels | Median ms | p95 ms |
|---|---:|---:|---:|---:|---:|
| 1 | 11 | 12 | 12 (100%) | 1.00 | 2.10 |
| 2 | 31 | 42 | 19 (45.2%) | 13.65 | 19.10 |
| 3 | 46 | 57 | 13 (22.8%) | 14.20 | 15.70 |

Remaining labels are handled by existing overflow presentation. Timing excludes structural positioning, React lifecycle, paint and API activity. No legacy pan/zoom implementation: N/A, not pass. Whole-renderer layout, production page timing and stress/FPS measurement remain 4I work. Baseline audit records available measurements and explicit unmeasurable legacy operations, not waiver of final targets.

## Phase 4B initial live renderer measurements

Exact code/documentation head 79f25c9; actual Edge 158.0.4370.61, Vite live dev, healthy Neo4j, disabled poller. One observation each, not repeat benchmark. TSMC D1 11/12, ready 2685ms, graph sync+layout 89.2ms; D2 31/42, 512ms/51.2ms; D3 46/57, 1125ms/44.7ms; NVIDIA D1 7/7, 252ms/20.4ms; Samsung Electronics D1 4/3, 260ms/9.2ms. First page readiness above 2s target, later cases below. Same-focus depth changes preserve viewport; later scenarios not independent cold loads. Graph sync+layout is broader than 4A label placement, excludes full paint. Do not calculate speedup relative to 4A benchmark. Eight live screenshots reviewed; dense/zoomed graph clipping and small labels remain at preserved viewport; Fit/zoom and accessible lists available. Formal repeats, stress, FPS, actual selection latency and fitted/zoomed visual acceptance remain 4I/4J requirements. WS proxy ECONNABORTED and ECONNRESET bursts recorded during/near shutdown, no unhandled page exceptions. Not 4G evidence. See PHASE_4B_STRUCTURE_REPORT.md.

## Phase 4C local live initial observations

At d056517, local Neo4j 5.26.30/Edge 158.0.4370.61, one read-only browser test passed. Existing test-origin Event max hops 1/2/3: 2 nodes/1 edge each; sync+layout 10.1/1.5/0.8ms. ASML Company max hops 1/2/3: 2/1, 3/2, 3/2 nodes/edges; sync+layout 2.7/1.3/1.1ms. Single small graph observations, not independent repeated benchmark or end-to-end render. Successful archive independently reviewed: all eight PNGs and both JSON records. Fitted three-ring Impact labels small (34% narrow, 41% desktop); outer rings clip at preserved 97% zoom after scope expansion; scrolled full-page sticky shell capture overlays content. Final visual/readability checks 4I/4J. WS ECONNABORTED warnings persist. Final 4I/4J acceptance still open.

## Phase 4D hosted build and request behavior

At 9f7af30 hosted build JS 565.13 kB /158.18 gzip, CSS 121.41 /17.13, lazy ChartSurfaces 445.55 /125.78, existing lazy Cytoscape 435.52 /138.03. No extra per-company ranking browser storm: isolated analytics test observed only selected company risk query on initial load and no pointer-hover-triggered requests. Complete ranking uses bounded read-only transaction; local retrieval measurements recorded below. Existing 19 advisories including 2 high production and chunk warning remain. Local ranking read timings and screenshots verified below; final repeated performance/accessibility gates still 4I/4J.

## Phase 4D local initial measurements and post-fix build

Exact 5246257 local Edge 158.0.4370.61, actual research graph, one 51-company ranking retrieval per scope: H1 178.3ms, H2 74.9ms, H3 523.3ms including HTTP overhead. No repeated tail/page readiness claims. Initial individual risk requests only TSMC; no per-company ranking request storm. Seven local screenshots independently reviewed, no duplicated panels; intraday axis labels repeat date, small narrow text, tall page/internal table scroll, lower contrast Network Lens CTA and sticky shell full-page capture overlap remain visual refinement items. Local test 15.1s (34.4s total). Post-fix exact-head CI 48900327479: initial JS 565.35/158.26 kB gzip, CSS 121.41/17.13, lazy ChartSurfaces 445.55/125.78, Cytoscape 435.52/138.03. 19 advisories/2 high production unchanged; WS proxy warnings remain. Final 4I/4J gates not waived.

## Phase 4E hosted initial build

cfecb4d CI 48963011476: initial JS574.98/160.72 kB gzip, CSS121.41/17.13; lazy GeographyPanel13.57/3.67 plus CSS2.77/.84, GeoMap74.61/31.53; Cytoscape435.52/138.03, ChartSurfaces445.56/125.79. Offline static basemap, zero external runtime requests in isolated browser case; no per-facility API fan-out. Initial 1–2 dev mount requests observed/allowed, no additional geography requests during tested cached filter/viewport/Inspector/navigation operations. Current small graph; local latency and screenshots pending, no final 4I/4J performance/accessibility claim. Existing 19 advisories/2 high production and WS proxy warnings remain.

Post-fix d6b0dfd: initial JS575.24/160.80kB gzip, lazy GeoMap74.61/31.53, GeographyPanel13.57/3.67, panel CSS2.77/.84; generic isolated read 16.67ms for 7/6/5 Company/Facility/Location fixture, one observation, two browser geography requests and zero external requests. Generic test 4.9s. Not local or final performance acceptance.

## Phase 4E actual local observation

8cc6ae6 local Edge 159.0.4402.55, fresh ports 18000/15173: one direct geographic HTTP retrieval 592.6ms (90 links/90 selected nodes), two browser geography requests, zero external/page errors, test 20.6s (26.2s total). Single observation, not repeated latency/page readiness. Six screenshots reviewed: nearby city marker overlap, compact map hit targets, long coordinate/ID wraps, tall geography/ranking page and full-page sticky shell overlap carried to 4F/4J; actual narrow viewport preserved separate Inspector. Existing WS ECONNABORTED and security advisories remain.


## Phase 4F hosted integrated build and browser observation

ae144bc run 48972620695 frontend: initial JS 590.32/164.73 kB gzip (4E 575.24/160.80), CSS 128.87/18.33 (4E 121.41/17.13), lazy GeographyPanel 13.57/3.67 and CSS2.77/.84, GeoMap74.61/31.53, Cytoscape435.52/138.03, ChartSurfaces445.78/125.86. Existing 19 npm advisories (10 moderate, 6 high, 3 critical), 2 high production; unchanged. Integrated isolated case 9.3s / eight cases 38.6s, synthetic population, 12 screenshots generated and no page errors/duplicate-key warnings. Not page readiness, repeated latency or final visual audit; local evidence pending. Overview uses bounded aggregates, not per-company ranking requests. Existing WS proxy warnings remain for 4G. Final 4I/4J gates not waived.


## Phase 4F actual local observation

ZIP status passed, Edge 159.0.4402.55, 51 Companies / 6 Events. Product errors and duplicate-key warnings empty. Thirteen viewport screenshots reviewed; no wall-clock timings or repeated latency measurements included. Overview KPI 2x2 at 1024, Event toolbar wrap at 1280 and stacked detail at 1024, narrow Impact screenshot still initializing, lower chart/evidence panels beyond viewport, Structure lower graph clipped by viewport. Carry capture readiness, density/scroll and readable labels to 4J/4K; no final performance/accessibility claim. Exact 3c31f5e hosted run 48973334346 all jobs green: backend 439/one warning 10.68s, three Structure browser 6.0s, eight isolated cases 38.8s. Build sizes unchanged from ae144bc. 19 npm advisories / two high production remain.


## Phase 4G controlled runtime observation

3ade3fe CI 49007838263: initial JS592.45/165.43 kB gzip, CSS129.22/18.40; lazy GeoMap74.61/31.53, GeographyPanel13.57/3.66 plus CSS2.77/.84, Cytoscape435.52/138.03, ChartSurfaces445.78/125.86. Hosted controlled test11.4s (12.8 total), local25.2s (36.3 total), not repeated latency or event-to-render benchmark. 13 native risk frames, two handshakes; no automatic risk/Event requests at each publication; explicit refresh three relevant paths; layout count1, selected target, URL, zoom/pan preserved. Zero page errors. Five viewport screenshots reviewed: notification overlays upper Inspector, reconnect Refresh label wraps, compact metadata and vertical cropping remain 4J. Vite ECONNABORTED/EPIPE remains, sparse fixture metadata warnings recorded; successful controlled reconnect not guarantee of lossless delivery. Existing 19 npm advisories/2 high production unchanged; final performance/security gates open.


## Phase 4H build and bounded contract observation

fe7f980 run 49016645101 initial JS599.92/167.25 kB gzip (4G592.45/165.43), CSS129.55/18.43, lazy GeoMap74.61/31.53, GeographyPanel13.57/3.67 + CSS2.77/.84, Cytoscape435.52/138.03, ChartSurfaces445.78/125.86. Existing 19 advisories/2 high production unchanged. Previous cca56c1 actual isolated contract case 2.3s, nine cases33.0s; three screenshots generated, not independently visually reviewed. No new dependency or renderer; exact path revalidation on existing bounded neighborhood. Event detail adds one bounded association read, list does not fan out; audit script separate read-only acceptance, no default full graph fetch. Final benchmarks, security and visual gates remain open.

### Phase 4H actual local observation and exact-head build

97f8930 run 49017138582 all four jobs green, production build initial JS 599.92/167.25 kB gzip; CSS 129.55/18.43; Cytoscape 435.52/138.03; ChartSurfaces 445.78/125.86; GeoMap 74.61/31.53; GeographyPanel 13.57/3.67 plus CSS 2.77/.84. Initial JS exceeds 500 kB Vite minified warning threshold; 19 npm advisories, two high production. Owner local contract test 14.8s (28.8s total), 101 nodes/119 edges, one exact Agent path, zero page errors. This is functional runtime evidence, not page readiness, repeated latency, FPS, memory or paint benchmark. Three local 1440x900 screenshots reviewed: white Clear Agent path/affected entity buttons, compact association text, small graph labels and lower canvas beyond viewport. ECONNABORTED during run/ECONNRESET near shutdown, cause not isolated. Carry performance/security/lifecycle to 4I and design/accessibility to 4J. No 4I implementation in closure.


## Phase 4I owner comparison (7bb0e9e, not closure)

Exact CI 49023505901 all four green; owner six browser tests passed, one diagnostic intentionally skipped, audit zero, production build4.73s. Main JS380.39/116.44kB gzip, CSS36.43/6.45; Network encoded JS/CSS277327 bytes vs321428. Actual Overview median826.1ms and depth1–3 selection27.6/49.7/64.1ms, all actual tested cold samples <=2s. Synthetic100/200 selection107.5ms, 300/600 selection217.2ms; actual synchronous layout.run below500ms even on dense fixture, combined dense sync510.7ms. Settled navigation DOM/listeners constant, 12/12 renderers disposed, peak1 actual WebSocket. Detailed before/after, diagnostic limits, exact evidence archive SHA and follow-up in PHASE_4I_PERFORMANCE_REPORT.md. No overall goal waiver or closure; dense optimization and paired comparison open.


## Phase 4I dense follow-up 2670fc6

All exact hosted jobs and paired performance comparison passed. Owner local 7 tests passed/1 diagnostic skip, zero vulnerabilities; actual Overview652.7ms, depth3 readiness1170.1ms, selection70.2ms. Synthetic A median selection77.2ms, B149.7ms (down31.1% from217.2), B warm navigation regression1798.2ms vs930.4; layout execution302.6ms but full sync517.3. Both 12-cycle resource tests passed, no accumulating settled nodes/listeners; one native actual connection. Explicitly retain dense timing misses. Further bounded list presentation candidate only for >256 rows, all graph identities and counts preserved; see detailed report.


## Phase 4I final reference-machine verification at 4e3141b

Exact CI49028859178 all four jobs green, paired49028859179 green. Local 7 browser tests passed/1 intentional diagnostic skip, build4.40s, npm audit zero. Main JS380.39/116.44kB gzip, CSS36.43/6.45, Network encoded JS/CSS278016 bytes vs321428 originally. Actual Overview852.6ms median, depth3 cold1067.2ms/selection66.2ms, actual all tested cold samples <=2s. Synthetic A/B selection110.0/152.9ms, layout.run159.5/283.5ms, combined sync321.0/506.6ms; B warm699.4ms vs1798.2 previous and907.3 original. A original timing increases retained, no blanket performance pass. Both 12-cycle cleanup tests passed, zero settled node/listener growth, peak1 actual socket, one graph read each. Hosted controlled frame-to-visible notice171.2ms, refresh83.9/101.6/102.0ms, reconnect1966.3ms. See PHASE_4I_PERFORMANCE_REPORT.md for all raw evidence references, median/p95, bundle splits and §14 disposition. Engineering execution complete; recommend owner accept documented residual before formal closure. No adjusted target, no new code, no 4J.


## Phase 4I milestone closure — accepted with documented residuals

Owner responded “continue” to the explicit request for approval to accept the documented synthetic timing limitations and formally close Phase 4I (13 December 2026, Asia/Karachi). Interpreted as approval of that milestone disposition only. Retain implementation 4e3141b; evidence documentation 96b2e7d passed all four jobs in [workflow 49031028475](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49031028475). No runtime code, dependency, graph data, test threshold or benchmark scope changed by closure. Actual research graph timing goals met; all seven local browser tests passed, one intentionally skipped diagnostic, zero npm audit findings, complete hosted regression and paired comparisons. Engineering work and measurement execution are complete. Final local synthetic A/B selection 110.0/152.9ms remains above <100ms typical goal; B combined synchronization 506.6ms, synchronous layout.run 283.5ms; A timing increases versus original, variability, frame interval limits and unproven smoothness remain recorded. Accepted residuals are not converted to metric passes, not a target change, and do not waive mandatory P0/final release criteria. Recheck representative final-head benchmarks and disposition in Phase 4K; no claim of universal memory, network, visual or performance guarantees. Phase 4I closed at milestone level with nine of eleven milestones (81.8%) closed by count; Phase 4J and 4K remain unstarted. No main merge or freeze tag. Closure commit itself is documentation-only; its CI tracked separately.

## Phase 4J regression benchmark (hosted, not owner-machine comparison)

96480a6 inherited validation 49035827652 all four jobs green. JS382.39/117.09kB gzip, CSS52.45/9.20kB gzip (4I380.39/116.44 and36.43/6.45); scoped accessibility/visual styles add16.02kB uncompressed CSS and2.75kB gzip; entry still below500kB JS, audit0. Hosted synthetic 100/200 and300/600 median cold518.3/761.7ms, layout sync107.2/250.9ms, layout run54.7/133.7ms, selection35.7/77.6ms, warm260.4/297.3ms. Actual isolated API graph depth1/2/3 cold418.9/424.7/445.2ms, API21.25/27.56/40.26ms, selection13.1/22.7/23.3ms, Overview357.2ms. Both 12-cycle disposal checks passed, zero settled node/listener/document growth, one actual native socket peak; synthetic heap growth820192 bytes, isolated747952 bytes (within configured guard); one network request in each lifecycle test. Inherited 4G controlled publisher acceptance passed. Hosted fixtures/hardware differ from owner's original benchmark, no improvement claim against owner data. 4I accepted residuals retained, final representative comparison and full final-head gates remain 4K.


## Phase 4K hosted regression checkpoint

0f4a8ce run 49037923023 all four jobs successful; build initial JS382.38/117.08 kB gzip, CSS52.45/9.20, npm audit0. Four synthetic benchmark cases and three actual isolated benchmark/lifecycle cases passed. [Hosted performance evidence](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923023/artifacts/16644145847) and [isolated evidence](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923023/artifacts/16644221653). These are not direct reference-machine comparisons. 19c1ed2 frontend build and bounded asset scan passed (94 assets, 36 text assets, no findings, no configured secret names in hosted environment). Final owner reference tests and disposition of 4I residuals remain open; see final audit.

## Final reference-machine acceptance — af20afb

Exact owner actual performance: Overview693.2ms; depth1/2/3 median cold1264.7/1570.5/1761.9ms, selection40.9/68.7/91.8ms. Depth2 p95 cold2661.4ms. Synthetic 100/200 and300/600 cold1761.8/2408.6ms, selection105.1/256ms, combined sync373/929.1ms, layout.run209.1/489.6ms. Both lifecycle runs 12/12 disposed, no measured settled DOM/listener growth, actual peak one native socket. Measurements retained as goals/misses, not waived; actual median goals met, dense synthetic performance and variability residual require explicit final owner disposition. Original 4I limitations and final measured regressions recorded; no threshold changes or universal performance claims. Original evidence ZIP verified and full details in final audit. Final security-only local checks passed 14afd8f without graph change. No further local benchmark requested.


Owner explicitly approved the recorded dense synthetic P1 timing residuals at final release; no target lowered or raw metric pass asserted. Actual median targets and lifecycle achieved on tested research graph; stress goals remain missed as documented. Non-blocking, not a waiver of mandatory correctness or resource cleanup.
