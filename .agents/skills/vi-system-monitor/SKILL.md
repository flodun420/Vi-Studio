---
name: vi-system-monitor
description: "Use when implementing or diagnosing real telemetry or authorized desktop actions through Vi Bridge."
---

# Vi System Monitor

## Verified interfaces

The existing Bridge source is `~/vi-assistant/main.py`. It defines authenticated `GET /`, `/system`, `/gpu`, `/temperatures`, `/report`, `/applications`, and allowlisted `/applications/open` and `/applications/close` routes on 127.0.0.1:8765. Authentication uses `X-API-Key`, held by Vi Studio's credential store. The old widget sent `tool_ids: ["vi_system_monitor"]` and `params: {function_calling: "legacy"}` to Open WebUI.

## Safety and verification

- Read telemetry from the Bridge report; label missing sensors unavailable and do not invent values.
- Use only fixed Bridge routes and application IDs returned by `/applications`; never run model-generated shell text.
- Closing an app requires Bridge's `full_control` permission. Treat a successful Bridge response as an accepted request, not proof a GUI window appeared.
- Grant monitor and application control per model; new model permissions default off.
- Verify authenticated calls on the user's actual session before claiming host telemetry or control works.
