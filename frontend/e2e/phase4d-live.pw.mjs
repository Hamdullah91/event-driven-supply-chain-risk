import {test,expect} from "@playwright/test";
import {writeFile} from "node:fs/promises";

const api=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000";
const levels=["NONE","LOW","MEDIUM","HIGH","CRITICAL"];
const route=(id,hops=3)=>"/#/risk-analysis?companyId="+encodeURIComponent(id)+"&maxHops="+hops;
async function get(request,path){
  const res=await request.get(api+path);
  expect(res.ok(),path+" HTTP "+res.status()).toBeTruthy();
  return res.json();
}
async function completePopulation(request,hops){
  const rows=[];
  let initial;
  for(let offset=0;offset<=2000;offset+=100){
    const body=await get(request,"/api/v1/risk/ranking?max_hops="+hops+"&limit=100&offset="+offset);
    if(!initial)initial=body;
    expect(body.population_count).toBe(initial.population_count);
    expect(body.matrix).toEqual(initial.matrix);
    expect(body.total).toBe(body.population_count);
    expect(body.offset).toBe(offset);
    rows.push(...body.rows);
    if(rows.length>=body.total)break;
    expect(body.rows.length).toBe(100);
  }
  expect(rows.length).toBe(initial.population_count);
  expect(new Set(rows.map(r=>r.company_id)).size).toBe(rows.length);
  expect(rows.every((r,i)=>i===0||rows[i-1].risk_score>=r.risk_score)).toBe(true);
  for(const row of initial.matrix){
    const members=rows.filter(c=>row.industry_id===null?!c.industries.length:c.industries.some(i=>i.id===row.industry_id));
    expect(row.company_count).toBe(members.length);
    for(const level of levels)expect(row.counts[level]).toBe(members.filter(c=>c.risk_level===level).length);
  }
  expect(initial.zero_event_count).toBe(rows.filter(c=>!c.contributing_event_count).length);
  expect(initial.multi_industry_count).toBe(rows.filter(c=>c.industries.length>1).length);
  return {...initial,rows};
}
test("Phase 4D actual research graph: bounded ranking, history, contributions, charts and canonical drilldown",async({page,request},testInfo)=>{
  const health=await get(request,"/api/v1/health/detailed");
  expect(health.services.neo4j.status).toBe("healthy");
  expect(health.services.event_poller.status).toBe("disabled");
  const snapshot=async()=>{const data=await get(request,"/api/v1/events?limit=500&offset=0");return data.events.map(e=>({id:e.event_id,severity:e.severity,timestamp:e.timestamp})).sort((a,b)=>a.id.localeCompare(b.id));};
  const before=await snapshot();
  const errors=[],calls=[],screenshots=[],scopes=[],duplicateKeyWarnings=[];
  page.on("console",message=>{if(/same key|duplicate key|unique.*key.*prop/i.test(message.text()))duplicateKeyWarnings.push(message.text());});
  page.on("pageerror",error=>errors.push(error.message));
  page.on("request",req=>{if(["fetch","xhr"].includes(req.resourceType()))calls.push(new URL(req.url()).pathname);});
  const capture=async name=>{await page.screenshot({path:testInfo.outputPath(name+".png"),fullPage:true,animations:"disabled"});screenshots.push(name+".png");};
  const companyId="tsmc";
  for(const hops of [1,2,3]){
    const start=performance.now();
    const ranking=await completePopulation(request,hops);
    const rankMs=performance.now()-start;
    const selected=ranking.rows.find(row=>row.company_id===companyId);
    expect(selected).toBeTruthy();
    const samples=[...new Map([selected,ranking.rows[0],ranking.rows.find(row=>row.contributing_event_count===0),ranking.rows.find(row=>!row.industries.length)].filter(Boolean).map(row=>[row.company_id,row])).values()];
    for(const row of samples){
      const current=await get(request,"/risk/"+encodeURIComponent(row.company_id)+"?max_hops="+hops);
      expect(row.risk_score).toBeCloseTo(current.risk_score,10);
      expect(row.risk_level).toBe(current.risk_level);
      expect(row.contributing_event_count).toBe(current.contributing_event_count);
    }
    const history=await get(request,"/risk/"+companyId+"/history?max_hops="+hops+"&limit=100");
    const limited=await get(request,"/risk/"+companyId+"/history?max_hops="+hops+"&limit=1");
    expect(limited.points).toEqual(history.points.slice(-1));
    expect(limited.total_points).toBe(history.total_points);
    expect(new Set(history.points.map(p=>p.event_id)).size).toBe(history.count);
    const exposures=await get(request,"/risk/"+companyId+"/exposure?max_hops="+hops);
    const downstream=await get(request,"/risk/"+companyId+"/blast-radius?max_hops="+hops);
    await page.goto(route(companyId,hops));
    await expect(page.getByTestId("ranking-coverage")).toContainText(ranking.population_count+" companies");
    await expect(page.locator(".live-risk-primary")).toContainText(selected.risk_score.toFixed(3));
    if(history.count){
      await expect(page.getByTestId("history-chart").locator("svg.recharts-surface")).toBeVisible();
      const table=page.getByRole("table",{name:"Risk history values"});
      await expect(table.locator("tbody tr")).toHaveCount(history.count);
      for(const point of history.points){
        const row=table.locator("[data-history-event="+JSON.stringify(point.event_id)+"]");
        await expect(row).toContainText(point.risk_score.toFixed(3));
        await expect(row.getByRole("link")).toHaveAttribute("href","#/events/"+encodeURIComponent(point.event_id));
      }
    }
    if(exposures.exposures.length){
      await expect(page.getByTestId("contribution-chart").locator("svg.recharts-surface")).toBeVisible();
      const table=page.getByRole("table",{name:"Individual Event contribution values"});
      for(let i=0;i<Math.min(8,exposures.exposures.length);i++)await expect(table.locator("tbody tr").nth(i)).toContainText(exposures.exposures[i].propagated_risk.toFixed(3));
    }
    await expect(page.getByRole("heading",{name:"Hop exposure distribution",exact:true})).toHaveCount(1);
    await expect(page.getByRole("heading",{name:"Individual Event contributions",exact:true})).toHaveCount(1);
    await expect(page.locator('[data-hop-count="0"]')).toHaveCount(1);
    await expect(page.locator('[data-hop-count="0"]').locator("span")).toHaveText("N/A");
    for(let hop=1;hop<=3;hop++){
      const count=hop<=hops?downstream.hop_counts[String(hop)]:"N/A";
      await expect(page.locator('[data-hop-count="'+hop+'"]').locator("span")).toHaveText(String(count));
    }
    scopes.push({hops,population:ranking.population_count,zeroEventCount:ranking.zero_event_count,multiIndustryCount:ranking.multi_industry_count,matrix:ranking.matrix,rankingTop:ranking.rows.slice(0,5),sampleIds:samples.map(r=>r.company_id),history:history.points,contributionCount:exposures.exposures.length,downstreamCounts:downstream.hop_counts,rankReadMs:rankMs});
    await capture("tsmc-analytics-hops-"+hops);
  }
  const initialRiskIds=[...new Set(calls.filter(path=>path.split("/").length===3&&path.startsWith("/risk/")).map(path=>path.split("/")[2]))];
  expect(initialRiskIds).toEqual([companyId]);
  const exposures=await get(request,"/risk/"+companyId+"/exposure?max_hops=3");
  const events=[...new Set(exposures.exposures.map(e=>e.event_id))];
  expect(events.length).toBeGreaterThan(0);
  const eventId=events[1]??events[0];
  const event=await get(request,"/api/v1/events/"+encodeURIComponent(eventId)+"/blast-radius?max_hops=3");
  await page.getByRole("combobox",{name:"Hop exposure origin"}).selectOption(eventId);
  for(let hop=0;hop<=3;hop++)await expect(page.locator('[data-hop-count="'+hop+'"]').locator("span")).toHaveText(String(event.hop_counts[String(hop)]));
  await capture("event-hop-distribution");
  const selectedHop=event.companies[0]?.hop_distance??0;
  await page.locator('[data-hop-count="'+selectedHop+'"]').click();
  await expect(page).toHaveURL(new RegExp("ring="+selectedHop));
  await expect(page.getByRole("combobox",{name:"Show Ring"})).toHaveValue(String(selectedHop));
  await page.goBack();
  const contribution=page.getByRole("table",{name:"Individual Event contribution values"}).locator("[data-contribution-event="+JSON.stringify(eventId)+"]").first();
  await contribution.getByRole("button",{name:"Inspect contribution"}).click();
  await expect(page.getByLabel("Selected contribution trace")).toContainText(eventId);
  await expect(page.locator(".entity-inspector")).toContainText(eventId);
  await capture("contribution-exact-event");
  await page.getByRole("button",{name:"Close inspector"}).click();
  await page.getByRole("button",{name:"Next ranking page"}).click();
  await expect(page.getByRole("table",{name:"Global company risk ranking"}).locator("tbody tr").first()).toContainText("16");
  await page.getByRole("button",{name:"Previous ranking page"}).click();
  await expect(page.getByTestId("ranking-total")).toContainText(scopes.at(-1).population+" matching companies");
  const row=scopes.at(-1).matrix.find(r=>r.company_count>0);
  const level=levels.find(l=>row.counts[l]>0);
  await page.getByRole("button",{name:row.name+" "+level+": "+row.counts[level]+" companies",exact:true}).click();
  await expect(page.getByTestId("ranking-total")).toContainText(row.counts[level]+" matching companies");
  await capture("industry-filtered-ranking");
  await page.getByRole("button",{name:"Clear ranking filters"}).click();
  await expect(page.getByTestId("ranking-total")).toContainText(scopes.at(-1).population+" matching companies");
  await page.setViewportSize({width:1024,height:768});
  await expect(page.getByTestId("history-chart").locator("svg.recharts-surface")).toBeVisible();
  await capture("analytics-narrow");
  expect(await snapshot()).toEqual(before);
  expect(errors).toEqual([]);
  expect(duplicateKeyWarnings).toEqual([]);
  const report={mode:"LIVE research graph; no writes",browser:page.context().browser()?.version(),scopes,screenshots,errors,initialRiskIds,events:before,selectedContributionEvent:eventId};
  await writeFile(testInfo.outputPath("phase4d-live-evidence.json"),JSON.stringify(report,null,2));
  console.log(JSON.stringify({mode:report.mode,browser:report.browser,scopes:scopes.map(s=>({hops:s.hops,population:s.population,zeroEventCount:s.zeroEventCount,multiIndustryCount:s.multiIndustryCount,rankReadMs:s.rankReadMs,historyPoints:s.history.length,contributions:s.contributionCount,downstream:s.downstreamCounts})),screenshots,errors,initialRiskIds,selectedContributionEvent:eventId},null,2));
});
