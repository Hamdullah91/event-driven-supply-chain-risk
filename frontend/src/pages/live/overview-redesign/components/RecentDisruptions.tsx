import type { SupplyChainEvent } from "../../../../domain/types";
import { formatEventType, riskBandLabel, riskBandTone } from "../overviewModel";

type Props = {
  allEventsHref: string;
  events: SupplyChainEvent[];
  selectedEventId: string | null;
  onSelectEvent: (eventId: string) => void;
  getEventTitle?: (event: SupplyChainEvent) => string;
};

function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function shortTitle(event: SupplyChainEvent): string {
  const firstCompany = event.affectedEntities?.[0]?.name;
  if (firstCompany) return firstCompany;
  return formatEventType(event.eventType);
}

export function RecentDisruptions({
  allEventsHref,
  events,
  selectedEventId,
  onSelectEvent,
  getEventTitle,
}: Props) {
  return (
    <aside className="ov-rail" aria-label="Recent disruptions">
      <div className="ov-card-head">
        <h2 className="ov-card-title">Disruptions</h2>
        <a className="ov-link" href={allEventsHref}>
          View all
        </a>
      </div>

      {events.length === 0 ? (
        <div className="ov-empty">No events recorded</div>
      ) : (
        <ul className="ov-timeline">
          {events.map((event) => {
            const isSelected = event.eventId === selectedEventId;
            return (
              <li key={event.eventId}>
                <button
                  type="button"
                  className="ov-timeline-item"
                  aria-pressed={isSelected}
                  onClick={() => onSelectEvent(event.eventId)}
                >
                  <span
                    className="ov-sev-dot"
                    data-tone={riskBandTone(event.severity)}
                    aria-hidden="true"
                  />
                  <div style={{ minWidth: 0 }}>
                    <div className="ov-tl-name">
                      {getEventTitle ? getEventTitle(event) : shortTitle(event)}
                    </div>
                    <div className="ov-tl-sub">
                      {riskBandLabel(event.severity)} · {formatEventType(event.eventType)}
                    </div>
                  </div>
                  <span className="ov-tl-date ov-num">{shortDate(event.timestamp)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
