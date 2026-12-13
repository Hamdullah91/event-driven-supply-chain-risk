# FastAPI and WebSocket contracts

Implemented in the frozen FYP release. From the configured repository environment:

```powershell
python -m uvicorn src.api.app:app --host 127.0.0.1 --port 8000
```

See the [root setup guide](../../README.md#run-locally). Interactive OpenAPI documentation is available at http://127.0.0.1:8000/docs when running locally.

| Method | Route | Purpose |
|---|---|---|
| GET | /health | Basic service health |
| GET | /api/v1/health/detailed | Dependency and poller health |
| GET | /api/v1/info | Application information |
| GET | /companies | Company directory |
| GET | /companies/{company_id} | Company details |
| GET | /companies/{company_id}/network | Bounded Structure neighborhood |
| GET | /api/v1/search | Typed entity search |
| GET | /api/v1/events | Event feed |
| GET | /api/v1/events/{event_id} | Event details |
| GET | /api/v1/events/{event_id}/blast-radius | Event-originated downstream Impact |
| POST | /api/v1/events/validate | Validate Event request |
| GET | /risk/{company_id} | Current aggregate company risk |
| GET | /risk/{company_id}/history | Event-derived risk history |
| GET | /risk/{company_id}/blast-radius | Company-originated transmission |
| GET | /risk/{company_id}/exposure | Company Event exposure |
| GET | /api/v1/risk/ranking | Scoped risk ranking / analytics |
| GET | /api/v1/geography | Geographic context and coverage |
| POST | /api/v1/agent/query | Graph-grounded Intelligence |
| WS | /risk-stream | Live risk notifications |

Route schemas and query parameters are defined in [routes](routes/) and [schemas.py](schemas.py); the OpenAPI document is authoritative. The optional poller starts in the FastAPI lifespan only when configured, and the native WebSocket publisher shares the process. Use one backend process for the demonstrated real-time topology. The agent requires a configured external LLM and graph; unsupported or partial evidence is surfaced explicitly. Do not expose these local research APIs publicly without a separate production authentication, authorization and deployment review.

See [final acceptance](../../docs/frontend/PHASE_4_FINAL_AUDIT.md) for isolated and actual owner-environment evidence. Do not run database-writing fixtures against research data.
