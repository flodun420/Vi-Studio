"""Vi Ear: wake word, phrase segmentation, voice conversation. No microphone, no Vosk."""
import array
import base64
import io
import json
import tempfile
import threading
import time
import unittest
import zipfile
from unittest.mock import Mock, patch

from backend import app, ear, ear_process
from backend.vi_ops import Manager
from tests.test_routes20 import RouteCase

WAKE = ["vi", "hey vi", "vee"]
LOUD = array.array("h", [8000, -8000] * 800).tobytes()
QUIET = bytes(3200)


class WakeTests(unittest.TestCase):
    def test_only_a_leading_wake_word_counts(self):
        self.assertEqual(ear_process.wake_match("vi", WAKE), "alone")
        self.assertEqual(ear_process.wake_match("hey vi", WAKE), "alone")
        self.assertEqual(ear_process.wake_match("vi [unk]", WAKE), "inline")
        self.assertIsNone(ear_process.wake_match("[unk] vi", WAKE))
        self.assertIsNone(ear_process.wake_match("[unk]", WAKE))
        self.assertIsNone(ear_process.wake_match("", WAKE))


class SensitivityTests(unittest.TestCase):
    def test_speech_thirty_percent_quieter_than_before_is_heard(self):
        heard = []
        listener = ear_process.Listener(lambda audio: "[unk]", lambda e: None, lambda a: None)
        listener.recognize = lambda audio: heard.append(audio) or "[unk]"
        soft = array.array("h", [480, -480] * 800).tobytes()      # under the former floor of 600
        for frame in [soft] * 5 + [QUIET] * 10:
            listener.feed(frame)
        self.assertEqual(len(heard), 1)


class ListenerTests(unittest.TestCase):
    def setUp(self):
        self.heard, self.events, self.played = [], [], []
        self.listener = ear_process.Listener(lambda audio: self.heard.pop(0), self.events.append, self.played.append)

    def phrase(self):
        for frame in [LOUD] * 5 + [QUIET] * 10:
            self.listener.feed(frame)

    def utterances(self):
        return [e for e in self.events if e["event"] == "utterance"]

    def test_standby_keeps_other_speech_private(self):
        self.heard = ["[unk]"]
        self.phrase()
        self.assertEqual(self.utterances(), [])
        self.assertEqual(self.listener.state, "standby")

    def test_wake_alone_chimes_then_sends_the_next_phrase(self):
        self.heard = ["vi"]
        self.phrase()
        self.assertEqual(self.listener.state, "listening")
        self.assertEqual(self.utterances(), [])
        self.assertEqual(len(self.played), 1)
        self.phrase()
        self.assertEqual(len(self.utterances()), 1)
        self.assertFalse(self.utterances()[0]["inline"])
        self.assertEqual(self.listener.state, "busy")

    def test_wake_with_command_in_one_breath(self):
        self.heard = ["vi [unk]"]
        self.phrase()
        self.assertTrue(self.utterances()[0]["inline"])

    def test_listening_times_out_when_nothing_is_said(self):
        self.listener.command({"cmd": "listen", "seconds": 2})
        for _ in range(19):
            self.listener.feed(QUIET)
        self.assertEqual(self.listener.state, "listening")
        self.listener.feed(QUIET)
        self.listener.feed(QUIET)
        self.assertEqual(self.listener.state, "standby")

    def test_busy_ignores_the_microphone(self):
        self.listener.command({"cmd": "busy"})
        self.phrase()
        self.assertEqual(self.events[-1], {"event": "state", "state": "busy"})


class SettingsTests(unittest.TestCase):
    def test_listening_hotkey(self):
        self.assertEqual(ear.voice_settings({})["hotkey"], "Ctrl+Q")
        for good in ("", "Alt+V", "Ctrl+Shift+Space", "Meta+F4"):
            self.assertEqual(ear.voice_settings({"hotkey": good})["hotkey"], good)
        for bad in (None, 3, "Q", "Shift+Q", "Ctrl", "Ctrl+Escape", "Q+Ctrl", "Ctrl+Ctrl+Q"):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                ear.voice_settings({"hotkey": bad})

    def test_defaults_and_custom_values(self):
        self.assertIn("vi", ear.voice_settings({})["wake"])
        clean = ear.voice_settings({"wake": ["  Computer "], "stop": ["Stop"], "follow_up": 3,
                                    "shortcuts": {"Music": "open Spotify"}})
        self.assertEqual(clean["wake"], ["computer"])
        self.assertEqual(clean["stop"], ["stop"])
        self.assertEqual(clean["follow_up"], 3)
        self.assertEqual(clean["shortcuts"], {"music": "open spotify"})

    def test_rejects_unusable_values(self):
        for bad in ({"wake": []}, {"wake": ["x" * 80]}, {"follow_up": 0}, {"follow_up": True},
                    {"shortcuts": {"a": 1}}, "nope"):
            with self.assertRaises(ValueError, msg=repr(bad)):
                ear.voice_settings(bad)

    def test_saved_through_studio_settings(self):
        with tempfile.TemporaryDirectory() as temp:
            state = app.StudioState(temp, Keys())
            state.save_settings({"vi_voice": {"wake": ["computer"]}})
            self.assertEqual(state.settings()["vi_voice"]["wake"], ["computer"])
            with self.assertRaises(app.AppError):
                state.save_settings({"vi_voice": {"wake": []}})


class Keys:
    mode = "test"

    def get(self, name):
        return "dummy"

    def available(self):
        return True


class ConversationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name, Keys())
        self.state.save_settings({"selected_model": "local", "model_tool_permissions": {"local": {"application_control": True}}})
        services = self.state.services = Mock()
        services.bridge_applications.return_value = [{"id": "spotify", "name": "Spotify", "permission": "full_control"}]
        services.bridge_application_action.return_value = {"application": "Spotify"}
        services.kokoro_speech.return_value = (b"audio", "audio/mpeg")
        self.sent = []
        self.ear = self.state.ear
        self.ear.send = self.sent.append

    def say(self, text, inline=False):
        self.state.services.transcribe.return_value = {"text": text}
        self.ear.handle(b"RIFF", inline)
        return self.sent[-1]

    def spoken(self):
        return [c.args[0]["input"] for c in self.state.services.kokoro_speech.call_args_list]

    def opened(self):
        return [c.args[1:] for c in self.state.services.bridge_application_action.call_args_list]

    def test_listen_now_skips_the_wake_word(self):
        self.ear.running, self.ear.mode = lambda: True, "standby"
        self.ear.listen()
        self.assertEqual(self.sent[-1], {"cmd": "listen", "chime": "wake"})

    def test_listen_now_starts_a_stopped_ear_then_listens_once_ready(self):
        self.ear.running = lambda: False
        started = []
        self.ear.start = lambda: started.append(True)
        self.ear.listen()
        self.assertEqual((started, self.sent), ([True], []))
        self.ear.event({"event": "ready"})
        self.assertEqual(self.sent[-1], {"cmd": "listen", "chime": "wake"})
        self.sent.clear()
        self.ear.event({"event": "ready"})       # asked once only
        self.assertNotIn("listen", [data["cmd"] for data in self.sent])

    def test_open_then_anything_else_for_two_seconds(self):
        reply = self.say("Open Spotify.")
        self.assertEqual(self.opened(), [("spotify", "open")])
        self.assertEqual(self.spoken(), ["Anything else?"])
        self.assertEqual((reply["cmd"], reply["seconds"]), ("listen", 2))

    def test_no_and_non_end_the_conversation(self):
        for word in ("No.", "Non !"):
            self.say("open spotify")
            self.assertEqual(self.say(word)["cmd"], "standby")
        self.assertEqual(len(self.opened()), 2)

    def test_one_breath_drops_a_misheard_wake_word(self):
        self.say("We, open Spotify.", inline=True)
        self.assertEqual(self.opened(), [("spotify", "open")])

    def test_close_waits_for_a_spoken_yes(self):
        reply = self.say("close Spotify")
        self.assertEqual(self.opened(), [])
        self.assertEqual(reply["cmd"], "listen")
        self.assertIn("Say yes or no", self.spoken()[-1])
        self.say("Yes.")
        self.assertEqual(self.opened(), [("spotify", "close")])

    def test_close_cancelled(self):
        self.say("close Spotify")
        self.assertEqual(self.say("no")["cmd"], "standby")
        self.assertEqual(self.opened(), [])

    def test_custom_phrase(self):
        self.state.save_settings({"vi_voice": {"shortcuts": {"music": "open spotify"}}})
        self.say("Music!")
        self.assertEqual(self.opened(), [("spotify", "open")])

    def test_no_permission_no_action(self):
        self.state.save_settings({"model_tool_permissions": {}})
        self.assertEqual(self.say("open spotify")["cmd"], "standby")
        self.assertEqual(self.opened(), [])

    def test_uses_the_model_that_holds_the_needed_permission(self):
        self.state.save_settings({"selected_model": "reader", "desktop_action_model": "local", "model_tool_permissions": {
            "reader": {"system_monitor": True}, "local": {"application_control": True}}})
        self.say("open spotify")
        self.assertEqual(self.opened(), [("spotify", "open")])

    def test_ordinary_speech_does_nothing(self):
        self.assertEqual(self.say("nice day")["cmd"], "standby")
        self.assertEqual(self.opened(), [])
        self.assertEqual(self.spoken(), [])

    def test_transcription_failure_returns_to_standby(self):
        self.state.services.transcribe.side_effect = app.ServiceFailure("url", "Save an Open WebUI API key in Settings first.", 428)
        self.ear.handle(b"RIFF", False)
        self.assertEqual(self.sent[-1]["cmd"], "standby")
        self.assertIn("API key", self.ear.snapshot()["message"])


class RouteTests(RouteCase):
    def test_state_is_readable_and_start_needs_the_launched_app(self):
        self.serve(Keys())
        self.assertEqual(self.call("/api/ear")[1]["state"], "off")
        self.assertEqual(self.call("/api/ear", {"action": "stop"})[1]["state"], "off")
        self.assertEqual(self.call("/api/ear", {"action": "start"})[0], 409)
        self.assertEqual(self.call("/api/ear", {"action": "boom"})[0], 400)


class LauncherTests(unittest.TestCase):
    def test_vosk_is_one_of_the_launched_services(self):
        with tempfile.TemporaryDirectory() as temp:
            server = Mock()
            server.state.ear.service_status.return_value = "Offline"
            manager = Manager(temp, server)
            self.assertIn("Vosk", manager.snapshot()["services"])
            server.state.ear.start.side_effect = lambda: setattr(server.state.ear.service_status, "return_value", "Online")
            manager.change("Vosk")
            self.assertEqual(manager.snapshot()["services"]["Vosk"], "Online")
            manager.stop("Vosk", True)
            server.state.ear.stop.assert_called_once()

    # Vi Ear is off until the user switches it on, from a Vi logo or from Settings.
    def manager(self, temp):
        server = Mock()
        server.state.ear.service_status.return_value = "Offline"
        server.state.ear.start.side_effect = lambda: setattr(server.state.ear.service_status, "return_value", "Online")
        return Manager(temp, server), server.state.ear

    def run_now(self, work):
        # The other services answer already, so nothing is started with Podman or systemd.
        with patch("backend.vi_ops.probe", return_value="Online"), patch("backend.vi_ops.background", lambda fn, *a: fn(*a)):
            work()

    def test_the_launcher_leaves_vi_ear_off(self):
        with tempfile.TemporaryDirectory() as temp:
            manager, ear = self.manager(temp)
            self.run_now(lambda: manager.boot(True))
            ear.start.assert_not_called()
            self.assertEqual(manager.status["Vosk"], "Offline")

    def test_a_restart_starts_no_service(self):
        with tempfile.TemporaryDirectory() as temp:
            manager, ear = self.manager(temp)
            with patch.object(manager, "change", wraps=manager.change) as change:
                self.run_now(lambda: manager.boot(False))
            change.assert_not_called()
            ear.start.assert_not_called()

    def test_start_missing_leaves_vi_ear_off(self):
        with tempfile.TemporaryDirectory() as temp:
            manager, ear = self.manager(temp)
            self.run_now(lambda: manager.command({"action": "retry"}))
            ear.start.assert_not_called()

    def test_the_service_list_follows_the_listening_switch(self):
        with tempfile.TemporaryDirectory() as temp:
            manager, ear = self.manager(temp)
            self.run_now(lambda: manager.boot(True))
            # The Listening switch and the Vi logos start and stop Vi Ear without the manager.
            ear.service_status.return_value = "Online"
            self.assertEqual(manager.snapshot()["services"]["Vosk"], "Online")
            ear.service_status.return_value = "Offline"
            self.assertEqual(manager.snapshot()["services"]["Vosk"], "Offline")

    def test_diagnostics_report_the_listening_switch_without_a_service_list_read(self):
        with tempfile.TemporaryDirectory() as temp:
            manager, ear = self.manager(temp)
            self.run_now(lambda: manager.boot(True))
            (manager.home / "diagnostics").mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(manager.home / "diagnostics/Vi-Diagnostic.zip", "w") as report:
                report.writestr("summary.json", "{}")
            ear.service_status.return_value = "Online"      # switched on with a Vi logo
            summary = json.loads(zipfile.ZipFile(io.BytesIO(manager.download())).read("summary.json"))
            self.assertEqual(summary["services"]["Vosk"], "Online")
            ear.service_status.return_value = "Offline"
            seen = []
            with patch("backend.vi_ops.diagnostics", lambda home, errors, status: seen.append(status["Vosk"]) or "Done"):
                self.run_now(manager.diagnose)
            self.assertEqual(seen, ["Offline"])

    def test_starting_vi_ear_by_name_still_works(self):
        with tempfile.TemporaryDirectory() as temp:
            manager, ear = self.manager(temp)
            self.run_now(lambda: manager.command({"action": "start", "name": "Vosk", "confirmed": True}))
            ear.start.assert_called_once()


if __name__ == "__main__":
    unittest.main()


class SlowRequestTests(unittest.TestCase):
    """A slow transcription must not keep the backend from reading the helper."""

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name, Keys())
        self.release, self.started, self.heard = threading.Event(), threading.Event(), []
        self.addCleanup(self.release.set)
        self.ear = self.state.ear
        self.ear.send = lambda data: None

    def utterance(self, text):
        return {"event": "utterance", "inline": False, "wav": base64.b64encode(text.encode()).decode("ascii")}

    def slow(self, wav, inline):
        self.started.set()
        self.release.wait(5)
        self.heard.append(wav)

    def deliver(self, *events):
        reader = threading.Thread(target=lambda: [self.ear.event(e) for e in events], daemon=True)
        reader.start()
        reader.join(1)
        return not reader.is_alive()

    def test_later_events_do_not_wait_for_the_request(self):
        self.ear.handle = self.slow
        self.assertTrue(self.deliver(self.utterance("a"), {"event": "error", "message": "Microphone lost."}))
        self.assertEqual(self.ear.message, "Microphone lost.")

    def test_utterances_are_still_handled_one_at_a_time_in_order(self):
        self.ear.handle = self.slow
        self.assertTrue(self.deliver(self.utterance("a")))
        self.assertTrue(self.started.wait(1))
        self.started.clear()
        self.assertTrue(self.deliver(self.utterance("b")))
        self.assertFalse(self.started.wait(0.2))
        self.release.set()
        deadline = time.monotonic() + 2
        while len(self.heard) < 2 and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertEqual(self.heard, [b"a", b"b"])

    def test_an_unexpected_failure_is_still_reported(self):
        done = threading.Event()
        self.ear.handle = Mock(side_effect=RuntimeError("boom"))
        self.ear.send = lambda data: done.set()
        self.state.services = Mock()
        self.state.services.kokoro_speech.return_value = (b"audio", "audio/mpeg")
        self.assertTrue(self.deliver(self.utterance("a")))
        self.assertTrue(done.wait(1))
        self.assertEqual(self.ear.message, "Vi Ear could not handle that phrase.")

    def test_stopping_the_ear_drops_what_still_waits(self):
        self.ear.handle = self.slow
        self.assertTrue(self.deliver(self.utterance("a")))
        self.assertTrue(self.started.wait(1))
        self.assertTrue(self.deliver(self.utterance("b")))
        self.ear.stop()
        self.release.set()
        time.sleep(0.2)
        self.assertEqual(self.heard, [b"a"])
