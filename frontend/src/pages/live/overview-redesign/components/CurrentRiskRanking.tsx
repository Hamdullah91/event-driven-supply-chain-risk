import type { RankingCompany } from "../../../../domain/types";
import { formatScore, riskBandTone } from "../overviewModel";

type Props = {
  analysisHref: string;
  rows: RankingCompany[];
  onInspectCompany: (companyId: string) => void;
};

export function CurrentRiskRanking({ rows, onInspectCompany, analysisHref }: Props) {
  return (
    <section className="ov-vis-card" aria-label="Top risk companies">
      <div className="ov-card-head">
        <h2 className="ov-card-title">Top risk</h2>
        <a className="ov-link" href={analysisHref}>
          Analyze
        </a>
      </div>

      {rows.length === 0 ? (
        <div className="ov-empty">No ranked companies</div>
      ) : (
        <>
          <ul className="ov-bar-list">
            {rows.map((row) => {
              const pct = Math.max(0, Math.min(100, row.currentRisk * 100));
              const tone = riskBandTone(row.riskLevel);
              return (
                <li key={row.companyId}>
                  <button
                    type="button"
                    className="ov-bar-btn"
                    onClick={() => onInspectCompany(row.companyId)}
                    title={`${row.name}: ${formatScore(row.currentRisk)} (${row.riskLevel})`}
                  >
                    <span className="ov-bar-name">{row.name}</span>
                    <div className="ov-bar-track" aria-hidden="true">
                      <div
                        className="ov-bar-fill"
                        data-tone={tone}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="ov-bar-score ov-num">
                      {formatScore(row.currentRisk)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <a className="ov-link ov-bar-view-all" href={analysisHref}>
            View all
          </a>
        </>
      )}
    </section>
  );
}
