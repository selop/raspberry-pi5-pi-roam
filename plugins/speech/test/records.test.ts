// The record format, the turns records add up to, and how long each stage took.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { linesOf, TURNS } from "../../../scripts/demo-talk.mjs";
import { recordOf, type TalksRecord, turnsOf, withRecords } from "../records.ts";
import { barsOf, median, saidOf, spanOf, waitOf } from "../stages.ts";

const read = (lines: readonly string[]) => lines.flatMap((text, n) => recordOf({ text, cursor: `${n} ${text}` }) ?? []);
const from = (...records: Record<string, unknown>[]) =>
	turnsOf(withRecords([], read(records.map((record) => `[TALKS] ${JSON.stringify(record)}`))));

describe("a record", () => {
	it("is skipped when its shape is off", () => {
		for (const text of [
			"hello",
			"[TALKS] not json",
			"[TALKS] null",
			'[TALKS] {"kind":"start"}',
			'[TALKS] {"kind":"nope","t":1}',
			'[TALKS] {"kind":"make","t":1}',
			'[TALKS] {"kind":"mic","t":1,"levels":[0.5]}',
			'[TALKS] {"kind":"mic","t":1,"every":0,"levels":[0.5]}',
			'[TALKS] {"kind":"mic","t":1,"every":50,"levels":["loud"]}',
		])
			assert.equal(recordOf({ text, cursor: "c" }), undefined, text);
	});

	it("counts once, however often the journal replays it", () => {
		const records = read(['[TALKS] {"kind":"start","t":1}']);
		assert.equal(withRecords(records, records), records);
	});
});

describe("a turn", () => {
	it("holds what was heard and said, in the order of time whatever the order of arrival", () => {
		const lines = linesOf(TURNS[0]!, 10_000);
		for (const each of [lines, [...lines].reverse()]) {
			const [turn, ...others] = turnsOf(withRecords([], read(each)));
			assert.equal(others.length, 0);
			assert.equal(turn!.words, "What is the weather like tomorrow?");
			assert.deepEqual([turn!.by, turn!.engine, turn!.endedBy], ["wake word", "Moonshine", "silence"]);
			assert.deepEqual(
				turn!.sentences.map(({ text, filler }) => [text, filler]),
				[
					["Let me have a look.", true],
					["Tomorrow will be sunny and warm.", false],
					["Take a hat with you!", false],
				],
			);
			assert.ok(turn!.end !== null);
		}
	});

	it("puts loudness where it sounded, the loudest of each tenth of a second", () => {
		const [turn] = from(
			{ kind: "start", t: 0 },
			{ kind: "mic", t: 100, every: 50, levels: [0.2, 0.4, 2, -1] },
			{ kind: "mic", t: 500, every: 100, levels: [0.5] },
		);
		assert.deepEqual(turn!.mic, { from: 100, values: [40, 100, 0, 0, 50] });
	});

	it("takes the words of a second record, and keeps when they were heard", () => {
		const [turn] = from({ kind: "heard", t: 5, engine: "a" }, { kind: "heard", t: 9, text: "Hello." });
		assert.deepEqual([turn!.heard, turn!.words, turn!.engine], [5, "Hello.", "a"]);
	});

	it("opens without a start when something is said unasked, and not for what comes late", () => {
		const turns = from(
			{ kind: "start", t: 0 },
			{ kind: "end", t: 10, why: "nobody spoke" },
			{ kind: "speaker", t: 20, every: 50, levels: [0.5] },
			{ kind: "played", t: 21, text: "Late." },
			{ kind: "play", t: 30, text: "Your timer!" },
		);
		assert.deepEqual(
			turns.map(({ start, end, why }) => [start, end, why]),
			[
				[30, null, null],
				[0, 10, "nobody spoke"],
			],
		);
	});

	it("holds what it did to find the answer, and what went wrong", () => {
		const [turn] = from(
			{ kind: "start", t: 0 },
			{ kind: "doing", t: 1, text: "searching the web" },
			{ kind: "doing", t: 2 },
			{ kind: "failed", t: 3, stage: "speaker", text: "it is off" },
			{ kind: "failed", t: 4, stage: "kitchen", text: "it burns" },
		);
		assert.deepEqual(turn!.doing, [{ t: 1, text: "searching the web" }]);
		assert.deepEqual(turn!.failed, [{ t: 3, stage: "speaker", text: "it is off" }]);
	});

	it("keeps how it began, and its last loudness, through a story of a quarter of an hour", () => {
		const parts = Array.from({ length: 3600 }, (_, n) => ({
			kind: "speaker",
			t: 1000 + n * 250,
			every: 50,
			levels: [0.5, 0.5, 0.5, 0.5, 0.5],
		}));
		const [turn, ...others] = from(
			{ kind: "start", t: 0, by: "tap" },
			{ kind: "play", t: 900, text: "Once." },
			...parts,
		);
		assert.deepEqual([others.length, turn!.by, turn!.sentences.length], [0, "tap", 1]);
		const { from: begun, values } = turn!.speaker!;
		assert.equal(begun + values.length * 100, 1000 + 3600 * 250, "up to now");
	});

	it("tells two sentences of the same words apart", () => {
		const [turn] = from(...["make", "play", "played", "make", "play"].map((kind, t) => ({ kind, t, text: "Ha!" })));
		assert.deepEqual(
			turn!.sentences.map(({ make, play, played }) => [make, play, played]),
			[
				[0, 1, 2],
				[3, 4, null],
			],
		);
	});
});

describe("the stages", () => {
	const records: readonly TalksRecord[] = read([
		'[TALKS] {"kind":"start","t":0}',
		'[TALKS] {"kind":"mic","t":100,"every":50,"levels":[0.5]}',
		'[TALKS] {"kind":"pause","t":2000,"silence":900}',
		'[TALKS] {"kind":"heard","t":2200,"text":"Hi"}',
		'[TALKS] {"kind":"play","t":2300,"text":"Hm.","filler":true}',
		'[TALKS] {"kind":"played","t":2600,"text":"Hm."}',
		'[TALKS] {"kind":"make","t":3000,"text":"Hello!"}',
		'[TALKS] {"kind":"voiced","t":3100,"text":"Hello!"}',
		'[TALKS] {"kind":"play","t":3200,"text":"Hello!"}',
	]);
	const spans = (count: number) => {
		const [turn] = turnsOf(records.slice(0, count));
		return (["mic", "stt", "think", "tts", "speaker"] as const).map((stage) => {
			const span = spanOf(turn!, stage);
			return span && [span.from, span.to];
		});
	};

	it("work one after the other, and overlap where they do", () => {
		assert.deepEqual(spans(2), [[100, null], null, null, null, null]);
		assert.deepEqual(spans(3), [[100, 2000], [2000, null], null, null, null]);
		assert.deepEqual(spans(4), [[100, 2000], [2000, 2200], [2200, null], null, null]);
		// The filler sounds, and it thinks on.
		assert.deepEqual(spans(5), [[100, 2000], [2000, 2200], [2200, null], null, [2300, null]]);
		// Streamed: it sounds before all of it is made.
		assert.deepEqual(spans(9), [
			[100, 2000],
			[2000, 2200],
			[2200, 3000],
			[3000, null],
			[2300, null],
		]);
	});

	it("count the wait from the last word up to the answer, not to the filler", () => {
		assert.equal(waitOf(turnsOf(records.slice(0, 6))[0]!), null);
		assert.equal(waitOf(turnsOf(records)[0]!), 2100);
		const unknown = from(
			{ kind: "pause", t: 0 },
			{ kind: "start", t: 0 },
			{ kind: "pause", t: 9 },
			{ kind: "play", t: 20, text: "Hi" },
		);
		assert.equal(waitOf(unknown[0]!), null, "no number that flatters");
	});

	it("make one sentence after the other, whenever each was handed over", () => {
		const made = [
			{ kind: "make", t: 0, text: "One." },
			{ kind: "voiced", t: 10, text: "One." },
			{ kind: "make", t: 30, text: "Two." },
			{ kind: "made", t: 100, text: "One." },
		];
		const bars = (...more: Record<string, unknown>[]) =>
			barsOf(from(...made, ...more)[0]!, "tts").map(({ from: begun, to }) => [begun, to]);
		assert.deepEqual(bars(), [
			[0, 100],
			[100, null],
		]);
		assert.deepEqual(bars({ kind: "voiced", t: 110, text: "Two." }, { kind: "made", t: 150, text: "Two." }), [
			[0, 100],
			[100, 150],
		]);
	});

	it("tell what was said from what was only made when a turn is cut short", () => {
		const cut = [
			{ kind: "make", t: 0, text: "One." },
			{ kind: "make", t: 1, text: "Two." },
			{ kind: "play", t: 2, text: "One." },
		];
		assert.equal(saidOf(from(...cut)[0]!), "One. Two.");
		assert.equal(saidOf(from(...cut, { kind: "end", t: 3 })[0]!), "One.");
	});

	it("have a middle", () => {
		assert.deepEqual([median([]), median([3, 1, 2]), median([4, 1])], [null, 2, 2.5]);
	});
});
