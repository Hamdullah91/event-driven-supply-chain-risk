import { test, expect } from "@playwright/test";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { cpus, totalmem, platform, release } from "node:os";
import { execFileSync } from "node:child_process";

const runs = 5;
const navUrl = (id, depth = 1) => "/#/network?mode=structure&focusType=Company&focusId=" + encodeURIComponent(id) + "&depth=" + depth;
const canvas = page => page.getByTestId("structure-canvas");
const percentile = (values, p) => [...values].sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*p)-1)];
function stats(values) {
  const finite = values.filter(Number.isFinite);
  return { samples: values, median: finite.length ? percentile(finite,.5) : null, p95: finite.length ? percentile(finite,.95) : null };
}
async function environment(browser) {
  const assets = [];
  for (const name of (await readdir("dist/assets")).sort()) {
    if (!/\.(js|css)$/.test(name)) continue;
    const bytes = await readFile("dist/assets/"+name);
    assets.push({name,bytes:bytes.length,gzipBytes:gzipSync(bytes).length});
  }
  return {head:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),
    browser:browser.version(),node:process.version,os:platform()+" "+release(),
    cpu:cpus()[0]?.model,logicalCpuCount:cpus().length,ramBytes:totalmem(),
    viewport:[1440,900],runs,throttling:"none",build:"production preview",
    assets};
}
function fixtureGraph(n) {
  const nodes=Array.from({length:n},(_,i)=>({id:"company:bench-"+i,name:"Benchmark "+i,label:"Company",properties:{company_id:"bench-"+i}}));
  const relationships=[];
  const edge=(a,b)=>relationships.push({id:"bench-edge-"+relationships.length,source:nodes[a].id,target:nodes[b].id,relationship_type:"SUPPLIES",properties:{source:"synthetic benchmark"},evidence_status:"AVAILABLE"});
  // A connected depth-one star plus distinct directed ring/chord edges.
  for(let i=1;i<n;i++)edge(0,i);
  for(let i=0;i<n;i++)edge(i,(i+1)%n);
  edge(n-1,1);
  return {company_id:"bench-0",depth:1,nodes,relationships};
}
async function intercept(page, graph) {
  await page.routeWebSocket("**/risk-stream",socket=>socket.send(JSON.stringify({type:"connection.established",message:"synthetic performance benchmark"})));
  await page.route("**/*", async route=>{
    const req=route.request();
    if(!["fetch","xhr"].includes(req.resourceType()))return route.continue();
    const p=new URL(req.url()).pathname;
    let body;
    if(p==="/api/v1/health/detailed")body={status:"healthy",services:{neo4j:{status:"healthy"},event_poller:{status:"disabled"}}};
    else if(p==="/companies/bench-0/network")body=graph;
    else if(/^\/companies\/[^/]+$/.test(p)){
      const id=decodeURIComponent(p.split("/")[2]), name="Benchmark "+id.split("-").at(-1);
      body={company_id:id,name,legal_name:name,entity_type:"Company",industry_id:null,facilities:[],products:[],materials:[],technologies:[]};
    } else if(/^\/risk\/[^/]+$/.test(p))body={company_id:p.split("/")[2],risk_score:0,risk_level:"NONE",contributing_event_count:0,max_hops:3};
    else if(/^\/risk\/[^/]+\/exposure$/.test(p))body={company_id:p.split("/")[2],event_count:0,exposures:[]};
    else return route.continue();
    await route.fulfill({json:body});
  });
}
function observe(page) {
  const errors=[], requests=[], sockets=new Set();
  let opened=0,closed=0,peak=0;
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>{if(["fetch","xhr"].includes(r.resourceType()))requests.push(new URL(r.url()).pathname+new URL(r.url()).search);});
  page.on("websocket",s=>{
    if(!new URL(s.url()).pathname.endsWith("/risk-stream"))return;
    opened++;sockets.add(s);peak=Math.max(peak,sockets.size);
    s.on("close",()=>{sockets.delete(s);closed++;});
  });
  return {errors,requests,connections:()=>({opened,closed,active:sockets.size,peak})};
}
async function ready(page,n,e){
  await expect(canvas(page)).toHaveAttribute("data-graph-ready","true");
  await expect(canvas(page)).toHaveAttribute("data-graph-nodes",String(n));
  await expect(canvas(page)).toHaveAttribute("data-graph-edges",String(e));
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function sample(page,focus,depth,graph,observations){
  const n=graph.nodes.length,e=graph.relationships.length;
  await page.goto(navUrl(focus,depth));
  await ready(page,n,e);
  const cold=await page.evaluate(()=>({
    readyMs:performance.now(),
    resources:performance.getEntriesByType("resource").filter(r=>/\.(js|css)(\?|$)/.test(r.name)).map(r=>({path:new URL(r.name).pathname,transferBytes:r.transferSize,encodedBytes:r.encodedBodySize,durationMs:r.duration,fetchStartMs:r.fetchStart,responseStartMs:r.responseStart,responseEndMs:r.responseEnd}))
  }));
  const layoutMs=Number(await canvas(page).getAttribute("data-layout-ms"));
  await expect(canvas(page)).toHaveAttribute("data-layout-run-ms",/^\d+(\.\d+)?$/);
  await expect(canvas(page)).toHaveAttribute("data-layout-frame-ms",/^\d+(\.\d+)?$/);
  const layoutRunMs=Number(await canvas(page).getAttribute("data-layout-run-ms"));
  const layoutFrameMs=Number(await canvas(page).getAttribute("data-layout-frame-ms"));
  const initialLayout=await canvas(page).getAttribute("data-layout-count");
  const initialInstance=await canvas(page).getAttribute("data-renderer-instance");
  expect(initialInstance).toMatch(/^\d+$/);
  const selector='[data-structure-node="company:'+focus+'"]';
  // Browser-local accessible-list activation (not hardware pointer latency).
  const selectionMs=await page.evaluate(async({selector,focus})=>{
    const start=performance.now();
    const button=document.querySelector(selector);
    if(!(button instanceof HTMLButtonElement))throw new Error("Focus list button unavailable");
    button.click();
    while(performance.now()-start<5000){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const host=document.querySelector('[data-testid="structure-canvas"]');
      if(host?.dataset.selectedRendererId==="node:company:"+focus && document.querySelector(".entity-inspector h2"))return performance.now()-start;
    }
    throw new Error("Selection did not settle");
  },{selector,focus});
  await expect(page.locator(".entity-inspector h2")).toBeVisible();
  const selectionSyncMs=Number(await canvas(page).getAttribute("data-sync-ms"));
  expect(Number.isFinite(selectionSyncMs)).toBe(true);
  await page.getByRole("button",{name:"Close inspector"}).click();
  await expect(canvas(page)).toHaveAttribute("data-layout-count",initialLayout);
  const frames=await page.evaluate(async()=>{
    const intervals=[];let last=performance.now();
    for(let i=0;i<30;i++){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const now=performance.now();intervals.push(now-last);last=now;
      const control=document.querySelector('button[aria-label="'+(i%2?"Pan left":"Pan right")+'"]');
      control?.click();
    }
    return intervals;
  });
  await expect(canvas(page)).toHaveAttribute("data-layout-count",initialLayout);
  await expect(canvas(page)).toHaveAttribute("data-renderer-instance",initialInstance);
  const warm=[];
  for(let i=0;i<3;i++){
    await page.getByRole("navigation",{name:"Primary navigation"}).getByRole("button",{name:"Intelligence",exact:true}).click();
    await expect(page.getByLabel("Ask Intelligence")).toBeVisible();
    await expect(canvas(page)).toHaveCount(0);
    const start=await page.evaluate(hash=>{const t=performance.now();location.hash=hash;return t;},navUrl(focus,depth).slice(1));
    await ready(page,n,e);
    warm.push(await page.evaluate(t=>performance.now()-t,start));
  }
  const result={nodes:n,edges:e,coldReadyMs:cold.readyMs,layoutSyncMs:layoutMs,layoutRunMs,layoutFrameMs,selectionToInspectorMs:selectionMs,selectionSyncMs,
    warmReadyMs:warm,panAnimationFrameIntervalsMs:stats(frames),coldResources:cold.resources,
    requestPaths:observations.requests,websocketEvents:observations.connections()};
  expect(observations.errors).toEqual([]);
  expect(Number.isFinite(layoutMs)).toBe(true);
  return result;
}
function summarize(samples) {
  return {coldReadyMs:stats(samples.map(s=>s.coldReadyMs)),layoutSyncMs:stats(samples.map(s=>s.layoutSyncMs)),layoutRunMs:stats(samples.map(s=>s.layoutRunMs)),layoutFrameMs:stats(samples.map(s=>s.layoutFrameMs)),
    selectionToInspectorMs:stats(samples.map(s=>s.selectionToInspectorMs)),selectionSyncMs:stats(samples.map(s=>s.selectionSyncMs)),warmReadyMs:stats(samples.flatMap(s=>s.warmReadyMs))};
}

test("Phase 4I synthetic production renderer baseline 100/200 and 300/600",async({browser,baseURL},testInfo)=>{
  const report={mode:"synthetic intercepted HTTP and WS; actual production renderer; route interception disables HTTP cache",environment:await environment(browser),sizes:[]};
  for(const n of [100,300]){
    const graph=fixtureGraph(n);expect(graph.relationships.length).toBe(n*2);
    const samples=[];
    for(let i=0;i<runs;i++){
      const context=await browser.newContext({baseURL,viewport:{width:1440,height:900},reducedMotion:"reduce"});
      try{const page=await context.newPage(),observations=observe(page);await intercept(page,graph);samples.push(await sample(page,"bench-0",1,graph,observations));}
      finally{await context.close();}
    }
    report.sizes.push({nodes:n,edges:n*2,summary:summarize(samples),samples});
    console.log("PHASE4I_SYNTHETIC="+JSON.stringify({nodes:n,edges:n*2,summary:summarize(samples)}));
  }
  await writeFile(testInfo.outputPath("phase4i-synthetic-performance.json"),JSON.stringify(report,null,2));
});

test("Phase 4I actual read-only production graph baseline",async({browser,baseURL,request},testInfo)=>{
  test.skip(process.env.PHASE4I_REAL!=="1","Requires owner local or explicitly isolated API");
  const api=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000",focus=process.env.PHASE4I_FOCUS||"nvidia";
  const report={mode:"actual API and Neo4j, no intercepted data; fresh browser context per cold run",focus,environment:await environment(browser),depths:[]};
  for(const depth of [1,2,3]){
    const apiMs=[],samples=[];
    for(let i=0;i<runs;i++){
      const t=performance.now(),r=await request.get(api+"/companies/"+encodeURIComponent(focus)+"/network?depth="+depth);
      expect(r.ok()).toBeTruthy();
      const graph=await r.json();apiMs.push(performance.now()-t);expect(graph.nodes.length).toBeGreaterThan(0);
      const context=await browser.newContext({baseURL,viewport:{width:1440,height:900},reducedMotion:"reduce"});
      try{const page=await context.newPage();samples.push(await sample(page,focus,depth,graph,observe(page)));}
      finally{await context.close();}
    }
    report.depths.push({depth,apiMs:stats(apiMs),summary:summarize(samples),samples});
    console.log("PHASE4I_ACTUAL="+JSON.stringify({depth,apiMs:stats(apiMs),summary:summarize(samples)}));
  }
  await writeFile(testInfo.outputPath("phase4i-actual-performance.json"),JSON.stringify(report,null,2));
});


async function lifecycleCounts(page) {
  return page.evaluate(() => {
    const d=document.documentElement.dataset;
    return {created:Number(d.rendererCreated),destroyed:Number(d.rendererDestroyed),
      active:Number(d.rendererActive),resizeBindings:Number(d.rendererResizeBindings)};
  });
}

async function memorySnapshot(cdp) {
  await cdp.send("HeapProfiler.collectGarbage");
  const heap=await cdp.send("Runtime.getHeapUsage");
  const dom=await cdp.send("Memory.getDOMCounters");
  return {heapUsedBytes:heap.usedSize,documents:dom.documents,nodes:dom.nodes,listeners:dom.jsEventListeners};
}

async function runLifecycle(page,focus,depth,graph,observations,nativeSocket,diagnostic=false,directNavigation=false) {
  const cycles=12, samples=[], graphInstances=[];
  const cdp=await page.context().newCDPSession(page);
  const html=page.locator("html");
  try {
    await page.goto(navUrl(focus,depth));
    for(let cycle=1;cycle<=cycles;cycle++){
      await ready(page,graph.nodes.length,graph.relationships.length);
      await expect(html).toHaveAttribute("data-renderer-active","1");
      await expect(html).toHaveAttribute("data-renderer-resize-bindings","1");
      const instance=await canvas(page).getAttribute("data-renderer-instance");
      expect(instance).toMatch(/^\d+$/);
      expect(graphInstances).not.toContain(instance);
      graphInstances.push(instance);
      if(nativeSocket){
        await expect(page.getByLabel("WebSocket CONNECTED")).toBeVisible();
        expect(observations.connections()).toMatchObject({opened:1,closed:0,active:1,peak:1});
      }
      // Same warmed route and same graph data every cycle; no new query keys.
      if(diagnostic)await page.evaluate(cycle=>{
        window.__phase4iWeakTargets??=[];
        for(const selector of ['.production-structure','[data-testid="structure-canvas"]','[data-structure-node]','[data-structure-edge]']){
          const element=document.querySelector(selector);
          if(element)window.__phase4iWeakTargets.push({cycle,selector,ref:new WeakRef(element)});
        }
      },cycle);
      if(directNavigation){
        await page.evaluate(()=>document.querySelector('nav[aria-label="Primary navigation"] button[aria-label="Intelligence"]').click());
      }else await page.getByRole("navigation",{name:"Primary navigation"}).getByRole("button",{name:"Intelligence",exact:true}).click();
      await expect(page.getByLabel("Ask Intelligence")).toBeVisible();
      await expect(canvas(page)).toHaveCount(0);
      await expect(html).toHaveAttribute("data-renderer-active","0");
      await expect(html).toHaveAttribute("data-renderer-resize-bindings","0");
      const counts=await lifecycleCounts(page);
      expect(counts).toEqual({created:cycle,destroyed:cycle,active:0,resizeBindings:0});
      if([3,6,9,12].includes(cycle)){
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        // V8/Blink can defer releasing a recently detached dense workspace.
        // Diagnostic A/B verified the same detached tree clears after one
        // fixed 100ms settling interval and a second full collection.
        // Keep both raw observations; the unchanged guards use settled values.
        const immediate=await memorySnapshot(cdp);
        await page.waitForTimeout(100);
        const settled=await memorySnapshot(cdp);
        const row={cycle,...counts,...settled,immediate};
        if(diagnostic){
          row.attachedElements=await page.evaluate(()=>document.querySelectorAll("*").length);
          row.weakTargets=await page.evaluate(()=>window.__phase4iWeakTargets.filter(x=>x.ref.deref()).map(({cycle,selector})=>({cycle,selector})));
        }
        samples.push(row);
      }
      if(cycle<cycles)await page.evaluate(hash=>{location.hash=hash;},navUrl(focus,depth).slice(1));
    }
    expect(observations.errors).toEqual([]);
    const networkRequests=observations.requests.filter(path=>/^\/companies\/[^/]+\/network(?:\?|$)/.test(path));
    expect(networkRequests.length).toBeGreaterThanOrEqual(1);
    expect(networkRequests.length).toBeLessThanOrEqual(cycles);
    for(const path of networkRequests){
      const url=new URL(path,"http://benchmark.local");
      expect(url.pathname).toBe("/companies/"+encodeURIComponent(focus)+"/network");
      expect(url.searchParams.get("depth")).toBe(String(depth));
    }
    if(nativeSocket)expect(observations.connections()).toMatchObject({opened:1,closed:0,active:1,peak:1});
    const warm=samples[0], last=samples.at(-1);
    // Explicit broad regression guardrails, not a claim of zero retained bytes.
    // GC/CDP measurements fluctuate; compare same route after three warm cycles.
    const guards={heapGrowthBytes:Math.max(8*1024*1024,.5*warm.heapUsedBytes),
      nodeGrowth:Math.max(500,.25*warm.nodes),listenerGrowth:Math.max(100,.25*warm.listeners),documentGrowth:1};
    const growth={heapGrowthBytes:last.heapUsedBytes-warm.heapUsedBytes,nodeGrowth:last.nodes-warm.nodes,
      listenerGrowth:last.listeners-warm.listeners,documentGrowth:last.documents-warm.documents};
    const report={cycles,graphInstances,samples,growth,guards,networkRequests,websocketEvents:observations.connections(),errors:observations.errors,memoryProtocol:"two full collections separated by fixed 100ms settling interval; immediate readings retained; compare settled cycle3 vs12"};
    if(diagnostic){
      try {
        const {detachedNodes}=await cdp.send("DOM.getDetachedDomNodes");
        report.detachedSummary={rootCount:detachedNodes.length,roots:detachedNodes.slice(0,12).map(({treeNode,retainedNodeIds})=>({
          nodeName:treeNode?.nodeName,attributes:treeNode?.attributes,childNodeCount:treeNode?.childNodeCount,retainedCount:retainedNodeIds?.length
        }))};
      }catch(error){report.detachedSummary={error:String(error)};}
      report.heapRetainers=await heapRetainers(cdp);
    }
    return report;
  } finally { await cdp.detach(); }
}

test("Phase 4I synthetic dense graph renderer lifecycle and post-GC memory",async({browser,baseURL},testInfo)=>{
  const graph=fixtureGraph(300),context=await browser.newContext({baseURL,viewport:{width:1440,height:900},reducedMotion:"reduce"});
  try{
    const page=await context.newPage(),observations=observe(page);
    await intercept(page,graph);
    const report={mode:"synthetic intercepted HTTP and WS; no native socket count claim",nodes:300,edges:600,
      environment:await environment(browser),...await runLifecycle(page,"bench-0",1,graph,observations,false)};
    await writeFile(testInfo.outputPath("phase4i-synthetic-lifecycle.json"),JSON.stringify(report,null,2));
    console.log("PHASE4I_SYNTHETIC_LIFECYCLE="+JSON.stringify({samples:report.samples,growth:report.growth,guards:report.guards,networkRequests:report.networkRequests.length}));
    assertLifecycleGuards(report);
  }finally{await context.close();}
});

test("Phase 4I actual native socket and renderer lifecycle on read-only graph",async({browser,baseURL,request},testInfo)=>{
  test.skip(process.env.PHASE4I_REAL!=="1","Requires owner local or explicitly isolated API");
  const api=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000",focus=process.env.PHASE4I_FOCUS||"nvidia";
  const response=await request.get(api+"/companies/"+encodeURIComponent(focus)+"/network?depth=3");
  expect(response.ok()).toBeTruthy();const graph=await response.json();
  const context=await browser.newContext({baseURL,viewport:{width:1440,height:900},reducedMotion:"reduce"});
  try{
    const page=await context.newPage(),observations=observe(page);
    const report={mode:"actual API and native WebSocket, no data interception",focus,nodes:graph.nodes.length,edges:graph.relationships.length,
      environment:await environment(browser),...await runLifecycle(page,focus,3,graph,observations,true)};
    await writeFile(testInfo.outputPath("phase4i-actual-lifecycle.json"),JSON.stringify(report,null,2));
    console.log("PHASE4I_ACTUAL_LIFECYCLE="+JSON.stringify({samples:report.samples,growth:report.growth,guards:report.guards,networkRequests:report.networkRequests.length,websocketEvents:report.websocketEvents}));
    assertLifecycleGuards(report);
  }finally{await context.close();}
});

test("Phase 4I actual Overview readiness and deferred asset isolation",async({browser,baseURL},testInfo)=>{
  test.skip(process.env.PHASE4I_REAL!=="1","Requires owner local or explicitly isolated API");
  const samples=[];
  for(let i=0;i<runs;i++){
    const context=await browser.newContext({baseURL,viewport:{width:1440,height:900},reducedMotion:"reduce"});
    try{
      const page=await context.newPage(),observations=observe(page);
      await page.goto("/#/overview");
      await expect(page.getByRole("heading",{name:"Current disruption and exposure intelligence"})).toBeVisible();
      await expect(page.getByTestId("overview-ranking")).toBeVisible();
      await expect(page.getByRole("button",{name:"Refresh overview",exact:true})).toBeEnabled();
      if(await page.locator("[data-overview-event]").count())await expect(page.getByTestId("overview-impact-count")).toBeVisible();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const result=await page.evaluate(()=>({readyMs:performance.now(),
        resources:performance.getEntriesByType("resource").filter(r=>/\.(js|css)(\?|$)/.test(r.name)).map(r=>({path:new URL(r.name).pathname,transferBytes:r.transferSize,encodedBytes:r.encodedBodySize,durationMs:r.duration,fetchStartMs:r.fetchStart,responseStartMs:r.responseStart,responseEndMs:r.responseEnd}))}));
      expect(result.resources.filter(r=>/cytoscape|ChartSurfaces|GeoMap|DemoApp|LiveNetworkPage|LiveRiskAnalysisPage/i.test(r.path))).toEqual([]);
      await expect(page.getByLabel("WebSocket CONNECTED")).toBeVisible();
      expect(observations.errors).toEqual([]);
      samples.push({...result,requestPaths:observations.requests,websocketEvents:observations.connections()});
      if(i===0)await page.screenshot({path:testInfo.outputPath("phase4i-overview-ready.png"),animations:"disabled"});
    }finally{await context.close();}
  }
  const report={mode:"actual Overview, cold browser contexts; first usable core panels and selected Event spotlight",environment:await environment(browser),
    summary:stats(samples.map(s=>s.readyMs)),samples};
  await writeFile(testInfo.outputPath("phase4i-actual-overview.json"),JSON.stringify(report,null,2));
  console.log("PHASE4I_OVERVIEW="+JSON.stringify(report.summary));
});


function assertLifecycleGuards(report) {
  for(const key of Object.keys(report.guards))expect(report.growth[key],key+" after warmed route cycles").toBeLessThanOrEqual(report.guards[key]);
}

// Diagnostic only, synthetic fixture only. Do not store a raw heap snapshot:
// output bounded object-type counts and retaining paths, not application data.
async function heapRetainers(cdp) {
  const chunks=[];
  const receive=({chunk})=>chunks.push(chunk);
  cdp.on("HeapProfiler.addHeapSnapshotChunk",receive);
  try {
    await cdp.send("HeapProfiler.takeHeapSnapshot",{reportProgress:false});
    const heap=JSON.parse(chunks.join(""));
    const {node_fields:nf,edge_fields:ef,node_types:nt,edge_types:et}=heap.snapshot.meta;
    const ns=nf.length,es=ef.length,N=heap.nodes.length/ns,ni=Object.fromEntries(nf.map((v,i)=>[v,i])),ei=Object.fromEntries(ef.map((v,i)=>[v,i]));
    const name=i=>heap.strings[heap.nodes[i*ns+ni.name]];
    const nodeType=i=>nt[ni.type][heap.nodes[i*ns+ni.type]];
    const detached=i=>(ni.detachedness!==undefined&&heap.nodes[i*ns+ni.detachedness]===2)||name(i).startsWith("Detached ");
    const names={},candidates=[];
    for(let i=0;i<N;i++){
      if(!detached(i)||!/(HTML|SVG|Document|Text|Element|Node)/.test(name(i)))continue;
      const k=name(i).slice(0,100);names[k]=(names[k]??0)+1;
      if(candidates.length<16&&!candidates.some(x=>name(x)===name(i)))candidates.push(i);
    }
    if(!candidates.length)return {detachedCounts:names,paths:[]};
    const incoming=Array.from({length:N},()=>[]);
    let offset=0;
    for(let from=0;from<N;from++){
      const count=heap.nodes[from*ns+ni.edge_count];
      for(let e=0;e<count;e++,offset+=es){
        const type=et[ei.type][heap.edges[offset+ei.type]];
        if(type==="weak"||type==="shortcut")continue;
        const to=heap.edges[offset+ei.to_node]/ns;
        const raw=heap.edges[offset+ei.name_or_index];
        const key=type==="element"||type==="hidden"?String(raw):(heap.strings[raw]??String(raw));
        incoming[to]?.push({from,type,key:key.slice(0,80)});
      }
    }
    const describe=i=>({name:name(i).slice(0,100),type:nodeType(i),detached:detached(i)});
    function route(target){
      const queue=[target],seen=new Set(queue),parent=new Map();
      for(let k=0;k<queue.length&&k<75000;k++){
        const i=queue[k];
        if(i===0||/^\((GC roots|Global handles|Strong roots|Stack roots|Handle scope)\)$/.test(name(i))){
          const path=[];let current=i;
          for(let hop=0;hop<30;hop++){
            const edge=parent.get(current);
            path.push({...describe(current),...(edge?{edge:edge.type+":"+edge.key}: {})});
            if(!edge)break;current=edge.to;
          }
          return path;
        }
        for(const edge of incoming[i])if(!seen.has(edge.from)){seen.add(edge.from);queue.push(edge.from);parent.set(edge.from,{to:i,type:edge.type,key:edge.key});}
      }
      return [];
    }
    return {detachedCounts:names,paths:candidates.map(i=>({target:describe(i),immediate:incoming[i].slice(0,10).map(x=>({...describe(x.from),edge:x.type+":"+x.key})),rootPath:route(i)}))};
  }catch(error){return {error:String(error)};}
  finally{cdp.off("HeapProfiler.addHeapSnapshotChunk",receive);}
}

test("Phase 4I synthetic memory diagnosis: locator vs direct navigation",async({browser,baseURL},testInfo)=>{
  test.skip(process.env.PHASE4I_MEMORY_DIAGNOSTIC!=="1","Explicit synthetic diagnostic only");
  const graph=fixtureGraph(300),reports=[];
  for(const direct of [false,true]){
    const context=await browser.newContext({baseURL,viewport:{width:1440,height:900},reducedMotion:"reduce"});
    try{
      const page=await context.newPage(),observations=observe(page);
      await intercept(page,graph);
      const report={directNavigation:direct,...await runLifecycle(page,"bench-0",1,graph,observations,false,true,direct)};
      reports.push(report);
      console.log("PHASE4I_MEMORY_DIAG="+JSON.stringify({directNavigation:direct,samples:report.samples,growth:report.growth,guards:report.guards,detachedSummary:report.detachedSummary,heapRetainers:report.heapRetainers}));
    }finally{await context.close();}
  }
  await writeFile(testInfo.outputPath("phase4i-memory-diagnosis.json"),JSON.stringify(reports,null,2));
  // This is diagnostic evidence, not an acceptance gate. The independent
  // normal lifecycle cases retain their original strict regression guards.
});


test("Phase 4I synthetic deferred workspace failure stays inside existing shell",async({page})=>{
  const graph=fixtureGraph(100),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await intercept(page,graph);
  let blocked=0;
  await page.route(/\/assets\/LiveIntelligencePage-[^/]+\.js(?:\?.*)?$/,route=>{blocked++;return route.abort("failed");});
  await page.goto(navUrl("bench-0",1));
  await ready(page,100,200);
  const nav=page.getByRole("navigation",{name:"Primary navigation"});
  await nav.getByRole("button",{name:"Intelligence",exact:true}).click();
  await expect(page.getByRole("alert")).toContainText("Workspace unavailable");
  await expect(nav).toBeVisible();
  await expect(page.getByRole("button",{name:"Reload application"})).toBeVisible();
  expect(blocked).toBeGreaterThan(0);
  await page.evaluate(hash=>{location.hash=hash;},navUrl("bench-0",1).slice(1));
  await ready(page,100,200);
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(errors).toEqual([]);
});


test("Phase 4I synthetic paged dense lists retain every identity and native keyboard selection",async({page})=>{
  const graph=fixtureGraph(300),observations=observe(page);
  await intercept(page,graph);
  await page.goto(navUrl("bench-0",1));
  await ready(page,300,600);
  const instance=await canvas(page).getAttribute("data-renderer-instance");
  const layout=await canvas(page).getAttribute("data-layout-count");
  const nodes=page.getByRole("group",{name:"Structure nodes",exact:true});
  const edges=page.getByRole("group",{name:"Structure relationships",exact:true});
  const nodePager=page.getByLabel("Node list page",{exact:true}),edgePager=page.getByLabel("Relationship list page",{exact:true});
  async function verifyAll(group,pager,attr,ids){
    const seen=[];
    const pages=Math.ceil(ids.length/64);
    await expect(pager.locator("option")).toHaveCount(pages);
    for(let i=0;i<pages;i++){
      await pager.selectOption(String(i));
      const rows=group.locator("button["+attr+"]");
      await expect(rows).toHaveCount(Math.min(64,ids.length-i*64));
      seen.push(...await rows.evaluateAll((els,attribute)=>els.map(el=>el.getAttribute(attribute)),attr));
    }
    expect(seen).toEqual([...ids].sort());
  }
  await verifyAll(nodes,nodePager,"data-structure-node",graph.nodes.map(n=>n.id));
  await verifyAll(edges,edgePager,"data-structure-edge",graph.relationships.map(e=>e.id));
  // Native keyboard activation of a record outside the initial page.
  const lateNodeId="company:bench-299",lateEdgeId="bench-edge-599";
  const nodePage=Math.floor(graph.nodes.map(n=>n.id).sort().indexOf(lateNodeId)/64);
  const edgePage=Math.floor(graph.relationships.map(e=>e.id).sort().indexOf(lateEdgeId)/64);
  await nodePager.selectOption(String(nodePage));
  const lateNode=nodes.locator('[data-structure-node="'+lateNodeId+'"]');
  await lateNode.focus();await expect(lateNode).toBeFocused();await lateNode.press("Enter");
  await expect(lateNode).toHaveAttribute("aria-pressed","true");
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","node:"+lateNodeId);
  await expect(page.locator(".entity-inspector h2")).toBeVisible();
  // Manual paging does not change the canonical selection.
  await nodePager.selectOption("0");
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","node:"+lateNodeId);
  await page.getByRole("button",{name:"Close inspector"}).click();
  await edgePager.selectOption(String(edgePage));
  const lateEdge=edges.locator('[data-structure-edge="'+lateEdgeId+'"]');
  await lateEdge.focus();await expect(lateEdge).toBeFocused();await lateEdge.press("Enter");
  await expect(lateEdge).toHaveAttribute("aria-pressed","true");
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","edge:"+lateEdgeId);
  // A different canonical selection reveals its page, including after manual browsing.
  await page.getByRole("button",{name:"Close inspector"}).click();
  await nodePager.selectOption("0");
  const focus=nodes.locator('[data-structure-node="company:bench-0"]');
  await focus.focus();await focus.press("Enter");
  await expect(focus).toHaveAttribute("aria-pressed","true");
  await expect(canvas(page)).toHaveAttribute("data-selected-renderer-id","node:company:bench-0");
  await expect(canvas(page)).toHaveAttribute("data-renderer-instance",instance);
  await expect(canvas(page)).toHaveAttribute("data-layout-count",layout);
  await expect(canvas(page)).toHaveAttribute("data-graph-nodes","300");
  await expect(canvas(page)).toHaveAttribute("data-graph-edges","600");
  expect(observations.requests.filter(path=>path.startsWith("/companies/bench-0/network"))).toHaveLength(1);
  expect(observations.errors).toEqual([]);
});
