import { describe, expect, it } from "vitest";
import type { ImpactAnalysis, ImpactPathEdge } from "../domain/types";
import { projectImpact, impactVisibility, replayHighlight } from "./impactProjection";
import { edgeRendererId, nodeRendererId } from "./structureProjection";

const edge = (id: string, a: string, b: string): ImpactPathEdge => ({id,sourceCompanyId:a,targetCompanyId:b,dependencyWeight:.8,weightSource:"relationship",evidence:{availability:"PARTIAL"}});
function fixture(): ImpactAnalysis {
  const paths = [
    { pathId:"p0", nodes:[{id:"a",name:"A"}], edges:[], trace:{hop:0,propagatedRisk:.75}},
    { pathId:"p1", nodes:[{id:"a",name:"A"},{id:"b",name:"B"}], edges:[edge("ab","a","b")], trace:{hop:1,propagatedRisk:.6}},
    { pathId:"p3", nodes:[{id:"a",name:"A"},{id:"b",name:"B"},{id:"c",name:"C"},{id:"d",name:"D"}], edges:[edge("ab","a","b"),edge("bc","b","c"),edge("cd","c","d")], trace:{hop:3,propagatedRisk:.2}},
  ];
  return {origin:{kind:"Event",id:"e",name:"Test"},maxHops:3,metricType:"PROPAGATED_RISK",directCompanies:[{id:"a",name:"A",type:"Company"},{id:"second",name:"Second",type:"Company"}],paths,
    targets: paths.map((path,i) => ({company:{id:path.nodes.at(-1)!.id,name:path.nodes.at(-1)!.name,type:"Company"},hop:path.trace.hop,propagatedRisk:path.trace.propagatedRisk,pathId:path.pathId,riskLevel:i === 0 ? "CRITICAL" : "LOW"}))};
}
describe("Impact projection", () => {
  it("uses stable radial positions and preserves exact directed edges and all direct origins", () => {
    const input=fixture(), a=projectImpact(input), b=projectImpact({...input,targets:[...input.targets].reverse(),paths:[...input.paths].reverse()});
    expect(a.positions).toEqual(b.positions);
    expect(a.nodes).toHaveLength(5);
    expect(a.edges.map(e=>e.id)).toEqual(["ab","bc","cd"]);
    expect(a.edges[0]).toMatchObject({sourceId:"company:a",targetId:"company:b"});
    expect(a.hops.get("company:second")).toBe(0);
    expect(a.hops.get("company:c")).toBe(2);
    expect(Math.hypot(a.positions[nodeRendererId("company:d")].x,a.positions[nodeRendererId("company:d")].y)).toBeCloseTo(a.rings.find(r=>r.hop===3)!.radius);
  });
  it("does not fabricate edges for absent or conflicting canonical references", () => {
    const input=fixture(); input.paths[2].edges=undefined;
    const p=projectImpact(input);
    expect(p.edges.map(e=>e.id)).toEqual(["ab"]);
    expect(p.partialPaths.has("p3")).toBe(true);
    input.paths[1].edges=[edge("invalid","b","a")];
    expect(projectImpact(input).edges).toHaveLength(0);
  });
  it("keeps direct origins and explicitly reveals required selected intermediates", () => {
    const input=fixture(), p=projectImpact(input), target=input.targets[2];
    const filtered=impactVisibility(p,[target],undefined);
    expect(filtered.nodes.map(n=>n.entityId)).toEqual(["a","d","second"]);
    expect(filtered.edges).toHaveLength(0);
    const selected=impactVisibility(p,[target],input.paths[2]);
    expect(selected.ids.has(edgeRendererId("bc"))).toBe(true);
    expect(selected.ids.has(nodeRendererId("company:c"))).toBe(true);
    expect(replayHighlight(p,1).has(edgeRendererId("ab"))).toBe(true);
    expect(replayHighlight(p,1).has(edgeRendererId("bc"))).toBe(false);
  });
  it("does not turn unknown risk into another metric or accept duplicate targets", () => {
    const input=fixture(); input.targets[0].propagatedRisk=0;
    const p=projectImpact(input);
    expect(p.elements.find(e=>e.data.id===nodeRendererId("company:a"))?.data.metric).toBe(0);
    expect(()=>projectImpact({...input,targets:[...input.targets,input.targets[0]]})).toThrow(/duplicate/);
  });
});
