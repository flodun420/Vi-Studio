import fs from "node:fs/promises";

export default async function globalSetup() {
  await fs.mkdir(".dev-run", { recursive: true, mode: 0o700 });
  await fs.mkdir("artifacts", { recursive: true, mode: 0o700 });
  await fs.writeFile(".dev-run/browser-errors.json", "[]\n", { mode: 0o600 });
  // The databases of this run are of no use after it.
  const ports = process.env.VI_STUDIO_URL ? [] : process.env.VI_TEST_PORTS.split(",");
  return () => Promise.all(ports.map(port => fs.rm(".dev-data/test-" + port, { recursive: true, force: true })));
}
