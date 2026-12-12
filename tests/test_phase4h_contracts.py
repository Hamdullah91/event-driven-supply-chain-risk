from src.agent.evidence import GraphNodeEvidence,GraphRelationshipEvidence,GraphPathEvidence, EvidenceBundle, EventEvidence, assess_evidence
from src.agent.explainer import GroundedExplainer
from src.graph.evidence_contract import canonical_path,entity_reference


def fixture(reverse=False):
    a=GraphNodeEvidence(ref="a",labels=["Company"],properties={"company_id":"a","name":"Same name"})
    b=GraphNodeEvidence(ref="b",labels=["Company"],properties={"company_id":"b","name":"Same name"})
    edge=GraphRelationshipEvidence(ref="actual-edge",relationship_type="SUPPLIES",start_node_ref="a",end_node_ref="b",properties={"source":"filing","filing_date":"2025-01-01","extracted_sentence":"Recorded excerpt","dependency_weight":0,"confidence":0.8})
    return GraphPathEvidence(path_id="P1",nodes=[b,a] if reverse else [a,b],relationships=[edge],hop_count=1)


def test_exact_reverse_traversal_preserves_actual_edge_direction_and_zero_weight():
    result=canonical_path(fixture(True))
    assert [n.id for n in result.nodes]==["b","a"]
    edge=result.edges[0]
    assert (edge.id,edge.source,edge.target,edge.traversal)==("company:a|SUPPLIES|company:b|actual-edge","company:a","company:b","REVERSE")
    assert edge.dependency_weight==0 and edge.weight_source=="relationship"
    assert edge.excerpt=="Recorded excerpt" and edge.source_date=="2025-01-01"
    assert result.metric=="STRUCTURE" and result.metric_value is None


def test_missing_or_ambiguous_id_and_dangling_edge_do_not_create_typed_path():
    path=fixture()
    path.nodes[0].properties.pop("company_id")
    assert canonical_path(path) is None
    assert entity_reference(["Company","Facility"],{"company_id":"a","facility_id":"f"}) is None
    path=fixture()
    path.relationships[0].end_node_ref="unknown"
    assert canonical_path(path) is None


def test_no_default_weight_or_source_invented():
    path=fixture()
    path.relationships[0].properties={}
    edge=canonical_path(path).edges[0]
    assert edge.dependency_weight is None and edge.weight_source=="not_returned"
    assert edge.availability=="UNAVAILABLE" and edge.source_name is None


def test_grounded_explanation_preserves_legacy_names_and_actual_event_provenance():
    path=fixture(True)
    event=EventEvidence(ref="event-link",event_id="e",linked_entity_ref="a",linked_entity_name="Same name",linkage_type="AFFECTS",source="recorded source",source_url="https://example.invalid/article",timestamp="2026-01-01T00:00:00Z",confidence=0.95)
    bundle=EvidenceBundle(question="connect companies",cypher="MATCH p RETURN p LIMIT 1",paths=[path],events=[event])
    result=GroundedExplainer().explain(bundle=bundle,assessment=assess_evidence(bundle))
    assert result.dependency_paths==[["Same name","Same name"]]
    assert result.canonical_paths[0].event_ids==["e"]
    assert [n.id for n in result.entity_refs]==["b","a"]
    assert result.event_provenance[0]["confidence"]==0.95
    assert result.event_provenance[0]["source_url"]==event.source_url
