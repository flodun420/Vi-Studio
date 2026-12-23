"""Start-up order of the local services, the Open WebUI wait and the Whisper load."""
import json
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

from backend import app, vi_ops
from backend.integrations import ServiceFailure
from tests.test_routes20 import RouteCase

ORDER = ["Ollama", "Open WebUI", "Kokoro", "Whisper", "Vosk", "Vi Bridge"]
NEVER = float("inf")


class World:
    """Podman, systemd, the local ports and the clock, without any real service."""

    def __init__(self, **ready_after):
        self.ready_after = {"Ollama": 2, "Open WebUI": 5, "Kokoro": 3, "Vi Bridge": 1, **ready_after}
        self.started = {}       # service name -> clock time of its start command
        self.launches = []      # every start, in the order it was asked
        self.generation = 0     # changes when a container is started again
        self.local = threading.local()  # waits running side by side each count their own time
        self.latest = 0.0               # the furthest any of them got: time never goes back

    def now(self):
        if threading.current_thread() is threading.main_thread():
            return self.latest
        if not hasattr(self.local, "t"):
            self.local.t = self.latest
        return self.local.t

    def sleep(self, seconds):
        self.local.t = self.now() + seconds
        self.latest = max(self.latest, self.local.t)

    def run(self, args, timeout=12):
        names = {cid: name for name, (cid, _, _) in vi_ops.SERVICES.items() if cid}
        if args[:3] == ["podman", "container", "inspect"]:
            running = names[args[3]] in self.started
            state = {"Status": "running" if running else "exited", "StartedAt": self.generation}
            return json.dumps([{"Id": args[3], "State": state}])
        if args[:2] in (["podman", "start"], ["podman", "restart"]):
            self.generation += 1
            self.launch(names[args[2]], args[2])
            return args[2]
        if args[:3] == ["systemctl", "--user", "show"]:
            return "loaded" if "LoadState" in args else "ActiveState=inactive"
        if args[:3] == ["systemctl", "--user", "start"]:
            self.launch("Vi Bridge", "vi-bridge")
        return ""

    def launch(self, name, label):
        self.launches.append(label)
        self.started[name] = self.now()

    def probe(self, name, bridge_key=""):
        started = self.started.get(name)
        ready = started is not None and self.now() - started >= self.ready_after[name]
        return "Online" if ready else "Offline"


class StartupCase(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = temp.name

    def manager(self, world, key="test-key"):
        server = Mock()
        server.state.credentials.get.return_value = key
        ear = server.state.ear
        ear.service_status.return_value = "Offline"

        def start_ear():
            world.launches.append("vosk")
            ear.service_status.return_value = "Online"
        ear.start.side_effect = start_ear
        ear.transcribe.side_effect = lambda wav: world.launches.append("whisper") or ""
        for target, fake in (("run", world.run), ("probe", world.probe), ("background", lambda fn, *a: fn(*a)),
                             ("time.monotonic", world.now), ("time.sleep", world.sleep)):
            patcher = patch("backend.vi_ops." + target, fake)
            patcher.start()
            self.addCleanup(patcher.stop)
        return vi_ops.Manager(self.folder, server), server


class OrderTests(StartupCase):
    def test_services_are_listed_in_the_asked_order(self):
        manager, _ = self.manager(World())
        self.assertEqual(list(manager.snapshot()["services"]), ORDER)

    def test_services_are_started_in_the_asked_order(self):
        world = World()
        manager, _ = self.manager(world)
        manager.boot(True)
        # Whisper lives inside Open WebUI, so it is loaded as soon as that answers
        # and must not hold back Vi Bridge. Vi Ear is left for the user to switch on.
        self.assertEqual([x for x in world.launches if x != "whisper"],
                         ["vi-ollama", "vi-webui", "vi-kokoro", "vi-bridge"])
        self.assertEqual(world.launches.count("whisper"), 1)


class SlowOpenWebUITests(StartupCase):
    def test_open_webui_slower_than_thirty_seconds_still_ends_online(self):
        world = World(**{"Open WebUI": 45})
        manager, _ = self.manager(world)
        manager.boot(True)
        self.assertEqual(manager.status["Open WebUI"], "Online")
        self.assertEqual(manager.status["Whisper"], "Online")

    def test_open_webui_that_never_answers_is_given_up(self):
        world = World(**{"Open WebUI": NEVER})
        manager, server = self.manager(world)
        manager.boot(True)
        self.assertEqual(manager.status["Open WebUI"], "Offline")
        self.assertEqual(manager.status["Whisper"], "Offline")
        server.state.ear.transcribe.assert_not_called()
        self.assertFalse(manager.snapshot()["busy"])

    def test_a_missing_open_webui_container_is_not_waited_for(self):
        world = World()
        run = world.run
        world.run = lambda args, timeout=12: "[]" if args[-1] == "vi-webui" and "inspect" in args else run(args, timeout)
        manager, _ = self.manager(world)
        manager.boot(True)
        self.assertEqual(manager.status["Open WebUI"], "Container missing or Podman unavailable")
        self.assertEqual(manager.status["Whisper"], "Offline")
        self.assertLess(world.latest, 60, "the service buttons stay disabled while this waits")


class WhisperTests(StartupCase):
    def test_whisper_is_loaded_with_a_short_silent_recording(self):
        manager, server = self.manager(World())
        manager.boot(True)
        wav = server.state.ear.transcribe.call_args.args[0]
        self.assertEqual((wav[:4], wav[8:12]), (b"RIFF", b"WAVE"))
        self.assertLess(len(wav), 40_000)
        self.assertEqual(set(wav[44:]), {0}, "silence only")
        self.assertEqual(manager.status["Whisper"], "Online")

    def test_nothing_is_sent_while_the_vault_is_locked(self):
        manager, server = self.manager(World(), key=None)
        manager.boot(True)
        server.state.ear.transcribe.assert_not_called()
        self.assertEqual(manager.status["Whisper"], "Not loaded · unlock vault or save API key")

    def test_unlocking_the_vault_loads_whisper(self):
        manager, server = self.manager(World(), key=None)
        manager.boot(True)
        server.state.credentials.get.return_value = "test-key"
        manager.unlocked()
        server.state.ear.transcribe.assert_called_once()
        self.assertEqual(manager.status["Whisper"], "Online")
        manager.unlocked()
        server.state.ear.transcribe.assert_called_once()

    def test_a_failed_load_is_reported_and_stops_nothing_else(self):
        manager, server = self.manager(World())
        server.state.ear.transcribe.side_effect = ServiceFailure("whisper", "rejected", 500)
        manager.boot(True)
        self.assertEqual(manager.status["Whisper"], "Load failed")
        self.assertEqual({manager.status[name] for name in ORDER if name not in ("Whisper", "Vosk")}, {"Online"})

    def test_checking_sends_no_audio_and_forgets_a_restarted_open_webui(self):
        world = World()
        manager, server = self.manager(world)
        manager.boot(True)
        manager.jobs("check")
        self.assertEqual(manager.status["Whisper"], "Online")
        world.generation += 1       # Open WebUI restarted outside Vi Studio
        manager.jobs("check")
        self.assertEqual(manager.status["Whisper"], "Not loaded")
        server.state.ear.transcribe.assert_called_once()

    def test_restarting_open_webui_loads_whisper_again(self):
        world = World()
        manager, server = self.manager(world)
        manager.boot(True)
        manager.jobs("restart", "Open WebUI")
        self.assertEqual(server.state.ear.transcribe.call_count, 2)
        self.assertEqual(manager.status["Whisper"], "Online")

    def test_a_full_shutdown_marks_whisper_offline(self):
        manager, _ = self.manager(World())
        manager.boot(True)
        manager.stop("Whisper", True)
        self.assertEqual(manager.status["Whisper"], "Offline")

    def test_whisper_has_no_port_of_its_own_to_probe(self):
        self.assertEqual(vi_ops.probe("Whisper"), "Loads inside Open WebUI")


class UnlockRouteTests(RouteCase):
    def test_unlocking_the_vault_tells_the_service_manager(self):
        credentials = Mock()
        credentials.mode = "encrypted_vault"
        credentials.vault = None
        self.serve(credentials)
        self.state.settings = Mock(return_value={"encrypted_vault": {}})
        ops = Mock()
        with patch.object(app.StudioServer, "ops", ops, create=True):
            status, _ = self.call("/api/vault/unlock", {"password": "dummy-password-12"})
        self.assertEqual(status, 200)
        ops.unlocked.assert_called_once_with()


if __name__ == "__main__":
    unittest.main()
