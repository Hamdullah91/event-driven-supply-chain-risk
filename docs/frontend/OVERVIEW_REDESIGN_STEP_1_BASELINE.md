# Overview redesign — Step 1 baseline audit

Date: 2026-12-25. Scope: existing redesign branch; source and remote CI evidence only. No production code, dependency, backend, database, or main-branch changes in this audit.

## Git baseline

- main and merge base: `6927a00f8ccb977146f5d59638f162770cf632e4`.
- Audited branch head: `77126b5b3ddf8428dce9cb7a33ba213a37765c5c` (feat(overview): prioritize selected disruption and event propagation).
- At inspection: one commit ahead, zero behind main; only changed file was frontend/src/pages/live/LiveOverviewPage.tsx (+9/-8). Preserve that prior commit.
- The redesign branch already exists; no replacement branch or main merge is needed.
- Remote comparison is not evidence of a clean local working tree.

## Source inventory and integration readiness

| Area | Inspected source | Finding |
|---|---|---|
| Overview | frontend/src/pages/live/LiveOverviewPage.tsx, LiveOverviewPage.css | Existing four KPIs, selected disruption, recent five Events, textual propagation list (up to four targets), aggregate ranking, industry counts, service health. Existing live hooks and navigation. |
| Routing and shell | frontend/src/app/LiveApp.tsx, components/live/LiveAppShell.tsx | Six lazy-loaded routes, shared search, Inspector and navigation. Preserve default app; scope the experimental horizontal shell to opt-in Overview. |
| Server data | frontend/src/query/hooks.ts, api/endpoints.ts, domain/types.ts | Existing typed endpoint and hook layer; TanStack Query retained. |
| Graph | frontend/src/graph/impactProjection.ts | Existing projectImpact and canonical direct-company inputs; reuse validation for preview; do not replace full Network renderer. |
| Explanation | frontend/src/components/live/ImpactInspectorTrace.tsx | Matches exact target and path; unavailable if mismatch. |
| Realtime | frontend/src/realtime/RiskStreamProvider.tsx, LiveAppShell.tsx | Existing connection, buffering and reconciliation boundaries; no second socket. |
| Dependencies | frontend/package.json, package-lock.json | React 19, TypeScript, Vite, React Router, TanStack Query, Zustand, Cytoscape 3.34.5, Recharts, Inter, Lucide, Vitest, Playwright; lockfile v3. No additional package required by proposed redesign. |
| API mounting | src/api/app.py and routes/events.py, ranking.py, companies.py, health.py | Relevant routers and read routes present in source. Runtime availability not yet proven. |

## Overview contract matrix

Status denotes source support, not a successful live HTTP request.

| Feature | Source support | Existing contract / next action |
|---|---|---|
| Known company count | Supported | useCompanies / GET /companies |
| Recorded event count and five newest | Supported | useEvents / GET /api/v1/events; do not claim active count |
| Selected event detail beyond queue | Supported API; UI gap | useEvent / GET /api/v1/events/{event_id}; current selection is local and limited to five rows. Move canonical selection to URL and fetch exact detail. |
| H0–H3 event impact | Supported | useEventImpact / GET /api/v1/events/{event_id}/blast-radius; current page filters targets by hop. Use canonical direct-company IDs and exclude them from potential targets where applicable; validate paths and missing evidence. |
| Peak event risk and separate event ranking | UI gap | Derive bounded presentation from returned target metrics only; no risk recomputation. |
| Aggregate ranking and unique critical count | Supported | useRiskRanking / GET /api/v1/risk/ranking; existing overlap-aware critical query. Keep separate from event exposure. |
| Industry membership counts | Supported | Ranking matrix; label overlapping memberships. |
| Propagation preview | UI gap | Existing validated projection, but current Overview renders text. Proposed SVG/HTML preview with bounded complete paths and fallback. |
| Search, Inspector, service status, real-time | Existing integration | Reuse current shell; keep browser connection separate from backend health. |
| Active lifecycle, financial loss, predictive probabilities, global date filtering | Not established in inspected Overview contracts | Out of scope; do not fabricate or imply. |

## Existing testing baseline

- Historical frozen release: docs/frontend/PHASE_4_FINAL_AUDIT.md records 13 December PASS with approved non-blocking deferrals; merged-main run 49046919287. This is historical evidence, not current branch certification.
- Exact audited head: GitHub Actions lookup for both push and pull_request returned no runs.
- .github/workflows/frontend-phase4.yml automatically triggers pushes to feat/frontend-phase4 and main, not this redesign branch; workflow_dispatch exists. No dispatch action was available in the current connection.
- frontend/package.json scripts: npm ci (install command), npm run lint, npm test (Phase 2 integrity plus Vitest), npm run build. Existing Playwright config is frontend/playwright.config.mjs, with **/*.pw.mjs discovery and explicit isolated/fixture modes.
- Existing frontend/e2e/phase4f-product.pw.mjs checks Overview metric and ranking parity, selected Event impact count, navigation, responsive shell and independent ranking failure. Preserve baseline behavior; add separate experimental-route coverage.
- Fresh install/lint/unit/build/browser and actual API/Neo4j checks: NOT RUN. No current screenshots, latency, graph density or local clean-tree verification. Do not claim PASS or use historical results as fresh evidence.

## Baseline execution gate (outstanding)

Run against the audited branch in an authorized execution environment: npm ci, npm run lint, npm test, npm run build and Playwright discovery. Run relevant product/controlled/visual/release browser tests with isolated fixtures or a disposable Neo4j runtime, never by injecting events into production. Capture baseline screenshots and actual API payloads. A branch-specific CI trigger or manually dispatched existing workflow is an option, subject to permissions. Record exact tested commit, run IDs, results and failures. Do not certify the runtime gate before these results exist.

## Next implementation boundary

Use the existing side branch. Proposed opt-in Overview route/flag and scoped Precision Light shell must preserve the existing default Overview, five other pages and demo mode. No backend changes or main merge. Build isolated fixtures for sparse and H3 cases, visibly labeled; visual approval before live integration. Preserve backend-owned risk, canonical identities, exact evidence and existing realtime semantics. Source audit complete; execution/visual baseline remains open. This report is the first Step 1 deliverable, not a claim that all Step 1 acceptance checks passed.
