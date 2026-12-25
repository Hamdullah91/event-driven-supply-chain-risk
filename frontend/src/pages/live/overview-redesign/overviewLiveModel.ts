import type { ImpactAnalysis, ImpactTarget } from "../../../domain/types";
import { projectImpact } from "../../../graph/impactProjection";

export const sortedTargets = (impact: ImpactAnalysis | undefined) => [...(impact?.targets ?? [])].sort((a,b)=>(b.propagatedRisk ?? -1)-(a.propagatedRisk ?? -1)||a.company.id.localeCompare(b.company.id));
export const scoreText = (score: number | undefined) => score === undefined || !Number.isFinite(score) ? "N/A" : score.toFixed(3);
export function impactLink(eventId: string, target?: ImpactTarget) {
  const p = new URLSearchParams({mode:"impact",focusType:"Event",focusId:eventId,eventId,maxHops:"3"});
  if(target){p.set("targetId",target.company.id);p.set("pathId",target.pathId);}
  return "/network?"+p.toString();
}
export function liveProjection(impact: ImpactAnalysis) {
  const projection=projectImpact(impact);
  const direct=new Set(impact.directCompanies?.map(c=>c.id) ?? []);
  const included=new Set<string>();
  const byId=new Map(projection.nodes.map(n=>[n.entityId,n]));
  for(const id of [...direct].sort()) if(included.size<20) included.add(id);
  for(const target of sortedTargets(impact)){
    const path=impact.paths.find(p=>p.pathId===target.pathId);
    if(!path || projection.partialPaths.has(path.pathId))continue;
    const ids=path.nodes.map(n=>n.id);
    if(ids.some(id=>!id || !byId.has(id)))continue;
    const additions=ids.filter((id):id is string=>!!id&&!included.has(id));
    if(included.size+additions.length<=20)additions.forEach(id=>included.add(id));
  }
  return {projection,direct,nodes:projection.nodes.filter(n=>included.has(n.entityId))};
}
