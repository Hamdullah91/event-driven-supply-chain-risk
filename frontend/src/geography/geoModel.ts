export const kinds = ["Company","Facility","Location","Country","Event","Industry"] as const;
export type GeoKind = typeof kinds[number];
export type GeoNode = {
  kind:GeoKind; id:string; name:string; city:string|null; region:string|null;
  coordinate_source:string|null; coordinate_status:"CITY_SOURCE_BACKED"|"MISSING"|"INVALID"|"UNSOURCED_OR_UNTYPED"|"NOT_APPLICABLE";
  latitude:number|null; longitude:number|null; verification_status:string|null;
  source_type:string|null; facility_type:string|null; severity:string|null;
};
export type GeoLink = {
  id:string; type:"OPERATES"|"OPERATES_IN"|"LOCATED_IN"|"OCCURS_AT"|"AFFECTS";
  source_kind:GeoKind; source_id:string; target_kind:GeoKind; target_id:string;
  verification_status:string|null; source:string|null; confidence:number|null;
};
export type GeoSnapshot = {
  nodes:GeoNode[]; links:GeoLink[]; counts:Record<GeoKind,number>;
  coordinate_precision:"CITY_CONTEXT_ONLY"; geographic_risk_aggregation:"UNAVAILABLE";
};
const allowed = new Set([
  "Company|OPERATES|Facility","Company|OPERATES_IN|Industry",
  "Company|LOCATED_IN|Location","Company|LOCATED_IN|Country",
  "Facility|LOCATED_IN|Location","Facility|LOCATED_IN|Country","Location|LOCATED_IN|Country",
  "Event|OCCURS_AT|Facility","Event|OCCURS_AT|Location","Event|OCCURS_AT|Country",
  "Event|AFFECTS|Company","Event|AFFECTS|Facility"
]);
const key=(kind:GeoKind,id:string)=>kind+":"+id;
const isText=(value:unknown):value is string=>typeof value==="string"&&!!value.trim();
const finite=(value:unknown,min:number,max:number):value is number=>typeof value==="number"&&Number.isFinite(value)&&value>=min&&value<=max;
export const hasCityPoint=(node:GeoNode):node is GeoNode & {latitude:number;longitude:number}=>node.kind==="Location"&&node.coordinate_status==="CITY_SOURCE_BACKED"&&isText(node.coordinate_source)&&isText(node.city)&&finite(node.latitude,-90,90)&&finite(node.longitude,-180,180);
export function adaptGeography(dto:GeoSnapshot):GeoSnapshot {
  const fail=()=>{throw new Error("Malformed geographic context. No substitute locations or totals are shown.");};
  if(!dto||!Array.isArray(dto.nodes)||!Array.isArray(dto.links)||!dto.counts||dto.coordinate_precision!=="CITY_CONTEXT_ONLY"||dto.geographic_risk_aggregation!=="UNAVAILABLE") fail();
  if(dto.nodes.length>2000||dto.links.length>10000)fail();
  const refs=new Set<string>(),edgeIds=new Set<string>();
  for(const n of dto.nodes){
    if(!n||!kinds.includes(n.kind)||!isText(n.id)||!isText(n.name)||refs.has(key(n.kind,n.id)))fail();
    if([n.city,n.region,n.coordinate_source,n.verification_status,n.source_type,n.facility_type,n.severity].some(v=>v!==null&&typeof v!=="string"))fail();
    if(n.kind==="Location"){
      if(!["CITY_SOURCE_BACKED","MISSING","INVALID","UNSOURCED_OR_UNTYPED"].includes(n.coordinate_status))fail();
      if(n.coordinate_status==="CITY_SOURCE_BACKED"&&!hasCityPoint(n))fail();
    }else if(n.coordinate_status!=="NOT_APPLICABLE")fail();
    if(!hasCityPoint(n)&&(n.latitude!==null||n.longitude!==null))fail();
    refs.add(key(n.kind,n.id));
  }
  for(const k of kinds)if(dto.counts[k]!==dto.nodes.filter(n=>n.kind===k).length)fail();
  for(const e of dto.links){
    if(!e||!isText(e.id)||edgeIds.has(e.id)||!allowed.has(e.source_kind+"|"+e.type+"|"+e.target_kind)||!refs.has(key(e.source_kind,e.source_id))||!refs.has(key(e.target_kind,e.target_id))||(e.confidence!==null&&!finite(e.confidence,0,1)))fail();
    if([e.verification_status,e.source].some(v=>v!==null&&typeof v!=="string"))fail();
    edgeIds.add(e.id);
  }
  return dto;
}

export type FacilityContext={facility:GeoNode; operators:GeoNode[]; industries:GeoNode[]; locations:GeoNode[]; countries:GeoNode[]; mappableLocations:GeoNode[]; locationLinks:GeoLink[]};
export type OccurrenceContext={event:GeoNode; sites:{node:GeoNode;link:GeoLink;locations:GeoNode[];countries:GeoNode[]}[]; affected:GeoNode[]};
export type GeoModel={
  facilities:FacilityContext[]; events:OccurrenceContext[];
  countries:GeoNode[]; companies:GeoNode[]; industries:GeoNode[]; locations:GeoNode[];
  companyLocations:{company:GeoNode;locations:GeoNode[];countries:GeoNode[]}[];
  locationCountries:Map<string,GeoNode[]>;
  coverage:{locatedFacilities:number;mappableFacilities:number;companiesWithFacilities:number;companiesWithMappableFacilities:number;sourceBackedLocations:number;eventsWithOccurrence:number;eventsWithMappedOccurrence:number};
};
const unique=(nodes:GeoNode[])=>[...new Map(nodes.map(n=>[key(n.kind,n.id),n])).values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
export function buildGeoModel(snapshot:GeoSnapshot):GeoModel {
  const index=new Map(snapshot.nodes.map(n=>[key(n.kind,n.id),n]));
  const outgoing=new Map<string,GeoLink[]>(),incoming=new Map<string,GeoLink[]>();
  for(const link of snapshot.links){
    const a=key(link.source_kind,link.source_id),b=key(link.target_kind,link.target_id);
    outgoing.set(a,[...(outgoing.get(a)??[]),link]);incoming.set(b,[...(incoming.get(b)??[]),link]);
  }
  const out=(n:GeoNode,type:GeoLink["type"]) => (outgoing.get(key(n.kind,n.id))??[]).filter(e=>e.type===type);
  const target=(e:GeoLink)=>index.get(key(e.target_kind,e.target_id))!;
  const source=(e:GeoLink)=>index.get(key(e.source_kind,e.source_id))!;
  const byKind=(k:GeoKind)=>unique(snapshot.nodes.filter(n=>n.kind===k));
  const locations=byKind("Location"),countries=byKind("Country"),companies=byKind("Company"),industries=byKind("Industry");
  const locationCountries=new Map(locations.map(l=>[l.id,unique(out(l,"LOCATED_IN").map(target).filter(n=>n.kind==="Country"))]));
  const associatedCountries=(nodes:GeoNode[])=>unique(nodes.flatMap(n=>n.kind==="Country"?[n]:n.kind==="Location"?locationCountries.get(n.id)??[]:[]));
  const verified=(value:string|null)=>value?.trim().toLowerCase()==="verified";
  const facilities=byKind("Facility").map(facility=>{
    const locationLinks=out(facility,"LOCATED_IN"),associated=unique(locationLinks.map(target));
    const operators=unique((incoming.get(key("Facility",facility.id))??[]).filter(e=>e.type==="OPERATES").map(source));
    const mappableLocations=verified(facility.verification_status)?unique(locationLinks.filter(e=>verified(e.verification_status)).map(target).filter(hasCityPoint)):[];
    return {facility,operators,industries:unique(operators.flatMap(c=>out(c,"OPERATES_IN").map(target))),locations:associated.filter(n=>n.kind==="Location"),countries:associatedCountries(associated),mappableLocations,locationLinks};
  });
  const facilityById=new Map(facilities.map(f=>[f.facility.id,f]));
  const events=byKind("Event").map(event=>({event,
    sites:out(event,"OCCURS_AT").map(link=>{
      const node=target(link);
      return {node,link,locations:node.kind==="Facility"?facilityById.get(node.id)?.mappableLocations??[]:hasCityPoint(node)?[node]:[],
        countries:node.kind==="Facility"?facilityById.get(node.id)?.countries??[]:associatedCountries([node])};
    }),
    affected:unique(out(event,"AFFECTS").map(target))
  }));
  const companyLocations=companies.map(company=>{const associated=unique(out(company,"LOCATED_IN").map(target));return {company,locations:associated.filter(n=>n.kind==="Location"),countries:associatedCountries(associated)};}).filter(row=>row.locations.length||row.countries.length);
  return {facilities,events,countries,companies,industries,locations,companyLocations,locationCountries,
    coverage:{locatedFacilities:facilities.filter(f=>f.locations.length||f.countries.length).length,mappableFacilities:facilities.filter(f=>f.mappableLocations.length).length,
      companiesWithFacilities:new Set(facilities.flatMap(f=>f.operators.map(c=>c.id))).size,companiesWithMappableFacilities:new Set(facilities.filter(f=>f.mappableLocations.length).flatMap(f=>f.operators.map(c=>c.id))).size,
      sourceBackedLocations:locations.filter(hasCityPoint).length,eventsWithOccurrence:events.filter(e=>e.sites.length).length,eventsWithMappedOccurrence:events.filter(e=>e.sites.some(s=>s.locations.length)).length}};
}
export type GeoFilter={company:string;industry:string;country:string};
export const emptyFilter:GeoFilter={company:"ALL",industry:"ALL",country:"ALL"};
export function filterFacilities(model:GeoModel,filter:GeoFilter){
  return model.facilities.filter(f=>(filter.company==="ALL"||f.operators.some(c=>"id:"+c.id===filter.company))&&
    (filter.industry==="ALL"||(filter.industry==="UNKNOWN"?!f.industries.length:f.industries.some(i=>"id:"+i.id===filter.industry)))&&
    (filter.country==="ALL"||(filter.country==="UNKNOWN"?!f.countries.length:f.countries.some(c=>"id:"+c.id===filter.country))));
}
export type CityGroup={location:GeoNode & {latitude:number;longitude:number};facilities:FacilityContext[];events:OccurrenceContext[]};
export function cityGroups(facilities:FacilityContext[],events:OccurrenceContext[],model:GeoModel,country:string,showOccurrences:boolean):CityGroup[]{
  const groups=new Map<string,CityGroup>();
  function group(location:GeoNode){
    if(!hasCityPoint(location))return;
    let result=groups.get(location.id);
    if(!result){result={location,facilities:[],events:[]};groups.set(location.id,result);}
    return result;
  }
  for(const facility of facilities)for(const location of facility.mappableLocations){
    const linked=model.locationCountries.get(location.id)??[];
    if(country!=="ALL"&&(country==="UNKNOWN"?linked.length>0:!linked.some(c=>"id:"+c.id===country)))continue;
    group(location)?.facilities.push(facility);
  }
  if(showOccurrences)for(const event of events)for(const location of unique(event.sites.flatMap(s=>s.locations)))group(location)?.events.push(event);
  return [...groups.values()].sort((a,b)=>a.location.id.localeCompare(b.location.id));
}
export const projectCity=(latitude:number,longitude:number)=>({x:(longitude+180)*2,y:(90-latitude)*2});
