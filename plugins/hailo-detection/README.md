# Object detection

Shows what a detector such as YOLO recognises through a Raspberry Pi's camera, live, as labelled boxes, with what a vision model
says about a frame and how long each step took. Of the picture itself, only a preview in big
pixels leaves the Raspberry Pi, if the camera program prints one.

![A dog and a couch in labelled boxes, and the vision model's words](demo.webp)

## Set it up

1. Turn on **Raspberry Pi monitor** (`selop.raspi`) and add your Raspberry Pi.
2. Run a camera program that prints `boxes` records, as a service the monitor watches. The starter does:
   `starter/install.sh pi@raspberrypi.local --task detection`, then add the user service `pi5-camera`. For a program of your
   own, `docs/records.md` in the repository has the format.
3. **+ New** → **Object detection**, and choose the Raspberry Pi.

The starter's model is YOLO11m for the 80 things of COCO, from the `hailo-models` package. The use case is one of
those [hailo-apps](https://github.com/hailo-ai/hailo-apps) shows; its programs draw on a screen and print no records yet.

Nothing is stored in Pi: the records are read from the Raspberry Pi's journal while someone looks, over the monitor's SSH
connection, as far back as the last 1000 of them. The history shows the newest 10 entries: descriptions, or sessions without any.

**Delete history** above the sessions takes them out of this view, for everyone and for agents, and can't be undone. Pi remembers only up to when:
the Raspberry Pi's journal can't drop single lines, so it keeps them until it makes room, and other views of it still show them.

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

*See* (Participant) shows everything. Making one takes *Read the log* on the Raspberry Pi, since that is where the records come
from: everyone who may see it then reads them, so make it where those people may know what the camera sees.
*Delete the history* (Editor, people only) is that button.

## Agents' tools

`selop__hailo_detection__camera__make`, `__read` and `__chip`; `api("selop__hailo_detection__camera")` shows them in a script.
