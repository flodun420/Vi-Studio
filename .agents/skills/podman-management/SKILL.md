---
name: podman-management
description: "Use when inspecting or changing the existing Vi Studio, Open WebUI, Ollama, or Kokoro Podman deployment."
---

# Podman Management

## Existing services

The user reports containers `vi-webui`, `vi-ollama`, and `vi-kokoro`; services are expected on ports 3000, 11434, and 8880. Preserve existing volumes and data. Do not reinstall working services, delete containers, or enable boot autostart.

## Guidance

- Begin with read-only `podman ps`, inspect, port, and volume checks. Use rootless Podman as the logged-in user.
- The current sandbox previously showed a stale pause PID and a read-only `/run/user/1000/libpod` path; treat that as a sandbox limitation, not evidence that host containers are broken.
- Confirm which network namespace runs Vi Studio before assuming `127.0.0.1` reaches a host service.
- Ask before destructive container or volume operations; preserve recovery instructions.
