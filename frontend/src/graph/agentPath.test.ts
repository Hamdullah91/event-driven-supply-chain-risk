import {describe,it,expect} from "vitest";
import {validPath,structurePathUrl,parsePathRequest,matchPath,type CanonicalAgentPath} from "./agentPath";
import type {GraphNode,GraphEdge} from "../domain/types";
const path:CanonicalAgentPath={path_id:"P1",nodes:[{id:"b",type:"Company",name:"same"},{id:"a",type:"Company",name:"same"}],edges:[{id:"company:a|SUPPLIES|company:b|r1",type:"SUPPLIES",source:"company:a",target:"company:b",traversal:"REVERSE",availability:"PARTIAL"}],hop_count:1,metric:"STRUCTURE",event_ids:[]};
const nodes:GraphNode[]=path.nodes.map(n=>({id:"company:"+n.id,entityId:n.id,entityType:n.type,label:n.name,metadata:{}}));
const edges:GraphEdge[]=path.edges.map(e=>({id:e.id,type:e.type,sourceId:e.source,targetId:e.target,directed:true,metadata:{}}));
describe("Canonical Agent path requests",()=>{
  it("retains reverse direction and matches only the exact relationship",()=>{
    expect(validPath(path)).toBe(true);
    const url=new URL(structurePathUrl(path)!,"https://example.invalid");
    const request=parsePathRequest(url.searchParams.get("agentPath"));
    expect(matchPath(request,nodes,edges,"b")?.size).toBe(3);
    expect(matchPath(request,nodes,[{...edges[0],id:"parallel"}],"b")).toBeUndefined();
    expect(matchPath(request,nodes,edges,"elsewhere")).toBeUndefined();
  });
  it("rejects contradictory directions and malformed/unbounded URL requests",()=>{
    expect(validPath({...path,edges:[{...path.edges[0],traversal:"FORWARD"}]})).toBe(false);
    for(const raw of ["{}","bad",JSON.stringify({nodes:["a","a"],edges:["x"]}),"x".repeat(8193)])expect(parsePathRequest(raw)).toBeUndefined();
  });
});
