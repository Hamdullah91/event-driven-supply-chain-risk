import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Activity, BarChart3, Clock3, Map, Search, ShieldAlert } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { Button } from "../../components/ui/Button";
import { Panel } from "../../components/ui/Panel";
import { RiskBadge } from "../../components/ui/RiskBadge";
import type { SearchResult } from "../../domain/types";
import { useCompany, useCompanyExposure, useCompanyRisk, useEntitySearch, useRiskHistory } from "../../query/hooks";
import { useUiStore } from "../../state/uiStore";
import { HistoryPanel, HopExposurePanel, ContributionsPanel, RankingPanel } from "../../analytics/RiskAnalyticsPanels";

import "../RiskAnalysisPage.css";
import "./LiveRiskAnalysisPage.css";

type Lens = "NETWORK" | "GEOGRAPHY" | "HEATMAP";
const GeographyPanel=lazy(()=>import("../../geography/GeographyPanel"));

export function LiveRiskAnalysisPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const companyId = params.get("companyId") || undefined;
  const maxHops = hop(params.get("maxHops"));
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const lens:Lens = params.get("lens")==="geography"?"GEOGRAPHY":params.get("lens")==="heatmap"?"HEATMAP":"NETWORK";
  const setLens=(value:Lens)=>{const next=new URLSearchParams(params);if(value==="NETWORK")next.delete("lens");else next.set("lens",value.toLowerCase());setParams(next);};
  const search = useEntitySearch(debouncedQuery, 20);
  const company = useCompany(companyId);
  const scopedCompany=lens==="NETWORK"?companyId:undefined;
  const risk = useCompanyRisk(scopedCompany, maxHops);
  const exposure = useCompanyExposure(scopedCompany, maxHops);
  const history = useRiskHistory(scopedCompany, maxHops, 100);
  const setInspectorRef = useUiStore((state) => state.setInspectorRef);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const companyResults = useMemo(() => (search.data ?? []).filter((result) => result.entity.type === "Company"), [search.data]);
  const selectCompany = (result: SearchResult) => {
    const next = new URLSearchParams(params);
    next.set("companyId", result.entity.id);
    next.set("maxHops", String(maxHops));
    setParams(next);
    setQuery("");
    setInspectorRef({ kind: "entity", id: result.entity.id, entityType: "Company", name: result.entity.name });
  };
  const setMaxHops = (value: 1 | 2 | 3) => {
    const next = new URLSearchParams(params);
    next.set("maxHops", String(value));
    setParams(next);
  };

  return <div className="risk-analysis-page">
    <header className="risk-analysis-header"><div><div className="risk-analysis-title-context"><span className="metadata-text">SYSTEM RISK WORKSPACE</span><span className="demo-badge">LIVE DATA</span></div><h1 className="page-title">Risk Analysis</h1><p className="body-text risk-analysis-subtitle">Analyze a selected company and the bounded research-graph population using authoritative backend risk scores.</p></div><div className="risk-analysis-history-state"><Clock3 size={14} aria-hidden="true" /><span>History is event-derived reconstruction, not persisted market snapshots.</span></div></header>

    <section className="risk-scope-bar" aria-label="Risk analysis scope">
      <div className="live-risk-search"><Search size={14} aria-hidden="true" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={company.data?.name ? `Focused: ${company.data.name}` : "Choose a company…"} aria-label="Choose company for risk analysis" onKeyDown={event=>{if(event.key==="Escape"){event.stopPropagation();setQuery("");}}} />{query.trim().length >= 2 && <div className="network-focus-results" role="region" aria-label="Risk company results">{search.isPending || query.trim()!==debouncedQuery ? <div className="network-focus-empty" role="status">Searching…</div> : search.isError ? <div className="network-focus-empty" role="alert">Search unavailable. Current scope unchanged.</div> : companyResults.length ? companyResults.map((result) => <button key={result.entity.id} type="button" onClick={() => selectCompany(result)}><strong>{result.entity.name}</strong><span>{result.entity.id}</span></button>) : <div className="network-focus-empty" role="status">No matching Company.</div>}</div>}</div>
      <div className="risk-scope-item"><span>Max hops</span>{([1, 2, 3] as const).map((value) => <button type="button" className={`live-risk-hop${maxHops === value ? " is-active" : ""}`} aria-pressed={maxHops===value} key={value} onClick={() => setMaxHops(value)}>{value}</button>)}</div>
      <div className="risk-scope-item"><span>Research-graph ranking</span><strong>Backend aggregate</strong></div>
    </section>

    <section className="live-risk-lens-bar" aria-label="Analytical lens"><span className="metadata-text">ANALYTICAL LENS</span>{(["NETWORK", "GEOGRAPHY", "HEATMAP"] as Lens[]).map((item) => <button type="button" key={item} aria-pressed={lens===item} className={lens === item ? "is-active" : ""} onClick={() => setLens(item)}>{item === "NETWORK" ? <BarChart3 size={14} /> : item === "GEOGRAPHY" ? <Map size={14} /> : <Activity size={14} />}{item}</button>)}</section>
    {lens==="GEOGRAPHY" && <Suspense fallback={<RiskState text="Loading geographic lens…"/>}><GeographyPanel companyId={companyId}/></Suspense>}

    {lens==="NETWORK"&&(!companyId ? <RiskState text="Choose a Company to inspect current risk, contributing Events, hop exposure, and reconstructed history. The research-graph ranking remains available below." /> : company.isError ? <RiskState text={`Requested Company unavailable: ${errorText(company.error)} No unrelated Company is substituted.`} error /> : <>
      <section className="risk-summary-grid">
        <Panel eyebrow="Current company risk" title={company.data?.name ?? companyId}>{risk.isPending ? <RiskState text="Loading current risk…" compact /> : risk.isError ? <RiskState text={`Risk unavailable: ${errorText(risk.error)}`} error compact /> : risk.data ? <div className="live-risk-primary"><strong>{risk.data.currentRisk.toFixed(3)}</strong><RiskBadge level={risk.data.riskLevel} /><span>{risk.data.contributingEventCount} contributing events · max {risk.data.maxHops} hops</span><div className="phase2-inline-actions"><Button variant="secondary" onClick={() => navigate(`/companies/${encodeURIComponent(companyId)}`)}>Open Profile</Button><Button variant="primary" onClick={() => navigate(`/network?mode=impact&focusType=Company&focusId=${encodeURIComponent(companyId)}&maxHops=${maxHops}`)}>Open Impact</Button></div></div> : null}</Panel>
        <Panel eyebrow="Scope" title="Model semantics"><div className="live-history-summary"><strong>0–1</strong><p>Aggregate current risk is separate from individual Event path contributions and Company transmission factors.</p></div></Panel>
        <Panel eyebrow="History semantics" title="Reconstructed history"><div className="live-history-summary"><strong>{history.data?.count ?? "—"}</strong><span>returned Event-derived points</span><p>Not persisted wall-clock snapshots.</p></div></Panel>
      </section>

      <HistoryPanel query={history} companyId={companyId} maxHops={maxHops}/>
      <HopExposurePanel key={"hop-exposure:"+companyId+":"+maxHops} companyId={companyId} maxHops={maxHops} exposures={exposure.data??[]}/>
      <ContributionsPanel key={"contributions:"+companyId+":"+maxHops} query={exposure} companyId={companyId} maxHops={maxHops}/>
{lens === "NETWORK" && <Panel variant="workspace" eyebrow="Company scope" title="Network Lens"><div className="phase2-network-empty"><div><strong>Open Impact for propagation analysis</strong><span>The dedicated Network workspace owns the live Structure/Impact visualization so Risk Analysis does not create a second graph system.</span></div><Button variant="primary" onClick={() => navigate(`/network?mode=impact&focusType=Company&focusId=${encodeURIComponent(companyId)}&maxHops=${maxHops}`)}>Open Impact</Button></div></Panel>}

    </>)}
    {lens==="HEATMAP"&&<p className="analytics-caption">Industry counts below are supported; geographic risk heatmap is unavailable without an approved metric.</p>}
    {lens!=="GEOGRAPHY"&&<RankingPanel key={maxHops} maxHops={maxHops}/> }
  </div>;
}

function RiskState({ text, error = false, compact = false }: { text: string; error?: boolean; compact?: boolean }) { return <div className={`live-risk-state${compact ? " is-compact" : ""}`} role={error ? "alert" : "status"}><ShieldAlert size={16} aria-hidden="true" /><span>{text}</span></div>; }
function hop(value: string | null): 1 | 2 | 3 { return value === "1" ? 1 : value === "2" ? 2 : 3; }
function errorText(error: unknown): string { return error instanceof Error ? error.message : "Unknown backend error."; }
