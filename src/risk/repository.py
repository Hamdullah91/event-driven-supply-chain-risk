from __future__ import annotations

from src.graph.connection import Neo4jConnection
from src.risk.models import DirectAffectedCompany, SupplyEdge, ThreeHopSupplyPath, TwoHopSupplyPath

DEFAULT_DEPENDENCY_WEIGHT = 1.0


class RiskRepository:
    """Read-only graph access required by the risk propagation engine."""

    def __init__(self, connection: Neo4jConnection) -> None:
        self.connection = connection

    def get_directly_affected_companies(self, event_id: str) -> list[DirectAffectedCompany]:
        query = """MATCH (event:Event {event_id: $event_id})-[:AFFECTS]->(company:Company)
        RETURN event.event_id AS event_id, company.company_id AS company_id,
        company.name AS company_name, event.severity AS severity ORDER BY company.company_id"""
        with self.connection.driver.session() as session:
            records = list(session.run(query, event_id=event_id))
        return [DirectAffectedCompany(event_id=str(r["event_id"]), company_id=str(r["company_id"]), company_name=str(r["company_name"]), severity=str(r["severity"])) for r in records]

    def get_one_hop_downstream(self, company_id: str) -> list[SupplyEdge]:
        query = """MATCH (source:Company {company_id: $company_id})-[r:SUPPLIES]->(target:Company)
        RETURN source.company_id AS source_company_id, source.name AS source_company_name,
        target.company_id AS target_company_id, target.name AS target_company_name,
        coalesce(r.dependency_weight, $default_weight) AS dependency_weight,
        CASE WHEN r.dependency_weight IS NULL THEN 'default' ELSE 'relationship' END AS weight_source
        ORDER BY target.company_id"""
        with self.connection.driver.session() as session:
            records = list(session.run(query, company_id=company_id, default_weight=DEFAULT_DEPENDENCY_WEIGHT))
        return [SupplyEdge(source_company_id=str(r["source_company_id"]), source_company_name=str(r["source_company_name"]), target_company_id=str(r["target_company_id"]), target_company_name=str(r["target_company_name"]), dependency_weight=float(r["dependency_weight"]), weight_source=str(r["weight_source"])) for r in records]

    def get_two_hop_downstream(self, company_id: str) -> list[TwoHopSupplyPath]:
        query = """MATCH (source:Company {company_id: $company_id})-[r1:SUPPLIES]->(hop1:Company)-[r2:SUPPLIES]->(hop2:Company)
        WHERE source <> hop1 AND source <> hop2 AND hop1 <> hop2
        RETURN DISTINCT source.company_id AS source_company_id, source.name AS source_company_name,
        hop1.company_id AS hop_1_company_id, hop1.name AS hop_1_company_name,
        hop2.company_id AS hop_2_company_id, hop2.name AS hop_2_company_name,
        coalesce(r1.dependency_weight, $default_weight) AS hop_1_weight,
        CASE WHEN r1.dependency_weight IS NULL THEN 'default' ELSE 'relationship' END AS hop_1_weight_source,
        coalesce(r2.dependency_weight, $default_weight) AS hop_2_weight,
        CASE WHEN r2.dependency_weight IS NULL THEN 'default' ELSE 'relationship' END AS hop_2_weight_source
        ORDER BY hop_1_company_id, hop_2_company_id"""
        with self.connection.driver.session() as session:
            records = list(session.run(query, company_id=company_id, default_weight=DEFAULT_DEPENDENCY_WEIGHT))
        return [TwoHopSupplyPath(source_company_id=str(r["source_company_id"]), source_company_name=str(r["source_company_name"]), hop_1_company_id=str(r["hop_1_company_id"]), hop_1_company_name=str(r["hop_1_company_name"]), hop_2_company_id=str(r["hop_2_company_id"]), hop_2_company_name=str(r["hop_2_company_name"]), hop_1_weight=float(r["hop_1_weight"]), hop_1_weight_source=str(r["hop_1_weight_source"]), hop_2_weight=float(r["hop_2_weight"]), hop_2_weight_source=str(r["hop_2_weight_source"])) for r in records]

    def get_three_hop_downstream(self, company_id: str) -> list[ThreeHopSupplyPath]:
        query = """MATCH (source:Company {company_id: $company_id})-[r1:SUPPLIES]->(hop1:Company)-[r2:SUPPLIES]->(hop2:Company)-[r3:SUPPLIES]->(hop3:Company)
        WHERE source <> hop1 AND source <> hop2 AND source <> hop3 AND hop1 <> hop2 AND hop1 <> hop3 AND hop2 <> hop3
        RETURN DISTINCT source.company_id AS source_company_id, source.name AS source_company_name,
        hop1.company_id AS hop_1_company_id, hop1.name AS hop_1_company_name,
        hop2.company_id AS hop_2_company_id, hop2.name AS hop_2_company_name,
        hop3.company_id AS hop_3_company_id, hop3.name AS hop_3_company_name,
        coalesce(r1.dependency_weight, $default_weight) AS hop_1_weight,
        CASE WHEN r1.dependency_weight IS NULL THEN 'default' ELSE 'relationship' END AS hop_1_weight_source,
        coalesce(r2.dependency_weight, $default_weight) AS hop_2_weight,
        CASE WHEN r2.dependency_weight IS NULL THEN 'default' ELSE 'relationship' END AS hop_2_weight_source,
        coalesce(r3.dependency_weight, $default_weight) AS hop_3_weight,
        CASE WHEN r3.dependency_weight IS NULL THEN 'default' ELSE 'relationship' END AS hop_3_weight_source
        ORDER BY hop_1_company_id, hop_2_company_id, hop_3_company_id"""
        with self.connection.driver.session() as session:
            records = list(session.run(query, company_id=company_id, default_weight=DEFAULT_DEPENDENCY_WEIGHT))
        return [ThreeHopSupplyPath(source_company_id=str(r["source_company_id"]), source_company_name=str(r["source_company_name"]), hop_1_company_id=str(r["hop_1_company_id"]), hop_1_company_name=str(r["hop_1_company_name"]), hop_2_company_id=str(r["hop_2_company_id"]), hop_2_company_name=str(r["hop_2_company_name"]), hop_3_company_id=str(r["hop_3_company_id"]), hop_3_company_name=str(r["hop_3_company_name"]), hop_1_weight=float(r["hop_1_weight"]), hop_1_weight_source=str(r["hop_1_weight_source"]), hop_2_weight=float(r["hop_2_weight"]), hop_2_weight_source=str(r["hop_2_weight_source"]), hop_3_weight=float(r["hop_3_weight"]), hop_3_weight_source=str(r["hop_3_weight_source"])) for r in records]

    def company_exists(self, company_id: str) -> bool:
        with self.connection.driver.session() as session:
            record = session.run("MATCH (company:Company {company_id: $company_id}) RETURN count(company) > 0 AS exists", company_id=company_id).single()
        return bool(record["exists"]) if record else False

    def event_exists(self, event_id: str) -> bool:
        with self.connection.driver.session() as session:
            record = session.run("MATCH (event:Event {event_id: $event_id}) RETURN count(event) > 0 AS exists", event_id=event_id).single()
        return bool(record["exists"]) if record else False

    @staticmethod
    def _blast_radius_rows(records, *, event_mode: bool) -> list[dict]:
        """Project actual directed paths without nested Cypher property projections.

        Some Neo4j 5 planners fail internally when combining DISTINCT, nested
        relationship map projections and ORDER BY list comprehensions. Return
        matched paths directly and serialize their hydrated nodes/relationships.
        This keeps parallel edge identity and avoids additional graph queries.
        """
        unique = {}
        for record in records:
            path = record["matched_path"]
            nodes = [
                {"company_id": node["company_id"], "name": node["name"]}
                for node in path.nodes
            ]
            edges = []
            for index, relationship in enumerate(path.relationships):
                source = nodes[index]["company_id"]
                target = nodes[index + 1]["company_id"]
                properties = dict(relationship)
                stored_weight = properties.get("dependency_weight")
                edges.append({
                    "id": f"company:{source}|SUPPLIES|company:{target}|{relationship.element_id}",
                    "source_company_id": source,
                    "target_company_id": target,
                    "dependency_weight": DEFAULT_DEPENDENCY_WEIGHT if stored_weight is None else stored_weight,
                    "weight_source": "default" if stored_weight is None else "relationship",
                    "properties": properties,
                })
            origin, target = nodes[0], nodes[-1]
            row = {
                "target_company_id": target["company_id"],
                "target_company_name": target["name"],
                "hop_distance": len(edges),
                "path_nodes": nodes,
                "path_relationships": edges,
            }
            if event_mode:
                event = record["matched_event"]
                row.update({
                    "event_id": event["event_id"],
                    "event_type": event.get("event_type"),
                    "severity": event.get("severity"),
                    "affected_company_id": origin["company_id"],
                    "affected_company_name": origin["name"],
                    "dependency_weights": [edge["dependency_weight"] for edge in edges],
                })
            else:
                row.update({
                    "source_company_id": origin["company_id"],
                    "source_company_name": origin["name"],
                })
            edge_ids = tuple(edge["id"] for edge in edges)
            # Duplicate AFFECTS relationships can return the same exact path.
            # Distinct parallel SUPPLIES relationships must remain candidates.
            identity = (row.get("event_id"), origin["company_id"], target["company_id"], edge_ids)
            unique.setdefault(identity, row)
        return sorted(unique.values(), key=lambda row: (
            row["hop_distance"], row["target_company_id"],
            row.get("affected_company_id", row.get("source_company_id")),
            tuple(edge["id"] for edge in row["path_relationships"]),
        ))

    def get_company_blast_radius(self, company_id: str, *, max_hops: int = 3) -> list[dict]:
        if max_hops not in {1, 2, 3}: raise ValueError("max_hops must be between 1 and 3.")
        query = f"""MATCH path = (source:Company {{company_id: $company_id}})-[:SUPPLIES*1..{max_hops}]->(target:Company)
        WHERE target <> source AND all(node IN nodes(path) WHERE single(other IN nodes(path) WHERE other = node))
        RETURN path AS matched_path"""
        with self.connection.driver.session() as session:
            return self._blast_radius_rows(session.run(query, company_id=company_id), event_mode=False)

    def get_event_blast_radius(self, event_id: str, *, max_hops: int = 3) -> list[dict]:
        if max_hops not in {1, 2, 3}: raise ValueError("max_hops must be between 1 and 3.")
        query = f"""MATCH (event:Event {{event_id: $event_id}})-[:AFFECTS]->(source:Company)
        MATCH path = (source)-[:SUPPLIES*0..{max_hops}]->(target:Company)
        WHERE all(node IN nodes(path) WHERE single(other IN nodes(path) WHERE other = node))
        RETURN event AS matched_event, path AS matched_path"""
        with self.connection.driver.session() as session:
            return self._blast_radius_rows(session.run(query, event_id=event_id), event_mode=True)

    def get_company_event_exposure(self, company_id: str, *, max_hops: int = 3) -> list[dict]:
        if max_hops not in {1, 2, 3}: raise ValueError("max_hops must be between 1 and 3.")
        query = f"""MATCH (event:Event)-[:AFFECTS]->(source:Company)
        MATCH path = (source)-[:SUPPLIES*0..{max_hops}]->(target:Company {{company_id: $company_id}})
        WHERE all(node IN nodes(path) WHERE single(other IN nodes(path) WHERE other = node))
        WITH event, source, target, path, length(path) AS hop_distance
        RETURN DISTINCT event.event_id AS event_id, event.event_type AS event_type, event.severity AS severity,
        event.timestamp AS timestamp, event.source AS source, event.confidence AS confidence,
        event.description AS description, source.company_id AS affected_company_id,
        source.name AS affected_company_name, target.company_id AS target_company_id,
        target.name AS target_company_name, hop_distance,
        [relationship IN relationships(path) | coalesce(relationship.dependency_weight, $default_weight)] AS dependency_weights,
        [node IN nodes(path) | {{company_id: node.company_id, name: node.name}}] AS path_nodes
        ORDER BY timestamp DESC, event_id, hop_distance"""
        with self.connection.driver.session() as session:
            records = list(session.run(query, company_id=company_id, default_weight=DEFAULT_DEPENDENCY_WEIGHT))
        return [dict(r) for r in records]

    def get_company_risk_history(self, company_id: str, *, max_hops: int = 3, limit: int = 100) -> list[dict]:
        """Return event exposures in chronological order for historical risk reconstruction."""
        rows = self.get_company_event_exposure(company_id, max_hops=max_hops)
        rows = [row for row in rows if row.get("timestamp") is not None]
        rows.sort(key=lambda row: str(row["timestamp"]))
        # Apply the public point limit only after strongest-event reconstruction.
        return rows

    def get_ranking_inputs(self, *, max_hops: int = 3) -> tuple[list[dict], list[dict]]:
        """Read a bounded complete research-graph population and candidate paths.

        Reject over-cap populations rather than returning an incomplete ranking.
        Both statements run in one read transaction; no company-by-company queries.
        """
        from neo4j import READ_ACCESS

        if max_hops not in {1, 2, 3}:
            raise ValueError("max_hops must be between 1 and 3.")
        def read(tx):
            population = [dict(record) for record in tx.run("""
                MATCH (c:Company)
                OPTIONAL MATCH (c)-[:OPERATES_IN]->(i:Industry)
                WITH c, collect(DISTINCT {id:i.industry_id, name:i.name, present:i IS NOT NULL}) AS industries
                RETURN c.company_id AS company_id, c.name AS name, industries
                LIMIT 2001
            """)]
            if len(population) > 2000:
                raise ValueError("Ranking population exceeds the 2000-company safety bound.")
            paths = []
            query = f"""MATCH (event:Event)-[:AFFECTS]->(source:Company)
                MATCH path = (source)-[:SUPPLIES*0..{max_hops}]->(target:Company)
                WHERE all(node IN nodes(path) WHERE single(other IN nodes(path) WHERE other = node))
                RETURN event AS matched_event, path AS matched_path LIMIT 50001"""
            for record in tx.run(query):
                if len(paths) == 50000:
                    raise ValueError("Ranking path population exceeds the 50000-path safety bound.")
                event, path = record["matched_event"], record["matched_path"]
                paths.append({
                    "event_id": event["event_id"], "severity": event.get("severity"),
                    "target_company_id": path.nodes[-1]["company_id"],
                    "hop_distance": len(path.relationships),
                    "dependency_weights": [
                        DEFAULT_DEPENDENCY_WEIGHT if rel.get("dependency_weight") is None else rel["dependency_weight"]
                        for rel in path.relationships
                    ],
                })
            return population, paths
        with self.connection.driver.session(default_access_mode=READ_ACCESS) as session:
            with session.begin_transaction(timeout=20) as tx:
                result = read(tx)
                tx.commit()
                return result
