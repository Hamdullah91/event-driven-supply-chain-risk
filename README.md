# Event-Driven Supply Chain Risk Intelligence Using Dynamic Knowledge Graphs

**Final Year Project · Dynamic Knowledge Graphs · Event Detection · Three-Hop Risk Propagation · Agentic Graph RAG**

An explainable research prototype for identifying supply-chain disruptions, connecting them to a dynamic Neo4j knowledge graph, and assessing direct and indirect company exposure across semiconductors, EV batteries, and aerospace/electronics.

## Release status

**Software implementation and system evaluation complete within the approved FYP scope — 13 December 2026.** All 11 frontend Phase 4 milestones (4A–4K) closed. Final acceptance: **PASS with approved non-blocking deferrals**.

| Release evidence | Verified result |
|---|---|
| Frozen implementation | [`frontend-phase4-freeze`](https://github.com/Hamdullah91/event-driven-supply-chain-risk/tree/frontend-phase4-freeze) |
| Frozen commit | `a08cbdc46f7955f6fca557618a8519c6d81f79a7` |
| Integration PR | [#6 — merged](https://github.com/Hamdullah91/event-driven-supply-chain-risk/pull/6) |
| Merged-main CI and freeze | [All six jobs passed](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49046919287) |
| Release attestation | [Artifact](https://github.com/Hamdullah91/event-driven-supply-chain-risk/actions/runs/49046919287/artifacts/16648360007) |
| Acceptance details | [Final audit](docs/frontend/PHASE_4_FINAL_AUDIT.md) · [Browser register](docs/frontend/PHASE_4_E2E_ACCEPTANCE.md) |

The annotated tag identifies the tested software snapshot; later documentation-only commits may advance `main` without moving that tag. Academic thesis submission and university approval are separate.

## Architecture

```text
SEC / OpenDART / official IR → async acquisition → normalization → spaCy NLP
    → entity resolution → relationship validation + provenance → Neo4j baseline KG

News API (900 s when enabled) → deduplication → DistilBERT → NLP / resolution
    → validated timestamped Events → Neo4j → three-hop risk engine
    → FastAPI REST + native WebSocket → React analytical workspace

Natural-language question → agent planner → Cypher generation + safety validation
    → graph inspection → evidence-grounded explanation → Intelligence workspace
```

See the [architecture notes](docs/architecture/architecture_notes.md), [graph architecture decision record](docs/frontend/PHASE_4_GRAPH_ARCHITECTURE.md), and [disclosure ingestion guide](src/ingestion/disclosures/README.md).

## Implemented capabilities

| Component | Delivered functionality |
|---|---|
| Corporate disclosures | Asynchronous SEC 10-K/20-F, OpenDART and official IR routes; content-addressed storage and normalization |
| NLP and graph ingestion | Entity/triplet extraction, canonical identity resolution, ontology validation, provenance-aware ingestion |
| Event detection | Six-class fine-tuned DistilBERT, 15-minute polling when enabled, deduplication, company/facility linking |
| Knowledge graph | Typed canonical entities, directed relationships, timestamped Events and bounded neighborhood traversal |
| Risk engine | H0 direct exposure, H1–H3 downstream propagation, dependency weights, distance decay, strongest path per event and cumulative risk |
| Backend | FastAPI graph, search, health, event, risk, ranking, geographic and agent contracts; native risk-stream WebSocket |
| Agent | Custom planner, bounded read-only Cypher validator, graph inspection, grounded explanations and canonical paths where supported |
| Frontend | Six integrated live workspaces, explicit demo mode, Cytoscape graphs, Recharts analytics, canonical Inspector and live alerts |

### Dashboard workspaces

- **Overview:** system health, current risk and recent Events.
- **Events:** event feed, filters, evidence and explicit Event Impact navigation.
- **Network:** directed Structure neighborhoods and separate backend-hop Impact, path traces, filters and replay.
- **Companies:** searchable company directory, profiles, exposures and event-derived history.
- **Risk Analysis:** scoped risk analytics, ranking, industry matrix and city-context geography.
- **Intelligence:** natural-language questions, graph evidence and supported canonical navigation.

## Evaluation at the frozen release

| Measurement | Result |
|---|---|
| Reproducible backend tests | 469 passed (one recorded Starlette deprecation warning) |
| Additional disposable Neo4j integration tests | 4 passed |
| Frontend unit / integration tests | 86 passed |
| Phase 2 integrity checks | 33 passed |
| Isolated API/browser suite | 12 passed |
| Mandatory acceptance register | 25 scenario IDs accounted for; approved deferrals retained |
| Production npm audit | 0 reported vulnerabilities at release |
| DistilBERT held-out accuracy / macro F1 | 84.09% / 84.10% (44 samples) |
| DistilBERT macro precision / recall | 88.19% / 84.52% |
| Balanced SEC relation extraction | Precision 100%, recall 54.55%, F1 70.59% (100 reviewed sentences) |
| Controlled risk mathematics | 12/12 expected hop-level values matched |
| Research graph | 51 companies, 101 nodes, 119 relationships |
| Actual visual/accessibility audit | 71 measured live surfaces; zero detected contrast, overflow or unnamed-control failures in the measured scope |

Actual reference-machine median Network readiness was 1,265 / 1,571 / 1,762 ms at depths 1 / 2 / 3; median selection was 41 / 69 / 92 ms. Dense synthetic graphs missed some timing goals; see the [performance report](docs/frontend/PHASE_4_PERFORMANCE_REPORT.md). These are release-specific observations, not guarantees or independent certifications.

## Graph and risk model

Canonical node types: `Company`, `Facility`, `Product`, `Material`, `Technology`, `Industry`, `Location`, `Country`, `Event`. A supplier is a Company role, not a separate node label.

Relationships include `SUPPLIES`, `DEPENDS_ON`, `OPERATES`, `OWNS`, `USES`, `PRODUCES`, `OPERATES_IN`, `LOCATED_IN`, `AFFECTS`, and `OCCURS_AT`. Structural traversal and risk propagation are separate: only directed `SUPPLIES` edges transmit downstream risk.

For a path with h = 1, 2 or 3 supply hops:

```text
Path risk = Initial event risk × Product(dependency weights) × 0.70^(h - 1)
Company risk = 1 - Product(1 - strongest risk contribution per event)
```

H0 is direct event exposure, not an additional supply hop. Severity mapping: unknown = 0, low = 0.25, medium = 0.50, high = 0.75, critical = 1. Missing dependency weights use an explicitly labeled default of 1.0. Decay and weights are not empirically calibrated loss probabilities. See [risk engine details](src/risk/README.md).

The six event categories are `SUPPLY_DISRUPTION`, `REGULATION_CHANGE`, `FACILITY_OUTAGE`, `TECHNOLOGY_EMBARGO`, `TRADE_POLICY_CHANGE`, `QUOTA_CHANGE`. Classifier confidence is not severity; the approved demonstration threshold is 0.25, with below-threshold items routed for review.

## Run locally

The verified system uses Python (hosted tests: 3.13), Node.js (hosted frontend: 22; reference visual run: 20.19.6), npm, Git and Neo4j 5 Community. Docker Compose manages Neo4j only; the backend and frontend run separately.

### 1. Prepare a new checkout

From PowerShell, in the repository root (skip environment creation and copying configuration if already set up):

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m spacy download en_core_web_sm
Copy-Item .env.example .env
```

Edit the ignored root `.env` privately. Set `NEO4J_URI` (local example: `bolt://127.0.0.1:7687`), `NEO4J_USERNAME` (typically `neo4j`) and a strong unique `NEO4J_PASSWORD` matching the database. Keep `NEWS_POLLER_ENABLED=false` for a read-only demonstration. Never put credentials in frontend variables, commit them, or share the .env.

For a new local database, start Neo4j with `docker compose up -d neo4j` after setting its credentials. An empty database is not the research dataset; restore an authorized research backup or ingest verified sources separately. For an existing research database, use the running instance and existing credentials; do not reset it or remove its volumes.

The trained weights (`model.safetensors`) are intentionally not tracked in Git. Restore the approved local artifact at `models/event_classifier/distilbert_supply_chain/` before enabling the classifier/news poller. Configuration/tokenizer files and dataset splits are tracked. Set `NEWS_API_KEY` for news, `LLM_PROVIDER`/`LLM_MODEL`/`LLM_API_KEY` for Intelligence, and `SEC_USER_AGENT`/`OPENDART_API_KEY` for the relevant disclosure routes. Keys and provider availability are external prerequisites.

### 2. Start the backend

```powershell
python -m uvicorn src.api.app:app --host 127.0.0.1 --port 8000
```

Check [detailed health](http://127.0.0.1:8000/api/v1/health/detailed) and [interactive API docs](http://127.0.0.1:8000/docs). The disabled poller is an intentional state for read-only review, not a news-pipeline failure.

### 3. Start the frontend

In a separate terminal from the repository root:

```powershell
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Open the local URL printed by Vite (normally `http://localhost:5173`). Default mode is live, with same-origin development proxying. Follow the [frontend guide](frontend/README.md) for build, explicit demo mode and testing. Do not expose this local research setup directly to the public internet.

For real news ingestion, enable `NEWS_POLLER_ENABLED=true` with the trained artifact, valid news key and database configured, then restart the single backend process. It shares the in-process WebSocket publisher; the operation can write new research Events. Do not enable it during a reproducibility/read-only audit.

## API and repository guide

The [API guide](src/api/README.md) lists the implemented REST and WebSocket contracts. Backend code owns risk calculations; the frontend never invents authoritative exposure values.

| Location | Purpose |
|---|---|
| `src/ingestion/`, `src/nlp/` | Disclosure/news acquisition, normalization and extraction |
| `src/ml/`, `src/events/` | Classifier, dataset tooling and dynamic Event processing |
| `src/graph/`, `src/risk/` | Neo4j repositories, provenance and deterministic exposure |
| `src/agent/`, `src/api/` | Graph-grounded Intelligence and API/WS layer |
| `frontend/` | React/TypeScript workspaces and browser tests |
| `data/seed/`, `data/event_classifier/` | Canonical registries and classifier datasets |
| `scripts/`, `tests/` | Ingestion, evaluation, diagnostics and regression coverage |
| `docs/` | Architecture, implementation records and acceptance evidence |

Technology: Python, asyncio/httpx, spaCy, Transformers/DistilBERT, PyTorch, Neo4j/Cypher, FastAPI, WebSockets; React/TypeScript, Vite, Cytoscape.js, Recharts, TanStack Query, Zustand; pytest, Vitest, Playwright, GitHub Actions and Docker Compose.

## Testing and demonstration

Use [the completed acceptance register](docs/frontend/PHASE_4_E2E_ACCEPTANCE.md) and [final audit](docs/frontend/PHASE_4_FINAL_AUDIT.md) as the release evidence. The hosted workflows run on disposable databases. Do not run the unrestricted backend suite, seeding, or legacy database-writing tests against the research database. Local model and graph evaluation require the owner's artifacts; CI does not replace these with fabricated data. The historical final acceptance and credential-rotation scripts are guarded tools, not normal startup steps; do not rotate credentials again merely to reproduce a successful release.

For the defense, show the live research graph and a clearly labeled controlled H0–H3 scenario. Preserve actual graph data, model weights and evaluation archives in secure private backups.

## Limitations and scope decisions

- The held-out classifier set contains 35 synthetic, 8 manual and 1 Reuters sample. Confidence is uncalibrated; none of the 44 held-out predictions reached 0.70. Real-world news accuracy is not established.
- The research graph has only two `SUPPLIES` edges, four orphan Events and five Events with unknown severity. Both supply weights default to 1.0. Controlled multi-hop tests demonstrate the engine, not comprehensive real-world supplier coverage.
- Risk scores are deterministic exposure indicators, not forecasts of financial loss or calibrated probabilities. Historical charts reconstruct event-derived exposure; they are not historical disruption backtests.
- Approved non-blocking deferrals: geographic risk aggregate (city-context map/table delivered), PNG/CSV exports, minimap and further dense-graph timing optimization.
- The final architecture uses custom graph-based retrieval rather than a vector database or LangChain/LlamaIndex, and Cytoscape/Recharts rather than vis.js/D3. Broader macroeconomic ingestion, scheduled nightly disclosure refresh, comprehensive 10-Q coverage, learning from previous queries, historical loss backtesting and full-stack container deployment are not claimed as delivered.

See the final audit for source/evaluation limitations, security boundaries and approved scope. This is a completed academic software prototype, not a production-certified risk service.

## Project documentation

- [Final acceptance and release decision](docs/frontend/PHASE_4_FINAL_AUDIT.md)
- [Mandatory browser acceptance register](docs/frontend/PHASE_4_E2E_ACCEPTANCE.md)
- [Implementation history](docs/frontend/PHASE_4_IMPLEMENTATION_REPORT.md)
- [Reference-device and stress benchmarks](docs/frontend/PHASE_4_PERFORMANCE_REPORT.md)
- [Visual and accessibility evidence](docs/frontend/PHASE_4J_VISUAL_ACCESSIBILITY_REPORT.md)
- [Classifier threshold review](docs/frontend/PHASE_3_THRESHOLD_CANDIDATE_REVIEW.md)
