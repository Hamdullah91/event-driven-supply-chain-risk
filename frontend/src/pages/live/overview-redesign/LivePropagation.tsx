import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { ImpactAnalysis, ImpactTarget } from "../../../domain/types";
import { impactLink, liveProjection, scoreText, sortedTargets } from "./overviewLiveModel";
import { useUiStore } from "../../../state/uiStore";

export function LivePropagation({impact,targetId,onSelect}:{impact:ImpactAnalysis;targetId:string|null;onSelect:(target:ImpactTarget)=>void}){
  const inspect=useUiStore(s=>s.setInspectorRef);
  const model=useMemo(()=>{try{return liveProjection(impact);}catch{return undefined;}},[impact]);
  const targets=sortedTargets(impact);
  const selected=targetId===null?targets[0]:targets.find(t=>t.company.id===targetId);
  const path=selected?impact.paths.find(p=>p.pathId===selected.pathId):undefined;
  const complete=Boolean(model&&path&&!model.projection.partialPaths.has(path.pathId));
  const selectedIds=new Set(complete?path?.nodes.map(n=>n.id):[]);
  const selectNode=(id:string,name:string)=>{const target=targets.find(t=>t.company.id===id);if(target)onSelect(target);else inspect({kind:"entity",entityType:"Company",id,name});};
  return <>
    {!model?<p role="alert">Graph projection unavailable. Exact returned targets remain listed below.</p>:<>
      <p className="redesign-panel-note">Showing {model.nodes.length} of {model.projection.nodes.length} returned graph companies · {model.direct.size} canonical direct associations · {targets.length} modeled targets.</p>
      <div className="redesign-hop-grid" aria-label="Companies by hop">{([0,1,2,3] as const).map(hop=><div key={hop}><h3>H{hop}<small>{hop===0?"Direct / origin":"Potential"}</small></h3>
        {model.nodes.filter(n=>model.projection.hops.get(n.id)===hop).length?model.nodes.filter(n=>model.projection.hops.get(n.id)===hop).map(node=>{const target=targets.find(t=>t.company.id===node.entityId);return <button type="button" key={node.id} onClick={()=>selectNode(node.entityId,node.label)} aria-pressed={selected?.company.id===node.entityId} className={"redesign-hop-node"+(selectedIds.has(node.entityId)?" redesign-path-member":"")}><span>{node.label}</span><small>{model.direct.has(node.entityId)?"Direct association · ":""}{target?"Score "+scoreText(target.propagatedRisk)+" · H"+target.hop:"No modeled target score"}</small></button>;}):<p>{targets.some(t=>t.hop===hop)?"No validated path shown":"No returned targets shown"}</p>}
      </div>)}</div>
    </>}
    <div className="redesign-path-evidence" role="region" aria-label="Selected live path"><h3>Selected path {selected?"· "+selected.company.name:""}</h3>
      {!selected?<p>{targetId?"Selected target unavailable; select another explicitly.":"No modeled targets returned."}</p>:<>
        {complete&&path?<ol className="redesign-path-sequence" aria-label="Directed supply path">{path.nodes.map((node,index)=><li key={node.id}>{index>0&&<span className="redesign-path-arrow" data-edge-id={path.edges?.[index-1]?.id}><span aria-hidden="true">→</span><small>SUPPLIES</small></span>}<button type="button" className="redesign-path-step" onClick={()=>selectNode(node.id!,node.name)} aria-pressed={node.id===selected.company.id}><small>Path position {index}</small>{node.name}</button></li>)}</ol>:<p>Partial or unavailable path evidence. No directed edges inferred. {path?.nodes.map(n=>n.name).join(" / ")}</p>}
        <p className="redesign-panel-note">Event risk {scoreText(selected.propagatedRisk)} · H{selected.hop} · {selected.riskLevel??"Band unavailable"}</p>
        <button className="redesign-explain" type="button" onClick={()=>onSelect(selected)}>Inspect exact evidence</button>{" "}<Link to={impactLink(impact.origin.id,selected)}>Open exact target in Network</Link>
      </>}
    </div>
    <Link to={impactLink(impact.origin.id)}>Open full Network</Link>
  </>;
}
