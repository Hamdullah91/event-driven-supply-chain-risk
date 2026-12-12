# Phase 4F — Six-page product integration (in progress)

Owner authorized 4F; 4E closure head f1542c2 CI 48970601767 completed successfully. Scope section 11 of Phase 4 specification v2.0. Preserve six routes, no separate geography page, no new risk engine, no main changes. 4G and final performance/security/accessibility acceptance remain separate.

Audit: Overview still carried obsolete no-ranking contract gaps after 4D, feed click navigated instead of inspect, selected Event path not linked exactly. Events existing master-detail dark controls retained but missing canonical ID/source in row, time/clear filters and actual graph context; payload affected entities sparse. Use already bounded /api/v1/geography and Event Impact, not new inferred graph records. Overview uses actual complete-population ranking, Company count and persisted Event count, explicit active unavailable; critical count derived only when memberships nonoverlapping, no inferred unique total if overlapping. Selected feed row opens Inspector, explicit Event and exact target/path links. Health configured vs reachable distinct, scoped last update. Safe source URLs http(s) only. Event graph associations separate from payload, explicit occurrence and affected links, no location inference. Time filter applies only to finite loaded page and returned timestamps. Hosted and actual live acceptance pending. No actual Agent provider claim.

## Hosted defect discovery

Run 48972053078: backend 437 pass, frontend 75/19 files, lint/build and 33 integrity +3 Structure browser pass. All seven existing isolated Impact/analytics/geography cases passed; new cross-page test reached Company directory and failed (8 rows for 7 unique Companies). Actual repository projected DISTINCT company plus industry_id, causing one row per membership and count/pagination mismatch; Company detail previously chose arbitrary single membership. Corrected both list/detail to collect memberships by Company node before pagination/related entity expansion, preserve all sorted distinct industry_ids in additive optional field, singular industry_id only when exactly one known membership (multi/no membership => null), stable name/ID ordering, same filter/count semantics using membership inclusion. UI displays complete IDs; no primary industry invented. Cross-page test checks unique list IDs, all returned memberships against ranking, exact filtered directory and profile parity. Overview unique critical count uses bounded filtered total when industries overlap, not membership sum. Directory selection clears when excluded; incompatible risk lens selections clear. No risk engine or graph mutation. Earlier build TS18048 in intraday labels fixed with explicit numeric guards.


## Integrated implementation and hosted acceptance

Code/test head ae144bc; workflow 48972620695. Frontend job 150626676479 succeeded: 75 tests / 19 files, lint, production build, 33 integrity checks and three Structure browser cases. Isolated Neo4j/API/Chromium job 150626676501 succeeded: eight cases in 38.6s (two Impact, two analytics, three geography, one six-page product). Product case 9.3s, Chromium 160.0.8195.19, synthetic graph 7 Companies / 4 Events, primary p4c-b, sparse p4c-unrelated, selected Event p4c-empty; zero page errors and duplicate-key warnings. Final full backend job 150626676260 was still installing requirements at this report snapshot; 437 tests passed at pre-directory-fix head 5894fa0. Two repository regression tests added at ae144bc; do not count them as passed until exact-head job completes.

| Item | Implementation | Acceptance |
| --- | --- | --- |
| 4F-01 | Overview real company/Event/exposure counts, complete-population ranking and exact propagation links; unique critical count with overlapping industries via bounded filtered ranking; service health distinction | Hosted pass; local pending |
| 4F-02 | Event ID/source/timestamp, finite-page time/severity filters, clear/reset selection, graph occurrence vs affected context and exact Event Impact | Hosted pass; local pending |
| 4F-03 | Existing shared Structure/Impact renderer, explicit refresh/freshness, exact cross-page target navigation | Hosted pass; local pending |
| 4F-04 | Backend directory filters, unique Company rows and complete industry membership IDs, profile history, canonical facility context, individual exposure trace and exact Event inspection | Hosted pass; actual 51-company pagination/local pending |
| 4F-05 | Separate Network/Geography/Heatmap lenses, preserved company/hops, intraday UTC labels; geography risk aggregation remains approved deferral | Hosted pass; local pending |
| 4F-06 | Example questions, input guards, provider configuration vs reachability, retry, grounded response and exact Event links | Controlled UI error/retry/response pass; actual Agent provider acceptance pending |
| 4F-07 | Six-route shell, collapse/expand, typed global search with stale-query guard and focus restoration, contextual Inspector, safe http(s) source links | Hosted pass; local visual/accessibility evidence pending |

Hosted case exercises ranking/count parity including overlapping memberships, exact industry filter/search/profile parity, Event filtering and canonical Impact navigation, Event layouts at 1440/1280/1024, distinct profiles and exact contribution Event links, lens isolation, controlled Agent 502/retry/partial response (literal script text, not executed), search replacement/empty result, Inspector focus restoration, sidebar controls, six navigation destinations, independent controlled ranking failure and unchanged Event ID/severity/timestamp snapshot. Controlled Agent and ranking failures are test interceptions, not evidence of an actual provider call or production outage. 12 hosted screenshots generated; not independently visually reviewed. Existing WebSocket proxy EPIPE/ECONNRESET warnings remain for 4G. Exact Agent path highlighting cannot be verified from names-only dependency_paths; no false canonical IDs invented. Typed path extension remains a contract limitation.

## Actual local acceptance

Run from activated project venv with Docker Neo4j available and existing pollers disabled:
```powershell
Set-Location "D:\FYP\event-driven-supply-chain-risk"
git pull --ff-only origin feat/frontend-phase4
if ($LASTEXITCODE -ne 0) { throw "Git synchronization failed" }
powershell -NoProfile -ExecutionPolicy Bypass -File ".\scripts\run_phase4f_acceptance.ps1"
```
Script starts dedicated loopback backend/frontend on 18000/15173, refuses occupied ports without killing unrelated processes, restores process environment, disables its poller, installs nothing, archives evidence on Desktop as phase4f-live-evidence.zip. Default managed-server path verified in hosted run; dedicated-port Windows script pending actual execution. Generic product case plus actual non-intercepted Agent query (NVIDIA/Samsung Electronics). Provider failure yields BLOCKED evidence and a skipped case, not a successful provider gate. Returned dependency names checked for adjacency against actual Neo4j-backed Structure response; exact direction and textual claim review remain necessary. Review archive, screenshots and terminal before closure. Main remains adb1a2c2cd8822c77a6292416d667cd94cfdda98. No 4G started or merge authorized.
