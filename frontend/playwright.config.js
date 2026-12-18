// Browser test of the golden path (T8.1). Uses the local Moto replay only; no AWS, nothing sent.
//   npx playwright test            (starts the API and web servers if they are not running)
import { defineConfig, devices } from "@playwright/test";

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
    { command: "../backend/.venv/bin/python ../backend/local_demo.py", url: "http://127.0.0.1:8765/local/status",
      env: { ...process.env, PEHLE_WHATSAPP: "off" },
      reuseExistingServer: true, timeout: 60_000 },
    { command: "npx vite --port 5173 --strictPort", url: "http://localhost:5173", reuseExistingServer: true },
  ],
});
