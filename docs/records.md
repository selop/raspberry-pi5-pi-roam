# The records a camera program prints

One line per record on the standard output or error of a systemd service the
[Raspberry Pi monitor](../plugins/raspi/README.md) watches: `[SEES] ` and a JSON object. Lines like it (`[TAG] {json}`) are left
out of the monitor's log. [`starter/camera.py`](../starter/camera.py) prints them all; so can any program of yours.

| Field | |
| --- | --- |
| `kind` | one of those below |
| `src` | what looks, in a word or two, as you want it shown (`camera`, `front door`); at most 40 characters |
| `t` | when, in epoch milliseconds |

## Results: what was found in the frame taken at `t`

| `kind` | Plugin | Fields |
| --- | --- | --- |
| `boxes` | [`selop.hailo-detection`](../plugins/hailo-detection/README.md) | `things`: each `label`, `score`, `box` |
| `poses` | [`selop.hailo-pose`](../plugins/hailo-pose/README.md) | `things`: each `score`, `box`, `points`, and `label` if it isn't `person` |
| `masks` | [`selop.hailo-segmentation`](../plugins/hailo-segmentation/README.md) | `things`: each `label`, `score`, `box`, `outline` |
| `depth` | [`selop.hailo-depth`](../plugins/hailo-depth/README.md) | `columns`, `rows`, `cells` |

```text
[SEES] {"kind":"boxes","src":"camera","t":1797800000500,"things":[{"label":"dog","score":0.82,"box":[0.1,0.55,0.22,0.3]}]}
[SEES] {"kind":"depth","src":"camera","t":1797800000500,"columns":2,"rows":1,"cells":"00ff"}
```

- All places are 0 to 1 of the frame, from the top left. A `box` is x, y, width and height; a `score` 0 to 1; at most 100 things.
- `points`: the 17 body points in COCO's order (nose, eyes, ears, shoulders, elbows, wrists, hips, knees, ankles; the left one
  first), each `[x, y, score]`. One under 0.5 isn't drawn.
- `outline`: 3 to 200 points `[x, y]` around the thing.
- `cells`: how far each cell is, row by row, two hex digits each: `00` the nearest, `ff` the farthest. At most 4096 cells; 32 by
  18 is plenty.
- One frame may have several results, one record each with the same `t`. One to two frames a second are plenty in the journal; they count as live
  for 10 seconds.
- Say what changed, not the same thing over and over: a still room in full, twice a second, fills a Raspberry Pi's log in a day. While
  nothing changes, one `[STILL] {"src":"camera","t":1797800004500}` every 4 seconds keeps the last results live.

## Many a second

The journal is on the SD card, and has a limit: results ten times a second push everybody else's lines out of it. So print one
every second or two there, and append every one, as the same line, to `/run/user/<uid>/pi5-camera.live`: a file in memory that
the monitor follows while your program runs. The plugins draw what comes from either.

- The journal says first that something is seen, and keeps the view live: a result at the start, then changes or `[STILL]`.
- `[SEES]` results and `[PREVIEW]` lines alone. Whoever isn't looking just then misses them: words belong in the journal.
- Truncate the file when it gets big, and remove it at the end. The monitor signs in as the user who runs the program, or finds none.

## Preview: the frame in a few big pixels

```text
[PREVIEW] {"src":"camera","t":1797800000500,"columns":2,"rows":1,"pixels":"f00abc"}
```

Optional: the plugins draw the results on it, or on an empty frame without one.

- `pixels`: row by row from the top left, three hex digits each: red, green, blue. It fills the 16:9 frame. At most 4096 pixels;
  32 by 18 shows a room without showing who is in it well.
- Print it before the results of the same `t`, and with every frame you describe: its thumbnail needs the same `t`.
- One a second is plenty in the journal, and none while nothing changes. The journal keeps them as long as the rest of the log, so everyone who
  can read the log can see them. Leave them out where that is too much.

## Words and sessions

```text
[SEES] {"kind":"start","src":"camera","t":1797800000000}
[SEES] {"kind":"about","src":"camera","t":1797800005200,"frame":1797800000500,"text":"A dog lies on a rug.","ms":{"first":1500,"look":4600}}
[SEES] {"kind":"say","src":"camera","t":1797800005600,"frame":1797800000500,"text":"There he lies."}
[SEES] {"kind":"end","src":"camera","t":1797800020000}
```

- `about`: what a vision model says about the frame taken at `frame`. `ms` is optional: how long it looked (`look`), and how long to
  its first word (`first`).
- `say`: a line the program speaks or writes about that frame.
- `start` and `end` make a session. Records without them still show, as a session of their own.

## Questions

```text
[SEES] {"kind":"answer","src":"camera","t":1797800009300,"frame":1797800005000,"ask":"0197…","question":"Is the dog asleep?","text":"Yes, on the rug.","ms":{"first":1500,"look":4200}}
```

- [`selop.hailo-ask`](../plugins/hailo-ask/README.md) sends a question to a program that listens on the Unix datagram socket
  `/run/user/<uid>/pi5-camera.sock`: `{"ask": "<id>", "question": "…"}`, at most 300 characters.
- `answer`: the same `ask` and `question`, `frame`, the time of the frame looked at, and `text`, or `error` when it can't answer. A
  frame's results come before it.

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

sees("boxes", "camera", things=[{"label": "dog", "score": 0.82, "box": [0.1, 0.55, 0.22, 0.3]}])
```
