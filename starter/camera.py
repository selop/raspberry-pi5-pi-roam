#!/usr/bin/python3
"""A camera program for a Raspberry Pi 5 with an AI HAT+ 2 (Hailo-10H): says what it sees, as text.

An object detector looks at two frames a second and prints its boxes; with --vlm a vision model describes a frame now
and then. Each is one `[SEES] {json}` line, which the Hailo vision plugin draws. Frames stay in memory: none is saved,
sent or logged. Make it yours: `look` is where the frames go by.

    camera.py                                    the camera and the chip
    camera.py --vlm ~/Qwen3-VL-2B-Instruct.hef   descriptions too
    camera.py --pretend                          neither: made-up things, to try everything else
"""
import argparse
import json
import math
import os
import signal
import sys
import threading
import time

SOURCE = "camera"
FRAME = (640, 360)          # width and height the detector sees, the camera's whole 16:9 view
EVERY = 0.5                 # seconds between two looks
MODELS = ("/usr/share/hailo-models/yolov11m_h10.hef", "/usr/share/hailo-models/yolov8m_h10.hef")
QUESTION = "Describe what you see in one short sentence."
# The 80 things a detector trained on COCO knows, in its order.
LABELS = (
    "person,bicycle,car,motorcycle,airplane,bus,train,truck,boat,traffic light,fire hydrant,stop sign,parking meter,"
    "bench,bird,cat,dog,horse,sheep,cow,elephant,bear,zebra,giraffe,backpack,umbrella,handbag,tie,suitcase,frisbee,"
    "skis,snowboard,sports ball,kite,baseball bat,baseball glove,skateboard,surfboard,tennis racket,bottle,wine glass,"
    "cup,fork,knife,spoon,bowl,banana,apple,sandwich,orange,broccoli,carrot,hot dog,pizza,donut,cake,chair,couch,"
    "potted plant,bed,dining table,toilet,tv,laptop,mouse,remote,keyboard,cell phone,microwave,oven,toaster,sink,"
    "refrigerator,book,clock,vase,scissors,teddy bear,hair drier,toothbrush"
).split(",")


def now_ms() -> int:
    return round(time.time() * 1000)


def log(line: str) -> None:
    print(line, file=sys.stderr, flush=True)


def sees(kind: str, **fields) -> None:
    """One record for the Hailo vision plugin; its README has the format."""
    log("[SEES] " + json.dumps({"kind": kind, "src": SOURCE, "t": now_ms(), **fields}, ensure_ascii=False))


def things_of(per_class, min_score: float) -> list[dict]:
    """The detector's answer, per class rows of (top, left, bottom, right, score) in 0 to 1 of its square, as things with
    a box in 0 to 1 of the frame, the surest first. The frame fills the square's top, so only heights are scaled."""
    tall = FRAME[0] / FRAME[1]
    things = []
    for label, rows in zip(LABELS, per_class):
        for top, left, bottom, right, score in rows:
            if score < min_score:
                continue
            x0, y0, x1, y1 = (min(max(float(v), 0.0), 1.0) for v in (left, top * tall, right, bottom * tall))
            box = [round(v, 3) for v in (x0, y0, x1 - x0, y1 - y0)]
            things.append({"label": label, "score": round(float(score), 2), "box": box})
    return sorted(things, key=lambda thing: -thing["score"])[:20]


class Real:
    """The camera, the detector, and the vision model if there is one, all on one chip."""

    def __init__(self, model: str, vlm: str | None):
        import numpy
        from hailo_platform import HEF, FormatType, HailoSchedulingAlgorithm, VDevice, __version__
        from picamera2 import Picamera2

        started = time.monotonic()
        self.numpy = numpy
        params = VDevice.create_params()
        params.scheduling_algorithm = HailoSchedulingAlgorithm.ROUND_ROBIN
        params.group_id = "SHARED"
        self.device = VDevice(params)
        self.model = self.device.create_infer_model(model)
        self.model.set_batch_size(1)
        self.input = HEF(model).get_input_vstream_infos()[0].name
        self.model.input(self.input).set_format_type(FormatType.UINT8)
        for output in self.model.outputs:
            output.set_format_type(FormatType.FLOAT32)
        self.detector = self.model.configure()
        self.vlm = None
        names = [os.path.basename(model).removesuffix(".hef")]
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

    def detect(self, frame):
        side = max(FRAME)
        square = self.numpy.zeros((side, side, 3), self.numpy.uint8)
        square[:FRAME[1], :FRAME[0]] = frame
        buffers = {name: self.numpy.empty(self.model.output(name).shape, self.numpy.float32)
                   for name in self.model.output_names}
        bindings = self.detector.create_bindings(output_buffers=buffers)
        bindings.input(self.input).set_buffer(square)
        self.detector.run([bindings], 10_000)
        return bindings.output().get_buffer()

    def describe(self, frame):
        """The vision model's words, one by one."""
        import cv2
        height, width = self.vlm.input_frame_shape()[:2]
        picture = self.numpy.ascontiguousarray(cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA))
        prompt = [{"role": "user", "content": [{"type": "image"}, {"type": "text", "text": QUESTION}]}]
        self.vlm.clear_context()
        with self.vlm.generate(prompt=prompt, frames=[picture], max_generated_tokens=48, do_sample=False) as words:
            yield from words

    def close(self) -> None:
        self.camera.stop()
        log("[HAILO] unloaded")


class Pretend:
    """No camera and no chip: a dog walks to and fro past a couch."""
    vlm = True

    def frame(self) -> float:
        return time.monotonic()

    def detect(self, frame):
        x = 0.35 + 0.3 * math.sin(frame / 4)
        found = {"couch": (0.22, 0.02, 0.5, 0.52, 0.88), "dog": (0.3, x, 0.5, x + 0.24, 0.9)}
        return [[found[label]] if label in found else [] for label in LABELS]

    def describe(self, frame):
        for word in "A dog walks past a couch. (Made up: --pretend)".split(" "):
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


def look(eyes, stop: threading.Event, seconds: float, describe_every: float, min_score: float) -> None:
    """Looks until `stop`, or for `seconds` (0: on and on)."""
    begun = time.monotonic()
    described = -math.inf
    sees("start")
    try:
        while not stop.is_set() and (seconds == 0 or time.monotonic() - begun < seconds):
            looked = time.monotonic()
            frame, taken = eyes.frame(), now_ms()
            sees("boxes", t=taken, things=things_of(eyes.detect(frame), min_score))
            if eyes.vlm and looked - described >= describe_every:
                described = looked
                describe(eyes, frame, taken)
            stop.wait(max(0.0, looked + EVERY - time.monotonic()))
    finally:
        sees("end")


def main() -> int:
    parser = argparse.ArgumentParser(description="Says what the camera sees, as text.")
    parser.add_argument("--pretend", action="store_true", help="made-up things: no camera, no chip")
    parser.add_argument("--model", help="the detector's .hef file (one for COCO's 80 classes, with its boxes sorted out)")
    parser.add_argument("--vlm", help="a vision model's .hef file, for descriptions")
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
        model = args.model or next((path for path in MODELS if os.path.exists(path)), None)
        if model is None:
            log("No detector found. Install the hailo-models package, or name one with --model.")
            return 1
        eyes = Real(model, args.vlm and os.path.expanduser(args.vlm))
    try:
        look(eyes, stop, args.seconds, args.describe_every, args.min_score)
    finally:
        eyes.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
