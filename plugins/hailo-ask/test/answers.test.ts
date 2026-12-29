// The answers in a journal, and the command that asks: through a real shell and Python, whatever the question holds.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { it } from "node:test";
import { answerOf, askCommand, NOBODY, withLines } from "../answers.ts";

const line = (record: Record<string, unknown>) => ({
	text: `[SEES] ${JSON.stringify(record)}`,
	cursor: String(record.t),
});
const T = 1797690000000;
const boxes = line({
	kind: "boxes",
	src: "camera",
	t: T,
	things: [{ label: "dog", score: 0.9, box: [0, 0, 0.5, 0.5] }],
});
const answer = line({
	kind: "answer",
	src: "camera",
	t: T + 4200,
	frame: T,
	ask: "a",
	question: "A dog?",
	text: "Yes.",
});
const EMPTY = { seen: new Map(), answers: [] };

it("reads an answer with what was recognised in its frame, once", () => {
	const known = withLines(EMPTY, [boxes, answer, answer]);
	const read = { ask: "a", question: "A dog?", text: "Yes.", error: null, frame: T, secs: 4.2, saw: ["dog"] };
	assert.deepEqual(known.answers, [read]);
	assert.equal(withLines(known, [answer, boxes]).answers, known.answers, "nothing new is the same list");
	const later = line({
		kind: "answer",
		src: "camera",
		t: T + 9000,
		frame: T + 8000,
		ask: "b",
		question: "?",
		error: "no",
	});
	assert.deepEqual(
		withLines(known, [later]).answers.map(({ ask, error }) => [ask, error]),
		[
			["b", "no"],
			["a", null],
		],
	);
});

it("skips what is no answer", () => {
	for (const text of ["hello", "[SEES] {", "[SEES] null", boxes.text, '[SEES] {"kind":"answer","ask":"a"}'])
		assert.equal(answerOf({ text }), undefined);
});

it("asks with a command no question can break out of", () => {
	const nasty = "'; echo owned; $(echo owned) `echo owned` \" ü 🐕";
	const env = { ...process.env, PI5_CAMERA_SOCKET: "/nowhere/at/all.sock" };
	assert.equal(execFileSync("sh", ["-c", askCommand("a", nasty)], { env, encoding: "utf8" }), `${NOBODY}\n`);
});
