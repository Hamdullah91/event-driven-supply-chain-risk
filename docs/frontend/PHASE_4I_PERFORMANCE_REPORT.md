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
