from fastapi import APIRouter, Depends, HTTPException, status
from neo4j.exceptions import Neo4jError, ServiceUnavailable, SessionExpired

from src.agent.llm import LLMProviderError
from src.api.dependencies import get_agent_service
from src.api.schemas import AgentQueryRequest, AgentQueryResponse, EvidenceProvenance
from src.api.services.agent import AgentQueryService
from src.provenance import EvidenceAvailability


router = APIRouter(prefix="/api/v1/agent", tags=["agent"])


@router.post("/query", response_model=AgentQueryResponse)
async def query_agent(
    request: AgentQueryRequest,
    service: AgentQueryService = Depends(get_agent_service),
) -> AgentQueryResponse:
    """Answer a supply-chain graph question using validated grounded evidence."""
    try:
        explanation = await service.answer(request.question)
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
    except (Neo4jError,ServiceUnavailable,SessionExpired) as exc:
        raise HTTPException(503,"Graph evidence unavailable") from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    payload = explanation.model_dump()
    # Preserve actual inspected provenance; legacy name-only response keeps PARTIAL fallback.
    actual = {item["event_id"]:item for item in explanation.event_provenance}
    payload["provenance"] = [
        EvidenceProvenance(**actual[event_ref]) if event_ref in actual else EvidenceProvenance(
            event_id=event_ref, availability=EvidenceAvailability.PARTIAL,
        )
        for event_ref in explanation.event_refs
    ]
    return AgentQueryResponse(**payload)
