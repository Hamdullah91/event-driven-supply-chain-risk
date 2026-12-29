import { test, expect } from "@playwright/test";

const route = "/#/experiment/overview?scenario=h3-controlled";
const dimensions = [[1920,1080],[1440,900],[1280,720],[1024,768],[768,1024],[390,844]];

for (const [width,height] of dimensions) {
  test(`V2 baseline ${width}x${height}`, async ({page}, info) => {
    await page.setViewportSize({width,height});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(route);
    await expect(page.getByRole("region", {name:"Key supply chain risk metrics"})).toBeVisible();
    await expect(page.getByRole("heading",{name:"Supply Chain Graph",exact:true})).toBeVisible();
    await expect(page.getByRole("region",{name:"Risk distribution"})).toBeVisible();
    await expect(page.getByRole("region",{name:"Risk by industry"})).toBeVisible();
    await expect(page.getByRole("region",{name:"Top risk companies"})).toBeVisible();
    await expect(page.locator(".ov-cy-canvas canvas").first()).toBeAttached();
    await page.evaluate(async () => { await document.fonts.ready; });
    await page.screenshot({path:info.outputPath(`overview-${width}x${height}.png`),fullPage:true,animations:"disabled"});
    const geometry = await page.evaluate(() => ({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth}));
    expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width+2);
    expect(errors).toEqual([]);
  });
}

test("event selection and inspector reset stay in scope", async ({page},info) => {
  await page.goto(route);
  const queue=page.getByRole("complementary",{name:"Recent disruptions"});
  await page.getByRole("button",{name:"Impact DAG",exact:true}).click();
  await expect(page.getByRole("img",{name:"Linear disruption impact DAG from Event through H3"})).toBeVisible();
  await page.getByRole("button",{name:"Brief",exact:true}).click();
  const inspector=page.getByRole("complementary",{name:"Details and evidence"});
  await expect(inspector).toBeVisible();
  await queue.getByRole("button").nth(1).click();
  await expect(inspector).toHaveCount(0);
  await page.getByRole("button",{name:"Brief",exact:true}).click();
  await expect(inspector).toBeVisible();
  await page.screenshot({path:info.outputPath("selected-event-inspector.png"),fullPage:true,animations:"disabled"});
  await page.getByRole("button",{name:"Reset selection",exact:true}).click();
  await expect(inspector).toHaveCount(0);
  expect(new URL(page.url()).hash).not.toContain("targetId=");
  expect(new URL(page.url()).hash).not.toContain("pathId=");
  await page.getByRole("combobox",{name:"Prototype scenario"}).selectOption("empty");
  await expect(queue).toContainText("No events recorded");
  await expect(page.getByRole("button",{name:"Impact DAG",exact:true})).toBeDisabled();
  await page.screenshot({path:info.outputPath("empty-scenario.png"),fullPage:true,animations:"disabled"});
});

test("standalone rejected graph route is not registered",async ({page}) => {
  await page.goto("/#/experiment/graph-overview");
  await expect(page.locator(".ov-shell")).toHaveCount(0);
  await page.goto(route);
  await expect(page.locator(".ov-shell")).toBeVisible();
});
