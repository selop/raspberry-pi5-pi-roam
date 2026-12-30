#!/usr/bin/python3
"""A face for the voice assistant, on a Raspberry Pi with a touch display: two eyes and a mouth that show what it does.

    awake        blinks and looks around; tap it to talk
    listening    wide eyes, and waves as loud as you are; tap again to stop
    thinking     looks up, three dots
    speaking     its mouth moves with the sound
    in trouble   for a moment, when something failed
    asleep       the assistant is off, or still loads its models

It hears the assistant's own records (docs/speech-records.md) on a socket, and presses its button on another: it needs no network,
and knows nothing but them. What it is drawn with, GTK and Cairo, comes with Raspberry Pi OS's desktop. Hold a finger on it for three
seconds to close it. Make it yours: the colours are below, POSES is how it looks in each state, and `draw` is the drawing. Or draw another
character: a folder with a look.py, whose class `Look` has `pressed`, `step`, `lively` and `paint` as `Face` has here.

    face.py                      full screen
    face.py --look FOLDER        another character
    face.py --pretend            goes through everything it can show, without an assistant
    face.py --pictures FOLDER    a PNG of each state, without a screen
"""
import argparse
import contextlib
import json
import math
import os
import random
import signal
import socket
import sys
import time
from dataclasses import dataclass, fields, replace

BACK = (0.10, 0.07, 0.06)       # red, green, blue, 0 to 1
EYES = (1.00, 0.93, 0.82)
MOUTH = (1.00, 0.93, 0.82)
CHEEKS = (0.93, 0.42, 0.24)
SIZE = (800, 480)               # what it is drawn for; any other screen shows it as big as it fits
FPS = 30
CALM = 12                       # pictures a second while it rests
HOLD = 3.0                      # seconds a finger has to stay to close it
SULK = 3.0                      # seconds it shows that something failed
LOST = 60.0                     # seconds without a word from the assistant after which its turn counts as over
HINTS = {"en": "The assistant is off", "de": "Der Assistent ist aus"}


@dataclass
class Pose:
    """How the face stands, each part from 0 to 1 unless it says otherwise."""
    open: float = 1.0           # the eyes: 0 closed,
    big: float = 1.0            # their size, 1 as drawn,
    x: float = 0.0              # and where they look, -1 to 1
    y: float = 0.0
    slant: float = 0.0          # their outer ends hang: sad
    smile: float = 0.6          # -1 a frown, 1 a grin
    mouth: float = 0.0          # how far it is open
    wide: float = 1.0           # its width, 1 as drawn
    waves: float = 0.0          # the waves at the sides
    dots: float = 0.0           # the dots of thinking
    sleep: float = 0.0          # the z's

    def towards(self, aim: "Pose", share: float) -> "Pose":
        return Pose(*(now + (then - now) * share for now, then in
                      ((getattr(self, each.name), getattr(aim, each.name)) for each in fields(self))))


POSES = {
    "awake": Pose(),
    "listening": Pose(big=1.14, smile=0.35, wide=0.55, waves=1),
    "thinking": Pose(open=0.8, x=0.45, y=-0.75, smile=0.05, wide=0.5, dots=1),
    "speaking": Pose(smile=0.7),
    "trouble": Pose(open=0.85, big=0.95, y=0.3, slant=1, smile=-0.7, wide=0.7),
    "asleep": Pose(open=0, y=0.25, smile=0.25, wide=0.5, sleep=1),
}
BUSY = ("listening", "thinking", "speaking")


class Mind:
    """What the assistant's records add up to: a state, and how loud it is now."""

    def __init__(self, here: bool = False):
        self.here = here                        # the assistant takes the button
        self.state = "awake"
        self.last = 0.0
        self.failed = -math.inf
        self.levels: list[tuple[float, float]] = []     # when each sounds, and how loud

    def hear(self, record: dict, now: float) -> None:
        kind, self.last = record.get("kind"), now
        if kind == "start":
            self.state, self.levels = "listening", []
        elif kind in ("pause", "heard", "doing"):
            self.state = "thinking"
        elif kind == "play":
            self.state = "speaking"
        elif kind == "failed":
            self.failed = now
        elif kind == "end":
            self.state, self.levels = "awake", []
        elif kind in ("mic", "speaker"):
            levels, every = record.get("levels"), record.get("every")
            if isinstance(levels, list) and isinstance(every, (int, float)) and 1 <= every <= 1000:
                # They come a quarter of a second at a time, just sounded: shown as long as they took.
                begin = max(now, self.levels[-1][0] + every / 1000 if self.levels else now)
                begin = now if begin > now + 0.5 else begin
                self.levels += [(begin + n * every / 1000, min(max(float(level), 0), 1))
                                for n, level in enumerate(levels[:200]) if isinstance(level, (int, float))]

    def now(self, now: float) -> str:
        if self.state in BUSY and now - self.last > LOST:
            self.state = "awake"
        if self.state in BUSY:
            return self.state
        if now - self.failed < SULK:
            return "trouble"
        return "awake" if self.here else "asleep"

    def loud(self, now: float) -> float:
        while len(self.levels) > 1 and self.levels[1][0] <= now:
            self.levels.pop(0)
        if not self.levels or not self.levels[0][0] <= now < self.levels[0][0] + 0.3:
            return 0.0
        return self.levels[0][1]


class Face:
    """The pose now, on its way to the state's own, with what makes it look alive."""

    def __init__(self, seed: int | None = None):
        self.random = random.Random(seed)
        self.pose = POSES["asleep"]
        self.level = 0.0
        self.blink, self.glance, self.gaze = 1.0, 2.0, (0.0, 0.0)
        self.pressed = False
        self.shape, self.still = (), False

    def step(self, state: str, loud: float, now: float, passed: float) -> None:
        aim = POSES[state]
        if state == "awake":
            if now >= self.glance:
                self.glance = now + self.random.uniform(1.5, 5)
                self.gaze = (self.random.uniform(-0.6, 0.6), self.random.uniform(-0.3, 0.3)) if self.random.random() < 0.6 else (0, 0)
            aim = replace(aim, x=self.gaze[0], y=self.gaze[1])
        if state == "speaking":
            aim = replace(aim, mouth=loud)
        if self.pressed:
            aim = replace(aim, big=aim.big * 0.9)
        # The mouth is quick, all else takes its time.
        pose = self.pose.towards(aim, 1 - math.exp(-passed * 9))
        self.pose = replace(pose, mouth=self.pose.mouth + (aim.mouth - self.pose.mouth) * (1 - math.exp(-passed * 28)))
        self.level += (loud - self.level) * (1 - math.exp(-passed * 14))
        if now > self.blink + 0.18:
            self.blink = now + self.random.uniform(2, 6)
        shape = tuple(round(getattr(self.pose, each.name), 2) for each in fields(self.pose))
        self.still = state == "awake" and shape == self.shape and self.lids(now) == 1
        self.shape = shape

    def lids(self, now: float) -> float:
        """How open a blink leaves the eyes."""
        into = (now - self.blink) / 0.18
        return abs(2 * into - 1) if 0 <= into <= 1 else 1.0

    def lively(self) -> bool:
        """Whether it needs every picture; else a dozen a second do."""
        return not self.still

    def paint(self, ink, width: int, height: int, now: float, hint: str = "") -> None:
        draw(ink, width, height, self.pose, self.level, self.lids(now), now, hint)


def draw(ink, width: int, height: int, pose: Pose, level: float, lids: float, now: float, hint: str = "") -> None:
    """The face at a moment, with a Cairo context."""
    ink.set_source_rgb(*BACK)
    ink.paint()
    scale = min(width / SIZE[0], height / SIZE[1])
    ink.translate(width / 2, height / 2)
    ink.scale(scale, scale)
    ink.set_line_cap(1)         # round
    breath = math.sin(now * 1.6) * 3
    for side in (-1, 1):
        ink.save()
        ink.translate(side * 155 + pose.x * 38, -45 + pose.y * 34 + breath)
        ink.rotate(side * pose.slant * 0.32)
        wide, high = 104 * pose.big, 150 * pose.big * pose.open * lids
        ink.set_source_rgb(*EYES)
        if high < 16:           # closed: a line that hangs
            ink.set_line_width(13)
            ink.move_to(-wide / 2, 0)
            ink.curve_to(-wide / 4, 22, wide / 4, 22, wide / 2, 0)
            ink.stroke()
        else:
            round_box(ink, -wide / 2, -high / 2, wide, high, min(wide, high) / 2 * 0.92)
            ink.fill()
        ink.restore()
        ink.set_source_rgba(*CHEEKS, 0.30 + 0.2 * max(pose.smile, 0))
        ellipse(ink, side * 255 + pose.x * 20, 78 + breath, 44, 25)
        ink.fill()
        if pose.waves > 0.02:
            for ring in range(3):
                strong = pose.waves * min(max(level * 3.4 - ring * 0.8, 0.12 if ring == 0 else 0), 1)
                ink.set_source_rgba(*CHEEKS, strong)
                ink.set_line_width(11)
                middle = 0 if side > 0 else math.pi
                ink.arc(side * 262, -45, 58 + ring * 30, middle - 0.55, middle + 0.55)
                ink.stroke()
    lips(ink, pose, 118 + breath)
    for dot in range(3):
        if pose.dots > 0.02:
            up = max(math.sin(now * 5 - dot * 0.8), 0)
            ink.set_source_rgba(*EYES, pose.dots * (0.35 + 0.65 * up))
            ellipse(ink, (dot - 1) * 36, 192 - 9 * up, 9, 9)
            ink.fill()
    if pose.sleep > 0.02:
        for n in range(3):
            rise = (now * 0.28 + n / 3) % 1
            ink.set_source_rgba(*EYES, pose.sleep * math.sin(rise * math.pi) * 0.8)
            letter_z(ink, 235 + rise * 70 + 8 * math.sin(now + n), -70 - rise * 120, 12 + rise * 20)
    if hint:
        ink.set_source_rgba(*EYES, 0.75)
        ink.select_font_face("sans-serif")
        ink.set_font_size(26)
        ink.move_to(-ink.text_extents(hint)[2] / 2, 215)
        ink.show_text(hint)


def lips(ink, pose: Pose, y: float) -> None:
    wide, curve = 74 * pose.wide, 34 * pose.smile
    x = pose.x * 24
    ink.set_source_rgb(*MOUTH)
    if pose.mouth < 0.04:
        ink.set_line_width(13)
        ink.move_to(x - wide, y - curve / 2)
        ink.curve_to(x - wide / 2, y + curve, x + wide / 2, y + curve, x + wide, y - curve / 2)
        ink.stroke()
        return
    high = 16 + 78 * pose.mouth
    ink.move_to(x - wide, y - curve / 2)
    ink.curve_to(x - wide / 2, y - curve / 2 - high * 0.12, x + wide / 2, y - curve / 2 - high * 0.12, x + wide, y - curve / 2)
    ink.curve_to(x + wide * 0.8, y + high, x - wide * 0.8, y + high, x - wide, y - curve / 2)
    ink.close_path()
    ink.set_line_join(1)
    ink.set_line_width(13)
    ink.stroke_preserve()
    ink.fill_preserve()
    ink.save()
    ink.clip()
    ink.set_source_rgba(*CHEEKS, 0.9)
    ellipse(ink, x, y + high * 0.85, wide * 0.62, high * 0.42)      # a tongue
    ink.fill()
    ink.restore()


def round_box(ink, x: float, y: float, wide: float, high: float, round_: float) -> None:
    ink.new_sub_path()
    for turn, (cx, cy) in enumerate(((x + wide - round_, y + round_), (x + wide - round_, y + high - round_),
                                     (x + round_, y + high - round_), (x + round_, y + round_))):
        ink.arc(cx, cy, round_, (turn - 1) * math.pi / 2, turn * math.pi / 2)
    ink.close_path()


def ellipse(ink, x: float, y: float, wide: float, high: float) -> None:
    ink.save()
    ink.translate(x, y)
    ink.scale(wide, max(high, 0.1))
    ink.new_sub_path()
    ink.arc(0, 0, 1, 0, 2 * math.pi)
    ink.restore()


def letter_z(ink, x: float, y: float, size: float) -> None:
    ink.set_line_width(size / 4)
    ink.move_to(x, y)
    ink.line_to(x + size, y)
    ink.line_to(x, y + size)
    ink.line_to(x + size, y + size)
    ink.stroke()


def listening(path: str) -> bool:
    """Whether a running program has this socket: the file alone may be one left by a program that was killed."""
    with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as other:
        try:
            other.connect(path)
            return True
        except OSError:
            return False


class Assistant:
    """The two sockets: the assistant's records come in on one, its button is the other. Only this user's programs reach them."""

    def __init__(self):
        folder = f"/run/user/{os.getuid()}"
        self.button = os.environ.get("PI5_ASSISTANT_SOCKET") or f"{folder}/pi5-assistant.sock"
        self.path = os.environ.get("PI5_FACE_SOCKET") or f"{folder}/pi5-face.sock"
        if listening(self.path):
            sys.exit("The face is running already: systemctl --user stop pi5-face")
        if os.path.exists(self.path):
            os.unlink(self.path)                # one left by a face that was killed
        self.ears = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
        self.ears.setblocking(False)
        self.ears.bind(self.path)
        os.chmod(self.path, 0o600)

    def records(self):
        while True:
            try:
                record = json.loads(self.ears.recv(65536))
            except BlockingIOError:
                return
            except ValueError:
                continue
            if isinstance(record, dict):
                yield record

    def press(self, on: bool | None) -> bool:
        """Talk (`True`) or Stop; `None` only asks whether anybody takes the button."""
        with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as finger:
            finger.setblocking(False)
            try:
                finger.connect(self.button)
                if on is not None:
                    finger.send(json.dumps({"on": on}).encode())
                return True
            except OSError:
                return False

    def close(self) -> None:
        self.ears.close()
        with contextlib.suppress(FileNotFoundError):
            os.unlink(self.path)


class Pretend:
    """An assistant that isn't there: one turn after the other, a failure, and a nap."""
    ROUND = 26.0

    def __init__(self):
        self.begun, self.told = time.monotonic(), 0
        waves = [{"kind": kind, "every": 50, "levels": [abs(math.sin((n * 5 + k) * 0.9)) * 0.8 for k in range(5)], "at": start + n * 0.25}
                 for kind, start, count in (("mic", 4, 12), ("speaker", 10, 18)) for n in range(count)]
        self.script = sorted([{"kind": "start", "at": 4}, {"kind": "pause", "at": 7}, {"kind": "play", "at": 10}, {"kind": "end", "at": 14.6},
                              {"kind": "start", "at": 17}, {"kind": "failed", "at": 18.5}, {"kind": "end", "at": 18.5}, *waves],
                             key=lambda each: each["at"])

    def passed(self) -> float:
        return time.monotonic() - self.begun

    def records(self):
        if self.passed() > self.ROUND:
            self.begun, self.told = time.monotonic(), 0
        while self.told < len(self.script) and self.script[self.told]["at"] <= self.passed():
            self.told += 1
            yield self.script[self.told - 1]

    def press(self, on: bool | None) -> bool:
        return self.passed() < 21

    def close(self) -> None:
        pass


def look_of(folder: str | None, seed: int | None = None):
    """The face here, or the one in a folder's look.py."""
    if folder is None:
        return Face(seed)
    import importlib.util
    spec = importlib.util.spec_from_file_location("look", os.path.join(folder, "look.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.Look(seed)


def pictures(folder: str, look: str | None) -> None:
    import cairo
    os.makedirs(folder, exist_ok=True)
    for state in POSES:
        face = look_of(look, seed=1)
        for n in range(55):     # long enough to get there, and no blink yet
            face.step(state, 0.6, n / FPS, 1 / FPS)
        paper = cairo.ImageSurface(cairo.FORMAT_RGB24, *SIZE)
        face.paint(cairo.Context(paper), *SIZE, 1.9)
        paper.write_to_png(os.path.join(folder, f"{state}.png"))


def show(assistant, look: str | None, language: str) -> int:
    import gi
    gi.require_version("Gtk", "3.0")
    gi.require_version("Gdk", "3.0")
    gi.require_foreign("cairo")
    from gi.repository import Gdk, GLib, Gtk

    mind, face = Mind(), look_of(look)
    window, area = Gtk.Window(title="Face"), Gtk.DrawingArea()
    at = {"frame": time.monotonic(), "look": 0.0, "press": None, "hint": -math.inf, "drawn": 0}

    def tick() -> bool:
        now = time.monotonic()
        for record in assistant.records():
            mind.hear(record, now)
        if now >= at["look"]:
            at["look"] = now + 1
            mind.here = assistant.press(None)
        if at["press"] is not None and now - at["press"] > HOLD:
            Gtk.main_quit()
            return False
        state = mind.now(now)
        face.step(state, mind.loud(now), now, min(now - at["frame"], 0.2))
        at["frame"] = now
        if face.lively() or int(now * CALM) != at["drawn"]:
            at["drawn"] = int(now * CALM)
            area.queue_draw()
        return True

    def paint(_, ink) -> None:
        now = time.monotonic()
        hint = HINTS[language] if now - at["hint"] < 3 else ""
        face.paint(ink, area.get_allocated_width(), area.get_allocated_height(), now, hint)

    def down(_, event) -> bool:
        if event.type == Gdk.EventType.BUTTON_PRESS:
            at["press"], face.pressed = time.monotonic(), True
        return True

    def up(*_) -> bool:
        if at["press"] is not None:
            at["press"], face.pressed = None, False
            if not assistant.press(mind.now(time.monotonic()) not in BUSY):
                at["hint"] = time.monotonic()
        return True

    def hide_pointer(*_) -> None:
        window.get_window().set_cursor(Gdk.Cursor.new_for_display(window.get_display(), Gdk.CursorType.BLANK_CURSOR))

    area.connect("draw", paint)
    window.add(area)
    window.add_events(Gdk.EventMask.BUTTON_PRESS_MASK | Gdk.EventMask.BUTTON_RELEASE_MASK)
    window.connect("button-press-event", down)
    window.connect("button-release-event", up)
    window.connect("key-press-event", lambda _, event: Gtk.main_quit() if event.keyval == Gdk.KEY_Escape else None)
    window.connect("destroy", Gtk.main_quit)
    window.connect("realize", hide_pointer)
    window.set_default_size(*SIZE)
    window.fullscreen()
    window.show_all()
    GLib.timeout_add(1000 // FPS, tick)
    for name in (signal.SIGTERM, signal.SIGINT):
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, name, Gtk.main_quit)
    print("The face is on. Hold a finger on it for three seconds to close it.", file=sys.stderr, flush=True)
    Gtk.main()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="A face for the voice assistant.")
    parser.add_argument("--look", metavar="FOLDER", help="another character: a folder with its look.py")
    parser.add_argument("--language", choices=tuple(HINTS), default="en")
    parser.add_argument("--pretend", action="store_true", help="everything it can show, without an assistant")
    parser.add_argument("--pictures", metavar="FOLDER", help="a PNG of each state, then the end")
    args = parser.parse_args()
    if args.pictures:
        pictures(args.pictures, args.look)
        return 0
    assistant = Pretend() if args.pretend else Assistant()
    try:
        return show(assistant, args.look, args.language)
    finally:
        assistant.close()


if __name__ == "__main__":
    sys.exit(main())
