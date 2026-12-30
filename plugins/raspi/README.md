# Raspberry Pi monitor

Watches any Raspberry Pi over SSH, with nothing installed on it: CPU, memory, temperature, throttling, power, fan, disk,
camera, busiest processes, systemd services and their log. Alarms for a hot, throttled, underpowered or unreachable Pi and for
failing services land in the Inbox.

![The monitor: a rising temperature raises an alarm](demo.webp)

## Set it up

1. Make sure the machine Pi runs on can sign in to the Raspberry Pi without a password: `ssh -o BatchMode=yes pi@raspberrypi.local true`.
   Pi uses that user's own keys, agent and `~/.ssh/config`; it never asks for a password or trusts a new host key, so
   connect once in a terminal first.
2. **+ New** → **Raspberry Pi**, or ask the agent to make one.

| Setting | |
| --- | --- |
| SSH host | `user@host`, or an alias from `~/.ssh/config` |
| User services | units of `systemctl --user` to watch |
| System services | units of `systemctl` to watch |
| Alarm temperature | 75 °C unless you say otherwise |

Make one for each Raspberry Pi.

## How it reads the Pi

One `ssh <host> sh -s` stays open while Pi runs, also with no page open. The script it sends prints a sample every 5 s
from `/proc`, `/sys`, `systemctl` and `vcgencmd`, and follows the services' journal and a camera program's
live file ([the records](../../docs/records.md#many-a-second)), so a log line shows within a second (records for programs, `[TAG] {json}`, stay out of the log). After a drop it connects again (2 s, doubling to a minute). Cameras are what `rpicam-hello` lists, asked when the
kernel's video devices change and once a minute; who uses one, only for programs of the SSH user. What a model doesn't tell (the 5 V supply before
the Pi 5, a fan) is left out.

The Hailo chip's load, memory and temperature come from HailoRT's Python, on a chip that tells them (Hailo-10H): one small Python, about
40 MB, runs while the connection is open and asks every 2 s. It lets the chip go after each look, so no program has to wait for it. The network
is the one the default route goes through.

System services' logs need the SSH user in the `systemd-journal` or `adm` group.

The tiles draw those numbers' last 30 minutes: CPU and memory from 0 to 100 %, the temperature between its own ends (at
least 10° apart), the 5 V supply from 4.7 to 5.3 V, the fan from 0 to 8000 rpm or its fastest. A dashed line is where an
alarm starts. The Hailo chip has its load and memory from 0 to 100 %, the network its bytes a second, in and out together. Throttling and the camera show a strip, filled while it was throttled or in use; the disk, how full it is.

The last 30 minutes of numbers and 200 log lines are in memory: they start anew when Pi or this plugin restarts, or
its settings change. Settings and the last 50 alarms are stored.

## Turning use cases on and off

With the starter's camera program installed ([`starter/`](../../starter/README.md)), each use case has a toggle, on this
monitor under **Vision use cases**, in its own view and in the list behind the HAT on the [start screen](../workbench/README.md). They run at the same time, sharing the
chip, and switch one after the other.

Only one program can use the Hailo chip and the camera. If a service of yours does, turning one on first asks whether to stop it, by name.
It is noted on the Raspberry Pi (`~/pi5-camera/stood-aside`), and starts again when the last use case is turned off. Nothing is
stopped but what the question named; a program that is no service never is. If the camera program doesn't stay up, all is put back.

Loading the models takes about 10 seconds. Turned off, the program stays off when the Raspberry Pi starts again. If a service
stood aside for it, that service has the chip after a restart. Otherwise it starts with the Raspberry Pi as `starter/install.sh` set it up,
until it is turned off once. A service that is off on purpose, for a use case or because no use case is on, raises no alarm.

## Alarms

| Alarm | On | Off |
| --- | --- | --- |
| `unreachable` | away for more than 10 minutes with this machine awake | it answers |
| `hot` | at the alarm temperature | 3° below it |
| `throttled` | the firmware slows it down now | it stops |
| `power` | under-voltage now, or the 5 V supply under 4.8 V | neither |
| `camera` | a camera that was there is gone (ribbon or USB) | it is back |
| `service` | a watched service isn't active, or restarted by itself | all are active |

An alarm goes to the Inbox of the place's Editors and Admins, to acknowledge; it leaves by itself after a day. Each kind
comes at most once in 30 minutes; while one service or camera is wrong, another one that joins it raises its own. What is
already wrong at the first sample is no alarm until it clears and comes back, so a restart of Pi repeats nothing. A service you restart from here is listed, but not put in the Inbox.

## Who may do what

*Read* (Viewer) sees the numbers and alarms. *Read the log* (Participant) is apart, since a log may hold anything.
*Configure and restart services* (Editor), which is also what turns use cases on and off, needs Use of the machine Pi runs on (Work for an agent), because it uses
that machine's SSH keys. Restarting a system service needs `sudo` without a password on the Raspberry Pi.

## Agents' tools

`selop__raspi__pi__make`, `__read`, `__log`, `__configure` and `__restart`; `api("selop__raspi__pi")` shows them in a
script.
