// Browser test of the golden path (T8.1). Uses the local Moto replay only; no AWS, nothing sent.
//   npx playwright test            (starts the API and web servers if they are not running)
import { defineConfig, devices } from "@playwright/test";
import os from "node:os";
import path from "node:path";

// Live mode runs against a throwaway store with a synthetic forecast: no Open-Meteo, no email.
export const LIVE_DIR = path.join(os.tmpdir(), "pehle-live-e2e");
const python = "../backend/.venv/bin/python ../backend/local_demo.py";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:5173", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] }, grep: /@phone/ },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 } }, grep: /@tablet/ },
  ],
  webServer: [
    { command: `rm -rf "${LIVE_DIR}" && ${python} bootstrap-admin e2e-admin@example.org "E2E Admin" && ${python}`,
      url: "http://127.0.0.1:8765/local/status",
      env: { ...process.env, PEHLE_WHATSAPP: "off", PEHLE_LIVE_DIR: LIVE_DIR, PEHLE_LIVE_OUTBOX: path.join(LIVE_DIR, "outbox.log"),
        PEHLE_LIVE_FAKE_FORECAST: "cold", PEHLE_LIVE_REFRESH_MINUTES: "0", PEHLE_SITE_URL: "https://pehle.example.org", PEHLE_LIVE_CODES_PER_WINDOW: "100" },
      reuseExistingServer: true, timeout: 60_000 },
    { command: "npx vite --port 5173 --strictPort", url: "http://localhost:5173", reuseExistingServer: true },
  ],
});
