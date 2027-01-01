import {useMemo,useState} from "react";
import {NvlGraphCanvas} from "../../../graph/NvlGraphCanvas";
import {projectStructure,filterStructure,type GraphSelection} from "../../../graph/structureProjection";
import {projectImpact,impactVisibility} from "../../../graph/impactProjection";
import {matchPath,parsePathRequest} from "../../../graph/agentPath";
import type {StructureGraph,ImpactAnalysis} from "../../../domain/types";
import {formatScore,riskBandLabel} from "../overview-redesign/overviewModel";
import {QueryState} from "./LiveWorkspace";
import {liveCompanyHref} from "./liveRoutes";


export function LiveStructureGraph({data,agentPath}:{data:StructureGraph;agentPath?:string|null}){
  const result=useMemo(()=>projectStructure(data),[data]);
  const [selection,setSelection]=useState<GraphSelection|null>(null);
  if(!result.ok)return <QueryState pending={false} error={new Error(result.reason)}/>;
  const projection=result.value;
  const visible=filterStructure(projection,"ALL","ALL");
  const emphasis=matchPath(parsePathRequest(agentPath??null),visible.nodes,visible.edges,data.focus.id);
  const selected=selection?.kind==="node"?projection.nodes.find(n=>n.id===selection.id):undefined;
  const edge=selection?.kind==="edge"?projection.edges.find(e=>e.id===selection.id):undefined;
  return <><NvlGraphCanvas projection={projection} visible={visible} selection={selection} stale={false} resetVersion={0} emphasisIds={emphasis} onSelect={setSelection} onClear={()=>setSelection(null)}/>
    {agentPath&&!emphasis&&<p role="status" className="rw-note">Requested exact path is not present in this returned neighborhood.</p>}
    <div className="lv2-graph-detail">{selected?<><strong>{selected.label} · {selected.entityType}</strong>{selected.entityType==="Company"&&<a className="ov-link" href={liveCompanyHref(selected.entityId)}>Company profile</a>}</>:edge?<><strong>{edge.type}</strong><span>Weight {formatScore(edge.weight)} · {edge.weightSource??"Weight source unavailable"} · {edge.evidence?.availability??"UNAVAILABLE"}</span></>:<span>Select a node or edge to inspect returned records.</span>}</div>
    <details className="lv2-records"><summary>Accessible node and relationship records · {visible.nodes.length} nodes / {visible.edges.length} links</summary><div className="rw-table-wrap"><table className="rw-table"><thead><tr><th>Source</th><th>Relationship</th><th>Target</th><th>Evidence</th></tr></thead><tbody>{visible.edges.map(e=><tr key={e.id}><td>{visible.nodes.find(n=>n.id===e.sourceId)?.label}</td><td><button className="ov-btn" type="button" onClick={()=>setSelection({kind:"edge",id:e.id})}>{e.type}</button></td><td>{visible.nodes.find(n=>n.id===e.targetId)?.label}</td><td>{e.evidence?.availability??"UNAVAILABLE"}</td></tr>)}</tbody></table></div><ul className="rw-list">{visible.nodes.map(n=><li key={n.id}><button className="ov-btn" type="button" onClick={()=>setSelection({kind:"node",id:n.id})}>{n.label}</button><span>{n.entityType}</span></li>)}</ul></details></>;
}
export function LiveImpactGraph({data,targetId,pathId,onTarget,compact=false}:{data:ImpactAnalysis;targetId?:string;pathId?:string;onTarget:(id:string,path:string)=>void;compact?:boolean}){
  const result=useMemo(()=>{try{return {projection:projectImpact(data),error:undefined};}catch(e){return {projection:undefined,error:e};}},[data]);
  const projection=result.projection;
  if(!projection)return <QueryState pending={false} error={result.error??new Error("Invalid impact response")}/>;
  const selected=data.targets.find(t=>t.company.id===targetId&&(!pathId||t.pathId===pathId));
  const path=selected?data.paths.find(p=>p.pathId===selected.pathId):undefined;
  const visible=impactVisibility(projection,data.targets,path,true);
  const emphasis=path?projection.pathIds.get(path.pathId):undefined;
  return <div className={compact?"lv2-compact-graph":undefined}><NvlGraphCanvas projection={projection} visible={visible} selection={selected?{kind:"node",id:"company:"+selected.company.id}:null} stale={false} resetVersion={0} mode="impact" emphasisIds={emphasis} compact={compact} onSelect={s=>{if(s.kind!=="node")return;const n=projection.nodes.find(x=>x.id===s.id);const t=data.targets.find(x=>x.company.id===n?.entityId);if(t)onTarget(t.company.id,t.pathId);}} onClear={()=>onTarget("","")}/>
  {!compact&&<div className="rw-hop-grid">{Array.from({length:data.maxHops+1},(_,h)=><div key={h} className="rw-hop"><h3>H{h} {h===0?"· Direct":""}</h3>{data.targets.filter(t=>t.hop===h).map(t=><button className="ov-btn lv2-hop-target" type="button" key={t.company.id+":"+t.pathId} aria-pressed={selected?.pathId===t.pathId} onClick={()=>onTarget(t.company.id,t.pathId)}>{t.company.name}<span>{data.metricType==="PROPAGATED_RISK"?riskBandLabel(t.riskLevel??"UNKNOWN")+" · "+formatScore(t.propagatedRisk):"Transmission "+formatScore(t.transmissionFactor)}</span></button>)}{!data.targets.some(t=>t.hop===h)&&<p>No returned targets</p>}</div>)}</div>}
  {selected&&<div className="lv2-graph-detail"><strong>{selected.company.name} · H{selected.hop}</strong><span>{path?.nodes.map(n=>n.name).join(" → ")??"Path unavailable"}</span><a className="ov-link" href={liveCompanyHref(selected.company.id)}>Company profile</a></div>}</div>;
}
