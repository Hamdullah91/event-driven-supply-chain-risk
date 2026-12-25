import {test,expect} from "@playwright/test";
const api=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000";
async function get(request,path){const response=await request.get(api+path);expect(response.ok(),path).toBeTruthy();return response.json();}
test("redesigned Overview reads actual FastAPI and disposable Neo4j",async({page,request},testInfo)=>{
 const health=await get(request,"/api/v1/health/detailed");expect(health.services.neo4j.status).toBe("healthy");
 const companies=await get(request,"/companies?limit=1&offset=0");
 const events=await get(request,"/api/v1/events?limit=5&offset=0");
 const ranks=await get(request,"/api/v1/risk/ranking?max_hops=3&limit=5&offset=0");
 expect(events.events.length).toBeGreaterThan(0);
 await page.goto("/#/overview-redesign");
 await expect(page.getByTestId("overview-redesign-live")).toBeVisible();
 await expect(page.getByText("Experimental preview · Live API data")).toBeVisible();
 const metrics=page.getByRole("region",{name:"Live overview metrics",exact:true});
 const metric=label=>metrics.locator(".redesign-metric").filter({hasText:label}).locator("strong");
 await expect(metric("Known companies")).toHaveText(String(companies.count));
 await expect(metric("Recorded events")).toHaveText(String(events.count));
 await expect(metric("Companies with events")).toHaveText(String(ranks.population_count-ranks.zero_event_count));
 const ranking=page.getByRole("region",{name:"Current company risk",exact:true});
 await expect(ranking.locator("[data-company-id]")).toHaveCount(ranks.rows.length);
 for(const row of ranks.rows)await expect(ranking.locator("[data-company-id="+JSON.stringify(row.company_id)+"]")).toContainText(row.risk_score.toFixed(3));
 const event=events.events[0];
 const impact=await get(request,"/api/v1/events/"+encodeURIComponent(event.event_id)+"/blast-radius?max_hops=3");
 const graph=page.getByRole("region",{name:"Propagation preview",exact:true});
 const exposure=page.getByRole("region",{name:"Selected-event exposure",exact:true});
 await expect(graph).toContainText(String(impact.companies.length)+" modeled targets");
 if(impact.direct_companies)await expect(graph).toContainText(String(new Set(impact.direct_companies.map(c=>c.company_id)).size)+" canonical direct associations");
 await expect(exposure.locator("tbody tr")).toHaveCount(Math.min(5,impact.companies.length));
 if(impact.companies.length){
  await exposure.getByRole("button",{name:/Explain /}).first().click();
  await expect(page.locator(".entity-inspector")).toBeVisible();
  await expect(page.getByRole("region",{name:"Impact calculation trace"})).toContainText(event.event_id);
  const url=new URL(page.url());const params=new URLSearchParams(url.hash.split("?")[1]);
  expect(params.get("pathId")).toBeTruthy();expect(params.get("eventId")).toBe(event.event_id);
  await expect(graph.getByRole("link",{name:"Open exact target in Network"})).toHaveAttribute("href",/pathId=/);
  await page.getByRole("button",{name:"Close inspector"}).click();
 }
 if(events.events.length>1){
  await page.locator("[data-overview-event="+JSON.stringify(events.events[1].event_id)+"]").click();
  await expect(page).toHaveURL(/eventId=/);
  await expect(page).not.toHaveURL(/targetId=/);
  await expect(ranking.locator("[data-company-id]")).toHaveCount(ranks.rows.length);
 }
 await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:testInfo.outputPath("live-overview.png"),fullPage:true});
 await page.route("**/api/v1/events?*",r=>r.fulfill({status:503,json:{detail:"Controlled backend failure"}}));
 await page.reload();
 await expect(page.getByRole("region",{name:"Recent disruptions"}).getByRole("alert")).toContainText("Unavailable");
 await expect(page.getByText("Synthetic fixture data")).toHaveCount(0);
 await expect(ranking.locator("[data-company-id]")).toHaveCount(ranks.rows.length);
});
