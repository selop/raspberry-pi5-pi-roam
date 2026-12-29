# The records a voice assistant prints

One line per record on the standard output or error of a systemd service the
[Raspberry Pi monitor](../plugins/raspi/README.md) watches: `[TALKS] ` and a JSON object. Lines like it (`[TAG] {json}`) are left
out of the monitor's log. The [speech pipeline](../plugins/speech/README.md) shows them.

Every record has a `kind` and a `t`: when it happened, in epoch milliseconds. It may be printed a little later.

| `kind` | When | Fields |
| --- | --- | --- |
| `start` | someone is listened to | `by`: what began it (`wake word`, `button`) |
| `mic` | while it records | `every`, `levels` |
| `partial` | speech to text has some words so far | `text`: all of them |
| `pause` | the recording ended | `by`: what ended it (`silence`); `silence`: for how many milliseconds nobody had spoken by then |
| `heard` | the words are final | `text`, `engine` |
| `doing` | it begins something to find the answer | `text`: what, in a few words (`searching the web`); `engine`: who thinks (`Qwen2.5-1.5B`) |
| `make` | a sentence goes to text to speech | `text`, `engine` |
| `voiced` | its first sound is ready | `text` |
| `made` | all of it is | `text` |
| `play` | it begins to sound | `text`; `filler`: `true` for one that only fills the wait |
| `speaker` | while it sounds | `every`, `levels` |
| `output` | the assistant knows what it sounds through | `name`: the speaker's (`Kitchen speaker`) |
| `played` | it ended | `text` |
| `failed` | something went wrong | `stage`: where (`mic`, `stt`, `think`, `tts` or `speaker`); `text`: what, in a few words |
| `end` | the assistant is idle again | `why`, if it ended early |

```text
[TALKS] {"kind":"start","t":1797800000000,"by":"wake word"}
[TALKS] {"kind":"mic","t":1797800000200,"every":50,"levels":[0.05,0.4,0.62,0.31,0.12]}
[TALKS] {"kind":"pause","t":1797800002100,"by":"silence","silence":800}
[TALKS] {"kind":"heard","t":1797800002300,"text":"What time is it?","engine":"Moonshine"}
[TALKS] {"kind":"make","t":1797800003100,"text":"It is noon.","engine":"Piper"}
[TALKS] {"kind":"play","t":1797800003400,"text":"It is noon."}
[TALKS] {"kind":"played","t":1797800004300,"text":"It is noon."}
[TALKS] {"kind":"end","t":1797800004400}
```

- `text` and `engine` are optional but in `doing`, which needs its `text`, and the sentence records, which find their sentence by its `text`. Only `make` and `play` begin one.
- `levels`: loudness from 0 to 1, one per `every` milliseconds from `t` on, at most 200. Four records a second look live; more
  only fill the Raspberry Pi's log. Print none while nobody talks.
- With `silence` the page shows how long someone waited, from their last word to the answer. Without it, it shows no such number.
- Thinking is what lies between `heard` and the first `make`. A `make` without a `made` counts as made once it sounds.
- Something said unasked, such as a timer, needs no `start`.
- The words stay in the journal as long as it keeps them. If your assistant may wake by mistake, leave `text` out of `heard` until you
  know that someone meant it: a second `heard` with the `text` adds it. Leave out `partial` then, too.

A record of another shape is skipped.

In Python:

```python
import json, sys, time

def talks(kind, **fields):
    record = {"kind": kind, "t": round(time.time() * 1000), **fields}
    print("[TALKS]", json.dumps(record, ensure_ascii=False), file=sys.stderr, flush=True)

talks("heard", text="What time is it?", engine="Moonshine")
```
