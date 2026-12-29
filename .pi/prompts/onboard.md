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
in a short table what is there: board, Hailo, camera, microphone, where sound goes (`sound_output`: a `speaker` alone may be an HDMI
port with nothing on it), screen, what of this repository is installed already (`starter_camera`, `starter_assistant`, `starter_face`), and my own services.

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
| `selop.hailo-ask`, Ask the camera | there is a `HAILO10H`, a `camera` and a `model_file` that is a vision model (or I let you fetch one, below), and the camera program is in the plan: it answers typed questions |
| `selop.speech`, Speech Pipeline | there is a `microphone` and a `sound_output`: with the starter's voice assistant, or one of my own that prints its records (`docs/speech-records.md`) or that I want to teach to |
| `selop.workbench`, Hardware on the start screen | the board is a Raspberry Pi 5 with a HAT or a camera: it is the way in to everything else. It needs the monitor, all four use cases and the speech pipeline turned on, also those I don't pick: they only offer to be set up, and use no chip |
| `selop.circuit-board`, Circuit board look | I ask for it: Pi's pages in round corners, green and gold, for everyone on this Pi |

The first four `selop.hailo-…` are use cases, one plugin each. Suggest object detection to start with, name the other three in a line each, and let me
pick any mix: they can share the chip, each more makes every one slower.

The only thing here for a screen is the assistant's face, below: no plugin.

Suggest the services to watch: from `user_service` and `system_service`, those that are mine and `active` or `failed`.
Leave system services out of the log's promise when there is no `system_logs`.
Keep the ones a monitor watches already.

Offer the starter camera program (`starter/README.md`) by this table:

| The Raspberry Pi has | Offer |
| --- | --- |
| `hailo_chip HAILO10H`, `hailo_python`, `camera`, `picamera2` and a `model_file` for h10, and no `hailo_user` or `camera_user` | `starter/install.sh HOST --task TASKS`, with `--vlm FILE` if a `model_file` is a vision model |
| a `starter_camera` | nothing new: keep its options, unless I pick other use cases |
| a `hailo_user` or `camera_user` that isn't one of this repository's (`pi5-camera`, `pi5-assistant`) | not the program: only one program can hold the camera or the chip. My own program can print the records itself (`docs/records.md`) |
| anything less | `starter/install.sh HOST --pretend --task TASKS`: made-up things, to see the plugins work now |

No vision model among the `model_file`s, on a `HAILO10H`? Then descriptions and Ask the camera don't work. Offer to fetch one, about 3 GB
(look at `disk_free`), and pass it as `--vlm`; `VERSION` is what `hailort` says, such as `5.5.0`:

    ssh HOST 'mkdir -p ~/.local/share/hailo && cd ~/.local/share/hailo && curl -fsSL -C - -o vlm.part https://dev-public.hailo.ai/vVERSION/blob/Qwen3-VL-2B-Instruct.hef && mv vlm.part Qwen3-VL-2B-Instruct.hef'

`TASKS` are the use cases I pick, with commas: `detection`, `pose`, `segmentation`, `depth`. Depth's model is the only one that isn't in
`hailo-models`: the installer downloads 12 MB from Hailo's model zoo.

Offer the starter voice assistant (I press **Talk** in Pi, ask, and it answers aloud) by this table:

| The Raspberry Pi has | Offer |
| --- | --- |
| a `starter_assistant` | nothing new: keep its options |
| a voice assistant of my own | not this one: mine can print the records itself (`docs/speech-records.md`) |
| `hailo_chip HAILO10H`, `hailo_python`, a `microphone` and a `sound_output` | `starter/install-assistant.sh HOST`: it thinks on the chip, in English, and nothing leaves the Raspberry Pi. It downloads 2.8 GB: look at `disk_free` |
| a `microphone` and a `sound_output`, no Hailo-10H, or I want better answers or German | `starter/install-assistant.sh HOST --brain cloud`, with `--language de` for German: Claude thinks and gets what I said as text. I need an API key, which I write into a file on the Raspberry Pi myself: never ask me for it |
| anything less | `starter/install-assistant.sh HOST --pretend`: made-up talk, to see the plugin work now |

The camera program and an assistant that thinks on the chip can both be installed, but only one at a time runs. Say so, and ask which
one is to run at the end; turning a use case on later stops the assistant after asking, and turning the last one off brings it back.

With an assistant of the starter's in the plan or there already, and a `display` whose desktop runs, offer its face too:
`starter/install-face.sh HOST` (`--language de` for German; `--look FOLDER` first for a character of my own). It fills the screen, shows whether the assistant listens, thinks or speaks, and
is tapped to talk; it uses no chip. A `starter_face` is there already: keep it.

A service of mine that is stopped now but starts with the Raspberry Pi may want the camera or the chip too: ask me, before the program
and it meet at the next start.

Then show me the whole plan in a few lines (plugins, services, camera program, voice assistant) and ask me for one yes. These programs are
the only parts that put something on the Raspberry Pi: say so, and let me leave any out.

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
   (`selop__raspi__pi__configure` takes the whole list). The same for the assistant, with `starter/install-assistant.sh` and
   `{ name: "pi5-assistant", user: true }`; its first run downloads for some minutes, so give the command time. With both on the chip, one
   after the other: camera program first, see that it works (step 5), `ssh HOST systemctl --user disable --now pi5-camera`, then the
   assistant. Is the camera program to run at the end, do it the other way round, with `pi5-assistant`. What is installed already and is to
   stay isn't installed again. The face comes last; it isn't among the watched services, since closing it by hand is no fault.
5. For each use case I picked, no other, make its camera, named after the use case: `selop__hailo_detection__camera__make({ name: "Object detection", pi })`,
   and in the same way `selop__hailo_pose__camera`, `selop__hailo_segmentation__camera` and `selop__hailo_depth__camera`; with `selop.hailo-ask`, `selop__hailo_ask__camera__make({ name: "Ask the camera", pi })`.
6. With `selop.speech`, make its pipeline: `selop__speech__pipeline__make({ name: "Speech Pipeline", pi })`. The assistant's service
   has to be among the watched ones.

If you may not use the plugin tools, tell me to do 1 and 2 on the Plugins page, and go on once I have.

## 5. Check, and show me

Read the monitor (`selop__raspi__pi__read`) until `now.status` is `online`, and for each use case read what was
seen (`…__camera__read`); ask one of them for the chip (`…__camera__chip`). A camera program that is off for the assistant shows only its
last results: say so. The assistant's log ends with `Ready: press Talk.` (`selop__raspi__pi__log`); don't press it yourself, it opens a
microphone in my room: tell me to press **Talk** on the Speech Pipeline and ask something. Open them for me with `pi__things__workspace__open`. Then
tell me in a few lines what is on, what is made up (`--pretend`), what isn't working and the one thing to do next, and how
to undo it: the Plugins page, `starter/install.sh HOST --remove`, `starter/install-assistant.sh HOST --remove` and `starter/install-face.sh HOST --remove`.

With `selop.workbench` on, end there: tell me to press the raspberry in the title bar. It shows my hardware as a picture, and each
part opens its plugin. A HAT, a camera or a microphone I lack is only a grey shadow in it.
