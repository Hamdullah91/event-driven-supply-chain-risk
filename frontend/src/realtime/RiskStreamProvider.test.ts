import { describe, expect, it } from "vitest";
import { parseRiskStreamPayload } from "./riskStreamPayload";

describe("risk stream schema boundary", () => {
  it("accepts the verified handshake and risk.updated contract", () => {
    expect(parseRiskStreamPayload('{"type":"connection.established","message":"Connected"}')).toEqual({ type: "connection.established", message: "Connected" });
    expect(parseRiskStreamPayload('{"type":"risk.updated","event_id":"evt-1","company_id":"nvidia","risk_score":0.72,"risk_level":"HIGH","contributing_event_count":2,"max_hops":3,"trigger_event_type":"FACILITY_OUTAGE","timestamp":"2026-09-25T01:00:00Z"}')).toMatchObject({ type: "risk.updated", event_id: "evt-1", company_id: "nvidia", max_hops: 3 });
  });

  it("rejects unknown and malformed messages rather than mutating state", () => {
    expect(parseRiskStreamPayload('{"type":"event.created","event_id":"evt-1"}')).toBeNull();
    expect(parseRiskStreamPayload('{"type":"risk.updated","company_id":"nvidia"}')).toBeNull();
    expect(parseRiskStreamPayload("not-json")).toBeNull();
  });
});

it("rejects invalid numeric ranges, identities, bands, timestamps and optional fields",()=>{
  const good={type:"risk.updated",company_id:"a",event_id:"e",risk_score:0,risk_level:"NONE",contributing_event_count:0,max_hops:3,timestamp:"2026-12-12T00:00:00Z"};
  expect(parseRiskStreamPayload(JSON.stringify(good))).not.toBeNull();
  for(const bad of [{company_id:" "},{risk_score:-1},{risk_score:1.01},{risk_level:"bogus"},{contributing_event_count:1.5},{contributing_event_count:-1},{timestamp:"invalid"},{event_id:123},{event_id:""},{max_hops:4}])expect(parseRiskStreamPayload(JSON.stringify({...good,...bad}))).toBeNull();
});
