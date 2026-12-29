import { test, expect } from "@playwright/test";
test("Events preview keeps fixture identity across Overview navigation", async ({page},info)=>{
  await page.goto("/#/experiment/overview?scenario=h3-controlled");
  await page.getByRole("navigation",{name:"Primary navigation"}).getByRole("link",{name:"Events",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Events",exact:true})).toBeVisible();
  const feed=page.getByRole("region",{name:"Disruption feed"});
  await expect(feed.getByRole("link")).toHaveCount(6);
  await page.getByRole("searchbox",{name:"Search loaded events"}).fill("CATL");
  await expect(feed.getByRole("link")).toHaveCount(1);
  await feed.getByRole("link").click();
  await expect(page.getByRole("region",{name:"Selected event details"})).toContainText("fx-evt-002");
  await page.getByRole("button",{name:"Clear",exact:true}).click();
  await page.screenshot({path:info.outputPath("events-desktop.png"),fullPage:true});
  await page.getByRole("link",{name:"Inspect in Overview"}).click();
  await expect(page).toHaveURL(/eventId=fx-evt-002/);
  await page.goto("/#/experiment/events?scenario=empty");
  await expect(feed).toContainText("No events recorded");
  await page.goto("/#/experiment/events?scenario=h3-controlled&eventId=not-found");
  await expect(page.getByRole("region",{name:"Selected event details"})).toContainText("Requested event is unavailable");
});
test("Events mobile visual capture",async ({page},info)=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto("/#/experiment/events?scenario=h3-controlled");
  await expect(page.getByRole("heading",{name:"Events",exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath("events-mobile.png"),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
});
