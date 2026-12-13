import {describe,it,expect} from "vitest";
import {adaptGeography,buildGeoModel,cityGroups,emptyFilter,filterFacilities,projectCity,type GeoKind,type GeoNode,type GeoLink,type GeoSnapshot} from "./geoModel";

function node(kind:GeoKind,id:string,extra:Partial<GeoNode>={}):GeoNode{return {kind,id,name:id,city:null,region:null,coordinate_source:null,coordinate_status:kind==="Location"?"MISSING":"NOT_APPLICABLE",latitude:null,longitude:null,verification_status:null,source_type:null,facility_type:null,severity:null,...extra};}
function link(type:GeoLink["type"],a:GeoNode,b:GeoNode,id:string,verified=false):GeoLink{return {id,type,source_kind:a.kind,source_id:a.id,target_kind:b.kind,target_id:b.id,verification_status:verified?"verified":null,source:null,confidence:null};}
function fixture():GeoSnapshot{
  const a=node("Company","a"), b=node("Company","b"), industry=node("Industry","i"),country=node("Country","k");
  const f=node("Facility","f",{verification_status:"verified"}),g=node("Facility","g",{verification_status:"verified"}),h=node("Facility","h",{verification_status:"verified"}),u=node("Facility","unverified");
  const l=node("Location","l",{city:"City",coordinate_source:"fixture",coordinate_status:"CITY_SOURCE_BACKED",latitude:0,longitude:0}), missing=node("Location","missing");
  const e=node("Event","e"),x=node("Event","x"),y=node("Event","y");
  const nodes=[a,b,industry,country,f,g,h,u,l,missing,e,x,y];
  const links=[link("OPERATES",a,f,"af"),link("OPERATES",a,g,"ag"),link("OPERATES",b,h,"bh"),link("OPERATES_IN",a,industry,"ai"),link("LOCATED_IN",f,l,"fl",true),link("LOCATED_IN",g,l,"gl",true),link("LOCATED_IN",h,missing,"hm",true),link("LOCATED_IN",u,l,"ul",true),link("LOCATED_IN",l,country,"lk"),link("OCCURS_AT",e,f,"ef"),link("AFFECTS",x,a,"xa"),link("OCCURS_AT",y,country,"yk")];
  return {nodes,links,counts:{Company:2,Industry:1,Country:1,Facility:4,Location:2,Event:3},coordinate_precision:"CITY_CONTEXT_ONLY",geographic_risk_aggregation:"UNAVAILABLE"};
}
describe("Geography source and association policy",()=>{
  it("keeps exact city group coordinates and distinguishes missing and unverified facilities",()=>{
    const model=buildGeoModel(adaptGeography(fixture()));
    expect(model.coverage).toEqual({locatedFacilities:4,mappableFacilities:2,companiesWithFacilities:2,companiesWithMappableFacilities:1,sourceBackedLocations:1,eventsWithOccurrence:2,eventsWithMappedOccurrence:1});
    const groups=cityGroups(model.facilities,model.events,model,"ALL",true);
    expect(groups).toHaveLength(1);expect(groups[0].facilities.map(f=>f.facility.id)).toEqual(["f","g"]);
    expect(groups[0].events.map(e=>e.event.id)).toEqual(["e"]);
    expect(projectCity(0,0)).toEqual({x:360,y:180});
    expect(model.events.find(e=>e.event.id==="x")?.sites).toEqual([]);
    expect(model.events.find(e=>e.event.id==="y")?.sites[0].locations).toEqual([]);
  });
  it("filters by actual operator, industry and country, not inferred proximity",()=>{
    const model=buildGeoModel(fixture());
    expect(filterFacilities(model,{...emptyFilter,company:"id:a",industry:"id:i",country:"id:k"}).map(f=>f.facility.id)).toEqual(["f","g"]);
    expect(filterFacilities(model,{...emptyFilter,country:"UNKNOWN"}).map(f=>f.facility.id)).toEqual(["h"]);
    expect(cityGroups([],model.events,model,"UNKNOWN",true)).toHaveLength(1);
    expect(cityGroups([],model.events,model,"UNKNOWN",false)).toHaveLength(0);
  });
  it("rejects malformed coordinates, unknown endpoints and incorrect coverage",()=>{
    const good=fixture();
    expect(()=>adaptGeography({...good,counts:{...good.counts,Facility:3}})).toThrow(/Malformed/);
    expect(()=>adaptGeography({...good,nodes:good.nodes.map(n=>n.id==="l"?{...n,latitude:91}:n)})).toThrow(/Malformed/);
    expect(()=>adaptGeography({...good,nodes:good.nodes.map(n=>n.id==="f"?{...n,latitude:0,longitude:0}:n)})).toThrow(/Malformed/);
    expect(()=>adaptGeography({...good,links:[...good.links,{...good.links[0],id:"bad",target_id:"absent"}]})).toThrow(/Malformed/);
  });
  it("never substitutes a facility city when the link lacks verified status",()=>{
    const dto=fixture();dto.links.find(e=>e.id==="fl")!.verification_status=null;
    const model=buildGeoModel(dto);
    expect(model.coverage.mappableFacilities).toBe(1);
    expect(model.events.find(e=>e.event.id==="e")?.sites[0].locations).toEqual([]);
  });
});
