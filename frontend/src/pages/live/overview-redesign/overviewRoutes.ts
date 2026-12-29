/**
 * Canonical navigation helpers for the experimental Overview redesign.
 * Uses existing HashRouter destination contracts without modifying shared routes.
 */

export const EXPERIMENT_OVERVIEW_PATH = "/experiment/overview";

export type OverviewDestination = {
  key: "overview" | "events" | "network" | "companies" | "risk-analysis" | "intelligence";
  label: string;
  href: string;
  active?: boolean;
};

export const HEADER_DESTINATIONS: OverviewDestination[] = [
  { key: "overview", label: "Overview", href: "#/experiment/overview", active: true },
  { key: "events", label: "Events", href: "#/experiment/events" },
  { key: "network", label: "Network", href: "#/experiment/network" },
  { key: "companies", label: "Companies", href: "#/experiment/companies" },
  { key: "risk-analysis", label: "Risk Analysis", href: "#/experiment/risk-analysis" },
  { key: "intelligence", label: "Intelligence", href: "#/experiment/intelligence" },
];

export function eventDetailHref(eventId: string): string {
  return `#/events/${encodeURIComponent(eventId)}`;
}

export function eventNetworkHref(
  eventId: string,
  options?: { targetId?: string; pathId?: string; maxHops?: number },
): string {
  const params = new URLSearchParams({
    mode: "impact",
    focusType: "Event",
    focusId: eventId,
    eventId,
    maxHops: String(options?.maxHops ?? 3),
  });
  if (options?.targetId) params.set("targetId", options.targetId);
  if (options?.pathId) params.set("pathId", options.pathId);
  return `#/network?${params.toString()}`;
}

export function companyRiskAnalysisHref(companyId: string, maxHops = 3): string {
  const params = new URLSearchParams({
    companyId,
    maxHops: String(maxHops),
  });
  return `#/risk-analysis?${params.toString()}`;
}

export function companyDetailHref(companyId: string): string {
  return `#/companies/${encodeURIComponent(companyId)}`;
}

export function industryHeatmapHref(): string {
  return "#/risk-analysis?lens=heatmap";
}

export function experimentOverviewHref(params?: {
  scenario?: string;
  eventId?: string;
  targetId?: string;
  pathId?: string;
}): string {
  const query = new URLSearchParams();
  if (params?.scenario) query.set("scenario", params.scenario);
  if (params?.eventId) query.set("eventId", params.eventId);
  if (params?.targetId) query.set("targetId", params.targetId);
  if (params?.pathId) query.set("pathId", params.pathId);
  const qs = query.toString();
  return qs ? `#${EXPERIMENT_OVERVIEW_PATH}?${qs}` : `#${EXPERIMENT_OVERVIEW_PATH}`;
}

/** Preview-only navigation: retain the explicit fixture scenario and identity. */
export function experimentEventsHref(scenario: string, eventId?: string): string {
  const params = new URLSearchParams({ scenario });
  if (eventId) params.set("eventId", eventId);
  return "#/experiment/events?" + params.toString();
}

export function experimentNetworkHref(scenario: string, options?: {eventId?: string; companyId?: string; targetId?: string; pathId?: string; mode?: "structure" | "impact"; maxHops?: number}): string {
  const params = new URLSearchParams({scenario, mode:options?.mode ?? (options?.eventId ? "impact" : "structure")});
  if (options?.eventId) params.set("eventId",options.eventId);
  if (options?.companyId) params.set("companyId",options.companyId);
  if (options?.targetId) params.set("targetId",options.targetId);
  if (options?.pathId) params.set("pathId",options.pathId);
  if (options?.maxHops) params.set("maxHops",String(options.maxHops));
  return "#/experiment/network?" + params.toString();
}
export function experimentCompaniesHref(scenario: string, companyId?: string): string {
  const params = new URLSearchParams({scenario});
  if (companyId) params.set("companyId",companyId);
  return "#/experiment/companies?" + params.toString();
}
export function experimentNavHref(destination: OverviewDestination, scenario: string): string {
  switch(destination.key) {
    case "overview": return experimentOverviewHref({scenario});
    case "events": return experimentEventsHref(scenario);
    case "network": return experimentNetworkHref(scenario);
    case "companies": return experimentCompaniesHref(scenario);
    case "risk-analysis": return experimentRiskHref(scenario);
    case "intelligence": return experimentIntelligenceHref(scenario);
    default: return destination.href;
  }
}

export function experimentRiskHref(scenario: string, options?: {companyId?: string; lens?: "ranking"|"heatmap"|"geography"|"exposure"}): string {
  const params = new URLSearchParams({scenario});
  if (options?.companyId) params.set("companyId",options.companyId);
  if (options?.lens) params.set("lens",options.lens);
  return "#/experiment/risk-analysis?" + params.toString();
}
export function experimentIntelligenceHref(scenario: string): string {
  return "#/experiment/intelligence?" + new URLSearchParams({scenario}).toString();
}
