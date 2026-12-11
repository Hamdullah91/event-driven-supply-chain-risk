from __future__ import annotations

import pytest

from src.api.schemas import BlastRadiusResponse, EventBlastRadiusResponse
from src.api.services.risk import RiskAnalyticsService


def edge(id, source, target, weight, origin="relationship"):
    return {"id": id, "source_company_id": source, "target_company_id": target,
            "dependency_weight": weight, "weight_source": origin,
            "properties": {"source": "fixture", "confidence": 0.8}}


def row(nodes, edges, severity="high"):
    return {
        "event_id": "fixture-event", "event_type": "FACILITY_OUTAGE", "severity": severity,
        "affected_company_id": nodes[0], "affected_company_name": nodes[0],
        "target_company_id": nodes[-1], "target_company_name": nodes[-1],
        "hop_distance": len(edges), "dependency_weights": [e["dependency_weight"] for e in edges],
        "path_nodes": [{"company_id": n, "name": n} for n in nodes],
        "path_relationships": edges,
    }


class Repo:
    def get_event_blast_radius(self, event_id, *, max_hops):
        a, b, c = edge("ab-strong", "a", "b", .8), edge("bc", "b", "c", .5), edge("cd", "c", "d", 1, "default")
        rows = [row(["a"], []), row(["other"], []), row(["a","b"], [edge("ab-weak","a","b",.4)]),
                row(["a","b"], [a]), row(["a","b","c"], [a,b]), row(["a","b","c","d"], [a,b,c])]
        return [r for r in rows if r["hop_distance"] <= max_hops]

    def get_company_blast_radius(self, company_id, *, max_hops):
        return [r for r in self.get_event_blast_radius("fixture-event", max_hops=max_hops)
                if r["affected_company_id"] == company_id and r["hop_distance"] > 0]


def test_exact_edge_contract_keeps_strongest_path_and_all_sources():
    result = EventBlastRadiusResponse(**RiskAnalyticsService(Repo()).get_event_blast_radius("fixture-event"))
    assert [n["company_id"] for n in result.direct_companies] == ["a", "other"]
    by_id = {c.company_id: c for c in result.companies}
    assert result.hop_counts == {"0": 2, "1": 1, "2": 1, "3": 1}
    assert by_id["a"].path_edges == []
    assert [e.id for e in by_id["d"].path_edges] == ["ab-strong", "bc", "cd"]
    assert by_id["d"].path_edges[-1].weight_source == "default"
    assert by_id["d"].propagated_risk == pytest.approx(.147)
    assert by_id["d"].risk_level == "LOW"
    assert by_id["b"].propagated_risk == pytest.approx(.6)
    assert by_id["b"].path_edges[0].id == "ab-strong"


def test_company_trace_does_not_change_transmission_score():
    result = BlastRadiusResponse(**RiskAnalyticsService(Repo()).get_blast_radius("a"))
    target = next(c for c in result.companies if c.company_id == "d")
    assert target.transmission_factor == pytest.approx(.196)
    assert target.path_dependency == pytest.approx(.4)
    assert target.distance_decay == pytest.approx(.49)
    assert [e.id for e in target.path_edges] == ["ab-strong","bc","cd"]


def test_legacy_path_does_not_invent_exact_relationship_identity():
    service = RiskAnalyticsService(Repo())
    item = row(["a","b"], [edge("ab","a","b",.8)])
    item.pop("path_relationships")
    assert service._path_edges(item) is None
