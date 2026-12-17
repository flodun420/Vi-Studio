---
name: systematic-debugging
description: "Use when diagnosing Vi Studio failures across browser, backend, Open WebUI, Vi Bridge, KDE, or Podman."
---

# Systematic Debugging

## Workflow

Separate observations from hypotheses. Trace the request from browser to Vi Studio backend to the named upstream, recording status codes and sanitized error classes only. Never print API keys, master passwords, authorization headers, or audio content.

Before edits, make a timestamped backup of touched project files. Prefer read-only checks first, then a small fix tied to a confirmed cause. Avoid repeated speculative environment changes. Reproduce using dummy credentials and isolated data when possible; state clearly when sandbox networking prevents live verification.
