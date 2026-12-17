---
name: bazzite-kde-integration
description: "Use when working with host desktop launch, KDE Wallet, Wayland permissions, or Bazzite session integration."
---

# Bazzite Kde Integration

## Environment and constraints

The target is Bazzite, KDE Plasma 6, Wayland, user `flow`; Brave is installed as Flatpak. Vi Studio should run manually in the desktop user's session. The Vi Bridge project is `~/vi-assistant/` and its desktop actions are implemented there.

## Guidance

- Do not alter/delete KDE wallets, disable security settings, or assume the Codex process shares the user's D-Bus or Wayland session.
- Use the existing encrypted local vault as the default. System keyring access is an explicit optional mode.
- Diagnose session variables, portal permissions, launcher environment, and Bridge process ownership before changing launch behavior.
- Verify desktop actions from the live KDE session; do not equate Popen acceptance with a visible application window.
