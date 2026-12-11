import { test, expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";
const api=process.env.PHASE4_BACKEND_URL || "http://127.0.0.1:8000";
const route=(kind,id,hops=3)=>"/#/network?mode=impact&focusType="+kind+"&focusId="+encodeURIComponent(id)+"&maxHops="+hops+(kind==="Event"?"&eventId="+encodeURIComponent(id):"");
const canvas=page=>page.getByTestId("impact-canvas");
const target=(page,id)=>page.locator("[data-impact-target="+JSON.stringify(id)+"]");
async function get(request,path) {
  const response=await request.get(api+path);
  expect(response.ok(),path).toBeTruthy();
  return response.json();
}
async function compare(page,body,event) {
  await expect(canvas(page)).toHaveAttribute("data-graph-ready","true");
  await expect(page.getByTestId("impact-counts")).toContainText(body.companies.length+" / "+body.companies.length);
  const expectedNodes=new Set(event?(body.direct_companies??[]).map(n=>n.company_id):[body.company_id]);
  const expectedEdges=new Set();
  for(const item of body.companies){
    expectedNodes.add(item.company_id);
    expect(item.path).toHaveLength(item.hop_distance+1);
    expect(item.path_edges).toHaveLength(item.hop_distance);
    expect(item.path.at(-1).company_id).toBe(item.company_id);
    expect(item.path[0].company_id).toBe(event?item.origin_company_id:body.company_id);
    for(const node of item.path) expectedNodes.add(node.company_id);
    let weight=1;
    item.path_edges.forEach((edge,i)=>{
      expect(edge.source_company_id).toBe(item.path[i].company_id);
      expect(edge.target_company_id).toBe(item.path[i+1].company_id);
      expect(edge.id).toContain("|SUPPLIES|");
      expect(["default","relationship"]).toContain(edge.weight_source);
      if(edge.weight_source==="default")expect(edge.dependency_weight).toBe(1);
      weight*=edge.dependency_weight;
      expectedEdges.add(edge.id);
    });
    const decay=item.hop_distance===0?1:.7**(item.hop_distance-1);
    expect(item.path_dependency).toBeCloseTo(weight,10);
    expect(item.distance_decay).toBeCloseTo(decay,10);
    const score=event?item.propagated_risk:item.transmission_factor;
    expect(score).toBeCloseTo((event?item.initial_risk:1)*weight*decay,10);
    await expect(target(page,item.company_id)).toContainText(score.toFixed(3));
  }
  await expect(canvas(page)).toHaveAttribute("data-graph-nodes",String(expectedNodes.size));
  await expect(canvas(page)).toHaveAttribute("data-graph-edges",String(expectedEdges.size));
  return {targets:body.companies.length,nodes:expectedNodes.size,edges:expectedEdges.size,hopCounts:body.hop_counts,
    graphSyncAndLayoutMs:Number(await canvas(page).getAttribute("data-layout-ms"))};
}
test("Phase 4C existing live dataset: Event and Company Impact, exact trace and read-only verification",async({page,request},testInfo)=>{
  const health=await get(request,"/api/v1/health/detailed");
  expect(health.services.neo4j.status).toBe("healthy");
  expect(health.services.event_poller.status).toBe("disabled");
  const errors=[],responses=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("response",res=>{const url=new URL(res.url());if(url.pathname.endsWith("/blast-radius"))responses.push({path:url.pathname,scope:url.searchParams.get("max_hops"),status:res.status()});});
  const report={mode:"LIVE research dataset; existing Event records only",browser:page.context().browser()?.version(),measurements:[],screenshots:[],responses,errors};
  const capture=async name=>{await page.screenshot({path:testInfo.outputPath(name+".png"),fullPage:true,animations:"disabled"});report.screenshots.push(name+".png");};
  const list=await get(request,"/api/v1/events?limit=500&offset=0");
  const eventSnapshot=list.events.map(e=>({id:e.event_id,severity:e.severity,timestamp:e.timestamp})).sort((a,b)=>a.id.localeCompare(b.id));
  report.eventSnapshot=eventSnapshot;
  let nonempty,unknown,empty;
  for(const e of list.events){
    const body=await get(request,"/api/v1/events/"+encodeURIComponent(e.event_id)+"/blast-radius?max_hops=3");
    if(body.companies.length && (!nonempty || (e.severity!=="unknown" && nonempty.severity==="unknown")))nonempty=e;
    if(e.severity==="unknown" && body.companies.length)unknown=e;
    if(!body.companies.length)empty=e;
  }
  expect(nonempty,"Existing linked Event required for this acceptance").toBeTruthy();
  report.event={id:nonempty.event_id,type:nonempty.event_type,severity:nonempty.severity,source:nonempty.source,confidence:nonempty.confidence};
  for(const hops of [1,2,3]){
    const body=await get(request,"/api/v1/events/"+encodeURIComponent(nonempty.event_id)+"/blast-radius?max_hops="+hops);
    await page.goto(route("Event",nonempty.event_id,hops));
    const observed=await compare(page,body,true);
    report.measurements.push({origin:"Event",id:nonempty.event_id,hops,...observed});
    await capture("event-hops-"+hops);
  }
  const body=await get(request,"/api/v1/events/"+encodeURIComponent(nonempty.event_id)+"/blast-radius?max_hops=3");
  const chosen=body.companies.find(c=>c.hop_distance>0)??body.companies[0];
  await target(page,chosen.company_id).click();
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","node:company:"+chosen.company_id);
  const inspector=page.locator(".entity-inspector");
  await expect(inspector.getByLabel("Impact calculation trace")).toContainText(chosen.propagated_risk.toFixed(3));
  await inspector.getByText("View Evidence",{exact:true}).click();
  for(const edge of chosen.path_edges)await expect(inspector).toContainText(edge.id);
  await page.getByRole("button",{name:"Fit to View"}).click();
  await capture("event-selected-trace");
  await page.getByRole("combobox",{name:"Show Ring"}).selectOption(String(chosen.hop_distance));
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","node:company:"+chosen.company_id);
  await page.getByRole("combobox",{name:"Show Ring"}).selectOption(chosen.hop_distance===0?"1":"0");
  await expect(inspector).toHaveCount(0);
  await expect(page).not.toHaveURL(/targetId=/);
  await page.getByRole("button",{name:"Clear Filters"}).click();
  await page.getByRole("button",{name:"Replay Propagation"}).click();
  await expect(page.getByTestId("replay-stage")).toContainText("H3");
  if(unknown){
    await page.goto(route("Event",unknown.event_id));
    const result=await get(request,"/api/v1/events/"+encodeURIComponent(unknown.event_id)+"/blast-radius?max_hops=3");
    await compare(page,result,true);
    expect(result.companies.every(c=>c.propagated_risk===0)).toBe(true);
    await capture("unknown-severity");
  }
  if(empty){
    await page.goto(route("Event",empty.event_id));
    await expect(canvas(page)).toHaveAttribute("data-graph-ready","true");
    await expect(page.getByText("No affected targets returned")).toBeVisible();
    await capture("empty-event");
  }
  for(const hops of [1,2,3]){
    const result=await get(request,"/risk/asml/blast-radius?max_hops="+hops);
    await page.goto(route("Company","asml",hops));
    const observed=await compare(page,result,false);
    report.measurements.push({origin:"Company",id:"asml",hops,...observed});
  }
  const company=await get(request,"/risk/asml/blast-radius?max_hops=3");
  const down=company.companies.at(-1);
  expect(down,"Existing ASML downstream path required").toBeTruthy();
  await target(page,down.company_id).click();
  await expect(inspector.getByLabel("Impact calculation trace")).toContainText(down.transmission_factor.toFixed(3));
  await expect(page.getByRole("combobox",{name:"Event risk level"})).toHaveCount(0);
  await page.getByRole("button",{name:"Fit to View"}).click();
  await capture("company-transmission");
  await page.setViewportSize({width:1024,height:768});
  await page.getByRole("button",{name:"Fit to View"}).click();
  await capture("company-narrow");
  await page.getByRole("button",{name:"Open Profile",exact:true}).click();
  await expect(page).toHaveURL(new RegExp("#/companies/"+down.company_id));
  await page.goBack();
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","node:company:"+down.company_id);
  await page.getByRole("button",{name:"Close inspector"}).click();
  await expect(page).not.toHaveURL(/targetId=/);
  const after=await get(request,"/api/v1/events?limit=500&offset=0");
  expect(after.events.map(e=>({id:e.event_id,severity:e.severity,timestamp:e.timestamp})).sort((a,b)=>a.id.localeCompare(b.id))).toEqual(eventSnapshot);
  expect(errors).toEqual([]);
  await writeFile(testInfo.outputPath("phase4c-live-evidence.json"),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
});
