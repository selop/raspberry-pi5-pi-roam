# Circuit board look

Gives Pi's pages the look of a Raspberry Pi 5, in light and dark.

![A session with round corners and gold traces in the sidebar](demo.webp)

- **Round**: corners are 10 to 22 px instead of 3, buttons are capsules, icon buttons circles, tabs pads. A checkbox keeps
  its corners, so it doesn't pass for a radio button.
- **Solder mask**: what you press and what is chosen is green, and every grey has a breath of it. The greys are as light
  as Pi's own, so text is as readable as before.
- **Gold**: the keyboard's focus, the tab in use, and the 40-pin header with its traces at the sidebar's foot. The traces
  run under the list of sessions, never behind its words.
- **Raspberry**: Send, once there is something to send. Red stays for what went wrong.

- **A pulse for work**: while an agent works, a light runs along a short gold trace into a via, which lights up as it
  arrives; at rest the same trace is grey and still.
- **Status LEDs**: each session in the sidebar shows its state as a small LED: green and flickering while it works, amber while
  it waits for your answer to a question or request (what your Inbox counts), red when it failed, blue when there is an answer
  you haven't read. An idle one shows its time.
- **Steps on a trace**: a run of the agent's steps stands on a thin gold trace with a pad at each end; in the steps view, and at
  the detail level that shows every step, each is a small chip, one below the other on one trace. A failed one has a red mark, a
  running one a gold edge. The words are Pi's own.

Where motion is unwanted all of it stands still, its states still told apart, and with forced colours too.

Turn the plugin on or off on the Plugins page: it changes the look for everyone on this Pi, and turning it off brings Pi's own
back. It stores nothing and adds no tools.

## Change it

`board.css` has the colours and corners at its top, `traces.ts` draws the sidebar's picture, and `pulse.css`, `leds.css`
and `steps.css` hold the three above. `npm run look -- /tmp/look`
takes pictures of the main screens in both themes, on a desktop and a phone; `npm run look -- /tmp/look off` without the plugin,
to compare. Pi's own parts are found by their `data-` attributes: where an update of Pi renames one, that part looks as Pi
draws it until the selector follows.
