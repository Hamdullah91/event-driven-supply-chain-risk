import {test,expect} from "@playwright/test";
test("live events never substitute fixtures after API failure",async({page})=>{
  await page.route("**/api/v1/events?*",route=>route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({detail:"Unavailable for test"})}));
  await page.goto("/#/experiment/live/events");
  const feed=page.getByRole("region",{name:"Live disruption feed"});
  await expect(feed.getByRole("alert")).toContainText("No fixture data is substituted.",{timeout:30000});
  await expect(feed.getByRole("link")).toHaveCount(0);
  await page.getByRole("button",{name:"Health"}).click();
  await page.getByRole("link",{name:"Fixture preview"}).click();
  await expect(page).toHaveURL(/#\/experiment\/events/);
});
test("live intelligence sends question and does not fabricate failed answer",async({page})=>{
  let question;
  await page.route("**/api/v1/agent/query",route=>{question=route.request().postDataJSON().question;return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({detail:"Agent unavailable"})});});
  await page.goto("/#/experiment/live/intelligence");
  await page.getByRole("textbox",{name:"Your question"}).fill("Which companies depend on TSMC?");
  await page.getByRole("button",{name:"Ask",exact:true}).click();
  await expect(page.getByRole("region",{name:"Live intelligence workspace"}).getByRole("alert")).toContainText("No fixture data is substituted.");
  expect(question).toBe("Which companies depend on TSMC?");
  await expect(page.getByRole("article",{name:"Live evidence response"})).toHaveCount(0);
});
