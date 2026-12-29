import type { IndustryRiskCounts } from "../../../../domain/types";
import { sortIndustryMatrix } from "../overviewModel";
import { industryHeatmapHref } from "../overviewRoutes";

type Props = {
  matrix: IndustryRiskCounts[];
};

const BANDS = [
  { key: "CRITICAL" as const, tone: "critical" },
  { key: "HIGH" as const, tone: "high" },
  { key: "MEDIUM" as const, tone: "medium" },
  { key: "LOW" as const, tone: "low" },
  { key: "NONE" as const, tone: "none" },
];

export function IndustryContext({ matrix }: Props) {
  const sorted = sortIndustryMatrix(matrix);

  return (
    <section className="ov-vis-card" aria-label="Risk by industry">
      <div className="ov-card-head">
        <h2 className="ov-card-title">By industry</h2>
        <a className="ov-link" href={industryHeatmapHref()}>
          Heatmap
        </a>
      </div>

      {sorted.length === 0 ? (
        <div className="ov-empty">No industry data</div>
      ) : (
        <div className="ov-stack-list">
          {sorted.map((row) => {
            const total = Math.max(1, row.companyCount);
            return (
              <div key={row.industryId ?? "unassigned"} className="ov-stack-item">
                <div className="ov-stack-head">
                  <span className="ov-stack-name">{row.name}</span>
                  <span className="ov-num" style={{ color: "var(--ov-muted)" }}>
                    {row.companyCount}
                  </span>
                </div>
                <div
                  className="ov-stack-track"
                  role="img"
                  aria-label={`${row.name}: ${row.counts.CRITICAL} critical, ${row.counts.HIGH} high, ${row.counts.MEDIUM} medium, ${row.counts.LOW} low, ${row.counts.NONE} none`}
                >
                  {BANDS.map(({ key, tone }) => {
                    const count = row.counts[key] ?? 0;
                    if (count <= 0) return null;
                    return (
                      <div
                        key={key}
                        className="ov-stack-seg"
                        data-tone={tone}
                        style={{ width: `${(count / total) * 100}%` }}
                        title={`${key}: ${count}`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
