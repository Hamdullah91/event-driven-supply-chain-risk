import { lazy, Suspense } from "react";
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
const OverviewRedesignPage = lazy(() => import("../pages/live/overview-redesign/OverviewRedesignPage").then(module => ({ default: module.OverviewRedesignPage })));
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

  const onSectionChange = (section: NavigationSection) => {
    if (section === sectionFromPath(location.pathname) && location.pathname !== "/overview-redesign") return;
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
    <LiveAppShell experimentalOverview={location.pathname === "/overview-redesign"} activeSection={sectionFromPath(location.pathname)} onSectionChange={onSectionChange} inspectorRef={inspectorRef} onInspect={(ref) => { const params = new URLSearchParams(location.search); if (location.pathname === '/network' && params.get('mode') === 'impact' && params.has('targetId')) { params.delete('targetId'); params.delete('pathId'); navigate({ pathname: location.pathname, search: params.toString() }, { replace: true }); useUiStore.setState({ inspectorRef: ref, highlightedPathId: null, selectedGraphObjectId: null }); } else setInspectorRef(ref); }} onCloseInspector={() => { if (location.pathname === "/network") { const params = new URLSearchParams(location.search); if (params.get("mode") === "impact" && params.has("targetId")) { params.delete("targetId"); params.delete("pathId"); navigate({ pathname: location.pathname, search: params.toString() }, { replace: true }); } clearSelection(); } else setInspectorRef(null); }} onInspectorAction={inspectorAction}><RouteLoadBoundary key={location.pathname === "/overview-redesign" ? "overview-redesign" : sectionFromPath(location.pathname)}><Suspense fallback={<RouteLoading />}><Routes><Route path="/overview" element={<LiveOverviewPage />} /><Route path="/overview-redesign" element={<OverviewRedesignPage />} /><Route path="/events" element={<LiveEventsPage />} /><Route path="/events/:eventId" element={<LiveEventsPage />} /><Route path="/network" element={<LiveNetworkPage />} /><Route path="/companies" element={<LiveCompaniesPage />} /><Route path="/companies/:companyId" element={<LiveCompaniesPage />} /><Route path="/risk-analysis" element={<LiveRiskAnalysisPage />} /><Route path="/intelligence" element={<LiveIntelligencePage />} /><Route path="/" element={<Navigate to="/overview" replace />} /><Route path="*" element={<Navigate to="/overview" replace />} /></Routes></Suspense></RouteLoadBoundary></LiveAppShell>
  </>;
}
