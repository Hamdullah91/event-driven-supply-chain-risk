import {test,expect} from "@playwright/test";
import {writeFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
const api=process.env.PHASE4_BACKEND_URL||"http://127.0.0.1:8000";
const route="/#/risk-analysis?lens=geography";
const marker=(page,id)=>page.locator("[data-city-marker="+JSON.stringify(id)+"]");
const row=(page,id)=>page.locator("[data-facility-id="+JSON.stringify(id)+"]");
const event=(page,id)=>page.locator("[data-geo-event-id="+JSON.stringify(id)+"]");
const uniq=values=>[...new Set(values)].sort();
async function get(request,path){const res=await request.get(api+path);expect(res.ok(),path+" HTTP "+res.status()).toBeTruthy();return res.json();}
test("Phase 4E actual research geography: independent graph audit, offline map, precise coverage and canonical navigation",async({page,request},testInfo)=>{
  const health=await get(request,"/api/v1/health/detailed");
  expect(health.services.neo4j.status).toBe("healthy");expect(health.services.event_poller.status).toBe("disabled");
  const audit=JSON.parse(execFileSync("python",["-m","scripts.audit_phase4e_geography"],{cwd:resolve(".."),encoding:"utf8",timeout:60000}).trim());
  const start=performance.now(),data=await get(request,"/api/v1/geography"),readMs=performance.now()-start;
  expect(data.counts).toEqual(audit.counts);
  expect(data.coordinate_precision).toBe("CITY_CONTEXT_ONLY");
  expect(data.geographic_risk_aggregation).toBe("UNAVAILABLE");
  const nodes=data.nodes,links=data.links;
  const by=(kind,id)=>nodes.find(n=>n.kind===kind&&n.id===id);
  const out=(kind,id,type)=>links.filter(e=>e.source_kind===kind&&e.source_id===id&&e.type===type);
  const city=id=>by("Location",id);
  const sourced=n=>n?.coordinate_status==="CITY_SOURCE_BACKED";
  const verified=v=>typeof v==="string"&&v.trim().toLowerCase()==="verified";
  for(const l of audit.locations){
    const actual=city(l.id);expect(actual).toBeTruthy();
    expect(sourced(actual)).toBe(l.source_backed);
    expect(actual.latitude).toBe(l.latitude);expect(actual.longitude).toBe(l.longitude);
  }
  const facilities=nodes.filter(n=>n.kind==="Facility").map(f=>{
    const locationLinks=out("Facility",f.id,"LOCATED_IN");
    const locations=uniq(locationLinks.filter(e=>e.target_kind==="Location").map(e=>e.target_id));
    const directCountries=uniq(locationLinks.filter(e=>e.target_kind==="Country").map(e=>e.target_id));
    const countries=uniq([...directCountries,...locations.flatMap(id=>out("Location",id,"LOCATED_IN").map(e=>e.target_id))]);
    const operators=uniq(links.filter(e=>e.type==="OPERATES"&&e.target_id===f.id&&e.target_kind==="Facility").map(e=>e.source_id));
    const industry=uniq(operators.flatMap(id=>out("Company",id,"OPERATES_IN").map(e=>e.target_id)));
    const mappable=verified(f.verification_status)?uniq(locationLinks.filter(e=>e.target_kind==="Location"&&verified(e.verification_status)&&sourced(city(e.target_id))).map(e=>e.target_id)):[];
    const direct=audit.facilities.find(r=>r.id===f.id);
    expect(direct).toBeTruthy();expect(operators).toEqual(uniq(direct.operators));expect(locations).toEqual(uniq(direct.locations));expect(directCountries).toEqual(uniq(direct.direct_countries));
    return {id:f.id,name:f.name,operators,locations,countries,industry,mappable};
  });
  const events=nodes.filter(n=>n.kind==="Event").map(e=>{
    const sites=out("Event",e.id,"OCCURS_AT"),affected=out("Event",e.id,"AFFECTS");
    const direct=audit.events.find(r=>r.id===e.id);expect(direct).toBeTruthy();
    expect(uniq(sites.map(s=>s.target_id))).toEqual(uniq(direct.sites));expect(uniq(affected.map(s=>s.target_id))).toEqual(uniq(direct.affected));
    const mapped=uniq(sites.flatMap(s=>s.target_kind==="Facility"?facilities.find(f=>f.id===s.target_id)?.mappable??[]:s.target_kind==="Location"&&sourced(city(s.target_id))?[s.target_id]:[]));
    return {id:e.id,sites,affected,mapped};
  });
  const mappedFacilities=facilities.filter(f=>f.mappable.length),mappedCities=uniq(mappedFacilities.flatMap(f=>f.mappable));
  const allCities=uniq([...mappedCities,...events.flatMap(e=>e.mapped)]);
  expect(mappedFacilities.length,"Existing source-backed verified city association required for live map acceptance").toBeGreaterThan(0);
  const errors=[],external=[],geoRequests=[],screenshots=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",req=>{const u=new URL(req.url());if(u.protocol.startsWith("http")&&!["127.0.0.1","localhost"].includes(u.hostname))external.push(req.url());if(u.pathname==="/api/v1/geography")geoRequests.push(req.url());});
  const capture=async(name,fullPage=true)=>{await page.screenshot({path:testInfo.outputPath(name+".png"),fullPage,animations:"disabled"});screenshots.push(name+".png");};
  await page.goto(route);
  await expect(page.getByTestId("geo-map")).toBeVisible();
  const initialGeoRequests=geoRequests.length;
  expect(initialGeoRequests).toBeGreaterThanOrEqual(1);expect(initialGeoRequests).toBeLessThanOrEqual(2);
  const coverage=page.getByTestId("geo-coverage");
  await expect(coverage).toContainText(mappedFacilities.length+"/"+facilities.length);
  await expect(coverage).toContainText(audit.locations.filter(l=>l.source_backed).length+"/"+audit.counts.Location);
  await expect(coverage).toContainText(uniq(facilities.flatMap(f=>f.operators)).length+"/"+audit.counts.Company);
  await expect(coverage).toContainText(events.filter(e=>e.sites.length).length+"/"+audit.counts.Event);
  await expect(page.getByRole("table",{name:"Facility geographic context"}).locator("tbody tr")).toHaveCount(facilities.length);
  await expect(page.getByRole("table",{name:"Location coordinate coverage"}).locator("tbody tr")).toHaveCount(audit.counts.Location);
  await expect(page.getByRole("table",{name:"Event occurrence geography"}).locator("tbody tr")).toHaveCount(events.length);
  await expect(page.locator("[data-city-marker]")).toHaveCount(allCities.length);
  for(const id of allCities){
    const n=city(id),f=mappedFacilities.filter(f=>f.mappable.includes(id)),e=events.filter(e=>e.mapped.includes(id));
    await expect(marker(page,id)).toHaveAttribute("aria-label",n.name+": "+f.length+" facilities, "+e.length+" Event associations");
    await expect(marker(page,id)).toHaveAttribute("transform","translate("+((n.longitude+180)*2)+" "+((90-n.latitude)*2)+") scale(1)");
  }
  for(const f of facilities){
    await expect(row(page,f.id)).toContainText(f.name);
    await expect(row(page,f.id)).toContainText(f.mappable.length?"Source-backed city context":"Not mappable");
  }
  for(const e of events){
    if(!e.sites.length)await expect(event(page,e.id)).toContainText("Occurrence location not returned");
    for(const s of e.sites)await expect(event(page,e.id)).toContainText(s.target_id);
  }
  await capture("geography-world");
  // Prefer a shared city and a facility with actual operator links.
  const selectedCity=mappedCities.find(id=>mappedFacilities.filter(f=>f.mappable.includes(id)).length>1)??mappedCities[0];
  const selectedFacility=mappedFacilities.find(f=>f.mappable.includes(selectedCity)&&f.operators.length)??mappedFacilities.find(f=>f.mappable.includes(selectedCity));
  expect(selectedFacility.operators.length).toBeGreaterThan(0);
  await marker(page,selectedCity).focus();await page.keyboard.press("Enter");
  await expect(page.getByLabel("Selected city context")).toContainText(selectedCity);
  await page.getByRole("button",{name:"Zoom to selected city"}).click();
  await expect(page.getByTestId("geo-zoom")).toHaveText("6.0×");
  await capture("geography-zoom");
  await page.getByLabel("Selected city context").getByRole("button",{name:"Inspect "+selectedFacility.name,exact:true}).click();
  const inspector=page.locator(".entity-inspector");
  await expect(inspector).toContainText(selectedFacility.id);
  await expect(inspector.getByLabel("Facility geographic context")).toContainText(selectedCity);
  await expect(inspector).toContainText("Precise facility coordinates unavailable");
  await inspector.getByText("Location association evidence",{exact:true}).click();
  const evidence=links.find(e=>e.type==="LOCATED_IN"&&e.source_kind==="Facility"&&e.source_id===selectedFacility.id&&e.target_id===selectedCity);
  await expect(inspector).toContainText(evidence.id);
  const operator=selectedFacility.operators[0],operatorName=by("Company",operator).name;
  const network=await get(request,"/companies/"+encodeURIComponent(operator)+"/network?depth=2");
  expect(network.relationships.some(e=>e.id===evidence.id)).toBe(true);
  await expect(inspector.getByRole("link",{name:"Open Company · "+operatorName,exact:true})).toHaveAttribute("href","#/companies/"+encodeURIComponent(operator));
  await capture("geography-facility-inspector");
  await inspector.getByRole("link",{name:"Open Company · "+operatorName,exact:true}).click();
  await expect(page).toHaveURL(new RegExp("#/companies/"+encodeURIComponent(operator)));
  await expect(inspector).toHaveCount(0);
  await page.goBack();await expect(page.getByTestId("geo-map")).toBeVisible();await expect(inspector).toHaveCount(0);
  await page.getByRole("combobox",{name:"Geography company"}).selectOption("id:"+operator);
  const matching=facilities.filter(f=>f.operators.includes(operator));
  await expect(page.getByTestId("geo-filter-count")).toContainText(matching.length+" / "+facilities.length);
  const c=selectedFacility.countries[0],i=selectedFacility.industry[0];
  if(c)await page.getByRole("combobox",{name:"Geography country"}).selectOption("id:"+c);
  if(i)await page.getByRole("combobox",{name:"Geography industry"}).selectOption("id:"+i);
  await expect(page.getByTestId("geo-filter-count")).toContainText(matching.filter(f=>(!c||f.countries.includes(c))&&(!i||f.industry.includes(i))).length+" / "+facilities.length);
  await capture("geography-filtered");
  await row(page,selectedFacility.id).getByRole("button",{name:"Inspect facility"}).click();
  const noFacility=nodes.find(n=>n.kind==="Company"&&!facilities.some(f=>f.operators.includes(n.id)));
  if(noFacility){
    await page.getByRole("combobox",{name:"Geography company"}).selectOption("id:"+noFacility.id);
    await expect(inspector).toHaveCount(0);await expect(page.getByText("No facilities match the current filters. No other operator is substituted.")).toBeVisible();
    await page.getByRole("checkbox",{name:"Show global Event occurrence markers"}).uncheck();
    await expect(page.locator("[data-city-marker]")).toHaveCount(0);await capture("geography-empty-filter");
  }
  await page.getByRole("button",{name:"Clear geographic filters"}).click();
  if(!(await page.getByRole("checkbox",{name:"Show global Event occurrence markers"}).isChecked()))await page.getByRole("checkbox",{name:"Show global Event occurrence markers"}).check();
  await page.getByRole("button",{name:"Reset map"}).click();
  await row(page,selectedFacility.id).getByRole("button",{name:"Inspect facility"}).click();
  await page.setViewportSize({width:1024,height:768});
  await page.getByTestId("geo-map").scrollIntoViewIfNeeded();
  await capture("geography-narrow",false);
  await page.getByRole("button",{name:"NETWORK",exact:true}).click();
  await expect(inspector).toHaveCount(0);await expect(page.getByTestId("geo-map")).toHaveCount(0);
  await page.getByRole("button",{name:"GEOGRAPHY",exact:true}).click();await expect(page.getByTestId("geo-map")).toBeVisible();
  // No third-party map requests; stale cache may refresh after 60 seconds,
  // so count only requests before explicit navigation/refresh as observations.
  expect(external).toEqual([]);expect(errors).toEqual([]);
  const after=await get(request,"/api/v1/geography");expect(after).toEqual(data);
  const report={mode:process.env.PHASE4C_ISOLATED==="1"?"Hosted isolated synthetic geography; read-only audit":"LIVE research geography; read-only",browser:page.context().browser()?.version(),readMs,counts:data.counts,coordinatePrecision:data.coordinate_precision,coverage:{mappableFacilities:mappedFacilities.length,mappableCities:mappedCities.length,sourceBackedLocations:audit.locations.filter(l=>l.source_backed).length,companiesWithFacilities:uniq(facilities.flatMap(f=>f.operators)).length,eventsWithOccurrence:events.filter(e=>e.sites.length).length,eventsWithMappedOccurrence:events.filter(e=>e.mapped.length).length},selected:{city:selectedCity,facility:selectedFacility.id,operator},audit,data,geoRequests,external,errors,screenshots};
  await writeFile(testInfo.outputPath("phase4e-live-evidence.json"),JSON.stringify(report,null,2));
  console.log(JSON.stringify({...report,audit:undefined,data:undefined},null,2));
});
