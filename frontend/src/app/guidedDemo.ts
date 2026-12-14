import { api } from "../api/endpoints";
import { adaptCompanyExposure, adaptEvent, adaptEventBlastRadius, adaptSearchResult } from "../api/adapters";
import type { ImpactAnalysis, SupplyChainEvent } from "../domain/types";

export type GuidedScenario = {
  eventId: string; targetId: string; pathId: string; targetName: string;
  sourceName: string; controlled: boolean; question: string;
};

export function verifyGuidedScenario(event: SupplyChainEvent, impact: ImpactAnalysis, sourceId: string, targetId: string, controlled: boolean): GuidedScenario | undefined {
  if (event.eventType !== "FACILITY_OUTAGE" || event.severity !== "high" ||
      impact.origin.kind !== "Event" || impact.origin.id !== event.eventId ||
      impact.metricType !== "PROPAGATED_RISK" || impact.maxHops !== 3) return;
  if (controlled && !event.source.startsWith("TEST Phase 4G")) return;
  if (!controlled && (event.source.startsWith("TEST Phase 4G") || sourceId.startsWith("p4g-") || targetId.startsWith("p4g-"))) return;
  const origin = impact.targets.find(t => t.company.id === sourceId && t.hop === 0);
  const target = impact.targets.find(t => t.company.id === targetId && t.hop === (controlled ? 3 : 1));
  if (!origin || !target || !(target.propagatedRisk !== undefined && target.propagatedRisk > 0)) return;
  const path = impact.paths.find(p => p.pathId === target.pathId);
  if (!path || path.nodes[0]?.id !== sourceId || path.nodes.at(-1)?.id !== targetId || path.nodes.length !== target.hop + 1) return;
  return { eventId: event.eventId, targetId, pathId: target.pathId, targetName: target.company.name,
    sourceName: origin.company.name, controlled,
    question: "Why is " + target.company.name + " exposed to risk from the " + origin.company.name + " facility outage?" };
}

async function resolveCompany(query: string, matches: (name: string) => boolean): Promise<string> {
  const results = (await api.search(query, 25)).results.map(adaptSearchResult);
  const ids = [...new Set(results.filter(r => r.entity.type === "Company" && matches(r.entity.name)).map(r => r.entity.id))];
  if (ids.length !== 1) throw new Error("Expected exactly one live Company match for " + query + ".");
  return ids[0];
}

export async function loadGuidedScenario(controlled: boolean): Promise<GuidedScenario> {
  const [sourceId, targetId] = controlled ? ["p4g-a", "p4g-d"] : await Promise.all([
    resolveCompany("TSMC", name => /^(TSMC|Taiwan Semiconductor(?: Manufacturing Company)?)(?:[ ,.].*)?$/i.test(name)),
    resolveCompany("NVIDIA", name => /^NVIDIA(?: Corporation| Corp\.?)?$/i.test(name)),
  ]);
  const exposures = adaptCompanyExposure(await api.getCompanyExposure(targetId, 3));
  const candidates = exposures.filter(e => e.sourceEntity.id === sourceId && e.eventType === "FACILITY_OUTAGE" && e.severity === "high" && e.hop === (controlled ? 3 : 1))
    .sort((a, b) => (b.timestamp ?? "").localeCompare(a.timestamp ?? "") || a.eventId.localeCompare(b.eventId));
  for (const id of [...new Set(candidates.map(e => e.eventId))].slice(0, 10)) {
    const [event, impact] = await Promise.all([api.getEvent(id).then(adaptEvent), api.getEventBlastRadius(id, 3).then(adaptEventBlastRadius)]);
    const scenario = verifyGuidedScenario(event, impact, sourceId, targetId, controlled);
    if (scenario) return scenario;
  }
  throw new Error(controlled ? "No verified controlled H0–H3 event. Start the isolated Phase 4G runtime and trigger its high event first." : "No verified high-severity TSMC facility outage exposing NVIDIA at H1 in the returned data. No other event or demo fixture substituted.");
}

export function guidedSteps(s: GuidedScenario) {
  const id = encodeURIComponent(s.eventId), target = encodeURIComponent(s.targetId);
  return [
    { label: "Events", url: "/events/" + id },
    { label: "Blast Radius", url: "/network?mode=impact&focusType=Event&focusId=" + id + "&eventId=" + id + "&maxHops=3&targetId=" + target + "&pathId=" + encodeURIComponent(s.pathId) },
    { label: "Risk Analysis", url: "/risk-analysis?companyId=" + target + "&maxHops=3" },
    ...(!s.controlled ? [{ label: "Intelligence", url: "/intelligence" }] : []),
  ];
}
