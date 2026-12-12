"""Independent read-only local graph population and city-coordinate audit."""
from __future__ import annotations

import json
import math

from neo4j import READ_ACCESS
from src.graph.connection import Neo4jConnection

KINDS = ("Company", "Facility", "Location", "Country", "Event", "Industry")


def main():
    connection = Neo4jConnection()
    try:
        with connection.driver.session(default_access_mode=READ_ACCESS) as session:
            with session.begin_transaction(timeout=15) as tx:
                counts = {}
                for kind in KINDS:
                    counts[kind] = tx.run(f"MATCH (n:{kind}) RETURN count(n) AS n").single()["n"]
                    if counts[kind] > 2000:
                        raise ValueError("Audit population exceeds safety bound")
                locations = []
                for row in tx.run("MATCH (l:Location) RETURN l.location_id AS id, l.city AS city, l.latitude AS lat, l.longitude AS lon, l.coordinate_source AS source ORDER BY id"):
                    lat, lon = row["lat"], row["lon"]
                    valid = type(lat) in (int,float) and type(lon) in (int,float) and math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180
                    sourced = isinstance(row["source"], str) and bool(row["source"].strip()) and isinstance(row["city"], str) and bool(row["city"].strip())
                    locations.append({"id":row["id"],"valid_pair":valid,"source_backed":bool(valid and sourced),
                                      "latitude":lat if valid and sourced else None,"longitude":lon if valid and sourced else None})
                facilities = [dict(r) for r in tx.run("""
                    MATCH (f:Facility)
                    OPTIONAL MATCH (c:Company)-[:OPERATES]->(f)
                    WITH f, collect(DISTINCT c.company_id) AS operators
                    OPTIONAL MATCH (f)-[r:LOCATED_IN]->(l)
                    WHERE l:Location OR l:Country
                    RETURN f.facility_id AS id, operators, collect(DISTINCT l.location_id) AS locations,
                           collect(DISTINCT l.country_id) AS direct_countries
                    ORDER BY id
                """)]
                events = [dict(r) for r in tx.run("""
                    MATCH (e:Event)
                    OPTIONAL MATCH (e)-[:OCCURS_AT]->(s)
                    WHERE s:Facility OR s:Location OR s:Country
                    WITH e, collect(DISTINCT coalesce(s.facility_id,s.location_id,s.country_id)) AS sites
                    OPTIONAL MATCH (e)-[:AFFECTS]->(a)
                    WHERE a:Company OR a:Facility
                    RETURN e.event_id AS id, sites, collect(DISTINCT coalesce(a.company_id,a.facility_id)) AS affected
                    ORDER BY id
                """)]
                tx.commit()
                print(json.dumps({"counts":counts,"locations":locations,"facilities":facilities,"events":events},ensure_ascii=True,sort_keys=True))
    finally:
        connection.close()


if __name__ == "__main__":
    main()
