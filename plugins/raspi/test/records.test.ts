// The record format and what records add up to: sessions, descriptions on their frames, lines on their descriptions,
// and what is dropped when there are too many.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	foundInThisRun,
	isFor,
	latestOf,
	loadedOf,
	newestOf,
	previewNow,
	previewOf,
	recordOf,
	recordsAfter,
	type SeesRecord,
	sessionsOf,
	withGlimpse,
	withPreviews,
	withRecords,
} from "../sight/records.ts";
import { lineOf, records } from "./sight-sample.ts";

const read = (all: readonly Record<string, unknown>[]) =>
	all.flatMap((record, at) => recordOf({ text: lineOf(record), cursor: String(at) }) ?? []);
const ALL = withRecords([], read(records(0)));

describe("a record", () => {
	it("is skipped when its shape is off", () => {
		for (const text of [
			"hello",
			"[SEES] not json",
			"[SEES] null",
			'[SEES] {"kind":"start","t":1}',
			'[SEES] {"kind":"start","src":"live"}',
			'[SEES] {"kind":"nope","src":"live","t":1}',
			'[SEES] {"kind":"boxes","src":"live","t":1,"things":[{"label":"dog","score":0.8,"box":[1,2,3]}]}',
			'[SEES] {"kind":"boxes","src":"live","t":1,"things":[null]}',
			'[SEES] {"kind":"say","src":"live","t":1,"text":"x"}',
		])
			assert.equal(recordOf({ text, cursor: "c" }), undefined, text);
	});

	it("may leave out how long the model took", () => {
		const about = recordOf({ text: '[SEES] {"kind":"about","src":"a","t":9,"frame":5,"text":"x"}', cursor: "c" });
		assert.deepEqual(about, {
			kind: "about",
			source: "a",
			t: 9,
			cursor: "c",
			frame: 5,
			text: "x",
			first: null,
			look: null,
		});
	});
});

describe("a result", () => {
	const at = { src: "camera", t: 5 };
	const box = [0, 0, 0.5, 0.5];
	const points = Array.from({ length: 17 }, () => [0.5, 0.5, 0.9]);
	const result = (record: Record<string, unknown>) => {
		const [found] = read([{ ...at, ...record }]);
		return found?.kind === "result" ? found.result : undefined;
	};

	it("is read for each use case", () => {
		const thing = { x: 0, y: 0, w: 0.5, h: 0.5, score: 0.9 };
		assert.deepEqual(result({ kind: "poses", things: [{ score: 0.9, box, points }] }), {
			kind: "poses",
			things: [{ ...thing, label: "person", points: points.map(() => ({ x: 0.5, y: 0.5, score: 0.9 })) }],
		});
		const outline = [
			[0, 0],
			[1, 0],
			[1, 1],
		];
		assert.deepEqual(result({ kind: "masks", things: [{ label: "dog", score: 0.9, box, outline }] }), {
			kind: "masks",
			things: [{ ...thing, label: "dog", outline: outline.map(([x, y]) => ({ x, y })) }],
		});
		const depth = { kind: "depth", columns: 2, rows: 1, cells: "00ff" };
		assert.deepEqual(result(depth), depth);
	});

	it("is skipped when it is short of points or cells", () => {
		assert.equal(result({ kind: "poses", things: [{ score: 0.9, box, points: points.slice(1) }] }), undefined);
		assert.equal(result({ kind: "masks", things: [{ label: "dog", score: 0.9, box }] }), undefined);
		assert.equal(result({ kind: "depth", columns: 2, rows: 2, cells: "00ff" }), undefined);
		assert.equal(result({ kind: "depth", columns: 1, rows: 1, cells: "zz" }), undefined);
	});

	it("shows in its own plugin, a session of others' results in none", () => {
		const mixed = read([
			{ ...at, kind: "start" },
			{ ...at, kind: "depth", columns: 1, rows: 1, cells: "00" },
			{ ...at, kind: "end" },
		]);
		assert.equal(sessionsOf(mixed.filter(isFor("depth")))[0]!.frames, 1);
		assert.deepEqual(sessionsOf(mixed.filter(isFor("poses"))), []);
	});
});

describe("sessions", () => {
	it("are the newest first, each with its frames, labels and end", () => {
		assert.deepEqual(
			sessionsOf(ALL).map(({ source, frames, labels, end }) => [source, frames, labels, end]),
			[
				["watch", 2, ["dog", "sofa"], null],
				["live", 2, ["dog", "sofa"], 2000],
			],
		);
	});

	it("have a description on its frame, and a line on its frame's description, else on the newest", () => {
		const [watch] = sessionsOf(ALL);
		assert.deepEqual(
			watch!.described.map(({ result, abouts }) => [
				result?.kind === "boxes" && result.things.length,
				abouts.map(({ text, secs, look, says }) => [text, secs, look, says.map((say) => say.text)]),
			]),
			[
				[1, [["A dog stands up.", 4.8, null, ["Up he gets."]]]],
				[2, [["A dog lies next to a sofa.", 4.7, 4.6, ["There he lies."]]]],
			],
		);
	});

	it("end with their newest record when their program stopped without a word", () => {
		const [watch, live] = sessionsOf(ALL);
		assert.deepEqual([watch!.end, watch!.last, live!.last], [null, 78_200, 2000]);
	});

	it("open without a start, and keep a line nobody described anything for", () => {
		const [only] = sessionsOf(read([{ kind: "say", src: "live", t: 1000, frame: 0, text: "Hm." }]));
		assert.deepEqual([only!.start, only!.end, only!.says.map(({ text }) => text)], [1000, null, ["Hm."]]);
	});
});

describe("keeping records", () => {
	it("takes a replayed one once", () => {
		assert.equal(withRecords(ALL, read(records(0))), ALL);
	});

	it("drops the oldest boxes, never a described frame's or the descriptions", () => {
		const boxes = Array.from(
			{ length: 1000 },
			(_, i): SeesRecord => ({
				kind: "result",
				source: "live",
				t: 100_000 + i,
				cursor: `b${i}`,
				result: { kind: "boxes", things: [] },
			}),
		);
		const kept = withRecords(ALL, boxes);
		assert.equal(kept.filter(({ kind }) => kind === "result").length, 240 + 2);
		const lying = sessionsOf(kept).find(({ source }) => source === "watch")!.described[1]!.result;
		assert.equal(lying?.kind === "boxes" && lying.things.length, 2);
		assert.equal(newestOf(kept)!.t, 100_999);
	});
});

describe("a preview", () => {
	const line = (t: number, over = {}) => ({
		text: `[PREVIEW] ${JSON.stringify({ src: "watch", t, columns: 2, rows: 1, pixels: "f00abc", ...over })}`,
	});

	it("is skipped when its shape is off", () => {
		assert.deepEqual(previewOf(line(1))?.preview, { columns: 2, rows: 1, pixels: "f00abc" });
		for (const over of [
			{ rows: 2 },
			{ pixels: "f00abz" },
			{ src: "" },
			{ columns: 5000, pixels: "f00".repeat(5000) },
		])
			assert.equal(previewOf(line(1, over)), undefined, JSON.stringify(over));
	});

	it("shows under its own run's result, and stays with the frame it was described in", () => {
		const taken = (t: number, pixels: string) => previewOf(line(t, { pixels }))!;
		const later = Array.from({ length: 100 }, (_, n) => taken(79_000 + n, "222222"));
		const previews = withPreviews([], [taken(1000, "000000"), taken(60_500, "111111"), ...later], ALL);
		assert.equal(previews.length, 41);
		assert.equal(previewNow(ALL, previews)?.preview.pixels, "222222");
		const [watch] = sessionsOf(ALL, previews);
		assert.deepEqual(
			watch!.described.map(({ preview }) => preview?.pixels),
			[undefined, "111111"],
		);
		const again = withRecords(ALL, [{ kind: "start", source: "watch", t: 78_500, cursor: "again" }]);
		assert.equal(previewNow(again, later), null, "another run's");
	});
});

it("shows what the live file says between two lines of the journal, for its own use case and run", () => {
	const none = { newest: null, preview: null };
	const line = (record: object) => `[SEES] ${JSON.stringify({ src: "watch", ...record })}`;
	const newest = newestOf(ALL)!;
	const boxes = (t: number) => line({ kind: "boxes", t, things: [] });
	const later = withGlimpse(none, boxes(newest.t + 100), "boxes");
	assert.equal(latestOf(ALL, [], later).newest?.t, newest.t + 100);
	assert.equal(withGlimpse(none, line({ kind: "depth", t: 1, columns: 1, rows: 1, cells: "00" }), "boxes"), none);
	assert.equal(withGlimpse(none, "half a li", "boxes"), none);
	assert.equal(
		latestOf(ALL, [], withGlimpse(none, boxes(newest.t - 100), "boxes")).newest?.t,
		newest.t,
		"an older one",
	);
	assert.equal(latestOf([], [], later).newest, null, "nothing in the journal yet");
	const pixels = `[PREVIEW] ${JSON.stringify({ src: "watch", t: newest.t + 100, columns: 1, rows: 1, pixels: "abc" })}`;
	assert.equal(latestOf(ALL, [], withGlimpse(none, pixels, "boxes")).preview?.pixels, "abc");
});

it("reads what the chip runs", () => {
	const at = 7;
	assert.deepEqual(loadedOf({ at, text: "[HAILO] loaded YOLOv11m + Qwen3-VL-2B (HailoRT 5.5.0) in 9.2 s" }), {
		at,
		models: "YOLOv11m + Qwen3-VL-2B",
		runtime: "5.5.0",
	});
	assert.equal(loadedOf({ at, text: "[HAILO] unloaded" }), null);
	assert.equal(loadedOf({ at, text: "[HailoRT] loaded" }), undefined);
});

it("knows a run's own results from an older one's", () => {
	const poses = ALL.filter(isFor("poses"));
	assert.deepEqual([foundInThisRun(ALL), foundInThisRun(poses), foundInThisRun([])], [true, false, false]);
	const again = read([{ kind: "start", src: "watch", t: 100_000 }]).map((each) => ({ ...each, cursor: "again" }));
	assert.equal(foundInThisRun(withRecords(ALL, again)), false);
});

describe("a deleted history", () => {
	it("leaves what came after it, without lines about frames from before", () => {
		// The first watch frame is at 60500, its description at 65200.
		const left = sessionsOf(recordsAfter(ALL, 61_000));
		assert.deepEqual(
			left.map(({ source, frames, described }) => [source, frames, described.map(({ t }) => t)]),
			[["watch", 1, [73_000]]],
		);
		assert.deepEqual(sessionsOf(recordsAfter(ALL, Math.max(...sessionsOf(ALL).map(({ last }) => last)))), []);
	});
});

describe("a long history", () => {
	const about = (src: string, t: number) => ({ kind: "about", src, t: t + 1, frame: t, text: `At ${t}` });
	const shown = (all: Record<string, unknown>[]) =>
		sessionsOf(withRecords([], read(all))).map(({ source, described }) => [source, described.length]);

	it("shows its newest 10 entries, whichever sessions they are in", () => {
		const old = Array.from({ length: 8 }, (_, at) => about("old", at * 10));
		const recent = Array.from({ length: 7 }, (_, at) => about("new", 1000 + at * 10));
		assert.deepEqual(shown([...old, ...recent]), [
			["new", 7],
			["old", 3],
		]);
		const long = Array.from({ length: 30 }, (_, at) => about("new", 1000 + at * 10));
		assert.deepEqual(shown([...old, ...long]), [["new", 10]]);
		const [session] = sessionsOf(withRecords([], read(long)));
		assert.equal(session!.described[0]!.t, 1290, "the newest first");
	});

	it("counts a session without descriptions as one", () => {
		const bare = Array.from({ length: 15 }, (_, at) => [
			{ kind: "start", src: "live", t: at * 10 },
			{ kind: "boxes", src: "live", t: at * 10 + 1, things: [] },
		]).flat();
		assert.equal(shown(bare).length, 10);
	});
});
