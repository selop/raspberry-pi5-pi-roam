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


class SilentMicrophone(unittest.TestCase):
    def listen(self, script: str, stop: threading.Event, sure=0.0):
        """What `Ear.listen` gives with this stand-in for arecord, which has to be gone afterwards."""
        try:
            import numpy
        except ImportError:
            self.skipTest("numpy")
        ear = assistant.Ear.__new__(assistant.Ear)
        ear.microphone, ear.silero, ear.moonshine = "default", unittest.mock.Mock(), unittest.mock.Mock()
        ear.silero.run.side_effect = lambda _, given: (numpy.array([[sure]]), given["state"])
        ear.moonshine.create_stream.return_value.stop.return_value.lines = [unittest.mock.Mock(text="Hello?")]
        started, popen = [], assistant.subprocess.Popen

        def start(*args, **more):
            started.append(popen(*args, **more))
            return started[-1]
        with tempfile.TemporaryDirectory() as folder:
            with open(os.path.join(folder, "arecord"), "w") as file:
                file.write("#!/bin/sh\n" + script)
            os.chmod(file.name, 0o755)
            path = folder + os.pathsep + os.environ["PATH"]
            with unittest.mock.patch.dict(os.environ, PATH=path), contextlib.redirect_stderr(io.StringIO()), \
                    unittest.mock.patch.object(assistant.subprocess, "Popen", start):
                try:
                    return ear.listen(stop)
                finally:
                    self.assertIsNotNone(started[0].returncode)
                    ear.moonshine.create_stream.return_value.close.assert_called_once()

    def test_stop_ends_it(self):
        stop = threading.Event()
        press = threading.Timer(0.2, stop.set)
        press.start()
        self.addCleanup(press.join)
        before = time.monotonic()
        self.assertIsNone(self.listen("exec sleep 5", stop))
        self.assertLess(time.monotonic() - before, 2)

    def test_without_stop_it_is_named(self):
        before = time.monotonic()
        with unittest.mock.patch.object(assistant, "MUTE", 0.3), self.assertRaises(assistant.Trouble) as why:
            self.listen("exec sleep 5", threading.Event())
        self.assertEqual((why.exception.stage, str(why.exception)), ("mic", "the microphone gives no sound"))
        self.assertLess(time.monotonic() - before, 2)

    def test_sound_in_odd_pieces_is_listened_to_as_before(self):
        self.assertEqual(self.listen("exec dd if=/dev/zero bs=700 count=2000", threading.Event(), 0.9), "Hello?")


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


class StuckSpeaker(unittest.TestCase):
    def play(self, aplay: str, pieces) -> bool:
        """Plays at 480 KB a second to a stand-in for `aplay`; stopped after 8 seconds, so that a failure doesn't hang."""
        stop = threading.Event()
        late = threading.Timer(8, stop.set)
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "aplay")
            with open(path, "w") as file:
                file.write(f"#!/bin/sh\nexec {aplay}\n")
            os.chmod(path, 0o755)
            late.start()
            try:
                with (unittest.mock.patch.dict(os.environ, PATH=f"{folder}:{os.environ['PATH']}"),
                      unittest.mock.patch.object(assistant, "STUCK", 0.5), contextlib.redirect_stderr(io.StringIO())):
                    return assistant.Speaker("default").play(pieces, 240000, stop)
            finally:
                late.cancel()

    def test_a_speaker_that_takes_no_sound_is_named(self):
        with self.assertRaisesRegex(assistant.Trouble, "takes no sound") as caught:
            self.play("sleep 300", [bytes(480000)])       # far more than the pipe holds
        self.assertEqual(caught.exception.stage, "speaker")

    def test_a_speaker_that_takes_it_all_plays_to_the_end(self):
        self.assertTrue(self.play("cat >/dev/null", [bytes(480000)]))

    def test_a_slow_voice_is_no_stuck_speaker(self):
        def slow():
            yield bytes(1000)
            time.sleep(1)
            yield bytes(480000)
        self.assertTrue(self.play("cat >/dev/null", slow()))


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
            with unittest.mock.patch.dict(os.environ, PI5_ASSISTANT_SOCKET=path), self.assertRaises(assistant.NotReady):
                assistant.Buttons(talk, stop)
            with unittest.mock.patch.dict(os.environ, PI5_ASSISTANT_SOCKET=path), \
                    unittest.mock.patch.object(sys, "argv", ["assistant.py"]), unittest.mock.patch.object(assistant, "log") as said, \
                    unittest.mock.patch.object(assistant, "Ear") as ear:
                self.assertEqual(assistant.main(), 1)
            self.assertIn("running already", said.call_args[0][0])
            ear.assert_not_called()
            self.assertTrue(assistant.listening(path), "a second one leaves the first its socket")
            buttons.close()
            self.assertFalse(os.path.exists(path))


if __name__ == "__main__":
    unittest.main()
