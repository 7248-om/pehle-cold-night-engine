// The H4 golden path as a browser test. Each test starts its own run with Reset demo.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const SCREENS = ["Overview", "Forecast & cutoffs", "Field plan", "Farmer phone", "Community", "Dispatch", "Dawn report"];
const tab = (page, name) => page.getByRole("navigation", { name: "Screens" })
  .getByRole("button", { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).click();
const time = (page, chip) => page.getByRole("group", { name: "Jump to replay time" }).getByRole("button", { name: chip, exact: true }).click();
const clock = page => page.getByTestId("replay-clock");

async function freshRun(page) {
  await page.goto("/");
  await expect(clock(page)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /Reset demo|Start a new run/ }).first().click();
  await expect(page.getByRole("button", { name: "Reset demo" })).toBeEnabled({ timeout: 30000 });
  await expect(clock(page)).toContainText("14 Jan 2026 · 21:15 IST", { timeout: 30_000 });
  await expect(page.locator("main")).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
}

async function at(page, chip, expected) {
  await time(page, chip);
  await expect(clock(page)).toContainText(expected, { timeout: 30_000 });
  await expect(page.locator("main")).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
}

test("golden path: alert, confirmation, midnight plan, race, night report", async ({ page }) => {
  await freshRun(page);

  // 21:15 · farmer window open, shelter and volunteer waiting
  const decision = name => page.getByRole("article", { name: `${name} decision` });
  await expect(decision("farmer")).toContainText("Open now");
  await expect(decision("shelter")).toContainText("Waiting");
  await expect(decision("volunteer")).toContainText("Waiting");

  // Done on the farmer phone moves the dashboard from 0/8 to 1/8
  await tab(page, "Community");
  await expect(page.locator(".community-summary")).toContainText("0 / 8");
  await tab(page, "Farmer phone");
  await page.locator(".farmer-phone").getByRole("button", { name: /हो गया/ }).first().click();
  await expect(page.locator(".farmer-phone").getByRole("button", { name: /CONFIRMED/ })).toBeDisabled();
  await tab(page, "Community");
  await expect(page.locator(".community-summary")).toContainText("1 / 8");

  // 00:00 · seven flagged, 12 blankets still needed, claims locked
  await at(page, "00:00", "15 Jan 2026 · 00:00 IST");
  await expect(page.locator(".community-summary")).toContainText("7 flagged");
  await tab(page, "Dispatch");
  await expect(page.getByText(/15 of 27 covered.*12 still needed/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Race Isha and Kabir/ })).toBeDisabled();

  // 03:00 · one volunteer wins B1, the other is offered B2 with a reason; Market hall 10 → 5
  await at(page, "03:00", "15 Jan 2026 · 03:00 IST");
  await page.getByRole("button", { name: /Race Isha and Kabir/ }).click();
  const race = page.getByRole("status").filter({ hasText: /reserved B1/ });
  await expect(race).toContainText(/B2 is the next open bundle, going to North fields \(priority 2\)/, { timeout: 15_000 });
  await expect(page.locator('.racer[data-result="won"]')).toContainText("Reserved B1");
  await expect(page.locator('.racer[data-result="lost"]')).toContainText(/Refused.*B2 is the next open bundle/s);
  await expect(page.getByText(/Market hall · P1\s*5 in stock/)).toBeVisible();

  // 05:00 · timeline and night report
  await at(page, "05:00", "15 Jan 2026 · 05:00 IST");
  await tab(page, "Dawn report");
  await expect(page.getByText("The night so far")).toBeVisible();
  await expect(page.getByText("1 of 8 confirmed")).toBeVisible();
  await expect(page.getByText("15 of 27 covered · 12 still needed")).toBeVisible();
  await expect(page.getByText("1 of 3 reserved by a volunteer")).toBeVisible();
});

test("overview shows the night step by step and the cutoff ladder shows who crosses when", async ({ page }) => {
  await freshRun(page);
  const journey = page.getByRole("list").filter({ hasText: "Farmer alerts" });
  await expect(journey).toContainText("8 sent from 21:00 IST");
  await expect(journey).toContainText("0 of 8 confirmed");
  await at(page, "03:00", "15 Jan 2026 · 03:00 IST");
  await tab(page, "Forecast & cutoffs");
  const ladder = page.locator(".ladder");
  await expect(ladder.locator('.ladder-row[data-audience="farmer"]')).toContainText("from the 21:00 IST capture");
  await expect(ladder.locator('.ladder-row[data-audience="shelter"]')).toContainText("from the 00:00 IST capture");
  await expect(ladder.locator('.ladder-row[data-audience="volunteer"]')).toContainText("from the 03:00 IST capture");
  await expect(ladder).toContainText("not frost probabilities");
});

test("story mode moves through beats with the keyboard and never writes", async ({ page }) => {
  await freshRun(page);
  await page.getByRole("button", { name: "Story mode" }).click();
  const rail = page.getByRole("region", { name: "Story mode" });
  await expect(rail).toContainText("1. Who acts first?");
  await expect(page.locator(".story-hit")).toHaveCount(1);
  await page.locator("body").press("ArrowRight");
  await expect(rail).toContainText("2. Sita’s Hindi advisory");
  await expect(page.getByRole("button", { name: /^Farmer phone/ })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".farmer-phone").getByRole("button", { name: /हो गया/ })).toBeEnabled();
  await rail.getByRole("button", { name: "8. Dawn" }).click();
  await expect(clock(page)).toContainText("15 Jan 2026 · 05:00 IST", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: /^Dawn report/ })).toHaveAttribute("aria-current", "page");
  await rail.getByRole("button", { name: "Exit story" }).click();
  await expect(rail).toHaveCount(0);
});

test("Done works on a phone-sized screen without sideways scrolling @phone", async ({ page }) => {
  await freshRun(page);
  await tab(page, "Farmer phone");
  const done = page.locator(".farmer-phone").getByRole("button", { name: /हो गया/ }).first();
  await done.click();
  await tab(page, "Community");
  await expect(page.locator(".community-summary")).toContainText("1 / 8");
  const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(width).toBeLessThanOrEqual(0);
});

test("every screen fits without sideways scrolling @phone @tablet", async ({ page }) => {
  await freshRun(page);
  await at(page, "03:00", "15 Jan 2026 · 03:00 IST");
  for (const name of SCREENS) {
    await tab(page, name);
    await expect(page.getByRole("button", { name: new RegExp(`^${name.replace("&", "\\&")}`) })).toHaveAttribute("aria-current", "page");
    const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(width, name).toBeLessThanOrEqual(0);
  }
});

for (const name of SCREENS) {
  test(`no serious accessibility violations: ${name}`, async ({ page }) => {
    await freshRun(page);
    await at(page, "03:00", "15 Jan 2026 · 03:00 IST");
    await tab(page, name);
    await page.waitForTimeout(500);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const serious = results.violations.filter(v => ["serious", "critical"].includes(v.impact));
    expect(serious.map(v => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  });
}

test("hosted farmer alert decodes the recorded Hindi clip", async ({ page }) => {
  test.skip(!process.env.PEHLE_SITE_URL, "Requires the hosted Polly pack");
  await freshRun(page);
  await tab(page, "Farmer phone");
  const audio = page.locator(".farmer-phone audio");
  await expect(audio).toHaveAttribute("src", /^\/pehle-voice\/polly-.*\.mp3$/);
  await audio.evaluate(el => { el.muted = true; el.load(); });
  await expect.poll(() => audio.evaluate(el => el.duration)).toBeGreaterThan(5);
  await audio.evaluate(el => el.play());
  await expect.poll(() => audio.evaluate(el => el.currentTime)).toBeGreaterThan(0.2);
});

test("field plan follows the replay and limits @phone", async ({page}, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({width:360,height:800});
  await freshRun(page);
  await tab(page,"Field plan");
  const panel = page.locator('[data-story-focus="fields"]');
  await expect(panel).toContainText("3 of 3 models");
  await time(page,"00:00");
  await expect(panel).toContainText("4 of 4 models");
  await expect(panel).toContainText("6 h");
  await panel.getByText("+1 crew h").click();
  await expect(panel).toContainText("4 of 7 crew hours");
  await panel.getByLabel("Conservative margin").check();
  await expect(panel).toContainText("7 h");
  await panel.getByText("Show as table").click();
  await expect(panel.getByRole("table")).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
  await time(page,"03:00");
  await expect(panel).toContainText("Start time has passed");
  await time(page,"21:00");
  await expect(clock(page)).toContainText("21:00 IST");
  await page.getByRole("button", {name:"Earlier replay time"}).click();
  await expect(panel).toContainText("No forecast yet");
});

test("field plan retries a network failure and offers reset for a lost run", async ({page}) => {
  await freshRun(page);
  const panel = page.locator('[data-story-focus="fields"]');
  const planRoute = "**/field-plan?*";
  await page.route(planRoute, route => route.abort());
  await tab(page,"Field plan");
  const retry = panel.getByRole("button",{name:"Retry plan"});
  await expect(retry).toBeVisible({timeout:15000});
  await page.unroute(planRoute);
  await retry.click();
  await expect(panel).toContainText("3 of 3 models");
  await page.route("**/field-plan?*", route => route.fulfill({
    status:410, json:{error:{code:"REPLAY_EXPIRED"}}
  }));
  await panel.getByLabel("Conservative margin").check();
  await expect(panel.getByRole("button",{name:"Start a new run"})).toBeVisible();
  await tab(page,"Overview");
  await expect(panel).toHaveCount(0);
});
