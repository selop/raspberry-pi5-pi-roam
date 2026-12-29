// When each word of a turn was heard or sounds. An assistant tells when a sentence begins and ends, not its words: between
// the two they are placed by their length. Pure; times on the Raspberry Pi's clock.
import type { Sentence, Turn } from "./schema.ts";
import { answerOf, median } from "./stages.ts";

/** A word, and when it comes; `null` when it doesn't: not begun yet, or cut off. */
export type Word = { readonly text: string; readonly from: number | null };

/** Ms a voice takes for a letter, until one was heard. */
const PACE = 65;
/** Silence before a sentence's first word. */
const LEAD_MS = 150;
/** Heard words come all at once: they are shown one after the other all the same. */
const HEARD_MS = 70;

const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);
/** A word's share of its sentence: its letters, the gap after it, and the breath at a comma or a stop. */
const lengthOf = (word: string) => word.length + 1 + (/[,;:.!?…–]$/.test(word) ? 4 : 0);
const lettersOf = (text: string) => wordsOf(text).reduce((sum, word) => sum + lengthOf(word), 0);

/** Ms a letter takes this voice, by the sentences it has finished. */
export function paceOf(turns: readonly Turn[]): number {
	const paces = turns
		.filter(({ why }) => why === null)
		.flatMap(({ sentences }) => sentences)
		.flatMap(({ text, play, played }) =>
			play === null || played === null ? [] : [Math.max(played - play - LEAD_MS, 0) / Math.max(lettersOf(text), 1)],
		)
		.filter((pace) => pace > 20 && pace < 200);
	return median(paces) ?? PACE;
}

/** A sentence's words. Its end, once known, places them exactly, unless it was `cut` short: then the last ones never came. */
function sounding({ text, play, played }: Sentence, pace: number, cut: boolean): Word[] {
	const whole = lettersOf(text);
	const each = played === null || cut ? pace : Math.max(played - (play ?? 0) - LEAD_MS, 0) / Math.max(whole, 1);
	let before = 0;
	return wordsOf(text).map((word) => {
		const from = play === null ? null : play + LEAD_MS + before * each;
		before += lengthOf(word);
		return { text: word, from: cut && from !== null && played !== null && from > played ? null : from };
	});
}

/** What is said now, as words: the answer from its first sound on, and what fills the wait before it. */
export function saidWords(turn: Turn, pace: number): Word[] {
	const answer = answerOf(turn);
	const begun = answer.some(({ play }) => play !== null);
	const shown = begun ? answer : turn.sentences.filter(({ filler, play }) => filler && play !== null).slice(-1);
	const last = turn.sentences.findLast(({ play }) => play !== null);
	return shown
		.filter(({ play }) => play !== null || turn.end === null)
		.flatMap((sentence) => sounding(sentence, pace, turn.why !== null && sentence === last));
}

/** What was heard, as words: as they came while someone spoke, or one after the other once they were known. */
export function heardWords({ words, heard, mic, start }: Turn): Word[] {
	const asTheyCame = heard === null;
	return wordsOf(words).map((text, n) => ({ text, from: asTheyCame ? (mic?.from ?? start) : heard + n * HEARD_MS }));
}
