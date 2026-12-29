import {useState} from "react";
import {ArrowUpRight,GitBranch,Search,ShieldCheck} from "lucide-react";
import {useAgentQuery,useDetailedHealth} from "../../../query/hooks";
import {environment} from "../../../config/environment";
import {safeHttpUrl} from "../../../api/safeUrl";
import {structurePathUrl} from "../../../graph/agentPath";
import {formatScore} from "../overview-redesign/overviewModel";
import {LiveWorkspace,QueryState,liveEventsHref,liveCompanyHref,liveImpactHref} from "./LiveWorkspace";
import "../intelligence-redesign/IntelligenceRedesign.css";

const examples=["Which companies depend on TSMC?","What events contribute to NVIDIA risk?","Show dependencies for CATL"];
export function LiveIntelligenceV2(){
  const [question,setQuestion]=useState("");
  const [submitted,setSubmitted]=useState("");
  const agent=useAgentQuery();
  const health=useDetailedHealth();
  const answer=agent.isSuccess?agent.data:undefined;
  function submit(q:string){const normalized=q.trim();if(!normalized||normalized.length>2000||agent.isPending)return;setSubmitted(normalized);agent.mutate(normalized);}
  return <LiveWorkspace active="intelligence">
    <div className="rw-heading"><div><h1>Intelligence</h1><p>Query the live Graph RAG agent and inspect returned evidence.</p></div><span className="ov-badge" data-tone="none">Live Agent API</span></div>
    <div className="in2-grid"><section className="rw-panel in2-main" aria-label="Live intelligence workspace"><div className="rw-panel-head"><h2>Ask the knowledge graph</h2><span>Backend-validated response</span></div>
      <form className="in2-composer" onSubmit={e=>{e.preventDefault();submit(question);}}><label htmlFor="lv2-question">Your question</label><div className="in2-input-row"><textarea id="lv2-question" rows={3} maxLength={2000} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Which companies depend on TSMC?"/><button type="submit" className="ov-btn ov-btn-primary" disabled={!question.trim()||agent.isPending}><Search size={14}/>{agent.isPending?"Analyzing…":"Ask"}</button></div><div className="in2-examples">{examples.map(q=><button type="button" className="ov-btn" key={q} disabled={agent.isPending} onClick={()=>setQuestion(q)}>{q}</button>)}</div><p className="rw-note">{question.length}/2000 · No simulated answer on API failure.</p></form>
      {submitted&&<div className="in2-answer"><span className="in2-eyebrow">Submitted question</span><h2>{submitted}</h2>{agent.isPending||agent.isError?<><QueryState pending={agent.isPending} error={agent.error}/>{agent.isError&&<button type="button" className="ov-btn" onClick={()=>submit(submitted)}>Retry</button>}</>:answer?<article aria-label="Live evidence response"><div className="in2-answer-head"><h3>Graph-grounded response</h3><span className="ov-badge" data-tone="none">{answer.evidenceStatus||"Unknown evidence"}</span></div><p>{answer.answer.trim()||"No answer text returned."}</p>
      <div className="rw-section"><h3>Returned paths</h3>{answer.paths.length?<ul className="in2-paths">{answer.paths.map((p,i)=>{const url=p.canonical?structurePathUrl(p.canonical):undefined;return <li key={(p.pathId??"path")+":"+i}><GitBranch size={15}/><div><strong>{p.names.join(" → ")}</strong>{p.canonical&&<><p>{p.canonical.metric==="STRUCTURE"?"Structural evidence":"Transmission factor: "+formatScore(p.canonical.metric_value)}</p>{p.canonical.edges.map(e=><details key={e.id}><summary>{e.type} · {e.traversal} · {e.availability}</summary><p>{e.source} → {e.target}</p><p>{e.source_name??"Source unavailable"} · {e.source_date??"Date unavailable"}</p><p>Weight: {formatScore(e.dependency_weight)} ({e.weight_source??"unknown"})</p></details>)}{url&&environment.dataMode==="live"&&<a className="ov-link" href={"#"+url}>Open exact structure path <ArrowUpRight size={12}/></a>}</>}</div></li>;})}</ul>:<p>No paths returned.</p>}</div>
      <div className="rw-section"><h3>Event references</h3>{answer.eventRefs.length?<ul className="rw-list">{[...new Set(answer.eventRefs)].map(id=><li key={id}><a href={liveEventsHref(id)}>{id}</a>{environment.dataMode==="live"&&<a href={liveImpactHref(id)}>Impact</a>}</li>)}</ul>:<p>No event references returned.</p>}</div>
      <div className="rw-section"><h3>Entities</h3>{answer.entities.length?<ul className="rw-list">{answer.entities.map((e,i)=><li key={(e.id??e.name)+":"+i}><span>{e.name} · {e.type??"Unknown"}</span>{e.id&&e.type==="Company"&&environment.dataMode==="live"&&<a href={liveCompanyHref(e.id)}>Profile</a>}</li>)}</ul>:<p>No entities returned.</p>}</div>
      <div className="rw-section"><h3>Provenance</h3>{answer.provenance.length?<ul className="rw-list">{answer.provenance.map((p,i)=>{const url=safeHttpUrl(p.sourceUrl);return <li key={i}><div><strong>{p.source??"Source unavailable"}</strong><br/><span>{p.availability} · {p.timestamp??"Date unavailable"}</span></div>{url&&<a href={url} target="_blank" rel="noreferrer">Source</a>}</li>;})}</ul>:<p>No provenance returned.</p>}</div>
      {answer.warnings.length>0&&<div className="rw-section"><h3>Warnings</h3><ul>{answer.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></div>}</article>:null}</div>}
      {!submitted&&<div className="in2-empty"><GitBranch size={28}/><h2>Ask a graph question</h2><p>Live evidence appears after an explicit query.</p></div>}
    </section><aside className="rw-panel rw-detail" aria-label="Live intelligence status"><div className="in2-scope"><ShieldCheck size={18}/><h2>Evidence boundary</h2></div><p>Provider: {health.isError?"Unavailable":health.data?.services.agent_llm?.status??"Checking"}. Configuration is not proof of reachability.</p><p>Only returned answers, paths, entities and provenance are displayed. No fixture fallback or arbitrary Cypher execution.</p><p className="rw-note">The original live Network and Companies workspaces remain available in a live build until their V2 integration is complete.</p></aside></div>
  </LiveWorkspace>;
}
