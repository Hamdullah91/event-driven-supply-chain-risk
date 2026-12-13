# System architecture — frozen FYP implementation

The completed system is Event-Driven Supply Chain Risk Intelligence Using Dynamic Knowledge Graphs, covering semiconductors, EV batteries, and aerospace/electronics. This page describes the implemented architecture at [frontend-phase4-freeze](https://github.com/Hamdullah91/event-driven-supply-chain-risk/tree/frontend-phase4-freeze). The earlier Draw.io files in this directory are historical design artifacts; the text below and the final implementation evidence take precedence where they differ.

## Data acquisition and processing

The batch disclosure platform uses source-specific SEC 10-K/20-F, OpenDART and official investor-relations providers, content-addressed raw storage, HTML/XML/PDF/JSON normalization, and a shared English NLP and graph-ingestion pipeline. The registry determines source routing; scheduled nightly refresh and comprehensive 10-Q coverage are not claimed.

The event pipeline polls financial news at a configurable interval (900 seconds by default when enabled), deduplicates articles, applies a fine-tuned six-class DistilBERT model, extracts/resolves entities, validates associations and persists timestamped Events. Confidence and severity are separate; unresolved associations are not fabricated.

## Knowledge graph and risk engine

Neo4j stores typed canonical entities, directed relationships, Events and provenance. Structural traversal supports up to three hops; risk transmission uses only directed SUPPLIES edges. Direct H0 exposure is distinct from downstream H1–H3. For downstream paths the engine multiplies event initial risk, dependency weights and distance decay (0.70^(h-1)), keeps the strongest contribution per event, and aggregates distinct events using 1 - product(1 - r_i). PageRank is not the authoritative propagation algorithm. See [risk formulas](../../src/risk/README.md).

## Application and intelligence

FastAPI exposes graph, events, risk, ranking, geography, search and agent APIs. Its optional news poller and WebSocket publisher share a backend process. The custom Agent plans requests, generates and validates bounded read-only Cypher where required, inspects graph evidence and returns grounded explanations and canonical paths where supported; it does not learn from previous queries.

The React/TypeScript client has six integrated workspaces. Cytoscape handles directed Structure and Impact graphs; Recharts handles scoped analytics; TanStack Query owns server state; Zustand owns transient UI state and canonical Inspector references; routing retains explicit graph focus/path context. Backend values remain authoritative. See the [frontend architecture record](../frontend/PHASE_4_GRAPH_ARCHITECTURE.md).

## Boundaries and verification

Docker Compose runs Neo4j; backend/frontend processes run separately. The application is an academic research prototype, not a public production deployment. Real-world calibration, broad supplier coverage, geographic risk aggregation and historical loss prediction remain outside the verified claims. The [final audit](../frontend/PHASE_4_FINAL_AUDIT.md) records the actual model, graph, controlled propagation, native WebSocket, visual, performance and security evidence. No graph records or model weights were changed during the release freeze.
