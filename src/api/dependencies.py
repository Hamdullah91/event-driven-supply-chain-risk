from functools import lru_cache

from fastapi import HTTPException, status

from src.agent.controller import AgentController
from src.agent.cypher_generator import CypherGenerator
from src.agent.gemini_llm import GeminiStructuredLLM
from src.agent.graph_inspector import GraphInspector
from src.agent.llm import StructuredLLM
from src.agent.openai_llm import OpenAIStructuredLLM
from src.agent.planner import AgentPlanner
from src.api.services.agent import AgentQueryService
from src.api.services.companies import CompanyGraphService
from src.api.services.events import EventReadService
from src.api.services.risk import RiskAnalyticsService
from src.config.settings import Settings, settings
from src.events.read_repository import EventReadRepository
from src.graph.company_repository import CompanyGraphRepository
from src.graph.connection import Neo4jConnection
from src.risk.repository import RiskRepository


def get_settings() -> Settings:
    return settings


@lru_cache(maxsize=1)
def get_neo4j_connection() -> Neo4jConnection:
    return Neo4jConnection()


def get_company_repository() -> CompanyGraphRepository:
    return CompanyGraphRepository(get_neo4j_connection())


def get_company_service() -> CompanyGraphService:
    return CompanyGraphService(get_company_repository())


def get_event_repository() -> EventReadRepository:
    return EventReadRepository(get_neo4j_connection())


def get_event_service() -> EventReadService:
    return EventReadService(get_event_repository())


def get_risk_repository() -> RiskRepository:
    return RiskRepository(get_neo4j_connection())


def get_risk_service() -> RiskAnalyticsService:
    return RiskAnalyticsService(get_risk_repository())


@lru_cache(maxsize=1)
def get_structured_llm() -> StructuredLLM:
    provider = settings.LLM_PROVIDER.strip().lower()
    api_key = settings.LLM_API_KEY.strip()
    model = settings.LLM_MODEL.strip()

    if provider not in {"openai", "gemini"}:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Agentic RAG provider is not configured. "
                "Set LLM_PROVIDER=openai or LLM_PROVIDER=gemini."
            ),
        )
    if not api_key or not model:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Agentic RAG requires LLM_API_KEY and LLM_MODEL.",
        )

    if provider == "gemini":
        return GeminiStructuredLLM(api_key=api_key, model=model)
    return OpenAIStructuredLLM(api_key=api_key, model=model)


def get_agent_service() -> AgentQueryService:
    llm = get_structured_llm()
    connection = get_neo4j_connection()
    controller = AgentController(
        planner=AgentPlanner(llm),
        cypher_generator=CypherGenerator(llm),
        graph_inspector=GraphInspector(connection.driver, database=settings.NEO4J_DATABASE),
    )
    return AgentQueryService(controller, get_company_repository(), get_risk_service())


def close_neo4j_connection() -> None:
    if get_neo4j_connection.cache_info().currsize:
        get_neo4j_connection().close()
        get_neo4j_connection.cache_clear()
    get_structured_llm.cache_clear()
