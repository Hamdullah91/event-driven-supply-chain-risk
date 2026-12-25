import { Link, useSearchParams } from "react-router-dom";
import type { ReactNode } from "react";
import { PropagationPreview } from "./PropagationPreview";
import { LiveOverviewRedesign } from "./LiveOverviewRedesign";
import { previewEvents, previewIndustry, previewMetrics, previewRanking, type PreviewEvent } from "./overviewFixtures";

function Panel({ title, note, children, className = "" }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return <section className={"redesign-preview-panel redesign-data-panel " + className} aria-label={title}>
    <h2>{title}</h2>{note && <p className="redesign-panel-note">{note}</p>}{children}
  </section>;
}
function Severity({ value }: { value: string }) {
  return <span className={"redesign-band redesign-band--" + value.toLowerCase()}>{value.toUpperCase()}</span>;
}
function OverviewMetrics() {
  return <section className="redesign-metrics" aria-label="Fixture overview metrics">
    {previewMetrics.map(metric => <div className="redesign-preview-panel redesign-metric" key={metric.label}>
      <span>{metric.label}</span><strong>{metric.value}</strong><small>{metric.detail}</small>
    </div>)}
  </section>;
}
function DisruptionBrief({ event }: { event: PreviewEvent | undefined }) {
  const targets = event?.targets ?? [];
  return <Panel title="Selected disruption" className="redesign-brief">
    {!event ? <p>Selected fixture unavailable. Choose another disruption.</p> : <div className="redesign-brief-grid">
      <div><div className="redesign-event-heading"><strong>{event.type}</strong><Severity value={event.severity}/></div>
        <p>{event.description}</p><small>{event.timestamp} · Synthetic source · Confidence {event.confidence === null ? "Not available" : Math.round(event.confidence * 100) + "%"}</small>
      </div>
      <dl className="redesign-brief-metrics">
        <div><dt>Direct H0</dt><dd>{targets.filter(target => target.hop === 0).length}</dd></div>
        <div><dt>Potential H1–H3</dt><dd>{targets.filter(target => target.hop > 0).length}</dd></div>
        <div><dt>Peak event risk</dt><dd>{targets.length ? Math.max(...targets.map(target => target.score)).toFixed(3) : "N/A"}</dd></div>
      </dl>
    </div>}
  </Panel>;
}
function RecentDisruptions({ event, select }: { event: PreviewEvent | undefined; select: (id: string) => void }) {
  return <Panel title="Recent disruptions" note="Five deterministic fixture records, newest first.">
    <div className="redesign-queue">{previewEvents.map(item => <button type="button" key={item.id} aria-pressed={item.id === event?.id} onClick={() => select(item.id)}>
      <span className="redesign-queue-title"><strong>{item.type}</strong><Severity value={item.severity}/></span>
      <span>{item.description}</span><small>{item.timestamp}</small>
    </button>)}</div>
  </Panel>;
}
function EventExposureTable({ event, onSelect }: { event: PreviewEvent | undefined; onSelect: (id: string) => void }) {
  const targets = [...(event?.targets ?? [])].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return <Panel title="Selected-event exposure" note={Math.min(5, targets.length) + " of " + targets.length + " fixture targets · modeled event risk"}>
    {targets.length ? <div className="redesign-table-wrap"><table><thead><tr><th>Company</th><th>Hop</th><th>Score</th><th>Explain</th></tr></thead><tbody>
      {targets.slice(0, 5).map(target => <tr key={target.id}><th scope="row">{target.name}</th><td>H{target.hop}</td><td>{target.score.toFixed(3)}</td><td><button type="button" className="redesign-explain" onClick={() => onSelect(target.id)} aria-label={"Explain " + target.name}>Explain</button></td></tr>)}
    </tbody></table></div> : <p>No fixture targets returned.</p>}
  </Panel>;
}
function CurrentRiskRanking() {
  return <Panel title="Current company risk" note="Top five of six fixture companies · aggregate score, 0–1">
    <div className="redesign-ranking">{previewRanking.slice(0, 5).map(row => <div key={row.id} className="redesign-rank-row">
      <span>{row.name}</span><span className="redesign-bar" aria-hidden="true"><span style={{ width: (row.score * 100) + "%" }}/></span>
      <span>{row.score.toFixed(3)}</span><Severity value={row.band}/>
    </div>)}</div>
    <small className="redesign-panel-note">Independent of the selected event; illustrative scores only.</small>
  </Panel>;
}
function IndustryContext() {
  return <Panel title="Industry context" note="Fixture membership counts, not portfolio totals. Memberships may overlap.">
    <div className="redesign-table-wrap"><table><thead><tr><th>Industry</th>{["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"].map(band => <th key={band}>{band}</th>)}</tr></thead><tbody>
      {previewIndustry.map(row => <tr key={row.name}><th scope="row">{row.name}</th>{row.counts.map((count, index) => <td key={index}>{count}</td>)}</tr>)}
    </tbody></table></div>
  </Panel>;
}
function FixtureOverview() {
  const [params, setParams] = useSearchParams();
  const id = params.get("eventId");
  const event = id === null ? previewEvents[0] : previewEvents.find(item => item.id === id);
  const select = (eventId: string) => setParams(previous => { const next = new URLSearchParams(previous); next.set("eventId", eventId); next.delete("targetId"); return next; });
  const selectTarget = (targetId: string) => setParams(previous => { const next = new URLSearchParams(previous); next.set("targetId", targetId); return next; }, { replace: true });
  return <section className="overview-redesign-preview" aria-labelledby="overview-redesign-heading" data-testid="overview-redesign-preview">
    <header className="redesign-preview-heading redesign-page-header">
      <div><span className="redesign-preview-label">Experimental preview · No live Overview data</span>
      <h1 id="overview-redesign-heading">Overview redesign</h1><p>Precision Light · Synthetic fixture data</p></div>
      <Link className="redesign-return-link" to="/overview">Return to current Overview</Link>
    </header>
    <OverviewMetrics/>
    <DisruptionBrief event={event}/>
    <div className="redesign-core-grid"><RecentDisruptions event={event} select={select}/><PropagationPreview event={event} targetId={params.get("targetId")} onSelect={selectTarget}/></div>
    <div className="redesign-rank-grid"><EventExposureTable event={event} onSelect={selectTarget}/><CurrentRiskRanking/></div>
    <IndustryContext/>
    <details className="redesign-preview-panel redesign-system"><summary>System details</summary><p>Isolated fixture workspace. No live Overview data or provider health is represented by these components. The shared header reports its own connection state.</p></details>
  </section>;
}

// Live data is the default. Explicit fixture mode is isolated, never a fallback.
export function OverviewRedesignPage() {
  const [params] = useSearchParams();
  return params.get("fixture") === "1" ? <FixtureOverview/> : <LiveOverviewRedesign/>;
}
