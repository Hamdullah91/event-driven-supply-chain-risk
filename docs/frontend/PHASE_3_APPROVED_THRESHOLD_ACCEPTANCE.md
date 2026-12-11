# Approved confidence adjustment and runtime verification

## Decision and evidence

The user approved 0.25 after reviewing the demonstrated false-positive risk. It is the selected FYP demonstration operating point. It is not statistically validated as a reliable automatic acceptance threshold.

The 187-article screen accepted 104, 35, 7, 1 and 0 articles at 0.20, 0.22, 0.25, 0.27 and 0.30 respectively. Six of the seven articles at 0.25 were unrelated to a quantitative quota change despite that prediction. The other was an aircraft switch safety report predicted as facility outage. The 0.27 result retained an industry outlook predicted as quota change. Therefore the review did not identify a threshold supporting reliable automatic Event semantics. Approval permits the pragmatic 0.25 configuration despite that limitation.

Changed the production Settings fallback, .env.example and local .env to 0.25. README documents configuration and risk. The standalone EventClassifier constructor retains its explicit 0.70 default; production supplies the configured value. No weights or tokenizer changed.

## Controlled historical replay

Source: [Reuters report published April 3, 2024](https://www.investing.com/news/stock-market-news/tsmc-halts-work-at-construction-sites-in-taiwan-after-earthquake-3364061). Its title and published lead were fed through production news input construction. The article reports suspension of construction work following an earthquake. It does not establish that TSMC's entire manufacturing network stopped.

The input timestamp used the displayed 10:44 publication time encoded as UTC; the displayed source time did not specify a timezone. The date and provenance are verified; precise timezone attribution is a replay limitation.

The unchanged trained classifier returned FACILITY_OUTAGE at 0.309106, above 0.25. Production NLP resolved tsmc at 1.0. The production Event pipeline created canonical Event 96177432-0874-5d41-9f7b-305e7c476623 with source, URL, original publication timestamp, classifier confidence and severity rationale preserved. The archive rejected a duplicate save.

The existing graph supported tsmc at hop 0 and nvidia at hop 1 through TSMC SUPPLIES NVIDIA. No supported downstream hop-2 or hop-3 target existed for this origin. The actual production broadcaster emitted two risk.updated frames through the same in-process connection manager used by FastAPI and the browser. An independent socket client captured the frames through Vite.

Severity remained UNKNOWN because the unchanged severity assessor found no explicit title-level impact cue. Initial and propagated risk for this Event were zero. Existing cumulative NVIDIA risk remained 0.750 CRITICAL, while the contributing-event count increased from two to three. Backend risk results and every captured frame matched. The test verifies real update delivery and exposure counts, but does not demonstrate a nonzero risk-score increase.

In the browser, incoming updates preserved the Network URL and selected NVIDIA Inspector. The stale event count stayed at two until explicit Refresh, then became three. An update arriving during the first Refresh remained visible until a second Refresh. After the second Refresh, the notification cleared and the investigation remained selected.

Controlled historical pipeline mechanics verdict: PASS, with the semantic and zero-risk limitations above.

## Refresh defect found and corrected

The notification previously overwrote the prior company scope with the latest update. A two-company Event could leave an active downstream Inspector stale after Refresh. UiStore now retains distinct company/event scopes until refresh or dismissal. Explicit Refresh deduplicates and refetches the union of their targeted active query families. Incoming updates still invalidate without automatically refetching active analysis. The existing identity comparison preserves notifications that arrive during an ongoing Refresh.

Regression tests cover retaining both scopes, deduplicating repeated scopes, clearing the notification, refetching both affected companies and shared Event queries once, and excluding unrelated Company queries.

## Fresh News API verification

The production NewsPoller.poll_once fetched and archived 98 normalized articles using the production query and two-day lookback. It ran the trained classifier, production NLP and entity resolution, Event pipeline, risk service and broadcaster against an isolated copy of the user's graph. No LLM or article transport mocks were used.

Five fresh articles crossed the revised threshold and were stored as Events:
- A beverage company international-expansion report, confidence 0.259980, predicted quota change, with no resolved Company link.
- A Canada trade and investment outlook, confidence 0.279331, predicted quota change, with no resolved Company link.
- An Indian rare-earth industry outlook, confidence 0.286973, predicted quota change, with no resolved Company link.
- A warehouse fire report near East Providence, confidence 0.250654, predicted facility outage, with no resolved Company link.
- Broadcom earnings coverage, confidence 0.250055, predicted quota change, linked to canonical Company broadcom.

Only the Broadcom Event had a resolved Company link. It generated Event dd727fa7-4449-58f8-8e15-256b808ce4b2 and a real risk.updated frame for broadcom. No downstream SUPPLIES path was supported for Broadcom. The global socket distributes company-keyed messages to all connected clients. The set of company IDs in the captured messages exactly matched authoritative Event blast-radius results, with no unrelated company assigned an update.

React displayed the Broadcom notification while the NVIDIA graph investigation and Inspector stayed unchanged. Explicit Refresh cleared the notice and preserved NVIDIA risk/count. Broadcom's Inspector subsequently showed 0.000, NONE and one contributing event, matching the backend and captured frame.

The Broadcom report describes earnings and does not substantiate the predicted quota-change category. The actual warehouse fire had no canonical Company link and produced no company risk update. Consequently, the fresh-news transport mechanics passed, but the original Acceptance G requirement for a correctly classified, resolved fresh disruption propagating to the dashboard is not met.

Fresh News API Acceptance G verdict: FAIL on event semantics and qualifying linked disruption evidence. Phase 3 runtime acceptance remains open.

## Verification and isolation

The tests used a separate loopback-bound Neo4j container populated with the existing 97 nodes and 119 relationships. No graph relationships were invented. The main database and News archive were preserved. Temporary backend and Vite processes used their own ports and process-local environment settings.

All captured risk.updated messages matched the authoritative company risk score, risk level, contributing Event count and max-hop setting. Their company scopes exactly matched the authoritative Event blast radius. Detailed evidence is in outputs/threshold_acceptance_repeat/verification.json and wire.jsonl, with original historical input in outputs/historical_replay_article.json and reproducible driver in outputs/threshold_acceptance_runner.py.

Complete backend regression: 421 passed, two Starlette deprecation warnings. Final frontend regression after the Refresh fix: 54 passed across 14 files, 33 Phase 2 integrity checks passed, lint passed and production build passed. Vite retains its bundle-size warning. git diff --check passed.

## Thesis interpretation

Lowering the uncalibrated classifier threshold increased throughput and enabled an end-to-end demonstration using a real historical source. It also admitted incorrect categories and unrelated financial news. The experiment establishes operational integration, not dependable real-world disruption detection or calibrated confidence. The unchanged severity rules preserved UNKNOWN rather than inferring severity from classifier confidence. The observed zero-risk contributions and unsupported multi-hop targets must be reported explicitly.

The prior model audit remains applicable. Original Structure and Intelligence changes were preserved. No commit, merge or Phase 4 work occurred.
