import { Component, lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { UseQueryResult } from "@tanstack/react-query";
import { Panel } from "../components/ui/Panel";
import { Button } from "../components/ui/Button";
import { RiskBadge } from "../components/ui/RiskBadge";
import type { ExposureContribution, HopDepth, RiskHistory, RiskLevel } from "../domain/types";
import { useCompanyImpact, useEventImpact, useRiskRanking } from "../query/hooks";
import { useUiStore } from "../state/uiStore";
import { contributionChartData, historyChartData, hopChartData, scoreText } from "./chartData";
import "./RiskAnalyticsPanels.css";

const HistoryChart=lazy(()=>import("./ChartSurfaces").then(m=>({default:m.HistoryChart})));
const HopChart=lazy(()=>import("./ChartSurfaces").then(m=>({default:m.HopChart})));
const ContributionChart=lazy(()=>import("./ChartSurfaces").then(m=>({default:m.ContributionChart})));

class ChartBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<p role="alert">Chart renderer unavailable. The exact returned values remain in the table.</p>:this.props.children;}
}
function Chart({children}:{children:ReactNode}){return <ChartBoundary><Suspense fallback={<p role="status">Loading chart renderer…</p>}>{children}</Suspense></ChartBoundary>;}
function State({children,error=false}:{children:ReactNode;error?:boolean}){return <p className="analytics-state" role={error?"alert":"status"}>{children}</p>;}
function Freshness({query}:{query:Pick<UseQueryResult,"isFetching"|"isStale"|"dataUpdatedAt">}){return <p className="analytics-caption">{query.isFetching?"Refreshing — previous returned values shown. ":query.isStale?"Cached data — refresh for the current graph. ":"Returned graph data. "}{query.dataUpdatedAt?new Date(query.dataUpdatedAt).toLocaleString():""}</p>;}
function Table({children,label}:{children:ReactNode;label:string}){return <div className="analytics-table-scroll" tabIndex={0} role="region" aria-label={label}><table className="analytics-table" aria-label={label}>{children}</table></div>;}

export function HistoryPanel({query,companyId,maxHops}:{query:UseQueryResult<RiskHistory,Error>;companyId:string;maxHops:HopDepth}) {
  const history=query.data;
  const rows=useMemo(()=>history?historyChartData(history):[],[history]);
  return <Panel title="Event-derived risk history" eyebrow="Company scope" description="Reconstructed cumulative model score (0–1), not persisted measurements or a forecast." action={<Button variant="ghost" disabled={query.isFetching} onClick={()=>void query.refetch()}>Refresh</Button>}>
    {query.isPending?<State>Loading history…</State>:query.isError?<State error>History unavailable: {query.error.message}</State>:!history||history.companyId!==companyId||history.maxHops!==maxHops?<State error>History scope mismatch.</State>:<>
      <Freshness query={query}/>
      <p className="analytics-caption">Max {maxHops} hops · {history.count} returned points{history.totalPoints!==undefined?" of "+history.totalPoints:" · coverage not reported"}{history.truncated?" · newest bounded window, earlier contributions included in reconstruction":""}. Timestamps in UTC; only timestamped Events included.</p>
      {!rows.length?<State>No historical points returned.</State>:<>
        {rows.every(row=>Number.isFinite(row.time))?<Chart><HistoryChart data={rows}/></Chart>:<State error>Timestamp unavailable for one or more points. Chart withheld rather than invent dates.</State>}
        <Table label="Risk history values"><thead><tr><th>Timestamp (UTC)</th><th>Risk score</th><th>Level</th><th>Canonical Event</th></tr></thead><tbody>{rows.map(row=><tr key={row.eventId+":"+row.index} data-history-event={row.eventId}><td>{Number.isFinite(row.time)?new Date(row.time).toISOString():row.timestamp||"Not available"}</td><td>{scoreText(row.currentRisk)}</td><td>{row.score===null?"Not available":row.riskLevel}</td><td>{row.eventId?<Link to={"/events/"+encodeURIComponent(row.eventId)}>{row.eventId}</Link>:"Not available"}</td></tr>)}</tbody></Table>
      </>}
    </>}
  </Panel>;
}

export function HopExposurePanel({companyId,maxHops,exposures}:{companyId:string;maxHops:HopDepth;exposures:ExposureContribution[]}) {
  const navigate=useNavigate();
  const [eventId,setEventId]=useState("");
  const events=useMemo(()=>[...new Map(exposures.filter(e=>e.eventId).map(e=>[e.eventId,e])).values()],[exposures]);
  const chosen=events.some(e=>e.eventId===eventId)?eventId:"";
  const company=useCompanyImpact(chosen?undefined:companyId,maxHops);
  const event=useEventImpact(chosen||undefined,maxHops);
  const query=chosen?event:company;
  const impact=query.data;
  const scopeOk=impact?.origin.id===(chosen||companyId)&&impact?.origin.kind===(chosen?"Event":"Company")&&impact?.maxHops===maxHops;
  const result=useMemo(()=>{try{return {rows:impact?hopChartData(impact):[],error:null};}catch(e){return {rows:[],error:String(e)};}},[impact]);
  const drill=(hop:number)=>navigate("/network?mode=impact&focusType="+(chosen?"Event":"Company")+"&focusId="+encodeURIComponent(chosen||companyId)+"&maxHops="+maxHops+(chosen?"&eventId="+encodeURIComponent(chosen):"")+"&ring="+hop);
  return <Panel title="Hop exposure distribution" eyebrow="Unique returned companies" description="One backend-selected representative hop per canonical company. Company mode excludes the origin from affected targets.">
    <label className="analytics-control">Impact origin<select aria-label="Hop exposure origin" value={chosen} onChange={e=>setEventId(e.target.value)}><option value="">Selected Company · downstream</option>{events.map(e=><option key={e.eventId} value={e.eventId}>{e.eventType??"Event"} · {e.eventId}</option>)}</select></label>
    {query.isPending?<State>Loading hop counts…</State>:query.isError?<State error>Hop distribution unavailable: {query.error.message}</State>:!scopeOk||result.error?<State error>{result.error??"Impact scope mismatch."}</State>:<>
      <Freshness query={query}/>
      <p className="analytics-caption">Max {maxHops} hops · {impact.targets.length} unique returned targets · {chosen?"selected Event":"selected Company transmission"} · no global inference. N/A denotes out-of-scope hops or the Company origin.</p>
      {!impact.targets.length?<State>No affected targets returned; in-scope counts are zero.</State>:<Chart><HopChart data={result.rows} onSelect={drill}/></Chart>}
      <div className="analytics-hop-actions">{result.rows.map(row=><button key={row.hop} type="button" data-hop-count={row.hop} disabled={row.count===null} onClick={()=>drill(row.hop)}><strong>{row.label}</strong><span>{row.count??"N/A"}</span><small>{row.count===null?"Outside scope":"Open ring"}</small></button>)}</div>
    </>}
  </Panel>;
}

export function ContributionsPanel({query,companyId,maxHops}:{query:UseQueryResult<ExposureContribution[],Error>;companyId:string;maxHops:HopDepth}) {
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState("");
  const setInspectorRef=useUiStore(s=>s.setInspectorRef);
  const all=useMemo(()=>contributionChartData(query.data??[]),[query.data]);
  const pageSize=8;
  const actualPage=Math.min(page,Math.max(0,Math.ceil(all.length/pageSize)-1));
  const rows=all.slice(actualPage*pageSize,(actualPage+1)*pageSize);
  const active=rows.find(row=>row.key===selected)?.item;
  function inspect(key:string){const item=rows.find(row=>row.key===key)?.item;if(!item)return;setSelected(key);if(item.eventId)setInspectorRef({kind:"event",id:item.eventId,entityType:"Event",name:item.eventType??item.eventId,context:{relatedCompanyId:companyId}});}
  return <Panel title="Individual Event contributions" eyebrow="Risk drivers" description="Each returned path score is separate, not a share of aggregate risk. Alternative paths for the same Event are not additive.">
    {query.isPending?<State>Loading contributions…</State>:query.isError?<State error>Contributions unavailable: {query.error.message}</State>:!all.length?<State>No exposure contributions returned.</State>:<>
      <Freshness query={query}/><p className="analytics-caption">{all.length} returned paths · {new Set(all.map(r=>r.item.eventId)).size} distinct Events · max {maxHops} hops · backend order preserved.</p>
      <Chart><ContributionChart data={rows} onSelect={inspect}/></Chart>
      <Table label="Individual Event contribution values"><thead><tr><th>Event / canonical ID</th><th>Hop</th><th>Severity</th><th>Score</th><th>Action</th></tr></thead><tbody>{rows.map(row=><tr key={row.key} data-contribution-event={row.item.eventId}><td>{row.item.eventType??"Event"}<small>{row.item.eventId}</small></td><td>H{row.item.hop}</td><td>{row.item.severity}</td><td>{scoreText(row.score)}</td><td><button type="button" aria-pressed={row.key===selected} onClick={()=>inspect(row.key)}>Inspect contribution</button>{row.item.eventId&&<Link to={"/events/"+encodeURIComponent(row.item.eventId)}>Open Event</Link>}</td></tr>)}</tbody></Table>
      <div className="analytics-pagination"><Button variant="ghost" disabled={actualPage===0} onClick={()=>{setPage(actualPage-1);setSelected("");}}>Previous paths</Button><span>Page {actualPage+1} of {Math.max(1,Math.ceil(all.length/pageSize))}</span><Button variant="ghost" disabled={(actualPage+1)*pageSize>=all.length} onClick={()=>{setPage(actualPage+1);setSelected("");}}>Next paths</Button></div>
      {active&&<section className="analytics-trace" aria-label="Selected contribution trace"><h3>Selected returned contribution</h3><p>{active.eventType??"Event"} · {active.eventId} · H{active.hop}</p><p>{active.path.map(n=>n.name).join(" → ")||"Path unavailable"}</p><dl><dt>Initial risk</dt><dd>{scoreText(active.initialRisk)}</dd><dt>Path dependency</dt><dd>{scoreText(active.combinedPathDependency)}</dd><dt>Distance decay</dt><dd>{scoreText(active.distanceDecay)}</dd><dt>Propagated risk</dt><dd>{scoreText(active.propagatedRisk)}</dd><dt>Classifier confidence</dt><dd>{typeof active.confidence==="number"?String(active.confidence):"Not available"}</dd><dt>Evidence</dt><dd>{active.evidence.availability}</dd><dt>Source</dt><dd>{active.source??"Not available"}</dd></dl>
        {active.sourceEntity.id&&<Link to={"/companies/"+encodeURIComponent(active.sourceEntity.id)}>Open affected Company · {active.sourceEntity.name}</Link>}
        {active.eventId&&<Link to={"/network?mode=impact&focusType=Event&focusId="+encodeURIComponent(active.eventId)+"&eventId="+encodeURIComponent(active.eventId)+"&maxHops="+maxHops+"&targetId="+encodeURIComponent(companyId)}>Open Event Impact (strongest returned path)</Link>}
        <p className="analytics-caption">Impact may show a different, stronger representative path than this individual returned contribution.</p></section>}
    </>}
  </Panel>;
}

const levels:RiskLevel[]=["NONE","LOW","MEDIUM","HIGH","CRITICAL"];
export function RankingPanel({maxHops}:{maxHops:HopDepth}) {
  const [filter,setFilter]=useState<{industry?:string|null;level?:RiskLevel;offset:number}>({offset:0});
  const setInspectorRef=useUiStore(s=>s.setInspectorRef);
  const ranking=useRiskRanking({maxHops,limit:15,offset:filter.offset,industryId:filter.industry??undefined,unassigned:filter.industry===null,riskLevel:filter.level});
  const data=ranking.data;
  const valid=data?.maxHops===maxHops;
  const filterCell=(industry:string|null,level:RiskLevel)=>setFilter({industry,level,offset:0});
  const maximum=Math.max(1,...(data?.matrix.flatMap(row=>levels.map(level=>row.counts[level]))??[]));
  return <Panel title="Research-graph risk ranking and industry matrix" eyebrow="Complete bounded backend population" description="Ranked by current aggregate model score, descending; ties by canonical Company ID. Matrix counts companies, not average risk." action={<Button variant="ghost" disabled={ranking.isFetching} onClick={()=>void ranking.refetch()}>Refresh ranking</Button>}>
    {ranking.isPending?<State>Loading bounded population ranking…</State>:ranking.isError?<State error>Ranking / matrix unavailable: {ranking.error.message} Company-scoped analysis remains available.</State>:!data||!valid?<State error>Ranking scope unavailable.</State>:<>
      <Freshness query={ranking}/><p className="analytics-caption" data-testid="ranking-coverage">{data.populationCount} companies · {data.zeroEventCount} with no returned contributing Events · {data.multiIndustryCount} multi-industry · max {data.maxHops} hops. NONE is zero model score, not evidence of safety. Matrix covers all companies regardless of ranking filters; companies with multiple memberships count in each industry, unassigned separately.</p>
      {!data.populationCount?<State>No companies in the returned population.</State>:<>
        <Table label="Industry company risk counts"><thead><tr><th>Industry</th>{levels.map(level=><th key={level}>{level}</th>)}<th>Membership count</th></tr></thead><tbody>{data.matrix.map(row=><tr key={row.industryId??"__unassigned"}><th scope="row">{row.name}</th>{levels.map(level=><td key={level}><button className="analytics-cell" type="button" aria-pressed={filter.industry===row.industryId&&filter.level===level} aria-label={row.name+" "+level+": "+row.counts[level]+" companies"} style={{backgroundColor:"rgba(37,99,184,"+(row.counts[level]===0?0:.12+.58*row.counts[level]/maximum)+")"}} onClick={()=>filterCell(row.industryId,level)}>{row.counts[level]}</button></td>)}<td>{row.companyCount}</td></tr>)}</tbody></Table>
        <p className="analytics-caption">Darker blue = higher company count within this matrix; zeros have no fill. Select a cell to filter the ranking.</p>
        <div className="analytics-ranking-controls"><label className="analytics-control">Industry<select aria-label="Ranking industry" value={filter.industry===undefined?"ALL":filter.industry===null?"UNASSIGNED":"id:"+filter.industry} onChange={e=>setFilter({...filter,offset:0,industry:e.target.value==="ALL"?undefined:e.target.value==="UNASSIGNED"?null:e.target.value.slice(3)})}><option value="ALL">All industries</option>{data.matrix.map(row=><option key={row.industryId??"__unassigned"} value={row.industryId===null?"UNASSIGNED":"id:"+row.industryId}>{row.name}</option>)}</select></label><label className="analytics-control">Risk level<select aria-label="Ranking risk level" value={filter.level??"ALL"} onChange={e=>setFilter({...filter,offset:0,level:e.target.value==="ALL"?undefined:e.target.value as RiskLevel})}><option value="ALL">All levels</option>{levels.map(level=><option key={level}>{level}</option>)}</select></label><Button variant="ghost" onClick={()=>setFilter({offset:0})}>Clear ranking filters</Button></div>
        <p className="analytics-caption" data-testid="ranking-total">{data.total} matching companies · {data.rows.length} returned on this page</p>
        {!data.rows.length?<State>No companies match these filters.</State>:<Table label="Global company risk ranking"><thead><tr><th>Rank within filter</th><th>Company</th><th>Industry</th><th>Current risk</th><th>Events</th><th>Actions</th></tr></thead><tbody>{data.rows.map((row,index)=><tr key={row.companyId} data-ranking-company={row.companyId}><td>{data.offset+index+1}</td><td>{row.name}<small>{row.companyId}</small></td><td>{row.industries.map(i=>i.name).join(", ")||"Unassigned"}</td><td>{scoreText(row.currentRisk)} <RiskBadge level={row.riskLevel}/></td><td>{row.contributingEventCount}</td><td><button type="button" onClick={()=>setInspectorRef({kind:"entity",id:row.companyId,entityType:"Company",name:row.name})}>Inspect</button><Link to={"/companies/"+encodeURIComponent(row.companyId)}>Profile</Link><Link to={"/network?mode=impact&focusType=Company&focusId="+encodeURIComponent(row.companyId)+"&maxHops="+maxHops}>Impact</Link></td></tr>)}</tbody></Table>}
        <div className="analytics-pagination"><Button variant="ghost" disabled={!data.offset||ranking.isFetching} onClick={()=>setFilter({...filter,offset:Math.max(0,data.offset-data.limit)})}>Previous ranking page</Button><span>Page {Math.floor(data.offset/data.limit)+1} of {Math.max(1,Math.ceil(data.total/data.limit))}</span><Button variant="ghost" disabled={data.offset+data.limit>=data.total||ranking.isFetching} onClick={()=>setFilter({...filter,offset:data.offset+data.limit})}>Next ranking page</Button></div>
      </>}
    </>}
  </Panel>;
}
