// Browser test of the simplified farmer-first golden path + WCAG accessibility.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PRIMARY_TABS = ["Message", "My field", "Today", "More"];
const OFFICIAL_CARDS = [
  { name: "Farmer phones", heading: /Farmer message/ },
  { name: "Weather & danger levels", heading: /Weather & danger levels/ },
  { name: "Village list", heading: /Village list/ },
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

// These tests start many nights. Refuse to run against a server that messages a real phone.
test.beforeAll(async ({ request }) => {
  const status = await (await request.get("/local/status")).json();
  if (status.sends_messages) throw new Error("WhatsApp is on. Stop the demo server, then run the tests again.");
});

async function freshRun(page, lang = "en") {
  await page.goto(lang === "hi" ? "/" : "/?lang=en");
  await page.getByRole("button", { name: /Sign in as Sita|सीता के रूप में/ }).click();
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

test("golden path: danger banner, Hindi message Done, midnight follow-up, morning report", async ({ page }) => {
  await freshRun(page);

  // 9:15 PM · danger banner visible, farmer open
  await tab(page, "Today");
  await expect(page.locator(".danger-banner")).toContainText(/Be ready|ध्यान रखें/);
  const decision = name => page.getByRole("article", { name: `${name} decision` });
  await expect(decision("farmer")).toContainText("Open now");

  // Done on the farmer phone moves Village list from 0/8 to 1/8
  await openOfficial(page, "Village list");
  await expect(page.locator("#confirmations")).toContainText("0 of 8");
  await openOfficial(page, "Farmer phones");
  await page.locator(".farmer-phone").getByRole("button", { name: /Done/i }).first().click();
  await expect(page.locator(".farmer-phone").getByRole("button", { name: /Confirmed/i })).toBeDisabled();
  await openOfficial(page, "Village list");
  await expect(page.locator("#confirmations")).toContainText("1 of 8");

  // 12:00 AM · seven flagged for a call
  await at(page, "00:00", "12:00 AM");
  await expect(page.locator("#confirmations")).toContainText(/Flagged for a call\s*7/i);

  // 5:00 AM · morning report
  await at(page, "05:00", "5:00 AM");
  await openOfficial(page, "Morning report");
  await expect(page.getByText("The night so far")).toBeVisible();
  await expect(page.getByText("1 of 8 confirmed")).toBeVisible();
});

test("stage 1: the alert arrives, is opened once, and earlier times show history @phone", async ({ page }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page, "hi");
  const card = page.locator(".alert-card");
  await expect(card).toHaveAttribute("data-phase", "new");
  await expect(card).toContainText("आलू और सरसों");
  await card.getByRole("button", { name: "संदेश खोलें" }).click();
  await expect(card).toHaveAttribute("data-phase", "open");
  await expect(card).toContainText("रात ग्यारह बजे से पहले");
  await expect(card).toContainText("15 मिनट पुराना");
  const draft = async name => new URL(await card.getByRole("link", { name }).getAttribute("href"));
  const wa = await draft("WhatsApp");
  expect(wa.origin).toBe("https://wa.me");
  expect(wa.searchParams.get("text")).toContain("अभ्यास");
  const mail = await draft("ईमेल");
  expect(mail.protocol).toBe("mailto:");
  expect(mail.searchParams.get("body")).toBe(wa.searchParams.get("text"));
  await expect(card).toContainText("नकली डेटा");
  await expect(card).toContainText("सीमा: डेमो मान");
  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: "English" }).click();
  await expect(card).toContainText("You opened this at 9:15 PM");
  expect((await draft("Email")).searchParams.get("subject")).toContain("Demo");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // Opening stops the 10 PM reminder, survives a reload, and a newer forecast adds no second alert.
  await at(page, "00:00", "12:00 AM");
  await page.reload();
  await expect(card).toContainText("You opened this at 9:15 PM", { timeout: 30_000 });
  await expect(card).not.toContainText("Reminded");

  // An earlier time shows what had happened by then, and cannot be changed.
  await at(page, "21:00", "9:00 PM");
  await expect(card).toHaveAttribute("data-phase", "new");
  await expect(card.getByRole("button", { name: "Open message" })).toBeDisabled();
  await at(page, "00:00", "12:00 AM");
  await card.getByRole("button", { name: /See what to do/ }).click();
  await expect(page.getByRole("button", { name: "Make my plan" })).toBeVisible();
});

test("demo sign-in comes first and sign out returns to it", async ({ page }) => {
  await page.goto("/?lang=en");
  await expect(page.getByRole("heading", { name: "Sign in to Pehle" })).toBeVisible();
  await expect(page.getByText("Simulated data").or(page.getByText(/simulated data/))).toBeVisible();
  await page.getByRole("button", { name: "Sign in as Sita" }).click();
  await expect(clock(page)).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(clock(page)).toBeVisible({ timeout: 30_000 });
  await tab(page, "More");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in to Pehle" })).toBeVisible();
});

test("the alert screen follows a WhatsApp message until it is accepted", async ({ page }) => {
  let reads = 0;
  await page.route("**/farms/farm-F07/night?*", async route => {
    const response = await route.fetch();
    const status = ++reads > 2 ? "accepted" : "sending";
    await route.fulfill({ response, json: { ...await response.json(),
      message: { channel: "whatsapp", status, reason: null, pending: status === "sending" } } });
  });
  await page.goto("/?lang=en");
  await page.getByRole("button", { name: "Sign in as Sita" }).click();
  await expect(page.locator(".alert-card")).toContainText("WhatsApp accepted the message.", { timeout: 30_000 });
});

test("an unopened alert shows its 10 PM reminder", async ({ page }) => {
  await freshRun(page);
  await at(page, "22:00", "10:00 PM");
  await expect(page.locator(".alert-card")).toContainText("Reminded · 10:00 PM");
});

test("weather & danger levels ladder shows when the farmer alert started", async ({ page }) => {
  await freshRun(page);
  await at(page, "03:00", "3:00 AM");
  await openOfficial(page, "Weather & danger levels");
  const ladder = page.locator(".ladder");
  await expect(ladder.locator('.ladder-row[data-audience="farmer"]')).toContainText("from the 21:00 IST capture");
});

test("the alarm comparison shows each field's deadline and how midnight moved it @phone", async ({ page }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page);
  await openOfficial(page, "Weather & danger levels");
  const compare = page.getByTestId("alarm-compare");
  const row = crop => compare.locator("tbody tr", { hasText: crop });
  await expect(row("Potato")).toContainText("finish by 2:00 AM");
  await expect(row("Wheat")).toContainText("No frost work needed");
  await expect(compare).toContainText("Mustard danger level: demo placeholder");
  await expect(compare).not.toContainText("1:00 AM to");
  await at(page, "00:00", "12:00 AM");
  await expect(compare).toContainText("moved the potato deadline from 2:00 AM to 1:00 AM");
  await at(page, "05:00", "5:00 AM");
  await openOfficial(page, "Morning report");
  await expect(row("Potato")).toContainText("finish by 1:00 AM");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("story mode moves through beats with the keyboard and never writes", async ({ page }) => {
  await freshRun(page);
  await openDemoDrawer(page);
  await page.getByRole("button", { name: "Story mode" }).click();
  const rail = page.getByRole("region", { name: "Story mode" });
  await expect(rail).toContainText("1/9 · One farm, one pump");
  await page.locator("body").press("ArrowRight");
  await expect(rail).toContainText("2/9 · Is there frost risk tonight?");
  await page.locator("body").press("ArrowRight");
  await expect(rail).toContainText("3/9 · Sita’s Hindi advisory");
  await expect(page.getByRole("navigation", { name: "Screens" }).getByRole("button", { name: /More/ })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".farmer-phone").getByRole("button", { name: /Done/i })).toBeEnabled();
  await rail.getByRole("button", { name: "8. Dawn report" }).click();
  await expect(clock(page)).toContainText("5:00 AM", { timeout: 30_000 });
  await rail.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(rail).toHaveCount(0);
});

test("Done works on a 360px phone screen without sideways scrolling @phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page, "hi");
  await tab(page, "और");
  await page.getByRole("button", { name: /किसानों के फ़ोन/ }).click();
  const done = page.locator(".farmer-phone").getByRole("button", { name: /हो गया/ }).first();
  await expect(done).toBeVisible();
  const box = await done.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(56);
  await done.click();
  await expect(page.locator(".farmer-phone").getByRole("button", { name: /पुष्टि दर्ज/ })).toBeDisabled({ timeout: 30_000 });
  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: "English" }).click();
  await openOfficial(page, "Village list");
  await expect(page.locator("#confirmations")).toContainText("1 of 8");
  const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(width).toBeLessThanOrEqual(0);
});

test("language toggle switches cleanly between Hindi and English modes", async ({ page }) => {
  await freshRun(page, "hi");
  await tab(page, "आज");
  await expect(page.getByRole("heading", { name: "आज रात क्या करना है?" })).toBeVisible();
  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "What to do tonight" })).toBeVisible();
  await tab(page, "My field");
  await expect(page.locator(".fp-card").first()).toContainText("Cover the crop");
  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: /हिन्दी/ }).click();
  await expect(page.locator(".fp-card").first()).toContainText("फसल ढकें");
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

test("field plan gives one answer per field and follows the resources @phone", async ({ page }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page);
  await tab(page, "My field");
  const panel = page.locator('[data-story-focus="fields"]');
  const potato = panel.locator(".fp-card").first();
  await expect(potato).toContainText("Cover the crop");
  await expect(potato).not.toContainText("Run the pump");
  await panel.locator("summary", { hasText: /See the numbers/ }).click();
  await expect(panel).toContainText("3 of 3 models");
  await time(page, "00:00");
  await expect(panel).toContainText("4 of 4 models");
  await panel.getByRole("button", { name: /More: Work hours/ }).click();
  await expect(panel).toContainText("4 of 7 hours");
  for (let n = 4; n <= 6; n++) {
    await panel.getByRole("button", { name: /More: Pump hours/ }).click();
    await expect(panel).toContainText(`of ${n} hours`);
  }
  await expect(panel).toContainText("a plan for 2 of 2 fields");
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

test("saved work survives reload and morning completion @phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page);
  const click = name => page.getByRole("button", { name }).click();
  await click("Open message");
  await click(/See what to do/);
  await click("Make my plan");
  const work = page.locator(".farm-work");
  await expect(work).toContainText("0 of 1 done");
  await page.reload();
  await tab(page, "My field");
  await expect(work).toContainText("0 of 1 done");
  await at(page, "00:00", "12:00 AM");
  await expect(work).toContainText("The forecast changed");
  await expect(page.getByTestId("plan-changed")).toContainText("Run the pump");
  await click("Keep my plan");
  await expect(work).toContainText("You kept your plan");
  await click("See the new advice");
  await expect(page.getByTestId("plan-changed")).toBeVisible();
  await at(page, "08:00", "8:00 AM");
  await expect(work).toContainText("Check your fields");
  await work.getByRole("button", { name: "Done: Potato" }).click();
  await expect(work).toContainText("✓");
  await work.getByRole("group", { name: "Potato · Field A" }).getByRole("radio", { name: "I see a change" }).check();
  await click("Save what I saw");
  await expect(work).toContainText("Saved at 8:00 AM");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("saved schedule plays offline and syncs a completion on reconnect", async ({page, context}) => {
  test.skip(!process.env.PEHLE_OFFLINE_TEST, "Production build with a service worker");
  await freshRun(page);
  const click = name => page.getByRole("button", {name}).click();
  await click("Open message");
  await click(/See what to do/);
  await click("Make my plan");
  await expect(page.locator(".farm-work")).toContainText("0 of 1 done");
  await expect(page.locator('[data-offline="ready"]')).toBeVisible({timeout:30000});
  await expect.poll(() => page.evaluate(async () => {
    const audio = document.querySelector(".farm-work audio");
    const worker = navigator.serviceWorker.controller;
    return worker?.state === "activated" && !!audio && !!await caches.match("/") && !!await caches.match(audio.src);
  }), { timeout: 30000 }).toBe(true);
  await context.setOffline(true);
  await expect(page.getByText("Offline schedule")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Offline schedule")).toBeVisible();
  await page.locator("audio").evaluate(el => el.play());
  await click("Record offline");
  await expect(page.getByText("Waiting to sync")).toBeVisible();
  await context.setOffline(false);
  await expect(clock(page)).toBeVisible({timeout:30000});
  await tab(page, "My field");
  await expect(page.locator(".farm-work")).toContainText("✓");
});

test("the night scene plays, shows frost per field and compares both plans at midnight @phone", async ({ page }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page);
  const click = name => page.getByRole("button", { name }).click();
  await click("Open message");
  await click(/See what to do/);
  await click("Make my plan");
  await expect(page.locator(".farm-work")).toContainText("0 of 1 done");
  const scene = page.locator(".night-scene");
  const field = crop => scene.locator("li", { hasText: crop });
  await expect(page.getByTestId("scene-clock")).toHaveText("9:15 PM");
  await expect(scene).toContainText("Simulated data");
  await expect(scene).toContainText("Mustard danger level: demo placeholder");
  await scene.getByRole("button", { name: "Play the night" }).click();
  await expect(page.getByTestId("scene-clock")).toHaveText("5:00 AM", { timeout: 40_000 });
  await expect(page.getByTestId("scene-caption")).toContainText("The forecast ends here");
  await expect(field("Potato")).toContainText("Frost danger");
  await expect(field("Potato")).toContainText("Plan: covered");
  await expect(field("Wheat")).not.toContainText("Frost danger");
  await at(page, "00:00", "12:00 AM");
  await expect(scene).toContainText("needs 4 work hours. Only 3 are left before 1:00 AM");
  await scene.getByRole("button", { name: "New plan" }).click();
  await scene.getByRole("slider", { name: "Time of night" }).press("ArrowRight");
  await expect(page.getByTestId("scene-clock")).toHaveText("1:00 AM");
  await expect(field("Potato")).toContainText("Plan: pump on");
  await at(page, "05:00", "5:00 AM");
  await expect(field("Potato")).toContainText("Not marked done");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const results = await new AxeBuilder({ page }).include(".night-scene").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map(v => v.id)).toEqual([]);
});

test("compare strategies, resource advice and a pump outage what-if @phone", async ({ page }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page);
  await tab(page, "My field");
  await at(page, "00:00", "12:00 AM");
  const panel = page.locator('[data-story-focus="fields"]');
  await panel.locator("summary", { hasText: "Farm layout" }).click();
  await expect(page.getByTestId("farm-map-detail")).toContainText("A · Potato");
  await panel.getByRole("button", { name: /^B · Mustard/ }).click();
  await expect(page.getByTestId("farm-map-detail")).toContainText("B · Mustard · Middle");
  await panel.locator("summary", { hasText: /Compare strategies/ }).click();
  const compare = page.getByTestId("farm-compare");
  for (const text of ["Recommended", "Budget", "Conservative", "Pump all night", "₹46,500"]) {
    await expect(compare).toContainText(text);
  }
  await expect(page.getByTestId("resource-advice")).toContainText("Add 3 crew h and 0 pump h");
  await compare.getByLabel(/Fields to protect/).selectOption("2");
  await expect(compare).toContainText("No plan protects 2 field(s)");
  await compare.getByLabel(/Pump unavailable/).selectOption("01:00-03:00");
  await expect(compare).toContainText("Pump outage applied");
  const results = await new AxeBuilder({ page }).include('[data-story-focus="fields"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = results.violations.filter(v => ["serious", "critical"].includes(v.impact));
  expect(serious.map(v => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  if (testInfo.project.name === "phone") {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
});

test("a pump outage replans the saved schedule and the farm report prints it", async ({ page }) => {
  await freshRun(page);
  const click = name => page.getByRole("button", { name }).click();
  await click("Open message");
  await click(/See what to do/);
  const work = page.locator(".farm-work");
  await work.getByRole("button", { name: "More hours" }).click();
  await work.getByRole("radio", { name: "1 field" }).check();
  await work.getByLabel("Pump from").selectOption("22:00");
  await click("Make my plan");
  await expect(work).toContainText("0 of 2 done");
  await expect(work).toContainText("Run the pump");
  await work.getByRole("button", { name: "Pump is not working" }).click();
  await work.getByRole("radio", { name: "1:00 AM – 3:00 AM" }).check();
  await click("Make a new plan");
  await expect(page.getByTestId("outage-note")).toContainText("Pump off");
  await expect(work).toContainText("0 of 1 done");
  const report = page.getByTestId("farm-report");
  await expect(report).toBeHidden();
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => document.body.classList.add("printing-report"));
  await expect(report).toBeVisible();
  await expect(report).toContainText("SIMULATED RECORD");
  await expect(report).toContainText("Plan revisions");
  await expect(report).toContainText("pump off");
  await expect(report.locator("tbody tr")).toHaveCount(2);
});

test("damage photos stay in the tab and make a claim document that prints alone @phone", async ({ page }, testInfo) => {
  const phone = testInfo.project.name === "phone";
  if (phone) await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page);
  const click = name => page.getByRole("button", { name }).click();
  await click("Open message");
  await click(/See what to do/);
  await click("Make my plan");
  const work = page.locator(".farm-work");
  await expect(work).toContainText("0 of 1 done");
  await at(page, "08:00", "8:00 AM");
  await click("Done: Potato");
  await expect(work).toContainText("✓");
  await expect(page.getByTestId("claim")).toHaveCount(0);
  await work.getByRole("group", { name: "Potato · Field A" }).getByRole("radio", { name: "I see a change" }).check();
  await click("Save what I saw");
  const claim = page.getByTestId("claim");
  await expect(claim.locator("fieldset")).toHaveCount(1);

  const uploads = [];
  page.on("request", r => { if (r.method() !== "GET") uploads.push(r.url()); });
  const base64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 2000; c.height = 1500;
    c.getContext("2d").fillRect(0, 0, 2000, 1500);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  const photo = name => ({ name, mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") });
  await claim.getByLabel(/Add photos/).setInputFiles([photo("1.jpg"), photo("2.jpg"), photo("3.jpg"), photo("4.jpg")]);
  await expect(claim.locator(".claim-photos img")).toHaveCount(3);
  await claim.getByRole("button", { name: /Remove photo 3/ }).click();
  await claim.getByLabel(/What do you see/).fill("Leaves turned black");
  await claim.getByLabel(/Add photos/).setInputFiles({ name: "bad.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") });
  await expect(claim.getByRole("alert")).toContainText("could not be opened");

  // Photos survive another screen, then go into the document.
  await tab(page, "Today");
  await tab(page, "My field");
  await claim.getByRole("button", { name: "Make claim document" }).click();
  const doc = page.getByTestId("claim-doc");
  for (const text of ["PRACTICE RECORD", "Not an official claim form", "Leaves turned black", "opened 9:15 PM IST",
    "Cover the crop", "marked it done at 8:00 AM", "does not prove that frost caused the damage", "Policy or application number"]) {
    await expect(doc).toContainText(text);
  }
  await expect(doc.locator("figure img")).toHaveCount(2);
  expect(await doc.locator("img").first().evaluate(img => img.naturalWidth)).toBe(1600);
  expect(uploads).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const results = await new AxeBuilder({ page }).include('[data-testid="claim"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map(v => v.id)).toEqual([]);

  await page.evaluate(() => { window.print = () => {}; });
  await claim.getByRole("button", { name: "Print or save as PDF" }).click();
  await page.emulateMedia({ media: "print" });
  await expect(doc).toBeVisible();
  await expect(page.locator(".night-scene")).toBeHidden();
  await expect(claim.locator("fieldset")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
});

test("a sick plant photo gets a plain answer, and the helper is honest when it is off @phone", async ({ page }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  await freshRun(page);
  await tab(page, "My field");
  const helper = page.locator(".plant-check");
  // The test server has no AI key, so this first part is the real server's answer.
  await helper.locator("summary").click();
  await expect(helper).toContainText("not set up on this server");
  await expect(helper.getByLabel("Photo of the sick part")).toBeDisabled();
  await helper.locator("summary").click();

  // Gemini's reply is simulated from here on.
  let sent, reply = { status: 200, json: { is_plant: true, clear_enough: true, lang: "en", model: "test",
    reply: "Some leaves have dark patches. I cannot be sure from one photo.",
    possible_causes: [{ name: "Leaf blight", sign: "dark patches near the edge" }],
    next_steps: ["Check ten more plants.", "Show a leaf to the agriculture office."] } };
  await page.route("**/plant-check", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { on: true } });
    sent = route.request().postDataJSON();
    return route.fulfill(reply);
  });
  await helper.locator("summary").click();
  const ask = helper.getByRole("button", { name: "Ask the AI" });
  await expect(helper.getByLabel("Photo of the sick part")).toBeEnabled();
  await expect(ask).toBeDisabled();
  await expect(helper).toContainText("sends this photo and your note to Google");
  const base64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 2000; c.height = 1500;
    c.getContext("2d").fillRect(0, 0, 2000, 1500);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  await helper.getByLabel("Photo of the sick part").setInputFiles({ name: "leaf.jpg", mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") });
  await helper.getByLabel("Which crop?").selectOption("mustard");
  await ask.click();
  const answer = page.getByTestId("plant-answer");
  for (const text of ["can be wrong", "dark patches", "Check ten more plants.", "Leaf blight", "A photo cannot confirm a disease"]) {
    await expect(answer).toContainText(text);
  }
  expect([sent.crop, sent.lang]).toEqual(["mustard", "en"]);
  expect(Buffer.from(sent.photo, "base64").subarray(0, 3).toString("hex")).toBe("ffd8ff");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const results = await new AxeBuilder({ page }).include(".plant-check").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map(v => v.id)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("plant.png"), fullPage: true });

  reply = { status: 503, json: { error: { code: "AI_BUSY", message: "busy" } } };
  await ask.click();
  await expect(helper.getByRole("alert")).toContainText("Try again in a minute");
  await expect(answer).toHaveCount(0);
});

test("live weather is separate and survives a provider outage", async ({ page }) => {
  await freshRun(page);
  await openOfficial(page, "Weather & danger levels");
  const live = page.getByTestId("live-weather");
  await expect(live).toContainText("Separate from the replay");
  await live.getByRole("button", { name: "Simulate provider outage" }).click();
  await expect(page.getByTestId("live-error")).toContainText("Simulated provider outage");
  await expect(clock(page)).toContainText("9:15 PM");
});

test("Hindi at 360px with large text and reduced motion stays readable and accessible @phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await freshRun(page, "hi");
  await page.addStyleTag({ content: "html { font-size: 125% !important; }" });
  for (const name of ["संदेश", "खेत", "आज"]) {
    await page.getByRole("navigation").getByRole("button", { name: new RegExp(name) }).click();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const serious = results.violations.filter(v => ["serious", "critical"].includes(v.impact));
    expect(serious.map(v => `${name} ${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  }
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).not.toBe("smooth");
  await page.reload();
  await expect(clock(page)).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.className)).toContain("skip-link");
});
