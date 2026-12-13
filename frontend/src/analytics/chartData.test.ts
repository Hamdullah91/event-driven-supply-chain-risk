import { describe, expect, it } from "vitest";
import type { ExposureContribution, ImpactAnalysis, RiskHistory } from "../domain/types";
import { adaptRiskRanking } from "../api/adapters";
import type { RiskRankingDto } from "../api/dtos";
import { parseNetworkUrlState, serializeNetworkUrlState } from "../router/networkState";
import { contributionChartData, historyChartData, hopChartData, riskNumber } from "./chartData";

describe("Phase 4D chart projection",()=>{
  it("keeps true zero distinct from unavailable values and sorts timestamps",()=>{
    const history:RiskHistory={companyId:"b",maxHops:3,count:3,semantics:"EVENT_DERIVED_RECONSTRUCTION",points:[
      {timestamp:"2026-01-02T00:00:00Z",currentRisk:.75,eventId:"e2",riskLevel:"CRITICAL"},
      {timestamp:"2026-01-02T00:30:00+02:00",currentRisk:0,eventId:"e1",riskLevel:"NONE"},
      {timestamp:"2026-01-03T00:00:00Z",currentRisk:NaN,eventId:"e3",riskLevel:"NONE"}
    ]};
    expect(historyChartData(history).map(p=>[p.eventId,p.score])).toEqual([["e1",0],["e2",.75],["e3",null]]);
    expect(riskNumber(null)).toBeNull();expect(riskNumber("0")).toBeNull();
  });
  it("counts canonical representative hops; out of scope is null",()=>{
    const base:ImpactAnalysis={origin:{kind:"Event",id:"e",name:"e"},maxHops:2,metricType:"PROPAGATED_RISK",paths:[],targets:[
      {company:{id:"a",name:"Same",type:"Company"},hop:0,pathId:"a"},
      {company:{id:"b",name:"Same",type:"Company"},hop:2,pathId:"b"}
    ]};
    expect(hopChartData(base).map(row=>row.count)).toEqual([1,0,1,null]);
    expect(()=>hopChartData({...base,targets:[...base.targets,base.targets[0]]})).toThrow(/duplicate/);
    expect(hopChartData({...base,origin:{kind:"Company",id:"a",name:"A"},targets:base.targets.slice(1)}).map(row=>row.count)).toEqual([null,0,1,null]);
  });
  it("preserves alternative contribution paths and distinct canonical Event links",()=>{
    const item={exposureId:"same-path",eventId:"event-one",eventType:"FACILITY_OUTAGE",hop:1,propagatedRisk:.5} as ExposureContribution;
    const rows=contributionChartData([item,{...item,propagatedRisk:0},{...item,eventId:"event-two"}]);
    expect(rows.map(row=>row.score)).toEqual([.5,0,.5]);
    expect(new Set(rows.map(r=>r.key)).size).toBe(3);
    expect(rows.map(row=>row.item.eventId)).toEqual(["event-one","event-one","event-two"]);
  });
  it("keeps ring drilldown scoped to URL max hops and preserves H0",()=>{
    const state=parseNetworkUrlState(new URLSearchParams("mode=impact&focusType=Event&focusId=e&eventId=e&maxHops=3&ring=0"));
    expect(state.ring).toBe(0);expect(serializeNetworkUrlState(state).get("ring")).toBe("0");
    expect(parseNetworkUrlState(new URLSearchParams("mode=impact&maxHops=1&ring=2")).ring).toBeUndefined();
  });
  it("validates complete ranking counts and rejects malformed score or partial pages",()=>{
    const dto:RiskRankingDto={max_hops:3,limit:1,offset:0,population_count:2,total:2,zero_event_count:1,multi_industry_count:0,
      rows:[{company_id:"a",name:"A",industries:[{id:"i",name:"I"}],risk_score:.75,risk_level:"CRITICAL",contributing_event_count:1}],
      matrix:[{industry_id:"i",name:"I",company_count:1,counts:{NONE:0,LOW:0,MEDIUM:0,HIGH:0,CRITICAL:1}},
        {industry_id:null,name:"Unassigned",company_count:1,counts:{NONE:1,LOW:0,MEDIUM:0,HIGH:0,CRITICAL:0}}]};
    const result=adaptRiskRanking(dto);
    expect(result.rows[0].companyId).toBe("a");expect(result.matrix[1].industryId).toBeNull();
    expect(()=>adaptRiskRanking({...dto,rows:[]})).toThrow(/Malformed/);
    expect(()=>adaptRiskRanking({...dto,rows:[{...dto.rows[0],risk_score:NaN}]})).toThrow(/Malformed/);
    expect(()=>adaptRiskRanking({...dto,matrix:[{...dto.matrix[0],company_count:2}]})).toThrow(/Malformed/);
  });
});
