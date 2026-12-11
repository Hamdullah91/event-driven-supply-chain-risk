# Phase 4 performance report — controlled baseline

Status: baseline observations recorded; final comparison NOT RUN. Date: 2026-12-12 PKT. Source application: adb1a2c2cd8822c77a6292416d667cd94cfdda98 (frontend-phase3-freeze). Browser harness: 59eae05a2fb81058ef3aabd0e6f8d49af56f9820. Playwright 1.66.0 installed locally; manifest/lockfile additions not yet committed at time of observation.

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

Median readiness <=2s in all six; p95 >2s for Overview/D1. Selection medians above 100ms. Initial uncontrolled Structure nodes/edges: 11/12, 31/42, 46/57. ASML Impact targets: 2. Initial observed completed HTTP responses per scenario: Overview 3, Events/detail 3, D1/Inspector 4, D2 2, D3 2, Company Impact 3, directory 2, profile 5, risk 5, Intelligence 1; all 200. Resource-timing entries include canceled/repeated requests and are not independent backend query timings. Full controlled JSON/screenshot bundle remains local and has not been reviewed at time of writing; console summary provided by owner. Earlier archive visually reviewed: overlapping labels D2/D3, no actual directed path lines in Impact, narrow Inspector preserves workspace but labels congested. Earlier Inspector screenshot captured during loading; controlled suite waits for loading label to clear.

## Build baseline

npm ci succeeded after Windows native Rolldown file lock resolved; ESLint passed, 33 integrity checks and 54 Vitest tests (14 files), build passed. Vite 8.3.0: 1994 modules, 2.06s bundling, JS 513.16 kB minified /143.37 kB gzip; CSS 113.16/15.90 kB. >500 kB warning. Fonts separate. No production lazy chunk baseline. Do not increase warning limit simply to hide issue.

## Outstanding comparisons

Legacy pan/zoom absent, so N/A rather than invented timings. Isolated graph layout duration, frame rate, 100/200 and 300/600 stress cases not measured; renderer-specific instrumentation to be introduced in 4B/4I, with explicit baseline limitation. Final production chunks, repeated API latency, chart rendering, WS performance, accessibility and full acceptance not yet run. Record comparable method and preserve original data. Do not present synthetic stress fixture as live graph.
