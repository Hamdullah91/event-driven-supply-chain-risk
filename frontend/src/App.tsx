import { lazy, Suspense, useEffect, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { HashRouter } from "react-router-dom";

import { RouteLoadBoundary, RouteLoading } from "./app/RouteLoadBoundary";
import { LiveApp } from "./app/LiveApp";
import { environment } from "./config/environment";
import { queryClient } from "./query/queryClient";
import { RiskStreamProvider } from "./realtime/RiskStreamProvider";

const DemoApp = lazy(() => import("./app/DemoApp").then(module => ({ default: module.DemoApp })));
const OverviewRedesignPage = lazy(() =>
  import("./pages/live/overview-redesign/OverviewRedesignPage").then(module => ({
    default: module.OverviewRedesignPage,
  })),
);

const EventsRedesignPage = lazy(() => import("./pages/live/events-redesign/EventsRedesignPage").then(module => ({ default: module.EventsRedesignPage })));

const NetworkRedesignPage = lazy(() => import("./pages/live/network-redesign/NetworkRedesignPage").then(module => ({ default: module.NetworkRedesignPage })));
const CompaniesRedesignPage = lazy(() => import("./pages/live/companies-redesign/CompaniesRedesignPage").then(module => ({ default: module.CompaniesRedesignPage })));

const RiskAnalysisRedesignPage = lazy(() => import("./pages/live/risk-analysis-redesign/RiskAnalysisRedesignPage").then(module => ({ default: module.RiskAnalysisRedesignPage })));
const IntelligenceRedesignPage = lazy(() => import("./pages/live/intelligence-redesign/IntelligenceRedesignPage").then(module => ({ default: module.IntelligenceRedesignPage })));

const LiveEventsV2 = lazy(() => import("./pages/live/redesign-live/LiveEventsV2").then(m => ({default:m.LiveEventsV2})));
const LiveIntelligenceV2 = lazy(() => import("./pages/live/redesign-live/LiveIntelligenceV2").then(m => ({default:m.LiveIntelligenceV2})));

function experimentRoute(): "overview" | "events" | "network" | "companies" | "risk-analysis" | "intelligence" | "live-events" | "live-intelligence" | null {
  const hash = window.location.hash;
  const path = hash.split("?")[0];
  if (path === "#/experiment/overview") return "overview";
  if (path === "#/experiment/events") return "events";
  if (path === "#/experiment/network") return "network";
  if (path === "#/experiment/companies") return "companies";
  if (path === "#/experiment/risk-analysis") return "risk-analysis";
  if (path === "#/experiment/intelligence") return "intelligence";
  if (path === "#/experiment/live/events") return "live-events";
  if (path === "#/experiment/live/intelligence") return "live-intelligence";
  return null;
}

export default function App() {
  const [showExperiment, setShowExperiment] = useState(experimentRoute);

  useEffect(() => {
    const sync = () => {
      setShowExperiment(experimentRoute());
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  if (showExperiment === "live-events" || showExperiment === "live-intelligence") {
    return <QueryClientProvider client={queryClient}><RiskStreamProvider><RouteLoadBoundary key={showExperiment}><Suspense fallback={<RouteLoading />}>{showExperiment === "live-events" ? <LiveEventsV2 /> : <LiveIntelligenceV2 />}</Suspense></RouteLoadBoundary></RiskStreamProvider></QueryClientProvider>;
  }

  if (showExperiment) {
    return (
      <RouteLoadBoundary>
        <Suspense fallback={<RouteLoading />}>
          {showExperiment === "events" ? <EventsRedesignPage /> : showExperiment === "network" ? <NetworkRedesignPage /> : showExperiment === "companies" ? <CompaniesRedesignPage /> : showExperiment === "risk-analysis" ? <RiskAnalysisRedesignPage /> : showExperiment === "intelligence" ? <IntelligenceRedesignPage /> : <OverviewRedesignPage />}
        </Suspense>
      </RouteLoadBoundary>
    );
  }

  if (environment.dataMode === "demo") return <RouteLoadBoundary><Suspense fallback={<RouteLoading />}><DemoApp /></Suspense></RouteLoadBoundary>;

  return (
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <RiskStreamProvider>
          <LiveApp />
        </RiskStreamProvider>
      </HashRouter>
    </QueryClientProvider>
  );
}
