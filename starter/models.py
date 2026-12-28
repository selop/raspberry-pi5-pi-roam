"""What the Hailo chip answers, turned into things on the frame: one model family per task.

The chip's part ends with raw numbers for three of the four; the arithmetic after it (which box a cell means, which boxes
are the same thing) follows the papers and Hailo's own examples (github.com/hailo-ai/hailo-apps, MIT).
"""
import os

import cv2
import numpy as np

# The 80 things a model trained on COCO knows, in its order.
LABELS = (
    "person,bicycle,car,motorcycle,airplane,bus,train,truck,boat,traffic light,fire hydrant,stop sign,parking meter,"
    "bench,bird,cat,dog,horse,sheep,cow,elephant,bear,zebra,giraffe,backpack,umbrella,handbag,tie,suitcase,frisbee,"
    "skis,snowboard,sports ball,kite,baseball bat,baseball glove,skateboard,surfboard,tennis racket,bottle,wine glass,"
    "cup,fork,knife,spoon,bowl,banana,apple,sandwich,orange,broccoli,carrot,hot dog,pizza,donut,cake,chair,couch,"
    "potted plant,bed,dining table,toilet,tv,laptop,mouse,remote,keyboard,cell phone,microwave,oven,toaster,sink,"
    "refrigerator,book,clock,vase,scissors,teddy bear,hair drier,toothbrush"
).split(",")
MOST = 20           # things named per frame
SAME = 0.5          # boxes overlapping this much are one thing

HERE = os.path.dirname(os.path.abspath(__file__))
FILES = {
    "detection": ("yolov11m_h10.hef", "yolov8m_h10.hef"),
    "pose": ("yolov8s_pose_h10.hef", "yolov8m_pose_h10.hef"),
    "segmentation": ("yolov5n_seg_h10.hef",),
    "depth": ("scdepthv3.hef",),
}


def installed(task: str) -> str | None:
    """The task's model file: beside this program, or from the hailo-models package."""
    paths = [os.path.join(folder, name) for name in FILES[task] for folder in (HERE, "/usr/share/hailo-models")]
    return next((path for path in paths if os.path.exists(path)), None)


def sigmoid(x):
    return 1 / (1 + np.exp(-np.clip(x, -50, 50)))


def apart(boxes, scores):
    """The indexes of the boxes (left, top, right, bottom) to keep, the surest first: of overlapping ones, one."""
    order, kept = np.argsort(-scores), []
    areas = np.prod(np.maximum(boxes[:, 2:] - boxes[:, :2], 0), axis=1)
    while len(order) and len(kept) < MOST:
        best, rest = order[0], order[1:]
        kept.append(best)
        shared = np.prod(np.maximum(np.minimum(boxes[best, 2:], boxes[rest, 2:])
                                    - np.maximum(boxes[best, :2], boxes[rest, :2]), 0), axis=1)
        order = rest[shared < SAME * (areas[best] + areas[rest] - shared)]
    return kept


class Model:
    """One model on the shared chip."""

    def __init__(self, device, path: str, min_score: float):
        from hailo_platform import HEF, FormatType
        self.min_score = min_score
        self.model = device.create_infer_model(path)
        self.model.set_batch_size(1)
        info = HEF(path).get_input_vstream_infos()[0]
        self.input, (self.height, self.width) = info.name, info.shape[:2]
        self.model.input(self.input).set_format_type(FormatType.UINT8)
        for output in self.model.outputs:
            output.set_format_type(FormatType.FLOAT32)
        self.configured = self.model.configure()

    def ask(self, picture):
        """The chip's answer for a picture of the model's own size: its bindings."""
        buffers = {name: np.empty(self.model.output(name).shape, np.float32) for name in self.model.output_names}
        bindings = self.configured.create_bindings(output_buffers=buffers)
        bindings.input(self.input).set_buffer(np.ascontiguousarray(picture))
        self.configured.run([bindings], 10_000)
        return bindings

    def outputs(self, picture) -> list:
        bindings = self.ask(picture)
        return [bindings.output(name).get_buffer() for name in self.model.output_names]

    def padded(self, frame):
        """The frame in the top left of the model's black square, as wide as it."""
        square = np.zeros((self.height, self.width, 3), np.uint8)
        height, width = frame.shape[:2]
        scale = min(self.width / width, self.height / height)
        if scale != 1:
            frame = cv2.resize(frame, (round(width * scale), round(height * scale)), interpolation=cv2.INTER_AREA)
        square[:frame.shape[0], :frame.shape[1]] = frame
        return square, np.array([frame.shape[1], frame.shape[0]], np.float32)


def place(box, size) -> list[float]:
    """A box in the square's pixels as left, top, width and height in 0 to 1 of the frame."""
    left, top, right, bottom = np.clip(np.asarray(box, np.float32) / np.tile(size, 2), 0, 1)
    return [round(float(v), 3) for v in (left, top, right - left, bottom - top)]


def points_on(points, size) -> list[list[float]]:
    return np.clip(points / size, 0, 1).round(3).tolist()


class Detection(Model):
    """YOLO with its boxes already sorted out by HailoRT: per class, rows of top, left, bottom, right (0 to 1), score."""

    def run(self, frame) -> dict:
        square, size = self.padded(frame)
        return {"kind": "boxes", "things": detected(self.ask(square).output().get_buffer(), size,
                                                    (self.width, self.height), self.min_score)}


def detected(per_class, size, square, min_score: float) -> list[dict]:
    things = []
    for label, rows in zip(LABELS, per_class):
        for top, left, bottom, right, score in rows:
            if score >= min_score:
                pixels = np.array([left, top, right, bottom]) * np.tile(square, 2)
                things.append({"label": label, "score": round(float(score), 2), "box": place(pixels, size)})
    return sorted(things, key=lambda thing: -thing["score"])[:MOST]


class Pose(Model):
    """YOLOv8-pose: for each of three grids, box edges, a score, and 17 points per cell."""

    def run(self, frame) -> dict:
        square, size = self.padded(frame)
        return {"kind": "poses", "things": posed(self.outputs(square), size, self.width, self.min_score)}


def posed(outputs, size, width: int, min_score: float) -> list[dict]:
    boxes, scores, points = [], [], []
    for grid in {output.shape[0] for output in outputs}:
        edges, score, body = (next(o for o in outputs if o.shape == (grid, grid, depth)) for depth in (64, 1, 51))
        rows, columns = np.nonzero(score[:, :, 0] >= min_score)
        if not len(rows):
            continue
        stride = width / grid
        middle = np.stack([columns, rows], axis=1) + 0.5
        # Each edge is a spread over 16 distances from the cell's middle: their mean.
        spread = edges[rows, columns].reshape(-1, 4, 16)
        spread = np.exp(spread - spread.max(axis=2, keepdims=True))
        reach = (spread * np.arange(16)).sum(axis=2) / spread.sum(axis=2)
        boxes.append(np.concatenate([middle - reach[:, :2], middle + reach[:, 2:]], axis=1) * stride)
        scores.append(score[rows, columns, 0])
        body = body[rows, columns].reshape(-1, 17, 3)
        where = (body[:, :, :2] * 2 - 0.5 + middle[:, None]) * stride
        points.append(np.concatenate([where, sigmoid(body[:, :, 2:])], axis=2))
    if not boxes:
        return []
    boxes, scores, points = (np.concatenate(part) for part in (boxes, scores, points))
    return [{"score": round(float(scores[i]), 2), "box": place(boxes[i], size),
             "points": [[*xy, round(float(sure), 2)]
                        for xy, sure in zip(points_on(points[i, :, :2], size), points[i, :, 2])]}
            for i in apart(boxes, scores)]


class Segmentation(Model):
    """YOLOv5-seg: for each of three grids and three box shapes a box, scores and 32 weights, and 32 pictures to mix."""

    def run(self, frame) -> dict:
        square, size = self.padded(frame)
        return {"kind": "masks", "things": outlined(self.outputs(square), size, self.width, self.min_score)}


# The box shapes YOLOv5 starts from, by the size of a grid's cell in pixels.
ANCHORS = {8: ((10, 13), (16, 30), (33, 23)), 16: ((30, 61), (62, 45), (59, 119)), 32: ((116, 90), (156, 198), (373, 326))}


def outlined(outputs, size, width: int, min_score: float) -> list[dict]:
    pictures = next(output for output in outputs if output.shape[2] == 32)
    boxes, scores, labels, weights = [], [], [], []
    for output in outputs:
        if output is pictures:
            continue
        grid = output.shape[0]
        stride = width // grid
        cells = output.reshape(grid, grid, 3, -1)
        rows, columns, shapes = np.nonzero(sigmoid(cells[:, :, :, 4]) >= min_score)
        cell = cells[rows, columns, shapes]
        sure = sigmoid(cell[:, 4:5]) * sigmoid(cell[:, 5:85])
        middle = (sigmoid(cell[:, :2]) * 2 - 0.5 + np.stack([columns, rows], axis=1)) * stride
        half = (sigmoid(cell[:, 2:4]) * 2) ** 2 * np.array(ANCHORS[stride])[shapes] / 2
        boxes.append(np.concatenate([middle - half, middle + half], axis=1))
        scores.append(sure.max(axis=1, initial=0))
        labels.append(sure.argmax(axis=1))
        weights.append(cell[:, 85:])
    boxes, scores, labels, weights = (np.concatenate(part) for part in (boxes, scores, labels, weights))
    enough = scores >= min_score
    boxes, scores, labels, weights = boxes[enough], scores[enough], labels[enough], weights[enough]
    # Two kinds of things may share a place: moved far apart by kind, only the same kind counts as overlapping.
    things = []
    for i in apart(boxes + labels[:, None] * 2.0 * width, scores):
        outline = outline_of(pictures @ weights[i] > 0, boxes[i], width)
        if outline is not None:
            things.append({"label": LABELS[labels[i]], "score": round(float(scores[i]), 2),
                           "box": place(boxes[i], size), "outline": points_on(outline, size)})
    return things


def outline_of(mask, box, width: int):
    """The mask's largest piece inside the box, as at most 30 points in the square's pixels."""
    scale = width / mask.shape[1]
    left, top = np.maximum(np.floor(box[:2] / scale), 0).astype(int)
    right, bottom = np.maximum(np.ceil(box[2:] / scale), 0).astype(int)
    inside = np.zeros(mask.shape, np.uint8)
    inside[top:bottom, left:right] = mask[top:bottom, left:right]
    pieces = cv2.findContours(inside, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
    if not pieces:
        return None
    piece, slack = max(pieces, key=cv2.contourArea), 0.5
    while len(points := cv2.approxPolyDP(piece, slack, True)) > 30:
        slack *= 1.5
    return (points[:, 0].astype(np.float32) + 0.5) * scale if len(points) >= 3 else None


class Depth(Model):
    """SC-DepthV3: one number per pixel, turned into a distance without a unit."""

    def run(self, frame) -> dict:
        picture = cv2.resize(frame, (self.width, self.height), interpolation=cv2.INTER_AREA)
        return measured(self.outputs(picture)[0])


def measured(output, columns: int = 32, rows: int = 18) -> dict:
    distance = 1 / (sigmoid(output.reshape(output.shape[:2])) * 10 + 0.009)
    small = cv2.resize(distance.astype(np.float32), (columns, rows), interpolation=cv2.INTER_AREA)
    near, far = np.percentile(small, (2, 98))
    share = np.clip((small - near) / max(far - near, 1e-6), 0, 1)
    return {"kind": "depth", "columns": columns, "rows": rows, "cells": (share * 255).round().astype(np.uint8).tobytes().hex()}


MODELS = {"detection": Detection, "pose": Pose, "segmentation": Segmentation, "depth": Depth}
