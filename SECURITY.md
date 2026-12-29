# Security

Please report a vulnerability by mail to lopatkin.sergej@googlemail.com, not in a public issue. Fixes go into the newest version only.

What is worth knowing when you look:

- The plugins run commands on the Raspberry Pi over SSH, with the keys of the user Pi Roam runs as. Who may do what is in
  [the monitor's README](plugins/raspi/README.md#who-may-do-what).
- Watched services' logs, what a vision model said about a frame and what people said to a voice assistant are shown as text to
  everyone with access to that thing in Pi Roam.
- **Talk** on the Speech Pipeline, and a tap on the assistant's face, open the Raspberry Pi's microphone. The camera program and the
  assistant take commands on sockets only their own user can reach; no port is opened.
- The installers in `starter/` put programs on the Raspberry Pi as user services, without `sudo`. They download models and, for the
  assistant, Python packages over HTTPS, from Hailo, Hugging Face, GitHub, PyPI and Moonshine.
- With `--brain cloud` the assistant's API key is in `~/pi5-assistant/secrets.env` on the Raspberry Pi.
