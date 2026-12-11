# Acceptance F — Grounded Intelligence

## Live verification

FastAPI detailed health reported Neo4j healthy and Gemini configured. Vite returned HTTP 200. The configured Gemini model was gemini-3.5-flash-lite. Successful authenticated Intelligence requests established provider connectivity independently of the health configuration flag.

| Browser question | Result checked against Neo4j |
| --- | --- |
| How is NVIDIA connected to TSMC? | The direct links are nvidia DEPENDS_ON tsmc and tsmc SUPPLIES nvidia, each one hop. Linked outage records have canonical IDs 7d2d4a12-c6b7-55f2-9dfa-959be9ae1968 and ee78e7cf-0f07-57cf-8881-1dcac191c211. |
| Which companies are exposed to a disruption at TSMC? | The deterministic blast radius returned NVIDIA via tsmc SUPPLIES nvidia, hop 1. The API returned HTTP 200, PARTIAL, and no Event references. The browser described potential exposure without claiming a current Event. |
| Explain the supply chain dependency path between NVIDIA and ASML. | nvidia DEPENDS_ON tsmc DEPENDS_ON asml is two hops. Other returned variants use the independently verified reciprocal SUPPLIES edges. The browser response distinguished forward and reverse edge directions. |
| What dependency path connects NVIDIA to Nonexistent Company QZX-9081? | Neo4j returned zero matching companies. The browser displayed INSUFFICIENT with no dependency path or Event evidence. |

Loading exposed the running state and disabled repeat submission. Supporting References displayed PARTIAL provenance. Open Event resolved a canonical Event route and HTTP 200. Open Event Impact used the same canonical ID and displayed the live NVIDIA hop-1 target.

## Defects and provider behavior

- The explainer used Neo4j element IDs in a public Event ID field. The explainer now translates internal evidence identities to stored Event IDs for navigation and omits links when an Event ID is missing.
- The planner correctly recognized company-origin exposure as a deterministic operation, but the Intelligence service only executed generated graph queries. The service now dispatches this question class to the existing bounded company blast-radius service after exact, unique company resolution.
- Traversal order previously rendered every arrow forward. The response now displays the stored edge directions, and the names-only path card uses direction-neutral separators.
- The browser's 30-second deadline could expire during two sequential Gemini calls. The Gemini adapter now bounds each call to 30 seconds, and the browser allows 75 seconds for the full operation. Provider errors retain their classification and redact an echoed credential.
- Live API calls intermittently returned FastAPI HTTP 502 with upstream Gemini HTTP 503. Subsequent live calls returned HTTP 200. No quota error was observed. The previous ConnectError did not recur on the normal connection. For the error-state check, an isolated backend used an unreachable local HTTPS proxy and returned a real HTTP 502 ConnectError. The browser showed the error, displayed no answer, and enabled resubmission.

The Agent response contract still exposes names for path nodes. The browser does not construct Company or Network links from those names. Acceptance G was outside this check.

## Checks

Acceptance F passed on the live Gemini and Neo4j stack. The final focused backend run passed 30 tests, and the final frontend run passed 52 tests and 33 Phase 2 integrity checks. Lint, production build, and git diff --check passed. The build retained its Vite chunk-size warning.

The broader backend run was not clean. It overlapped the directional-path edit, and that regression passed in the final focused run. NLP extraction tests outside Acceptance F also failed or errored in the environment without en_core_web_sm.
