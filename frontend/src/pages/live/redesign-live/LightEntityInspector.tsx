import { useEffect } from "react";
import { ArrowRight, Building2, FileText, RadioTower, X } from "lucide-react";
import {
  useCompany,
  useCompanyExposure,
  useCompanyNetwork,
  useCompanyRisk,
  useEvent,
} from "../../../query/hooks";
import { safeHttpUrl } from "../../../api/safeUrl";
import type { ImpactAnalysis, SupplyChainEvent } from "../../../domain/types";
import {
  formatEventType,
  formatScore,
  formatUtcTimestamp,
  riskBandLabel,
  riskBandTone,
} from "../overview-redesign/overviewModel";
import { liveCompanyHref, liveEventsHref, liveHref } from "./liveRoutes";

export type LightInspectorState =
  | { kind: "event"; eventId: string }
  | { kind: "target"; eventId: string; companyId: string; pathId: string }
  | { kind: "company"; companyId: string }
  | null;

type Props = {
  state: NonNullable<LightInspectorState>;
  eventFallback: SupplyChainEvent | null;
  impact: ImpactAnalysis | null;
  onClose: () => void;
};

export function LightEntityInspector({ state, eventFallback, impact, onClose }: Props) {
  const companyId =
    state.kind === "company" || state.kind === "target" ? state.companyId : undefined;
  const eventId = state.kind === "event" ? state.eventId : undefined;

  const company = useCompany(companyId);
  const companyRisk = useCompanyRisk(companyId, 3);
  const exposureQuery = useCompanyExposure(companyId, 3);
  const networkQuery = useCompanyNetwork(companyId, 1);
  const eventQuery = useEvent(eventId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const resolvedEvent = eventQuery.data ?? eventFallback;
  const isCompanyView = state.kind === "company" || state.kind === "target";

  const inspectedTarget =
    state.kind === "target" && impact
      ? impact.targets.find((t) => t.company.id === state.companyId) ?? null
      : null;
  const inspectedPath =
    state.kind === "target" && impact && inspectedTarget
      ? impact.paths.find((p) => p.pathId === state.pathId) ??
        impact.paths.find((p) => p.pathId === inspectedTarget.pathId) ??
        null
      : null;

  const title = isCompanyView
    ? company.data?.name ?? inspectedTarget?.company.name ?? state.companyId
    : resolvedEvent
      ? formatEventType(resolvedEvent.eventType)
      : state.eventId;

  const canonicalId = isCompanyView ? state.companyId : state.eventId;
  const typeLabel = isCompanyView ? "COMPANY" : "EVENT";

  const openProfileHref = companyId ? liveCompanyHref(companyId) : "#";
  const exploreNetworkHref = companyId
    ? liveHref("network", { companyId, maxHops: 1 })
    : "#";
  const openImpactHref =
    state.kind === "target"
      ? liveHref("network", {
          mode: "impact",
          eventId: state.eventId,
          targetId: state.companyId,
          pathId: state.pathId,
          maxHops: 3,
        })
      : state.kind === "company"
        ? liveHref("network", {
            mode: "impact",
            focusType: "Company",
            focusId: state.companyId,
            maxHops: 3,
          })
        : liveHref("network", {
            mode: "impact",
            eventId: state.eventId,
            maxHops: 3,
          });

  return (
    <aside
      className="ov-inspector lv2-entity-inspector"
      role="dialog"
      aria-modal="false"
      aria-label={`${title} inspector`}
    >
      {/* Top context toolbar */}
      <div className="lv2-ei-toolbar">
        <div className="lv2-ei-context">
          <span className="lv2-ei-meta">CONTEXT</span>
          <span className="ov-badge" data-tone="low">
            LIVE DATA
          </span>
        </div>
        <button
          type="button"
          className="ov-icon-btn"
          aria-label="Close inspector"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      {/* Identity block */}
      <section className="lv2-ei-identity">
        <div className="lv2-ei-icon" aria-hidden="true">
          {isCompanyView ? <Building2 size={18} /> : <RadioTower size={18} />}
        </div>
        <div className="lv2-ei-id-text">
          <span className="lv2-ei-type">{typeLabel}</span>
          <h2 className="lv2-ei-name">{title}</h2>
          <p className="lv2-ei-id ov-num">{canonicalId}</p>
        </div>
      </section>

      {/* Primary actions — exact order from main LiveEntityInspector */}
      {isCompanyView ? (
        <section className="lv2-ei-actions" aria-label="Inspector actions">
          <a className="ov-btn ov-btn-primary lv2-ei-action-btn" href={openProfileHref}>
            <ArrowRight size={13} aria-hidden="true" />
            Open Profile
          </a>
          <a className="ov-btn lv2-ei-action-btn" href={exploreNetworkHref}>
            <ArrowRight size={13} aria-hidden="true" />
            Explore Network
          </a>
          <a className="ov-btn lv2-ei-action-btn lv2-ei-action-wide" href={openImpactHref}>
            <ArrowRight size={13} aria-hidden="true" />
            Open Impact
          </a>
        </section>
      ) : (
        <section className="lv2-ei-actions" aria-label="Inspector actions">
          <a
            className="ov-btn ov-btn-primary lv2-ei-action-btn"
            href={liveEventsHref(state.eventId)}
          >
            <ArrowRight size={13} aria-hidden="true" />
            Open Event
          </a>
          <a className="ov-btn lv2-ei-action-btn" href={openImpactHref}>
            <ArrowRight size={13} aria-hidden="true" />
            Open Impact
          </a>
        </section>
      )}

      {/* Scrollable light-themed detail sections */}
      <div className="lv2-ei-scroll">
        {isCompanyView && (
          <>
            {/* OVERVIEW */}
            <section className="lv2-ei-section">
              <div className="lv2-ei-section-label">OVERVIEW</div>
              {company.isPending ? (
                <div className="lv2-ei-muted">Loading canonical details…</div>
              ) : company.isError ? (
                <div className="lv2-ei-muted lv2-error">Company details unavailable.</div>
              ) : (
                <dl className="lv2-ei-dl">
                  <dt>Legal name</dt>
                  <dd>{company.data?.legalName ?? "Not available"}</dd>
                  <dt>Industry</dt>
                  <dd>
                    {company.data?.industryIds?.join(", ") ||
                      company.data?.industryId ||
                      "Not available"}
                  </dd>
                  <dt>Entity type</dt>
                  <dd>{company.data?.entityType ?? "Company"}</dd>
                </dl>
              )}
            </section>

            {/* CURRENT AGGREGATE RISK */}
            <section className="lv2-ei-section">
              <div className="lv2-ei-section-label">CURRENT AGGREGATE RISK</div>
              {companyRisk.isPending ? (
                <div className="lv2-ei-muted">Loading aggregate risk…</div>
              ) : companyRisk.isError ? (
                <div className="lv2-ei-muted lv2-error">Risk summary unavailable.</div>
              ) : companyRisk.data ? (
                <>
                  <div className="lv2-ei-risk-row">
                    <strong className="lv2-ei-risk-score ov-num">
                      {formatScore(companyRisk.data.currentRisk)}
                    </strong>
                    <span
                      className="ov-badge"
                      data-tone={riskBandTone(companyRisk.data.riskLevel)}
                    >
                      {riskBandLabel(companyRisk.data.riskLevel)}
                    </span>
                  </div>
                  <dl className="lv2-ei-dl">
                    <dt>Contributing events (max {companyRisk.data.maxHops} hops)</dt>
                    <dd className="ov-num">{companyRisk.data.contributingEventCount}</dd>
                  </dl>
                </>
              ) : null}
            </section>

            {/* RECORDED CONTEXT */}
            <section className="lv2-ei-section">
              <div className="lv2-ei-section-label">RECORDED CONTEXT</div>
              <dl className="lv2-ei-dl">
                <dt>Facilities</dt>
                <dd>{company.data?.facilities.join(", ") || "Not returned"}</dd>
                <dt>One-hop relationships</dt>
                <dd className="ov-num">
                  {networkQuery.isError
                    ? "Unavailable"
                    : networkQuery.data?.edges.length ?? "Loading"}
                </dd>
                <dt>Returned exposure paths</dt>
                <dd className="ov-num">
                  {exposureQuery.isError
                    ? "Unavailable"
                    : exposureQuery.data?.length ?? "Loading"}
                </dd>
                <dt>Seed source</dt>
                <dd>{company.data?.seedSource ?? "Not available"}</dd>
              </dl>
            </section>

            {/* IMPACT TRACE (shown when selected from an Impact DAG path) */}
            {state.kind === "target" && inspectedTarget && inspectedPath && (
              <section className="lv2-ei-section">
                <div className="lv2-ei-section-label">IMPACT TRACE</div>
                <dl className="lv2-ei-dl">
                  <dt>Hop</dt>
                  <dd className="ov-num">H{inspectedTarget.hop}</dd>
                  <dt>Initial (R0)</dt>
                  <dd className="ov-num">{formatScore(inspectedPath.trace.initialRisk)}</dd>
                  <dt>Dependency</dt>
                  <dd className="ov-num">
                    {formatScore(inspectedPath.trace.combinedPathDependency)}
                  </dd>
                  <dt>Decay</dt>
                  <dd className="ov-num">{formatScore(inspectedPath.trace.distanceDecay)}</dd>
                  <dt>Propagated</dt>
                  <dd className="ov-num" style={{ fontWeight: 700 }}>
                    {formatScore(inspectedTarget.propagatedRisk)}
                  </dd>
                </dl>
                <div className="lv2-ei-path">
                  {inspectedPath.nodes.map((n) => n.name).join(" → ")}
                </div>
                {inspectedPath.edges && inspectedPath.edges.length > 0 && (
                  <ul className="lv2-ei-evidence-list">
                    {inspectedPath.edges.map((edge) => (
                      <li key={edge.id}>
                        <span>
                          {edge.sourceCompanyId} → {edge.targetCompanyId} (w=
                          {edge.dependencyWeight}, {edge.weightSource})
                        </span>
                        {edge.evidence?.source && (
                          <div className="lv2-ei-muted">
                            {edge.evidence.source}
                            {safeHttpUrl(edge.evidence.sourceUrl) && (
                              <>
                                {" · "}
                                <a
                                  className="ov-link"
                                  href={safeHttpUrl(edge.evidence.sourceUrl)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Open source
                                </a>
                              </>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}

        {!isCompanyView && resolvedEvent && (
          <>
            <section className="lv2-ei-section">
              <div className="lv2-ei-section-label">EVENT</div>
              <p className="lv2-ei-desc">
                {resolvedEvent.description ?? "Description not returned."}
              </p>
              <dl className="lv2-ei-dl">
                <dt>Severity</dt>
                <dd>
                  <span
                    className="ov-badge"
                    data-tone={riskBandTone(resolvedEvent.severity)}
                  >
                    {riskBandLabel(resolvedEvent.severity)}
                  </span>
                </dd>
                <dt>Classifier confidence</dt>
                <dd className="ov-num">
                  {resolvedEvent.confidence !== undefined
                    ? `${Math.round(resolvedEvent.confidence * 100)}%`
                    : "Not available"}
                </dd>
                <dt>Timestamp</dt>
                <dd>{formatUtcTimestamp(resolvedEvent.timestamp)}</dd>
                <dt>Source</dt>
                <dd>{resolvedEvent.source}</dd>
              </dl>
            </section>

            <section className="lv2-ei-section">
              <div className="lv2-ei-section-head">
                <span className="lv2-ei-section-label">EVIDENCE</span>
                <FileText size={13} aria-hidden="true" />
              </div>
              <div className="lv2-ei-evidence-row">
                <span
                  className="ov-badge"
                  data-tone={
                    resolvedEvent.evidence?.availability === "AVAILABLE"
                      ? "low"
                      : resolvedEvent.evidence?.availability === "PARTIAL"
                        ? "medium"
                        : "none"
                  }
                >
                  {resolvedEvent.evidence?.availability ?? "UNAVAILABLE"}
                </span>
                {safeHttpUrl(resolvedEvent.sourceUrl) && (
                  <a
                    className="ov-link"
                    href={safeHttpUrl(resolvedEvent.sourceUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open source
                  </a>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
