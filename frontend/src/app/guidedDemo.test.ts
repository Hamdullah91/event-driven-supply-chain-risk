import { describe, expect, it } from "vitest";
import { guidedSteps, verifyGuidedScenario } from "./guidedDemo";
import type { ImpactAnalysis, SupplyChainEvent } from "../domain/types";
const event: SupplyChainEvent = { eventId:"e/1",eventType:"FACILITY_OUTAGE",timestamp:"",severity:"high",source:"Stored source",affectedEntities:[],evidence:{availability:"PARTIAL"} };
const source = { id:"tsmc", name:"TSMC", type:"Company" as const }, target = { id:"nvidia", name:"NVIDIA", type:"Company" as const };
const impact: ImpactAnalysis = { origin:{kind:"Event",id:event.eventId,name:"Facility outage"},maxHops:3,metricType:"PROPAGATED_RISK",targets:[{company:source,hop:0,pathId:"origin",propagatedRisk:.75},{company:target,hop:1,pathId:"path &1",propagatedRisk:.75}],paths:[{pathId:"path &1",nodes:[source,target],trace:{hop:1}}] };
describe("guided demo",()=>{
  it("uses exact verified IDs and existing URL contracts",()=>{
    const scenario=verifyGuidedScenario(event,impact,"tsmc","nvidia",false)!;
    expect(scenario).toBeDefined();
    const steps=guidedSteps(scenario);
    expect(steps.map(s=>s.label)).toEqual(["Events","Blast Radius","Risk Analysis","Intelligence"]);
    expect(steps[0].url).toBe("/events/e%2F1");
    const params=new URLSearchParams(steps[1].url.split("?")[1]);
    expect(params.get("targetId")).toBe("nvidia"); expect(params.get("pathId")).toBe("path &1"); expect(params.get("maxHops")).toBe("3");
    expect(steps[2].url).toContain("companyId=nvidia");
    expect(scenario.question).toBe("What supply chain dependencies connect NVIDIA and TSMC?");
  });
  it("rejects mismatched, zero, and controlled data for the stored-event tour",()=>{
    expect(verifyGuidedScenario(event,{...impact,origin:{...impact.origin,id:"other"}},"tsmc","nvidia",false)).toBeUndefined();
    expect(verifyGuidedScenario(event,{...impact,targets:[impact.targets[0],{...impact.targets[1],propagatedRisk:0}]},"tsmc","nvidia",false)).toBeUndefined();
    expect(verifyGuidedScenario({...event,source:"TEST Phase 4G controlled input"},impact,"tsmc","nvidia",false)).toBeUndefined();
    expect(verifyGuidedScenario(event,impact,"tsmc","nvidia",true)).toBeUndefined();
  });
  it("offers a separate controlled three-hop tour without a provider-dependent step",()=>{
    const a={...source,id:"p4g-a",name:"TEST A"}, b={...source,id:"p4g-b",name:"TEST B"}, c={...source,id:"p4g-c",name:"TEST C"}, d={...target,id:"p4g-d",name:"TEST D"};
    const analysis:ImpactAnalysis={...impact,targets:[{...impact.targets[0],company:a},{...impact.targets[1],company:d,hop:3,propagatedRisk:.147}],paths:[{pathId:"path &1",nodes:[a,b,c,d],trace:{hop:3}}]};
    const scenario=verifyGuidedScenario({...event,source:"TEST Phase 4G controlled input"},analysis,a.id,d.id,true)!;
    expect(scenario).toBeDefined(); expect(guidedSteps(scenario)).toHaveLength(3);
  });
});
