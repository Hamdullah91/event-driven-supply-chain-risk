import { useRef,useState } from "react";
import { landPaths } from "./landPaths";
import { projectCity,type CityGroup } from "./geoModel";

const world={x:360,y:180,zoom:1};
function clamp(x:number,y:number,zoom:number){const w=360/zoom,h=180/zoom;return {x:Math.max(w,Math.min(720-w,x)),y:Math.max(h,Math.min(360-h,y)),zoom};}
export default function GeoMap({groups,selected,onSelect}:{groups:CityGroup[];selected:string|undefined;onSelect:(id:string)=>void}){
  const [view,setView]=useState(world);
  const drag=useRef<{x:number;y:number;id:number;origin:typeof world;scale:number}|null>(null);
  const selectedGroup=groups.find(g=>g.location.id===selected);
  const zoom=(factor:number)=>setView(v=>clamp(v.x,v.y,Math.max(1,Math.min(8,v.zoom*factor))));
  const pan=(dx:number,dy:number)=>setView(v=>clamp(v.x+dx/v.zoom,v.y+dy/v.zoom,v.zoom));
  const halfW=360/view.zoom,halfH=180/view.zoom;
  return <div className="geo-map" data-testid="geo-map">
    <div className="geo-controls" role="group" aria-label="Map viewport">
      <button type="button" onClick={()=>zoom(1.5)} disabled={view.zoom>=8}>Zoom in</button><button type="button" onClick={()=>zoom(1/1.5)} disabled={view.zoom<=1}>Zoom out</button>
      <button type="button" aria-label="Pan west" disabled={view.zoom===1} onClick={()=>pan(-80,0)}>←</button><button type="button" aria-label="Pan east" disabled={view.zoom===1} onClick={()=>pan(80,0)}>→</button><button type="button" aria-label="Pan north" disabled={view.zoom===1} onClick={()=>pan(0,-60)}>↑</button><button type="button" aria-label="Pan south" disabled={view.zoom===1} onClick={()=>pan(0,60)}>↓</button>
      <button type="button" onClick={()=>setView(world)}>Reset map</button>
      <button type="button" disabled={!selectedGroup} onClick={()=>{if(selectedGroup){const p=projectCity(selectedGroup.location.latitude,selectedGroup.location.longitude);setView(clamp(p.x,p.y,6));}}}>Zoom to selected city</button>
      <span data-testid="geo-zoom">{view.zoom.toFixed(1)}×</span>
    </div>
    <svg viewBox={`${view.x-halfW} ${view.y-halfH} ${2*halfW} ${2*halfH}`} className="geo-world" aria-label="World land map with city-level facility associations" data-zoom={view.zoom}
      onPointerDown={e=>{if(e.button!==0||view.zoom===1||(e.target as Element).closest("[data-city-marker]"))return;const width=e.currentTarget.getBoundingClientRect().width;if(!width)return;drag.current={x:e.clientX,y:e.clientY,id:e.pointerId,origin:view,scale:2*halfW/width};e.currentTarget.setPointerCapture(e.pointerId);}}
      onPointerMove={e=>{const d=drag.current;if(d?.id===e.pointerId)setView(clamp(d.origin.x-(e.clientX-d.x)*d.scale,d.origin.y-(e.clientY-d.y)*d.scale,d.origin.zoom));}}
      onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}>
      <rect width={720} height={360} fill="#0C1725"/>
      <g aria-hidden="true" stroke="#25394D" strokeWidth={.5} fill="none">{[-120,-60,0,60,120].map(lon=><path key={"lon"+lon} d={`M${(lon+180)*2} 0V360`}/>)}{[-60,-30,0,30,60].map(lat=><path key={"lat"+lat} d={`M0 ${(90-lat)*2}H720`}/>)}</g>
      <g aria-hidden="true" fill="#283D4F" stroke="#577084" strokeWidth={.55} strokeLinejoin="round">{landPaths.map((d,i)=><path key={i} d={d} fillRule="evenodd" vectorEffect="non-scaling-stroke"/>)}</g>
      {groups.map(group=>{
        const {x,y}=projectCity(group.location.latitude,group.location.longitude),active=selected===group.location.id;
        const label=group.location.name+": "+group.facilities.length+" facilities, "+group.events.length+" Event associations";
        return <g key={group.location.id} transform={`translate(${x} ${y}) scale(${1/view.zoom})`} data-city-marker={group.location.id}
          role="button" tabIndex={0} aria-label={label} aria-pressed={active} className="geo-marker" onClick={()=>onSelect(group.location.id)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onSelect(group.location.id);}}}>
          <title>{label} · approximate city context</title>
          <circle r={9} fill="transparent"/>
          {group.facilities.length>0&&<circle r={6.5} fill="#68B7DC" stroke={active?"#fff":"#0C1725"} strokeWidth={active?2:1}/>}
          {group.events.length>0&&<path d="M0 -9L9 0L0 9L-9 0Z" fill={group.facilities.length?"none":"#E5BB69"} stroke={active?"#fff":"#E5BB69"} strokeWidth={1.5}/>}
          {group.facilities.length>1&&<text textAnchor="middle" y={2.4} fill="#081625" fontWeight="bold" fontSize={7}>{group.facilities.length}</text>}
          {(active||view.zoom>=4)&&<text x={11} y={-8} fill="#f2f5f8" stroke="#0C1725" strokeWidth={2} paintOrder="stroke" fontSize={10}>{group.location.name}</text>}
        </g>;
      })}
    </svg>
    <p className="geo-caption">Blue circle: verified facility association to a source-backed city. Gold diamond: explicit Event occurrence association (not independently verified). No risk coloring. Nearby points can overlap; zoom or use the table.</p>
    <p className="geo-caption">Land: <a href="https://www.naturalearthdata.com/about/terms-of-use/" target="_blank" rel="noreferrer">Natural Earth, public domain, 1:110m</a>. City points: graph-recorded coordinate source. Approximate geographic context only; no external tiles.</p>
  </div>;
}
