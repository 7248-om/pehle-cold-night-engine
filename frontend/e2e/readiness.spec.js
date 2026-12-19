// Browser regressions for Phase 1.2, Phase 1.4, Phase 2 (decisions + offline), and Phase 3 (tour + 360px + focus + axe).
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";

const clock = page => page.getByTestId("replay-clock");
const SHOT_DIR = process.env.PEHLE_SHOT_DIR || "";

async function openDemoDrawer(page) {
  const trigger = page.getByRole("button", { name: /Demo|डेमो/ });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") {
    await trigger.click();
  }
}

async function navTab(page, name) {
  await page.getByRole("navigation", { name: "Screens" })
    .getByRole("button", { name: new RegExp(name, "i") }).click();
}

async function setTime(page, chip, expected) {
  await openDemoDrawer(page);
  await page.locator(`#demo-drawer [data-tick="${chip}"]`).click();
  await expect(clock(page)).toContainText(expected, { timeout: 30_000 });
  await expect(page.locator("main")).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
  await openDemoDrawer(page);
  await page.getByRole("button", { name: /Demo|डेमो/ }).click();
}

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

test.beforeAll(async ({ request }) => {
  const status = await (await request.get("/local/status")).json();
  if (status.sends_messages) throw new Error("WhatsApp is on. Stop the demo server before running E2E.");
});

test("phase 1.2: editing crew preserves split pump windows, blocks outage, and avoids duplicate tasks across reload", async ({ page }) => {
  await freshRun(page, "en");
  await page.locator(".alert-card").getByRole("button", { name: /Open message/i }).click();
  await navTab(page, "My field");

  await page.locator('input[name="people"]').fill("3");
  await page.locator('input[name="hours"]').fill("3");
  await page.locator('input[name="from"]').fill("22:00");
  await page.locator('input[name="to"]').fill("07:00");
  await page.getByRole("button", { name: "Save resources" }).click();
  await expect(page.getByTestId("resource-summary")).toContainText("22:00–07:00 IST");

  await page.getByRole("button", { name: "Make plan" }).click();
  await expect(page.getByTestId("impact-dashboard")).toBeVisible();
  await page.locator('.farm-outage select[name="span"]').selectOption("01:00-03:00");
  await page.getByRole("button", { name: "Replan without the pump" }).click();
  await expect(page.getByTestId("outage-note")).toBeVisible();
  await expect(page.getByTestId("resource-summary")).toContainText("22:00–01:00, 03:00–07:00 IST");
  await expect(page.getByTestId("resource-summary")).toContainText("7 h (420 min)");

  // Edit only crew size; split windows remain preserved by default.
  await page.getByRole("button", { name: "Edit resources" }).click();
  await expect(page.getByTestId("split-pump-windows")).toBeVisible();
  await expect(page.getByTestId("replace-split-windows")).not.toBeChecked();
  await page.locator('input[name="people"]').fill("4");
  await page.locator('input[name="hours"]').fill("2");
  await page.getByRole("button", { name: "Save resources" }).click();
  await expect(page.getByTestId("resource-summary")).toContainText("Work · 8 h");
  await expect(page.getByTestId("resource-summary")).toContainText("22:00–01:00, 03:00–07:00 IST");
  await expect(page.getByTestId("resource-summary")).toContainText("7 h (420 min)");

  // Replan and reload: verify both windows, 7 h, zero work in 01:00-03:00, and no duplicate cards/tasks.
  await page.getByRole("button", { name: /Make plan|Recalculate plan/ }).click();
  await expect(page.locator(".farm-work h3", { hasText: /Saved schedule/ })).toBeVisible();
  await page.reload();
  await expect(clock(page)).toBeVisible({ timeout: 30_000 });
  await navTab(page, "My field");
  await expect(page.getByTestId("resource-summary")).toContainText("22:00–01:00, 03:00–07:00 IST", { timeout: 30_000 });
  await expect(page.getByTestId("resource-summary")).toContainText("7 h (420 min)");
  const scheduleText = await page.locator(".farm-work").innerText();
  expect(scheduleText).not.toMatch(/1:00 AM\s*–\s*3:00 AM.*pump/i);
  const taskHeads = await page.locator(".farm-work article > strong").allInnerTexts();
  expect(new Set(taskHeads).size).toBe(taskHeads.length);
});

test("phase 1.4: ShareAlert offers copyable draft text without marking delivered", async ({ page }) => {
  await freshRun(page, "en");
  const card = page.locator(".alert-card");
  await card.getByRole("button", { name: /Open message/i }).click();
  const share = card.locator(".alert-share");
  await expect(share).toHaveAttribute("data-delivered", "false");
  await expect(share).toContainText(/never marks a message as delivered/i);
  await share.getByTestId("toggle-draft-text").click();
  await expect(share.getByTestId("copyable-draft-text")).toHaveValue(/Demo · Simulated frost alert/);
  await share.getByTestId("copy-draft-btn").click();
  await expect(share.getByTestId("copy-draft-status")).toBeVisible();
  await expect(share).toHaveAttribute("data-delivered", "false");
});

test("phase 2: interactive preview, EN/HI explanations, multi-night, and farm suggestions work in Chromium", async ({ page }) => {
  await freshRun(page, "en");
  await navTab(page, "My field");
  await expect(page.getByTestId("which-field-waits")).toBeVisible({ timeout: 30_000 });

  // Farm suggestions default to baseline plan with unchanged thresholds.
  await expect(page.getByTestId("farm-suggestions-note")).toContainText(/No prior observations/i);
  await page.getByTestId("toggle-sample-observation").click();
  await expect(page.getByTestId("farm-suggestions")).toContainText("2026-01-10");
  await expect(page.getByTestId("farm-suggestions")).toContainText(/unchanged/i);

  // Interactive resource preview: vary crew & pump together, inspect diff & explanations, then Reset.
  await page.locator("summary", { hasText: /Compare strategies/i }).click();
  const compare = page.getByTestId("farm-compare");
  await expect(compare).toBeVisible({ timeout: 30_000 });
  await expect(compare.getByTestId("preview-only-note")).toBeVisible();
  await expect(compare.getByTestId("skipped-explanations")).toContainText(/Field B/i);

  await compare.getByTestId("compare-crew-input").fill("7");
  await compare.getByTestId("compare-pump-input").fill("6");
  await expect(compare.getByTestId("resource-diff").locator('li[data-field="B"], li[data-change="gained"]')).toBeVisible({ timeout: 15_000 });
  await compare.getByTestId("compare-reset").click();
  await expect(compare.getByTestId("compare-crew-input")).toHaveValue("6");
  await expect(compare.getByTestId("compare-pump-input")).toHaveValue("3");

  // Multi-night comparison: 2026-01-14, 2026-12-17, and missing 2026-01-16.
  await page.locator("summary", { hasText: /Compare multiple nights/i }).click();
  const mn = page.getByTestId("multi-night-plan");
  await expect(mn.locator('[data-night="2026-01-14"]')).toBeVisible({ timeout: 15_000 });
  await expect(mn.locator('[data-night="2026-12-17"]')).toBeVisible();
  await mn.getByTestId("mn-check-2026-01-16").check();
  await expect(mn.locator('[data-night="2026-01-16"]')).toHaveAttribute("data-status", "missing_forecast");
});

test("phase 3: 9-beat walkthrough, Restart/Skip, keyboard focus, reduced motion, 360px EN/HI, and axe check", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await freshRun(page, "en");

  // Verify keyboard focus outline is visible via Tab.
  await page.keyboard.press("Tab");
  const focusOutline = await page.evaluate(() => {
    const el = document.activeElement;
    return el ? getComputedStyle(el).outlineStyle : "none";
  });
  expect(focusOutline).not.toBe("none");

  // Walkthrough 1..9, Restart, Skip.
  await navTab(page, "More");
  await page.getByRole("button", { name: /Start guided tour|Guided tour/i }).click();
  const rail = page.getByRole("region", { name: "Story mode" });
  await expect(rail).toContainText("1/9");
  const start = Date.now();
  for (let i = 2; i <= 9; i++) {
    await rail.getByRole("button", { name: /Next/ }).click();
    await expect(rail).toContainText(`${i}/9`);
  }
  expect((Date.now() - start) / 1000).toBeLessThan(180);
  await rail.getByRole("button", { name: "Restart" }).click();
  await expect(rail).toContainText("1/9");
  if (SHOT_DIR) await page.screenshot({ path: path.join(SHOT_DIR, "phase3-tour-360-en.png"), fullPage: false });
  await rail.getByRole("button", { name: "Skip" }).click();
  await expect(rail).toBeHidden();

  // Check 360px EN & HI overflow + axe-core WCAG check on My field.
  await navTab(page, "My field");
  await expect(page.getByTestId("which-field-waits")).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  if (SHOT_DIR) await page.screenshot({ path: path.join(SHOT_DIR, "phase3-fields-360-en.png"), fullPage: true });

  const axeEn = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const seriousEn = axeEn.violations.filter(v => v.impact === "critical" || v.impact === "serious");
  expect(seriousEn, JSON.stringify(seriousEn.map(v => ({ id: v.id, nodes: v.nodes.length })))).toEqual([]);

  await page.getByRole("group", { name: "Language" }).getByRole("button", { name: /हिन्दी|Hindi/ }).click();
  await expect(page.getByTestId("which-field-waits")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  if (SHOT_DIR) await page.screenshot({ path: path.join(SHOT_DIR, "phase3-fields-360-hi.png"), fullPage: true });
});

test("phase 2 offline: production SW caches app, persists queued completion across close/reopen, syncs once, wipes on sign-out", async ({ page, context }) => {
  await freshRun(page, "en");
  await page.locator(".alert-card").getByRole("button", { name: /Open message/i }).click();
  await navTab(page, "My field");
  await page.locator('input[name="people"]').fill("3");
  await page.locator('input[name="hours"]').fill("2");
  await page.getByRole("button", { name: "Save resources" }).click();
  await page.getByRole("button", { name: "Make plan" }).click();
  await expect(page.getByTestId("impact-dashboard")).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(localStorage.getItem("pehle.offline.schedule")))).toBe(true);

  const isProdSw = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return false;
    const regs = await navigator.serviceWorker.getRegistrations();
    return regs.length > 0;
  });

  if (isProdSw) {
    // True production cold close/reopen offline + record once + sync exactly once + sign-out wipe.
    await setTime(page, "05:00", "5:00 AM");
    await expect(page.locator('[data-offline="ready"], [data-offline="text"]')).toBeVisible({ timeout: 20_000 });
    await context.setOffline(true);
    await page.close();

    const reopened = await context.newPage();
    await reopened.goto("http://localhost:5173/");
    await expect(reopened.getByRole("heading", { name: /Offline schedule|ऑफ़लाइन योजना/ })).toBeVisible({ timeout: 15_000 });
    await reopened.getByRole("button", { name: /Record offline/i }).first().click();
    await expect(reopened.getByText(/Waiting to sync/i)).toBeVisible();

    // Close and reopen again while offline to confirm pending completion persists too.
    await reopened.close();
    const reopened2 = await context.newPage();
    await reopened2.goto("http://localhost:5173/");
    await expect(reopened2.getByText(/Waiting to sync/i)).toBeVisible({ timeout: 15_000 });

    const doneCalls = [];
    reopened2.on("request", req => {
      if (req.method() === "PUT" && /\/done$/.test(req.url())) doneCalls.push(req.url());
    });
    await context.setOffline(false);
    await expect.poll(() => doneCalls.length, { timeout: 20_000 }).toBe(1);
    await expect(clock(reopened2)).toBeVisible({ timeout: 20_000 });
    await navTab(reopened2, "More|और");
    await reopened2.getByRole("button", { name: /Sign out|बाहर निकलें/i }).click();
    await expect.poll(() =>
      reopened2.evaluate(() => ({
        login: localStorage.getItem("pehle.demo.login"),
        schedule: localStorage.getItem("pehle.offline.schedule"),
        pending: localStorage.getItem("pehle.pending"),
        obs: localStorage.getItem("pehle.farm.observations"),
      }))
    ).toEqual({ login: null, schedule: null, pending: null, obs: null });
    await reopened2.close();
  } else {
    // Dev server skips SW registration: verify persistent localStorage fresh page reopen + offline sign-out wipe.
    const reopened = await context.newPage();
    await reopened.goto("http://localhost:5173/");
    await context.setOffline(true);
    await reopened.evaluate(() => window.dispatchEvent(new Event("offline")));
    await expect(reopened.getByRole("heading", { name: /Offline schedule|ऑफ़लाइन योजना/ })).toBeVisible({ timeout: 15_000 });
    await reopened.getByRole("button", { name: /Sign out & clear saved data/ }).click();
    await expect.poll(() =>
      page.evaluate(() => ({
        login: localStorage.getItem("pehle.demo.login"),
        schedule: localStorage.getItem("pehle.offline.schedule"),
        pending: localStorage.getItem("pehle.pending"),
        obs: localStorage.getItem("pehle.farm.observations"),
      }))
    ).toEqual({ login: null, schedule: null, pending: null, obs: null });
    await context.setOffline(false);
    await reopened.close();
  }
});
