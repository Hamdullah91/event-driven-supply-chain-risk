from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from src.api.app import create_app
from src.api.routes.geography import get_geography_repository
from src.graph.geography_repository import GeographyRepository, coordinate_pair, project_snapshot


class Node(dict):
    def __init__(self, kind, identity, **props):
        super().__init__(props)
        self.labels = {kind}
        self.element_id = kind + ":" + identity
        self[kind.lower() + "_id"] = identity


class Rel(dict):
    def __init__(self, kind, identity, **props):
        super().__init__(props)
        self.type = kind
        self.element_id = identity


@pytest.mark.parametrize("props,status", [
    ({"latitude": 0, "longitude": 0, "city": "Zero", "coordinate_source": "fixture"}, "CITY_SOURCE_BACKED"),
    ({"latitude": 0, "longitude": 180, "city": "Edge", "coordinate_source": "fixture"}, "CITY_SOURCE_BACKED"),
    ({}, "MISSING"),
    ({"latitude": 12}, "INVALID"),
    ({"latitude": 91, "longitude": 0}, "INVALID"),
    ({"latitude": 0, "longitude": float("inf")}, "INVALID"),
    ({"latitude": float("nan"), "longitude": 0}, "INVALID"),
    ({"latitude": True, "longitude": 1}, "INVALID"),
    ({"latitude": "20", "longitude": 10}, "INVALID"),
    ({"latitude": 0, "longitude": 0, "city": "No source"}, "UNSOURCED_OR_UNTYPED"),
    ({"latitude": 0, "longitude": 0, "coordinate_source": "fixture"}, "UNSOURCED_OR_UNTYPED"),
])
def test_city_coordinate_policy(props, status):
    actual, lat, lon = coordinate_pair(props)
    assert actual == status
    if status == "CITY_SOURCE_BACKED":
        assert (lat, lon) == (props["latitude"], props["longitude"])
    else:
        assert lat is None and lon is None


def fixture():
    company = Node("Company", "c", name="C", latitude=1, longitude=2)
    facility = Node("Facility", "f", name="F", latitude=5, longitude=6,
                    verification_status="verified")
    location = Node("Location", "l", city="City", latitude=0, longitude=0, coordinate_source="fixture")
    country = Node("Country", "k", name="K", latitude=20, longitude=30)
    event = Node("Event", "e", event_type="OUTAGE")
    nodes = [company, facility, location, country, event]
    links = [(company, Rel("OPERATES", "r1"), facility),
             (facility, Rel("LOCATED_IN", "r2", verification_status="verified", source="fixture"), location),
             (location, Rel("LOCATED_IN", "r3"), country),
             (event, Rel("AFFECTS", "r4"), company)]
    return nodes, links


def test_snapshot_canonical_links_and_no_inferred_occurrence_or_non_city_coordinates():
    nodes, links = fixture()
    data = project_snapshot(nodes, links)
    assert data["coordinate_precision"] == "CITY_CONTEXT_ONLY"
    assert data["geographic_risk_aggregation"] == "UNAVAILABLE"
    assert data["counts"] == {"Company":1,"Facility":1,"Location":1,"Country":1,"Event":1,"Industry":0}
    assert [n["id"] for n in data["nodes"] if n["latitude"] is not None] == ["l"]
    assert not any(e["type"] == "OCCURS_AT" for e in data["links"])
    edge = next(e for e in data["links"] if e["type"] == "LOCATED_IN" and e["source_kind"] == "Facility")
    assert edge["id"] == "facility:f|LOCATED_IN|location:l|r2"
    assert edge["verification_status"] == "verified"
    assert edge["source"] == "fixture"


def test_explicit_occurrence_is_distinct_and_preserves_link_confidence():
    nodes, links = fixture()
    data = project_snapshot(nodes, links + [(nodes[-1], Rel("OCCURS_AT", "r5", confidence=.7), nodes[1])])
    link = next(e for e in data["links"] if e["type"] == "OCCURS_AT")
    assert link["target_kind"] == "Facility" and link["target_id"] == "f"
    assert link["confidence"] == .7


def test_invalid_identity_and_disallowed_link_fail_closed():
    nodes, links = fixture()
    with pytest.raises(ValueError, match="Duplicate"):
        project_snapshot(nodes + [nodes[0]], links)
    bad = Node("Facility", "unknown")
    bad.pop("facility_id")
    with pytest.raises(ValueError, match="Missing"):
        project_snapshot([bad], [])
    with pytest.raises(ValueError, match="Invalid"):
        project_snapshot(nodes, links + [(nodes[-1], Rel("OCCURS_AT", "r5"), nodes[0])])


def test_bounds_reject_complete_population_instead_of_truncating(monkeypatch):
    import src.graph.geography_repository as module
    nodes, links = fixture()
    monkeypatch.setattr(module, "MAX_NODES", 4)
    with pytest.raises(ValueError, match="node safety cap"):
        project_snapshot(nodes, links)
    monkeypatch.setattr(module, "MAX_NODES", 10)
    monkeypatch.setattr(module, "MAX_LINKS", 3)
    with pytest.raises(ValueError, match="link safety cap"):
        project_snapshot(nodes, links)


def test_api_response_and_unavailable_contract():
    nodes, links = fixture()
    repo = MagicMock(spec=GeographyRepository)
    repo.snapshot.return_value = project_snapshot(nodes, links)
    app = create_app()
    app.dependency_overrides[get_geography_repository] = lambda: repo
    client = TestClient(app)
    response = client.get("/api/v1/geography")
    assert response.status_code == 200
    assert response.json()["counts"]["Event"] == 1
    repo.snapshot.side_effect = ValueError("bound exceeded")
    assert client.get("/api/v1/geography").status_code == 503
