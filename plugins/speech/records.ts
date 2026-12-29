// The assistant's records (`[TALKS] {json}`, `docs/speech-records.md` has the format) and the turns they add up to. Pure.
import { BIN_MS, type Loudness, type Sentence, STAGES, type Stage, TURNS_MAX, type Turn } from "./schema.ts";

/** What a record's line starts with. */
export const TALKS = "[TALKS] ";

/** Records read back when someone starts looking. */
export const RECORDS_MAX = 2000;
/** Records kept, loudness and the rest apart: a long story's loudness must not push out how its turn began. */
const LOUDNESS_MAX = 2000;
const OTHERS_MAX = 1000;
/** Things one turn did or that failed. */
const NOTES_MAX = 50;
const LEVELS_MAX = 200;
const TEXT_MAX = 2000;
const NAME_MAX = 60;
/** Ten minutes of loudness, more than is kept: a longer turn shows its last ones. */
const BINS_MAX = 6000;

type Json = Record<string, unknown>;
type Levels = { readonly every: number; readonly levels: readonly number[] };
export type TalksRecord = { readonly t: number; readonly cursor: string } & (
	| { readonly kind: "start"; readonly by: string | null }
	| { readonly kind: "doing"; readonly text: string; readonly engine: string | null }
	| { readonly kind: "failed"; readonly stage: Stage; readonly text: string }
	| ({ readonly kind: "mic" | "speaker" } & Levels)
	| { readonly kind: "pause"; readonly by: string | null; readonly silence: number | null }
	| { readonly kind: "partial"; readonly text: string }
	| { readonly kind: "heard"; readonly text: string; readonly engine: string | null }
	| {
			readonly kind: "make" | "voiced" | "made" | "play" | "played";
			readonly text: string;
			readonly engine: string | null;
			readonly filler: boolean;
	  }
	| { readonly kind: "output"; readonly name: string | null }
	| { readonly kind: "end"; readonly why: string | null }
);

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const nameOf = (value: unknown) => (typeof value === "string" && value !== "" ? value.slice(0, NAME_MAX) : null);
const textOf = (value: unknown) => (typeof value === "string" ? value.slice(0, TEXT_MAX) : "");

/** A journal line as a record; `undefined` for any other line, or one whose shape is off. */
export function recordOf({
	text,
	cursor,
}: {
	readonly text: string;
	readonly cursor: string;
}): TalksRecord | undefined {
	if (!text.startsWith(TALKS)) return undefined;
	let json: unknown;
	try {
		json = JSON.parse(text.slice(TALKS.length));
	} catch {
		return undefined;
	}
	const { kind, t, by, why, name, text: words, engine, filler, every, levels, silence, stage } = (json ?? {}) as Json;
	if (!isNumber(t)) return undefined;
	const at = { t, cursor };
	switch (kind) {
		case "start":
			return { ...at, kind, by: nameOf(by) };
		case "pause":
			return { ...at, kind, by: nameOf(by), silence: isNumber(silence) && silence >= 0 ? silence : null };
		case "doing": {
			const what = nameOf(words);
			return what === null ? undefined : { ...at, kind, text: what, engine: nameOf(engine) };
		}
		case "failed": {
			const where = STAGES.find((each) => each === stage);
			return where && { ...at, kind, stage: where, text: textOf(words).slice(0, 200) };
		}
		case "mic":
		case "speaker":
			if (!isNumber(every) || every < 1 || every > 1000) return undefined;
			if (!Array.isArray(levels) || levels.length > LEVELS_MAX || !levels.every(isNumber)) return undefined;
			return { ...at, kind, every, levels };
		case "partial":
			return { ...at, kind, text: textOf(words) };
		case "heard":
			return { ...at, kind, text: textOf(words), engine: nameOf(engine) };
		case "make":
		case "voiced":
		case "made":
		case "play":
		case "played":
			if (textOf(words) === "") return undefined;
			return { ...at, kind, text: textOf(words), engine: nameOf(engine), filler: filler === true };
		case "output":
			return { ...at, kind, name: nameOf(name) };
		case "end":
			return { ...at, kind, why: nameOf(why) };
		default:
			return undefined;
	}
}

/** `records` with `more`, each once (by the journal's cursor), in time order, the oldest beyond the bound dropped. */
export function withRecords(records: readonly TalksRecord[], more: readonly TalksRecord[]): readonly TalksRecord[] {
	const known = new Set(records.map(({ cursor }) => cursor));
	const fresh = more.filter(({ cursor }) => !known.has(cursor) && known.add(cursor));
	if (fresh.length === 0) return records;
	const all = [...records, ...fresh].sort((a, b) => a.t - b.t);
	const isLoudness = ({ kind }: TalksRecord) => kind === "mic" || kind === "speaker";
	const kept = new Set([
		...all.filter(isLoudness).slice(-LOUDNESS_MAX),
		...all.filter((each) => !isLoudness(each)).slice(-OTHERS_MAX),
	]);
	return all.filter((each) => kept.has(each));
}

/** `loudness` with a record's levels in their place, the loudest of each bin. */
function louder(loudness: Loudness | null, t: number, { every, levels }: Levels): Loudness {
	const { from, values } = loudness ?? { from: t, values: [] };
	levels.forEach((level, n) => {
		const bin = Math.floor((t + n * every - from) / BIN_MS);
		if (bin < 0 || bin >= BINS_MAX) return;
		while (values.length <= bin) values.push(0);
		values[bin] = Math.max(values[bin]!, Math.round(Math.min(Math.max(level, 0), 1) * 100));
	});
	return { from, values };
}

const opened = (start: number, by: string | null): Turn => ({
	start,
	by,
	end: null,
	why: null,
	last: start,
	mic: null,
	paused: null,
	spoken: null,
	endedBy: null,
	words: "",
	heard: null,
	engine: null,
	thinker: null,
	doing: [],
	sentences: [],
	speaker: null,
	output: null,
	failed: [],
});

/**
 * The records as turns, the newest first. A `start` opens one, and so does anything that begins work while none runs (a
 * timer that speaks). What only follows up (levels sent late, a sentence's end) goes to the newest turn, ended or not.
 */
export function turnsOf(records: readonly TalksRecord[]): Turn[] {
	const turns: Turn[] = [];
	const running = (t: number): Turn => {
		const newest = turns.at(-1);
		if (newest !== undefined && newest.end === null) return newest;
		const turn = opened(t, null);
		turns.push(turn);
		return turn;
	};
	for (const record of records) {
		const { t } = record;
		if (record.kind === "start") {
			turns.push(opened(t, record.by));
			continue;
		}
		const begins = record.kind === "heard" || record.kind === "make" || record.kind === "play";
		const turn = begins || record.kind === "mic" ? running(t) : turns.at(-1);
		if (turn === undefined) continue;
		if (turn.end === null) turn.last = t;
		switch (record.kind) {
			case "mic":
				turn.mic = louder(turn.mic, t, record);
				break;
			case "speaker":
				turn.speaker = louder(turn.speaker, t, record);
				break;
			case "pause":
				turn.paused = t;
				turn.endedBy = record.by;
				turn.spoken = record.silence === null ? null : t - record.silence;
				break;
			case "partial":
				if (turn.heard === null) turn.words = record.text;
				break;
			case "heard":
				// The words may come in a second record, once the program knows they were meant for it.
				turn.heard ??= t;
				turn.engine ??= record.engine;
				turn.words = record.text;
				break;
			case "doing":
				turn.thinker = record.engine ?? turn.thinker;
				if (turn.doing.length < NOTES_MAX) turn.doing.push({ t, text: record.text });
				break;
			case "failed":
				if (turn.failed.length < NOTES_MAX) turn.failed.push({ t, stage: record.stage, text: record.text });
				break;
			case "output":
				turn.output = record.name;
				break;
			case "end":
				turn.end ??= t;
				turn.why ??= record.why;
				break;
			default:
				step(turn, record);
		}
	}
	return turns.slice(-TURNS_MAX).reverse();
}

/** The steps of a sentence, in their order. */
const STEPS = ["make", "voiced", "made", "play", "played"] as const;
type SentenceRecord = Extract<TalksRecord, { readonly kind: (typeof STEPS)[number] }>;

/** A sentence's step, on the first sentence of these words that hasn't come that far. */
function step(turn: Turn, { kind, t, text, engine, filler }: SentenceRecord): void {
	let sentence: Sentence | undefined = turn.sentences.find((each) => each.text === text && each[kind] === null);
	if (sentence === undefined) {
		// One made beforehand is only played; an end alone tells nothing.
		if (kind !== "make" && kind !== "play") return;
		sentence = { text, filler, engine, make: null, voiced: null, made: null, play: null, played: null };
		turn.sentences.push(sentence);
	}
	sentence[kind] = t;
	sentence.engine ??= engine;
	sentence.filler ||= filler;
}
