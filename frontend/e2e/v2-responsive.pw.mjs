import {test,expect} from "@playwright/test";
for(const pageName of ["events","network","companies","risk-analysis","intelligence"]){
 for(const [width,height] of [[1440,900],[390,844]]){
  test("V2 "+pageName+" "+width+"x"+height,async({page},info)=>{
   await page.setViewportSize({width,height});
   const errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.goto("/#/experiment/"+pageName+"?scenario=h3-controlled");
   await expect(page.locator(".ov-shell")).toBeVisible();
   await expect(page.getByRole("heading",{level:1})).toBeVisible();
   await page.evaluate(async()=>{await document.fonts.ready;});
   await page.screenshot({path:info.outputPath(pageName+"-"+width+"x"+height+".png"),fullPage:true,animations:"disabled"});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(2);
   expect(errors).toEqual([]);
  });
 }
}
