// Live mode in the browser: real sign-in codes, admin setup, a forecast check and the farmer's alert.
// The test server uses a throwaway store and a synthetic cold forecast (see playwright.config.js).
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import { LIVE_DIR } from "../playwright.config.js";

const OUTBOX = path.join(LIVE_DIR, "outbox.log");
const ADMIN = "e2e-admin@example.org";
const unique = name => `${name}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.org`;

function lastCode(email) {
  if (!fs.existsSync(OUTBOX)) return null;
  const line = fs.readFileSync(OUTBOX, "utf8").trim().split("\n").reverse().find(l => l.startsWith(email + " ") && /^\S+ \d{6}$/.test(l));
  return line ? line.split(" ")[1] : null;
}

async function codeFor(request, email) {
  const before = lastCode(email);
  await request.post("/v2/auth/code", { data: { email } });
  let code = null;
  await expect.poll(() => { code = lastCode(email); return code && code !== before ? code : null; },
    { timeout: 5000 }).not.toBeNull();
  return code;
}

async function apiToken(request, email) {
  const code = await codeFor(request, email);
  const r = await request.post("/v2/auth/verify", { data: { email, code } });
  const token = (await r.json()).token;
  await request.put("/v2/me/consent", { headers: { Authorization: `Bearer ${token}` },
    data: { version: (await (await request.get("/v2/me", { headers: { Authorization: `Bearer ${token}` } })).json()).consent_version } });
  return token;
}

async function call(request, token, method, url, data) {
  const r = await request.fetch(url, { method, data, headers: { Authorization: `Bearer ${token}` } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return r.json();
}

async function signIn(page, request, email) {
  await page.goto("/?app=live");
  await page.getByLabel("Email").fill(email);
  const before = lastCode(email);
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect(page.getByRole("status")).toContainText("6-digit code");
  await expect.poll(() => { const c = lastCode(email); return c && c !== before ? c : null; }).not.toBeNull();
  await page.getByLabel("Code").fill(lastCode(email));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

// The data notice shows once per person, in their language.
async function acceptNotice(page) {
  const accept = page.getByRole("button", { name: /I understand, continue|मैं समझ गया/ });
  const signedIn = page.getByRole("navigation");
  await expect(accept.or(signedIn)).toBeVisible();
  if (await accept.isVisible()) await accept.click();
  await expect(signedIn).toBeVisible();
}

async function seriousViolations(page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return results.violations.filter(v => ["serious", "critical"].includes(v.impact))
    .map(v => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(" ")}`);
}

// A village, zone, farmer and farm created through the API, for the screen-only tests.
async function seed(request) {
  const admin = await apiToken(request, ADMIN);
  const village = (await call(request, admin, "POST", "/v2/villages", { name: "Test village", district: "Agra", state: "Uttar Pradesh" })).village;
  const zone = (await call(request, admin, "POST", "/v2/zones", { village_id: village.village_id, name: `Zone ${Date.now().toString(36)}`, lat: 27.32, lon: 78.08 })).zone;
  const email = unique("farmer");
  const farmer = (await call(request, admin, "POST", "/v2/users", { email, name: "Test Farmer", role: "farmer",
    village_ids: [village.village_id], language: "en" })).user;
  const farm = (await call(request, admin, "POST", "/v2/farms", { name: "Test farm", village_id: village.village_id,
    zone_id: zone.zone_id, owner_id: farmer.user_id, fields: [
      { name: "Low potato", crop: "potato", stage: "green_foliage", position: "low", area_acres: 1, value_inr: 60000 },
      { name: "High wheat", crop: "wheat", stage: "flowering", position: "high", area_acres: 0.5, value_inr: 30000 }] })).farm;
  await call(request, admin, "POST", `/v2/zones/${zone.zone_id}/refresh`, {});
  return { admin, email, farm, zone };
}

// Tonight shows the alert alone; its button moves on to the My field tab, as in the demo.
async function openPlan(page) {
  const alert = page.getByTestId("live-alert");
  await alert.getByRole("button", { name: /^(Open message|संदेश खोलें)$/ }).click();
  await alert.getByRole("button", { name: /^(See what to do|देखें क्या करना है)/ }).click();
  await expect(alert).toHaveCount(0);
}

test.beforeAll(async ({ request }) => {
  const status = await request.post("/v2/auth/code", { data: { email: ADMIN } });
  test.skip(status.status() !== 202 || !fs.existsSync(OUTBOX),
    "The running server is not the live test server. Stop it and run the tests again.");
});

test("live: admin sets up a farm, a cold forecast alerts the farmer, the board shows it was read", async ({ page, request }) => {
  const farmerEmail = unique("ravi");
  await signIn(page, request, ADMIN);
  await acceptNotice(page);
  // In Hindi first; switch to English for the rest of the test.
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("button", { name: "Villages & zones" })).toBeVisible();

  await page.getByRole("button", { name: "Villages & zones" }).click();
  const village = `Village ${Date.now().toString(36)}`;
  const newVillage = page.locator("#new-village");
  await newVillage.getByLabel("Village").fill(village);
  await newVillage.getByLabel("District").fill("Agra");
  await newVillage.getByLabel("State").fill("Uttar Pradesh");
  await newVillage.getByRole("button", { name: "Add village" }).click();
  await expect(page.locator("#places")).toContainText(village);
  const newZone = page.locator("#new-zone");
  await newZone.getByLabel("Village").selectOption({ label: village });
  await newZone.getByLabel("Zone name").fill("North fields");
  await newZone.getByLabel("Latitude").fill("27.32");
  await newZone.getByLabel("Longitude").fill("78.08");
  await newZone.getByRole("button", { name: "Add zone" }).click();
  await expect(page.locator("#places")).toContainText("North fields (27.32, 78.08)");

  await page.getByRole("button", { name: "People" }).click();
  const invite = page.locator("#invite");
  await invite.getByLabel("Name").fill("Ravi E2E");
  await invite.getByLabel("Email").fill(farmerEmail);
  await invite.getByLabel("Language").selectOption("en");
  await invite.getByLabel(village).check();
  await invite.getByRole("button", { name: "Invite" }).click();
  await expect(page.locator("#people")).toContainText(farmerEmail);

  await page.getByRole("button", { name: "Farms" }).click();
  const form = page.locator("#new-farm");
  await form.getByLabel("Farm name").fill("Ravi's farm");
  await form.getByLabel("Village").selectOption({ label: village });
  await form.getByLabel("Farmer").selectOption({ label: `Ravi E2E · ${farmerEmail}` });
  await form.getByLabel("Position").selectOption("low");
  await form.getByRole("button", { name: "Create farm" }).click();
  await expect(page.locator("#farms")).toContainText("Ravi's farm");

  await page.getByRole("button", { name: "Tonight board" }).click();
  await page.locator("#zones li", { hasText: "North fields" }).last()
    .getByRole("button", { name: /Fetch forecast/ }).click();
  await expect(page.locator("#zones")).toContainText("forecast fetched");
  const row = page.locator("#board tr", { hasText: "Ravi's farm" }).last();
  await expect(row).toContainText("Frost risk");
  await expect(row).toContainText("not read");
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole("button", { name: "Sign out" }).click();

  await signIn(page, request, farmerEmail);
  await acceptNotice(page);
  const alert = page.getByTestId("live-alert");
  await expect(alert).toContainText("Frost alert");
  await expect(page.getByText("Test forecast (Synthetic test forecast). Not real weather.")).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  await alert.getByRole("button", { name: "Open message" }).click();
  await expect(alert).toContainText("You opened this at");
  await expect(alert.locator(".alert-fields")).toContainText("Potato · Field A");
  await page.getByRole("button", { name: "Sign out" }).click();

  await signIn(page, request, ADMIN);
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("#board tr", { hasText: "Ravi's farm" }).last()).toContainText(/Active · read \d/);
  await page.getByRole("button", { name: "Audit log" }).click();
  await expect(page.locator("#audit")).toContainText("Alert read");
});

test("live: a farmer edits their fields on a 360px phone @phone", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { email } = await seed(request);
  await signIn(page, request, email);
  await acceptNotice(page);
  await expect(page.getByTestId("live-alert")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole("button", { name: "My farm" }).click();
  await page.getByRole("button", { name: "Add a field" }).click();
  await page.getByRole("group", { name: "Field C" }).getByLabel("Area (acres)").fill("0.5");
  await page.getByRole("button", { name: "Save farm" }).click();
  await expect(page.getByRole("status")).toContainText("Saved");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  expect(await seriousViolations(page)).toEqual([]);
});

test("live: wrong codes are refused and farmers cannot open admin data", async ({ page, request }) => {
  const { email, farm } = await seed(request);
  await page.goto("/?app=live");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  const right = await expect.poll(() => lastCode(email)).not.toBeNull().then(() => lastCode(email));
  await page.getByLabel("Code").fill(right === "000000" ? "111111" : "000000");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("wrong or has expired");
  const stranger = await request.post("/v2/auth/code", { data: { email: unique("stranger") } });
  expect(stranger.status()).toBe(202);
  const token = await apiToken(request, email);
  for (const url of ["/v2/users", "/v2/board", "/v2/audit"]) {
    const r = await request.get(url, { headers: { Authorization: `Bearer ${token}` } });
    expect(r.status(), url).toBe(403);
  }
  const mine = await request.get(`/v2/farms/${farm.farm_id}`, { headers: { Authorization: `Bearer ${token}` } });
  expect(mine.status()).toBe(200);
  expect((await request.get("/v2/me")).status()).toBe(401);
});

test("live: a farmer registers, waits, is approved, adds a farm and sees tonight @phone", async ({ page, browser, request }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  const { admin } = await seed(request);
  const villages = (await (await request.get("/v2/public/villages")).json()).villages;
  const village = villages.find(v => v.name === "Test village");
  const email = unique("self");

  await page.goto("/?app=live");
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: "New farmer? Register" }).click();
  const form = page.getByRole("form", { name: "Register" });
  await form.getByLabel("Your name").fill("Self Farmer");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Village").selectOption(village.village_id);
  await form.getByLabel("Language").selectOption("en");
  await form.getByLabel(/I have read this notice/).check();
  await form.getByRole("button", { name: "Register and send code" }).click();
  await expect(page.getByRole("status")).toContainText("6-digit code");
  await expect.poll(() => lastCode(email)).not.toBeNull();
  await page.getByLabel("Code").fill(lastCode(email));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByTestId("live-waiting")).toContainText("Waiting for approval");
  expect(await seriousViolations(page)).toEqual([]);

  // The admin sees the request on the board and approves it under People.
  const board = await call(request, admin, "GET", "/v2/board");
  expect(board.counts.requests).toBeGreaterThan(0);
  const adminPage = await (await browser.newContext()).newPage();
  await adminPage.addInitScript(t => sessionStorage.setItem("pehle.live.token", t), admin);
  await adminPage.goto("/?app=live");
  await adminPage.getByRole("button", { name: "English" }).click();
  await adminPage.getByRole("button", { name: "People" }).click();
  await expect(adminPage.locator("#requests")).toContainText(email);
  await adminPage.getByRole("button", { name: "Approve Self Farmer" }).first().click();
  await expect(adminPage.locator("#people")).toContainText(email);
  await adminPage.close();

  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByRole("navigation")).toBeVisible();
  await page.getByRole("button", { name: "My farm" }).click();
  const add = page.getByRole("form", { name: "Add your farm" });
  await expect(add).toContainText("Then you can add crop photos here");
  await add.getByLabel("Farm name").fill("My own farm");
  await add.getByLabel("Position").selectOption("low");
  await add.getByRole("button", { name: "Add farm" }).click();
  await expect(page.getByRole("button", { name: "Save farm" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Crop photos" })).toBeVisible();
  await page.getByRole("button", { name: "Tonight" }).click();
  await expect(page.getByTestId("live-alert")).toContainText("Frost alert");
  if (testInfo.project.name === "phone") {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
});

test("live: a farmer adds a crop photo, location data is removed, staff can see it @phone", async ({ page, request }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  const { admin, email, farm } = await seed(request);
  await signIn(page, request, email);
  await acceptNotice(page);
  await page.getByRole("button", { name: "My farm" }).click();

  // A real JPEG from the browser's own encoder, 2000 × 1500, so the app has to shrink it.
  const base64 = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 2000; c.height = 1500;
    const g = c.getContext("2d");
    g.fillStyle = "#3a7d2c"; g.fillRect(0, 0, 2000, 1500);
    g.fillStyle = "#e9d8a6"; g.fillRect(400, 300, 1200, 900);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.9));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = ""; bytes.forEach(b => { s += String.fromCharCode(b); });
    return btoa(s);
  });
  const form = page.getByRole("form", { name: "Add a crop photo" });
  await form.getByLabel("Photo", { exact: true }).setInputFiles({ name: "leaf.jpg", mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") });
  await expect(form.getByRole("img", { name: "Photo to upload" })).toBeVisible();
  await form.getByLabel("Field").selectOption({ label: "Low potato" });
  await form.getByLabel("Note (optional)").fill("Leaves after last night");
  await form.getByRole("button", { name: "Upload photo" }).click();
  await expect(form.getByRole("status")).toContainText("Photo added");
  const img = page.getByRole("img", { name: "Low potato · Leaves after last night" });
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate(el => el.naturalWidth)).toBe(1600);
  expect(await seriousViolations(page)).toEqual([]);
  if (testInfo.project.name === "phone") {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }

  // The coordinator side sees the same photo; the stored file has no EXIF block.
  const list = await call(request, admin, "GET", `/v2/farms/${farm.farm_id}/photos`);
  expect(list.photos).toHaveLength(1);
  expect([list.photos[0].width, list.photos[0].height]).toEqual([1600, 1200]);
  const file = await request.get(`/v2/farms/${farm.farm_id}/photos/${list.photos[0].photo_id}`,
    { headers: { Authorization: `Bearer ${admin}` } });
  expect(file.headers()["content-type"]).toBe("image/jpeg");
  expect((await file.body()).includes(Buffer.from("Exif"))).toBe(false);

  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: "Delete photo" }).click();
  await expect(page.getByText("No photos yet.")).toBeVisible();
});

test("live: the night scene draws the farmer's own fields, three or many @phone", async ({ page, request }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  const { admin, email, farm } = await seed(request);
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await signIn(page, request, email);
  await acceptNotice(page);
  const scene = page.locator(".night-scene");
  await openPlan(page);
  const field = name => scene.locator("li", { hasText: name });
  await expect(scene).toContainText("Test forecast");
  await expect(scene).toContainText("placeholder cooling values, not measured");
  await expect(scene.locator("li")).toHaveCount(2);
  if (testInfo.project.name === "phone") await expect(scene.locator(".ns-number").first()).toBeVisible();
  await scene.getByRole("slider", { name: "Time of night" }).focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("scene-clock")).toHaveText("5:00 AM");
  await expect(field("Low potato")).toContainText("Frost danger");
  const night = await call(request, admin, "GET", `/v2/farms/${farm.farm_id}/tonight`);
  const last = night.fields[0].hourly.at(-1).field_c;
  await expect(field("Low potato")).toContainText(`${last.toFixed(1).replace("-", "−")}°C`);
  await fits();

  const { farm: now } = await call(request, admin, "GET", `/v2/farms/${farm.farm_id}`);
  const keep = ({ name, crop, stage, position, area_acres, value_inr }) => ({ name, crop, stage, position, area_acres, value_inr });
  await call(request, admin, "PUT", `/v2/farms/${farm.farm_id}`, { revision: now.revision, name: now.name, zone_id: now.zone_id, resources: now.resources,
    fields: [...now.fields.map(keep), ...[1, 2, 3, 4, 5].map(n => ({ ...keep(now.fields[n % 2]), name: `Extra ${n}` }))] });
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(scene.locator("li")).toHaveCount(7);
  await expect(scene.locator(".ns-number")).toHaveCount(7);
  await fits();
  expect(await seriousViolations(page)).toEqual([]);
});

function notices(email) {
  if (!fs.existsSync(OUTBOX)) return [];
  return fs.readFileSync(OUTBOX, "utf8").split("\n").filter(l => l.startsWith(`${email} NOTICE `));
}

test("live: alert email, admin pause switch and crop rule versions", async ({ page, request }) => {
  const { admin, email } = await seed(request);
  // The cold forecast created an alert, and the farmer (language en) was emailed once.
  await expect.poll(() => notices(email).filter(l => !l.includes("added to Pehle"))).toEqual([`${email} NOTICE [Practice] Pehle: frost risk tonight on Test farm · आज रात पाले का खतरा`]);

  await signIn(page, request, ADMIN);
  await acceptNotice(page);
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("#board tr", { hasText: "Test farm" }).last()).toContainText("emailed");

  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("form", { name: "Alert settings" });
  await settings.getByLabel(/Pause all alert emails/).check();
  await settings.getByLabel(/Reason/).fill("Checking the forecast feed");
  await settings.getByRole("button", { name: "Save settings" }).click();
  await expect(settings.getByRole("status")).toContainText("Settings saved");
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole("button", { name: "Tonight board" }).click();
  await expect(page.locator("#board")).toContainText("Alert emails are paused by an admin");
  await expect(page.locator("#board")).toContainText("Checking the forecast feed");
  await page.getByRole("button", { name: "Settings" }).click();
  await settings.getByLabel(/Pause all alert emails/).uncheck();
  await settings.getByRole("button", { name: "Save settings" }).click();
  await expect(settings.getByRole("status")).toContainText("Settings saved");

  await page.getByRole("button", { name: "Crop rules" }).click();
  const before = (await call(request, admin, "GET", "/v2/crops")).crops.find(c => c.crop === "mustard");
  await page.getByRole("button", { name: "Edit mustard pod filling" }).click();
  const editor = page.getByRole("form", { name: "Edit mustard pod_filling" });
  await editor.getByLabel("Damage below (°C)").fill("0.5");
  await editor.getByLabel("Reason for the change").fill("E2E check of the version history");
  await editor.getByRole("button", { name: "Save new version" }).click();
  await expect(page.locator("#crops")).toContainText(`damage below 0.5 °C`);
  await expect(page.locator("#crops")).toContainText(`v${before.version + 1}`);
  expect(await seriousViolations(page)).toEqual([]);
  // Put it back, as a further version, so other tests see the original number.
  await call(request, admin, "PUT", "/v2/crops/mustard/pod_filling", { threshold_c: before.threshold_c,
    source: before.source || "", placeholder: before.placeholder, reason: "Restore after the E2E check", version: before.version + 1 });
});

test("live: a farmer downloads their data and deletes their account @phone", async ({ page, request }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  const { admin, email, farm } = await seed(request);
  await signIn(page, request, email);
  await acceptNotice(page);
  await page.getByRole("button", { name: "My data" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my report (PDF)" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^pehle-my-report-\d{4}-\d\d-\d\d\.pdf$/);
  const pdf = fs.readFileSync(await file.path(), "latin1");
  expect(pdf.startsWith("%PDF-")).toBe(true);
  for (const words of [email, "Farm: Test farm", "Low potato", "Frost alerts"]) expect(pdf).toContain(`(${words})`);
  expect(pdf).not.toContain(farm.farm_id);  // words a farmer knows, not system ids
  expect(await seriousViolations(page)).toEqual([]);
  if (testInfo.project.name === "phone") {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }

  const form = page.getByRole("form", { name: "Delete my account" });
  await expect(form.getByRole("button", { name: "Delete my account" })).toBeDisabled();
  await form.getByLabel(/Type your email/).fill(email);
  page.once("dialog", d => d.accept());
  await form.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByLabel("Email")).toBeVisible();  // back at sign-in
  const r = await request.get(`/v2/farms/${farm.farm_id}`, { headers: { Authorization: `Bearer ${admin}` } });
  expect(r.status()).toBe(404);
  const lastBefore = lastCode(email);
  expect((await request.post("/v2/auth/code", { data: { email } })).status()).toBe(202);  // same answer as for anyone
  await page.waitForTimeout(500);
  expect(lastCode(email)).toBe(lastBefore);  // but no code is sent to a deleted account
});

test("live: an admin turns on practice weather for a video; the farmer sees a labelled practice alert", async ({ page, request }) => {
  const { admin, email, farm, zone } = await seed(request);
  await signIn(page, request, ADMIN);
  await acceptNotice(page);
  await page.getByRole("button", { name: "English" }).click();
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: `Use practice cold night for ${zone.name}` }).click();
  await expect(page.locator("#zones")).toContainText("practice cold night is on");
  await expect(page.locator("#board")).toContainText("Practice weather is on for");
  await expect(page.locator("#board tr", { hasText: "Test farm" }).last()).toContainText("practice weather");
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole("button", { name: "Sign out" }).click();

  await signIn(page, request, email);
  await acceptNotice(page);
  await expect(page.getByTestId("live-alert")).toContainText("Frost alert");
  await expect(page.getByText("Practice weather: a simulated cold night for training. Not a real warning.")).toBeVisible();
  // Alert emails say it is practice too.
  const lines = fs.readFileSync(OUTBOX, "utf8").split("\n").filter(l => l.startsWith(`${email} NOTICE `));
  expect(lines.at(-1)).toContain("[Practice]");

  // Switch back so other tests see the usual forecast.
  const zones = (await call(request, admin, "GET", "/v2/zones")).zones.filter(z => z.zone_id === farm.zone_id);
  await call(request, admin, "PUT", `/v2/zones/${farm.zone_id}`, { revision: zones[0].revision, weather: "real" });
});

test("live: the farmer reads the frost alert message in the app @phone", async ({ page, request }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  const { admin, email, farm } = await seed(request);
  await signIn(page, request, email);
  await acceptNotice(page);
  const unread = page.locator(".live-unread");
  await expect(unread).toContainText("1 new message · [Practice] Pehle: frost risk tonight on Test farm");
  await unread.getByRole("button", { name: "Open messages" }).click();
  const message = page.locator(".live-message").first();
  await expect(message).toContainText("Frost alert");
  await expect(message).toContainText("New");
  await expect(message).toContainText("Practice");  // the test forecast is not real weather, and says so
  await expect(message).toContainText("Frost risk tonight on Test farm");
  await expect(message).toContainText("Advice is guidance only");
  await expect(message).not.toContainText("http");  // the email's link and "Open Pehle" line stay in the email
  await expect(message).not.toContainText("Open Pehle");
  expect(await seriousViolations(page)).toEqual([]);
  if (testInfo.project.name === "phone") {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
  await message.getByRole("button", { name: "I have read this" }).click();
  await expect(page.locator("#messages")).toContainText("All read");
  await expect(message).not.toContainText("New");
  // Reading the message counts as opening the alert on the coordinator's board.
  const board = await call(request, admin, "GET", "/v2/board");
  expect(board.farms.find(f => f.farm_id === farm.farm_id).alert.opened_at).toBeTruthy();
});

test("admin uses the same login for a private farmer profile @phone", async ({ page, request }) => {
  const { zone } = await seed(request);
  const email = unique("dual");
  const admin = await apiToken(request, ADMIN);
  await call(request, admin, "POST", "/v2/users", { email, name: "Dual admin", role: "admin", language: "en" });
  await signIn(page, request, email);
  await acceptNotice(page);
  await page.getByRole("button", { name: "Switch to farmer" }).click();
  await page.getByLabel("My village").selectOption(zone.village_id);
  await page.getByRole("button", { name: "Create farmer profile" }).click();
  await expect(page.getByRole("button", { name: "My farm", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Back to admin" })).toBeVisible();
  await expect(page.getByRole("button", { name: "People" })).toHaveCount(0);
  await page.getByRole("button", { name: "Back to admin" }).click();
  await expect(page.getByRole("button", { name: "People" })).toBeVisible();
});

test("live: inviting a farmer sends a welcome message the admin can also copy, and can send again", async ({ page, request }) => {
  const admin = await apiToken(request, ADMIN);
  const village = (await call(request, admin, "POST", "/v2/villages", { name: `Invite ${Date.now().toString(36)}`, district: "Agra", state: "Uttar Pradesh" })).village;
  const email = unique("invited");
  const name = `Guest ${Date.now().toString(36)}`;
  await signIn(page, request, ADMIN);
  await acceptNotice(page);
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: "People" }).click();
  const invite = page.locator("#invite");
  await invite.getByLabel("Name").fill(name);
  await invite.getByLabel("Email").fill(email);
  await invite.getByLabel("Language").selectOption("en");
  await invite.getByLabel(village.name).check();
  await invite.getByRole("button", { name: "Invite", exact: true }).click();
  const result = page.getByTestId("invite-result");
  await expect(result.getByRole("status")).toContainText(`${name} was added`);
  await expect(result.getByLabel("Invitation message")).toHaveValue(new RegExp(`as a farmer for ${village.name}[^]*${email}[^]*/\\?app=live`));
  await expect.poll(() => notices(email)).toEqual([`${email} NOTICE You have been added to Pehle · पहले में आपको जोड़ा गया है`]);
  expect(await seriousViolations(page)).toEqual([]);

  // Sending again straight away is refused, with the reason on screen.
  await page.getByRole("button", { name: `Send invitation to ${name}` }).click();
  await expect(invite).toContainText("An invitation was just sent");
  expect(notices(email)).toHaveLength(1);
});

// Words on screen in the other language. `allowed` covers names, units and data that people typed.
async function leftovers(page, lang, allowed) {
  return page.evaluate(({ lang, allowed }) => {
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const el = walk.currentNode.parentElement;
      if (!el || el.closest("script, style, .live-lang, [hidden]") || !el.getClientRects().length) continue;
      let text = walk.currentNode.textContent.replace(/https?:\/\/\S+/g, " ");
      for (const word of allowed) text = text.split(word).join(" ");
      if (lang === "hi" ? /[A-Za-z]{3,}/.test(text) : /[\u0900-\u097f]/.test(text)) out.push(text.trim());
    }
    return out;
  }, { lang, allowed });
}

test("live: the whole site reads in Hindi or English, and the choice stays and reaches emails @phone", async ({ page, request }, testInfo) => {
  test.setTimeout(60000);
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  const { admin, email, farm, zone } = await seed(request);
  const typed = ["Low potato", "High wheat", "Test farm", "Test Farmer", "Test village", "Uttar Pradesh", "Agra", email];
  const fixed = ["Pehle", "Open-Meteo", "Synthetic test forecast", "GFS", "ICON", "WhatsApp", "JPEG", "PDF", "IST", "Google", "Gemini"];
  const hi = page.getByRole("button", { name: "हिन्दी" }), en = page.getByRole("button", { name: "English" });

  // Sign-in page and the data notice.
  await page.goto("/?app=live");
  await hi.click();
  expect(await leftovers(page, "hi", fixed)).toEqual([]);
  await page.getByRole("button", { name: "नए किसान? पंजीकरण करें" }).click();
  await expect(page.getByRole("heading", { name: /पंजीकरण/ })).toBeVisible();
  await page.getByRole("button", { name: "मेरा खाता पहले से है" }).click();
  await page.getByLabel("ईमेल").fill(email);
  const before = lastCode(email);
  await page.getByRole("button", { name: "कोड भेजें" }).click();
  await expect(page.getByLabel("कोड")).toBeVisible();
  await page.getByLabel("कोड").fill("000000");
  await page.getByRole("button", { name: "साइन इन", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("कोड गलत है");
  await expect.poll(() => { const c = lastCode(email); return c && c !== before ? c : null; }).not.toBeNull();
  await page.getByLabel("कोड").fill(lastCode(email));
  await page.getByRole("button", { name: "साइन इन", exact: true }).click();
  await expect(page.getByRole("button", { name: /मैं समझ गया/ })).toBeVisible();  // chosen here, kept for an English account
  expect(await leftovers(page, "hi", fixed)).toEqual([]);
  await page.getByRole("button", { name: /मैं समझ गया/ }).click();

  // Open the alert and save a plan, so the job cards, reasons and numbers are on screen too.
  await openPlan(page);
  await page.getByRole("button", { name: "मेरी योजना बनाएँ" }).click();
  await expect(page.getByRole("heading", { name: "आज रात का काम" })).toBeVisible();

  // Every farmer screen, both ways.
  for (const [tab, tabEn] of [["खेत", "My field"], ["आज रात", "Tonight"], ["संदेश", "Messages"], ["मेरा खेत", "My farm"], ["मेरा डेटा", "My data"]]) {
    await page.getByRole("navigation").getByRole("button", { name: tab, exact: true }).click();
    await expect(page.locator("main [aria-busy=true]")).toHaveCount(0);
    // Opening the what-if section adds more sections, so open until none is left.
    await expect(async () => {
      const closed = await page.evaluate(() => [...document.querySelectorAll("details:not([open])")].map(d => { d.open = true; }).length);
      expect(closed + await page.locator("main .skeleton, main [aria-busy=true]").count()).toBe(0);
    }).toPass();
    expect(await leftovers(page, "hi", [...fixed, ...typed]), tab).toEqual([]);
    if (testInfo.project.name === "phone") expect(await page.evaluate(() => document.documentElement.scrollWidth), tab).toBeLessThanOrEqual(360);
    await en.click();
    await expect(page.getByRole("navigation").getByRole("button", { name: tabEn, exact: true })).toBeVisible();
    expect(await leftovers(page, "en", [...fixed, ...typed]), tabEn).toEqual([]);
    await hi.click();
  }
  expect(await seriousViolations(page)).toEqual([]);

  // Saved on the account, so a fresh visit and the next email start in Hindi.
  const token = await page.evaluate(() => sessionStorage.getItem("pehle.live.token"));
  await expect.poll(async () => (await call(request, token, "GET", "/v2/me")).user.language).toBe("hi");
  await page.reload();
  await expect(page.getByRole("navigation").getByRole("button", { name: "संदेश", exact: true })).toBeVisible();

  // Every admin screen in Hindi.
  await page.getByRole("button", { name: "साइन आउट" }).click();
  await signInHindi(page, ADMIN);
  const people = (await call(request, admin, "GET", "/v2/users")).users.flatMap(u => [u.email, u.name]);
  const places = [(await call(request, admin, "GET", "/v2/villages")).villages.flatMap(v => [v.name, v.district, v.state]),
    (await call(request, admin, "GET", "/v2/zones")).zones.map(z => z.name), (await call(request, admin, "GET", "/v2/farms")).farms.map(f => f.name)].flat();
  const names = [...fixed, ...typed, ...people, ...places, zone.name, farm.name].sort((a, b) => b.length - a.length);
  for (const tab of ["आज रात", "खेत", "लोग", "गाँव और क्षेत्र", "फसल नियम", "सेटिंग", "मेरा डेटा"]) {
    await page.getByRole("navigation").getByRole("button", { name: tab, exact: true }).click();
    await expect(page.locator("main [aria-busy=true]")).toHaveCount(0);
    expect(await leftovers(page, "hi", names), tab).toEqual([]);
  }
  await page.getByRole("button", { name: "English" }).click();  // leave the shared admin as other tests expect
  const adminToken = await page.evaluate(() => sessionStorage.getItem("pehle.live.token"));
  await expect.poll(async () => (await call(request, adminToken, "GET", "/v2/me")).user.language).toBe("en");
});

async function signInHindi(page, email) {
  await expect(page.getByRole("heading", { name: "पहले में साइन इन करें" })).toBeVisible();  // My data has an email box too
  await page.getByLabel("ईमेल").fill(email);
  const before = lastCode(email);
  await page.getByRole("button", { name: "कोड भेजें" }).click();
  await expect.poll(() => { const c = lastCode(email); return c && c !== before ? c : null; }).not.toBeNull();
  await page.getByLabel("कोड").fill(lastCode(email));
  await page.getByRole("button", { name: "साइन इन", exact: true }).click();
  await expect(page.getByRole("navigation").or(page.getByRole("button", { name: /मैं समझ गया|I understand/ }))).toBeVisible();
  const accept = page.getByRole("button", { name: /मैं समझ गया|I understand/ });
  if (await accept.isVisible()) await accept.click();
  await expect(page.getByRole("navigation")).toBeVisible();
  await page.getByRole("button", { name: "हिन्दी" }).click();
}

test("farmer can listen to tonight and inbox without acknowledging an alert @phone", async ({ page, request }) => {
  await page.addInitScript(() => {
    window.spoken = [];
    window.voices = ["en-IN", "hi-IN"];
    Object.defineProperty(window, "speechSynthesis", { value: {
      getVoices: () => window.voices.map(lang => ({ lang, localService: true })),
      speak: line => { window.line = line; window.spoken.push([line.lang, line.text]); },
      cancel: () => { window.line = null; },
    } });
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  });
  const { email } = await seed(request);
  await signIn(page, request, email);
  await acceptNotice(page);
  const button = name => page.getByRole("button", { name, exact: true });
  await button("Listen").click();
  await button("Stop").click();
  await button("Listen again").click();
  await page.evaluate(() => { for (let i = 0; i < 30; i++) window.line.onend(); });
  await expect(button("Listen again")).toBeVisible();
  const spoken = await page.evaluate(() => window.spoken.map(s => s[1]).join(" "));
  expect(spoken).toContain("No real warning");
  expect(spoken).toContain("Frost risk");
  expect(spoken).toContain("Low potato");
  await button("हिन्दी").click();
  await button("सुनें").click();
  expect(await page.evaluate(() => window.line.lang)).toBe("hi-IN");
  await button("English").click();
  expect(await page.evaluate(() => window.line)).toBeNull();
  await button("Open messages").click();
  await button("हिन्दी").click();  // a message is read in the language shown, not only the one it was emailed in
  await button("सुनें").click();
  expect(await page.evaluate(() => [window.line.lang, /[\u0900-\u097f]/.test(window.line.text)])).toEqual(["hi-IN", true]);
  await button("English").click();
  await button("Listen").click();
  expect(await page.evaluate(() => [window.line.lang, /[\u0900-\u097f]/.test(window.line.text)])).toEqual(["en-IN", false]);
  await button("Stop").click();
  await expect(button("I have read this")).toBeVisible();
  await page.evaluate(() => { window.voices = []; });
  await button("Listen again").click();
  await expect(page.getByText(/Install an English voice/)).toBeVisible();
});

test("live: a frost alert gives the farmer the demo's steps, with their own fields @phone", async ({ page, request }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  const { email } = await seed(request);
  await signIn(page, request, email);
  await acceptNotice(page);
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const alert = page.getByTestId("live-alert"), work = page.locator(".farm-work"), say = name => page.getByRole("button", { name, exact: true });
  await expect(work).toHaveCount(0);  // like the demo, the steps open with the message
  await say("Open message").click();
  await expect(alert).toContainText("This is a practice alert.");
  await expect(alert).not.toContainText("demo");
  await expect(page.locator(".live-unread")).toHaveCount(0);  // opening the alert also read its message
  await expect(alert).toContainText("Fields at risk");
  await expect(alert).toContainText("Forecast from");
  // Nothing else crowds the alert. The next tab appears once the message is open, and its button leads there.
  const field = page.getByRole("navigation").getByRole("button", { name: "My field" });
  await expect(field).toBeVisible();
  await expect(page.locator(".night-scene, .farm-work, .plant-check")).toHaveCount(0);
  await page.getByRole("button", { name: /^See what to do/ }).click();
  await expect(field).toHaveAttribute("aria-current", "page");
  await expect(alert).toHaveCount(0);
  await page.goBack();
  await expect(alert).toBeVisible();
  await page.goForward();

  // 1. What you have. With nobody to help there is no job, and the reason names the farmer's field.
  await expect(work.getByRole("heading", { name: "What do you have tonight?" })).toBeVisible();
  await expect(work.getByText("2 fields", { exact: true })).toHaveCount(0);  // the farm has two, so "all" or one
  for (let i = 0; i < 24 && await say("Fewer people").isEnabled(); i++) await say("Fewer people").click();
  await say("Make my plan").click();
  await expect(work).toContainText("Your other fields");
  await expect(work.getByTestId("schedule-skip-A")).toContainText("Potato · Low potato");
  await say("👥 Change people or pump").click();
  for (let i = 0; i < 3; i++) await say("More people").click();
  await say("Make my plan").click();

  // 2. Do the work, then tell the app the pump has stopped.
  await expect(work.getByRole("heading", { name: "Tonight’s work" })).toBeVisible();
  await expect(work).not.toContainText("The forecast changed");
  await work.getByText("Numbers and details").click();
  await expect(work.getByTestId("impact-dashboard")).toContainText("Revised (P2)");
  await expect(work).toContainText("Where the danger levels come from");
  await fits();
  expect(await seriousViolations(page)).toEqual([]);
  if (await say("💧 Pump is not working").isVisible()) {
    await say("💧 Pump is not working").click();
    const spans = work.locator(".tw-outage input[type=radio]");
    if (await spans.count()) {
      await spans.last().check({ force: true });
      await say("Make a new plan").click();
      await expect(work.getByTestId("outage-note")).toContainText("Pump off");
    }
  }

  // Finished work waits on the phone while there is no network.
  const done = work.getByRole("button", { name: /^Done/ });
  if (await done.count()) {
    await page.context().setOffline(true);
    try {
      await done.first().click();
      await expect(work.getByText("Waiting to sync")).toBeVisible();
    } finally { await page.context().setOffline(false); }
    await expect(work).toContainText("Marked done at");
  }
  await page.reload();
  await expect(work).toBeVisible();
  await expect(work.getByRole("button", { name: "Print or save farm report" })).toBeVisible();

  // Practice weather can skip to the morning check, and back.
  await say("Skip to morning").click();
  await expect(work.getByRole("heading", { name: "Good morning. Check your fields" })).toBeVisible();
  await expect(page.getByText("Practice: this shows the next morning.")).toBeVisible();
  await work.getByRole("radio", { name: "I see a change" }).first().check({ force: true });
  await say("Save what I saw").click();
  await say("Make claim document").click();
  await expect(page.getByTestId("claim-doc")).toContainText("PRACTICE RECORD");
  await fits();
  expect(await seriousViolations(page)).toEqual([]);
  await say("Back to tonight").click();
  await expect(work.getByRole("heading", { name: "Tonight’s work" })).toBeVisible();

  // The plant photo helper is here too.
  await page.getByText("Is a plant sick? Ask with a photo").click();
  await expect(page.getByText(/The AI helper is not set up|Photo of the sick part/).first()).toBeVisible();
  // Each question and tool appears once: no second "what you have", comparison, layout or list of nights.
  await page.getByText("More: temperatures, plan comparison and past nights").click();
  await page.evaluate(() => document.querySelectorAll("details").forEach(d => { d.open = true; }));
  const titles = await page.locator("main").locator("h2, h3, summary").allInnerTexts();
  expect(titles.filter((x, i) => titles.indexOf(x) !== i)).toEqual([]);
  expect(titles.filter(x => /Compare/.test(x))).toEqual(["Compare strategies & pump outages"]);
  await expect(page.getByText(/what-if scenario|Compare multiple nights|Farm layout/)).toHaveCount(0);
  expect((await page.locator("main").innerText()).match(/.{0,40}\bdemo\b.{0,40}/gi)).toBeNull();
  await fits();
  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(page.getByRole("navigation").getByRole("button", { name: "खेत", exact: true })).toBeVisible();
  await page.evaluate(() => document.querySelectorAll("details").forEach(d => { d.open = true; }));
  expect(await leftovers(page, "hi", ["Low potato", "High wheat", "Test farm", "Test Farmer", "Pehle", "Open-Meteo", "GFS", "ICON", "IST",
    "Synthetic test forecast", "Google", "Gemini"])).toEqual([]);
  expect(await seriousViolations(page)).toEqual([]);
});

test("live farm comparison, work log and hourly estimates @phone", async ({ page, request }) => {
  const { email } = await seed(request);
  await signIn(page, request, email);
  await acceptNotice(page);
  await openPlan(page);
  const more = page.getByText("More: temperatures, plan comparison and past nights");
  await more.click();
  await page.getByText("Hourly field temperatures & evidence").click();
  await expect(page.locator(".work-hours li")).toHaveCount(9);
  await page.getByText("Compare strategies & pump outages").click();
  await page.getByLabel("Pump unavailable for part of the night").check();
  await page.getByLabel("Off at (IST)").selectOption("0");
  await page.getByLabel("Back at (IST)").selectOption("10");
  await page.getByLabel("Total work hours").fill("12");
  await page.getByLabel("People", { exact: true }).fill("3");
  await page.getByRole("button", { name: "Compare plans" }).click();
  await expect(page.locator(".work-choice")).toHaveCount(5);
  await expect(page.locator(".work-preview")).toContainText("0 pump h");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.getByRole("button", { name: "Save tonight’s plan" }).click();
  // The saved plan is the same one the farmer's step 2 shows.
  const work = page.locator(".farm-work");
  await expect(work.getByRole("heading", { name: "Tonight’s work" })).toBeVisible();
  await work.getByText("Numbers and details").click();
  await expect(work.getByTestId("resource-summary")).toContainText("12 h");
  await page.reload();
  await expect(work.getByRole("button", { name: "Print or save farm report" })).toBeVisible();
  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(work.getByRole("heading", { name: "आज रात का काम" })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});

test("live: a night without frost shows the calm farm, with no plan tab @phone", async ({ page, request }) => {
  const { admin, email, farm } = await seed(request);
  const { farm: now } = await call(request, admin, "GET", `/v2/farms/${farm.farm_id}`);
  const { name, crop, stage, position, area_acres, value_inr } = now.fields.find(f => f.name === "High wheat");
  await call(request, admin, "PUT", `/v2/farms/${farm.farm_id}`, { revision: now.revision, name: now.name, zone_id: now.zone_id,
    resources: now.resources, fields: [{ name, crop, stage, position, area_acres, value_inr }] });
  await signIn(page, request, email);
  await acceptNotice(page);
  await expect(page.getByTestId("live-clear")).toBeVisible();
  await expect(page.getByTestId("live-alert")).toHaveCount(0);
  await expect(page.getByRole("navigation").getByRole("button", { name: "My field" })).toHaveCount(0);
  await expect(page.locator(".farm-work, .plant-check, .live-farm details")).toHaveCount(0);
  // The farm drawing shows the calm night too: the field, its forecast, and no frost at any hour.
  const scene = page.locator(".night-scene");
  await expect(scene.getByRole("listitem")).toContainText("High wheat");
  for (let hour = 0; hour <= 8; hour++) {
    await scene.getByLabel("Time of night").fill(String(hour));
    await expect(scene.locator('[data-frost="true"]')).toHaveCount(0);
  }
  await expect(scene.getByTestId("scene-clock")).toHaveText("5:00 AM");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect(await seriousViolations(page)).toEqual([]);
});

test("live: a visitor tries the farmer and admin sides without an email @phone", async ({ page, request }, testInfo) => {
  if (testInfo.project.name === "phone") await page.setViewportSize({ width: 360, height: 800 });
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const { farm, email } = await seed(request);  // a real farm that must stay out of sight
  const mailBefore = fs.readFileSync(OUTBOX, "utf8");
  await page.goto("/?app=live");
  await fits();
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole("button", { name: "Try as a farmer" }).click();
  await expect(page.getByText("Demo copy · made-up farmers")).toBeVisible();
  await page.getByRole("button", { name: "Open message", exact: true }).click();
  await page.getByRole("button", { name: /^See what to do/ }).click();
  // Three named fields, the highest one under the clock: no label may cover the heading, the clock or another label.
  const size = page.viewportSize();
  for (const width of [360, 660, 800, 960, 1040, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.locator(".night-scene").evaluate(scene => {
      const boxes = q => [...scene.querySelectorAll(q)].map(e => e.getBoundingClientRect());
      const labels = boxes(".ns-view li"), head = boxes("header h2, .ns-sim, .ns-clock strong, .ns-clock span");
      const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      return labels.length === 3 ? labels.filter((a, n) => head.some(b => hit(a, b)) || labels.slice(n + 1).some(b => hit(a, b))).length : "labels missing";
    }), `night drawing at ${width}px`).toBe(0);
  }
  await page.setViewportSize(size);
  await page.getByRole("button", { name: "Make my plan" }).click();
  await expect(page.locator(".farm-work").getByRole("heading", { name: "Tonight’s work" })).toBeVisible();
  await fits();

  // The admin of the same copy sees what the farmer just did, and nobody real.
  await page.getByRole("button", { name: "See as admin" }).click();
  await expect(page.locator("#board tr", { hasText: "Ramesh's farm" })).toContainText(/read \d/);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download report (PDF)" }).click();
  const report = fs.readFileSync(await (await download).path(), "latin1");
  for (const words of ["Tonight report", "Ramesh Kumar", "Mohan Singh", "Waiting for approval"]) expect(report).toContain(`(${words})`);
  expect(report).not.toContain("@example.org");
  await page.getByRole("button", { name: "People", exact: true }).click();
  await page.getByRole("button", { name: "Approve Mohan Singh" }).click();
  await expect(page.locator("#requests")).toContainText("No requests waiting");
  await expect(page.locator("main")).not.toContainText(email);
  const invite = page.locator("#invite");
  await invite.getByLabel("Name").fill("Visitor");
  await invite.getByLabel("Email").fill("visitor@example.org");
  await invite.getByLabel("Khandauli").check();
  await invite.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(page.getByTestId("invite-result")).toContainText("The demo sends no email");
  await fits();
  expect(await seriousViolations(page)).toEqual([]);

  // In Hindi too, and leaving ends the visit.
  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(page.getByText("डेमो कॉपी")).toBeVisible();
  await page.getByRole("button", { name: "किसान की तरह देखें" }).click();
  await expect(page.getByRole("heading", { name: "Ramesh's farm" })).toBeVisible();
  await page.getByRole("button", { name: "साइन आउट" }).click();
  await expect(page.getByRole("button", { name: "किसान बनकर देखें" })).toBeVisible();
  expect(fs.readFileSync(OUTBOX, "utf8")).toBe(mailBefore);
  expect(farm.farm_id).toBeTruthy();
});
