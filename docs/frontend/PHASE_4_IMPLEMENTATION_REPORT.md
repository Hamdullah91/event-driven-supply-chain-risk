# Phase 4 implementation report — 4A exit checklist

Date: 2026-12-12 PKT. Scope: baseline/preparation only. Source specification: owner-approved PHASE_4_SPECIFICATION.md v2.0, section 6, held in project files. This is an interim implementation ledger, not a release verdict.

## Verified starting point

- PR #5 merged; frozen main adb1a2c2cd8822c77a6292416d667cd94cfdda98.
- Annotated tag frontend-phase3-freeze object 493d0d074cec7642c440c08100345f4b60b267e9 resolves to the exact merge SHA. Merged-main workflow run 48867630967 successful (backend reproducible, frontend npm ci/lint/tests/build/clean tree). Earlier remediation branch exact-head run 48850717817 passed. Owner approved Phase 3 operational research prototype with natural-news classifier limitation, not unrestricted prediction accuracy. No change to main or tag.
- feat/frontend-phase4 created from frozen commit and owner verified clean tracking tree before Playwright installation. Local manifest and lock intentionally changed to install exact Playwright 1.66.0; pending guarded commit. Other local acceptance artifacts preserved using local Git exclude, not deleted.
- 421 local backend tests passed (49.33 s), 411 CI-equivalent local tests passed (43.81 s), both two pre-existing Starlette deprecation warnings. CI exclusions: tests/test_event_classifier.py, tests/test_neo4j.py, tests/test_risk_api_neo4j_integration.py, tests/test_risk_neo4j_integration.py. Frontend frozen baseline npm ci, lint, 33 integrity checks, 54 Vitest tests/14 files, build passed. 508 distinct checks; do not add 411 subset.
- Browser 41/41 scenarios, one Playwright test passed (1.6m) with disabled poller and stable six-Event snapshot. Actual JSON and all 14 screenshots reviewed; 152 HTTP 200, 146 canceled requests, zero uncanceled request failures, zero page errors. See PHASE_4_PERFORMANCE_REPORT.md.

## Section 6 traceability

| ID | Status | Files / evidence | Remaining or limitation |
|---|---|---|---|
| 4A-01 | COMPLETE | PR #5, tag and SHA, run 48867630967, owner terminal; Phase 3 completion/remediation docs | Accepted Phase 3 ML limitation preserved |
| 4A-02 | COMPLETE | App/LiveApp, LiveAppShell, route and Inspector reconciliation, DTO/adapters/hooks/store, live pages/styles, networkLayout, risk stream, package lock, backend schemas/repos/services, tests/CI; PHASE_4_CONTRACT_AUDIT.md, PHASE_4_GRAPH_ARCHITECTURE.md | Future features not implemented |
| 4A-03 | PARTIAL | Contract matrix and source audit, live OpenAPI/graph audit; scripts/audit_phase4a_baseline.py added | Run read-only local raw payload, graph identity/edge direction and numerical contract verification; record findings |
| 4A-04 | COMPLETE | PHASE_4_PERFORMANCE_REPORT.md and PHASE_4_CONTRACT_AUDIT.md; local hardware/runtime and data audit, poller verified disabled | Configured external providers not guaranteed operational |
| 4A-05 | PARTIAL | Controlled browser baseline, 14 screenshots, graph counts, selection/readiness, HTTP timing, bundle measurements | Legacy pan/zoom unsupported (N/A, not pass). Legacy label-layout microbenchmark added (pending local execution); excludes structural positioning/React/paint. Final renderer instrumentation in 4B/4I; no final performance waiver |
| 4A-06 | PARTIAL | Existing local tests and frozen CI; frontend/playwright.config.mjs and frontend/e2e/phase4a-baseline.pw.mjs; controlled run passed; new phase4 CI | Exact local manifest/lock audit, commit, exact-head CI incl Playwright discovery |
| 4A-07 | COMPLETE (design) | PHASE_4_GRAPH_ARCHITECTURE.md; frozen lock and dependency security assessment | Renderer/chart versions and size delta at implementation; targeted security remediation still required before release |
| 4A-08 | COMPLETE | feat/frontend-phase4 created from adb1a2c, tracking verified | No merge or freeze without approval |

## Changes actually made

- ae80172: isolated Playwright config; 59eae05: real local browser baseline harness.
- 65a23cf: baseline performance report; d661420: contract audit; 8432519: architecture design; 0e598bc: controlled evidence review.
- 16aec247: local read-only API and graph audit plus exact Playwright-only package delta check. The new script has not been executed against the owner's environment; no raw assertions reported as passed.
- ab3e1608: new .github/workflows/frontend-phase4.yml, automatically runs reproducible backend and frontend tests on feature-branch pushes; browser discovery only, no fabricated live-stack execution. Production npm audit reported as nonblocking diagnostic at preparation stage, unresolved security findings remain release debt. First push run 48882103713 was in progress when inspected; exact final SHA CI still required.
- e751c6c: isolated timing of the actual legacy label-placement helper using live TSMC graph and real DOM geometry (20 samples per depth). Not yet executed. Legacy pan/zoom is unsupported and therefore not measurable.
- This report: consolidated requirement mapping and milestone plan. No production app source, graph schema, risk model, database records, classifier threshold, or main branch modified.

## Remaining scope and traceability

All later requirements remain open, even when existing baseline behavior is promising. IDs below map to specification sections 7–16; grouping of 4B-04 through 4B-07 uses the shared subsection 7.4 (provisional division of requirements, not a change to scope). Future reports must add actual file/test/evidence links per ID before any completion claim.

| ID | Requirement | Status |
|---|---|---|
| 4B-01 | Renderer boundary/lifecycle | NOT STARTED |
| 4B-02 | Structure focus/data/layout | NOT STARTED |
| 4B-03 | Entity/relationship visual vocabulary | NOT STARTED |
| 4B-04 | Controls/viewport/expansion | NOT STARTED |
| 4B-05 | Canonical selection/Inspector | NOT STARTED |
| 4B-06 | Filters/counts/selection reconciliation | NOT STARTED |
| 4B-07 | Accessible graph/resize/tooltips/legend | NOT STARTED |
| 4B-08 | Structure acceptance | NOT RUN |
| 4C-01 | Origin/metric separation | NOT STARTED |
| 4C-02 | Hop layout/real paths | NOT STARTED |
| 4C-03 | Impact controls | NOT STARTED |
| 4C-04 | Trace/multiple Events | NOT STARTED |
| 4C-05 | Controlled replay | NOT STARTED |
| 4C-06 | Impact acceptance | NOT RUN |
| 4D-01 | Shared charts | NOT STARTED |
| 4D-02 | Risk history | NOT STARTED |
| 4D-03 | Hop exposure | NOT STARTED |
| 4D-04 | Event contributions | NOT STARTED |
| 4D-05 | Global ranking | CONTRACT GAP |
| 4D-06 | Industry matrix | CONTRACT GAP |
| 4D-07 | Chart acceptance | NOT RUN |
| 4E-01 | Geographic data gate | PARTIAL BASELINE ONLY |
| 4E-02 | Map/table | NOT STARTED |
| 4E-03 | Geographic aggregate | CONTRACT GAP |
| 4F-01 | Overview | NOT STARTED |
| 4F-02 | Events | NOT STARTED |
| 4F-03 | Network | NOT STARTED |
| 4F-04 | Companies/profile | NOT STARTED |
| 4F-05 | Risk Analysis | NOT STARTED |
| 4F-06 | Intelligence | NOT STARTED |
| 4F-07 | Search/Inspector/evidence/shell | NOT STARTED |
| 4G-01 | Publication/invalidation | NOT STARTED |
| 4G-02 | Deterministic real-pipeline scenario | NOT STARTED |
| 4G-03 | Runtime safety | NOT STARTED |
| 4G-04 | Real-time acceptance | NOT RUN |
| 4H-01 | Contract implementation protocol | NOT STARTED |
| 4H-02 | Data-quality analysis | PARTIAL BASELINE ONLY |
| 4I-01 | Graph/React performance | NOT STARTED |
| 4I-02 | Bundle/dependency security | PARTIAL BASELINE ONLY |
| 4I-03 | Benchmarks | PARTIAL BASELINE ONLY |
| 4J-01 | Frozen design tokens | NOT STARTED |
| 4J-02 | Visual audit | PARTIAL BASELINE ONLY |
| 4J-03 | Responsive acceptance | NOT RUN |
| 4J-04 | Accessibility | NOT RUN |
| 4K-01 | Test layers/evidence | PARTIAL BASELINE ONLY |
| 4K-02 | Mandatory browser acceptance | NOT RUN |
| 4K-03 | Visual regression | NOT RUN |
| 4K-04 | Full-stack evaluation/research claims | NOT RUN |
| 4K-05 | Verification/status rules | NOT RUN |

P4-T01, T02, T03, T04, T05, T06, T07, T08, T09, T10, T11, T12, T13, T14, T15, T16, T17, T18, T19, T20, T21, T22, T23, T24, T25: final acceptance NOT RUN. Initial Phase 4A browser smoke/benchmark is not a substitute. C01/C02 verified; C03/C04 partially evidenced; C05–C40 remain open for final-head audit (including retesting inherited invariants). No scope deferrals approved. Sequence 4A -> 4B -> 4C -> 4D -> 4E (conditional) -> 4F -> 4G -> 4I -> 4J -> 4K, with 4H extensions only when required by dependent milestones and early tests throughout. Owner permission required before 4B.

## Exit gate and execution boundary

1. Pull feature branch without overwriting the local package changes.
2. With backend/Neo4j running and poller disabled, run python scripts/audit_phase4a_baseline.py from root. It reads actual graph and API, checks IDs/edges/path factors/history and flags test-like Event metadata, and checks local dependency delta. No secrets/raw articles or writes. A nonzero exit is a blocker requiring review.
3. Run only the new local layout benchmark with npx playwright test e2e/phase4a-legacy-layout.pw.mjs --output <separate temporary directory> from frontend. Then verify diff, stage only frontend/package.json and frontend/package-lock.json, commit and push if the audit passes. Remote CI can then run without the owner repeating all frontend/backend commands. No need to repeat successful browser benchmark.
4. Review local output, exact-head remote CI, and record measured label placement and explicitly distinguish unsupported legacy pan/zoom and uninstrumented whole-layout/paint. Finalize 4A statuses only from observed evidence. No production feature implementation before exit gate.

## Outstanding risks

Actual topology two SUPPLIES edges, no live H3; weights default 1.0, five of six Events unknown severity, test-like high-severity contribution visible, raw provenance classification pending. Geography presence/range not factual accuracy. React Router 2 high production vulnerabilities; dev tooling critical/high/moderate findings; do not expose vulnerable dev server, do not blanket force-upgrade. History repository applies row limit before strongest-path per Event reduction; investigate bounded-series semantics before chart work. Structure relationship IDs include Neo4j elementId and are snapshot-local, not guaranteed across graph rebuilds; path node-only contract lacks exact edge IDs. Network path query caps at 500 paths without ordering/truncation metadata; do not advertise completeness for arbitrarily dense graphs. No live agent inference in 4A suite. No full graph hash or actual WS publish test in baseline. These are recorded limitations, not silently passed final requirements.

Verdict: 4A INCOMPLETE pending local contract/package output, exact-head CI and measurement limitation acknowledgement. No 4B activity authorized by this report.
