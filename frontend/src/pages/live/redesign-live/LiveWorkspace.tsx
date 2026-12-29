import {liveHref} from "./liveRoutes";
import {useState,type ReactNode} from "react";
import {Menu, RefreshCw} from "lucide-react";
import {useQueryClient} from "@tanstack/react-query";
import {useUiStore} from "../../../state/uiStore";
import {reconcileDeliveryGap,refetchForRiskUpdate} from "../../../realtime/riskStreamInvalidation";
import {useRiskStream} from "../../../realtime/riskStreamContext";
import {useDetailedHealth} from "../../../query/hooks";
import {HEADER_DESTINATIONS,experimentNavHref} from "../overview-redesign/overviewRoutes";
import "../overview-redesign/OverviewRedesign.css";
import "../redesign-shared/Workspace.css";
import "./LiveRedesign.css";

export function LiveWorkspace({active,children}:{active:"overview"|"events"|"intelligence"|"companies"|"network"|"risk-analysis";children:ReactNode}){
  const [menu,setMenu]=useState(false);
  const health=useDetailedHealth();
  const stream=useRiskStream();
  const client=useQueryClient();
  const notification=useUiStore(s=>s.newRiskNotification);
  const [refreshing,setRefreshing]=useState(false);
  const [refreshError,setRefreshError]=useState(false);
  async function refreshRisk(){
    if(refreshing)return;
    const update=notification,gap=stream.deliveryGap;
    setRefreshing(true);setRefreshError(false);
    try{
      if(gap!==undefined||update?.requiresReconciliation)await reconcileDeliveryGap(client);
      else if(update)await refetchForRiskUpdate(client,update);
      if(useUiStore.getState().newRiskNotification===update)useUiStore.getState().setNewRiskNotification(null);
      if(gap!==undefined&&stream.connectionState==="CONNECTED")stream.acknowledgeGap?.(gap);
    }catch{setRefreshError(true);}
    finally{setRefreshing(false);}
  }
  return <div className="ov-shell rw-shell lv2-shell">
    <header className="ov-header"><a className="ov-brand" href={liveHref("overview")}><span className="ov-brand-mark">SC</span><span>SC Risk</span></a><button className="ov-menu-btn" aria-label="Toggle navigation menu" aria-expanded={menu} type="button" onClick={()=>setMenu(v=>!v)}><Menu size={16}/></button>
      <nav className="ov-nav" aria-label="Primary navigation" data-open={menu?"true":"false"}>{HEADER_DESTINATIONS.map(d=>{
        const href=liveHref(d.key);
        return <a key={d.key} className="ov-nav-link" href={href} aria-current={d.key===active?"page":undefined}>{d.label}</a>;
      })}</nav>
      <div className="ov-header-tools"><span className="ov-badge" data-tone={health.isError?"critical":health.isPending?"unknown":"low"}>{health.isError?"Backend unavailable":health.isPending?"Connecting": "Live API"}</span><a className="ov-btn" href={experimentNavHref(HEADER_DESTINATIONS.find(d=>d.key===active)!,"h3-controlled")}>Fixture preview</a><span className="ov-badge" data-tone={stream.connectionState==="CONNECTED"?"low":"none"} title={stream.lastUpdated??"Risk stream"}>{stream.connectionState==="CONNECTED"?"Stream connected":"Stream "+stream.connectionState.toLowerCase()}</span></div>
    </header><main className="ov-workspace"><div className="ov-container rw-container">{(notification||stream.deliveryGap!==undefined)&&<section className="lv2-update" role="status" data-testid="v2-risk-update-notice"><div><strong>{stream.deliveryGap!==undefined?"Possible missed risk updates":"New risk data available"}</strong><p>{stream.deliveryGap!==undefined?"Connection interrupted. Refresh active risk and event queries to reconcile.":(notification?.pendingUpdates?.length??1)+" pending update(s) · "+notification?.timestamp}</p><p>Current analysis remains unchanged until refreshed.</p>{refreshError&&<p role="alert">Refresh failed. Data may remain stale; retry.</p>}</div><button type="button" className="ov-btn" disabled={refreshing} onClick={()=>void refreshRisk()}><RefreshCw size={14}/>{refreshing?"Refreshing…":"Refresh risk data"}</button></section>}{children}</div></main>
  </div>;
}
export function QueryState({pending,error,empty}:{pending:boolean;error?:unknown;empty?:string}){
  if(pending)return <div className="ov-empty" role="status">Loading live data…</div>;
  if(error)return <div className="ov-empty lv2-error" role="alert">{error instanceof Error?error.message:"Backend request failed."} No fixture data is substituted.</div>;
  return empty?<div className="ov-empty" role="status">{empty}</div>:null;
}
