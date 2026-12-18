// Browser test of the simplified farmer-first golden path + WCAG accessibility.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PRIMARY_TABS = ["Today", "My field", "Message", "More"];
const OFFICIAL_CARDS = [
  { name: "Weather & danger levels", heading: /Weather & danger levels/ },
  { name: "Village list", heading: /Village list/ },
  { name: "Send help", heading: /Send help/ },
  { name: "Morning report", heading: /Morning report/ },
];

const clock = page => page.getByTestId("replay-clock");

async function openDemoDrawer(page) {
  const trigger = page.getByRole("button", { name: /Demo|डेमो/ });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") {
    await trigger.click();
  }
}

async function tab(page, name) {
  await page.getByRole("navigation", { name: "Screens" })
    .getByRole("button", { name: new RegExp(name, "i") }).click();
}

async function openOfficial(page, cardName) {
  await tab(page, "More");
  await page.getByRole("button", { name: new RegExp(cardName, "i") }).click();
}

async function time(page, chip) {
  await openDemoDrawer(page);
  await page.locator(`#demo-drawer [data-tick="${chip}"]`).click();
}

async function freshRun(page, lang = "en") {
  await page.goto(lang === "hi" ? "/" : "/?lang=en");
  await expect(clock(page)).toBeVisible({ timeout: 30_000 });
  await openDemoDrawer(page);
  await page.getByRole("button", { name: /Reset demo|Start a new run/ }).first().click();
  await expect(page.getByRole("button", { name: "Reset demo" })).toBeEnabled({ timeout: 30_000 });
  await expect(clock(page)).toContainText("9:15 PM", { timeout: 30_000 });
  await expect(page.locator("main")).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
  await page.getByRole("button", { name: /Demo|डेमो/ }).click();
}

async function at(page, chip, expected) {
  await time(page, chip);
  await expect(clock(page)).toContainText(expected, { timeout: 30_000 });
  await expect(page.locator("main")).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
}

test("golden path: danger banner, Hindi message Done, midnight help plan, race, morning report", async ({ page }) => {
  await freshRun(page);

  // 9:15 PM · danger banner visible, farmer open, shelter & helpers waiting
  await expect(page.locator(".danger-banner")).toContainText(/Be ready|ध्यान रखें/);
  const decision = name => page.getByRole("article", { name: `${name} decision` });
  await expect(decision("farmer")).toContainText("Open now");
  await expect(decision("shelter")).toContainText("Waiting");
  await expect(decision("volunteer")).toContainText("Waiting");

  // Done on the farmer phone moves Village list from 0/8 to 1/8
  await openOfficial(page, "Village list");
  await expect(page.locator(".community-summary")).toContainText("0 / 8");
  await tab(page, "Message");
  await page.locator(".farmer-phone").getByRole("button", { name: /Done/i }).first().click();
  await expect(page.locator(".farmer-phone").getByRole("button", { name: /Confirmed/i })).toBeDisabled();
  await openOfficial(page, "Village list");
  await expect(page.locator(".community-summary")).toContainText("1 / 8");

  // 12:00 AM · seven flagged, 12 blankets still needed, claims locked
  await at(page, "00:00", "12:00 AM");
  await expect(page.locator(".community-summary")).toContainText("7 flagged");
  await openOfficial(page, "Send help");
  await expect(page.getByText(/15 of 27 covered.*12 still needed/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Race Isha and Kabir/ })).toBeDisabled();

  // 3:00 AM · one volunteer wins B1, the other is offered B2
  await at(page, "03:00", "3:00 AM");
  await page.getByRole("button", { name: /Race Isha and Kabir/ }).click();
  const race = page.getByRole("status").filter({ hasText: /reserved B1/ });
  await expect(race).toContainText(/B2 is the next open bundle, going to North fields \(priority 2\)/, { timeout: 15_000 });
  await expect(page.locator('.racer[data-result="won"]')).toContainText("Reserved B1");
  await expect(page.locator('.racer[data-result="lost"]')).toContainText(/Refused.*B2 is the next open bundle/s);

  // 5:00 AM · morning report
  await at(page, "05:00", "5:00 AM");
  await openOfficial(page, "Morning report");
  await expect(page.getByText("The night so far")).toBeVisible();
  await expect(page.getByText("1 of 8 confirmed")).toBeVisible();
  await expect(page.getByText("15 of 27 covered · 12 still needed")).toBeVisible();
  await expect(page.getByText("1 of 3 reserved by a volunteer")).toBeVisible();
});

test("weather & danger levels ladder shows three distinct crossings", async ({ page }) => {
  await freshRun(page);
  await at(page, "03:00", "3:00 AM");
  await openOfficial(page, "Weather & danger levels");
  const ladder = page.locator(".ladder");
  await expect(ladder.locator('.ladder-row[data-audience="farmer"]')).toContainText("from the 21:00 IST capture");
  await expect(ladder.locator('.ladder-row[data-audience="shelter"]')).toContainText("from the 00:00 IST capture");
  await expect(ladder.locator('.ladder-row[data-audience="volunteer"]')).toContainText("from the 03:00 IST capture");
});

test("story mode moves through beats with the keyboard and never writes", async ({ page }) => {
  await freshRun(page);
  await openDemoDrawer(page);
  await page.getByRole("button", { name: "Story mode" }).click();
  const rail = page.getByRole("region", { name: "Story mode" });
  await expect(rail).toContainText("1. Who acts first?");
  await page.locator("body").press("ArrowRight");
  await expect(rail).toContainText("2. Sita’s Hindi advisory");
  await expect(page.getByRole("navigation", { name: "Screens" }).getByRole("button", { name: /Message/ })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".farmer-phone").getByRole("button", { name: /Done/i })).toBeEnabled();
  await rail.getByRole("button", { name: "8. Dawn" }).click();
  await expect(clock(page)).toContainText("5:00 AM", { timeout: 30_000 });
  await rail.getByRole("button", { name: "Exit story" }).click();
  await expect(rail).toHaveCount(0);
});

test("Done works on a 360px phone screen without sideways scrolling @phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page, "hi");
  await expect(page.locator(".danger-banner")).toContainText("ध्यान रखें");
  await tab(page, "संदेश");
  const done = page.locator(".farmer-phone").getByRole("button", { name: /हो गया/ }).first();
  await expect(done).toBeVisible();
  const box = await done.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(56);
  await done.click();
  await expect(page.locator(".farmer-phone").getByRole("button", { name: /पुष्टि दर्ज/ })).toBeDisabled({ timeout: 30_000 });
  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: "English" }).click();
  await expect(page.locator(".danger-banner")).toContainText("Be ready");
  await openOfficial(page, "Village list");
  await expect(page.locator(".community-summary")).toContainText("1 / 8");
  const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(width).toBeLessThanOrEqual(0);
});

test("language toggle switches cleanly between Hindi and English modes", async ({ page }) => {
  await freshRun(page, "hi");
  await expect(page.getByRole("heading", { name: "आज रात क्या करना है?" })).toBeVisible();
  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "What to do tonight" })).toBeVisible();
  await tab(page, "My field");
  await expect(page.locator(".field-hero")).toContainText("Cover potato tonight");
  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: /हिन्दी/ }).click();
  await expect(page.locator(".field-hero")).toContainText("आज रात आलू ढकें");
});

test("all 4 primary tabs and official screens fit without sideways scrolling @phone @tablet", async ({ page }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page);
  await at(page, "03:00", "3:00 AM");
  for (const name of PRIMARY_TABS) {
    await tab(page, name);
    const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(width, name).toBeLessThanOrEqual(0);
  }
  for (const card of OFFICIAL_CARDS) {
    await openOfficial(page, card.name);
    await expect(page.getByRole("heading", { name: card.heading })).toBeVisible();
    const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(width, card.name).toBeLessThanOrEqual(0);
  }
});

test("field plan shows plain outcome first and keeps Details collapsible @phone", async ({ page }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page);
  await tab(page, "My field");
  const panel = page.locator('[data-story-focus="fields"]');
  await expect(panel.locator(".field-hero")).toContainText(/Cover potato tonight/);
  await panel.locator("summary", { hasText: /Details/ }).click();
  await expect(panel).toContainText("3 of 3 models");
  await time(page, "00:00");
  await expect(panel).toContainText("4 of 4 models");
  await panel.getByText("+1 crew h").click();
  await expect(panel).toContainText("4 of 7 crew hours");
  await panel.getByLabel(/Play safe/).check();
  await expect(panel).toContainText("7 h");
  await panel.getByText("Show as table").click();
  await expect(panel.getByRole("table")).toBeVisible();
});

for (const name of PRIMARY_TABS) {
  test(`no serious accessibility violations: ${name}`, async ({ page }) => {
    await freshRun(page);
    await at(page, "03:00", "3:00 AM");
    await tab(page, name);
    await page.waitForTimeout(400);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const serious = results.violations.filter(v => ["serious", "critical"].includes(v.impact));
    expect(serious.map(v => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  });
}

for (const card of OFFICIAL_CARDS) {
  test(`no serious accessibility violations: ${card.name}`, async ({ page }) => {
    await freshRun(page);
    await at(page, "03:00", "3:00 AM");
    await openOfficial(page, card.name);
    await page.waitForTimeout(400);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const serious = results.violations.filter(v => ["serious", "critical"].includes(v.impact));
    expect(serious.map(v => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  });
}
