# Contributing

Bug reports, results from other hardware (a Hailo-8 or 8L above all) and pull requests are welcome. For something large, such as a
new plugin, open an issue first.

1. Use the Node version in `.nvmrc`, then `npm install --ignore-scripts`. The README's [Develop](README.md#develop) has the commands and
   how to run your checkout. No Raspberry Pi is needed.
2. [`AGENTS.md`](AGENTS.md) says how the repository is built and what a new plugin needs. It is for people too.
3. Before a pull request: `npm run format`, `npm run check`, `npm test`, `npm run test:models` and `npm run test:page`. CI runs all but the
   first.
4. Add a line to the `CHANGELOG.md` of each plugin you change, and record its demo again (`npm run demo -- raspi`) if it looks different.

Never put a real host name, address, person or anything a camera saw into the repository, tests and demos included.
