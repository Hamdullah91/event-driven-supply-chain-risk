"""Read-only graph quality audit and controlled real Agent contract acceptance.

Uses actual validated Neo4j Path results and FastAPI response serialization;
only planner/proposal selection is controlled. No provider request or writes.
"""
from __future__ import annotations

import asyncio
from collections import Counter, defaultdict, deque
import json
import math
import os

from neo4j import READ_ACCESS
from fastapi.testclient import TestClient

from src.agent.controller import AgentController
from src.agent.graph_inspector import GraphInspector
from src.agent.models import AgentPlan,Intent,ToolName,CypherProposal
from src.api.app import create_app
from src.api.dependencies import get_agent_service
from src.api.services.agent import AgentQueryService
from src.events.read_repository import EventReadRepository
from src.graph.company_repository import CompanyGraphRepository
from src.graph.connection import Neo4jConnection
from src.graph.evidence_contract import entity_reference, graph_id, finite_fraction
from src.provenance import relationship_evidence_availability


def audit(connection):
    with connection.driver.session(default_access_mode=READ_ACCESS) as session:
        with session.begin_transaction(timeout=20) as tx:
            raw=list(tx.run("MATCH (n) RETURN n LIMIT 2001"))
            links=list(tx.run("MATCH (a)-[r]->(b) RETURN a,r,b LIMIT 10001"))
            if len(raw)>2000 or len(links)>10000:
                raise ValueError("Audit population exceeds bound")
            nodes={}
            by_ref={}
            for row in raw:
                n=row["n"]; ref=entity_reference(n.labels,dict(n))
                if ref is None or graph_id(ref) in nodes:
                    raise ValueError("Missing/duplicate canonical graph identity")
                nodes[graph_id(ref)]=(ref,dict(n));by_ref[n.element_id]=graph_id(ref)
            relationships=[]
            for row in links:
                a,r,b=row["a"],row["r"],row["b"]
                relationships.append((by_ref[a.element_id],r.type,by_ref[b.element_id],r.element_id,dict(r)))
            tx.commit()
    counts=Counter(ref.type for ref,_ in nodes.values())
    company_ids={k for k,(n,_) in nodes.items() if n.type=="Company"}
    industries=defaultdict(set)
    adjacency=defaultdict(set)
    affected=defaultdict(set)
    sites=defaultdict(set)
    for a,kind,b,_,props in relationships:
        if kind=="OPERATES_IN" and a in company_ids:
            industries[a].add(b)
        if kind=="SUPPLIES" and a in company_ids and b in company_ids:
            adjacency[a].add(b)
        if kind=="AFFECTS":
            affected[a].add(b)
        if kind=="OCCURS_AT":
            sites[a].add(b)
    events=[]
    for key,(n,p) in nodes.items():
        if n.type!="Event":continue
        events.append({"id":n.id,"severity":p.get("severity"),"confidence":finite_fraction(p.get("confidence")),"affected_count":len(affected[key]),"occurrence_count":len(sites[key]),"entity_id_present":bool(p.get("entity_id")),"source_present":bool(p.get("source"))})
    locations=[]
    for key,(n,p) in nodes.items():
        if n.type!="Location":continue
        lat,lon=p.get("latitude"),p.get("longitude")
        valid=type(lat) in (int,float) and type(lon) in (int,float) and math.isfinite(lat) and math.isfinite(lon) and -90<=lat<=90 and -180<=lon<=180
        locations.append({"id":n.id,"valid_pair":valid,"source_present":bool(p.get("coordinate_source"))})
    reach=Counter()
    for origin in company_ids:
        seen={origin}; queue=deque([(origin,0)])
        while queue:
            current,hop=queue.popleft()
            reach[origin]=max(reach[origin],hop)
            if hop<3:
                for target in adjacency[current]-seen:
                    seen.add(target);queue.append((target,hop+1))
    supply=[row for row in relationships if row[1]=="SUPPLIES"]
    company_links=[row for row in relationships if row[0] in company_ids and row[2] in company_ids]
    cross=Counter()
    for a,kind,b,_,_ in company_links:
        category="unknown_industry" if not industries[a] or not industries[b] else "disjoint_industries" if industries[a].isdisjoint(industries[b]) else "shared_industry"
        cross[kind+":"+category]+=1
    report={"node_counts":dict(counts),"relationship_counts":dict(Counter(row[1] for row in relationships)),
        "evidence_availability":dict(Counter(relationship_evidence_availability(row[4]).value for row in relationships)),
        "missing_source":sum(not any(row[4].get(k) for k in ("source","source_type","source_url")) for row in relationships),
        "missing_confidence":sum(finite_fraction(row[4].get("confidence")) is None for row in relationships),
        "missing_source_url":sum(not row[4].get("source_url") for row in relationships),
        "supply_missing_stored_weight":sum(row[4].get("dependency_weight") is None for row in supply),
        "supply_invalid_stored_weight":sum(row[4].get("dependency_weight") is not None and finite_fraction(row[4]["dependency_weight"]) is None for row in supply),
        "event_severity_counts":dict(Counter(str(e["severity"]) for e in events)),
        "events_without_affected_link":sum(not e["affected_count"] for e in events),
        "events_without_entity_id":sum(not e["entity_id_present"] for e in events),
        "events_without_occurrence":sum(not e["occurrence_count"] for e in events),
        "events":sorted(events,key=lambda e:e["id"]),"locations":sorted(locations,key=lambda l:l["id"]),
        "industry_membership_counts":dict(Counter(i for c in company_ids for i in industries[c])),
        "companies_unassigned_industry":sum(not industries[c] for c in company_ids),
        "company_company_relationship_industry_overlap":dict(cross),
        "max_reachable_shortest_hop_within_three":dict(Counter(str(reach[c]) for c in company_ids)),
        "notes":["Graph presence is not independent source accuracy.","No affected link is not proof of failed NLP resolution.","Shortest-hop reach is topology, not risk score.","No severity inferred from confidence.","Industry overlap is recorded membership, not inferred business sector."]}
    return report,nodes,relationships


def main():
    connection=Neo4jConnection()
    try:
        report,nodes,links=audit(connection)
        before=report
        # Prefer reverse traversal of an existing directed company dependency.
        candidates=sorted((a,k,b,r,p) for a,k,b,r,p in links if a!=b and a.startswith("company:") and b.startswith("company:") and k in {"SUPPLIES","DEPENDS_ON"})
        if not candidates:
            raise RuntimeError("No actual company dependency for canonical path test")
        a,kind,b,_,_=candidates[0]
        source,target=nodes[a][0],nodes[b][0]
        # Fixed query structure; parameterized canonical IDs, never user-provided Cypher.
        proposal=CypherProposal(cypher="MATCH p=(b:Company)<-[:SUPPLIES|DEPENDS_ON]-(a:Company) WHERE a.company_id = $source AND b.company_id = $target RETURN p AS path LIMIT 100",parameters={"source":source.id,"target":target.id})
        class ControlledController(AgentController):
            async def prepare(self,question):
                self.cypher_validator.ensure_safe(proposal)
                return AgentPlan(intent=Intent.GRAPH_LOOKUP,tool=ToolName.GRAPH_QUERY,objective="Controlled contract acceptance",requires_generated_cypher=True),proposal
        controller=ControlledController(planner=None,cypher_generator=None,graph_inspector=GraphInspector(connection.driver))
        service=AgentQueryService(controller,CompanyGraphRepository(connection),None)
        app=create_app()
        app.dependency_overrides[get_agent_service]=lambda:service
        response=TestClient(app).post("/api/v1/agent/query",json={"question":"Controlled exact dependency contract"})
        if response.status_code!=200:
            raise RuntimeError("Agent contract failed: "+response.text)
        answer=response.json()
        actual={f"{a}|{k}|{b}|{r}":(a,k,b) for a,k,b,r,_ in links}
        paths=answer["canonical_paths"]
        assert paths and len(paths)==len(answer["dependency_paths"])
        for path in paths:
            assert path["hop_count"]==1 and path["edges"][0]["traversal"]=="REVERSE"
            edge=path["edges"][0]
            assert actual[edge["id"]]==(edge["source"],edge["type"],edge["target"])
            assert path["metric"]=="STRUCTURE" and path["metric_value"] is None
        repository=EventReadRepository(connection)
        event_links={}
        for e in report["events"]:
            detail=repository.get_event(e["id"])
            actual_links={f"{a}|{k}|{b}|{r}" for a,k,b,r,_ in links if a=="event:"+e["id"] and k in {"AFFECTS","OCCURS_AT"}}
            assert {v["relationship_id"] for v in detail["graph_associations"]}==actual_links
            event_links[e["id"]]=detail["graph_associations"]
        after,_,_=audit(connection)
        assert before==after
        print(json.dumps({"mode":"controlled planner, real validated Neo4j path + FastAPI serialization; read-only", "audit":report,"answer":answer,"event_links":event_links,"focus":target.id},ensure_ascii=True,sort_keys=True))
    finally:
        connection.close()


if __name__=="__main__":
    main()
