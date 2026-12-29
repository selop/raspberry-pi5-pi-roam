---
description: Finds out what your Raspberry Pi has and turns on the plugins that fit it.
argument-hint: "[pi@raspberrypi.local]"
---
Set me up with this repository's plugins for my Raspberry Pi. Its SSH host: ${1:-not given yet, ask me}.

Work through the steps in order. Until I say yes in step 3, change nothing, neither here nor on the Raspberry Pi. Say what
you found in plain words, and never claim a part works that you didn't see working.

## 1. Reach it

If you don't have the SSH host, ask me for it and wait. Then, from the repository's folder on This device:

    ssh -o BatchMode=yes -o ConnectTimeout=10 HOST true

If that fails, tell me what to do about ssh's own words, and stop until I have done it: a new host key (connect once in a
terminal and compare the fingerprint), a refused key (`ssh-copy-id HOST`), or no answer (is it on, is the name right?).
Never ask me for a password, and never turn off host key checking.

## 2. See what it has

    ssh -o BatchMode=yes HOST sh -s < starter/detect.sh

It only reads. It prints one `key value` a line and ends with `detected yes`; a key that is missing wasn't found. Tell me
in a short table what is there: board, Hailo, camera, microphone, speaker, screen, and my own services.

The Hailo's way to a working chip is `hailo_link`, `hailo_driver`, `hailo_device`, `hailo_chip`. If I have `hailort` or say I
have the HAT, but a step is missing, name the first one missing:

| First one missing | What to tell me |
| --- | --- |
| `hailo_link` | The chip isn't on the PCIe bus. Shut down, unplug, check the HAT's seat and that its ribbon cable is locked at both ends. |
| `hailo_driver` | The driver isn't loaded. AI HAT+ 2 (Hailo-10H): `sudo apt install hailo-h10-all`; AI HAT+ (Hailo-8, 8L): `sudo apt install hailo-all`; then restart. Look at the current Raspberry Pi AI documentation first: package names change. |
| `hailo_device` | The driver made no device: look for hailo in `dmesg`. |
| `hailo_chip` | Something in `hailo_user` holds the chip, or HailoRT doesn't fit the firmware. |

Let me fix the hardware or install packages myself. The rest can go on without the chip.

## 3. Propose, and ask once

| Plugin | Turn it on when |
| --- | --- |
| `selop.raspi`, Raspberry Pi monitor | always: it is what reaches the Raspberry Pi |
| `selop.hailo-detection`, Object detection | there is any `hailo_…` or `hailort` line, or a `camera` |
| `selop.hailo-pose`, Pose estimation | as above, and I want to see how people stand or move |
| `selop.hailo-segmentation`, Instance segmentation | as above, and I want outlines instead of boxes |
| `selop.hailo-depth`, Depth estimation | as above, and I want to know what is near and far |
| `selop.hailo-ask`, Ask the camera | there is a `HAILO10H`, a `camera` and a `model_file` that is a vision model, and the camera program is in the plan: it answers typed questions |
| `selop.speech`, Speech Pipeline | there is a `microphone` and a `speaker`, and I run a voice assistant of my own that prints its records (`docs/speech-records.md`), or want to teach it to |
| `selop.workbench`, Hardware on the start screen | the board is a Raspberry Pi 5 with a HAT or a camera: it is the way in to everything else. It needs the monitor, all four use cases and the speech pipeline turned on, also those I don't pick: they only offer to be set up, and use no chip |
| `selop.circuit-board`, Circuit board look | I ask for it: Pi's pages in round corners, green and gold, for everyone on this Pi |

The first four `selop.hailo-…` are use cases, one plugin each. Suggest object detection to start with, name the other three in a line each, and let me
pick any mix: they can share the chip, each more makes every one slower.

No voice assistant comes with this repository, and nothing here uses a screen: say so if I have a microphone, a speaker or a
screen, and don't invent a plugin.

Suggest the services to watch: from `user_service` and `system_service`, those that are mine and `active` or `failed`.
Leave system services out of the log's promise when there is no `system_logs`.
Keep the ones a monitor watches already.

Offer the starter camera program (`starter/README.md`) by this table:

| The Raspberry Pi has | Offer |
| --- | --- |
| `hailo_chip HAILO10H`, `hailo_python`, `camera`, `picamera2` and a `model_file` for h10, and no `hailo_user` or `camera_user` | `starter/install.sh HOST --task TASKS`, with `--vlm FILE` if a `model_file` is a vision model |
| a `hailo_user` or `camera_user` | not the program: only one program can hold the camera or the chip. My own program can print the records itself (`docs/records.md`) |
| anything less | `starter/install.sh HOST --pretend --task TASKS`: made-up things, to see the plugins work now |

`TASKS` are the use cases I pick, with commas: `detection`, `pose`, `segmentation`, `depth`. Depth's model is the only one that isn't in
`hailo-models`: the installer downloads 12 MB from Hailo's model zoo.

A service of mine that is stopped now but starts with the Raspberry Pi may want the camera or the chip too: ask me, before the program
and it meet at the next start.

Then show me the whole plan in a few lines (plugins, services, camera program) and ask me for one yes. The camera program is
the only part that puts something on the Raspberry Pi: say so, and let me leave it out.

## 4. Turn it on

In scripts (`codemode`), with `api("pi__control__plugins")` for the exact calls:

1. `pi__control__plugins__sources`: if this repository is no source yet, `pi__control__plugins__install({ source })` with this
   folder's full path. Its plugins come turned off.
2. `pi__control__plugins__switch({ plugins, on: true })` with the plugins of the plan, in one call; with
   `selop.workbench`, all it needs.
3. The plugins' tools come with your next step. Unless there is one for this host already
   (`pi__things__workspace__things`), make the monitor with `selop__raspi__pi__make({ name, host, services })`, in this project
   if you may, else in this session. Name it after the board (`Raspberry Pi 5`), adding the host only if I have several. `services` are `{ name, user }`, `user: true` for a `user_service`.
4. If the plan has it, run `starter/install.sh` and add `{ name: "pi5-camera", user: true }` to the services
   (`selop__raspi__pi__configure` takes the whole list).
5. For each use case I picked, no other, make its camera, named after the use case: `selop__hailo_detection__camera__make({ name: "Object detection", pi })`,
   and in the same way `selop__hailo_pose__camera`, `selop__hailo_segmentation__camera` and `selop__hailo_depth__camera`; with `selop.hailo-ask`, `selop__hailo_ask__camera__make({ name: "Ask the camera", pi })`.
6. With `selop.speech`, make its pipeline: `selop__speech__pipeline__make({ name: "Speech Pipeline", pi })`. My assistant's service
   has to be among the watched ones.

If you may not use the plugin tools, tell me to do 1 and 2 on the Plugins page, and go on once I have.

## 5. Check, and show me

Read the monitor (`selop__raspi__pi__read`) until `now.status` is `online`, and for each use case read what was
seen (`…__camera__read`); ask one of them for the chip (`…__camera__chip`). Open them for me with `pi__things__workspace__open`. Then
tell me in a few lines what is on, what is made up (`--pretend`), what isn't working and the one thing to do next, and how
to undo it: the Plugins page, and `starter/install.sh HOST --remove`.

With `selop.workbench` on, end there: tell me to press the raspberry in the title bar. It shows my hardware as a picture, and each
part opens its plugin. A HAT, a camera or a microphone I lack is only a grey shadow in it.
