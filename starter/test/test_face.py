"""face.py's idea of what the assistant does, and that its drawing holds still or moves when it should. No screen."""
import json
import os
import socket
import sys
import tempfile
import unittest
import unittest.mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import assistant  # noqa: E402
import face  # noqa: E402


def after(*kinds: str, here: bool = True) -> face.Mind:
    mind = face.Mind(here)
    for kind in kinds:
        mind.hear({"kind": kind}, 100.0)
    return mind


class Minding(unittest.TestCase):
    def test_follows_a_turn(self):
        for kinds, state in ((("start",), "listening"), (("start", "pause", "heard", "doing"), "thinking"),
                             (("start", "pause", "play"), "speaking"), (("start", "pause", "play", "played"), "speaking"),
                             (("start", "end"), "awake"), (("start", "failed", "end"), "trouble")):
            self.assertEqual(after(*kinds).now(100.1), state, kinds)
        self.assertEqual(after("start", "failed", "end").now(100 + face.SULK + 1), "awake")

    def test_sleeps_without_an_assistant_and_gives_up_on_one_that_went_silent(self):
        self.assertEqual(face.Mind().now(1), "asleep")
        self.assertEqual(after("start", "pause").now(100 + face.LOST + 1), "awake")
        self.assertEqual(after("start", here=False).now(100 + face.LOST + 1), "asleep")

    def test_plays_the_loudness_out_as_long_as_it_took(self):
        mind = after("start")
        mind.hear({"kind": "mic", "every": 50, "levels": [0.2, 0.9, "x", 7]}, 100.0)
        self.assertEqual([mind.loud(100 + at) for at in (0.01, 0.06, 0.16, 1)], [0.2, 0.9, 1, 0])
        for wrong in ({"kind": "mic"}, {"kind": "mic", "every": 0, "levels": [1]}, {}, {"kind": 5}):
            mind.hear(wrong, 101.0)
        self.assertEqual(mind.loud(101.0), 0)


class Moving(unittest.TestCase):
    def test_reaches_each_pose_and_opens_its_mouth_with_the_sound(self):
        one = face.Face(seed=1)
        for state in ("listening", "thinking", "trouble", "asleep"):
            for n in range(60):
                one.step(state, 0, n / 30, 1 / 30)
            self.assertAlmostEqual(one.pose.open, face.POSES[state].open, delta=0.02, msg=state)
        for n in range(20):
            one.step("speaking", 0.8, n / 30, 1 / 30)
        self.assertGreater(one.pose.mouth, 0.7)


class Looking(unittest.TestCase):
    def test_takes_another_character_from_a_folder(self):
        self.assertIsInstance(face.look_of(None), face.Face)
        with tempfile.TemporaryDirectory() as folder:
            with open(os.path.join(folder, "look.py"), "w") as file:
                file.write("class Look:\n    def __init__(self, seed=None):\n        self.seed = seed\n")
            self.assertEqual(face.look_of(folder, 7).seed, 7)


class Reaching(unittest.TestCase):
    def test_hears_the_assistant_and_presses_its_button(self):
        with tempfile.TemporaryDirectory() as folder:
            paths = {"PI5_FACE_SOCKET": os.path.join(folder, "f"), "PI5_ASSISTANT_SOCKET": os.path.join(folder, "a")}
            with unittest.mock.patch.dict(os.environ, paths):
                other = face.Assistant()
                watcher = assistant.Watcher()
            self.assertFalse(other.press(True), "nobody there")
            with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as button:
                button.bind(paths["PI5_ASSISTANT_SOCKET"])
                self.assertTrue(other.press(None) and other.press(True))
                self.assertEqual(json.loads(button.recv(100)), {"on": True}, "asking alone presses nothing")
            watcher.tell('{"kind": "start"}')
            watcher.tell("[1]")
            watcher.tell("no")
            self.assertEqual(list(other.records()), [{"kind": "start"}])
            with unittest.mock.patch.dict(os.environ, paths), self.assertRaises(SystemExit):
                face.Assistant()
            self.assertTrue(face.listening(paths["PI5_FACE_SOCKET"]), "a second one leaves the first its socket")
            other.close()
            watcher.tell('{"kind": "end"}')      # gone: the assistant doesn't mind


if __name__ == "__main__":
    unittest.main()
