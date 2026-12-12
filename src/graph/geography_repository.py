"""Bounded read-only geographic associations; never infer sites from affected companies."""
from __future__ import annotations

import math
from typing import Any

from neo4j import READ_ACCESS

from src.graph.contracts import CANONICAL_ID_PROPERTIES

KINDS = ("Company", "Facility", "Location", "Country", "Event", "Industry")
ALLOWED = {
    ("Company", "OPERATES", "Facility"),
    ("Company", "OPERATES_IN", "Industry"),
    ("Company", "LOCATED_IN", "Location"),
    ("Company", "LOCATED_IN", "Country"),
    ("Facility", "LOCATED_IN", "Location"),
    ("Facility", "LOCATED_IN", "Country"),
    ("Location", "LOCATED_IN", "Country"),
    ("Event", "OCCURS_AT", "Facility"),
    ("Event", "OCCURS_AT", "Location"),
    ("Event", "OCCURS_AT", "Country"),
    ("Event", "AFFECTS", "Company"),
    ("Event", "AFFECTS", "Facility"),
}
MAX_NODES = 2000
MAX_LINKS = 10000


def optional_text(value: Any) -> str | None:
    return value.strip() if isinstance(value, str) and value.strip() else None


def coordinate_pair(props: dict) -> tuple[str, float | None, float | None]:
    lat, lon = props.get("latitude"), props.get("longitude")
    if lat is None and lon is None:
        return "MISSING", None, None
    if (type(lat) not in (float, int) or type(lon) not in (float, int)
            or not math.isfinite(lat) or not math.isfinite(lon)
            or not -90 <= lat <= 90 or not -180 <= lon <= 180):
        return "INVALID", None, None
    if not optional_text(props.get("coordinate_source")) or not optional_text(props.get("city")):
        return "UNSOURCED_OR_UNTYPED", None, None
    # Existing Location schema stores city coordinates, not facility survey positions.
    return "CITY_SOURCE_BACKED", float(lat), float(lon)


def project_node(node) -> dict:
    kinds = set(node.labels).intersection(KINDS)
    if len(kinds) != 1:
        raise ValueError("Ambiguous geography node label")
    kind = next(iter(kinds))
    props = dict(node)
    identity = optional_text(props.get(CANONICAL_ID_PROPERTIES[kind]))
    if identity is None or identity != props.get(CANONICAL_ID_PROPERTIES[kind]):
        raise ValueError("Missing or malformed geography canonical identity")
    name = optional_text(props.get("name"))
    if kind == "Location":
        name = optional_text(props.get("city")) or name
    elif kind == "Event":
        name = optional_text(props.get("event_type")) or name
    status, lat, lon = coordinate_pair(props) if kind == "Location" else ("NOT_APPLICABLE", None, None)
    return {
        "kind": kind, "id": identity, "name": name or identity,
        "city": optional_text(props.get("city")),
        "region": optional_text(props.get("region")),
        "coordinate_source": optional_text(props.get("coordinate_source")) if kind == "Location" else None,
        "coordinate_status": status, "latitude": lat, "longitude": lon,
        "verification_status": optional_text(props.get("verification_status")),
        "source_type": optional_text(props.get("source_type")),
        "facility_type": optional_text(props.get("facility_type")) if kind == "Facility" else None,
        "severity": optional_text(props.get("severity")) if kind == "Event" else None,
    }


def project_snapshot(nodes, links) -> dict:
    by_element = {}
    identities = set()
    for node in nodes:
        if len(by_element) >= MAX_NODES:
            raise ValueError("Geography node safety cap exceeded")
        item = project_node(node)
        key = (item["kind"], item["id"])
        if key in identities or node.element_id in by_element:
            raise ValueError("Duplicate geography identity")
        identities.add(key)
        by_element[node.element_id] = item
    result_links = []
    seen = set()
    for a, rel, b in links:
        if len(result_links) >= MAX_LINKS:
            raise ValueError("Geography link safety cap exceeded")
        source, target = by_element.get(a.element_id), by_element.get(b.element_id)
        if source is None or target is None or (source["kind"], rel.type, target["kind"]) not in ALLOWED:
            raise ValueError("Invalid geography association")
        identity = f'{source["kind"].lower()}:{source["id"]}|{rel.type}|{target["kind"].lower()}:{target["id"]}|{rel.element_id}'
        if identity in seen:
            raise ValueError("Duplicate geography relationship identity")
        seen.add(identity)
        props = dict(rel)
        confidence = props.get("confidence")
        result_links.append({
            "id": identity, "type": rel.type,
            "source_kind": source["kind"], "source_id": source["id"],
            "target_kind": target["kind"], "target_id": target["id"],
            "verification_status": optional_text(props.get("verification_status")),
            "source": optional_text(props.get("source")) or optional_text(props.get("source_type")),
            "confidence": float(confidence) if type(confidence) in (float,int) and math.isfinite(confidence) and 0 <= confidence <= 1 else None,
        })
    result_nodes = sorted(by_element.values(), key=lambda n: (n["kind"], n["id"]))
    return {
        "nodes": result_nodes, "links": sorted(result_links, key=lambda e: e["id"]),
        "counts": {kind: sum(n["kind"] == kind for n in result_nodes) for kind in KINDS},
        "coordinate_precision": "CITY_CONTEXT_ONLY",
        "geographic_risk_aggregation": "UNAVAILABLE",
    }


class GeographyRepository:
    def __init__(self, connection):
        self.connection = connection

    def snapshot(self) -> dict:
        with self.connection.driver.session(default_access_mode=READ_ACCESS) as session:
            with session.begin_transaction(timeout=15) as tx:
                nodes = [record["n"] for record in tx.run(
                    "MATCH (n) WHERE any(label IN labels(n) WHERE label IN $kinds) RETURN n LIMIT 2001",
                    kinds=list(KINDS))]
                if len(nodes) > MAX_NODES:
                    raise ValueError("Geography node safety cap exceeded")
                links = ((record["a"], record["r"], record["b"]) for record in tx.run("""
                    MATCH (a)-[r]->(b)
                    WHERE (a:Company AND type(r)='OPERATES' AND b:Facility)
                       OR (a:Company AND type(r)='OPERATES_IN' AND b:Industry)
                       OR ((a:Company OR a:Facility) AND type(r)='LOCATED_IN' AND (b:Location OR b:Country))
                       OR (a:Location AND type(r)='LOCATED_IN' AND b:Country)
                       OR (a:Event AND type(r)='OCCURS_AT' AND (b:Facility OR b:Location OR b:Country))
                       OR (a:Event AND type(r)='AFFECTS' AND (b:Company OR b:Facility))
                    RETURN a,r,b LIMIT 10001
                """))
                result = project_snapshot(nodes, links)
                tx.commit()
                return result
