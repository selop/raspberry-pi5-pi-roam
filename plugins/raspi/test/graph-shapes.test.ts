// What the tiles' graphs work out before they draw.
import assert from "node:assert/strict";
import { it } from "node:test";
import { around, runs } from "../graph-shapes.ts";

it("keeps noise small and follows a real rise", () => {
	assert.deepEqual(around([48, null, 50], 10), { from: 44, to: 54 });
	assert.deepEqual(around([40, 70], 10), { from: 40, to: 70 });
	assert.deepEqual(around([null], 10), { from: 0, to: 10 });
});

it("joins samples in a row into one stretch", () => {
	assert.deepEqual(runs([true, true, false, null, true]), [
		{ start: 0, length: 2 },
		{ start: 4, length: 1 },
	]);
	assert.deepEqual(runs([false, null]), []);
});
