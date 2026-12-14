import {structurePathUrl} from "../../graph/agentPath";
import {safeHttpUrl} from "../../api/safeUrl";
import { useState } from "react";
import { AlertTriangle, ArrowRight, BrainCircuit, FileText, GitBranch, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import { Panel } from "../../components/ui/Panel";
import { useUiStore } from "../../state/uiStore";
import { useDetailedHealth,useAgentQuery } from "../../query/hooks";

import "../IntelligencePage.css";
import "./LiveIntelligencePage.css";

export function LiveIntelligencePage({ initialQuestion = "" }: { initialQuestion?: string } = {}) {
  const navigate = useNavigate();
  const agent = useAgentQuery();
  const health=useDetailedHealth();
  const [question, setQuestion] = useState(initialQuestion);
  const [submittedQuestion, setSubmittedQuestion] = useState<string | null>(null);
  const canSubmit = question.trim().length > 0 && question.trim().length <= 2000 && !agent.isPending;

  const submit = () => {
    if (!canSubmit) return;
    const normalized = question.trim();
    useUiStore.getState().clearSelection();
    setSubmittedQuestion(normalized);
    agent.mutate(normalized);
  };

  const answer = agent.isSuccess?agent.data:undefined;
  const provider=health.isError?"Unavailable":health.data?.services.agent_llm?.status??"Checking";

  return <div className="intelligence-page">
    <header className="intelligence-header">
      <div><div className="intelligence-title-context"><span className="metadata-text">GRAPH-GROUNDED INTELLIGENCE</span><span className="demo-badge">LIVE AGENT API</span></div><h1 className="page-title">Intelligence</h1><p className="body-text intelligence-subtitle">Ask natural-language questions about the knowledge graph. The frontend displays the grounded answer, returned evidence references, paths, and warnings—never hidden chain-of-thought.</p></div>
      <div className="intelligence-api-state"><BrainCircuit size={18} aria-hidden="true" /><div><strong>POST /api/v1/agent/query</strong><span>{agent.isPending ? "Query running" : agent.isError ? "Last query failed" : answer ? "Grounded response returned" : "Ready"}</span></div></div>
    </header>

    <form className="intelligence-query-composer" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <BrainCircuit size={22} aria-hidden="true" />
      <div className="intelligence-query-copy"><span className="metadata-text">ASK INTELLIGENCE</span><input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="e.g. What supply-chain dependencies connect TSMC to downstream companies?" aria-label="Ask Intelligence" maxLength={2000} aria-describedby="agent-question-help" /></div>
      <Button type="submit" variant="primary" disabled={!canSubmit}>{agent.isPending ? "Analyzing…" : "Ask"}</Button>
    </form>
    <div className="product-example-list" aria-label="Example questions">{["Which companies depend on TSMC?","What supply-chain dependencies connect NVIDIA and Samsung Electronics?","What Events contribute to NVIDIA risk?"].map(example=><button type="button" key={example} disabled={agent.isPending} onClick={()=>setQuestion(example)}>{example}</button>)}</div>
    <p id="agent-question-help" className="phase2-interaction-note">Provider configuration: {provider}. Configuration is not proof of reachability. {question.length}/2000 characters.</p>
    <div className="intelligence-api-note"><ShieldCheck size={14} aria-hidden="true" /> Queries are sent explicitly. Failed live requests never fall back to canned/demo answers.</div>

    {agent.isError && <Panel variant="workspace" eyebrow="Agent error" title="Intelligence request unavailable"><div className="live-intelligence-state is-error" role="alert"><AlertTriangle size={18} /><span>{errorText(agent.error)} No fabricated answer is displayed.</span></div><Button variant="secondary" disabled={!submittedQuestion||agent.isPending} onClick={()=>{if(submittedQuestion){useUiStore.getState().clearSelection();agent.mutate(submittedQuestion);}}}>Retry last question</Button></Panel>}

    {!answer && !agent.isPending && !agent.isError && <Panel variant="workspace" eyebrow="Grounded answer" title="Ask a graph question"><div className="live-intelligence-state"><BrainCircuit size={22} /><span>The Agent response will appear here with evidence status, path summaries, Event references, and warnings returned by the backend.</span></div></Panel>}

    {agent.isPending && <Panel variant="workspace" eyebrow="Grounded answer" title="Inspecting graph evidence"><div className="live-intelligence-state" role="status"><BrainCircuit size={22} aria-hidden="true" /><span>Waiting for the live Agent API. The current question remains visible and no previous/demo answer is substituted.</span></div></Panel>}

    {answer && <>
      <div className="intelligence-result-header"><div><span className="metadata-text">QUESTION</span><h2>{submittedQuestion}</h2></div><span className="intelligence-grounded-badge">{answer.evidenceStatus || "UNKNOWN EVIDENCE"}</span></div>

      <section className="intelligence-result-grid">
        <Panel variant="workspace" eyebrow="Grounded answer" title="Response">
          <div className="intelligence-answer"><div className="intelligence-answer-icon"><BrainCircuit size={20} /></div><p>{answer.answer.trim()||"The backend returned no answer text."}</p></div>
          <div className="intelligence-answer-actions">
            {[...new Set(answer.eventRefs)].map((eventId) => <Button key={eventId} variant="secondary" icon={<FileText size={14} />} onClick={() => navigate(`/events/${encodeURIComponent(eventId)}`)}>Open Event {eventId}</Button>)}
            {[...new Set(answer.eventRefs)].map(id=><Button key={"impact:"+id} variant="ghost" icon={<ArrowRight size={14}/>} onClick={()=>navigate("/network?mode=impact&focusType=Event&focusId="+encodeURIComponent(id)+"&eventId="+encodeURIComponent(id)+"&maxHops=3")}>Open Impact {id}</Button>)}
          </div>
        </Panel>

        <Panel eyebrow="Graph support" title="Returned Paths">
          {answer.paths.length ? <div className="live-intelligence-paths">{answer.paths.map((path, index) => <div key={`${path.pathId ?? "path"}:${index}`} className="intelligence-path-summary"><GitBranch size={15} aria-hidden="true" /><div><span>Path {index + 1}{path.pathId ? ` · ${path.pathId}` : ""}</span><strong>{path.names.join(" · ")}</strong>{path.canonical&&<><p>{path.canonical.metric==="STRUCTURE"?"Directed graph evidence, not propagated risk":"Hypothetical transmission factor: "+(path.canonical.metric_value??"not available")}</p>{path.canonical.edges.map(e=><details key={e.id}><summary>{e.source} → {e.target} · {e.type} · {e.traversal}</summary><p>{e.id}</p><p>Evidence: {e.availability} · source {e.source_name??"Not returned"} · date {e.source_date??"Not returned"} · document {e.source_document??"Not returned"} · confidence {e.confidence??"Not returned"} · stored weight {e.dependency_weight??"Not returned"} ({e.weight_source??"not returned"})</p>{e.excerpt&&<p>{e.excerpt}</p>}{safeHttpUrl(e.source_url)&&<a href={safeHttpUrl(e.source_url)} target="_blank" rel="noreferrer">Open relationship source</a>}</details>)}{structurePathUrl(path.canonical)&&<Button variant="secondary" onClick={()=>{useUiStore.getState().clearSelection();navigate(structurePathUrl(path.canonical!)!);}}>Highlight exact path {path.pathId}</Button>}</>}</div></div>)}</div> : <div className="live-intelligence-empty">No dependency path was returned.</div>}
          <p className="phase2-interaction-note">{answer.paths.some(p=>p.canonical)?"Canonical paths are revalidated against the current bounded Structure graph before highlighting. Names-only paths remain display-only.":"Names are listed in returned traversal order. Ordered canonical node/relationship IDs are not supplied; exact Structure highlighting is unavailable. This is not automatically a risk propagation path."}</p>
        </Panel>
      </section>

      <section className="intelligence-support-grid">
        <Panel eyebrow="Affected entities" title="Entities Mentioned">{answer.entities.length ? <div className="live-intelligence-tags">{answer.entities.map((entity, index) => <span key={`${entity.name}:${index}`}>{entity.name}{entity.type ? ` · ${entity.type}` : ""}</span>)}</div> : <div className="live-intelligence-empty">No affected entities returned.</div>}{answer.entityRefs?.length?<div className="live-intelligence-tags">{answer.entityRefs.map(e=><button key={e.type+":"+e.id} type="button" onClick={()=>useUiStore.getState().setInspectorRef({kind:e.type==="Event"?"event":"entity",entityType:e.type,id:e.id,name:e.name})}>{e.name} · {e.type} · {e.id}</button>)}</div>:null}<p className="phase2-interaction-note">Names without canonical IDs are display-only and do not receive false profile/network actions.</p></Panel>
        <Panel eyebrow="Evidence / provenance" title="Supporting References">{answer.provenance.length ? <div className="live-intelligence-provenance">{answer.provenance.map((item, index) => <div key={`${item.eventId ?? "evidence"}:${index}`}><strong>{item.availability}</strong><span>Source: {item.source ?? "Not available"}</span><span>Event: {item.eventId ?? "Not available"}</span><span>Timestamp: {item.timestamp??"Not available"}</span>{item.description&&<span>{item.description}</span>}{safeHttpUrl(item.sourceUrl)&&<a href={safeHttpUrl(item.sourceUrl)} target="_blank" rel="noreferrer">Open Event source</a>}<span>Confidence: {item.confidence === undefined ? "Not available" : `${(item.confidence * 100).toFixed(0)}%`}</span></div>)}</div> : <div className="live-intelligence-empty">No provenance records returned.</div>}</Panel>
      </section>

      {(answer.hopCounts.length > 0 || answer.warnings.length > 0) && <section className="intelligence-support-grid">
        <Panel eyebrow="Traversal" title="Hop Evidence"><div className="live-intelligence-tags">{answer.hopCounts.length ? answer.hopCounts.map((hop, index) => <span key={`${hop}:${index}`}>Hop {hop}</span>) : <span>No hop counts returned</span>}</div></Panel>
        <Panel eyebrow="Guardrails" title="Warnings">{answer.warnings.length ? <div className="live-intelligence-warnings">{answer.warnings.map((warning, index) => <div key={`${warning}:${index}`}><AlertTriangle size={14} /><span>{warning}</span></div>)}</div> : <div className="live-intelligence-empty">No warnings returned.</div>}</Panel>
      </section>}
    </>}
  </div>;
}

function errorText(error: unknown): string { return error instanceof Error ? error.message : "Unknown Agent API error."; }
