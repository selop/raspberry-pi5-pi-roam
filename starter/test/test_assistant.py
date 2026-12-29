"""assistant.py's turn: when a question is over, what is a sentence, and what happens when a stage fails or someone presses Stop."""
import contextlib
import io
import json
import os
import socket
import sys
import tempfile
import threading
import time
import unittest
import unittest.mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import assistant  # noqa: E402

BLOCKS = assistant.RATE / assistant.BLOCK    # a second of them


def ends(*parts: tuple[float, float]) -> tuple[str | None, float]:
    """Why and after how many seconds a recording ends, from (seconds, how sure of speech)."""
    pause = assistant.Pause()
    for seconds, sure in parts:
        for _ in range(round(seconds * BLOCKS)):
            if why := pause.feed(sure):
                return why, pause.passed
    return None, pause.passed


class Fake:
    """Every stage at once, without any sound."""
    engine = doing = "fake"
    system = "Be brief."
    rate = 16000

    def __init__(self, heard="Hello?", says=("Hi there. ", "How are you?"), fails=None):
        self.heard, self.says, self.fails = heard, says, fails
        self.asked, self.played = [], []
        self.on_play = lambda: None

    def listen(self, stop):
        return self.heard

    def words(self, system, messages):
        self.asked.append(messages)
        yield from self.says
        if self.fails:
            raise self.fails

    def make(self, sentence):
        yield bytes(120)
        yield bytes(80)

    def tell(self):
        pass

    def play(self, pieces, rate, stop, quiet=False):
        if not quiet:
            self.played.append(len(b"".join(pieces)))
            self.on_play()
        return not stop.is_set()


def turn(fake: Fake, stop=None, of=None) -> list[dict]:
    """The records of one turn."""
    said = io.StringIO()
    with contextlib.redirect_stderr(said):
        (of or assistant.Assistant(fake, fake, fake, fake)).turn(stop or threading.Event())
    return [json.loads(line[8:]) for line in said.getvalue().splitlines() if line.startswith("[TALKS] ")]


class Listening(unittest.TestCase):
    def test_a_question_ends_with_quiet_not_with_a_breath_or_a_click(self):
        why, after = ends((0.5, 0.1), (1.0, 0.9), (0.5, 0.1), (1.0, 0.9), (3, 0.1))
        self.assertEqual(why, "silence")
        self.assertAlmostEqual(after, 3.0 + assistant.HANG, delta=0.1)
        self.assertEqual(ends((1, 0.1), (0.04, 0.9), (9, 0.1))[0], "nobody spoke")
        self.assertEqual(ends((60, 0.9))[0], "too long")


class Talking(unittest.TestCase):
    def test_says_whole_sentences_as_they_come(self):
        pieces = ["It is 3.", "5 degrees", " now. Take a", " hat! 🎩 And then the"]
        self.assertEqual(list(assistant.sentences(pieces)), ["It is 3.5 degrees now.", "Take a hat!"])
        self.assertEqual(list(assistant.sentences(["No end"])), ["No end"])

    def test_a_turn_goes_through_every_stage_and_is_remembered(self):
        fake = Fake()
        whole = assistant.Assistant(fake, fake, fake, fake)
        kinds = [each["kind"] for each in turn(fake, of=whole)]
        self.assertEqual((kinds[:3], kinds[-1]), (["start", "heard", "doing"], "end"))
        self.assertEqual([kinds.count(kind) for kind in ("make", "made", "play", "played")], [2, 2, 2, 2])
        self.assertGreater(fake.played[0], fake.played[1], "silence first, for a speaker that sleeps")
        turn(fake, of=whole)
        self.assertEqual([each["content"] for each in fake.asked[1]], ["Hello?", "Hi there. How are you?", "Hello?"])

    def test_a_stage_that_fails_is_named_and_the_next_turn_works(self):
        for why, stage in ((assistant.Trouble("think", "no"), "think"), (KeyError("yours"), "think")):
            fake = Fake(fails=why)
            whole = assistant.Assistant(fake, fake, fake, fake)
            records = turn(fake, of=whole)
            self.assertEqual([each["stage"] for each in records if each["kind"] == "failed"], [stage])
            self.assertEqual(records[-1]["kind"], "end")
            fake.fails = None
            self.assertEqual([each for each in turn(fake, of=whole) if each["kind"] == "failed"], [])

    def test_stop_ends_it_and_what_was_cut_is_forgotten(self):
        fake, stop = Fake(), threading.Event()
        fake.on_play = stop.set
        whole = assistant.Assistant(fake, fake, fake, fake)
        self.assertEqual(turn(fake, stop, whole)[-1]["why"], "stopped")
        self.assertEqual((len(fake.played), whole.said), (1, []))

    def test_a_voice_loses_the_silence_around_a_sentence_and_no_pause_in_it(self):
        try:
            import numpy
        except ImportError:
            self.skipTest("numpy")
        quiet, loud = numpy.zeros(1000), numpy.full(1000, 0.5)
        pieces = b"".join(assistant.spoken([quiet, quiet, loud, quiet, loud, quiet, quiet], 1000))
        self.assertEqual(len(pieces) // 2, 30 + 3000 + 150)
        self.assertEqual(b"".join(assistant.spoken([quiet], 1000)), b"")

    def test_nobody_speaking_asks_nobody(self):
        fake = Fake(heard=None)
        self.assertEqual(turn(fake)[-1]["why"], "nobody spoke")
        self.assertEqual(fake.asked, [])


class Pressing(unittest.TestCase):
    def test_takes_talk_and_stop_and_nothing_else(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "s")
            open(path, "w").close()                       # left by a program that was killed
            talk, stop = threading.Event(), threading.Event()
            with unittest.mock.patch.dict(os.environ, PI5_ASSISTANT_SOCKET=path):
                buttons = assistant.Buttons(talk, stop)
            self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)
            with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as sender:
                for text in (b"no", b"[]", b'{"on": 1}', b'{"on": "yes"}'):
                    sender.sendto(text, path)
                sender.sendto(b'{"on": false}', path)
                self.assertTrue(stop.wait(2))
                self.assertFalse(talk.is_set())
                buttons.busy = True
                sender.sendto(b'{"on": true}', path)
                time.sleep(0.1)
                self.assertFalse(talk.is_set(), "it talks already")
                buttons.busy = False
                sender.sendto(b'{"on": true}', path)
                self.assertTrue(talk.wait(2))
            buttons.close()
            self.assertFalse(os.path.exists(path))


if __name__ == "__main__":
    unittest.main()
