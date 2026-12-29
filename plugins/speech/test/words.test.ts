// When each word comes, from when its sentence began and ended.
import assert from "node:assert/strict";
import { it } from "node:test";
import { recordOf, turnsOf, withRecords } from "../records.ts";
import { heardWords, paceOf, saidWords } from "../words.ts";

const turnOf = (...records: Record<string, unknown>[]) =>
	turnsOf(
		withRecords(
			[],
			records.flatMap((each, n) => recordOf({ text: `[TALKS] ${JSON.stringify(each)}`, cursor: `${n}` }) ?? []),
		),
	)[0]!;
const times = (words: ReturnType<typeof saidWords>) => words.map(({ from }) => from);

const START = { kind: "start", t: 0 };
const PLAY = { kind: "play", t: 1000, text: "One two three." };

it("places words by the voice's pace, and exactly once the sentence's end is known", () => {
	assert.deepEqual(times(saidWords(turnOf(START, PLAY), 100)), [1150, 1550, 1950]);
	// 19 letters, gaps and breaths in 1900 ms.
	const done = turnOf(START, PLAY, { kind: "played", t: 3050, text: PLAY.text });
	assert.deepEqual(times(saidWords(done, 10)), [1150, 1550, 1950]);
	assert.equal(paceOf([done]), 100);
	assert.equal(paceOf([]), 65);
});

it("leaves out the words a cut sentence never came to, and sentences never begun", () => {
	const turn = turnOf(
		START,
		{ kind: "make", t: 900, text: PLAY.text },
		{ kind: "make", t: 901, text: "Four." },
		PLAY,
		{ kind: "played", t: 1600, text: PLAY.text },
		{ kind: "end", t: 1600, why: "a tap" },
	);
	assert.deepEqual(times(saidWords(turn, 100)), [1150, 1550, null]);
});

it("shows what fills the wait until the answer sounds", () => {
	const filler = { kind: "play", t: 500, text: "Hm.", filler: true };
	const text = (...more: Record<string, unknown>[]) =>
		saidWords(turnOf(START, filler, ...more), 100)
			.map((word) => word.text)
			.join(" ");
	assert.equal(text(), "Hm.");
	assert.equal(text({ kind: "make", t: 600, text: PLAY.text }), "Hm.");
	assert.equal(text({ kind: "make", t: 600, text: PLAY.text }, PLAY), "One two three.");
});

it("shows heard words as they come, and one after the other when they come at once", () => {
	assert.deepEqual(times(heardWords(turnOf(START, { kind: "partial", t: 50, text: "Who are" }))), [0, 0]);
	assert.deepEqual(times(heardWords(turnOf(START, { kind: "heard", t: 50, text: "Who are you?" }))), [50, 120, 190]);
});
