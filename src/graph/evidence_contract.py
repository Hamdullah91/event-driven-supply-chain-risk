"""Additive public graph evidence. Never resolve identities from display names."""
from __future__ import annotations

import math
from typing import Any, Literal

from pydantic import BaseModel, Field

from src.graph.contracts import CANONICAL_ID_PROPERTIES
from src.provenance import EvidenceAvailability, relationship_evidence_availability


class CanonicalEntity(BaseModel):
    id: str = Field(min_length=1)
    type: Literal["Company","Facility","Product","Material","Technology","Industry","Location","Country","Event"]
    name: str = Field(min_length=1)


class RelationshipReference(BaseModel):
    id: str
    type: str
    source: str
    target: str
    traversal: Literal["FORWARD","REVERSE"]
    availability: EvidenceAvailability
    source_name: str | None = None
    source_url: str | None = None
    source_date: str | None = None
    source_document: str | None = None
    excerpt: str | None = None
    confidence: float | None = None
    dependency_weight: float | None = None
    weight_source: Literal["relationship","not_returned"] = "not_returned"


class CanonicalPath(BaseModel):
    path_id: str
    nodes: list[CanonicalEntity]
    edges: list[RelationshipReference]
    hop_count: int = Field(ge=1,le=3)
    metric: Literal["STRUCTURE","TRANSMISSION_FACTOR"] = "STRUCTURE"
    metric_value: float | None = Field(default=None,ge=0,le=1)
    event_ids: list[str] = Field(default_factory=list)


class EventAssociation(BaseModel):
    entity: CanonicalEntity
    linkage: Literal["AFFECTS","OCCURS_AT"]
    relationship_id: str
    evidence: RelationshipReference


def text_value(value: Any) -> str | None:
    return value if isinstance(value,str) and value.strip() else None


def finite_fraction(value: Any) -> float | None:
    return float(value) if type(value) in (float,int) and math.isfinite(value) and 0<=value<=1 else None


def entity_reference(labels, properties) -> CanonicalEntity | None:
    kinds = set(labels).intersection(CANONICAL_ID_PROPERTIES)
    if len(kinds)!=1:
        return None
    kind=next(iter(kinds))
    identity=text_value(properties.get(CANONICAL_ID_PROPERTIES[kind]))
    if identity is None or identity!=identity.strip():
        return None
    name=next((v for k in ("name","legal_name","city","event_type") if (v:=text_value(properties.get(k)))),identity)
    return CanonicalEntity(id=identity,type=kind,name=name)


def graph_id(node: CanonicalEntity) -> str:
    return f"{node.type.lower()}:{node.id}"


def relationship_reference(ref, kind, source, target, traversal, props) -> RelationshipReference:
    weight=finite_fraction(props.get("dependency_weight"))
    return RelationshipReference(
        id=f"{graph_id(source)}|{kind}|{graph_id(target)}|{ref}",
        type=kind, source=graph_id(source), target=graph_id(target), traversal=traversal,
        availability=relationship_evidence_availability(props),
        source_name=text_value(props.get("source")) or text_value(props.get("source_type")),
        source_url=text_value(props.get("source_url")),
        source_date=next((v for k in ("filing_date","source_date","linked_at") if (v:=text_value(props.get(k)))),None),
        source_document=text_value(props.get("source_document")) or text_value(props.get("source_document_id")),
        excerpt=text_value(props.get("extracted_sentence")),
        confidence=finite_fraction(props.get("confidence")),
        dependency_weight=weight,weight_source="relationship" if weight is not None else "not_returned",
    )


def canonical_path(path, event_ids=()) -> CanonicalPath | None:
    nodes=[entity_reference(n.labels,n.properties) for n in path.nodes]
    if not 1<=path.hop_count<=3 or len(nodes)!=path.hop_count+1 or len(path.relationships)!=path.hop_count or any(n is None for n in nodes):
        return None
    if len({graph_id(n) for n in nodes})!=len(nodes):
        return None
    edges=[]
    for i,rel in enumerate(path.relationships):
        a,b=path.nodes[i:i+2]
        endpoints=(rel.start_node_ref,rel.end_node_ref)
        if endpoints==(a.ref,b.ref):
            source,target,direction=nodes[i],nodes[i+1],"FORWARD"
        elif endpoints==(b.ref,a.ref):
            source,target,direction=nodes[i+1],nodes[i],"REVERSE"
        else:
            return None
        edges.append(relationship_reference(rel.ref,rel.relationship_type,source,target,direction,rel.properties))
    return CanonicalPath(path_id=path.path_id,nodes=nodes,edges=edges,hop_count=path.hop_count,event_ids=sorted(set(event_ids)))
