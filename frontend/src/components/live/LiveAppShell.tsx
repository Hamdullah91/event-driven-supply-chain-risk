import { useEffect, useState, useRef, useCallback, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Search, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { useEntitySearch, useDetailedHealth } from "../../query/hooks";
import type { SearchResult } from "../../domain/types";
import { useRiskStream } from "../../realtime/riskStreamContext";
import { reconcileDeliveryGap,refetchForRiskUpdate } from "../../realtime/riskStreamInvalidation";
import { useUiStore, type InspectorRef } from "../../state/uiStore";
import { PrimaryNavigation, type NavigationSection } from "../layout/PrimaryNavigation";
import { LiveEntityInspector } from "./LiveEntityInspector";

import "../layout/AppShell.css";
import "./LiveAppShell.css";
import "./LiveVisualSystem.css";
import "../../pages/live/overview-redesign/OverviewRedesign.css";

export type LiveInspectorAction = "Open Profile" | "Explore Network" | "Open Impact" | "Open Event" | "Open Company";

type Props = { experimentalOverview?: boolean; children: ReactNode; activeSection: NavigationSection; onSectionChange: (section: NavigationSection) => void; inspectorRef: InspectorRef | null; onInspect: (ref: InspectorRef) => void; onCloseInspector: () => void; onInspectorAction: (action: LiveInspectorAction, ref: InspectorRef) => void; };
const sectionTitles: Record<NavigationSection, string> = { overview: "Overview", events: "Events", network: "Network", companies: "Companies", risk: "Risk Analysis", intelligence: "Intelligence" };

function toInspectorRef(result: SearchResult): InspectorRef { return { kind: result.entity.type === "Event" ? "event" : "entity", id: result.entity.id, entityType: result.entity.type, name: result.entity.name }; }

export function LiveAppShell({ experimentalOverview = false, children, activeSection, onSectionChange, inspectorRef, onInspect, onCloseInspector, onInspectorAction }: Props) {
  const queryClient = useQueryClient();
  const [collapsed,setCollapsed]=useState(false);
  const returnFocus=useRef<HTMLElement|null>(null);
  const shellRef=useRef<HTMLDivElement>(null);
  const [compact,setCompact]=useState(()=>window.matchMedia?.("(max-width: 760px)").matches??false);
  const modal=compact&&!!inspectorRef;
  useEffect(()=>{const media=window.matchMedia?.("(max-width: 760px)");if(!media)return;const change=()=>setCompact(media.matches);media.addEventListener("change",change);return()=>media.removeEventListener("change",change);},[]);
  const searchInput=useRef<HTMLInputElement>(null);
  const closeInspector=useCallback(()=>{onCloseInspector();requestAnimationFrame(()=>{const target=returnFocus.current;if(target?.isConnected&&!target.closest("[inert]"))target.focus({preventScroll:true});else searchInput.current?.focus({preventScroll:true});});},[onCloseInspector]);
  // Narrow-screen drawer is modal. Desktop Inspector remains nonmodal and
  // never steals focus from the active graph or table.
  useEffect(()=>{
    if(!modal)return;
    const drawer=shellRef.current?.querySelector<HTMLElement>(".entity-inspector");
    if(!drawer)return;
    drawer.querySelector<HTMLElement>(".inspector-close-button")?.focus({preventScroll:true});
    const trap=(event:KeyboardEvent)=>{
      if(event.key!=="Tab")return;
      const items=Array.from(drawer.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')).filter(el=>el.getClientRects().length>0&&!el.closest("[inert]"));
      if(!items.length){event.preventDefault();drawer.focus();return;}
      const first=items[0],last=items[items.length-1];
      if(event.shiftKey&&(document.activeElement===first||!drawer.contains(document.activeElement))){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&(document.activeElement===last||!drawer.contains(document.activeElement))){event.preventDefault();first.focus();}
    };
    document.addEventListener("keydown",trap);
    return()=>document.removeEventListener("keydown",trap);
  },[modal]);
  const [searchQuery, setSearchQuery] = useState(""); const [debouncedQuery, setDebouncedQuery] = useState(""); const [searchOpen, setSearchOpen] = useState(false);
  const search = useEntitySearch(debouncedQuery, 25); const health = useDetailedHealth(); const riskStream = useRiskStream();
  const notification = useUiStore((state) => state.newRiskNotification); const setNotification = useUiStore((state) => state.setNewRiskNotification);

  useEffect(() => { const timer = window.setTimeout(() => setDebouncedQuery(searchQuery.trim()), 250); return () => window.clearTimeout(timer); }, [searchQuery]);
  const selectSearchResult = (result: SearchResult) => { returnFocus.current=searchInput.current;onInspect(toInspectorRef(result)); setSearchOpen(false); };
  const [refreshingRisk,setRefreshingRisk]=useState(false);
  const [refreshError,setRefreshError]=useState(false);
  const refreshRiskUpdate=async()=>{
    if(refreshingRisk)return;
    const update=notification,gap=riskStream.deliveryGap;
    setRefreshingRisk(true);setRefreshError(false);
    try{
      if(gap!==undefined||update?.requiresReconciliation)await reconcileDeliveryGap(queryClient);
      else if(update)await refetchForRiskUpdate(queryClient,update);
      if(useUiStore.getState().newRiskNotification===update)setNotification(null);
      if(gap!==undefined&&riskStream.connectionState==="CONNECTED")riskStream.acknowledgeGap?.(gap);
    }catch{setRefreshError(true);}
    finally{setRefreshingRisk(false);}
  };

  return <div ref={shellRef} className={"app-shell live-product-shell"+(experimentalOverview?" overview-redesign-shell":collapsed?" live-sidebar-collapsed":"")} onFocusCapture={event=>{const target=event.target;if(target instanceof HTMLElement&&!target.closest(".entity-inspector"))returnFocus.current=target;}}>
    <a className="live-skip-link" href="#live-workspace" inert={modal} onClick={event=>{event.preventDefault();shellRef.current?.querySelector<HTMLElement>("#live-workspace")?.focus();}}>Skip to workspace</a>
    {!experimentalOverview && <aside className="app-sidebar" inert={modal}><div className="sidebar-brand"><div className="brand-mark" aria-hidden="true">SC</div><div className="brand-copy"><span className="brand-title">Supply Chain</span><span className="brand-subtitle">Risk Intelligence</span></div><button type="button" className="live-sidebar-toggle" aria-label={collapsed?"Expand sidebar":"Collapse sidebar"} aria-expanded={!collapsed} onClick={()=>setCollapsed(v=>!v)}>{collapsed?<PanelLeftOpen size={16}/>:<PanelLeftClose size={16}/>}</button></div><PrimaryNavigation activeSection={activeSection} onSectionChange={onSectionChange} /><div className="sidebar-system" aria-label={"Backend health: "+(health.isError?"Unavailable":health.data?.status??"Checking")}><span className="system-indicator" data-health={health.isError?"unavailable":health.data?.status??"unknown"} aria-hidden="true" /><div><div className="system-label">Backend</div><div className="system-value">{health.isPending ? "Checking" : health.isError ? "Unavailable" : health.data?.status ?? "Unknown"}</div></div></div></aside>}
    <div className="app-main">
      <header className="app-topbar" inert={modal}>{experimentalOverview ? <><div className="redesign-brand"><div className="brand-mark" aria-hidden="true">SC</div><div className="brand-copy"><span className="brand-title">Supply Chain</span><span className="brand-subtitle">Risk Intelligence</span></div></div><PrimaryNavigation activeSection={activeSection} onSectionChange={onSectionChange}/></> : <div className="topbar-page-context"><span className="topbar-eyebrow">Command Center</span><span className="topbar-title">{sectionTitles[activeSection]}</span></div>}<div className="topbar-actions">
        <div className="global-search" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setSearchOpen(false);}} onKeyDown={event=>{if(event.key==="Escape"&&searchOpen){event.stopPropagation();setSearchOpen(false);searchInput.current?.focus();}}}><Search size={15} aria-hidden="true" /><input ref={searchInput} maxLength={200} value={searchQuery} onChange={(event) => { setSearchQuery(event.target.value); setSearchOpen(true); }} onFocus={() => setSearchOpen(true)} placeholder="Search companies, facilities, materials, events..." aria-label="Global entity search" aria-controls={searchOpen&&searchQuery.trim().length>=2?"live-search-results":undefined} />{searchQuery && <button type="button" className="global-search-clear" aria-label="Clear global search" onClick={() => { setSearchQuery(""); setDebouncedQuery(""); }}><X size={14} /></button>}{searchOpen && searchQuery.trim().length >= 2 && <div id="live-search-results" className="global-search-results" role="region" aria-label="Global search results"><div className="global-search-fixture-label">LIVE GRAPH SEARCH</div>{search.isPending || searchQuery.trim()!==debouncedQuery ? <div className="global-search-empty" role="status">Searching…</div> : search.isError ? <div className="global-search-empty" role="alert">Search unavailable. No demo results substituted.</div> : (search.data?.length ?? 0) > 0 ? [...search.data!].sort((a,b)=>a.entity.type.localeCompare(b.entity.type)).map((result) => <button type="button" key={`${result.entity.type}:${result.entity.id}`} className="global-search-result" onClick={() => selectSearchResult(result)}><span><strong>{result.entity.name}</strong><small>{result.entity.id}</small></span><em>{result.entity.type}</em></button>) : <div className="global-search-empty" role="status">No matching live entities.</div>}</div>}</div>
        <div className="topbar-status" aria-label={"WebSocket "+riskStream.connectionState} title={riskStream.lastUpdated ? `Last risk update: ${riskStream.lastUpdated}` : "Native risk-stream connection state"}><span className="status-label">WS</span><span className="status-value">{riskStream.connectionState}</span></div>
      </div></header>
      {(notification||riskStream.deliveryGap!==undefined)&&<div className="live-risk-notification" inert={modal} role="status" data-testid="risk-update-notice"><div><strong>{riskStream.deliveryGap!==undefined?"Possible missed risk updates":notification?.dismissed?"Risk data remains stale":"New risk data available"}</strong><span>{riskStream.deliveryGap!==undefined?"Connection interrupted; no replay guarantee. Refresh active risk and Event queries.":notification?.dismissed?"Notification dismissed, not refreshed.":notification?.requiresReconciliation?"Many updates received; refresh active risk and Event queries.":`Company ${notification?.companyId} · ${notification?.pendingUpdates?.length??1} pending company/Event updates.`}</span>{notification&&<span>Last received: {notification.timestamp}</span>}<span>Active analysis remains unchanged until refreshed.</span>{refreshError&&<span role="alert">Refresh failed. Retry; data may remain stale.</span>}</div><div className="live-risk-notification-actions"><button type="button" disabled={refreshingRisk} onClick={()=>void refreshRiskUpdate()}>{refreshingRisk?"Refreshing…":"Refresh"}</button>{notification&&!notification.dismissed&&<button type="button" aria-label="Dismiss risk update" onClick={()=>useUiStore.setState({newRiskNotification:{...notification,dismissed:true}})}><X size={14}/></button>}</div></div>}
      {riskStream.connectionState==="DISCONNECTED"&&riskStream.reconnect&&<button className="live-reconnect-button" inert={modal} type="button" onClick={riskStream.reconnect}>Reconnect risk stream</button>}
      <main className={`app-workspace${inspectorRef ? "" : " app-workspace--no-inspector"}`}><div className="workspace-content" id="live-workspace" tabIndex={-1} inert={modal}>{children}</div>{modal&&<div className="live-inspector-backdrop" aria-hidden="true" onClick={closeInspector}/>} {inspectorRef && <LiveEntityInspector reference={inspectorRef} modal={modal} onClose={closeInspector} onAction={(action,ref)=>{if(modal){onCloseInspector();onInspectorAction(action,ref);requestAnimationFrame(()=>shellRef.current?.querySelector<HTMLElement>("#live-workspace")?.focus());}else onInspectorAction(action,ref);}} />}</main>
    </div>
  </div>;
}
