"""Vi Ear: captures the microphone and waits for the wake word. Runs in .venv-ear.

Talks to the backend with one JSON object per line on stdin and stdout. Audio
stays in this process unless a phrase starts with a wake word, or the backend
asked it to listen.
"""
import array
import base64
import io
import json
import math
import os
import queue
import subprocess
import sys
import tempfile
import threading
import wave

RATE = 16000
FRAME = 3200          # 100 ms of 16-bit mono
PREROLL = 3           # frames kept before speech starts
END_QUIET = 8         # 0.8 s of silence ends a phrase
MAX_FRAMES = 120      # 12 s
SENSITIVITY = 1.3     # speech this much quieter than the base thresholds still counts
MIN_LEVEL = 600 / SENSITIVITY
NOISE_RATIO = 3 / SENSITIVITY
WAKE_SECONDS = 5


def wake_match(text, wake):
    """"alone" or "inline" when the phrase starts with a wake word, else None."""
    words = text.split()
    for phrase in sorted((w.split() for w in wake), key=len, reverse=True):
        if phrase and words[:len(phrase)] == phrase:
            return "inline" if words[len(phrase):] else "alone"
    return None


def level(frame):
    samples = array.array("h", frame[:len(frame) // 2 * 2])
    return math.sqrt(sum(s * s for s in samples) / len(samples)) if samples else 0.0


def to_wav(pcm):
    out = io.BytesIO()
    with wave.open(out, "wb") as target:
        target.setnchannels(1)
        target.setsampwidth(2)
        target.setframerate(RATE)
        target.writeframes(pcm)
    return out.getvalue()


def chime(kind):
    notes = {"wake": (660, 990), "end": (660, 440), "fail": (330, 247)}[kind]
    samples = array.array("h")
    for tone in notes:
        count = RATE // 10
        for i in range(count):
            fade = min(1.0, i / 160, (count - i) / 160)
            samples.append(int(7000 * fade * math.sin(2 * math.pi * tone * i / RATE)))
    return to_wav(samples.tobytes())


class Listener:
    """standby: wake word only. listening: send the next phrase. busy: ignore."""

    def __init__(self, recognize, emit, play, wake=("vi", "hey vi", "vee")):
        self.recognize, self.emit, self.play = recognize, emit, play
        self.wake = list(wake)
        self.noise = MIN_LEVEL / 3
        self.state = "standby"
        self.wait = 0
        self.reset()

    def reset(self):
        self.frames, self.before, self.quiet = [], [], 0

    def to(self, state, seconds=0):
        self.state, self.wait = state, int(seconds * 10)
        self.reset()
        self.emit({"event": "state", "state": state})

    def command(self, data):
        name = data.get("cmd")
        if name == "config":
            self.wake = [w for w in data.get("wake", []) if isinstance(w, str)] or self.wake
            return
        if name not in ("listen", "standby", "busy"):
            return
        if data.get("audio"):
            self.play(base64.b64decode(data["audio"]))
        if data.get("chime"):
            self.play(chime(data["chime"]))
        self.to({"listen": "listening"}.get(name, name), data.get("seconds", WAKE_SECONDS))

    def feed(self, frame):
        if self.state == "busy":
            return
        volume = level(frame)
        voiced = volume > max(MIN_LEVEL, self.noise * NOISE_RATIO)
        if not voiced:
            self.noise = self.noise * 0.95 + volume * 0.05
        if not self.frames:
            self.before = (self.before + [frame])[-PREROLL:]
            if voiced:
                self.frames, self.before = self.before, []
            elif self.state == "listening":
                self.wait -= 1
                if self.wait < 0:
                    self.play(chime("end"))
                    self.to("standby")
            return
        self.frames.append(frame)
        self.quiet = 0 if voiced else self.quiet + 1
        if self.quiet >= END_QUIET or len(self.frames) >= MAX_FRAMES:
            self.phrase(b"".join(self.frames))

    def phrase(self, audio):
        self.reset()
        inline = False
        if self.state == "standby":
            match = wake_match(self.recognize(audio), self.wake)
            if match is None:
                return
            if match == "alone":
                self.play(chime("wake"))
                self.to("listening", WAKE_SECONDS)
                return
            inline = True
        self.to("busy")
        self.emit({"event": "utterance", "inline": inline,
                   "wav": base64.b64encode(to_wav(audio)).decode("ascii")})


def play(data):
    suffix = ".wav" if data[:4] == b"RIFF" else ".mp3"
    with tempfile.NamedTemporaryFile(suffix=suffix, dir=os.environ.get("XDG_RUNTIME_DIR")) as handle:
        handle.write(data)
        handle.flush()
        try:
            subprocess.run(["pw-play", handle.name], timeout=30, check=False,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except (OSError, subprocess.TimeoutExpired):
            pass


def main():
    from vosk import KaldiRecognizer, Model, SetLogLevel

    SetLogLevel(-1)
    model = Model(sys.argv[1])
    inbox = queue.Queue(maxsize=600)

    def emit(event):
        print(json.dumps(event), flush=True)

    def recognize(audio):
        grammar = json.dumps([*listener.wake, "[unk]"])
        recognizer = KaldiRecognizer(model, RATE, grammar)
        words = []
        for start in range(0, len(audio), 8000):
            if recognizer.AcceptWaveform(audio[start:start + 8000]):
                words.append(json.loads(recognizer.Result())["text"])
        words.append(json.loads(recognizer.FinalResult())["text"])
        return " ".join(w for w in words if w)

    def read_commands():
        for line in sys.stdin:
            try:
                inbox.put(("command", json.loads(line)))
            except ValueError:
                pass
        inbox.put(("stop", None))      # the backend is gone

    def read_microphone(process):
        while True:
            frame = process.stdout.read(FRAME)
            if len(frame) < FRAME:
                break
            try:
                inbox.put_nowait(("audio", frame))
            except queue.Full:
                pass
        inbox.put(("stop", "The microphone capture stopped."))

    listener = Listener(recognize, emit, play)
    microphone = subprocess.Popen(
        ["pw-record", "--raw", "--rate", str(RATE), "--channels", "1", "--format", "s16", "-"],
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    threading.Thread(target=read_commands, daemon=True).start()
    threading.Thread(target=read_microphone, args=(microphone,), daemon=True).start()
    emit({"event": "ready"})
    try:
        while True:
            kind, data = inbox.get()
            if kind == "audio":
                listener.feed(data)
            elif kind == "command":
                if data.get("cmd") == "config":
                    unknown = sorted({word for phrase in data.get("wake", []) for word in phrase.split()
                                      if model.vosk_model_find_word(word) < 0})
                    emit({"event": "words", "unknown": unknown})
                listener.command(data)
                if data.get("audio") or data.get("chime"):
                    # Drop what the microphone heard of our own voice.
                    keep = []
                    while not inbox.empty():
                        item = inbox.get()
                        if item[0] != "audio":
                            keep.append(item)
                    for item in keep:
                        inbox.put(item)
            else:
                if data:
                    emit({"event": "error", "message": data})
                return
    finally:
        microphone.terminate()


if __name__ == "__main__":
    main()
