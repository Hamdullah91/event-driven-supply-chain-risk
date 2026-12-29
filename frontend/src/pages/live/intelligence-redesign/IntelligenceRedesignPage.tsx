import { useMemo, useState } from "react";
import { ArrowUpRight, Search, GitBranch, ShieldCheck, FileText } from "lucide-react";
import {PreviewWorkspace} from "../redesign-shared/PreviewWorkspace";
import {usePreviewContext} from "../redesign-shared/previewContext";

import { OVERVIEW_FIXTURE_SCENARIOS, type OverviewFixtureScenario } from "../overview-redesign/overviewFixtures";
import { fixtureGraph } from "../overview-redesign/fixtureGraph";
import { formatEventType, formatScore, formatUtcTimestamp } from "../overview-redesign/overviewModel";
import { experimentIntelligenceHref, experimentEventsHref, experimentNetworkHref, experimentCompaniesHref } from "../overview-redesign/overviewRoutes";
import "./IntelligenceRedesign.css";

type Match = {id:string;name:string};
type Result = {question:string;kind:"structure"|"exposure"|"unsupported";company?:Match;message:string;relationships?:ReturnType<typeof fixtureGraph>["edges"];exposures?:{eventId:string;eventType:string;timestamp:string;source:string;evidence:string;hop:number;score:number|undefined;pathId:string}[]};
const examples=["Which companies depend on TSMC?","What events contribute to NVIDIA risk?","Show dependencies for CATL"];

function answerFixture(question:string,fixture:OverviewFixtureScenario,graph:ReturnType<typeof fixtureGraph>):Result {
  const normalized=question.toLowerCase().trim();
  const companies=graph.nodes.filter(n=>n.kind==="Company").map(n=>({id:n.id,name:n.label}));
  for(const r of fixture.ranking.rows)if(!companies.some(n=>n.id===r.companyId))companies.push({id:r.companyId,name:r.name});
  for(const impact of Object.values(fixture.impactsByEventId))for(const t of impact.targets)if(!companies.some(n=>n.id===t.company.id))companies.push({id:t.company.id,name:t.company.name});
  const matches=companies.filter(n=>{const escaped=n.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g,"\\$&");return new RegExp("(^|[^a-z0-9])"+escaped+"([^a-z0-9]|$)").test(normalized);});
  const company=matches.length===1?matches[0]:undefined;
  if(!company)return {question,kind:"unsupported",message:matches.length>1?"The fixture explorer supports one company per query. Select a single company or use Network for multi-entity investigation.":"No single represented company was identified. Try one of the example questions with a company in this scenario."};
  if(/\b(risk|exposure|events?|disruptions?)\b/.test(normalized)){
    const exposures=fixture.events.flatMap(event=>{
      const target=fixture.impactsByEventId[event.eventId]?.targets.find(t=>t.company.id===company.id);
      return target?[{eventId:event.eventId,eventType:event.eventType,timestamp:event.timestamp,source:event.source,evidence:event.evidence.availability,hop:target.hop,score:target.propagatedRisk,pathId:target.pathId}]:[];
    });
    return {question,kind:"exposure",company,exposures,message:exposures.length?company.name+" has "+exposures.length+" returned event contribution path"+(exposures.length===1?"":"s")+" in this fixture. These are modeled contributions, not confirmed losses.":"No event contribution path for "+company.name+" is returned in this fixture. This does not establish absence of real-world risk."};
  }
  if(/\b(depend|depends|dependency|dependencies|suppliers?|supplies|relationships?|customers?)\b/.test(normalized)){
    const downstream=/\b(depends? on|customers?)\b/.test(normalized)&&!normalized.startsWith("what does")&&!normalized.startsWith("who does");
    const relationships=graph.edges.filter(e=>e.type==="SUPPLIES"&&(downstream?e.source===company.id:e.source===company.id||e.target===company.id));
    return {question,kind:"structure",company,relationships,message:relationships.length?relationships.length+" recorded "+(downstream?"outgoing supply":"supply dependency")+" link"+(relationships.length===1?"":"s")+" for "+company.name+" in this fixture. The direction is supplier to customer.":"No matching supply dependency links are returned for "+company.name+" in this fixture."};
  }
  return {question,kind:"unsupported",company,message:"This preview supports recorded supply dependencies and event exposure only. The live Graph RAG agent is not connected here; no generated answer is substituted."};
}
export function IntelligenceRedesignPage(){
  const {scenario}=usePreviewContext();
  return <IntelligenceScope key={scenario} scenario={scenario}/>;
}
function IntelligenceScope({scenario}:{scenario:OverviewFixtureScenario["key"]}){
  const fixture=OVERVIEW_FIXTURE_SCENARIOS[scenario];
  const graph=useMemo(()=>fixtureGraph(scenario),[scenario]);
  const [question,setQuestion]=useState("");
  const [results,setResults]=useState<Result[]>([]);
  const current=results[0];
  const label=(id:string)=>graph.nodes.find(n=>n.id===id)?.label??id;
  function submit(){const q=question.trim();if(!q)return;setResults(old=>[answerFixture(q,fixture,graph),...old].slice(0,10));setQuestion("");}
  return <PreviewWorkspace active="intelligence" scenario={scenario} onScenario={s=>{window.location.hash=experimentIntelligenceHref(s);}}>
    <div className="rw-heading"><div><h1>Intelligence</h1><p>Investigate graph evidence through focused questions.</p></div><span className="ov-badge" data-tone="none">Fixture query explorer</span></div>
    <div className="in2-grid">
      <section className="rw-panel in2-main" aria-label="Intelligence workspace">
        <div className="rw-panel-head"><h2>Ask the knowledge graph</h2><span>Local deterministic preview · no live LLM</span></div>
        <form className="in2-composer" onSubmit={e=>{e.preventDefault();submit();}}><label htmlFor="in2-question">Your question</label><div className="in2-input-row"><textarea id="in2-question" rows={3} maxLength={2000} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Which companies depend on TSMC?"/><button className="ov-btn ov-btn-primary" disabled={!question.trim()} type="submit"><Search size={14}/> Ask</button></div><div className="in2-examples" aria-label="Example questions">{examples.map(q=><button key={q} type="button" className="ov-btn" onClick={()=>setQuestion(q)}>{q}</button>)}</div><p className="rw-note">{question.length}/2000 · Supported: single-company dependency and event exposure questions.</p></form>
        {current?<article className="in2-answer" aria-label="Fixture evidence response"><span className="in2-eyebrow">Question</span><h2>{current.question}</h2><div className="in2-answer-head"><h3>Evidence-based result</h3><span className="ov-badge" data-tone={current.kind==="unsupported"?"unknown":"low"}>{current.kind==="unsupported"?"Unsupported scope":"Fixture-derived"}</span></div><p>{current.message}</p>
        {current.relationships&&current.relationships.length>0&&<div className="rw-section"><h3>Returned graph relationships</h3><ul className="in2-paths">{current.relationships.map(edge=><li key={edge.id}><GitBranch size={15}/><div><strong>{label(edge.source)} → {label(edge.target)}</strong><p>{edge.type} · weight {formatScore(edge.weight)} · {edge.evidenceStatus}</p><p className="rw-note">{edge.sourceCitation}</p></div></li>)}</ul></div>}
        {current.exposures&&current.exposures.length>0&&<div className="rw-section"><h3>Returned event contributions</h3><ul className="in2-paths">{current.exposures.map(e=><li key={e.eventId}><FileText size={15}/><div><a className="ov-link" href={experimentEventsHref(scenario,e.eventId)}>{formatEventType(e.eventType)}</a><p>H{e.hop} · risk {formatScore(e.score)} · {e.evidence}</p><p className="rw-note">{e.source} · {formatUtcTimestamp(e.timestamp)}</p>{current.company&&<a className="ov-link" href={experimentNetworkHref(scenario,{eventId:e.eventId,targetId:current.company.id,pathId:e.pathId})}>Inspect exact returned path <ArrowUpRight size={12}/></a>}</div></li>)}</ul></div>}
        {current.company&&<div className="rw-actions"><a className="ov-btn" href={experimentCompaniesHref(scenario,current.company.id)}>Company profile</a>{graph.nodes.some(n=>n.id===current.company?.id)&&<a className="ov-btn" href={experimentNetworkHref(scenario,{companyId:current.company.id})}>Inspect structure <ArrowUpRight size={13}/></a>}</div>}</article>:<div className="in2-empty"><GitBranch size={28}/><h2>Explore a graph question</h2><p>Choose an example or enter a supported question. Returned relationships and event records will appear with their source evidence.</p></div>}
      </section>
      <aside className="rw-panel rw-detail" aria-label="Intelligence evidence and history"><div className="in2-scope"><ShieldCheck size={18}/><h2>Evidence boundary</h2></div><p>Answers in this preview are derived locally from the selected fixture. They are not live Agent or LLM responses.</p><dl className="rw-meta"><div><dt>Nodes</dt><dd>{graph.nodes.length}</dd></div><div><dt>Links</dt><dd>{graph.edges.length}</dd></div><div><dt>Loaded events</dt><dd>{fixture.events.length}</dd></div><div><dt>Agent API</dt><dd>Not connected</dd></div></dl><div className="rw-section"><h3>Query history</h3>{results.length?<ul className="in2-history">{results.map((r,i)=><li key={i}><button type="button" className="in2-history-btn" onClick={()=>setResults(old=>[r,...old.filter((_,index)=>index!==i)])}>{r.question}<small>{r.kind==="unsupported"?"Unsupported": "Fixture-derived"}</small></button></li>)}</ul>:<p>No questions submitted in this session.</p>}{results.length>0&&<button type="button" className="ov-btn" onClick={()=>setResults([])}>Clear history</button>}</div><div className="rw-section"><h3>Safety and limitations</h3><p className="rw-note">No arbitrary Cypher execution, external search, or fabricated citations. Unsupported questions remain explicit. Live natural-language Graph RAG requires backend integration.</p></div></aside>
    </div>
  </PreviewWorkspace>;
}
