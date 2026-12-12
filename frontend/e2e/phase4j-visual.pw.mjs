import {test,expect} from "@playwright/test";
import {writeFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
const api=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000";
const baseline=process.env.PHASE4J_BASELINE==="1",demo=process.env.PHASE4J_DEMO==="1";
const dimensions=[[1920,1080],[1440,900],[1280,720],[1024,768],[768,1024],[390,844]];
const attr=(key,value)=>"["+key+"="+JSON.stringify(value)+"]";
async function get(request,path){const r=await request.get(api+path);expect(r.ok(),path).toBeTruthy();return r.json();}
async function scope(request){
  const health=await get(request,"/api/v1/health/detailed");
  expect(health.services.neo4j.status).toBe("healthy");
  expect(health.services.event_poller.status).toBe("disabled");
  const [directory,events,ranking]=await Promise.all([get(request,"/companies?limit=100&offset=0"),get(request,"/api/v1/events?limit=100&offset=0"),get(request,"/api/v1/risk/ranking?max_hops=3&limit=100")]);
  const company=ranking.rows.find(r=>r.contributing_event_count>0)??ranking.rows[0];
  const event=events.events.find(e=>e.severity==="unknown")??events.events[0];
  const linked=events.events.find(e=>e.severity!=="unknown")??event;
  expect(company).toBeTruthy();expect(event).toBeTruthy();
  return {company,directory,events,event,linked};
}
const enc=encodeURIComponent;
async function graphReady(page,testid){await expect(page.getByTestId(testid)).toHaveAttribute("data-graph-ready","true");}
async function settle(page){await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});}
async function inspectGeometry(page) {
  return page.evaluate(()=>{
    const viewport=document.documentElement.clientWidth;
    const workspace=document.querySelector(".workspace-content");
    const main=document.querySelector(".app-main");
    const rect=workspace.getBoundingClientRect();
    const overflow=[];
    const nodes=workspace.querySelectorAll("*");
    for(const el of nodes){
      if(!(el instanceof HTMLElement)||!el.getClientRects().length||el.closest("svg,canvas"))continue;
      if(el.closest(".companies-table-wrapper,.analytics-table-scroll,.geo-table-scroll,.structure-list-content,.network-focus-results,.global-search-results"))continue;
      const r=el.getBoundingClientRect();
      if(r.width&&r.right>rect.right+3&&overflow.length<20)overflow.push({tag:el.tagName,cls:el.className,right:Math.round(r.right),limit:Math.round(rect.right),text:el.textContent?.trim().slice(0,45)});
    }
    return {viewport,documentWidth:document.documentElement.scrollWidth,mainWidth:main.clientWidth,mainScrollWidth:main.scrollWidth,workspaceWidth:workspace.clientWidth,workspaceScrollWidth:workspace.scrollWidth,overflow};
  });
}
// Inspect opaque/composited CSS colors for text runs. Gradients, canvas,
// SVG, images, blended/opacity effects are not certified by this algorithm.
async function textAudit(page){
  return page.evaluate(()=>{
    const parse=value=>{
      if(value==="transparent")return [0,0,0,0];
      const match=value.match(/^rgba?\((.+)\)$/);
      if(match){const n=match[1].match(/[\d.]+/g)?.map(Number);if(n?.length>=3)return [n[0],n[1],n[2],n[3]??1];}
      const srgb=value.match(/^color\(srgb (.+)\)$/);
      if(srgb){const n=srgb[1].match(/[\d.]+/g)?.map(Number);if(n?.length>=3)return [n[0]*255,n[1]*255,n[2]*255,n[3]??1];}
      return null;
    };
    const blend=(a,b)=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3])).concat(1);
    const luminance=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const ratio=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
    let checked=0,skipped=0;const low=[],seen=new Set();
    for(const e of document.querySelectorAll(".app-shell *")){
      if(!(e instanceof HTMLElement)||!e.getClientRects().length||e.closest("[disabled],[aria-disabled=true],[inert],svg,canvas,option,script,style,.live-skip-link"))continue;
      const txt=[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).filter(Boolean).join(" ");
      if(!txt)continue;
      const style=getComputedStyle(e);
      if(style.visibility!=="visible"||style.display==="none")continue;
      const fg=parse(style.color);if(!fg){skipped++;continue;}
      const chain=[];let unsupported=false;
      for(let p=e;p;p=p.parentElement){
        const st=getComputedStyle(p);
        if(Number(st.opacity)!==1||st.backgroundImage!=="none"){unsupported=true;break;}
        const c=parse(st.backgroundColor);if(!c){unsupported=true;break;}
        chain.push(c);if(c[3]===1)break;
      }
      if(unsupported){skipped++;continue;}
      const bg=chain.reverse().reduce((a,c)=>blend(c,a),[11,15,20,1]),ink=blend(fg,bg);
      const size=parseFloat(style.fontSize),large=size>=24||(size>=18.66&&Number(style.fontWeight)>=700);
      const contrast=ratio(ink,bg),threshold=large?3:4.5;checked++;
      const key=[style.color,bg.map(v=>Math.round(v)).join(","),large,e.className].join("|");
      if(contrast+.0001<threshold&&!seen.has(key)){seen.add(key);low.push({text:txt.slice(0,65),className:String(e.className).slice(0,100),color:style.color,background:bg.slice(0,3).map(Math.round),ratio:Number(contrast.toFixed(2)),threshold});}
    }
    return {checked,skipped,low};
  });
}
async function axAudit(page){
  const cdp=await page.context().newCDPSession(page);
  try{
    const {nodes}=await cdp.send("Accessibility.getFullAXTree");
    const roles=new Set(["button","link","textbox","searchbox","combobox","checkbox","switch","radio","slider","spinbutton"]);
    const controls=nodes.filter(n=>!n.ignored&&roles.has(n.role?.value));
    const unnamed=controls.filter(n=>!String(n.name?.value??"").trim()).map(n=>({role:n.role?.value,node:n.backendDOMNodeId}));
    return {controls:controls.length,unnamed};
  }finally{await cdp.detach();}
}
async function capture(page,testInfo,id,rows,strict=true){
  await settle(page);
  const geometry=await inspectGeometry(page);
  const contrast=await textAudit(page);
  const accessibility=await axAudit(page);
  const row={id,geometry,contrast,accessibility};rows.push(row);
  await page.screenshot({path:testInfo.outputPath(id+".png"),animations:"disabled"});
  console.log("PHASE4J_SURFACE="+JSON.stringify(row));
  if(!baseline&&strict){
    expect(geometry.documentWidth,id+" document width").toBeLessThanOrEqual(geometry.viewport+3);
    expect(geometry.mainScrollWidth,id+" main overflow").toBeLessThanOrEqual(geometry.mainWidth+3);
    expect(geometry.workspaceScrollWidth,id+" workspace overflow").toBeLessThanOrEqual(geometry.workspaceWidth+3);
    expect(accessibility.unnamed,id+" unnamed accessible controls").toEqual([]);
    expect(geometry.overflow,id+" unintended descendant overflow").toEqual([]);
    expect(contrast.low,id+" measured text contrast").toEqual([]);
  }
}
for(const [width,height] of dimensions){
  test("Phase 4J live visual matrix "+width+"x"+height,async({page,request},testInfo)=>{
    test.skip(demo||baseline&&![1440,390].includes(width),"Different audit mode");
    await page.setViewportSize({width,height});
    const data=await scope(request),id=enc(data.company.company_id),eid=enc(data.event.event_id);
    const rows=[],errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    const prefix=width+"x"+height+"-";
    const routes=[
      ["overview","/overview",async()=>{await expect(page.getByTestId("overview-ranking")).toBeVisible();await expect(page.getByRole("button",{name:"Refresh overview",exact:true})).toBeEnabled();await expect(page.getByTestId("overview-impact-count")).toBeVisible();}],
      ["events","/events/"+eid,async()=>{await expect(page.getByRole("region",{name:"Event classification metadata"})).toContainText(data.event.severity.toUpperCase());await expect(page.getByRole("region",{name:"Graph occurrence and propagation"})).toBeVisible();}],
      ["companies","/companies",async()=>{await expect(page.locator(".companies-table tbody tr").first()).toBeVisible();}],
      ["profile","/companies/"+id,async()=>{await expect(page.locator(".company-risk-summary")).toBeVisible();await expect(page.getByRole("heading",{name:"Event-derived risk history"})).toBeVisible();}],
      ["structure","/network?mode=structure&focusType=Company&focusId="+id+"&depth=3",async()=>{await graphReady(page,"structure-canvas");}],
      ["impact","/network?mode=impact&focusType=Company&focusId="+id+"&maxHops=3",async()=>{await graphReady(page,"impact-canvas");}],
      ["risk","/risk-analysis?companyId="+id+"&maxHops=3",async()=>{await expect(page.getByTestId("ranking-coverage")).toBeVisible();await expect(page.locator(".live-risk-primary")).toBeVisible();}],
      ["geography","/risk-analysis?lens=geography",async()=>{await expect(page.getByTestId("geo-coverage")).toBeVisible();await expect(page.getByTestId("geo-map")).toBeVisible();}],
      ["heatmap","/risk-analysis?lens=heatmap",async()=>{await expect(page.getByTestId("ranking-coverage")).toBeVisible();}],
      ["intelligence","/intelligence",async()=>{await page.route("**/api/v1/agent/query",route=>route.fulfill({json:{answer:"Controlled visual-only response. No provider inference.",evidence_status:"PARTIAL",affected_entities:[data.company.company_name??data.company.company_id],dependency_paths:[],hop_counts:[],event_refs:[data.event.event_id],path_ids:[],warnings:["Controlled presentation fixture"],provenance:[]}}));await page.getByLabel("Ask Intelligence").fill("Controlled visual audit question");await page.getByRole("button",{name:"Ask",exact:true}).click();await expect(page.getByText("Controlled visual-only response. No provider inference.",{exact:true})).toBeVisible();await page.unroute("**/api/v1/agent/query");}]
    ];
    try{
      for(const [name,path,ready] of routes){
        await page.goto("/#"+path);
        await ready();
        await page.evaluate(()=>window.scrollTo(0,0));
        await capture(page,testInfo,prefix+name,rows);
        if(name==="events"&&[1440,390].includes(width)){
          const linked=await get(request,"/api/v1/events/"+enc(data.linked.event_id));
          await page.goto("/#/events/"+enc(linked.event_id));
          await expect(page.getByRole("region",{name:"Event classification metadata"})).toBeVisible();
          const links=page.getByTestId("typed-event-links");
          await expect(links).toBeVisible();await links.scrollIntoViewIfNeeded();
          await capture(page,testInfo,prefix+"event-associations",rows);
        }
        if(name==="structure"){
          const canvas=page.getByTestId("structure-canvas"),instance=await canvas.getAttribute("data-renderer-instance"),layouts=await canvas.getAttribute("data-layout-count");
          const first=page.getByRole("group",{name:"Structure nodes",exact:true}).locator("button").first();
          await first.click();await expect(page.locator(".entity-inspector h2")).toBeVisible();
          await capture(page,testInfo,prefix+"structure-inspector",rows);
          if(!baseline){
            if(width<=760)await expect(page.getByRole("dialog")).toBeVisible();
            else {
              const bounds=await page.locator(".entity-inspector").boundingBox(),work=await page.locator(".workspace-content").boundingBox();
              expect(bounds.x).toBeGreaterThanOrEqual(work.x+work.width-3);
            }
          }
          await page.getByRole("button",{name:"Close inspector"}).click();
          await expect(canvas).toHaveAttribute("data-renderer-instance",instance);
          await expect(canvas).toHaveAttribute("data-layout-count",layouts);
        }
      }
      expect(errors).toEqual([]);
    }finally{
      await writeFile(testInfo.outputPath("phase4j-matrix.json"),JSON.stringify({head:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),mode:baseline?"baseline":"candidate",width,height,browser:page.context().browser().version(),data:"real API/Neo4j; controlled Agent UI response",rows,errors},null,2));
    }
  });
}
test("Phase 4J keyboard navigation, focus return, modal drawer and graph identity",async({page,request},testInfo)=>{
  test.skip(baseline||demo,"Candidate-only behavior");
  const data=await scope(request),company=data.directory.companies.find(c=>c.company_id===data.company.company_id);
  const search=page.getByLabel("Global entity search");
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/#/overview");
  await expect(page.getByTestId("overview-ranking")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link",{name:"Skip to workspace"})).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#live-workspace")).toBeFocused();
  await page.setViewportSize({width:390,height:844});
  await search.focus();await search.fill(company.name);
  const result=page.getByLabel("Global search results").getByRole("button").filter({hasText:company.company_id}).first();
  await expect(result).toBeVisible();
  // Traverse actual keyboard tab order, not a fabricated combobox pattern.
  let found=false;
  for(let i=0;i<30;i++){await page.keyboard.press("Tab");if(await result.evaluate(el=>el===document.activeElement)){found=true;break;}}
  expect(found).toBeTruthy();await page.keyboard.press("Enter");
  const drawer=page.getByRole("dialog"),close=drawer.getByRole("button",{name:"Close inspector"});
  await expect(drawer).toContainText(company.company_id);
  await expect(close).toBeFocused();
  await expect(page.locator("#live-workspace")).toHaveAttribute("inert","");
  await page.keyboard.press("Shift+Tab");
  expect(await drawer.evaluate(el=>el.contains(document.activeElement))).toBeTruthy();
  await page.keyboard.press("Tab");await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);await expect(search).toBeFocused();
  await search.fill("zzzz-phase4j-no-result");await expect(page.getByRole("status").filter({hasText:"No matching live entities"})).toBeVisible();
  await search.press("Escape");await expect(page.getByLabel("Global search results")).toHaveCount(0);
  await page.goto("/#/network?mode=structure&focusType=Company&focusId="+enc(company.company_id)+"&depth=3");
  const canvas=page.getByTestId("structure-canvas");await graphReady(page,"structure-canvas");
  const before=await canvas.getAttribute("data-renderer-instance");
  const layouts=await canvas.getAttribute("data-layout-count");
  const node=page.getByRole("group",{name:"Structure nodes",exact:true}).locator("button").first();
  await node.focus();await node.press("Enter");
  await expect(drawer).toBeVisible();await expect(close).toBeFocused();
  await page.keyboard.press("Escape");await expect(node).toBeFocused();
  await expect(canvas).toHaveAttribute("data-renderer-instance",before);
  await expect(canvas).toHaveAttribute("data-layout-count",layouts);
  await page.setViewportSize({width:1024,height:768});
  await node.focus();await node.press("Enter");await expect(page.locator(".entity-inspector")).toBeVisible();
  await expect(drawer).toHaveCount(0);
  await page.keyboard.press("Escape");await expect(node).toBeFocused();
  expect(await node.evaluate(el=>getComputedStyle(el).outlineStyle)).not.toBe("none");
  await expect(canvas).toHaveAttribute("data-layout-count",layouts);
  expect(errors).toEqual([]);
  await writeFile(testInfo.outputPath("phase4j-keyboard.json"),JSON.stringify({passed:true,errors,checks:["skip link","global search native keyboard order","empty and Escape","phone modal focus containment/return","desktop nonmodal graph keyboard selection and no reset","visible focus"]},null,2));
});

test("Phase 4J geographic keyboard controls, long identity, error and reduced motion",async({page,request},testInfo)=>{
  test.skip(baseline||demo,"Candidate-only behavior");
  const data=await scope(request),id=enc(data.company.company_id),rows=[],errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/#/risk-analysis?lens=geography");
  const map=page.getByTestId("geo-map");await expect(map).toBeVisible();
  const marker=map.locator("[data-city-marker]").first();await expect(marker).toBeVisible();
  await marker.focus();await marker.press("Enter");await expect(marker).toHaveAttribute("aria-pressed","true");
  const zoom=map.getByRole("button",{name:"Zoom in",exact:true});await zoom.focus();await zoom.press("Enter");
  await expect(map.getByTestId("geo-zoom")).toHaveText("1.5×");
  const motion=await zoom.evaluate(el=>({reduced:matchMedia("(prefers-reduced-motion: reduce)").matches,durations:getComputedStyle(el).transitionDuration.split(",").map(v=>parseFloat(v))}));
  expect(motion.reduced).toBeTruthy();expect(motion.durations.every(v=>v<=.00001)).toBeTruthy();
  await capture(page,testInfo,"390x844-geography-keyboard",rows);
  const actual=await get(request,"/companies/"+id);
  const longName="Visual identity test "+"LongCanonicalName".repeat(7);
  await page.route("**/companies/"+id,r=>r.fulfill({json:{...actual,name:longName,legal_name:longName}}));
  await page.goto("/#/companies/"+id);
  await expect(page.getByRole("heading",{name:longName,exact:true})).toBeVisible();
  await expect(page.locator(".company-risk-summary")).toBeVisible();
  await capture(page,testInfo,"390x844-long-company-identity",rows);
  await page.unroute("**/companies/"+id);
  await page.route("**/api/v1/risk/ranking?*",r=>r.fulfill({status:503,json:{detail:"Controlled visual audit ranking failure"}}));
  await page.goto("/#/overview");
  await expect(page.getByRole("alert").filter({hasText:"Ranking unavailable:"})).toBeVisible();
  await expect(page.locator("[data-overview-event]").first()).toBeVisible();
  await capture(page,testInfo,"390x844-overview-ranking-error",rows);
  await page.unroute("**/api/v1/risk/ranking?*");
  expect(errors).toEqual([]);
  await writeFile(testInfo.outputPath("phase4j-adverse.json"),JSON.stringify({passed:true,controlledPresentationOnly:["long identity","ranking HTTP 503"],motion,rows,errors},null,2));
});

test("Phase 4J explicit demo remains separate",async({page},testInfo)=>{
  test.skip(!demo,"Explicit demo production build only");
  const errors=[],liveRequests=[],sockets=[];page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>{if(["fetch","xhr"].includes(r.resourceType()))liveRequests.push(r.url());});
  page.on("websocket",s=>sockets.push(s.url()));
  await page.goto("/");
  const nav=page.getByRole("navigation",{name:"Primary navigation"});
  await expect(page.getByLabel("Global entity search development fixture")).toBeVisible();
  await expect(page.locator(".live-product-shell")).toHaveCount(0);
  for(const label of ["Overview","Events","Network","Companies","Risk Analysis","Intelligence"]){
    await nav.getByRole("button",{name:label,exact:true}).click();
    await expect(nav.getByRole("button",{name:label,exact:true})).toHaveAttribute("aria-current","page");
    await settle(page);
    await page.screenshot({path:testInfo.outputPath("demo-"+label.replaceAll(" ","-")+".png"),animations:"disabled"});
  }
  expect(errors).toEqual([]);expect(liveRequests).toEqual([]);expect(sockets).toEqual([]);
  await writeFile(testInfo.outputPath("phase4j-demo.json"),JSON.stringify({passed:true,errors,liveRequests,sockets},null,2));
});
