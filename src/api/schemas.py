from enum import Enum
from typing import Any

from pydantic import BaseModel, Field

from src.provenance import EvidenceAvailability
from src.graph.evidence_contract import CanonicalEntity, CanonicalPath, EventAssociation


class EventType(str, Enum):
    SUPPLY_DISRUPTION = "SUPPLY_DISRUPTION"
    REGULATION_CHANGE = "REGULATION_CHANGE"
    FACILITY_OUTAGE = "FACILITY_OUTAGE"
    TECHNOLOGY_EMBARGO = "TECHNOLOGY_EMBARGO"
    TRADE_POLICY_CHANGE = "TRADE_POLICY_CHANGE"
    QUOTA_CHANGE = "QUOTA_CHANGE"


class EventSeverity(str, Enum):
    UNKNOWN = "unknown"
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class EventRequest(BaseModel):
    event_type: EventType
    entity: str = Field(min_length=1, max_length=200)
    severity: EventSeverity


class EventDetail(BaseModel):
    event_id: str
    event_type: str
    source: str
    timestamp: Any
    entity_id: str | None = None
    severity: EventSeverity
    payload: dict[str, Any] = Field(default_factory=dict)
    created_at: Any | None = None
    confidence: float | None = None
    description: str | None = None
    source_url: str | None = None
    evidence_status: EvidenceAvailability = EvidenceAvailability.UNAVAILABLE
    graph_associations: list[EventAssociation] | None = None


class EventListResponse(BaseModel):
    events: list[EventDetail] = Field(default_factory=list)
    count: int = Field(ge=0)
    limit: int = Field(ge=1, le=500)
    offset: int = Field(ge=0)


class CompanySummary(BaseModel):
    company_id: str
    name: str
    legal_name: str | None = None
    entity_type: str | None = None
    industry_id: str | None = None
    industry_ids: list[str] | None = None


class CompanyListResponse(BaseModel):
    companies: list[CompanySummary]
    count: int = Field(ge=0)
    limit: int = Field(ge=1, le=500)
    offset: int = Field(ge=0)


class CompanyDetail(CompanySummary):
    seed_source: str | None = None
    facilities: list[str] = Field(default_factory=list)
    products: list[str] = Field(default_factory=list)
    materials: list[str] = Field(default_factory=list)
    technologies: list[str] = Field(default_factory=list)


class EntitySearchResult(BaseModel):
    label: str
    entity_id: str
    name: str
    properties: dict[str, Any] = Field(default_factory=dict)


class EntitySearchResponse(BaseModel):
    query: str
    results: list[EntitySearchResult] = Field(default_factory=list)
    count: int = Field(ge=0)


class GraphNode(BaseModel):
    id: str
    label: str
    name: str
    properties: dict[str, Any] = Field(default_factory=dict)


class GraphRelationship(BaseModel):
    id: str
    source: str
    target: str
    relationship_type: str
    properties: dict[str, Any] = Field(default_factory=dict)
    evidence_status: EvidenceAvailability = EvidenceAvailability.UNAVAILABLE


class CompanyNetwork(BaseModel):
    company_id: str
    depth: int = Field(ge=1, le=3)
    nodes: list[GraphNode] = Field(default_factory=list)
    relationships: list[GraphRelationship] = Field(default_factory=list)


class RiskSummary(BaseModel):
    company_id: str
    risk_score: float = Field(ge=0, le=1)
    risk_level: str
    contributing_event_count: int = Field(ge=0)
    max_hops: int = Field(ge=1, le=3)


class RiskHistoryPoint(BaseModel):
    timestamp: Any
    risk_score: float = Field(ge=0, le=1)
    risk_level: str
    event_id: str


class RiskHistoryResponse(BaseModel):
    company_id: str
    max_hops: int = Field(ge=1, le=3)
    points: list[RiskHistoryPoint] = Field(default_factory=list)
    count: int = Field(ge=0)
    total_points: int | None = Field(default=None, ge=0)
    limit: int | None = Field(default=None, ge=1, le=500)
    truncated: bool | None = None


class ImpactPathEdge(BaseModel):
    """Exact selected SUPPLIES relationship; identity is graph-snapshot scoped."""
    id: str
    source_company_id: str
    target_company_id: str
    dependency_weight: float = Field(ge=0, le=1)
    weight_source: str
    evidence_status: EvidenceAvailability = EvidenceAvailability.UNAVAILABLE
    source: str | None = None
    source_url: str | None = None
    confidence: float | None = None


class BlastRadiusCompany(BaseModel):
    company_id: str
    company_name: str
    hop_distance: int = Field(ge=1, le=3)
    transmission_factor: float = Field(ge=0, le=1)
    path_dependency: float | None = Field(default=None, ge=0, le=1)
    distance_decay: float | None = Field(default=None, ge=0, le=1)
    path_edges: list[ImpactPathEdge] | None = None
    path: list[dict[str, Any]] = Field(default_factory=list)


class BlastRadiusResponse(BaseModel):
    company_id: str
    max_hops: int = Field(ge=1, le=3)
    affected_company_count: int = Field(ge=0)
    hop_counts: dict[str, int] = Field(default_factory=dict)
    companies: list[BlastRadiusCompany] = Field(default_factory=list)


class EventBlastRadiusCompany(BaseModel):
    company_id: str
    company_name: str
    origin_company_id: str
    origin_company_name: str
    hop_distance: int = Field(ge=0, le=3)
    initial_risk: float = Field(ge=0, le=1)
    path_dependency: float = Field(ge=0, le=1)
    distance_decay: float = Field(ge=0, le=1)
    propagated_risk: float = Field(ge=0, le=1)
    risk_level: str | None = None
    path_edges: list[ImpactPathEdge] | None = None
    path: list[dict[str, Any]] = Field(default_factory=list)


class EventBlastRadiusResponse(BaseModel):
    event_id: str
    direct_companies: list[dict[str, str]] | None = None
    event_type: str | None = None
    severity: EventSeverity | None = None
    max_hops: int = Field(ge=1, le=3)
    affected_company_count: int = Field(ge=0)
    hop_counts: dict[str, int] = Field(default_factory=dict)
    companies: list[EventBlastRadiusCompany] = Field(default_factory=list)


class EventExposure(BaseModel):
    event_id: str
    event_type: str | None = None
    severity: EventSeverity
    timestamp: Any | None = None
    source: str | None = None
    confidence: float | None = None
    description: str | None = None
    affected_company_id: str
    affected_company_name: str
    hop_distance: int = Field(ge=0, le=3)
    initial_risk: float = Field(ge=0, le=1)
    path_dependency: float = Field(ge=0, le=1)
    distance_decay: float = Field(ge=0, le=1)
    propagated_risk: float = Field(ge=0, le=1)
    path: list[dict[str, Any]] = Field(default_factory=list)
    evidence_status: EvidenceAvailability = EvidenceAvailability.UNAVAILABLE


class CompanyExposureResponse(BaseModel):
    company_id: str
    event_count: int = Field(ge=0)
    exposures: list[EventExposure] = Field(default_factory=list)


class EvidenceProvenance(BaseModel):
    source: str | None = None
    source_url: str | None = None
    description: str | None = None
    timestamp: str | None = None
    confidence: float | None = None
    event_id: str | None = None
    availability: EvidenceAvailability = EvidenceAvailability.UNAVAILABLE


class AgentQueryRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)


class AgentQueryResponse(BaseModel):
    answer: str
    evidence_status: str
    affected_entities: list[str] = Field(default_factory=list)
    dependency_paths: list[list[str]] = Field(default_factory=list)
    hop_counts: list[int] = Field(default_factory=list)
    event_refs: list[str] = Field(default_factory=list)
    path_ids: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    provenance: list[EvidenceProvenance] = Field(default_factory=list)
    entity_refs: list[CanonicalEntity] = Field(default_factory=list)
    canonical_paths: list[CanonicalPath] = Field(default_factory=list)


class ServiceHealth(BaseModel):
    status: str
    detail: str | None = None


class DetailedHealthResponse(BaseModel):
    status: str
    services: dict[str, ServiceHealth]

class RankingIndustry(BaseModel):
    id: str
    name: str


class RankingCompany(BaseModel):
    company_id: str
    name: str
    industries: list[RankingIndustry]
    risk_score: float = Field(ge=0, le=1)
    risk_level: str
    contributing_event_count: int = Field(ge=0)


class RankingMatrixRow(BaseModel):
    industry_id: str | None
    name: str
    counts: dict[str, int]
    company_count: int = Field(ge=0)


class RiskRankingResponse(BaseModel):
    max_hops: int = Field(ge=1, le=3)
    limit: int = Field(ge=1, le=100)
    offset: int = Field(ge=0)
    population_count: int = Field(ge=0)
    total: int = Field(ge=0)
    zero_event_count: int = Field(ge=0)
    multi_industry_count: int = Field(ge=0)
    rows: list[RankingCompany]
    matrix: list[RankingMatrixRow]
