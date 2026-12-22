"""Vi Core 1.8: trusted declarations, model grants and loopback request policy."""
from http.cookies import SimpleCookie, CookieError
import secrets
from types import MappingProxyType

# Identifiers are stable. Only UI operations have a shortcut. Descriptions never
# become executable input. No endpoint accepts modules, code or new grants here.
SHORTCUTS = (
    ("go.dashboard", "/go dashboard", "Open Dashboard"),
    ("go.assistant", "/go assistant", "Open Assistant"),
    ("go.writer", "/go writer", "Open Writer"),
    ("go.game-master", "/go game-master", "Open Game Master"),
    ("go.library", "/go library", "Open Builder"),
    ("go.settings", "/go settings", "Open Settings"),
    ("watcher.show", "/watcher", "Show Watcher"),
    ("workspace.release", "/unload", "Free memory"),
    ("assistant.new", "/new", "New conversation"),
    ("core.help", "/help", "Show commands"),
    ("note.show", "/note", "Open Quick Note"),
    ("vi.show", "/ask", "Open Vi"),
    ("writer.save", "/save", "Save Writer document"),
    ("writer.search", "/search", "Search in Writer"),
    ("logs.errors", "/log errors", "Show log errors"),
    ("logs.all", "/log all", "Show activity"),
)
POLICY = MappingProxyType({
    "system.report": "system_monitor",
    "application.open": "application_control",
    "application.close": "application_control",
})


def catalog():
    return [{"id": key, "shortcut": shortcut, "title": title, "scope": "interface"}
            for key, shortcut, title in SHORTCUTS] + [
        {"id": key, "scope": "model", "permission": grant}
        for key, grant in POLICY.items()]


def grants(settings, model):
    table = settings.get("model_tool_permissions")
    entry = table.get(model) if isinstance(table, dict) and isinstance(model, str) and model.strip() else None
    return {key: isinstance(entry, dict) and entry.get(key) is True
            for key in ("system_monitor", "application_control")}


def effective(initial, current):
    """Revocation takes effect immediately. Granting access requires another turn."""
    return {key: initial.get(key) is True and current.get(key) is True
            for key in ("system_monitor", "application_control")}


def allows(permission, capability):
    key = POLICY.get(capability) if isinstance(capability, str) else None
    return bool(key and isinstance(permission, dict) and permission.get(key) is True)


class BrowserSession:
    """One local Studio process, multiple tabs. A restart rotates the cookie."""
    def __init__(self, port):
        self.hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        self.name = f"vi_studio_{port}"
        self.token = secrets.token_urlsafe(32)

    def cookie(self):
        return f"{self.name}={self.token}; HttpOnly; SameSite=Strict; Path=/api/"

    def check(self, request):
        headers, path, method = request.headers, request.path, request.command
        hosts = headers.get_all("Host", [])
        origins = headers.get_all("Origin", [])
        if len(hosts) != 1 or hosts[0] not in self.hosts:
            return 403
        if origins and origins != ["http://" + hosts[0]]:
            return 403
        if method == "GET" and not path.startswith("/api/"):
            return 0
        if method == "GET" and path == "/api/build":
            return 0  # public readiness probe for the existing launcher
        if headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
            return 403
        if method == "POST" and path == "/api/launcher" and getattr(request.server, "ops", None):
            return 0  # separate launcher token is verified by Handler
        if method != "GET" and not origins:
            return 403
        try:
            cookies = SimpleCookie()
            cookies.load(headers.get("Cookie", ""))
            value = cookies[self.name].value
            return 0 if secrets.compare_digest(value, self.token) else 401
        except (CookieError, KeyError, TypeError, ValueError):
            return 401
