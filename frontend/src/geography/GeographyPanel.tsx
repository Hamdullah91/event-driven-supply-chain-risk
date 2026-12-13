import { Component,lazy,Suspense,useEffect,useMemo,useState,type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Panel } from "../components/ui/Panel";
import { Button } from "../components/ui/Button";
import { useGeography } from "../query/hooks";
import { useUiStore } from "../state/uiStore";
import { buildGeoModel,cityGroups,emptyFilter,filterFacilities,hasCityPoint,type GeoNode,type FacilityContext,type GeoFilter } from "./geoModel";
import "./geography.css";
const MapSurface=lazy(()=>import("./GeoMap"));
const names=(nodes:GeoNode[])=>nodes.map(n=>n.name+" ("+n.id+")").join("; ")||"Not returned";
class MapBoundary extends Component<{children:ReactNode},{failed:boolean}>{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<p role="alert">Map renderer unavailable. All geographic context remains available in the tables.</p>:this.props.children;}
}
export default function GeographyPanel({companyId}:{companyId?:string}){
  const query=useGeography();
  const model=useMemo(()=>query.data?buildGeoModel(query.data):undefined,[query.data]);
  const [filter,setFilter]=useState<GeoFilter>(emptyFilter);
  const [showOccurrences,setShowOccurrences]=useState(true);
  const [city,setCity]=useState<string>();
  const inspector=useUiStore(s=>s.inspectorRef);
  const visible=useMemo(()=>model?filterFacilities(model,filter):[],[model,filter]);
  const groups=useMemo(()=>model?cityGroups(visible,model.events,model,filter.country,showOccurrences):[],[model,visible,filter.country,showOccurrences]);
  const selected=groups.find(g=>g.location.id===city);
  useEffect(()=>{
    if(!model||query.isError||query.isFetching)return;
    const ref=useUiStore.getState().inspectorRef;
    if(ref?.context?.geography&&ref.entityType==="Facility"&&!visible.some(f=>f.facility.id===ref.id))useUiStore.getState().clearSelection();
  },[model,visible,query.isError,query.isFetching]);
  function inspect(f:FacilityContext){useUiStore.setState({inspectorRef:{kind:"entity",id:f.facility.id,name:f.facility.name,entityType:"Facility",context:{geography:true}},highlightedPathId:null,selectedGraphObjectId:null});}
  function selectCity(id:string){setCity(id);}
  function change(next:Partial<GeoFilter>){setFilter(current=>({...current,...next}));setCity(undefined);}
  return <Panel title="Geographic intelligence" eyebrow="Secondary geographic lens" description="Facility associations at source-backed city coordinates, not precise facility sites, headquarters or physical risk." action={<Button variant="ghost" disabled={query.isFetching} onClick={()=>void query.refetch()}>Refresh geography</Button>}>
    {query.isPending?<p role="status">Loading geographic associations…</p>:query.isError?<p role="alert">Geographic context unavailable: {query.error.message}. No substitute map data.</p>:!model||!query.data?<p role="alert">Geographic context unavailable.</p>:<>
      <p className="geo-caption">{query.isFetching?"Refreshing — previous returned context shown. ":query.isStale?"Cached context — refresh for the current graph. ":"Returned graph context. "}{new Date(query.dataUpdatedAt).toLocaleString()}</p>
      <div className="geo-coverage" aria-label="Geographic coverage" data-testid="geo-coverage">
        <div><strong>{model.coverage.mappableFacilities}/{model.facilities.length}</strong><span>Facilities with mappable city context</span></div>
        <div><strong>{model.coverage.sourceBackedLocations}/{model.locations.length}</strong><span>Locations with source-backed city coordinates</span></div>
        <div><strong>{model.coverage.companiesWithFacilities}/{model.companies.length}</strong><span>Companies with recorded facilities</span></div>
        <div><strong>{model.coverage.eventsWithOccurrence}/{model.events.length}</strong><span>Events with explicit occurrence association</span></div>
      </div>
      <p className="geo-caption">{model.coverage.locatedFacilities} facilities with any Location/Country association; {model.coverage.companiesWithMappableFacilities} companies have mappable facility context; {model.coverage.eventsWithMappedOccurrence} Events have city-level occurrence context. Coverage denominators are full returned populations, not filtered pages. Precise facility coordinates unavailable. No verified headquarters coordinate contract.</p>
      <div className="geo-controls" role="group" aria-label="Geographic filters">
        <label>Facility operator<select aria-label="Geography company" value={filter.company} onChange={e=>change({company:e.target.value})}><option value="ALL">All companies</option>{model.companies.map(c=><option key={c.id} value={"id:"+c.id}>{c.name}</option>)}</select></label>
        <label>Operator industry<select aria-label="Geography industry" value={filter.industry} onChange={e=>change({industry:e.target.value})}><option value="ALL">All industries</option><option value="UNKNOWN">Unassigned / unknown</option>{model.industries.map(i=><option key={i.id} value={"id:"+i.id}>{i.name}</option>)}</select></label>
        <label>Facility country<select aria-label="Geography country" value={filter.country} onChange={e=>change({country:e.target.value})}><option value="ALL">All countries</option><option value="UNKNOWN">Unassigned / unknown</option>{model.countries.map(c=><option key={c.id} value={"id:"+c.id}>{c.name}</option>)}</select></label>
        {companyId&&model.companies.some(c=>c.id===companyId)&&<button type="button" onClick={()=>change({company:"id:"+companyId})}>Use selected company</button>}
        <button type="button" onClick={()=>{setFilter(emptyFilter);setCity(undefined);}}>Clear geographic filters</button>
        <label className="geo-check"><input type="checkbox" checked={showOccurrences} onChange={e=>setShowOccurrences(e.target.checked)}/>Show global Event occurrence markers</label>
      </div>
      <p data-testid="geo-filter-count" className="geo-caption">{visible.length} / {model.facilities.length} returned facilities · {groups.length} city marker groups. Event occurrence markers and table cover the whole graph independently of facility filters.</p>
      {!visible.length&&<p role="status">No facilities match the current filters. No other operator is substituted.</p>}
      <MapBoundary><Suspense fallback={<p role="status">Loading offline map…</p>}><MapSurface groups={groups} selected={selected?.location.id} onSelect={selectCity}/></Suspense></MapBoundary>
      {selected&&<section className="geo-selected" aria-label="Selected city context"><h3>{selected.location.name} · {selected.location.id}</h3><p>{selected.location.latitude.toFixed(4)}, {selected.location.longitude.toFixed(4)} · {selected.location.coordinate_source} · approximate city coordinates</p><p>{names(model.locationCountries.get(selected.location.id)??[])} · {selected.facilities.length} matching facilities</p>
        {selected.facilities.map(f=><button type="button" key={f.facility.id} onClick={()=>inspect(f)}>Inspect {f.facility.name}</button>)}
        {selected.events.map(e=><Link key={e.event.id} to={"/events/"+encodeURIComponent(e.event.id)}>Open Event {e.event.id}</Link>)}
      </section>}
      <h3 className="geo-heading">Facility context — includes unmapped facilities</h3>
      <div className="geo-table-scroll" tabIndex={0} role="region" aria-label="Facility geographic context scroll area"><table className="geo-table" aria-label="Facility geographic context"><thead><tr><th>Facility / ID</th><th>Operators / industries</th><th>Location / country</th><th>Coordinate status / evidence</th><th>Actions</th></tr></thead><tbody>
        {visible.map(f=><tr key={f.facility.id} data-facility-id={f.facility.id}><td>{f.facility.name}<small>{f.facility.id}</small></td><td>{names(f.operators)}<small>{names(f.industries)}</small></td><td>{names(f.locations)}<small>{names(f.countries)}</small></td><td>{f.mappableLocations.length?"Source-backed city context":"Not mappable — no verified sourced city association"}<small>Recorded facility verification: {f.facility.verification_status??"Not available"} · {f.facility.source_type??"Source unavailable"}</small></td><td>
          <button type="button" aria-pressed={inspector?.entityType==="Facility"&&inspector.id===f.facility.id} onClick={()=>inspect(f)}>Inspect facility</button>
          {f.mappableLocations.filter(l=>groups.some(g=>g.location.id===l.id)).map(l=><button type="button" key={l.id} onClick={()=>selectCity(l.id)}>Select {l.name} on map</button>)}
          {f.operators.map(c=><Link key={c.id} to={"/companies/"+encodeURIComponent(c.id)}>Profile · {c.name}</Link>)}
        </td></tr>)}
      </tbody></table></div>
      <h3 className="geo-heading">Country and location associations</h3>
      <p className="geo-caption">Country counts are distinct recorded facilities, not risk exposure. A facility associated with more than one country counts once in each. Missing country relationships remain unassigned. Full population, not filtered.</p>
      <div className="geo-table-scroll" tabIndex={0} role="region" aria-label="Country facility context scroll area"><table className="geo-table" aria-label="Country facility context"><thead><tr><th>Country</th><th>Location records</th><th>Associated facilities</th></tr></thead><tbody>
        {model.countries.map(c=><tr key={c.id}><td>{c.name}<small>{c.id}</small></td><td>{model.locations.filter(l=>model.locationCountries.get(l.id)?.some(n=>n.id===c.id)).length}</td><td>{model.facilities.filter(f=>f.countries.some(n=>n.id===c.id)).length}</td></tr>)}
        <tr><td>Unassigned country</td><td>{model.locations.filter(l=>!(model.locationCountries.get(l.id)?.length)).length}</td><td>{model.facilities.filter(f=>!f.countries.length).length}</td></tr>
      </tbody></table></div>
      <div className="geo-table-scroll" tabIndex={0} role="region" aria-label="Location coordinate coverage scroll area"><table className="geo-table" aria-label="Location coordinate coverage"><thead><tr><th>Location</th><th>Country</th><th>Coordinate pair</th><th>Source / status</th></tr></thead><tbody>
        {model.locations.map(l=><tr key={l.id} data-location-id={l.id}><td>{l.name}<small>{l.id} · {l.region??"Region unavailable"}</small></td><td>{names(model.locationCountries.get(l.id)??[])}</td><td>{hasCityPoint(l)?l.latitude+", "+l.longitude:"Not available"}</td><td>{l.coordinate_source??"Source unavailable"}<small>{l.coordinate_status}</small></td></tr>)}
      </tbody></table></div>
      <h3 className="geo-heading">Company location associations (purpose unspecified)</h3>
      <p className="geo-caption">These are direct Company LOCATED_IN relationships, not inferred headquarters or facility sites. {model.companyLocations.length}/{model.companies.length} companies with direct associations.</p>
      {!!model.companyLocations.length&&<div className="geo-table-scroll" tabIndex={0} role="region" aria-label="Direct Company geography scroll area"><table className="geo-table" aria-label="Direct Company geography"><thead><tr><th>Company</th><th>Location</th><th>Country</th></tr></thead><tbody>{model.companyLocations.map(c=><tr key={c.company.id}><td><Link to={"/companies/"+encodeURIComponent(c.company.id)}>{c.company.name}</Link></td><td>{names(c.locations)}</td><td>{names(c.countries)}</td></tr>)}</tbody></table></div>}
      <h3 className="geo-heading">Event occurrence context — all returned Events</h3>
      <p className="geo-caption">Only explicit OCCURS_AT relationships establish graph occurrence context; AFFECTS is not an occurrence location. Resolution confidence is not independent location verification or risk severity.</p>
      <div className="geo-table-scroll" tabIndex={0} role="region" aria-label="Event occurrence geography scroll area"><table className="geo-table" aria-label="Event occurrence geography"><thead><tr><th>Event / ID</th><th>Occurrence association</th><th>Affected entities (not location)</th><th>Action</th></tr></thead><tbody>{model.events.map(e=><tr key={e.event.id} data-geo-event-id={e.event.id}><td>{e.event.name}<small>{e.event.id} · {e.event.severity??"Unknown severity"}</small></td><td>{!e.sites.length?"Occurrence location not returned":e.sites.map(s=><div key={s.link.id}>{s.node.kind}: {s.node.name} ({s.node.id})<small>City context: {names(s.locations)} · country: {names(s.countries)} · link confidence: {s.link.confidence??"Not available"} · source: {s.link.source??"Not available"} · verification: {s.link.verification_status??"Not available"}</small></div>)}</td><td>{names(e.affected)}</td><td><Link to={"/events/"+encodeURIComponent(e.event.id)}>Open Event</Link></td></tr>)}</tbody></table></div>
      <p role="status" className="geo-limitation">Country risk aggregation / geographic heatmap unavailable: no approved geographic risk attribution metric. Counts above are geographic associations only. No physical-proximity risk inference.</p>
    </>}
  </Panel>;
}
