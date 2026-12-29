export type GraphEntityKind = "Company" | "Event" | "Facility" | "Material" | "Product";
export type RiskBand = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "NONE";

export type KgNode = {
  id: string;
  label: string;
  kind: GraphEntityKind;
  industry?: string;
  country?: string;
  riskLevel?: RiskBand;
  baseRisk?: number;
  summary: string;
  source: string;
  timestamp?: string;
  confidence?: number;
};

export type KgEdge = {
  id: string;
  source: string;
  target: string;
  type: "SUPPLIES" | "AFFECTS" | "OPERATES" | "DEPENDS_ON" | "PRODUCES";
  weight: number;
  sourceCitation: string;
  evidenceStatus: "AVAILABLE" | "PARTIAL";
};

export type DisruptionStep = {
  nodeId: string;
  column: 0 | 1 | 2 | 3 | 4; // 0=Event, 1=H0 Direct, 2=H1, 3=H2, 4=H3
  hopLabel: string;
  riskLevel: RiskBand;
  initialRisk: number;
  pathDependency: number;
  distanceDecay: number;
  propagatedRisk: number;
  pathText: string;
};

export type DisruptionScenario = {
  eventId: string;
  title: string;
  eventType: string;
  severity: RiskBand;
  dateLabel: string;
  timestampUtc: string;
  confidence: number;
  source: string;
  description: string;
  steps: DisruptionStep[];
  activeEdgeIds: string[];
  /** Default full-network coordinates (normalized around 0,0) for instant clean settle */
};

export const KG_NODES: KgNode[] = [
  // Events
  {
    id: "evt-fab18",
    label: "Fab 18 Outage",
    kind: "Event",
    riskLevel: "CRITICAL",
    baseRisk: 1.0,
    summary:
      "Power substation fault halted EUV lithography bays at Tainan Fab 18 for an estimated 48-hour recovery window.",
    source: "Simulated SEC / IR Filing",
    timestamp: "2026-12-24T14:20:00Z",
    confidence: 0.92,
  },
  {
    id: "evt-cathode",
    label: "Export Restriction",
    kind: "Event",
    riskLevel: "HIGH",
    baseRisk: 0.75,
    summary:
      "Updated export licensing thresholds impacting high-purity cathode precursor shipments for EV battery pack assembly.",
    source: "Simulated Regulatory Filing",
    timestamp: "2026-12-23T09:10:00Z",
    confidence: 0.86,
  },
  {
    id: "evt-titanium",
    label: "Forge Delay",
    kind: "Event",
    riskLevel: "MEDIUM",
    baseRisk: 0.5,
    summary:
      "Titanium fastener forge inspection delay reported by tier-2 aerospace subassembly supplier affecting delivery schedules.",
    source: "Simulated Industry Wire",
    timestamp: "2026-12-22T18:45:00Z",
    confidence: 0.78,
  },

  // Semiconductor chain
  {
    id: "cmp-tsmc",
    label: "TSMC",
    kind: "Company",
    industry: "Semiconductors",
    country: "Taiwan",
    riskLevel: "CRITICAL",
    baseRisk: 1.0,
    summary: "Leading-edge pure-play foundry supplying advanced 3nm/5nm wafers globally.",
    source: "SEC 20-F Filing (simulated)",
  },
  {
    id: "cmp-asml",
    label: "ASML",
    kind: "Company",
    industry: "Semiconductors",
    country: "Netherlands",
    riskLevel: "LOW",
    baseRisk: 0.25,
    summary: "Sole supplier of EUV lithography systems used in leading-edge semiconductor fabrication.",
    source: "Annual Report (simulated)",
  },
  {
    id: "cmp-nvidia",
    label: "NVIDIA",
    kind: "Company",
    industry: "Semiconductors",
    country: "United States",
    riskLevel: "CRITICAL",
    baseRisk: 0.85,
    summary: "AI accelerator and GPU designer with high concentration on TSMC advanced nodes.",
    source: "SEC 10-K Filing (simulated)",
  },
  {
    id: "cmp-apple",
    label: "Apple",
    kind: "Company",
    industry: "Semiconductors",
    country: "United States",
    riskLevel: "HIGH",
    baseRisk: 0.72,
    summary: "Consumer electronics OEM relying on TSMC custom silicon for mobile and desktop devices.",
    source: "SEC 10-K Filing (simulated)",
  },
  {
    id: "cmp-amd",
    label: "AMD",
    kind: "Company",
    industry: "Semiconductors",
    country: "United States",
    riskLevel: "HIGH",
    baseRisk: 0.68,
    summary: "Data-center CPU and GPU designer sourcing leading-edge dies from TSMC.",
    source: "SEC 10-K Filing (simulated)",
  },
  {
    id: "cmp-foxconn",
    label: "Foxconn",
    kind: "Company",
    industry: "Electronics",
    country: "Taiwan",
    riskLevel: "MEDIUM",
    baseRisk: 0.403,
    summary: "Primary electronics manufacturing partner assembling smartphones and enterprise servers.",
    source: "IR Disclosure (simulated)",
  },
  {
    id: "cmp-supermicro",
    label: "Supermicro",
    kind: "Company",
    industry: "Electronics",
    country: "United States",
    riskLevel: "MEDIUM",
    baseRisk: 0.357,
    summary: "High-density AI server manufacturer integrating GPU modules for cloud providers.",
    source: "Automated NLP Extraction (simulated)",
  },
  {
    id: "cmp-dell",
    label: "Dell Tech",
    kind: "Company",
    industry: "Electronics",
    country: "United States",
    riskLevel: "LOW",
    baseRisk: 0.141,
    summary: "Global enterprise PC and server vendor downstream of Foxconn assembly lines.",
    source: "IR Disclosure (simulated)",
  },
  {
    id: "cmp-hp",
    label: "HP Inc.",
    kind: "Company",
    industry: "Electronics",
    country: "United States",
    riskLevel: "LOW",
    baseRisk: 0.119,
    summary: "Enterprise computing OEM sourcing server and workstation subsystems.",
    source: "Automated NLP Extraction (simulated)",
  },

  // EV Battery chain
  {
    id: "cmp-catl",
    label: "CATL",
    kind: "Company",
    industry: "EV Batteries",
    country: "China",
    riskLevel: "CRITICAL",
    baseRisk: 0.75,
    summary: "World's largest lithium-ion battery manufacturer supplying global EV automakers.",
    source: "OpenDART / Annual Filing (simulated)",
  },
  {
    id: "cmp-tesla",
    label: "Tesla",
    kind: "Company",
    industry: "EV Batteries",
    country: "United States",
    riskLevel: "HIGH",
    baseRisk: 0.563,
    summary: "Electric vehicle OEM integrating LFP and NMC battery cells from CATL.",
    source: "SEC 10-K Filing (simulated)",
  },
  {
    id: "cmp-rivian",
    label: "Rivian",
    kind: "Company",
    industry: "EV Batteries",
    country: "United States",
    riskLevel: "LOW",
    baseRisk: 0.236,
    summary: "EV truck and van manufacturer exposed to shared battery module supply constraints.",
    source: "Automated NLP Extraction (simulated)",
  },
  {
    id: "cmp-ford",
    label: "Ford EV",
    kind: "Company",
    industry: "EV Batteries",
    country: "United States",
    riskLevel: "MEDIUM",
    baseRisk: 0.315,
    summary: "Automotive OEM licensing battery cell technology and cathode supply agreements.",
    source: "SEC 10-K Filing (simulated)",
  },

  // Aerospace chain
  {
    id: "cmp-honeywell",
    label: "Honeywell",
    kind: "Company",
    industry: "Aerospace",
    country: "United States",
    riskLevel: "MEDIUM",
    baseRisk: 0.5,
    summary: "Tier-1 aerospace avionics, propulsion, and structural fastener supplier.",
    source: "SEC 10-K Filing (simulated)",
  },
  {
    id: "cmp-boeing",
    label: "Boeing",
    kind: "Company",
    industry: "Aerospace",
    country: "United States",
    riskLevel: "MEDIUM",
    baseRisk: 0.3,
    summary: "Commercial aircraft OEM dependent on certified titanium and avionics subassemblies.",
    source: "SEC 10-K Filing (simulated)",
  },
  {
    id: "cmp-airbus",
    label: "Airbus",
    kind: "Company",
    industry: "Aerospace",
    country: "France",
    riskLevel: "LOW",
    baseRisk: 0.195,
    summary: "Global aerospace OEM sharing overlapping tier-2 fastener and sensor suppliers.",
    source: "IR Disclosure (simulated)",
  },

  // Facilities & Materials (context nodes in full graph)
  {
    id: "fac-fab18",
    label: "Fab 18 Tainan",
    kind: "Facility",
    country: "Taiwan",
    summary: "TSMC's flagship 3nm/5nm fabrication campus located in Southern Taiwan Science Park.",
    source: "Official IR Release (simulated)",
  },
  {
    id: "mat-wafer",
    label: "EUV Wafers",
    kind: "Material",
    summary: "300mm silicon wafers processed using extreme ultraviolet lithography.",
    source: "Supply Taxonomy (simulated)",
  },
  {
    id: "mat-lithium",
    label: "Lithium Cathode",
    kind: "Material",
    summary: "High-purity cathode precursor material required for EV battery cells.",
    source: "Supply Taxonomy (simulated)",
  },
  {
    id: "mat-titanium",
    label: "Titanium Alloy",
    kind: "Material",
    summary: "Aerospace-grade Ti-6Al-4V used in structural airframe fasteners.",
    source: "Supply Taxonomy (simulated)",
  },
];

export const KG_EDGES: KgEdge[] = [
  // Event -> H0 AFFECTS
  {
    id: "e-evt1-tsmc",
    source: "evt-fab18",
    target: "cmp-tsmc",
    type: "AFFECTS",
    weight: 1.0,
    sourceCitation: "Simulated SEC / IR Filing",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-evt2-catl",
    source: "evt-cathode",
    target: "cmp-catl",
    type: "AFFECTS",
    weight: 0.75,
    sourceCitation: "Simulated Regulatory Filing",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-evt3-hon",
    source: "evt-titanium",
    target: "cmp-honeywell",
    type: "AFFECTS",
    weight: 0.5,
    sourceCitation: "Simulated Industry Wire",
    evidenceStatus: "AVAILABLE",
  },

  // Semiconductor SUPPLIES chain (H0 -> H1 -> H2 -> H3)
  {
    id: "e-asml-tsmc",
    source: "cmp-asml",
    target: "cmp-tsmc",
    type: "SUPPLIES",
    weight: 0.9,
    sourceCitation: "SEC 20-F Filing (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-tsmc-nvda",
    source: "cmp-tsmc",
    target: "cmp-nvidia",
    type: "SUPPLIES",
    weight: 0.85,
    sourceCitation: "SEC 10-K Filing (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-tsmc-aapl",
    source: "cmp-tsmc",
    target: "cmp-apple",
    type: "SUPPLIES",
    weight: 0.72,
    sourceCitation: "SEC 10-K Filing (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-tsmc-amd",
    source: "cmp-tsmc",
    target: "cmp-amd",
    type: "SUPPLIES",
    weight: 0.68,
    sourceCitation: "SEC 10-K Filing (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-aapl-fox",
    source: "cmp-apple",
    target: "cmp-foxconn",
    type: "SUPPLIES",
    weight: 0.8,
    sourceCitation: "IR Disclosure (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-nvda-smci",
    source: "cmp-nvidia",
    target: "cmp-supermicro",
    type: "SUPPLIES",
    weight: 0.6,
    sourceCitation: "Automated NLP Extraction (simulated)",
    evidenceStatus: "PARTIAL",
  },
  {
    id: "e-amd-smci",
    source: "cmp-amd",
    target: "cmp-supermicro",
    type: "SUPPLIES",
    weight: 0.45,
    sourceCitation: "Automated NLP Extraction (simulated)",
    evidenceStatus: "PARTIAL",
  },
  {
    id: "e-fox-dell",
    source: "cmp-foxconn",
    target: "cmp-dell",
    type: "SUPPLIES",
    weight: 0.5,
    sourceCitation: "IR Disclosure (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-smci-hp",
    source: "cmp-supermicro",
    target: "cmp-hp",
    type: "SUPPLIES",
    weight: 0.48,
    sourceCitation: "Automated NLP Extraction (simulated)",
    evidenceStatus: "PARTIAL",
  },

  // EV Battery chain
  {
    id: "e-catl-tsla",
    source: "cmp-catl",
    target: "cmp-tesla",
    type: "SUPPLIES",
    weight: 0.75,
    sourceCitation: "OpenDART Filing (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-catl-ford",
    source: "cmp-catl",
    target: "cmp-ford",
    type: "SUPPLIES",
    weight: 0.6,
    sourceCitation: "SEC 10-K Filing (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-tsla-rivn",
    source: "cmp-tesla",
    target: "cmp-rivian",
    type: "SUPPLIES",
    weight: 0.6,
    sourceCitation: "Automated NLP Extraction (simulated)",
    evidenceStatus: "PARTIAL",
  },

  // Aerospace chain
  {
    id: "e-hon-ba",
    source: "cmp-honeywell",
    target: "cmp-boeing",
    type: "SUPPLIES",
    weight: 0.6,
    sourceCitation: "SEC 10-K Filing (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-hon-air",
    source: "cmp-honeywell",
    target: "cmp-airbus",
    type: "SUPPLIES",
    weight: 0.39,
    sourceCitation: "IR Disclosure (simulated)",
    evidenceStatus: "AVAILABLE",
  },

  // Cross-industry bridge & context edges (makes default network visibly interconnected!)
  {
    id: "e-nvda-tsla",
    source: "cmp-nvidia",
    target: "cmp-tesla",
    type: "SUPPLIES",
    weight: 0.42,
    sourceCitation: "IR Disclosure (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-hon-ford",
    source: "cmp-honeywell",
    target: "cmp-ford",
    type: "SUPPLIES",
    weight: 0.28,
    sourceCitation: "Supply Taxonomy (simulated)",
    evidenceStatus: "PARTIAL",
  },
  {
    id: "e-tsmc-fab18",
    source: "cmp-tsmc",
    target: "fac-fab18",
    type: "OPERATES",
    weight: 0.95,
    sourceCitation: "Official IR Release (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-fab18-wafer",
    source: "fac-fab18",
    target: "mat-wafer",
    type: "PRODUCES",
    weight: 0.9,
    sourceCitation: "Supply Taxonomy (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-catl-lithium",
    source: "cmp-catl",
    target: "mat-lithium",
    type: "DEPENDS_ON",
    weight: 0.88,
    sourceCitation: "Supply Taxonomy (simulated)",
    evidenceStatus: "AVAILABLE",
  },
  {
    id: "e-hon-titanium",
    source: "cmp-honeywell",
    target: "mat-titanium",
    type: "DEPENDS_ON",
    weight: 0.82,
    sourceCitation: "Supply Taxonomy (simulated)",
    evidenceStatus: "AVAILABLE",
  },
];

export const DISRUPTION_SCENARIOS: DisruptionScenario[] = [
  {
    eventId: "evt-fab18",
    title: "TSMC Fab 18 Outage",
    eventType: "Facility Outage",
    severity: "CRITICAL",
    dateLabel: "Dec 24, 2026",
    timestampUtc: "2026-12-24 14:20 UTC",
    confidence: 0.92,
    source: "Simulated SEC / IR Filing",
    description:
      "Power substation fault halted EUV lithography bays at Tainan Fab 18 for an estimated 48-hour recovery window.",
    activeEdgeIds: [
      "e-evt1-tsmc",
      "e-tsmc-nvda",
      "e-tsmc-aapl",
      "e-tsmc-amd",
      "e-aapl-fox",
      "e-nvda-smci",
      "e-amd-smci",
      "e-fox-dell",
      "e-smci-hp",
    ],
    steps: [
      {
        nodeId: "evt-fab18",
        column: 0,
        hopLabel: "Origin",
        riskLevel: "CRITICAL",
        initialRisk: 1.0,
        pathDependency: 1.0,
        distanceDecay: 1.0,
        propagatedRisk: 1.0,
        pathText: "Fab 18 Outage",
      },
      {
        nodeId: "cmp-tsmc",
        column: 1,
        hopLabel: "H0 · Direct",
        riskLevel: "CRITICAL",
        initialRisk: 1.0,
        pathDependency: 1.0,
        distanceDecay: 1.0,
        propagatedRisk: 1.0,
        pathText: "Fab 18 Outage → TSMC",
      },
      {
        nodeId: "cmp-nvidia",
        column: 2,
        hopLabel: "H1",
        riskLevel: "CRITICAL",
        initialRisk: 1.0,
        pathDependency: 0.85,
        distanceDecay: 1.0,
        propagatedRisk: 0.85,
        pathText: "Fab 18 Outage → TSMC → NVIDIA",
      },
      {
        nodeId: "cmp-apple",
        column: 2,
        hopLabel: "H1",
        riskLevel: "HIGH",
        initialRisk: 1.0,
        pathDependency: 0.72,
        distanceDecay: 1.0,
        propagatedRisk: 0.72,
        pathText: "Fab 18 Outage → TSMC → Apple",
      },
      {
        nodeId: "cmp-amd",
        column: 2,
        hopLabel: "H1",
        riskLevel: "HIGH",
        initialRisk: 1.0,
        pathDependency: 0.68,
        distanceDecay: 1.0,
        propagatedRisk: 0.68,
        pathText: "Fab 18 Outage → TSMC → AMD",
      },
      {
        nodeId: "cmp-foxconn",
        column: 3,
        hopLabel: "H2",
        riskLevel: "MEDIUM",
        initialRisk: 1.0,
        pathDependency: 0.576,
        distanceDecay: 0.7,
        propagatedRisk: 0.403,
        pathText: "Fab 18 Outage → TSMC → Apple → Foxconn",
      },
      {
        nodeId: "cmp-supermicro",
        column: 3,
        hopLabel: "H2",
        riskLevel: "MEDIUM",
        initialRisk: 1.0,
        pathDependency: 0.51,
        distanceDecay: 0.7,
        propagatedRisk: 0.357,
        pathText: "Fab 18 Outage → TSMC → NVIDIA → Supermicro",
      },
      {
        nodeId: "cmp-dell",
        column: 4,
        hopLabel: "H3",
        riskLevel: "LOW",
        initialRisk: 1.0,
        pathDependency: 0.288,
        distanceDecay: 0.49,
        propagatedRisk: 0.141,
        pathText: "Fab 18 Outage → TSMC → Apple → Foxconn → Dell Tech",
      },
      {
        nodeId: "cmp-hp",
        column: 4,
        hopLabel: "H3",
        riskLevel: "LOW",
        initialRisk: 1.0,
        pathDependency: 0.243,
        distanceDecay: 0.49,
        propagatedRisk: 0.119,
        pathText: "Fab 18 Outage → TSMC → NVIDIA → Supermicro → HP Inc.",
      },
    ],
  },
  {
    eventId: "evt-cathode",
    title: "CATL Export Restriction",
    eventType: "Export Policy",
    severity: "HIGH",
    dateLabel: "Dec 23, 2026",
    timestampUtc: "2026-12-23 09:10 UTC",
    confidence: 0.86,
    source: "Simulated Regulatory Filing",
    description:
      "Updated export licensing thresholds impacting high-purity cathode precursor shipments for EV battery pack assembly.",
    activeEdgeIds: ["e-evt2-catl", "e-catl-tsla", "e-catl-ford", "e-tsla-rivn"],
    steps: [
      {
        nodeId: "evt-cathode",
        column: 0,
        hopLabel: "Origin",
        riskLevel: "HIGH",
        initialRisk: 0.75,
        pathDependency: 1.0,
        distanceDecay: 1.0,
        propagatedRisk: 0.75,
        pathText: "Export Restriction",
      },
      {
        nodeId: "cmp-catl",
        column: 1,
        hopLabel: "H0 · Direct",
        riskLevel: "CRITICAL",
        initialRisk: 0.75,
        pathDependency: 1.0,
        distanceDecay: 1.0,
        propagatedRisk: 0.75,
        pathText: "Export Restriction → CATL",
      },
      {
        nodeId: "cmp-tesla",
        column: 2,
        hopLabel: "H1",
        riskLevel: "HIGH",
        initialRisk: 0.75,
        pathDependency: 0.75,
        distanceDecay: 1.0,
        propagatedRisk: 0.563,
        pathText: "Export Restriction → CATL → Tesla",
      },
      {
        nodeId: "cmp-ford",
        column: 2,
        hopLabel: "H1",
        riskLevel: "MEDIUM",
        initialRisk: 0.75,
        pathDependency: 0.6,
        distanceDecay: 1.0,
        propagatedRisk: 0.45,
        pathText: "Export Restriction → CATL → Ford EV",
      },
      {
        nodeId: "cmp-rivian",
        column: 3,
        hopLabel: "H2",
        riskLevel: "LOW",
        initialRisk: 0.75,
        pathDependency: 0.45,
        distanceDecay: 0.7,
        propagatedRisk: 0.236,
        pathText: "Export Restriction → CATL → Tesla → Rivian",
      },
    ],
  },
  {
    eventId: "evt-titanium",
    title: "Honeywell Forge Delay",
    eventType: "Supply Disruption",
    severity: "MEDIUM",
    dateLabel: "Dec 22, 2026",
    timestampUtc: "2026-12-22 18:45 UTC",
    confidence: 0.78,
    source: "Simulated Industry Wire",
    description:
      "Titanium fastener forge inspection delay reported by tier-2 aerospace subassembly supplier affecting delivery schedules.",
    activeEdgeIds: ["e-evt3-hon", "e-hon-ba", "e-hon-air"],
    steps: [
      {
        nodeId: "evt-titanium",
        column: 0,
        hopLabel: "Origin",
        riskLevel: "MEDIUM",
        initialRisk: 0.5,
        pathDependency: 1.0,
        distanceDecay: 1.0,
        propagatedRisk: 0.5,
        pathText: "Forge Delay",
      },
      {
        nodeId: "cmp-honeywell",
        column: 1,
        hopLabel: "H0 · Direct",
        riskLevel: "MEDIUM",
        initialRisk: 0.5,
        pathDependency: 1.0,
        distanceDecay: 1.0,
        propagatedRisk: 0.5,
        pathText: "Forge Delay → Honeywell",
      },
      {
        nodeId: "cmp-boeing",
        column: 2,
        hopLabel: "H1",
        riskLevel: "MEDIUM",
        initialRisk: 0.5,
        pathDependency: 0.6,
        distanceDecay: 1.0,
        propagatedRisk: 0.3,
        pathText: "Forge Delay → Honeywell → Boeing",
      },
      {
        nodeId: "cmp-airbus",
        column: 2,
        hopLabel: "H1",
        riskLevel: "LOW",
        initialRisk: 0.5,
        pathDependency: 0.39,
        distanceDecay: 1.0,
        propagatedRisk: 0.195,
        pathText: "Forge Delay → Honeywell → Airbus",
      },
    ],
  },
];

export const BAND_COLOR: Record<RiskBand, string> = {
  CRITICAL: "#be123c",
  HIGH: "#c2410c",
  MEDIUM: "#a16207",
  LOW: "#0f766e",
  NONE: "#64748b",
};

export const KIND_COLOR: Record<GraphEntityKind, string> = {
  Company: "#1d4ed8",
  Event: "#be123c",
  Facility: "#0f766e",
  Material: "#64748b",
  Product: "#475569",
};

export function middleTruncate(text: string, max = 14): string {
  if (text.length <= max) return text;
  const head = Math.ceil((max - 1) / 2);
  const tail = Math.floor((max - 1) / 2);
  return `${text.slice(0, head)}…${text.slice(text.length - tail)}`;
}
