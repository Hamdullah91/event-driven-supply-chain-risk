import {test,expect} from "@playwright/test";
import {writeFile} from "node:fs/promises";

const api=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000";
async function get(request,path){
  const res=await request.get(api+path);
  expect(res.ok(),path+" HTTP "+res.status()).toBeTruthy();
  return res.json();
}
const rank=(hops=3,extra="")=>"/api/v1/risk/ranking?max_hops="+hops+"&limit=100"+extra;
const route=(id,hops=3)=>"/#/risk-analysis?companyId="+id+"&maxHops="+hops;
const levels=["NONE","LOW","MEDIUM","HIGH","CRITICAL"];

test("actual isolated Neo4j analytics: complete ranking, history window and industry counts",async({request},testInfo)=>{
  expect(process.env.PHASE4C_ISOLATED).toBe("1");
  const body=await get(request,rank());
  expect(body.population_count).toBe(7);
  expect(body.total).toBe(7);
  expect(body.multi_industry_count).toBe(1);
  expect(body.rows[0].company_id).toBe("p4c-b");
  expect(body.rows[0].risk_score).toBeCloseTo(.8,10);
  const observed={mode:"controlled synthetic fixture, actual Neo4j/FastAPI",ranking:body,history:[]};
  for(const row of body.rows){
    const current=await get(request,"/risk/"+row.company_id+"?max_hops=3");
    expect(row.risk_score).toBeCloseTo(current.risk_score,10);
    expect(row.risk_level).toBe(current.risk_level);
    expect(row.contributing_event_count).toBe(current.contributing_event_count);
  }
  const matrix=Object.fromEntries(body.matrix.map(row=>[row.industry_id??"unassigned",row]));
  expect(matrix["p4d-i"].counts.CRITICAL).toBe(2);
  expect(matrix["p4d-j"].counts.CRITICAL).toBe(1);
  expect(matrix["p4d-j"].counts.MEDIUM).toBe(2);
  expect(matrix.unassigned.company_count).toBe(3);
  expect(body.matrix.reduce((sum,row)=>sum+row.company_count,0)).toBe(8);
  for(const row of body.matrix){
    const members=body.rows.filter(c=>row.industry_id===null?!c.industries.length:c.industries.some(i=>i.id===row.industry_id));
    for(const level of levels)expect(row.counts[level]).toBe(members.filter(c=>c.risk_level===level).length);
  }
  const filtered=await get(request,rank(3,"&industry_id=p4d-j&risk_level=CRITICAL"));
  expect(filtered.total).toBe(1);expect(filtered.rows[0].company_id).toBe("p4c-b");expect(filtered.matrix).toEqual(body.matrix);
  const page2=await get(request,"/api/v1/risk/ranking?max_hops=3&limit=2&offset=2");
  expect(page2.rows.map(r=>r.company_id)).toEqual(body.rows.slice(2,4).map(r=>r.company_id));
  const unassigned=await get(request,rank(3,"&unassigned=true"));
  expect(unassigned.rows.length).toBe(3);
  const invalid=await request.get(api+"/api/v1/risk/ranking?max_hops=4");expect(invalid.status()).toBe(422);
  for(const hops of [1,2,3]){
    const full=await get(request,"/risk/p4c-d/history?max_hops="+hops+"&limit=100");
    const last=await get(request,"/risk/p4c-d/history?max_hops="+hops+"&limit=1");
    expect(last.points).toEqual(full.points.slice(-1));
    expect(last.total_points).toBe(full.count);
    expect(last.truncated).toBe(full.count>1);
    expect(new Set(full.points.map(p=>p.event_id)).size).toBe(full.count);
    const current=await get(request,"/risk/p4c-d?max_hops="+hops);
    if(full.count)expect(full.points.at(-1).risk_score).toBeCloseTo(current.risk_score,10);
    observed.history.push({hops,full,last});
  }
  await writeFile(testInfo.outputPath("phase4d-isolated-contract.json"),JSON.stringify(observed,null,2));
  console.log("PHASE4D_ISOLATED_CONTRACT="+JSON.stringify(observed));
});

test("actual browser charts: values, exact drilldown, filters, empty/error and responsive",async({page,request},testInfo)=>{
  expect(process.env.PHASE4C_ISOLATED).toBe("1");
  const errors=[],calls=[],duplicateKeyWarnings=[];
  page.on("console",message=>{if(/same key|duplicate key|unique.*key.*prop/i.test(message.text()))duplicateKeyWarnings.push(message.text());});
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",req=>{if(["fetch","xhr"].includes(req.resourceType()))calls.push(new URL(req.url()).pathname);});
  const history=await get(request,"/risk/p4c-d/history?max_hops=3&limit=100");
  const exposures=await get(request,"/risk/p4c-d/exposure?max_hops=3");
  await page.goto(route("p4c-d"));
  for(const id of ["history-chart","hop-chart","contribution-chart"]){
    await expect(page.getByTestId(id).locator("svg.recharts-surface")).toBeVisible();
  }
  await expect(page.getByTestId("ranking-coverage")).toContainText("7 companies");
  const historyTable=page.getByRole("table",{name:"Risk history values"});
  await expect(historyTable.locator("tbody tr")).toHaveCount(history.count);
  for(const point of history.points){
    const row=historyTable.locator('[data-history-event="'+point.event_id+'"]');
    await expect(row).toContainText(point.risk_score.toFixed(3));
    await expect(row.getByRole("link")).toHaveAttribute("href","#/events/"+point.event_id);
  }
  const table=page.getByRole("table",{name:"Individual Event contribution values"});
  await expect(table.locator("tbody tr")).toHaveCount(Math.min(8,exposures.exposures.length));
  for(let i=0;i<Math.min(8,exposures.exposures.length);i++){
    await expect(table.locator("tbody tr").nth(i)).toContainText(exposures.exposures[i].propagated_risk.toFixed(3));
  }
  await expect(page.locator('[data-hop-count="0"]')).toContainText("N/A");
  // Regression: changing scope on the same hash route must remove old
  // panels, not leave duplicate controls from sibling React keys.
  const scope=page.getByRole("region",{name:"Risk analysis scope"});
  for(const hops of [1,2,3,2,1,3]){
    await scope.getByRole("button",{name:String(hops),exact:true}).click();
    await expect(page).toHaveURL(new RegExp("maxHops="+hops+"(?:&|$)"));
    await expect(page.locator(".live-risk-primary")).toContainText("max "+hops+" hops");
    await expect(page.getByRole("heading",{name:"Hop exposure distribution",exact:true})).toHaveCount(1);
    await expect(page.getByRole("heading",{name:"Individual Event contributions",exact:true})).toHaveCount(1);
    await expect(page.getByRole("heading",{name:"Event-derived risk history",exact:true})).toHaveCount(1);
    await expect(page.locator('[data-hop-count="0"]')).toHaveCount(1);
    await expect(page.locator('[data-hop-count="0"]')).toContainText("N/A");
    await expect(page.getByTestId("ranking-coverage")).toContainText("max "+hops+" hops");
    await expect(page.getByRole("combobox",{name:"Hop exposure origin"})).toHaveCount(1);
    const body=await get(request,"/risk/p4c-d/blast-radius?max_hops="+hops);
    for(let h=1;h<=3;h++){
      const control=page.locator('[data-hop-count="'+h+'"]');
      await expect(control).toHaveCount(1);
      await expect(control.locator("span")).toHaveText(h<=hops?String(body.hop_counts[String(h)]):"N/A");
    }
  }
  await expect(page.getByTestId("history-chart").locator("svg.recharts-surface")).toBeVisible();
  await expect(page.getByTestId("contribution-chart").locator("svg.recharts-surface")).toBeVisible();
  const beforeHover=calls.length;
  await page.getByTestId("history-chart").locator("svg.recharts-surface").hover();
  await page.getByTestId("contribution-chart").locator("svg.recharts-surface").hover();
  expect(calls.length).toBe(beforeHover);
  // Page load does not construct ranking by fetching all company scores.
  const riskIds=calls.filter(p=>/^\/risk\/[^/]+$/.test(p)).map(p=>p.split("/")[2]);
  expect([...new Set(riskIds)]).toEqual(["p4c-d"]);
  await page.screenshot({path:testInfo.outputPath("isolated-analytics-desktop.png"),fullPage:true,animations:"disabled"});
  const second=table.locator('[data-contribution-event="p4c-second"]').first();
  await second.getByRole("button",{name:"Inspect contribution"}).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Selected contribution trace")).toContainText("p4c-second");
  await expect(page.locator(".entity-inspector")).toContainText("p4c-second");
  await page.screenshot({path:testInfo.outputPath("isolated-contribution-trace.png"),fullPage:true,animations:"disabled"});
  await second.getByRole("link",{name:"Open Event"}).click();
  await expect(page).toHaveURL(/#\/events\/p4c-second/);
  await page.goBack();
  await expect(page.getByTestId("history-chart")).toBeVisible();
  await page.getByRole("combobox",{name:"Hop exposure origin"}).selectOption("p4c-event");
  await expect(page.locator('[data-hop-count="0"]')).toContainText("2");
  await expect(page.locator('[data-hop-count="3"]')).toContainText("1");
  await page.locator('[data-hop-count="3"]').click();
  await expect(page).toHaveURL(/ring=3/);
  await expect(page.getByRole("combobox",{name:"Show Ring"})).toHaveValue("3");
  await expect(page.getByTestId("impact-counts")).toContainText("1 / 5");
  await page.goBack();
  await expect(page.getByTestId("ranking-coverage")).toContainText("7 companies");
  await page.getByRole("button",{name:"Fixture aerospace CRITICAL: 1 companies",exact:true}).click();
  await expect(page.getByTestId("ranking-total")).toContainText("1 matching companies");
  await expect(page.getByRole("table",{name:"Global company risk ranking"}).locator("tbody tr")).toHaveCount(1);
  await expect(page.locator('[data-ranking-company="p4c-b"]')).toBeVisible();
  await page.getByRole("button",{name:"Clear ranking filters"}).click();
  await expect(page.getByTestId("ranking-total")).toContainText("7 matching companies");
  await page.setViewportSize({width:1024,height:768});
  await expect(page.getByTestId("history-chart").locator("svg.recharts-surface")).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("isolated-analytics-narrow.png"),fullPage:true,animations:"disabled"});
  await page.goto(route("p4c-unrelated"));
  await expect(page.getByText("No historical points returned.",{exact:true})).toBeVisible();
  await expect(page.getByText("No exposure contributions returned.",{exact:true})).toBeVisible();
  await expect(page.locator(".live-risk-primary")).toContainText("0.000");
  // Explicitly intercepted error case, not an assertion that the real endpoint failed.
  await page.route("**/api/v1/risk/ranking?*",r=>r.fulfill({status:503,json:{detail:"Controlled ranking failure"}}));
  await page.getByRole("button",{name:"Refresh ranking"}).click();
  await expect(page.getByText(/Ranking \/ matrix unavailable: Controlled ranking failure/)).toBeVisible();
  expect(errors).toEqual([]);
  expect(duplicateKeyWarnings).toEqual([]);
  await writeFile(testInfo.outputPath("phase4d-browser.json"),JSON.stringify({mode:"actual isolated browser, explicit intercepted error case",errors,requests:calls},null,2));
});
