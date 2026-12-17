---
name: openwebui-integration
description: "Use when changing model discovery, streaming chat, tool calling, or audio requests to Open WebUI."
---

# Openwebui Integration

## Current integration

The backend uses `OPEN_WEBUI = http://127.0.0.1:3000`, Bearer credentials from the selected credential store, `/api/models`, `/api/v1/models`, and `/api/chat/completions`. The original widget used `tool_ids: ["vi_system_monitor"]` with `params.function_calling=legacy`. Transcription uses `/api/v1/audio/transcriptions`.

## Guidance

- Preserve exact model IDs from server responses; do not infer availability from display names.
- Gate monitor tools per model. Keep new models, especially cloud models, unauthorized until explicitly enabled.
- Treat API version and installed Open WebUI tool behavior as unknown until verified against the live instance; mock tests are not compatibility proof.
- Do not expose Bearer values in responses, diagnostics, or logs. Keep chat history out of requests to another model unless the existing confirmation flow approves it.
