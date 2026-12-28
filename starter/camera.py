#!/usr/bin/python3
"""A camera program for a Raspberry Pi 5 with an AI HAT+ 2 (Hailo-10H): says what it sees, as text.

It looks through the camera twice a second and does one or more of four things on the chip, each with its own plugin:

    detection      what is there, as boxes                YOLO11
    pose           how people stand, as 17 body points    YOLOv8-pose
    segmentation   the outline of each thing              YOLOv5-seg
    depth          how far everything is                  SC-DepthV3

Each result is one `[SEES] {json}` line (docs/records.md). Frames stay in memory: none is saved, sent or logged. Make it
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
        with self.vlm.generate(prompt=prompt, frames=[picture], max_generated_tokens=48, do_sample=False) as words:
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


def describe(eyes, frame, taken: int) -> None:
    started, first, words = time.monotonic(), None, []
    for word in eyes.describe(frame):
        first = first or time.monotonic()
        words.append(word)
    text = " ".join("".join(words).replace("<|im_end|>", "").split())
    ms = {"first": round(((first or started) - started) * 1000), "look": round((time.monotonic() - started) * 1000)}
    sees("about", frame=taken, text=text, ms=ms)


def look(eyes, tasks: list[str], stop: threading.Event, seconds: float, describe_every: float) -> None:
    """Looks until `stop`, or for `seconds` (0: on and on)."""
    begun = time.monotonic()
    described = -math.inf
    sees("start")
    try:
        while not stop.is_set() and (seconds == 0 or time.monotonic() - begun < seconds):
            looked = time.monotonic()
            frame, taken = eyes.frame(), now_ms()
            for task in tasks:
                sees(**{"t": taken, **eyes.run(task, frame)})
            if eyes.vlm and looked - described >= describe_every:
                described = looked
                describe(eyes, frame, taken)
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
    parser.add_argument("--describe-every", type=float, default=15, metavar="SECONDS")
    parser.add_argument("--min-score", type=float, default=0.45)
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
        look(eyes, args.task, stop, args.seconds, args.describe_every)
    finally:
        eyes.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
