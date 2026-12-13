from __future__ import annotations

from typing import Any

from src.graph.company_repository import CompanyGraphRepository


class FakeResult:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self.rows = rows

    def __iter__(self):
        return iter([FakeRecord(row) for row in self.rows])

    def single(self) -> dict[str, Any] | None:
        return self.rows[0] if self.rows else None


class FakeRecord(dict[str, Any]):
    def data(self) -> dict[str, Any]:
        return dict(self)


class FakeSession:
    def __init__(self) -> None:
        self.calls: list[tuple[str, dict[str, Any]]] = []

    def __enter__(self) -> "FakeSession":
        return self

    def __exit__(self, *_: object) -> None:
        return None

    def run(self, query: str, **params: Any) -> FakeResult:
        self.calls.append((query, params))
        if "RETURN count(DISTINCT c) AS count" in query:
            return FakeResult([{"count": 0}])
        return FakeResult([])


class FakeDriver:
    def __init__(self, session: FakeSession) -> None:
        self._session = session

    def session(self) -> FakeSession:
        return self._session


class FakeConnection:
    def __init__(self, session: FakeSession) -> None:
        self.driver = FakeDriver(session)


def compact(query: str) -> str:
    return " ".join(query.split())


def assert_company_filter_precedes_optional_industry(query: str) -> None:
    normalized = compact(query)
    assert normalized.index("WHERE ($search IS NULL") < normalized.index(
        "OPTIONAL MATCH (c)-[:OPERATES_IN]->(i:Industry)"
    )
    assert "AND ($entity_type IS NULL OR c.entity_type = $entity_type)" in normalized
    assert "WITH c, collect(DISTINCT i.industry_id) AS industry_ids WHERE ($industry_id IS NULL OR $industry_id IN industry_ids)" in normalized


def test_list_companies_filters_company_before_optional_industry_match() -> None:
    session = FakeSession()
    repository = CompanyGraphRepository(FakeConnection(session))  # type: ignore[arg-type]

    result = repository.list_companies(
        limit=25,
        offset=0,
        search=" no-such-company-xyz ",
        industry_id=" semiconductors ",
        entity_type=" core ",
    )

    assert result == []
    query, params = session.calls[0]
    assert_company_filter_precedes_optional_industry(query)
    assert params["search"] == "no-such-company-xyz"
    assert params["industry_id"] == "semiconductors"
    assert params["entity_type"] == "core"


def test_count_companies_uses_the_same_filter_order() -> None:
    session = FakeSession()
    repository = CompanyGraphRepository(FakeConnection(session))  # type: ignore[arg-type]

    count = repository.count_companies(search="missing")

    assert count == 0
    query, params = session.calls[0]
    assert_company_filter_precedes_optional_industry(query)
    assert params["search"] == "missing"

def test_directory_groups_memberships_before_pagination_and_keeps_stable_ties() -> None:
    session = FakeSession()
    repository = CompanyGraphRepository(FakeConnection(session))  # type: ignore[arg-type]
    repository.list_companies(limit=2, offset=1)
    normalized = compact(session.calls[0][0])
    assert normalized.index("collect(DISTINCT i.industry_id)") < normalized.index("SKIP $offset")
    assert "ORDER BY toLower(coalesce(name, company_id)), company_id" in normalized
    assert "CASE WHEN size(industry_ids) = 1" in normalized
    assert "RETURN DISTINCT c.company_id" not in normalized


def test_company_record_preserves_sorted_distinct_memberships_without_invented_primary() -> None:
    record = FakeRecord({"company_id":"b","industry_ids":["z","a","z"],"industry_id":None})
    value = CompanyGraphRepository._company_record(record)
    assert value["industry_ids"] == ["a","z"]
    assert value["industry_id"] is None
