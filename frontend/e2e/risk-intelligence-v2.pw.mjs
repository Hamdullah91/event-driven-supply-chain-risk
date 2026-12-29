import {test,expect} from "@playwright/test";
test("risk analysis fixture lenses and company drilldown",async({page},info)=>{
 await page.goto("/#/experiment/risk-analysis?scenario=h3-controlled");
 await expect(page.getByRole("heading",{name:"Risk Analysis",exact:true})).toBeVisible();
 await page.getByRole("link",{name:"Industry heatmap",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Industry risk matrix"})).toBeVisible();
 await page.screenshot({path:info.outputPath("risk-heatmap.png"),fullPage:true});
 await page.getByRole("link",{name:"Ranking",exact:true}).click();
 await page.getByRole("searchbox",{name:"Search risk ranking"}).fill("NVIDIA");
 await page.getByRole("region",{name:"Risk analytical results"}).getByRole("link",{name:"NVIDIA",exact:true}).click();
 await expect(page.getByRole("complementary",{name:"Risk scope inspector"})).toContainText("NVIDIA");
 await page.screenshot({path:info.outputPath("risk-ranking.png"),fullPage:true});
 await page.getByRole("link",{name:"Company profile",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Companies",exact:true})).toBeVisible();
});
test("intelligence local query evidence and unsupported handling",async({page},info)=>{
 await page.goto("/#/experiment/intelligence?scenario=h3-controlled");
 await page.getByRole("button",{name:"Which companies depend on TSMC?",exact:true}).click();
 await page.getByRole("button",{name:"Ask",exact:true}).click();
 await expect(page.getByRole("article",{name:"Fixture evidence response"})).toContainText("NVIDIA");
 await page.screenshot({path:info.outputPath("intelligence-evidence.png"),fullPage:true});
 await page.getByLabel("Your question").fill("Predict the share price of TSMC");
 await page.getByRole("button",{name:"Ask",exact:true}).click();
 await expect(page.getByRole("article",{name:"Fixture evidence response"})).toContainText("Unsupported scope");
 await page.getByRole("combobox",{name:"Prototype scenario"}).selectOption("empty");
 await expect(page.getByRole("article",{name:"Fixture evidence response"})).toHaveCount(0);
});
