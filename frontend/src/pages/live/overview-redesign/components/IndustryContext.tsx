import { useState } from "react";
import type { IndustryRiskCounts } from "../../../../domain/types";
import { sortIndustryMatrix } from "../overviewModel";

type Props = {
  heatmapHref: string;
  matrix: IndustryRiskCounts[];
  linkLabel?: string;
  showTableToggle?: boolean;
  footnote?: string;
};

const BANDS = [
  { key: "CRITICAL" as const, label: "Critical", tone: "critical" },
  { key: "HIGH" as const, label: "High", tone: "high" },
  { key: "MEDIUM" as const, label: "Medium", tone: "medium" },
  { key: "LOW" as const, label: "Low", tone: "low" },
  { key: "NONE" as const, label: "None modeled", tone: "none" },
];

export function IndustryContext({
  matrix,
  heatmapHref,
  linkLabel = "Heatmap",
  showTableToggle = false,
  footnote,
}: Props) {
  const sorted = sortIndustryMatrix(matrix);
  const [tableView, setTableView] = useState(false);

  return (
    <section className="ov-vis-card" aria-label="Risk by industry">
      <div className="ov-card-head">
        <h2 className="ov-card-title">By industry</h2>
        <div className="lv2-card-actions">
          {showTableToggle && sorted.length > 0 && (
            <button
              type="button"
              className="ov-link lv2-link-btn"
              onClick={() => setTableView((v) => !v)}
            >
              {tableView ? "Chart view" : "Table view"}
            </button>
          )}
          <a className="ov-link" href={heatmapHref}>
            {linkLabel}
          </a>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="ov-empty">No industry data</div>
      ) : tableView ? (
        <div className="rw-table-wrap">
          <table className="rw-table lv2-compact-table">
            <thead>
              <tr>
                <th scope="col">Industry</th>
                <th scope="col">Members</th>
                <th scope="col">Crit</th>
                <th scope="col">High</th>
                <th scope="col">Med</th>
                <th scope="col">Low</th>
                <th scope="col">None</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => (
                <tr key={row.industryId ?? "unassigned"}>
                  <td>{row.name}</td>
                  <td className="ov-num">{row.companyCount}</td>
                  <td className="ov-num">{row.counts.CRITICAL ?? 0}</td>
                  <td className="ov-num">{row.counts.HIGH ?? 0}</td>
                  <td className="ov-num">{row.counts.MEDIUM ?? 0}</td>
                  <td className="ov-num">{row.counts.LOW ?? 0}</td>
                  <td className="ov-num">{row.counts.NONE ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
                  aria-label={`${row.name}: ${row.counts.CRITICAL} critical, ${row.counts.HIGH} high, ${row.counts.MEDIUM} medium, ${row.counts.LOW} low, ${row.counts.NONE} none modeled`}
                >
                  {BANDS.map(({ key, label, tone }) => {
                    const count = row.counts[key] ?? 0;
                    if (count <= 0) return null;
                    return (
                      <div
                        key={key}
                        className="ov-stack-seg"
                        data-tone={tone}
                        style={{ width: `${(count / total) * 100}%` }}
                        title={`${label}: ${count}`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {footnote && <p className="lv2-card-footnote">{footnote}</p>}
    </section>
  );
}
