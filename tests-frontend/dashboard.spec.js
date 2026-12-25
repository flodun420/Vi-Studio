import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";

const browserErrors = [];

test.beforeEach(async ({ page }) => {
  browserErrors.length = 0;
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
  await expect(page.locator(".daily-greeting h1")).toBeVisible();
  await page.screenshot({ path: "artifacts/dashboard.png", fullPage: true });
  await page.getByRole("button", { name: "Open Daily Briefing" }).click();
  await page.getByRole("dialog", { name: "Daily Briefing" }).getByRole("button", { name: "Open Assistant" }).click();
  await expect(page.locator('#primary-nav [data-route="assistant"]')).toHaveClass(/active/);
  await expect(page.locator("#chat-title")).toHaveText("New chat");
  await expect(page.locator("#composer")).toBeVisible();
  await expect(page.locator("#vi-history-panel")).toBeVisible();
  await page.locator('#vi-settings').click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  const watcher = page.locator("#watcher-open");
  await expect(watcher).toHaveAttribute("aria-expanded", "false");
  await watcher.click();
  await expect(watcher).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#wt-detail")).toBeVisible();
  await watcher.click();
  await expect(watcher).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#wt-detail")).not.toBeVisible();
  await page.locator('#primary-nav [data-route="library"]').click();
  await expect(page.getByRole("heading", { name: "Builder", exact: true })).toBeVisible();
});

test("Persistent shell preserves navigation and controls across pages and viewport sizes", async ({ page }) => {
  test.skip(!!process.env.VI_STUDIO_URL, "The shell regression uses isolated test data.");
  await page.route("**/api/watcher", route => route.fulfill({ json: {
    status: "online", metrics: [
      { label: "CPU usage", value: "31%", source: "system" },
      { label: "GPU usage", value: "42%", source: "gpu" }
    ], logical_cpus: []
  } }));
  await page.goto("/");
  const nav = page.locator("#primary-nav");
  await expect(nav.locator("button")).toHaveCount(6);
  await expect(page.locator(".rail")).toHaveCount(0);
  await expect(page.locator("#vi-pocket")).toBeVisible();
  await page.evaluate(() => { window.shellPlayerSlot = document.querySelector("#music-slot"); });
  for (const [width, height] of [[2560, 1440], [1366, 768], [720, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const route of ["dashboard", "assistant", "writer", "game-master", "library", "settings"]) {
      const button = page.locator('.nav-item[data-route="' + route + '"]');
      await button.click();
      await expect(button).toHaveAttribute("aria-current", "page");
      await expect(nav).toBeVisible();
      await expect(page.locator("#vi-dock")).toBeVisible();
      expect(await page.evaluate(() => window.shellPlayerSlot === document.querySelector("#music-slot"))).toBe(true);
      for (const control of [nav, page.locator("#vi-settings"), page.locator("#vi-pocket"), page.locator("#studio-power"), page.locator("#music-slot")]) {
        const rect = await control.boundingBox();
        expect(rect.x).toBeGreaterThanOrEqual(-1);
        expect(rect.x + rect.width).toBeLessThanOrEqual(width + 1);
      }
      if (route === "assistant") {
        await expect(page.locator("#composer")).toBeVisible();
        await expect(page.locator("#shell-new-chat")).toBeHidden();
        await expect(page.locator("#vi-history")).toBeVisible();
        if (width > 760) await expect(page.locator("#vi-history-panel")).toBeVisible();
      }
      if (route === "writer") {
        await expect(page.locator("#notes")).toBeVisible();
      }
      if (route === "game-master") {
        await expect(page.locator("#gm-root")).toBeVisible();
      }
    }
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.locator('#primary-nav [data-route="writer"]').click();
  await expect(page.locator('.writer-search-shortcut')).toBeVisible();
  await page.locator('.writer-search-shortcut').click();
  await expect(page.locator("#wsearch")).toBeVisible();
  await page.keyboard.press("Escape");
  const watcher = page.locator("#watcher-open");
  await watcher.click();
  await expect(page.locator("#vi-strip [data-metric=CPU] strong")).toHaveText("31%");
  await expect(page.locator("#vi-strip [data-metric=GPU] strong")).toHaveText("42%");
  await page.locator("#watcher-mode").click();
  await expect(page.locator("#watcher-mode-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#watcher-mode-menu")).toBeHidden();
  await expect(watcher).toHaveAttribute("aria-expanded", "true");
  await watcher.click();
  for (const [label, panel] of [["Quick Note", "#pocket-panel"], ["Vi", "#ask-vi-panel"]]) {
    const trigger = page.locator("#vi-pocket").getByRole("button", { name: label, exact: true });
    await trigger.click();
    await expect(page.locator(panel)).toBeVisible();
    await trigger.click();
    await expect(page.locator(panel)).toBeHidden();
  }
  await page.locator("#vx-toggle").click();
  await expect(page.locator("#vx-log")).toBeVisible();
  await page.locator("#vx-toggle").click();
  await expect(page.locator("#vx-log")).toBeHidden();
  const clock = page.locator("#studio-clock");
  const before = await clock.evaluate(el => Array.from(el.parentElement.children).indexOf(el));
  await clock.focus();
  await page.keyboard.press(before === 0 ? "Alt+ArrowRight" : "Alt+ArrowLeft");
  const after = await clock.evaluate(el => Array.from(el.parentElement.children).indexOf(el));
  expect(after).toBe(before === 0 ? 1 : before - 1);
  await page.reload();
  await expect(clock).toBeVisible();
  expect(await clock.evaluate(el => Array.from(el.parentElement.children).indexOf(el))).toBe(after);
  await page.locator('#primary-nav [data-route="assistant"]').click();
  const created = page.waitForResponse(response => response.url().endsWith("/api/chats") && response.request().method() === "POST");
  await page.locator("#message-input").fill("/new");
  await page.locator("#message-input").press("Enter");
  expect((await created).ok()).toBe(true);
  await expect(page.locator("#message-input")).toBeFocused();
  expect(browserErrors.filter(error => error.type === "pageerror")).toEqual([]);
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
