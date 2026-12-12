import { useMemo, type MouseEvent } from "react";
import { useUiStore } from "../state/uiStore";
import { Link } from "react-router-dom";
import { useGeography } from "../query/hooks";
import { buildGeoModel,hasCityPoint } from "./geoModel";
export function FacilityGeographyDetails({facilityId}:{facilityId:string}){
  const query=useGeography();
  // Explicit navigation closes only the geographic reference being left.
  // A fast Back can occur before a passive route reconciliation effect runs.
  function leaveGeography(event:MouseEvent<HTMLAnchorElement>){
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const current=useUiStore.getState();
    if(current.inspectorRef?.context?.geography&&current.inspectorRef.entityType==="Facility"&&current.inspectorRef.id===facilityId)current.clearSelection();
  }
  const row=useMemo(()=>query.data?buildGeoModel(query.data).facilities.find(f=>f.facility.id===facilityId):undefined,[query.data,facilityId]);
  return <section className="inspector-section" aria-label="Facility geographic context"><span className="inspector-section-label">GEOGRAPHIC CONTEXT</span>
    {query.isPending?<p>Loading facility context…</p>:query.isError||!row?<p role="alert">Exact Facility context unavailable. No substitute site.</p>:<>
      <div className="inspector-field-list"><div className="inspector-field"><span>Facility type</span><strong>{row.facility.facility_type??"Not available"}</strong></div>
      <div className="inspector-field"><span>Recorded verification</span><strong>{row.facility.verification_status??"Not available"}</strong></div><div className="inspector-field"><span>Recorded source</span><strong>{row.facility.source_type??"Not available"}</strong></div>
      <div className="inspector-field"><span>Country context</span><strong>{row.countries.map(c=>c.name).join(", ")||"Not returned"}</strong></div></div>
      <p className="inspector-unavailable">Precise facility coordinates unavailable. Source-backed city context only.</p>
      {row.locations.length?row.locations.map(l=><div className="inspector-field-list" key={l.id}><div className="inspector-field"><span>Location ID</span><strong>{l.id}</strong></div><div className="inspector-field"><span>City</span><strong>{l.name}</strong></div><div className="inspector-field"><span>Approximate city coordinates</span><strong>{hasCityPoint(l)&&row.mappableLocations.some(m=>m.id===l.id)?l.latitude+", "+l.longitude:"Not mappable"}</strong></div><div className="inspector-field"><span>Coordinate source</span><strong>{l.coordinate_source??"Not available"}</strong></div></div>):<p>Location relationship not returned.</p>}
      <details><summary>Location association evidence</summary>{row.locationLinks.map(e=><div className="inspector-field-list" key={e.id}><div className="inspector-field"><span>Relationship ID</span><strong>{e.id}</strong></div><div className="inspector-field"><span>Source / verification</span><strong>{e.source??"Not available"} · {e.verification_status??"Not available"}</strong></div></div>)}</details>
      {row.operators.length?row.operators.map(c=><div key={c.id} className="inspector-field-list"><strong>{c.name} · {c.id}</strong><Link onClick={leaveGeography} to={"/companies/"+encodeURIComponent(c.id)}>Open Company · {c.name}</Link><Link onClick={leaveGeography} to={"/network?mode=structure&focusType=Company&focusId="+encodeURIComponent(c.id)+"&depth=1"}>Explore Company Network</Link></div>):<p>No operator association returned.</p>}
    </>}
  </section>;
}
