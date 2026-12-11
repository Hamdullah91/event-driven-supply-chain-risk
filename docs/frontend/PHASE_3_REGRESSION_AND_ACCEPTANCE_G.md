# Phase 3 final regression and Acceptance G

Date: 2026-12-11 (Asia/Karachi). Branch: `fix/frontend-phase3-final-remediation` at `68e9cbe`.

## Regression verification

- The complete diff matches the verified Structure and Acceptance F remediations. This run adds only this report. `installed_packages.txt` and `start-project.bat` are outside both checkpoint previews.
- The running FastAPI launcher uses the project `.venv`. Verified Python 3.14.3 and spaCy 3.8.16 in that environment and installed the official `en_core_web_sm` 3.8.0 model. No requirements file changed.
- Full backend: `python -m pytest -q` returned **418 passed** in 80.04 seconds using the existing Neo4j instance and `models/event_classifier/distilbert_supply_chain/model.safetensors`. Two Starlette deprecation warnings remain.
- Frontend: **52 tests passed** across 14 files, **33 Phase 2 integrity checks passed**, lint passed, and production build passed. Vite still reports a bundle over 500 kB after minification.
- `git diff --check` and both temporary-index checkpoint previews passed. The working index is empty. No test assertions were weakened.

## Proposed checkpoints

1. `Fix live Structure relationship pointer selection` — five Structure renderer, stylesheet, layout and test files plus `PHASE_3_STRUCTURE_POINTER_REMEDIATION.md` (six paths).
2. `Complete grounded Intelligence runtime acceptance` — Intelligence frontend, Agent request and response handling, deterministic risk-tool dispatch and company lookup, five backend regression test files plus `PHASE_3_ACCEPTANCE_F.md` (16 paths).

No commit was created. This report is separate from the two previews.

## Acceptance G — BLOCKED

Live News API requests succeeded with the production two-day lookback on December 11. I ran their normalized articles through the trained DistilBERT classifier using the configured 0.70 review threshold and the production input builder.

| Screening pass | Articles | Sent to review | Highest observed confidence | Eligible |
| --- | ---: | ---: | ---: | ---: |
| Production query plus company-focused query | 187 unique (93 and 98 before deduplication) | 187 | 0.28697 on repeat | 0 |
| Focused shipment, production shutdown and export-control follow-up | 48 | 48 | 0.25865 | 0 |

The follow-up may overlap earlier results. All articles stopped at the review gate. Consequently, no candidate proceeded to entity resolution, Event injection, risk propagation, or publication. I made no News archive or Neo4j writes for Acceptance G and changed no poller settings. The existing poller stayed disabled.

The React graph showed `WS CONNECTED`. An independent client connected through Vite to `/risk-stream` and captured this actual frame:

```json
{"type":"connection.established","message":"Connected to supply-chain risk stream."}
```

No `risk.updated` frame followed in the baseline observation. The NVIDIA Inspector showed canonical Company ID `nvidia`, risk `0.750` (`CRITICAL`), and two contributing events. These values matched `GET /risk/nvidia?max_hops=3` against the existing graph.

A qualifying new article is required to verify canonical Event and affected Company IDs, direct and supported downstream publication, exclusion of unrelated companies, genuine frame contents, and browser invalidation, notification, Refresh, investigation continuity, and post-update risk values. The handshake and baseline risk check do not verify those behaviors.

## Data integrity and scope

Before the backend suite and after screening, the Neo4j fingerprint was `87e9c9acbeab6f05c92c49dbfb1474ce1558700d6dee917a92b216785712a981` with 97 nodes and 119 relationships. The fingerprint included stored node and relationship properties and identities. Structure and Acceptance F remain verified. Phase 3 runtime acceptance remains open.
