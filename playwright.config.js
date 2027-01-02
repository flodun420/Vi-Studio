import net from "node:net";
import os from "node:os";
import { defineConfig } from "@playwright/test";

const targetURL = process.env.VI_STUDIO_URL;

// One test server for each worker, each with its own port and database (scripts/dev-test-server.sh):
// files run side by side and never see each other's data. The ports are free ones, chosen once per run;
// each worker reads this file again, finds them in the environment, and takes its own with TEST_PARALLEL_INDEX.
const freePort = () => new Promise((resolve, reject) => {
  const probe = net.createServer().once("error", reject);
  probe.listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});
if (!process.env.VI_TEST_PORTS) {
  const count = targetURL ? 1 : Number(process.env.VI_TEST_WORKERS) || Math.max(1, Math.floor(os.availableParallelism() / 2));
  const ports = new Set();
  while (ports.size < count) ports.add(await freePort());
  process.env.VI_TEST_PORTS = [...ports].join(",");
}
const ports = process.env.VI_TEST_PORTS.split(",");
const urls = ports.map(port => "http://127.0.0.1:" + port);

export default defineConfig({
  testDir: "./tests-frontend",
  fullyParallel: false,
  // The tests of one file share a database, so they stay in order; VI_TEST_WORKERS changes how many files run at once.
  workers: targetURL ? 1 : ports.length,
  // On GitHub a test that fails once and then passes is listed as "flaky" and does not block: it still needs repair.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "list" : "dot",
  outputDir: "./test-results/" + ports[0],
  use: {
    baseURL: targetURL || urls[process.env.TEST_PARALLEL_INDEX || 0],
    browserName: "chromium",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions: { chromiumSandbox: true }
  },
  webServer: targetURL ? undefined : ports.map((port, i) => ({
    command: "bash scripts/dev-test-server.sh",
    env: { VI_TEST_PORT: port, VI_TEST_LOG: ".dev-run/test-server-" + port + ".log", VI_TEST_RUN: String(process.pid) },
    url: urls[i],
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: "ignore",
    stderr: "pipe"
  })),
  globalSetup: "./tests-frontend/global-setup.js"
});
