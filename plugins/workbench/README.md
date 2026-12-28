# Hardware on the start screen

Shows a Raspberry Pi 5, its AI HAT+ 2 and its Camera Module 3 over the message field of a new session, and on a project's own
screen, in place of Pi's mark. Each part leads to its plugin.

![The three parts, taken apart, with their cables and labels](demo.webp)

| Press | Opens |
| --- | --- |
| the Raspberry Pi 5 | [Raspberry Pi monitor](../raspi/README.md); its label shows the temperature and the CPU live |
| the Camera Module 3 | [Object detection](../hailo-detection/README.md) |
| the AI HAT+ 2 | a choice of the four use cases that run on the Hailo chip |

What isn't set up yet opens its form instead, where you may make one. Several of a kind (two monitored Raspberry Pis, say) come
up as a choice. The parts lead to what is in the place chosen under the question, above it and everywhere below it,
sessions included, and only to what you may open.

Drag the picture sideways to turn it. **Put together** and **Take apart** are remembered on the device. With a keyboard, use
the labels: they are links and buttons. On a phone they stand under the picture, which makes room while you type.

**Hardware** in the window's title bar leads here from every page: to the project your newest monitored Raspberry Pi is in (a
camera's, without one), or to the start screen when it is in none. It says how that Raspberry Pi is doing: its temperature, amber from 5° under the
alarm temperature and red from there on, or in words that it is unreachable, throttled or short of power.

The picture always shows these three parts, whatever yours has.

## Change it

`hardware.ts` has the parts in millimetres, `solids.ts` draws them (no 3D library), `targets.ts` says where each part leads. The
scene comes in through the composer's `below` slot and moves to the top of the start block, found by its
`data-coding-start-composer`: should an update of Pi rename that, it shows under the message field instead.
