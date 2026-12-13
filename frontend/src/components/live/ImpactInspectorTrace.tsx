import { Link } from "react-router-dom";
import { useCompanyImpact, useEventImpact, useEvent, useCompanyExposure } from "../../query/hooks";
import type { InspectorRef } from "../../state/uiStore";
import { impactMetric } from "../../graph/impactProjection";

const value = (number: number | undefined) => number === undefined ? "Not available" : number.toFixed(3);
function Field({ label, text }: { label: string; text: string }) {
  return <div className="inspector-field"><span>{label}</span><strong title={text}>{text}</strong></div>;
}

export function ImpactInspectorTrace({ reference }: { reference: InspectorRef }) {
  const ctx = reference.context;
  const eventMode = ctx?.impactOriginType === "Event";
  const maxHops = ctx?.impactMaxHops ?? 3;
  const company = useCompanyImpact(eventMode ? undefined : ctx?.impactOriginId, maxHops);
  const impact = useEventImpact(eventMode ? ctx?.impactOriginId : undefined, maxHops);
  const event = useEvent(eventMode ? ctx?.impactOriginId : undefined);
  const exposures = useCompanyExposure(reference.id, maxHops);
  const query = eventMode ? impact : company;
  const analysis = query.data;
  const matchingScope = analysis?.origin.id === ctx?.impactOriginId && analysis?.origin.kind === ctx?.impactOriginType && analysis?.maxHops === maxHops;
  const target = matchingScope ? analysis?.targets.find(t => t.company.id === reference.id && t.pathId === ctx?.impactPathId) : undefined;
  const path = target ? analysis?.paths.find(p => p.pathId === target.pathId) : undefined;
  return <section className="inspector-section" aria-label="Impact calculation trace">
    <span className="inspector-section-label">IMPACT TRACE · {eventMode ? "EVENT RISK" : "TRANSMISSION"}</span>
    {query.isPending ? <p className="inspector-unavailable">Loading selected path…</p> : query.isError || !target || !path || !analysis ? <p className="inspector-unavailable">Exact selected path is unavailable for this scope. No replacement path is inferred.</p> : <>
      <div className="inspector-field-list">
        <Field label={eventMode ? "Originating Event ID" : "Origin company ID"} text={analysis.origin.id}/>
        {eventMode && <><Field label="Event type" text={event.data?.eventType ?? analysis.origin.name}/><Field label="Severity" text={event.data?.severity ?? analysis.severity ?? "Not available"}/><Field label="Classifier confidence" text={event.data?.confidence === undefined ? "Not available" : (event.data.confidence * 100).toFixed(1) + "%"}/></>}
        <Field label="Target company ID" text={target.company.id}/>
        <Field label="Hop distance" text={String(target.hop)}/>
        {eventMode && <Field label="Initial Risk" text={value(path.trace.initialRisk)}/>}
        <Field label="Combined Path Dependency" text={value(path.trace.combinedPathDependency)}/>
        <Field label="Distance Decay" text={value(path.trace.distanceDecay)}/>
        <Field label={eventMode ? "Propagated Event Risk" : "Transmission Factor"} text={value(impactMetric(analysis,target))}/>
      </div>
      <p className="inspector-unavailable">{path.nodes.map(n => n.name).join(" → ")}</p>
      {eventMode && <Link to={"/events/" + encodeURIComponent(analysis.origin.id)}>Open originating Event</Link>}
      <details><summary>View Evidence</summary>
        {eventMode && <div className="inspector-field-list"><Field label="Event source" text={event.data?.source ?? "Not available"}/><Field label="Event source URL" text={event.data?.sourceUrl ?? "Not available"}/><Field label="Event evidence" text={event.data?.evidence.availability ?? "Not available"}/></div>}
        {path.edges === undefined ? <p>Exact edge evidence was not returned.</p> : path.edges.length === 0 ? <p>Direct exposure; no supply-chain edge.</p> : path.edges.map(edge => <div key={edge.id} className="inspector-field-list">
          <Field label="Relationship ID" text={edge.id}/><Field label="SUPPLIES direction" text={edge.sourceCompanyId + " → " + edge.targetCompanyId}/>
          <Field label="Effective dependency weight" text={String(edge.dependencyWeight)}/><Field label="Weight origin" text={edge.weightSource}/>
          <Field label="Evidence availability" text={edge.evidence.availability}/><Field label="Relationship source" text={edge.evidence.source ?? "Not available"}/><Field label="Source URL" text={edge.evidence.sourceUrl ?? "Not available"}/><Field label="Relationship confidence" text={edge.evidence.confidence === undefined ? "Not available" : String(edge.evidence.confidence)}/>
        </div>)}
      </details>
    </>}
    <details><summary>Returned Event contributions (max {maxHops} hops)</summary>
      <p className="inspector-unavailable">Individual exposure paths; repeated Event IDs are alternative paths, not additive shares. Current aggregate risk is separately reported by the backend using the strongest path per Event.</p>
      {exposures.isPending ? <p>Loading contributions…</p> : exposures.isError ? <p>Contributions unavailable.</p> : !exposures.data?.length ? <p>No Event exposures returned.</p> : exposures.data.map((item,index) => <div key={item.exposureId + ":" + index} className="inspector-field-list"><Link to={"/events/" + encodeURIComponent(item.eventId)}>{item.eventType ?? "Event"} · {item.eventId}</Link><Field label={"H" + item.hop + " propagated risk"} text={value(item.propagatedRisk)}/></div>)}
    </details>
  </section>;
}
