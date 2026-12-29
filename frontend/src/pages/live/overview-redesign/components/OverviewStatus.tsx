import { ChevronDown } from "lucide-react";
import type { SystemHealth } from "../../../../domain/types";
import { formatUtcTimestamp } from "../overviewModel";

type Props = {
  health: SystemHealth;
  updatedAtUtc: string;
};

export function OverviewStatus({ health, updatedAtUtc }: Props) {
  const entries = Object.entries(health.services);
  return (
    <section className="ov-panel" aria-label="System details">
      <details>
        <summary className="ov-disclosure-summary">
          <span>System details</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--ov-muted)", fontSize: 12, fontWeight: 500 }}>
            Status: {health.status}
            <ChevronDown size={15} aria-hidden="true" />
          </span>
        </summary>
        <div className="ov-disclosure-body">
          <div>
            Snapshot timestamp: <span className="ov-num">{formatUtcTimestamp(updatedAtUtc)}</span>
          </div>
          {entries.map(([name, service]) => (
            <div key={name} className="ov-service-row">
              <strong style={{ color: "var(--ov-ink)" }}>{name}</strong>
              <span>
                {service.status}
                {service.detail ? ` — ${service.detail}` : ""}
              </span>
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
