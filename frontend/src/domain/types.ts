export type EntityType =
  | "Company"
  | "Facility"
  | "Product"
  | "Material"
  | "Technology"
  | "Industry"
  | "Location"
  | "Country"
  | "Event"
  | "Unknown";

export type EventType =
  | "SUPPLY_DISRUPTION"
  | "REGULATION_CHANGE"
  | "FACILITY_OUTAGE"
  | "TECHNOLOGY_EMBARGO"
  | "TRADE_POLICY_CHANGE"
  | "QUOTA_CHANGE";

export type EventSeverity = "unknown" | "low" | "medium" | "high" | "critical";
export type RiskLevel = "NONE" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type EvidenceAvailability = "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
export type HopDepth = 1 | 2 | 3;

export type EntityRef = {
  id: string;
  type: EntityType;
  name: string;
};

export type EvidenceRef = {
  availability: EvidenceAvailability;
  source?: string;
  sourceUrl?: string;
  timestamp?: string;
  confidence?: number;
  eventId?: string;
};

export type ProvenanceRef = EvidenceRef & {description?:string};

export type CompanySummary = {
  companyId: string;
  name: string;
  legalName?: string;
  entityType?: string;
  industryId?: string;
  industryIds?: string[];
};

export type Company = CompanySummary & {
  seedSource?: string;
  facilities: string[];
  products: string[];
  materials: string[];
  technologies: string[];
};

export type Facility = EntityRef;
export type Product = EntityRef;
export type Material = EntityRef;
export type Technology = EntityRef;
export type Industry = EntityRef;
export type Location = EntityRef;
export type Country = EntityRef;

export type SupplyChainEvent = {
  eventId: string;
  eventType: EventType | string;
  timestamp: string;
  severity: EventSeverity;
  confidence?: number;
  description?: string;
  source: string;
  sourceUrl?: string;
  sourceUrlState?: "valid" | "missing" | "unsafe";
  createdAt?: string;
  affectedEntities: EntityRef[];
  graphAssociations?: {entity:EntityRef;linkage:"AFFECTS"|"OCCURS_AT";relationship_id:string;evidence:import("../graph/agentPath").CanonicalAgentEdge}[];
  evidence: EvidenceRef;
};

export type GraphNode = {
  id: string;
  entityId: string;
  entityType: EntityType;
  label: string;
  metadata: Record<string, unknown>;
};

export type GraphEdge = {
  id: string;
  type: string;
  sourceId: string;
  targetId: string;
  directed: true;
  weight?: number;
  weightSource?: string;
  confidence?: number;
  evidence?: EvidenceRef;
  metadata: Record<string, unknown>;
};

export type StructureGraph = {
  focus: EntityRef;
  depth: HopDepth;
  nodes: GraphNode[];
  edges: GraphEdge[];
};

export type PathEntity = {
  id?: string;
  type?: EntityType;
  name: string;
};

export type ImpactOrigin = {
  kind: "Company" | "Event";
  id: string;
  name: string;
};

export type RiskTrace = {
  hop: number;
  initialRisk?: number;
  combinedPathDependency?: number;
  distanceDecay?: number;
  propagatedRisk?: number;
};

export type ImpactPathEdge = {
  id: string; sourceCompanyId: string; targetCompanyId: string;
  dependencyWeight: number; weightSource: string; evidence: EvidenceRef;
};

export type ImpactPath = {
  pathId: string;
  nodes: PathEntity[];
  edges?: ImpactPathEdge[];
  trace: RiskTrace;
};

export type ImpactTarget = {
  company: EntityRef;
  hop: number;
  riskLevel?: RiskLevel;
  propagatedRisk?: number;
  transmissionFactor?: number;
  pathId: string;
};

export type ImpactAnalysis = {
  origin: ImpactOrigin;
  maxHops: HopDepth;
  targets: ImpactTarget[];
  paths: ImpactPath[];
  metricType: "PROPAGATED_RISK" | "TRANSMISSION_FACTOR";
  directCompanies?: EntityRef[];
  severity?: EventSeverity;
  hopCounts?: Record<string, number>;
};

export type CompanyRiskSummary = {
  companyId: string;
  currentRisk: number;
  riskLevel: RiskLevel;
  riskBandValid?: boolean;
  rawRiskLevel?: string;
  contributingEventCount: number;
  maxHops: HopDepth;
};

export type CompanyExposureResult = {
  companyId: string;
  maxHops: HopDepth;
  eventCount: number;
  exposures: ExposureContribution[];
};

export type ExposureContribution = {
  exposureId: string;
  eventId: string;
  eventType?: string;
  severity: EventSeverity;
  sourceEntity: EntityRef;
  targetCompany: EntityRef;
  hop: number;
  initialRisk: number;
  combinedPathDependency: number;
  distanceDecay: number;
  propagatedRisk: number;
  path: PathEntity[];
  confidence?: number;
  source?: string;
  timestamp?: string;
  description?: string;
  evidence: EvidenceRef;
};

export type RiskHistoryPoint = {
  timestamp: string;
  currentRisk: number;
  riskLevel: RiskLevel;
  riskBandValid?: boolean;
  rawRiskLevel?: string;
  eventId: string;
};

export type RiskHistory = {
  companyId: string;
  maxHops: HopDepth;
  points: RiskHistoryPoint[];
  count: number;
  semantics: "EVENT_DERIVED_RECONSTRUCTION";
  totalPoints?: number;
  limit?: number;
  truncated?: boolean;
};

export type SearchResult = {
  entity: EntityRef;
  metadata: Record<string, unknown>;
};

export type AgentEntity = { name: string; id?: string; type?: EntityType };
export type AgentPath = { names: string[]; pathId?: string; canonical?: import("../graph/agentPath").CanonicalAgentPath };

export type AgentAnswer = {
  answer: string;
  evidenceStatus: string;
  entities: AgentEntity[];
  entityRefs?: EntityRef[];
  paths: AgentPath[];
  hopCounts: number[];
  eventRefs: string[];
  warnings: string[];
  provenance: ProvenanceRef[];
};

export type ServiceHealth = { status: string; detail?: string };
export type SystemHealth = { status: string; services: Record<string, ServiceHealth> };

export type RiskStreamMessage =
  | { type: "connection.established"; message: string }
  | {
      type: "risk.updated";
      eventId?: string;
      companyId: string;
      currentRisk: number;
      riskLevel: RiskLevel;
      contributingEventCount: number;
      maxHops: HopDepth;
      triggerEventType?: string;
      timestamp: string;
    };

export type RankingCompany = CompanyRiskSummary & {
  name: string;
  industries: { id: string; name: string }[];
};
export type IndustryRiskCounts = {
  industryId: string | null;
  name: string;
  counts: Record<RiskLevel, number>;
  companyCount: number;
};
export type RiskRanking = {
  maxHops: HopDepth;
  limit: number;
  offset: number;
  populationCount: number;
  total: number;
  zeroEventCount: number;
  multiIndustryCount: number;
  rows: RankingCompany[];
  matrix: IndustryRiskCounts[];
};
