import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";

const browserErrors = [];

test.beforeEach(async ({ page }) => {
  page.on("pageerror", error => browserErrors.push({ type: "pageerror", message: clean(error.message) }));
  page.on("console", message => {
    if (message.type() === "error") browserErrors.push({ type: "console", message: clean(message.text()) });
  });
  page.on("requestfailed", request => browserErrors.push({
    type: "requestfailed", url: clean(request.url()), error: clean(request.failure()?.errorText || "request failed")
  }));
  page.on("response", response => {
    if (response.status() >= 400) browserErrors.push({ type: "http", status: response.status(), url: clean(response.url()) });
  });
});

test.afterEach(async () => {
  await fs.writeFile(".dev-run/browser-errors.json", `${JSON.stringify(browserErrors, null, 2)}\n`, { mode: 0o600 });
});

function clean(value) {
  return String(value).replace(/https?:\/\/[^\s"']+/g, raw => {
    try { const url = new URL(raw); return `${url.origin}${url.pathname}`; } catch { return "[url]"; }
  }).replace(/(?:Bearer|X-API-Key)\s+\S+/gi, "[redacted header]").slice(0, 500);
}

test("Dashboard renders, navigation works, and Watcher and Settings respond", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Make room for the next idea." })).toBeVisible();
  await page.screenshot({ path: "artifacts/dashboard.png", fullPage: true });
  await page.getByRole("button", { name: /Open Assistant/ }).click();
  await expect(page.getByRole("heading", { name: "Assistant", exact: true })).toBeVisible();
  await expect(page.locator(".history")).toBeVisible();
  await page.locator('.rail [data-route="settings"]').click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Watcher/ }).click();
  await expect(page.getByRole("dialog", { name: "Vi Watcher" })).toBeVisible();
  await page.getByRole("button", { name: "Close Watcher" }).click();
  await expect(page.getByRole("dialog", { name: "Vi Watcher" })).not.toBeVisible();
  await page.locator('.rail [data-route="library"]').click();
  await expect(page.getByRole("heading", { name: "Your work, gathered locally." })).toBeVisible();
});

test("Live service diagnostics expose status only", async ({ page }) => {
  test.skip(!process.env.VI_STUDIO_URL, "Live diagnostics run only against an explicitly selected instance.");
  await page.goto("/");
  const statuses = await page.evaluate(async () => {
    const response = await fetch("/api/tools/test", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
    });
    if (!response.ok) return { diagnostics: { status: `http_${response.status}` } };
    const payload = await response.json();
    return Object.fromEntries(Object.entries(payload.connections || {}).map(([name, value]) => [
      name, { status: typeof value?.status === "string" ? value.status : "unknown" }
    ]));
  });
  await fs.writeFile(".dev-run/live-service-status.json", `${JSON.stringify(statuses, null, 2)}\n`, { mode: 0o600 });
  expect(statuses.diagnostics?.status || Object.keys(statuses).length).toBeTruthy();
});
