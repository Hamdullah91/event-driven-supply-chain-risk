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

function isExperimentOverviewHash(): boolean {
  const hash = window.location.hash;
  return hash === "#/experiment/overview" || hash.startsWith("#/experiment/overview?");
}

export default function App() {
  const [showExperiment, setShowExperiment] = useState(isExperimentOverviewHash);

  useEffect(() => {
    const sync = () => {
      setShowExperiment(isExperimentOverviewHash());
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  if (showExperiment) {
    return (
      <RouteLoadBoundary>
        <Suspense fallback={<RouteLoading />}>
          <OverviewRedesignPage />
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
