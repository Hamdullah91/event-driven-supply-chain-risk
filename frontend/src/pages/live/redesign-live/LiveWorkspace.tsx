import {useEffect,useState,type ReactNode} from "react";
import {Menu} from "lucide-react";
import {environment} from "../../../config/environment";
import {useDetailedHealth} from "../../../query/hooks";
import {HEADER_DESTINATIONS,experimentNavHref} from "../overview-redesign/overviewRoutes";
import "../overview-redesign/OverviewRedesign.css";
import "../redesign-shared/Workspace.css";
import "./LiveRedesign.css";

export function liveEventsHref(eventId?:string){
  return "#/experiment/live/events"+(eventId?"?"+new URLSearchParams({eventId}).toString():"");
}
export const liveIntelligenceHref="#/experiment/live/intelligence";
export function useLiveEventId(){
  const read=()=>new URLSearchParams(window.location.hash.split("?")[1]??"").get("eventId")??undefined;
  const [id,setId]=useState(read);
  useEffect(()=>{const sync=()=>setId(read());window.addEventListener("hashchange",sync);return()=>window.removeEventListener("hashchange",sync);},[]);
  return id;
}
export function liveCompanyHref(id:string){return "#/companies/"+encodeURIComponent(id);}
export function liveImpactHref(id:string){return "#/network?"+new URLSearchParams({mode:"impact",focusType:"Event",focusId:id,eventId:id,maxHops:"3"}).toString();}
export function LiveWorkspace({active,children}:{active:"events"|"intelligence";children:ReactNode}){
  const [menu,setMenu]=useState(false);
  const health=useDetailedHealth();
  const legacy=environment.dataMode==="live";
  return <div className="ov-shell rw-shell lv2-shell">
    <header className="ov-header"><a className="ov-brand" href={liveEventsHref()}><span className="ov-brand-mark">SC</span><span>SC Risk</span></a><button className="ov-menu-btn" aria-label="Toggle navigation menu" aria-expanded={menu} type="button" onClick={()=>setMenu(v=>!v)}><Menu size={16}/></button>
      <nav className="ov-nav" aria-label="Primary navigation" data-open={menu?"true":"false"}>{HEADER_DESTINATIONS.map(d=>{
        const href=d.key==="events"?liveEventsHref():d.key==="intelligence"?liveIntelligenceHref:legacy?"#/"+d.key:undefined;
        return href?<a key={d.key} className="ov-nav-link" href={href} aria-current={d.key===active?"page":undefined} title={d.key==="events"||d.key==="intelligence"?undefined:"Original live workspace"}>{d.label}</a>:<span key={d.key} className="ov-nav-link lv2-disabled" aria-disabled="true" title="Live V2 integration pending">{d.label}</span>;
      })}</nav>
      <div className="ov-header-tools"><span className="ov-badge" data-tone={health.isError?"critical":health.isPending?"unknown":"low"}>{health.isError?"Backend unavailable":health.isPending?"Connecting": "Live API"}</span><a className="ov-btn" href={experimentNavHref(HEADER_DESTINATIONS.find(d=>d.key===active)!,"h3-controlled")}>Fixture preview</a></div>
    </header><main className="ov-workspace"><div className="ov-container rw-container">{children}</div></main>
  </div>;
}
export function QueryState({pending,error,empty}:{pending:boolean;error?:unknown;empty?:string}){
  if(pending)return <div className="ov-empty" role="status">Loading live data…</div>;
  if(error)return <div className="ov-empty lv2-error" role="alert">{error instanceof Error?error.message:"Backend request failed."} No fixture data is substituted.</div>;
  return empty?<div className="ov-empty" role="status">{empty}</div>:null;
}
