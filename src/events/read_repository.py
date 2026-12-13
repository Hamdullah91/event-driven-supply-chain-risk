from __future__ import annotations

import json
from neo4j import READ_ACCESS, Query
from src.graph.evidence_contract import entity_reference, relationship_reference, EventAssociation
from typing import Any

from src.graph.connection import Neo4jConnection
from src.provenance import event_evidence_availability


class EventReadRepository:
    """Read-only repository for persisted Event nodes."""

    def __init__(self, connection: Neo4jConnection) -> None:
        self.connection = connection

    @staticmethod
    def _normalize_event(properties: dict[str, Any]) -> dict[str, Any]:
        event = dict(properties)
        payload = event.get("payload")
        if isinstance(payload, str):
            try:
                event["payload"] = json.loads(payload)
            except json.JSONDecodeError:
                event["payload"] = {"raw": payload}
        elif payload is None:
            event["payload"] = {}
        event["evidence_status"] = event_evidence_availability(event)
        return event

    def list_events(self, *, limit: int, offset: int) -> list[dict[str, Any]]:
        query = """
        MATCH (event:Event)
        RETURN properties(event) AS event
        ORDER BY event.timestamp DESC, event.created_at DESC, event.event_id ASC
        SKIP $offset
        LIMIT $limit
        """
        with self.connection.driver.session() as session:
            records = session.run(query, limit=limit, offset=offset)
            return [self._normalize_event(dict(record["event"])) for record in records]

    def count_events(self) -> int:
        query = """
        MATCH (event:Event)
        RETURN count(event) AS count
        """
        with self.connection.driver.session() as session:
            record = session.run(query).single()
        return int(record["count"]) if record else 0

    def get_event(self, event_id: str) -> dict[str, Any] | None:
        query = """
        MATCH (event:Event {event_id: $event_id})
        RETURN properties(event) AS event
        """
        with self.connection.driver.session(default_access_mode=READ_ACCESS) as session:
            record = session.run(query, event_id=event_id).single()
            if record is None:
                return None
            event=self._normalize_event(dict(record["event"]))
            origin=entity_reference(["Event"],event)
            rows=list(session.run(Query("""
                MATCH (e:Event {event_id:$event_id})-[r:AFFECTS|OCCURS_AT]->(n)
                RETURN n,r ORDER BY elementId(r) LIMIT 201
            """,timeout=10),event_id=event_id))
            if len(rows)>200 or origin is None:
                raise ValueError("Event association scope or identity unavailable")
            associations=[]
            for row in rows:
                node,rel=row["n"],row["r"]
                entity=entity_reference(node.labels,dict(node))
                if entity is None:
                    raise ValueError("Event association lacks canonical identity")
                evidence=relationship_reference(rel.element_id,rel.type,origin,entity,"FORWARD",dict(rel))
                associations.append(EventAssociation(entity=entity,linkage=rel.type,relationship_id=evidence.id,evidence=evidence).model_dump())
            event["graph_associations"]=associations
            return event
