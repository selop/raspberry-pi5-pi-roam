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
**Activate** buttons switch between this program and yours: [how](../plugins/raspi/README.md#turning-use-cases-on-and-off).

## Make it yours

`look()` in `camera.py` has each frame and what was found in it: switch a light when a cat comes in, count birds, ask the
vision model another `QUESTION`. Every record you print shows up in the plugins; `kind: "say"` is for what your program
says about a frame.
