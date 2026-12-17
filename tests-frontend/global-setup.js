import fs from "node:fs/promises";

export default async function globalSetup() {
  await fs.mkdir(".dev-run", { recursive: true, mode: 0o700 });
  await fs.mkdir("artifacts", { recursive: true, mode: 0o700 });
  await fs.writeFile(".dev-run/browser-errors.json", "[]\n", { mode: 0o600 });
}
