import type { RankingCompany } from "../../../../domain/types";
import { formatScore, riskBandLabel, riskBandTone } from "../overviewModel";

type Props = {
  analysisHref: string;
  rows: RankingCompany[];
  onInspectCompany: (companyId: string) => void;
  linkLabel?: string;
  showDetails?: boolean;
};

export function CurrentRiskRanking({
  rows,
  onInspectCompany,
  analysisHref,
  linkLabel = "Analyze",
  showDetails = false,
}: Props) {
  return (
    <section className="ov-vis-card" aria-label="Top risk companies">
      <div className="ov-card-head">
        <h2 className="ov-card-title">Top risk</h2>
        <a className="ov-link" href={analysisHref}>
          {linkLabel}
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
                    className={
                      showDetails ? "ov-bar-btn lv2-bar-btn-detail" : "ov-bar-btn"
                    }
                    onClick={() => onInspectCompany(row.companyId)}
                    title={`${row.name}: ${formatScore(row.currentRisk)} (${riskBandLabel(row.riskLevel)}, ${row.contributingEventCount} distinct events)`}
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
                    {showDetails && (
                      <span className="lv2-bar-meta">
                        <span className="ov-badge lv2-band-outline" data-tone={tone}>
                          {riskBandLabel(row.riskLevel)}
                        </span>
                        <span className="lv2-card-sub ov-num">
                          {row.contributingEventCount}{" "}
                          {row.contributingEventCount === 1 ? "event" : "events"}
                        </span>
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
