---
name: vi-regression-testing
description: "Use when validating Vi Studio behavior after code changes or preparing a release handoff."
---

# Vi Regression Testing

"Tests" in `AGENTS.md` says at which level a check belongs and which command to run.

Report mocks and live services apart. Before a release, also check: permissions of a new model (off by default), vault or keyring but never both, the Bridge's own list of applications, what Vi Watcher shows when a sensor is missing, the microphone freed on every way out of a voice chat, and conversations after a restart. When a service or the browser is not available, write what blocked instead of marking the check as passed.
