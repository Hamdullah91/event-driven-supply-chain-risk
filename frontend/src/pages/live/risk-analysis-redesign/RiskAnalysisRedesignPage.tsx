import { useState, useMemo } from "react";
import { Search, ArrowUpRight, BarChart3, Grid3X3, MapPin, GitBranch } from "lucide-react";
import {PreviewWorkspace} from "../redesign-shared/PreviewWorkspace";
import {usePreviewContext} from "../redesign-shared/previewContext";

import { OVERVIEW_FIXTURE_SCENARIOS } from "../overview-redesign/overviewFixtures";
import { fixtureGraph } from "../overview-redesign/fixtureGraph";
import { formatScore, formatEventType, riskBandTone, riskBandLabel, sortIndustryMatrix } from "../overview-redesign/overviewModel";
import { experimentRiskHref, experimentCompaniesHref, experimentEventsHref, experimentNetworkHref } from "../overview-redesign/overviewRoutes";
import "./RiskAnalysisRedesign.css";

const bands = ["CRITICAL","HIGH","MEDIUM","LOW","NONE"] as const;
type Lens = "ranking"|"heatmap"|"geography"|"exposure";
const lenses: {key:Lens;label:string;icon:typeof BarChart3}[] = [
  {key:"ranking",label:"Ranking",icon:BarChart3},{key:"heatmap",label:"Industry heatmap",icon:Grid3X3},{key:"exposure",label:"Event exposure",icon:GitBranch},{key:"geography",label:"Geography",icon:MapPin}
];

export function RiskAnalysisRedesignPage(){
  const {params,scenario}=usePreviewContext();
  const fixture=OVERVIEW_FIXTURE_SCENARIOS[scenario];
  const graph=useMemo(()=>fixtureGraph(scenario),[scenario]);
  const ranking=fixture.ranking;
  const rawLens=params.get("lens");
  const lens:Lens=rawLens==="heatmap"||rawLens==="geography"||rawLens==="exposure"?rawLens:"ranking";
  const companyId=params.get("companyId")??"";
  const selected=ranking.rows.find(r=>r.companyId===companyId);
  const selectedNode=graph.nodes.find(n=>n.id===companyId&&n.kind==="Company");
  const [query,setQuery]=useState("");
  const [band,setBand]=useState("all");
  const rows=ranking.rows.filter(r=>(band==="all"||r.riskLevel===band)&&[r.name,r.companyId,...r.industries.map(i=>i.name)].join(" ").toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>b.currentRisk-a.currentRisk||a.name.localeCompare(b.name));
  const exposures=fixture.events.flatMap(event=>{
    const impact=fixture.impactsByEventId[event.eventId];
    return (impact?.targets??[]).filter(t=>!companyId||t.company.id===companyId).map(target=>({event,target}));
  }).sort((a,b)=>(b.target.propagatedRisk??-1)-(a.target.propagatedRisk??-1));
  const countries=useMemo(()=>{
    const groups=new Map<string,{count:number;rated:number;sum:number}>();
    for(const n of graph.nodes.filter(n=>n.kind==="Company")){
      const country=n.country??"Unknown location";
      const r=ranking.rows.find(x=>x.companyId===n.id);
      const g=groups.get(country)??{count:0,rated:0,sum:0};
      g.count++;if(r){g.rated++;g.sum+=r.currentRisk;}groups.set(country,g);
    }
    return [...groups].sort((a,b)=>b[1].count-a[1].count||a[0].localeCompare(b[0]));
  },[graph,ranking.rows]);
  const href=(next:Lens,id=companyId)=>experimentRiskHref(scenario,{lens:next,companyId:id||undefined});
  return <PreviewWorkspace active="risk-analysis" scenario={scenario} onScenario={s=>{setQuery("");setBand("all");window.location.hash=experimentRiskHref(s,{lens});}}>
    <div className="rw-heading"><div><h1>Risk Analysis</h1><p>Compare aggregate risk, industry exposure and recorded event contributions.</p></div><span className="ov-badge" data-tone="none">Fixture aggregate · H{ranking.maxHops}</span></div>
    <section className="ra2-kpis" aria-label="Risk scope summary">
      <div><span>Population</span><strong>{ranking.populationCount}</strong><small>Recorded ranking scope</small></div>
      <div><span>Event-exposed</span><strong>{Math.max(0,ranking.populationCount-ranking.zeroEventCount)}</strong><small>Unique company count</small></div>
      <div><span>No contributing events</span><strong>{ranking.zeroEventCount}</strong><small>Not a guarantee of safety</small></div>
      <div><span>Ranked rows loaded</span><strong>{ranking.rows.length}</strong><small>Partial fixture results</small></div>
    </section>
    <div className="rw-controls" aria-label="Risk analysis controls"><div className="ra2-lenses" role="group" aria-label="Analytical lens">{lenses.map(({key,label,icon:Icon})=><a key={key} className="ov-btn" aria-current={lens===key?"true":undefined} href={href(key)}><Icon size={14}/>{label}</a>)}</div><label>Company scope <select value={companyId} onChange={e=>{window.location.hash=href(lens,e.target.value);}}><option value="">All represented companies</option>{companyId&&!ranking.rows.some(r=>r.companyId===companyId)&&<option value={companyId}>{selectedNode?.label??companyId} (unranked)</option>}{ranking.rows.map(r=><option key={r.companyId} value={r.companyId}>{r.name}</option>)}</select></label></div>
    <div className="rw-grid ra2-grid">
      <section className="rw-panel" aria-label="Risk analytical results">
        {lens==="ranking"?<><div className="rw-panel-head"><h2>Current risk ranking</h2><span>Loaded rows · descending risk</span></div><div className="rw-controls ra2-inner-controls"><div className="ov-search-wrap rw-search"><Search size={13} className="ov-search-icon"/><input type="search" className="ov-search-input" aria-label="Search risk ranking" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a company…"/></div><label>Risk band <select value={band} onChange={e=>setBand(e.target.value)}><option value="all">All bands</option>{bands.map(b=><option key={b}>{b}</option>)}</select></label></div>{rows.length?<div className="rw-table-wrap"><table className="rw-table ra2-ranking"><thead><tr><th>Company</th><th>Current risk (0–1)</th><th>Band</th><th>Events</th></tr></thead><tbody>{rows.map(row=><tr key={row.companyId} data-selected={row.companyId===companyId}><td><a href={href("ranking",row.companyId)}>{row.name}</a><div className="rw-note">{row.industries.map(i=>i.name).join(", ")||"Unassigned"}</div></td><td><div className="ra2-score"><div className="ov-bar-track"><div className="ov-bar-fill" data-tone={riskBandTone(row.riskLevel)} style={{width:Math.max(0,Math.min(100,row.currentRisk*100))+"%"}}/></div><strong className="ov-num">{formatScore(row.currentRisk)}</strong></div></td><td><span className="ov-badge" data-tone={riskBandTone(row.riskLevel)}>{riskBandLabel(row.riskLevel)}</span></td><td>{row.contributingEventCount}</td></tr>)}</tbody></table></div>:<div className="ov-empty">No ranked rows match the filters.</div>}<div className="rw-panel-head"><span>Unreturned rows are not assumed to be zero risk.</span></div></>:null}
        {lens==="heatmap"?<><div className="rw-panel-head"><h2>Industry risk matrix</h2><span>Company memberships by band</span></div><div className="rw-table-wrap"><table className="rw-table ra2-heatmap"><thead><tr><th>Industry</th>{bands.map(b=><th key={b}>{riskBandLabel(b)}</th>)}<th>Total</th></tr></thead><tbody>{sortIndustryMatrix(ranking.matrix).map(row=><tr key={row.industryId??row.name}><td><strong>{row.name}</strong></td>{bands.map(b=><td key={b}><span className="ra2-cell" data-tone={riskBandTone(b)} data-zero={row.counts[b]===0} title={row.name+" · "+riskBandLabel(b)+": "+row.counts[b]}>{row.counts[b]}</span></td>)}<td>{row.companyCount}</td></tr>)}</tbody></table></div><div className="rw-panel-head"><span>Industry memberships can overlap. Do not sum rows as unique company counts.</span></div></>:null}
        {lens==="exposure"?<><div className="rw-panel-head"><h2>Event contribution paths</h2><span>{exposures.length} returned targets</span></div>{exposures.length?<div className="rw-table-wrap"><table className="rw-table"><thead><tr><th>Event</th><th>Company</th><th>Hop</th><th>Risk</th><th>Path</th></tr></thead><tbody>{exposures.map(({event,target})=><tr key={event.eventId+":"+target.company.id}><td><a href={experimentEventsHref(scenario,event.eventId)}>{formatEventType(event.eventType)}</a></td><td><a href={experimentCompaniesHref(scenario,target.company.id)}>{target.company.name}</a></td><td>H{target.hop}</td><td className="ov-num">{formatScore(target.propagatedRisk)}</td><td><a href={experimentNetworkHref(scenario,{eventId:event.eventId,targetId:target.company.id,pathId:target.pathId})}>Inspect</a></td></tr>)}</tbody></table></div>:<div className="ov-empty">No recorded exposure paths for this scope.</div>}<div className="rw-panel-head"><span>Individual contributions are not additive aggregate risk.</span></div></>:null}
        {lens==="geography"?<><div className="rw-panel-head"><h2>Geographic coverage</h2><span>Represented graph companies</span></div><div className="rw-table-wrap"><table className="rw-table"><thead><tr><th>Country</th><th>Companies</th><th>Rated rows</th><th>Mean of rated rows</th></tr></thead><tbody>{countries.map(([name,g])=><tr key={name}><td>{name}</td><td>{g.count}</td><td>{g.rated}</td><td className="ov-num">{g.rated?formatScore(g.sum/g.rated):"—"}</td></tr>)}</tbody></table></div><div className="rw-panel-head"><span>Fixture location coverage, not country-wide risk. No geographic risk heatmap is inferred.</span></div></>:null}
      </section>
      <aside className="rw-panel rw-detail" aria-label="Risk scope inspector">
        {companyId?<><span className="ov-badge" data-tone={riskBandTone(selected?.riskLevel??"UNKNOWN")}>{riskBandLabel(selected?.riskLevel??"UNKNOWN")}</span><h2>{selected?.name??selectedNode?.label??companyId}</h2><p className="rw-note">Selected company · {companyId}</p><dl className="rw-meta"><div><dt>Aggregate risk</dt><dd>{formatScore(selected?.currentRisk)}</dd></div><div><dt>Contributing events</dt><dd>{selected?.contributingEventCount??"Unavailable"}</dd></div></dl>{(selected||selectedNode)&&<div className="rw-actions"><a className="ov-btn ov-btn-primary" href={experimentCompaniesHref(scenario,companyId)}>Company profile <ArrowUpRight size={13}/></a><a className="ov-btn" href={href("exposure")}>Event exposure</a></div>}<div className="rw-section"><h3>History</h3><p>Event-derived historical series is not included in this fixture. No artificial trend is drawn.</p></div></>:<><h2>Risk interpretation</h2><p>Scores describe modelled exposure in the recorded research graph, not probability of loss.</p><div className="rw-section"><h3>Aggregation</h3><p>Current risk combines strongest contributions per event. Path-level scores remain separate.</p></div><div className="rw-section"><h3>Coverage</h3><p>Choose a ranked company to inspect its scope. Missing observations remain unavailable.</p></div></>}
        <div className="rw-section"><h3>Risk bands</h3><div className="ra2-legend">{bands.map(b=><span className="ov-badge" data-tone={riskBandTone(b)} key={b}>{riskBandLabel(b)}</span>)}</div></div>
      </aside>
    </div>
  </PreviewWorkspace>;
}
