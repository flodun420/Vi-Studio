---
name: vi-regression-testing
description: "Use when validating Vi Studio behavior after code changes or preparing a release handoff."
---

# Vi Regression Testing

## Test surface

Run `python3 -m unittest discover -s tests -v` and `python3 -m py_compile backend/app.py backend/integrations.py` from `Vi-Studio/`. Use temporary databases and dummy-only secrets. The encrypted vault test exercises real AES-GCM/scrypt filesystem behavior.

For integrations, distinguish mocks from live service tests. Check model/tool permission defaults, vault exclusivity, Bridge allowlists, Watcher truthfulness, voice resource cleanup, chat persistence, and responsive states. If browser automation or the host services are unavailable, record the exact blocker instead of marking end-to-end checks passed.
