import asyncio
from unittest.mock import AsyncMock, Mock

from src.agent.controller import AgentController
from src.agent.evidence import EvidenceStatus
from src.agent.models import AgentPlan, Intent, ToolName
from src.api.services.agent import AgentQueryService
from src.api.services.risk import RiskAnalyticsService
from src.graph.company_repository import CompanyGraphRepository


def make_service():
    controller = Mock(spec=AgentController)
    controller.prepare = AsyncMock(return_value=(
        AgentPlan(
            intent=Intent.RISK_ANALYSIS, tool=ToolName.COMPANY_BLAST_RADIUS,
            objective="Find potential downstream exposure", max_hops=2,
            entities=[{"name": "TSMC", "entity_type": "Company"}],
        ),
        None,
    ))
    companies = Mock(spec=CompanyGraphRepository)
    risk = Mock(spec=RiskAnalyticsService)
    return AgentQueryService(controller, companies, risk), companies, risk


def test_company_disruption_uses_canonical_origin_and_deterministic_blast_radius():
    service, companies, risk = make_service()
    companies.resolve_company_name.return_value = {"company_id": "tsmc", "name": "TSMC"}
    risk.get_blast_radius.return_value = {"companies": [{
        "company_id": "nvidia", "company_name": "NVIDIA", "hop_distance": 1,
        "path": [{"company_id": "tsmc", "name": "TSMC"}, {"company_id": "nvidia", "name": "NVIDIA"}],
    }]}

    answer = asyncio.run(service.answer("Which companies are exposed to a disruption at TSMC?"))

    companies.resolve_company_name.assert_called_once_with("TSMC")
    risk.get_blast_radius.assert_called_once_with("tsmc", max_hops=2)
    service.controller.explain_graph.assert_not_called()
    assert answer.evidence_status is EvidenceStatus.PARTIAL
    assert answer.dependency_paths == [["TSMC", "NVIDIA"]]
    assert answer.hop_counts == [1]
    assert answer.event_refs == []
    assert "hypothetical" in answer.answer
    assert "No actual Event" in answer.warnings[0]


def test_unresolved_company_disruption_does_not_run_blast_radius():
    service, companies, risk = make_service()
    companies.resolve_company_name.return_value = None

    answer = asyncio.run(service.answer("Who is exposed to this disruption?"))

    assert answer.evidence_status is EvidenceStatus.INSUFFICIENT
    assert answer.dependency_paths == []
    risk.get_blast_radius.assert_not_called()
