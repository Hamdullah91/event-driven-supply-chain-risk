import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useEvent,useEventImpact,useGeography } from "../../query/hooks";
import { buildGeoModel } from "../../geography/geoModel";
import { useUiStore } from "../../state/uiStore";
export function EventGraphContext({eventId}:{eventId:string}){
  const event=useEvent(eventId);
  const associations=event.data?.graphAssociations;
  const impact=useEventImpact(eventId,3),geography=useGeography();
  const context=useMemo(()=>geography.data?buildGeoModel(geography.data).events.find(e=>e.event.id===eventId):undefined,[geography.data,eventId]);
  return <section className="event-detail-section" aria-label="Graph occurrence and propagation"><span className="metadata-text">GRAPH ASSOCIATIONS</span>
    {associations!==undefined?<div className="live-event-associations" data-testid="typed-event-links"><p>Explicit affected graph entities (not necessarily occurrence sites):</p>{associations.filter(a=>a.linkage==="AFFECTS").length?associations.filter(a=>a.linkage==="AFFECTS").map(a=><div key={a.relationship_id}><button type="button" className="live-association-button" onClick={()=>useUiStore.getState().setInspectorRef({kind:"entity",id:a.entity.id,name:a.entity.name,entityType:a.entity.type,context:{eventId}})}><strong>{a.entity.name}</strong><span>{a.entity.type} · {a.entity.id}</span></button><p>Source {a.evidence.source_name??"Not returned"} · evidence {a.evidence.availability} · confidence {a.evidence.confidence??"Not returned"}</p></div>):<p>No recorded affected graph entities.</p>}<p>Occurrence context (explicit OCCURS_AT only):</p>{associations.filter(a=>a.linkage==="OCCURS_AT").length?associations.filter(a=>a.linkage==="OCCURS_AT").map(a=><div key={a.relationship_id}>{a.entity.name} · {a.entity.type} · {a.entity.id}<p>Source {a.evidence.source_name??"Not returned"} · evidence {a.evidence.availability} · confidence {a.evidence.confidence??"Not returned"}</p>{context?.sites.filter(s=>s.link.id===a.relationship_id).map(s=><p key={s.link.id}>City context: {s.locations.map(l=>l.name).join(", ")||"Not returned"} · Country: {s.countries.map(c=>c.name).join(", ")||"Not returned"}</p>)}</div>):<p>Occurrence location not returned. Affected entities do not establish a site.</p>}</div>:geography.isPending?<p role="status">Loading recorded associations…</p>:geography.isError||!context?<p role="alert">Graph associations unavailable.</p>:<>
      <p>Explicit affected graph entities (not necessarily occurrence sites):</p>
      {context.affected.length?<div className="event-entity-list">{context.affected.map(node=><button key={node.kind+":"+node.id} type="button" onClick={()=>useUiStore.getState().setInspectorRef({kind:"entity",id:node.id,name:node.name,entityType:node.kind,context:{eventId}})}><strong>{node.name}</strong><span>{node.kind} · {node.id}</span></button>)}</div>:<p>No recorded affected graph entities.</p>}
      <p>Occurrence context (explicit OCCURS_AT only):</p>
      {context.sites.length?context.sites.map(site=><div key={site.link.id}><strong>{site.node.name} · {site.node.kind} · {site.node.id}</strong><p>{site.locations.map(l=>l.name).join(", ")||"City not returned"} · {site.countries.map(c=>c.name).join(", ")||"Country not returned"}. City context only, link confidence {site.link.confidence??"not available"} · Source {site.link.source??"not available"} · verification {site.link.verification_status??"not available"}.</p></div>):<p>Occurrence location not returned. Affected entities do not establish a site.</p>}
    </>}
    <span className="metadata-text">EVENT PROPAGATION / MAX 3 HOPS</span>
    {impact.isPending?<p role="status">Loading propagation…</p>:impact.isError||impact.data?.origin.id!==eventId?<p role="alert">Propagation unavailable.</p>:<><p>{impact.data.targets.length} unique returned companies · {Object.entries(impact.data.hopCounts??{}).map(([h,count])=>"H"+h+": "+count).join(" · ")}</p><Link to={"/network?mode=impact&focusType=Event&focusId="+encodeURIComponent(eventId)+"&eventId="+encodeURIComponent(eventId)+"&maxHops=3"}>Explore returned propagation</Link></>}
  </section>;
}
