import { useEffect, useState, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Search, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { useEntitySearch, useDetailedHealth } from "../../query/hooks";
import type { SearchResult } from "../../domain/types";
import { useRiskStream } from "../../realtime/riskStreamContext";
import { refetchForRiskUpdate } from "../../realtime/riskStreamInvalidation";
import { useUiStore, type InspectorRef } from "../../state/uiStore";
import { PrimaryNavigation, type NavigationSection } from "../layout/PrimaryNavigation";
import { LiveEntityInspector } from "./LiveEntityInspector";

import "../layout/AppShell.css";
import "./LiveAppShell.css";

export type LiveInspectorAction = "Open Profile" | "Explore Network" | "Open Impact" | "Open Event" | "Open Company";

type Props = { children: ReactNode; activeSection: NavigationSection; onSectionChange: (section: NavigationSection) => void; inspectorRef: InspectorRef | null; onInspect: (ref: InspectorRef) => void; onCloseInspector: () => void; onInspectorAction: (action: LiveInspectorAction, ref: InspectorRef) => void; };
const sectionTitles: Record<NavigationSection, string> = { overview: "Overview", events: "Events", network: "Network", companies: "Companies", risk: "Risk Analysis", intelligence: "Intelligence" };

function toInspectorRef(result: SearchResult): InspectorRef { return { kind: result.entity.type === "Event" ? "event" : "entity", id: result.entity.id, entityType: result.entity.type, name: result.entity.name }; }

export function LiveAppShell({ children, activeSection, onSectionChange, inspectorRef, onInspect, onCloseInspector, onInspectorAction }: Props) {
  const queryClient = useQueryClient();
  const [collapsed,setCollapsed]=useState(false);
  const returnFocus=useRef<HTMLElement|null>(null);
  const searchInput=useRef<HTMLInputElement>(null);
  const closeInspector=()=>{onCloseInspector();requestAnimationFrame(()=>{const target=returnFocus.current;if(target?.isConnected)target.focus({preventScroll:true});else searchInput.current?.focus({preventScroll:true});});};
  const [searchQuery, setSearchQuery] = useState(""); const [debouncedQuery, setDebouncedQuery] = useState(""); const [searchOpen, setSearchOpen] = useState(false);
  const search = useEntitySearch(debouncedQuery, 25); const health = useDetailedHealth(); const riskStream = useRiskStream();
  const notification = useUiStore((state) => state.newRiskNotification); const setNotification = useUiStore((state) => state.setNewRiskNotification);

  useEffect(() => { const timer = window.setTimeout(() => setDebouncedQuery(searchQuery.trim()), 250); return () => window.clearTimeout(timer); }, [searchQuery]);
  const selectSearchResult = (result: SearchResult) => { returnFocus.current=searchInput.current;onInspect(toInspectorRef(result)); setSearchOpen(false); };
  const refreshRiskUpdate = () => {
    if (!notification) return;
    const update = notification;
    void refetchForRiskUpdate(queryClient, update).finally(() => {
      if (useUiStore.getState().newRiskNotification === update) setNotification(null);
    });
  };

  return <div className={"app-shell live-product-shell"+(collapsed?" live-sidebar-collapsed":"")} onFocusCapture={event=>{const target=event.target;if(target instanceof HTMLElement&&!target.closest(".entity-inspector"))returnFocus.current=target;}}>
    <aside className="app-sidebar"><div className="sidebar-brand"><div className="brand-mark" aria-hidden="true">SC</div><div className="brand-copy"><span className="brand-title">Supply Chain</span><span className="brand-subtitle">Risk Intelligence</span></div><button type="button" className="live-sidebar-toggle" aria-label={collapsed?"Expand sidebar":"Collapse sidebar"} aria-expanded={!collapsed} onClick={()=>setCollapsed(v=>!v)}>{collapsed?<PanelLeftOpen size={16}/>:<PanelLeftClose size={16}/>}</button></div><PrimaryNavigation activeSection={activeSection} onSectionChange={onSectionChange} /><div className="sidebar-system" aria-label={"Backend health: "+(health.isError?"Unavailable":health.data?.status??"Checking")}><span className="system-indicator" data-health={health.isError?"unavailable":health.data?.status??"unknown"} aria-hidden="true" /><div><div className="system-label">Backend</div><div className="system-value">{health.isPending ? "Checking" : health.isError ? "Unavailable" : health.data?.status ?? "Unknown"}</div></div></div></aside>
    <div className="app-main">
      <header className="app-topbar"><div className="topbar-page-context"><span className="topbar-eyebrow">Command Center</span><span className="topbar-title">{sectionTitles[activeSection]}</span></div><div className="topbar-actions">
        <div className="global-search"><Search size={15} aria-hidden="true" /><input ref={searchInput} maxLength={200} value={searchQuery} onChange={(event) => { setSearchQuery(event.target.value); setSearchOpen(true); }} onFocus={() => setSearchOpen(true)} onKeyDown={(event) => { if (event.key === "Escape") setSearchOpen(false); }} placeholder="Search companies, facilities, materials, events..." aria-label="Global entity search" aria-expanded={searchOpen&&searchQuery.trim().length>=2} />{searchQuery && <button type="button" className="global-search-clear" aria-label="Clear global search" onClick={() => { setSearchQuery(""); setDebouncedQuery(""); }}><X size={14} /></button>}{searchOpen && searchQuery.trim().length >= 2 && <div className="global-search-results" aria-label="Global search results"><div className="global-search-fixture-label">LIVE GRAPH SEARCH</div>{search.isPending || searchQuery.trim()!==debouncedQuery ? <div className="global-search-empty" role="status">Searching…</div> : search.isError ? <div className="global-search-empty">Search unavailable. No demo results substituted.</div> : (search.data?.length ?? 0) > 0 ? [...search.data!].sort((a,b)=>a.entity.type.localeCompare(b.entity.type)).map((result) => <button type="button" key={`${result.entity.type}:${result.entity.id}`} className="global-search-result" onClick={() => selectSearchResult(result)}><span><strong>{result.entity.name}</strong><small>{result.entity.id}</small></span><em>{result.entity.type}</em></button>) : <div className="global-search-empty">No matching live entities.</div>}</div>}</div>
        <div className="topbar-status" aria-label={"WebSocket "+riskStream.connectionState} title={riskStream.lastUpdated ? `Last risk update: ${riskStream.lastUpdated}` : "Native risk-stream connection state"}><span className="status-label">WS</span><span className="status-value">{riskStream.connectionState}</span></div>
      </div></header>
      {notification && <div className="live-risk-notification" role="status"><div><strong>New risk data available</strong><span>Company {notification.companyId}{notification.eventId ? ` · Event ${notification.eventId}` : ""}. Active analysis remains unchanged until refreshed.</span></div><div className="live-risk-notification-actions"><button type="button" onClick={refreshRiskUpdate}>Refresh</button><button type="button" onClick={() => setNotification(null)} aria-label="Dismiss risk update"><X size={14} /></button></div></div>}
      <main className={`app-workspace${inspectorRef ? "" : " app-workspace--no-inspector"}`}><div className="workspace-content">{children}</div>{inspectorRef && <LiveEntityInspector reference={inspectorRef} onClose={closeInspector} onAction={onInspectorAction} />}</main>
    </div>
  </div>;
}
