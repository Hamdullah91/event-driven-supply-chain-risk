import type {EntityRef,GraphEdge,GraphNode} from "../domain/types";
import {edgeRendererId,nodeRendererId} from "./structureProjection";
export type CanonicalAgentEdge={id:string;type:string;source:string;target:string;traversal:"FORWARD"|"REVERSE";availability:string;source_name?:string|null;source_url?:string|null;source_date?:string|null;source_document?:string|null;excerpt?:string|null;confidence?:number|null;dependency_weight?:number|null;weight_source?:string};
export type CanonicalAgentPath={path_id:string;nodes:EntityRef[];edges:CanonicalAgentEdge[];hop_count:number;metric:"STRUCTURE"|"TRANSMISSION_FACTOR";metric_value?:number|null;event_ids:string[]};
export type PathRequest={nodes:string[];edges:string[]};
const kinds=new Set(["Company","Facility","Product","Material","Technology","Industry","Location","Country","Event"]);
const nonblank=(v:unknown):v is string=>typeof v==="string"&&v.length>0&&v.length<=1024&&v.trim()===v;
export function validEntity(v:unknown):v is EntityRef{
  if(!v||typeof v!=="object")return false;
  const e=v as EntityRef;return nonblank(e.id)&&nonblank(e.name)&&kinds.has(e.type);
}
export const graphId=(e:EntityRef)=>e.type.toLowerCase()+":"+e.id;
function validEdge(e:CanonicalAgentEdge):boolean{
  return !!e&&nonblank(e.id)&&nonblank(e.type)&&nonblank(e.source)&&nonblank(e.target)&&["FORWARD","REVERSE"].includes(e.traversal)&&["AVAILABLE","PARTIAL","UNAVAILABLE"].includes(e.availability)
    &&[e.source_name,e.source_url,e.source_date,e.source_document,e.excerpt,e.weight_source].every(v=>v==null||typeof v==="string")
    &&[e.confidence,e.dependency_weight].every(v=>v==null||(typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1));
}
export function validEventAssociations(value:unknown,eventId:string):NonNullable<import("../domain/types").SupplyChainEvent["graphAssociations"]>{
  if(!Array.isArray(value)||value.length>200)throw new Error("Malformed Event association response");
  const ids=new Set<string>();
  for(const a of value){
    if(!a||!validEntity(a.entity)||!["AFFECTS","OCCURS_AT"].includes(a.linkage)||!validEdge(a.evidence)||a.evidence.traversal!=="FORWARD"||a.evidence.source!=="event:"+eventId||a.evidence.target!==graphId(a.entity)||a.evidence.type!==a.linkage||a.relationship_id!==a.evidence.id||!a.relationship_id.startsWith(a.evidence.source+"|"+a.linkage+"|"+a.evidence.target+"|")||ids.has(a.relationship_id))throw new Error("Malformed Event association response");
    ids.add(a.relationship_id);
  }
  return value;
}
export function validPath(v:unknown):v is CanonicalAgentPath{
  if(!v||typeof v!=="object")return false;
  const p=v as CanonicalAgentPath;
  if(!nonblank(p.path_id)||!Number.isInteger(p.hop_count)||p.hop_count<1||p.hop_count>3||!Array.isArray(p.nodes)||p.nodes.length!==p.hop_count+1||!p.nodes.every(validEntity)||!Array.isArray(p.edges)||p.edges.length!==p.hop_count||!["STRUCTURE","TRANSMISSION_FACTOR"].includes(p.metric)||!Array.isArray(p.event_ids)||!p.event_ids.every(nonblank))return false;
  if(p.metric_value!=null&&(typeof p.metric_value!=="number"||!Number.isFinite(p.metric_value)||p.metric_value<0||p.metric_value>1))return false;
  const nodes=p.nodes.map(graphId);
  if(new Set(nodes).size!==nodes.length)return false;
  return p.edges.every((e,i)=>validEdge(e)&&e.source===nodes[e.traversal==="FORWARD"?i:i+1]&&e.target===nodes[e.traversal==="FORWARD"?i+1:i]&&e.id.startsWith(e.source+"|"+e.type+"|"+e.target+"|"))&&new Set(p.edges.map(e=>e.id)).size===p.edges.length;
}
export function parsePathRequest(raw:string|null):PathRequest|undefined{
  if(!raw||raw.length>8192)return;
  try{const p=JSON.parse(raw) as PathRequest;if(!p||!Array.isArray(p.nodes)||!Array.isArray(p.edges)||p.edges.length<1||p.edges.length>3||p.nodes.length!==p.edges.length+1||!p.nodes.every(nonblank)||!p.edges.every(nonblank)||new Set(p.nodes).size!==p.nodes.length||new Set(p.edges).size!==p.edges.length)return;return p;}catch{return;}
}
export function structurePathUrl(path:CanonicalAgentPath):string|undefined{
  if(!validPath(path))return;
  const focus=path.nodes.find(n=>n.type==="Company");if(!focus)return;
  const request=JSON.stringify({nodes:path.nodes.map(graphId),edges:path.edges.map(e=>e.id)});
  if(!parsePathRequest(request))return;
  return "/network?"+new URLSearchParams({mode:"structure",focusType:"Company",focusId:focus.id,depth:String(path.hop_count),agentPath:request});
}
export function matchPath(request:PathRequest|undefined,nodes:GraphNode[],edges:GraphEdge[],focusId:string|undefined):Set<string>|undefined{
  if(!request||!focusId||!request.nodes.includes("company:"+focusId))return;
  if(!request.nodes.every(id=>nodes.some(n=>n.id===id)))return;
  if(!request.edges.every((id,i)=>edges.some(e=>e.id===id&&((e.sourceId===request.nodes[i]&&e.targetId===request.nodes[i+1])||(e.targetId===request.nodes[i]&&e.sourceId===request.nodes[i+1])))))return;
  return new Set([...request.nodes.map(nodeRendererId),...request.edges.map(edgeRendererId)]);
}
