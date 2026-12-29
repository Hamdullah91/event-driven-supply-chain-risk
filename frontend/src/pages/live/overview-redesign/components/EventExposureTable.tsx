import {
  formatScore,
  riskBandLabel,
  riskBandTone,
  type ExposureRow,
} from "../overviewModel";

type Props = {
  rows: ExposureRow[];
  totalTargets: number;
  selectedTargetId: string | null;
  onExplain: (companyId: string, pathId: string) => void;
};

export function EventExposureTable({
  rows,
  totalTargets,
  selectedTargetId,
  onExplain,
}: Props) {
  return (
    <section className="ov-panel ov-col-7" aria-label="Selected-event exposure ranking">
      <div className="ov-panel-head">
        <div>
          <h2 className="ov-section-title">Selected-event exposure ranking</h2>
          <p className="ov-section-sub">
            Top {rows.length} of {totalTargets} returned targets · ordered by propagated risk
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="ov-empty">
          No company exposure targets returned for this event.
        </div>
      ) : (
        <div className="ov-table-wrap">
          <table className="ov-table">
            <thead>
              <tr>
                <th>Company</th>
                <th>Hop</th>
                <th>Band</th>
                <th className="ov-table-num">Event risk</th>
                <th style={{ textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isSelected = row.companyId === selectedTargetId;
                return (
                  <tr key={row.companyId} data-selected={isSelected ? "true" : "false"}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{row.name}</div>
                      {row.isPartial && (
                        <div style={{ fontSize: 11, color: "var(--ov-muted)" }}>
                          Partial edge evidence
                        </div>
                      )}
                    </td>
                    <td className="ov-num">H{row.hop}</td>
                    <td>
                      <span className="ov-badge" data-tone={riskBandTone(row.riskLevel)}>
                        {riskBandLabel(row.riskLevel)}
                      </span>
                    </td>
                    <td className="ov-table-num" style={{ fontWeight: 600 }}>
                      {formatScore(row.propagatedRisk)}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <button
                        type="button"
                        className="ov-btn ov-btn-sm"
                        onClick={() => onExplain(row.companyId, row.pathId)}
                      >
                        Explain
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
