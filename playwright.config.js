import { defineConfig } from "@playwright/test";

const targetURL = process.env.VI_STUDIO_URL;

export default defineConfig({
  testDir: "./tests-frontend",
  fullyParallel: false,
  // Every spec uses the same isolated SQLite test database through one backend.
  // Keep workers serial so tests cannot overwrite each other's local fixtures.
  workers: 1,
  reporter: "list",
  outputDir: "./test-results",
  use: {
    baseURL: targetURL || "http://127.0.0.1:8777",
    browserName: "chromium",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions: { chromiumSandbox: true }
  },
  webServer: targetURL ? undefined : {
    command: "bash scripts/dev-test-server.sh",
    url: "http://127.0.0.1:8777",
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: "ignore",
    stderr: "pipe"
  },
  globalSetup: "./tests-frontend/global-setup.js"
});
