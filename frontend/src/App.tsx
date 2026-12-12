import { lazy, Suspense } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { HashRouter } from "react-router-dom";

import { RouteLoadBoundary, RouteLoading } from "./app/RouteLoadBoundary";
import { LiveApp } from "./app/LiveApp";
import { environment } from "./config/environment";
import { queryClient } from "./query/queryClient";
import { RiskStreamProvider } from "./realtime/RiskStreamProvider";

const DemoApp = lazy(() => import("./app/DemoApp").then(module => ({ default: module.DemoApp })));

export default function App() {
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
