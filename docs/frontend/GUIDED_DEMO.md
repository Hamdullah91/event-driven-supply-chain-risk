# Guided defense demo

The normal live Overview now has **Start Guided Demo**. It resolves TSMC and NVIDIA through the existing search API, reads NVIDIA's exposure records, and verifies an existing high-severity facility-outage Event with a matching H0–H1 path. The newest matching exposure is tried first (up to ten distinct event IDs). No event, risk score, relationship or agent response is created or fabricated by the frontend. Verify the selected Event source and timestamp before the defense; a stored event is not proof of independently verified live news.

The walkthrough links to the exact Event, Impact target/path and Risk Analysis company; Intelligence starts with a prefilled editable question that must be submitted explicitly. Previous/Next/Reopen/Exit controls do not alter the backend. Missing or incompatible data produces an explicit error. Normal manual navigation remains available.

## Separate three-hop proof (Windows PowerShell)

From the repository root with Docker running and the project venv/frontend dependencies available:

    powershell -ExecutionPolicy Bypass -File scripts/run_guided_demo_controlled.ps1

The script uses a disposable Neo4j container on 17687, the existing Phase 4G controlled backend on 18000 and a separate Vite frontend on 15173. It refuses occupied ports, does not edit .env, and does not stop existing research services. Wait for the isolated browser WebSocket to connect; press Enter in the launcher to process the controlled input. Click **Controlled 3-hop demo** in that browser. The synthetic company path is TEST A → TEST B → TEST C → TEST D. H4 and unrelated companies are deliberately excluded by the engine. With the high event, expected H0/H1/H2/H3 exposure scores are .75/.60/.21/.147 (weights .8/.5/1 and decay .70). Actual displayed values come from the backend; these are expectations, not hardcoded UI values.

Explain to examiners that the article, classifier output and NLP resolution are controlled test inputs, while persistence, graph traversal, risk calculation and WebSocket publication are real. The provider-dependent Intelligence step is omitted in the isolated scenario; use the stored-event walkthrough for the real agent. Press Enter in the launcher again to clean up the dedicated processes/container. This does not add fictional corporate dependencies to the research graph.

## Verification

Run from frontend: npm run lint; npm test; npm run build. Rehearse the stored event, exact path selection, risk page, editable question, Previous/Next/Exit and failure with no matching event; run the controlled launcher and verify H0–H3. The new guided scenario unit tests cover route construction and mismatches. The interactive launcher and real local runtime still require owner verification.
