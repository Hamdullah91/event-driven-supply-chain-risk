"""Seed ONLY a disposable, empty, explicitly authorized loopback Neo4j for hosted 4C tests."""
from __future__ import annotations

import os
import time
from urllib.parse import urlparse

from src.graph.connection import Neo4jConnection


def main():
    uri = urlparse(os.getenv("NEO4J_URI", ""))
    if os.getenv("PHASE4C_ISOLATED") != "1" or uri.hostname not in {"127.0.0.1", "localhost"}:
        raise RuntimeError("Refuse fixture write: requires explicitly designated isolated loopback Neo4j")
    connection = Neo4jConnection()
    try:
        for attempt in range(90):
            try:
                connection.verify_connection()
                break
            except Exception:
                if attempt == 89:
                    raise
                time.sleep(1)
        with connection.driver.session() as session:
            if session.run("MATCH (n) RETURN count(n) AS n").single()["n"] != 0:
                raise RuntimeError("Refuse fixture write to a nonempty database")
            session.run("""
                CREATE (a:Company {company_id:'p4c-a', name:'Fixture A'})
                CREATE (b:Company {company_id:'p4c-b', name:'Fixture B'})
                CREATE (c:Company {company_id:'p4c-c', name:'Fixture C'})
                CREATE (d:Company {company_id:'p4c-d', name:'Fixture D'})
                CREATE (e:Company {company_id:'p4c-h4', name:'Fixture H4'})
                CREATE (o:Company {company_id:'p4c-other', name:'Fixture second origin'})
                CREATE (u:Company {company_id:'p4c-unrelated', name:'Fixture unrelated'})
                CREATE (i:Industry {industry_id:'p4d-i', name:'Fixture semiconductors'})
                CREATE (j:Industry {industry_id:'p4d-j', name:'Fixture aerospace'})
                CREATE (a)-[:OPERATES_IN]->(i), (b)-[:OPERATES_IN]->(i), (b)-[:OPERATES_IN]->(j), (c)-[:OPERATES_IN]->(j), (d)-[:OPERATES_IN]->(j)
                CREATE (a)-[:SUPPLIES {dependency_weight:0.8, source:'isolated fixture', confidence:1.0}]->(b)
                CREATE (a)-[:SUPPLIES {dependency_weight:0.4, source:'weaker fixture', confidence:1.0}]->(b)
                CREATE (o)-[:SUPPLIES {dependency_weight:0.2, source:'isolated fixture'}]->(b)
                CREATE (b)-[:SUPPLIES {dependency_weight:0.5, source:'isolated fixture'}]->(c)
                CREATE (c)-[:SUPPLIES {source:'isolated fixture'}]->(d)
                CREATE (d)-[:SUPPLIES {dependency_weight:0.9, source:'isolated fixture'}]->(e)
                CREATE (x:Event {event_id:'p4c-event', event_type:'FACILITY_OUTAGE', severity:'high', source:'isolated synthetic scenario', timestamp:'2026-01-01T00:00:00Z', confidence:0.95, description:'Controlled test scenario, not actual news'})
                CREATE (y:Event {event_id:'p4c-second', event_type:'SUPPLY_DISRUPTION', severity:'medium', source:'isolated synthetic scenario', timestamp:'2026-01-02T00:00:00Z', confidence:0.9, description:'Controlled second Event'})
                CREATE (z:Event {event_id:'p4c-unknown', event_type:'QUOTA_CHANGE', severity:'unknown', source:'isolated synthetic scenario', timestamp:'2026-01-03T00:00:00Z', confidence:0.99, description:'Controlled zero-risk Event'})
                CREATE (:Event {event_id:'p4c-empty', event_type:'QUOTA_CHANGE', severity:'unknown', source:'isolated synthetic scenario', timestamp:'2026-01-04T00:00:00Z', confidence:0.9, description:'No linked company'})
                CREATE (x)-[:AFFECTS]->(a), (x)-[:AFFECTS]->(o), (y)-[:AFFECTS]->(b), (z)-[:AFFECTS]->(a)
                CREATE (k:Country {country_id:'p4e-k',name:'Fixture Country K'})
                CREATE (m:Country {country_id:'p4e-m',name:'Fixture Country M'})
                CREATE (l:Location {location_id:'p4e-l',city:'Fixture City L',latitude:20.0,longitude:30.0,coordinate_source:'synthetic fixture'})
                CREATE (n:Location {location_id:'p4e-n',city:'Fixture City N',latitude:0.0,longitude:0.0,coordinate_source:'synthetic fixture'})
                CREATE (bad:Location {location_id:'p4e-invalid',city:'Fixture invalid',latitude:91.0,longitude:0.0,coordinate_source:'synthetic fixture'})
                CREATE (:Location {location_id:'p4e-unsourced',city:'Fixture unsourced',latitude:10.0,longitude:10.0})
                CREATE (:Location {location_id:'p4e-missing',city:'Fixture missing'})
                CREATE (fa:Facility {facility_id:'p4e-fa',name:'Fixture Facility A',verification_status:'verified',source_type:'synthetic fixture'})
                CREATE (fb:Facility {facility_id:'p4e-fb',name:'Fixture Facility B',verification_status:'verified',source_type:'synthetic fixture'})
                CREATE (fu:Facility {facility_id:'p4e-fu',name:'Fixture unverified facility'})
                CREATE (fi:Facility {facility_id:'p4e-fi',name:'Fixture invalid-coordinate facility',verification_status:'verified'})
                CREATE (fc:Facility {facility_id:'p4e-fc',name:'Fixture country-only facility',verification_status:'verified'})
                CREATE (:Facility {facility_id:'p4e-fm',name:'Fixture unlocated facility'})
                CREATE (l)-[:LOCATED_IN]->(k), (n)-[:LOCATED_IN]->(m), (bad)-[:LOCATED_IN]->(k)
                CREATE (a)-[:OPERATES]->(fa), (b)-[:OPERATES]->(fb), (a)-[:OPERATES]->(fi), (c)-[:OPERATES]->(fu), (c)-[:OPERATES]->(fc)
                CREATE (fa)-[:LOCATED_IN {verification_status:'verified',source:'synthetic fixture'}]->(l)
                CREATE (fb)-[:LOCATED_IN {verification_status:'verified',source:'synthetic fixture'}]->(l)
                CREATE (fu)-[:LOCATED_IN]->(n), (fi)-[:LOCATED_IN {verification_status:'verified'}]->(bad), (fc)-[:LOCATED_IN]->(m)
                CREATE (x)-[:OCCURS_AT {confidence:0.8,source:'synthetic fixture'}]->(fa), (y)-[:OCCURS_AT {confidence:0.6}]->(n)
                CREATE (u)-[:LOCATED_IN]->(m)
            """).consume()
            print("Isolated Phase 4C fixture seeded (synthetic scenario, real Neo4j)")
    finally:
        connection.close()


if __name__ == "__main__":
    main()
