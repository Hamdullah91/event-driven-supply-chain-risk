# Phase 4K — browser acceptance register

Status at 13 December 2026 PKT: hosted acceptance passed at runtime revision 0f4a8ce73341a8b029c9def977d010c670707569; final owner-environment checks outstanding. See [inherited CI](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923023) and [visual CI](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923067). Later revision 19c1ed2 adds evaluation/secret scan and the local harness; see [CI](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49038419930) and [visual CI](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49038419920) for exact results. The following is a scoped acceptance register, not a declaration that all mandatory gates are closed.

## Evidence and commands

Hosted commands are in .github/workflows/frontend-phase4.yml and the visual workflow. Playwright files below are relative to frontend/e2e; run using the matching managed real/isolated environment (not a production database seeded with fixtures). Artifacts for 0f4a8ce:
- [Actual isolated API/browser](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923023/artifacts/16644221653), [real controlled pipeline](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923023/artifacts/16644355762), [renderer](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923023/artifacts/16644150465).
- [Performance](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923023/artifacts/16644145847), [visual before/after/demo](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923067/artifacts/16643701880).
- Actual local historical evidence and screenshot review: individual PHASE_4B–4J reports; no historical result is relabeled as a new exact-head test.
- Final owner command: from synchronized clean feature branch, run scripts/run_phase4k_acceptance.ps1. Manifest includes exact SHA, environment, outcomes and evidence. No research DB writes, no poller, no fixture seeding; database-writing tests already run on hosted disposable DB.

## Mandatory scenarios (spec §16.2)

Each row identifies the exercised action (test source), expected behavior and observed evidence level. PASS refers to the stated scope; PARTIAL/BLOCKED are open release gates where applicable.

| ID | Test file(s) / action | Expected and observed | Status |
|---|---|---|---|
| P4-T01 | phase4k-release, phase4f-product | Typed search to exact Inspector/Profile; rapid/empty search and injected 503 recovery without fixtures; hosted assertions passed | PASS (isolated real API and controlled failure) |
| P4-T02 | phase4f-product, phase4k-release | Search, distinct directory/profile identities, Structure and sparse company; hidden pointer selection clears. Earlier actual 51-company pagination passed; hosted small fixture cannot prove multi-page owner data | PARTIAL — final actual pagination |
| P4-T03 | phase4k-release, phase4b-renderer | Depth 1/2/3 actual query parameter, exact API counts, bounded Expand and same focus reset passed | PASS (isolated) |
| P4-T04 | phase4k-release, phase4b-renderer, phase4h-contracts | Actual canvas node/edge pointer, canonical ID/direction, keyboard and exact parallel relationship IDs; passed after fixing viewport-sensitive click setup | PASS (isolated) |
| P4-T05 | phase4b-renderer, phase4i-performance, phase4k-release | Actual pan/zoom, fit/center/reset and resize; renderer identity/layout unchanged on resize; historical local live graph tested | PASS (hosted tested controls) |
| P4-T06 | phase4b-renderer, phase4k-release, phase4c-isolated | Filter counts, keep valid selection, clear hidden selections/path, reset; assertions passed | PASS (hosted) |
| P4-T07 | phase4c-isolated, phase4f-product | Actual persisted controlled Event detail and exact Event Impact, unknown not confidence; invalid ID no fallback | PASS (isolated) |
| P4-T08 | phase4c-isolated, phase4g-controlled | Backend H0–H3, multiple direct origins, exact paths, H4/unrelated exclusion; no AFFECTS hop inflation | PASS (controlled real DB) |
| P4-T09 | phase4c-isolated, phase4j-visual | Path emphasis, ring vs hop, Clear Highlight and controlled replay/reduced motion; hosted tests passed | PASS (controlled) |
| P4-T10 | phase4c-isolated, phase4g-controlled | Exact backend trace and Event identity, independently checked arithmetic, evidence display, no UI authoritative recalculation | PASS (controlled) |
| P4-T11 | phase4c-isolated, phase4f-product | Structure/Company/Event origin transitions; distinct transmission, propagated and current risk; hosted cases pass | PASS (isolated) |
| P4-T12 | phase4f-product, phase4c-isolated | Exposure opens exact canonical Event; second contribution opens its own Event; not exposure ID | PASS (isolated) |
| P4-T13 | phase4f-product, phase4k-release, phase4c-isolated, phase4h-contracts | Relationship→Events, hidden directory selection clears, direct/depth/hop routes, Back and Inspector actions tested; not every possible Forward/compatible/removed-target combination independently re-enumerated | PARTIAL — review final route evidence |
| P4-T14 | phase4d-analytics-isolated, phase4f-product | Backend history reconstruction, counts, contributions, ranking/matrix and chart/table access; hosted pass | PASS (isolated) |
| P4-T15 | phase4e-geography-isolated, phase4e-live, phase4j-visual | Known/missing locations, filters, Facility identity, no invented points, table; aggregate metric absent as approved | PASS map/table; aggregate N/A — APPROVED DEFERRAL |
| P4-T16 | phase4f-product | Controlled Agent loading/error/retry and grounded response UI passed; historical actual provider HTTP200 partial evidence; actual configured provider after validator change cannot be run hosted | BLOCKED — final non-intercepted provider required |
| P4-T17 | phase4h-contracts, phase4f-product | Exact typed canonical path from actual validated Neo4j path, edge direction, path highlight; name-only response limitation. Final external provider path evidence still required where supported | PARTIAL — controlled path pass, actual provider pending |
| P4-T18 | phase4g-controlled / scripts/phase4g_controlled_runtime.py | Actual poll_once→Event persistence→risk→native WS with controlled classifier/article boundary; H0–H3, dedup/H4/unrelated assertions passed | PASS (controlled actual stack, not natural news) |
| P4-T19 | phase4g-controlled | Active Impact route/path/selection/viewport preserved, stale notice, explicit relevant refresh; pass | PASS (controlled actual stack) |
| P4-T20 | phase4g-controlled, phase4i-performance, WS unit tests | Reconnect and refresh reconciliation, bounded retry, single live connection/lifecycle; malformed frame guards | PASS (tested scope, not lossless guarantee) |
| P4-T21 | phase4k-release, phase4f-product | Controlled HTTP503 on five real API routes and actual recovery; Agent controlled error/retry; no demo substitution | PASS (controlled failure) |
| P4-T22 | phase4k-release | Invalid Company/Event/Structure/Event Impact and unsupported Facility Impact fail honestly; no substituted graph | PASS (isolated) |
| P4-T23 | phase4j-visual | All six pages, 1920/1440/1280/1024/768/390 widths, Inspector and event styling; exact hosted visual rerun passed | PASS (hosted); final owner review pending |
| P4-T24 | phase4j-visual, phase4b-renderer, phase4d-analytics-isolated | Keyboard, graph list/table, focus/drawer, contrast and reduced motion passed measured audit | PASS (tested scope, not WCAG certification) |
| P4-T25 | phase4i-performance, phase4k-release, phase4g-controlled | Hosted performance and disposal tests, no observed duplicate-key/router/page exceptions or unexpected external HTTP; actual reference performance rerun pending; historical dense timing misses retained | PARTIAL — reference-device evidence and disposition |

Additional checks: phase4f-product and phase4h-contracts cover canonical Event associations, explicit navigation, filter clearing, typed Facility, health and evidence. phase4j-visual uses an explicit separate demo build with zero API/WS observations. phase4k-release tests unsafe source URL rejection and literal text rendering. tests/test_cypher_validator.py checks conservative read-only bounded syntax; production bundle scan at 19c1ed2 checked 94 assets / 36 text assets with zero findings; zero configured secret names in hosted environment, so configured-local-secret check remains required. No security certification or claim of exhaustive scanner/parser proof.

## Visual gate

Same deterministic baseline (Phase 4I) and candidate dataset, viewport and browser workflow; 24 baseline, 71 candidate and 6 demo screenshots captured at 0f4a8ce. Baseline 2, candidate 8, demo 1 passed in their respective modes (mode skips intentional). Previous 4J contact sheets reviewed; final 4K re-run and new depth/503/1024 Inspector captures provide regression evidence. This is scenario/assertion-based visual acceptance, not a pixel-diff certification. No blind baseline replacement. Final owner visual evidence, actual data and visual review still open. Existing contrast and overflow checks apply to measured surfaces. Historical 4G stale state and controlled Agent/error workflows supplement the current matrix.

## Release disposition

No failed final hosted test at 0f4a8ce. The earlier validator false positive and viewport-sensitive test setup were corrected, not bypassed. Open mandatory local/provider/reference-device and final audit gates prevent freeze. One owner evidence archive is required; then review and fix actual remaining defects, obtain explicit independent approval and only then merge/tag. No automatic merge.

### Subsequent regression investigation

19c1ed2 inherited run 49038419930: frontend/backend/controlled pipeline passed, isolated job failed at actual canvas pointer assertion (expected OPERATES, selected overlapping SUPPLIES). Visual run 49038419920 passed. The follow-up test keeps the exact requested keyboard/list and deterministic pointer checks, and independently resolves the actual real-graph pointer hit to a returned relationship and asserts its canonical Inspector ID and direction. Up to six visible midpoint candidates; at least one actual edge hit is mandatory. Attempts recorded. No runtime change, no retry of the entire suite, no ignored unknown relationship. Final exact-head CI required.
