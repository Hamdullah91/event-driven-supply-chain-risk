import { KG_NODES, KG_EDGES, DISRUPTION_SCENARIOS, type KgNode, type KgEdge, type DisruptionScenario } from "../graph-overview/graphOverviewData";
import { OVERVIEW_FIXTURE_SCENARIOS, type OverviewScenarioKey } from "./overviewFixtures";

export const FIXTURE_TO_KG_EVENT: Record<string, string> = {
  "fx-evt-001": "evt-fab18",
  "fx-evt-002": "evt-cathode",
  "fx-evt-003": "evt-titanium",
};

/** Preserve the approved H3 composition; other scenarios use their own recorded fixture scope. */
export function fixtureGraph(key: OverviewScenarioKey): { nodes: KgNode[]; edges: KgEdge[]; scenarios: DisruptionScenario[] } {
  if (key === "h3-controlled") return { nodes: KG_NODES, edges: KG_EDGES, scenarios: DISRUPTION_SCENARIOS };
  const fixture = OVERVIEW_FIXTURE_SCENARIOS[key];
  const nodes = new Map<string, KgNode>();
  const edges = new Map<string, KgEdge>();
  const scenarios: DisruptionScenario[] = [];
  function addCompany(id: string, label: string) {
    if (nodes.has(id)) return;
    const row = fixture.ranking.rows.find(r => r.companyId === id);
    const riskLevel = row?.riskLevel;
    nodes.set(id, { id, label, kind: "Company", summary: "Fixture company", source: "Controlled prototype fixture", ...(riskLevel === "CRITICAL" || riskLevel === "HIGH" || riskLevel === "MEDIUM" || riskLevel === "LOW" || riskLevel === "NONE" ? {riskLevel} : {}) });
  }
  for (const row of fixture.ranking.rows) addCompany(row.companyId, row.name);
  for (const event of fixture.events) {
    const eventId = FIXTURE_TO_KG_EVENT[event.eventId];
    const impact = fixture.impactsByEventId[event.eventId];
    const template = DISRUPTION_SCENARIOS.find(s => s.eventId === eventId);
    const eventNode = KG_NODES.find(n => n.id === eventId);
    if (!eventId || !template || !impact || !eventNode) continue;
    nodes.set(eventId, eventNode);
    const steps: DisruptionScenario["steps"] = template.steps.filter(s => s.nodeId === eventId);
    const activeEdgeIds: string[] = [];
    for (const direct of impact.directCompanies ?? []) {
      addCompany(direct.id, direct.name);
      const id = `${eventId}:affects:${direct.id}`;
      const original = KG_EDGES.find(e=>e.source===eventId && e.target===direct.id && e.type==="AFFECTS");
      if (original) {
        edges.set(id, {...original,id});
        activeEdgeIds.push(id);
      }
    }
    for (const target of impact.targets) {
      addCompany(target.company.id, target.company.name);
      const path = impact.paths.find(p => p.pathId === target.pathId);
      const trace = path?.trace;
      if (target.hop < 0 || target.hop > 3 || !path || !trace || trace.initialRisk === undefined || trace.combinedPathDependency === undefined || trace.distanceDecay === undefined || target.propagatedRisk === undefined) continue;
      const band = target.riskLevel;
      if (band !== "CRITICAL" && band !== "HIGH" && band !== "MEDIUM" && band !== "LOW" && band !== "NONE") continue;
      steps.push({ nodeId:target.company.id, column:(target.hop+1) as 1|2|3|4, hopLabel:`H${target.hop}`, riskLevel:band, initialRisk:trace.initialRisk, pathDependency:trace.combinedPathDependency, distanceDecay:trace.distanceDecay, propagatedRisk:target.propagatedRisk, pathText:path.nodes.map(n=>n.name).join(" → ") });
    }
    for (const path of impact.paths) {
      for (const node of path.nodes) if(node.id) addCompany(node.id, node.name);
      for (const edge of path.edges ?? []) {
        if (!nodes.has(edge.sourceCompanyId) || !nodes.has(edge.targetCompanyId)) continue;
        edges.set(edge.id,{ id:edge.id, source:edge.sourceCompanyId, target:edge.targetCompanyId, type:"SUPPLIES", weight:edge.dependencyWeight, sourceCitation:"Controlled prototype fixture", evidenceStatus:edge.evidence?.availability === "AVAILABLE" ? "AVAILABLE" : "PARTIAL" });
        activeEdgeIds.push(edge.id);
      }
    }
    scenarios.push({...template, steps, activeEdgeIds:[...new Set(activeEdgeIds)]});
  }
  return {nodes:[...nodes.values()],edges:[...edges.values()],scenarios};
}
