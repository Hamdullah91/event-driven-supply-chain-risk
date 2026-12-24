// Explicit deterministic UI fixtures, never a fallback for live API data.
export type PreviewSeverity = "high" | "medium" | "low" | "unknown" | "critical";
export type PreviewBand = "HIGH" | "MEDIUM" | "LOW" | "NONE" | "CRITICAL";
export type PreviewTarget = { id: string; name: string; hop: 0 | 1 | 2 | 3; score: number; path: readonly string[] };
export type PreviewEvent = { id: string; type: string; severity: PreviewSeverity; description: string; timestamp: string; confidence: number | null; targets: readonly PreviewTarget[] };
export const previewEvents: readonly PreviewEvent[] = [
  { id: "fixture-outage", type: "Facility outage", severity: "high", description: "Controlled scenario: a semiconductor production facility is temporarily unavailable.", timestamp: "2026-12-25 03:15 UTC", confidence: 0.92, targets: [
    { id: "fixture-a", name: "Example Foundry", hop: 0, score: 0.75, path: ["fixture-a"] },
    { id: "fixture-b", name: "Example Chip Design", hop: 1, score: 0.6, path: ["fixture-a", "fixture-b"] },
    { id: "fixture-c", name: "Example Module Assembly", hop: 2, score: 0.336, path: ["fixture-a", "fixture-b", "fixture-c"] },
    { id: "fixture-d", name: "Example Vehicle Systems", hop: 3, score: 0.18816, path: ["fixture-a", "fixture-b", "fixture-c", "fixture-d"] },
  ] },
  { id: "fixture-sparse", type: "Supply disruption", severity: "medium", description: "Sparse scenario: a material supply interruption with a direct company association only.", timestamp: "2026-12-25 02:20 UTC", confidence: 0.81, targets: [
    { id: "fixture-e", name: "Example Materials", hop: 0, score: 0.5, path: ["fixture-e"] },
  ] },
  { id: "fixture-regulation", type: "Regulation change", severity: "unknown", description: "Controlled scenario: a regulatory report without a returned company association.", timestamp: "2026-12-24 23:05 UTC", confidence: null, targets: [] },
  { id: "fixture-transport", type: "Supply disruption", severity: "low", description: "Controlled scenario: a component shipment delay.", timestamp: "2026-12-24 21:10 UTC", confidence: 0.76, targets: [
    { id: "fixture-f", name: "Example Components", hop: 0, score: 0.25, path: ["fixture-f"] },
  ] },
  { id: "fixture-technology", type: "Technology change", severity: "unknown", description: "Controlled scenario: a technology report with incomplete evidence.", timestamp: "2026-12-24 18:30 UTC", confidence: null, targets: [] },
];
export const previewRanking: readonly { id: string; name: string; score: number; band: PreviewBand }[] = [
  { id: "fixture-a", name: "Example Foundry", score: 0.75, band: "CRITICAL" },
  { id: "fixture-b", name: "Example Chip Design", score: 0.6, band: "HIGH" },
  { id: "fixture-e", name: "Example Materials", score: 0.5, band: "HIGH" },
  { id: "fixture-c", name: "Example Module Assembly", score: 0.336, band: "MEDIUM" },
  { id: "fixture-f", name: "Example Components", score: 0.25, band: "MEDIUM" },
  { id: "fixture-d", name: "Example Vehicle Systems", score: 0.18816, band: "LOW" },
];
export const previewIndustry = [
  { name: "Semiconductors", counts: [0, 0, 0, 1, 1] },
  { name: "EV batteries", counts: [0, 1, 1, 1, 0] },
  { name: "Aerospace / electronics", counts: [0, 0, 1, 0, 0] },
] as const;
export const previewMetrics = [
  { label: "Known companies", value: 6, detail: "Fixture company records" },
  { label: "Recorded events", value: previewEvents.length, detail: "Fixture records, all time" },
  { label: "Companies with events", value: 6, detail: "Fixture scope · H0–H3" },
  { label: "Critical model risk", value: 1, detail: "Fixture aggregate band" },
] as const;
