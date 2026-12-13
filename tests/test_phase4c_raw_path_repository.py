from types import SimpleNamespace
from unittest.mock import MagicMock

from src.risk.repository import RiskRepository


class Relationship(dict):
    def __init__(self, element_id, **properties):
        super().__init__(properties)
        self.element_id = element_id


def node(id):
    return {"company_id": id, "name": id.upper()}


def path(ids, edges):
    return SimpleNamespace(nodes=tuple(node(id) for id in ids), relationships=tuple(edges))


def test_raw_path_projection_preserves_h0_parallel_edges_default_zero_and_provenance():
    event = {"event_id": "e", "event_type": "FACILITY_OUTAGE", "severity": "high"}
    weak = Relationship("weak", dependency_weight=0)
    strong = Relationship("strong", dependency_weight=.8, source="fixture")
    default = Relationship("default", confidence=.9)
    inputs = [path(["a","b","c"], [strong,default]), path(["a","b"], [weak]),
              path(["a"], []), path(["a","b"], [strong]), path(["a","b"], [strong])]
    rows = RiskRepository._blast_radius_rows(
        ({"matched_event": event, "matched_path": item} for item in inputs), event_mode=True)
    assert [r["hop_distance"] for r in rows] == [0,1,1,2]
    assert rows[0]["path_relationships"] == rows[0]["dependency_weights"] == []
    assert rows[0]["affected_company_id"] == rows[0]["target_company_id"] == "a"
    assert [r["dependency_weights"] for r in rows[1:]] == [[.8], [0], [.8,1.0]]
    edge = rows[-1]["path_relationships"][1]
    assert edge == {
        "id":"company:b|SUPPLIES|company:c|default",
        "source_company_id":"b", "target_company_id":"c",
        "dependency_weight":1.0, "weight_source":"default",
        "properties":{"confidence":.9},
    }
    assert rows[1]["path_relationships"][0]["properties"]["source"] == "fixture"
    assert rows[2]["path_relationships"][0]["weight_source"] == "relationship"


def test_bounded_queries_return_raw_paths_and_handle_no_matches():
    connection = MagicMock()
    session = connection.driver.session.return_value.__enter__.return_value
    session.run.return_value = []
    repo = RiskRepository(connection)
    assert repo.get_event_blast_radius("unlinked", max_hops=3) == []
    query, = session.run.call_args.args
    assert "SUPPLIES*0..3" in query
    assert "RETURN event AS matched_event, path AS matched_path" in query
    assert "ORDER BY" not in query and "DISTINCT" not in query
    assert session.run.call_args.kwargs == {"event_id":"unlinked"}
    session.run.return_value = [{"matched_path":path(["a","b"], [Relationship("rel")])}]
    rows = repo.get_company_blast_radius("a", max_hops=1)
    query, = session.run.call_args.args
    assert "SUPPLIES*1..1" in query
    assert "RETURN path AS matched_path" in query
    assert rows[0]["source_company_id"] == "a"
    assert rows[0]["path_relationships"][0]["dependency_weight"] == 1.0
