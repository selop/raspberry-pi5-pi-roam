# Raspberry Pi 5 + AI HAT+ 2 + Pi Roam

A starter pack for building things on a Raspberry Pi 5 with an AI HAT+ 2 (the Hailo-10H chip), with
[Pi Roam](https://pi.dev) beside you: a prompt that finds out what you have and sets it up, a small camera program to
build on, and plugins that show how the board is doing and what the chip sees.

![Hailo vision: live boxes around a dog, a sofa and a plant, the Hailo chip's facts, and what the vision model said](plugins/hailo-vision/demo.webp)

## Start here

In a new Pi Roam session, send:

> Clone https://github.com/selop/raspberry-pi5-pi-roam and follow its `.pi/prompts/onboard.md` to set me up. My Raspberry
> Pi's SSH host is `pi@raspberrypi.local`.

With the clone open as a project, `/onboard pi@raspberrypi.local` does the same.

Your agent looks at your Raspberry Pi without changing anything (board, Hailo, camera, sound, screen, your services), tells
you what it found and what is wrong, and proposes what fits. After your yes it turns on those plugins and shows them. No
HAT yet, or it isn't recognised? It says which step fails, and sets the rest up with a made-up camera.

| You have | You get |
| --- | --- |
| a Raspberry Pi (a 5 tells the most) | [Raspberry Pi monitor](plugins/raspi/README.md) |
| an AI HAT+ or a camera | [Hailo vision](plugins/hailo-vision/README.md) |
| an AI HAT+ 2 and a camera, neither in use | the [starter camera program](starter/README.md) on them |

The plugins put nothing on the Raspberry Pi. The camera program is one Python file and a user service, and
`starter/install.sh HOST --remove` takes it off again.

## The plugins

**Raspberry Pi monitor** (`selop.raspi`): temperature, throttling, power, services and their log, with alarms in your Inbox.
Agents can read all of it and restart a service.

![The monitor: CPU, memory and a rising temperature that raises an alarm, the services and their log](plugins/raspi/demo.webp)

**Hailo vision** (`selop.hailo-vision`): what a camera program recognises, live, as boxes and text; how long each step took;
and whether the chip works, step by step from the HAT to HailoRT. Any program can print its records.

Without the prompt: on Pi's Plugins page, **Add plugin** `git:github.com/selop/raspberry-pi5-pi-roam`, turn on the ones you
want, then **+ New** → **Raspberry Pi**, and **+ New** → **Hailo vision**.

## Develop

Needs Node 26.15.1 or newer, Python 3, Chrome or Chromium for `test:page` and `demo`, and libwebp's `img2webp` for `demo`.

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
npm run demo            # records every plugin's demo.webp; npm run demo -- raspi for one
```

To run your checkout, add its folder as the plugin source, and press **Apply** after an edit. The tests and demos need no
Raspberry Pi: a made-up one answers in the place of `ssh`. [`AGENTS.md`](AGENTS.md) says what a new plugin needs; its server
code reaches a watched Raspberry Pi through `PiLink` (`plugins/raspi/contract.server.ts`).
