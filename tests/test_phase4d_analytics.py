from __future__ import annotations

from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from src.api.app import create_app
from src.api.dependencies import get_risk_service
from src.api.services.risk import RiskAnalyticsService
from src.risk.repository import RiskRepository


def row(event, severity, stamp, target="b", weights=()):
    return {"event_id": event, "severity": severity, "timestamp": stamp,
            "target_company_id": target, "hop_distance": len(weights), "dependency_weights": list(weights)}


def industry(iid):
    return {"id": iid, "name": iid.upper(), "present": True}


class Repo:
    def get_company_risk_history(self, company_id, *, max_hops, limit):
        return [
            row("second", "medium", "2026-01-02T00:00:00Z"),
            row("first", "high", "2026-01-02T00:30:00+02:00", weights=[.4]),
            row("first", "high", "2026-01-02T00:30:00+02:00", weights=[.8]),
            row("zero", "unknown", "2026-01-03T00:00:00Z"),
        ]

    def get_ranking_inputs(self, *, max_hops):
        return [
            {"company_id":"a","name":"A","industries":[industry("i")]},
            {"company_id":"b","name":"B","industries":[industry("i"),industry("j"),industry("i")]},
            {"company_id":"c","name":"C","industries":[{"id":None,"name":None,"present":False}]},
            {"company_id":"d","name":"D","industries":[]},
        ], [
            row("first","high","2026-01-01",target="a"),
            row("first","high","2026-01-01",weights=[.4]),
            row("first","high","2026-01-01",weights=[.8]),
            row("second","medium","2026-01-02"),
            row("unknown","unknown","2026-01-03",target="c"),
        ]


def test_history_limit_after_deduplication_and_cumulative_reconstruction():
    service = RiskAnalyticsService(Repo())
    result = service.get_risk_history("b",limit=2)
    assert result["total_points"] == 3 and result["count"] == 2 and result["truncated"]
    assert [p["event_id"] for p in result["points"]] == ["second","zero"]
    assert [p["risk_score"] for p in result["points"]] == pytest.approx([.8,.8])
    full = service.get_risk_history("b",limit=3)
    assert [p["event_id"] for p in full["points"]] == ["first","second","zero"]
    assert full["points"][0]["risk_score"] == pytest.approx(.6)
    assert not full["truncated"]


def test_repository_history_does_not_slice_raw_exposure_rows():
    repo = RiskRepository(MagicMock())
    repo.get_company_event_exposure = MagicMock(return_value=[
        row("e1","high","2026-01-01"), row("e2","low","2026-01-02"),
        row("missing","unknown",None),
    ])
    assert len(repo.get_company_risk_history("b",limit=1)) == 2


def test_complete_ranking_matches_authoritative_aggregation_and_matrix_memberships():
    service = RiskAnalyticsService(Repo())
    data = service.get_ranking(limit=2)
    assert data["population_count"] == data["total"] == 4
    assert data["multi_industry_count"] == 1 and data["zero_event_count"] == 1
    assert [r["company_id"] for r in data["rows"]] == ["b","a"]
    assert [r["risk_score"] for r in data["rows"]] == pytest.approx([.8,.75])
    assert data["rows"][0]["contributing_event_count"] == 2
    matrix = {row["industry_id"]: row for row in data["matrix"]}
    assert matrix["i"]["counts"]["CRITICAL"] == 2
    assert matrix["j"]["counts"]["CRITICAL"] == 1
    assert matrix[None]["counts"]["NONE"] == 2
    assert sum(r["company_count"] for r in data["matrix"]) == 5
    second = service.get_ranking(limit=2,offset=2)
    assert [r["company_id"] for r in second["rows"]] == ["c","d"]
    assert second["rows"][0]["contributing_event_count"] == 1
    filtered = service.get_ranking(industry_id="j",risk_level="CRITICAL")
    assert filtered["total"] == 1 and filtered["rows"][0]["company_id"] == "b"
    assert filtered["matrix"] == data["matrix"]
    assert service.get_ranking(unassigned=True)["total"] == 2


def test_duplicate_population_identity_fails_without_partial_totals():
    repo = Repo()
    population, paths = repo.get_ranking_inputs(max_hops=3)
    repo.get_ranking_inputs = lambda **kwargs: (population+[population[0]],paths)
    with pytest.raises(ValueError,match="duplicate"):
        RiskAnalyticsService(repo).get_ranking()


def test_ranking_endpoint_filters_validation_and_no_partial_result():
    app = create_app()
    service = RiskAnalyticsService(Repo())
    app.dependency_overrides[get_risk_service] = lambda: service
    # No lifespan/poller startup; pure HTTP contract with substituted service.
    client = TestClient(app)
    url = "/api/v1/risk/ranking"
    assert client.get(url+"?industry_id=j&risk_level=CRITICAL").json()["total"] == 1
    assert client.get(url+"?max_hops=4").status_code == 422
    assert client.get(url+"?limit=101").status_code == 422
    assert client.get(url+"?industry_id=j&unassigned=true").status_code == 422
    assert client.get(url+"?risk_level=UNKNOWN").status_code == 422
    service.repository.get_ranking_inputs = MagicMock(side_effect=ValueError("bound exceeded"))
    assert client.get(url).status_code == 503
