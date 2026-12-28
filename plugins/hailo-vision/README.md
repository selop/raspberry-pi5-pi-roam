# Hailo vision

Shows what a Raspberry Pi's camera recognises, as boxes and text and never as pictures: live detections, what a vision
model says about a frame, and how long each step took. Any camera program can print the format. Also shows what the
Hailo chip runs, and where to look when it doesn't.

![Live boxes, the chip and descriptions](demo.webp)

## Set it up

1. Turn on **Raspberry Pi monitor** (`selop.raspi`) and add your Raspberry Pi, with your camera program's systemd
   service among its services.
2. Let the program print the records below.
3. **+ New** → **Hailo vision**, and choose the Raspberry Pi.

Nothing is stored in Pi: the records are read from the Raspberry Pi's journal while someone looks, over the monitor's SSH
connection, as far back as the journal's last 1000 of them. The chip needs `hailortcli` and `fuser` on the Raspberry Pi.

## The format

One line per record on the service's standard output or error: `[SEES] ` and a JSON object. Lines like it
(`[TAG] {json}`) are left out of the monitor's log.

| Field | |
| --- | --- |
| `kind` | `start`, `boxes`, `about`, `say` or `end` |
| `src` | what looks, in a word or two, as you want it shown (`live`, `photo`); at most 40 characters |
| `t` | when, in epoch milliseconds |

```text
[SEES] {"kind":"start","src":"live","t":1797800000000}
[SEES] {"kind":"boxes","src":"live","t":1797800000500,"things":[{"label":"dog","score":0.82,"box":[0.1,0.55,0.22,0.3]}]}
[SEES] {"kind":"about","src":"live","t":1797800005200,"frame":1797800000500,"text":"A dog lies on a rug.","ms":{"first":1500,"look":4600}}
[SEES] {"kind":"say","src":"live","t":1797800005600,"frame":1797800000500,"text":"There he lies."}
[SEES] {"kind":"end","src":"live","t":1797800020000}
```

- `boxes`: what a detector found in the frame taken at `t`, at most 100 things. A `box` is x, y, width and height from
  the top left, each 0 to 1 of the frame; `score` is 0 to 1. One to two records a second are plenty; boxes count as live
  for 5 seconds.
- `about`: what a vision model says about the frame taken at `frame`. `ms` is optional: how long it looked (`look`), and
  how long to its first word (`first`).
- `say`: a line the program speaks or writes about that frame.
- `start` and `end` make a session. Records without them still show, as a session that runs on.

A record of another shape is skipped. Two more lines are understood, for the chip:

```text
[HAILO] loaded YOLOv11m + Qwen3-VL-2B (HailoRT 5.5.0) in 9.2 s
[HAILO] unloaded
```

In Python:

```python
import json, sys, time

def sees(kind, src, **fields):
    record = {"kind": kind, "src": src, "t": round(time.time() * 1000), **fields}
    print("[SEES]", json.dumps(record, ensure_ascii=False), file=sys.stderr, flush=True)

sees("boxes", "live", things=[{"label": "dog", "score": 0.82, "box": [0.1, 0.55, 0.22, 0.3]}])
```

## The chip

**Hailo chip** follows the way from the board to the chip and names the step that breaks:

| Not found | Look at |
| --- | --- |
| PCIe link | the HAT's seat and its ribbon cable, with the Raspberry Pi unplugged |
| Driver | the kernel module for this kernel and HailoRT version |
| Device | `dmesg` |
| no answer | a program holding the chip, or a HailoRT that doesn't fit the firmware |

*HAT* is the board's ID chip: some boards have none, so on its own it is no fault.

## Who may do what

*See* (Participant) shows everything. Making one takes *Read the log* on the Raspberry Pi, since that is where the
records come from: everyone who may see the camera then reads them, so make it where those people may know what the
camera sees.

## Agents' tools

`selop__hailo_vision__camera__make`, `__read` and `__chip`; `api("selop__hailo_vision__camera")` shows them in a script.
