import { ExternalLink, FileSearch } from "lucide-react";
import {
  formatScore,
  riskBandLabel,
  riskBandTone,
  type BriefSummary,
} from "../overviewModel";
import { eventDetailHref } from "../overviewRoutes";

type Props = {
  brief: BriefSummary | null;
  onInspectEvent: () => void;
};

export function DisruptionBrief({ brief, onInspectEvent }: Props) {
  if (!brief) {
    return (
      <section className="ov-panel" aria-label="Selected disruption brief">
        <div className="ov-empty">
          No disruption selected. When events are recorded, the newest disruption brief appears
          here with direct and downstream exposure scope.
        </div>
      </section>
    );
  }

  return (
    <section className="ov-panel" aria-label="Selected disruption brief">
      <div className="ov-brief">
        <div style={{ minWidth: 0 }}>
          <div className="ov-brief-top">
            <span className="ov-badge" data-tone={riskBandTone(brief.severity)}>
              Severity: {riskBandLabel(brief.severity)}
            </span>
            <span className="ov-brief-type">{brief.eventTypeLabel}</span>
            {brief.confidencePct ? (
              <span className="ov-badge" data-tone="none">
                Classification confidence: {brief.confidencePct}
              </span>
            ) : (
              <span className="ov-badge" data-tone="unknown">
                Confidence: Not available
              </span>
            )}
            <span
              className="ov-badge"
              data-tone={brief.evidenceStatus === "AVAILABLE" ? "low" : "unknown"}
            >
              Evidence: {brief.evidenceStatus}
            </span>
          </div>

          <p className="ov-brief-desc">{brief.description}</p>

          <div className="ov-brief-meta">
            <span>{brief.timestampUtc}</span>
            <span>Source: {brief.source}</span>
            {brief.sourceUrl && (
              <a
                className="ov-link"
                href={brief.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Source link <ExternalLink size={12} aria-hidden="true" />
              </a>
            )}
            <span className="ov-num">ID: {brief.eventId}</span>
          </div>
        </div>

        <div className="ov-brief-right">
          <div className="ov-brief-stats">
            <div className="ov-brief-stat">
              <span className="ov-brief-stat-val ov-num">{brief.directCount}</span>
              <span className="ov-brief-stat-lbl">Direct H0</span>
            </div>
            <div className="ov-brief-stat">
              <span className="ov-brief-stat-val ov-num">{brief.potentialExposureCount}</span>
              <span className="ov-brief-stat-lbl">Potential H1–H3</span>
            </div>
            <div className="ov-brief-stat">
              <span className="ov-brief-stat-val ov-num">
                {brief.peakEventRisk === null ? "N/A" : formatScore(brief.peakEventRisk)}
              </span>
              <span className="ov-brief-stat-lbl">Peak event risk</span>
            </div>
          </div>

          <div className="ov-brief-actions">
            <button type="button" className="ov-btn ov-btn-sm" onClick={onInspectEvent}>
              <FileSearch size={13} aria-hidden="true" />
              Evidence
            </button>
            <a className="ov-btn ov-btn-sm ov-btn-primary" href={eventDetailHref(brief.eventId)}>
              Open event
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
