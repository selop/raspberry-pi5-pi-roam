# For agents working in this repository

- Someone who wants to be set up: follow `.pi/prompts/onboard.md` (in Pi Roam, `/onboard`).
- `plugins/`: Pi Roam plugins, one folder each, `default: "off"`; read `pi:writing-plugins` in Pi's docs first.
  `starter/`: what runs on the Raspberry Pi, plain Python and sh, no packages beyond the system's.
- A new plugin also gets a row in the onboarding prompt's table (step 3) with what turns it on, the facts it needs in
  `starter/detect.sh`, and a demo in `scripts/demo.ts`.
- Before a commit: `npm run format`, `npm run check`, `npm test`, `npm run test:page`.
- Never put a real host name, address, person or anything a camera saw into the repository, tests and demos included.
