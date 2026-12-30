#!/usr/bin/python3
"""A voice assistant for a Raspberry Pi 5 with an AI HAT+ 2 (Hailo-10H): press Talk, ask, and it answers aloud.

One turn goes through five stages, and each says what it does as `[TALKS] {json}` lines (docs/speech-records.md), which the
Speech Pipeline plugin draws:

    microphone       `arecord`, only while someone is listened to
    speech to text   Moonshine on the CPU, listening along, so the words are there as the recording ends
    thinking         a small language model on the Hailo chip, or Claude over the network (--brain cloud)
    text to speech   Phonon on the CPU (Piper for German): each sentence sounds as it is made, the next one meanwhile
    speaker          `aplay`

Make it yours: `answer` gets the words and gives the sentences to say. Sound stays in memory and never leaves this program.

    assistant.py                    English, thinking on the chip
    assistant.py --brain cloud      Claude thinks (ANTHROPIC_API_KEY); the chip is free for the camera program
    assistant.py --pretend --once   no microphone, chip or speaker: one made-up turn, to try everything else

Whoever may write to its socket makes it listen or stop: `{"on": true}` or `{"on": false}`, see `Buttons`.
"""
import argparse
import array
import contextlib
import datetime
import itertools
import json
import math
import os
import queue
import re
import select
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

RATE = 16000                # what the microphone gives a second,
BLOCK = 512                 # and how many of them at once: what Silero wants, 32 ms
SPEECH = 0.5                # Silero's probability from which a block is speech,
SPOKE = 3                   # and how many in a row count: a click is no word
HANG = 0.9                  # seconds of quiet after the last word that end a question
NOBODY = 5.0                # seconds without a word after which nobody spoke
LONGEST = 20.0              # seconds a question may take
MUTE = 5.0                  # seconds without any sound, not even silence, after which the microphone is broken
MAX_GAIN = 8.0              # how much a quiet microphone is turned up for speech to text
LEVEL = 0.05                # seconds each level of loudness stands for
EVERY = 0.25                # seconds of loudness in one record: four a second look live
STUCK = 10                  # seconds a speaker may be late with what it was given
LEAD = 0.25                 # seconds of silence before an answer: a sleeping speaker swallows its start
REMEMBERED = 6              # questions and answers kept in mind,
FORGET = 300                # until nobody spoke for this many seconds
TOKENS = 120                # the longest answer: it is spoken, and the chip makes about 7 tokens a second
CLOUD = "claude-haiku-5-5"  # who thinks with --brain cloud

SYSTEM = {
    "en": "You are a friendly voice assistant on a Raspberry Pi. Your answers are spoken aloud: one or two short, plain "
          "sentences. No lists, no markup, no emoji. You can't look anything up or switch anything; say so if asked to.",
    "de": "Du bist ein freundlicher Sprachassistent auf einem Raspberry Pi. Deine Antworten werden vorgelesen: ein oder zwei "
          "kurze, einfache Sätze auf Deutsch. Keine Listen, keine Formatierung, keine Emojis. Du kannst nichts nachschlagen "
          "und nichts schalten; sag das, wenn jemand darum bittet.",
}
PIPER = {"de": "de_DE-thorsten-medium"}     # the languages Phonon has no free model for


def answer(heard: str, before: list[dict], brain):
    """Make it yours: the words someone said come in, what to say goes out, in pieces of any size. `before` is what was said
    before, oldest first. Anything works, such as

        if "light" in heard:
            switch_the_light()
            yield "Done."
            return
    """
    # First: at the end, a small model answers sums with the time.
    system = f"It is {datetime.datetime.now():%A, %d %B %Y, %H:%M}. {brain.system}"
    yield from brain.words(system, [*before, {"role": "user", "content": heard}])


# --- What happens, as records ---------------------------------------------------------------------------------------------

def log(line: str) -> None:
    print(line, file=sys.stderr, flush=True)


class Watcher:
    """Whoever shows on the Raspberry Pi itself what happens, such as `face.py`: each record goes to its socket, if there is one."""

    def __init__(self):
        self.path = os.environ.get("PI5_FACE_SOCKET") or f"/run/user/{os.getuid()}/pi5-face.sock"
        self.socket = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
        self.socket.setblocking(False)

    def tell(self, record: str) -> None:
        with contextlib.suppress(OSError):      # nobody there, or it can't keep up: the turn goes on
            self.socket.sendto(record.encode(), self.path)


WATCHER = Watcher()


def talks(kind: str, at: float | None = None, **fields) -> None:
    """One record; `at` is the time.monotonic() it happened, now when left out. A field that is None is left out."""
    ago = 0 if at is None else time.monotonic() - at
    record = {"kind": kind, "t": round((time.time() - ago) * 1000), **{k: v for k, v in fields.items() if v is not None}}
    said = json.dumps(record, ensure_ascii=False, separators=(",", ":"))
    log("[TALKS] " + said)
    WATCHER.tell(said)


def ready() -> None:
    """Tells systemd that the models are loaded: until then the service is `activating`, and the plugin says so."""
    path = os.environ.get("NOTIFY_SOCKET")
    if path:
        with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as systemd, contextlib.suppress(OSError):
            systemd.sendto(b"READY=1", "\0" + path[1:] if path.startswith("@") else path)


def loudness(samples) -> float:
    """0 to 1 for 16-bit samples: from a quiet room (-60 dB) to someone close (-20 dB)."""
    rms = math.sqrt(sum(sample * sample for sample in samples) / max(len(samples), 1))
    return round(min(max((20 * math.log10(max(rms, 1) / 32768) + 60) / 40, 0), 1), 2)


class Levels:
    """Loudness as it comes, some of it in each record."""

    def __init__(self, kind: str, every: float):
        self.kind, self.every = kind, every
        self.levels: list[float] = []
        self.begun = 0.0

    def add(self, level: float, at: float) -> None:
        if not self.levels:
            self.begun = at
        self.levels.append(level)
        if len(self.levels) * self.every >= EVERY:
            self.say()

    def say(self) -> None:
        if self.levels:
            talks(self.kind, self.begun, every=round(self.every * 1000), levels=self.levels)
            self.levels = []


class NotReady(Exception):
    """Something this program needs isn't there; its words are for the person."""


class Trouble(Exception):
    """A stage of this turn went wrong: which, and what in a few words. The next turn may work."""

    def __init__(self, stage: str, text: str):
        super().__init__(text)
        self.stage = stage


# --- The microphone and speech to text ------------------------------------------------------------------------------------

class Pause:
    """When a question is over: fed how sure Silero is of speech in each block, it says why once it is."""

    def __init__(self):
        self.passed = 0.0
        self.spoken: float | None = None    # when the last word ended
        self.run = 0

    def feed(self, sure: float) -> str | None:
        self.passed += BLOCK / RATE
        self.run = self.run + 1 if sure >= SPEECH else 0
        # Once someone spoke, every block of speech keeps the question open; before, only a word does.
        if self.run >= (SPOKE if self.spoken is None else 1):
            self.spoken = self.passed
        if self.spoken is None:
            return "nobody spoke" if self.passed >= NOBODY else None
        if self.passed - self.spoken >= HANG:
            return "silence"
        return "too long" if self.passed >= LONGEST else None


def onnx(path: str):
    import onnxruntime
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1
    return onnxruntime.InferenceSession(path, sess_options=options, providers=["CPUExecutionProvider"])


class Ear:
    """The microphone, Silero, which knows speech from noise, and Moonshine, which writes it down."""
    engine = "Moonshine"

    def __init__(self, folder: str, language: str, microphone: str):
        from moonshine_voice import ModelArch, Transcriber
        self.microphone = microphone
        self.silero = onnx(needed(folder, "silero_vad.onnx"))
        self.moonshine = Transcriber(needed(folder, f"moonshine-{language}"), ModelArch.SMALL_STREAMING)

    def listen(self, stop: threading.Event) -> str | None:
        """What was said; `None` when nobody spoke or it was stopped. The microphone is open only in here."""
        import numpy
        command = ["arecord", "-q", "-D", self.microphone, "-t", "raw", "-f", "S16_LE", "-r", str(RATE), "-c", "1"]
        state, tail = numpy.zeros((2, 1, 128), numpy.float32), numpy.zeros(64, numpy.float32)
        pause, levels, words, why = Pause(), Levels("mic", BLOCK / RATE), Words(self.moonshine), None
        with Running(command, stdout=subprocess.PIPE, bufsize=0) as recording:    # unbuffered: select sees only the pipe
            block, last = b"", time.monotonic()
            try:
                while why is None:
                    # Never just read: a microphone that hangs would hold up Stop too.
                    came = select.select([recording.stdout], [], [], 0.1)[0]
                    if stop.is_set():
                        return None
                    if came and (piece := recording.stdout.read(BLOCK * 2 - len(block))):
                        block, last = block + piece, time.monotonic()
                    elif came or time.monotonic() - last > MUTE:
                        raise Trouble("mic", "the microphone gives no sound")
                    if len(block) < BLOCK * 2:
                        continue
                    levels.add(loudness(array.array("h", block)), time.monotonic() - BLOCK / RATE)
                    sound = numpy.frombuffer(block, numpy.int16).astype(numpy.float32) / 32768
                    words.add(sound)
                    sure, state = self.silero.run(None, {"input": numpy.concatenate([tail, sound])[None], "state": state,
                                                         "sr": numpy.array(RATE, numpy.int64)})
                    tail = sound[-64:]
                    why, block = pause.feed(float(sure[0, 0])), b""
            finally:
                levels.say()
                text = words.end()
        silence = None if pause.spoken is None else round((pause.passed - pause.spoken) * 1000)
        talks("pause", by=why, silence=silence)
        return None if pause.spoken is None else text


class Words:
    """Moonshine beside one recording, on a thread of its own: it never holds up the microphone."""

    def __init__(self, moonshine):
        self.stream = moonshine.create_stream(0.5)
        self.stream.start()
        self.blocks: queue.Queue = queue.Queue()
        self.peak, self.said, self.failed = 0.0, "", False
        self.thread = threading.Thread(target=self.work, daemon=True)
        self.thread.start()

    def add(self, sound) -> None:
        self.blocks.put(sound)

    def work(self) -> None:
        import numpy
        lines: dict[int, str] = {}

        def heard(event) -> None:
            if getattr(event, "line", None) is None:
                return
            lines[event.line.line_id] = event.line.text.strip()
            said = " ".join(text for text in lines.values() if text)
            if said and said != self.said:
                self.said = said
                talks("partial", text=said)
        self.stream.add_listener(heard)
        while (sound := self.blocks.get()) is not None:
            # A quiet microphone is misheard: up to 90 % of full scale, but not so far that the room's rustle becomes words.
            self.peak = max(self.peak, float(numpy.max(numpy.abs(sound))))
            gain = min(MAX_GAIN, 0.9 / self.peak) if self.peak else 1
            try:
                self.stream.add_audio((sound * gain).tolist(), RATE)
            except Exception as why:  # noqa: BLE001 - Moonshine's own, of many kinds
                log(f"Moonshine failed: {why}")
                self.failed = True
                return

    def end(self) -> str:
        """All of the words."""
        self.blocks.put(None)
        self.thread.join()
        try:
            if self.failed:
                raise Trouble("stt", "Moonshine failed")
            self.stream.remove_all_listeners()
            transcript = self.stream.stop()
            return " ".join(line.text.strip() for line in (transcript.lines if transcript else []) if line.text.strip())
        finally:
            self.stream.close()


class Running(contextlib.AbstractContextManager):
    """A program that is gone when its block ends, however it does."""

    def __init__(self, command: list[str], **pipes):
        try:
            self.process = subprocess.Popen(command, stderr=subprocess.DEVNULL, **pipes)
        except FileNotFoundError:
            raise NotReady(f"{command[0]} isn't installed: sudo apt install alsa-utils") from None

    def __enter__(self) -> subprocess.Popen:
        return self.process

    def __exit__(self, *_) -> None:
        self.process.kill()
        self.process.wait()
        for pipe in (self.process.stdin, self.process.stdout):
            if pipe:
                with contextlib.suppress(OSError):    # it was killed with sound still to come
                    pipe.close()


# --- Thinking -------------------------------------------------------------------------------------------------------------

class ChipBrain:
    """A small language model on the Hailo chip. Nothing leaves the Raspberry Pi; no other program can use the chip meanwhile."""
    doing = "thinking on Hailo"

    def __init__(self, file: str, language: str):
        os.environ.setdefault("HAILORT_LOGGER_PATH", "NONE")   # else it leaves a log file wherever it runs
        self.system = SYSTEM[language]
        try:
            from hailo_platform import VDevice, __version__
            from hailo_platform.genai import LLM
        except ImportError:
            raise NotReady("HailoRT for the Hailo-10H isn't installed: sudo apt install hailo-h10-all, or --brain cloud") from None
        started = time.monotonic()
        try:
            self.device = VDevice(VDevice.create_params())
        except Exception as why:  # noqa: BLE001 - HailoRT's own, of many kinds
            raise NotReady("The Hailo chip can't be used. Another program may hold it, such as the camera program: only one can. "
                           f"HailoRT says: {why}") from None
        self.model = LLM(self.device, file)
        self.engine = os.path.basename(file).removesuffix(".hef").removesuffix("-Instruct")
        log(f"[HAILO] loaded {self.engine} (HailoRT {__version__}) in {time.monotonic() - started:.1f} s")

    def words(self, system: str, messages: list[dict]):
        try:
            self.model.clear_context()
            prompt = [{"role": "system", "content": system}, *messages]
            with self.model.generate(prompt=prompt, max_generated_tokens=TOKENS, do_sample=False) as words:
                for word in words:
                    yield word.replace("<|im_end|>", "")
        except GeneratorExit:
            raise
        except Exception as why:  # noqa: BLE001 - HailoRT's own, of many kinds
            log(f"The language model failed: {why}")
            raise Trouble("think", "the language model failed") from None

    def close(self) -> None:
        self.model.release()
        self.device.release()
        log("[HAILO] unloaded")


class CloudBrain:
    """Claude, over the network. What was said goes there as text, never the sound."""
    doing = "asking Claude"
    engine = "Claude"

    def __init__(self, language: str):
        self.system = SYSTEM[language]
        self.key = os.environ.get("ANTHROPIC_API_KEY", "")
        if not self.key:
            raise NotReady("--brain cloud needs a line ANTHROPIC_API_KEY=… in ~/pi5-assistant/secrets.env on the Raspberry Pi.")

    def words(self, system: str, messages: list[dict]):
        body = {"model": CLOUD, "max_tokens": 1000, "stream": True, "system": system, "messages": messages}
        request = urllib.request.Request("https://api.anthropic.com/v1/messages", json.dumps(body).encode(), {
            "content-type": "application/json", "x-api-key": self.key, "anthropic-version": "2023-06-01"})
        try:
            with urllib.request.urlopen(request, timeout=20) as lines:
                for line in lines:
                    if not line.startswith(b"data: "):
                        continue
                    event = json.loads(line[6:])
                    if event["type"] == "error":
                        raise Trouble("think", "Claude had a problem")
                    if event["type"] == "content_block_delta" and event["delta"]["type"] == "text_delta":
                        yield event["delta"]["text"]
        except urllib.error.HTTPError as why:
            raise Trouble("think", f"Claude refused the request ({why.code})") from None
        except (OSError, ValueError, KeyError):
            raise Trouble("think", "Claude can't be reached") from None

    def close(self) -> None:
        pass


# --- Text to speech and the speaker ---------------------------------------------------------------------------------------

def spoken(chunks, rate: int):
    """Float samples as 16-bit ones, without the silence before the first sound and after the last."""
    import numpy
    before, after, quiet = round(rate * 0.03), round(rate * 0.15), 328      # -40 dB
    begun, held = False, numpy.zeros(0, numpy.int16)
    for chunk in chunks:
        held = numpy.concatenate([held, (numpy.clip(numpy.asarray(chunk), -1, 1) * 32767).astype(numpy.int16)])
        loud = numpy.flatnonzero(numpy.abs(held) > quiet)
        if not len(loud):
            held = held if begun else held[-before:]
            continue
        if not begun:
            begun, held, loud = True, held[max(loud[0] - before, 0):], loud - max(loud[0] - before, 0)
        yield held[:loud[-1] + 1].tobytes()
        held = held[loud[-1] + 1:]                      # a pause, or the end: the next sound says which
    if begun:
        yield held[:after].tobytes()


class Phonon:
    """Speaks as it goes: a sentence sounds long before all of it is made. One of the 165 voices of gradium/phonon-voices, or its own."""
    engine = "Phonon"

    def __init__(self, folder: str, language: str, voice: str | None):
        import ptts
        ptts.set_num_threads(1)                         # three times as fast as speech on one core of a Raspberry Pi 5
        self.tts = ptts.TTS(needed(folder, f"phonon-{language}"), device="cpu", quant="q8", lang=language, seed=42)
        self.voice = voice or "default"
        if voice:
            self.tts.add_voice(voice, needed(folder, f"voice-{voice}.safetensors"))
        self.rate = self.tts.sample_rate

    def make(self, sentence: str):
        """The sentence as 16-bit samples, piece by piece."""
        try:
            with self.tts.stream(sentence, voice=self.voice, seed=42) as chunks:
                yield from spoken(chunks, self.rate)
        except GeneratorExit:
            raise
        except Exception as why:  # noqa: BLE001 - the engine's own, of many kinds
            log(f"Phonon failed: {why}")
            raise Trouble("tts", "Phonon failed on a sentence") from None


class Piper:
    engine = "Piper"

    def __init__(self, folder: str, language: str):
        from piper_tts import PiperVoice
        self.piper = PiperVoice.load(needed(folder, f"{PIPER[language]}.onnx"))
        self.rate = self.piper.config.sample_rate

    def make(self, sentence: str):
        try:
            for chunk in self.piper.synthesize(sentence):
                yield chunk.audio_int16_bytes
        except Exception as why:  # noqa: BLE001 - Piper's and the model's own, of many kinds
            log(f"Piper failed: {why}")
            raise Trouble("tts", "Piper failed on a sentence") from None


class Speaker:
    def __init__(self, name: str):
        self.name = name

    def tell(self) -> None:
        """Says where the sound goes, by its name, where PipeWire knows."""
        if self.name != "default":
            talks("output", name=self.name)
            return
        with contextlib.suppress(OSError, subprocess.TimeoutExpired):
            said = subprocess.run(["wpctl", "inspect", "@DEFAULT_AUDIO_SINK@"], capture_output=True, text=True, timeout=3).stdout
            if name := re.search(r'node\.description = "(.+)"', said):
                talks("output", name=name[1])

    def play(self, pieces, rate: int, stop: threading.Event, quiet: bool = False) -> bool:
        """Until all pieces have sounded; `False` when it was stopped. `quiet` for a sound that is no part of the answer."""
        command = ["aplay", "-q", "-D", self.name, "-t", "raw", "-f", "S16_LE", "-r", str(rate), "-c", "1"]
        step = round(rate * LEVEL) * 2
        loud: list[float] = []
        handed: float | None = None                     # since when it is the speaker's turn; None while the voice makes more
        with Running(command, stdin=subprocess.PIPE) as playing:
            def fill() -> None:
                nonlocal handed
                rest = b""
                with contextlib.suppress(OSError, ValueError):      # it was stopped
                    for piece in pieces:
                        rest += piece
                        while len(rest) >= step:
                            loud.append(loudness(array.array("h", rest[:step])))
                            rest = rest[step:]
                        handed = time.monotonic()
                        playing.stdin.write(piece)      # blocks while the pipe is full
                        playing.stdin.flush()
                        handed = None
                    playing.stdin.close()
                handed = time.monotonic()
            threading.Thread(target=fill, daemon=True).start()
            begun, levels, told = time.monotonic(), Levels("speaker", LEVEL), 0
            while playing.poll() is None and not stop.wait(LEVEL):
                while told < len(loud) and told * LEVEL <= time.monotonic() - begun:
                    if not quiet:
                        levels.add(loud[told], begun + told * LEVEL)
                    told += 1
                since = handed                          # `fill` may change it meanwhile
                if since is not None and time.monotonic() - since > len(loud) * LEVEL + STUCK:
                    raise Trouble("speaker", "the speaker takes no sound")
            levels.say()
            if playing.poll():
                raise Trouble("speaker", "no sound could be played")
        return not stop.is_set()


def blip() -> bytes:
    """A short rising tone: I am listening."""
    count = round(RATE * 0.12)
    return array.array("h", (round(9000 * math.sin(math.pi * n / count) ** 2 * math.sin(2 * math.pi * (660 + 2500 * n / RATE) * n / RATE))
                             for n in range(count))).tobytes()


# --- Without any hardware -------------------------------------------------------------------------------------------------

MADE_UP = {
    "en": [("Why is the sky blue?", "Air scatters blue light the most. (Made up: --pretend)"),
           ("Who are you?", "I am a made-up assistant. Nobody listens, and I make no sound. (--pretend)")],
    "de": [("Warum ist der Himmel blau?", "Luft streut blaues Licht am meisten. (Ausgedacht: --pretend)"),
           ("Wer bist du?", "Ich bin ein ausgedachter Assistent. Niemand hört zu, und ich mache keinen Ton. (--pretend)")],
}


class Pretend:
    """No microphone, no chip, no speaker: somebody asks one of two things, and hears the answer."""
    engine = "made up"
    rate = RATE
    doing = "making something up"
    system = ""

    def __init__(self, language: str):
        self.turns, self.said = MADE_UP[language], -1

    def listen(self, stop: threading.Event) -> str | None:
        self.said += 1
        words = self.turns[self.said % len(self.turns)][0].split(" ")
        levels = Levels("mic", LEVEL)
        for n in range(round((len(words) * 0.35 + HANG) / LEVEL)):
            if stop.wait(LEVEL):
                return None
            spoken = n * LEVEL / 0.35
            levels.add(round(0.05 + (abs(math.sin(n * 0.9)) * 0.7 if spoken < len(words) else 0), 2), time.monotonic() - LEVEL)
            if n % 7 == 0 and 0 < spoken < len(words):
                talks("partial", text=" ".join(words[:math.ceil(spoken)]))
        talks("pause", by="silence", silence=round(HANG * 1000))
        return " ".join(words)

    def words(self, system: str, messages: list[dict]):
        for word in self.turns[self.said % len(self.turns)][1].split(" "):
            time.sleep(0.08)
            yield word + " "

    def make(self, sentence: str):
        time.sleep(0.1)
        count = round(RATE * 0.06 * len(sentence))
        yield array.array("h", (round(6000 * abs(math.sin(n / RATE * 11)) * math.sin(n * 0.2)) for n in range(count))).tobytes()

    def tell(self) -> None:
        talks("output", name="made up")

    def play(self, pieces, rate: int, stop: threading.Event, quiet: bool = False) -> bool:
        samples, levels = array.array("h", b"".join(pieces)), Levels("speaker", LEVEL)
        step = round(rate * LEVEL)
        for at in range(0, 0 if quiet else len(samples), step):
            levels.add(loudness(samples[at:at + step]), time.monotonic())
            if stop.wait(LEVEL):
                return False
        levels.say()
        return True

    def close(self) -> None:
        pass


# --- A turn ---------------------------------------------------------------------------------------------------------------

# The end of a sentence: not "3." or "e.g.".
END = re.compile(r"(?<=[.!?…])(?<!\d\.)(?<!\b[^\W\d]\.)\s+")


def sentences(pieces):
    """Whole sentences as soon as they are there. A model that reached its limit leaves half of one: it isn't said, unless it is
    all there is."""
    left, any_yet = "", False
    for piece in pieces:
        left += piece
        *whole, left = END.split(left)
        for sentence in whole:
            if re.search(r"\w", sentence):
                any_yet = True
                yield sentence.strip()
    left = left.strip()
    if re.search(r"\w", left) and (not any_yet or re.search(r"[.!?…)\"'”]$", left)):
        yield left


class Assistant:
    def __init__(self, ear, brain, voice, speaker, pitch: float = 0):
        self.ear, self.brain, self.voice, self.speaker = ear, brain, voice, speaker
        # Lower and slower together, or higher and faster, as on a tape.
        self.rate = round(voice.rate * 2 ** (pitch / 12))
        self.said: list[dict] = []
        self.last = 0.0

    def turn(self, stop: threading.Event, by: str = "button") -> None:
        """Listens, thinks and answers once; `stop` ends it wherever it is."""
        talks("start", by=by)
        why = None
        try:
            threading.Thread(target=self.beep, args=(stop,), daemon=True).start()
            heard = self.ear.listen(stop)
            if heard is None:
                why = None if stop.is_set() else "nobody spoke"
            else:
                talks("heard", text=heard, engine=self.ear.engine)
                if re.search(r"\w", heard):
                    self.reply(heard, stop)
                else:
                    why = "no words"
        except Trouble as trouble:
            talks("failed", stage=trouble.stage, text=str(trouble))
            why = "something failed"
        talks("end", why="stopped" if stop.is_set() else why)

    def beep(self, stop: threading.Event) -> None:
        with contextlib.suppress(Trouble, NotReady):    # a speaker that fails says so with the answer
            self.speaker.play([blip()], RATE, stop, quiet=True)

    def voiced(self, sentence: str, clips: queue.Queue, cut) -> None:
        """Makes a sentence, and hands it over with its first sound; `cut()` says that nobody wants the rest."""
        sound: queue.Queue = queue.Queue()
        try:
            with contextlib.closing(self.voice.make(sentence)) as pieces:
                for n, piece in enumerate(pieces):
                    sound.put(piece)
                    if n == 0:
                        talks("voiced", text=sentence)
                        clips.put((sentence, sound))
                    if cut():
                        return
            talks("made", text=sentence)
        finally:
            sound.put(None)

    def reply(self, heard: str, stop: threading.Event) -> None:
        if time.monotonic() - self.last > FORGET:
            self.said = []
        talks("doing", text=self.brain.doing, engine=self.brain.engine)
        threading.Thread(target=self.speaker.tell, daemon=True).start()
        clips: queue.Queue = queue.Queue()
        over = threading.Event()    # nobody plays them any more

        def make() -> None:
            """Thinks and makes sound, a sentence ahead of the speaker."""
            try:
                with contextlib.closing(answer(heard, list(self.said), self.brain)) as pieces:
                    # Asked at every piece: a sentence takes the chip seconds.
                    for sentence in sentences(itertools.takewhile(lambda _: not (stop.is_set() or over.is_set()), pieces)):
                        if stop.is_set() or over.is_set():
                            break
                        talks("make", text=sentence, engine=self.voice.engine)
                        self.voiced(sentence, clips, lambda: stop.is_set() or over.is_set())
            except Exception as why:  # noqa: BLE001 - whatever `answer` does, the turn has to end
                if not isinstance(why, Trouble):
                    log(f"The answer failed: {type(why).__name__}: {why}")
                    why = Trouble("think", "the answer failed")
                clips.put(why)
            finally:
                clips.put(None)
        maker = threading.Thread(target=make, daemon=True)
        maker.start()
        spoken = []
        try:
            while (clip := clips.get()) is not None and not stop.is_set():
                if isinstance(clip, Trouble):
                    raise clip
                sentence, sound = clip
                pieces = iter(sound.get, None)
                if not spoken:
                    pieces = itertools.chain([bytes(2 * round(self.rate * LEAD))], pieces)
                talks("play", text=sentence)
                if not self.speaker.play(pieces, self.rate, stop):
                    break
                talks("played", text=sentence)
                spoken.append(sentence)
        finally:
            over.set()
            maker.join()    # the next turn needs the model
        self.last = time.monotonic()
        # What was cut short is not remembered: half an answer confuses a small model.
        if spoken and not stop.is_set():
            self.said += [{"role": "user", "content": heard}, {"role": "assistant", "content": " ".join(spoken)}]
            self.said = self.said[-2 * REMEMBERED:]


def listening(path: str) -> bool:
    """Whether a running program has this socket: the file alone may be one left by a program that was killed."""
    with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as other:
        try:
            other.connect(path)
            return True
        except OSError:
            return False


def socket_path() -> str:
    return os.environ.get("PI5_ASSISTANT_SOCKET") or f"/run/user/{os.getuid()}/pi5-assistant.sock"


def alone() -> None:
    """Refuses to run beside another one, which would lose its socket."""
    if listening(socket_path()):
        raise NotReady("The assistant is running already: systemctl --user stop pi5-assistant")


class Buttons:
    """Where Talk and Stop come in: one JSON datagram each, `{"on": true}` or `{"on": false}`, on a socket only this user's
    programs reach."""

    def __init__(self, talk: threading.Event, stop: threading.Event):
        self.path = socket_path()
        self.talk, self.stop = talk, stop
        self.busy = False
        self.socket = None
        if not os.path.isdir(os.path.dirname(self.path)):
            log("Nobody can press Talk: there is no /run/user folder here")
            return
        alone()
        if os.path.exists(self.path):
            os.unlink(self.path)                          # one left by a program that was killed
        self.socket = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
        self.socket.bind(self.path)
        os.chmod(self.path, 0o600)
        threading.Thread(target=self.listen, daemon=True).start()

    def listen(self) -> None:
        while True:
            try:
                pressed = json.loads(self.socket.recv(1024))["on"]
            except OSError:
                return                                    # closed
            except (ValueError, KeyError, TypeError):
                continue
            if pressed is False:
                self.stop.set()
            elif pressed is True and not self.busy:       # a second Talk while it talks is no second question
                self.talk.set()

    def close(self) -> None:
        if self.socket:
            self.socket.close()
            with contextlib.suppress(FileNotFoundError):
                os.unlink(self.path)


def needed(folder: str, name: str) -> str:
    path = os.path.join(folder, name)
    if not os.path.exists(path):
        raise NotReady(f"{path} is missing: starter/install-assistant.sh downloads it.")
    return path


def main() -> int:
    here = os.path.dirname(os.path.abspath(__file__))
    parser = argparse.ArgumentParser(description="A voice assistant: press Talk, ask, and it answers aloud.")
    parser.add_argument("--brain", choices=("chip", "cloud"), default="chip", help="who thinks: the Hailo chip, or Claude")
    parser.add_argument("--language", choices=tuple(SYSTEM), default="en")
    parser.add_argument("--voice", metavar="NAME", help="one of gradium/phonon-voices, such as Zoey or Anton; for English")
    parser.add_argument("--pitch", type=float, default=0, metavar="SEMITONES", help="lower and slower (-2), or higher and faster (2)")
    parser.add_argument("--llm", metavar="HEF", help="another language model for the chip")
    parser.add_argument("--models", metavar="FOLDER", default=os.path.join(here, "models"))
    parser.add_argument("--microphone", metavar="NAME", default="default", help="as `arecord -L` names it")
    parser.add_argument("--speaker", metavar="NAME", default="default", help="as `aplay -L` names it")
    parser.add_argument("--pretend", action="store_true", help="made-up talk: no microphone, no chip, no speaker")
    parser.add_argument("--once", action="store_true", help="one turn right now, then the end")
    args = parser.parse_args()
    talk, stop, leave = threading.Event(), threading.Event(), threading.Event()

    def end(*_) -> None:
        leave.set()
        stop.set()
        talk.set()
    for name in (signal.SIGTERM, signal.SIGINT):
        signal.signal(name, end)
    try:
        if not args.once:           # that takes no buttons
            alone()                 # before the models and the chip: the other one holds it
        if args.pretend:
            ear = brain = voice = speaker = Pretend(args.language)
        else:
            ear, speaker = Ear(args.models, args.language, args.microphone), Speaker(args.speaker)
            voice = Piper(args.models, args.language) if args.language in PIPER else Phonon(args.models, args.language, args.voice)
            brain = CloudBrain(args.language) if args.brain == "cloud" else ChipBrain(
                args.llm and os.path.expanduser(args.llm) or needed(args.models, "Qwen2.5-1.5B-Instruct.hef"), args.language)
    except NotReady as why:
        log(str(why))
        return 1
    assistant = Assistant(ear, brain, voice, speaker, args.pitch)
    if args.once:
        assistant.turn(stop, by="--once")
        brain.close()
        return 0
    try:
        buttons = Buttons(talk, stop)
    except NotReady as why:
        log(str(why))
        brain.close()
        return 1
    log("Ready: press Talk.")
    ready()
    try:
        while not leave.is_set():
            talk.wait()
            talk.clear()
            if leave.is_set():
                break
            buttons.busy = True
            stop.clear()
            assistant.turn(stop)
            buttons.busy = False
    except NotReady as why:
        log(str(why))
        return 1
    finally:
        buttons.close()
        brain.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
