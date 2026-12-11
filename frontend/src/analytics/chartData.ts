import type { ExposureContribution, ImpactAnalysis, RiskHistory } from "../domain/types";

export const riskNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
export const scoreText = (value: unknown) => riskNumber(value)?.toFixed(3) ?? "Not available";

export function historyChartData(history: RiskHistory) {
  return history.points.map((point, index) => ({...point, index, time: Date.parse(point.timestamp),
    score: riskNumber(point.currentRisk)})).sort((a,b)=>a.time-b.time || a.index-b.index);
}

export function hopChartData(impact: ImpactAnalysis) {
  const seen = new Set<string>();
  const rows = [0,1,2,3].map(hop=>({hop,label:"H"+hop,count:hop<=impact.maxHops && (impact.origin.kind==="Event" || hop>0) ? 0 as number|null : null}));
  for (const target of impact.targets) {
    if (!target.company.id || seen.has(target.company.id) || !Number.isInteger(target.hop) || rows[target.hop]?.count == null) {
      throw new Error("Invalid or duplicate representative company/hop in Impact response.");
    }
    seen.add(target.company.id);
    rows[target.hop].count!++;
  }
  if (impact.hopCounts) for (const row of rows) {
    const reported = impact.hopCounts[String(row.hop)];
    if (reported !== undefined && reported !== row.count) throw new Error("Returned hop count does not match unique representatives.");
  }
  return rows;
}

export function contributionChartData(exposures: ExposureContribution[]) {
  // Backend order retained; occurrence index disambiguates parallel returned
  // paths with identical generated display identity. Never use it as Event ID.
  return exposures.map((item,index)=>({item,key:JSON.stringify([item.exposureId,item.eventId,item.initialRisk,item.combinedPathDependency,item.distanceDecay,item.propagatedRisk,index]),score:riskNumber(item.propagatedRisk),
    label:(index+1)+". "+(item.eventType ?? "Event")+" · H"+item.hop}));
}
