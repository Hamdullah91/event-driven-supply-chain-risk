import type {
  ImpactAnalysis,
  RiskRanking,
  SupplyChainEvent,
  SystemHealth,
} from "../../../domain/types";

export type OverviewScenarioKey = "h3-controlled" | "sparse" | "empty";

export type OverviewFixtureScenario = {
  key: OverviewScenarioKey;
  label: string;
  description: string;
  companyCount: number;
  recordedEventsCount: number;
  updatedAtUtc: string;
  events: SupplyChainEvent[];
  impactsByEventId: Record<string, ImpactAnalysis>;
  ranking: RiskRanking;
  health: SystemHealth;
};

/**
 * Isolated, deterministic fixture scenarios for visual prototype evaluation.
 * Never used as a silent fallback for live API errors.
 *
 * Risk math follows backend authoritative semantics:
 *   Initial risk: unknown=0, low=0.25, medium=0.50, high=0.75, critical=1.00
 *   H0 = R0; downstream R = R0 * prod(weights) * 0.70^(hop - 1)
 *   Company aggregate = 1 - prod(1 - contribution_per_event)
 */

const H3_EVENTS: SupplyChainEvent[] = [
  {
    eventId: "fx-evt-001",
    eventType: "FACILITY_OUTAGE",
    timestamp: "2026-12-24T14:20:00Z",
    severity: "critical",
    confidence: 0.92,
    description:
      "Power substation fault halted EUV lithography bays at TSMC Fab 18 in Tainan for an estimated 48-hour recovery window.",
    source: "Simulated SEC/IR Disclosure",
    sourceUrl: "https://example.com/fixture/tsmc-fab18-outage",
    affectedEntities: [{ id: "cmp-tsmc", type: "Company", name: "TSMC" }],
    evidence: {
      availability: "AVAILABLE",
      source: "Controlled Prototype Fixture",
      sourceUrl: "https://example.com/fixture/tsmc-fab18-outage",
      timestamp: "2026-12-24T14:20:00Z",
      confidence: 0.92,
      eventId: "fx-evt-001",
    },
  },
  {
    eventId: "fx-evt-002",
    eventType: "EXPORT_RESTRICTION" as SupplyChainEvent["eventType"],
    timestamp: "2026-12-23T09:10:00Z",
    severity: "high",
    confidence: 0.86,
    description:
      "Updated export licensing threshold affecting high-purity cathode precursor shipments destined for regional EV battery pack assembly.",
    source: "Simulated Regulatory Filing",
    affectedEntities: [{ id: "cmp-catl", type: "Company", name: "CATL" }],
    evidence: {
      availability: "PARTIAL",
      source: "Controlled Prototype Fixture",
      timestamp: "2026-12-23T09:10:00Z",
      confidence: 0.86,
      eventId: "fx-evt-002",
    },
  },
  {
    eventId: "fx-evt-003",
    eventType: "SUPPLY_DISRUPTION",
    timestamp: "2026-12-22T18:45:00Z",
    severity: "medium",
    confidence: 0.74,
    description:
      "Titanium fastener forge inspection delay reported by tier-2 aerospace subassembly supplier affecting narrow-body delivery schedule.",
    source: "Simulated News Wire",
    affectedEntities: [{ id: "cmp-honeywell", type: "Company", name: "Honeywell Aerospace" }],
    evidence: {
      availability: "AVAILABLE",
      source: "Controlled Prototype Fixture",
      timestamp: "2026-12-22T18:45:00Z",
      confidence: 0.74,
      eventId: "fx-evt-003",
    },
  },
  {
    eventId: "fx-evt-004",
    eventType: "TRADE_POLICY_CHANGE",
    timestamp: "2026-12-21T11:30:00Z",
    severity: "low",
    confidence: 0.68,
    description:
      "Revised customs documentation requirement for specialty silicon wafer substrates entering EU bonded warehouses.",
    source: "Simulated IR Bulletin",
    affectedEntities: [{ id: "cmp-asml", type: "Company", name: "ASML" }],
    evidence: {
      availability: "AVAILABLE",
      source: "Controlled Prototype Fixture",
      timestamp: "2026-12-21T11:30:00Z",
      confidence: 0.68,
      eventId: "fx-evt-004",
    },
  },
  {
    eventId: "fx-evt-005",
    eventType: "QUOTA_CHANGE",
    timestamp: "2026-12-20T06:00:00Z",
    severity: "unknown",
    description:
      "Unverified industry report citing potential quarterly allocation shift for industrial-grade gallium nitride substrates.",
    source: "Simulated Unclassified Feed",
    affectedEntities: [{ id: "cmp-infineon", type: "Company", name: "Infineon" }],
    evidence: {
      availability: "UNAVAILABLE",
      source: "Controlled Prototype Fixture",
      timestamp: "2026-12-20T06:00:00Z",
      eventId: "fx-evt-005",
    },
  },
  {
    eventId: "fx-evt-006",
    eventType: "SUPPLY_DISRUPTION",
    timestamp: "2026-12-19T15:10:00Z",
    severity: "medium",
    confidence: 0.76,
    description:
      "Port congestion delayed outbound server chassis subassembly shipments from Zhengzhou staging facilities.",
    source: "Simulated Logistics Bulletin",
    affectedEntities: [{ id: "cmp-foxconn", type: "Company", name: "Foxconn" }],
    evidence: {
      availability: "AVAILABLE",
      source: "Controlled Prototype Fixture",
      timestamp: "2026-12-19T15:10:00Z",
      confidence: 0.76,
      eventId: "fx-evt-006",
    },
  },
];

const H3_IMPACTS: Record<string, ImpactAnalysis> = {
  "fx-evt-001": {
    origin: { kind: "Event", id: "fx-evt-001", name: "TSMC Fab 18 outage" },
    maxHops: 3,
    metricType: "PROPAGATED_RISK",
    severity: "critical",
    directCompanies: [{ id: "cmp-tsmc", type: "Company", name: "TSMC" }],
    targets: [
      {
        company: { id: "cmp-tsmc", type: "Company", name: "TSMC" },
        hop: 0,
        riskLevel: "CRITICAL",
        propagatedRisk: 1.0,
        pathId: "p-001-tsmc",
      },
      {
        company: { id: "cmp-nvidia", type: "Company", name: "NVIDIA" },
        hop: 1,
        riskLevel: "CRITICAL",
        propagatedRisk: 0.85,
        pathId: "p-001-nvda",
      },
      {
        company: { id: "cmp-apple", type: "Company", name: "Apple" },
        hop: 1,
        riskLevel: "HIGH",
        propagatedRisk: 0.72,
        pathId: "p-001-aapl",
      },
      {
        company: { id: "cmp-amd", type: "Company", name: "AMD" },
        hop: 1,
        riskLevel: "HIGH",
        propagatedRisk: 0.68,
        pathId: "p-001-amd",
      },
      {
        company: { id: "cmp-foxconn", type: "Company", name: "Foxconn" },
        hop: 2,
        riskLevel: "MEDIUM",
        propagatedRisk: 0.403,
        pathId: "p-001-foxconn",
      },
      {
        company: { id: "cmp-supermicro", type: "Company", name: "Supermicro" },
        hop: 2,
        riskLevel: "MEDIUM",
        propagatedRisk: 0.357,
        pathId: "p-001-smci",
      },
      {
        company: { id: "cmp-dell", type: "Company", name: "Dell Technologies" },
        hop: 3,
        riskLevel: "LOW",
        propagatedRisk: 0.141,
        pathId: "p-001-dell",
      },
      {
        company: { id: "cmp-hp", type: "Company", name: "HP Inc." },
        hop: 3,
        riskLevel: "LOW",
        propagatedRisk: 0.119,
        pathId: "p-001-hp",
      },
    ],
    paths: [
      {
        pathId: "p-001-tsmc",
        nodes: [{ id: "cmp-tsmc", type: "Company", name: "TSMC" }],
        edges: [],
        trace: {
          hop: 0,
          initialRisk: 1.0,
          combinedPathDependency: 1.0,
          distanceDecay: 1.0,
          propagatedRisk: 1.0,
        },
      },
      {
        pathId: "p-001-nvda",
        nodes: [
          { id: "cmp-tsmc", type: "Company", name: "TSMC" },
          { id: "cmp-nvidia", type: "Company", name: "NVIDIA" },
        ],
        edges: [
          {
            id: "e-tsmc-nvda",
            sourceCompanyId: "cmp-tsmc",
            targetCompanyId: "cmp-nvidia",
            dependencyWeight: 0.85,
            weightSource: "SEC 10-K Filing (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture filing" },
          },
        ],
        trace: {
          hop: 1,
          initialRisk: 1.0,
          combinedPathDependency: 0.85,
          distanceDecay: 1.0,
          propagatedRisk: 0.85,
        },
      },
      {
        pathId: "p-001-aapl",
        nodes: [
          { id: "cmp-tsmc", type: "Company", name: "TSMC" },
          { id: "cmp-apple", type: "Company", name: "Apple" },
        ],
        edges: [
          {
            id: "e-tsmc-aapl",
            sourceCompanyId: "cmp-tsmc",
            targetCompanyId: "cmp-apple",
            dependencyWeight: 0.72,
            weightSource: "SEC 10-K Filing (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture filing" },
          },
        ],
        trace: {
          hop: 1,
          initialRisk: 1.0,
          combinedPathDependency: 0.72,
          distanceDecay: 1.0,
          propagatedRisk: 0.72,
        },
      },
      {
        pathId: "p-001-amd",
        nodes: [
          { id: "cmp-tsmc", type: "Company", name: "TSMC" },
          { id: "cmp-amd", type: "Company", name: "AMD" },
        ],
        edges: [
          {
            id: "e-tsmc-amd",
            sourceCompanyId: "cmp-tsmc",
            targetCompanyId: "cmp-amd",
            dependencyWeight: 0.68,
            weightSource: "SEC 10-K Filing (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture filing" },
          },
        ],
        trace: {
          hop: 1,
          initialRisk: 1.0,
          combinedPathDependency: 0.68,
          distanceDecay: 1.0,
          propagatedRisk: 0.68,
        },
      },
      {
        pathId: "p-001-foxconn",
        nodes: [
          { id: "cmp-tsmc", type: "Company", name: "TSMC" },
          { id: "cmp-apple", type: "Company", name: "Apple" },
          { id: "cmp-foxconn", type: "Company", name: "Foxconn" },
        ],
        edges: [
          {
            id: "e-tsmc-aapl",
            sourceCompanyId: "cmp-tsmc",
            targetCompanyId: "cmp-apple",
            dependencyWeight: 0.72,
            weightSource: "SEC 10-K Filing (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture filing" },
          },
          {
            id: "e-aapl-foxconn",
            sourceCompanyId: "cmp-apple",
            targetCompanyId: "cmp-foxconn",
            dependencyWeight: 0.8,
            weightSource: "IR Disclosure (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture IR" },
          },
        ],
        trace: {
          hop: 2,
          initialRisk: 1.0,
          combinedPathDependency: 0.576,
          distanceDecay: 0.7,
          propagatedRisk: 0.403,
        },
      },
      {
        pathId: "p-001-smci",
        nodes: [
          { id: "cmp-tsmc", type: "Company", name: "TSMC" },
          { id: "cmp-nvidia", type: "Company", name: "NVIDIA" },
          { id: "cmp-supermicro", type: "Company", name: "Supermicro" },
        ],
        edges: [
          {
            id: "e-tsmc-nvda",
            sourceCompanyId: "cmp-tsmc",
            targetCompanyId: "cmp-nvidia",
            dependencyWeight: 0.85,
            weightSource: "SEC 10-K Filing (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture filing" },
          },
          {
            id: "e-nvda-smci",
            sourceCompanyId: "cmp-nvidia",
            targetCompanyId: "cmp-supermicro",
            dependencyWeight: 0.6,
            weightSource: "Automated NLP Extraction (simulated)",
            evidence: { availability: "PARTIAL", source: "Fixture extraction" },
          },
        ],
        trace: {
          hop: 2,
          initialRisk: 1.0,
          combinedPathDependency: 0.51,
          distanceDecay: 0.7,
          propagatedRisk: 0.357,
        },
      },
      {
        pathId: "p-001-dell",
        nodes: [
          { id: "cmp-tsmc", type: "Company", name: "TSMC" },
          { id: "cmp-apple", type: "Company", name: "Apple" },
          { id: "cmp-foxconn", type: "Company", name: "Foxconn" },
          { id: "cmp-dell", type: "Company", name: "Dell Technologies" },
        ],
        edges: [
          {
            id: "e-tsmc-aapl",
            sourceCompanyId: "cmp-tsmc",
            targetCompanyId: "cmp-apple",
            dependencyWeight: 0.72,
            weightSource: "SEC 10-K Filing (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture filing" },
          },
          {
            id: "e-aapl-foxconn",
            sourceCompanyId: "cmp-apple",
            targetCompanyId: "cmp-foxconn",
            dependencyWeight: 0.8,
            weightSource: "IR Disclosure (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture IR" },
          },
          {
            id: "e-foxconn-dell",
            sourceCompanyId: "cmp-foxconn",
            targetCompanyId: "cmp-dell",
            dependencyWeight: 0.5,
            weightSource: "IR Disclosure (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture IR" },
          },
        ],
        trace: {
          hop: 3,
          initialRisk: 1.0,
          combinedPathDependency: 0.288,
          distanceDecay: 0.49,
          propagatedRisk: 0.141,
        },
      },
      {
        pathId: "p-001-hp",
        nodes: [
          { id: "cmp-tsmc", type: "Company", name: "TSMC" },
          { id: "cmp-nvidia", type: "Company", name: "NVIDIA" },
          { id: "cmp-supermicro", type: "Company", name: "Supermicro" },
          { id: "cmp-hp", type: "Company", name: "HP Inc." },
        ],
        edges: [
          {
            id: "e-tsmc-nvda",
            sourceCompanyId: "cmp-tsmc",
            targetCompanyId: "cmp-nvidia",
            dependencyWeight: 0.85,
            weightSource: "SEC 10-K Filing (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture filing" },
          },
          {
            id: "e-nvda-smci",
            sourceCompanyId: "cmp-nvidia",
            targetCompanyId: "cmp-supermicro",
            dependencyWeight: 0.6,
            weightSource: "Automated NLP Extraction (simulated)",
            evidence: { availability: "PARTIAL", source: "Fixture extraction" },
          },
          {
            id: "e-smci-hp",
            sourceCompanyId: "cmp-supermicro",
            targetCompanyId: "cmp-hp",
            dependencyWeight: 0.476,
            weightSource: "Automated NLP Extraction (simulated)",
            evidence: { availability: "PARTIAL", source: "Fixture extraction" },
          },
        ],
        trace: {
          hop: 3,
          initialRisk: 1.0,
          combinedPathDependency: 0.243,
          distanceDecay: 0.49,
          propagatedRisk: 0.119,
        },
      },
    ],
  },
  "fx-evt-002": {
    origin: { kind: "Event", id: "fx-evt-002", name: "CATL export restriction" },
    maxHops: 3,
    metricType: "PROPAGATED_RISK",
    severity: "high",
    directCompanies: [{ id: "cmp-catl", type: "Company", name: "CATL" }],
    targets: [
      {
        company: { id: "cmp-catl", type: "Company", name: "CATL" },
        hop: 0,
        riskLevel: "CRITICAL",
        propagatedRisk: 0.75,
        pathId: "p-002-catl",
      },
      {
        company: { id: "cmp-tesla", type: "Company", name: "Tesla" },
        hop: 1,
        riskLevel: "HIGH",
        propagatedRisk: 0.563,
        pathId: "p-002-tsla",
      },
      {
        company: { id: "cmp-rivian", type: "Company", name: "Rivian" },
        hop: 2,
        riskLevel: "LOW",
        propagatedRisk: 0.236,
        pathId: "p-002-rivn",
      },
    ],
    paths: [
      {
        pathId: "p-002-catl",
        nodes: [{ id: "cmp-catl", type: "Company", name: "CATL" }],
        edges: [],
        trace: {
          hop: 0,
          initialRisk: 0.75,
          combinedPathDependency: 1.0,
          distanceDecay: 1.0,
          propagatedRisk: 0.75,
        },
      },
      {
        pathId: "p-002-tsla",
        nodes: [
          { id: "cmp-catl", type: "Company", name: "CATL" },
          { id: "cmp-tesla", type: "Company", name: "Tesla" },
        ],
        edges: [
          {
            id: "e-catl-tsla",
            sourceCompanyId: "cmp-catl",
            targetCompanyId: "cmp-tesla",
            dependencyWeight: 0.75,
            weightSource: "OpenDART Filing (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture filing" },
          },
        ],
        trace: {
          hop: 1,
          initialRisk: 0.75,
          combinedPathDependency: 0.75,
          distanceDecay: 1.0,
          propagatedRisk: 0.563,
        },
      },
      {
        pathId: "p-002-rivn",
        nodes: [
          { id: "cmp-catl", type: "Company", name: "CATL" },
          { id: "cmp-tesla", type: "Company", name: "Tesla" },
          { id: "cmp-rivian", type: "Company", name: "Rivian" },
        ],
        // Intentionally missing edge evidence to demonstrate partial-evidence fallback
        trace: {
          hop: 2,
          initialRisk: 0.75,
          combinedPathDependency: 0.45,
          distanceDecay: 0.7,
          propagatedRisk: 0.236,
        },
      },
    ],
  },
  "fx-evt-003": {
    origin: { kind: "Event", id: "fx-evt-003", name: "Honeywell fastener delay" },
    maxHops: 3,
    metricType: "PROPAGATED_RISK",
    severity: "medium",
    directCompanies: [{ id: "cmp-honeywell", type: "Company", name: "Honeywell Aerospace" }],
    targets: [
      {
        company: { id: "cmp-honeywell", type: "Company", name: "Honeywell Aerospace" },
        hop: 0,
        riskLevel: "HIGH",
        propagatedRisk: 0.5,
        pathId: "p-003-hon",
      },
      {
        company: { id: "cmp-boeing", type: "Company", name: "Boeing" },
        hop: 1,
        riskLevel: "MEDIUM",
        propagatedRisk: 0.3,
        pathId: "p-003-ba",
      },
    ],
    paths: [
      {
        pathId: "p-003-hon",
        nodes: [{ id: "cmp-honeywell", type: "Company", name: "Honeywell Aerospace" }],
        edges: [],
        trace: {
          hop: 0,
          initialRisk: 0.5,
          combinedPathDependency: 1.0,
          distanceDecay: 1.0,
          propagatedRisk: 0.5,
        },
      },
      {
        pathId: "p-003-ba",
        nodes: [
          { id: "cmp-honeywell", type: "Company", name: "Honeywell Aerospace" },
          { id: "cmp-boeing", type: "Company", name: "Boeing" },
        ],
        edges: [
          {
            id: "e-hon-ba",
            sourceCompanyId: "cmp-honeywell",
            targetCompanyId: "cmp-boeing",
            dependencyWeight: 0.6,
            weightSource: "SEC 10-K Filing (simulated)",
            evidence: { availability: "AVAILABLE", source: "Fixture filing" },
          },
        ],
        trace: {
          hop: 1,
          initialRisk: 0.5,
          combinedPathDependency: 0.6,
          distanceDecay: 1.0,
          propagatedRisk: 0.3,
        },
      },
    ],
  },
  "fx-evt-004": {
    origin: { kind: "Event", id: "fx-evt-004", name: "ASML customs documentation" },
    maxHops: 3,
    metricType: "PROPAGATED_RISK",
    severity: "low",
    directCompanies: [{ id: "cmp-asml", type: "Company", name: "ASML" }],
    targets: [
      {
        company: { id: "cmp-asml", type: "Company", name: "ASML" },
        hop: 0,
        riskLevel: "MEDIUM",
        propagatedRisk: 0.25,
        pathId: "p-004-asml",
      },
    ],
    paths: [
      {
        pathId: "p-004-asml",
        nodes: [{ id: "cmp-asml", type: "Company", name: "ASML" }],
        edges: [],
        trace: {
          hop: 0,
          initialRisk: 0.25,
          combinedPathDependency: 1.0,
          distanceDecay: 1.0,
          propagatedRisk: 0.25,
        },
      },
    ],
  },
  "fx-evt-005": {
    origin: { kind: "Event", id: "fx-evt-005", name: "Infineon quota shift" },
    maxHops: 3,
    metricType: "PROPAGATED_RISK",
    severity: "unknown",
    directCompanies: [{ id: "cmp-infineon", type: "Company", name: "Infineon" }],
    targets: [
      {
        company: { id: "cmp-infineon", type: "Company", name: "Infineon" },
        hop: 0,
        riskLevel: "NONE",
        propagatedRisk: 0,
        pathId: "p-005-ifx",
      },
    ],
    paths: [
      {
        pathId: "p-005-ifx",
        nodes: [{ id: "cmp-infineon", type: "Company", name: "Infineon" }],
        edges: [],
        trace: {
          hop: 0,
          initialRisk: 0,
          combinedPathDependency: 1.0,
          distanceDecay: 1.0,
          propagatedRisk: 0,
        },
      },
    ],
  },
  "fx-evt-006": {
    origin: { kind: "Event", id: "fx-evt-006", name: "Foxconn port delay" },
    maxHops: 3,
    metricType: "PROPAGATED_RISK",
    severity: "medium",
    directCompanies: [{ id: "cmp-foxconn", type: "Company", name: "Foxconn" }],
    targets: [
      {
        company: { id: "cmp-foxconn", type: "Company", name: "Foxconn" },
        hop: 0,
        riskLevel: "MEDIUM",
        propagatedRisk: 0.5,
        pathId: "p-006-fox",
      },
    ],
    paths: [
      {
        pathId: "p-006-fox",
        nodes: [{ id: "cmp-foxconn", type: "Company", name: "Foxconn" }],
        edges: [],
        trace: {
          hop: 0,
          initialRisk: 0.5,
          combinedPathDependency: 1.0,
          distanceDecay: 1.0,
          propagatedRisk: 0.5,
        },
      },
    ],
  },
};

const H3_RANKING: RiskRanking = {
  maxHops: 3,
  limit: 5,
  offset: 0,
  populationCount: 42,
  total: 42,
  zeroEventCount: 16,
  multiIndustryCount: 0,
  rows: [
    {
      companyId: "cmp-tsmc",
      name: "TSMC",
      currentRisk: 1.0,
      riskLevel: "CRITICAL",
      contributingEventCount: 1,
      maxHops: 3,
      industries: [{ id: "ind-semi", name: "Semiconductors" }],
    },
    {
      companyId: "cmp-nvidia",
      name: "NVIDIA",
      currentRisk: 0.85,
      riskLevel: "CRITICAL",
      contributingEventCount: 1,
      maxHops: 3,
      industries: [{ id: "ind-semi", name: "Semiconductors" }],
    },
    {
      companyId: "cmp-catl",
      name: "CATL",
      currentRisk: 0.75,
      riskLevel: "CRITICAL",
      contributingEventCount: 1,
      maxHops: 3,
      industries: [{ id: "ind-ev", name: "EV Batteries" }],
    },
    {
      companyId: "cmp-apple",
      name: "Apple",
      currentRisk: 0.72,
      riskLevel: "HIGH",
      contributingEventCount: 1,
      maxHops: 3,
      industries: [{ id: "ind-semi", name: "Semiconductors" }],
    },
    {
      companyId: "cmp-tesla",
      name: "Tesla",
      currentRisk: 0.563,
      riskLevel: "HIGH",
      contributingEventCount: 1,
      maxHops: 3,
      industries: [{ id: "ind-ev", name: "EV Batteries" }],
    },
  ],
  matrix: [
    {
      industryId: "ind-semi",
      name: "Semiconductors",
      companyCount: 18,
      counts: { CRITICAL: 2, HIGH: 2, MEDIUM: 4, LOW: 4, NONE: 6 },
    },
    {
      industryId: "ind-ev",
      name: "EV Batteries",
      companyCount: 12,
      counts: { CRITICAL: 1, HIGH: 1, MEDIUM: 2, LOW: 3, NONE: 5 },
    },
    {
      industryId: "ind-aero",
      name: "Aerospace & Electronics",
      companyCount: 9,
      counts: { CRITICAL: 0, HIGH: 1, MEDIUM: 1, LOW: 2, NONE: 5 },
    },
    {
      industryId: null,
      name: "Unassigned",
      companyCount: 3,
      counts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 3, NONE: 0 },
    },
  ],
};

const SPARSE_EVENTS: SupplyChainEvent[] = H3_EVENTS.slice(0, 2);

const SPARSE_IMPACTS: Record<string, ImpactAnalysis> = {
  "fx-evt-001": {
    origin: { kind: "Event", id: "fx-evt-001", name: "TSMC Fab 18 outage" },
    maxHops: 3,
    metricType: "PROPAGATED_RISK",
    severity: "critical",
    directCompanies: [{ id: "cmp-tsmc", type: "Company", name: "TSMC" }],
    targets: [
      {
        company: { id: "cmp-tsmc", type: "Company", name: "TSMC" },
        hop: 0,
        riskLevel: "CRITICAL",
        propagatedRisk: 1.0,
        pathId: "sp-001-tsmc",
      },
      {
        company: { id: "cmp-nvidia", type: "Company", name: "NVIDIA" },
        hop: 1,
        riskLevel: "CRITICAL",
        propagatedRisk: 0.85,
        pathId: "sp-001-nvda",
      },
    ],
    paths: [
      {
        pathId: "sp-001-tsmc",
        nodes: [{ id: "cmp-tsmc", type: "Company", name: "TSMC" }],
        edges: [],
        trace: {
          hop: 0,
          initialRisk: 1.0,
          combinedPathDependency: 1.0,
          distanceDecay: 1.0,
          propagatedRisk: 1.0,
        },
      },
      {
        pathId: "sp-001-nvda",
        nodes: [
          { id: "cmp-tsmc", type: "Company", name: "TSMC" },
          { id: "cmp-nvidia", type: "Company", name: "NVIDIA" },
        ],
        // Edge intentionally omitted to simulate sparse/partial evidence in prototype
        trace: {
          hop: 1,
          initialRisk: 1.0,
          combinedPathDependency: 0.85,
          distanceDecay: 1.0,
          propagatedRisk: 0.85,
        },
      },
    ],
  },
  "fx-evt-002": H3_IMPACTS["fx-evt-002"],
};

const EMPTY_RANKING: RiskRanking = {
  maxHops: 3,
  limit: 5,
  offset: 0,
  populationCount: 12,
  total: 12,
  zeroEventCount: 12,
  multiIndustryCount: 0,
  rows: [
    {
      companyId: "cmp-tsmc",
      name: "TSMC",
      currentRisk: 0,
      riskLevel: "NONE",
      contributingEventCount: 0,
      maxHops: 3,
      industries: [{ id: "ind-semi", name: "Semiconductors" }],
    },
    {
      companyId: "cmp-catl",
      name: "CATL",
      currentRisk: 0,
      riskLevel: "NONE",
      contributingEventCount: 0,
      maxHops: 3,
      industries: [{ id: "ind-ev", name: "EV Batteries" }],
    },
    {
      companyId: "cmp-boeing",
      name: "Boeing",
      currentRisk: 0,
      riskLevel: "NONE",
      contributingEventCount: 0,
      maxHops: 3,
      industries: [{ id: "ind-aero", name: "Aerospace & Electronics" }],
    },
  ],
  matrix: [
    {
      industryId: "ind-semi",
      name: "Semiconductors",
      companyCount: 5,
      counts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, NONE: 5 },
    },
    {
      industryId: "ind-ev",
      name: "EV Batteries",
      companyCount: 4,
      counts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, NONE: 4 },
    },
    {
      industryId: "ind-aero",
      name: "Aerospace & Electronics",
      companyCount: 3,
      counts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, NONE: 3 },
    },
  ],
};

const BASE_HEALTH: SystemHealth = {
  status: "ok",
  services: {
    api: { status: "ok", detail: "Prototype fixture mode — no live backend call" },
    neo4j: { status: "simulated", detail: "Using isolated deterministic fixture" },
    risk_stream: { status: "disconnected", detail: "WebSocket disabled in fixture preview" },
  },
};

export const OVERVIEW_FIXTURE_SCENARIOS: Record<OverviewScenarioKey, OverviewFixtureScenario> = {
  "h3-controlled": {
    key: "h3-controlled",
    label: "Controlled H3 scenario",
    description:
      "Demonstrates H0 → H1 → H2 → H3 directed propagation, multi-hop decay, and mixed risk bands.",
    companyCount: 42,
    recordedEventsCount: 18,
    updatedAtUtc: "2026-12-25T12:00:00Z",
    events: H3_EVENTS,
    impactsByEventId: H3_IMPACTS,
    ranking: H3_RANKING,
    health: BASE_HEALTH,
  },
  sparse: {
    key: "sparse",
    label: "Sparse topology (partial evidence)",
    description:
      "Mirrors sparse live graph coverage with empty H2/H3 columns and missing edge evidence.",
    companyCount: 42,
    recordedEventsCount: 2,
    updatedAtUtc: "2026-12-25T12:00:00Z",
    events: SPARSE_EVENTS,
    impactsByEventId: SPARSE_IMPACTS,
    ranking: {
      ...H3_RANKING,
      zeroEventCount: 34,
      rows: H3_RANKING.rows.slice(0, 3),
    },
    health: BASE_HEALTH,
  },
  empty: {
    key: "empty",
    label: "No events / zero-risk state",
    description: "Validates empty queue, absent brief, and zero-score NONE ranking honesty.",
    companyCount: 12,
    recordedEventsCount: 0,
    updatedAtUtc: "2026-12-25T12:00:00Z",
    events: [],
    impactsByEventId: {},
    ranking: EMPTY_RANKING,
    health: BASE_HEALTH,
  },
};

export function resolveScenarioKey(raw: string | null): OverviewScenarioKey {
  if (raw === "sparse" || raw === "empty" || raw === "h3-controlled") return raw;
  return "h3-controlled";
}
