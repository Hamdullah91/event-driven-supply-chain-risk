import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Menu, Search, X, FileText, GitBranch } from "lucide-react";
import { OVERVIEW_FIXTURE_SCENARIOS, resolveScenarioKey, type OverviewScenarioKey } from "../overview-redesign/overviewFixtures";
import { buildBriefSummary, formatEventType, formatScore, formatUtcTimestamp, riskBandLabel, riskBandTone } from "../overview-redesign/overviewModel";
import { experimentEventsHref, experimentOverviewHref, experimentNavHref, experimentNetworkHref, HEADER_DESTINATIONS } from "../overview-redesign/overviewRoutes";
import type { SupplyChainEvent } from "../../../domain/types";
import "../overview-redesign/OverviewRedesign.css";
import "./EventsRedesign.css";

function readContext() {
  const params = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
  return { scenario: resolveScenarioKey(params.get("scenario")), eventId: params.get("eventId") };
}

const severityOptions = ["critical", "high", "medium", "low", "unknown"] as const;
function eventName(event: SupplyChainEvent) {
  return event.affectedEntities[0]?.name ?? formatEventType(event.eventType);
}

export function EventsRedesignPage() {
  const [context, setContext] = useState(readContext);
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("all");
  const [eventType, setEventType] = useState("all");
  const [menuOpen, setMenuOpen] = useState(false);
  const fixture = OVERVIEW_FIXTURE_SCENARIOS[context.scenario];
  useEffect(() => {
    const sync = () => setContext(readContext());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const types = useMemo(() => [...new Set(fixture.events.map(e => e.eventType))].sort(), [fixture.events]);
  const rows = useMemo(() => fixture.events.filter(e => {
    const haystack = [e.eventId,e.eventType,formatEventType(e.eventType),e.description,e.source,...e.affectedEntities.map(n=>n.name)].join(" ").toLowerCase();
    return haystack.includes(query.trim().toLowerCase()) && (severity === "all" || e.severity === severity) && (eventType === "all" || e.eventType === eventType);
  }).sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp)), [fixture.events,query,severity,eventType]);
  const selected = context.eventId ? fixture.events.find(e=>e.eventId===context.eventId) : rows[0];
  const impact = selected ? fixture.impactsByEventId[selected.eventId] : undefined;
  const brief = selected ? buildBriefSummary(selected,impact ?? null) : null;
  function chooseScenario(scenario: OverviewScenarioKey) {
    setQuery(""); setSeverity("all"); setEventType("all");
    window.location.hash = experimentEventsHref(scenario);
  }
  function clearFilters() { setQuery(""); setSeverity("all"); setEventType("all"); }
  return <div className="ov-shell ev2-shell">
    <header className="ov-header">
      <a className="ov-brand" href={experimentOverviewHref({scenario:context.scenario})}><span className="ov-brand-mark" aria-hidden="true">SC</span><span>SC Risk</span></a>
      <button type="button" className="ov-menu-btn" aria-label="Toggle navigation menu" aria-expanded={menuOpen} onClick={()=>setMenuOpen(v=>!v)}><Menu size={16}/></button>
      <nav className="ov-nav" aria-label="Primary navigation" data-open={menuOpen ? "true":"false"}>
        {HEADER_DESTINATIONS.map(dest=><a key={dest.key} className="ov-nav-link" aria-current={dest.key==="events"?"page":undefined} href={experimentNavHref(dest,context.scenario)}>{dest.label}</a>)}
      </nav>
      <div className="ov-header-tools"><a className="ov-btn" href="#/experiment/live/events">Live data</a><div className="ov-fixture-pill"><span>Fixture:</span><select className="ov-fixture-select" aria-label="Prototype scenario" value={context.scenario} onChange={e=>chooseScenario(resolveScenarioKey(e.target.value))}><option value="h3-controlled">H3 flow</option><option value="sparse">Sparse</option><option value="empty">Empty</option></select></div></div>
    </header>
    <main className="ov-workspace">
      <div className="ov-container ev2-container">
        <div className="ev2-heading"><div><h1>Events</h1><p>Investigate disruptions and their modeled supply chain exposure.</p></div><div className="ev2-summary"><span><strong className="ov-num">{fixture.recordedEventsCount}</strong> recorded</span><span><strong className="ov-num">{fixture.events.length}</strong> loaded</span></div></div>
        <section className="ev2-toolbar" aria-label="Event controls">
          <div className="ov-search-wrap ev2-search"><Search className="ov-search-icon" size={14} aria-hidden="true"/><input className="ov-search-input" type="search" aria-label="Search loaded events" placeholder="Search loaded events…" value={query} onChange={e=>setQuery(e.target.value)}/></div>
          <label>Severity <select value={severity} onChange={e=>setSeverity(e.target.value)}><option value="all">All severities</option>{severityOptions.map(s=><option key={s} value={s}>{riskBandLabel(s)}</option>)}</select></label>
          <label>Type <select value={eventType} onChange={e=>setEventType(e.target.value)}><option value="all">All types</option>{types.map(t=><option key={t} value={t}>{formatEventType(t)}</option>)}</select></label>
          <button className="ov-btn" type="button" onClick={clearFilters}><X size={12}/> Clear</button>
          <span className="ev2-filter-count">{rows.length} of {fixture.events.length} loaded records</span>
        </section>
        <div className="ev2-grid">
          <section className="ev2-panel ev2-feed" aria-label="Disruption feed">
            <div className="ev2-panel-head"><h2>Disruptions</h2><span>Newest first · UTC</span></div>
            {rows.length===0?<div className="ov-empty" role="status">{fixture.events.length?"No events match these filters.":"No events recorded in this scenario."}</div>:<ul className="ev2-list">{rows.map(event=><li key={event.eventId}><a className="ev2-row" data-selected={selected?.eventId===event.eventId} aria-current={selected?.eventId===event.eventId?"true":undefined} href={experimentEventsHref(context.scenario,event.eventId)}><div className="ev2-row-top"><strong>{eventName(event)}</strong><span className="ov-badge" data-tone={riskBandTone(event.severity)}>{riskBandLabel(event.severity)}</span></div><div className="ev2-row-type">{formatEventType(event.eventType)}</div><p>{event.description ?? "Description unavailable"}</p><div className="ev2-row-meta"><span>{event.source}</span><time>{formatUtcTimestamp(event.timestamp)}</time></div></a></li>)}</ul>}
            <div className="ev2-feed-foot">Fixture records only. Filters apply to loaded records, not all recorded events.</div>
          </section>
          <section className="ev2-panel ev2-detail" aria-label="Selected event details">
            {!selected || !brief?<div className="ov-empty" role="status">{context.eventId?"Requested event is unavailable in this scenario.":"Select a disruption to inspect its evidence and impact."}</div>:<>
              <div className="ev2-detail-head"><div><span className="ev2-eyebrow">Event intelligence</span><h2>{eventName(selected)}</h2><p>{brief.eventTypeLabel} · <span className="ov-num">{selected.eventId}</span></p></div><span className="ov-badge" data-tone={riskBandTone(selected.severity)}>{riskBandLabel(selected.severity)}</span></div>
              <div className="ev2-section"><h3>What happened</h3><p>{brief.description}</p></div>
              <dl className="ev2-metadata"><div><dt>Classifier confidence</dt><dd>{brief.confidencePct ?? "Unavailable"}</dd></div><div><dt>Reported timestamp</dt><dd>{brief.timestampUtc}</dd></div><div><dt>Source</dt><dd>{brief.source}</dd></div><div><dt>Evidence status</dt><dd>{brief.evidenceStatus}</dd></div></dl>
              <div className="ev2-section"><h3><GitBranch size={14}/> Modeled impact</h3>{impact?<><div className="ev2-impact-stats"><div><span>Direct · H0</span><strong className="ov-num">{brief.directCount}</strong></div><div><span>Downstream · H1–H3</span><strong className="ov-num">{brief.potentialExposureCount}</strong></div><div><span>Peak event risk</span><strong className="ov-num">{formatScore(brief.peakEventRisk)}</strong></div></div><p className="ev2-note">Model scores, not confirmed losses or probabilities.</p><a className="ov-btn ov-btn-primary" href={experimentOverviewHref({scenario:context.scenario,eventId:selected.eventId})}>Inspect in Overview <ArrowUpRight size={13}/></a> <a className="ov-btn" href={experimentNetworkHref(context.scenario,{eventId:selected.eventId})}>Open impact <ArrowUpRight size={13}/></a></>:<p className="ev2-note">Impact analysis is unavailable for this fixture event.</p>}</div>
              <div className="ev2-section"><h3>Entity mentions</h3>{selected.affectedEntities.length?<div className="ev2-entities">{selected.affectedEntities.map(entity=><div key={entity.type+":"+entity.id}><strong>{entity.name}</strong><span>{entity.type} · {entity.id}</span></div>)}</div>:<p>No entity mentions returned.</p>}<p className="ev2-note">Payload mentions are not independent confirmation of graph associations.</p></div>
              <div className="ev2-section"><h3><FileText size={14}/> Evidence and provenance</h3><p>{selected.evidence.source ?? "Evidence source unavailable"}</p><p className="ev2-note">{brief.sourceUrl?"Simulated source URL: "+brief.sourceUrl:"No source URL supplied."}</p></div>
            </>}
          </section>
        </div>
      </div>
    </main>
  </div>;
}
