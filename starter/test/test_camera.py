"""camera.py's idea of what is worth a line in the log."""
import os
import socket
import sys
import tempfile
import threading
import unittest
import unittest.mock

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


class Asking(unittest.TestCase):
    def test_takes_questions_and_nothing_else(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "s")
            open(path, "w").close()                           # left by a program that was killed
            with unittest.mock.patch.dict(os.environ, PI5_CAMERA_SOCKET=path):
                questions = camera.Questions()
            self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)
            with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as sender:
                for sent in (b"junk", b"[]", b'{"ask":1,"question":"?"}', b'{"ask":"a","question":" "}',
                             b'{"ask":"a","question":"Is\\nit open?"}'):
                    sender.sendto(sent, path)
            self.assertEqual(questions.next(2), ("a", "Is it open?"))
            self.assertIsNone(questions.next(0))
            with unittest.mock.patch.dict(os.environ, PI5_CAMERA_SOCKET=path), self.assertRaises(camera.NotReady):
                camera.Questions()
            with unittest.mock.patch.dict(os.environ, PI5_CAMERA_SOCKET=path), unittest.mock.patch.object(sys, "argv", ["camera.py"]), \
                    unittest.mock.patch.object(camera, "log") as said, unittest.mock.patch.object(camera, "Real") as real:
                self.assertEqual(camera.main(), 1)
            self.assertIn("running already", said.call_args[0][0])
            real.assert_not_called()
            self.assertTrue(camera.listening(path), "a second one leaves the first its socket")
            questions.close()
            self.assertFalse(os.path.exists(path))


class Preview(unittest.TestCase):
    def test_noise_is_no_news_and_something_moving_is(self):
        plain = "777" * 576
        self.assertFalse(camera.repainted(plain, "878" * 576))
        self.assertFalse(camera.repainted(plain, "fff" * 2 + "777" * 574))
        self.assertTrue(camera.repainted(plain, "fff" * 3 + "777" * 573))


class Fast(unittest.TestCase):
    def test_every_look_is_live_and_few_are_in_the_log(self):
        with tempfile.TemporaryDirectory() as folder:
            path, nowhere = os.path.join(folder, "live"), os.path.join(folder, "none", "s")
            with unittest.mock.patch.dict(os.environ, PI5_CAMERA_LIVE=path, PI5_CAMERA_SOCKET=nowhere):
                live, questions = camera.Live(), camera.Questions()
            self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)
            logged, eyes = [], camera.Pretend()
            eyes.vlm = False                                  # nothing to wait for
            with unittest.mock.patch.object(camera, "log", logged.append):
                camera.look(eyes, ["pose"], questions, live, threading.Event(), 1.5, 60, True, 20)
            with open(path) as file:
                lines = file.read().splitlines()
            self.assertGreater(sum(line.startswith("[SEES]") for line in lines), 12)
            self.assertIn(sum('"poses"' in line for line in logged), (1, 2))
            live.FULL = 10
            live.say("[SEES] the last")
            with open(path) as file:
                self.assertEqual(file.read(), "[SEES] the last\n")
            live.close()
            self.assertFalse(os.path.exists(path))


if __name__ == "__main__":
    unittest.main()
