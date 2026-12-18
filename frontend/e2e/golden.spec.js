// The H4 golden path as a browser test. Each test starts its own run with Reset demo.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const tab = (page, name) => page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
const time = (page, chip) => page.getByRole("group", { name: "Jump to replay time" }).getByRole("button", { name: chip, exact: true }).click();
const clock = page => page.getByText(/^Local Time:/).locator("xpath=..");

async function freshRun(page) {
  await page.goto("/");
  await expect(clock(page)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /Reset demo|Start a new run/ }).first().click();
  await expect(page.getByRole("button", { name: "Reset demo" })).toBeEnabled({ timeout: 30000 });
  await expect(clock(page)).toContainText("14 Jan 2026 · 21:15 IST", { timeout: 30_000 });
}

async function at(page, chip, expected) {
  await time(page, chip);
  await expect(clock(page)).toContainText(expected, { timeout: 30_000 });
}

test("golden path: alert, confirmation, midnight plan, race, night report", async ({ page }) => {
  await freshRun(page);

  // 21:15 · farmer window open, shelter and volunteer waiting
  await expect(page.getByText("Farmer · Window open")).toBeVisible();
  await expect(page.getByText("Volunteer · Waiting")).toBeVisible();

  // Done on the farmer phone moves the dashboard from 0/8 to 1/8
  await tab(page, "Community Dashboard");
  await expect(page.getByText("0 / 8", { exact: false }).first()).toBeVisible();
  await tab(page, "Farmer Phone");
  await page.locator(".farmer-phone").getByRole("button", { name: /हो गया/ }).first().click();
  await tab(page, "Community Dashboard");
  await expect(page.locator(".community-summary")).toContainText("1 / 8");

  // 00:00 · seven flagged, 12 blankets still needed, claims locked
  await tab(page, "Cost-Loss Screen");
  await at(page, "00:00", "15 Jan 2026 · 00:00 IST");
  await tab(page, "Community Dashboard");
  await expect(page.locator(".community-summary")).toContainText("7 flagged");
  await tab(page, "Shelter & Volunteer Dispatch");
  await expect(page.getByText(/15 of 27 covered.*12 still needed/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Race Isha and Kabir/ })).toBeDisabled();

  // 03:00 · one volunteer wins B1, the other is offered B2 with a reason; Market hall 10 → 5
  await at(page, "03:00", "15 Jan 2026 · 03:00 IST");
  await page.getByRole("button", { name: /Race Isha and Kabir/ }).click();
  const race = page.getByRole("status").filter({ hasText: /reserved B1/ });
  await expect(race).toContainText(/B2 is the next open bundle, going to North fields \(priority 2\)/, { timeout: 15_000 });
  await expect(page.getByText(/Market hall · P1\s*5 in stock/)).toBeVisible();

  // 05:00 · timeline and night report
  await tab(page, "Cost-Loss Screen");
  await at(page, "05:00", "15 Jan 2026 · 05:00 IST");
  await expect(page.getByText("The night so far")).toBeVisible();
  await expect(page.getByText("1 of 8 confirmed")).toBeVisible();
  await expect(page.getByText("15 of 27 covered · 12 still needed")).toBeVisible();
  await expect(page.getByText("1 of 3 reserved by a volunteer")).toBeVisible();
});

test("Done works on a phone-sized screen without sideways scrolling @phone", async ({ page }) => {
  await freshRun(page);
  await tab(page, "Farmer Phone");
  const done = page.locator(".farmer-phone").getByRole("button", { name: /हो गया/ }).first();
  await done.click();
  await tab(page, "Community Dashboard");
  await expect(page.locator(".community-summary")).toContainText("1 / 8");
  const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(width).toBeLessThanOrEqual(0);
});

for (const name of ["Cost-Loss Screen", "Farmer Phone", "Community Dashboard", "Shelter & Volunteer Dispatch"]) {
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
  await tab(page, "Farmer Phone");
  const audio = page.locator(".farmer-phone audio");
  await expect(audio).toHaveAttribute("src", /^\/pehle-voice\/polly-.*\.mp3$/);
  await audio.evaluate(el => { el.muted = true; el.load(); });
  await expect.poll(() => audio.evaluate(el => el.duration)).toBeGreaterThan(5);
  await audio.evaluate(el => el.play());
  await expect.poll(() => audio.evaluate(el => el.currentTime)).toBeGreaterThan(0.2);
});
