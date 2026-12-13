from __future__ import annotations

from starlette.concurrency import run_in_threadpool

from src.agent.controller import AgentController
from src.agent.evidence import EvidenceStatus
from src.agent.explainer import GroundedExplanation
from src.agent.models import AgentPlan, ToolName
from src.api.services.risk import RiskAnalyticsService
from src.graph.company_repository import CompanyGraphRepository
from src.graph.evidence_contract import CanonicalEntity, CanonicalPath, RelationshipReference, graph_id


class AgentQueryService:
    """Route validated plans to the graph or an implemented deterministic tool."""

    def __init__(
        self,
        controller: AgentController,
        company_repository: CompanyGraphRepository,
        risk_service: RiskAnalyticsService,
    ) -> None:
        self.controller = controller
        self.company_repository = company_repository
        self.risk_service = risk_service

    async def answer(self, question: str) -> GroundedExplanation:
        plan, proposal = await self.controller.prepare(question)
        if plan.tool is ToolName.COMPANY_BLAST_RADIUS:
            return await run_in_threadpool(self._company_blast_radius, plan)
        return await run_in_threadpool(self.controller.explain_graph, question, proposal)

    def _company_blast_radius(self, plan: AgentPlan) -> GroundedExplanation:
        if len(plan.entities) != 1 or plan.entities[0].entity_type not in (None, "Company"):
            raise ValueError("A potential disruption question requires one origin company.")
        origin = self.company_repository.resolve_company_name(plan.entities[0].name)
        if origin is None:
            return GroundedExplanation(
                answer="The graph does not identify a unique origin company for this question.",
                evidence_status=EvidenceStatus.INSUFFICIENT,
                warnings=["No exposure was inferred from an unresolved company name."],
            )

        max_hops = max(1, plan.max_hops)
        radius = self.risk_service.get_blast_radius(origin["company_id"], max_hops=max_hops)
        companies = radius["companies"]
        if not companies:
            return GroundedExplanation(
                answer=f"No downstream SUPPLIES path from {origin['name']} was found within {max_hops} hops.",
                evidence_status=EvidenceStatus.INSUFFICIENT,
            )

        details = "; ".join(
            f"{company['company_name']} (hop {company['hop_distance']})"
            for company in companies
        )
        typed_paths=[]
        entities={}
        for index,company in enumerate(companies):
            nodes=[CanonicalEntity(id=n["company_id"],type="Company",name=n["name"] or n["company_id"]) for n in company["path"]]
            for node in nodes:
                entities[node.id]=node
            edges=company.get("path_edges")
            if edges is None or len(edges)!=len(nodes)-1 or not 1<=len(edges)<=3:
                continue
            references=[]
            for i,edge in enumerate(edges):
                if (edge["source_company_id"],edge["target_company_id"])!=(nodes[i].id,nodes[i+1].id):
                    break
                references.append(RelationshipReference(id=edge["id"],type="SUPPLIES",source=graph_id(nodes[i]),target=graph_id(nodes[i+1]),traversal="FORWARD",availability=edge["evidence_status"],source_name=edge.get("source"),source_url=edge.get("source_url"),confidence=edge.get("confidence"),dependency_weight=edge["dependency_weight"] if edge["weight_source"]=="relationship" else None,weight_source="relationship" if edge["weight_source"]=="relationship" else "not_returned"))
            if len(references)==len(edges):
                typed_paths.append(CanonicalPath(path_id=f"P{index+1}",nodes=nodes,edges=references,hop_count=len(edges),metric="TRANSMISSION_FACTOR",metric_value=company.get("transmission_factor")))
        return GroundedExplanation(
            entity_refs=list(entities.values()),canonical_paths=typed_paths,path_ids=[f"P{i+1}" for i in range(len(companies))],
            answer=(
                f"A hypothetical disruption at {origin['name']} could reach the following "
                f"companies via downstream SUPPLIES paths within {max_hops} hops: {details}."
            ),
            evidence_status=EvidenceStatus.PARTIAL,
            affected_entities=[company["company_name"] for company in companies],
            dependency_paths=[[node["name"] or node["company_id"] for node in company["path"]] for company in companies],
            hop_counts=[company["hop_distance"] for company in companies],
            warnings=["Topology shows potential exposure. No actual Event or current risk is established by this result."],
        )
