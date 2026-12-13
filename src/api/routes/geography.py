from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from neo4j.exceptions import Neo4jError, ServiceUnavailable, SessionExpired
from pydantic import BaseModel, Field

from src.api.dependencies import get_neo4j_connection
from src.graph.geography_repository import GeographyRepository

Kind = Literal["Company", "Facility", "Location", "Country", "Event", "Industry"]


class GeographyNode(BaseModel):
    kind: Kind
    id: str
    name: str
    city: str | None = None
    region: str | None = None
    coordinate_source: str | None = None
    coordinate_status: Literal["CITY_SOURCE_BACKED", "MISSING", "INVALID", "UNSOURCED_OR_UNTYPED", "NOT_APPLICABLE"]
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    verification_status: str | None = None
    source_type: str | None = None
    facility_type: str | None = None
    severity: str | None = None


class GeographyLink(BaseModel):
    id: str
    type: Literal["OPERATES", "OPERATES_IN", "LOCATED_IN", "OCCURS_AT", "AFFECTS"]
    source_kind: Kind
    source_id: str
    target_kind: Kind
    target_id: str
    verification_status: str | None = None
    source: str | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)


class GeographyResponse(BaseModel):
    nodes: list[GeographyNode]
    links: list[GeographyLink]
    counts: dict[Kind, int]
    coordinate_precision: Literal["CITY_CONTEXT_ONLY"]
    geographic_risk_aggregation: Literal["UNAVAILABLE"]


def get_geography_repository() -> GeographyRepository:
    return GeographyRepository(get_neo4j_connection())


router = APIRouter(prefix="/api/v1/geography", tags=["geography"])


@router.get("", response_model=GeographyResponse,
            summary="Complete bounded geographic association context",
            description="Read-only graph snapshot. Source-backed city coordinates only, not precise facility or event sites. Explicit OCCURS_AT associations are distinct from AFFECTS. No geographic risk aggregation. Returns 503 rather than silently truncating a population.")
def geography(repository: Annotated[GeographyRepository, Depends(get_geography_repository)]) -> GeographyResponse:
    try:
        return GeographyResponse(**repository.snapshot())
    except (ValueError, KeyError, TypeError, Neo4jError, ServiceUnavailable, SessionExpired):
        raise HTTPException(503, "Complete geographic context unavailable: graph identity, query timeout or safety bound.") from None
