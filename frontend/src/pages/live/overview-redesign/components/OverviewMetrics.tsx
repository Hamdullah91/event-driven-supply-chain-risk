import type { OverviewMetricsModel } from "../overviewModel";

type Props = {
  metrics: OverviewMetricsModel;
  populationCount: number;
};

export function OverviewMetrics({ metrics, populationCount }: Props) {
  return (
    <section className="ov-kpi-strip" aria-label="Key supply chain risk metrics">
      <div className="ov-kpi-cell" title="Known companies in the graph baseline">
        <div className="ov-kpi-left">
          <span className="ov-kpi-label">Companies</span>
          <span className="ov-kpi-value ov-num">{metrics.knownCompanies}</span>
        </div>
        <span className="ov-kpi-dot" style={{ background: "#64748b" }} aria-hidden="true" />
      </div>

      <div className="ov-kpi-cell" title="All-time recorded supply chain events">
        <div className="ov-kpi-left">
          <span className="ov-kpi-label">Events</span>
          <span className="ov-kpi-value ov-num">{metrics.recordedEvents}</span>
        </div>
        <span className="ov-kpi-dot" style={{ background: "#1d4ed8" }} aria-hidden="true" />
      </div>

      <div
        className="ov-kpi-cell"
        title={`Companies with at least one linked event out of ${populationCount} ranked`}
      >
        <div className="ov-kpi-left">
          <span className="ov-kpi-label">Exposed</span>
          <span className="ov-kpi-value ov-num">{metrics.companiesWithEvents}</span>
        </div>
        <span className="ov-kpi-dot" style={{ background: "#c2410c" }} aria-hidden="true" />
      </div>

      <div className="ov-kpi-cell" title={metrics.criticalScopeLabel}>
        <div className="ov-kpi-left">
          <span className="ov-kpi-label">Critical</span>
          <span
            className="ov-kpi-value ov-num"
            style={{ color: metrics.criticalCurrentRisk > 0 ? "var(--ov-critical-ink)" : undefined }}
          >
            {metrics.criticalCurrentRisk}
          </span>
        </div>
        <span
          className="ov-kpi-dot"
          style={{ background: metrics.criticalCurrentRisk > 0 ? "#be123c" : "#94a3b8" }}
          aria-hidden="true"
        />
      </div>
    </section>
  );
}
