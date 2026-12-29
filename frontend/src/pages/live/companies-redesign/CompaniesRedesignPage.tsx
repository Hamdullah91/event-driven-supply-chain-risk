import { useMemo, useState } from "react";
import { Search, ArrowUpRight } from "lucide-react";
import {PreviewWorkspace} from "../redesign-shared/PreviewWorkspace";
import {usePreviewContext} from "../redesign-shared/previewContext";

import { OVERVIEW_FIXTURE_SCENARIOS } from "../overview-redesign/overviewFixtures";
import { fixtureGraph } from "../overview-redesign/fixtureGraph";
import { formatScore, riskBandLabel, riskBandTone, formatEventType } from "../overview-redesign/overviewModel";
import { experimentCompaniesHref, experimentNetworkHref, experimentEventsHref, experimentRiskHref } from "../overview-redesign/overviewRoutes";

export function CompaniesRedesignPage(){
  const {params,scenario}=usePreviewContext();
  const fixture=OVERVIEW_FIXTURE_SCENARIOS[scenario];
  const graph=useMemo(()=>fixtureGraph(scenario),[scenario]);
  const [query,setQuery]=useState("");
  const [band,setBand]=useState("all");
  const [industry,setIndustry]=useState("all");
  const directory=useMemo(()=>{
    const ids=new Map<string,{id:string;name:string;industry:string;country?:string}>();
    for(const n of graph.nodes.filter(n=>n.kind==="Company"))ids.set(n.id,{id:n.id,name:n.label,industry:n.industry??"Unassigned",country:n.country});
    for(const r of fixture.ranking.rows)ids.set(r.companyId,{...ids.get(r.companyId),id:r.companyId,name:r.name,industry:r.industries.map(i=>i.name).join(", ")||ids.get(r.companyId)?.industry||"Unassigned"});
    for(const impact of Object.values(fixture.impactsByEventId))for(const t of impact.targets)if(!ids.has(t.company.id))ids.set(t.company.id,{id:t.company.id,name:t.company.name,industry:"Unassigned"});
    return [...ids.values()].map(n=>({...n,risk:fixture.ranking.rows.find(r=>r.companyId===n.id)})).sort((a,b)=>(b.risk?.currentRisk??-1)-(a.risk?.currentRisk??-1)||a.name.localeCompare(b.name));
  },[fixture,graph]);
  const industries=[...new Set(directory.map(n=>n.industry))].sort();
  const rows=directory.filter(n=>[n.name,n.id,n.industry,n.country].join(" ").toLowerCase().includes(query.trim().toLowerCase())&&(industry==="all"||n.industry===industry)&&(band==="all"||(n.risk?.riskLevel??"UNKNOWN")===band));
  const requestedId=params.get("companyId");
  const selected=requestedId?directory.find(n=>n.id===requestedId):rows[0];
  const exposures=selected?fixture.events.flatMap(e=>{const impact=fixture.impactsByEventId[e.eventId];const target=impact?.targets.find(t=>t.company.id===selected.id);return target?[{event:e,target}]:[];}):[];
  const relationships=selected?graph.edges.filter(e=>e.source===selected.id||e.target===selected.id):[];
  return <PreviewWorkspace active="companies" scenario={scenario} onScenario={s=>{setQuery("");setBand("all");setIndustry("all");window.location.hash=experimentCompaniesHref(s);}}>
    <div className="rw-heading"><div><h1>Companies</h1><p>Inspect monitored entities, current risk and dependency evidence.</p></div><span className="ov-badge" data-tone="none">{fixture.companyCount} recorded · {directory.length} represented</span></div>
    <div className="rw-controls" aria-label="Company controls"><div className="ov-search-wrap rw-search"><Search size={14} className="ov-search-icon"/><input className="ov-search-input" type="search" aria-label="Search companies" placeholder="Search companies…" value={query} onChange={e=>setQuery(e.target.value)}/></div><label>Industry <select value={industry} onChange={e=>setIndustry(e.target.value)}><option value="all">All industries</option>{industries.map(i=><option key={i}>{i}</option>)}</select></label><label>Risk <select value={band} onChange={e=>setBand(e.target.value)}><option value="all">All bands</option>{["CRITICAL","HIGH","MEDIUM","LOW","NONE","UNKNOWN"].map(b=><option key={b}>{b}</option>)}</select></label><button className="ov-btn" type="button" onClick={()=>{setQuery("");setBand("all");setIndustry("all");}}>Clear</button><span className="rw-note">{rows.length} matching</span></div>
    <div className="rw-grid"><section className="rw-panel" aria-label="Company directory"><div className="rw-panel-head"><h2>Monitored companies</h2><span>Known scores first</span></div>{rows.length?<div className="rw-table-wrap"><table className="rw-table"><thead><tr><th>Company</th><th>Industry</th><th>Risk band</th><th>Score</th><th>Events</th></tr></thead><tbody>{rows.map(n=><tr key={n.id} data-selected={selected?.id===n.id}><td><a href={experimentCompaniesHref(scenario,n.id)}>{n.name}</a><div className="rw-note">{n.country??n.id}</div></td><td>{n.industry}</td><td><span className="ov-badge" data-tone={riskBandTone(n.risk?.riskLevel??"UNKNOWN")}>{riskBandLabel(n.risk?.riskLevel??"UNKNOWN")}</span></td><td className="ov-num">{formatScore(n.risk?.currentRisk)}</td><td>{n.risk?.contributingEventCount??"—"}</td></tr>)}</tbody></table></div>:<div className="ov-empty" role="status">No companies match these filters.</div>}<div className="rw-panel-head"><span>Partial fixture directory. Missing aggregate risk is not treated as zero.</span></div></section>
    <aside className="rw-panel rw-detail" aria-label="Company profile">{selected?<><span className="ov-badge" data-tone={riskBandTone(selected.risk?.riskLevel??"UNKNOWN")}>{riskBandLabel(selected.risk?.riskLevel??"UNKNOWN")}</span><h2>{selected.name}</h2><p className="rw-note">{selected.industry} · {selected.id}</p><dl className="rw-meta"><div><dt>Current risk</dt><dd className="ov-num">{formatScore(selected.risk?.currentRisk)}</dd></div><div><dt>Contributing events</dt><dd>{selected.risk?.contributingEventCount??"Unavailable"}</dd></div></dl><div className="rw-actions">{graph.nodes.some(n=>n.id===selected.id)&&<a className="ov-btn ov-btn-primary" href={experimentNetworkHref(scenario,{companyId:selected.id})}>Open network <ArrowUpRight size={13}/></a>}<a className="ov-btn" href={experimentRiskHref(scenario,{companyId:selected.id})}>Analyze risk</a></div><div className="rw-section"><h3>Event exposure</h3>{exposures.length?<ul className="rw-list">{exposures.map(({event,target})=><li key={event.eventId}><div><a href={experimentEventsHref(scenario,event.eventId)}>{formatEventType(event.eventType)}</a><br/><span>H{target.hop} · {formatScore(target.propagatedRisk)}</span></div><a href={experimentNetworkHref(scenario,{mode:"impact",eventId:event.eventId,targetId:selected.id,pathId:target.pathId})}>Path</a></li>)}</ul>:<p>No event exposure paths returned in this fixture.</p>}</div><div className="rw-section"><h3>Dependency relationships</h3>{relationships.length?<ul className="rw-list">{relationships.map(e=>{const other=graph.nodes.find(n=>n.id===(e.source===selected.id?e.target:e.source));return <li key={e.id}><div>{other?.kind==="Company"?<a href={experimentCompaniesHref(scenario,other.id)}>{other.label}</a>:<strong>{other?.label}</strong>}<br/><span>{e.source===selected.id?"Outgoing":"Incoming"} · {e.type}</span></div><span>{formatScore(e.weight)}</span></li>;})}</ul>:<p>No relationships returned.</p>}</div><p className="rw-note">Fixture profile; scores are model outputs, not confirmed business losses.</p></>:<div className="ov-empty" role="status">{requestedId?"Requested company is unavailable in this scenario.":"Select a company to inspect its profile."}</div>}</aside></div>
  </PreviewWorkspace>;
}
