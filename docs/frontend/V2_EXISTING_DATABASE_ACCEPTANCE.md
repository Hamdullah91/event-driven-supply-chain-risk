# V2 acceptance against the original database

Use this suite only with the existing FastAPI service already connected to your research Neo4j database. It never starts a new database, seeds records, inserts test Events, or calls a news trigger. No API response or WebSocket is mocked. The isolated CI workflow remains available only by manual dispatch; it is not evidence of original-dataset acceptance.

From the Codespaces repository terminal, with the existing backend healthy on port 8000 and the frontend preview port 5173 free:

```bash
git switch experiment/frontend-redesign-next
git pull --ff-only origin experiment/frontend-redesign-next
cd frontend
npm ci
VITE_DATA_MODE=live VITE_API_BASE_URL="" VITE_WS_BASE_URL="" npm run build
npx playwright install --with-deps chromium
V2_EXISTING_DB=1 V2_REAL_UPDATE_SECONDS=60 PHASE4_LIVE_TEST_SERVER=1 PHASE4_PRODUCTION_PREVIEW=1 PHASE4_BROWSER_CHANNEL=chromium PHASE4_PLAYWRIGHT_OUTPUT=../v2-existing-evidence npx playwright test e2e/v2-existing-backend.pw.mjs
```

The frontend server is launched temporarily by Playwright. The existing backend is not restarted. Review the console results and evidence in `v2-existing-evidence`. If no genuine risk update arrives during the observation window, WebSocket handshake may pass but update delivery remains unverified. No synthetic Event is inserted to force a pass. Graph RAG provider acceptance is separate. Do not commit live screenshots or data reports containing private research data.

GitHub repository access is not equivalent to a Codespaces terminal session. Run this in the existing Codespace rather than a GitHub-hosted runner, which cannot see the original database on loopback.
