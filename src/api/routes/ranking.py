from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from neo4j.exceptions import Neo4jError, ServiceUnavailable

from src.api.routes.risk import RiskService
from src.api.schemas import RiskRankingResponse

router = APIRouter(prefix="/api/v1/risk", tags=["risk"])


@router.get("/ranking", response_model=RiskRankingResponse,
            summary="Complete bounded research-graph ranking and industry counts",
            description="Uses existing strongest-path-per-event aggregate risk. Matrix covers the full population at max_hops, independent of ranking filters. Multi-industry companies count once in each membership; no industry is Unassigned. NONE includes zero-event companies, not proof of safety. Returns 503 rather than partial totals when safety bounds or graph data fail.")
def ranking(
    service: RiskService,
    max_hops: Annotated[int, Query(ge=1, le=3)] = 3,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0, le=2000)] = 0,
    industry_id: Annotated[str | None, Query(min_length=1, max_length=200)] = None,
    unassigned: bool = False,
    risk_level: Literal["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"] | None = None,
) -> RiskRankingResponse:
    if industry_id is not None and unassigned:
        raise HTTPException(422, "Choose an industry or unassigned membership, not both.")
    try:
        return RiskRankingResponse(**service.get_ranking(max_hops=max_hops, limit=limit, offset=offset,
                                                        industry_id=industry_id, unassigned=unassigned, risk_level=risk_level))
    except (ValueError, KeyError, TypeError, Neo4jError, ServiceUnavailable):
        raise HTTPException(503, "Complete ranking unavailable: graph data, query timeout or safety bound.") from None
