import { Link, useSearchParams } from "react-router-dom";
import type { ReactNode } from "react";
import type { ImpactTarget, RiskLevel } from "../../../domain/types";
import { useCompanies, useDetailedHealth, useEventImpact, useEvents, useRiskRanking } from "../../../query/hooks";
import { useRiskStream } from "../../../realtime/riskStreamContext";
import { useUiStore } from "../../../state/uiStore";
import { LivePropagation } from "./LivePropagation";
import { impactLink, scoreText, sortedTargets } from "./overviewLiveModel";

const bands: RiskLevel[]=["NONE","LOW","MEDIUM","HIGH","CRITICAL"];
const utc=(value:string|number)=>{const date=new Date(value);return Number.isFinite(date.getTime())?date.toISOString().replace("T"," ").replace("Z"," UTC"):"Not available";};
const err=(error:unknown)=>error instanceof Error?error.message:"Backend request failed.";
function Panel({title,note,children,className=""}:{title:string;note?:string;children:ReactNode;className?:string}){
 return <section aria-label={title} className={"redesign-preview-panel redesign-data-panel "+className}><h2>{title}</h2>{note&&<p className="redesign-panel-note">{note}</p>}{children}</section>;
}
function Band({value}:{value:string}){return <span className={"redesign-band redesign-band--"+value.toLowerCase()}>{value.toUpperCase()}</span>;}
function Status({pending,error,hasData,updatedAt,retry}:{pending:boolean;error:unknown;hasData:boolean;updatedAt:number;retry:()=>void}){
 return <>{error?<div role="alert" className="redesign-query-state">{hasData?"Stale snapshot · ":"Unavailable · "}{err(error)}{hasData&&" · Last read "+utc(updatedAt)} <button className="redesign-explain" onClick={retry}>Retry</button></div>:pending?<p role="status">Loading…</p>:null}</>;
}
function Metric({label,value,detail}:{label:string;value:number|string;detail:string}){
 return <div className="redesign-preview-panel redesign-metric"><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}
export function LiveOverviewRedesign(){
 const [params,setParams]=useSearchParams();
 const events=useEvents(5,0),companies=useCompanies({limit:1,offset:0}),ranking=useRiskRanking({maxHops:3,limit:5,offset:0}),health=useDetailedHealth(),stream=useRiskStream();
 const inspect=useUiStore(s=>s.setInspectorRef),clearSelection=useUiStore(s=>s.clearSelection);
 const id=params.get("eventId");
 const chosen=id===null?events.data?.events[0]:events.data?.events.find(e=>e.eventId===id);
 const spotlight=useEventImpact(chosen?.eventId,3);
 const raw=spotlight.data;
 const impact=raw&&raw.origin.kind==="Event"&&raw.origin.id===chosen?.eventId&&raw.maxHops===3&&raw.metricType==="PROPAGATED_RISK"?raw:undefined;
 const ranks=ranking.data?.maxHops===3?ranking.data:undefined;
 const overlap=Boolean(ranks&&ranks.multiIndustryCount>0);
 const criticalQuery=useRiskRanking({maxHops:3,limit:1,offset:0,riskLevel:"CRITICAL"},overlap);
 const critical=ranks?(overlap?criticalQuery.data?.total:ranks.matrix.reduce((sum,row)=>sum+row.counts.CRITICAL,0)):undefined;
 const targets=sortedTargets(impact);
 const direct=impact?.directCompanies===undefined?undefined:new Set(impact.directCompanies.map(c=>c.id)).size;
 const indirect=impact?targets.filter(t=>t.hop>0).length:undefined;
 const peak=targets.length?targets[0].propagatedRisk:undefined;
 const targetId=params.get("targetId");
 const exactPath=params.get("pathId");
 const explicitTarget=targetId?targets.find(t=>t.company.id===targetId):undefined;
 const stalePath=Boolean(targetId&&exactPath&&explicitTarget?.pathId!==exactPath);
 const selectEvent=(eventId:string)=>{clearSelection();setParams(prev=>{const next=new URLSearchParams(prev);next.set("eventId",eventId);next.delete("targetId");next.delete("pathId");return next;});};
 const selectTarget=(target:ImpactTarget)=>{if(!chosen)return;setParams(prev=>{const next=new URLSearchParams(prev);next.set("eventId",chosen.eventId);next.set("targetId",target.company.id);next.set("pathId",target.pathId);return next;},{replace:true});inspect({kind:"entity",id:target.company.id,name:target.company.name,entityType:"Company",context:{impactOriginId:chosen.eventId,impactOriginType:"Event",impactMaxHops:3,impactPathId:target.pathId}});};
 const refresh=()=>{void Promise.allSettled([events.refetch(),companies.refetch(),ranking.refetch(),health.refetch(),...(chosen?[spotlight.refetch()]:[]),...(overlap?[criticalQuery.refetch()]:[])]);};
 const metric=(value:number|undefined,pending:boolean,error:boolean)=>value??(error?"N/A":pending?"—":"N/A");
 const badge=(label:string,stale:boolean)=>label+(stale?" · Stale snapshot":"");
 return <section className="overview-redesign-preview" data-testid="overview-redesign-live" aria-labelledby="overview-redesign-heading">
 <header className="redesign-preview-heading redesign-page-header"><div><span className="redesign-preview-label">Experimental preview · Live API data</span><h1 id="overview-redesign-heading">Overview redesign</h1><p>Research graph · Modeled exposure, not financial loss forecasts</p></div><div className="redesign-event-heading"><button className="redesign-explain" disabled={events.isFetching||companies.isFetching||ranking.isFetching||health.isFetching||spotlight.isFetching} onClick={refresh}>Refresh overview</button><Link className="redesign-return-link" to="/overview">Return to current Overview</Link></div></header>
 <section className="redesign-metrics" aria-label="Live overview metrics">
 <Metric label="Known companies" value={metric(companies.data?.count,companies.isPending,companies.isError)} detail={badge("Company records",companies.isError&&!!companies.data)}/>
 <Metric label="Recorded events" value={metric(events.data?.count,events.isPending,events.isError)} detail={badge("Persisted records · active count unavailable",events.isError&&!!events.data)}/>
 <Metric label="Companies with events" value={metric(ranks?ranks.populationCount-ranks.zeroEventCount:undefined,ranking.isPending,ranking.isError)} detail={badge("Contributing events · H0–H3",ranking.isError&&!!ranks)}/>
 <Metric label="Critical model risk" value={metric(critical,ranking.isPending||(overlap&&criticalQuery.isPending),ranking.isError||(overlap&&criticalQuery.isError))} detail={badge("Unique companies · aggregate band",ranking.isError||(overlap&&criticalQuery.isError))}/>
 </section>
 <Status pending={companies.isPending} error={companies.error} hasData={!!companies.data} updatedAt={companies.dataUpdatedAt} retry={()=>void companies.refetch()}/>
 {overlap&&<Status pending={criticalQuery.isPending} error={criticalQuery.error} hasData={!!criticalQuery.data} updatedAt={criticalQuery.dataUpdatedAt} retry={()=>void criticalQuery.refetch()}/>}
 <Panel title="Selected disruption" className="redesign-brief">
 {!chosen?<p>{events.isPending?"Loading event feed…":id?"Selected Event unavailable in current feed. Select another explicitly.":"No recent Event returned."}</p>:<div className="redesign-brief-grid"><div><div className="redesign-event-heading"><strong>{chosen.eventType}</strong><Band value={chosen.severity}/></div><p>{chosen.description??"Description not available"}</p><small>{utc(chosen.timestamp)} · {chosen.source} · Confidence {chosen.confidence===undefined?"Not available":(chosen.confidence*100).toFixed(1)+"%"} · Evidence {chosen.evidence.availability}</small><div className="redesign-event-heading"><Link to={"/events/"+encodeURIComponent(chosen.eventId)}>Open event</Link>{chosen.sourceUrl&&<a href={chosen.sourceUrl} target="_blank" rel="noreferrer">Source</a>}<button className="redesign-explain" onClick={()=>inspect({kind:"event",id:chosen.eventId,entityType:"Event",name:chosen.eventType})}>Inspect event</button></div></div><dl className="redesign-brief-metrics"><div><dt>Direct H0 associations</dt><dd>{direct??"N/A"}</dd></div><div><dt>Potential H1–H3</dt><dd>{indirect??"—"}</dd></div><div><dt>Peak event risk</dt><dd>{scoreText(peak)}</dd></div></dl></div>}
 {spotlight.isError&&impact&&<p role="status">Stale impact snapshot · {utc(spotlight.dataUpdatedAt)}</p>}
 </Panel>
 <div className="redesign-core-grid">
 <Panel title="Recent disruptions" note="Up to five newest persisted records · UTC">
 <Status pending={events.isPending} error={events.error} hasData={!!events.data} updatedAt={events.dataUpdatedAt} retry={()=>void events.refetch()}/>
 {events.data?.events.length?<div className="redesign-queue">{events.data.events.map(event=><button key={event.eventId} type="button" data-overview-event={event.eventId} aria-pressed={chosen?.eventId===event.eventId} onClick={()=>selectEvent(event.eventId)}><span className="redesign-queue-title"><strong>{event.eventType}</strong><Band value={event.severity}/></span><span>{event.description??"Description not available"}</span><small>{utc(event.timestamp)} · {event.source}</small></button>)}</div>:events.data?<p>No Event records returned.</p>:null}<Link to="/events">Open Events</Link>
 </Panel>
 <Panel title="Propagation preview" note="Returned company topology · H0–H3">
 {chosen?<><Status pending={spotlight.isPending} error={spotlight.error} hasData={!!impact} updatedAt={spotlight.dataUpdatedAt} retry={()=>void spotlight.refetch()}/>
 {impact?<>{stalePath&&<p role="alert">Exact selected path no longer returned. Select a target again explicitly.</p>}<LivePropagation impact={impact} targetId={stalePath?"":targetId} onSelect={selectTarget}/></>:raw?<p role="alert">Impact scope mismatch. No replacement path inferred.</p>:null}</>:<p>Select a returned Event to inspect propagation.</p>}
 </Panel></div>
 <div className="redesign-rank-grid">
 <Panel title="Selected-event exposure" note={impact?Math.min(5,targets.length)+" of "+targets.length+" modeled targets · Event risk":"No returned impact"}>
 {impact&&targets.length?<div className="redesign-table-wrap"><table><thead><tr><th>Company</th><th>Hop</th><th>Score</th><th>Explain</th></tr></thead><tbody>{targets.slice(0,5).map(t=><tr key={t.company.id}><th scope="row">{t.company.name}</th><td>H{t.hop}</td><td>{scoreText(t.propagatedRisk)}</td><td><button type="button" className="redesign-explain" aria-label={"Explain "+t.company.name} onClick={()=>selectTarget(t)}>Explain</button></td></tr>)}</tbody></table></div>:<p>{impact?"No modeled targets returned.":chosen&&spotlight.isPending?"Loading impact…":"Impact unavailable."}</p>}
 {chosen&&<Link to={impactLink(chosen.eventId)}>Open Impact</Link>}
 </Panel>
 <Panel title="Current company risk" note={ranks?Math.min(5,ranks.rows.length)+" of "+ranks.populationCount+" companies · aggregate risk 0–1":"Aggregate risk 0–1"}>
 <Status pending={ranking.isPending} error={ranking.error} hasData={!!ranks} updatedAt={ranking.dataUpdatedAt} retry={()=>void ranking.refetch()}/>
 {ranks?.rows.length?<div className="redesign-ranking">{ranks.rows.map(row=><div key={row.companyId} data-company-id={row.companyId} className="redesign-rank-row"><button className="redesign-explain" onClick={()=>inspect({kind:"entity",id:row.companyId,name:row.name,entityType:"Company",context:{impactMaxHops:3}})}>{row.name}</button><span className="redesign-bar" aria-hidden="true"><span style={{width:row.currentRisk*100+"%"}}/></span><span>{scoreText(row.currentRisk)}</span><Band value={row.riskLevel}/></div>)}</div>:ranks?<p>No ranked companies returned.</p>:null}<p className="redesign-panel-note">Independent of event selection. NONE means zero model score, not proof of safety.</p><Link to="/risk-analysis">Open Risk Analysis</Link>
 </Panel></div>
 <Panel title="Industry context" note="Returned membership counts; memberships can overlap.">
 {ranks?<div className="redesign-table-wrap"><table><thead><tr><th>Industry</th>{bands.map(b=><th key={b}>{b}</th>)}</tr></thead><tbody>{ranks.matrix.map(row=><tr key={row.industryId??"unassigned"}><th scope="row">{row.name}</th>{bands.map(b=><td key={b}>{row.counts[b]}</td>)}</tr>)}</tbody></table></div>:<p>Industry context unavailable.</p>}<Link to="/risk-analysis?lens=heatmap">Open industry matrix</Link>
 </Panel>
 <details className="redesign-preview-panel redesign-system"><summary>System details</summary><Status pending={health.isPending} error={health.error} hasData={!!health.data} updatedAt={health.dataUpdatedAt} retry={()=>void health.refetch()}/>{health.data&&<><p>API health: {health.data.status} · Last read {utc(health.dataUpdatedAt)}</p>{Object.entries(health.data.services).map(([name,service])=><p key={name}>{name.replaceAll("_"," ")}: {service.status} · {service.detail??"No detail"}</p>)}</>}<p>Browser WebSocket: {stream.connectionState} · Last risk update: {stream.lastUpdated?utc(stream.lastUpdated):"Not received"}</p><p>Service configuration and socket connection do not prove provider reachability or data freshness.</p></details>
 </section>;
}
