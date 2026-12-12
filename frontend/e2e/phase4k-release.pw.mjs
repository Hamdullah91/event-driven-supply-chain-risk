import {test,expect} from "@playwright/test";
import {writeFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";

const api=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000";
const isolated=process.env.PHASE4C_ISOLATED==="1";
const enc=encodeURIComponent, attr=(k,v)=>"["+k+"="+JSON.stringify(v)+"]";
const inspector=page=>page.locator(".entity-inspector");
const canvas=page=>page.getByTestId("structure-canvas");
const graphUrl=(id,depth=1)=>"/#/network?mode=structure&focusType=Company&focusId="+enc(id)+"&depth="+depth;
async function get(request,path){const r=await request.get(api+path);expect(r.ok(),path+" "+r.status()).toBeTruthy();return r.json();}
async function fixture(request){
  const health=await get(request,"/api/v1/health/detailed");
  expect(health.services.neo4j.status).toBe("healthy");
  expect(health.services.event_poller.status).toBe("disabled");
  const [companies,events]=await Promise.all([get(request,"/companies?limit=100&offset=0"),get(request,"/api/v1/events?limit=100&offset=0")]);
  const focus=companies.companies.find(c=>c.company_id===(isolated?"p4c-a":"nvidia"))??companies.companies[0];
  expect(focus).toBeTruthy();expect(events.events.length).toBeGreaterThan(0);
  return {focus,companies,events};
}
function observe(page){
  const errors=[],warnings=[],external=[],sockets=[],requests=[];
  const expected=new URL(process.env.PHASE4_FRONTEND_URL||"http://127.0.0.1:5173");
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(/same key|duplicate key|unique.*key.*prop|react router.*warning|CORS policy/i.test(m.text()))warnings.push(m.text());});
  page.on("request",r=>{const u=new URL(r.url());if(["http:","https:"].includes(u.protocol)&&u.origin!==expected.origin)external.push(u.origin);if(["fetch","xhr"].includes(r.resourceType()))requests.push({path:u.pathname,depth:u.searchParams.get("depth"),method:r.method()});});
  page.on("websocket",ws=>{const u=new URL(ws.url());sockets.push({path:u.pathname,host:u.host});});
  return {errors,warnings,external,sockets,requests};
}
async function record(testInfo,name,rows){
  await writeFile(testInfo.outputPath(name+".json"),JSON.stringify({sha:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),mode:isolated?"actual Neo4j, isolated synthetic records":"actual read-only research graph",...rows},null,2));
}
async function assertGraph(page,graph){
  await expect(canvas(page)).toHaveAttribute("data-graph-ready","true");
  await expect(canvas(page)).toHaveAttribute("data-graph-nodes",String(graph.nodes.length));
  await expect(canvas(page)).toHaveAttribute("data-graph-edges",String(graph.relationships.length));
}
test("4K T01-T06 T13 actual depth, graph identity, pointer and directory reconciliation",async({page,request},testInfo)=>{
  const {focus}=await fixture(request),id=focus.company_id,log=observe(page),checks=[],graphs=[];
  await page.goto("/#/overview");
  const search=page.getByLabel("Global entity search"),results=page.getByLabel("Global search results");
  await expect(results).toHaveCount(0);
  await search.fill(focus.name);
  await results.getByRole("button").filter({hasText:id}).first().click();
  await expect(inspector(page)).toContainText(id);
  await inspector(page).getByRole("button",{name:"Open Profile",exact:true}).click();
  await expect(page).toHaveURL(new RegExp("/companies/"+enc(id)+"$"));
  await expect(page.locator(".company-risk-summary")).toBeVisible();
  checks.push("T01 typed result and explicit canonical Profile");
  await page.goto("/#/companies");
  const row=page.locator(attr("data-directory-company",id));
  await page.getByLabel("Search live companies").fill(focus.name);
  await expect(row).toBeVisible();await row.click();
  await expect(inspector(page)).toContainText(id);
  await page.getByLabel("Search live companies").fill("zzzz-phase4k-absent");
  await expect(page.locator("[data-directory-company]")).toHaveCount(0);
  await expect(inspector(page)).toHaveCount(0);
  checks.push("T02/T13 directory pointer selection clears when hidden");
  await page.goto(graphUrl(id));
  for(let depth=1;depth<=3;depth++){
    const graph=await get(request,"/companies/"+enc(id)+"/network?depth="+depth);
    if(depth>1)await page.getByRole("button",{name:"Expand 1 Hop",exact:true}).click();
    await assertGraph(page,graph);
    await expect(page).toHaveURL(new RegExp("depth="+depth));
    expect(log.requests.some(r=>r.path==="/companies/"+enc(id)+"/network"&&r.depth===String(depth))).toBeTruthy();
    graphs.push({depth,nodes:graph.nodes.length,edges:graph.relationships.length});
    await page.screenshot({path:testInfo.outputPath("structure-depth-"+depth+".png"),animations:"disabled"});
  }
  await expect(page.getByRole("button",{name:"Expand 1 Hop",exact:true})).toBeDisabled();
  await page.getByRole("button",{name:"Reset",exact:true}).click();
  const graph=await get(request,"/companies/"+enc(id)+"/network?depth=1");
  await assertGraph(page,graph);
  await page.getByRole("button",{name:"Center Focus",exact:true}).click();
  const box=await canvas(page).boundingBox();
  await page.mouse.click(box.x+box.width/2,box.y+box.height/2-8);
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","node:company:"+id);
  await expect(inspector(page).locator(".inspector-identity p")).toHaveText(id);
  const renderer=await canvas(page).getAttribute("data-renderer-instance"),layout=await canvas(page).getAttribute("data-layout-count");
  await page.getByLabel("Node type",{exact:true}).selectOption("Company");
  const nodes=graph.nodes.filter(n=>n.label==="Company"),ids=new Set(nodes.map(n=>n.id));
  await expect(canvas(page)).toHaveAttribute("data-graph-nodes",String(nodes.length));
  await expect(canvas(page)).toHaveAttribute("data-graph-edges",String(graph.relationships.filter(e=>ids.has(e.source)&&ids.has(e.target)).length));
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","node:company:"+id);
  await page.getByRole("button",{name:"Clear Filters",exact:true}).click();
  await assertGraph(page,graph);
  // Exact returned relationship identity and direction, including parallel edges.
  const edge=graph.relationships.find(e=>e.relationship_type==="OPERATES")??graph.relationships[0];
  expect(edge).toBeTruthy();
  const edgeButton=page.locator(attr("data-structure-edge",edge.id));
  await edgeButton.focus();await edgeButton.press("Enter");
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","edge:"+edge.id);
  await expect(inspector(page)).toContainText(graph.nodes.find(n=>n.id===edge.source).name+" → "+graph.nodes.find(n=>n.id===edge.target).name);
  const parallels=graph.relationships.filter(e=>e.source===edge.source&&e.target===edge.target&&e.relationship_type===edge.relationship_type);
  for(const e of parallels){await page.locator(attr("data-structure-edge",e.id)).click();await expect(inspector(page).locator(".inspector-identity p")).toHaveText(e.id);}
  // Real graph layout may put distinct edges at the same rendered midpoint.
  // Test an actual pointer hit and independently validate the resulting
  // canonical edge/direction; exact requested-edge selection and parallel IDs
  // are already asserted through the keyboard/list, and through the
  // deterministic isolated renderer pointer test. Never assume hit order.
  let pointerEdge;
  const pointerAttempts=[];
  for(const candidate of [edge,...graph.relationships.filter(e=>e.id!==edge.id)].slice(0,6)){
    await page.locator(attr("data-structure-edge",candidate.id)).click();
    await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","edge:"+candidate.id);
    await page.getByRole("button",{name:"Fit to View",exact:true}).click();
    await canvas(page).scrollIntoViewIfNeeded();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await expect.poll(()=>canvas(page).evaluate(el=>Number.isFinite(Number(el.dataset.selectedX))&&Number.isFinite(Number(el.dataset.selectedY)))).toBeTruthy();
    const point=await canvas(page).evaluate(el=>({x:Number(el.dataset.selectedX),y:Number(el.dataset.selectedY)}));
    await page.locator(attr("data-structure-node","company:"+id)).click();
    await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","node:company:"+id);
    await canvas(page).scrollIntoViewIfNeeded();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const hit=await canvas(page).boundingBox();
    if(point.x<0||point.y<0||point.x>=hit.width||point.y>=hit.height){
      pointerAttempts.push({candidate:candidate.id,result:"outside visible canvas"});
      continue;
    }
    await page.mouse.click(hit.x+point.x,hit.y+point.y);
    try{
      await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id",/^edge:/,{timeout:2000});
    }catch{
      pointerAttempts.push({candidate:candidate.id,result:await canvas(page).getAttribute("data-selected-renderer-id")});
      continue;
    }
    const selected=await canvas(page).getAttribute("data-selected-renderer-id");
    pointerAttempts.push({candidate:candidate.id,result:selected});
    pointerEdge=graph.relationships.find(e=>"edge:"+e.id===selected);
    expect(pointerEdge,"Pointer hit must identify an actual returned relationship").toBeTruthy();
    await expect(inspector(page).locator(".inspector-identity p")).toHaveText(pointerEdge.id);
    await expect(inspector(page)).toContainText(graph.nodes.find(n=>n.id===pointerEdge.source).name+" → "+graph.nodes.find(n=>n.id===pointerEdge.target).name);
    break;
  }
  expect(pointerEdge,"At least one actual canvas pointer hit must select an exact backend relationship").toBeTruthy();
  await page.setViewportSize({width:1024,height:768});
  await expect(canvas(page)).toHaveAttribute("data-renderer-instance",renderer);
  await expect(canvas(page)).toHaveAttribute("data-layout-count",layout);
  await page.screenshot({path:testInfo.outputPath("actual-edge-inspector-1024.png"),animations:"disabled"});
  await page.getByRole("navigation",{name:"Primary navigation"}).getByRole("button",{name:"Events",exact:true}).click();
  await expect(inspector(page)).toHaveCount(0);
  await page.goBack();await assertGraph(page,graph);
  checks.push("T03-T06 T13 real API depth/counts, canvas node and edge pointer, directed edge list, resize, filter and route reconciliation");
  expect(log.errors).toEqual([]);expect(log.warnings).toEqual([]);expect(log.external).toEqual([]);
  await record(testInfo,"phase4k-structure",{checks,graphs,pointerAttempts,...log});
});
test("4K T01 T21 T22 T25 live failure recovery and invalid identities",async({page,request},testInfo)=>{
  const {focus,events}=await fixture(request),id=focus.company_id,event=events.events[0],log=observe(page),checks=[];
  const injected="Controlled 4K HTTP 503";
  async function fail(path,predicate,assertion,recovery,tag){
    const match=url=>predicate(new URL(url));
    await page.route(match,r=>r.fulfill({status:503,json:{detail:injected}}));
    await page.goto(path);
    await assertion();
    await page.screenshot({path:testInfo.outputPath(tag+"-error.png"),animations:"disabled"});
    await page.unroute(match);
    await page.reload();await recovery();
    checks.push(tag+" HTTP 503 and actual recovery");
  }
  await page.goto("/#/overview");
  const search=page.getByLabel("Global entity search"),results=page.getByLabel("Global search results");
  const searchMatch=url=>new URL(url).pathname==="/api/v1/search";
  await page.route(searchMatch,r=>r.fulfill({status:503,json:{detail:injected}}));
  await search.fill(focus.name);
  await expect(results.getByRole("alert")).toContainText("Search unavailable");
  await expect(results.getByRole("button")).toHaveCount(0);
  await page.unroute(searchMatch);
  await search.fill("zzzz-phase4k-absent");
  await expect(results).toContainText("No matching live entities");
  await search.fill(focus.name);
  await expect(results.getByRole("button").filter({hasText:id}).first()).toBeVisible();
  checks.push("T01/T21 search failure no fixture, empty, actual recovery");
  const alert=text=>page.getByRole("alert").filter({hasText:text}).first();
  await fail("/#/companies",u=>u.pathname==="/companies",async()=>{await expect(alert("Companies unavailable")).toBeVisible();await expect(page.locator("[data-directory-company]")).toHaveCount(0);},async()=>await expect(page.locator("[data-directory-company]").first()).toBeVisible(),"directory");
  await fail("/#/events",u=>u.pathname==="/api/v1/events",async()=>{await expect(alert("Events unavailable")).toBeVisible();await expect(page.locator("[data-event-id]")).toHaveCount(0);},async()=>await expect(page.locator("[data-event-id]").first()).toBeVisible(),"events");
  await fail(graphUrl(id),u=>u.pathname==="/companies/"+id+"/network",async()=>{await expect(page.getByText("Structure graph unavailable",{exact:true}).first()).toBeVisible();await expect(canvas(page)).toHaveCount(0);},async()=>await expect(canvas(page)).toHaveAttribute("data-graph-ready","true"),"network");
  await fail("/#/risk-analysis?companyId="+enc(id)+"&maxHops=3",u=>u.pathname==="/risk/"+id,async()=>{await expect(alert("Risk unavailable")).toBeVisible();await expect(page.locator(".live-risk-primary")).toHaveCount(0);},async()=>await expect(page.locator(".live-risk-primary")).toBeVisible(),"risk");
  const invalid="phase4k-no-such-identity";
  for(const [url,text] of [
    ["/#/companies/"+invalid,"Company profile not found"],
    ["/#/events/"+invalid,"Event not found"],
    [graphUrl(invalid),"Structure graph unavailable"],
    ["/#/network?mode=impact&focusType=Event&focusId="+invalid+"&eventId="+invalid+"&maxHops=3","Impact data unavailable"],
    ["/#/network?mode=impact&focusType=Facility&focusId="+invalid+"&maxHops=3","Impact origin not supported"]
  ]){await page.goto(url);await expect(page.getByText(text,{exact:false}).first()).toBeVisible();await expect(page.locator("[data-testid=structure-canvas],[data-testid=impact-canvas]")).toHaveCount(0);}
  checks.push("T22 invalid Company/Event/Structure/Impact and unsupported focus");
  // Untrusted content remains text and unsafe links are not rendered.
  const real=await get(request,"/api/v1/events/"+enc(event.event_id));
  const eventMatch=u=>new URL(u).pathname==="/api/v1/events/"+event.event_id;
  await page.route(eventMatch,r=>r.fulfill({json:{...real,source_url:"javascript:alert(1)",description:"<script>visual audit only</script>"}}));
  await page.goto("/#/events/"+enc(event.event_id));
  await expect(page.getByText("<script>visual audit only</script>",{exact:true}).first()).toBeVisible();
  await expect(page.getByRole("link",{name:"Open Source",exact:true})).toHaveCount(0);
  await expect(page.locator("a[href^='javascript:']")).toHaveCount(0);
  await page.unroute(eventMatch);
  checks.push("T27 security: literal text, unsafe source excluded");
  expect(log.errors).toEqual([]);expect(log.warnings).toEqual([]);expect(log.external).toEqual([]);
  expect(log.sockets.every(s=>s.host===new URL(process.env.PHASE4_FRONTEND_URL||"http://127.0.0.1:5173").host)).toBeTruthy();
  await record(testInfo,"phase4k-errors",{checks,...log});
});
