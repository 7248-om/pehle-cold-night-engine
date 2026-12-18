// Only use against a dedicated synthetic demo. The tests create replay records.
import local from "./playwright.config.js";

const origin = new URL(process.env.PEHLE_SITE_URL);
if (origin.protocol !== "https:" || !(origin.hostname.endsWith(".cloudfront.net") || origin.hostname.endsWith(".execute-api.ap-southeast-2.amazonaws.com"))) {
  throw new Error("Expected the HTTPS AWS demo URL");
}
export default {
  ...local,
  webServer: undefined,
  use: { baseURL: origin.origin, channel: "chrome", trace: "off" },
  expect: { timeout: 15000 },
  timeout: 150000,
};
