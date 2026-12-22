# Vi Core 1.8

The backend declares the shared catalogue in backend/vi_core.py. The loopback server embeds public metadata in web/vi-core.js at response time. No provider, database migration or background process is needed.

## Trusted UI modules

Register a stable ID with window.viCore.register(id, hooks, open). Hooks are mount, open, suspend, resume, close and dispose. Call the returned setOpen(boolean) when visibility changes and dispose() when removing a module. track(id, node, attribute, hooks) observes hidden or aria-expanded and returns a cleanup function. A module that starts hidden in a background tab may suspend before its first open. Keep hooks synchronous and clean up timers and requests on suspension. The shell owns the four permanent widgets.

Use snapshot() for current state. on(event, listener) returns an unsubscribe function. Events are state, lifecycle, module.error, command.started and command.finished. Command events contain metadata and outcome only. Subscriber failures do not interrupt other listeners.

Only explicit interface shortcuts go through run(shortcut, source). Source is assistant or widget. The immutable request carries version, id, capability and source. Context contains only route and visibility. Register a new shortcut in SHORTCUTS and implement its handler in mountViPresets. Unknown commands are refused. Never pass model or document output to run. The browser registry is not a security boundary or an extension sandbox.

## Server policy

Model capabilities require exact boolean grants. Local Bridge execution checks permission in Python. Streamed tool calls use the intersection of initial and current grants. This does not revoke work already delegated to external providers. No general-purpose command execution endpoint was added.

Opening the Studio page sets an HttpOnly, SameSite=Strict cookie for /api/ valid for the current process. The cookie is a local session guard, not a user account or protection against programs on this computer. Use the same host and port for every request. Writes require the exact Origin. The build probe stays public for launchers. The legacy launcher uses its own token. On restart reload the app to renew the cookie. On port 8782 Local services checks availability only.

This release provides foundations. Autonomous planning, tool creation, and permission delegation to third-party modules are outside this version.
