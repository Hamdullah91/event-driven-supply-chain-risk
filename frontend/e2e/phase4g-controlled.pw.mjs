import {test,expect} from "@playwright/test";
import {writeFile,readFile} from "node:fs/promises";
import {join} from "node:path";
const isolated=process.env.PHASE4G_ISOLATED==="1";
const api="http://127.0.0.1:18000";
const dir=process.env.PHASE4G_CONTROL_DIR;
const expectedHigh={"p4g-a":.75,"p4g-b":.6,"p4g-c":.21,"p4g-d":.147};
const expectedMulti={"p4g-a":.5,"p4g-o":.5,"p4g-b":.4,"p4g-c":.14,"p4g-d":.098};
const union=(a,b)=>1-(1-a)*(1-b);
async function get(request,path){const r=await request.get(api+path);expect(r.ok(),path+" "+r.status()).toBeTruthy();return r.json();}
async function trigger(command){
  await writeFile(join(dir,command+".trigger"),"TEST",{flag:"wx"});
  let result;
  await expect.poll(async()=>{try{result=JSON.parse(await readFile(join(dir,command+".json"),"utf8"));return true;}catch{return false;}},{timeout:45000}).toBe(true);
  expect(result.status,JSON.stringify(result)).toBe("ok");return result;
}
const target=(page,id)=>page.locator('[data-impact-target="'+id+'"]');
const risk=page=>page.locator(".entity-inspector .inspector-risk strong").first();
const notice=page=>page.getByTestId("risk-update-notice");
const canvas=page=>page.getByTestId("impact-canvas");
async function context(page){
  const attrs={};
  for(const name of ["data-layout-count","data-selected-renderer-id","data-zoom","data-pan-x","data-pan-y"])attrs[name]=await canvas(page).getAttribute(name);
  return {url:page.url(),attrs};
}
test("controlled actual poll_once → Neo4j → risk publisher → browser, H0-H3 and no hijack",async({page,request},testInfo)=>{
  test.skip(!isolated,"Dedicated fixture runtime required");
  expect(dir).toBeTruthy();
  const ready=JSON.parse(await readFile(join(dir,"ready.json"),"utf8"));
  expect(ready.graph.events).toEqual([]);expect(ready.graph.news_count).toBe(0);
  expect(ready.graph.edges).toEqual([
    {source:"p4g-a",target:"p4g-b",weight:.4},{source:"p4g-a",target:"p4g-b",weight:.8},
    {source:"p4g-b",target:"p4g-c",weight:.5},{source:"p4g-c",target:"p4g-d",weight:1},
    {source:"p4g-d",target:"p4g-e",weight:.9},{source:"p4g-o",target:"p4g-b",weight:.2}
  ]);
  const frames=[],errors=[],calls=[],sockets=[],frameArrivals=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>{if(["fetch","xhr"].includes(r.resourceType()))calls.push(new URL(r.url()).pathname);});
  page.on("websocket",ws=>{if(!ws.url().endsWith("/risk-stream"))return;const item={url:ws.url(),closed:false};sockets.push(item);ws.on("close",()=>item.closed=true);ws.on("framereceived",f=>{if(typeof f.payload==="string"){const message=JSON.parse(f.payload);frames.push(message);if(message.type==="risk.updated")frameArrivals.push(performance.now());}});});
  const shot=async name=>page.screenshot({path:testInfo.outputPath(name+".png"),animations:"disabled"});
  const report={mode:"TEST synthetic graph and controlled article/classification/NLP; actual poller, persistence, risk service and native browser WebSocket",ready,stages:[],frames,errors,timings:{refresh:[]}};
  const companies=ready.graph.companies;
  for(const id of companies)expect((await get(request,"/risk/"+id+"?max_hops=3")).risk_score).toBe(0);
  await page.goto("/#/network?mode=impact&focusType=Company&focusId=p4g-a&maxHops=3");
  await expect(canvas(page)).toHaveAttribute("data-graph-ready","true");
  await expect(canvas(page)).toHaveAttribute("data-graph-nodes","4");
  await expect(page.getByLabel("WebSocket CONNECTED")).toBeVisible();
  await expect.poll(()=>frames.filter(f=>f.type==="connection.established").length).toBeGreaterThan(0);
  await target(page,"p4g-d").click();
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","node:company:p4g-d");
  await expect(risk(page)).toHaveText("0.000");
  await page.getByRole("button",{name:"Fit to View"}).click();
  // Renderer diagnostics are published on requestAnimationFrame. Wait for the
  // explicit analyst zoom to land before recording the no-hijack baseline.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const fittedZoom=Number(await canvas(page).getAttribute("data-zoom"));
  await page.getByRole("button",{name:"Zoom in",exact:true}).click();
  await expect.poll(async()=>Number(await canvas(page).getAttribute("data-zoom"))).toBeCloseTo(Math.min(3,fittedZoom*1.25),10);
  await shot("before-high");
  const before=await context(page);
  const currentUpdates=()=>frames.filter(f=>f.type==="risk.updated");
  let accumulated={};
  async function stage(command,expected,severity,origins){
    const callStart=calls.length,frameStart=currentUpdates().length;
    const triggeredAt=performance.now();
    const firstNotice=command==="high"?notice(page).waitFor({state:"visible"}).then(()=>performance.now()):null;
    const result=await trigger(command);
    const noticeAt=firstNotice?await firstNotice:null;
    expect(result.connections_before).toBe(1);
    expect(result.after.news_count).toBe(result.before.news_count+1);
    expect(result.after.edges).toEqual(ready.graph.edges);
    const fresh=result.after.events.filter(e=>!result.before.events.some(b=>b.id===e.id));
    expect(fresh).toHaveLength(1);
    const event=fresh[0];expect(event.severity).toBe(severity);expect(event.origins.sort()).toEqual(origins.sort());
    const body=await get(request,"/api/v1/events/"+event.id+"/blast-radius?max_hops=3");
    expect(body.companies.map(c=>c.company_id).sort()).toEqual(Object.keys(expected).sort());
    for(const [id,score] of Object.entries(expected)){
      const row=body.companies.find(c=>c.company_id===id);
      const hop=id==="p4g-a"||id==="p4g-o"?0:["p4g-b","p4g-c","p4g-d"].indexOf(id)+1;
      expect(row.hop_distance).toBe(hop);expect(row.propagated_risk).toBeCloseTo(score,10);
      if(id==="p4g-b"&&score>0)expect(row.path_edges[0].dependency_weight).toBe(.8);
      if(id==="p4g-b"&&score===0)expect([.4,.8]).toContain(row.path_edges[0].dependency_weight); // equal zero scores may use either exact edge
      accumulated[id]=union(accumulated[id]??0,score);
    }
    await expect.poll(()=>currentUpdates().length-frameStart).toBe(Object.keys(expected).length);
    const observed=currentUpdates().slice(frameStart);
    if(noticeAt!==null){report.timings.firstNotice={triggerToNoticeObservationMs:noticeAt-triggeredAt,frameToNoticeObservationMs:noticeAt-frameArrivals[frameStart],method:"Node monotonic frame arrival and Playwright visible observation; includes assertion/transport overhead, not GPU paint"};}
    expect(observed.map(f=>f.company_id).sort()).toEqual(Object.keys(expected).sort());
    for(const f of observed){expect(f.event_id).toBe(event.id);expect(f.max_hops).toBe(3);expect(f.risk_score).toBeCloseTo(accumulated[f.company_id],10);}
    for(const id of companies){
      const data=await get(request,"/risk/"+id+"?max_hops=3");
      expect(data.risk_score).toBeCloseTo(accumulated[id]??0,10);
      const frame=observed.find(f=>f.company_id===id);
      if(frame){expect(frame.risk_level).toBe(data.risk_level);expect(frame.contributing_event_count).toBe(data.contributing_event_count);}
    }
    console.log("PHASE4G_STAGE="+JSON.stringify({command,event:event.id,severity:event.severity,observed:observed.map(f=>({id:f.company_id,score:f.risk_score})),context:await context(page)}));
    await expect(notice(page)).toContainText("New risk data available");
    expect(await context(page)).toEqual(before);
    const automatic=calls.slice(callStart).filter(p=>p.startsWith("/risk/")||p.startsWith("/api/v1/events")||p.startsWith("/api/v1/risk"));
    expect(automatic).toEqual([]);
    report.stages.push({command,event,expected,observed,body,accumulated:{...accumulated},automatic,context:await context(page)});
    return event.id;
  }
  const high=await stage("high",expectedHigh,"high",["p4g-a"]);
  await expect(risk(page)).toHaveText("0.000");
  await shot("high-notice-before-refresh");
  await notice(page).getByRole("button",{name:"Dismiss risk update"}).click();
  await expect(notice(page)).toContainText("Risk data remains stale");
  await expect(risk(page)).toHaveText("0.000");
  // Controlled transport failure ONLY on explicit refresh, not publication proof.
  await page.route("**/risk/p4g-d?max_hops=3",r=>r.fulfill({status:503,json:{detail:"TEST refresh failure"}}));
  await notice(page).getByRole("button",{name:"Refresh",exact:true}).click();
  await expect(notice(page)).toContainText("Refresh failed");
  await page.unroute("**/risk/p4g-d?max_hops=3");
  const refreshStart=calls.length,refreshAt=performance.now();
  await notice(page).getByRole("button",{name:"Refresh",exact:true}).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(risk(page)).toHaveText("0.147");
  report.timings.refresh.push({stage:"high",ms:performance.now()-refreshAt});
  expect(await context(page)).toEqual(before);
  const refreshCalls=calls.slice(refreshStart);
  expect(refreshCalls).toContain("/risk/p4g-d");
  expect(refreshCalls.some(p=>p.includes("p4g-u")||p.includes("p4g-e")||p.includes("/network"))).toBe(false);
  report.refreshCalls=refreshCalls;
  await shot("high-after-refresh");
  const count=currentUpdates().length,dup=await trigger("duplicate");
  expect(dup.before).toEqual(dup.after);expect(currentUpdates()).toHaveLength(count);
  await stage("multi",expectedMulti,"medium",["p4g-a","p4g-o"]);
  await expect(risk(page)).toHaveText("0.147");
  await stage("unknown",Object.fromEntries(Object.keys(expectedHigh).map(id=>[id,0])),"unknown",["p4g-a"]);
  const aggregateRefreshAt=performance.now();
  await notice(page).getByRole("button",{name:"Refresh",exact:true}).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(risk(page)).toHaveText(accumulated["p4g-d"].toFixed(3));
  expect(await context(page)).toEqual(before);
  report.timings.refresh.push({stage:"aggregate",ms:performance.now()-aggregateRefreshAt});
  // Real socket close and reconnect; no fake risk frames or client handler calls.
  const priorHandshakes=frames.filter(f=>f.type==="connection.established").length;
  const reconnectAt=performance.now();
  await trigger("disconnect");
  await expect(notice(page)).toContainText("Possible missed risk updates");
  await expect.poll(()=>frames.filter(f=>f.type==="connection.established").length).toBeGreaterThan(priorHandshakes);
  await expect(page.getByLabel("WebSocket CONNECTED")).toBeVisible();
  await expect(notice(page)).toContainText("no replay guarantee");
  await expect.poll(()=>sockets.filter(s=>!s.closed).length).toBe(1);
  report.timings.reconnectObservationMs=performance.now()-reconnectAt;
  expect(await context(page)).toEqual(before);
  await shot("reconnected-stale");
  const reconcileAt=performance.now();
  await notice(page).getByRole("button",{name:"Refresh",exact:true}).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(risk(page)).toHaveText(accumulated["p4g-d"].toFixed(3));
  report.timings.refresh.push({stage:"reconnect",ms:performance.now()-reconcileAt});
  // Navigate explicitly to the actual newly persisted Event, not automatically.
  await page.goto("/#/network?mode=impact&focusType=Event&focusId="+high+"&eventId="+high+"&maxHops=3");
  await expect(canvas(page)).toHaveAttribute("data-graph-ready","true");
  await expect(canvas(page)).toHaveAttribute("data-graph-nodes","4");
  await target(page,"p4g-d").click();
  await expect(page.locator(".entity-inspector").getByLabel("Impact calculation trace")).toContainText("0.147");
  await page.getByRole("button",{name:"Fit to View"}).click();
  await shot("actual-event-h3");
  expect(errors).toEqual([]);
  expect(currentUpdates()).toHaveLength(13);
  report.reconnect={priorHandshakes,finalHandshakes:frames.filter(f=>f.type==="connection.established").length,sockets};
  await writeFile(testInfo.outputPath("phase4g-controlled-evidence.json"),JSON.stringify(report,null,2));
  console.log("PHASE4G_PROOF="+JSON.stringify({mode:report.mode,stages:report.stages.map(s=>({command:s.command,event:s.event.id,severity:s.event.severity,expected:s.expected,observed:s.observed.map(f=>({id:f.company_id,score:f.risk_score})),automatic:s.automatic})),refreshCalls,reconnect:report.reconnect,timings:report.timings,errors}));
});
