import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Building2, FileText, GitBranch, ShieldCheck, X } from "lucide-react";

import { useCompany, useCompanyExposure, useCompanyNetwork, useCompanyRisk, useEvent } from "../../query/hooks";
import type { InspectorRef } from "../../state/uiStore";
import { Button } from "../ui/Button";
import { RiskBadge } from "../ui/RiskBadge";
import type { LiveInspectorAction } from "./LiveAppShell";

import "../layout/EntityInspector.css";
import { ImpactInspectorTrace } from "./ImpactInspectorTrace";
import { safeHttpUrl } from "../../api/safeUrl";
import { FacilityGeographyDetails } from "../../geography/FacilityGeographyDetails";

type Props = {
  reference: InspectorRef;
  modal?: boolean;
  onClose: () => void;
  onAction: (action: LiveInspectorAction, ref: InspectorRef) => void;
};

export function LiveEntityInspector({ reference, modal = false, onClose, onAction }: Props) {
  const [evidenceIdentity,setEvidenceIdentity]=useState<string|null>(null);
  const evidenceKey=reference.kind+":"+reference.id;
  const showEvidence=evidenceIdentity===evidenceKey;
  const companyId = reference.entityType === "Company" && reference.kind !== "relationship" ? reference.id : undefined;
  const eventId = reference.entityType === "Event" ? reference.id : undefined;
  const exposureCompanyId = reference.kind === "exposure" ? reference.context?.relatedCompanyId : undefined;
  const graphFocusId = reference.kind === "relationship" ? reference.context?.graphFocusId : undefined;
  const graphDepth = reference.context?.graphDepth ?? 1;
  const company = useCompany(companyId);
  const companyRisk = useCompanyRisk(companyId, reference.context?.impactMaxHops ?? 3);
  const event = useEvent(eventId);
  const exposureQuery = useCompanyExposure(exposureCompanyId??companyId, reference.context?.impactMaxHops??3);
  const relationshipGraph = useCompanyNetwork(graphFocusId??companyId, graphDepth);

  const relationship = useMemo(() => relationshipGraph.data?.edges.find((edge) => edge.id === reference.context?.relationshipId), [reference.context?.relationshipId, relationshipGraph.data?.edges]);
  const exposure = useMemo(() => reference.kind==="exposure"?exposureQuery.data?.find((item) => item.exposureId === reference.id):undefined, [exposureQuery.data, reference.id,reference.kind]);
  const nodeNames = useMemo(() => Object.fromEntries((relationshipGraph.data?.nodes ?? []).map((node) => [node.id, node.label])), [relationshipGraph.data?.nodes]);

  useEffect(() => {
    const onKeyDown = (keyboardEvent: KeyboardEvent) => { if (keyboardEvent.key === "Escape" && !keyboardEvent.defaultPrevented) onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const name = relationship ? relationship.type : reference.kind === "exposure" ? reference.name ?? exposure?.eventType ?? "Risk Exposure" : company.data?.name ?? event.data?.eventType ?? reference.name ?? reference.id;
  const type = reference.kind === "relationship" ? "Relationship" : reference.kind === "exposure" ? "Exposure" : reference.entityType ?? "Unknown";
  const loading = (company.isPending && Boolean(companyId)) || (event.isPending && Boolean(eventId)) || (exposureQuery.isPending && Boolean(exposureCompanyId)) || (relationshipGraph.isPending && Boolean(graphFocusId));
  const error = (company.isError && Boolean(companyId)) || (event.isError && Boolean(eventId)) || (exposureQuery.isError && Boolean(exposureCompanyId)) || (relationshipGraph.isError && Boolean(graphFocusId));
  const evidence = event.data?.evidence;
  const actions: LiveInspectorAction[] = company.data
    ? ["Open Profile", "Explore Network", "Open Impact"]
    : event.data
      ? ["Open Event", "Open Impact"]
      : exposure
        ? ["Open Event", "Open Company", "Open Impact"]
        : reference.context?.relatedCompanyId
          ? ["Open Company"]
          : [];

  return (
    <aside className="entity-inspector" role={modal?"dialog":undefined} aria-modal={modal?true:undefined} aria-label={`${name} inspector`} tabIndex={modal?-1:undefined}>
      <div className="entity-inspector-toolbar"><div><span className="metadata-text">CONTEXT</span><span className="inspector-demo-label">LIVE DATA</span></div><button type="button" className="inspector-close-button" aria-label="Close inspector" onClick={onClose}><X size={15} /></button></div>
      <section className="inspector-identity"><div className="inspector-identity-icon">{reference.kind === "relationship" ? <GitBranch size={20} aria-hidden="true" /> : reference.kind === "exposure" ? <ShieldCheck size={20} aria-hidden="true" /> : <Building2 size={20} aria-hidden="true" />}</div><div><span>{type}</span><h2>{name}</h2><p>{reference.id}</p></div></section>

      {actions.length > 0 && <section className="inspector-actions" aria-label="Inspector actions">{actions.map((action, index) => <Button key={action} variant={index === 0 ? "primary" : "secondary"} icon={<ArrowRight size={14} />} onClick={() => onAction(action, reference)}>{action}</Button>)}</section>}

      <div className="entity-inspector-scroll">
        {loading && <section className="inspector-section" role="status"><span className="inspector-section-label">LOADING</span><span className="inspector-unavailable">Resolving canonical live context…</span></section>}
        {error && <section className="inspector-section" role="alert"><span className="inspector-section-label">UNAVAILABLE</span><span className="inspector-unavailable">This reference could not be resolved. No unrelated entity is substituted.</span></section>}

        {relationship && <section className="inspector-section"><span className="inspector-section-label">RELATIONSHIP</span><div className="inspector-field-list"><div className="inspector-field"><span>Direction</span><strong>{nodeNames[relationship.sourceId] ?? relationship.sourceId} → {nodeNames[relationship.targetId] ?? relationship.targetId}</strong></div><div className="inspector-field"><span>Type</span><strong>{relationship.type}</strong></div><div className="inspector-field"><span>Dependency weight</span><strong>{relationship.weight === undefined ? "Not available" : relationship.weight.toFixed(3)}</strong></div><div className="inspector-field"><span>Weight source</span><strong>{relationship.weightSource ?? "Not available"}</strong></div><div className="inspector-field"><span>Confidence</span><strong>{relationship.confidence === undefined ? "Not available" : `${(relationship.confidence * 100).toFixed(0)}%`}</strong></div></div></section>}

        {relationship?.evidence && <section className="inspector-section"><span className="inspector-section-label">EVIDENCE</span><div className={`evidence-availability evidence-availability--${relationship.evidence.availability.toLowerCase()}`}>{relationship.evidence.availability}</div><span className="inspector-unavailable">Source: {relationship.evidence.source ?? "Not available"}</span>{Object.entries(relationship.metadata).filter(([key,value])=>["source_type","source_document","source_document_id","filing_date","source_date","extracted_sentence","extraction_method","source_url"].includes(key)&&typeof value==="string").map(([key,value])=><div className="inspector-field" key={key}><span>{key.replaceAll("_"," ")}</span><strong>{key==="source_url"?safeHttpUrl(value)?<a href={safeHttpUrl(value)} target="_blank" rel="noreferrer">Open source</a>:"Not available":String(value)}</strong></div>)}</section>}

        {exposure && <section className="inspector-section"><span className="inspector-section-label">EXPOSURE</span><div className="inspector-field-list"><div className="inspector-field"><span>Linked Event ID</span><strong>{exposure.eventId}</strong></div><div className="inspector-field"><span>Source entity</span><strong>{exposure.sourceEntity.name}</strong></div><div className="inspector-field"><span>Target company</span><strong>{exposure.targetCompany.name}</strong></div><div className="inspector-field"><span>Hop</span><strong>{exposure.hop}</strong></div><div className="inspector-field"><span>Severity</span><strong>{exposure.severity.toUpperCase()}</strong></div><div className="inspector-field"><span>Confidence</span><strong>{exposure.confidence === undefined ? "Not available" : `${(exposure.confidence * 100).toFixed(0)}%`}</strong></div></div></section>}

        {exposure && <section className="inspector-section"><span className="inspector-section-label">RISK TRACE</span><div className="inspector-field-list"><div className="inspector-field"><span>Initial Risk</span><strong>{exposure.initialRisk.toFixed(3)}</strong></div><div className="inspector-field"><span>Path Dependency</span><strong>{exposure.combinedPathDependency.toFixed(3)}</strong></div><div className="inspector-field"><span>Distance Decay</span><strong>{exposure.distanceDecay.toFixed(3)}</strong></div><div className="inspector-field"><span>Propagated Risk</span><strong>{exposure.propagatedRisk.toFixed(3)}</strong></div></div></section>}

        {exposure?.evidence && <section className="inspector-section"><span className="inspector-section-label">EVIDENCE</span><div className={`evidence-availability evidence-availability--${exposure.evidence.availability.toLowerCase()}`}>{exposure.evidence.availability}</div><span className="inspector-unavailable">Source: {exposure.evidence.source ?? exposure.source ?? "Not available"}</span></section>}

        {reference.context?.impactOriginId && reference.context.impactOriginType && reference.context.impactPathId && <ImpactInspectorTrace reference={reference} />}

        {company.data && <section className="inspector-section"><span className="inspector-section-label">OVERVIEW</span><div className="inspector-field-list"><div className="inspector-field"><span>Legal name</span><strong>{company.data.legalName ?? "Not available"}</strong></div><div className="inspector-field"><span>Industry</span><strong>{company.data.industryIds?.join(", ")||company.data.industryId||"Not available"}</strong></div><div className="inspector-field"><span>Entity type</span><strong>{company.data.entityType ?? "Company"}</strong></div></div></section>}

        {companyRisk.data && <section className="inspector-section"><span className="inspector-section-label">CURRENT AGGREGATE RISK</span><div className="inspector-risk"><strong>{companyRisk.data.currentRisk.toFixed(3)}</strong><RiskBadge level={companyRisk.data.riskLevel} /></div><div className="inspector-field"><span>Contributing events (max {companyRisk.data.maxHops} hops)</span><strong>{companyRisk.data.contributingEventCount}</strong></div></section>}

        {company.data&&<section className="inspector-section"><span className="inspector-section-label">RECORDED CONTEXT</span><div className="inspector-field-list"><div className="inspector-field"><span>Facilities</span><strong>{company.data.facilities.join(", ")||"Not returned"}</strong></div><div className="inspector-field"><span>One-hop relationships</span><strong>{relationshipGraph.isError?"Unavailable":relationshipGraph.data?.edges.length??"Loading"}</strong></div><div className="inspector-field"><span>Returned exposure paths</span><strong>{exposureQuery.isError?"Unavailable":exposureQuery.data?.length??"Loading"}</strong></div><div className="inspector-field"><span>Seed source</span><strong>{company.data.seedSource??"Not available"}</strong></div></div></section>}
        {event.data && <section className="inspector-section"><span className="inspector-section-label">EVENT</span><div className="inspector-field-list"><div className="inspector-field"><span>Severity</span><strong>{event.data.severity.toUpperCase()}</strong></div><div className="inspector-field"><span>Classifier confidence</span><strong>{event.data.confidence === undefined ? "Not available" : `${(event.data.confidence * 100).toFixed(0)}%`}</strong></div><div className="inspector-field"><span>Timestamp</span><strong>{event.data.timestamp || "Not available"}</strong></div><div className="inspector-field"><span>Source</span><strong>{event.data.source}</strong></div></div><p className="inspector-unavailable">{event.data.description??"Description not returned"}</p>{event.data.affectedEntities.map(e=><div key={e.type+":"+e.id} className="inspector-field"><span>{e.type} (payload)</span><strong>{e.name} · {e.id}</strong></div>)}</section>}

        {event.data && <section className="inspector-section"><div className="inspector-section-heading"><span className="inspector-section-label">EVIDENCE</span><FileText size={14} aria-hidden="true" /></div><div className={`evidence-availability evidence-availability--${event.data.evidence.availability.toLowerCase()}`}>{event.data.evidence.availability}</div>{evidence?.availability !== "UNAVAILABLE" ? <><Button variant="ghost" className="inspector-evidence-toggle" onClick={()=>setEvidenceIdentity(showEvidence?null:evidenceKey)} aria-expanded={showEvidence}>View Evidence</Button>{showEvidence && <div className="inspector-evidence"><div className="inspector-evidence-field"><span>Source</span><strong>{evidence?.source ?? "Not available"}</strong></div>{safeHttpUrl(evidence?.sourceUrl)&&<a href={safeHttpUrl(evidence?.sourceUrl)} target="_blank" rel="noreferrer">Open source</a>}<div className="inspector-evidence-field"><span>Confidence</span><strong>{evidence?.confidence === undefined ? "Not available" : `${(evidence.confidence * 100).toFixed(0)}%`}</strong></div></div>}</> : <span className="inspector-unavailable">Evidence unavailable</span>}</section>}

        {reference.entityType === "Facility" && reference.kind==="entity" && <FacilityGeographyDetails facilityId={reference.id}/>}

        {reference.entityType!=="Facility" && !reference.context?.geography && !relationship && !exposure && !company.data && !event.data && !loading && !error && <section className="inspector-section"><ShieldCheck size={16} aria-hidden="true" /><span className="inspector-unavailable">No dedicated detail endpoint exists for this entity type. Search identity is preserved without inventing metadata or actions.</span></section>}
      </div>
    </aside>
  );
}
