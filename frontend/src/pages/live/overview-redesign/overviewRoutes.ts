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
  { key: "network", label: "Network", href: "#/network" },
  { key: "companies", label: "Companies", href: "#/companies" },
  { key: "risk-analysis", label: "Risk Analysis", href: "#/risk-analysis" },
  { key: "intelligence", label: "Intelligence", href: "#/intelligence" },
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
