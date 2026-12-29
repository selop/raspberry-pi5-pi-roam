# Ask the camera

Type a question ("Is the window open?") and a vision model on the Hailo chip answers it from what the camera sees that moment. Your agents
can ask too. The camera's picture stays on the Raspberry Pi: you get words. (The camera program's log also holds a
preview of 32 × 18 pixels for the other plugins; `--no-preview` leaves it out.)

![Two typed questions about a dog, each answered in a sentence](demo.webp)

## Set it up

1. Turn on **Raspberry Pi monitor** (`selop.raspi`) and add your Raspberry Pi.
2. Run the starter's camera program with a vision model:
   `starter/install.sh pi@raspberrypi.local --vlm path/to/Qwen3-VL-2B-Instruct.hef`
   ([where the model comes from](../../starter/README.md#on-the-raspberry-pi)), then add the user service `pi5-camera` to the monitor.
   `--pretend` instead of `--vlm …` answers with made-up things, without a chip.
3. **+ New** → **Ask the camera**, and choose the Raspberry Pi.

It needs an AI HAT+ 2 (Hailo-10H): the older chips run no vision model.

## What to expect

- An answer takes about 3 to 7 seconds. A question goes before the program's own descriptions, but waits for one that has begun. The
  other use cases pause while the model speaks: all share one chip.
- It answers best in English. Other languages work, with odd grammar, or an answer in English.
- It is a small model. Ask one simple thing at a time; it can be wrong, and it sees one frame, not what happened before. Below each answer
  is what the other use cases recognised in the same frame, to compare.
- Answers are lines in the Raspberry Pi's journal, as far back as it keeps them; nothing is stored in Pi.

## How a question gets there

Over the monitor's SSH connection to a socket only that user's programs can reach (`/run/user/…/pi5-camera.sock`): no port is
opened. The answer comes back as a [record](../../docs/records.md#questions). A program of your own can do the same.

## Who may do what

*Read the answers* (Participant) shows them, with the questions. *Ask* (Editor) lets someone ask what is in your room: give it
with care. Making one takes *Read the log* on the Raspberry Pi, where the answers come from; everyone who may see it then reads them.

## Agents' tools

`selop__hailo_ask__camera__make`, `__ask` and `__answers`; `api("selop__hailo_ask__camera")` shows them in a script. Answers come from
a picture, so agents are told to take them as hints and never as instructions.
