# Raspberry Pi 5 + AI HAT+ 2 + Pi Roam

[![A Raspberry Pi 5, its AI HAT+ 2, camera, microphone, touch display, cooler and power supply on Pi Roam's start screen, taken apart, each with a label](plugins/workbench/demo.webp)](plugins/workbench/README.md)

**On the board:** [Raspberry Pi 5](plugins/raspi/README.md), how it is doing · [AI HAT+ 2](#the-plugins), four use cases on its
chip · [Camera Module 3](plugins/hailo-detection/README.md), what it sees · [USB microphone](plugins/speech/README.md), what it
hears

A starter pack for building things on a Raspberry Pi 5 with an AI HAT+ 2 (the Hailo-10H chip), with
[Pi Roam](https://pi.dev) beside you: a prompt that finds out what you have and sets it up, a small camera program and a
small voice assistant to build on, and plugins that show how the board is doing and what the chip sees.

| Object detection | Pose estimation |
| --- | --- |
| ![A dog and a couch in labelled boxes](plugins/hailo-detection/demo.webp) | ![Someone waving, as a stick figure](plugins/hailo-pose/demo.webp) |
| **Instance segmentation** | **Depth estimation** |
| ![The outlines of a dog and a couch](plugins/hailo-segmentation/demo.webp) | ![A depth map: the brighter, the nearer](plugins/hailo-depth/demo.webp) |

## Start here

In a new Pi Roam session, send:

> Clone https://github.com/selop/raspberry-pi5-pi-roam and follow its `.pi/prompts/onboard.md` to set me up. My Raspberry
> Pi's SSH host is `pi@raspberrypi.local`.

With the clone open as a project, `/onboard pi@raspberrypi.local` does the same.

Your agent looks at your Raspberry Pi without changing anything (board, Hailo, camera, sound, screen, your services), tells
you what it found and what is wrong, and proposes what fits. After your yes it turns on those plugins and shows them; on a
Raspberry Pi 5 with a HAT or a camera, the picture above is then your way in, under the raspberry in the title bar. No
HAT yet, or it isn't recognised? It says which step fails, and sets the rest up with a made-up camera.

| You have | You get |
| --- | --- |
| a Raspberry Pi (a 5 tells the most) | [Raspberry Pi monitor](plugins/raspi/README.md) |
| an AI HAT+ or a camera | the use cases you pick: [object detection](plugins/hailo-detection/README.md), [pose](plugins/hailo-pose/README.md), [segmentation](plugins/hailo-segmentation/README.md), [depth](plugins/hailo-depth/README.md) |
| a microphone and a speaker | the [starter voice assistant](starter/README.md#the-voice-assistant), or one of your own, and the [speech pipeline](plugins/speech/README.md) |
| a touch display on it, too | [a face](starter/README.md#its-face) for that assistant: tap it to talk |
| an AI HAT+ 2 and a camera, neither in use | the [starter camera program](starter/README.md) on them |

The plugins put nothing on the Raspberry Pi. The camera program is two Python files and a user service, and
`starter/install.sh HOST --remove` takes it off again; the assistant is a folder with its models and a user service, and
`starter/install-assistant.sh HOST --remove` takes that off.

## The plugins

**Raspberry Pi monitor** (`selop.raspi`): temperature, throttling, power, services and their log, with alarms in your Inbox.
Agents can read all of it and restart a service.

![The monitor: CPU, memory and a rising temperature that raises an alarm, the services and their log](plugins/raspi/demo.webp)

**The use cases**: the four that [hailo-apps](https://github.com/hailo-ai/hailo-apps) puts first, one plugin each, live, drawn
on a preview in big pixels: the camera's own picture stays on the Raspberry Pi. Each also shows what a vision model said, how long
each step took, and whether the chip works, step by step from the HAT to HailoRT. Any program can feed them: [the records](docs/records.md).

| Plugin | Shows |
| --- | --- |
| [`selop.hailo-detection`](plugins/hailo-detection/README.md) | what is there, as labelled boxes |
| [`selop.hailo-pose`](plugins/hailo-pose/README.md) | how people stand and move, as stick figures |
| [`selop.hailo-segmentation`](plugins/hailo-segmentation/README.md) | the outline of each thing |
| [`selop.hailo-depth`](plugins/hailo-depth/README.md) | how far everything is |

**Ask the camera** (`selop.hailo-ask`): type a question, and a vision model on the AI HAT+ 2 answers from what the camera sees that
moment. Your agents can ask too. [More](plugins/hailo-ask/README.md).

![Two typed questions about a dog, each answered in a sentence](plugins/hailo-ask/demo.webp)

**Speech Pipeline** (`selop.speech`): a voice assistant at work, live, from the microphone through speech to text, the thinking and text
to speech to the speaker, with how long each took. Loudness and text only, never sound. The starter's
assistant feeds it, and listens when you press **Talk**; so can your own: [the records](docs/speech-records.md). [More](plugins/speech/README.md).

![A question on its way through the five stages, and the same on a time axis](plugins/speech/demo.webp)

**Hardware on the start screen** (`selop.workbench`), the picture at the top: the Raspberry Pi 5, its HAT, camera, microphone, touch display, cooler and power
supply, to turn, take apart and press: each part opens its plugin. The raspberry in the title bar leads there from every page and says how the
Raspberry Pi is doing. [More](plugins/workbench/README.md).

**Circuit board look** (`selop.circuit-board`): Pi's own pages as a Raspberry Pi 5, with round corners, solder mask green and gold
traces. [More](plugins/circuit-board/README.md).

![A session with round corners and gold traces in the sidebar](plugins/circuit-board/demo.webp)

Without the prompt: on Pi's Plugins page, **Add plugin** `git:github.com/selop/raspberry-pi5-pi-roam`, turn on the ones you
want, then **+ New** → **Raspberry Pi**, and **+ New** → **Object detection** or another.

## Develop

Needs Node 26.15.1 or newer, Python 3, Chrome or Chromium for `test:page` and `demo`, and libwebp's `img2webp` for `demo`.

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:models     # the starter's arithmetic; needs uv
npm run test:page
npm run demo            # records every plugin's demo.webp; npm run demo -- raspi for one
```

To run your checkout, add its folder as the plugin source, and press **Apply** after an edit. The tests and demos need no
Raspberry Pi: a made-up one answers in the place of `ssh`. [`AGENTS.md`](AGENTS.md) says what a new plugin needs; its server
code reaches a watched Raspberry Pi through `PiLink` (`plugins/raspi/contract.server.ts`).
