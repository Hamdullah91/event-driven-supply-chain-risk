import { liveHref } from "./liveRoutes";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Activity, ArrowUpRight, Menu, RefreshCw } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useUiStore } from "../../../state/uiStore";
import { reconcileDeliveryGap, refetchForRiskUpdate } from "../../../realtime/riskStreamInvalidation";
import { useRiskStream } from "../../../realtime/riskStreamContext";
import { useDetailedHealth } from "../../../query/hooks";
import { HEADER_DESTINATIONS, experimentNavHref } from "../overview-redesign/overviewRoutes";
import "../overview-redesign/OverviewRedesign.css";
import "../redesign-shared/Workspace.css";
import "./LiveRedesign.css";

function statusTone(status: string | undefined): "low" | "medium" | "critical" | "none" {
  const s = (status ?? "").toLowerCase();
  if (s === "healthy" || s === "available" || s === "configured" || s === "connected") return "low";
  if (s === "degraded" || s === "connecting" || s === "reconnecting") return "medium";
  if (s === "unhealthy" || s === "error" || s === "offline" || s === "unavailable") return "critical";
  return "none";
}

export function LiveWorkspace({
  active,
  children,
  compactContainer = false,
  headerToolsExtra,
  inspector,
}: {
  active: "overview" | "events" | "intelligence" | "companies" | "network" | "risk-analysis";
  children: ReactNode;
  compactContainer?: boolean;
  headerToolsExtra?: ReactNode;
  inspector?: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const healthRef = useRef<HTMLDivElement | null>(null);
  const health = useDetailedHealth();
  const stream = useRiskStream();
  const client = useQueryClient();
  const notification = useUiStore((s) => s.newRiskNotification);
  const lastCompaniesHref = useUiStore((s) => s.lastCompaniesHref);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(false);

  async function refreshRisk() {
    if (refreshing) return;
    const update = notification;
    const gap = stream.deliveryGap;
    setRefreshing(true);
    setRefreshError(false);
    try {
      if (gap !== undefined || update?.requiresReconciliation) {
        await reconcileDeliveryGap(client);
      } else if (update) {
        await refetchForRiskUpdate(client, update);
      }
      if (useUiStore.getState().newRiskNotification === update) {
        useUiStore.getState().setNewRiskNotification(null);
      }
      if (gap !== undefined && stream.connectionState === "CONNECTED") {
        stream.acknowledgeGap?.(gap);
      }
    } catch {
      setRefreshError(true);
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (!healthOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (healthRef.current && !healthRef.current.contains(e.target as Node)) {
        setHealthOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHealthOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [healthOpen]);

  const apiStatus = health.isError
    ? "offline"
    : health.isPending
      ? "connecting"
      : health.data?.status ?? "unknown";
  const neo4jStatus = health.isError
    ? "unavailable"
    : health.isPending
      ? "connecting"
      : health.data?.services.neo4j?.status ?? "unknown";

  const activeDest = HEADER_DESTINATIONS.find((d) => d.key === active)!;
  const fixtureHref = experimentNavHref(activeDest, "h3-controlled");

  return (
    <div className="ov-shell rw-shell lv2-shell">
      <header className="ov-header">
        <a className="ov-brand" href={liveHref("overview")}>
          <span className="ov-brand-mark">SC</span>
          <span>SC Risk</span>
        </a>
        <button
          className="ov-menu-btn"
          aria-label="Toggle navigation menu"
          aria-expanded={menu}
          type="button"
          onClick={() => setMenu((v) => !v)}
        >
          <Menu size={16} />
        </button>
        <nav
          className="ov-nav"
          aria-label="Primary navigation"
          data-open={menu ? "true" : "false"}
        >
          {HEADER_DESTINATIONS.map((d) => {
            const href =
              d.key === "companies" && lastCompaniesHref && active !== "companies"
                ? lastCompaniesHref
                : liveHref(d.key);
            return (
              <a
                key={d.key}
                className="ov-nav-link"
                href={href}
                aria-current={d.key === active ? "page" : undefined}
              >
                {d.label}
              </a>
            );
          })}
        </nav>
        <div className="ov-header-tools">
          <div className="lv2-health-wrap" ref={healthRef}>
            <button
              type="button"
              className="ov-btn lv2-health-trigger"
              aria-expanded={healthOpen}
              aria-haspopup="dialog"
              aria-label="Health"
              onClick={() => setHealthOpen((v) => !v)}
            >
              <span
                className="lv2-health-dot"
                data-tone={statusTone(apiStatus)}
                aria-hidden="true"
              />
              <Activity size={13} aria-hidden="true" />
              <span>Health</span>
            </button>

            {healthOpen && (
              <div
                className="lv2-health-popover"
                role="dialog"
                aria-label="System health and connection status"
              >
                <div className="lv2-hp-head">
                  <span>System status</span>
                  <span className="ov-badge" data-tone={statusTone(apiStatus)}>
                    {apiStatus}
                  </span>
                </div>

                <dl className="lv2-hp-list">
                  <div>
                    <dt>Neo4j</dt>
                    <dd>
                      <span className="ov-badge" data-tone={statusTone(neo4jStatus)}>
                        {neo4jStatus}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>WebSocket</dt>
                    <dd>
                      <span
                        className="ov-badge"
                        data-tone={statusTone(stream.connectionState)}
                      >
                        {stream.connectionState.toLowerCase()}
                      </span>
                    </dd>
                  </div>
                  {Object.entries(health.data?.services ?? {})
                    .filter(([name]) => name !== "neo4j" && name !== "websocket")
                    .map(([name, svc]) => (
                      <div key={name}>
                        <dt>
                          {name
                            .replaceAll("_", " ")
                            .replace(/\bllm\b/gi, "LLM")
                            .replace(/\bapi\b/gi, "API")}
                        </dt>
                        <dd>
                          <span className="ov-badge" data-tone={statusTone(svc.status)}>
                            {svc.status}
                          </span>
                        </dd>
                      </div>
                    ))}
                </dl>

                {stream.lastUpdated && (
                  <div className="lv2-hp-meta">
                    Last risk update: {stream.lastUpdated}
                  </div>
                )}

                <div className="lv2-hp-foot">
                  <a
                    className="ov-link lv2-hp-link"
                    href={fixtureHref}
                    onClick={() => setHealthOpen(false)}
                  >
                    Fixture preview
                    <ArrowUpRight size={12} aria-hidden="true" />
                  </a>
                </div>
              </div>
            )}
          </div>

          {headerToolsExtra}

          <span
            className="ov-badge"
            data-tone={statusTone(apiStatus)}
            title={
              stream.connectionState === "CONNECTED"
                ? `Stream connected${stream.lastUpdated ? ` · ${stream.lastUpdated}` : ""}`
                : `Stream ${stream.connectionState.toLowerCase()}`
            }
          >
            {health.isError ? "Offline" : health.isPending ? "Connecting" : "Live"}
          </span>
        </div>
      </header>
      <div className="ov-body">
        <main className="ov-workspace">
          <div className={compactContainer ? "ov-container" : "ov-container rw-container"}>
            {(notification || stream.deliveryGap !== undefined) && (
              <section className="lv2-update" role="status" data-testid="v2-risk-update-notice">
                <div>
                  <strong>
                    {stream.deliveryGap !== undefined
                      ? "Possible missed risk updates"
                      : "New risk data available"}
                  </strong>
                  <p>
                    {stream.deliveryGap !== undefined
                      ? "Connection interrupted. Refresh active risk and event queries to reconcile."
                      : `${notification?.pendingUpdates?.length ?? 1} pending update(s) · ${notification?.timestamp}`}
                  </p>
                  <p>Current analysis remains unchanged until refreshed.</p>
                  {refreshError && (
                    <p role="alert">Refresh failed. Data may remain stale; retry.</p>
                  )}
                </div>
                <button
                  type="button"
                  className="ov-btn"
                  disabled={refreshing}
                  onClick={() => void refreshRisk()}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  {refreshing ? "Refreshing…" : "Refresh risk data"}
                </button>
              </section>
            )}
            {children}
          </div>
        </main>
        {inspector}
      </div>
    </div>
  );
}

export function QueryState({
  pending,
  error,
  empty,
}: {
  pending: boolean;
  error?: unknown;
  empty?: string;
}) {
  if (pending) return <div className="ov-empty" role="status">Loading live data…</div>;
  if (error)
    return (
      <div className="ov-empty lv2-error" role="alert">
        {error instanceof Error ? error.message : "Backend request failed."} No fixture data is substituted.
      </div>
    );
  return empty ? <div className="ov-empty" role="status">{empty}</div> : null;
}
