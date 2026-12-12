import {test,expect} from "@playwright/test";
import {execFileSync} from "node:child_process";
import {writeFile} from "node:fs/promises";
import {resolve} from "node:path";
const api=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000";
test("actual graph evidence contract, reverse path highlight and typed Event associations",async({page,request},testInfo)=>{
  const evidence=JSON.parse(execFileSync("python",["-m","scripts.audit_phase4h_contracts"],{cwd:resolve(".."),encoding:"utf8",timeout:120000,maxBuffer:4*1024*1024}).trim());
  const answer=evidence.answer;
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  const get=async path=>{const r=await request.get(api+path);expect(r.ok(),path+" "+r.status()).toBeTruthy();return r.json();};
  // Replay the actual in-process API response in the browser. No claim of provider inference.
  await page.route("**/api/v1/agent/query",r=>r.fulfill({json:answer}));
  await page.goto("/#/intelligence");
  await page.getByLabel("Ask Intelligence").fill("Controlled exact dependency contract");
  await page.getByRole("button",{name:"Ask",exact:true}).click();
  const path=answer.canonical_paths[0];
  await expect(page.getByRole("button",{name:"Highlight exact path "+path.path_id})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("agent-canonical-path.png"),animations:"disabled"});
  await page.getByRole("button",{name:"Highlight exact path "+path.path_id}).click();
  await expect(page.getByTestId("agent-path-status")).toContainText("Exact requested Agent path matched");
  const canvas=page.getByTestId("structure-canvas");
  await expect(canvas).toHaveAttribute("data-graph-ready","true");
  await expect(canvas).toHaveAttribute("data-emphasis-count",String(path.nodes.length+path.edges.length));
  const network=await get("/companies/"+encodeURIComponent(evidence.focus)+"/network?depth=1");
  for(const edge of path.edges){const actual=network.relationships.find(r=>r.id===edge.id);expect(actual).toMatchObject({source:edge.source,target:edge.target,relationship_type:edge.type});}
  await page.screenshot({path:testInfo.outputPath("agent-exact-structure.png"),animations:"disabled"});
  await page.getByLabel("Relationship type").selectOption("LOCATED_IN");
  await expect(page.getByTestId("agent-path-status")).toContainText("no substitute highlighted");
  await page.getByRole("button",{name:"Clear Filters"}).click();
  await expect(page.getByTestId("agent-path-status")).toContainText("Exact requested Agent path matched");
  const bad=new URL(page.url()),hash=new URL(bad.hash.slice(1),"http://local");
  const requested=JSON.parse(hash.searchParams.get("agentPath"));requested.edges[0]+="missing";
  hash.searchParams.set("agentPath",JSON.stringify(requested));bad.hash=hash.pathname+hash.search;
  await page.goto(bad.href);
  await expect(page.getByTestId("agent-path-status")).toContainText("no substitute highlighted");
  await expect(page.getByTestId("structure-canvas")).toHaveAttribute("data-emphasis-count","0");
  await page.getByRole("button",{name:"Clear Agent path"}).click();
  await expect(page.getByTestId("agent-path-status")).toHaveCount(0);
  for(const [id,links] of Object.entries(evidence.event_links)){
    const event=await get("/api/v1/events/"+encodeURIComponent(id));
    expect(event.graph_associations).toEqual(links);
  }
  const linked=Object.entries(evidence.event_links).find(([,links])=>links.some(l=>l.linkage==="OCCURS_AT"))??Object.entries(evidence.event_links).find(([,links])=>links.length);
  if(linked){
    await page.goto("/#/events/"+encodeURIComponent(linked[0]));
    const panel=page.getByTestId("typed-event-links");
    await expect(panel).toContainText("Occurrence context");
    for(const link of linked[1])await expect(panel).toContainText(link.entity.id);
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({path:testInfo.outputPath("event-typed-links.png"),animations:"disabled"});
  }
  expect(errors).toEqual([]);
  await writeFile(testInfo.outputPath("phase4h-evidence.json"),JSON.stringify({...evidence,errors},null,2));
  console.log("PHASE4H_AUDIT="+JSON.stringify({mode:evidence.mode,audit:evidence.audit,paths:answer.canonical_paths.length,errors}));
});
