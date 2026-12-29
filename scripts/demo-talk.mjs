// A made-up voice assistant for the demo and the tests: its records (`docs/speech-records.md`), each with when it is
// printed, in ms since the turn began. Nothing here was recorded anywhere.
const LINES = [
	{
		words: "How far away is the moon?",
		answer: ["The moon is about 384,000 kilometres away.", "Light gets there in little more than a second."],
	},
	{ words: "Set a timer for ten minutes.", answer: ["Ten minutes, starting now."] },
	{ words: "Why is the sky blue?", filler: "Good question.", answer: ["Air scatters blue light the most."] },
];

/** `ms` of made-up speech as loudness records of `kind`, four a second. */
function loudness(kind, from, ms) {
	const every = 50;
	return Array.from({ length: Math.ceil(ms / 250) }, (_, part) => {
		const at = from + part * 250;
		const levels = Array.from({ length: 5 }, (_, n) => {
			const x = (at + n * every) / 1000;
			const syllable = Math.abs(Math.sin(x * 11)) * (0.55 + 0.45 * Math.sin(x * 2.3));
			return Math.round(Math.max(0.03, syllable) * 100) / 100;
		});
		return { kind, after: at, printed: at + 250, every, levels };
	});
}

/** One turn's records; `after` is each one's `t` since the turn began. */
export function turnOf({ words, filler, answer, search = false }, by = "button") {
	const spoken = words.length * 65;
	const heard = 300 + spoken + 900;
	const engine = "Piper";
	const records = [
		{ kind: "start", after: 0, by },
		...loudness("mic", 150, spoken + 1000),
		...words.split(" ").map((_, n, all) => ({
			kind: "partial",
			after: 700 + (spoken * n) / all.length,
			text: all.slice(0, n + 1).join(" "),
		})),
		{ kind: "pause", after: heard, by: "silence", silence: 800 },
		{ kind: "heard", after: heard + 120, text: words, engine: "Moonshine" },
	];
	records.push({ kind: "output", after: heard + 260, name: "Kitchen speaker" });
	records.push({
		kind: "doing",
		after: heard + 200,
		text: "thinking on Hailo",
		engine: "Qwen2.5-1.5B",
	});
	if (search) records.push({ kind: "doing", after: heard + 700, text: "searching the web" });
	const thought = heard + 1500;
	let free = heard + 200;
	if (filler !== undefined) {
		const long = filler.length * 55;
		records.push({ kind: "play", after: free, text: filler, filler: true }, ...loudness("speaker", free, long));
		records.push({ kind: "played", after: free + long, text: filler });
		free += long;
	}
	answer.forEach((text, n) => {
		const make = thought + n * 350;
		const long = text.length * 65;
		const play = Math.max(make + 80, free + 60);
		records.push({ kind: "make", after: make, text, engine }, { kind: "voiced", after: make + 60, text });
		records.push({ kind: "made", after: make + long / 3, text }, { kind: "play", after: play, text });
		records.push(...loudness("speaker", play, long), { kind: "played", after: play + long, text });
		free = play + long;
	});
	records.push({ kind: "end", after: free + 100 });
	return records.sort((a, b) => (a.printed ?? a.after) - (b.printed ?? b.after));
}

const lineOf = (begun, { after, printed: _, ...record }) =>
	`[TALKS] ${JSON.stringify({ t: Math.round(begun + after), ...record })}`;

/** A turn's lines, begun at `begun` (epoch ms), as they are printed. */
export const linesOf = (turn, begun, by) => turnOf(turn, by).map((record) => lineOf(begun, record));

export const TURNS = LINES;

/** Turns before now, as journalctl prints them for a search: the newest line first. */
export const earlierTalk = (now) =>
	[LINES[2], LINES[1]]
		.flatMap((turn, n) => {
			const begun = now - (2 - n) * 95_000;
			return linesOf(turn, begun, n === 0 ? "wake word" : "tap").map((MESSAGE, line) =>
				JSON.stringify({
					__REALTIME_TIMESTAMP: String(begun * 1000),
					__CURSOR: `earlier ${n} ${line}`,
					_SYSTEMD_USER_UNIT: "assistant.service",
					MESSAGE,
				}),
			);
		})
		.reverse();

/** Talks as time goes by, each line given to `say`, one turn after the other. */
export function talk(say, n = 0) {
	const begun = Date.now();
	const records = turnOf(LINES[n % LINES.length]);
	for (const record of records) setTimeout(() => say(lineOf(begun, record)), record.printed ?? record.after);
	setTimeout(() => talk(say, n + 1), records.at(-1).after + 3000);
}
