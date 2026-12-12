# Supply Chain Risk Intelligence Frontend

React + TypeScript + Vite live analytical workstation for the FYP. Six sections: Overview, Events, Network, Companies, Risk Analysis, Intelligence. Cytoscape renders directed Structure and backend-hop Impact; Recharts displays event-derived history, scoped exposures and industry counts. The Inspector stores canonical references, TanStack Query owns server data, and the backend owns all risk calculations.

## Run

From repository root with existing Python environment, configured Neo4j and optional trained classifier/provider artifacts:

```powershell
python -m uvicorn src.api.app:app --host 127.0.0.1 --port 8000
```

In a separate terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Default LIVE; Vite proxies same-origin API and WebSocket paths. For read-only validation set NEWS_POLLER_ENABLED=false in the backend environment. Explicit demo: set VITE_DATA_MODE=demo before starting/building; never substitute demo for live errors. No Neo4j credentials or provider keys belong in frontend variables. Use environment examples with safe placeholders. The production browser needs a same-origin proxy or explicit public API/WS base addresses.

## Acceptance

From frontend: npm run lint, npm test, npm run build, npm audit. Hosted workflows use disposable Neo4j and actual FastAPI, controlled EventPipeline/publisher, real Playwright and separate demo build. For final local-only model, research DB, actual Agent and reference-device evidence run scripts/run_phase4k_acceptance.ps1 from repository root with the exact feature branch head; it writes one evidence ZIP without seeding research Neo4j. See docs/frontend/PHASE_4_E2E_ACCEPTANCE.md and PHASE_4_FINAL_AUDIT.md for status and limitations. Do not run legacy DB-writing integration tests against research data.

## Demo / defense

Use the six live workflows and clearly labeled controlled H0–H3 scenario. The isolated harness uses synthetic records and actual services, not invented real supplier relationships. Geographic coordinates denote city context; no geographic risk metric. Event-derived history is not persisted market data. Confidence is not severity. Individual path risk is not aggregate risk or financial loss. Read-only Agent provider requires a valid backend configuration. Real-time publisher and FastAPI share a process. See the final audit and demonstration instructions.
