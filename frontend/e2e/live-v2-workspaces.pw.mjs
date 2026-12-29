import {test,expect} from "@playwright/test";
for(const [path,title] of [["overview","Supply Chain Graph"],["companies","Companies"],["network","Network"],["risk-analysis","Risk Analysis"]]){
 test("live "+path+" route loads without fixture fallback",async({page})=>{
  await page.route("**/api/v1/**",r=>r.fulfill({status:503,contentType:"application/json",body:JSON.stringify({detail:"Unavailable in test"})}));
  await page.route("**/companies?*",r=>r.fulfill({status:503,contentType:"application/json",body:JSON.stringify({detail:"Unavailable in test"})}));
  await page.goto("/#/experiment/live/"+path);
  await expect(page.getByRole("heading",{name:title,exact:true})).toBeVisible();
  await expect(page.getByRole("link",{name:"Fixture preview"})).toBeVisible();
  await expect(page.getByRole("navigation",{name:"Primary navigation"}).getByRole("link")).toHaveCount(6);
  await expect(page.locator(".ov-fixture-select")).toHaveCount(0);
 });
}
