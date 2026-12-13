# Phase 4 final audit — PRE-RELEASE, not frozen

## 1. Executive verdict and Git state

Owner authorized 4K after 4J closure f4395f6; closure CI 49036398026 succeeded. Base: main adb1a2c2cd8822c77a6292416d667cd94cfdda98, Phase 3 annotated tag frontend-phase3-freeze object 493d0d074cec7642c440c08100345f4b60b267e9 resolving to base. Branch feat/frontend-phase4; 10/11 milestones closed by count. No main merge/tag. 4K code and hosted evidence ready; final actual environment acceptance and approval outstanding. Not a finished FYP claim.

4K changes: 6d58bdf tightened generated Cypher and restored legacy DB tests on disposable Neo4j; 5b6e2d3 added release browser cases, pointer directory context fix, safe links and evaluation harness; 0f4a8ce resolved five false-positive validator failures and viewport-sensitive pointer setup; 19c1ed2 added configured-secret asset audit, final local runner, model/graph evaluation enrichment and provider path checks. No risk formula, trained model, research records, or frozen demo source changed. Conservative lexical Cypher guard rejects unsupported forms, enforces terminal bounded LIMIT and combined traversal budget; not a complete parser or database least-privilege proof. See tests/test_cypher_validator.py. Directory hidden selection now clears consistently for pointer and keyboard. Unsafe links rejected at adapter/display boundaries.

## 2. Traceability and contract changes

Individual 4A-01–4A-08 and 4B-01–4J-04 mappings: [implementation report](PHASE_4_IMPLEMENTATION_REPORT.md), which links each milestone report. These are milestone-level closures, not automatic final re-certification. Earlier approved additive ranking/matrix, geography, real-time invalidation, typed Agent canonical_paths and Event graph_associations contracts are documented in PHASE_4_CONTRACT_AUDIT.md and 4D/4E/4G/4H reports; no 4K schema expansion. Existing clients retain earlier fields. See [architecture](PHASE_4_GRAPH_ARCHITECTURE.md), [browser register](PHASE_4_E2E_ACCEPTANCE.md), [performance](PHASE_4_PERFORMANCE_REPORT.md).

| ID | Files/action | Status |
|---|---|---|
| 4K-01 | pytest/Vitest/Playwright, real Neo4j/HTTP/native WS; frontend-phase4 workflow and actual isolated legacy DB tests | PASS hosted; local trained model required |
| 4K-02 | PHASE_4_E2E_ACCEPTANCE.md individual T01–T25, phase4k-release and inherited browser suites | PARTIAL; final actual provider/research/reference checks |
| 4K-03 | phase4j-visual and release screenshots, before/candidate/demo comparison and reviewed 4J baselines | PARTIAL; final actual review |
| 4K-04 | scripts/evaluate_phase4k.py, controlled pipeline and performance outputs, historical classifier evaluation | PARTIAL; final local model/graph/provider/latency |
| 4K-05 | run_phase4k_acceptance.ps1, audit_phase4k_build.py, exact CI and manifest | PARTIAL; exact owner evidence and release approval |

Graph/Impact: Cytoscape isolated renderer identity and canonical directed edges; Structure traversals not risk exposures; radial hops derive from backend and do not count AFFECTS as supply hop; separate Event propagated risk, Company transmission and aggregate risk. Charts consume authoritative values, history reconstructed, contributions not additive attribution. Geographic city points/table only; aggregate deferred with owner approval (4E-03). Six existing pages, canonical Inspector and explicit demo only. Controlled provider planner actual graph proof differs from external inference. See T01–25 for evidence and limits.

## 3. Evaluation (4K-04)

### Fresh hosted NLP and arithmetic reproduction

At 0f4a8ce backend job 150837108383: [offline evidence](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923023/artifacts/16644375754). spaCy 3.8.16, en_core_web_sm 3.8.0. Annotated balanced SEC sample SHA256 af6b98c306355682523c4e061302a683abb85980eff338c26e6abdf148ede42b. 100 reviewed sentences, 16 positive, 22 gold relation instances; TP12 FP0 FN10, precision 100%, recall 54.55%, F1 70.59%, exact sentence agreement 92%. Small selected benchmark of extraction+resolution; not independent NER accuracy or universal precision. Earlier 250-example sparse benchmark yielded TP0 FP0 FN2, 99.2% sentence agreement but zero relation F1: accuracy alone misleading. See mismatches artifact. No relabeling or invented ground truth.

Independent expected severity × product(weights) × 0.7^(hop-1) for hop 1–3, all 12 matched engine (tolerance 1e-12):

| Scenario | H1 | H2 | H3 |
|---|---:|---:|---:|
| Outage | .7125 | .4239375 | .2225671875 |
| Supplier failure | .675 | .378 | .18522 |
| Trade restriction | .425 | .223125 | .101521875 |
| Embargo | .95 | .5985 | .3561075 |

Controlled real pipeline separately checks strongest paths, directed supply, default weights, multi-event aggregation, native publication and exclusions; 4G report records D=.147 then .230594 after second Event, unknown Event adds zero. This proves controlled mathematical/operational behavior, not prediction of actual losses/disruption accuracy.

### Trained classifier — historical, final local rerun pending

Stored evaluation: 437 raw samples (312 synthetic,120 manual,5 Reuters); held-out 44 (35 synthetic,8 manual,1 Reuters). 37/44 correct, accuracy 84.09%, macro precision 88.19%, recall 84.52%, F1 84.10%, weighted F1 83.61%. Rows true and columns predicted in class order SUPPLY_DISRUPTION, REGULATION_CHANGE, FACILITY_OUTAGE, TECHNOLOGY_EMBARGO, TRADE_POLICY_CHANGE, QUOTA_CHANGE:
```
6 0 1 0 0 0
0 6 0 0 0 1
0 0 7 0 0 0
0 1 0 6 0 0
0 1 0 0 4 3
0 0 0 0 0 8
```
Supports 7/7/7/7/8/8. Trade policy recall 50%; three misclassified quota. Historical model SHA c3510fc72a38f91289226ba87926f2b1bd36fbd75ebd87b476ae947cad696486; tokenizer SHA d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66. Previously confidence .20959–.44704, median .27505, none >=.70. Owner approved .25 for demonstration; not calibrated probability, not severity, not reliable natural-news filtering. Earlier news evaluation accepted irrelevant/misclassified articles; no credible natural-news detection accuracy established. Final local runner repeats stored token inference and runtime text inference, hashes weights/split/tokenizer, reports actual threshold, support and confidence acceptance. No downloading/retraining or synthetic substitution.

### Research graph — historical, final snapshot pending

4H actual owner audit: 101 nodes /119 relationships, 51 Company,13 Facility,11 Location,6 Country,6 Event,3 Industry,3 Material,6 Product,2 Technology; only 2 SUPPLIES edges vs 11 DEPENDS_ON. 49 Company origins have no downstream reachable shortest path, one H1, one H2, none H3. Both SUPPLIES lack stored weight (engine default 1). Five of six Events unknown, four unlinked, five without occurrence. Evidence availability 116 available/3 partial; see 4H report for missing-property counts. 4E map context 13 facilities, 11 locations, six companies with facilities; not point-level fact validation. Final read-only audit includes canonical duplicate rejection, orphan and outside-rule counts, industry/cross-industry coverage, provenance and graph fingerprint before/after. Parallel relationships not inherently duplicate factual claims. No graph expansion or artificial links to improve statistics.

### Runtime and frontend

Exact verified 0f4a8ce: 462 reproducible backend tests/1 warning, four additional legacy actual database tests (three files) on isolated DB; remaining excluded file tests/test_event_classifier.py (local trained artifact). 86 frontend tests/20 files, 33 Phase 2 integrity checks; lint/build, npm audit0. Three renderer, four synthetic performance, eleven isolated API/browser, three actual isolated benchmark/lifecycle, one controlled Event pipeline/browser, eight live visual plus one separate demo acceptance case; two baseline screenshot cases. Intentional mode/diagnostic skips, not missing functionality silently marked passed. [CI](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923023), [visual](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49037923067). Build initial JS382.38kB/117.08 gzip, CSS52.45/9.20. 19c1ed2 frontend job150838719509 passed including 94-asset scan, no findings, zero configured secret names present in CI. Earlier 4I owner actual depth3 median1067.2ms cold,66.2ms selection; Overview852.6ms, all tested actual cold <=2s. Dense synthetic selection110/152.9ms missed proposed100ms, B sync506.6ms; explicitly accepted for 4I milestone, no final gate waiver. Final local reference results and actual provider response required. Hosted actual Neo4j fixture API latency and resource tests are not owner's machine or research dataset. See performance report and linked artifacts.

## 4. Completion criteria (spec §20)

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| C01 | Frozen Phase 3 base | PASS | 4A verified PR #5, tag, merged CI |
| C02 | Feature branch from freeze | PASS | 4A branch ancestry and owner clean tracking |
| C03 | Contracts audited | PASS | 4A/4H contract and graph reports |
| C04 | Baseline evidence | PASS | 4A performance report, historical local 41 scenarios |
| C05 | Renderer lifecycle | PASS | T04/T05/T25 hosted functional disposal |
| C06 | Structure depth | PASS | T03 |
| C07 | Canonical selection | PASS | T04 |
| C08 | Viewport controls | PASS | T05 |
| C09 | Filters/reconciliation | PASS | T06 |
| C10 | Backend-hop radial layout | PASS | T08 |
| C11 | H0–H3 and multiple origins | PASS | T08 controlled |
| C12 | Metric separation | PASS | T11 |
| C13 | Exact path/selection | PASS | T09/T17 controlled |
| C14 | Replay/reduced motion | PASS | T09 |
| C15 | Backend trace/evidence | PASS | T10 |
| C16 | Event-derived history | PASS | T14 |
| C17 | Scoped hop exposure | PASS | T14 |
| C18 | Non-additive contributions | PASS | T12/T14 |
| C19 | Ranking/matrix | PASS | 4D/T14 |
| C20 | Geography | PASS supported; N/A — APPROVED DEFERRAL aggregate | 4E/T15 |
| C21 | Six integrated pages | PASS hosted | 4F/T23 |
| C22 | Events styling and semantics | PASS hosted | T07/T23 |
| C23 | Company workflow | PARTIAL | T02 final actual pagination |
| C24 | Actual Intelligence | BLOCKED | T16/T17 actual provider |
| C25 | Real-time preservation | PASS | T19/T20 |
| C26 | Controlled scenario harness | PASS | T18 |
| C27 | Isolation, errors, security | PARTIAL | T21/T22 and hosted build scan pass; actual configured secret scan pending |
| C28 | Responsive | PASS hosted | T23 |
| C29 | Accessibility | PASS tested scope | T24 |
| C30 | Performance/stress | PARTIAL | T25 final local repeats and 4I timing residuals |
| C31 | Bundle/dependency/request bounds | PASS hosted | npm audit0, build and benchmark; no exhaustive security guarantee |
| C32 | Existing regression suite | PASS hosted | 33 integrity, 86 frontend tests |
| C33 | New Phase 4 tests | PASS hosted | 462 reproducible backend and 4 isolated legacy DB, frontend and browser suites |
| C34 | Mandatory browser/visual | PARTIAL | T01–25 register; local/provider and visual review pending |
| C35 | Actual pipeline/WS proof | PASS controlled | T18/T19; native socket |
| C36 | Runtime dependencies/full tests | PARTIAL | Hosted green, model tests only exclusion, actual local model/provider pending |
| C37 | Exact-head CI/clean tree | PARTIAL | 0f4a8ce green; later exact-head runs and owner synchronized clean tree required |
| C38 | Final system evaluation | PARTIAL | Offline evaluation reproduced, actual graph/model/latency pending |
| C39 | Documentation/demo/thesis | PARTIAL | Reports and reproduction ready, final local evidence to incorporate |
| C40 | Independent approval/merge/freeze | BLOCKED | No mandatory gate waived; owner approval then merged-main verification and tag |

## 5. Reproduction and final defense

One local batch on synchronized clean feature branch, existing .venv, running research Neo4j, trained artifact and configured external provider:
```powershell
git pull --ff-only origin feat/frontend-phase4
powershell -NoProfile -ExecutionPolicy Bypass -File ".\scripts\run_phase4k_acceptance.ps1"
```
Dedicated ports 18000/15173, process-scoped environment, disabled poller, read-only graph fingerprints, no graph seeding, explicit Edge browser. Archive on Desktop phase4k-<shortSHA>-evidence.zip; upload even when a substep fails, review manifest and per-test JSON/PNG. No independent reruns requested. Hosted disposable controlled-runtime workflow remains separate and never writes research DB. Actual provider question may incur existing provider usage; unavailable/partial responses recorded, not replaced. Do not share .env, raw tokens, or model files.

Defense order: Overview health → canonical Event confidence vs severity → Structure direction/depth/evidence → labeled controlled H0–H3 Impact and trace → Company history/contributions/ranking → geography limitations → real Agent query and canonical navigation when supported → controlled live EventPipeline/WS, stale notice and explicit Refresh → evaluation and limitations. Use actual services, not a demo screenshot as real evidence. Architecture flow in README and graph architecture report.

## 6. Open gates and decisions

4E-03 geographic aggregate is explicitly deferred; no fake map aggregate. Optional P2 export/minimap enhancements not included and no separate approval of non-inclusion recorded; confirm optional scope at release approval. Source accuracy, sparse graph, uncalibrated confidence, unknown severity, configured external service availability, historical dense timing misses and measured-only accessibility remain documented. No claim of real-world loss prediction, universal performance, or WCAG certification. C40 remains blocked until final evidence, independent review, owner approval, merge and post-merge verification. No freeze on any unproven mandatory criterion.

## Local acceptance recovery checkpoint — af20afb

Exact implementation af20afb913460f88ab180e00742c21c2b1263b1d: inherited workflow 49039171099 and visual workflow 49039171040 all five jobs success. Owner terminal shows npm audit0, 86 frontend/33 integrity, build, product/provider 2, contracts 2, release 2, visual 8 with intentional demo skip, performance 7 with intentional diagnostic skip. Actual Agent HTTP200 and NVIDIA/Samsung adjacency verified. Research graph after audit 101 nodes/119 edges, no missing/duplicate canonical identities or outside-rule relations, four orphan Events. Before/after equality, classifier evaluation and exact manifest await recovered archive. Actual median readiness Overview693.2ms, depth1/2/3 1264.7/1570.5/1761.9ms, selection40.9/68.7/91.8ms. Depth2 readiness p95 2661.4ms; dense synthetic selection105.1/256ms, cold1761.8/2408.6ms, sync373/929.1ms, layout.run209.1/489.6ms. Both lifecycle runs disposed12/12, actual peak1 native socket, no settled node/listener growth. These regressions/variability are not waived. One credential literal match for NEO4J_PASSWORD remains an unresolved security gate (possible coincidental string, not established exposure). Windows Desktop destination locked; original manifest/evidence retained in TEMP if script reached archive operation. Recovery adds non-overwriting unique verified ZIP and filename/hash/count-only scan diagnostics; never prints matched values, does not change original manifest or rerun browser/graph tests. No runtime application changes, no merge/freeze. Owner should not share password or publish the suspect bundle. Review recovered evidence before closure.


## Owner evidence independently reviewed — af20afb

Recovered ZIP 13,446,202 bytes, SHA256 8b3042c8a2e7dd80e6ca90b20f8931f62e7c15c51e6085c89cd6dedf2d5c5040, CRC clean. Exact start/end head, clean tree, 16/17 manifest checks passed; five Playwright .last-run records passed, 102 PNG files. 71 measured live surfaces, 13,762 CSS text observations and 4,394 AX controls, zero contrast/overflow/unnamed failures. Reviewed desktop and phone contact sheets. Actual Agent non-intercepted HTTP200 PARTIAL, NVIDIA→Samsung Electronics DEPENDS_ON canonical direction/id independently verified, source SEC_EDGAR filing 0001045810-26-000021, no linked Event, no invented disruption. Actual T02 directory pagination and T13 pointer clearing passed, actual graph depth 7/7,30/39,46/57. All model/graph/offline evaluation statuses PASS. Exact weights/tokenizer hashes match historical; 44/44 runtime token and prediction parity, confidence delta0, held-out accuracy84.09%, macro precision88.19/recall84.52/F1 84.10, weighted F1 83.61, 31/44 accepted at .25 and 0/44 at .70. 35 synthetic/8 manual/1 Reuters. Local spaCy benchmark same counts and 12 mathematical scenario values, local annotation byte SHA69ad4288b5743b557367760d5f553c24e620e12baffc874483eaef09af18c5ee differs from Linux; line ending/platform difference possible, not proven. Graph before/after identical SHA40c5806916c995ecbce0cc0c2c557e16035bb58b66d8d3fbd3b2f3946a4cb16f, 101 nodes,119 relationships, 0 duplicate canonical/0 outside rules, 4 orphan Events; missing weights/provenance and sparse reach unchanged. Actual benchmark medians from previous checkpoint, dense misses retained; Vite proxy ECONNRESET observed between visual contexts, no failed browser assertion. No claim universal smoothness. Original scan FAIL, follow-up 247a3f5 identifies three literal matches in entry asset, not proof of credential injection. Docker Compose previously had a committed default credential; replace with required local environment interpolation, no database recreation. Targeted local helper explicitly rotates existing local account with hidden password entry and parameterized system query, verifies new auth and old rejection, compares original build to independent nonsecret-canary build, checks no canary/new configured credential in final bundle, reruns read-only graph fingerprint only. No browser/model rerun; no raw env/secret/asset shared. No automatic database reset or merge. If rotation/scan/fingerprint fails, keep security gate open. Local user must authorize by running --rotate and entering new password. Existing backend processes must be restarted with new config before use. Final CI and independent release approval still required.

### Security helper preflight follow-up

Owner execution at 2259c29 stopped before credential entry with generic RuntimeError; no rotation stage reached, exact cause not established. Disposable CI parameterized rotation step succeeded. Helper now emits only static shareable local-check diagnostics, handles equivalent inherited Neo4j settings within the child process (conflicting settings still fail closed), and verifies the accepted research graph fingerprint before altering authentication. No relaxation of secret scan, branch/clean-tree, local-only or graph fingerprint gates. No new application code, graph records or model changes. Do not rerun broad acceptance.

### Local canary proof and generated-credential option

Owner's two local attempts at 9e5a574 authenticated successfully, matched the accepted graph fingerprint, and produced byte-identical production assets using three replaced secret canaries. Zero canary occurrences; the original literal appeared three times in both builds. This supports an incidental public string match rather than environment-dependent secret injection in the tested build; it does not make the old credential safe. Both attempts stopped before rotation at manual password/configuration validation with ValueError (precise cause not established). Add explicit --rotate --generate mode to create a cryptographically random local password without typing/confirmation, validate dotenv round trip including UTF-8 BOM, preserve recovery configuration if rollback cannot be confirmed, and report static input errors. Generated value is never printed or uploaded; saved in ignored root .env. Existing PowerShell environment may retain the old value; clear Neo4j overrides in that terminal after a successful targeted check and restart any existing application processes. No further broad acceptance tests required. Exact security gate remains open until successful rotation and final scan/fingerprint evidence. 9e5a574 all four CI jobs passed, including disposable rotation.
