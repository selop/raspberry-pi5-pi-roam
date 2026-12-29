"""camera.py's idea of what is worth a line in the log."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import camera  # noqa: E402


def boxes(*things, score: float = 0.9) -> dict:
    return {"kind": "boxes", "things": [{"label": label, "score": score, "box": [x, 0.5, 0.2, 0.2]} for label, x in things]}


def pose(x: float, sure: float = 0.9) -> dict:
    return {"kind": "poses", "things": [{"score": 0.9, "box": [0.1, 0.1, 0.5, 0.5], "points": [[x, 0.5, sure]] * 17}]}


def depth(value: int) -> dict:
    return {"kind": "depth", "columns": 2, "rows": 1, "cells": f"{value:02x}" * 2}


class Changed(unittest.TestCase):
    def test_a_still_scene_is_no_news(self):
        self.assertFalse(camera.changed(boxes(("dog", 0.1), ("cat", 0.5)), boxes(("cat", 0.51), ("dog", 0.11))))
        self.assertFalse(camera.changed(pose(0.3), pose(0.31)))
        self.assertFalse(camera.changed(pose(0.3, 0.2), pose(0.9, 0.2)), "a point nobody is sure of")
        self.assertFalse(camera.changed(depth(100), depth(105)))
        weak = boxes(("cup", 0.1), score=0.47)
        self.assertFalse(camera.changed(weak, boxes()) or camera.changed(boxes(), weak), "a weak one flickers")

    def test_something_moving_coming_or_going_is(self):
        self.assertTrue(camera.changed(boxes(("dog", 0.1)), boxes(("dog", 0.15))))
        self.assertTrue(camera.changed(boxes(("dog", 0.1)), boxes()))
        self.assertTrue(camera.changed(boxes(("dog", 0.1)), boxes(("cat", 0.1))))
        self.assertTrue(camera.changed(pose(0.3), pose(0.4)))
        self.assertTrue(camera.changed(depth(100), depth(120)))


class Preview(unittest.TestCase):
    def test_noise_is_no_news_and_something_moving_is(self):
        plain = "777" * 576
        self.assertFalse(camera.repainted(plain, "878" * 576))
        self.assertFalse(camera.repainted(plain, "fff" * 2 + "777" * 574))
        self.assertTrue(camera.repainted(plain, "fff" * 3 + "777" * 573))


if __name__ == "__main__":
    unittest.main()
