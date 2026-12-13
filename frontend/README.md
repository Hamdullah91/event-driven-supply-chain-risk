# Supply Chain Risk Intelligence Frontend

React + TypeScript + Vite analytical workspace for the FYP. **Phase 4 complete and frozen** on 13 December 2026; see the [final audit](../docs/frontend/PHASE_4_FINAL_AUDIT.md) and [frozen release](https://github.com/Hamdullah91/event-driven-supply-chain-risk/tree/frontend-phase4-freeze). All six merged-main validation/freeze jobs passed. Later documentation-only commits do not change the frozen application.

Six live sections: Overview, Events, Network, Companies, Risk Analysis, Intelligence. Cytoscape renders directed Structure and backend-hop Impact; Recharts displays event-derived history, scoped exposures and industry counts. The Inspector stores canonical references, TanStack Query owns server data, and the backend owns all risk calculations.

## Run

Follow the [root setup guide](../README.md#run-locally) for the Python environment, configured Neo4j and local artifacts. From the repository root, start the backend in one terminal:

```powershell
python -m uvicorn src.api.app:app --host 127.0.0.1 --port 8000
```

In a separate terminal:

```powershell
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Open the URL printed by Vite. Default LIVE; Vite proxies the API and WebSocket paths. Set `NEWS_POLLER_ENABLED=false` in the backend environment for read-only review; the real poller requires valid local model/news credentials. Intelligence requires a configured backend LLM provider.

For an explicitly labeled demo, in the frontend terminal set `$env:VITE_DATA_MODE="demo"` before starting/building; remove the override afterwards with `Remove-Item Env:VITE_DATA_MODE`. Demo uses its separate fixture app, never an automatic fallback for live errors.

## Build and configuration

```powershell
npm run build
npm run preview -- --host 127.0.0.1
```

For live production serving, use a same-origin API/WebSocket proxy or explicitly configured public API/WS base addresses. The development server's proxy is not a deployment architecture. See [public configuration example](.env.example). No Neo4j credentials or provider keys belong in frontend variables. Do not expose the development servers publicly.

## Tests and acceptance

```powershell
npm run lint
npm test
npm run build
npm audit
```

Frozen release: 86 frontend unit/integration tests, 33 Phase 2 integrity checks, 12 isolated real-API browser tests and separate renderer, lifecycle, WebSocket and visual suites passed. The npm audit reported zero vulnerabilities at release. See the [browser register](../docs/frontend/PHASE_4_E2E_ACCEPTANCE.md), [performance report](../docs/frontend/PHASE_4_PERFORMANCE_REPORT.md) and [merged-main CI](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49046919287).

Hosted workflows use disposable Neo4j and actual FastAPI, controlled EventPipeline/publisher, real Playwright and a separate demo build. The original local-only model, research DB, actual Agent and reference-device evidence was collected using `scripts/run_phase4k_acceptance.ps1` on the then-current feature branch. It is a guarded historical acceptance harness, not a routine command to execute on main or a reason to rerun completed tests. Never run legacy DB-writing integration tests on research data.

## Demo / defense

Use the six live workflows and a clearly labeled controlled H0–H3 scenario. The isolated harness uses synthetic records and actual services, not invented real supplier relationships. Geographic coordinates denote city context; no geographic risk metric. Event-derived history is not persisted market data. Confidence is not severity. Individual path risk is not aggregate risk or financial loss. Real-time publisher and FastAPI share a process. Dense synthetic timing misses and the optional export/minimap deferrals are documented in the final audit.
