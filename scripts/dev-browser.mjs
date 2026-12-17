import { chromium } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const baseURL = process.env.VI_STUDIO_URL || "http://127.0.0.1:8778";
const profile = path.resolve(".dev-profile");
const errors = [];
await fs.mkdir(profile, { recursive: true, mode: 0o700 });
await fs.mkdir("artifacts", { recursive: true, mode: 0o700 });
await fs.chmod(profile, 0o700);
await fs.chmod("artifacts", 0o700);
const context = await chromium.launchPersistentContext(profile, {
  headless: process.env.VI_STUDIO_HEADED !== "1",
  chromiumSandbox: true,
  viewport: { width: 1440, height: 1000 },
  acceptDownloads: false
});
const page = context.pages()[0] || await context.newPage();
process.once("SIGINT", () => { void context.close(); });
const clean = value => String(value).replace(/https?:\/\/[^\s"']+/g, raw => {
  try { const url = new URL(raw); return `${url.origin}${url.pathname}`; } catch { return "[url]"; }
}).replace(/(?:Bearer|X-API-Key)\s+\S+/gi, "[redacted header]").slice(0, 500);
page.on("pageerror", error => errors.push({ type: "pageerror", message: clean(error.message) }));
page.on("console", message => {
  if (message.type() === "error") {
    const location = message.location();
    errors.push({ type: "console", message: clean(message.text()), source: clean(location.url), line: location.lineNumber });
  }
});
page.on("requestfailed", request => errors.push({ type: "requestfailed", url: clean(request.url()), error: clean(request.failure()?.errorText || "failed") }));
page.on("response", response => { if (response.status() >= 400) errors.push({ type: "http", status: response.status(), url: clean(response.url()) }); });
try {
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });
  try {
    await page.screenshot({ path: "artifacts/dashboard.png" });
  } catch (error) {
    errors.push({ type: "screenshot", message: clean(error.message) });
  }
  console.log(`Opened Dashboard: ${baseURL}`);
  console.log(process.env.VI_STUDIO_HEADED === "1"
    ? "Use the browser window to inspect Vi Studio; press Ctrl+C in this terminal to close it."
    : "Browser smoke session is running headless; press Ctrl+C in this terminal to close it.");
  await new Promise(resolve => page.on("close", resolve));
} finally {
  await fs.writeFile(".dev-run/browser-errors.json", `${JSON.stringify(errors, null, 2)}\n`, { mode: 0o600 });
  await context.close();
}
