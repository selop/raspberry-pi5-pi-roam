# Starter: a camera program for the Hailo-10H

A small program to build on. It looks through the camera twice a second, finds things with a detector on the Hailo chip,
and says what it sees as text, which the [Hailo vision](../plugins/hailo-vision/README.md) plugin draws. With a vision
model it describes a frame now and then. No picture is saved, sent or logged.

| File | |
| --- | --- |
| `detect.sh` | what a Raspberry Pi has; reads only |
| `camera.py` | the program, one file |
| `install.sh` | puts it on the Raspberry Pi as the user service `pi5-camera`, or takes it off |
| `pi5-camera.service` | that service |

## Try it without hardware

```sh
python3 starter/camera.py --pretend
```

A made-up dog walks past a couch, in the same records as the real thing. `--pretend` works on the Raspberry Pi too, so you can
have the plugins running before the HAT arrives.

## On the Raspberry Pi

Needs Raspberry Pi OS (64-bit) with the Hailo-10H packages from Raspberry Pi's AI documentation, `hailo-models`,
`python3-picamera2` and `python3-opencv`, and a camera.

```sh
starter/install.sh pi@raspberrypi.local                 # the camera and the chip
starter/install.sh pi@raspberrypi.local --pretend       # neither
starter/install.sh pi@raspberrypi.local --remove
```

Add `pi5-camera` to the monitor's user services, and its boxes show in Hailo vision.

**Descriptions** need a vision model compiled for the Hailo-10H, such as Qwen3-VL-2B-Instruct from Hailo's GenAI model zoo
(about 3 GB, for the same HailoRT version as yours). Put its `.hef` on the Raspberry Pi and add `--vlm path/to/it.hef`. Boxes
pause for the seconds it looks: both models share one chip.

**A Hailo-8 or 8L** (the first AI HAT+) has other model files: name one with `--model`, such as
`/usr/share/hailo-models/yolov8s_h8l.hef`. It runs no vision model, and nobody tried it with this program yet.

Only one program can hold the chip or the camera at a time.

## Make it yours

`look()` in `camera.py` has each frame and the things on it: switch a light when a cat comes in, count birds, ask the
vision model another `QUESTION`. Every record you print shows up in the plugin; `kind: "say"` is for what your program
says about a frame.
