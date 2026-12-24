"""Vi Ear supervisor and voice conversation. Standard library only."""
import base64
import json
import os
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path

if __package__:
    from . import voice_commands
else:
    import voice_commands

ROOT = Path(__file__).resolve().parents[1]
PYTHON = ROOT / ".venv-ear/bin/python"
MODEL = ROOT / ".tools/vosk/vosk-model-small-en-us-0.15"
MISSING = "Not installed · run scripts/setup-ear.sh"
DEFAULTS = {"wake": ["vi", "hey vi", "vee"], "stop": ["no", "non", "stop"], "follow_up": 2, "shortcuts": {}, "hotkey": "Ctrl+Q"}
# A combination needs Ctrl, Alt or Meta, so that typing never switches the ear.
HOTKEY = re.compile(r"(?=.*(?:Ctrl|Alt|Meta))(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?(?:Meta\+)?(?:[A-Z0-9]|F(?:[1-9]|1[0-2])|Space)")
YES = ("yes", "yeah", "yep", "oui")
CONFIRM_SECONDS = 5
PAGE_SECONDS = 15           # a Studio page polls at least this often
LONG_POLL = 10
ALWAYS_STOP = ("stop", "arrete")
THANKS = ("thank you", "thanks", "merci", "okay", "ok", "no thanks", "non merci")
# Spellings Whisper gives the wake word at the start of a one-breath command.
HEARD_AS = ("v", "vi", "vee", "vie", "we", "bee")


def normalize(text):
    return " ".join(re.sub(r"[.,!?;:]+", " ", str(text)).casefold().split())


def _phrases(value, name):
    if not isinstance(value, list) or not 1 <= len(value) <= 12:
        raise ValueError(f"Enter between 1 and 12 {name}.")
    clean = [normalize(v) for v in value if isinstance(v, str)]
    if len(clean) != len(value) or any(not v or len(v) > 40 for v in clean):
        raise ValueError(f"Each of the {name} needs 1 to 40 characters.")
    return clean


def voice_settings(data):
    if not isinstance(data, dict):
        raise ValueError("Choose valid voice command settings.")
    follow_up = data.get("follow_up", DEFAULTS["follow_up"])
    if type(follow_up) is not int or not 1 <= follow_up <= 10:
        raise ValueError("The follow-up delay is 1 to 10 seconds.")
    shortcuts = data.get("shortcuts", {})
    if not isinstance(shortcuts, dict) or len(shortcuts) > 30 or any(
            not isinstance(k, str) or not isinstance(v, str) or not normalize(k) or not normalize(v)
            or len(k) > 60 or len(v) > 120 for k, v in shortcuts.items()):
        raise ValueError("Custom phrases need a phrase and a command, up to 30.")
    hotkey = data.get("hotkey", DEFAULTS["hotkey"])
    if not isinstance(hotkey, str) or hotkey and not HOTKEY.fullmatch(hotkey):
        raise ValueError("The listening shortcut needs Ctrl, Alt or Meta with a letter, a digit, Space or F1 to F12.")
    return {"wake": _phrases(data.get("wake", DEFAULTS["wake"]), "wake words"),
            "stop": _phrases(data.get("stop", DEFAULTS["stop"]), "stop words"),
            "follow_up": follow_up,
            "hotkey": hotkey,
            "shortcuts": {normalize(k): normalize(v) for k, v in shortcuts.items()}}


class Ear:
    def __init__(self, state, intent, answer, failure):
        self.state, self.intent, self.answer, self.failure = state, intent, answer, failure
        self.process = None
        self.lock = threading.Lock()
        self.mode, self.message, self.unknown = "off", "", []
        self.follow, self.pending, self.discuss = False, None, False
        self.seen, self.chatting, self.watchdog = None, False, None
        self.actions, self.sequence = [], 0
        self.version, self.signature = 0, None
        self.turn = threading.Lock()     # one utterance at a time; replaced on stop
        self.capture = lambda said: None  # set by Studio: keep a reminder, task, note or meal
        self.chosen = ""                  # the model shown in the open Vi widget
        self.wanted = False               # listen as soon as the helper is ready

    # --- process -----------------------------------------------------------

    def running(self):
        return bool(self.process and self.process.poll() is None)

    def installed(self):
        return PYTHON.is_file() and MODEL.is_dir() and bool(shutil.which("pw-record") and shutil.which("pw-play"))

    def service_status(self):
        if self.running():
            return "Online" if self.mode != "off" else "Offline"
        return "Offline" if self.installed() else MISSING

    def start(self):
        with self.lock:
            if self.running():
                return
            if not self.installed():
                self.message = MISSING
                return
            self.follow, self.pending, self.message = False, None, ""
            self.discuss, self.chatting, self.wanted = False, False, False
            env = dict(os.environ, PYTHONPATH="", PYTHONDONTWRITEBYTECODE="1")
            self.process = subprocess.Popen(
                [str(PYTHON), str(ROOT / "backend/ear_process.py"), str(MODEL)], env=env, text=True,
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            threading.Thread(target=self.read, args=(self.process,), daemon=True).start()

    def listen(self):
        """Take the next phrase as a command, as if the wake word had been heard."""
        if self.running() and self.mode != "off":
            return self.reply("listen", chime="wake")
        self.start()
        self.wanted = True      # the "ready" event sends it

    def stop(self):
        with self.lock:
            process, self.process = self.process, None
            self.mode, self.chatting = "off", False
            self.turn = threading.Lock()
        if process and process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()

    def read(self, process):
        for line in process.stdout:
            try:
                self.event(json.loads(line))
            except Exception:       # one bad phrase must not stop the listener
                self.fail()
        if self.process is process:
            self.mode = "off"

    def event(self, data):
        name = data.get("event")
        if name == "ready":
            self.mode = "standby"
            self.configure()
            if self.wanted:
                self.wanted = False
                self.reply("listen", chime="wake")
        elif name == "state":
            self.mode = data.get("state", "standby")
            if self.mode == "standby":
                self.follow, self.pending, self.discuss = False, None, False
        elif name == "words":
            self.unknown = data.get("unknown", [])
        elif name == "error":
            self.message = str(data.get("message", ""))[:200]
        elif name == "utterance":
            # Transcription and speech are slow: keep reading the helper meanwhile.
            threading.Thread(target=self.hear, daemon=True,
                             args=(base64.b64decode(data["wav"]), data.get("inline") is True, self.turn)).start()

    def fail(self):
        self.message = "Vi Ear could not handle that phrase."
        self.reply("standby", chime="fail")

    def hear(self, wav, inline, turn):
        with turn:
            if turn is not self.turn:       # the ear was stopped meanwhile
                return
            try:
                self.handle(wav, inline)
            except Exception:
                self.fail()

    def send(self, data):
        process = self.process
        if process and process.stdin:
            try:
                process.stdin.write(json.dumps(data) + "\n")
                process.stdin.flush()
            except OSError:
                self.message = "Vi Ear stopped."

    def preferences(self):
        return self.state.settings()["vi_voice"]

    def configure(self):
        self.send({"cmd": "config", "wake": self.preferences()["wake"]})

    def snapshot(self, since=None):
        """The page's view. With since, wait for a change so a hidden page is not throttled."""
        deadline = time.monotonic() + LONG_POLL
        while True:
            self.seen = time.monotonic()
            now = time.time()
            actions = [{k: a[k] for k in ("seq", "ui", "arg")} for a in self.actions if now - a["at"] < 30]
            state = self.mode if self.running() or self.mode != "off" else "off"
            signature = (state, self.message, self.sequence, self.chatting, tuple(self.unknown))
            if signature != self.signature:
                self.signature, self.version = signature, self.version + 1
            if since is None or since != self.version or self.seen >= deadline:
                return {"state": state, "message": self.message, "unknown_words": self.unknown,
                        "actions": actions, "sequence": self.sequence, "version": self.version}
            time.sleep(0.2)

    # --- the Studio page ---------------------------------------------------

    def page_open(self):
        return self.seen is not None and time.monotonic() - self.seen < PAGE_SECONDS

    def push(self, ui, arg):
        self.sequence += 1
        self.actions = (self.actions + [{"seq": self.sequence, "ui": ui, "arg": arg, "at": time.time()}])[-5:]

    def chat(self, active):
        """While the page holds a voice chat, the wake word is not listened for."""
        was, self.chatting = self.chatting, active
        if self.watchdog:
            self.watchdog.cancel()
            self.watchdog = None
        if active:
            self.send({"cmd": "busy"})
            self.watch()
        elif was:
            self.send({"cmd": "standby", "chime": "end"})

    def watch(self):
        self.watchdog = threading.Timer(PAGE_SECONDS, self.check_chat)
        self.watchdog.daemon = True
        self.watchdog.start()

    def check_chat(self):
        if not self.chatting:
            return
        if self.page_open():
            self.watch()
        else:
            self.chat(False)

    # --- conversation ------------------------------------------------------

    def handle(self, wav, inline):
        follow, pending, discuss = self.follow, self.pending, self.discuss
        self.follow, self.pending, self.discuss = False, None, False
        try:
            said = self.transcribe(wav)
            self.message = "Heard: " + said[:120] if said else ""
            self.converse(said, inline, follow, pending, discuss)
        except self.failure as exc:
            self.message = str(exc)[:200]
            self.reply("standby", chime="fail")

    def converse(self, said, inline, follow, pending, discuss):
        preferences = self.preferences()
        text = normalize(said)
        folded = voice_commands.fold(text)
        if pending:
            if text.split()[:1] and text.split()[0] in YES:
                return self.quiet_close(pending[1], True) if pending[0] == "quiet" else self.run(pending)
            return self.reply("standby", say="Cancelled.")
        if not text or folded in {voice_commands.fold(w) for w in (*preferences["stop"], *ALWAYS_STOP)}:
            return self.reply("standby", chime="end")
        if discuss and folded in YES:
            return self.start_chat("")
        command, intent = self.find(text, inline, preferences)
        if not intent and "ui" not in (command or {}):
            kept = self.keep(said, inline, preferences)
            if kept:
                self.follow = True
                return self.reply("listen", say=kept, seconds=preferences["follow_up"])
        if command:
            return self.perform(command)
        if intent:
            if intent[0] == "close" and not self.state.closes_quietly(intent[1]):
                self.pending = intent
                return self.reply("listen", say=f"Close {intent[1]}? Say yes or no.", seconds=CONFIRM_SECONDS)
            return self.run(intent)
        if folded not in THANKS and (discuss or len(folded.split()) >= 3):
            return self.start_chat(said.strip())
        self.reply("standby", chime="end" if follow else "fail")

    def keep(self, said, inline, preferences):
        """What Vi says when the user's own words were kept, or None."""
        words = said.split()
        if inline and words and normalize(words[0]) in (*preferences["wake"], *HEARD_AS):
            said = " ".join(words[1:])
        try:
            return self.capture(said)
        except Exception as exc:     # never turn a failed save into a claimed one
            self.message = "Capture failed: " + type(exc).__name__
            return None

    def find(self, text, inline, preferences):
        """A Studio command, or else a Bridge request."""
        words = text.split()
        candidates = [text]
        if inline:
            for phrase in (*preferences["wake"], *HEARD_AS):
                if words[:len(phrase.split())] == phrase.split():
                    candidates.append(" ".join(words[len(phrase.split()):]))
            candidates.append(" ".join(words[1:]))
        entities = voice_commands.names(self.state) + voice_commands.music(self.state)
        unknown = None
        for candidate in candidates:
            command = voice_commands.match(candidate, preferences["shortcuts"], entities)
            if command and "ui" in command:
                return command, None
            intent = self.intent(voice_commands.expand(candidate, preferences["shortcuts"]))
            if intent:
                return None, intent
            unknown = unknown or command
        return unknown, None

    def perform(self, command):
        if "say" in command:
            self.message = command["say"][:200]
            return self.reply("standby", say=command["say"])
        if command["ui"] == "chat":
            return self.start_chat("")
        if command["ui"] == "quiet_close":
            return self.ask_quiet_close(command["arg"])
        if not self.page_open():
            return self.reply("standby", say="Open Vi Studio first.")
        self.push(command["ui"], command["arg"])
        self.follow, self.discuss = True, command["after"] == "discuss"
        self.reply("listen", say="Wanna discuss?" if self.discuss else "Anything else?",
                   seconds=self.preferences()["follow_up"])

    def ask_quiet_close(self, arg):
        """Turning the question off by voice is confirmed once, so that noise cannot do it."""
        found = self.state.find_app(arg["app"])
        if not found:
            return self.reply("standby", say=f"I can't find {arg['app']} in Vi Bridge.")
        if not arg["quiet"]:
            return self.quiet_close(found, False)
        self.pending = ("quiet", found)
        self.reply("listen", say=f"Stop asking before closing {found.get('name') or found['id']}? Say yes or no.",
                   seconds=CONFIRM_SECONDS)

    def quiet_close(self, found, quiet):
        self.state.set_quiet_close(found["id"], quiet)
        name = found.get("name") or found["id"]
        self.follow = True
        self.reply("listen", say=(f"I will close {name} without asking." if quiet else f"I will ask before closing {name}.")
                   + " Anything else?", seconds=self.preferences()["follow_up"])

    def start_chat(self, text):
        if not self.page_open():
            return self.reply("standby", say="Open Vi Studio to chat.")
        self.push("chat", text)
        self.chat(True)

    def model(self, permission="application_control"):
        """The first chosen model holding the permission; its grants decide, as for typed commands."""
        settings = self.state.settings()
        choices = [m for m in (settings["selected_model"], settings["vi_local_model"],
                               settings["desktop_action_model"]) if m]
        allowed = [m for m in choices if self.state.model_permission(m).get(permission)]
        return (allowed or choices or [""])[0]

    def run(self, intent):
        model = self.model("system_monitor" if intent[0] == "read" else "application_control")
        reply, actions = self.answer(self.state, model, intent)
        seconds = self.preferences()["follow_up"]
        if actions:
            self.follow = True
            return self.reply("listen", say="Anything else?", seconds=seconds)
        if intent[0] == "read" and reply.startswith("Vi Bridge ·"):
            self.follow = True
            return self.reply("listen", say=reply + "\nAnything else?", seconds=seconds)
        self.message = reply[:200]
        self.reply("standby", say=reply)

    def transcribe(self, wav):
        boundary = "vi-ear-" + os.urandom(12).hex()
        body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"vi.wav\"\r\n"
                "Content-Type: audio/wav\r\n\r\n").encode() + wav + f"\r\n--{boundary}--\r\n".encode()
        result = self.state.services.transcribe(self.state.credentials.get("open-webui") or "", body,
                                                "multipart/form-data; boundary=" + boundary)
        return result["text"]

    def reply(self, command, say=None, chime=None, seconds=0):
        data = {"cmd": command}
        if seconds:
            data["seconds"] = seconds
        if say:
            voices = self.state.settings()["voice_preferences"].get("voices", {})
            try:
                audio, _ = self.state.services.kokoro_speech(
                    {"input": say[:600], "voice": voices.get(self.model()) or "af_heart"})
                data["audio"] = base64.b64encode(audio).decode("ascii")
            except self.failure:
                self.message = "Kokoro is unavailable: " + say[:150]
                chime = chime or "end"
        if chime:
            data["chime"] = chime
        self.send(data)
