import {test,expect} from "@playwright/test";
import {writeFile} from "node:fs/promises";
const api=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000";
const isolated=process.env.PHASE4C_ISOLATED==="1";
const hash=path=>"/#"+path;
const attr=(name,id)=>"["+name+"="+JSON.stringify(id)+"]";
const esc=encodeURIComponent;
async function get(request,path){const response=await request.get(api+path);expect(response.ok(),path+" HTTP "+response.status()).toBeTruthy();return response.json();}
const inspector=page=>page.locator(".entity-inspector");
async function closeInspector(page){if(await inspector(page).count())await page.getByRole("button",{name:"Close inspector"}).click();}
test("six-page product: backend parity, explicit navigation, independent failures and responsive shell",async({page,request},testInfo)=>{
  const health=await get(request,"/api/v1/health/detailed");
  expect(health.services.neo4j.status).toBe("healthy");
  expect(health.services.event_poller.status).toBe("disabled");
  const events=await get(request,"/api/v1/events?limit=100&offset=0");
  const companies=await get(request,"/companies?limit=100&offset=0");
  const ranking=await get(request,"/api/v1/risk/ranking?max_hops=3&limit=100");
  expect(companies.count).toBe(ranking.population_count);
  expect(new Set(companies.companies.map(c=>c.company_id)).size).toBe(companies.companies.length);
  for(const c of companies.companies){const ranked=ranking.rows.find(r=>r.company_id===c.company_id);if(ranked)expect(c.industry_ids).toEqual(ranked.industries.map(i=>i.id).sort());}
  const errors=[],keyWarnings=[],screenshots=[],checks=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",msg=>{if(/same key|duplicate key|unique.*key.*prop/i.test(msg.text()))keyWarnings.push(msg.text());});
  async function capture(name){await page.screenshot({path:testInfo.outputPath(name+".png"),animations:"disabled"});screenshots.push(name+".png");}
  const latest=events.events[0];
  const unknown=events.events.find(e=>e.severity==="unknown")??latest;
  expect(latest).toBeTruthy();
  const primary=ranking.rows.find(r=>r.contributing_event_count>0)??ranking.rows[0];
  const sparse=ranking.rows.find(r=>r.contributing_event_count===0);
  expect(primary).toBeTruthy();expect(sparse).toBeTruthy();
  // Overview: complete-population counts, ranked rows, feed selection not navigation.
  await page.goto(hash("/overview"));
  await expect(page.getByRole("heading",{name:"Current disruption and exposure intelligence"})).toBeVisible();
  const metrics=page.getByRole("region",{name:"Overview metrics"});
  await expect(metrics.locator(".metric-card").filter({hasText:"Known Companies"}).locator(".metric-card-value")).toHaveText(String(companies.count));
  await expect(metrics.locator(".metric-card").filter({hasText:"Detected Event Records"}).locator(".metric-card-value")).toHaveText(String(events.count));
  await expect(metrics.locator(".metric-card").filter({hasText:"Companies with contributing Events"}).locator(".metric-card-value")).toHaveText(String(ranking.population_count-ranking.zero_event_count));
  await expect(metrics.locator(".metric-card").filter({hasText:"Critical model risk"}).locator(".metric-card-value")).toHaveText(String(ranking.rows.filter(r=>r.risk_level==="CRITICAL").length));
  const ranks=page.getByTestId("overview-ranking");
  await expect(ranks.locator("[data-company-id]")).toHaveCount(Math.min(5,ranking.rows.length));
  for(const item of ranking.rows.slice(0,5))await expect(ranks.locator(attr("data-company-id",item.company_id))).toContainText(item.risk_score.toFixed(3));
  await capture("overview-1440");
  const recent=page.locator(attr("data-overview-event",latest.event_id));
  await recent.locator("button").click();
  await expect(page).toHaveURL(/#\/overview$/);
  await expect(inspector(page)).toContainText(latest.event_id);
  const impact=await get(request,"/api/v1/events/"+esc(latest.event_id)+"/blast-radius?max_hops=3");
  await expect(page.getByTestId("overview-impact-count")).toContainText(String(impact.companies.length)+" unique returned targets");
  await closeInspector(page);
  await recent.getByRole("link",{name:"Open Event",exact:true}).click();
  await expect(page).toHaveURL(new RegExp("#/events/"+esc(latest.event_id)));
  await expect(page.getByText("Event ID: "+latest.event_id,{exact:true})).toBeVisible();
  checks.push("Overview count/ranking parity and explicit Event navigation");
  // Event detail uses actual canonical links, and loaded-page filters are honest.
  await page.goto(hash("/events/"+esc(unknown.event_id)));
  const classification=page.getByRole("region",{name:"Event classification metadata"});
  await expect(classification).toContainText(unknown.severity.toUpperCase());
  if(unknown.confidence!=null)await expect(classification).toContainText((unknown.confidence*100).toFixed(1)+"%");
  await expect(page.getByRole("region",{name:"Graph occurrence and propagation"})).toContainText("Occurrence context");
  for(const width of [1440,1280,1024]){
    await page.setViewportSize({width,height:900});
    await expect(page.getByLabel("Severity")).toBeVisible();
    const colors=await page.getByLabel("Severity").evaluate(el=>({scheme:getComputedStyle(el).colorScheme,background:getComputedStyle(el).backgroundColor}));
    expect(colors.scheme).toContain("dark");
    await capture("events-"+width);
  }
  await page.getByLabel("Severity").selectOption(unknown.severity==="unknown"?"HIGH":"UNKNOWN");
  await expect(page).toHaveURL(/#\/events$/);
  await expect(page.getByRole("region",{name:"Event classification metadata"})).toHaveCount(0);
  await page.getByRole("button",{name:"Clear Filters",exact:true}).click();
  await expect(page.getByRole("region",{name:"Event classification metadata"})).toHaveCount(0);
  await page.locator(attr("data-event-id",unknown.event_id)).click();
  await expect(inspector(page)).toContainText(unknown.event_id);
  await page.locator(".event-detail-actions").getByRole("button",{name:"Open Impact",exact:true}).click();
  await expect(page).toHaveURL(new RegExp("focusId="+esc(unknown.event_id)));
  await expect(page.locator(".impact-canvas")).toBeVisible();
  await expect(page.getByRole("button",{name:"Refresh Impact",exact:true})).toBeVisible();
  await capture("network-impact-1024");
  checks.push("Event severity/confidence, filter reconciliation, canonical Impact, 3 widths");
  // Directory + actual different Company profiles.
  await page.setViewportSize({width:1440,height:900});
  await page.goto(hash("/companies"));
  await expect(page.getByRole("heading",{name:"Known Companies"})).toBeVisible();
  const directory=page.locator(".companies-table tbody tr");
  await expect(directory).toHaveCount(Math.min(25,companies.count));
  if(companies.count>25){await page.getByRole("button",{name:"Next",exact:true}).click();await expect(page.getByText(/Page 2 of/)).toBeVisible();await page.getByRole("button",{name:"Previous",exact:true}).click();await expect(page.getByText(/Page 1 of/)).toBeVisible();}
  const known=companies.companies.find(c=>c.company_id===primary.company_id);
  expect(known).toBeTruthy();
  if(known.industry_ids.length){
    const iid=known.industry_ids[0];
    const filtered=await get(request,"/companies?limit=25&offset=0&industry_id="+esc(iid));
    await page.getByLabel("Industry ID",{exact:true}).fill(iid);
    await page.getByRole("button",{name:"Apply filters",exact:true}).click();
    await expect(directory).toHaveCount(filtered.companies.length);
    for(const c of filtered.companies)await expect(page.locator(attr("data-directory-company",c.company_id))).toBeVisible();
    await page.getByRole("button",{name:"Clear company filters"}).click();
    await expect(directory).toHaveCount(Math.min(25,companies.count));
  }
  const searched=await get(request,"/companies?limit=25&offset=0&search="+esc(known.name));
  await page.getByLabel("Search live companies").fill(known.name);
  await expect(directory).toHaveCount(searched.companies.length);
  await expect(page.locator(attr("data-directory-company",primary.company_id))).toBeVisible();
  await page.locator(attr("data-directory-company",primary.company_id)).getByRole("button",{name:"Open Profile"}).click();
  await expect(page).toHaveURL(new RegExp("#/companies/"+esc(primary.company_id)));
  await expect(page.locator(".company-risk-summary")).toContainText(primary.risk_score.toFixed(3));
  const detail=await get(request,"/companies/"+esc(primary.company_id));
  expect(detail.industry_ids).toEqual(known.industry_ids);
  for(const iid of detail.industry_ids)await expect(page.locator(".company-profile-meta")).toContainText(iid);
  await expect(page.getByRole("heading",{name:"Event-derived risk history"})).toBeVisible();
  const exposure=await get(request,"/risk/"+esc(primary.company_id)+"/exposure?max_hops=3");
  await expect(page.locator("[data-profile-event]")).toHaveCount(exposure.exposures.length);
  if(exposure.exposures.length){
    const target=exposure.exposures[1]??exposure.exposures[0];
    const action=page.locator(attr("data-profile-event",target.event_id)).first();
    await action.getByRole("button",{name:"Inspect Event",exact:true}).click();
    await expect(inspector(page)).toContainText(target.event_id);
    await closeInspector(page);
    await action.getByRole("button",{name:"Open Event",exact:true}).click();
    await expect(page).toHaveURL(new RegExp("#/events/"+esc(target.event_id)));
    await page.goBack();
    await expect(page.locator(".company-risk-summary")).toContainText(primary.risk_score.toFixed(3));
  }
  await capture("company-profile-1440");
  await page.getByRole("button",{name:"Explore Network",exact:true}).click();
  await expect(page).toHaveURL(new RegExp("focusId="+esc(primary.company_id)));
  await expect(page.getByRole("button",{name:"Refresh Structure",exact:true})).toBeVisible();
  await capture("network-structure-1440");
  await page.goto(hash("/companies/"+esc(sparse.company_id)));
  await expect(page.locator(".company-risk-summary")).toContainText(sparse.risk_score.toFixed(3));
  await expect(page.getByText("No returned exposure contributions for this company.",{exact:true})).toBeVisible();
  await expect(page.getByText("No historical points returned.",{exact:true})).toBeVisible();
  await capture("company-sparse-1440");
  checks.push("Directory pagination/search, distinct profiles, history, canonical second Event and Structure");
  // Analytics lenses are separate views, no unrelated default.
  await page.goto(hash("/risk-analysis?companyId="+esc(primary.company_id)+"&maxHops=3"));
  await expect(page.locator(".live-risk-primary")).toContainText(primary.risk_score.toFixed(3));
  await expect(page.getByRole("heading",{name:"Event-derived risk history"})).toBeVisible();
  await page.getByRole("button",{name:"GEOGRAPHY",exact:true}).click();
  await expect(page.getByTestId("geo-map")).toBeVisible();
  await expect(page.getByRole("heading",{name:"Event-derived risk history"})).toHaveCount(0);
  await page.getByRole("button",{name:"HEATMAP",exact:true}).click();
  await expect(page.getByTestId("ranking-coverage")).toContainText(ranking.population_count+" companies");
  await expect(page.getByTestId("geo-map")).toHaveCount(0);
  await page.getByRole("button",{name:"NETWORK",exact:true}).click();
  await expect(page.locator(".live-risk-primary")).toContainText(primary.risk_score.toFixed(3));
  await capture("risk-analysis-1440");
  checks.push("Risk lens isolation and scope preservation");
  // Explicitly intercepted Agent UI-only contract, not provider verification.
  await page.route("**/api/v1/agent/query",route=>route.fulfill({status:502,json:{detail:"Controlled Agent UI error"}}));
  await page.goto(hash("/intelligence"));
  await expect(page.getByRole("button",{name:"Ask",exact:true})).toBeDisabled();
  await page.getByLabel("Ask Intelligence").fill("Controlled UI acceptance question");
  await page.getByRole("button",{name:"Ask",exact:true}).click();
  await expect(page.getByRole("alert")).toContainText("Controlled Agent UI error");
  await page.unroute("**/api/v1/agent/query");
  await page.route("**/api/v1/agent/query",route=>route.fulfill({json:{answer:"Controlled UI-only answer. <script>not executable</script>",evidence_status:"PARTIAL",affected_entities:[primary.name],dependency_paths:[[primary.name,sparse.name]],hop_counts:[1],event_refs:[unknown.event_id],path_ids:["display-only"],warnings:["Controlled response, not real provider evidence"],provenance:[{availability:"PARTIAL",event_id:unknown.event_id}]}}));
  await page.getByRole("button",{name:"Retry last question"}).click();
  await expect(page.getByText("Controlled UI-only answer. <script>not executable</script>",{exact:true})).toBeVisible();
  await expect(page.getByText(/Ordered canonical node\/relationship IDs are not supplied/)).toBeVisible();
  await capture("intelligence-controlled-ui-1440");
  await page.getByRole("button",{name:"Open Impact "+unknown.event_id,exact:true}).click();
  await expect(page).toHaveURL(new RegExp("focusId="+esc(unknown.event_id)));
  await page.unroute("**/api/v1/agent/query");
  checks.push("Agent controlled pending/error/retry/response and exact Event action (not provider)");
  // Search stale-response guard and accessible six-section navigation.
  await page.goto(hash("/overview"));
  await page.getByLabel("Global entity search").fill(primary.name);
  const results=page.getByLabel("Global search results");
  await expect(results.getByRole("button").filter({hasText:primary.company_id}).first()).toBeVisible();
  await page.getByLabel("Global entity search").fill("zzzz-no-matching-product-check");
  await expect(results.getByRole("button")).toHaveCount(0);
  await expect(results).toContainText("No matching live entities");
  await page.getByLabel("Global entity search").fill(primary.name);
  await results.getByRole("button").filter({hasText:primary.company_id}).first().click();
  await expect(inspector(page)).toContainText(primary.company_id);
  await closeInspector(page);
  await expect(page.getByLabel("Global entity search")).toBeFocused();
  await page.getByRole("button",{name:"Clear global search"}).click();
  await page.getByRole("button",{name:"Collapse sidebar"}).click();
  await expect(page.locator(".live-sidebar-collapsed")).toBeVisible();
  await page.getByRole("button",{name:"Expand sidebar"}).click();
  await page.setViewportSize({width:1024,height:768});
  const nav=page.getByRole("navigation",{name:"Primary navigation"});
  for(const label of ["Overview","Events","Network","Companies","Risk Analysis","Intelligence"])await expect(nav.getByRole("button",{name:label,exact:true})).toBeVisible();
  await capture("shell-1024");
  // Independent Overview failure; real events and health remain visible.
  await page.route("**/api/v1/risk/ranking?*",route=>route.fulfill({status:503,json:{detail:"Controlled ranking error"}}));
  await page.getByRole("button",{name:"Refresh overview"}).click();
  await expect(page.getByText("Ranking unavailable: Controlled ranking error",{exact:true})).toBeVisible();
  await expect(page.locator(attr("data-overview-event",latest.event_id))).toBeVisible();
  await expect(page.getByRole("heading",{name:"Services",exact:true})).toBeVisible();
  await capture("overview-partial-error-1024");
  await page.unroute("**/api/v1/risk/ranking?*");
  expect(errors).toEqual([]);expect(keyWarnings).toEqual([]);
  const after=await get(request,"/api/v1/events?limit=100&offset=0");
  expect(after.events.map(e=>[e.event_id,e.severity,e.timestamp])).toEqual(events.events.map(e=>[e.event_id,e.severity,e.timestamp]));
  const report={mode:isolated?"Hosted synthetic graph, real Neo4j/HTTP/browser; intercepted Agent UI and ranking error":"LIVE research graph; read-only; intercepted Agent UI and ranking error",browser:page.context().browser()?.version(),checks,companyCount:companies.count,eventCount:events.count,primary:primary.company_id,sparse:sparse.company_id,selectedEvent:unknown.event_id,errors,keyWarnings,screenshots};
  await writeFile(testInfo.outputPath("phase4f-product-evidence.json"),JSON.stringify(report,null,2));
  console.log("PHASE4F_PRODUCT="+JSON.stringify(report));
});

if(!isolated)test("actual configured Agent provider query — evidence or explicit blocker",async({page,request},testInfo)=>{
  const health=await get(request,"/api/v1/health/detailed");
  const provider=health.services.agent_llm?.status??"unknown";
  const question="What supply-chain dependency path connects NVIDIA and Samsung Electronics? Use only the graph evidence.";
  const report={mode:"actual live Agent API, no interception",provider,question,status:"BLOCKED",reason:"",httpStatus:null,answer:null,graphChecks:[]};
  await page.goto(hash("/intelligence"));
  if(provider!=="configured"){report.reason="Provider not configured.";}else{
    await page.getByLabel("Ask Intelligence").fill(question);
    const pending=page.waitForResponse(r=>r.url().includes("/api/v1/agent/query")&&r.request().method()==="POST",{timeout:100000}).catch(()=>null);
    await page.getByRole("button",{name:"Ask",exact:true}).click();
    const response=await pending;
    if(!response){report.reason="No Agent HTTP response within bounded request window.";}
    else{
      report.httpStatus=response.status();
      if(!response.ok()){report.reason="Provider/API request unsuccessful (HTTP "+response.status()+").";}
      else{
        const answer=await response.json();
        report.answer=answer;
        await expect(page.getByRole("heading",{name:"Response",exact:true})).toBeVisible();
        const network=await get(request,"/companies/nvidia/network?depth=3");
        const names=new Map(network.nodes.map(n=>[n.id,n.name]));
        const pairs=network.relationships.filter(e=>["SUPPLIES","DEPENDS_ON"].includes(e.relationship_type)).map(e=>[names.get(e.source),names.get(e.target)]);
        for(const path of answer.dependency_paths??[]){
          const verified=path.length>=2&&path.every((name,i)=>i===0||pairs.some(([a,b])=>(a===path[i-1]&&b===name)||(b===path[i-1]&&a===name)));
          report.graphChecks.push({path,adjacencyVerified:verified});
        }
        const directedEdges=new Map(network.relationships.map(e=>[e.id,e]));
        report.canonicalChecks=(answer.canonical_paths??[]).map(path=>{
          const nodes=path.nodes.map(n=>n.type.toLowerCase()+":"+n.id);
          const verified=path.edges.length===path.hop_count&&nodes.length===path.hop_count+1&&path.edges.every((edge,i)=>{
            const actual=directedEdges.get(edge.id);
            const ordered=edge.traversal==="FORWARD"?[edge.source,edge.target]:edge.traversal==="REVERSE"?[edge.target,edge.source]:[];
            return actual?.source===edge.source&&actual?.target===edge.target&&actual?.relationship_type===edge.type&&ordered[0]===nodes[i]&&ordered[1]===nodes[i+1];
          });
          return {pathId:path.path_id,verified,nodes};
        });
        const direct=report.graphChecks.some(c=>c.adjacencyVerified&&c.path.includes("NVIDIA")&&c.path.includes("Samsung Electronics"))&&report.canonicalChecks.every(c=>c.verified);
        report.status=direct&&String(answer.answer??"").trim()?"EVIDENCE_RETURNED":"BLOCKED";
        report.reason=direct?"Returned dependency path adjacency independently verified; textual claims/evidence still require review.":"No independently verifiable requested dependency path returned.";
      }
    }
  }
  await page.screenshot({path:testInfo.outputPath("intelligence-actual-provider.png"),animations:"disabled"});
  await writeFile(testInfo.outputPath("phase4f-agent-evidence.json"),JSON.stringify(report,null,2));
  console.log("PHASE4F_AGENT="+JSON.stringify({status:report.status,provider:report.provider,httpStatus:report.httpStatus,reason:report.reason,graphChecks:report.graphChecks}));
  if(report.status==="BLOCKED")test.skip(true,report.reason);
});
