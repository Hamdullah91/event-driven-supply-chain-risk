import { lazy, Suspense, useState } from "react";
import { guidedSteps, loadGuidedScenario, type GuidedScenario } from "./guidedDemo";
import { Button } from "../components/ui/Button";
import "./GuidedDemo.css";
import { RouteLoadBoundary, RouteLoading } from "./RouteLoadBoundary";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import type { NavigationSection } from "../components/layout/PrimaryNavigation";
import { LiveAppShell, type LiveInspectorAction } from "../components/live/LiveAppShell";
import { InspectorRouteReconciler } from "../router/InspectorRouteReconciler";
import { useUiStore, type InspectorRef } from "../state/uiStore";

const LiveCompaniesPage = lazy(() => import("../pages/live/LiveCompaniesPage").then(module => ({ default: module.LiveCompaniesPage })));
const LiveEventsPage = lazy(() => import("../pages/live/LiveEventsPage").then(module => ({ default: module.LiveEventsPage })));
const LiveIntelligencePage = lazy(() => import("../pages/live/LiveIntelligencePage").then(module => ({ default: module.LiveIntelligencePage })));
const LiveNetworkPage = lazy(() => import("../pages/live/LiveNetworkPage").then(module => ({ default: module.LiveNetworkPage })));
const LiveOverviewPage = lazy(() => import("../pages/live/LiveOverviewPage").then(module => ({ default: module.LiveOverviewPage })));
const LiveRiskAnalysisPage = lazy(() => import("../pages/live/LiveRiskAnalysisPage").then(module => ({ default: module.LiveRiskAnalysisPage })));

function sectionFromPath(pathname: string): NavigationSection { if (pathname.startsWith("/events")) return "events"; if (pathname.startsWith("/network")) return "network"; if (pathname.startsWith("/companies")) return "companies"; if (pathname.startsWith("/risk-analysis")) return "risk"; if (pathname.startsWith("/intelligence")) return "intelligence"; return "overview"; }
const sectionRoutes: Record<NavigationSection, string> = { overview: "/overview", events: "/events", network: "/network", companies: "/companies", risk: "/risk-analysis", intelligence: "/intelligence" };

export function LiveApp() {
  const navigate = useNavigate();
  const location = useLocation();
  const inspectorRef = useUiStore((state) => state.inspectorRef);
  const setInspectorRef = useUiStore((state) => state.setInspectorRef);
  const clearSelection = useUiStore((state) => state.clearSelection);
  const [guided, setGuided] = useState<{ scenario: GuidedScenario; step: number } | null>(null);
  const [startingDemo, setStartingDemo] = useState(false);
  const [demoError, setDemoError] = useState("");
  const startDemo = async (controlled: boolean) => {
    if (startingDemo || guided) return;
    setStartingDemo(true); setDemoError("");
    try {
      const scenario = await loadGuidedScenario(controlled);
      clearSelection(); setGuided({ scenario, step: 0 }); navigate(guidedSteps(scenario)[0].url);
    } catch (error) { setDemoError(error instanceof Error ? error.message : "Guided scenario unavailable."); }
    finally { setStartingDemo(false); }
  };
  const moveDemo = (step: number) => {
    if (!guided) return;
    const next = guidedSteps(guided.scenario)[step];
    clearSelection();
    if (!next) { setGuided(null); navigate("/overview"); return; }
    setGuided({ ...guided, step }); navigate(next.url);
  };
  const demoSteps = guided ? guidedSteps(guided.scenario) : [];
  const demoQuestion = guided && !guided.scenario.controlled && demoSteps[guided.step]?.label === "Intelligence" ? guided.scenario.question : undefined;

  const onSectionChange = (section: NavigationSection) => {
    if (section === sectionFromPath(location.pathname)) return;
    clearSelection();
    navigate(sectionRoutes[section]);
  };

  const inspectorAction = (action: LiveInspectorAction, ref: InspectorRef) => {
    if (action === "Open Profile" && ref.entityType === "Company") navigate(`/companies/${encodeURIComponent(ref.id)}`);
    else if (action === "Open Event" && ref.entityType === "Event") navigate(`/events/${encodeURIComponent(ref.id)}`);
    else if (action === "Open Event" && ref.kind === "exposure" && ref.context?.eventId) navigate(`/events/${encodeURIComponent(ref.context.eventId)}`);
    else if (action === "Open Company" && ref.context?.relatedCompanyId) navigate(`/companies/${encodeURIComponent(ref.context.relatedCompanyId)}`);
    else if (action === "Explore Network" && ref.entityType === "Company") navigate(`/network?mode=structure&focusType=Company&focusId=${encodeURIComponent(ref.id)}&depth=1`);
    else if (action === "Open Impact" && ref.entityType === "Company") navigate(`/network?mode=impact&focusType=Company&focusId=${encodeURIComponent(ref.id)}&maxHops=3`);
    else if (action === "Open Impact" && ref.entityType === "Event") navigate(`/network?mode=impact&focusType=Event&focusId=${encodeURIComponent(ref.id)}&eventId=${encodeURIComponent(ref.id)}&maxHops=3`);
    else if (action === "Open Impact" && ref.kind === "exposure" && ref.context?.eventId) navigate(`/network?mode=impact&focusType=Event&focusId=${encodeURIComponent(ref.context.eventId)}&eventId=${encodeURIComponent(ref.context.eventId)}&maxHops=3`);
  };

  return <>
    <InspectorRouteReconciler />
    <LiveAppShell activeSection={sectionFromPath(location.pathname)} onSectionChange={onSectionChange} inspectorRef={inspectorRef} onInspect={(ref) => { const params = new URLSearchParams(location.search); if (location.pathname === '/network' && params.get('mode') === 'impact' && params.has('targetId')) { params.delete('targetId'); params.delete('pathId'); navigate({ pathname: location.pathname, search: params.toString() }, { replace: true }); useUiStore.setState({ inspectorRef: ref, highlightedPathId: null, selectedGraphObjectId: null }); } else setInspectorRef(ref); }} onCloseInspector={() => { if (location.pathname === "/network") { const params = new URLSearchParams(location.search); if (params.get("mode") === "impact" && params.has("targetId")) { params.delete("targetId"); params.delete("pathId"); navigate({ pathname: location.pathname, search: params.toString() }, { replace: true }); } clearSelection(); } else setInspectorRef(null); }} onInspectorAction={inspectorAction}><RouteLoadBoundary key={sectionFromPath(location.pathname)}><Suspense fallback={<RouteLoading />}><Routes><Route path="/overview" element={<LiveOverviewPage onStartDemo={controlled => void startDemo(controlled)} demoBusy={startingDemo || Boolean(guided)} demoError={demoError} />} /><Route path="/events" element={<LiveEventsPage />} /><Route path="/events/:eventId" element={<LiveEventsPage />} /><Route path="/network" element={<LiveNetworkPage />} /><Route path="/companies" element={<LiveCompaniesPage />} /><Route path="/companies/:companyId" element={<LiveCompaniesPage />} /><Route path="/risk-analysis" element={<LiveRiskAnalysisPage />} /><Route path="/intelligence" element={<LiveIntelligencePage key={demoQuestion ?? "normal"} initialQuestion={demoQuestion} />} /><Route path="/" element={<Navigate to="/overview" replace />} /><Route path="*" element={<Navigate to="/overview" replace />} /></Routes></Suspense></RouteLoadBoundary>{guided && <section className="guided-demo-bar" aria-label="Guided demo controls"><div className="guided-demo-copy"><strong>{guided.scenario.controlled ? "CONTROLLED TEST · synthetic supply relationships" : "Guided Demo · stored Event"}</strong><span>Step {guided.step + 1} of {demoSteps.length}: {demoSteps[guided.step].label} · {guided.scenario.sourceName} → {guided.scenario.targetName}</span>{guided.scenario.controlled && <small>Controlled article, classification and NLP inputs; live isolated graph and risk engine. Agent step omitted.</small>}</div><div className="guided-demo-actions"><Button disabled={guided.step === 0} onClick={() => moveDemo(guided.step - 1)}>Previous</Button><Button variant="ghost" onClick={() => moveDemo(guided.step)}>Reopen step</Button><Button variant="primary" onClick={() => moveDemo(guided.step + 1)}>{guided.step + 1 === demoSteps.length ? "Finish Demo" : "Next"}</Button><Button variant="ghost" onClick={() => { clearSelection(); setGuided(null); navigate("/overview"); }}>Exit Demo</Button></div></section>}</LiveAppShell>
  </>;
}
