import {test,expect} from "@playwright/test";
test("network impact and company profile preserve scenario identity",async({page},info)=>{
 await page.goto("/#/experiment/network?scenario=h3-controlled&mode=impact&eventId=fx-evt-001");
 await expect(page.getByRole("region",{name:"Impact propagation"})).toBeVisible();
 await page.getByRole("region",{name:"Impact propagation"}).getByRole("link",{name:/NVIDIA/}).click();
 await expect(page.getByRole("complementary",{name:"Network evidence inspector"})).toContainText("NVIDIA");
 await page.screenshot({path:info.outputPath("network-impact.png"),fullPage:true});
 await page.getByRole("link",{name:"Company profile"}).click();
 await expect(page.getByRole("complementary",{name:"Company profile"})).toContainText("NVIDIA");
 await page.screenshot({path:info.outputPath("companies.png"),fullPage:true});
 await page.getByRole("link",{name:"Open network"}).click();
 await expect(page.getByRole("region",{name:"Network structure"})).toBeVisible();
 await page.screenshot({path:info.outputPath("network-structure.png"),fullPage:true});
});
test("empty and missing fixture identities remain explicit",async({page})=>{
 await page.goto("/#/experiment/network?scenario=empty&mode=impact&eventId=fx-evt-001");
 await expect(page.getByRole("region",{name:"Impact propagation"})).toContainText("Impact evidence unavailable");
 await page.goto("/#/experiment/companies?scenario=empty&companyId=cmp-nvidia");
 await expect(page.getByRole("complementary",{name:"Company profile"})).toContainText("Requested company is unavailable");
});
