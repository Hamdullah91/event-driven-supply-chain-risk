import {useState} from "react";
import {ArrowUpRight,Search,RefreshCw} from "lucide-react";
import {useEvents,useEvent,useEventImpact} from "../../../query/hooks";
import {environment} from "../../../config/environment";
import {buildBriefSummary,formatEventType,formatScore,formatUtcTimestamp,riskBandLabel,riskBandTone} from "../overview-redesign/overviewModel";
import {LiveWorkspace,QueryState,useLiveEventId,liveEventsHref,liveCompanyHref,liveImpactHref} from "./LiveWorkspace";
import "../events-redesign/EventsRedesign.css";

const PAGE_SIZE=50;
export function LiveEventsV2(){
  const id=useLiveEventId();
  const [offset,setOffset]=useState(0);
  const [search,setSearch]=useState("");
  const [severity,setSeverity]=useState("all");
  const [type,setType]=useState("all");
  const page=useEvents(PAGE_SIZE,offset);
  const event=useEvent(id);
  const impact=useEventImpact(id,3);
  const rows=(page.data?.events??[]).filter(e=>(severity==="all"||e.severity===severity)&&(type==="all"||e.eventType===type)&&[e.eventId,e.eventType,formatEventType(e.eventType),e.description,e.source,...e.affectedEntities.map(x=>x.name)].join(" ").toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp));
  const selected=event.data;
  const brief=selected?buildBriefSummary(selected,impact.data??null):null;
  return <LiveWorkspace active="events">
    <div className="rw-heading"><div><h1>Events</h1><p>Live disruption records and graph-linked evidence.</p></div><span className="ov-badge" data-tone="none">{page.data?String(page.data.count)+" recorded":"Count unavailable"}</span></div>
    <section className="ev2-toolbar" aria-label="Event controls">
      <div className="ov-search-wrap ev2-search"><Search size={14} className="ov-search-icon"/><input className="ov-search-input" aria-label="Search loaded events" type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search loaded events…"/></div>
      <label>Severity <select value={severity} onChange={e=>setSeverity(e.target.value)}><option value="all">All severities</option>{["critical","high","medium","low","unknown"].map(s=><option key={s} value={s}>{s}</option>)}</select></label>
      <label>Type <select value={type} onChange={e=>setType(e.target.value)}><option value="all">All types</option>{[...new Set((page.data?.events??[]).map(e=>e.eventType))].sort().map(t=><option key={t} value={t}>{formatEventType(t)}</option>)}</select></label>
      <button className="ov-btn" type="button" onClick={()=>{setSearch("");setSeverity("all");setType("all");}}>Clear</button><button type="button" className="ov-btn" disabled={page.isFetching} onClick={()=>void page.refetch()}><RefreshCw size={13}/> Refresh</button><span className="ev2-filter-count">{rows.length} matching loaded records</span>
    </section>
    <div className="ev2-grid"><section className="ev2-panel ev2-feed" aria-label="Live disruption feed"><div className="ev2-panel-head"><h2>Disruptions</h2><span>Loaded page · newest first</span></div>
      {page.isPending||page.isError?<QueryState pending={page.isPending} error={page.error}/>:rows.length?<ul className="ev2-list">{rows.map(e=><li key={e.eventId}><a className="ev2-row" data-selected={id===e.eventId} aria-current={id===e.eventId?"true":undefined} href={liveEventsHref(e.eventId)}><div className="ev2-row-top"><strong>{e.affectedEntities[0]?.name??formatEventType(e.eventType)}</strong><span className="ov-badge" data-tone={riskBandTone(e.severity)}>{riskBandLabel(e.severity)}</span></div><div className="ev2-row-type">{formatEventType(e.eventType)}</div><p>{e.description??"Description unavailable"}</p><div className="ev2-row-meta"><span>{e.source}</span><time>{formatUtcTimestamp(e.timestamp)}</time></div></a></li>)}</ul>:<QueryState pending={false} empty="No events match the current loaded-page filters."/>}
      <div className="ev2-feed-foot"><div className="rw-actions"><button className="ov-btn" type="button" disabled={offset===0||page.isFetching} onClick={()=>{setOffset(v=>Math.max(0,v-PAGE_SIZE));setType("all");}}>Previous</button><button className="ov-btn" type="button" disabled={!page.data||offset+PAGE_SIZE>=page.data.count||page.isFetching} onClick={()=>{setOffset(v=>v+PAGE_SIZE);setType("all");}}>Next</button></div><p>Page {Math.floor(offset/PAGE_SIZE)+1} · filters apply only to this loaded page.</p></div>
    </section><section className="ev2-panel ev2-detail" aria-label="Live selected event details">
      {!id?<QueryState pending={false} empty="Select a live event to inspect its evidence and impact."/>:event.isPending||event.isError?<QueryState pending={event.isPending} error={event.error}/>:selected&&brief?<><div className="ev2-detail-head"><div><span className="ev2-eyebrow">Live event intelligence</span><h2>{brief.eventTypeLabel}</h2><p>{selected.eventId}</p></div><span className="ov-badge" data-tone={riskBandTone(selected.severity)}>{riskBandLabel(selected.severity)}</span></div>
      <div className="ev2-section"><h3>What happened</h3><p>{brief.description}</p></div>
      <dl className="ev2-metadata"><div><dt>Classifier confidence</dt><dd>{brief.confidencePct??"Unavailable"}</dd></div><div><dt>Timestamp</dt><dd>{brief.timestampUtc}</dd></div><div><dt>Source</dt><dd>{brief.source}</dd></div><div><dt>Evidence</dt><dd>{brief.evidenceStatus}</dd></div></dl>
      <div className="ev2-section"><h3>Modeled impact · H0–H3</h3>{impact.isPending||impact.isError?<QueryState pending={impact.isPending} error={impact.error}/>:impact.data?<><div className="ev2-impact-stats"><div><span>Direct</span><strong>{brief.directCount}</strong></div><div><span>Downstream</span><strong>{brief.potentialExposureCount}</strong></div><div><span>Peak event risk</span><strong>{formatScore(brief.peakEventRisk)}</strong></div></div>{environment.dataMode==="live"&&<a className="ov-btn ov-btn-primary" href={liveImpactHref(selected.eventId)}>Open live impact <ArrowUpRight size={13}/></a>}</>:<QueryState pending={false} empty="Impact not returned."/>}</div>
      <div className="ev2-section"><h3>Verified graph associations</h3>{selected.graphAssociations?.length?<ul className="rw-list">{selected.graphAssociations.map(a=><li key={a.relationship_id}><div><strong>{a.entity.name}</strong><br/><span>{a.linkage} · {a.evidence.availability}</span></div>{a.entity.type==="Company"&&environment.dataMode==="live"&&<a href={liveCompanyHref(a.entity.id)}>Profile</a>}</li>)}</ul>:<p>None returned.</p>}</div>
      <div className="ev2-section"><h3>Payload entity mentions</h3><div className="ev2-entities">{selected.affectedEntities.map(e=><div key={e.type+":"+e.id}><strong>{e.name}</strong><span>{e.type} · {e.id}</span></div>)}</div><p className="ev2-note">Mentions are not confirmed graph associations.</p></div>
      <div className="ev2-section"><h3>Provenance</h3><p>{selected.evidence.source??"Source not returned"}</p>{brief.sourceUrl&&<a className="ov-link" href={brief.sourceUrl} target="_blank" rel="noreferrer">Open source <ArrowUpRight size={12}/></a>}</div></>:null}
    </section></div>
  </LiveWorkspace>;
}
