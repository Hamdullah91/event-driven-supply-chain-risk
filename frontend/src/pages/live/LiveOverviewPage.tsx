import { useState } from "react";
import { Activity, ArrowRight, Database, RadioTower, ShieldAlert } from "lucide-react";
import { Link,useNavigate } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { MetricCard } from "../../components/ui/MetricCard";
import { Panel } from "../../components/ui/Panel";
import { RiskBadge } from "../../components/ui/RiskBadge";
import { useDetailedHealth, useEventImpact, useEvents, useCompanies, useRiskRanking } from "../../query/hooks";
import { useRiskStream } from "../../realtime/riskStreamContext";
import { useUiStore } from "../../state/uiStore";
import "../OverviewPage.css";
import "./LiveOverviewPage.css";

const utc=(value:string)=>{const date=new Date(value);return Number.isFinite(date.getTime())?date.toISOString().replace("T"," ").replace("Z"," UTC"):value||"Not available";};
const errorText=(error:unknown)=>error instanceof Error?error.message:"Unknown backend error.";
function State({text,error=false}:{text:string;error?:boolean}){return <div className="live-overview-state" role={error?"alert":"status"}>{text}</div>;}

export function LiveOverviewPage(){
  const navigate=useNavigate();
  const events=useEvents(5,0),companies=useCompanies({limit:1,offset:0}),ranking=useRiskRanking({maxHops:3,limit:5,offset:0});
  const health=useDetailedHealth(),stream=useRiskStream();
  const setInspectorRef=useUiStore(s=>s.setInspectorRef);
  const [selected,setSelected]=useState<string>();
  const latest=events.data?.events[0];
  const chosen=selected?events.data?.events.find(e=>e.eventId===selected):latest;
  const spotlight=useEventImpact(chosen?.eventId,3);
  const ranks=ranking.isError?undefined:ranking.data;
  const overlapping=Boolean(ranks&&ranks.multiIndustryCount>0);
  const criticalRanking=useRiskRanking({maxHops:3,limit:1,offset:0,riskLevel:"CRITICAL"},overlapping);
  const critical=ranks?(overlapping?(criticalRanking.isError?undefined:criticalRanking.data?.total):ranks.matrix.reduce((n,row)=>n+row.counts.CRITICAL,0)):undefined;
  const impact=spotlight.data?.origin.id===chosen?.eventId?spotlight.data:undefined;
  const impactUrl=(id:string,target?:string,path?:string)=>"/network?mode=impact&focusType=Event&focusId="+encodeURIComponent(id)+"&eventId="+encodeURIComponent(id)+"&maxHops=3"+(target?"&targetId="+encodeURIComponent(target):"")+(path?"&pathId="+encodeURIComponent(path):"");
  const refetch=()=>{void Promise.allSettled([events.refetch(),companies.refetch(),ranking.refetch(),health.refetch(),...(chosen?[spotlight.refetch()]:[]),...(overlapping?[criticalRanking.refetch()]:[])]);};
  return <div className="overview-page">
    <header className="overview-header"><div><div className="overview-title-row"><span className="metadata-text">SUPPLY CHAIN RISK OVERVIEW</span><span className="demo-badge">LIVE DATA</span></div><h1 className="page-title">Current disruption and exposure intelligence</h1><p className="body-text overview-subtitle">Monitor detected disruptions, current model exposure and graph-backed propagation. Research-graph scope, not financial loss forecasts.</p></div><Button variant="secondary" disabled={events.isFetching||ranking.isFetching||companies.isFetching||health.isFetching} onClick={refetch}>Refresh overview</Button></header>
    <section className="overview-metrics" aria-label="Overview metrics">
      <MetricCard label="Known Companies" value={companies.isError?"N/A":companies.data?.count??"—"} detail="Total Company records." status={<Database size={14}/>}/>
      <MetricCard label="Detected Event Records" value={events.isError?"N/A":events.data?.count??"—"} detail="Persisted Events, all time. Active count unavailable." status={<RadioTower size={14}/>}/>
      <MetricCard label="Companies with contributing Events" value={ranks?ranks.populationCount-ranks.zeroEventCount:"—"} detail="Complete bounded graph, H0–H3; includes zero-score Events." status={<Activity size={14}/>}/>
      <MetricCard label="Critical model risk" value={critical??"N/A"} detail="Unique Company count in current aggregate band, max 3 hops; not Event severity." status={<ShieldAlert size={14}/>}/>
    </section>
    <section className="overview-disruption-brief" aria-label="Selected disruption"><div><span className="metadata-text">SELECTED DISRUPTION</span><h2>{chosen?.eventType??"No event selected"}</h2><p>{chosen?.description??"Select a recent event to inspect its exposure."}</p>{chosen&&<small>{utc(chosen.timestamp)} · {chosen.source} · Severity: {chosen.severity}</small>}</div><div className="overview-brief-counts"><div><strong>{impact?impact.targets.filter(t=>t.hop===0).length:"—"}</strong><span>Direct · H0</span></div><div><strong>{impact?impact.targets.filter(t=>t.hop>0).length:"—"}</strong><span>Potential exposure · H1–H3</span></div></div></section>
    <section className="overview-primary-grid">
      <Panel eyebrow="01 / Disruption" title="Recent Events" description="Five newest returned persisted records; timestamps are UTC. Select to inspect without leaving Overview.">
        {events.isPending?<State text="Loading recent Events…"/>:events.isError?<State error text={"Recent Events unavailable: "+errorText(events.error)}/>:events.data?.events.length?<div className="event-list">{events.data.events.map(event=><div className="overview-event-record" data-overview-event={event.eventId} key={event.eventId}>
          <button type="button" aria-pressed={chosen?.eventId===event.eventId} className="live-overview-event" onClick={()=>{setSelected(event.eventId);setInspectorRef({kind:"entity",id:event.eventId,name:event.eventType,entityType:"Event",context:{impactMaxHops:3}});}}><span className="event-marker" aria-hidden="true"/><span className="event-main"><span className="event-title-row"><strong className="event-type">{event.eventType}</strong><span className={"overview-severity overview-severity--"+event.severity}>{event.severity.toUpperCase()}</span></span><span className="event-entity">{event.description??"Description not available"}</span><span className="event-metadata"><span>{utc(event.timestamp)}</span><span>{event.source}</span></span></span></button>
          <div className="overview-actions"><Link to={"/events/"+encodeURIComponent(event.eventId)}>Open Event</Link><Link to={impactUrl(event.eventId)}>Open Impact</Link></div></div>)}</div>:<State text="No Event records returned."/>}
        <Button variant="ghost" icon={<ArrowRight size={14}/>} onClick={()=>navigate("/events")}>Open Events</Button>
      </Panel>
    <Panel eyebrow="03 / Propagation" title="Three-hop propagation" description={chosen?"Selected returned Event: "+chosen.eventType+" · "+chosen.eventId:"Select a returned Event for propagation context."}>
      {events.isError?<State error text="Event feed unavailable."/>:!chosen?<State text={selected?"Selected Event is not in the current feed. Select another explicitly.":"No recent Event available."}/>:spotlight.isPending?<State text="Loading Event Impact…"/>:spotlight.isError?<State error text={"Impact unavailable: "+errorText(spotlight.error)}/>:!impact?<State error text="Impact scope mismatch."/>:<>
        <p className="overview-note" data-testid="overview-impact-count">{impact.targets.length} unique returned targets · H0–H3 · individual Event propagated risk</p>
        {impact.targets.length?<div className="overview-paths">{impact.targets.slice(0,4).map(target=>{const path=impact.paths.find(p=>p.pathId===target.pathId);return <div key={target.company.id}><strong>{target.company.name} · H{target.hop}</strong><span>{path?.nodes.map(n=>n.name).join(" → ")||"Path unavailable"}</span><span>{target.propagatedRisk?.toFixed(3)??"Not available"}</span><Link to={impactUrl(chosen.eventId,target.company.id,target.pathId)}>Open exact target</Link></div>;})}</div>:<State text="No affected targets returned."/>}
        <Button variant="primary" onClick={()=>navigate(impactUrl(chosen.eventId))}>Open Impact</Button>
      </>}
    </Panel>
    </section>
          <Panel eyebrow="02 / Exposure" title="Current Risk Landscape" description="Top five from complete bounded backend ranking, max 3 hops; NONE is a zero model score, not proof of safety.">
        {ranking.isPending?<State text="Loading ranking…"/>:ranking.isError?<State error text={"Ranking unavailable: "+errorText(ranking.error)}/>:!ranks?.rows.length?<State text="No companies returned."/>:<div className="overview-ranking" data-testid="overview-ranking">{ranks.rows.map(row=><div key={row.companyId} data-company-id={row.companyId}><button type="button" onClick={()=>setInspectorRef({kind:"entity",id:row.companyId,name:row.name,entityType:"Company",context:{impactMaxHops:3}})}>{row.name}</button><span>{row.currentRisk.toFixed(3)}</span><RiskBadge level={row.riskLevel}/><Link to={"/risk-analysis?companyId="+encodeURIComponent(row.companyId)+"&maxHops=3"}>Analyze</Link></div>)}</div>}
        <p className="overview-note">{ranks?Math.min(5,ranks.total)+" of "+ranks.populationCount+" companies ranked. ":""}Aggregate current risk is not a sum of individual paths.</p>
        <Button variant="secondary" onClick={()=>navigate("/risk-analysis")}>Open Risk Analysis</Button>
      </Panel>
    <section className="overview-secondary-grid"><Panel eyebrow="04 / Industry" title="Industry context" description="Counts of recorded memberships, not average risk. Multiple industry memberships can overlap.">
      {ranking.isPending?<State text="Loading industry counts…"/>:ranking.isError?<State error text="Industry context unavailable."/>:<div className="overview-ranking">{ranks?.matrix.map(row=><div key={row.industryId??"unassigned"}><strong>{row.name}</strong><span>{row.companyCount} memberships</span><span>{row.counts.CRITICAL} critical</span></div>)}</div>}
      <Link to="/risk-analysis?lens=heatmap">Open industry matrix</Link>
    </Panel><Panel eyebrow="System status" title="Services" description="Configuration and availability do not prove provider reachability.">
      {health.isPending?<State text="Loading health…"/>:health.isError?<State error text={"Health unavailable: "+errorText(health.error)}/>:<div className="live-service-list"><div><span>API health response</span><strong>{health.data?.status}</strong><small>Last successful read: {health.dataUpdatedAt?utc(new Date(health.dataUpdatedAt).toISOString()):"Not available"}</small></div>{Object.entries(health.data?.services??{}).map(([name,service])=><div key={name}><span>{name.replaceAll("_"," ")}</span><strong>{service.status}</strong><small>{service.detail??"No detail"}</small></div>)}</div>}
      <p className="overview-note">Browser WebSocket: {stream.connectionState} · Last received risk update: {stream.lastUpdated?utc(stream.lastUpdated):"Not received"}</p>
    </Panel></section>
  </div>;
}
