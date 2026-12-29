import { useEffect, useState, type ReactNode } from "react";
import { Menu } from "lucide-react";
import { HEADER_DESTINATIONS, experimentNavHref, experimentOverviewHref, type OverviewDestination } from "../overview-redesign/overviewRoutes";
import { resolveScenarioKey, type OverviewScenarioKey } from "../overview-redesign/overviewFixtures";
import "../overview-redesign/OverviewRedesign.css";
import "./Workspace.css";

export function usePreviewContext() {
  const [params,setParams] = useState(()=>new URLSearchParams(window.location.hash.split("?")[1] ?? ""));
  useEffect(()=>{
    const sync=()=>setParams(new URLSearchParams(window.location.hash.split("?")[1] ?? ""));
    window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[]);
  return {params,scenario:resolveScenarioKey(params.get("scenario"))};
}
export function PreviewWorkspace({active,scenario,onScenario,children}:{active:OverviewDestination["key"];scenario:OverviewScenarioKey;onScenario:(value:OverviewScenarioKey)=>void;children:ReactNode}) {
  const [menu,setMenu]=useState(false);
  return <div className="ov-shell rw-shell">
    <header className="ov-header"><a className="ov-brand" href={experimentOverviewHref({scenario})}><span className="ov-brand-mark" aria-hidden="true">SC</span><span>SC Risk</span></a>
    <button type="button" className="ov-menu-btn" aria-label="Toggle navigation menu" aria-expanded={menu} onClick={()=>setMenu(v=>!v)}><Menu size={16}/></button>
    <nav className="ov-nav" aria-label="Primary navigation" data-open={menu?"true":"false"}>{HEADER_DESTINATIONS.map(d=><a key={d.key} className="ov-nav-link" aria-current={d.key===active?"page":undefined} href={experimentNavHref(d,scenario)}>{d.label}</a>)}</nav>
    <div className="ov-header-tools">{active==="intelligence"&&<a className="ov-btn" href="#/experiment/live/intelligence">Live data</a>}<div className="ov-fixture-pill"><span>Fixture:</span><select className="ov-fixture-select" aria-label="Prototype scenario" value={scenario} onChange={e=>onScenario(resolveScenarioKey(e.target.value))}><option value="h3-controlled">H3 flow</option><option value="sparse">Sparse</option><option value="empty">Empty</option></select></div></div>
    </header><main className="ov-workspace"><div className="ov-container rw-container">{children}</div></main>
  </div>;
}
