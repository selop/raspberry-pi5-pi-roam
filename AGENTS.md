# For agents working in this repository

- Someone who wants to be set up: follow `.pi/prompts/onboard.md` (in Pi Roam, `/onboard`).
- `plugins/`: Pi Roam plugins, one folder each, `default: "off"`; read `pi:writing-plugins` in Pi's docs first.
  `starter/`: what runs on the Raspberry Pi, plain Python and sh, no packages beyond the system's.
- The `hailo-…` plugins are one shape under four names: what they share is in `plugins/raspi/sight/`, since they all
  require the monitor. A fifth use case is a new `kind` of result
  there (`schema.ts`, `records.ts`, `picture.tsx`, `docs/records.md`), a thin plugin folder, and a task in `starter/`.
- `starter/assistant.py` is the exception: it needs packages of its own, which `install-assistant.sh` keeps in one folder there.
- `plugins/speech/` has records of its own (`docs/speech-records.md`); its made-up assistant is `scripts/demo-talk.mjs`.
- A new plugin also gets a row in the onboarding prompt's table (step 3) with what turns it on, the facts it needs in
  `starter/detect.sh`, and a demo in `scripts/demo.ts`.
- Before a commit: `npm run format`, `npm run check`, `npm test`, `npm run test:models`, `npm run test:page`.
- Never put a real host name, address, person or anything a camera saw into the repository, tests and demos included.
