import {test,expect} from "@playwright/test";
import {writeFile} from "node:fs/promises";

const api=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000";
const route=(page,params={})=>"/#/experiment/live/"+page+"?"+new URLSearchParams(params);
test.describe.configure({mode:"serial"});
test.beforeEach(()=>{
  test.skip(process.env.V2_EXISTING_DB!=="1","Explicit existing-database acceptance opt-in required");
  const url=new URL(api);
  expect(["localhost","127.0.0.1"].includes(url.hostname),"Use the backend inside your existing Codespace or local machine").toBeTruthy();
});
async function get(request,path){
  const response=await request.get(api+path);
  expect(response.ok(),path+" returned "+response.status()).toBeTruthy();
  return response.json();
}
const screenshot=(page,info,name)=>page.screenshot({path:info.outputPath(name+".png"),fullPage:true,animations:"disabled"});

test("existing database: actual API, company profile, topology and ranking",async({page,request},info)=>{
  const health=await get(request,"/api/v1/health/detailed");
  expect(health.services.neo4j.status).toBe("healthy");
  const companies=await get(request,"/companies?limit=50&offset=0");
  expect(companies.companies.length,"Original dataset must contain companies").toBeGreaterThan(0);
  const company=companies.companies[0];
  const id=company.company_id;
  const encoded=encodeURIComponent(id);
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(route("overview"));
  const metrics=page.getByRole("region",{name:"Live key supply chain risk metrics"});
  await expect(metrics).toContainText("Companies");
  await expect(page.getByTestId("structure-canvas")).toBeVisible();
  await screenshot(page,info,"actual-overview");
  await page.goto(route("companies",{companyId:id}));
  await expect(page.getByRole("complementary",{name:"Live company profile"})).toContainText(company.name);
  const risk=await get(request,"/risk/"+encoded+"?max_hops=3");
  expect(Number.isFinite(risk.risk_score)).toBeTruthy();
  expect(risk.risk_score).toBeGreaterThanOrEqual(0);
  expect(risk.risk_score).toBeLessThanOrEqual(1);
  await screenshot(page,info,"actual-company");
  await page.getByRole("link",{name:"Open network",exact:true}).click();
  await expect(page.getByTestId("structure-canvas")).toBeVisible();
  await screenshot(page,info,"actual-network");
  await page.goto(route("risk-analysis",{companyId:id}));
  await expect(page.getByRole("complementary",{name:"Live risk inspector"})).toContainText(company.name);
  await page.getByRole("link",{name:"Industry heatmap",exact:true}).click();
  await expect(page.getByRole("region",{name:"Live risk results"})).toContainText("Industry risk matrix");
  await screenshot(page,info,"actual-risk");
  await page.getByRole("link",{name:"Geography",exact:true}).click();
  await expect(page.getByRole("region",{name:"Live risk results"})).toContainText("City-level geographic context");
  expect(errors).toEqual([]);
  await writeFile(info.outputPath("actual-api-report.json"),JSON.stringify({database:"existing backend; no seed or write commands",neo4j:health.services.neo4j.status,companyCount:companies.count,checkedCompanyId:id,observedRisk:risk.risk_score,errors},null,2));
});

test("existing database: recorded events and returned propagation",async({page,request},info)=>{
  const list=await get(request,"/api/v1/events?limit=50&offset=0");
  test.skip(!list.events.length,"No existing event records; event impact cannot be verified");
  let selected,impact;
  for(const event of list.events.slice(0,10)){
    const data=await get(request,"/api/v1/events/"+encodeURIComponent(event.event_id)+"/blast-radius?max_hops=3");
    if(data.companies.length){selected=event;impact=data;break;}
  }
  test.skip(!selected,"No linked impact among the first ten existing events");
  await page.goto(route("events",{eventId:selected.event_id}));
  await expect(page.getByRole("region",{name:"Live selected event details"})).toContainText(selected.event_id);
  await screenshot(page,info,"actual-event");
  await page.getByRole("link",{name:"Open live impact"}).click();
  await expect(page.getByTestId("impact-canvas")).toBeVisible();
  const target=impact.companies.find(x=>x.hop_distance>0)||impact.companies[0];
  expect(target.hop_distance).toBeLessThanOrEqual(3);
  expect(target.propagated_risk).toBeCloseTo(target.initial_risk*target.path_dependency*target.distance_decay,6);
  await page.getByRole("button",{name:new RegExp(target.company_name.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,"\\$&"))}).first().click();
  await expect(page.getByRole("complementary",{name:"Live network inspector"})).toContainText(target.company_name);
  await screenshot(page,info,"actual-event-impact");
});

test("existing backend: native WebSocket handshake and optional real update",async({page},info)=>{
  const frames=[];const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("websocket",ws=>{
    if(!ws.url().endsWith("/risk-stream"))return;
    ws.on("framereceived",frame=>{
      if(typeof frame.payload!=="string")return;
      try{const message=JSON.parse(frame.payload);if(message.type==="connection.established"||message.type==="risk.updated")frames.push(message);}catch{/* invalid frame ignored */}
    });
  });
  await page.goto(route("risk-analysis"));
  await expect(page.getByText("Stream connected",{exact:true})).toBeVisible();
  await expect.poll(()=>frames.some(x=>x.type==="connection.established")).toBeTruthy();
  const seconds=Math.min(120,Math.max(0,Number(process.env.V2_REAL_UPDATE_SECONDS)||0));
  if(seconds>0){
    try{await expect.poll(()=>frames.some(x=>x.type==="risk.updated"),{timeout:seconds*1000}).toBeTruthy();}catch{/* no actual event arrived */}
  }
  const updated=frames.some(x=>x.type==="risk.updated");
  if(updated){
    const notice=page.getByTestId("v2-risk-update-notice");
    await expect(notice).toBeVisible();
    const url=page.url();
    await notice.getByRole("button",{name:"Refresh risk data"}).click();
    await expect(notice.getByRole("button",{name:"Refreshing…"})).toHaveCount(0);
    await expect(notice.getByRole("alert")).toHaveCount(0);
    expect(page.url()).toBe(url);
  }
  expect(errors).toEqual([]);
  const result={handshake:"PASS",realUpdate:updated?"OBSERVED AND REFRESHED":"NOT OBSERVED; not verified",receivedUpdates:frames.filter(x=>x.type==="risk.updated").length};
  await writeFile(info.outputPath("actual-websocket-report.json"),JSON.stringify(result,null,2));
  console.log("V2_EXISTING_WS_RESULT="+JSON.stringify(result));
});
