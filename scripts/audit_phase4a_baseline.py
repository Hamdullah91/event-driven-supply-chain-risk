"""Phase 4A read-only verification of the actual local graph and public API.

Run from the repository root with the existing backend/Neo4j running and
NEWS_POLLER_ENABLED=false. No database writes, provider calls or secret output.
"""
from __future__ import annotations

import json
import math
import os
from pathlib import Path
import subprocess
import sys
from collections import Counter
from urllib.parse import quote
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
BASE = "adb1a2c2cd8822c77a6292416d667cd94cfdda98"
API = os.getenv("PHASE4_BACKEND_URL", "http://127.0.0.1:8000").rstrip("/")
EVIDENCE = {"AVAILABLE", "PARTIAL", "UNAVAILABLE"}
SEVERITY = {"unknown": 0.0, "low": 0.25, "medium": 0.5, "high": 0.75, "critical": 1.0}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def close(actual, expected, label):
    require(math.isclose(actual, expected, rel_tol=1e-9, abs_tol=1e-9), label)


def fetch(path):
    with urlopen(API + path, timeout=30) as response:
        return json.load(response)


def package_audit():
    """Check the precise local Playwright-only delta against frozen Git."""
    def old(path):
        return json.loads(subprocess.check_output(
            ["git", "show", f"{BASE}:{path}"], cwd=ROOT, text=True
        ))

    manifest_path = "frontend/package.json"
    lock_path = "frontend/package-lock.json"
    manifest = json.loads((ROOT / manifest_path).read_text(encoding="utf-8"))
    lock = json.loads((ROOT / lock_path).read_text(encoding="utf-8"))
    expected = old(manifest_path)
    expected["devDependencies"]["@playwright/test"] = "1.66.0"
    require(manifest == expected, "Unexpected package.json change; review before commit")
    previous = old(lock_path)
    expected_root = previous["packages"][""].copy()
    expected_root["devDependencies"] = expected["devDependencies"]
    require(lock["packages"][""] == expected_root, "Unexpected lockfile root")
    require({k: v for k, v in lock.items() if k != "packages"} ==
            {k: v for k, v in previous.items() if k != "packages"}, "Unexpected lock metadata")
    changed = sorted(k for k, v in previous["packages"].items()
                     if k and lock["packages"].get(k) != v)
    require(not changed, f"Existing lock entries changed: {changed}")
    added = sorted(set(lock["packages"]) - set(previous["packages"]))
    for name in ("@playwright/test", "playwright", "playwright-core"):
        require(lock["packages"].get(f"node_modules/{name}", {}).get("version") == "1.66.0",
                f"Unexpected {name} version")
    return {"added_lock_entries": added, "existing_lock_entries_changed": changed,
            "playwright_version": "1.66.0"}


def main():
    from neo4j import READ_ACCESS
    from src.graph.connection import Neo4jConnection
    from src.graph.contracts import CANONICAL_ID_PROPERTIES, canonical_graph_id
    from src.provenance import relationship_evidence_availability

    report = {"package": package_audit(), "graph": {}, "events": [], "impact": [], "risk": []}
    health = fetch("/api/v1/health/detailed")
    require(health["services"]["neo4j"]["status"] == "healthy", "Neo4j not healthy")
    require(health["services"]["event_poller"]["status"] == "disabled", "Disable poller")
    events = fetch("/api/v1/events?limit=500&offset=0")
    require(events["count"] == len(events["events"]), "Event snapshot exceeds audit scope")
    by_id = {e["event_id"]: e for e in events["events"]}
    require(len(by_id) == len(events["events"]), "Duplicate Event IDs")
    connection = Neo4jConnection()
    try:
        with connection.driver.session(default_access_mode=READ_ACCESS) as session:
            identities = {}
            for label, prop in CANONICAL_ID_PROPERTIES.items():
                row = session.run(
                    f"MATCH (n:{label}) RETURN count(n) AS total, "
                    f"count(DISTINCT n.{prop}) AS distinct_ids, "
                    f"count(CASE WHEN n.{prop} IS NULL OR trim(toString(n.{prop})) = '' THEN 1 END) AS missing"
                ).single().data()
                require(row["missing"] == 0 and row["total"] == row["distinct_ids"],
                        f"Missing or duplicate canonical {label} ID")
                identities[label] = row
            report["canonical_ids"] = identities
            raw_edges = session.run(
                "MATCH (a)-[r]->(b) RETURN labels(a) AS sl, properties(a) AS sp, "
                "elementId(a) AS si, labels(b) AS tl, properties(b) AS tp, "
                "elementId(b) AS ti, type(r) AS kind, elementId(r) AS rid, properties(r) AS rp"
            ).data()
            actual_edges = {}
            supply = {}
            direct = {}
            for row in raw_edges:
                source = canonical_graph_id(row["sl"][0] if row["sl"] else "Node", row["sp"], element_id=row["si"])
                target = canonical_graph_id(row["tl"][0] if row["tl"] else "Node", row["tp"], element_id=row["ti"])
                edge_id = f'{source}|{row["kind"]}|{target}|{row["rid"]}'
                actual_edges[edge_id] = (source, target, row["kind"], row["rp"])
                if row["kind"] == "SUPPLIES" and source.startswith("company:") and target.startswith("company:"):
                    supply.setdefault((row["sp"]["company_id"], row["tp"]["company_id"]), []).append(
                        1.0 if row["rp"].get("dependency_weight") is None else float(row["rp"]["dependency_weight"])
                    )
                if row["kind"] == "AFFECTS" and source.startswith("event:") and target.startswith("company:"):
                    direct.setdefault(row["sp"]["event_id"], set()).add(row["tp"]["company_id"])
            report["direct_company_links"] = {k: sorted(v) for k, v in direct.items()}
            report["supply_pairs"] = [{"source": a, "target": b, "effective_weights": weights}
                                       for (a, b), weights in sorted(supply.items())]
    finally:
        connection.close()

    for depth in (1, 2, 3):
        path = f"/companies/tsmc/network?depth={depth}"
        graph = fetch(path)
        again = fetch(path)
        require(graph["company_id"] == "tsmc" and graph["depth"] == depth, "Wrong graph focus/depth")
        nodes = {n["id"]: n for n in graph["nodes"]}
        edges = {e["id"]: e for e in graph["relationships"]}
        require(len(nodes) == len(graph["nodes"]) and len(edges) == len(graph["relationships"]), "Duplicate graph IDs")
        require("company:tsmc" in nodes, "Focus node missing")
        require(set(nodes) == {n["id"] for n in again["nodes"]} and
                set(edges) == {e["id"] for e in again["relationships"]}, "Graph IDs changed across repeated reads")
        geo = 0
        for node in nodes.values():
            props = node["properties"]
            key = CANONICAL_ID_PROPERTIES.get(node["label"])
            require(key and props.get(key) and node["id"] == f'{node["label"].lower()}:{props[key]}',
                    f"Noncanonical node: {node['id']}")
            if node["label"] == "Location" and props.get("latitude") is not None and props.get("longitude") is not None:
                require(-90 <= props["latitude"] <= 90 and -180 <= props["longitude"] <= 180, "Invalid coordinates")
                geo += 1
        for edge in edges.values():
            require(edge["source"] in nodes and edge["target"] in nodes, "Dangling graph edge")
            require(edge["id"] in actual_edges, "Unknown edge ID")
            s, t, kind, props = actual_edges[edge["id"]]
            require((edge["source"], edge["target"], edge["relationship_type"]) == (s, t, kind), "Edge direction/type mismatch")
            require(edge["properties"].get("dependency_weight") == props.get("dependency_weight"), "Edge weight mismatch")
            require(edge["evidence_status"] == relationship_evidence_availability(props).value, "Wrong edge evidence status")
        report["graph"][str(depth)] = {"nodes": len(nodes), "edges": len(edges),
            "location_coordinate_pairs_in_payload": geo,
            "evidence_counts": dict(Counter(e["evidence_status"] for e in edges.values()))}

    def path_ids(row, origin, target, max_hops):
        ids = [node["company_id"] for node in row["path"]]
        hop = row["hop_distance"]
        require(0 <= hop <= max_hops and len(ids) == hop + 1, "Hop/path length mismatch")
        require(ids[0] == origin and ids[-1] == target and len(set(ids)) == len(ids), "Path identity/cycle mismatch")
        pairs = list(zip(ids, ids[1:]))
        require(all(pair in supply for pair in pairs), "Path is not backed by directed SUPPLIES")
        # Parallel edges can be ambiguous in the legacy node-only contract.
        # Compare numeric weight only for unambiguous path edges.
        weight = math.prod(supply[pair][0] for pair in pairs) if all(len(supply[pair]) == 1 for pair in pairs) else None
        return ids, weight

    def trace(row, origin, target, max_hops, severity):
        ids, weight = path_ids(row, origin, target, max_hops)
        h = row["hop_distance"]
        close(row["initial_risk"], SEVERITY[severity], "Wrong initial risk")
        close(row["distance_decay"], 0.7 ** max(h - 1, 0), "Wrong decay")
        if weight is not None:
            close(row["path_dependency"], weight, "Wrong path dependency")
        close(row["propagated_risk"], row["initial_risk"] * row["path_dependency"] * row["distance_decay"], "Wrong propagated risk")
        return ids

    for event_id, event in by_id.items():
        detail = fetch("/api/v1/events/" + quote(event_id, safe=""))
        require(detail == event, "Event list/detail mismatch")
        require(detail["evidence_status"] in EVIDENCE and isinstance(detail["payload"], dict), "Invalid Event evidence/payload")
        # Only metadata and test-origin indicators are recorded, not raw articles or arbitrary payload.
        text = str(detail.get("description") or "").lower()
        source = str(detail.get("source") or "").lower()
        report["events"].append({"id": event_id, "severity": detail["severity"],
            "evidence": detail["evidence_status"], "has_source_url": bool(detail.get("source_url")),
            "payload_affected_entities_present": isinstance(detail["payload"].get("affected_entities"), list),
            "test_origin_indicator": "test" in source or text.startswith("test "),
            "direct_company_ids": sorted(direct.get(event_id, set()))})
        for max_hops in (1, 2, 3):
            impact = fetch(f"/api/v1/events/{quote(event_id, safe='')}/blast-radius?max_hops={max_hops}")
            require(impact["event_id"] == event_id and impact["max_hops"] == max_hops, "Wrong Event impact scope")
            targets = impact["companies"]
            require(len(targets) == len({t["company_id"] for t in targets}) == impact["affected_company_count"], "Duplicate/count mismatch")
            counts = Counter(str(t["hop_distance"]) for t in targets)
            require(impact["hop_counts"] == {str(h): counts[str(h)] for h in range(max_hops + 1)}, "Event hop count mismatch")
            for target in targets:
                require(target["origin_company_id"] in direct.get(event_id, set()), "Unlinked Event origin")
                trace(target, target["origin_company_id"], target["company_id"], max_hops, detail["severity"])
            report["impact"].append({"event_id": event_id, "max_hops": max_hops,
                                     "hop_counts": impact["hop_counts"]})
    for max_hops in (1, 2, 3):
        impact = fetch(f"/risk/asml/blast-radius?max_hops={max_hops}")
        require(impact["company_id"] == "asml" and impact["max_hops"] == max_hops, "Wrong company impact scope")
        targets = impact["companies"]
        require(len(targets) == len({t["company_id"] for t in targets}) == impact["affected_company_count"], "Company target count mismatch")
        counts = Counter(str(t["hop_distance"]) for t in targets)
        require(impact["hop_counts"] == {str(h): counts[str(h)] for h in range(1, max_hops + 1)}, "Company hop count mismatch")
        for target in targets:
            require(target["hop_distance"] >= 1, "Unexpected company H0")
            _, weight = path_ids(target, "asml", target["company_id"], max_hops)
            if weight is not None:
                close(target["transmission_factor"], weight * 0.7 ** (target["hop_distance"] - 1), "Wrong transmission factor")
        report["impact"].append({"company_id": "asml", "max_hops": max_hops, "hop_counts": impact["hop_counts"]})

    for company_id in ("asml", "tsmc", "nvidia"):
        exposure = fetch(f"/risk/{company_id}/exposure?max_hops=3")
        risk = fetch(f"/risk/{company_id}?max_hops=3")
        history = fetch(f"/risk/{company_id}/history?max_hops=3&limit=500")
        require(all(p["company_id"] == company_id for p in (exposure, risk, history)), "Wrong risk company")
        strongest = {}
        for row in exposure["exposures"]:
            event_id = row["event_id"]
            require(event_id in by_id and row["affected_company_id"] in direct.get(event_id, set()), "Invalid exposure origin")
            trace(row, row["affected_company_id"], company_id, 3, by_id[event_id]["severity"])
            strongest[event_id] = max(strongest.get(event_id, 0), row["propagated_risk"])
        require(len(strongest) == exposure["event_count"] == risk["contributing_event_count"], "Event contribution count mismatch")
        close(risk["risk_score"], 1 - math.prod(1 - v for v in strongest.values()), "Aggregate risk mismatch")
        points = history["points"]
        require(history["count"] == len(points) == len({p["event_id"] for p in points}), "History count/duplicate mismatch")
        require(all(p["event_id"] in strongest and 0 <= p["risk_score"] <= 1 for p in points), "Invalid history point")
        require(all(a["risk_score"] <= b["risk_score"] + 1e-9 for a,b in zip(points, points[1:])), "Nonmonotone reconstructed history")
        if len(exposure["exposures"]) <= 500 and set(strongest) == {p["event_id"] for p in points} and points:
            close(points[-1]["risk_score"], risk["risk_score"], "Full history/current risk mismatch")
        report["risk"].append({"company_id": company_id, "score": risk["risk_score"],
                               "distinct_events": len(strongest), "history_points": len(points)})

    require(fetch("/api/v1/health/detailed")["services"]["event_poller"]["status"] == "disabled", "Poller changed")
    require(fetch("/api/v1/events?limit=500&offset=0") == events, "Event snapshot changed")
    print(json.dumps(report, indent=2, default=str))
    print("PHASE 4A CONTRACT AND PACKAGE AUDIT PASSED")


if __name__ == "__main__":
    main()
