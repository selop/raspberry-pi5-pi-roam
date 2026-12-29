# Hardware on the start screen

Shows a Raspberry Pi 5, its AI HAT+ 2, Camera Module 3, Active Cooler, power supply, a USB microphone and, where there is one, a touch display over the message field of a new session, and on a project's own
screen, in place of Pi's mark. Each part leads to its plugin.

![The parts, taken apart, with their cables and labels](demo.webp)

| Press | Opens |
| --- | --- |
| the Raspberry Pi 5 | [Raspberry Pi monitor](../raspi/README.md); its label shows the temperature and the CPU live |
| the Camera Module 3 | [Object detection](../hailo-detection/README.md) |
| the AI HAT+ 2 | the four use cases that run on the Hailo chip, each with a button that [turns it on or off](../raspi/README.md#turning-use-cases-on-and-off) |
| the USB microphone | [Speech Pipeline](../speech/README.md); a green dot on its label while a program records from it |
| the touch display | the monitor; its label shows the resolution, and **Off** while the screen is dark |
| the Active Cooler | the monitor; its label shows how fast the fan turns, **Idle** while it stands still |
| the power supply | the monitor; its label shows the voltage that arrives, amber when it is too low, and the current the supply offers (5 A for the 27 W one) |

## What is on the chip

With a use case set up, the HAT shows what the Hailo chip holds right now:

- **The models**, as plates over the chip: language models (LLMs, and VLMs, which see too) in raspberry with their name, the
  others in gold. The label names the language models, and pressing it lists them all. They are what the camera program last said it loaded
  ([`[HAILO] loaded …`](../../docs/records.md)), as long as a program holds the chip. Is that service not watched by the monitor, or
  doesn't it say so, only the memory shows.
- **The memory**, on the HAT's two memory chips and as a bar in the label: what the chip itself measures, everything in it
  counted (a Hailo-10H; asked every 30 seconds while the picture shows). It doesn't tell how much each model takes.

What isn't set up yet opens its form instead, where you may make one. Several of a kind (two monitored Raspberry Pis, say) come
up as a choice. The parts lead to what is in the place chosen under the question, above it and everywhere below it,
sessions included, and only to what you may open.

Drag the picture sideways to turn it. **Put together** and **Take apart** are remembered on the device. With a keyboard, use
the labels: they are links and buttons. On a phone they stand in a row under the
picture, which is cut close to the hardware; it makes room while you type, and on a phone held sideways only the labels stay.

The raspberry in the window's title bar, with your Raspberry Pi's model, leads here from every page: to the project your newest
monitored Raspberry Pi is in (a camera's, without one), or to the start screen when it is in none. It says how that Raspberry Pi is
doing: its temperature with a green dot, amber from 5° under the alarm temperature and red from there on, or in words that it is
unreachable, throttled or short of power. It stands in the middle of the window; beside your name where the bar shows a page's title
(the sidebar is closed), and in a browser, where a session's tabs share the row. A phone shows the raspberry and the temperature.

## What is connected

Once your Raspberry Pi is monitored, a HAT, a camera or a USB microphone it doesn't have is only a grey shadow, **Not connected** on its label; its
label leads on all the same. A HAT counts by its Hailo chip on the PCIe bus. An AI HAT+ that is on, but whose chip isn't there,
stays drawn and says **Chip not found**: shut down, unplug, and check its seat and its ribbon cable. While nobody can tell (nothing
is monitored, the first two minutes after a start, no `rpicam-hello`), the picture shows every part. A Pi 5 finds a fan on its own
socket when it starts: one plugged in later, or one that isn't on that socket, counts as missing until then. Any fan on it is drawn as the
Active Cooler. It always draws a Camera
Module 3 and an AI HAT+ 2, also where yours is another model.

A display on a ribbon cable (DSI) is drawn only where there is one, always as the same small one (4.3 inches, 800 × 480), whatever
the size of yours. What its screen shows is made up, but for whether it is on. A monitor on HDMI isn't drawn.

## Change it

`bar.tsx` puts the way into the middle of Pi's own title bar, a replacement of its `TitleBarView`: another plugin replacing that too
may win, and the way is then an ordinary item of the bar.

`hardware.ts` has the parts in millimetres, `solids.ts` draws them (no 3D library), `targets.ts` says where each part leads, and
`chip.ts` tells language models from the others by their names. The
scene comes in through the composer's `below` slot and moves to the top of the start block, found by its
`data-coding-start-composer`: should an update of Pi rename that, it shows under the message field instead.

Raspberry Pi is a trademark of Raspberry Pi Ltd; this plugin is not made or endorsed by them.
