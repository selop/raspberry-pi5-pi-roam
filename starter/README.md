# Starter: a camera program for the Hailo-10H

A small program to build on. It looks through the camera ten times a second (`--fps`), does one or more of four things on the Hailo chip, and
says what it found as text ([the records](../docs/records.md)), which the plugins draw. With a vision model it describes a frame every
30 seconds (`--describe-every`). Of the picture, only a preview of 32 × 18 pixels leaves the program; `--no-preview`
keeps that back too. Every look's results go through a file in memory, `/run/user/<uid>/pi5-camera.live`; the log gets them at most
every 2 seconds, and only what changed.

| `--task` | Finds | Plugin | Model |
| --- | --- | --- | --- |
| `detection` | what is there, as boxes | [Object detection](../plugins/hailo-detection/README.md) | YOLO11m |
| `pose` | how people stand, as 17 body points | [Pose estimation](../plugins/hailo-pose/README.md) | YOLOv8s-pose |
| `segmentation` | the outline of each thing | [Instance segmentation](../plugins/hailo-segmentation/README.md) | YOLOv5n-seg |
| `depth` | how far everything is | [Depth estimation](../plugins/hailo-depth/README.md) | SC-DepthV3 |

`--task detection,pose` does both: the models take turns on the chip. All four together kept up two frames a second on a
Hailo-10H with HailoRT 5.5.

| File | |
| --- | --- |
| `detect.sh` | what a Raspberry Pi has; reads only |
| `camera.py` | the program |
| `models.py` | what the chip answers, turned into things on the frame |
| `install.sh` | puts it on the Raspberry Pi as the user service `pi5-camera`, or takes it off |
| `pi5-camera.service` | that service |
| `assistant.py`, `install-assistant.sh`, `pi5-assistant.service` | the same for [the voice assistant](#the-voice-assistant) |
| `face.py`, `install-face.sh`, `pi5-face.service` | and for [its face](#its-face) |

## Try it without hardware

```sh
python3 starter/camera.py --pretend
```

Someone waves while a dog walks past a couch: made up, in the same records as the real thing. `--pretend` works on the Raspberry Pi too, so you can
have the plugins running before the HAT arrives.

## On the Raspberry Pi

Needs Raspberry Pi OS (64-bit) with the Hailo-10H packages from Raspberry Pi's AI documentation, `hailo-models`,
`python3-picamera2` and `python3-opencv`, and a camera.

```sh
starter/install.sh pi@raspberrypi.local                 # detection
starter/install.sh pi@raspberrypi.local --task pose,depth
starter/install.sh pi@raspberrypi.local --pretend       # no camera, no chip
starter/install.sh pi@raspberrypi.local --remove
```

Add `pi5-camera` to the monitor's user services, and its results show in the plugins. The models come with `hailo-models`, but for
depth: the installer downloads that one from Hailo's model zoo.

**Descriptions** need a vision model compiled for the Hailo-10H, such as Qwen3-VL-2B-Instruct from Hailo's GenAI model zoo
(about 3 GB, for the same HailoRT version as yours). Put its `.hef` on the Raspberry Pi and add `--vlm path/to/it.hef`. Results
pause for the 5 to 8 seconds it looks: all models share one chip. It also answers what you type into
[Ask the camera](../plugins/hailo-ask/README.md).

**A Hailo-8 or 8L** (the first AI HAT+) has other model files: name them with `--detection-model` and its like, such as
`/usr/share/hailo-models/yolov8s_h8l.hef`. It runs no vision model, and nobody tried it with this program yet.

A camera that sends no frame for 10 seconds ends the program with a line in its log; the service then tries again.

Only one program can hold the chip or the camera at a time. Once it is installed, the plugins'
toggles switch between this program and yours: [how](../plugins/raspi/README.md#turning-use-cases-on-and-off).

## Make it yours

`look()` in `camera.py` has each frame and what was found in it: switch a light when a cat comes in, count birds, ask the
vision model another `QUESTION`. Every record you print shows up in the plugins; `kind: "say"` is for what your program
says about a frame.

## The voice assistant

`assistant.py` for a Raspberry Pi with a microphone and a speaker: press **Talk** on the [Speech Pipeline](../plugins/speech/README.md), ask,
and it answers aloud. The microphone is open only after you press.

```sh
python3 starter/assistant.py --pretend --once                       # a made-up turn, on any machine
starter/install-assistant.sh pi@raspberrypi.local                   # thinks on the Hailo-10H
starter/install-assistant.sh pi@raspberrypi.local --brain cloud     # Claude thinks: the chip is free for the camera
starter/install-assistant.sh pi@raspberrypi.local --pretend         # no microphone, no chip, no speaker
starter/install-assistant.sh pi@raspberrypi.local --remove          # with its models and your key
```

Then add `pi5-assistant` to the monitor's user services.

| Stage | With | Runs on | Licence |
| --- | --- | --- | --- |
| when you are done | Silero VAD: 0.9 s after your last word | CPU | MIT |
| speech to text | Moonshine, small, streaming | CPU | English MIT; before you use another language for money, read Moonshine's terms |
| thinking | Qwen2.5-1.5B-Instruct, or Claude | Hailo-10H, or the network | Apache 2.0 |
| text to speech | Phonon 31m, English | CPU | program MIT or Apache 2.0, model and voices Apache 2.0 |
| | Piper with the voice Thorsten, German | CPU | program GPL-3.0, voice CC0 |

- **What to expect**: 3 to 5 seconds from your last word to the answer, 0.9 of them to be sure you are done. The model on the chip is small:
  it is often wrong, knows nothing of today but the date, and is of no use in German. For `--language de`, take `--brain cloud`.
- **One chip**: only one program can hold it. Turning a use case on asks to stop the assistant, and turning the last one off starts it again.
  With `--brain cloud` both run.
- **Its voice**: `--voice NAME` takes one of the 165 of [phonon-voices](https://huggingface.co/gradium/phonon-voices), such as `Zoey` or
  `Juniper`, and `--pitch -2` lowers it. For English; those made for other languages speak it with an accent.
- **The key** for `--brain cloud` is a line `ANTHROPIC_API_KEY=…` in `~/pi5-assistant/secrets.env` on the Raspberry Pi. What you say goes to
  Claude as text; sound never leaves the Raspberry Pi. What you said and heard is in its log, for whoever may read that.
- **Sound** goes where the Raspberry Pi's own sound goes; `--microphone` and `--speaker` name others (`arecord -L`, `aplay -L`).
- **Make it yours**: `answer()` gets the words and gives the sentences to say. Switch a light, ask the camera, call another model.

It has no wake word: that takes a model trained on yours.

### Its face

`face.py` fills a touch display with two eyes and a mouth: awake, listening, thinking, speaking, in trouble, and asleep while the assistant
is off, loads its models, or a use case has the chip. The mouth moves with the sound.

![The face, and beside it a red panda of its own maker, each listening, thinking, speaking and asleep](face.webp)

The left one is in this pack. The red panda shows what a look of your own can be: its drawings aren't part of the pack, and neither they nor
this picture of them are under its licence.

```sh
starter/install-face.sh pi@raspberrypi.local                # --language de for German
starter/install-face.sh pi@raspberrypi.local --look FOLDER  # a character of your own
starter/install-face.sh pi@raspberrypi.local --pretend      # everything it can show, without an assistant
starter/install-face.sh pi@raspberrypi.local --remove
```

- **Tap it** to talk, tap again to stop. Whoever stands before it opens the microphone: that is what it is for.
- **Hold a finger on it for three seconds** to close it, for the desktop below. It is back after the next start, or with
  `systemctl --user start pi5-face`.
- It needs Raspberry Pi OS with desktop, signed in by itself, and nothing else: GTK comes with it. It is drawn for 800 × 480 and fits any screen.
- **Make it yours**: the colours are at the top of `face.py`, `POSES` is how it stands in each state, `draw` the drawing;
  `face.py --pictures FOLDER` shows them without a screen.
- **Another character**: a folder with a `look.py`, whose class `Look` takes a `seed` and has what `Face` has in `face.py`: `pressed`, `step`
  (what it does and how loud it is now), `lively` and `paint` (with a Cairo context). Drawings go beside it; the installer copies the folder. A program of your own hears the same records on its own socket,
  `/run/user/<uid>/pi5-face.sock`: one JSON object a datagram, as in [the records](../docs/speech-records.md).
