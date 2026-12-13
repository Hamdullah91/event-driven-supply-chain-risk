"""TEST ONLY: disposable Neo4j + same-process NewsPoller/WS via local file commands.

No HTTP injection route. No external provider requests. Controlled article, classifier
and resolved NLP inputs; actual NewsRepository, poll_once, EventPipeline, graph,
severity, RiskAnalyticsService, publisher and native WebSocket after that boundary.
Run only in a fresh dedicated acceptance environment; refuses an existing graph.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from contextlib import asynccontextmanager, suppress
from datetime import UTC, datetime
from pathlib import Path

IDS = {"p4g-" + s for s in ("a", "b", "c", "d", "e", "o", "u")}
SOURCE = "TEST Phase 4G controlled input"
COMMANDS = ("high", "duplicate", "multi", "unknown", "disconnect")
logger = logging.getLogger(__name__)


def guard():
    expected = {
        "PHASE4G_ISOLATED": "1",
        "NEO4J_URI": "bolt://127.0.0.1:17687",
        "NEO4J_USERNAME": "neo4j",
        "NEO4J_PASSWORD": "phase4g-disposable-only",
        "NEO4J_DATABASE": "neo4j",
        "NEWS_POLLER_ENABLED": "false",
    }
    if any(os.environ.get(k) != v for k, v in expected.items()):
        raise RuntimeError("Refusing controlled writes: dedicated fixture configuration required")
    directory = Path(os.environ["PHASE4G_CONTROL_DIR"])
    if not directory.is_absolute() or not directory.is_dir() or any(directory.iterdir()):
        raise RuntimeError("Control directory must be a new, empty absolute directory")
    return directory


def main():
    directory = guard()
    # Import only after environment validation. No settings changes in production.
    import uvicorn
    from src.api.app import create_app, lifespan
    from src.api.dependencies import get_neo4j_connection
    from src.api.services.risk import RiskAnalyticsService
    from src.api.services.risk_stream import RiskStreamService
    from src.api.websocket import risk_connection_manager
    from src.events.pipeline import EventPipeline
    from src.graph.repository import GraphRepository
    from src.ingestion.news.classification import ClassifiedNewsArticle
    from src.ingestion.news.models import NewsArticle, build_article_id
    from src.ingestion.news.nlp_processor import NewsNLPResult
    from src.ingestion.news.poller import NewsPoller
    from src.ingestion.news.repository import NewsRepository
    from src.nlp.entity_resolution.models import ResolvedEntity
    from src.risk.repository import RiskRepository

    conn = get_neo4j_connection()
    for attempt in range(90):
        try:
            conn.verify_connection()
            break
        except Exception:
            if attempt == 89:
                raise
            time.sleep(1)
    with conn.driver.session() as session:
        if session.run("MATCH (n) RETURN count(n) AS n").single()["n"] != 0:
            raise RuntimeError("Refusing fixture seed on nonempty graph")
        session.run("""
            CREATE (a:Company {company_id:'p4g-a',name:'TEST A',seed_source:'TEST 4G'})
            CREATE (b:Company {company_id:'p4g-b',name:'TEST B',seed_source:'TEST 4G'})
            CREATE (c:Company {company_id:'p4g-c',name:'TEST C',seed_source:'TEST 4G'})
            CREATE (d:Company {company_id:'p4g-d',name:'TEST D',seed_source:'TEST 4G'})
            CREATE (e:Company {company_id:'p4g-e',name:'TEST E H4',seed_source:'TEST 4G'})
            CREATE (o:Company {company_id:'p4g-o',name:'TEST Other origin',seed_source:'TEST 4G'})
            CREATE (u:Company {company_id:'p4g-u',name:'TEST Unrelated',seed_source:'TEST 4G'})
            CREATE (a)-[:SUPPLIES {dependency_weight:0.8,source:'TEST 4G'}]->(b)
            CREATE (a)-[:SUPPLIES {dependency_weight:0.4,source:'TEST weaker parallel path'}]->(b)
            CREATE (o)-[:SUPPLIES {dependency_weight:0.2,source:'TEST converging path'}]->(b)
            CREATE (b)-[:SUPPLIES {dependency_weight:0.5,source:'TEST 4G'}]->(c)
            CREATE (c)-[:SUPPLIES {dependency_weight:1.0,source:'TEST 4G'}]->(d)
            CREATE (d)-[:SUPPLIES {dependency_weight:0.9,source:'TEST 4G'}]->(e)
        """).consume()

    # Explicit controlled boundary: no claim of natural news or classifier accuracy.
    cases = {
        "high": ("TEST A factory shutdown halted production", "FACILITY_OUTAGE", ["a"]),
        "multi": ("TEST A and TEST Other origin report disruption", "SUPPLY_DISRUPTION", ["a","o"]),
        "unknown": ("TEST A reports quarterly update", "QUOTA_CHANGE", ["a"]),
    }
    articles = {}
    metadata = {}
    for case,(title,label,origins) in cases.items():
        now = datetime.now(UTC)
        url = "https://example.invalid/phase4g/" + case
        article = NewsArticle(article_id=build_article_id(title=title,url=url,source=SOURCE,published_at=now),
                              title=title,url=url,source=SOURCE,published_at=now,ingested_at=now)
        articles[case] = article
        metadata[article.article_id] = (label, origins)

    class ControlledClient:
        current = "high"
        async def fetch_articles(self, **kwargs):
            return [articles[self.current]]

    class ControlledClassification:
        def classify(self, article):
            label,_ = metadata[article.article_id]
            return ClassifiedNewsArticle(article_id=article.article_id,title=article.title,url=article.url,
                source=article.source,published_at=article.published_at,ingested_at=article.ingested_at,
                event_type=label,confidence=.95,requires_review=False,second_event_type="REGULATION_CHANGE",
                second_confidence=.02,confidence_margin=.93)

    class ControlledNLP:
        def process(self, article):
            _,origins = metadata[article.article_id]
            resolved = [ResolvedEntity(original_name="TEST "+s.upper(), normalized_name="test "+s,
                canonical_id="p4g-"+s,canonical_name="TEST "+s.upper(),confidence=1.0,
                resolution_method="TEST controlled resolution") for s in origins]
            return NewsNLPResult(article_id=article.article_id,entities=[],resolved_companies=resolved,triplets=[])

    client = ControlledClient()
    news = NewsRepository(directory / "isolated-news.sqlite")
    poller = NewsPoller(client=client,repository=news,query="TEST controlled inputs",
        classification_service=ControlledClassification(),nlp_processor=ControlledNLP(),
        event_pipeline=EventPipeline(graph_repository=GraphRepository(conn)),
        risk_stream_service=RiskStreamService(RiskAnalyticsService(RiskRepository(conn))))

    def snapshot():
        with conn.driver.session() as session:
            companies = [r["id"] for r in session.run("MATCH (c:Company) RETURN c.company_id AS id ORDER BY id")]
            if len(companies)!=len(IDS) or set(companies)!=IDS:
                raise RuntimeError("Unexpected Company population in isolated graph")
            foreign = session.run("MATCH (n) WHERE NOT n:Company AND NOT n:Event RETURN count(n) AS n").single()["n"]
            if foreign:
                raise RuntimeError("Unexpected graph node type")
            events = [dict(r) for r in session.run("""
                MATCH (e:Event) OPTIONAL MATCH (e)-[:AFFECTS]->(c:Company)
                RETURN e.event_id AS id,e.source AS source,e.severity AS severity,
                       e.event_type AS type,e.payload AS payload,collect(DISTINCT c.company_id) AS origins ORDER BY id
            """)]
            if any(e["source"]!=SOURCE for e in events):
                raise RuntimeError("Unexpected Event source")
            edges = [dict(r) for r in session.run("""
                MATCH (a:Company)-[r:SUPPLIES]->(b:Company)
                RETURN a.company_id AS source,b.company_id AS target,r.dependency_weight AS weight
                ORDER BY source,target,weight
            """)]
            return {"companies":companies,"events":events,"edges":edges,"news_count":news.count()}

    def write(name, data):
        path = directory / (name+".json")
        temporary = directory / (name+".tmp")
        temporary.write_text(json.dumps(data,indent=2),encoding="utf8")
        temporary.replace(path)

    async def watch():
        for command in COMMANDS:
            request = directory / (command+".trigger")
            while not request.is_file():
                await asyncio.sleep(.05)
            try:
                before = await asyncio.to_thread(snapshot)
                connections = len(risk_connection_manager.active_connections)
                if not connections:
                    raise RuntimeError("No connected browser before controlled trigger")
                if command == "disconnect":
                    for websocket in list(risk_connection_manager.active_connections):
                        await websocket.close(code=1012)
                else:
                    client.current = "high" if command=="duplicate" else command
                    await poller.poll_once()
                after = await asyncio.to_thread(snapshot)
                write(command,{"command":command,"status":"ok","before":before,"after":after,
                    "connections_before":connections,"controlled_boundary":"article, classifier and NLP results"})
            except Exception as exc:
                logger.exception("Controlled acceptance command failed: %s",command)
                write(command,{"status":"error","error":type(exc).__name__+": "+str(exc)})
                return

    app = create_app()
    @asynccontextmanager
    async def test_lifespan(application):
        async with lifespan(application):
            write("ready",{"mode":"TEST isolated controlled pipeline","graph":await asyncio.to_thread(snapshot)})
            task=asyncio.create_task(watch())
            try:
                yield
            finally:
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
    app.router.lifespan_context=test_lifespan
    uvicorn.run(app,host="127.0.0.1",port=18000,workers=1)


if __name__ == "__main__":
    main()
