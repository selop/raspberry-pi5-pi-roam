#!/usr/bin/python3
"""A camera program for a Raspberry Pi 5 with an AI HAT+ 2 (Hailo-10H): says what it sees, as text.

It looks through the camera twice a second and does one or more of four things on the chip, each with its own plugin:

    detection      what is there, as boxes                YOLO11
    pose           how people stand, as 17 body points    YOLOv8-pose
    segmentation   the outline of each thing              YOLOv5-seg
    depth          how far everything is                  SC-DepthV3

Each result is one `[SEES] {json}` line (docs/records.md). Frames stay in memory: what leaves it is a preview of 32 x 18
pixels in the log, for the plugins to draw under the results; --no-preview keeps that back too. Make it
yours: `look` is where the frames go by, and models.py turns what the chip answers into things.

    camera.py                                    detection
    camera.py --task pose,depth                  two at once, sharing the chip
    camera.py --vlm ~/Qwen3-VL-2B-Instruct.hef   a vision model's words too, now and then
    camera.py --pretend                          no camera and no chip: made-up things, to try everything else
"""
import argparse
import json
import math
import os
import signal
import sys
import threading
import time

TASKS = ("detection", "pose", "segmentation", "depth")
SOURCE = "camera"
FRAME = (640, 360)          # width and height of a frame, the camera's whole 16:9 view
EVERY = 0.5                 # seconds between two looks
STILL = 4.0                 # seconds without a change after which a [STILL] line says so; the plugins call 10 s live
MOVED = 0.03                # what counts as a change: a box moving this share of the frame,
SWUNG = 0.06                # a body point this much,
DEEPER = 16                 # a depth map this much on average, of 0 to 255,
WEAK = 0.55                 # or something coming or going that is surer than this: weaker ones flicker
PREVIEW = (32, 18)          # width and height of the preview,
PREVIEW_EVERY = 1.0         # the fewest seconds between two of them,
SHADE = 2                   # and what is news in one: a colour this many of its 16 steps off,
PATCH = 3                   # in this many of its pixels
QUESTION = "Describe what you see in one short sentence."


def now_ms() -> int:
    return round(time.time() * 1000)


def log(line: str) -> None:
    print(line, file=sys.stderr, flush=True)


def sees(kind: str, **fields) -> None:
    """One record for the plugins; docs/records.md has the format."""
    record = {"kind": kind, "src": SOURCE, "t": now_ms(), **fields}
    log("[SEES] " + json.dumps(record, ensure_ascii=False, separators=(",", ":")))


class NotReady(Exception):
    """Something this program needs isn't there; its words are for the person."""


class Real:
    """The camera, a model for each task, and the vision model if there is one, all on one chip."""

    def __init__(self, tasks: list[str], files: dict[str, str], vlm: str | None, min_score: float):
        os.environ.setdefault("HAILORT_LOGGER_PATH", "NONE")   # else it leaves a log file wherever it runs
        from hailo_platform import HailoSchedulingAlgorithm, VDevice, __version__
        from picamera2 import Picamera2
        import models

        # Asked first: loading the models takes a while.
        if not Picamera2.global_camera_info():
            raise NotReady("No camera found. With the Raspberry Pi unplugged, check its ribbon cable at both ends; "
                           "`rpicam-hello --list-cameras` names it once it is back.")
        started = time.monotonic()
        params = VDevice.create_params()
        params.scheduling_algorithm = HailoSchedulingAlgorithm.ROUND_ROBIN   # the models take turns on the chip
        params.group_id = "SHARED"
        self.device = VDevice(params)
        self.models = {task: models.MODELS[task](self.device, files[task], min_score) for task in tasks}
        names = [os.path.basename(files[task]).removesuffix(".hef") for task in tasks]
        self.vlm = None
        if vlm:
            from hailo_platform.genai import VLM
            self.vlm = VLM(self.device, vlm)
            names.append(os.path.basename(vlm).removesuffix(".hef"))
        self.camera = Picamera2()
        # The sensor's whole width: for a small picture alone it would take only its middle.
        self.camera.configure(self.camera.create_video_configuration(
            main={"size": FRAME, "format": "RGB888"}, sensor={"output_size": (2304, 1296), "bit_depth": 10}))
        self.camera.start()
        log(f"[HAILO] loaded {' + '.join(names)} (HailoRT {__version__}) in {time.monotonic() - started:.1f} s")

    def frame(self):
        return self.camera.capture_array()[:, :, ::-1]   # picamera2's RGB888 has blue first in memory

    def preview(self, frame) -> str:
        columns, rows = PREVIEW
        blocks = frame.reshape(rows, FRAME[1] // rows, columns, FRAME[0] // columns, 3).mean(axis=(1, 3))
        return "".join(f"{round(value / 17):x}" for value in blocks.ravel().tolist())

    def run(self, task: str, frame) -> dict:
        return self.models[task].run(frame)

    def describe(self, frame):
        """The vision model's words, one by one."""
        import cv2
        import numpy
        height, width = self.vlm.input_frame_shape()[:2]
        picture = numpy.ascontiguousarray(cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA))
        prompt = [{"role": "user", "content": [{"type": "image"}, {"type": "text", "text": QUESTION}]}]
        self.vlm.clear_context()
        with self.vlm.generate(prompt=prompt, frames=[picture], max_generated_tokens=32, do_sample=False) as words:
            yield from words

    def close(self) -> None:
        self.camera.stop()
        # The chip last, once nothing uses it any more: HailoRT complains otherwise.
        if self.vlm:
            self.vlm.release()
        self.models.clear()
        self.device.release()
        log("[HAILO] unloaded")


class Pretend:
    """No camera and no chip: someone waves beside a couch while a dog walks to and fro."""
    vlm = True

    def frame(self) -> float:
        return time.monotonic()

    def preview(self, now: float) -> str:
        columns, rows = PREVIEW
        dog = self.run("detection", now)["things"][0]["box"][0]
        points = self.run("pose", now)["things"][0]["points"]
        limbs = [(points[a], points[b]) for a, b in ((5, 7), (7, 9), (6, 8), (8, 10), (11, 15), (12, 16))]

        def beside(x, y, one, other) -> float:
            """How far a place is from the line between two points, in shares of the picture's height."""
            (ax, ay), (bx, by) = ((px * 16 / 9, py) for px, py, _ in (one, other))
            x, (dx, dy) = x * 16 / 9, (bx - ax, by - ay)
            along = min(max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0), 1)
            return math.hypot(x - ax - along * dx, y - ay - along * dy)

        def colour(x: float, y: float) -> str:
            if math.hypot((x - 0.7) * 16 / 9, y - 0.18) < 0.08:
                return "da8"                                     # a face
            if 0.64 < x < 0.76 and 0.28 < y < 0.62:
                return "47b"                                     # a jumper
            if any(beside(x, y, *limb) < 0.04 for limb in limbs[:4]):
                return "47b"
            if any(beside(x, y, *limb) < 0.045 for limb in limbs[4:]):
                return "335"
            if math.hypot((x - dog - 0.11) / 0.11, (y - 0.71) / 0.16) < 1:
                return "b73"
            if 0.02 < x < 0.52 and 0.4 < y < 0.9:
                return "855" if y < 0.62 else "966"              # a couch
            if 0.1 < x < 0.32 and 0.06 < y < 0.3:
                return "9ce"                                     # a window
            return "ba9" if y < 0.72 else "654"                  # wall and floor
        return "".join(colour((c + 0.5) / columns, (r + 0.5) / rows) for r in range(rows) for c in range(columns))

    def run(self, task: str, now: float) -> dict:
        dog = 0.3 + 0.25 * math.sin(now / 4)
        if task == "detection":
            return {"kind": "boxes", "things": [
                {"label": "dog", "score": 0.9, "box": [round(dog, 3), 0.55, 0.22, 0.32]},
                {"label": "couch", "score": 0.88, "box": [0.02, 0.4, 0.5, 0.5]}]}
        if task == "segmentation":
            def blob(x, y, w, h):
                turns = (2 * math.pi * n / 24 for n in range(24))
                return [[round(x + w / 2 + w / 2 * math.cos(a), 3),
                         round(y + h / 2 + h / 2 * math.sin(a) * (0.8 + 0.2 * math.cos(3 * a)), 3)] for a in turns]
            return {"kind": "masks", "things": [
                {"label": "dog", "score": 0.9, "box": [round(dog, 3), 0.55, 0.22, 0.32], "outline": blob(dog, 0.55, 0.22, 0.32)},
                {"label": "couch", "score": 0.88, "box": [0.02, 0.4, 0.5, 0.5], "outline": blob(0.02, 0.4, 0.5, 0.5)}]}
        if task == "pose":
            wave = 0.05 * math.sin(now * 3)
            points = [(0.7, 0.2), (0.71, 0.18), (0.69, 0.18), (0.725, 0.19), (0.675, 0.19), (0.76, 0.33), (0.64, 0.33),
                      (0.82, 0.24), (0.61, 0.47), (0.82 + wave, 0.1), (0.6, 0.6), (0.74, 0.6), (0.66, 0.6),
                      (0.745, 0.77), (0.655, 0.77), (0.75, 0.94), (0.65, 0.94)]
            return {"kind": "poses", "things": [{"score": 0.93, "box": [0.58, 0.08, 0.3, 0.88],
                                                 "points": [[round(x, 3), y, 0.95] for x, y in points]}]}
        columns, rows = 32, 18
        def far(column, row):
            near_dog = math.hypot((column / columns - dog - 0.11) / 0.12, (row / rows - 0.7) / 0.18) < 1
            return 0.15 if near_dog else 0.95 - 0.75 * (row / rows) ** 1.5
        cells = "".join(f"{round(255 * far(c, r)):02x}" for r in range(rows) for c in range(columns))
        return {"kind": "depth", "columns": columns, "rows": rows, "cells": cells}

    def describe(self, frame):
        for word in "Someone waves while a dog walks past a couch. (Made up: --pretend)".split(" "):
            time.sleep(0.1)
            yield word + " "

    def close(self) -> None:
        pass


def changed(before: dict, now: dict) -> bool:
    """Whether a result says something new. A still room needs no line in the log twice a second."""
    if now["kind"] == "depth":
        old, new = bytes.fromhex(before["cells"]), bytes.fromhex(now["cells"])
        return len(old) != len(new) or sum(abs(a - b) for a, b in zip(old, new)) > DEEPER * len(new)

    def apart(one: dict, other: dict) -> float:
        """How far two things of a kind are from each other: 1 is where it counts."""
        boxes = max(abs(a - b) for a, b in zip(one["box"], other["box"])) / MOVED
        points = (max(abs(x - u), abs(y - v)) / SWUNG for (x, y, sure), (u, v, certain)
                  in zip(one.get("points", ()), other.get("points", ())) if min(sure, certain) >= 0.5)
        return max(boxes, *points, 0)

    left = list(before["things"])
    for thing in now["things"]:
        same = [other for other in left if other.get("label") == thing.get("label")]
        if same:
            nearest = min(same, key=lambda other: apart(thing, other))
            left.remove(nearest)
            if apart(thing, nearest) > 1:
                return True
        elif thing["score"] >= WEAK:
            return True
    return any(thing["score"] >= WEAK for thing in left)


def repainted(before: str, now: str) -> bool:
    """Whether a preview looks different; a camera's noise moves a colour by one step."""
    off = {at // 3 for at, (a, b) in enumerate(zip(before, now)) if abs(int(a, 16) - int(b, 16)) >= SHADE}
    return len(off) >= PATCH


def describe(eyes, frame, taken: int) -> None:
    started, first, words = time.monotonic(), None, []
    for word in eyes.describe(frame):
        first = first or time.monotonic()
        words.append(word)
    text = " ".join("".join(words).replace("<|im_end|>", "").split())
    ms = {"first": round(((first or started) - started) * 1000), "look": round((time.monotonic() - started) * 1000)}
    sees("about", frame=taken, text=text, ms=ms)


def look(eyes, tasks: list[str], stop: threading.Event, seconds: float, describe_every: float,
         preview: bool = True) -> None:
    """Looks until `stop`, or for `seconds` (0: on and on)."""
    begun = time.monotonic()
    described = -math.inf
    said: dict[str, dict] = {}              # the last result said of each task
    spoke = begun
    painted, shown = None, -math.inf        # the last preview said, and when
    sees("start")
    try:
        while not stop.is_set() and (seconds == 0 or time.monotonic() - begun < seconds):
            looked = time.monotonic()
            frame, taken = eyes.frame(), now_ms()
            due = eyes.vlm and looked - described >= describe_every
            # Before the results of the same frame: the plugins draw them on it.
            if preview and (due or looked - shown >= PREVIEW_EVERY - EVERY / 2):
                pixels = eyes.preview(frame)
                if due or painted is None or repainted(painted, pixels):
                    painted, shown = pixels, looked
                    log("[PREVIEW] " + json.dumps({"src": SOURCE, "t": taken, "columns": PREVIEW[0], "rows": PREVIEW[1],
                                                   "pixels": pixels}, separators=(",", ":")))
            for task in tasks:
                result = eyes.run(task, frame)
                # A described frame's results are always said: the plugins show them beside the words.
                if due or task not in said or changed(said[task], result):
                    said[task], spoke = result, looked
                    sees(**{"t": taken, **result})
            if looked - spoke >= STILL:
                spoke = looked
                log("[STILL] " + json.dumps({"src": SOURCE, "t": taken}, separators=(",", ":")))
            if due:
                described = looked
                describe(eyes, frame, taken)   # the other models wait: Python and the chip are busy with the words
            stop.wait(max(0.0, looked + EVERY - time.monotonic()))
    finally:
        sees("end")


def tasks_of(text: str) -> list[str]:
    tasks = [task.strip() for task in text.split(",")]
    unknown = [task for task in tasks if task not in TASKS]
    if unknown:
        raise argparse.ArgumentTypeError(f"no task {', '.join(unknown)}: choose from {', '.join(TASKS)}")
    return list(dict.fromkeys(tasks))


def main() -> int:
    parser = argparse.ArgumentParser(description="Says what the camera sees, as text.")
    parser.add_argument("--task", type=tasks_of, default=["detection"], metavar="TASK[,TASK]", help=", ".join(TASKS))
    parser.add_argument("--pretend", action="store_true", help="made-up things: no camera, no chip")
    for task in TASKS:
        parser.add_argument(f"--{task}-model", metavar="HEF", help=f"another model file for {task}, of the same family")
    parser.add_argument("--vlm", metavar="HEF", help="a vision model, for descriptions")
    parser.add_argument("--describe-every", type=float, default=30, metavar="SECONDS")
    parser.add_argument("--min-score", type=float, default=0.45)
    parser.add_argument("--no-preview", action="store_true", help="results only, no coarse picture under them")
    parser.add_argument("--seconds", type=float, default=0, help="stop after this long (0: never)")
    args = parser.parse_args()
    stop = threading.Event()
    for name in (signal.SIGTERM, signal.SIGINT):
        signal.signal(name, lambda *_: stop.set())
    if args.pretend:
        eyes = Pretend()
    else:
        import models
        files = {task: getattr(args, f"{task}_model") or models.installed(task) for task in args.task}
        missing = [task for task, file in files.items() if file is None or not os.path.exists(file)]
        if missing:
            log(f"No model for {', '.join(missing)}: starter/README.md says where it comes from.")
            return 1
        try:
            eyes = Real(args.task, files, args.vlm and os.path.expanduser(args.vlm), args.min_score)
        except NotReady as why:
            log(str(why))
            return 1
    try:
        look(eyes, args.task, stop, args.seconds, args.describe_every, not args.no_preview)
    finally:
        eyes.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
