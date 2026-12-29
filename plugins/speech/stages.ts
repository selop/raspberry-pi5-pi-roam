// What a turn's stages are doing and how long they took. Pure.
import type { Sentence, Stage, Turn } from "./schema.ts";

/** From when to when a stage worked; `to` is `null` while it does. */
export type Span = { readonly from: number; readonly to: number | null };

/** The sentences that answer, without the fillers. */
export const answerOf = ({ sentences }: Turn) => sentences.filter(({ filler }) => !filler);

const least = (times: readonly (number | null)[]): number | null =>
	times.reduce<number | null>((best, t) => (t === null || (best !== null && best <= t) ? best : t), null);

/**
 * When `stage` worked, `null` when it hasn't. Text to speech and the speaker run from their first sentence to their last;
 * what was still open when the turn ended, ended with it.
 */
export function spanOf(turn: Turn, stage: Stage): Span | null {
	const { mic, paused, heard, sentences, end } = turn;
	const span = (from: number | null, to: number | null): Span | null =>
		from === null ? null : { from, to: to ?? end };
	const all = (from: "make" | "play", to: "made" | "played"): Span | null => {
		const begun = sentences.filter((each) => each[from] !== null);
		// A program that doesn't tell when a sentence was made: it was, once it sounds.
		const ends = begun.map((each) => each[to] ?? (to === "made" && each.voiced === null ? each.play : null));
		return span(least(begun.map((each) => each[from])), ends.includes(null) ? null : Math.max(...(ends as number[])));
	};
	switch (stage) {
		case "mic":
			return mic === null && paused === null ? null : span(mic?.from ?? turn.start, paused ?? heard);
		case "stt":
			// Words that came while the microphone was on: it listened along.
			return paused === null && turn.words === "" && heard === null
				? null
				: span(paused ?? heard ?? mic?.from ?? turn.start, heard);
		case "think":
			return span(heard, least(answerOf(turn).map(({ make, play }) => make ?? play)));
		case "tts":
			return all("make", "made");
		case "speaker":
			return all("play", "played");
	}
}

/**
 * The silence someone waits through: from their last word to the answer's first sound. `null` before it, and for a program
 * that doesn't say when the last word was: the end of its recording comes later, and would flatter it.
 */
export function waitOf(turn: Turn): number | null {
	const sounded = least(answerOf(turn).map(({ play }) => play));
	return turn.spoken === null || sounded === null ? null : sounded - turn.spoken;
}

/** Whether a sentence was said, or still may be: a turn cut short leaves some that were only made. */
export const isSaid = ({ end }: Turn, { play }: Sentence) => play !== null || end === null;

/** The answer as it was said. */
export const saidOf = (turn: Turn): string =>
	answerOf(turn)
		.filter((each) => isSaid(turn, each))
		.map(({ text }) => text)
		.join(" ");

export type Bar = Span & { readonly text: string; readonly filler: boolean };

/**
 * A bar per sentence, while it was made or while it sounded. An engine makes one sentence after the other: one handed
 * over meanwhile waits, and its bar begins when the one before is made.
 */
export function barsOf({ sentences, end }: Turn, stage: "tts" | "speaker"): Bar[] {
	let free = 0;
	return sentences.flatMap(({ text, filler, make, made, voiced, play, played }) => {
		if (stage === "speaker") return play === null ? [] : [{ from: play, to: played ?? end, text, filler }];
		if (make === null) return [];
		const to = made ?? (voiced === null ? play : null) ?? end;
		const from = Math.max(make, Math.min(free, voiced ?? free));
		free = to ?? free;
		return [{ from, to, text, filler }];
	});
}

/** The middle one of `values`; `null` for none. */
export function median(values: readonly number[]): number | null {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = sorted.length / 2;
	if (sorted.length === 0) return null;
	return Number.isInteger(middle) ? (sorted[middle - 1]! + sorted[middle]!) / 2 : sorted[Math.floor(middle)]!;
}
