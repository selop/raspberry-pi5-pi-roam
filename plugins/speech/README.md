# Speech Pipeline

Shows a voice assistant on a Raspberry Pi at work, live: the microphone's loudness, the words as speech to text finds them, the
thinking, the sentences text to speech makes, and the speaker. In the middle stand the question and, word by word as it sounds, the answer (a sentence's words are placed between
its beginning and its end by their length). Below, the same turn on a time axis, how long it was silent
before the answer, and the turns before, to look at again. Never any sound: only loudness and text leave the Raspberry Pi.

![A question on its way through the five stages, and the same on a time axis](demo.webp)

## Set it up

1. Turn on **Raspberry Pi monitor** (`selop.raspi`) and add your Raspberry Pi, with your assistant's service among the watched ones.
2. Install the starter's assistant: `starter/install-assistant.sh pi@raspberrypi.local`, then add the user service `pi5-assistant` to the
   monitor. **Talk** on the page makes it listen, **Stop** ends what it does.
   When a use case has the Hailo chip, **Start the assistant** takes it back, after asking.
   Or let an assistant of your own print `[TALKS]` records: `docs/speech-records.md` in the repository has the format, and a few lines of Python.
   Whatever engines it uses, it only says what it does; every record but the first few is optional.
3. **+ New** → **Speech Pipeline**, and choose the Raspberry Pi.

A running turn is drawn about half a second behind its records: they come in bursts, and the picture moves evenly.

Nothing is stored in Pi: the records are read from the Raspberry Pi's journal while someone looks, over the monitor's SSH
connection, as far back as the last 2000 of them (about 20 turns).

## Who may do what

*See* (Participant) shows everything. Making one takes *Read the log* on the Raspberry Pi, since that is where the records come
from: everyone who may see it then reads what people said to the assistant, so make it where those people may know. *Make it listen*
(Editor) is **Talk** and **Stop**: it opens a microphone in your room, so give it with care. No agent has a tool for it.

## Agents' tools

`selop__speech__pipeline__make` and `__read`; `api("selop__speech__pipeline")` shows them in a script.
